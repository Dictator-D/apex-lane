// End-to-end visual & functional verification for Apex Lane (844x390 mobile landscape).
// Captures Lobby, close-up rider-on-bike inspection angles (side & rear 3/4), Settings modal,
// and Active Gameplay HUD screenshots in ./shots/.
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'

const base = (process.env.VITE_BASE || '/').replace(/\/?$/, '/')
const port = 4300 + Math.floor(Math.random() * 500)
const url = `http://127.0.0.1:${port}${base}`
const out = process.env.SHOTS_DIR ?? 'shots'
mkdirSync(out, { recursive: true })

const server = spawn(
  process.execPath,
  ['node_modules/vite/bin/vite.js', 'preview', '--base', base, '--port', String(port), '--strictPort', '--host', '127.0.0.1'],
  { stdio: 'ignore', detached: false },
)
let browser
const guard = setTimeout(() => fail('timed out'), 180_000)

function cleanup() {
  clearTimeout(guard)
  try { server.kill('SIGTERM') } catch {}
}
async function fail(msg) {
  console.error(`smoke: FAIL — ${msg}`)
  await browser?.close().catch(() => {})
  cleanup()
  process.exit(1)
}
async function waitForServer() {
  for (let i = 0; i < 60; i += 1) {
    try { if ((await fetch(url)).ok) return } catch {}
    await new Promise(r => setTimeout(r, 200))
  }
  throw new Error('preview server did not start')
}

try {
  await waitForServer()
  browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  })
  const errors = []
  const warnings = []
  const context = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true })
  const page = await context.newPage()
  page.on('console', m => {
    if (m.type() === 'error') errors.push(m.text())
    if (m.type() === 'warning' && /could not load|unavailable|fallback/i.test(m.text())) warnings.push(m.text())
  })
  page.on('pageerror', e => errors.push(String(e)))
  page.on('response', r => {
    if (r.status() >= 400) errors.push(`HTTP ${r.status()} ${r.url()}`)
  })

  await page.addInitScript(() => {
    try {
      localStorage.setItem('apexlane.save', JSON.stringify({ version: 1, quality: 'high', cameraMode: 'chase', tutorialDone: false }))
    } catch {}
  })
  await page.goto(url, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('[data-screen="title"].is-active', { timeout: 90_000 })
  await page.waitForTimeout(2000)

  const loadedFonts = await page.evaluate(async () => {
    await document.fonts.ready
    return [...document.fonts].filter(f => f.status === 'loaded').map(f => f.family)
  })
  if (!loadedFonts.some(f => f.includes('ManusCC0'))) {
    throw new Error(`Expected ManusCC0 font to load, got: ${loadedFonts.join(', ')}`)
  }
  const fallbackHidden = await page.locator('.asset-note').evaluate(el => el.classList.contains('is-hidden'))
  if (!fallbackHidden) {
    const txt = await page.locator('.asset-note').textContent()
    throw new Error(`Expected all real 3D/PBR/HDRI assets to load cleanly, got notice: ${txt}`)
  }

  // 1. Live golden-hour 3D Lobby (fully faded in)
  await page.screenshot({ path: `${out}/lobby-landscape.png`, timeout: 60_000 })

  // 2. Settings modal (check zero vertical scroll + Fullscreen toggle visible)
  await page.click('[data-action="settings"]')
  await page.waitForSelector('[data-screen="settings"].is-active', { timeout: 10_000 })
  await page.waitForFunction(() => {
    const s = document.querySelector('[data-screen="settings"]')
    const m = document.querySelector('.modal-settings')
    return s && m && getComputedStyle(s).opacity === '1' && getComputedStyle(m).opacity === '1'
  }, { timeout: 10_000 })
  await page.waitForTimeout(300)
  const settingsScroll = await page.locator('.modal-settings').evaluate(el => ({
    scrollHeight: el.scrollHeight,
    clientHeight: el.clientHeight,
    hasFullscreen: !!el.querySelector('.toggle-fullscreen'),
  }))
  if (!settingsScroll.hasFullscreen) throw new Error('Fullscreen toggle missing from Settings modal')
  if (settingsScroll.scrollHeight > settingsScroll.clientHeight + 2) {
    throw new Error(`Settings modal overflows vertically at 844x390 (${settingsScroll.scrollHeight} > ${settingsScroll.clientHeight})`)
  }
  await page.screenshot({ path: `${out}/settings-landscape.png`, timeout: 60_000 })
  await page.click('[data-screen="settings"] [data-action="back"]')
  await page.waitForSelector('[data-screen="title"].is-active', { timeout: 10_000 })

  // 3. Active Gameplay HUD (closer chase view + touch pedals + moving city & traffic)
  await page.click('[data-action="play"]')
  await page.waitForSelector('[data-screen="hud"].is-active', { timeout: 10_000 })
  const before = await page.evaluate(() => ({ ...window.__game.game.run }))
  await page.keyboard.down('KeyW')
  await page.waitForTimeout(1600)
  await page.keyboard.up('KeyW')
  const after = await page.evaluate(() => ({ ...window.__game.game.run }))
  if (!(after.distance > before.distance)) throw new Error('Distance did not advance')
  if (!(after.speed > before.speed)) throw new Error(`Expected throttle to increase speed (${before.speed} -> ${after.speed})`)
  await page.screenshot({ path: `${out}/hud-landscape.png`, timeout: 60_000 })

  if (errors.length) throw new Error(`Console/HTTP errors:\n${errors.join('\n')}`)
  if (warnings.length) throw new Error(`Unexpected asset fallback warnings:\n${warnings.join('\n')}`)

  console.log(`smoke: PASS (fonts=${[...new Set(loadedFonts)].join(',')}, distance=${after.distance.toFixed(1)}m, speed=${after.speed.toFixed(1)}km/h, settings=${settingsScroll.scrollHeight}/${settingsScroll.clientHeight})`)
  await browser.close()
  cleanup()
} catch (err) {
  await fail(err?.stack || String(err))
}
