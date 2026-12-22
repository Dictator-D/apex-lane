/**
 * Web Audio mixer with music and SFX buses. Browsers only allow audio after a user gesture, so
 * call `unlock()` from the first click/key press.
 */
export type Sfx = 'ui' | 'hurt' | 'win' | 'lose'

export class Audio {
  readonly ctx: AudioContext
  private master: GainNode
  private music: GainNode
  private sfx: GainNode
  private buffers = new Map<string, AudioBuffer>()
  private pending = new Map<string, Promise<AudioBuffer>>()
  private uiTapBuffer?: AudioBuffer

  constructor() {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    this.ctx = new Ctx()
    this.master = this.ctx.createGain()
    this.music = this.ctx.createGain()
    this.sfx = this.ctx.createGain()
    this.music.connect(this.master)
    this.sfx.connect(this.master)
    this.master.connect(this.ctx.destination)
  }

  unlock(): void {
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => undefined)
    }
  }

  /** Volumes in 0..1. */
  setVolumes(music: number, sfx: number, muted = false): void {
    const t = this.ctx.currentTime
    this.music.gain.setTargetAtTime(muted ? 0 : music * 0.55, t, 0.05)
    this.sfx.gain.setTargetAtTime(muted ? 0 : sfx * 0.85, t, 0.05)
  }

  async load(url: string): Promise<AudioBuffer> {
    const cached = this.buffers.get(url)
    if (cached) return cached
    let inflight = this.pending.get(url)
    if (!inflight) {
      inflight = (async () => {
        const res = await fetch(url)
        if (!res.ok) throw new Error(`HTTP ${res.status} loading ${url}`)
        const data = await res.arrayBuffer()
        const buffer = await this.ctx.decodeAudioData(data)
        this.buffers.set(url, buffer)
        return buffer
      })()
      this.pending.set(url, inflight)
      inflight.finally(() => this.pending.delete(url))
    }
    return inflight
  }

  async preloadUiTap(url: string): Promise<void> {
    try {
      this.uiTapBuffer = await this.load(url)
    } catch {
      // Synthesized fallback in play('ui') stays active when the file is unavailable.
    }
  }

  playBuffer(buffer: AudioBuffer, bus: 'music' | 'sfx' = 'sfx', loop = false, volume = 1, playbackRate = 1): AudioBufferSourceNode {
    const src = this.ctx.createBufferSource()
    const gain = this.ctx.createGain()
    src.buffer = buffer
    src.loop = loop
    src.playbackRate.value = playbackRate
    gain.gain.value = Math.max(0, Math.min(2, volume))
    src.connect(gain).connect(bus === 'music' ? this.music : this.sfx)
    src.start()
    return src
  }

  play(name: Sfx): void {
    if (this.ctx.state !== 'running') return
    if (name === 'ui' && this.uiTapBuffer) {
      this.playBuffer(this.uiTapBuffer, 'sfx', false, 0.55)
      return
    }
    const t = this.ctx.currentTime
    const tone = (freq: number, end: number, dur: number, type: OscillatorType, vol: number, delay = 0) => {
      const o = this.ctx.createOscillator()
      const g = this.ctx.createGain()
      o.type = type
      o.frequency.setValueAtTime(freq, t + delay)
      o.frequency.exponentialRampToValueAtTime(Math.max(end, 20), t + delay + dur)
      g.gain.setValueAtTime(0.0001, t + delay)
      g.gain.exponentialRampToValueAtTime(vol, t + delay + 0.012)
      g.gain.exponentialRampToValueAtTime(0.0001, t + delay + dur)
      o.connect(g).connect(this.sfx)
      o.start(t + delay)
      o.stop(t + delay + dur + 0.05)
    }
    switch (name) {
      case 'hurt': tone(220, 90, 0.24, 'sawtooth', 0.2); break
      case 'ui': tone(660, 700, 0.055, 'triangle', 0.16); break
      case 'win': [523, 659, 784, 1047].forEach((f, i) => tone(f, f * 1.01, 0.3, 'triangle', 0.22, i * 0.11)); break
      case 'lose': [392, 330, 262].forEach((f, i) => tone(f, f * 0.98, 0.38, 'sine', 0.22, i * 0.16)); break
    }
  }
}
