import type { CameraMode } from '../engine/save'

/**
 * All gameplay tuning for Apex Lane in one place.
 */
export const CAMERA_MODES: Record<CameraMode, { distance: number; height: number; lookAheadZ: number; targetY: number; fov: number }> = {
  // Close sportbike chase framing (~20% of 844x390 height occupied by rider + bike).
  chase: { distance: 3.85, height: 1.72, lookAheadZ: -11.5, targetY: 1.05, fov: 56 },
  // Aggressive low hero angle emphasizing lean, asphalt texture, and skyscrapers.
  low: { distance: 3.25, height: 1.24, lookAheadZ: -13.0, targetY: 0.96, fov: 60 },
  // High traffic-reader view for dense weaving.
  wide: { distance: 5.4, height: 2.38, lookAheadZ: -16.0, targetY: 1.15, fov: 60 },
}

export const DEFAULT_CONFIG = {
  run: {
    lives: 3,
    invulnerable: 1.6,
    railInvulnerable: 0.85,
  },
  score: {
    nearMiss: 150,
    comboWindow: 4.5,
    comboMax: 5,
  },
  bike: {
    startSpeed: 108,
    cruiseSpeed: 76,
    minSpeed: 28,
    maxSpeed: 245,
    acceleration: 68,
    brakeRate: 122,
    coastDecel: 8,
    railWarnX: 6.35,
    maxRoadX: 7.05,
    offroadGraceSeconds: 0.32,
  },
  camera: {
    distance: CAMERA_MODES.chase.distance,
    height: CAMERA_MODES.chase.height,
    fov: CAMERA_MODES.chase.fov,
    orbitReturnDelay: 1.8,
  },
  traffic: {
    spawnIntervalMin: 1.35,
    spawnIntervalSpread: 1.35,
    speedMin: 60,
    speedSpread: 70,
    spawnZMin: -88,
    spawnZSpread: 92,
    despawnAheadZ: -250,
    despawnBehindZ: 14,
    nearMissMaxGap: 3.2,
  },
} as const

type MutableConfig<T> = { -readonly [K in keyof T]: T[K] extends number ? number : T[K] extends object ? MutableConfig<T[K]> : T[K] }
export const CONFIG: MutableConfig<typeof DEFAULT_CONFIG> = structuredClone(DEFAULT_CONFIG)
