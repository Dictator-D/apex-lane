import * as THREE from 'three'
import { Assets, assetUrl } from '../engine/assets'
import type { Audio } from '../engine/audio'
import type { Input } from '../engine/input'
import type { Renderer } from '../engine/renderer'
import type { Quality } from '../engine/save'
import { effectiveFov } from './camera'
import { CONFIG } from './config'
import { awardNearMiss, createRun, damage as applyDamage, tick, type RunState } from './rules'
import { buildFallbackMotorcycle, buildFallbackVehicle, LANES, World } from './world'

export const MODEL_URLS = {
  motorcycle: assetUrl('assets/models/player-motorcycle.glb'),
  sedan: assetUrl('assets/models/traffic-sedan.glb'),
  truck: assetUrl('assets/models/traffic-truck.glb'),
} as const

export const AUDIO_URLS = {
  engine: assetUrl('assets/audio/engine-loop.mp3'),
  highway: assetUrl('assets/audio/highway-loop.mp3'),
  trafficPass: assetUrl('assets/audio/traffic-pass.mp3'),
  nearMiss: assetUrl('assets/audio/near-miss.mp3'),
  impact: assetUrl('assets/audio/impact.mp3'),
  crash: assetUrl('assets/audio/crash.mp3'),
  uiTap: assetUrl('assets/audio/ui-tap.mp3'),
} as const

export type Mode = 'attract' | 'playing' | 'paused' | 'ended'
export type Hint = 'move'
export type GameHooks = {
  popup(text: string, screen: { x: number; y: number }, kind: 'score' | 'hurt'): void
  hurt(): void
  hint(hint: Hint | null): void
  tutorialDone(): void
  end(run: RunState): void
  assetStatus?(failed: string[]): void
}

type VehicleKind = 'sedan' | 'truck'
type Traffic = {
  model: THREE.Object3D
  kind: VehicleKind
  x: number
  z: number
  lane: number
  speed: number
  phase: number
  weave: number
  scored: boolean
  passed: boolean
}

const VEHICLE_SPECS: Record<VehicleKind, { length: number; height: number; hitZ: number; hitX: number }> = {
  sedan: { length: 4.5, height: 1.55, hitZ: 2.25, hitX: 1.48 },
  truck: { length: 6.3, height: 2.7, hitZ: 3.05, hitX: 1.68 },
}

/** Endless highway motorcycle racer. */
export class Game {
  mode: Mode = 'attract'
  run: RunState
  reducedMotion = false
  readonly camera = new THREE.PerspectiveCamera(CONFIG.camera.fov, 1, 0.1, 1000)
  private readonly world: World
  private readonly assets = new Assets()
  private readonly traffic: Traffic[] = []
  private readonly audioBuffers = new Map<string, AudioBuffer>()
  private engineLoop?: AudioBufferSourceNode
  private highwayLoop?: AudioBufferSourceNode
  private audioLoopToken = 0
  private time = 0
  private speed = CONFIG.bike.startSpeed
  private lateralVelocity = 0
  private x = 0
  private steer = 0
  private crashTimer = 0
  private offroadTime = 0
  private spawnTimer = 0.7
  private randomState = 24051991
  private tutorialTimer = 0
  private cameraShake = 0
  private readonly cameraTarget = new THREE.Vector3()
  private readonly hooks: GameHooks

  constructor(
    private readonly renderer: Renderer,
    private readonly input: Input,
    private readonly audio: Audio,
    hooks: GameHooks,
  ) {
    this.hooks = hooks
    this.world = new World()
    this.world.setShadowMapSize(renderer.shadowMapSize)
    this.run = createRun()
    this.camera.position.set(0, 2.8, 9.4)
    this.camera.lookAt(0, 1.1, -15)
  }

  /** Preload local GLB vehicle models with graceful fallbacks if any file is missing. */
  async preload(onProgress?: (fraction: number) => void): Promise<string[]> {
    const failed: string[] = []
    let done = 0
    const bump = () => onProgress?.(++done / 3)

    const loadMotorcycle = this.assets.gltf(MODEL_URLS.motorcycle)
      .then(gltf => {
        const model = gltf.scene.clone(true)
        const box = new THREE.Box3().setFromObject(model)
        const size = box.getSize(new THREE.Vector3())
        const center = box.getCenter(new THREE.Vector3())
        const scale = 2.3 / Math.max(0.01, size.x, size.z)
        model.scale.setScalar(scale)
        model.position.set(-center.x * scale, -center.y * scale + 0.68, -center.z * scale)
        model.traverse(obj => {
          if ((obj as THREE.Mesh).isMesh) {
            obj.castShadow = true
            obj.receiveShadow = true
          }
        })
        this.world.motorcycle.rotation.y = Math.PI / 2
        this.world.motorcycle.add(model)
      })
      .catch(error => {
        failed.push('player-motorcycle.glb')
        console.warn('Could not load player motorcycle model; using fallback geometry.', error)
        this.world.motorcycle.rotation.y = 0
        this.world.motorcycle.add(buildFallbackMotorcycle())
      })
      .finally(bump)

    const loadTraffic = (kind: VehicleKind, url: string) =>
      this.assets.gltf(url)
        .then(gltf => {
          const spec = VEHICLE_SPECS[kind]
          this.world.trafficTemplates.set(kind, fitTraffic(gltf.scene, spec.length, spec.height))
        })
        .catch(error => {
          failed.push(kind === 'sedan' ? 'traffic-sedan.glb' : 'traffic-truck.glb')
          console.warn(`Could not load ${kind} model; using fallback geometry.`, error)
          this.world.trafficTemplates.set(kind, buildFallbackVehicle(kind))
        })
        .finally(bump)

    await Promise.all([
      loadMotorcycle,
      loadTraffic('sedan', MODEL_URLS.sedan),
      loadTraffic('truck', MODEL_URLS.truck),
    ])
    this.hooks.assetStatus?.(failed)
    return failed
  }

  start(tutorial: boolean): void {
    this.stopAudioLoops()
    this.clearTraffic()
    this.run = createRun()
    this.speed = CONFIG.bike.startSpeed
    this.lateralVelocity = 0
    this.x = 0
    this.steer = 0
    this.crashTimer = 0
    this.offroadTime = 0
    this.spawnTimer = 0.6
    this.cameraShake = 0
    this.tutorialTimer = tutorial ? 5.2 : 0
    this.world.motorcycle.position.set(0, 0.08, 0.7)
    this.world.motorcycle.rotation.z = 0
    this.world.motorcycle.visible = true
    this.mode = 'playing'
    this.input.endFrame()
    this.input.takeLook()
    this.hooks.hint(tutorial ? 'move' : null)
    void this.beginAudioLoops()
  }

  pause(): void {
    if (this.mode !== 'playing') return
    this.mode = 'paused'
    this.stopAudioLoops()
  }

  resume(): void {
    if (this.mode !== 'paused') return
    this.mode = 'playing'
    this.input.endFrame()
    this.input.takeLook()
    void this.beginAudioLoops()
  }

  toTitle(): void {
    this.mode = 'attract'
    this.stopAudioLoops()
    this.clearTraffic()
    this.x = 0
    this.steer = 0
    this.world.motorcycle.position.set(0, 0.08, 0.7)
    this.world.motorcycle.rotation.z = 0
    this.world.motorcycle.visible = true
    this.hooks.hint(null)
  }

  setQuality(quality: Quality): void {
    this.renderer.applyQuality(quality)
    this.world.setShadowMapSize(this.renderer.shadowMapSize)
  }

  step(dt: number): void {
    if (this.mode === 'attract') {
      this.world.updateRoad(dt, 62)
      return
    }
    if (this.mode !== 'playing') return

    const throttle = Math.max(this.input.move.y, this.input.held('throttle') ? 1 : 0)
    const braking = this.input.move.y < 0 || this.input.held('brake')
    const left = this.input.move.x < 0 || this.input.held('steerLeft')
    const right = this.input.move.x > 0 || this.input.held('steerRight')
    const steerIntent = Number(right) - Number(left)

    const { acceleration, brakeRate, coastDecel, cruiseSpeed, minSpeed, maxSpeed } = CONFIG.bike
    if (braking) {
      this.speed = Math.max(minSpeed, this.speed - brakeRate * dt)
    } else if (throttle > 0) {
      this.speed = Math.min(maxSpeed, this.speed + acceleration * Math.max(0.5, throttle) * dt)
    } else if (this.speed > cruiseSpeed) {
      this.speed = Math.max(cruiseSpeed, this.speed - coastDecel * dt)
    } else {
      this.speed = Math.min(cruiseSpeed, this.speed + coastDecel * 1.6 * dt)
    }

    const steerScale = THREE.MathUtils.clamp(this.input.sensitivity, 0.45, 2.2)
    const targetLateral = steerIntent * Math.min(10.5, (3.4 + this.speed * 0.036) * steerScale)
    this.lateralVelocity += (targetLateral - this.lateralVelocity) * Math.min(1, dt * 6)
    this.x = THREE.MathUtils.clamp(this.x + this.lateralVelocity * dt, -CONFIG.bike.maxRoadX, CONFIG.bike.maxRoadX)
    this.steer += (steerIntent - this.steer) * Math.min(1, dt * 7.5)

    this.run = tick(this.run, dt)
    const motion = this.speed / 3.6
    this.run.distance += motion * dt
    this.run.speed = this.speed
    this.run.bestSpeed = Math.max(this.run.bestSpeed, this.speed)

    this.world.updateRoad(dt, this.speed)
    this.spawnTimer -= dt
    if (this.spawnTimer <= 0) {
      this.spawnTraffic()
      this.spawnTimer = CONFIG.traffic.spawnIntervalMin + this.random() * CONFIG.traffic.spawnIntervalSpread
    }
    this.updateTraffic(dt)

    if (Math.abs(this.x) > CONFIG.bike.railWarnX) this.offroadTime += dt
    else this.offroadTime = 0
    if (this.offroadTime > CONFIG.bike.offroadGraceSeconds) {
      this.offroadTime = 0
      this.damage('rail')
    }

    if (this.tutorialTimer > 0) {
      this.tutorialTimer = Math.max(0, this.tutorialTimer - dt)
      if (this.tutorialTimer === 0) {
        this.hooks.hint(null)
        this.hooks.tutorialDone()
      }
    }
    this.updateEnginePitch()
  }

  render(_alpha: number, frameSeconds: number): void {
    const k = this.reducedMotion ? 1 : 1 - Math.exp(-frameSeconds * 12)
    this.world.motorcycle.position.x += (this.x - this.world.motorcycle.position.x) * k
    const targetRoll = -this.steer * (this.reducedMotion ? 0.12 : 0.28)
    this.world.motorcycle.rotation.z += (targetRoll - this.world.motorcycle.rotation.z) * k
    if (this.mode === 'ended') {
      this.crashTimer += frameSeconds
      this.world.motorcycle.rotation.z += Math.sin(this.crashTimer * 15) * 0.002
    }
    const vib = this.mode === 'playing' && !this.reducedMotion ? Math.sin(this.time * 13) * Math.min(0.035, this.speed / 9000) : 0
    this.world.motorcycle.position.y = 0.08 + vib
    this.world.motorcycle.visible = this.mode !== 'playing' || this.run.invulnerable <= 0 || Math.floor(this.time * 16) % 2 === 0

    const w = this.renderer.canvas.clientWidth || window.innerWidth
    const h = this.renderer.canvas.clientHeight || window.innerHeight
    if (w > 0 && h > 0) this.camera.aspect = w / h
    const baseFov = effectiveFov(CONFIG.camera.fov, this.camera.aspect)
    const speedFov = this.mode === 'attract' || this.reducedMotion ? 0 : Math.min(8, this.speed * 0.025)
    this.camera.fov = baseFov + speedFov
    this.camera.updateProjectionMatrix()

    this.time += frameSeconds
    const cameraX = this.mode === 'attract' ? Math.sin(this.time * 0.22) * 0.85 : this.world.motorcycle.position.x * 0.62
    const shakeAmount = this.reducedMotion ? 0 : this.cameraShake * this.cameraShake * 0.25
    const sx = shakeAmount > 0 ? (Math.random() - 0.5) * shakeAmount : 0
    const sy = shakeAmount > 0 ? (Math.random() - 0.5) * shakeAmount : 0
    this.cameraShake = Math.max(0, this.cameraShake - frameSeconds * 2.8)

    this.camera.position.set(
      cameraX + sx,
      CONFIG.camera.height + Math.min(0.25, this.speed / 500) + sy,
      8.9 + Math.min(1.6, CONFIG.camera.distance * 0.1),
    )
    this.camera.rotation.z += ((-this.steer * (this.reducedMotion ? 0.01 : 0.035)) - this.camera.rotation.z) * Math.min(1, frameSeconds * 3)
    this.cameraTarget.set(this.world.motorcycle.position.x * 0.32, 1.15, -18)
    this.camera.lookAt(this.cameraTarget)
    this.world.scene.updateMatrixWorld()
    this.renderer.render(this.world.scene, this.camera)
  }

  private spawnTraffic(): void {
    if (this.mode !== 'playing') return
    const available: VehicleKind[] = []
    if (this.world.trafficTemplates.has('sedan')) available.push('sedan')
    if (this.world.trafficTemplates.has('truck')) available.push('truck')
    if (!available.length) return

    const lane = Math.floor(this.random() * LANES.length)
    const z = CONFIG.traffic.spawnZMin - this.random() * CONFIG.traffic.spawnZSpread
    // Prevent spawning directly overlapping an existing car in the same lane.
    if (this.traffic.some(car => car.lane === lane && Math.abs(car.z - z) < 18)) return

    const kind = available[Math.floor(this.random() * available.length)]
    const model = this.world.trafficTemplates.get(kind)!.clone(true)
    const carSpeed = CONFIG.traffic.speedMin + this.random() * CONFIG.traffic.speedSpread
    const phase = this.random() * Math.PI * 2
    const weave = this.random() < 0.45 ? 0.16 + this.random() * 0.34 : 0
    const traffic: Traffic = {
      model,
      kind,
      x: LANES[lane],
      z,
      lane,
      speed: carSpeed,
      phase,
      weave,
      scored: false,
      passed: false,
    }
    model.position.set(traffic.x, 0, z)
    this.world.scene.add(model)
    this.traffic.push(traffic)
  }

  private updateTraffic(dt: number): void {
    const relativeX = this.world.motorcycle.position.x
    for (let i = this.traffic.length - 1; i >= 0; i -= 1) {
      const car = this.traffic[i]
      const spec = VEHICLE_SPECS[car.kind]
      const oldZ = car.z
      car.z += ((this.speed - car.speed) / 3.6) * dt
      const wave = Math.sin(this.run.elapsed * 0.75 + car.phase) * car.weave
      car.x = LANES[car.lane] + wave
      car.model.position.set(car.x, 0, car.z)
      car.model.rotation.y = Math.PI / 2 + wave * 0.08

      const lateralGap = Math.abs(car.x - relativeX)
      if (Math.abs(car.z) < spec.hitZ && lateralGap < spec.hitX) {
        this.damage('traffic')
        car.scored = true
        car.passed = true
      } else if (!car.scored && oldZ < 3.8 && car.z >= 3.8) {
        car.scored = true
        if (lateralGap <= CONFIG.traffic.nearMissMaxGap) {
          this.nearMiss(car)
        } else {
          this.audioAsset('pass', AUDIO_URLS.trafficPass, 0.42)
        }
      }

      car.passed ||= car.z > CONFIG.traffic.despawnBehindZ
      if (car.passed || car.z < CONFIG.traffic.despawnAheadZ) {
        this.world.scene.remove(car.model)
        car.model.clear()
        this.traffic.splice(i, 1)
      }
    }
  }

  private nearMiss(car: Traffic): void {
    const result = awardNearMiss(this.run)
    this.run = result.state
    const point = new THREE.Vector3(car.x, 1.5, 1.2)
    this.hooks.popup(`NEAR MISS +${result.points} ×${this.run.multiplier}`, this.project(point), 'score')
    this.audioAsset('near', AUDIO_URLS.nearMiss, 0.78, 1.05)
  }

  private damage(source: 'traffic' | 'rail'): void {
    if (this.mode !== 'playing') return
    const invuln = source === 'rail' ? CONFIG.run.railInvulnerable : CONFIG.run.invulnerable
    const res = applyDamage(this.run, invuln)
    if (!res.hurt) return
    this.run = res.state
    this.speed = Math.max(CONFIG.bike.minSpeed, this.speed - (source === 'rail' ? 40 : 54))
    this.lateralVelocity *= -0.32
    this.cameraShake = source === 'rail' ? 0.55 : 0.9
    this.hooks.hurt()
    this.hooks.popup(source === 'rail' ? 'RAIL STRIKE' : 'IMPACT', this.project(new THREE.Vector3(this.x, 1, 0)), 'hurt')
    this.audio.play('hurt')
    this.audioAsset('impact', AUDIO_URLS.impact, 0.9)
    if (this.run.phase === 'lost') {
      this.mode = 'ended'
      this.crashTimer = 0
      this.speed = 0
      this.stopAudioLoops()
      this.audio.play('lose')
      this.audioAsset('crash', AUDIO_URLS.crash, 0.95)
      this.hooks.hint(null)
      this.hooks.end(this.run)
    }
  }

  private async beginAudioLoops(): Promise<void> {
    const token = ++this.audioLoopToken
    if (this.mode !== 'playing') return
    try {
      const [engine, highway] = await Promise.all([
        this.audio.load(AUDIO_URLS.engine),
        this.audio.load(AUDIO_URLS.highway),
      ])
      if (token !== this.audioLoopToken || this.mode !== 'playing') return
      this.stopAudioLoopNodes()
      this.engineLoop = this.audio.playBuffer(engine, 'sfx', true, 0.32)
      this.highwayLoop = this.audio.playBuffer(highway, 'music', true, 0.5)
      this.updateEnginePitch()
    } catch (error) {
      console.warn('Racing ambience audio could not be loaded; continuing without loop audio.', error)
    }
  }

  private stopAudioLoops(): void {
    this.audioLoopToken += 1
    this.stopAudioLoopNodes()
  }

  private stopAudioLoopNodes(): void {
    for (const source of [this.engineLoop, this.highwayLoop]) {
      try { source?.stop() } catch { /* already ended */ }
    }
    this.engineLoop = undefined
    this.highwayLoop = undefined
  }

  private updateEnginePitch(): void {
    if (this.engineLoop && this.audio.ctx.state === 'running') {
      this.engineLoop.playbackRate.setTargetAtTime(
        0.72 + Math.max(0, this.speed) / 185,
        this.audio.ctx.currentTime,
        0.11,
      )
    }
  }

  private audioAsset(name: string, url: string, volume: number, playbackRate = 1): void {
    const buffer = this.audioBuffers.get(url)
    const play = (loaded: AudioBuffer) => {
      if (this.audio.ctx.state !== 'running') return
      this.audio.playBuffer(loaded, 'sfx', false, volume, playbackRate)
    }
    if (buffer) {
      play(buffer)
      return
    }
    void this.audio.load(url).then(loaded => {
      this.audioBuffers.set(url, loaded)
      play(loaded)
    }).catch(error => console.warn(`Audio asset '${name}' is unavailable.`, error))
  }

  private clearTraffic(): void {
    for (const car of this.traffic) {
      this.world.scene.remove(car.model)
      car.model.clear()
    }
    this.traffic.length = 0
  }

  private random(): number {
    this.randomState = (Math.imul(this.randomState, 1664525) + 1013904223) >>> 0
    return this.randomState / 4294967296
  }

  private project(point: THREE.Vector3): { x: number; y: number } {
    const w = this.renderer.canvas.clientWidth || window.innerWidth
    const h = this.renderer.canvas.clientHeight || window.innerHeight
    const projected = point.clone().project(this.camera)
    return {
      x: THREE.MathUtils.clamp(((projected.x + 1) / 2) * w, 72, Math.max(72, w - 72)),
      y: THREE.MathUtils.clamp(((1 - projected.y) / 2) * h, 64, Math.max(64, h - 64)),
    }
  }
}

function fitTraffic(source: THREE.Object3D, length: number, height: number): THREE.Object3D {
  const model = source.clone(true)
  model.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(model)
  const size = box.getSize(new THREE.Vector3())
  const center = box.getCenter(new THREE.Vector3())
  const scale = length / Math.max(0.01, size.x, size.z)
  model.scale.setScalar(scale)
  model.position.set(-center.x * scale, -center.y * scale + height * 0.5, -center.z * scale)
  model.traverse(obj => {
    if ((obj as THREE.Mesh).isMesh) {
      obj.castShadow = true
      obj.receiveShadow = true
    }
  })
  const wrapper = new THREE.Group()
  wrapper.rotation.y = Math.PI / 2
  wrapper.add(model)
  return wrapper
}
