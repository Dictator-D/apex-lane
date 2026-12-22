import { describe, expect, it } from 'vitest'
import { CONFIG } from '../src/game/config'
import { awardNearMiss, createRun, damage, formatClock, tick } from '../src/game/rules'

describe('Apex Lane racing rules', () => {
  it('starts a run with default lives, speed, and neutral multiplier', () => {
    const run = createRun()
    expect(run.phase).toBe('playing')
    expect(run.lives).toBe(CONFIG.run.lives)
    expect(run.speed).toBe(CONFIG.bike.startSpeed)
    expect(run.multiplier).toBe(1)
    expect(run.nearMisses).toBe(0)
    expect(run.score).toBe(0)
  })

  it('scores near misses with a combo multiplier that decays after the window', () => {
    let s = createRun()
    const first = awardNearMiss(s)
    expect(first.points).toBe(CONFIG.score.nearMiss)
    expect(first.state.multiplier).toBe(1)
    expect(first.state.nearMisses).toBe(1)

    const second = awardNearMiss(first.state)
    expect(second.points).toBe(CONFIG.score.nearMiss * 2)
    expect(second.state.multiplier).toBe(2)
    expect(second.state.score).toBe(CONFIG.score.nearMiss * 3)

    s = tick(second.state, CONFIG.score.comboWindow + 0.01)
    expect(s.combo).toBe(0)
    expect(s.multiplier).toBe(1)

    const reset = awardNearMiss(s)
    expect(reset.points).toBe(CONFIG.score.nearMiss)
    expect(reset.state.nearMisses).toBe(3)
  })

  it('caps the near-miss combo multiplier', () => {
    let s = createRun()
    for (let i = 0; i < 10; i += 1) s = awardNearMiss(s).state
    expect(s.combo).toBe(CONFIG.score.comboMax)
    expect(s.multiplier).toBe(CONFIG.score.comboMax)
  })

  it('ignores hits while invulnerable and resets multiplier on damage', () => {
    let s = awardNearMiss(createRun()).state
    s = awardNearMiss(s).state
    expect(s.multiplier).toBe(2)

    const hit = damage(s)
    expect(hit.hurt).toBe(true)
    expect(hit.state.lives).toBe(CONFIG.run.lives - 1)
    expect(hit.state.multiplier).toBe(1)
    expect(hit.state.combo).toBe(0)

    const ignored = damage(hit.state)
    expect(ignored.hurt).toBe(false)
    expect(ignored.state.lives).toBe(CONFIG.run.lives - 1)
  })

  it('ends the run when lives reach zero and freezes state afterward', () => {
    let s = createRun()
    for (let i = 0; i < CONFIG.run.lives; i += 1) {
      s = { ...s, invulnerable: 0 }
      s = damage(s).state
    }
    expect(s.phase).toBe('lost')
    expect(s.loseReason).toBe('lives')
    expect(tick(s, 5)).toBe(s)
    expect(awardNearMiss(s).points).toBe(0)
  })

  it('formats elapsed ride time as m:ss', () => {
    expect(formatClock(0)).toBe('0:00')
    expect(formatClock(59.9)).toBe('0:59')
    expect(formatClock(125)).toBe('2:05')
  })
})
