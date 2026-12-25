export type Hint = 'move' | 'attack' | 'block' | 'powers' | 'lock' | 'shield' | 'ring' | 'curse' | 'boss' | 'rewind' | 'mirrors' | 'cold' | 'gates'

const HINTS: Record<Hint, [string, string]> = {
  move: ['Drag on the left to walk, further to run. Drag on the right to look around.', 'W A S D to walk, Shift to run, and the mouse to look around.'],
  attack: ['Tap the sword to strike. Dodge to roll through a blow.', 'Left click to strike. Space to roll through a blow.'],
  block: ['Hold the shield to block. Raise it just before a hit lands to stagger the attacker.', 'Hold right click to block. Raise the shield just before a hit lands to stagger the attacker.'],
  powers: ['Hourglass slows time. Snowflake freezes it. Crystals restore the energy.', 'Q slows time. E freezes it. Crystals restore the energy.'],
  lock: ['The ring button keeps your eyes on one enemy.', 'Tab keeps your eyes on one enemy.'],
  shield: ['That shield turns light blows. Break it with a heavy attack, or strike from behind.', 'That shield turns light blows. Break it with a heavy attack (R), or strike from behind.'],
  ring: ['Roll through the burning ring as it reaches you.', 'Roll through the burning ring with Space as it reaches you.'],
  curse: ['He has slowed you. Use either time power to break free.', 'He has slowed you. Press Q or E to break free.'],
  rewind: ['The spiral takes you back a few seconds, with the health you had then.', 'Z takes you back a few seconds, with the health you had then.'],
  mirrors: ['Follow the beam. Turn each mirror until it faces the next one.', 'Follow the beam. Press F to turn each mirror until it faces the next one.'],
  cold: ['The cold drains you. Stand near a fire to warm up.', 'The cold drains you. Stand near a fire to warm up.'],
  gates: ['The barriers blink too fast to cross. Slow or freeze time, then run.', 'The barriers blink too fast to cross. Slow time with Q or freeze it with E, then run.'],
  boss: ['When the ground burns red, move. A shield will not stop that blow.', 'When the ground burns red, move. A shield will not stop that blow.'],
}

type Spot = { x: number; y: number; behind: boolean }

export const $ = <T extends HTMLElement = HTMLElement>(q: string) => document.querySelector<T>(q)!

const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

export class Hud {
  private hintTimer = 0
  private barkTimer = 0
  private cardTimer = 0
  private meters = ['#vitals .health', '#vitals .stamina', '#vitals .time'].map((q) => $(q))
  private powers = [$('[data-act=slow]'), $('[data-act=freeze]'), $('[data-act=rewind]')]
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
    clearTimeout(this.cardTimer)
    this.cardTimer = window.setTimeout(() => c.classList.remove('on'), 3000)
  }

  toast(name: string, when: string): void {
    this.card(name, when)
  }

  vitals(levels: number[], sizes: number[], powers: boolean, rewinds: boolean, short: boolean[], live: boolean[]): void {
    levels.forEach((v, i) => {
      ;(this.meters[i].firstElementChild as HTMLElement).style.transform = `scaleX(${Math.max(0, v)})`
      this.meters[i].setAttribute('aria-valuenow', String(Math.round(v * 100)))
      if (sizes[i]) this.meters[i].style.setProperty('--size', String(Math.min(1.5, sizes[i])))
    })
    this.meters[2].hidden = !powers
    this.powers.forEach((b, i) => {
      b.hidden = i === 2 ? !rewinds : !powers
      b.classList.toggle('off', short[i] && !live[i])
      b.classList.toggle('live', !!live[i])
    })
  }

  boss(k: number | null, name = ''): void {
    $('#boss').hidden = k === null
    if (k === null) return
    $('#boss i').style.transform = `scaleX(${k})`
    if ($('#boss span').textContent !== name) $('#boss span').textContent = name
  }

  progress(text: string): void {
    if ($('#progress').textContent !== text) $('#progress').textContent = text
  }

  meter(k: number | null, name = ''): void {
    const m = $('#meter')
    m.hidden = k === null
    if (k === null) return
    m.querySelector('i')!.style.transform = `scaleX(${k})`
    m.classList.toggle('low', name === 'Warmth' && k < 0.35)
    if (m.querySelector('span')!.textContent !== name) m.querySelector('span')!.textContent = name
  }

  loading(on: boolean, name = ''): void {
    const l = $('#loading')
    l.classList.toggle('gone', !on)
    if (on && name) l.querySelector('p')!.textContent = name
    if (on) l.querySelector<HTMLElement>('.bar')!.hidden = true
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
    this.note(HINTS[h][touch ? 0 : 1])
  }

  note(text: string): void {
    const el = $('#hint')
    el.textContent = text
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

  async fade(on: boolean, dark = false): Promise<void> {
    if (on) $('#fade').classList.toggle('dark', dark)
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

  fallen(retry: () => void, gentler: (() => void) | null, name: string): void {
    const box = $('#fallen')
    const [again, easier] = box.querySelectorAll('button')
    box.hidden = false
    easier.hidden = !gentler
    easier.textContent = `Try on ${name} difficulty`
    const wire = (b: HTMLButtonElement, go: () => void) => {
      b.onclick = () => {
        box.hidden = true
        go()
      }
    }
    wire(again, retry)
    if (gentler) wire(easier, gentler)
    again.focus()
  }
}
