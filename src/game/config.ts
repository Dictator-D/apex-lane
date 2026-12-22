/**
 * All gameplay tuning for Apex Lane in one place.
 * Pure rules and unit tests read the same defaults so changes stay consistent.
 */
export const DEFAULT_CONFIG = {
  run: {
    lives: 3,
    /** Seconds of invulnerability after a traffic impact. */
    invulnerable: 1.6,
    /** Seconds of invulnerability after scraping a guardrail. */
    railInvulnerable: 0.85,
  },
  score: {
    nearMiss: 150,
    /** Consecutive near misses within `comboWindow` seconds raise the multiplier up to `comboMax`. */
    comboWindow: 4.5,
    comboMax: 5,
  },
  bike: {
    startSpeed: 100,
    cruiseSpeed: 72,
    minSpeed: 28,
    maxSpeed: 235,
    acceleration: 62,
    brakeRate: 115,
    coastDecel: 8,
    /** Horizontal half-width of the road surface before hitting the guardrail warning zone. */
    railWarnX: 6.45,
    /** Maximum clamp position on the road. */
    maxRoadX: 7.25,
    offroadGraceSeconds: 0.32,
  },
  camera: {
    distance: 6.4,
    height: 2.65,
    fov: 62,
  },
  traffic: {
    spawnIntervalMin: 1.4,
    spawnIntervalSpread: 1.35,
    speedMin: 58,
    speedSpread: 68,
    spawnZMin: -82,
    spawnZSpread: 84,
    despawnAheadZ: -240,
    despawnBehindZ: 14,
    nearMissMaxGap: 3.15,
  },
} as const

type MutableConfig<T> = { -readonly [K in keyof T]: T[K] extends number ? number : T[K] extends object ? MutableConfig<T[K]> : T[K] }
export const CONFIG: MutableConfig<typeof DEFAULT_CONFIG> = structuredClone(DEFAULT_CONFIG)
