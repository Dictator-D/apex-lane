import * as THREE from 'three'
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js'

/**
 * Resolve a file located under `public/` against Vite's configured `BASE_URL`
 * so local assets load cleanly both in dev and under a GitHub Pages subpath.
 */
export function assetUrl(relativePath: string): string {
  const base = import.meta.env.BASE_URL || './'
  const normalizedBase = base.endsWith('/') ? base : `${base}/`
  const normalizedPath = relativePath.replace(/^\/+/, '')
  return `${normalizedBase}${normalizedPath}`
}

/**
 * Cached GLTF, HDRI, and PBR texture loader with a shared progress stream.
 */
export class Assets {
  private readonly manager = new THREE.LoadingManager()
  private readonly gltfLoader = new GLTFLoader(this.manager)
  private readonly hdrLoader = new HDRLoader(this.manager)
  private readonly textureLoader = new THREE.TextureLoader(this.manager)
  private readonly cache = new Map<string, Promise<unknown>>()
  private listeners = new Set<(progress: number) => void>()

  constructor() {
    this.manager.onProgress = (_url, loaded, total) => {
      const progress = total > 0 ? loaded / total : 1
      for (const fn of this.listeners) fn(progress)
    }
  }

  onProgress(fn: (progress: number) => void): () => void {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }

  gltf(url: string): Promise<GLTF> {
    return this.memo(`gltf:${url}`, () => this.gltfLoader.loadAsync(url))
  }

  hdr(url: string): Promise<THREE.DataTexture> {
    return this.memo(`hdr:${url}`, () => this.hdrLoader.loadAsync(url))
  }

  /** Color textures are tagged sRGB; pass `color: false` for normal/roughness/AO maps. */
  texture(
    url: string,
    { color = true, repeatX, repeatY, anisotropy = 4 }: { color?: boolean; repeatX?: number; repeatY?: number; anisotropy?: number } = {},
  ): Promise<THREE.Texture> {
    return this.memo(`tex:${url}#${color}#${repeatX ?? 1}#${repeatY ?? 1}#${anisotropy}`, async () => {
      const tex = await this.textureLoader.loadAsync(url)
      if (color) tex.colorSpace = THREE.SRGBColorSpace
      if (repeatX || repeatY) {
        tex.wrapS = tex.wrapT = THREE.RepeatWrapping
        tex.repeat.set(repeatX ?? 1, repeatY ?? 1)
      }
      tex.generateMipmaps = true
      tex.minFilter = THREE.LinearMipmapLinearFilter
      tex.magFilter = THREE.LinearFilter
      tex.anisotropy = Math.min(8, Math.max(1, anisotropy))
      tex.needsUpdate = true
      return tex
    })
  }

  private memo<T>(key: string, load: () => Promise<T>): Promise<T> {
    let pending = this.cache.get(key) as Promise<T> | undefined
    if (!pending) {
      pending = load()
      this.cache.set(key, pending)
      pending.catch(() => this.cache.delete(key))
    }
    return pending
  }
}
