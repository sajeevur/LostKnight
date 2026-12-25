export type Action = 'light' | 'heavy' | 'dodge' | 'slow' | 'freeze' | 'rewind' | 'lock' | 'interact' | 'pause'

const KEYS: Record<string, Action> = {
  KeyJ: 'light',
  KeyK: 'heavy',
  KeyR: 'heavy',
  Space: 'dodge',
  KeyQ: 'slow',
  KeyE: 'freeze',
  KeyZ: 'rewind',
  KeyX: 'rewind',
  Tab: 'lock',
  KeyF: 'interact',
  Enter: 'interact',
  Escape: 'pause',
  KeyP: 'pause',
}

export class Input {
  touch = matchMedia('(pointer: coarse)').matches
  enabled = false
  move = { x: 0, y: 0 }
  look = { x: 0, y: 0 }
  sprint = false
  block = false
  sinceLook = 0
  onDevice: () => void = () => {}
  onPause: () => void = () => {}
  onLost: () => void = () => {}
  private keys = new Set<string>()
  private buffer = new Map<Action, number>()
  private stick: { id: number; x: number; y: number } | null = null
  private stickMove = { x: 0, y: 0 }
  private looker: { id: number; x: number; y: number } | null = null
  private touchBlock = false
  private letGo = -1e4
  private asked = -1e4
  private mouseBlock = false

  constructor(private surface: HTMLElement, private stickEl: HTMLElement, buttons: HTMLElement) {
    addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement) return
      this.setTouch(false)
      if (e.repeat) {
        if (this.enabled && (e.code === 'Space' || e.code === 'Tab')) e.preventDefault()
        return
      }
      this.keys.add(e.code)
      const a = KEYS[e.code]
      if (a === 'pause') {
        this.onPause()
        return
      }
      if (this.enabled && a) {
        e.preventDefault()
        this.press(a)
      }
    })
    addEventListener('keyup', (e) => this.keys.delete(e.code))
    addEventListener('blur', () => this.reset())
    surface.addEventListener('contextmenu', (e) => e.preventDefault())
    surface.addEventListener('pointerdown', (e) => this.down(e))
    addEventListener('pointermove', (e) => this.motion(e))
    addEventListener('pointerup', (e) => this.up(e))
    addEventListener('pointercancel', (e) => this.up(e))
    document.addEventListener('pointerlockchange', () => {
      if (document.pointerLockElement) {
        if (!this.enabled) this.release()
        return
      }
      const ours = performance.now() - this.letGo < 1500
      setTimeout(() => {
        if (!ours && !document.pointerLockElement && this.enabled && !this.touch) this.onLost()
      }, 80)
    })
    buttons.querySelectorAll<HTMLElement>('[data-act]').forEach((b) => {
      b.addEventListener('contextmenu', (e) => e.preventDefault())
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault()
        e.stopPropagation()
        this.setTouch(e.pointerType === 'touch')
        b.classList.add('down')
        const act = b.dataset.act!
        if (act === 'block') this.touchBlock = true
        else if (act === 'pause') this.onPause()
        else this.press(act as Action)
        if (act !== 'block' && !this.looker) this.looker = { id: e.pointerId, x: e.clientX, y: e.clientY }
        const release = (u: PointerEvent) => {
          if (u.pointerId !== e.pointerId) return
          b.classList.remove('down')
          if (act === 'block') this.touchBlock = false
          removeEventListener('pointerup', release)
          removeEventListener('pointercancel', release)
        }
        addEventListener('pointerup', release)
        addEventListener('pointercancel', release)
      })
    })
  }

  capture(): void {
    if (this.touch || document.pointerLockElement || performance.now() - this.asked < 800) return
    this.asked = performance.now()
    try {
      const r = this.surface.requestPointerLock() as unknown as Promise<void> | undefined
      r?.catch(() => {})
    } catch {
      return
    }
  }

  release(): void {
    if (document.pointerLockElement) {
      this.letGo = performance.now()
      document.exitPointerLock()
    }
    this.reset()
  }

  press(a: Action): void {
    if (this.enabled) this.buffer.set(a, 0.22)
  }

  take(a: Action): boolean {
    return this.buffer.delete(a)
  }

  peek(a: Action): boolean {
    return this.buffer.has(a)
  }

  reset(): void {
    this.keys.clear()
    this.buffer.clear()
    this.mouseBlock = this.touchBlock = false
    this.stick = this.looker = null
    this.stickMove.x = this.stickMove.y = 0
    this.look.x = this.look.y = 0
    this.stickEl.classList.remove('on')
  }

  update(dt: number): void {
    for (const [a, t] of this.buffer) {
      if (t - dt <= 0) this.buffer.delete(a)
      else this.buffer.set(a, t - dt)
    }
    const k = (...codes: string[]) => (codes.some((c) => this.keys.has(c)) ? 1 : 0)
    let x = k('KeyD') - k('KeyA')
    let y = k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown')
    const n = Math.hypot(x, y)
    if (n > 1) {
      x /= n
      y /= n
    }
    this.sprint = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')
    if (this.stick) {
      x = this.stickMove.x
      y = this.stickMove.y
      this.sprint = Math.hypot(x, y) > 0.96
    }
    this.move.x = x
    this.move.y = y
    this.block = this.mouseBlock || this.touchBlock || this.keys.has('KeyL') || this.keys.has('KeyC')
    const turn = k('ArrowRight') - k('ArrowLeft')
    if (turn) this.addLook(turn * dt * 700, 0)
    this.sinceLook += dt
  }

  takeLook(): { x: number; y: number } {
    const l = { ...this.look }
    this.look.x = this.look.y = 0
    return l
  }

  private setTouch(v: boolean): void {
    if (v === this.touch) return
    this.touch = v
    this.onDevice()
  }

  private addLook(x: number, y: number): void {
    this.look.x += x
    this.look.y += y
    this.sinceLook = 0
  }

  private down(e: PointerEvent): void {
    if (!this.enabled) return
    this.setTouch(e.pointerType === 'touch')
    if (!this.touch) {
      if (!document.pointerLockElement) this.capture()
      if (e.button === 0) this.press('light')
      if (e.button === 1) this.press('heavy')
      if (e.button === 2) this.mouseBlock = true
      return
    }
    e.preventDefault()
    if (e.clientX < innerWidth * 0.45 && !this.stick) {
      this.stick = { id: e.pointerId, x: e.clientX, y: e.clientY }
      this.stickEl.style.left = `${e.clientX}px`
      this.stickEl.style.top = `${e.clientY}px`
      this.stickEl.classList.add('on')
      this.knob(0, 0)
    } else if (!this.looker) this.looker = { id: e.pointerId, x: e.clientX, y: e.clientY }
  }

  private motion(e: PointerEvent): void {
    if (!this.enabled) return
    if (e.pointerType !== 'touch') {
      if (!this.touch) this.addLook(e.movementX, e.movementY)
      return
    }
    if (this.stick?.id === e.pointerId) {
      const R = 52
      let x = (e.clientX - this.stick.x) / R
      let y = (e.clientY - this.stick.y) / R
      const n = Math.hypot(x, y)
      if (n > 1) {
        x /= n
        y /= n
      }
      this.stickMove.x = n < 0.15 ? 0 : x
      this.stickMove.y = n < 0.15 ? 0 : -y
      this.knob(x * R, y * R)
    } else if (this.looker?.id === e.pointerId) {
      this.addLook((e.clientX - this.looker.x) * 2.1, (e.clientY - this.looker.y) * 2.1)
      this.looker.x = e.clientX
      this.looker.y = e.clientY
    }
  }

  private up(e: PointerEvent): void {
    if (e.pointerType !== 'touch') {
      if (e.button === 2) this.mouseBlock = false
    }
    if (this.stick?.id === e.pointerId) {
      this.stick = null
      this.stickMove.x = this.stickMove.y = 0
      this.stickEl.classList.remove('on')
    }
    if (this.looker?.id === e.pointerId) this.looker = null
  }

  private knob(x: number, y: number): void {
    ;(this.stickEl.firstElementChild as HTMLElement).style.transform = `translate(${x}px, ${y}px)`
  }
}
