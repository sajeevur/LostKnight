export type Hint = 'move' | 'attack' | 'block' | 'powers' | 'lock' | 'shield' | 'ring' | 'curse' | 'boss'

const HINTS: Record<Hint, [string, string]> = {
  move: ['Drag on the left to walk, further to run. Drag on the right to look around.', 'W A S D to walk, Shift to run, and the mouse to look around.'],
  attack: ['Tap the sword to strike. Dodge to roll through a blow.', 'Left click to strike. Space to roll through a blow.'],
  block: ['Hold the shield to block. Raise it just before a hit lands to stagger the attacker.', 'Hold right click to block. Raise the shield just before a hit lands to stagger the attacker.'],
  powers: ['Hourglass slows time. Snowflake freezes it. Crystals restore the energy.', 'Q slows time. E freezes it. Crystals restore the energy.'],
  lock: ['The ring button keeps your eyes on one enemy.', 'Tab keeps your eyes on one enemy.'],
  shield: ['That shield turns light blows. Break it with a heavy attack, or strike from behind.', 'That shield turns light blows. Break it with a heavy attack (R), or strike from behind.'],
  ring: ['Roll through the burning ring as it reaches you.', 'Roll through the burning ring with Space as it reaches you.'],
  curse: ['He has slowed you. Use either time power to break free.', 'He has slowed you. Press Q or E to break free.'],
  boss: ['When the ground burns red, move. A shield will not stop that blow.', 'When the ground burns red, move. A shield will not stop that blow.'],
}

type Spot = { x: number; y: number; behind: boolean }

export const $ = <T extends HTMLElement = HTMLElement>(q: string) => document.querySelector<T>(q)!

const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

export class Hud {
  private hintTimer = 0
  private barkTimer = 0
  private meters = ['#vitals .health', '#vitals .stamina', '#vitals .time'].map((q) => $(q))
  private powers = [$('[data-act=slow]'), $('[data-act=freeze]')]
  private abort: (() => void) | null = null
  private wasPrompt: string | null = null

  play(on: boolean): void {
    $('#hud').hidden = !on
    $('#fallen').hidden = true
    if (on) $('#fade').classList.remove('on')
  }

  device(touch: boolean): void {
    document.body.classList.toggle('touch', touch)
    document.body.classList.toggle('keys', !touch)
    this.wasPrompt = null
  }

  objective(text: string): void {
    $('#objective').textContent = text
  }

  card(name: string, when: string): void {
    const c = $('#card')
    c.querySelector('h2')!.textContent = name
    c.querySelector('p')!.textContent = when
    c.classList.add('on')
    setTimeout(() => c.classList.remove('on'), 2600)
  }

  toast(name: string, when: string): void {
    this.card(name, when)
  }

  vitals(hp: number, stamina: number, energy: number, powers: boolean, slow: number, freeze: number): void {
    ;[hp, stamina, energy].forEach((v, i) => {
      ;(this.meters[i].firstElementChild as HTMLElement).style.transform = `scaleX(${Math.max(0, v / 100)})`
      this.meters[i].setAttribute('aria-valuenow', String(Math.round(v)))
    })
    this.meters[2].hidden = !powers
    const cost = [35, 55]
    ;[slow, freeze].forEach((live, i) => {
      this.powers[i].hidden = !powers
      this.powers[i].classList.toggle('off', energy < cost[i] && live <= 0)
      this.powers[i].classList.toggle('live', live > 0)
    })
  }

  boss(k: number | null): void {
    $('#boss').hidden = k === null
    if (k !== null) $('#boss i').style.transform = `scaleX(${k})`
  }

  bars(list: { at: Spot; k: number }[], lock: Spot | null): void {
    const host = $('#bars')
    while (host.children.length < list.length) host.append(document.createElement('i'))
    ;[...host.children].forEach((c, i) => {
      const el = c as HTMLElement
      const b = list[i]
      el.hidden = !b || b.at.behind
      if (!b) return
      el.style.left = `${(b.at.x * 0.5 + 0.5) * 100}%`
      el.style.top = `${(0.5 - b.at.y * 0.5) * 100}%`
      el.style.setProperty('--k', String(b.k))
    })
    const r = $('#reticle')
    r.hidden = !lock || lock.behind
    if (lock) {
      r.style.left = `${(lock.x * 0.5 + 0.5) * 100}%`
      r.style.top = `${(0.5 - lock.y * 0.5) * 100}%`
    }
  }

  pointer(at: Spot | null, metres = 0): void {
    const p = $('#pointer')
    p.hidden = !at
    if (!at) return
    let { x, y } = at
    if (at.behind) {
      x = -x
      y = -1
    }
    const m = Math.max(Math.abs(x) / 0.86, Math.abs(y) / 0.62, 1)
    p.style.left = `${((x / m) * 0.5 + 0.5) * 100}%`
    p.style.top = `${(0.5 - (y / m) * 0.5) * 100}%`
    p.querySelector('span')!.textContent = `${metres} m`
  }

  hint(h: Hint, touch: boolean): void {
    const el = $('#hint')
    el.textContent = HINTS[h][touch ? 0 : 1]
    el.classList.add('on')
    clearTimeout(this.hintTimer)
    this.hintTimer = window.setTimeout(() => el.classList.remove('on'), 6500)
  }

  bark(who: string, text: string): void {
    const el = $('#bark')
    el.textContent = `${who}: ${text}`
    el.classList.add('on')
    clearTimeout(this.barkTimer)
    this.barkTimer = window.setTimeout(() => el.classList.remove('on'), 4200)
  }

  prompt(label: string | null, touch = true): void {
    const text = label && (touch ? label : `F  ${label}`)
    if (text === this.wasPrompt) return
    this.wasPrompt = text
    const b = $('#use')
    b.hidden = !text
    b.textContent = text ?? ''
  }

  async fade(on: boolean): Promise<void> {
    $('#fade').classList.toggle('on', on)
    await pause(520)
  }

  closeModal(): void {
    this.abort?.()
    this.abort = null
    $('#talk').hidden = true
    $('#choice').hidden = true
  }

  async say(lines: [string, string][]): Promise<void> {
    const box = $('#talk')
    box.hidden = false
    for (const [who, text] of lines) {
      box.querySelector('h3')!.textContent = who
      box.querySelector('p')!.textContent = text
      await pause(180)
      await new Promise<void>((next) => {
        const go = (e: Event) => {
          if (e instanceof KeyboardEvent && !['Enter', 'Space', 'KeyF'].includes(e.code)) return
          e.preventDefault()
          stop()
          next()
        }
        const stop = () => {
          box.removeEventListener('click', go)
          removeEventListener('keydown', go)
        }
        this.abort = stop
        box.addEventListener('click', go)
        addEventListener('keydown', go)
      })
    }
    this.abort = null
    box.hidden = true
  }

  choose(title: string, text: string, options: { id: string; label: string; note: string }[]): Promise<string> {
    const box = $('#choice')
    box.querySelector('h2')!.textContent = title
    box.querySelector('p')!.textContent = text
    const host = box.querySelector('.options')!
    host.replaceChildren()
    box.hidden = false
    return new Promise((done) => {
      for (const o of options) {
        const b = document.createElement('button')
        const label = document.createElement('b')
        label.textContent = o.label
        b.append(label, o.note)
        b.addEventListener('click', () => {
          box.hidden = true
          done(o.id)
        })
        host.append(b)
      }
      ;(host.firstElementChild as HTMLElement).focus({ focusVisible: false } as FocusOptions)
    })
  }

  fallen(retry: () => void): void {
    const box = $('#fallen')
    box.hidden = false
    const b = box.querySelector('button')!
    b.onclick = () => {
      box.hidden = true
      retry()
    }
    b.focus()
  }
}
