import * as THREE from 'three'
import { Lane, Telegraph, Trail } from './fx'
import type { Game } from './game'
import { angleDelta, damp, turnToward } from './geo'
import { CLIPS, HURT, Rig, sample, type Clip, type Look, type Pose } from './rig'

export type FoeKind =
  | 'swordsman' | 'archer' | 'brute'
  | 'spearman' | 'priest' | 'sentinel'
  | 'raider' | 'hunter' | 'wraith'
  | 'trooper' | 'drone' | 'mech'
export type ShotKind = 'arrow' | 'hand' | 'orb' | 'bolt' | 'shard'

export abstract class Foe {
  readonly pos = new THREE.Vector3()
  readonly rig: Rig
  yaw = 0
  alive = true
  gone = false
  awake = false
  hp: number
  maxHp: number
  protected vel = new THREE.Vector3()
  protected fade = 0

  constructor(protected game: Game, look: Look, hp: number, readonly radius: number, readonly height: number) {
    this.rig = new Rig(look)
    this.rig.addTo(game.view.scene)
    this.hp = this.maxHp = Math.round(hp * game.toughness)
  }

  place(x: number, z: number, yaw: number): this {
    this.pos.set(x, 0, z)
    this.yaw = yaw
    this.rig.root.position.copy(this.pos)
    this.rig.root.rotation.y = yaw
    return this
  }

  abstract readonly boss: boolean
  abstract think(dt: number): void
  abstract hurt(damage: number, heavy: boolean, from: THREE.Vector3): boolean

  get timeScale(): number {
    const g = this.game
    if (g.freeze > 0) return this.boss ? 0.35 : 0
    if (g.slow > 0) return this.boss ? 0.55 : 0.28
    return 1
  }

  update(dt: number): void {
    const t = dt * this.timeScale
    if (this.alive) this.think(t)
    else {
      this.fade += dt
      this.rig.setDissolve(Math.min(1, this.fade / (this.boss ? 3 : 0.95)))
      if (Math.random() < 0.7) this.game.fx.emit(this.pos.x, 0.3 + Math.random() * this.height, this.pos.z, 1, 0x7ff0e0, { speed: 0.8, up: 1.4, size: 0.035, life: 1, gravity: -1, spread: 0.7 })
      if (this.fade > (this.boss ? 3 : 0.95)) this.gone = true
    }
    this.rig.root.position.copy(this.pos)
    this.rig.root.rotation.y = this.yaw
    this.rig.setTint(0x3fd8e8, this.alive && this.game.freeze > 0 ? 0.55 : 0)
    this.rig.shade(dt)
  }

  protected move(dt: number, x: number, z: number, accel = 8): void {
    this.vel.x = damp(this.vel.x, x, accel, dt)
    this.vel.z = damp(this.vel.z, z, accel, dt)
    this.pos.addScaledVector(this.vel, dt)
    for (const o of this.game.foes) {
      if (o === this || !o.alive) continue
      const dx = this.pos.x - o.pos.x
      const dz = this.pos.z - o.pos.z
      const d = Math.hypot(dx, dz) || 0.01
      const gap = this.radius + o.radius + 0.25
      if (d < gap) {
        this.pos.x += (dx / d) * (gap - d) * 0.5
        this.pos.z += (dz / d) * (gap - d) * 0.5
      }
    }
    const p = this.game.player.pos
    const dx = this.pos.x - p.x
    const dz = this.pos.z - p.z
    const d = Math.hypot(dx, dz) || 0.01
    const gap = this.radius + 0.42
    if (d < gap) {
      this.pos.x += (dx / d) * (gap - d)
      this.pos.z += (dz / d) * (gap - d)
    }
    this.game.world.resolve(this.pos, this.radius)
  }

  protected steps(weight: number): void {
    if (this.rig.takeStep()) this.game.audio.footstep(this.game.world.footing(this.pos.x, this.pos.z), this.pos.x, this.pos.z, weight)
  }

  protected sparks(from: THREE.Vector3, count: number, color: number): void {
    const a = Math.atan2(from.x - this.pos.x, from.z - this.pos.z)
    this.game.fx.emit(this.pos.x + Math.sin(a) * this.radius, this.height * 0.62, this.pos.z + Math.cos(a) * this.radius, count, color, { speed: 6, size: 0.05, life: 0.45 })
  }

  dispose(): void {
    this.rig.dispose()
  }
}

type Role = 'melee' | 'ranged' | 'heavy' | 'blink' | 'flyer'

interface Spec {
  role: Role
  hp: number
  speed: number
  reach: number
  damage: number
  windup: number
  recover: number
  clip: string
  radius: number
  height: number
  look: Look
  shot?: ShotKind
  shots?: number
}

const SPECS: Record<FoeKind, Spec> = {
  swordsman: { role: 'melee', hp: 52, speed: 3.7, reach: 2.2, damage: 13, windup: 0.62, recover: 0.8, clip: 'slashA', radius: 0.45, height: 1.75, look: { kind: 'swordsman', cloth: 0x7a1f28 } },
  archer: { role: 'ranged', hp: 34, speed: 3.2, reach: 17, damage: 11, windup: 1.15, recover: 1.1, clip: 'bow', radius: 0.42, height: 1.72, look: { kind: 'archer', cloth: 0x5a2430 }, shot: 'arrow' },
  brute: { role: 'heavy', hp: 120, speed: 2.5, reach: 2.8, damage: 26, windup: 1.05, recover: 1.25, clip: 'overhead', radius: 0.68, height: 2.1, look: { kind: 'brute', cloth: 0x6e1a22 } },
  spearman: { role: 'melee', hp: 58, speed: 3.6, reach: 3.1, damage: 14, windup: 0.72, recover: 0.85, clip: 'thrust', radius: 0.45, height: 1.8, look: { kind: 'swordsman', theme: 'gold', cloth: 0xe8dcc0, weapon: 'spear' } },
  priest: { role: 'ranged', hp: 46, speed: 2.8, reach: 17, damage: 13, windup: 1.2, recover: 1.3, clip: 'cast', radius: 0.42, height: 1.75, look: { kind: 'archer', theme: 'gold', cloth: 0x24608e, weapon: 'staff' }, shot: 'orb' },
  sentinel: { role: 'heavy', hp: 135, speed: 2.5, reach: 2.9, damage: 27, windup: 1.05, recover: 1.2, clip: 'overhead', radius: 0.7, height: 2.2, look: { kind: 'brute', theme: 'gold', cloth: 0x24608e, size: 1.24 } },
  raider: { role: 'melee', hp: 66, speed: 4.1, reach: 2.2, damage: 16, windup: 0.58, recover: 0.72, clip: 'slashB', radius: 0.46, height: 1.8, look: { kind: 'swordsman', theme: 'ice', cloth: 0x2a4a6e, weapon: 'axe' } },
  hunter: { role: 'ranged', hp: 46, speed: 3.4, reach: 18, damage: 12, windup: 1.0, recover: 1.0, clip: 'bow', radius: 0.42, height: 1.75, look: { kind: 'archer', theme: 'ice', cloth: 0x34587e }, shot: 'shard', shots: 2 },
  wraith: { role: 'blink', hp: 54, speed: 4.3, reach: 2.4, damage: 16, windup: 0.66, recover: 0.8, clip: 'slashA', radius: 0.42, height: 1.75, look: { kind: 'archer', theme: 'ice', cloth: 0x1c3350, weapon: 'icicle' } },
  trooper: { role: 'melee', hp: 76, speed: 4.4, reach: 2.4, damage: 17, windup: 0.54, recover: 0.64, clip: 'slashA', radius: 0.46, height: 1.8, look: { kind: 'swordsman', theme: 'chrome', cloth: 0x2a2140, weapon: 'energy' } },
  drone: { role: 'flyer', hp: 40, speed: 4.4, reach: 16, damage: 8, windup: 0.9, recover: 1.2, clip: 'cast', radius: 0.55, height: 2.1, look: { kind: 'drone', theme: 'chrome', cloth: 0 }, shot: 'bolt', shots: 3 },
  mech: { role: 'heavy', hp: 170, speed: 2.8, reach: 3, damage: 29, windup: 0.98, recover: 1.1, clip: 'overhead', radius: 0.76, height: 2.4, look: { kind: 'brute', theme: 'chrome', cloth: 0x2a2140, size: 1.36 } },
}

const SPEED: Record<ShotKind, number> = { arrow: 21, hand: 13, orb: 8.5, bolt: 18, shard: 17 }
const SHIELDED: Pose = { torso: [0.12, 0.4, 0], armL: [-1.1, -0.75, 0], foreL: [-0.95, 0, 0], armR: [-0.4, -0.4, 0], foreR: [-0.7, 0, 0] }

export class Soldier extends Foe {
  readonly boss = false
  private spec: Spec
  private state: 'idle' | 'chase' | 'windup' | 'recover' | 'stagger' = 'idle'
  private t = 0
  private wait = Math.random() * 0.6
  private strafe = Math.random() < 0.5 ? -1 : 1
  private path = new THREE.Vector3()
  private rethink = 0
  private circle: Telegraph | null = null
  private exposed = 0
  private stunned = 0
  private burst = 0
  private vanish = 2 + Math.random() * 2
  private hover = Math.random() * 6

  constructor(game: Game, readonly kind: FoeKind) {
    const s = SPECS[kind]
    super(game, s.look, s.hp, s.radius, s.height)
    this.spec = s
  }

  get melee(): boolean {
    return this.spec.role !== 'ranged' && this.spec.role !== 'flyer'
  }

  get attacking(): boolean {
    return this.state === 'windup'
  }

  think(dt: number): void {
    const g = this.game
    const p = g.player
    const s = this.spec
    this.t += dt
    this.wait -= dt
    this.exposed -= dt
    this.vanish -= dt
    const dx = p.pos.x - this.pos.x
    const dz = p.pos.z - this.pos.z
    const d = Math.hypot(dx, dz)
    const toward = Math.atan2(dx, dz)
    const sees = p.alive && g.world.sees(this.pos.x, this.pos.z, p.pos.x, p.pos.z)
    let pose: Pose | null = null
    let rate = 14

    if (this.state === 'idle') {
      this.move(dt, 0, 0)
      if (this.awake || (sees && d < 13)) {
        g.audio.play(s.role === 'flyer' ? 'drone' : 'growl', this.pos.x, this.pos.z)
        g.wake(this.pos, 16)
        this.state = 'chase'
      }
    } else if (this.state === 'chase') {
      if (!p.alive) this.move(dt, 0, 0)
      else if (!sees) {
        this.rethink -= dt
        if (this.rethink <= 0) {
          this.rethink = 0.45
          const next = g.world.route(this.pos.x, this.pos.z, p.pos.x, p.pos.z)
          this.path.set(next[0], 0, next[1])
        }
        const a = Math.atan2(this.path.x - this.pos.x, this.path.z - this.pos.z)
        this.yaw = turnToward(this.yaw, a, dt * 6)
        this.move(dt, Math.sin(a) * s.speed, Math.cos(a) * s.speed)
      } else {
        this.rethink = 0
        this.yaw = turnToward(this.yaw, toward, dt * 7)
        if (this.melee) this.meleeMove(dt, d, toward)
        else this.archerMove(dt, d, toward)
      }
      if (s.role === 'heavy' && this.exposed <= 0) pose = SHIELDED
    } else if (this.state === 'windup') {
      const k = this.t / s.windup
      pose = sample(CLIPS[s.clip] as Clip, Math.min(0.45, k * 0.45))
      rate = 20
      if (k < 0.75) this.yaw = turnToward(this.yaw, toward, dt * (s.role === 'heavy' ? 2.6 : 5))
      this.move(dt, 0, 0)
      this.circle?.progress(k)
      if (k >= 1) this.strike()
    } else if (this.state === 'recover') {
      const k = this.t / s.recover
      pose = sample(CLIPS[s.clip] as Clip, 0.45 + Math.min(1, k * 1.6) * 0.55)
      rate = 30
      const drive = this.t < 0.16 && (s.role === 'melee' || s.role === 'blink') ? 5 : 0
      this.move(dt, Math.sin(this.yaw) * drive, Math.cos(this.yaw) * drive, 14)
      if (this.burst > 0 && this.t > ((s.shots ?? 1) - this.burst) * 0.17) {
        this.burst--
        this.fire()
      }
      if (k >= 1) {
        this.state = 'chase'
        this.wait = (0.45 + Math.random() * 1.1) * g.patience
        this.strafe = Math.random() < 0.5 ? -1 : 1
      }
    } else {
      pose = HURT
      rate = 20
      this.move(dt, 0, 0, 6)
      if (this.t > this.stunned) this.state = 'chase'
    }
    this.rig.update(dt, s.role === 'flyer' ? 0 : Math.hypot(this.vel.x, this.vel.z), s.role === 'flyer' ? null : pose, rate)
    if (s.role === 'flyer') {
      this.hover += dt * 2.4
      this.rig.body.position.y = 0.42 + Math.sin(this.hover) * 0.12
      this.rig.body.rotation.z = damp(this.rig.body.rotation.z, -(this.vel.x * Math.cos(this.yaw) - this.vel.z * Math.sin(this.yaw)) * 0.07, 6, dt)
      this.rig.body.rotation.x = damp(this.rig.body.rotation.x, (this.vel.x * Math.sin(this.yaw) + this.vel.z * Math.cos(this.yaw)) * 0.06, 6, dt)
    } else this.steps(s.role === 'heavy' ? 1.3 : 0.5)
  }

  private meleeMove(dt: number, d: number, toward: number): void {
    const s = this.spec
    const g = this.game
    const close = s.reach * 0.82 + this.radius
    if (s.role === 'blink' && this.vanish <= 0 && d > 3.4 && d < 13 && g.token(this)) return this.blink()
    if (d < close + 0.3 && this.wait <= 0 && g.token(this)) return this.begin()
    const hold = this.wait > 0 || !g.token(this) ? close + 1.6 : close - 0.2
    if (d > hold + 0.4) return this.move(dt, Math.sin(toward) * s.speed, Math.cos(toward) * s.speed)
    const side = toward + (Math.PI / 2) * this.strafe
    const back = d < hold - 0.6 ? -1.4 : 0
    this.move(dt, Math.sin(side) * 1.3 + Math.sin(toward) * back, Math.cos(side) * 1.3 + Math.cos(toward) * back)
  }

  private archerMove(dt: number, d: number, toward: number): void {
    const s = this.spec
    if (d < 5.5) return this.move(dt, -Math.sin(toward) * s.speed, -Math.cos(toward) * s.speed)
    if (d > 15) return this.move(dt, Math.sin(toward) * s.speed, Math.cos(toward) * s.speed)
    if (this.wait <= 0) return this.begin()
    const side = toward + (Math.PI / 2) * this.strafe
    const pace = s.role === 'flyer' ? 3 : 1.5
    this.move(dt, Math.sin(side) * pace, Math.cos(side) * pace)
  }

  private blink(): void {
    const g = this.game
    const p = g.player
    this.vanish = 4.5 + Math.random() * 2.5
    g.fx.emit(this.pos.x, 1, this.pos.z, 26, 0x8fdcff, { speed: 2.6, size: 0.05, life: 0.6, spread: 0.9 })
    const a = p.yaw + Math.PI + (Math.random() - 0.5) * 2.2
    this.pos.set(p.pos.x + Math.sin(a) * 2.5, 0, p.pos.z + Math.cos(a) * 2.5)
    g.world.resolve(this.pos, this.radius)
    this.yaw = Math.atan2(p.pos.x - this.pos.x, p.pos.z - this.pos.z)
    g.fx.emit(this.pos.x, 1, this.pos.z, 26, 0x8fdcff, { speed: 2.6, size: 0.05, life: 0.6, spread: 0.9 })
    g.audio.play('blink', this.pos.x, this.pos.z)
    this.begin()
  }

  private begin(): void {
    this.state = 'windup'
    this.t = 0
    if (this.spec.role === 'heavy') {
      const x = this.pos.x + Math.sin(this.yaw) * 1.9
      const z = this.pos.z + Math.cos(this.yaw) * 1.9
      this.circle = new Telegraph(this.game.view.scene, x, z, 2.1, 0xff5a2a)
      this.game.audio.play('growl', this.pos.x, this.pos.z)
    }
  }

  private fire(): void {
    const g = this.game
    const p = g.player
    const shot = this.spec.shot!
    const lead = shot === 'orb' ? 0 : (Math.random() - 0.5) * 0.07
    const y = this.spec.role === 'flyer' ? 1.6 : 1.35
    g.shoot(this.pos.x + Math.sin(this.yaw) * 0.7, y, this.pos.z + Math.cos(this.yaw) * 0.7, Math.atan2(p.pos.x - this.pos.x, p.pos.z - this.pos.z) + lead, SPEED[shot], this.spec.damage, shot, this)
    g.audio.play(shot === 'bolt' ? 'laser' : shot === 'orb' ? 'cast' : 'bow', this.pos.x, this.pos.z)
  }

  private strike(): void {
    const g = this.game
    const p = g.player
    const s = this.spec
    this.state = 'recover'
    this.t = 0
    if (!this.melee) {
      this.burst = (s.shots ?? 1) - 1
      return this.fire()
    }
    const dx = p.pos.x - this.pos.x
    const dz = p.pos.z - this.pos.z
    if (s.role === 'heavy') {
      const c = this.circle!.group.position
      g.fx.emit(c.x, 0.2, c.z, 26, 0xa08a6e, { speed: 5, up: 3, size: 0.07, life: 0.7, spread: 1.6, glow: 0.5 })
      g.fx.ring(c.x, 0.1, c.z, 0xffa060, 0.4, 2.6, 0.35)
      g.fx.shake = Math.max(g.fx.shake, 0.35)
      g.audio.play('slam', c.x, c.z)
      this.circle!.remove()
      this.circle = null
      this.exposed = 1.6
      if (Math.hypot(p.pos.x - c.x, p.pos.z - c.z) < 2.3) p.hurt(s.damage, this.pos)
      return
    }
    g.audio.play('swing', this.pos.x, this.pos.z)
    const arc = s.clip === 'thrust' ? 0.55 : 0.95
    if (Math.hypot(dx, dz) < s.reach + 0.75 && Math.abs(angleDelta(this.yaw, Math.atan2(dx, dz))) < arc) {
      if (p.hurt(s.damage, this.pos) === 'parried') this.stagger(1.9)
    }
  }

  private stagger(time: number): void {
    this.state = 'stagger'
    this.t = 0
    this.burst = 0
    this.stunned = time
    this.exposed = time + 0.4
    this.circle?.remove()
    this.circle = null
  }

  hurt(damage: number, heavy: boolean, from: THREE.Vector3): boolean {
    const g = this.game
    const big = this.spec.role === 'heavy'
    this.awake = true
    const a = Math.atan2(from.x - this.pos.x, from.z - this.pos.z)
    const front = Math.abs(angleDelta(this.yaw, a)) < 1.2
    if (big && front && this.exposed <= 0 && this.state !== 'windup' && this.state !== 'stagger' && g.freeze <= 0 && damage < 900) {
      this.sparks(from, 12, 0xffd38a)
      g.audio.play('clang', this.pos.x, this.pos.z)
      if (heavy) {
        this.hp -= damage * 0.35
        this.stagger(1.5)
      } else g.hint('shield')
      return heavy
    }
    this.hp -= damage * (this.state === 'stagger' && this.stunned > 1 ? 1.4 : 1)
    this.rig.hit()
    this.sparks(from, heavy ? 22 : 12, 0x8ff5e6)
    g.audio.play('hit', this.pos.x, this.pos.z)
    const force = heavy ? 7 : 3.5
    if (!big) this.vel.set(-Math.sin(a) * force, 0, -Math.cos(a) * force)
    if (this.hp <= 0) {
      this.alive = false
      this.circle?.remove()
      this.circle = null
      g.fx.emit(this.pos.x, 1, this.pos.z, 34, 0x7ff0e0, { speed: 4.5, size: 0.055, life: 0.9, spread: 0.9, gravity: 3 })
      g.audio.play('shatter', this.pos.x, this.pos.z)
      g.onKill(this)
    } else if (this.state !== 'stagger' && (!big || heavy)) this.stagger(heavy ? 0.8 : 0.36)
    else if (this.state === 'idle') this.state = 'chase'
    return true
  }

  override dispose(): void {
    this.circle?.remove()
    super.dispose()
  }
}

type Move = 'sweep' | 'slam' | 'bolts' | 'ring' | 'spikes' | 'charge'
const MOVES: Record<Move, { time: number; clip: string; split: number }> = {
  sweep: { time: 2.0, clip: 'slashA', split: 0.8 },
  slam: { time: 2.3, clip: 'overhead', split: 1.15 },
  bolts: { time: 1.7, clip: 'cast', split: 0.8 },
  ring: { time: 1.9, clip: 'cast', split: 1.0 },
  spikes: { time: 2.0, clip: 'overhead', split: 0.95 },
  charge: { time: 2.3, clip: 'thrust', split: 0.95 },
}

export type BossKind = 'captain' | 'colossus' | 'regent' | 'overseer' | 'warden'

interface BossSpec {
  name: string
  look: Look
  hp: number
  power: number
  radius: number
  height: number
  speed: number
  color: number
  near: Move[]
  far: Move[]
  shot: ShotKind
  blinks: boolean
  curses: boolean
  lines: [string, string]
  help: [[FoeKind, number, number][], [FoeKind, number, number][]]
}

export const BOSSES: Record<BossKind, BossSpec> = {
  captain: {
    name: 'The Captain of Echoes', look: { kind: 'brute', cloth: 0x8a1a22, trim: 0xe0a94a, size: 1.42 }, hp: 330, power: 0.95, radius: 0.82, height: 2.5, speed: 2.9, color: 0xff7a3c,
    near: ['sweep', 'slam', 'sweep'], far: ['charge', 'slam', 'charge'], shot: 'arrow', blinks: false, curses: false,
    lines: ['To me, soldiers. Hold the yard!', 'I have died in this yard a hundred times. You will not like it.'],
    help: [[['swordsman', -7, 4], ['swordsman', 7, 4]], [['archer', -8, -4], ['archer', 8, -4]]],
  },
  colossus: {
    name: 'The Sunken Colossus', look: { kind: 'brute', theme: 'stone', cloth: 0x7a5c34, size: 2.05 }, hp: 430, power: 1.2, radius: 1.2, height: 3.7, speed: 2.1, color: 0xffb648,
    near: ['slam', 'spikes', 'sweep', 'slam'], far: ['spikes', 'charge', 'spikes'], shot: 'orb', blinks: false, curses: false,
    lines: ['The stones shift. Something older wakes inside them.', 'Cracks of light run through the giant.'],
    help: [[['spearman', -8, 6], ['spearman', 8, 6]], [['priest', -10, 2], ['priest', 10, 2]]],
  },
  regent: {
    name: 'The Winter Regent', look: { kind: 'warden', theme: 'ice', cloth: 0x22466e, weapon: 'icicle', size: 1.55 }, hp: 460, power: 1.08, radius: 0.85, height: 2.9, speed: 3, color: 0x7fd0ff,
    near: ['sweep', 'ring', 'sweep', 'spikes'], far: ['bolts', 'spikes', 'bolts', 'charge'], shot: 'shard', blinks: true, curses: false,
    lines: ['Kneel. The cold is kinder to those who hold still.', 'Then freeze where you stand!'],
    help: [[['raider', -8, 5], ['raider', 8, 5]], [['wraith', -8, 0], ['wraith', 8, 0]]],
  },
  overseer: {
    name: 'The Overseer', look: { kind: 'warden', theme: 'chrome', cloth: 0x2a1236, weapon: 'energy', size: 1.62 }, hp: 520, power: 1.12, radius: 0.85, height: 2.95, speed: 3.2, color: 0xff4f9a,
    near: ['sweep', 'slam', 'sweep', 'ring'], far: ['bolts', 'charge', 'bolts', 'ring'], shot: 'bolt', blinks: true, curses: false,
    lines: ['Anomaly confirmed. Deploying correction.', 'War is the only clock that keeps perfect time.'],
    help: [[['drone', -9, 3], ['drone', 9, 3]], [['trooper', -8, 2], ['trooper', 8, 2], ['drone', 0, 8]]],
  },
  warden: {
    name: 'The Time Warden', look: { kind: 'warden', cloth: 0x2a1420 }, hp: 560, power: 1.1, radius: 0.85, height: 2.9, speed: 2.9, color: 0xff8a40,
    near: ['sweep', 'sweep', 'slam', 'ring'], far: ['slam', 'bolts', 'ring', 'spikes', 'charge'], shot: 'hand', blinks: true, curses: true,
    lines: ['Every war I end begins again. Rise, my hours!', 'Then feel how slowly a century falls.'],
    help: [[['swordsman', -9, -6], ['swordsman', 9, -6]], [['archer', 0, -17], ['wraith', 8, 8]]],
  },
}

export class Boss extends Foe {
  readonly boss = true
  readonly spec: BossSpec
  readonly home = new THREE.Vector3()
  stage = 1
  private act: Move | null = null
  private t = 0
  private rest = 2
  private fired = 0
  private circle: Telegraph | null = null
  private lane: Lane | null = null
  private from = new THREE.Vector3()
  private spot = new THREE.Vector3()
  private dazed = 0
  private last: Move | null = null
  private blinkIn = 8
  private trail: Trail

  constructor(game: Game, readonly kind: BossKind) {
    const s = BOSSES[kind]
    super(game, s.look, s.hp, s.radius, s.height)
    this.spec = s
    this.trail = new Trail(game.view.scene, s.color)
  }

  get busy(): Move | null {
    return this.act
  }

  think(dt: number): void {
    const g = this.game
    const p = g.player
    const s = this.spec
    const pace = this.stage === 3 ? 1.28 : this.stage === 2 ? 1.12 : 1
    const dx = p.pos.x - this.pos.x
    const dz = p.pos.z - this.pos.z
    const d = Math.hypot(dx, dz)
    const toward = Math.atan2(dx, dz)
    let pose: Pose | null = null
    let rate = 14
    let trailing = false
    this.t += dt * pace

    if (this.dazed > 0) {
      this.dazed -= dt
      pose = HURT
      this.move(dt, 0, 0)
    } else if (!this.act) {
      this.rest -= (dt * pace) / g.patience
      this.blinkIn -= dt
      this.yaw = turnToward(this.yaw, toward, dt * 3.4)
      const go = p.alive && d > this.radius + 2.4 ? s.speed * pace : 0
      this.move(dt, Math.sin(toward) * go, Math.cos(toward) * go)
      if (p.alive && this.rest <= 0) {
        if (s.blinks && this.stage > 1 && this.blinkIn <= 0 && d > 4) this.step()
        this.choose(d)
      }
    } else {
      const m = MOVES[this.act]
      const k = this.t < m.split ? (this.t / m.split) * 0.45 : 0.45 + ((this.t - m.split) / (m.time - m.split)) * 0.55
      pose = sample(CLIPS[m.clip], Math.min(1, k))
      rate = 22
      if (this.act === 'sweep') {
        if (this.fired === 0 && this.t < 0.6) this.yaw = turnToward(this.yaw, toward, dt * 4.5)
        const drive = (this.t > 0.7 && this.t < 0.95) || (this.t > 1.2 && this.t < 1.42) ? 6 : 0
        this.move(dt, Math.sin(this.yaw) * drive, Math.cos(this.yaw) * drive, 12)
        trailing = (this.t > 0.72 && this.t < 1.0) || (this.t > 1.22 && this.t < 1.5)
        if (this.fired > 0) pose = this.t < 1.3 ? sample(CLIPS.slashB, ((this.t - 0.84) / 0.46) * 0.3) : sample(CLIPS.slashB, 0.3 + Math.min(1, (this.t - 1.3) / 0.5) * 0.7)
        if ((this.fired === 0 && this.t > 0.84) || (this.fired === 1 && this.t > 1.32)) {
          this.fired++
          g.audio.play('heavy', this.pos.x, this.pos.z)
          if (d < 3.55 + this.radius && Math.abs(angleDelta(this.yaw, toward)) < 1.3) {
            if (p.hurt(13 * s.power, this.pos) === 'parried') this.daze(1.8)
          }
          if (this.fired === 1) this.yaw = turnToward(this.yaw, toward, 0.8)
        }
      } else if (this.act === 'slam') {
        this.circle?.progress(this.t / m.split)
        const jump = Math.min(1, Math.max(0, (this.t - 0.62) / (m.split - 0.62)))
        if (this.t < m.split) {
          this.pos.lerpVectors(this.from, this.spot, jump)
          this.rig.body.position.y = (Math.sin(jump * Math.PI) * 1.7) / this.rig.scale
        } else this.rig.body.position.y = 0
        trailing = this.t > 1 && this.t < 1.4
        if (this.fired === 0 && this.t >= m.split) {
          this.fired = 1
          this.clearMarks()
          g.world.resolve(this.pos, this.radius)
          g.audio.play('slam', this.pos.x, this.pos.z)
          g.fx.shake = 0.8
          g.fx.emit(this.spot.x, 0.2, this.spot.z, 46, s.color, { speed: 8, up: 4, size: 0.08, life: 0.8, spread: 2.5, glow: 1.4 })
          g.fx.ring(this.spot.x, 0.12, this.spot.z, s.color, 0.6, 5.4, 0.45)
          if (Math.hypot(p.pos.x - this.spot.x, p.pos.z - this.spot.z) < 4.1) p.hurt(20 * s.power, this.pos, true)
        }
      } else if (this.act === 'charge') {
        if (this.t < m.split - 0.25) {
          this.yaw = turnToward(this.yaw, toward, dt * 5)
          if (this.lane) this.lane.group.rotation.y = this.yaw
        }
        this.lane?.progress(this.t / m.split)
        const rush = this.t > m.split && this.t < m.split + 0.72
        this.move(dt, rush ? Math.sin(this.yaw) * 19 : 0, rush ? Math.cos(this.yaw) * 19 : 0, rush ? 26 : 9)
        trailing = rush
        if (this.t >= m.split && this.lane) {
          this.clearMarks()
          g.audio.play('heavy', this.pos.x, this.pos.z)
        }
        if (rush && this.fired === 0 && d < this.radius + 1.15) {
          this.fired = 1
          g.fx.shake = 0.5
          if (p.hurt(19 * s.power, this.pos) === 'parried') this.daze(2.2)
        }
      } else {
        this.yaw = turnToward(this.yaw, toward, dt * 5)
        this.move(dt, 0, 0)
        if (this.fired === 0 && this.t >= m.split) {
          this.fired = 1
          if (this.act === 'ring') g.launchRing(this.pos.x, this.pos.z, s.color)
          else if (this.act === 'spikes') this.erupt(toward, d)
          else {
            const n = this.stage > 1 ? 7 : 5
            for (let i = 0; i < n; i++) g.shoot(this.pos.x + Math.sin(this.yaw) * 1.2, 1.5, this.pos.z + Math.cos(this.yaw) * 1.2, this.yaw + (i - (n - 1) / 2) * 0.2, s.shot === 'orb' ? 9 : 13, 9 * s.power, s.shot, this)
            g.audio.play(s.shot === 'bolt' ? 'laser' : 'cast', this.pos.x, this.pos.z)
          }
        }
      }
      if (this.t >= m.time) {
        this.last = this.act
        this.act = null
        this.rest = this.stage === 3 ? 0.55 : this.stage === 2 ? 0.8 : 1.1
        this.rig.body.position.y = 0
      }
    }
    this.rig.update(dt, this.act ? 0 : Math.hypot(this.vel.x, this.vel.z), pose, rate)
    this.steps(1.7)
    this.trail.update(dt, trailing, this.rig.base, this.rig.tip)
  }

  private erupt(yaw: number, d: number): void {
    const g = this.game
    const p = g.player
    g.audio.play('slam', this.pos.x, this.pos.z)
    g.fx.shake = Math.max(g.fx.shake, 0.4)
    const rows = this.stage > 1 ? [-0.34, 0, 0.34] : [0]
    const reach = Math.max(4, Math.ceil(d / 2.3) + 2)
    for (const r of rows) for (let i = 1; i <= reach; i++) {
      const a = yaw + r
      g.erupt(this.pos.x + Math.sin(a) * (this.radius + i * 2.3), this.pos.z + Math.cos(a) * (this.radius + i * 2.3), 1.35, 0.55 + i * 0.13, 15 * this.spec.power, this.spec.color)
    }
    if (this.stage === 3) g.erupt(p.pos.x, p.pos.z, 2.4, 1.3, 17 * this.spec.power, this.spec.color)
  }

  private choose(d: number): void {
    const s = this.spec
    const options = d < 4 + this.radius ? s.near : s.far
    const pool = options.filter((m) => m !== this.last || m === 'sweep')
    this.act = (pool.length ? pool : options)[Math.floor(Math.random() * Math.max(1, pool.length))]
    this.t = 0
    this.fired = 0
    const scene = this.game.view.scene
    if (this.act === 'slam') {
      this.from.copy(this.pos)
      this.spot.copy(this.game.player.pos)
      this.circle = new Telegraph(scene, this.spot.x, this.spot.z, 4.1, 0xff4a20)
    } else if (this.act === 'charge') this.lane = new Lane(scene, this.pos.x, this.pos.z, this.yaw, 13, this.radius * 2 + 0.9, 0xff4a20)
    if (this.act !== 'sweep') this.game.audio.play('growl', this.pos.x, this.pos.z)
  }

  private step(): void {
    const g = this.game
    const p = g.player
    this.blinkIn = 7 + Math.random() * 4
    g.fx.emit(this.pos.x, 1.4, this.pos.z, 40, this.spec.color, { speed: 3, size: 0.06, life: 0.7, spread: 1.4 })
    const a = p.yaw + Math.PI + (Math.random() - 0.5)
    this.pos.set(p.pos.x + Math.sin(a) * 4, 0, p.pos.z + Math.cos(a) * 4)
    g.world.resolve(this.pos, this.radius)
    this.yaw = Math.atan2(p.pos.x - this.pos.x, p.pos.z - this.pos.z)
    g.fx.emit(this.pos.x, 1.4, this.pos.z, 40, this.spec.color, { speed: 3, size: 0.06, life: 0.7, spread: 1.4 })
    g.audio.play('blink', this.pos.x, this.pos.z)
  }

  private clearMarks(): void {
    this.circle?.remove()
    this.lane?.remove()
    this.circle = null
    this.lane = null
  }

  private daze(t: number): void {
    this.dazed = t
    this.act = null
    this.rest = 0.4
    this.clearMarks()
    this.rig.body.position.y = 0
  }

  hurt(damage: number, heavy: boolean, from: THREE.Vector3): boolean {
    const g = this.game
    this.hp -= damage * (this.dazed > 0 ? 1.4 : 1)
    this.rig.hit(0.6)
    this.sparks(from, heavy ? 26 : 14, this.spec.color)
    g.audio.play('hit', this.pos.x, this.pos.z)
    if (this.hp <= 0) {
      this.alive = false
      this.hp = 0
      this.clearMarks()
      this.rig.body.position.y = 0
      g.fx.emit(this.pos.x, 1.6, this.pos.z, 120, this.spec.color, { speed: 8, size: 0.09, life: 1.8, spread: 1.6, gravity: 2 })
      g.audio.play('shatter')
      g.audio.play('bossRoar')
      g.onKill(this)
      return true
    }
    const next = this.hp < this.maxHp * 0.3 ? 3 : this.hp < this.maxHp * 0.64 ? 2 : 1
    if (next > this.stage) {
      this.stage = next
      this.daze(1.3)
      g.onBossStage(this)
    }
    return true
  }

  override dispose(): void {
    this.clearMarks()
    this.trail.remove()
    super.dispose()
  }
}
