import * as THREE from 'three'

/** Preserve horizontal visibility on portrait viewports without changing landscape or square FOV. */
export function effectiveFov(baseFov: number, aspect: number): number {
  if (!(aspect > 0) || aspect >= 1) return baseFov
  const vertical = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(baseFov * 0.5)) / aspect))
  const ceiling = baseFov >= 100 ? baseFov : baseFov + (100 - baseFov) * 0.8
  return Math.max(baseFov, Math.min(vertical, ceiling))
}
