import * as THREE from 'three'

export const LANES = [-5.25, -1.75, 1.75, 5.25] as const
export const ROAD_HALF_WIDTH = 7
const SCROLL_LENGTH = 620

/**
 * Highway scenery, lighting, and vehicle attachment points for Apex Lane.
 */
export class World {
  readonly scene = new THREE.Scene()
  readonly motorcycle = new THREE.Group()
  readonly trafficTemplates = new Map<'sedan' | 'truck', THREE.Object3D>()
  private readonly sun: THREE.DirectionalLight
  private readonly roadTexture: THREE.CanvasTexture
  private readonly stripeMeshes: THREE.Mesh[] = []
  private readonly railPosts: THREE.Object3D[] = []
  private readonly trees: THREE.Object3D[] = []

  constructor() {
    this.scene.background = new THREE.Color('#b9d9ed')
    this.scene.fog = new THREE.Fog('#d7e5ec', 170, 520)
    this.scene.add(new THREE.HemisphereLight('#e9f5ff', '#71816d', 1.55))

    this.sun = new THREE.DirectionalLight('#fff4df', 2.65)
    this.sun.position.set(-45, 75, 30)
    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(1024, 1024)
    this.sun.shadow.camera.left = -36
    this.sun.shadow.camera.right = 36
    this.sun.shadow.camera.top = 44
    this.sun.shadow.camera.bottom = -28
    this.sun.shadow.camera.near = 1
    this.sun.shadow.camera.far = 180
    this.sun.shadow.bias = -0.00025
    this.scene.add(this.sun, this.sun.target)

    this.addSky()
    this.roadTexture = asphaltTexture()
    this.buildRoad()
    this.buildScenery()
    this.scene.add(this.motorcycle)
  }

  setShadowMapSize(size: number): void {
    if (this.sun.shadow.mapSize.x === size) return
    this.sun.shadow.mapSize.set(size, size)
    this.sun.shadow.map?.dispose()
    this.sun.shadow.map = null
  }

  updateRoad(dt: number, speedKmh: number): void {
    const roll = Math.max(0, speedKmh) / 3.6 * dt
    this.roadTexture.offset.y = (this.roadTexture.offset.y + roll * 0.022) % 1
    for (let i = 0; i < this.stripeMeshes.length; i += 1) {
      const stripe = this.stripeMeshes[i]
      stripe.position.z += roll
      if (stripe.position.z > 28) stripe.position.z -= SCROLL_LENGTH
    }
    for (let i = 0; i < this.railPosts.length; i += 1) {
      const post = this.railPosts[i]
      post.position.z += roll
      if (post.position.z > 42) post.position.z -= SCROLL_LENGTH
    }
    for (let i = 0; i < this.trees.length; i += 1) {
      const tree = this.trees[i]
      tree.position.z += roll
      if (tree.position.z > 42) tree.position.z -= SCROLL_LENGTH
    }
  }

  private addSky(): void {
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(800, 24, 12),
      new THREE.MeshBasicMaterial({ color: '#a9d2eb', side: THREE.BackSide, fog: false }),
    )
    sky.renderOrder = -5
    this.scene.add(sky)

    const sunDisc = new THREE.Mesh(
      new THREE.SphereGeometry(6, 24, 12),
      new THREE.MeshBasicMaterial({ color: '#fff5d9', fog: false }),
    )
    sunDisc.position.set(-230, 155, -540)
    this.scene.add(sunDisc)

    const haze = new THREE.Mesh(
      new THREE.PlaneGeometry(900, 60),
      new THREE.MeshBasicMaterial({ color: '#e1e8de', transparent: true, opacity: 0.38, depthWrite: false, fog: false }),
    )
    haze.position.set(0, 25, -220)
    this.scene.add(haze)
  }

  private buildRoad(): void {
    const groundTexture = grassTexture()
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(900, 1000),
      new THREE.MeshStandardMaterial({ map: groundTexture, roughness: 1, color: '#d9dfc8' }),
    )
    ground.rotation.x = -Math.PI / 2
    ground.position.set(0, -0.34, -260)
    ground.receiveShadow = true
    this.scene.add(ground)

    const asphalt = new THREE.Mesh(
      new THREE.PlaneGeometry(ROAD_HALF_WIDTH * 2, 900),
      new THREE.MeshStandardMaterial({ map: this.roadTexture, roughness: 0.96, metalness: 0.01, color: '#c4c7c6' }),
    )
    asphalt.rotation.x = -Math.PI / 2
    asphalt.position.set(0, -0.02, -260)
    asphalt.receiveShadow = true
    this.scene.add(asphalt)

    const edgeMat = new THREE.MeshStandardMaterial({ color: '#e3e0d5', roughness: 0.8 })
    const edgeGeo = new THREE.BoxGeometry(0.13, 0.018, 900)
    for (const x of [-6.75, 6.75]) {
      const edge = new THREE.Mesh(edgeGeo, edgeMat)
      edge.position.set(x, 0.002, -260)
      this.scene.add(edge)
    }

    const stripeGeo = new THREE.BoxGeometry(0.12, 0.025, 4.8)
    const stripeMat = new THREE.MeshStandardMaterial({ color: '#e5e4dc', roughness: 0.75 })
    for (const x of [-3.5, 0, 3.5]) {
      for (let z = -596; z < 26; z += 10) {
        const stripe = new THREE.Mesh(stripeGeo, stripeMat)
        stripe.position.set(x, 0.018, z)
        stripe.receiveShadow = true
        this.stripeMeshes.push(stripe)
        this.scene.add(stripe)
      }
    }

    const concrete = new THREE.MeshStandardMaterial({ color: '#b9c0c0', roughness: 0.9 })
    const railAccent = new THREE.MeshStandardMaterial({ color: '#d3d6d3', roughness: 0.8 })
    const barrierGeo = new THREE.BoxGeometry(0.34, 0.76, 900)
    const capGeo = new THREE.BoxGeometry(0.38, 0.08, 900)
    const postGeo = new THREE.BoxGeometry(0.42, 0.92, 0.16)
    for (const side of [-1, 1]) {
      const barrier = new THREE.Mesh(barrierGeo, concrete)
      barrier.position.set(side * 7.38, 0.38, -260)
      barrier.castShadow = true
      barrier.receiveShadow = true
      this.scene.add(barrier)

      const cap = new THREE.Mesh(capGeo, railAccent)
      cap.position.set(side * 7.38, 0.79, -260)
      this.scene.add(cap)

      for (let z = -596; z < 40; z += 5) {
        const post = new THREE.Mesh(postGeo, concrete)
        post.position.set(side * 7.38, 0.35, z)
        post.castShadow = true
        this.railPosts.push(post)
        this.scene.add(post)
      }
    }
  }

  private buildScenery(): void {
    const random = seeded(8711)
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#77664f', roughness: 0.97 })
    const leafMats = ['#5e8165', '#6c906a', '#789574'].map(color => new THREE.MeshStandardMaterial({ color, roughness: 1 }))
    const trunkGeo = new THREE.CylinderGeometry(0.12, 0.18, 1.5, 7)
    const crownGeo = new THREE.ConeGeometry(1.05, 2.8, 9)
    for (const side of [-1, 1]) {
      for (let z = -590; z < 30; z += 15 + random() * 8) {
        const tree = new THREE.Group()
        const scale = 0.8 + random() * 0.9
        const trunk = new THREE.Mesh(trunkGeo, trunkMat)
        trunk.position.y = 0.75 * scale
        trunk.scale.setScalar(scale)
        trunk.castShadow = true
        const crown = new THREE.Mesh(crownGeo, leafMats[Math.floor(random() * leafMats.length)])
        crown.position.y = 2.7 * scale
        crown.scale.setScalar(scale)
        crown.castShadow = true
        tree.add(trunk, crown)
        tree.position.set(side * (13 + random() * 20), 0, z)
        this.trees.push(tree)
        this.scene.add(tree)
      }
    }
    const distant = new THREE.Mesh(
      new THREE.PlaneGeometry(1800, 28),
      new THREE.MeshBasicMaterial({ color: '#a8bba7', fog: true, transparent: true, opacity: 0.7 }),
    )
    distant.position.set(0, 9, -460)
    this.scene.add(distant)
  }
}

/** Simple fallback mesh used only if a local vehicle GLB fails to load. */
export function buildFallbackMotorcycle(): THREE.Object3D {
  const group = new THREE.Group()
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.55, 0.65, 2.0),
    new THREE.MeshStandardMaterial({ color: '#e77946', roughness: 0.4, metalness: 0.3 }),
  )
  body.position.y = 0.68
  body.castShadow = true
  const wheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.18, 12)
  wheelGeo.rotateZ(Math.PI / 2)
  const wheelMat = new THREE.MeshStandardMaterial({ color: '#1b262c', roughness: 0.9 })
  const front = new THREE.Mesh(wheelGeo, wheelMat)
  front.position.set(0, 0.32, -0.78)
  const rear = new THREE.Mesh(wheelGeo, wheelMat)
  rear.position.set(0, 0.32, 0.78)
  group.add(body, front, rear)
  return group
}

/** Simple fallback traffic mesh used only if a local traffic GLB fails to load. */
export function buildFallbackVehicle(kind: 'sedan' | 'truck'): THREE.Object3D {
  const group = new THREE.Group()
  const isTruck = kind === 'truck'
  const length = isTruck ? 6.2 : 4.4
  const width = isTruck ? 2.2 : 1.8
  const height = isTruck ? 2.4 : 1.35
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(width, height, length),
    new THREE.MeshStandardMaterial({ color: isTruck ? '#cfd8dc' : '#52788a', roughness: 0.55, metalness: 0.2 }),
  )
  body.position.y = height * 0.5 + 0.18
  body.castShadow = true
  body.receiveShadow = true
  group.add(body)
  return group
}

function asphaltTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 256
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#343a3c'
  ctx.fillRect(0, 0, 256, 256)
  let seed = 719
  for (let i = 0; i < 8500; i += 1) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    const x = seed & 255
    const y = (seed >>> 8) & 255
    const v = 48 + ((seed >>> 16) & 47)
    ctx.fillStyle = `rgba(${v},${v + 2},${v + 3},${0.08 + ((seed >>> 24) & 15) / 100})`
    ctx.fillRect(x, y, 1, 1)
  }
  for (let i = 0; i < 16; i += 1) {
    const x = (i * 61) % 256
    const y = (i * 97) % 256
    ctx.fillStyle = 'rgba(218,217,205,0.035)'
    ctx.fillRect(x, y, 1, 20)
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.repeat.set(1, 34)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  return texture
}

function grassTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#8caa75'
  ctx.fillRect(0, 0, 128, 128)
  let seed = 12345
  for (let i = 0; i < 1800; i += 1) {
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0
    const x = seed & 127
    const y = (seed >>> 9) & 127
    ctx.fillStyle = `rgba(${55 + ((seed >>> 16) & 47)},${95 + ((seed >>> 18) & 65)},${45 + ((seed >>> 22) & 35)},0.22)`
    ctx.fillRect(x, y, 1 + (seed & 1), 2)
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.repeat.set(36, 100)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

function seeded(initial: number): () => number {
  let seed = initial >>> 0
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}
