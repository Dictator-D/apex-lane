// End-to-end smoke test for Apex Lane: builds must already exist in dist/ (`pnpm build`).
// Serves dist/, boots the game in headless Chromium, verifies models/fonts/UI/controls/Fullscreen
// toggle with zero console or HTTP errors, and writes screenshots to ./shots/.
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
const guard = setTimeout(() => fail('timed out'), 90_000)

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
    try {
      if ((await fetch(url)).ok) return
    } catch {}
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

  await page.goto(url)
  await page.waitForSelector('[data-screen="title"].is-active', { timeout: 30_000 })
  await page.waitForTimeout(800)

  const loadedFonts = await page.evaluate(async () => {
    await document.fonts.ready
    return [...document.fonts].filter(f => f.status === 'loaded').map(f => f.family)
  })
  if (!loadedFonts.some(f => f.includes('ManusCC0'))) {
    throw new Error(`Expected ManusCC0 font to load, got: ${loadedFonts.join(', ')}`)
  }
  const assetNoteHidden = await page.locator('.asset-note').evaluate(el => el.classList.contains('is-hidden'))
  if (!assetNoteHidden) throw new Error('Expected asset fallback notice to stay hidden when all models load')

  await page.screenshot({ path: `${out}/title-landscape.png` })

  // Open Settings and verify the Fullscreen toggle exists and is visible.
  await page.click('[data-action="settings"]')
  await page.waitForSelector('[data-screen="settings"].is-active', { timeout: 10_000 })
  const fullscreenVisible = await page.locator('.toggle-fullscreen').isVisible()
  if (!fullscreenVisible) throw new Error('Fullscreen toggle missing from Settings menu')
  await page.waitForTimeout(300)
  await page.screenshot({ path: `${out}/settings-landscape.png` })
  await page.click('[data-screen="settings"] [data-action="back"]')
  await page.waitForSelector('[data-screen="title"].is-active', { timeout: 10_000 })

  // Start the game and check speed/distance progress + audio loading.
  await page.click('[data-action="play"]')
  await page.waitForSelector('[data-screen="hud"].is-active', { timeout: 10_000 })
  const before = await page.evaluate(() => ({ ...window.__game.game.run }))
  await page.keyboard.down('KeyW')
  await page.keyboard.down('KeyD')
  await page.waitForTimeout(1400)
  await page.keyboard.up('KeyD')
  await page.keyboard.up('KeyW')
  const after = await page.evaluate(() => ({ ...window.__game.game.run }))
  if (!(after.distance > before.distance)) throw new Error('Distance did not advance while playing')
  if (!(after.speed > before.speed)) throw new Error(`Expected throttle to increase speed (${before.speed} -> ${after.speed})`)
  await page.screenshot({ path: `${out}/hud-landscape.png` })

  // Pause and verify pause screen opens cleanly.
  await page.click('[data-action="pause"]')
  await page.waitForSelector('[data-screen="pause"].is-active', { timeout: 10_000 })
  await page.waitForTimeout(350)
  await page.screenshot({ path: `${out}/pause-landscape.png` })

  if (errors.length) throw new Error(`Console/HTTP errors:\n${errors.join('\n')}`)
  if (warnings.length) throw new Error(`Unexpected asset fallback warnings:\n${warnings.join('\n')}`)

  console.log(`smoke: PASS (fonts=${[...new Set(loadedFonts)].join(',')}, distance=${after.distance.toFixed(1)}m, speed=${after.speed.toFixed(1)}km/h)`)
  await browser.close()
  cleanup()
} catch (err) {
  await fail(err?.stack || String(err))
}
