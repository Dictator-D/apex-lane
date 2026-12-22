import { existsSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const REQUIRED_PUBLIC_ASSETS = [
  'public/favicon.svg',
  'public/fonts/ManusCC0-Regular.ttf',
  'public/fonts/ManusCC0-Medium.ttf',
  'public/fonts/ManusCC0-Bold.ttf',
  // Vehicles & Seated Rider
  'public/assets/models/player-motorcycle.glb',
  'public/assets/models/rider.glb',
  'public/assets/models/traffic-sedan.glb',
  'public/assets/models/traffic-truck.glb',
  'public/assets/models/traffic-suv.glb',
  // City Buildings
  'public/assets/models/city/modern-office-skyscraper.glb',
  'public/assets/models/city/glass-skyscraper-tower.glb',
  'public/assets/models/city/glass-office-building.glb',
  'public/assets/models/city/modern-apartment-building.glb',
  'public/assets/models/city/modern-commercial-building.glb',
  'public/assets/models/city/apartment-tower-block.glb',
  'public/assets/models/city/downtown-storefront-row.glb',
  // Street Furniture & Foliage
  'public/assets/models/props/modern-led-street-light.glb',
  'public/assets/models/props/steel-highway-guardrail.glb',
  'public/assets/models/props/concrete-jersey-barrier.glb',
  'public/assets/models/props/linden-tree.glb',
  'public/assets/models/props/elm-tree.glb',
  'public/assets/models/props/billboard.glb',
  // HDRI & PBR Texture Sets
  'public/assets/hdri/highway_bridge_sunset_1k.hdr',
  'public/assets/textures/asphalt/albedo.jpg',
  'public/assets/textures/asphalt/normal.jpg',
  'public/assets/textures/asphalt/roughness.jpg',
  'public/assets/textures/asphalt/ao.jpg',
  'public/assets/textures/concrete/albedo.jpg',
  'public/assets/textures/concrete/normal.jpg',
  'public/assets/textures/concrete/roughness.jpg',
  // Audio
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
