import { CONFIG } from './config'

/**
 * Pure racing run rules: score, near-miss combo multiplier, lives, telemetry, and clock formatting.
 * No Three.js and no DOM so every rule is fast and unit-testable.
 */
export type RunPhase = 'playing' | 'lost'
export type LoseReason = 'lives'

export type RunState = {
  phase: RunPhase
  loseReason?: LoseReason
  score: number
  lives: number
  elapsed: number
  combo: number
  comboTimer: number
  invulnerable: number
  speed: number
  distance: number
  nearMisses: number
  bestSpeed: number
  multiplier: number
}

export function createRun(rules = CONFIG): RunState {
  return {
    phase: 'playing',
    score: 0,
    lives: rules.run.lives,
    elapsed: 0,
    combo: 0,
    comboTimer: 0,
    invulnerable: 0,
    speed: rules.bike.startSpeed,
    distance: 0,
    nearMisses: 0,
    bestSpeed: rules.bike.startSpeed,
    multiplier: 1,
  }
}

export function tick(s: RunState, dt: number): RunState {
  if (s.phase !== 'playing') return s
  const comboTimer = Math.max(0, s.comboTimer - dt)
  const active = comboTimer > 0
  return {
    ...s,
    elapsed: s.elapsed + dt,
    comboTimer,
    combo: active ? s.combo : 0,
    multiplier: active ? s.multiplier : 1,
    invulnerable: Math.max(0, s.invulnerable - dt),
  }
}

/** Award a clean traffic pass; consecutive near misses build the capped combo multiplier. */
export function awardNearMiss(s: RunState, pointsPerMultiplier = CONFIG.score.nearMiss, rules = CONFIG): { state: RunState; points: number } {
  if (s.phase !== 'playing') return { state: s, points: 0 }
  const combo = Math.min(rules.score.comboMax, s.comboTimer > 0 ? s.combo + 1 : 1)
  const points = pointsPerMultiplier * combo
  return {
    state: {
      ...s,
      score: s.score + points,
      combo,
      comboTimer: rules.score.comboWindow,
      multiplier: combo,
      nearMisses: s.nearMisses + 1,
    },
    points,
  }
}

/** Apply damage from traffic or guardrail strike. Ignored while invulnerable. */
export function damage(s: RunState, invulnerableSeconds = CONFIG.run.invulnerable): { state: RunState; hurt: boolean } {
  if (s.phase !== 'playing' || s.invulnerable > 0) return { state: s, hurt: false }
  const lives = Math.max(0, s.lives - 1)
  const next: RunState = {
    ...s,
    lives,
    combo: 0,
    comboTimer: 0,
    multiplier: 1,
    invulnerable: invulnerableSeconds,
  }
  if (lives <= 0) return { state: { ...next, phase: 'lost', loseReason: 'lives' }, hurt: true }
  return { state: next, hurt: true }
}

export function formatClock(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds))
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`
}
