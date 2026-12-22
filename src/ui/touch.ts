import type { Action, Input } from '../engine/input'

/**
 * Edge-positioned multi-touch hold zones for two-thumb landscape motorcycle controls.
 * Tracks active pointers per button so releasing steering never cuts throttle (and vice versa).
 */
export class TouchControls {
  private readonly activePointers = new Map<number, HTMLButtonElement>()
  private readonly buttonCounts = new Map<HTMLButtonElement, number>()

  constructor(root: HTMLElement, private readonly input: Input, private readonly active: () => boolean) {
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
      for (const pointerId of [...this.activePointers.keys()]) releasePointer(pointerId)
      for (const button of zones) {
        if (button.classList.contains('is-down')) {
          button.classList.remove('is-down')
          this.buttonCounts.delete(button)
          this.input.setTouchButton(button.dataset.touch as Action, false)
        }
      }
    }

    for (const button of zones) {
      const action = button.dataset.touch as Action
      button.addEventListener('pointerdown', event => {
        if (!this.active() || event.pointerType !== 'touch') return
        event.preventDefault()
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

    window.addEventListener('pointerup', event => releasePointer(event.pointerId))
    window.addEventListener('pointercancel', event => releasePointer(event.pointerId))
    window.addEventListener('blur', releaseAll)
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) releaseAll()
    })
  }
}
