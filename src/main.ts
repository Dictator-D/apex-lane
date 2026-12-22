import './styles/main.css'
import { Audio } from './engine/audio'
import { I18n, resolveLocale } from './engine/i18n'
import { Input } from './engine/input'
import { GameLoop } from './engine/loop'
import { SAVE_KEY, SaveStore, type CameraMode, type SaveData } from './engine/save'
import type { Game } from './game/game'
import { TouchControls } from './ui/touch'
import { Ui } from './ui/ui'

const CAMERA_CYCLE: CameraMode[] = ['chase', 'low', 'wide']

async function boot(): Promise<void> {
  const canvas = document.querySelector<HTMLCanvasElement>('#game')!
  const firstRun = safeGet(SAVE_KEY) === null
  const save = new SaveStore()

  const i18n = new I18n(resolveLocale(save.data.locale, navigator.languages))
  const input = new Input(canvas)
  const audio = new Audio()
  let game: Game | undefined
  let resultsTimer: number | undefined

  const clearResultsTimer = () => {
    if (resultsTimer !== undefined) {
      window.clearTimeout(resultsTimer)
      resultsTimer = undefined
    }
  }

  const persistBest = (distance: number, bestSpeed: number) => {
    const patch: Partial<SaveData> = {}
    if (distance > save.data.bestDistance) patch.bestDistance = distance
    if (bestSpeed > save.data.bestSpeed) patch.bestSpeed = bestSpeed
    if (Object.keys(patch).length > 0) save.update(patch)
  }

  const applySettings = (d: SaveData) => {
    input.sensitivity = d.sensitivity
    input.invertY = d.invertY
    audio.setVolumes(d.musicVolume, d.sfxVolume, d.muted)
    if (game) {
      game.reducedMotion = d.reducedMotion
      game.setCameraMode(d.cameraMode)
    }
  }

  const startRun = (tutorial: boolean) => {
    if (!game) return
    clearResultsTimer()
    audio.unlock()
    game.start(tutorial)
    ui.show('hud')
    loop.resetAccumulator()
  }

  const pause = () => {
    if (game?.mode !== 'playing') return
    persistBest(game.run.distance, game.run.bestSpeed)
    game.pause()
    ui.show('pause')
  }

  const resume = () => {
    if (game?.mode !== 'paused') return
    game.resume()
    ui.show('hud')
    loop.resetAccumulator()
  }

  const ui = new Ui(i18n, save, audio, input, {
    play: () => startRun(!save.data.tutorialDone),
    restart: () => startRun(false),
    resume,
    quit: () => {
      clearResultsTimer()
      if (game) persistBest(game.run.distance, game.run.bestSpeed)
      game?.toTitle()
      ui.show('title')
    },
    cycleCamera: () => {
      const idx = CAMERA_CYCLE.indexOf(save.data.cameraMode)
      const next = CAMERA_CYCLE[(idx + 1) % CAMERA_CYCLE.length]
      save.update({ cameraMode: next })
      game?.setCameraMode(next)
      ui.refreshSettings()
    },
    settings: patch => {
      const qualityChanged = patch.quality !== undefined && patch.quality !== save.data.quality
      save.update(patch)
      applySettings(save.data)
      if (patch.locale) i18n.set(patch.locale)
      if (qualityChanged) game?.setQuality(save.data.quality)
    },
  })
  ui.show('boot')
  applySettings(save.data)

  ui.setBootProgress(0.08)
  const [{ Game, AUDIO_URLS }, { Renderer, suggestQuality }] = await Promise.all([
    import('./game/game'),
    import('./engine/renderer'),
    document.fonts.ready,
  ])
  ui.setBootProgress(0.22)

  if (firstRun) {
    save.update({ quality: suggestQuality() })
    ui.refreshSettings()
  }

  const renderer = new Renderer(canvas, save.data.quality)
  game = new Game(renderer, input, audio, {
    popup: (text, at, kind) => ui.popup(text, at, kind),
    hurt: () => ui.hurt(),
    hint: hint => ui.hint(hint),
    tutorialDone: () => save.update({ tutorialDone: true }),
    assetStatus: failed => ui.setAssetStatus(failed),
    end: run => {
      persistBest(run.distance, run.bestSpeed)
      clearResultsTimer()
      resultsTimer = window.setTimeout(() => {
        resultsTimer = undefined
        ui.showResults(run)
      }, 900)
    },
  })
  game.reducedMotion = save.data.reducedMotion
  game.setCameraMode(save.data.cameraMode)

  // Preload bike, seated rider, traffic, sunset HDRI, PBR asphalt/concrete, and city GLBs
  await game.preload(fraction => ui.setBootProgress(0.22 + fraction * 0.78))
  void audio.preloadUiTap(AUDIO_URLS.uiTap)

  const g = game
  const loop = new GameLoop({
    beforeFrame: frameSeconds => input.update(frameSeconds),
    step: dt => g.step(dt),
    render: (alpha, frameSeconds) => {
      if (input.consume('pause')) {
        if (g.mode === 'playing') pause()
        else if (g.mode === 'paused' && ui.screen === 'pause') resume()
      }
      ui.frame(frameSeconds)
      loop.paused = g.mode === 'paused'
      g.render(alpha, frameSeconds)
      if (g.mode === 'playing' || g.mode === 'ended') ui.updateHud(g.run)
    },
  })
  loop.start()

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause()
  })
  window.addEventListener('game:pause', pause)
  new TouchControls(
    document.getElementById('ui')!,
    input,
    () => g.mode === 'playing',
    (dx, dy) => g.addOrbit(dx, dy),
  )

  window.setTimeout(() => ui.show('title'), 180)
  ;(window as unknown as { __game: unknown }).__game = { game: g, ui, input, save }
}

function safeGet(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

boot().catch(err => {
  console.error(err)
  const el = document.getElementById('ui')
  if (el) el.innerHTML = `<div class="fatal">Failed to start: ${String((err as Error)?.message ?? err).replace(/[<>&]/g, '')}</div>`
})
