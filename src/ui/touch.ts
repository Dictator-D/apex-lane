import type { Action, Input } from '../engine/input'

/**
 * Edge-positioned multi-touch hold zones for two-thumb landscape motorcycle controls,
 * plus free-screen drag-to-orbit camera look outside the control zones.
 */
export class TouchControls {
  private readonly activePointers = new Map<number, HTMLButtonElement>()
  private readonly buttonCounts = new Map<HTMLButtonElement, number>()
  private orbitPointerId: number | null = null
  private orbitLast = { x: 0, y: 0 }

  constructor(
    root: HTMLElement,
    private readonly input: Input,
    private readonly active: () => boolean,
    private readonly onOrbit?: (dx: number, dy: number) => void,
  ) {
    const layer = root.querySelector<HTMLElement>('.touch')!
    const zones = [...layer.querySelectorAll<HTMLButtonElement>('[data-touch]')]
    const enable = () => document.body.classList.add('has-touch')
    if (matchMedia('(pointer: coarse)').matches) enable()
    window.addEventListener('touchstart', enable, { once: true, passive: true })
    window.addEventListener(
      'pointerdown',
      event => {
        if (event.pointerType === 'touch') {
          enable()
          this.input.method = 'touch'
        }
      },
      { capture: true },
    )

    const releasePointer = (pointerId: number) => {
      if (this.orbitPointerId === pointerId) {
        this.orbitPointerId = null
      }
      const button = this.activePointers.get(pointerId)
      if (!button) return
      this.activePointers.delete(pointerId)
      const count = (this.buttonCounts.get(button) ?? 1) - 1
      if (count <= 0) {
        this.buttonCounts.delete(button)
        button.classList.remove('is-down')
        this.input.setTouchButton(button.dataset.touch as Action, false)
      } else {
        this.buttonCounts.set(button, count)
      }
    }

    const releaseAll = () => {
      this.orbitPointerId = null
      for (const pointerId of [...this.activePointers.keys()]) releasePointer(pointerId)
      for (const button of zones) {
        if (button.classList.contains('is-down')) {
          button.classList.remove('is-down')
          this.buttonCounts.delete(button)
          this.input.setTouchButton(button.dataset.touch as Action, false)
        }
      }
    }

    // Bind interactive multi-touch racing zones (works seamlessly for touch AND desktop click-hold testing)
    for (const button of zones) {
      const action = button.dataset.touch as Action
      button.addEventListener('pointerdown', event => {
        if (!this.active()) return
        if (event.pointerType === 'touch') this.input.method = 'touch'
        event.preventDefault()
        event.stopPropagation()
        button.setPointerCapture?.(event.pointerId)
        if (this.activePointers.has(event.pointerId)) releasePointer(event.pointerId)
        this.activePointers.set(event.pointerId, button)
        const count = (this.buttonCounts.get(button) ?? 0) + 1
        this.buttonCounts.set(button, count)
        if (count === 1) {
          button.classList.add('is-down')
          this.input.setTouchButton(action, true)
        }
      })
      button.addEventListener('pointerup', event => releasePointer(event.pointerId))
      button.addEventListener('pointercancel', event => releasePointer(event.pointerId))
      button.addEventListener('lostpointercapture', event => releasePointer(event.pointerId))
      button.addEventListener('contextmenu', event => event.preventDefault())
    }

    // Drag anywhere outside HUD buttons to smoothly orbit around the motorcycle (touch & mouse)
    window.addEventListener('pointerdown', event => {
      if (!this.active() || !this.onOrbit) return
      const target = event.target as HTMLElement | null
      if (target?.closest('button, input, .modal, .hud-top-right, .hud-top-left, .hud-top-center')) return
      if (this.orbitPointerId !== null) return
      this.orbitPointerId = event.pointerId
      this.orbitLast = { x: event.clientX, y: event.clientY }
    })

    window.addEventListener('pointermove', event => {
      if (this.orbitPointerId !== event.pointerId || !this.active() || !this.onOrbit) return
      const dx = event.clientX - this.orbitLast.x
      const dy = event.clientY - this.orbitLast.y
      this.orbitLast = { x: event.clientX, y: event.clientY }
      this.onOrbit(dx, dy)
    })

    window.addEventListener('pointerup', event => releasePointer(event.pointerId))
    window.addEventListener('pointercancel', event => releasePointer(event.pointerId))
    window.addEventListener('blur', releaseAll)
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) releaseAll()
    })
  }
}
