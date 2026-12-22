import * as THREE from 'three'
import { Assets, assetUrl } from '../engine/assets'
import type { Audio } from '../engine/audio'
import type { Input } from '../engine/input'
import type { Renderer } from '../engine/renderer'
import type { CameraMode, Quality } from '../engine/save'
import { effectiveFov } from './camera'
import { CAMERA_MODES, CONFIG } from './config'
import { awardNearMiss, createRun, damage as applyDamage, tick, type RunState } from './rules'
import { buildFallbackMotorcycle, buildFallbackVehicle, LANES, World } from './world'

export const MODEL_URLS = {
  motorcycle: assetUrl('assets/models/player-motorcycle.glb'),
  rider: assetUrl('assets/models/rider.glb'),
  sedan: assetUrl('assets/models/traffic-sedan.glb'),
  truck: assetUrl('assets/models/traffic-truck.glb'),
  suv: assetUrl('assets/models/traffic-suv.glb'),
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

type VehicleKind = 'sedan' | 'truck' | 'suv'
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

const VEHICLE_SPECS: Record<VehicleKind, { length: number; height: number; hitZ: number; hitX: number; rotateY: number }> = {
  sedan: { length: 4.5, height: 1.52, hitZ: 2.25, hitX: 1.48, rotateY: Math.PI / 2 },
  truck: { length: 6.4, height: 2.75, hitZ: 3.1, hitX: 1.68, rotateY: Math.PI / 2 },
  // traffic-suv.glb nose points toward +Z, so rotate 180 deg so taillights face player (-Z travel).
  suv: { length: 4.75, height: 1.78, hitZ: 2.38, hitX: 1.56, rotateY: Math.PI },
}

type CameraDebugOverride = { pos: [number, number, number]; target: [number, number, number]; fov?: number }

/** Endless urban expressway motorcycle racer. */
export class Game {
  mode: Mode = 'attract'
  run: RunState
  reducedMotion = false
  cameraMode: CameraMode = 'chase'
  readonly camera = new THREE.PerspectiveCamera(CAMERA_MODES.chase.fov, 1, 0.1, 900)
  private readonly world: World
  private readonly assets = new Assets()
  private readonly traffic: Traffic[] = []
  private readonly audioBuffers = new Map<string, AudioBuffer>()
  private engineLoop?: AudioBufferSourceNode
  private highwayLoop?: AudioBufferSourceNode
  private audioLoopToken = 0
  private time = 0
  private lobbyAngle = 0.62
  private speed = CONFIG.bike.startSpeed
  private lateralVelocity = 0
  private x = 0
  private steer = 0
  private braking = false
  private crashTimer = 0
  private offroadTime = 0
  private spawnTimer = 0.7
  private randomState = 24051991
  private tutorialTimer = 0
  private cameraShake = 0
  private camSway = 0
  private camSwayVel = 0
  private orbitYaw = 0
  private orbitPitch = 0
  private orbitIdle = 99
  private cameraOverride: CameraDebugOverride | null = null
  private readonly cameraTarget = new THREE.Vector3()
  private readonly hooks: GameHooks

  constructor(
    private readonly renderer: Renderer,
    private readonly input: Input,
    private readonly audio: Audio,
    hooks: GameHooks,
  ) {
    this.hooks = hooks
    this.world = new World(renderer.maxAnisotropy)
    this.world.setShadowMapSize(renderer.shadowMapSize)
    this.run = createRun()
    this.world.motorcycle.position.set(0, 0, 0.7)
    this.world.motorcycle.rotation.y = Math.PI / 2
    this.world.setLobbyLighting(true)
  }

  /** Preload vehicle GLBs, seated IK rider GLB, Sunset HDRI, PBR road textures, and city architecture. */
  async preload(onProgress?: (fraction: number) => void): Promise<string[]> {
    const failed: string[] = []
    let vehDone = 0
    let envFraction = 0
    const report = () => onProgress?.(0.35 * (vehDone / 5) + 0.65 * envFraction)

    const loadMotorcycle = this.assets
      .gltf(MODEL_URLS.motorcycle)
      .then(gltf => {
        const model = gltf.scene.clone(true)
        const box = new THREE.Box3().setFromObject(model)
        const size = box.getSize(new THREE.Vector3())
        const center = box.getCenter(new THREE.Vector3())
        const scale = 2.3 / Math.max(0.01, size.x, size.z)
        model.scale.setScalar(scale)
        // Place tires flush on y = 0 in local bike space (+X forward).
        model.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale)
        model.traverse(obj => {
          const mesh = obj as THREE.Mesh
          if (!mesh.isMesh) return
          mesh.castShadow = true
          mesh.receiveShadow = true
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
          for (const mat of mats) {
            const std = mat as THREE.MeshStandardMaterial
            if (std && 'envMapIntensity' in std) std.envMapIntensity = 1.65
          }
        })
        this.world.motorcycle.add(model)
      })
      .catch(error => {
        failed.push('player-motorcycle.glb')
        console.warn('Could not load player motorcycle model; using fallback geometry.', error)
        this.world.motorcycle.add(buildFallbackMotorcycle())
      })
      .finally(() => {
        vehDone += 1
        report()
      })

    const loadRider = this.assets
      .gltf(MODEL_URLS.rider)
      .then(gltf => {
        const rider = gltf.scene.clone(true)
        rider.name = 'seated-rider'
        rider.traverse(obj => {
          const mesh = obj as THREE.Mesh
          if (!mesh.isMesh) return
          mesh.castShadow = false
          mesh.receiveShadow = false
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
          for (const mat of mats) {
            const std = mat as THREE.MeshStandardMaterial
            if (!std) continue
            if ('envMapIntensity' in std) std.envMapIntensity = 0.45
            if ('roughness' in std) std.roughness = 0.86
            if ('metalness' in std) std.metalness = 0.08
            if (std.map) {
              std.map.anisotropy = Math.min(8, this.renderer.maxAnisotropy)
              std.map.needsUpdate = true
            }
            std.needsUpdate = true
          }
        })
        // rider.glb is authored in bike-local meters (+X forward, tires y = 0); slight Z tuck keeps boots/knees flush in rear view.
        rider.scale.set(1.0, 0.99, 0.94)
        this.world.motorcycle.add(rider)
      })
      .catch(error => {
        failed.push('rider.glb')
        console.warn('Could not load seated rider model.', error)
      })
      .finally(() => {
        vehDone += 1
        report()
      })

    const loadTraffic = (kind: VehicleKind, url: string) =>
      this.assets
        .gltf(url)
        .then(gltf => {
          const spec = VEHICLE_SPECS[kind]
          this.world.trafficTemplates.set(kind, fitTraffic(gltf.scene, spec.length, spec.height, spec.rotateY))
        })
        .catch(error => {
          failed.push(`traffic-${kind}.glb`)
          console.warn(`Could not load ${kind} model; using fallback geometry.`, error)
          this.world.trafficTemplates.set(kind, buildFallbackVehicle(kind))
        })
        .finally(() => {
          vehDone += 1
          report()
        })

    const envTask = this.world
      .loadEnvironment(this.renderer.gl, this.assets, f => {
        envFraction = f
        report()
      })
      .then(envFailed => {
        failed.push(...envFailed)
      })

    await Promise.all([
      loadMotorcycle,
      loadRider,
      loadTraffic('sedan', MODEL_URLS.sedan),
      loadTraffic('truck', MODEL_URLS.truck),
      loadTraffic('suv', MODEL_URLS.suv),
      envTask,
    ])
    this.hooks.assetStatus?.(failed)
    return failed
  }

  /** Interactive touch/mouse drag orbit around the motorcycle. */
  addOrbit(dx: number, dy: number): void {
    const sens = 0.0068
    this.orbitYaw = THREE.MathUtils.clamp(this.orbitYaw - dx * sens, -Math.PI, Math.PI)
    this.orbitPitch = THREE.MathUtils.clamp(this.orbitPitch + dy * sens * 0.75, -0.22, 0.72)
    this.orbitIdle = 0
  }

  setCameraMode(mode: CameraMode): void {
    this.cameraMode = mode
    this.orbitYaw = 0
    this.orbitPitch = 0
    this.orbitIdle = 99
  }

  /** Debug hook for automated multi-angle visual inspection. */
  setCameraOverride(override: CameraDebugOverride | null): void {
    this.cameraOverride = override
  }

  start(tutorial: boolean): void {
    this.stopAudioLoops()
    this.clearTraffic()
    this.run = createRun()
    this.speed = CONFIG.bike.startSpeed
    this.lateralVelocity = 0
    this.x = 0
    this.steer = 0
    this.braking = false
    this.crashTimer = 0
    this.offroadTime = 0
    this.spawnTimer = 0.55
    this.cameraShake = 0
    this.camSway = 0
    this.camSwayVel = 0
    this.orbitYaw = 0
    this.orbitPitch = 0
    this.orbitIdle = 99
    this.tutorialTimer = tutorial ? 4.8 : 0
    this.world.motorcycle.position.set(0, 0, 0.7)
    this.world.motorcycle.rotation.set(0, Math.PI / 2, 0)
    this.world.motorcycle.visible = true
    this.world.setLobbyLighting(false)
    this.mode = 'playing'
    this.input.endFrame()
    this.input.takeLook()
    this.hooks.hint(tutorial ? 'move' : null)
    this.seedOpeningTraffic()
    void this.beginAudioLoops()
  }

  private seedOpeningTraffic(): void {
    const specs: Array<{ kind: VehicleKind; lane: number; z: number; speed: number }> = [
      { kind: 'suv', lane: 0, z: -42, speed: 84 },
      { kind: 'sedan', lane: 3, z: -64, speed: 76 },
    ]
    for (const s of specs) {
      const tpl = this.world.trafficTemplates.get(s.kind)
      if (!tpl) continue
      const model = tpl.clone(true)
      model.position.set(LANES[s.lane], 0, s.z)
      this.world.scene.add(model)
      this.traffic.push({ model, kind: s.kind, x: LANES[s.lane], z: s.z, lane: s.lane, speed: s.speed, phase: 0, weave: 0, scored: false, passed: false })
    }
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
    this.braking = false
    this.orbitYaw = 0
    this.orbitPitch = 0
    this.orbitIdle = 99
    this.world.motorcycle.position.set(0, 0, 0.7)
    this.world.motorcycle.rotation.set(0, Math.PI / 2, 0)
    this.world.motorcycle.visible = true
    this.world.setBrakeLight(false)
    this.world.setLobbyLighting(true)
    this.hooks.hint(null)
  }

  setQuality(quality: Quality): void {
    this.renderer.applyQuality(quality)
    this.world.setShadowMapSize(this.renderer.shadowMapSize)
  }

  step(dt: number): void {
    if (this.mode === 'attract') {
      // Idling motorcycle under streetlight — subtle engine shimmer, city holds steady behind hero bike.
      return
    }
    if (this.mode !== 'playing') return

    const throttle = Math.max(this.input.move.y, this.input.held('throttle') ? 1 : 0)
    const braking = this.input.move.y < 0 || this.input.held('brake')
    const left = this.input.move.x < 0 || this.input.held('steerLeft')
    const right = this.input.move.x > 0 || this.input.held('steerRight')
    const steerIntent = Number(right) - Number(left)

    this.braking = braking
    this.world.setBrakeLight(braking)

    const { acceleration, brakeRate, coastDecel, cruiseSpeed, minSpeed, maxSpeed } = CONFIG.bike
    if (braking) {
      const prevSpeed = this.speed
      this.speed = Math.max(minSpeed, this.speed - brakeRate * dt)
      if (prevSpeed > 130 && !this.reducedMotion) {
        this.cameraShake = Math.max(this.cameraShake, 0.14)
      }
    } else if (throttle > 0) {
      this.speed = Math.min(maxSpeed, this.speed + acceleration * Math.max(0.5, throttle) * dt)
    } else if (this.speed > cruiseSpeed) {
      this.speed = Math.max(cruiseSpeed, this.speed - coastDecel * dt)
    } else {
      this.speed = Math.min(cruiseSpeed, this.speed + coastDecel * 1.6 * dt)
    }

    const steerScale = THREE.MathUtils.clamp(this.input.sensitivity, 0.45, 2.2)
    const targetLateral = steerIntent * Math.min(10.8, (3.6 + this.speed * 0.036) * steerScale)
    this.lateralVelocity += (targetLateral - this.lateralVelocity) * Math.min(1, dt * 6.4)

    const turnoff = this.world.getTurnoffAt(0.7)
    const minX = turnoff && turnoff.side < 0 ? -CONFIG.bike.maxRoadX - 3.6 * turnoff.strength : -CONFIG.bike.maxRoadX
    const maxX = turnoff && turnoff.side > 0 ? CONFIG.bike.maxRoadX + 3.6 * turnoff.strength : CONFIG.bike.maxRoadX
    const nextX = this.x + this.lateralVelocity * dt
    if (nextX > maxX) this.x += (maxX - this.x) * Math.min(1, dt * 8)
    else if (nextX < minX) this.x += (minX - this.x) * Math.min(1, dt * 8)
    else this.x = nextX
    this.steer += (steerIntent - this.steer) * Math.min(1, dt * 8)

    this.run = tick(this.run, dt)
    const motion = this.speed / 3.6
    this.run.distance += motion * dt
    this.run.speed = this.speed
    this.run.bestSpeed = Math.max(this.run.bestSpeed, this.speed)

    this.world.updateRoad(dt, this.speed)
    this.spawnTimer -= dt
    if (this.spawnTimer <= 0 || this.traffic.length < 3) {
      this.spawnTraffic()
      this.spawnTimer = CONFIG.traffic.spawnIntervalMin + this.random() * CONFIG.traffic.spawnIntervalSpread
    }
    this.updateTraffic(dt)

    const inOpenSide = turnoff && Math.sign(this.x) === turnoff.side
    if (!inOpenSide && Math.abs(this.x) > CONFIG.bike.railWarnX) this.offroadTime += dt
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
    this.time += frameSeconds
    const k = this.reducedMotion ? 1 : 1 - Math.exp(-frameSeconds * 13)
    const bike = this.world.motorcycle
    bike.position.x += (this.x - bike.position.x) * k

    // With rotation.order = 'YXZ' and rotation.y = Math.PI/2, local +X points to world -Z (forward)
    // and local +Z points to world +X (right). Positive rotation.x leans INTO right turns (+X)!
    bike.rotation.order = 'YXZ'
    const targetRoll = this.steer * (this.reducedMotion ? 0.16 : 0.36)
    bike.rotation.y = Math.PI / 2
    bike.rotation.z = 0
    bike.rotation.x += (targetRoll - bike.rotation.x) * k

    if (this.mode === 'ended') {
      this.crashTimer += frameSeconds
      bike.rotation.x += Math.sin(this.crashTimer * 15) * 0.0025
    }

    // Subtle idle rumble in Lobby, crisp road micro-vibration during gameplay
    const vib = this.reducedMotion
      ? 0
      : this.mode === 'attract'
        ? Math.sin(this.time * 28) * 0.003
        : this.mode === 'playing'
          ? Math.sin(this.time * 18) * Math.min(0.018, this.speed / 14000)
          : 0
    bike.position.y = Math.max(0, vib)
    bike.visible = this.mode !== 'playing' || this.run.invulnerable <= 0 || Math.floor(this.time * 16) % 2 === 0

    const w = this.renderer.canvas.clientWidth || window.innerWidth
    const h = this.renderer.canvas.clientHeight || window.innerHeight
    if (w > 0 && h > 0) this.camera.aspect = w / h

    if (this.cameraOverride) {
      this.camera.fov = this.cameraOverride.fov ?? 44
      this.camera.updateProjectionMatrix()
      this.camera.position.set(...this.cameraOverride.pos)
      this.camera.lookAt(...this.cameraOverride.target)
      this.world.scene.updateMatrixWorld()
      this.renderer.render(this.world.scene, this.camera)
      return
    }

    if (this.mode === 'attract') {
      // Cinematic 360-degree golden-hour orbit around the idling motorcycle + seated rider
      this.lobbyAngle += frameSeconds * (this.reducedMotion ? 0.06 : 0.24)
      const radius = 3.85
      const elev = 1.56 + Math.sin(this.lobbyAngle * 0.8) * 0.14
      const bx = bike.position.x
      const bz = bike.position.z
      this.camera.fov = effectiveFov(46, this.camera.aspect)
      this.camera.updateProjectionMatrix()
      this.camera.position.set(
        bx + Math.sin(this.lobbyAngle) * radius,
        elev,
        bz + Math.cos(this.lobbyAngle) * radius,
      )
      this.camera.lookAt(bx, 0.92, bz - 0.15)
      this.world.scene.updateMatrixWorld()
      this.renderer.render(this.world.scene, this.camera)
      return
    }

    // Smooth return of interactive drag-orbit after 1.8s of inactivity
    this.orbitIdle += frameSeconds
    if (this.orbitIdle > CONFIG.camera.orbitReturnDelay) {
      const spring = 1 - Math.exp(-frameSeconds * 4.2)
      this.orbitYaw *= 1 - spring
      this.orbitPitch *= 1 - spring
      if (Math.abs(this.orbitYaw) < 0.002) this.orbitYaw = 0
      if (Math.abs(this.orbitPitch) < 0.002) this.orbitPitch = 0
    }

    // Spring-damped lateral sway while lane-splitting
    const swayTarget = this.steer * (this.reducedMotion ? 0.08 : 0.32)
    this.camSwayVel += ((swayTarget - this.camSway) * 28 - this.camSwayVel * 7.2) * frameSeconds
    this.camSway += this.camSwayVel * frameSeconds

    const preset = CAMERA_MODES[this.cameraMode]
    const baseFov = effectiveFov(preset.fov, this.camera.aspect)
    const speedNorm = Math.max(0, (this.speed - 90) / 155)
    const fovWarp = this.reducedMotion ? 0 : speedNorm * 11 + (this.speed >= 200 ? ((this.speed - 200) / 45) * 4.5 : 0)
    const brakePull = this.braking && !this.reducedMotion ? -0.35 : 0
    this.camera.fov = baseFov + fovWarp
    this.camera.updateProjectionMatrix()

    const shakeMag = this.reducedMotion ? 0 : this.cameraShake * this.cameraShake * 0.24
    const sx = shakeMag > 0 ? (Math.random() - 0.5) * shakeMag : 0
    const sy = shakeMag > 0 ? (Math.random() - 0.5) * shakeMag : 0
    this.cameraShake = Math.max(0, this.cameraShake - frameSeconds * 3.1)

    const dist = Math.max(2.6, preset.distance + brakePull)
    const pitch = THREE.MathUtils.clamp(preset.height / dist * 0.42 + this.orbitPitch, 0.08, 0.92)
    const horizDist = dist * Math.cos(pitch)
    const camX = bike.position.x + Math.sin(this.orbitYaw) * horizDist - this.camSway
    const camZ = bike.position.z + Math.cos(this.orbitYaw) * horizDist
    const camY = Math.max(0.75, 0.72 + dist * Math.sin(pitch) + (this.speed > 190 ? 0.06 : 0))

    this.camera.position.set(camX + sx, camY + sy, camZ)
    const lookZ = Math.abs(this.orbitYaw) > 0.25 ? bike.position.z : bike.position.z + preset.lookAheadZ * Math.cos(Math.min(Math.PI / 2, Math.abs(this.orbitYaw)))
    const lookX = bike.position.x + this.camSway * 0.15
    this.cameraTarget.set(lookX, preset.targetY, lookZ)
    this.camera.lookAt(this.cameraTarget)
    // Gentle horizon roll while carving lanes when not orbiting freely
    if (Math.abs(this.orbitYaw) < 0.08 && !this.reducedMotion) {
      this.camera.rotateZ(-this.steer * 0.042)
    }

    this.world.scene.updateMatrixWorld()
    this.renderer.render(this.world.scene, this.camera)
  }

  private spawnTraffic(): void {
    if (this.mode !== 'playing') return
    const available: VehicleKind[] = []
    if (this.world.trafficTemplates.has('sedan')) available.push('sedan')
    if (this.world.trafficTemplates.has('suv')) available.push('suv')
    if (this.world.trafficTemplates.has('truck')) available.push('truck')
    if (!available.length) return

    const lane = Math.floor(this.random() * LANES.length)
    const z = CONFIG.traffic.spawnZMin - this.random() * CONFIG.traffic.spawnZSpread
    if (this.traffic.some(car => car.lane === lane && Math.abs(car.z - z) < 20)) return

    const kind = available[Math.floor(this.random() * available.length)]
    const model = this.world.trafficTemplates.get(kind)!.clone(true)
    const carSpeed = CONFIG.traffic.speedMin + this.random() * CONFIG.traffic.speedSpread
    const phase = this.random() * Math.PI * 2
    const weave = this.random() < 0.42 ? 0.14 + this.random() * 0.3 : 0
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
      const wave = Math.sin(this.run.elapsed * 0.72 + car.phase) * car.weave
      car.x = LANES[car.lane] + wave
      car.model.position.set(car.x, 0, car.z)
      car.model.rotation.y = wave * 0.06

      const lateralGap = Math.abs(car.x - relativeX)
      if (Math.abs(car.z - 0.7) < spec.hitZ && lateralGap < spec.hitX) {
        this.damage('traffic')
        car.scored = true
        car.passed = true
      } else if (!car.scored && oldZ < 3.6 && car.z >= 3.6) {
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
    if (!this.reducedMotion) this.cameraShake = Math.max(this.cameraShake, 0.34)
    const point = new THREE.Vector3(car.x, 1.65, 1.0)
    this.hooks.popup(`NEAR MISS +${result.points} ×${this.run.multiplier}`, this.project(point), 'score')
    this.audioAsset('near', AUDIO_URLS.nearMiss, 0.78, 1.06)
  }

  private damage(source: 'traffic' | 'rail'): void {
    if (this.mode !== 'playing') return
    const invuln = source === 'rail' ? CONFIG.run.railInvulnerable : CONFIG.run.invulnerable
    const res = applyDamage(this.run, invuln)
    if (!res.hurt) return
    this.run = res.state
    this.speed = Math.max(CONFIG.bike.minSpeed, this.speed - (source === 'rail' ? 42 : 58))
    this.lateralVelocity *= -0.34
    this.cameraShake = source === 'rail' ? 0.6 : 1.0
    this.hooks.hurt()
    this.hooks.popup(source === 'rail' ? 'RAIL STRIKE' : 'IMPACT', this.project(new THREE.Vector3(this.x, 1.15, 0.4)), 'hurt')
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
      this.engineLoop = this.audio.playBuffer(engine, 'sfx', true, 0.34)
      this.highwayLoop = this.audio.playBuffer(highway, 'music', true, 0.48)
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
        0.72 + Math.max(0, this.speed) / 180,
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

function fitTraffic(source: THREE.Object3D, length: number, height: number, rotateY: number): THREE.Object3D {
  const model = source.clone(true)
  model.rotation.y = rotateY
  model.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(model)
  const size = box.getSize(new THREE.Vector3())
  const center = box.getCenter(new THREE.Vector3())
  const scale = length / Math.max(0.01, size.z)
  model.scale.setScalar(scale)
  model.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale)
  model.traverse(obj => {
    const mesh = obj as THREE.Mesh
    if (!mesh.isMesh) return
    mesh.castShadow = true
    mesh.receiveShadow = true
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    for (const mat of mats) {
      const std = mat as THREE.MeshStandardMaterial
      if (std && 'envMapIntensity' in std) std.envMapIntensity = 1.45
    }
  })
  const wrapper = new THREE.Group()
  wrapper.add(model)

  // Subtle glowing red taillights on rear face (+Z in world because traffic drives away toward -Z!)
  const tailY = height * 0.48
  const tailGeo = new THREE.BoxGeometry(0.32, 0.11, 0.06)
  const tailMat = new THREE.MeshBasicMaterial({ color: '#ff2b3a' })
  for (const tx of [-0.62, 0.62]) {
    const lamp = new THREE.Mesh(tailGeo, tailMat)
    lamp.position.set(tx, tailY, length * 0.49)
    wrapper.add(lamp)
  }
  return wrapper
}
