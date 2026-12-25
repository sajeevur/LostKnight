export type Mood = 'quiet' | 'fight' | 'boss' | 'off'
export type Place = 'village' | 'ruin' | 'arena' | 'desert' | 'ice' | 'city' | 'field' | 'off'
export type Ground = 'grass' | 'dirt' | 'stone' | 'snow' | 'wet'
export type Sound =
  | 'swing' | 'heavy' | 'hit' | 'clang' | 'parry' | 'hurt' | 'shatter' | 'slow' | 'freeze' | 'deny' | 'bow' | 'crystal' | 'heal'
  | 'slam' | 'portal' | 'collapse' | 'select' | 'roll' | 'growl' | 'chest' | 'bossRoar' | 'arrowHit'
  | 'drone' | 'blink' | 'laser' | 'cast' | 'rewind' | 'mirror' | 'ignite' | 'gate' | 'boon' | 'cheer'

const SCALE = [146.83, 164.81, 174.61, 196, 220, 246.94, 261.63, 293.66, 329.63, 349.23, 392, 440]
const TUNES: Record<Exclude<Mood, 'off'>, (number | null)[]> = {
  quiet: [0, null, 4, null, 7, null, 6, 4, 3, null, 4, null, 0, null, null, null, 2, null, 4, null, 5, null, 4, 2, 0, null, 1, null, 0, null, null, null],
  fight: [0, null, 4, 0, 7, null, 6, 4, 0, null, 5, 0, 4, 2, 3, 1, 0, null, 4, 0, 9, null, 8, 7, 5, 4, 3, 2, 1, 2, 3, 4],
  boss: [0, 7, 0, 6, 0, 7, 0, 8, 0, 7, 0, 6, 3, 4, 5, 6, 2, 9, 2, 8, 2, 9, 2, 10, 1, 8, 1, 7, 4, 3, 2, 1],
}
const ROOTS: Record<Exclude<Mood, 'off'>, number[]> = { quiet: [0, 5, 3, 4], fight: [0, 0, 5, 4], boss: [0, 2, 1, 4] }

interface Loop { gain: GainNode; filter: BiquadFilterNode }

export class Audio {
  volume = 0.7
  musicVolume = 0.4
  mood: Mood = 'off'
  place: Place = 'off'
  wind = 0.2
  rain = 0
  listener = { x: 0, z: 0, yaw: 0 }
  fires: { x: number; z: number }[] = []
  portal: { x: number; z: number; open: number } | null = null
  private ctx: AudioContext | null = null
  private master!: GainNode
  private dry!: GainNode
  private echo!: GainNode
  private music!: GainNode
  private noise!: AudioBuffer
  private strings: AudioBuffer[] = []
  private loops: Record<'wind' | 'howl' | 'rain' | 'patter' | 'rumble' | 'fire' | 'hum', Loop> | null = null
  private step = 0
  private next = 0
  private bird = 2
  private event = 5
  private crackle = 0
  private tick = 0
  private gust = 0

  unlock(): void {
    if (!this.ctx) {
      try {
        this.ctx = new AudioContext()
      } catch {
        return
      }
      this.wire(this.ctx)
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume()
  }

  private wire(c: AudioContext): void {
    this.master = c.createGain()
    const limiter = c.createDynamicsCompressor()
    this.master.connect(limiter).connect(c.destination)
    this.dry = c.createGain()
    this.dry.connect(this.master)
    const hall = c.createConvolver()
    const len = Math.floor(c.sampleRate * 2.6)
    const ir = c.createBuffer(2, len, c.sampleRate)
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch)
      let low = 0
      for (let i = 0; i < len; i++) {
        const t = i / len
        low += (Math.random() * 2 - 1 - low) * (0.7 - t * 0.55)
        d[i] = low * Math.pow(1 - t, 3.2)
      }
    }
    hall.buffer = ir
    this.echo = c.createGain()
    this.echo.gain.value = 0.25
    this.dry.connect(this.echo).connect(hall).connect(this.master)
    this.music = c.createGain()
    this.music.gain.value = this.musicVolume * 0.3
    this.music.connect(this.dry)

    this.noise = c.createBuffer(1, c.sampleRate * 3, c.sampleRate)
    const n = this.noise.getChannelData(0)
    for (let i = 0; i < n.length; i++) n[i] = Math.random() * 2 - 1

    this.strings = SCALE.map((f) => {
      const size = Math.floor(c.sampleRate * 2.2)
      const b = c.createBuffer(1, size, c.sampleRate)
      const d = b.getChannelData(0)
      const period = Math.round(c.sampleRate / f)
      let prev = 0
      for (let i = 0; i < period; i++) {
        const v = Math.random() * 2 - 1
        prev = prev * 0.5 + v * 0.5
        d[i] = prev
      }
      for (let i = period; i < size; i++) d[i] = (d[i - period] * 0.5 + d[Math.max(0, i - period - 1)] * 0.5) * 0.9965
      return b
    })

    const loop = (type: BiquadFilterType, freq: number, q: number): Loop => {
      const s = c.createBufferSource()
      s.buffer = this.noise
      s.loop = true
      s.playbackRate.value = 0.9 + Math.random() * 0.2
      const filter = c.createBiquadFilter()
      filter.type = type
      filter.frequency.value = freq
      filter.Q.value = q
      const gain = c.createGain()
      gain.gain.value = 0
      s.connect(filter).connect(gain).connect(this.dry)
      s.start(0, Math.random() * 2)
      return { gain, filter }
    }
    this.loops = {
      wind: loop('lowpass', 320, 0.4),
      howl: loop('bandpass', 620, 9),
      rain: loop('highpass', 1700, 0.3),
      patter: loop('bandpass', 700, 0.7),
      rumble: loop('lowpass', 75, 1.5),
      fire: loop('bandpass', 260, 0.8),
      hum: loop('bandpass', 130, 14),
    }
    this.setVolume(this.volume)
  }

  suspend(): void {
    void this.ctx?.suspend()
  }

  setVolume(v: number): void {
    this.volume = v
    if (this.ctx) this.master.gain.value = v * v * 1.9
  }

  setMusic(v: number): void {
    this.musicVolume = v
    if (this.ctx) this.music.gain.setTargetAtTime(v * 0.3, this.ctx.currentTime, 0.05)
  }

  private get live(): boolean {
    return this.ctx?.state === 'running'
  }

  update(dt: number, tempo: number): void {
    if (!this.live) return
    const now = this.ctx!.currentTime
    this.ambience(dt, now, tempo)
    if (this.next < now) this.next = now + 0.05
    while (this.next < now + 0.15) {
      if (this.mood !== 'off') this.beat(this.next)
      this.next += (this.mood === 'boss' ? 0.17 : this.mood === 'fight' ? 0.2 : 0.34) / tempo
      this.step++
    }
  }

  private ambience(dt: number, now: number, tempo: number): void {
    const L = this.loops!
    const on = this.place === 'off' ? 0 : 1
    this.gust += dt
    const g = 0.6 + 0.3 * Math.sin(this.gust * 0.43) + 0.2 * Math.sin(this.gust * 1.13 + 1)
    const set = (l: Loop, gain: number, freq?: number) => {
      l.gain.gain.setTargetAtTime(gain * on, now, 0.25)
      if (freq) l.filter.frequency.setTargetAtTime(freq * (0.4 + tempo * 0.6), now, 0.3)
    }
    const w = this.wind
    set(L.wind, (0.12 + w * 0.6) * g, 180 + w * 520 * g)
    set(L.howl, w * w * 0.34 * g * g, 380 + 520 * g * (0.5 + w * 0.5))
    set(L.rain, this.rain * 0.17, 1500)
    set(L.patter, this.rain * this.rain * 0.22, 620)
    set(L.rumble, this.place === 'arena' ? 0.5 : this.place === 'city' ? 0.34 : this.place === 'field' ? 0.25 : this.rain > 0.6 ? 0.18 : 0, 75)
    const near = this.fires.reduce((m, f) => Math.max(m, 1 - Math.hypot(f.x - this.listener.x, f.z - this.listener.z) / 13), 0)
    set(L.fire, near * 0.4, 260)
    if (near > 0.05 && (this.crackle -= dt) < 0) {
      this.crackle = 0.04 + Math.random() * 0.25
      this.hiss(now, 0.015 + Math.random() * 0.02, 1500 + Math.random() * 3000, near * (0.1 + Math.random() * 0.25))
    }
    const p = this.portal
    const pull = p ? Math.max(0, 1 - Math.hypot(p.x - this.listener.x, p.z - this.listener.z) / 18) * p.open : 0
    set(L.hum, pull * 5, 130 + Math.sin(this.gust * 2.2) * 26)

    const calm = this.mood === 'quiet' ? 1 : 0.25
    if (this.place === 'village' && this.rain < 0.4 && (this.bird -= dt) < 0) {
      this.bird = (1.2 + Math.random() * 4) / calm
      this.birdsong(now)
    }
    if (this.place === 'desert' && (this.bird -= dt) < 0) {
      this.bird = 6 + Math.random() * 9
      const out = this.pan(Math.random() * 1.6 - 0.8)
      if (Math.random() < 0.5) this.tone(2900, 1700, now, 0.9, 0.06, 'sawtooth', out)
      else for (let i = 0; i < 14; i++) this.tone(4300, 4200, now + i * 0.055, 0.03, 0.03, 'triangle', out)
    }
    if (this.place === 'ice' && (this.bird -= dt) < 0) {
      this.bird = 5 + Math.random() * 8
      const out = this.pan(Math.random() * 1.6 - 0.8)
      if (Math.random() < 0.55) {
        this.tone(1500, 190, now, 0.5, 0.12, 'sine', out)
        this.hiss(now, 0.12, 3600, 0.2, out, 3)
      } else this.voice(now, 2.2, 250, 330, [520, 900], 0.12, out)
    }
    if (this.place === 'city' && (this.bird -= dt) < 0) {
      this.bird = 2.5 + Math.random() * 5
      const out = this.pan(Math.random() * 1.6 - 0.8)
      const pick = Math.random()
      if (pick < 0.4) this.tone(120, 210, now, 2.6, 0.09, 'sawtooth', out)
      else if (pick < 0.75) for (let i = 0; i < 4; i++) this.tone(880 + (i % 2) * 330, 870, now + i * 0.11, 0.07, 0.035, 'square', out)
      else for (let i = 0; i < 7; i++) this.hiss(now + Math.random() * 0.35, 0.02, 5200, 0.22, out, 2)
    }
    if (this.place === 'field' && (this.bird -= dt) < 0) {
      this.bird = 4 + Math.random() * 6
      const out = this.pan(Math.random() * 1.6 - 0.8)
      const pick = Math.random()
      if (pick < 0.35) this.crow(now)
      else if (pick < 0.7) for (let i = 0; i < 6; i++) this.tone(90, 44, now + i * 0.42, 0.4, 0.28, 'sine', out)
      else this.voice(now, 1.9, 146, 146, [440, 880], 0.3, out)
    }
    if (this.place === 'ruin' && (this.bird -= dt) < 0) {
      this.bird = 7 + Math.random() * 11
      if (Math.random() < 0.6) this.crow(now)
      else this.owl(now)
    }
    if (this.place === 'arena' && (this.tick -= dt) < 0) {
      this.tick = 1 / tempo
      this.tone(this.step % 2 ? 1300 : 980, 700, now, 0.05, 0.1, 'square', this.pan(0.4 * (this.step % 2 ? 1 : -1)))
      this.hiss(now, 0.03, 2600, 0.16)
    }
    if ((this.event -= dt) < 0 && on) {
      this.event = 8 + Math.random() * 12
      const out = this.pan(Math.random() * 1.6 - 0.8)
      if (this.place === 'village' && calm === 1) {
        if (Math.random() < 0.5) for (let i = 0; i < 4; i++) this.anvil(now + i * 0.55 + Math.random() * 0.04, out)
        else this.bell(now, 261, 0.07, out)
      } else if (this.place === 'ruin') this.creak(now, out)
      else if (this.place === 'arena') this.groan(now, out)
    }
  }

  private pan(v: number): AudioNode {
    const p = this.ctx!.createStereoPanner()
    p.pan.value = Math.max(-1, Math.min(1, v))
    p.connect(this.dry)
    return p
  }

  private place3d(x: number, z: number): [AudioNode, number] {
    const dx = x - this.listener.x
    const dz = z - this.listener.z
    const d = Math.hypot(dx, dz)
    const side = (dx * -Math.cos(this.listener.yaw) + dz * Math.sin(this.listener.yaw)) / Math.max(2, d)
    return [this.pan(side * 0.8), 1 / (1 + (d / 9) ** 2)]
  }

  private birdsong(t: number): void {
    const out = this.pan(Math.random() * 1.8 - 0.9)
    const base = 2300 + Math.random() * 1900
    const kind = Math.random()
    const n = kind < 0.4 ? 3 : kind < 0.7 ? 7 : 2
    for (let i = 0; i < n; i++) {
      const at = t + i * (n === 7 ? 0.07 : 0.17)
      this.tone(base * (1 + (i % 2) * 0.18), base * (kind < 0.7 ? 1.25 : 0.75), at, 0.05 + Math.random() * 0.07, 0.075, 'sine', out)
    }
  }

  private crow(t: number): void {
    const out = this.pan(Math.random() * 1.6 - 0.8)
    for (let i = 0; i < 2 + Math.random() * 2; i++) this.voice(t + i * 0.42, 0.26, 620, 480, [1300, 2300], 0.12, out)
  }

  private owl(t: number): void {
    const out = this.pan(Math.random() * 1.6 - 0.8)
    for (const [d, l] of [[0, 0.22], [0.42, 0.12], [0.6, 0.45]]) this.tone(392, 350, t + d, l, 0.07, 'sine', out)
  }

  private anvil(t: number, out: AudioNode): void {
    this.tone(2090, 2080, t, 0.5, 0.05, 'sine', out)
    this.tone(3470, 3460, t, 0.35, 0.018, 'sine', out)
  }

  private bell(t: number, f: number, gain: number, out: AudioNode): void {
    for (const [m, g, l] of [[0.5, 0.6, 5], [1, 1, 4], [1.19, 0.5, 3], [1.5, 0.35, 2.5], [2.02, 0.4, 2], [2.74, 0.2, 1.2]]) this.tone(f * m, f * m * 0.998, t, l, gain * g, 'sine', out)
  }

  private creak(t: number, out: AudioNode): void {
    this.voice(t, 1.1, 74, 118, [540, 1240], 0.09, out)
  }

  private groan(t: number, out: AudioNode): void {
    this.voice(t, 2.6, 52, 38, [210, 470], 0.4, out)
    this.bell(t + 0.3, 98, 0.12, out)
  }

  private voice(t: number, life: number, from: number, to: number, formants: number[], gain: number, out: AudioNode): void {
    const c = this.ctx!
    const o = c.createOscillator()
    o.type = 'sawtooth'
    o.frequency.setValueAtTime(from, t)
    o.frequency.linearRampToValueAtTime(to, t + life)
    const wob = c.createOscillator()
    const depth = c.createGain()
    wob.frequency.value = 27 + Math.random() * 12
    depth.gain.value = from * 0.09
    wob.connect(depth).connect(o.frequency)
    const g = c.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(gain, t + life * 0.18)
    g.gain.exponentialRampToValueAtTime(0.001, t + life)
    for (const f of formants) {
      const b = c.createBiquadFilter()
      b.type = 'bandpass'
      b.frequency.value = f
      b.Q.value = 5
      o.connect(b).connect(g)
    }
    g.connect(out)
    o.start(t)
    wob.start(t)
    o.stop(t + life)
    wob.stop(t + life)
  }

  private beat(t: number): void {
    const mood = this.mood as Exclude<Mood, 'off'>
    const i = this.step % 32
    const bar = Math.floor(this.step / 16) % 4
    const note = TUNES[mood][i]
    const quiet = mood === 'quiet'
    if (note !== null) this.pluck(note, t, quiet ? 0.55 : 0.4)
    if (i % 16 === 0) {
      const root = SCALE[ROOTS[mood][bar]] / 2
      const life = (quiet ? 5.6 : 3.4)
      this.pad(root, t, life, quiet ? 0.1 : 0.14)
      this.pad(root * 1.5, t, life, 0.06)
    }
    if (!quiet) {
      if (i % 8 === 0) this.drum(t, 0.9)
      else if (i % 8 === 3 || i % 8 === 6) this.drum(t, 0.45)
      if (i % 4 === 2) this.hiss(t, 0.05, 5200, 0.05, this.music)
    }
    if (mood === 'boss' && i === 0) this.bell(t, 110, 0.3, this.music)
  }

  private pluck(note: number, t: number, gain: number, out: AudioNode = this.music): void {
    const c = this.ctx!
    const s = c.createBufferSource()
    s.buffer = this.strings[note]
    const g = c.createGain()
    g.gain.value = gain
    s.connect(g).connect(out)
    s.start(t)
  }

  private pad(f: number, t: number, life: number, gain: number): void {
    const c = this.ctx!
    const g = c.createGain()
    const lp = c.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.setValueAtTime(260, t)
    lp.frequency.linearRampToValueAtTime(760, t + life * 0.5)
    lp.frequency.linearRampToValueAtTime(240, t + life)
    g.gain.setValueAtTime(0, t)
    g.gain.linearRampToValueAtTime(gain, t + life * 0.3)
    g.gain.linearRampToValueAtTime(0, t + life)
    lp.connect(g).connect(this.music)
    for (const m of [0.997, 1.003, 2.004]) {
      const o = c.createOscillator()
      o.type = 'sawtooth'
      o.frequency.value = f * m
      o.connect(lp)
      o.start(t)
      o.stop(t + life)
    }
  }

  private drum(t: number, gain: number): void {
    this.tone(96, 42, t, 0.4, gain, 'sine', this.music)
    this.hiss(t, 0.06, 340, gain * 0.5, this.music)
  }

  private tone(from: number, to: number, t: number, life: number, gain: number, type: OscillatorType, out: AudioNode = this.dry): void {
    const c = this.ctx!
    const o = c.createOscillator()
    const g = c.createGain()
    o.type = type
    o.frequency.setValueAtTime(from, t)
    o.frequency.exponentialRampToValueAtTime(to, t + life)
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(gain, t + 0.004)
    g.gain.exponentialRampToValueAtTime(0.0005, t + life)
    o.connect(g).connect(out)
    o.start(t)
    o.stop(t + life)
  }

  private hiss(t: number, life: number, freq: number, gain: number, out: AudioNode = this.dry, q = 1): void {
    const c = this.ctx!
    const s = c.createBufferSource()
    s.buffer = this.noise
    const f = c.createBiquadFilter()
    f.type = 'bandpass'
    f.frequency.value = freq
    f.Q.value = q
    const g = c.createGain()
    g.gain.setValueAtTime(gain, t)
    g.gain.exponentialRampToValueAtTime(0.001, t + life)
    s.connect(f).connect(g).connect(out)
    s.start(t, Math.random() * 2)
    s.stop(t + life)
  }

  setRoom(v: number): void {
    if (this.ctx) this.echo.gain.setTargetAtTime(v, this.ctx.currentTime, 0.8)
  }

  footstep(ground: Ground, x: number, z: number, heavy: number): void {
    if (!this.live) return
    const t = this.ctx!.currentTime
    const [out, near] = this.place3d(x, z)
    const g = near * heavy * (0.85 + Math.random() * 0.3)
    this.tone(105, 55, t, 0.07, 0.2 * g, 'sine', out)
    if (ground === 'grass') this.hiss(t, 0.11, 2600, 0.13 * g, out, 0.6)
    else if (ground === 'dirt') this.hiss(t, 0.08, 900, 0.24 * g, out)
    else if (ground === 'stone') {
      this.hiss(t, 0.035, 2100, 0.34 * g, out, 2)
      this.tone(330, 180, t, 0.04, 0.09 * g, 'triangle', out)
    } else if (ground === 'snow') {
      this.hiss(t, 0.09, 1500, 0.2 * g, out, 3)
      this.hiss(t + 0.05, 0.08, 1100, 0.16 * g, out, 3)
    } else {
      this.hiss(t, 0.14, 1300, 0.28 * g, out, 0.7)
      this.tone(500, 900, t + 0.03, 0.05, 0.05 * g, 'sine', out)
    }
    for (let i = 0; i < 2; i++) this.tone(2900 + Math.random() * 2600, 2700, t + i * 0.03 + Math.random() * 0.02, 0.05, 0.011 * g, 'triangle', out)
  }

  thunder(distance: number): void {
    if (!this.live) return
    const t = this.ctx!.currentTime + distance * 2.4
    const near = 1 - distance
    if (near > 0.45) {
      this.hiss(t, 0.09, 3200, near * 0.9)
      for (let i = 0; i < 5; i++) this.hiss(t + 0.03 + i * 0.05 + Math.random() * 0.03, 0.1, 1400 + Math.random() * 1200, near * 0.6)
    }
    for (let i = 0; i < 9; i++) this.hiss(t + i * 0.28 + Math.random() * 0.2, 0.9, 60 + Math.random() * 130, (0.5 + near) * (1.5 - i * 0.14), this.pan(Math.random() * 1.4 - 0.7), 0.7)
    this.tone(58, 27, t, 2.8, 0.5 + near * 0.4, 'sine')
  }

  play(name: Sound, x = this.listener.x, z = this.listener.z): void {
    if (!this.live) return
    const t = this.ctx!.currentTime
    const [out, g] = this.place3d(x, z)
    switch (name) {
      case 'swing':
        this.hiss(t, 0.2, 1300, 1.1 * g, out, 1.6)
        return this.hiss(t + 0.04, 0.12, 3400, 0.5 * g, out, 3)
      case 'heavy':
        this.hiss(t, 0.34, 700, 1.6 * g, out, 1.5)
        return this.hiss(t + 0.1, 0.16, 2600, 0.6 * g, out, 3)
      case 'roll':
        for (let i = 0; i < 5; i++) this.tone(2300 + Math.random() * 2000, 2100, t + i * 0.05, 0.05, 0.03 * g, 'triangle', out)
        return this.hiss(t, 0.24, 420, 0.45 * g, out)
      case 'hit':
        this.hiss(t, 0.05, 2700, 0.5 * g, out, 1.5)
        this.hiss(t, 0.11, 700, 0.8 * g, out)
        this.tone(1650, 1500, t, 0.12, 0.07 * g, 'triangle', out)
        return this.tone(170, 60, t, 0.16, 0.6 * g, 'triangle', out)
      case 'clang':
        for (const [f, l, a] of [[1240, 0.3, 0.11], [2010, 0.45, 0.1], [3130, 0.3, 0.06], [4410, 0.18, 0.04]]) this.tone(f, f * 0.985, t, l, a * g, 'triangle', out)
        return this.hiss(t, 0.06, 3800, 0.5 * g, out)
      case 'parry':
        for (const [f, l, a] of [[1760, 1.1, 0.16], [2637, 1.4, 0.13], [3951, 0.8, 0.07], [5274, 0.5, 0.05]]) this.tone(f, f * 0.995, t, l, a * g, 'sine', out)
        return this.hiss(t, 0.08, 5000, 0.55 * g, out)
      case 'hurt':
        this.voice(t, 0.24, 165, 105, [620, 1080], 0.5, out)
        this.tone(130, 50, t, 0.26, 0.7, 'triangle', out)
        return this.hiss(t, 0.14, 600, 0.6, out)
      case 'growl':
        this.voice(t, 0.5, 96, 68, [430, 920], 0.55 * g, out)
        return this.hiss(t, 0.45, 820, 0.09 * g, out, 3)
      case 'bossRoar':
        this.voice(t, 1.9, 66, 40, [320, 760], 1.4, out)
        this.voice(t, 1.7, 99, 62, [500, 1250], 0.7, out)
        return this.bell(t, 98, 0.35, out)
      case 'shatter':
        for (let i = 0; i < 12; i++) this.tone(1100 + Math.random() * 3600, 900, t + Math.random() * 0.3, 0.12 + Math.random() * 0.3, 0.06 * g, 'sine', out)
        return this.hiss(t, 0.4, 5200, 0.25 * g, out, 0.7)
      case 'arrowHit':
        this.hiss(t, 0.05, 1200, 0.4 * g, out)
        return this.tone(230, 150, t, 0.12, 0.2 * g, 'triangle', out)
      case 'slow':
        this.tone(900, 60, t, 1.1, 0.34, 'sine', out)
        return this.tone(1350, 90, t, 1.2, 0.14, 'triangle', out)
      case 'freeze':
        this.tone(300, 2600, t, 0.35, 0.18, 'sine', out)
        for (let i = 0; i < 9; i++) this.tone(2100 + i * 290, 2050 + i * 290, t + 0.2 + i * 0.035, 1.1, 0.045, 'sine', out)
        return this.hiss(t + 0.15, 0.6, 6500, 0.2, out)
      case 'deny':
        return this.tone(150, 110, t, 0.15, 0.2, 'triangle', out)
      case 'bow':
        this.tone(320, 90, t, 0.16, 0.35 * g, 'triangle', out)
        return this.hiss(t, 0.16, 2400, 0.35 * g, out, 2)
      case 'crystal':
        this.tone(1174, 1174, t, 0.6, 0.1, 'sine', out)
        return this.tone(1760, 1760, t + 0.07, 0.9, 0.1, 'sine', out)
      case 'heal':
        for (const [i, f] of [523, 659, 784].entries()) this.tone(f, f, t + i * 0.09, 0.9, 0.1, 'sine', out)
        return
      case 'slam':
        this.tone(110, 26, t, 0.8, 1.1 * g, 'sine', out)
        this.hiss(t, 0.5, 190, 1.2 * g, out)
        for (let i = 0; i < 6; i++) this.hiss(t + 0.1 + Math.random() * 0.4, 0.05, 1200 + Math.random() * 1500, 0.2 * g, out, 2)
        return
      case 'portal':
        this.tone(82, 440, t, 1.9, 0.3, 'sine', out)
        this.tone(165, 660, t, 2.1, 0.16, 'triangle', out)
        return this.bell(t + 0.4, 293, 0.2, out)
      case 'collapse':
        for (let i = 0; i < 26; i++) this.hiss(t + i * 0.13 + Math.random() * 0.1, 0.3 + Math.random() * 0.6, 90 + Math.random() * 420, 0.7 + Math.random() * 0.5)
        for (let i = 0; i < 16; i++) this.hiss(t + 0.4 + Math.random() * 3.2, 0.06, 900 + Math.random() * 1500, 0.35, this.pan(Math.random() * 2 - 1), 2)
        return this.tone(62, 24, t, 3.4, 0.9, 'sine')
      case 'chest':
        this.voice(t, 0.7, 120, 190, [700, 1500], 0.16, out)
        for (const [i, f] of [587, 740, 880, 1174].entries()) this.tone(f, f, t + 0.5 + i * 0.1, 1.2, 0.09, 'sine', out)
        return
      case 'drone':
        this.tone(210, 260, t, 0.7, 0.14 * g, 'sawtooth', out)
        return this.tone(1400, 1900, t, 0.18, 0.06 * g, 'square', out)
      case 'blink':
        this.tone(1900, 240, t, 0.28, 0.16 * g, 'sine', out)
        return this.hiss(t, 0.3, 4200, 0.4 * g, out, 1.2)
      case 'laser':
        this.tone(1700, 260, t, 0.17, 0.16 * g, 'sawtooth', out)
        return this.tone(2600, 500, t, 0.12, 0.08 * g, 'square', out)
      case 'cast':
        this.tone(300, 880, t, 0.42, 0.18 * g, 'sine', out)
        return this.hiss(t, 0.4, 1900, 0.3 * g, out, 2)
      case 'rewind':
        for (let i = 0; i < 9; i++) this.tone(300 + i * 130, 420 + i * 170, t + i * 0.055, 0.1, 0.09, 'triangle', out)
        return this.hiss(t, 0.7, 2400, 0.35, out, 1)
      case 'mirror':
        this.hiss(t, 0.5, 380, 0.7 * g, out, 1.4)
        return this.tone(1320, 1318, t + 0.35, 1.1, 0.1 * g, 'sine', out)
      case 'ignite':
        this.hiss(t, 0.9, 420, 1.1 * g, out, 0.6)
        return this.tone(80, 150, t, 0.6, 0.3 * g, 'sine', out)
      case 'gate':
        this.tone(120, 96, t, 0.34, 0.16 * g, 'sawtooth', out)
        return this.hiss(t, 0.1, 3000, 0.2 * g, out, 2)
      case 'boon':
        for (const [i, f] of [392, 523, 659, 784, 1046].entries()) this.tone(f, f, t + i * 0.1, 1.3, 0.1, 'sine', out)
        return
      case 'cheer':
        for (let i = 0; i < 5; i++) this.voice(t + i * 0.06 + Math.random() * 0.1, 0.55, 190 + Math.random() * 150, 260 + Math.random() * 170, [700, 1500], 0.12 * g, out)
        return
      case 'select':
        return this.pluck(7, t, 0.075, this.dry)
    }
  }
}
