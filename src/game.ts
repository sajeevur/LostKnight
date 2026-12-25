import * as THREE from 'three'
import type { Audio, Place } from './audio'
import { Ally } from './ally'
import { Boss, Foe, Soldier, type BossKind, type FoeKind, type ShotKind } from './foes'
import { Fx, Telegraph } from './fx'
import { angleDelta, Builder, clamp, damp } from './geo'
import type { Input } from './input'
import { LEVELS } from './levels'
import { surface } from './materials'
import { Player } from './player'
import { CHEER, Rig, type Look } from './rig'
import { freshSave, storeSave, storeSettings, type Boon, type Save, type Settings } from './save'
import type { Hud, Hint } from './ui'
import { TIERS, type View } from './view'
import { Weather } from './weather'
import { prepareWorld, World, type Box, type Era } from './world'

interface Shot { mesh: THREE.Object3D; vel: THREE.Vector3; damage: number; life: number; kind: ShotKind; owner: Foe }
interface Wave { x: number; z: number; r: number; hit: boolean; mesh: THREE.Mesh }
interface Pickup { mesh: THREE.Object3D; kind: 'crystal' | 'heart'; age: number }
interface Person { rig: Rig; x: number; z: number; yaw: number; freed?: number }
interface Prompt { x: number; z: number; label: string; use: () => void; when: () => boolean }
interface Eruption { x: number; z: number; r: number; wait: number; total: number; damage: number; color: number; mark: Telegraph }

const BOONS: Record<Boon, [string, string]> = {
  health: ['Heart of oak', 'Twenty more health.'],
  blade: ['Keener edge', 'Your blows strike twelve percent harder.'],
  hours: ['Borrowed hours', 'Time powers cost less energy.'],
  breath: ['Second wind', 'Twenty more stamina.'],
  ward: ['Steady shield', 'Well-timed blocks are easier and restore health.'],
  crystal: ['Crystal sense', 'Crystals and kills restore more energy.'],
}

const PLACES: Record<Era, Place> = { past: 'village', future: 'ruin', final: 'arena', ancient: 'desert', temple: 'desert', frozen: 'ice', palace: 'ice', city: 'city', spire: 'city', field: 'field' }

export class Game {
  readonly fx: Fx
  world!: World
  weather!: Weather
  player!: Player
  foes: Foe[] = []
  allies: Ally[] = []
  mode: 'load' | 'title' | 'play' | 'over' = 'load'
  controllable = false
  camYaw = Math.PI
  camPitch = 0.2
  slow = 0
  freeze = 0
  sting = 0
  powers = false
  rewinds = false
  tasks: ((dt: number) => void)[] = []
  locked: Foe | null = null
  marker: { x: number; z: number } | null = null
  paused = false
  modal = false
  lastRescued = 0
  private shots: Shot[] = []
  private waves: Wave[] = []
  private pickups: Pickup[] = []
  private people: Person[] = []
  private props: THREE.Object3D[] = []
  private waiters: { cond: () => boolean; done: () => void }[] = []
  private prompts: Prompt[] = []
  private eruptions: Eruption[] = []
  private hintedStage = -1
  private falls = 0
  private fellAt = ''
  private hitstop = 0
  private guide: [number, number] = [0, 0]
  private guideIn = 0
  private run = 0
  private clock = 0
  private distance = 5
  private cine: { from: THREE.Vector3; look: THREE.Vector3 } | null = null
  private hinted = new Set<Hint>()
  private camAt = new THREE.Vector3()
  private spare = new THREE.Vector3()
  private ended: (id: string) => void = () => {}

  constructor(readonly view: View, readonly input: Input, readonly audio: Audio, readonly hud: Hud, public save: Save, readonly settings: Settings) {
    this.fx = new Fx(view.scene)
  }

  get toughness(): number {
    return { story: 0.72, knight: 1, legend: 1.18 }[this.settings.difficulty] * (1 + (this.mode === 'title' ? 0 : this.save.level) * 0.045)
  }

  get fierceness(): number {
    return { story: 0.5, knight: 1, legend: 1.2 }[this.settings.difficulty] * (1 + this.save.level * 0.03)
  }

  get patience(): number {
    return { story: 1.5, knight: Math.max(0.72, 1 - this.save.level * 0.025), legend: Math.max(0.62, 0.82 - this.save.level * 0.02) }[this.settings.difficulty]
  }

  async title(): Promise<void> {
    this.clear()
    this.mode = 'load'
    const run = this.run
    this.hud.play(false)
    this.hud.loading(true)
    await prepareWorld('past')
    if (run !== this.run) return
    this.build(0, 'stood')
    this.mode = 'title'
    this.weather.play(['breeze', 'clear'], true)
    this.player.place(1.2, 33, 0.35)
    this.audio.mood = 'quiet'
    this.audio.place = 'village'
    this.hud.loading(false)
  }

  begin(level: number | null, ended: (id: string) => void): Promise<void> {
    this.ended = ended
    if (level === 0) this.save = { ...freshSave(this.save.endings), reached: this.save.reached }
    if (level !== null) {
      this.save.level = level
      this.save.phase = 0
      const all = Object.keys(BOONS) as Boon[]
      while (this.save.boons.length < level) this.save.boons.push(all[this.save.boons.length % all.length])
    }
    this.save.started = true
    storeSave(this.save)
    return this.enter(this.save.level, this.save.phase)
  }

  private build(level: number, castle: Save['castle']): void {
    const era = LEVELS[level].era
    this.world?.dispose()
    this.weather?.dispose()
    this.player?.dispose()
    const tier = TIERS[this.view.tier]
    this.world = new World(era, castle, tier.grass, tier.flame)
    this.view.scene.add(this.world.group)
    this.view.dressFor(this.world)
    this.weather = new Weather(this.world, this.view, this.audio, tier.density)
    this.weather.calmFlashes = this.settings.calmFlashes
    this.view.scene.add(this.weather.group)
    this.player = new Player(this, this.save.gear)
    this.audio.place = PLACES[era]
    this.audio.fires = this.world.braziers
    this.audio.portal = null
    this.audio.setRoom({ past: 0.2, future: 0.34, final: 0.5, ancient: 0.24, temple: 0.46, frozen: 0.3, palace: 0.55, city: 0.38, spire: 0.5, field: 0.26 }[era])
  }

  async fade(on: boolean, dark = false): Promise<void> {
    const run = this.run
    await this.hud.fade(on, dark)
    if (run !== this.run) await new Promise(() => {})
  }

  private clear(): void {
    this.run++
    this.waiters = []
    this.prompts = []
    this.tasks = []
    this.eruptions.forEach((e) => e.mark.remove())
    this.eruptions = []
    this.marker = null
    this.locked = null
    this.cine = null
    this.slow = this.freeze = this.sting = 0
    this.foes.forEach((f) => f.dispose())
    this.shots.forEach((s) => s.mesh.removeFromParent())
    this.waves.forEach((w) => w.mesh.removeFromParent())
    this.pickups.forEach((p) => p.mesh.removeFromParent())
    this.people.forEach((p) => p.rig.dispose())
    this.allies.forEach((a) => a.dispose())
    this.allies = []
    this.props.forEach((p) => p.removeFromParent())
    this.foes = []
    this.shots = []
    this.waves = []
    this.pickups = []
    this.people = []
    this.props = []
    this.hud.boss(null)
    this.hud.prompt(null)
    this.hud.meter(null)
    this.hud.progress('')
    this.hud.closeModal()
    this.modal = false
  }

  async enter(level: number, phase: number): Promise<void> {
    this.clear()
    const L = LEVELS[level]
    this.mode = 'load'
    this.controllable = false
    this.save.level = level
    this.save.phase = Math.min(phase, L.phases.length - 1)
    this.save.reached = Math.max(this.save.reached, level)
    storeSave(this.save)
    this.powers = level > 0 || phase > 2
    this.rewinds = level > 3
    const run = this.run
    this.hud.loading(true, L.name)
    await Promise.all([prepareWorld(L.era), new Promise((r) => setTimeout(r, 350))])
    if (run !== this.run) return
    const start = L.phases[this.save.phase]
    this.build(level, level === 0 || (level === 1 && this.save.phase < 4) ? 'stood' : this.save.castle)
    this.mode = 'play'
    L.dress?.(this)
    const [x, z, yaw] = start.at
    this.player.place(x, z, yaw)
    this.player.revive()
    this.camYaw = yaw
    this.camPitch = 0.16
    this.weather.play(start.sky, true)
    this.hud.play(true)
    this.hud.loading(false)
    this.controllable = true
    this.resumeInput()
    if (this.save.phase === 0 && this.hintedStage !== level) this.hud.card(L.name, `Stage ${level + 1} of ${LEVELS.length}. ${L.when}`)
    this.hintedStage = level
    void this.runFrom(this.save.phase)
  }

  private async runFrom(first: number): Promise<void> {
    const level = this.save.level
    const L = LEVELS[level]
    for (let i = first; i < L.phases.length; i++) {
      const ph = L.phases[i]
      this.save.phase = i
      storeSave(this.save)
      if (i !== first) {
        this.weather.play(ph.sky)
        this.player.heal(30)
      }
      this.hud.objective(ph.objective)
      this.hud.progress('')
      await ph.run(this)
      this.tasks = []
      this.marker = null
      this.hud.meter(null)
    }
    if (level + 1 >= LEVELS.length) return
    this.save.reached = Math.max(this.save.reached, level + 1)
    storeSave(this.save)
    await this.reward(level)
    await this.enter(level + 1, 0)
  }

  private async reward(level: number): Promise<void> {
    if (this.save.boons.length > level) return
    const pool = (Object.keys(BOONS) as Boon[]).filter((b) => this.save.boons.filter((o) => o === b).length < 3)
    const three: Boon[] = []
    while (three.length < 3) three.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0])
    this.audio.play('boon')
    const pick = await this.choose('Stage complete', 'The crystals answer you. Choose one gift to carry onward.', three.map((b) => ({ id: b, label: BOONS[b][0], note: BOONS[b][1] })))
    this.save.boons.push(pick as Boon)
    storeSave(this.save)
  }

  retry(): Promise<void> {
    return this.enter(this.save.level, this.save.phase)
  }

  finish(id: string): void {
    this.mode = 'over'
    this.controllable = false
    if (!this.save.endings.includes(id)) this.save.endings.push(id)
    const rescued = this.save.rescued
    this.save = { ...freshSave(this.save.endings), reached: this.save.reached, castle: this.save.castle }
    storeSave(this.save)
    this.lastRescued = rescued
    this.ended(id)
  }

  until(cond: () => boolean): Promise<void> {
    return new Promise((done) => this.waiters.push({ cond, done }))
  }

  wait(s: number): Promise<void> {
    const at = this.clock + s
    return this.until(() => this.clock >= at)
  }

  async reach(x: number, z: number, r = 4): Promise<void> {
    this.marker = { x, z }
    await this.until(() => Math.hypot(this.player.pos.x - x, this.player.pos.z - z) < r)
    this.marker = null
  }

  addPrompt(x: number, z: number, label: string, use: () => void, when: () => boolean = () => true): () => void {
    const p: Prompt = { x, z, label, use, when }
    this.prompts.push(p)
    return () => {
      this.prompts = this.prompts.filter((o) => o !== p)
      this.hud.prompt(null)
    }
  }

  async interact(x: number, z: number, label: string): Promise<void> {
    let done = false
    this.marker = { x, z }
    const remove = this.addPrompt(x, z, label, () => (done = true))
    await this.until(() => done)
    remove()
    this.marker = null
  }

  private settle(x: number, z: number, r: number): THREE.Vector3 {
    this.world.resolve(this.spare.set(x, 0, z), r)
    this.world.resolve(this.spare, r)
    return this.spare
  }

  spawn(list: [FoeKind, number, number][], awake = false): void {
    for (const [kind, ax, az] of list) {
      const { x, z } = this.settle(ax, az, 0.75)
      const f = new Soldier(this, kind).place(x, z, Math.atan2(this.player.pos.x - x, this.player.pos.z - z))
      f.awake = awake
      this.foes.push(f)
      this.fx.emit(x, 1, z, 20, 0xff7a4a, { speed: 2.5, size: 0.05, life: 0.8, spread: 1 })
    }
  }

  async clearFoes(): Promise<void> {
    await this.until(() => this.foes.every((f) => !f.alive))
    this.marker = null
    await this.wait(0.7)
  }

  summonBoss(kind: BossKind, x: number, z: number, hp = 1): Boss {
    const b = new Boss(this, kind)
    b.hp = b.maxHp * hp
    b.home.set(this.world.arena ? 0 : x, 0, this.world.arena ? 0 : z + 6)
    this.foes.push(b.place(x, z, Math.atan2(this.player.pos.x - x, this.player.pos.z - z)))
    this.audio.play('bossRoar', x, z)
    this.fx.emit(x, 1.5, z, 70, b.spec.color, { speed: 6, size: 0.08, life: 1.2, spread: 2 })
    return b
  }

  erupt(x: number, z: number, r: number, wait: number, damage: number, color: number): void {
    this.eruptions.push({ x, z, r, wait, total: wait, damage, color, mark: new Telegraph(this.view.scene, x, z, r, 0xff4a20) })
  }

  async say(lines: [string, string][]): Promise<void> {
    this.modal = true
    this.hold()
    await this.hud.say(lines)
    this.modal = false
    this.resumeInput()
  }

  async choose(title: string, text: string, options: { id: string; label: string; note: string }[]): Promise<string> {
    this.modal = true
    this.hold()
    const id = await this.hud.choose(title, text, options)
    this.modal = false
    this.resumeInput()
    return id
  }

  private hold(): void {
    this.hud.prompt(null)
    this.input.enabled = false
    this.input.release()
  }

  private resumeInput(): void {
    this.input.enabled = this.mode === 'play' && !this.paused
    if (this.input.enabled) this.input.capture()
  }

  setPaused(p: boolean): void {
    this.paused = p
    if (p) this.hold()
    else if (!this.modal) this.resumeInput()
  }

  release(rig: Rig): void {
    const p = this.people.find((o) => o.rig === rig)
    if (!p) return
    this.world.rounds = this.world.rounds.filter((r) => r.x !== p.x || r.z !== p.z)
    p.freed = 0
  }

  befriend(look: Look, x: number, z: number, power = 13): void {
    this.world.resolve(this.spare.set(x, 0, z), 0.5)
    this.allies.push(new Ally(this, look, this.spare.x, this.spare.z, power * (1 + this.save.level * 0.05), this.allies.length % 2 ? -1 : 1))
    this.fx.emit(this.spare.x, 1, this.spare.z, 40, 0xffd9a0, { speed: 2.4, size: 0.05, life: 1, spread: 1.2, gravity: -0.6 })
  }

  partWays(): void {
    this.allies.forEach((a) => a.dismiss())
  }

  person(look: Look, x: number, z: number, yaw: number): Rig {
    const rig = new Rig(look)
    rig.root.position.set(x, 0, z)
    rig.root.rotation.y = yaw
    rig.addTo(this.view.scene)
    this.people.push({ rig, x, z, yaw })
    this.world.rounds.push({ x, z, r: 0.4 })
    return rig
  }

  addBox(b: Box): void {
    this.world.boxes.push(b)
  }

  prop(fill: (b: Builder) => void, x: number, z: number, yaw = 0): THREE.Group {
    const b = new Builder(17)
    fill(b)
    const g = b.group(surface)
    g.position.set(x, 0, z)
    g.rotation.y = yaw
    this.view.scene.add(g)
    this.props.push(g)
    return g
  }

  keep(o: THREE.Object3D): void {
    this.view.scene.add(o)
    this.props.push(o)
  }

  openPortal(x: number, z: number): void {
    this.world.openPortal(x, z).target = 1
    this.audio.portal = { x, z, open: 1 }
    this.audio.play('portal', x, z)
  }

  async collapseCastle(): Promise<void> {
    this.controllable = false
    await this.fade(true, true)
    this.player.place(0, 4, Math.PI)
    this.cine = { from: new THREE.Vector3(9, 4.5, 15), look: new THREE.Vector3(0, 5, -22) }
    await this.fade(false)
    await this.wait(0.6)
    this.world.collapse()
    this.audio.play('collapse')
    const end = this.clock + 3.6
    await this.until(() => {
      this.fx.shake = 0.7
      for (let i = 0; i < 5; i++) this.fx.emit((Math.random() - 0.5) * 42, Math.random() * 5, -12 - Math.random() * 30, 1, 0xa39684, { speed: 5, up: 3, size: 0.34, life: 1.8, spread: 3, glow: 0.45 })
      return this.clock > end
    })
    await this.wait(1.4)
    await this.fade(true, true)
    this.cine = null
    this.camYaw = Math.PI
    await this.fade(false)
    this.controllable = true
  }

  bend(power: 'slow' | 'freeze'): void {
    this.audio.play(power)
    const { x, z } = this.player.pos
    if (power === 'slow') {
      this.slow = 5
      this.fx.ring(x, 0.15, z, 0x7ff0e0, 0.5, 16, 0.9)
    } else {
      this.freeze = 3.2
      this.fx.ring(x, 0.15, z, 0xd8ffff, 0.5, 22, 0.6)
      this.fx.ring(x, 1.2, z, 0x9ff5ff, 0.5, 18, 0.7)
      this.fx.emit(x, 1.3, z, 50, 0xb8f8ff, { speed: 9, size: 0.05, life: 0.8, gravity: 0 })
    }
  }

  shoot(x: number, y: number, z: number, yaw: number, speed: number, damage: number, kind: Shot['kind'], owner: Foe): void {
    const b = new Builder(2)
    if (kind === 'arrow') {
      b.cyl({ hex: 0xb99a6b, mat: 'leather' }, 0.012, 0.012, 0.85, 6, { r: [Math.PI / 2, 0, 0] })
      b.cyl({ hex: 0xc8ccd4, mat: 'steel' }, 0.001, 0.03, 0.1, 6, { p: [0, 0, 0.46], r: [Math.PI / 2, 0, 0] })
      for (const r of [0, 2.1, 4.2]) b.box({ hex: 0x9a2a2a, mat: 'cloth' }, 0.004, 0.07, 0.15, { p: [Math.sin(r) * 0.03, Math.cos(r) * 0.03, -0.36], r: [0, 0, -r] })
      b.ball({ hex: 0xff7a3a, mat: 'glow' }, 0.028, { p: [0, 0, 0.4] }, 6)
    } else if (kind === 'orb') {
      b.ball({ hex: 0xffc648, mat: 'glow' }, 0.17, {}, 16)
      b.torus({ hex: 0xe9b860, mat: 'brass' }, 0.27, 0.022, { seg: 28 }).torus({ hex: 0xe9b860, mat: 'brass' }, 0.27, 0.022, { r: [0, Math.PI / 2, 0], seg: 28 })
    } else if (kind === 'bolt') {
      b.cyl({ hex: 0xff4f9a, mat: 'glow' }, 0.03, 0.045, 0.7, 8, { r: [Math.PI / 2, 0, 0] })
    } else if (kind === 'shard') {
      b.cyl({ hex: 0xbfe8fc, mat: 'ice' }, 0.001, 0.075, 0.75, 6, { p: [0, 0, 0.2], r: [Math.PI / 2, 0, 0] })
      b.cyl({ hex: 0xbfe8fc, mat: 'ice' }, 0.075, 0.001, 0.3, 6, { p: [0, 0, -0.32], r: [Math.PI / 2, 0, 0] })
      b.ball({ hex: 0x6fd0ff, mat: 'glow' }, 0.035, { p: [0, 0, -0.4] }, 8)
    } else {
      b.cyl({ hex: 0xff8a3a, mat: 'glow' }, 0.001, 0.13, 1.1, 4, { r: [Math.PI / 2, 0, 0], s: [1, 1, 0.25] })
      b.torus({ hex: 0xf0b04a, mat: 'brass' }, 0.1, 0.03, { p: [0, 0, -0.5], seg: 14 })
    }
    const mesh = b.group(surface)
    mesh.position.set(x, y, z)
    mesh.rotation.y = yaw
    this.view.scene.add(mesh)
    this.shots.push({ mesh, vel: new THREE.Vector3(Math.sin(yaw) * speed, 0, Math.cos(yaw) * speed), damage, life: kind === 'orb' ? 5.5 : 3.2, kind, owner })
  }

  launchRing(x: number, z: number, hex: number): void {
    const mesh = new THREE.Mesh(
      new THREE.TorusGeometry(1, 0.035, 6, 90),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(5), transparent: true, opacity: 0.9, depthWrite: false }),
    )
    mesh.rotation.x = Math.PI / 2
    mesh.position.set(x, 0.55, z)
    this.view.scene.add(mesh)
    this.waves.push({ x, z, r: 0.8, hit: false, mesh })
    this.audio.play('cast', x, z)
    this.hint('ring')
  }

  stop(t: number): void {
    this.hitstop = Math.max(this.hitstop, t)
  }

  hint(h: Hint): void {
    if (this.hinted.has(h)) return
    this.hinted.add(h)
    this.hud.hint(h, this.input.touch)
  }

  wake(at: THREE.Vector3, r: number): void {
    for (const f of this.foes) if (f.pos.distanceTo(at) < r) f.awake = true
  }

  token(f: Foe): boolean {
    return this.foes.filter((o) => o !== f && o.alive && o instanceof Soldier && o.melee && o.attacking).length < (this.settings.difficulty === 'legend' || (this.settings.difficulty === 'knight' && this.save.level > 4) ? 3 : 2)
  }

  aim(from: THREE.Vector3, yaw: number): number | null {
    if (this.locked?.alive && this.locked.pos.distanceTo(from) < 7) return Math.atan2(this.locked.pos.x - from.x, this.locked.pos.z - from.z)
    let best: number | null = null
    let score = 9
    for (const f of this.foes) {
      if (!f.alive) continue
      const a = Math.atan2(f.pos.x - from.x, f.pos.z - from.z)
      const d = f.pos.distanceTo(from) - f.radius
      const off = Math.abs(angleDelta(yaw, a))
      if (d > 4.4 || (off > 1.9 && d > 2.2)) continue
      const s = d + off * 1.4
      if (s < score) {
        score = s
        best = a
      }
    }
    return best
  }

  nearestFoeYaw(range: number): number | null {
    const f = this.nearest(range)
    return f ? Math.atan2(f.pos.x - this.player.pos.x, f.pos.z - this.player.pos.z) : null
  }

  private nearest(range: number): Foe | null {
    let best: Foe | null = null
    let dist = range
    for (const f of this.foes) {
      const d = f.pos.distanceTo(this.player.pos)
      if (f.alive && d < dist) {
        best = f
        dist = d
      }
    }
    return best
  }

  onKill(f: Foe): void {
    if (this.locked === f) this.locked = f.boss ? null : this.nearest(12)
    if (f.boss) {
      this.stop(0.25)
      this.fx.shake = 1
      this.weather.strike(0.05)
      this.foes.forEach((o) => {
        if (o !== f && o.alive) o.hurt(999, true, f.pos)
      })
      return
    }
    this.player.charge(8)
    const low = this.player.hp < 55
    this.drop(Math.random() < (low ? 0.6 : 0.22) ? 'heart' : 'crystal', f.pos.x, f.pos.z)
  }

  onBossStage(b: Boss): void {
    this.audio.play('bossRoar')
    if (this.world.era !== 'palace' && this.world.era !== 'temple') this.weather.strike(0.1)
    this.fx.ring(b.pos.x, 0.2, b.pos.z, b.spec.color, 1, 26, 1.2)
    const near = (dx: number, dz: number): [number, number] => {
      const p = new THREE.Vector3(b.home.x + dx, 0, b.home.z + dz)
      this.world.resolve(p, 0.8)
      return [p.x, p.z]
    }
    this.gift('heart', [near(-5, 5), near(5, 5)])
    this.gift('crystal', [near(0, 7)])
    const k = b.stage - 2
    this.hud.bark(b.spec.name, b.spec.lines[k])
    this.spawn(b.spec.help[k].map(([kind, x, z]): [FoeKind, number, number] => [kind, ...near(x, z)]), true)
    if (b.stage === 3 && b.spec.curses) {
      this.player.curse = 6
      this.hint('curse')
    }
  }

  onDeath(): void {
    this.controllable = false
    const at = this.clock + 1.7
    this.waiters = [{ cond: () => this.clock >= at, done: () => {
      this.input.enabled = false
      this.input.release()
      const here = `${this.save.level}.${this.save.phase}`
      this.falls = this.fellAt === here ? this.falls + 1 : 1
      this.fellAt = here
      const gentler = this.falls > 1 && this.settings.difficulty !== 'story' ? () => {
        this.settings.difficulty = this.settings.difficulty === 'legend' ? 'knight' : 'story'
        storeSettings(this.settings)
        void this.retry()
      } : null
      this.hud.fallen(() => void this.retry(), gentler, this.settings.difficulty === 'legend' ? 'Knight' : 'Story')
    } }]
  }

  private drop(kind: Pickup['kind'], x: number, z: number): void {
    const b = new Builder(6)
    if (kind === 'crystal') {
      b.add(new THREE.OctahedronGeometry(0.16, 0), { hex: 0x5fe8d6, mat: 'glow' }, { s: [0.7, 1.6, 0.7] })
      b.add(new THREE.OctahedronGeometry(0.09, 0), { hex: 0xa8fff2, mat: 'glow' }, { s: [0.7, 1.5, 0.7], p: [0.14, -0.08, 0.03], r: [0, 0, -0.4] })
    } else {
      b.lathe({ hex: 0xc22f3a, mat: 'marble' }, [[0.001, -0.17], [0.09, -0.15], [0.12, -0.05], [0.06, 0.06], [0.05, 0.13], [0.07, 0.15]], { seg: 18 })
      b.cyl({ hex: 0x8a6240, mat: 'wood' }, 0.045, 0.045, 0.08, 10, { p: [0, 0.18, 0] })
      b.torus({ hex: 0xe9ae4c, mat: 'brass' }, 0.066, 0.012, { p: [0, 0.07, 0], r: [Math.PI / 2, 0, 0], seg: 16 })
    }
    const mesh = b.group(surface)
    mesh.position.set(x, 0.7, z)
    this.view.scene.add(mesh)
    this.pickups.push({ mesh, kind, age: 0 })
  }

  gift(kind: Pickup['kind'], spots: [number, number][]): void {
    for (const [x, z] of spots) this.drop(kind, x, z)
  }

  step(real: number): void {
    const dt = Math.min(real, 0.05)
    this.input.update(dt)
    if (this.paused || this.mode === 'load' || !this.world) return
    const frozen = this.modal || this.mode !== 'play'
    let t = dt
    if (this.hitstop > 0) {
      this.hitstop -= dt
      t = dt * 0.06
    }
    if (!frozen) {
      this.clock += dt
      this.simulate(t, dt)
      const ready = this.waiters.filter((w) => w.cond())
      if (ready.length) {
        this.waiters = this.waiters.filter((w) => !ready.includes(w))
        ready.forEach((w) => w.done())
      }
    } else {
      this.input.takeLook()
      this.player.rig.root.position.copy(this.player.pos)
      this.player.rig.update(dt, 0, null)
      if (this.mode === 'title') this.camYaw += dt * 0.04
      this.foes.forEach((f) => f.rig.shade(dt))
    }
    this.people = this.people.filter((p) => {
      if (p.freed !== undefined) {
        p.freed += dt
        const yaw = Math.atan2(this.player.pos.x - p.rig.root.position.x, this.player.pos.z - p.rig.root.position.z)
        p.rig.root.rotation.y += angleDelta(p.rig.root.rotation.y, yaw) * Math.min(1, dt * 5)
        p.rig.update(dt, 0, p.freed < 2.2 ? CHEER : null, 8)
        const k = clamp((p.freed - 3.4) / 1.8, 0, 1)
        if (k > 0) {
          p.rig.setDissolve(k)
          if (Math.random() < 0.8) this.fx.emit(p.rig.root.position.x, 0.3 + Math.random() * 1.6, p.rig.root.position.z, 1, 0xffdca0, { speed: 0.6, up: 1.5, size: 0.035, life: 1.1, gravity: -1, spread: 0.7 })
        }
        p.rig.shade(dt)
        if (k < 1) return true
        p.rig.dispose()
        return false
      }
      const d = Math.hypot(this.player.pos.x - p.x, this.player.pos.z - p.z)
      const want = d < 7 ? Math.atan2(this.player.pos.x - p.x, this.player.pos.z - p.z) : p.yaw
      p.rig.root.rotation.y += angleDelta(p.rig.root.rotation.y, want) * Math.min(1, dt * 3)
      p.rig.update(dt, 0, null)
      p.rig.shade(dt)
      return true
    })
    this.player.visuals(dt)
    this.fx.update(t)
    this.world.update(dt, this.player.pos)
    this.camera(dt)
    this.weather.update(dt, this.view.camera.position)
    this.view.follow(this.player.pos)
    const s = this.view.state
    s.slow = damp(s.slow, this.slow > 0 ? 1 : 0, 6, dt)
    s.freeze = damp(s.freeze, this.freeze > 0 ? 1 : 0, 9, dt)
    s.curse = damp(s.curse, this.player.curse > 0 ? 1 : 0, 5, dt)
    s.hurt = damp(s.hurt, Math.max(this.sting, this.player.hp < 28 && this.mode === 'play' ? 0.45 + Math.sin(this.clock * 5) * 0.15 : 0), 10, dt)
    this.sound(dt)
  }

  private sound(dt: number): void {
    const a = this.audio
    if (this.mode === 'play') {
      const fighting = this.foes.some((f) => f.alive && (f.awake || f.pos.distanceTo(this.player.pos) < 13))
      a.mood = this.foes.some((f) => f.boss && f.alive) ? 'boss' : fighting ? 'fight' : 'quiet'
    }
    a.listener.x = this.player.pos.x
    a.listener.z = this.player.pos.z
    a.listener.yaw = this.camYaw
    a.update(dt, this.freeze > 0 ? 0.35 : this.slow > 0 ? 0.6 : 1)
  }

  private simulate(t: number, dt: number): void {
    const p = this.player
    this.slow = Math.max(0, this.slow - dt)
    this.freeze = Math.max(0, this.freeze - dt)
    this.sting = Math.max(0, this.sting - dt * 3)

    if (this.input.take('lock')) this.locked = this.locked ? null : this.nearest(20)
    if (this.locked && (!this.locked.alive || this.locked.pos.distanceTo(p.pos) > 26)) this.locked = null

    p.update(t * (p.curse > 0 ? 0.55 : 1))
    this.foes.forEach((f) => f.update(t))
    this.foes = this.foes.filter((f) => {
      if (f.gone) f.dispose()
      return !f.gone
    })
    this.allies.forEach((a) => a.update(dt))
    this.allies = this.allies.filter((a) => {
      if (a.gone) a.dispose()
      return !a.gone
    })
    this.moveShots(t)
    this.moveWaves(t)
    this.explode(t)
    this.tasks.forEach((f) => f(t))
    this.collect(t)

    let best: Prompt | null = null
    let range = 3
    for (const q of this.prompts) {
      const d = Math.hypot(p.pos.x - q.x, p.pos.z - q.z)
      if (d < range && q.when()) {
        best = q
        range = d
      }
    }
    this.hud.prompt(best ? best.label : null, this.input.touch)
    if (best && this.input.take('interact')) {
      this.audio.play('select')
      best.use()
    }
    const foe = this.nearest(200)
    const goal = this.marker ?? (foe && foe.pos.distanceTo(p.pos) > 12 ? foe.pos : null)
    if (goal) {
      const far = Math.hypot(goal.x - p.pos.x, goal.z - p.pos.z)
      if ((this.guideIn -= dt) <= 0 || Math.hypot(this.guide[0] - p.pos.x, this.guide[1] - p.pos.z) < 2) {
        this.guideIn = 0.4
        this.guide = this.world.route(p.pos.x, p.pos.z, goal.x, goal.z)
      }
      this.hud.pointer(far > 3.4 ? this.project(this.guide[0], 2.4, this.guide[1]) : null, Math.round(far))
    } else {
      this.guideIn = 0
      this.hud.pointer(null)
    }

    const boss = this.foes.find((f): f is Boss => f instanceof Boss && f.alive)
    this.hud.boss(boss ? boss.hp / boss.maxHp : null, boss?.spec.name)
    this.hud.vitals([p.hp / p.maxHp, p.stamina / p.maxStamina, p.energy / 100], [p.maxHp / 100, p.maxStamina / 100], this.powers, this.rewinds, [p.energy < p.cost('slow'), p.energy < p.cost('freeze'), p.energy < p.cost('rewind')], [this.slow > 0, this.freeze > 0])
    this.hud.bars(
      this.foes.filter((f) => f.alive && !f.boss && f.pos.distanceTo(p.pos) < 16 && (f.hp < f.maxHp || f === this.locked))
        .map((f) => ({ at: this.project(f.pos.x, f.height + 0.45, f.pos.z), k: f.hp / f.maxHp })),
      this.locked ? this.project(this.locked.pos.x, this.locked.height * 0.6, this.locked.pos.z) : null,
    )
  }

  private moveShots(t: number): void {
    const p = this.player
    const scale = this.freeze > 0 ? 0 : this.slow > 0 ? 0.28 : 1
    this.shots = this.shots.filter((s) => {
      s.mesh.position.addScaledVector(s.vel, t * scale)
      s.life -= t * scale
      const at = s.mesh.position
      if (s.kind === 'orb') {
        const want = Math.atan2(p.pos.x - at.x, p.pos.z - at.z)
        const have = Math.atan2(s.vel.x, s.vel.z)
        const turn = have + clamp(angleDelta(have, want), -1.1 * t * scale, 1.1 * t * scale)
        const v = Math.hypot(s.vel.x, s.vel.z)
        s.vel.set(Math.sin(turn) * v, 0, Math.cos(turn) * v)
        s.mesh.rotation.x += t * scale * 3
        s.mesh.rotation.y += t * scale * 2
        if (Math.random() < 0.5) this.fx.emit(at.x, at.y, at.z, 1, 0xffc648, { speed: 0.5, up: 0, size: 0.035, life: 0.5, gravity: 0 })
      }
      if (s.kind === 'hand') {
        s.mesh.rotation.z += t * scale * 14
        if (Math.random() < 0.4) this.fx.emit(at.x, at.y, at.z, 1, 0xff8a3a, { speed: 0.4, up: 0, size: 0.04, life: 0.4, gravity: 0 })
      }
      let keep = s.life > 0
      if (scale > 0 && Math.hypot(at.x - p.pos.x, at.z - p.pos.z) < 0.62 && p.alive) {
        const r = p.hurt(s.damage, new THREE.Vector3(at.x - s.vel.x, 0, at.z - s.vel.z))
        if (r === 'parried' && s.owner.alive) {
          const a = Math.atan2(s.owner.pos.x - at.x, s.owner.pos.z - at.z)
          s.owner.hurt(s.damage * 2, false, p.pos)
          this.fx.ring(at.x, 1.3, at.z, 0xfff0b8, 0.2, 1.2, 0.25)
          this.fx.emit(at.x + Math.sin(a), 1.3, at.z + Math.cos(a), 8, 0xfff0b8)
        }
        if (r !== 'missed') keep = false
      }
      if (keep && !this.world.sees(at.x, at.z, at.x + s.vel.x * 0.01, at.z + s.vel.z * 0.01)) {
        keep = false
        this.fx.emit(at.x, at.y, at.z, 6, 0xc9b28a, { size: 0.03, glow: 0.7 })
        this.audio.play('arrowHit', at.x, at.z)
      }
      if (!keep) this.discard(s.mesh)
      return keep
    })
  }

  private explode(t: number): void {
    const p = this.player
    const scale = this.freeze > 0 ? 0 : this.slow > 0 ? 0.35 : 1
    this.eruptions = this.eruptions.filter((e) => {
      e.wait -= t * scale
      e.mark.progress(1 - e.wait / e.total)
      if (e.wait > 0) return true
      e.mark.remove()
      this.fx.emit(e.x, 0.2, e.z, 16, e.color, { speed: 3, up: 7, size: 0.09, life: 0.7, spread: e.r * 1.2, glow: 1.5 })
      this.fx.ring(e.x, 0.12, e.z, e.color, 0.2, e.r * 1.25, 0.3)
      this.audio.play('slam', e.x, e.z)
      if (Math.hypot(p.pos.x - e.x, p.pos.z - e.z) < e.r) p.hurt(e.damage, new THREE.Vector3(e.x, 0, e.z), true)
      return false
    })
  }

  private discard(o: THREE.Object3D): void {
    o.removeFromParent()
    o.traverse((m) => {
      if (m instanceof THREE.Mesh) m.geometry.dispose()
    })
  }

  private moveWaves(t: number): void {
    const p = this.player
    const scale = this.freeze > 0 ? 0 : this.slow > 0 ? 0.35 : 1
    this.waves = this.waves.filter((w) => {
      w.r += t * scale * 11
      w.mesh.scale.set(w.r, w.r, 3)
      ;(w.mesh.material as THREE.MeshBasicMaterial).opacity = clamp((26 - w.r) / 6, 0, 0.95)
      const d = Math.hypot(p.pos.x - w.x, p.pos.z - w.z)
      if (!w.hit && scale > 0 && Math.abs(d - w.r) < 0.5) {
        const r = p.hurt(9, new THREE.Vector3(w.x, 0, w.z), true)
        if (r === 'hit') {
          w.hit = true
          p.curse = 3
        }
      }
      if (w.r < 26) return true
      this.discard(w.mesh)
      return false
    })
  }

  private collect(t: number): void {
    const p = this.player
    this.pickups = this.pickups.filter((q) => {
      q.age += t
      const m = q.mesh.position
      q.mesh.rotation.y += t * 2
      m.y = 0.72 + Math.sin(q.age * 2.4) * 0.09
      const d = Math.hypot(m.x - p.pos.x, m.z - p.pos.z)
      if (d < 3.4 && q.age > 0.5 && p.alive) {
        const k = Math.min(1, (t * 9) / Math.max(0.2, d))
        m.x += (p.pos.x - m.x) * k
        m.z += (p.pos.z - m.z) * k
      }
      if (d > 0.7 || q.age < 0.5 || !p.alive) return true
      if (q.kind === 'crystal') {
        p.charge(26)
        this.audio.play('crystal')
      } else {
        p.heal(28)
        this.audio.play('heal')
      }
      this.fx.emit(m.x, 1, m.z, 14, q.kind === 'crystal' ? 0x7ff0e0 : 0xff8a7a, { speed: 2.4, size: 0.04, life: 0.6, gravity: -1 })
      this.discard(q.mesh)
      return false
    })
  }

  private project(x: number, y: number, z: number): { x: number; y: number; behind: boolean } {
    const v = new THREE.Vector3(x, y, z).project(this.view.camera)
    return { x: v.x, y: v.y, behind: v.z > 1 }
  }

  private camera(dt: number): void {
    const cam = this.view.camera
    const p = this.player
    if (this.cine) {
      cam.position.copy(this.cine.from)
      cam.lookAt(this.cine.look)
    } else {
      const look = this.input.takeLook()
      const k = 0.0024 * this.settings.sensitivity
      if (this.mode === 'play' && !this.modal) {
        this.camYaw -= look.x * k
        this.camPitch = clamp(this.camPitch + look.y * k, -0.25, 1.05)
        if (this.locked) {
          const a = Math.atan2(this.locked.pos.x - p.pos.x, this.locked.pos.z - p.pos.z)
          this.camYaw += angleDelta(this.camYaw, a) * Math.min(1, dt * 5)
          this.camPitch = damp(this.camPitch, this.locked.boss ? 0.13 : 0.22, 3, dt)
        } else if (this.input.touch && this.input.sinceLook > 1 && p.speed > 2 && p.state === 'free') {
          const off = angleDelta(this.camYaw, p.yaw)
          if (Math.abs(off) < 2.2) this.camYaw += off * Math.min(1, dt * 1.1)
        }
      }
      const title = this.mode === 'title'
      const portrait = cam.aspect < 1
      const yaw = title ? Math.PI + 0.16 + Math.sin(this.camYaw * 4) * 0.12 : this.camYaw
      const pitch = title ? 0.02 : this.camPitch
      const want = title ? (portrait ? 4.6 : 3.7) : (portrait ? 6.1 : 4.7) + (this.locked?.boss ? 1.7 : 0)
      const side = title ? (portrait ? 0 : -1.05) : portrait ? 0.15 : 0.5
      const px = p.pos.x - Math.cos(yaw) * side
      const pz = p.pos.z + Math.sin(yaw) * side
      const py = title ? (portrait ? 0.9 : 1.35) : 1.62
      const fx = Math.sin(yaw) * Math.cos(pitch)
      const fy = -Math.sin(pitch)
      const fz = Math.cos(yaw) * Math.cos(pitch)
      this.camAt.set(damp(this.camAt.x, px, 18, dt), py, damp(this.camAt.z, pz, 18, dt))
      if (this.camAt.distanceTo(new THREE.Vector3(px, py, pz)) > 4) this.camAt.set(px, py, pz)
      const free = this.world.clearance(this.camAt.x, py, this.camAt.z, this.camAt.x - fx * want, py - fy * want, this.camAt.z - fz * want, 0.28) * want
      this.distance = free < this.distance ? Math.max(0.7, free) : damp(this.distance, free, 4, dt)
      cam.position.set(this.camAt.x - fx * this.distance, Math.max(0.35, py - fy * this.distance), this.camAt.z - fz * this.distance)
      cam.lookAt(cam.position.x + fx, cam.position.y + fy, cam.position.z + fz)
    }
    if (this.fx.shake > 0 && !this.settings.calmFlashes) {
      const s = this.fx.shake ** 2 * 0.2
      cam.position.x += (Math.random() - 0.5) * s
      cam.position.y += (Math.random() - 0.5) * s
      cam.rotation.z += (Math.random() - 0.5) * s * 0.12
    }
    cam.updateMatrixWorld()
  }

  regear(): void {
    const { pos, yaw, hp, energy } = this.player
    this.player.dispose()
    this.player = new Player(this, this.save.gear)
    this.player.place(pos.x, pos.z, yaw)
    this.player.hp = hp
    this.player.energy = energy
  }
}
