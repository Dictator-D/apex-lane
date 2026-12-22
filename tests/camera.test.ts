import { describe, expect, it } from 'vitest'
import { effectiveFov } from '../src/game/camera'

describe('camera effectiveFov', () => {
  it('keeps base FOV unchanged on landscape and square viewports', () => {
    expect(effectiveFov(62, 16 / 9)).toBe(62)
    expect(effectiveFov(62, 844 / 390)).toBe(62)
    expect(effectiveFov(62, 1)).toBe(62)
  })

  it('widens vertical FOV on portrait viewports to preserve horizontal view', () => {
    const portraitFov = effectiveFov(62, 390 / 844)
    expect(portraitFov).toBeGreaterThan(62)
    expect(portraitFov).toBeLessThanOrEqual(92.4)
  })
})
