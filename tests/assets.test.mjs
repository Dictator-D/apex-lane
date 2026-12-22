import { existsSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const REQUIRED_PUBLIC_ASSETS = [
  'public/favicon.svg',
  'public/fonts/ManusCC0-Regular.ttf',
  'public/fonts/ManusCC0-Medium.ttf',
  'public/fonts/ManusCC0-Bold.ttf',
  'public/assets/models/player-motorcycle.glb',
  'public/assets/models/traffic-sedan.glb',
  'public/assets/models/traffic-truck.glb',
  'public/assets/audio/engine-loop.mp3',
  'public/assets/audio/highway-loop.mp3',
  'public/assets/audio/traffic-pass.mp3',
  'public/assets/audio/near-miss.mp3',
  'public/assets/audio/impact.mp3',
  'public/assets/audio/crash.mp3',
  'public/assets/audio/ui-tap.mp3',
]

describe('local public assets', () => {
  it.each(REQUIRED_PUBLIC_ASSETS)('ships non-empty %s', relPath => {
    const full = resolve(process.cwd(), relPath)
    expect(existsSync(full), relPath).toBe(true)
    expect(statSync(full).size, relPath).toBeGreaterThan(0)
  })
})
