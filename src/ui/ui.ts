import type { Audio } from '../engine/audio'
import { isFullscreenActive, isFullscreenSupported, onFullscreenChange, toggleFullscreen } from '../engine/fullscreen'
import type { I18n } from '../engine/i18n'
import type { Input } from '../engine/input'
import { insertScore, type CameraMode, type Locale, type Quality, type SaveData, type SaveStore } from '../engine/save'
import { CONFIG } from '../game/config'
import type { Hint } from '../game/game'
import { formatClock, type RunState } from '../game/rules'

export type Screen = 'boot' | 'title' | 'hud' | 'pause' | 'settings' | 'leaderboard' | 'results'

export type UiActions = {
  play(): void
  resume(): void
  restart(): void
  quit(): void
  cycleCamera(): void
  settings(patch: Partial<SaveData>): void
}

const ICON = {
  gear: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 8.6a3.4 3.4 0 1 0 0 6.8 3.4 3.4 0 0 0 0-6.8Z" fill="none" stroke="currentColor" stroke-width="2"/><path d="M19.4 13a7.6 7.6 0 0 0 0-2l2-1.5-2-3.4-2.4.8a7.8 7.8 0 0 0-1.7-1L14.8 3h-5.6l-.5 2.9a7.8 7.8 0 0 0-1.7 1L4.6 6.1l-2 3.4 2 1.5a7.6 7.6 0 0 0 0 2l-2 1.5 2 3.4 2.4-.8a7.8 7.8 0 0 0 1.7 1l.5 2.9h5.6l.5-2.9a7.8 7.8 0 0 0 1.7-1l2.4.8 2-3.4Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
  fullscreen: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V5h4M20 9V5h-4M4 15v4h4M20 15v4h-4" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  fullscreenExit: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4v4H5M15 4v4h4M9 20v-4H5M15 20v-4h4" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  audioOn: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5 6.5 9H3v6h3.5L11 19Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.8a8.8 8.8 0 0 1 0 12.4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  audioOff: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5 6.5 9H3v6h3.5L11 19Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="m16 9 5 6m0-6-5 6" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/></svg>',
  camera: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8.5h3l1.6-2.5h6.8L17 8.5h3v10H4Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="12" cy="13.2" r="3" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
  pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="5" width="4.2" height="14" rx="1.2" fill="currentColor"/><rect x="13.8" y="5" width="4.2" height="14" rx="1.2" fill="currentColor"/></svg>',
  shield: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5 4.5 5.8v5.7c0 4.9 3.2 8.9 7.5 10 4.3-1.1 7.5-5.1 7.5-10V5.8L12 2.5Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path class="fill" d="M12 5.4 7 7.6v3.9c0 3.3 2.1 6.1 5 7 2.9-.9 5-3.7 5-7V7.6l-5-2.2Z" fill="currentColor"/></svg>',
  route: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="6" cy="18" r="2.2" fill="currentColor"/><circle cx="18" cy="6" r="2.2" fill="currentColor"/><path d="M8.2 18h3.3a3 3 0 0 0 0-6H12a3 3 0 0 1 0-6h3.8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  speed: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 17.5a8.5 8.5 0 1 1 15 0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="m12 13 4.2-4.2" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/><circle cx="12" cy="13" r="1.8" fill="currentColor"/></svg>',
  chevLeft: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14.5 5.5-6.5 6.5 6.5 6.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  chevRight: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9.5 5.5 6.5 6.5-6.5 6.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  gasPedal: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3.5h8l1.6 15.5a2 2 0 0 1-2 2.2H8.4a2 2 0 0 1-2-2.2Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M10 8h4M9.5 12h5M9.2 16h5.6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  brakePedal: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="6" width="16" height="12" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 10h8M8 14h8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  playArrow: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7.5 5.2v13.6L18.5 12Z" fill="currentColor"/></svg>',
}

/**
 * DOM game UI: cinematic 3D Lobby, translucent racing HUD, glassmorphic Settings modal,
 * pause, leaderboard, and results screens.
 */
export class Ui {
  screen: Screen = 'boot'
  private readonly root: HTMLElement
  private readonly stack: Screen[] = []
  private hudCache = new Map<string, string>()
  private hintKey: Hint | null = null
  private failedAssets: string[] = []
  private navRepeat = 0
  private lastRun?: RunState
  private savedRank = -1

  constructor(
    private readonly i18n: I18n,
    private readonly save: SaveStore,
    private readonly audio: Audio,
    private readonly input: Input,
    private readonly actions: UiActions,
  ) {
    this.root = document.getElementById('ui')!
    this.root.innerHTML = this.template()
    this.root.addEventListener('click', e => this.onClick(e))
    this.root.addEventListener('input', e => this.onInput(e))
    this.root.addEventListener('focusin', e => {
      if ((e.target as HTMLElement).matches('.btn, .seg button, .toggle, .icon-pill')) this.audio.play('ui')
    })
    window.addEventListener('keydown', e => this.onKey(e))
    onFullscreenChange(() => this.refreshFullscreen())
    i18n.onChange(() => this.translate())
    this.translate()
    this.refreshSettings()
  }

  // ─── screens ────────────────────────────────────────────────────────────

  show(screen: Screen): void {
    this.stack.length = 0
    this.setScreen(screen)
  }

  push(screen: Screen): void {
    this.stack.push(this.screen)
    this.setScreen(screen)
  }

  back(): void {
    const prev = this.stack.pop()
    if (prev) this.setScreen(prev)
    else if (this.screen === 'pause') this.actions.resume()
  }

  private setScreen(screen: Screen): void {
    this.screen = screen
    for (const el of this.root.querySelectorAll<HTMLElement>('[data-screen]')) {
      const active =
        el.dataset.screen === screen ||
        (el.dataset.screen === 'hud' && (screen === 'pause' || screen === 'results' || (screen === 'settings' && this.stack.includes('pause'))))
      el.classList.toggle('is-active', active)
      el.setAttribute('aria-hidden', String(!active))
    }
    this.root.dataset.activeScreen = screen
    if (screen === 'title') this.renderLobbyStats()
    if (screen === 'settings') this.refreshFullscreen()
    if (screen === 'leaderboard') this.renderLeaderboard()
    requestAnimationFrame(() => {
      const first = this.navItems()[0]
      if (first && this.input.method !== 'touch') first.focus({ preventScroll: true })
      else (document.activeElement as HTMLElement | null)?.blur?.()
    })
  }

  setBootProgress(progress: number): void {
    const bar = this.q<HTMLElement>('.boot-bar i')
    bar.style.transform = `scaleX(${Math.max(0.04, Math.min(1, progress))})`
  }

  setAssetStatus(failed: string[]): void {
    this.failedAssets = failed
    this.renderAssetNotice()
  }

  private renderAssetNotice(): void {
    const el = this.q<HTMLElement>('.asset-note')
    if (!this.failedAssets.length) {
      el.classList.add('is-hidden')
      el.textContent = ''
      return
    }
    el.classList.remove('is-hidden')
    el.textContent = this.i18n.t('assets.fallback', { files: this.failedAssets.join(', ') })
  }

  // ─── HUD ────────────────────────────────────────────────────────────────

  updateHud(run: RunState): void {
    this.set('speed', `${Math.round(run.speed)}`)
    this.set('score', run.score.toLocaleString(this.i18n.locale))
    this.set('clock', formatClock(run.elapsed))
    this.set('distance', `${(run.distance / 1000).toFixed(2)} km`)
    const cells = this.q('.hud-cells')
    if (cells.childElementCount !== CONFIG.run.lives) {
      cells.innerHTML = `<span class="hud-cell">${ICON.shield}</span>`.repeat(CONFIG.run.lives)
    }
    for (const [i, cell] of this.qa('.hud-cell').entries()) cell.classList.toggle('is-empty', i >= run.lives)

    const combo = this.q('.hud-combo')
    combo.classList.toggle('is-active', run.multiplier > 1)
    if (run.multiplier > 1) {
      if (this.set('combo', `×${run.multiplier}`)) {
        combo.classList.remove('pop')
        void combo.offsetWidth
        combo.classList.add('pop')
      }
      this.q<HTMLElement>('.hud-combo-bar i').style.transform = `scaleX(${Math.max(0, Math.min(1, run.comboTimer / CONFIG.score.comboWindow))})`
    }
  }

  popup(text: string, at: { x: number; y: number }, kind: 'score' | 'hurt'): void {
    const el = document.createElement('div')
    el.className = `popup popup-${kind}`
    el.textContent = text
    el.style.left = `${at.x}px`
    el.style.top = `${at.y}px`
    this.q('.popups').append(el)
    el.addEventListener('animationend', () => el.remove())
  }

  hurt(): void {
    const v = this.q('.hurt-vignette')
    v.classList.remove('flash')
    void (v as HTMLElement).offsetWidth
    v.classList.add('flash')
  }

  hint(hint: Hint | null): void {
    this.hintKey = hint
    this.renderHint()
  }

  private renderHint(): void {
    const el = this.q('.hint')
    if (!this.hintKey) {
      el.classList.remove('is-active')
      return
    }
    el.querySelector('span')!.textContent = this.i18n.t(`hint.${this.hintKey}.${this.input.method}`)
    el.classList.add('is-active')
  }

  // ─── lobby stats & results ──────────────────────────────────────────────

  private renderLobbyStats(): void {
    const d = this.save.data
    this.q('.lobby-best-dist').textContent = `${(d.bestDistance / 1000).toFixed(2)} km`
    this.q('.lobby-best-speed').textContent = `${Math.round(d.bestSpeed)} km/h`
  }

  showResults(run: RunState): void {
    this.lastRun = run
    this.savedRank = -1
    const fmt = (v: number) => v.toLocaleString(this.i18n.locale)
    this.q('.r-distance').textContent = `${(run.distance / 1000).toFixed(2)} km`
    this.q('.r-near-misses').textContent = String(run.nearMisses)
    this.q('.r-time').textContent = formatClock(run.elapsed)
    this.q('.r-best-speed').textContent = `${Math.round(run.bestSpeed)} km/h`
    this.q('.r-total').textContent = fmt(run.score)
    const best = this.save.data.leaderboard[0]?.score ?? 0
    this.q('.results-best').classList.toggle('is-active', run.score > best && run.score > 0)
    const form = this.q('.results-save')
    form.classList.toggle('is-hidden', run.score <= 0 || insertScore(this.save.data.leaderboard, this.entry(run)).rank < 0)
    form.classList.remove('is-saved')
    this.q<HTMLInputElement>('.results-name').value = this.save.data.playerName
    this.q('.results-rank').textContent = ''
    this.translate()
    this.show('results')
  }

  private entry(run: RunState) {
    return {
      name: this.q<HTMLInputElement>('.results-name')?.value.trim().slice(0, 16) || this.save.data.playerName,
      score: run.score,
      seconds: Math.round(run.elapsed),
      at: Date.now(),
    }
  }

  private saveScore(): void {
    if (!this.lastRun || this.savedRank >= 0) return
    const entry = this.entry(this.lastRun)
    const { board, rank } = insertScore(this.save.data.leaderboard, entry)
    this.save.update({ leaderboard: board, playerName: entry.name })
    this.savedRank = rank
    this.q('.results-save').classList.add('is-saved')
    this.q('.results-rank').textContent = rank >= 0 ? this.i18n.t('results.rank', { rank: rank + 1 }) : ''
    this.audio.play('ui')
  }

  private renderLeaderboard(): void {
    const list = this.q('.board')
    const board = this.save.data.leaderboard
    if (board.length === 0) {
      list.innerHTML = `<li class="board-empty">${this.i18n.t('leaderboard.empty')}</li>`
      return
    }
    list.innerHTML = board
      .map(
        (e, i) =>
          `<li class="${i === this.savedRank ? 'is-me' : ''}"><b>${i + 1}</b><span class="board-name"></span><span>${formatClock(e.seconds)}</span><em>${e.score.toLocaleString(this.i18n.locale)}</em></li>`,
      )
      .join('')
    list.querySelectorAll('.board-name').forEach((el, i) => (el.textContent = board[i].name))
  }

  // ─── settings ───────────────────────────────────────────────────────────

  refreshSettings(): void {
    const d = this.save.data
    this.q<HTMLInputElement>('[name="musicVolume"]').value = String(d.musicVolume)
    this.q<HTMLInputElement>('[name="sfxVolume"]').value = String(d.sfxVolume)
    this.q<HTMLInputElement>('[name="sensitivity"]').value = String(d.sensitivity)
    for (const t of this.qa<HTMLButtonElement>('.toggle[data-setting]')) {
      const on = d[t.dataset.setting as 'muted' | 'reducedMotion'] === true
      t.setAttribute('aria-pressed', String(on))
      t.querySelector('span')!.setAttribute('data-i18n', on ? 'settings.on' : 'settings.off')
    }
    const normalizedQuality: Quality = d.quality === 'ultra' ? 'ultra' : 'high'
    for (const b of this.qa<HTMLButtonElement>('.seg button')) {
      const key = b.parentElement!.dataset.setting as 'quality' | 'locale' | 'cameraMode'
      const current = key === 'locale' ? this.i18n.locale : key === 'cameraMode' ? d.cameraMode : normalizedQuality
      b.setAttribute('aria-pressed', String(b.dataset.value === current))
    }
    for (const r of this.qa<HTMLInputElement>('input[type="range"]')) {
      r.style.setProperty('--fill', `${((Number(r.value) - Number(r.min)) / (Number(r.max) - Number(r.min))) * 100}%`)
    }
    const audioPill = this.root.querySelector<HTMLButtonElement>('[data-action="toggle-mute"]')
    if (audioPill) {
      audioPill.innerHTML = d.muted ? ICON.audioOff : ICON.audioOn
      audioPill.classList.toggle('is-muted', d.muted)
    }
    this.refreshFullscreen()
    this.translate()
  }

  private refreshFullscreen(): void {
    const supported = isFullscreenSupported()
    const active = supported && isFullscreenActive()
    const btn = this.root.querySelector<HTMLButtonElement>('.toggle-fullscreen')
    if (btn) {
      btn.disabled = !supported
      btn.setAttribute('aria-pressed', String(active))
      const label = btn.querySelector('span')!
      const key = !supported ? 'settings.fullscreenUnavailable' : active ? 'settings.on' : 'settings.off'
      label.setAttribute('data-i18n', key)
      label.textContent = this.i18n.t(key)
    }
    const pill = this.root.querySelector<HTMLButtonElement>('.pill-fullscreen')
    if (pill) {
      pill.disabled = !supported
      pill.innerHTML = active ? ICON.fullscreenExit : ICON.fullscreen
      pill.setAttribute('aria-pressed', String(active))
    }
  }

  // ─── events ─────────────────────────────────────────────────────────────

  private onClick(e: MouseEvent): void {
    const target = (e.target as HTMLElement).closest<HTMLElement>('[data-action], .toggle[data-setting], .seg button')
    if (!target) return
    this.audio.unlock()
    if (target.dataset.action === 'fullscreen') {
      void toggleFullscreen().then(() => this.refreshFullscreen())
      this.audio.play('ui')
      return
    }
    if (target.dataset.action === 'toggle-mute') {
      this.actions.settings({ muted: !this.save.data.muted })
      this.refreshSettings()
      this.audio.play('ui')
      return
    }
    if (target.dataset.action === 'cycle-camera') {
      this.actions.cycleCamera()
      this.audio.play('ui')
      return
    }
    if (target.matches('.toggle[data-setting]')) {
      const key = target.dataset.setting as 'muted' | 'reducedMotion'
      this.actions.settings({ [key]: !this.save.data[key] })
      this.refreshSettings()
      this.audio.play('ui')
      return
    }
    if (target.matches('.seg button')) {
      const key = target.parentElement!.dataset.setting
      if (key === 'quality') this.actions.settings({ quality: target.dataset.value as Quality })
      if (key === 'locale') this.actions.settings({ locale: target.dataset.value as Locale })
      if (key === 'cameraMode') this.actions.settings({ cameraMode: target.dataset.value as CameraMode })
      this.refreshSettings()
      this.audio.play('ui')
      return
    }
    switch (target.dataset.action) {
      case 'play': this.actions.play(); break
      case 'resume': this.actions.resume(); break
      case 'restart': this.actions.restart(); break
      case 'quit': this.actions.quit(); break
      case 'settings': this.push('settings'); break
      case 'leaderboard': this.push('leaderboard'); break
      case 'back': this.back(); break
      case 'save-score': this.saveScore(); break
      case 'pause': window.dispatchEvent(new CustomEvent('game:pause')); break
    }
  }

  private onInput(e: Event): void {
    const el = e.target as HTMLInputElement
    if (el.type !== 'range') return
    el.style.setProperty('--fill', `${((Number(el.value) - Number(el.min)) / (Number(el.max) - Number(el.min))) * 100}%`)
    this.actions.settings({ [el.name]: Number(el.value) } as Partial<SaveData>)
  }

  private onKey(e: KeyboardEvent): void {
    if (this.screen === 'hud' || this.screen === 'boot') return
    const typing = (e.target as HTMLElement).matches?.('input[type="text"]')
    if ((e.code === 'Escape' || (e.code === 'Backspace' && !typing)) && this.screen !== 'title') {
      if (this.screen !== 'pause' && this.screen !== 'results') {
        e.preventDefault()
        this.input.consume('pause')
        this.back()
      }
      return
    }
    if (e.code === 'ArrowDown' || e.code === 'ArrowUp') {
      e.preventDefault()
      this.moveFocus(e.code === 'ArrowDown' ? 1 : -1)
    }
  }

  frame(frameSeconds: number): void {
    if (this.screen === 'hud' || this.screen === 'boot') return
    if (this.input.method !== 'gamepad') {
      this.input.consume('confirm')
      this.input.consume('back')
      return
    }
    const y = this.input.move.y
    const x = this.input.move.x
    this.navRepeat = Math.max(0, this.navRepeat - frameSeconds)
    const active = document.activeElement as HTMLElement | null
    if (Math.abs(y) > 0.6 && this.navRepeat <= 0) {
      this.moveFocus(y < 0 ? 1 : -1)
      this.navRepeat = 0.22
    } else if (Math.abs(x) > 0.6 && this.navRepeat <= 0 && active?.matches('input[type="range"]')) {
      const r = active as HTMLInputElement
      r.value = String(Number(r.value) + Math.sign(x) * Number(r.step || 0.1))
      r.dispatchEvent(new Event('input', { bubbles: true }))
      this.navRepeat = 0.12
    } else if (Math.abs(x) > 0.6 && this.navRepeat <= 0 && active?.parentElement?.matches('.seg')) {
      const sib = (Math.sign(x) > 0 ? active.nextElementSibling : active.previousElementSibling) as HTMLElement | null
      sib?.focus()
      this.navRepeat = 0.22
    } else if (Math.abs(y) < 0.3 && Math.abs(x) < 0.3) {
      this.navRepeat = 0
    }
    if (this.input.consume('confirm')) (document.activeElement as HTMLElement | null)?.click()
    if (this.input.consume('back') && this.screen !== 'title') this.back()
  }

  private navItems(): HTMLElement[] {
    const screen = this.q(`[data-screen="${this.screen}"]`)
    return [...screen.querySelectorAll<HTMLElement>('[data-nav]')].filter(el => el.offsetParent !== null && !el.closest('.is-hidden'))
  }

  private moveFocus(dir: 1 | -1): void {
    const items = this.navItems()
    if (items.length === 0) return
    const rows: HTMLElement[][] = []
    for (const el of items) {
      const seg = el.parentElement?.matches('.seg') ? el.parentElement : null
      const last = rows[rows.length - 1]
      if (seg && last && last[0].parentElement === seg) last.push(el)
      else rows.push([el])
    }
    const current = rows.findIndex(r => r.includes(document.activeElement as HTMLElement))
    const next = rows[(current + dir + rows.length) % rows.length]
    ;(next.find(el => el.getAttribute('aria-pressed') === 'true') ?? next[0]).focus()
  }

  // ─── helpers ────────────────────────────────────────────────────────────

  private translate(): void {
    for (const el of this.root.querySelectorAll<HTMLElement>('[data-i18n]')) el.textContent = this.i18n.t(el.dataset.i18n!)
    for (const el of this.root.querySelectorAll<HTMLElement>('[data-i18n-label]')) el.setAttribute('aria-label', this.i18n.t(el.dataset.i18nLabel!))
    for (const el of this.root.querySelectorAll<HTMLInputElement>('[data-i18n-placeholder]')) el.placeholder = this.i18n.t(el.dataset.i18nPlaceholder!)
    this.renderHint()
    this.renderAssetNotice()
    if (this.screen === 'title') this.renderLobbyStats()
    if (this.screen === 'leaderboard') this.renderLeaderboard()
    this.hudCache.clear()
    document.title = this.i18n.t('game.title')
  }

  private set(slot: string, html: string): boolean {
    if (this.hudCache.get(slot) === html) return false
    this.hudCache.set(slot, html)
    this.q(`[data-slot="${slot}"]`).innerHTML = html
    return true
  }

  private q<T extends HTMLElement = HTMLElement>(sel: string): T {
    return this.root.querySelector<T>(sel)!
  }

  private qa<T extends HTMLElement = HTMLElement>(sel: string): T[] {
    return [...this.root.querySelectorAll<T>(sel)]
  }

  private template(): string {
    const range = (name: string, label: string, min: number, max: number, step: number) =>
      `<label class="row"><span data-i18n="${label}"></span><input data-nav type="range" name="${name}" min="${min}" max="${max}" step="${step}"></label>`
    const toggle = (setting: string, label: string) =>
      `<div class="row"><span data-i18n="${label}"></span><button data-nav class="toggle" data-setting="${setting}" aria-pressed="false"><i></i><span></span></button></div>`

    return /* html */ `
<section class="screen screen-boot is-active" data-screen="boot">
  <div class="boot-wordmark" data-i18n="game.title"></div>
  <div class="boot-bar"><i></i></div>
  <div class="boot-label" data-i18n="boot.loading"></div>
</section>

<section class="screen screen-title" data-screen="title">
  <div class="lobby-vignette"></div>
  <header class="lobby-top-left">
    <h1 class="wordmark" data-i18n="game.title"></h1>
    <p class="asset-note is-hidden"></p>
  </header>
  <nav class="lobby-top-right">
    <button data-nav class="icon-pill" data-action="settings" data-i18n-label="menu.settings">${ICON.gear}</button>
    <button data-nav class="icon-pill pill-fullscreen" data-action="fullscreen" data-i18n-label="touch.fullscreen">${ICON.fullscreen}</button>
    <button data-nav class="icon-pill" data-action="toggle-mute" data-i18n-label="touch.audio">${ICON.audioOn}</button>
  </nav>
  <button class="lobby-stats-card" data-action="leaderboard" data-i18n-label="menu.leaderboard">
    <div class="stat-item">
      <span class="stat-icon">${ICON.route}</span>
      <div><small data-i18n="lobby.bestDist"></small><b class="lobby-best-dist">0.00 km</b></div>
    </div>
    <span class="stat-divider"></span>
    <div class="stat-item">
      <span class="stat-icon">${ICON.speed}</span>
      <div><small data-i18n="lobby.topSpeed"></small><b class="lobby-best-speed">0 km/h</b></div>
    </div>
  </button>
  <button data-nav class="lobby-play-btn" data-action="play">
    ${ICON.playArrow}<span data-i18n="menu.play"></span>
  </button>
</section>

<section class="screen screen-hud" data-screen="hud">
  <div class="hurt-vignette"></div>
  <div class="popups"></div>
  <div class="hud-top-left">
    <div class="hud-speed-wrap"><b data-slot="speed">108</b><span class="hud-unit">km/h</span></div>
    <div class="hud-score"><span data-i18n="hud.score"></span><b data-slot="score">0</b></div>
  </div>
  <div class="hud-top-center">
    <div class="hud-pill">
      <b data-slot="clock">0:00</b>
      <span class="hud-pill-sep"></span>
      <span class="hud-dist" data-slot="distance">0.00 km</span>
    </div>
  </div>
  <div class="hud-top-right">
    <div class="hud-cells">${`<span class="hud-cell">${ICON.shield}</span>`.repeat(CONFIG.run.lives)}</div>
    <button class="icon-pill hud-cam-btn" data-action="cycle-camera" data-i18n-label="touch.camera">${ICON.camera}</button>
    <button class="icon-pill hud-pause" data-action="pause" data-i18n-label="touch.pause">${ICON.pause}</button>
  </div>
  <div class="hud-combo"><b data-slot="combo"></b><span data-i18n="hud.combo"></span><div class="hud-combo-bar"><i></i></div></div>
  <div class="hint"><span></span></div>
  <div class="touch">
    <div class="touch-left-cluster">
      <button class="touch-btn touch-steer" data-touch="steerLeft">${ICON.chevLeft}<span data-i18n="touch.left"></span></button>
      <button class="touch-btn touch-steer" data-touch="steerRight">${ICON.chevRight}<span data-i18n="touch.right"></span></button>
    </div>
    <div class="touch-right-cluster">
      <button class="touch-btn touch-brake" data-touch="brake">${ICON.brakePedal}<span data-i18n="touch.brake"></span></button>
      <button class="touch-btn touch-gas" data-touch="throttle">${ICON.gasPedal}<span data-i18n="touch.throttle"></span></button>
    </div>
    <div class="rotate-notice" data-i18n="touch.landscape"></div>
  </div>
</section>

<section class="screen screen-pause screen-modal" data-screen="pause">
  <div class="modal modal-compact">
    <h2 class="modal-title" data-i18n="pause.title"></h2>
    <nav class="menu">
      <button data-nav class="btn btn-primary" data-action="resume"><span data-i18n="menu.continue"></span></button>
      <button data-nav class="btn" data-action="restart"><span data-i18n="menu.restart"></span></button>
      <button data-nav class="btn" data-action="settings"><span data-i18n="menu.settings"></span></button>
      <button data-nav class="btn" data-action="quit"><span data-i18n="menu.quit"></span></button>
    </nav>
  </div>
</section>

<section class="screen screen-settings screen-modal" data-screen="settings">
  <div class="modal modal-settings">
    <div class="modal-head">
      <h2 class="modal-title" data-i18n="settings.title"></h2>
      <button data-nav class="btn btn-done" data-action="back"><span data-i18n="menu.back"></span></button>
    </div>
    <div class="settings-grid">
      <fieldset><legend data-i18n="settings.display"></legend>
        <div class="row"><span data-i18n="settings.quality"></span><div class="seg" data-setting="quality">
          <button data-nav data-value="high" data-i18n="settings.quality.high"></button><button data-nav data-value="ultra" data-i18n="settings.quality.ultra"></button>
        </div></div>
        <div class="row"><span data-i18n="settings.camera"></span><div class="seg" data-setting="cameraMode">
          <button data-nav data-value="chase" data-i18n="settings.camera.chase"></button><button data-nav data-value="low" data-i18n="settings.camera.low"></button><button data-nav data-value="wide" data-i18n="settings.camera.wide"></button>
        </div></div>
        <div class="row"><span data-i18n="settings.fullscreen"></span><button data-nav class="toggle toggle-fullscreen" data-action="fullscreen" aria-pressed="false"><i></i><span></span></button></div>
        <div class="row"><span data-i18n="settings.language"></span><div class="seg" data-setting="locale">
          <button data-nav data-value="en" lang="en">EN</button><button data-nav data-value="zh-CN" lang="zh-CN">中文</button>
        </div></div>
      </fieldset>
      <fieldset><legend data-i18n="settings.audio"></legend>
        ${range('musicVolume', 'settings.music', 0, 1, 0.05)}
        ${range('sfxVolume', 'settings.sfx', 0, 1, 0.05)}
        ${toggle('muted', 'settings.mute')}
        ${range('sensitivity', 'settings.sensitivity', 0.5, 2.0, 0.1)}
      </fieldset>
    </div>
  </div>
</section>

<section class="screen screen-leaderboard screen-modal" data-screen="leaderboard">
  <div class="modal modal-compact">
    <div class="modal-head">
      <h2 class="modal-title" data-i18n="leaderboard.title"></h2>
      <button data-nav class="btn btn-done" data-action="back"><span data-i18n="menu.back"></span></button>
    </div>
    <div class="board-head"><b>#</b><span></span><span data-i18n="leaderboard.time"></span><em data-i18n="leaderboard.score"></em></div>
    <ol class="board"></ol>
  </div>
</section>

<section class="screen screen-results screen-modal" data-screen="results">
  <div class="modal modal-results">
    <h2 class="results-title modal-title" data-i18n="results.lost.lives"></h2>
    <div class="results-best" data-i18n="results.newBest"></div>
    <dl class="results-table">
      <div><dt data-i18n="results.distance"></dt><dd class="r-distance"></dd></div>
      <div><dt data-i18n="results.nearMisses"></dt><dd class="r-near-misses"></dd></div>
      <div><dt data-i18n="results.time"></dt><dd class="r-time"></dd></div>
      <div><dt data-i18n="results.bestSpeed"></dt><dd class="r-best-speed"></dd></div>
      <div class="r-total-row"><dt data-i18n="results.total"></dt><dd class="r-total"></dd></div>
    </dl>
    <div class="results-save">
      <input data-nav class="results-name" type="text" maxlength="16" autocomplete="off" spellcheck="false" data-i18n-placeholder="results.name">
      <button data-nav class="btn btn-done" data-action="save-score"><span data-i18n="results.save"></span></button>
      <span class="results-saved" data-i18n="results.saved"></span>
      <span class="results-rank"></span>
    </div>
    <nav class="menu menu-row">
      <button data-nav class="btn btn-primary" data-action="restart"><span data-i18n="results.retry"></span></button>
      <button data-nav class="btn" data-action="quit"><span data-i18n="results.title"></span></button>
    </nav>
  </div>
</section>`
  }
}
