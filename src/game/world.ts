import * as THREE from 'three'
import { Assets, assetUrl } from '../engine/assets'

export const LANES = [-5.25, -1.75, 1.75, 5.25] as const
export const ROAD_HALF_WIDTH = 7.2
const SCROLL_LENGTH = 270
const WRAP_FRONT_Z = -236
const WRAP_BACK_Z = 34

const CITY_MODEL_SPECS = [
  { key: 'storefront', path: 'assets/models/city/downtown-storefront-row.glb', height: 11.5, depthX: 11.5 },
  { key: 'commercial', path: 'assets/models/city/modern-commercial-building.glb', height: 18.0, depthX: 12.5 },
  { key: 'apartment', path: 'assets/models/city/modern-apartment-building.glb', height: 22.0, depthX: 12.5 },
  { key: 'glassOffice', path: 'assets/models/city/glass-office-building.glb', height: 28.0, depthX: 14.0 },
  { key: 'aptTower', path: 'assets/models/city/apartment-tower-block.glb', height: 32.0, depthX: 14.0 },
  { key: 'officeSky', path: 'assets/models/city/modern-office-skyscraper.glb', height: 42.0, depthX: 16.0 },
  { key: 'glassSky', path: 'assets/models/city/glass-skyscraper-tower.glb', height: 48.0, depthX: 14.0 },
] as const

const PROP_MODEL_SPECS = [
  { key: 'streetlight', path: 'assets/models/props/modern-led-street-light.glb' },
  { key: 'guardrail', path: 'assets/models/props/steel-highway-guardrail.glb' },
  { key: 'barrier', path: 'assets/models/props/concrete-jersey-barrier.glb' },
  { key: 'linden', path: 'assets/models/props/linden-tree.glb' },
  { key: 'elm', path: 'assets/models/props/elm-tree.glb' },
  { key: 'billboard', path: 'assets/models/props/billboard.glb' },
] as const

type ScrollEntry = {
  obj: THREE.Object3D
  wrapBackZ: number
  scrollLength: number
}

/**
 * Modern golden-hour / twilight urban expressway with real CC0 GLB skyscrapers,
 * apartments, guardrails, streetlights, trees, billboards, overpasses, and
 * Poly Haven PBR asphalt / concrete / sunset HDRI environment lighting.
 */
export class World {
  readonly scene = new THREE.Scene()
  readonly motorcycle = new THREE.Group()
  readonly trafficTemplates = new Map<'sedan' | 'truck' | 'suv', THREE.Object3D>()
  readonly brakeLightMat: THREE.MeshStandardMaterial
  readonly tailLightGlow: THREE.MeshBasicMaterial
  private readonly sun: THREE.DirectionalLight
  private readonly scrollables: ScrollEntry[] = []
  private readonly turnoffs: { side: -1 | 1; obj: THREE.Object3D; label: string }[] = []
  private readonly roadTextures: THREE.Texture[] = []
  private readonly concreteTextures: THREE.Texture[] = []
  private envRT?: THREE.WebGLRenderTarget
  private roadOffset = 0
  private readonly concreteMat: THREE.MeshStandardMaterial
  private readonly roadMat: THREE.MeshStandardMaterial
  private readonly stripeMat: THREE.MeshStandardMaterial
  private readonly steelMat: THREE.MeshStandardMaterial
  private builtCity = false

  constructor(private readonly maxAnisotropy = 4) {
    // Golden-hour twilight sky backdrop + rich atmospheric depth haze
    this.scene.background = new THREE.Color('#1d2534')
    this.scene.fog = new THREE.FogExp2('#272e3e', 0.0056)

    // Strictly 2 real-time lights for smooth 60 FPS mobile GPUs: 1 Hemisphere + 1 Directional Sun
    this.scene.add(new THREE.HemisphereLight('#ffd2a6', '#22314d', 1.05))

    this.sun = new THREE.DirectionalLight('#ffb06c', 2.25)
    this.sun.position.set(-48, 32, 24)
    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(1024, 1024)
    this.sun.shadow.camera.left = -18
    this.sun.shadow.camera.right = 18
    this.sun.shadow.camera.top = 24
    this.sun.shadow.camera.bottom = -14
    this.sun.shadow.camera.near = 2
    this.sun.shadow.camera.far = 120
    this.sun.shadow.bias = -0.0004
    this.sun.shadow.normalBias = 0.02
    this.scene.add(this.sun, this.sun.target)

    // Base PBR materials upgraded in place when Poly Haven textures finish loading
    this.roadMat = new THREE.MeshStandardMaterial({
      color: '#4f5359',
      roughness: 0.72,
      metalness: 0.08,
      envMapIntensity: 0.85,
    })
    this.concreteMat = new THREE.MeshStandardMaterial({
      color: '#7a7e84',
      roughness: 0.88,
      metalness: 0.04,
      envMapIntensity: 0.65,
    })
    this.stripeMat = new THREE.MeshStandardMaterial({
      color: '#ecece4',
      roughness: 0.62,
      metalness: 0.04,
      emissive: '#383832',
      emissiveIntensity: 0.16,
    })
    this.steelMat = new THREE.MeshStandardMaterial({
      color: '#8f969e',
      roughness: 0.42,
      metalness: 0.78,
      envMapIntensity: 1.25,
    })

    // Motorcycle LED headlight + reactive taillight/brake glow attached to player bike rig
    this.brakeLightMat = new THREE.MeshStandardMaterial({
      color: '#ff2436',
      emissive: '#ff1f30',
      emissiveIntensity: 2.0,
      roughness: 0.25,
    })
    this.tailLightGlow = new THREE.MeshBasicMaterial({
      color: '#ff2a3c',
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    this.attachBikeLights()
    this.buildRoadSurface()
    this.scene.add(this.motorcycle)
  }

  /**
   * Load Poly Haven sunset HDRI (PMREM environment reflections), Asphalt & Concrete PBR sets,
   * and all real CC0 city/prop GLB models. Returns filenames of any failed assets.
   */
  async loadEnvironment(
    renderer: THREE.WebGLRenderer,
    assets: Assets,
    onProgress?: (fraction: number) => void,
  ): Promise<string[]> {
    const failed: string[] = []
    const totalTasks = 1 + 2 + CITY_MODEL_SPECS.length + PROP_MODEL_SPECS.length
    let done = 0
    const tick = () => onProgress?.(++done / totalTasks)

    // 1. Sunset Highway Bridge HDRI -> PMREMGenerator reflections + crisp sky background
    const hdrTask = assets
      .hdr(assetUrl('assets/hdri/highway_bridge_sunset_1k.hdr'))
      .then(hdrTex => {
        hdrTex.mapping = THREE.EquirectangularReflectionMapping
        const pmrem = new THREE.PMREMGenerator(renderer)
        pmrem.compileEquirectangularShader()
        this.envRT?.dispose()
        this.envRT = pmrem.fromEquirectangular(hdrTex)
        this.scene.environment = this.envRT.texture
        this.scene.background = hdrTex
        this.scene.backgroundBlurriness = 0.04
        this.scene.backgroundIntensity = 0.62
        this.scene.environmentIntensity = 0.78
        pmrem.dispose()
      })
      .catch(err => {
        failed.push('highway_bridge_sunset_1k.hdr')
        console.warn('Could not load sunset HDRI; using fallback sky gradient.', err)
      })
      .finally(tick)

    // 2. Poly Haven Asphalt PBR texture set (map + normal + roughness + ao)
    const asphaltTask = Promise.all([
      assets.texture(assetUrl('assets/textures/asphalt/albedo.jpg'), { color: true, repeatX: 2, repeatY: 42, anisotropy: this.maxAnisotropy }),
      assets.texture(assetUrl('assets/textures/asphalt/normal.jpg'), { color: false, repeatX: 2, repeatY: 42, anisotropy: this.maxAnisotropy }),
      assets.texture(assetUrl('assets/textures/asphalt/roughness.jpg'), { color: false, repeatX: 2, repeatY: 42, anisotropy: this.maxAnisotropy }),
      assets.texture(assetUrl('assets/textures/asphalt/ao.jpg'), { color: false, repeatX: 2, repeatY: 42, anisotropy: this.maxAnisotropy }),
    ])
      .then(([map, normalMap, roughnessMap, aoMap]) => {
        this.roadMat.map = map
        this.roadMat.normalMap = normalMap
        this.roadMat.normalScale.set(1.15, 1.15)
        this.roadMat.roughnessMap = roughnessMap
        this.roadMat.aoMap = aoMap
        this.roadMat.aoMapIntensity = 0.7
        this.roadMat.color.set('#b8bec7')
        this.roadMat.roughness = 0.88
        this.roadMat.needsUpdate = true
        this.roadTextures.push(map, normalMap, roughnessMap, aoMap)
      })
      .catch(err => {
        failed.push('asphalt-pbr')
        console.warn('Could not load asphalt PBR textures.', err)
      })
      .finally(tick)

    // 3. Poly Haven Concrete PBR texture set (sidewalks, curbs, overpass concrete)
    const concreteTask = Promise.all([
      assets.texture(assetUrl('assets/textures/concrete/albedo.jpg'), { color: true, repeatX: 12, repeatY: 46, anisotropy: this.maxAnisotropy }),
      assets.texture(assetUrl('assets/textures/concrete/normal.jpg'), { color: false, repeatX: 12, repeatY: 46, anisotropy: this.maxAnisotropy }),
      assets.texture(assetUrl('assets/textures/concrete/roughness.jpg'), { color: false, repeatX: 12, repeatY: 46, anisotropy: this.maxAnisotropy }),
    ])
      .then(([map, normalMap, roughnessMap]) => {
        this.concreteMat.map = map
        this.concreteMat.normalMap = normalMap
        this.concreteMat.normalScale.set(0.85, 0.85)
        this.concreteMat.roughnessMap = roughnessMap
        this.concreteMat.color.set('#cfd4da')
        this.concreteMat.needsUpdate = true
        this.concreteTextures.push(map, normalMap, roughnessMap)
      })
      .catch(err => {
        failed.push('concrete-pbr')
        console.warn('Could not load concrete PBR textures.', err)
      })
      .finally(tick)

    // 4. Real CC0 city building GLBs
    const cityTemplates = new Map<string, THREE.Object3D>()
    const cityTasks = CITY_MODEL_SPECS.map(spec =>
      assets
        .gltf(assetUrl(spec.path))
        .then(gltf => {
          const tpl = normalizeAsset(gltf.scene, {
            height: spec.height,
            envIntensity: 0.9,
            castShadow: false,
            receiveShadow: false,
            anisotropy: this.maxAnisotropy,
          })
          cityTemplates.set(spec.key, tpl)
        })
        .catch(err => {
          failed.push(spec.path.split('/').pop() ?? spec.key)
          console.warn(`Could not load city model ${spec.path}.`, err)
        })
        .finally(tick),
    )

    // 5. Real CC0 highway props & urban tree GLBs
    const propTemplates = new Map<string, THREE.Object3D>()
    const propTasks = PROP_MODEL_SPECS.map(spec =>
      assets
        .gltf(assetUrl(spec.path))
        .then(gltf => {
          propTemplates.set(spec.key, gltf.scene)
        })
        .catch(err => {
          failed.push(spec.path.split('/').pop() ?? spec.key)
          console.warn(`Could not load prop model ${spec.path}.`, err)
        })
        .finally(tick),
    )

    await Promise.all([hdrTask, asphaltTask, concreteTask, ...cityTasks, ...propTasks])

    if (!this.builtCity) {
      this.builtCity = true
      this.populateCityCorridor(cityTemplates, propTemplates)
      this.buildOverpasses()
    }
    return failed
  }

  setShadowMapSize(size: number): void {
    if (this.sun.shadow.mapSize.x === size) return
    this.sun.shadow.mapSize.set(size, size)
    this.sun.shadow.map?.dispose()
    this.sun.shadow.map = null
  }

  setLobbyLighting(isLobby: boolean): void {
    this.scene.backgroundBlurriness = isLobby ? 0.08 : 0.015
  }

  /** Returns active open urban side-street intersection near world z, if any. */
  getTurnoffAt(bikeZ = 0.7): { side: -1 | 1; strength: number; label: string } | null {
    for (const t of this.turnoffs) {
      const dz = Math.abs(t.obj.position.z - bikeZ)
      if (dz < 11.5) {
        const strength = Math.max(0, 1 - dz / 11.5)
        return { side: t.side, strength, label: t.label }
      }
    }
    return null
  }

  setBrakeLight(braking: boolean): void {
    this.brakeLightMat.emissiveIntensity = braking ? 5.5 : 1.8
    this.tailLightGlow.opacity = braking ? 0.72 : 0.28
  }

  updateRoad(dt: number, speedKmh: number): void {
    const roll = (Math.max(0, speedKmh) / 3.6) * dt
    this.roadOffset += roll
    for (const tex of this.roadTextures) {
      tex.offset.y = (this.roadOffset * 0.115) % 1
    }
    for (const tex of this.concreteTextures) {
      tex.offset.y = (this.roadOffset * 0.125) % 1
    }
    for (let i = 0; i < this.scrollables.length; i += 1) {
      const entry = this.scrollables[i]
      entry.obj.position.z += roll
      if (entry.obj.position.z > entry.wrapBackZ) {
        entry.obj.position.z -= entry.scrollLength
      }
    }
  }

  private addScrollable(obj: THREE.Object3D, wrapBackZ = WRAP_BACK_Z, scrollLength = SCROLL_LENGTH): void {
    this.scene.add(obj)
    this.scrollables.push({ obj, wrapBackZ, scrollLength })
  }

  private attachBikeLights(): void {
    // Remember: bike group is rotated Y = Math.PI/2 so local +X is forward down -Z!
    const headHalo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowSpriteTexture('#fff4da', '#ffd28e'),
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    )
    headHalo.position.set(0.96, 0.94, 0)
    headHalo.scale.set(0.68, 0.68, 1)
    this.motorcycle.add(headHalo)

    // Subtle ground light wash ahead of front tire (soft radial decal on asphalt — zero hard cone edges!)
    const pool = new THREE.Mesh(
      new THREE.PlaneGeometry(3.2, 8.8),
      new THREE.MeshBasicMaterial({
        map: glowSpriteTexture('rgba(255,232,186,0.42)', 'rgba(255,196,120,0.0)'),
        transparent: true,
        opacity: 0.35,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    )
    pool.rotation.x = -Math.PI / 2
    pool.rotation.z = Math.PI / 2
    pool.position.set(5.2, 0.02, 0)
    this.motorcycle.add(pool)

    // Snug LED brake bar + soft radial red glow sprite tucked inside rear fender
    const tailBar = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.045, 0.22), this.brakeLightMat)
    tailBar.position.set(-0.98, 0.99, 0)
    this.motorcycle.add(tailBar)

    const tailHalo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowSpriteTexture('#ff4d5a', '#ff1a2c'),
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    )
    tailHalo.position.set(-1.02, 0.99, 0)
    tailHalo.scale.set(0.62, 0.36, 1)
    this.motorcycle.add(tailHalo)
    this.tailLightGlow.opacity = 0.35

    // Grounded contact shadow directly beneath the tires
    const contactCanvas = document.createElement('canvas')
    contactCanvas.width = 64
    contactCanvas.height = 128
    const ctx = contactCanvas.getContext('2d')!
    const grad = ctx.createRadialGradient(32, 64, 4, 32, 64, 52)
    grad.addColorStop(0, 'rgba(0,0,0,0.72)')
    grad.addColorStop(0.55, 'rgba(0,0,0,0.32)')
    grad.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, 64, 128)
    const shadowTex = new THREE.CanvasTexture(contactCanvas)
    const contactShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.15, 2.55),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }),
    )
    contactShadow.rotation.x = -Math.PI / 2
    contactShadow.rotation.z = Math.PI / 2
    contactShadow.position.set(0, 0.015, 0)
    this.motorcycle.add(contactShadow)
  }

  private buildRoadSurface(): void {
    // Wide urban ground deck beneath sidewalks & skyscrapers (no green grass anywhere)
    const cityDeck = new THREE.Mesh(
      new THREE.PlaneGeometry(340, 440),
      new THREE.MeshStandardMaterial({ color: '#262b33', roughness: 0.92, metalness: 0.05 }),
    )
    cityDeck.rotation.x = -Math.PI / 2
    cityDeck.position.set(0, -0.08, -145)
    this.scene.add(cityDeck)

    // 4-lane asphalt deck with real Poly Haven PBR maps + uv2 for aoMap
    const roadGeo = new THREE.PlaneGeometry(ROAD_HALF_WIDTH * 2, 420)
    roadGeo.setAttribute('uv2', roadGeo.attributes.uv)
    const asphalt = new THREE.Mesh(roadGeo, this.roadMat)
    asphalt.rotation.x = -Math.PI / 2
    asphalt.position.set(0, 0, -145)
    asphalt.receiveShadow = true
    this.scene.add(asphalt)

    // Subtle tire wear & oil-sheen strips along all 4 lane centers (high-speed realism)
    const wearCanvas = tireWearTexture()
    const wearMat = new THREE.MeshBasicMaterial({
      map: wearCanvas,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    })
    const wearMesh = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_HALF_WIDTH * 2, 420), wearMat)
    wearMesh.rotation.x = -Math.PI / 2
    wearMesh.position.set(0, 0.008, -145)
    this.scene.add(wearMesh)

    // Crisp solid shoulder lines
    const edgeGeo = new THREE.PlaneGeometry(0.16, 420)
    for (const x of [-6.95, 6.95]) {
      const edge = new THREE.Mesh(edgeGeo, this.stripeMat)
      edge.rotation.x = -Math.PI / 2
      edge.position.set(x, 0.015, -145)
      this.scene.add(edge)
    }

    // Center double-amber divider between inner lanes gives authentic urban expressway contrast
    const amberStripe = new THREE.MeshStandardMaterial({
      color: '#e5b34c',
      roughness: 0.58,
      emissive: '#3e2d0c',
      emissiveIntensity: 0.2,
    })
    const doubleGeo = new THREE.PlaneGeometry(0.1, 420)
    for (const dx of [-0.14, 0.14]) {
      const dLine = new THREE.Mesh(doubleGeo, amberStripe)
      dLine.rotation.x = -Math.PI / 2
      dLine.position.set(dx, 0.015, -145)
      this.scene.add(dLine)
    }

    // Scrolling dashed white lane markers at x = -3.5 and +3.5
    const stripeGeo = new THREE.PlaneGeometry(0.14, 4.2)
    for (const x of [-3.5, 3.5]) {
      for (let z = WRAP_FRONT_Z; z < WRAP_BACK_Z; z += 10) {
        const stripe = new THREE.Mesh(stripeGeo, this.stripeMat)
        stripe.rotation.x = -Math.PI / 2
        stripe.position.set(x, 0.016, z)
        this.addScrollable(stripe)
      }
    }

    // Raised concrete sidewalks & curbs flanking both sides of the asphalt
    const curbGeo = new THREE.BoxGeometry(0.46, 0.22, 420)
    const walkGeo = new THREE.BoxGeometry(56, 0.22, 420)
    for (const side of [-1, 1]) {
      const curb = new THREE.Mesh(curbGeo, this.concreteMat)
      curb.position.set(side * (ROAD_HALF_WIDTH + 0.23), 0.11, -145)
      this.scene.add(curb)

      const walk = new THREE.Mesh(walkGeo, this.concreteMat)
      walk.position.set(side * (ROAD_HALF_WIDTH + 28.46), 0.11, -145)
      this.scene.add(walk)
    }

    // Periodic recessed drainage grates along inner asphalt gutter
    const grateGeo = new THREE.PlaneGeometry(0.42, 0.92)
    const grateMat = new THREE.MeshStandardMaterial({
      color: '#2c3036',
      roughness: 0.45,
      metalness: 0.85,
      map: drainageGrateTexture(),
    })
    for (const side of [-1, 1]) {
      for (let z = WRAP_FRONT_Z; z < WRAP_BACK_Z; z += 24) {
        const grate = new THREE.Mesh(grateGeo, grateMat)
        grate.rotation.x = -Math.PI / 2
        grate.position.set(side * 6.62, 0.014, z)
        this.addScrollable(grate)
      }
    }
  }

  private populateCityCorridor(
    cityTemplates: Map<string, THREE.Object3D>,
    propTemplates: Map<string, THREE.Object3D>,
  ): void {
    const rand = seeded(20261222)
    // Open urban side-street intersections where guardrails & buildings open cleanly
    const turnoffDefs: { side: -1 | 1; z: number; label: string }[] = [
      { side: 1, z: -56, label: 'EAST AVE' },
      { side: -1, z: -168, label: 'WEST BLVD' },
    ]
    const isNearTurnoff = (side: number, z: number, pad = 12) =>
      turnoffDefs.some(t => t.side === side && Math.abs(t.z - z) < pad)

    const crossRoadMat = new THREE.MeshStandardMaterial({
      color: '#3c4149',
      roughness: 0.85,
      metalness: 0.04,
      envMapIntensity: 0.4,
    })
    const crossGeo = new THREE.PlaneGeometry(46, 13.5)
    const walkStripeGeo = new THREE.PlaneGeometry(0.9, 2.4)
    for (const def of turnoffDefs) {
      const group = new THREE.Group()
      const road = new THREE.Mesh(crossGeo, crossRoadMat)
      road.rotation.x = -Math.PI / 2
      road.position.set(def.side * (ROAD_HALF_WIDTH + 22.8), 0.24, 0)
      group.add(road)

      for (let i = -2; i <= 2; i += 1) {
        const stripe = new THREE.Mesh(walkStripeGeo, this.stripeMat)
        stripe.rotation.x = -Math.PI / 2
        stripe.position.set(def.side * (ROAD_HALF_WIDTH + 2.2), 0.255, i * 2.1)
        group.add(stripe)
      }

      const arrowMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(3.2, 6.4),
        new THREE.MeshBasicMaterial({ map: turnArrowTexture(def.side), transparent: true, depthWrite: false, opacity: 0.85 }),
      )
      arrowMesh.rotation.x = -Math.PI / 2
      arrowMesh.position.set(def.side * 5.2, 0.03, 9.0)
      group.add(arrowMesh)

      group.position.set(0, 0, def.z)
      this.addScrollable(group)
      this.turnoffs.push({ side: def.side, obj: group, label: def.label })
    }

    // 1. Continuous steel highway guardrails (open cleanly at intersections)
    const railSrc = propTemplates.get('guardrail')
    if (railSrc) {
      const railLeft = normalizeAsset(railSrc, { lengthZ: 11.8, envIntensity: 0.9, castShadow: false, receiveShadow: false, rotateY: Math.PI / 2, anisotropy: this.maxAnisotropy })
      const railRight = normalizeAsset(railSrc, { lengthZ: 11.8, envIntensity: 0.9, castShadow: false, receiveShadow: false, rotateY: -Math.PI / 2, anisotropy: this.maxAnisotropy })
      for (const side of [-1, 1]) {
        const unit = side < 0 ? railLeft : railRight
        for (let z = WRAP_FRONT_Z; z < WRAP_BACK_Z; z += 11.25) {
          if (isNearTurnoff(side, z, 11.5)) continue
          const seg = unit.clone(true)
          seg.scale.y = 0.22
          seg.position.set(side * 7.62, 0.2, z)
          this.addScrollable(seg)
        }
      }
    } else {
      for (const side of [-1, 1]) {
        const beam = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.65, 420), this.steelMat)
        beam.position.set(side * 7.62, 0.56, -145)
        this.scene.add(beam)
      }
    }

    // 2. Modern overhanging LED streetlights + emissive lamp heads
    const lampSrc = propTemplates.get('streetlight')
    const lampGlowGeo = new THREE.BoxGeometry(0.95, 0.08, 0.32)
    const lampGlowMat = new THREE.MeshBasicMaterial({ color: '#ffe6bd' })
    const lampHaloTex = glowSpriteTexture()
    const lampHaloMat = new THREE.SpriteMaterial({
      map: lampHaloTex,
      color: '#ffd28e',
      transparent: true,
      opacity: 0.6,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })

    if (lampSrc) {
      const lampLeft = normalizeAsset(lampSrc, { height: 7.8, envIntensity: 0.8, castShadow: false, receiveShadow: false, rotateY: Math.PI / 2, anisotropy: this.maxAnisotropy })
      const lampRight = normalizeAsset(lampSrc, { height: 7.8, envIntensity: 0.8, castShadow: false, receiveShadow: false, rotateY: -Math.PI / 2, anisotropy: this.maxAnisotropy })
      for (const side of [-1, 1]) {
        for (let z = -231.8; z < WRAP_BACK_Z; z += 36) {
          const group = new THREE.Group()
          const pole = (side < 0 ? lampLeft : lampRight).clone(true)
          group.add(pole)

          const lens = new THREE.Mesh(lampGlowGeo, lampGlowMat)
          lens.position.set(side < 0 ? 3.2 : -3.2, 7.32, 0)
          group.add(lens)

          const halo = new THREE.Sprite(lampHaloMat)
          halo.position.set(side < 0 ? 3.2 : -3.2, 7.22, 0)
          halo.scale.set(3.8, 3.8, 1)
          group.add(halo)

          group.position.set(side * 9.55, 0.22, z)
          this.addScrollable(group)
        }
      }
    }

    // 3. Realistic urban trees (linden & elm) in concrete planters
    const treeTemplates: THREE.Object3D[] = []
    if (propTemplates.has('linden')) treeTemplates.push(normalizeAsset(propTemplates.get('linden')!, { height: 8.2, envIntensity: 0.6, castShadow: false, receiveShadow: false, anisotropy: this.maxAnisotropy }))
    if (propTemplates.has('elm')) treeTemplates.push(normalizeAsset(propTemplates.get('elm')!, { height: 8.8, envIntensity: 0.6, castShadow: false, receiveShadow: false, anisotropy: this.maxAnisotropy }))
    const planterGeo = new THREE.BoxGeometry(2.1, 0.34, 2.1)
    if (treeTemplates.length > 0) {
      for (const side of [-1, 1]) {
        for (let i = 0; i < 6; i += 1) {
          const z = -218 + i * 44
          if (isNearTurnoff(side, z, 13)) continue
          const group = new THREE.Group()
          const planter = new THREE.Mesh(planterGeo, this.concreteMat)
          planter.position.y = 0.17
          group.add(planter)

          const tpl = treeTemplates[Math.floor(rand() * treeTemplates.length)]
          const tree = tpl.clone(true)
          const sc = 0.85 + rand() * 0.24
          tree.scale.multiplyScalar(sc)
          tree.rotation.y = rand() * Math.PI * 2
          tree.position.y = 0.26
          group.add(tree)

          group.position.set(side * 10.6, 0.22, z)
          this.addScrollable(group)
        }
      }
    }

    // 4. Roadside digital billboards
    const bbSrc = propTemplates.get('billboard')
    if (bbSrc) {
      const bbTpl = normalizeAsset(bbSrc, { height: 11.2, envIntensity: 0.8, castShadow: false, receiveShadow: false, anisotropy: this.maxAnisotropy })
      const adTitles = [
        { top: 'APEX MOTORSPORT', sub: 'TURBO SYNTHETIC 10W-50', bg: '#111827', accent: '#10b981' },
        { top: 'METRO EXPRESS', sub: 'DOWNTOWN EXIT 04 • 1.2 KM', bg: '#0f172a', accent: '#f59e0b' },
      ]
      const bbPlacements = [
        { side: -1, z: -78, ad: 0 },
        { side: 1, z: -186, ad: 1 },
      ]
      for (const bp of bbPlacements) {
        const group = new THREE.Group()
        group.add(bbTpl.clone(true))
        const adTex = billboardTexture(adTitles[bp.ad])
        const screen = new THREE.Mesh(
          new THREE.PlaneGeometry(7.2, 3.6),
          new THREE.MeshBasicMaterial({ map: adTex }),
        )
        screen.position.set(0, 8.6, 0.96)
        group.add(screen)
        group.rotation.y = bp.side < 0 ? 0.22 : -0.22
        group.position.set(bp.side * 13.8, 0.22, bp.z)
        this.addScrollable(group)
      }
    }

    // 5. Concrete Jersey barriers guarding overpass zones
    const barrierSrc = propTemplates.get('barrier')
    if (barrierSrc) {
      const barTpl = normalizeAsset(barrierSrc, { lengthZ: 3.1, envIntensity: 0.6, castShadow: false, receiveShadow: false, rotateY: Math.PI / 2, anisotropy: this.maxAnisotropy })
      barTpl.scale.y = 0.72
      for (const zBase of [-102, -236]) {
        for (const side of [-1, 1]) {
          for (const dz of [-3.2, 0.4]) {
            const b = barTpl.clone(true)
            b.position.set(side * 8.95, 0.22, zBase + dz)
            this.addScrollable(b)
          }
        }
      }
    }

    // 6. Modern city buildings (reduced draw calls + uniform scale so glass skyscraper UVs never stretch)
    const innerPool = CITY_MODEL_SPECS.map(s => cityTemplates.get(s.key)).filter((v): v is THREE.Object3D => Boolean(v))
    const tallPool = [cityTemplates.get('officeSky'), cityTemplates.get('glassSky'), cityTemplates.get('aptTower'), cityTemplates.get('glassOffice')].filter((v): v is THREE.Object3D => Boolean(v))

    if (innerPool.length > 0) {
      for (const side of [-1, 1]) {
        for (let i = 0; i < 8; i += 1) {
          const z = WRAP_FRONT_Z + 16 + i * 33.5
          if (isNearTurnoff(side, z, 15)) continue
          const tpl = innerPool[(i * 3 + (side > 0 ? 2 : 0)) % innerPool.length]
          const building = tpl.clone(true)
          const sc = 0.96 + rand() * 0.14
          building.scale.multiplyScalar(sc)
          building.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2
          building.position.set(side * (23.5 + rand() * 2.5), 0.22, z)
          this.addScrollable(building)
        }
      }
    }

    if (tallPool.length > 0) {
      for (const side of [-1, 1]) {
        for (let i = 0; i < 3; i += 1) {
          const z = WRAP_FRONT_Z + 32 + i * 86
          if (isNearTurnoff(side, z, 18)) continue
          const tpl = tallPool[(i + (side > 0 ? 1 : 0)) % tallPool.length]
          const tower = tpl.clone(true)
          tower.scale.multiplyScalar(1.18 + rand() * 0.14)
          tower.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2
          tower.position.set(side * 44, 0.22, z)
          this.addScrollable(tower)
        }
      }
    }
  }

  private buildOverpasses(): void {
    // Raised concrete highway overpasses so overhead gantry signs clear the top-center HUD timer pill
    const signs = [
      { left: 'APEX LANE', right: 'DOWNTOWN  EXIT 4', sub: 'EXPRESSWAY  •  120 KM/H' },
      { left: 'HARBOR BRIDGE', right: 'MIDTOWN  2.4 KM', sub: 'KEEP CLEAR • ALL LANES' },
    ]
    const deckGeo = new THREE.BoxGeometry(36, 1.35, 7.6)
    const railGeo = new THREE.BoxGeometry(36, 1.05, 0.38)
    const pierGeo = new THREE.BoxGeometry(1.8, 9.6, 3.8)
    const girderGeo = new THREE.BoxGeometry(36, 0.45, 0.55)
    const signBoardGeo = new THREE.BoxGeometry(11.6, 2.45, 0.28)
    const frameMat = new THREE.MeshStandardMaterial({ color: '#1b222c', roughness: 0.5, metalness: 0.7 })

    const overpassZs = [-102, -236]
    overpassZs.forEach((z, idx) => {
      const group = new THREE.Group()

      const deck = new THREE.Mesh(deckGeo, this.concreteMat)
      deck.position.set(0, 9.25, 0)
      group.add(deck)

      for (const rz of [-3.65, 3.65]) {
        const parapet = new THREE.Mesh(railGeo, this.concreteMat)
        parapet.position.set(0, 10.35, rz)
        group.add(parapet)
      }

      for (const gz of [-2.2, 0, 2.2]) {
        const girder = new THREE.Mesh(girderGeo, this.steelMat)
        girder.position.set(0, 8.42, gz)
        group.add(girder)
      }

      for (const side of [-1, 1]) {
        const pier = new THREE.Mesh(pierGeo, this.concreteMat)
        pier.position.set(side * 10.6, 4.5, 0)
        group.add(pier)
      }

      // Crisp illuminated overhead highway gantry sign raised above HUD pill line-of-sight
      const backing = new THREE.Mesh(signBoardGeo, frameMat)
      backing.position.set(0, 10.75, 3.98)
      group.add(backing)

      const signFace = new THREE.Mesh(
        new THREE.PlaneGeometry(11.2, 2.15),
        new THREE.MeshBasicMaterial({ map: highwaySignTexture(signs[idx % signs.length]) }),
      )
      signFace.position.set(0, 10.75, 4.14)
      group.add(signFace)

      const lightStrip = new THREE.Mesh(
        new THREE.PlaneGeometry(12, 0.25),
        new THREE.MeshBasicMaterial({ color: '#ffe0ad' }),
      )
      lightStrip.rotation.x = Math.PI / 2
      lightStrip.position.set(0, 8.54, 0)
      group.add(lightStrip)

      group.position.set(0, 0, z)
      this.addScrollable(group)
    })
  }
}

/** Scale and ground-align an imported GLB so its base touches y = 0 cleanly with crisp mipmaps & anisotropy. */
function normalizeAsset(
  source: THREE.Object3D,
  opts: { height?: number; lengthZ?: number; envIntensity?: number; castShadow?: boolean; receiveShadow?: boolean; rotateY?: number; anisotropy?: number },
): THREE.Object3D {
  const inner = source.clone(true)
  if (opts.rotateY) inner.rotation.y = opts.rotateY
  inner.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(inner)
  const size = box.getSize(new THREE.Vector3())
  const center = box.getCenter(new THREE.Vector3())

  let scale = 1
  if (opts.height) scale = opts.height / Math.max(0.01, size.y)
  else if (opts.lengthZ) scale = opts.lengthZ / Math.max(0.01, size.z)

  inner.scale.setScalar(scale)
  inner.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale)
  const aniso = Math.min(8, Math.max(1, opts.anisotropy ?? 4))
  inner.traverse(obj => {
    const mesh = obj as THREE.Mesh
    if (!mesh.isMesh) return
    mesh.castShadow = opts.castShadow ?? false
    mesh.receiveShadow = opts.receiveShadow ?? false
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    for (const mat of mats) {
      const std = mat as THREE.MeshStandardMaterial
      if (!std) continue
      if ('envMapIntensity' in std && opts.envIntensity !== undefined) {
        std.envMapIntensity = opts.envIntensity
      }
      for (const tex of [std.map, std.normalMap, std.roughnessMap, std.metalnessMap, std.emissiveMap]) {
        if (!tex) continue
        tex.anisotropy = aniso
        tex.generateMipmaps = true
        tex.minFilter = THREE.LinearMipmapLinearFilter
        tex.magFilter = THREE.LinearFilter
        tex.needsUpdate = true
      }
    }
  })
  const root = new THREE.Group()
  root.add(inner)
  return root
}

export function buildFallbackMotorcycle(): THREE.Object3D {
  const group = new THREE.Group()
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.55, 0.65, 2.0),
    new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.35, metalness: 0.6 }),
  )
  body.position.y = 0.68
  group.add(body)
  return group
}

export function buildFallbackVehicle(kind: 'sedan' | 'truck' | 'suv'): THREE.Object3D {
  const group = new THREE.Group()
  const dims = kind === 'truck' ? [2.2, 2.4, 6.2] : kind === 'suv' ? [1.95, 1.75, 4.65] : [1.82, 1.35, 4.4]
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(dims[0], dims[1], dims[2]),
    new THREE.MeshStandardMaterial({ color: kind === 'truck' ? '#cbd5e1' : '#334155', roughness: 0.45, metalness: 0.4 }),
  )
  body.position.y = dims[1] * 0.5 + 0.16
  body.castShadow = true
  body.receiveShadow = true
  group.add(body)
  return group
}

function tireWearTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 128
  const ctx = canvas.getContext('2d')!
  ctx.clearRect(0, 0, 512, 128)
  // Darkened dual tire wear bands inside each of the 4 lanes
  for (const laneX of [64, 192, 320, 448]) {
    for (const track of [-20, 20]) {
      const grad = ctx.createLinearGradient(laneX + track - 16, 0, laneX + track + 16, 0)
      grad.addColorStop(0, 'rgba(0,0,0,0)')
      grad.addColorStop(0.5, 'rgba(8,10,14,0.62)')
      grad.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = grad
      ctx.fillRect(laneX + track - 16, 0, 32, 128)
    }
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = THREE.ClampToEdgeWrapping
  tex.wrapT = THREE.RepeatWrapping
  return tex
}

function drainageGrateTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 64
  canvas.height = 128
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#4c5259'
  ctx.fillRect(0, 0, 64, 128)
  ctx.fillStyle = '#14171c'
  for (let y = 8; y < 120; y += 12) ctx.fillRect(8, y, 48, 6)
  ctx.fillStyle = '#4c5259'
  ctx.fillRect(29, 0, 6, 128)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function glowSpriteTexture(inner = 'rgba(255,244,214,0.95)', mid = 'rgba(255,204,132,0.52)'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 128
  const ctx = canvas.getContext('2d')!
  const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 62)
  grad.addColorStop(0, inner)
  grad.addColorStop(0.35, mid)
  grad.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 128, 128)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function highwaySignTexture(spec: { left: string; right: string; sub: string }): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 204
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#0c5c43'
  ctx.fillRect(0, 0, 1024, 204)
  ctx.strokeStyle = '#f8fafc'
  ctx.lineWidth = 8
  ctx.strokeRect(12, 12, 1000, 180)
  ctx.fillStyle = '#f8fafc'
  ctx.font = 'bold 54px sans-serif'
  ctx.fillText(spec.left, 44, 96)
  ctx.textAlign = 'right'
  ctx.fillText(spec.right, 980, 96)
  ctx.fillStyle = '#d1fae5'
  ctx.textAlign = 'center'
  ctx.font = 'bold 34px sans-serif'
  ctx.fillText(spec.sub, 512, 158)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

function billboardTexture(spec: { top: string; sub: string; bg: string; accent: string }): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 256
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = spec.bg
  ctx.fillRect(0, 0, 512, 256)
  ctx.fillStyle = spec.accent
  ctx.fillRect(0, 0, 16, 256)
  ctx.fillRect(0, 224, 512, 32)
  ctx.fillStyle = '#f8fafc'
  ctx.font = 'bold 48px sans-serif'
  ctx.fillText(spec.top, 42, 112)
  ctx.fillStyle = spec.accent
  ctx.font = 'bold 26px sans-serif'
  ctx.fillText(spec.sub, 42, 164)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function turnArrowTexture(side: -1 | 1): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 256
  const ctx = c.getContext('2d')!
  ctx.clearRect(0, 0, 128, 256)
  ctx.save()
  if (side < 0) {
    ctx.translate(128, 0)
    ctx.scale(-1, 1)
  }
  ctx.strokeStyle = 'rgba(52, 211, 153, 0.92)'
  ctx.fillStyle = 'rgba(52, 211, 153, 0.92)'
  ctx.lineWidth = 14
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.beginPath()
  ctx.moveTo(46, 224)
  ctx.lineTo(46, 124)
  ctx.quadraticCurveTo(46, 86, 86, 86)
  ctx.lineTo(96, 86)
  ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(84, 54)
  ctx.lineTo(118, 86)
  ctx.lineTo(84, 118)
  ctx.closePath()
  ctx.fill()
  ctx.restore()
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

function seeded(initial: number): () => number {
  let seed = initial >>> 0
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}
