import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import type { Quality } from './save'

type Preset = {
  pixelRatio: number
  shadows: boolean
  shadowMap: number
  bloom: boolean
  bloomStrength: number
  antialias: boolean
}

export const QUALITY_PRESETS: Record<Quality, Preset> = {
  low: { pixelRatio: 1.0, shadows: false, shadowMap: 512, bloom: false, bloomStrength: 0, antialias: false },
  medium: { pixelRatio: 1.25, shadows: false, shadowMap: 512, bloom: false, bloomStrength: 0, antialias: true },
  high: { pixelRatio: 1.5, shadows: false, shadowMap: 1024, bloom: false, bloomStrength: 0, antialias: true },
  ultra: { pixelRatio: 1.5, shadows: true, shadowMap: 1024, bloom: true, bloomStrength: 0.22, antialias: true },
}

/** Pick a fast, crisp starting quality targeting 60 FPS on mobile GPUs; Ultra enables optional shadows + bloom. */
export function suggestQuality(): Quality {
  const coarse = matchMedia('(pointer: coarse)').matches
  const cores = navigator.hardwareConcurrency ?? 4
  if (coarse || cores <= 4) return 'low'
  return 'high'
}

/**
 * Owns the WebGL renderer, ACES filmic tone mapping, optional bloom pass, and resize handling.
 */
export class Renderer {
  readonly gl: THREE.WebGLRenderer
  private composer?: EffectComposer
  private bloom?: UnrealBloomPass
  private preset: Preset
  private scene?: THREE.Scene
  private camera?: THREE.PerspectiveCamera
  private readonly handleResize = () => this.resize()

  constructor(readonly canvas: HTMLCanvasElement, quality: Quality) {
    this.preset = QUALITY_PRESETS[quality]
    this.gl = new THREE.WebGLRenderer({
      canvas,
      antialias: this.preset.antialias,
      powerPreference: 'high-performance',
    })
    this.gl.outputColorSpace = THREE.SRGBColorSpace
    this.gl.toneMapping = THREE.ACESFilmicToneMapping
    this.gl.toneMappingExposure = 0.84
    this.gl.shadowMap.type = THREE.PCFSoftShadowMap
    this.applyQuality(quality)
    window.addEventListener('resize', this.handleResize)
    window.addEventListener('orientationchange', this.handleResize)
    document.addEventListener('fullscreenchange', this.handleResize)
    document.addEventListener('webkitfullscreenchange', this.handleResize)
  }

  get shadowMapSize(): number {
    return this.preset.shadowMap
  }

  get maxAnisotropy(): number {
    return Math.min(8, this.gl.capabilities.getMaxAnisotropy() || 4)
  }

  applyQuality(quality: Quality): void {
    this.preset = QUALITY_PRESETS[quality]
    this.gl.shadowMap.enabled = this.preset.shadows
    this.gl.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.preset.pixelRatio))
    this.bloom?.dispose()
    this.composer?.dispose()
    this.composer = undefined
    this.bloom = undefined
    this.resize()
  }

  private ensureComposer(scene: THREE.Scene, camera: THREE.PerspectiveCamera): EffectComposer | undefined {
    if (!this.preset.bloom) return undefined
    if (this.composer && this.scene === scene && this.camera === camera) return this.composer
    this.scene = scene
    this.camera = camera
    const size = this.gl.getSize(new THREE.Vector2())
    this.composer = new EffectComposer(this.gl)
    this.composer.addPass(new RenderPass(scene, camera))
    this.bloom = new UnrealBloomPass(size.clone().multiplyScalar(0.5), this.preset.bloomStrength, 0.35, 1.15)
    this.composer.addPass(this.bloom)
    this.composer.addPass(new OutputPass())
    this.composer.setSize(size.x, size.y)
    return this.composer
  }

  resize(): void {
    const w = this.canvas.clientWidth || window.innerWidth
    const h = this.canvas.clientHeight || window.innerHeight
    if (w <= 0 || h <= 0) return
    this.gl.setSize(w, h, false)
    this.composer?.setSize(w, h)
    if (this.camera) {
      this.camera.aspect = w / h
      this.camera.updateProjectionMatrix()
    }
  }

  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera): void {
    const w = this.canvas.clientWidth || window.innerWidth
    const h = this.canvas.clientHeight || window.innerHeight
    if (w > 0 && h > 0 && Math.abs(camera.aspect - w / h) > 1e-3) {
      camera.aspect = w / h
      camera.updateProjectionMatrix()
    }
    const composer = this.ensureComposer(scene, camera)
    if (composer) composer.render()
    else this.gl.render(scene, camera)
  }

  dispose(): void {
    window.removeEventListener('resize', this.handleResize)
    window.removeEventListener('orientationchange', this.handleResize)
    document.removeEventListener('fullscreenchange', this.handleResize)
    document.removeEventListener('webkitfullscreenchange', this.handleResize)
    this.bloom?.dispose()
    this.composer?.dispose()
    this.gl.dispose()
  }
}
