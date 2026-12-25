import * as THREE from 'three'
import { Telegraph, Trail } from './fx'
import type { Game } from './game'
import { angleDelta, damp, turnToward } from './geo'
import { CLIPS, HURT, Rig, sample, type Clip, type Kind, type Look, type Pose } from './rig'

export type FoeKind = 'swordsman' | 'archer' | 'brute'

export abstract class Foe {
  readonly pos = new THREE.Vector3()
  readonly rig: Rig
  yaw = 0
  alive = true
  gone = false
  awake = false
  hp: number
  protected vel = new THREE.Vector3()
  protected fade = 0

  constructor(protected game: Game, look: Look, readonly maxHp: number, readonly radius: number, readonly height: number) {
    this.rig = new Rig(look)
    this.rig.addTo(game.view.scene)
    this.hp = maxHp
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

interface Spec {
  hp: number
  speed: number
  reach: number
  damage: number
  windup: number
  recover: number
  clip: string
  radius: number
  scale: number
  cloth: number
}

const SPECS: Record<FoeKind, Spec> = {
  swordsman: { hp: 52, speed: 3.7, reach: 2.2, damage: 13, windup: 0.62, recover: 0.8, clip: 'slashA', radius: 0.45, scale: 1, cloth: 0x7a1f28 },
  archer: { hp: 34, speed: 3.2, reach: 17, damage: 11, windup: 1.15, recover: 1.1, clip: 'bow', radius: 0.42, scale: 0.98, cloth: 0x5a2430 },
  brute: { hp: 120, speed: 2.5, reach: 2.8, damage: 26, windup: 1.05, recover: 1.25, clip: 'overhead', radius: 0.68, scale: 1.2, cloth: 0x6e1a22 },
}

const SHIELDED: Pose = { torso: [0.12, 0.4, 0], armL: [-1.1, -0.75, 0], foreL: [-0.95, 0, 0], armR: [-0.4, -0.4, 0], foreR: [-0.7, 0, 0] }

export class Soldier extends Foe {
  readonly boss = false
  private spec: Spec
  private state: 'idle' | 'chase' | 'windup' | 'recover' | 'stagger' = 'idle'
  private t = 0
  private wait = Math.random() * 0.6
  private strafe = Math.random() < 0.5 ? -1 : 1
  private seen = new THREE.Vector3()
  private circle: Telegraph | null = null
  private exposed = 0
  private stunned = 0

  constructor(game: Game, readonly kind: FoeKind) {
    const s = SPECS[kind]
    super(game, { kind: kind as Kind, cloth: s.cloth }, s.hp, s.radius, 1.75 * s.scale)
    this.spec = s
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
    const dx = p.pos.x - this.pos.x
    const dz = p.pos.z - this.pos.z
    const d = Math.hypot(dx, dz)
    const toward = Math.atan2(dx, dz)
    const sees = p.alive && g.world.sees(this.pos.x, this.pos.z, p.pos.x, p.pos.z)
    if (sees) this.seen.copy(p.pos)
    let pose: Pose | null = null
    let rate = 14

    if (this.state === 'idle') {
      this.move(dt, 0, 0)
      if (this.awake || (sees && d < 13)) {
        g.audio.play('growl', this.pos.x, this.pos.z)
        g.wake(this.pos, 16)
        this.state = 'chase'
      }
    } else if (this.state === 'chase') {
      if (!p.alive) this.move(dt, 0, 0)
      else if (!sees) {
        const a = Math.atan2(this.seen.x - this.pos.x, this.seen.z - this.pos.z)
        const near = Math.hypot(this.seen.x - this.pos.x, this.seen.z - this.pos.z) < 1
        if (near) this.seen.copy(p.pos)
        this.yaw = turnToward(this.yaw, a, dt * 6)
        this.move(dt, Math.sin(a) * s.speed, Math.cos(a) * s.speed)
      } else {
        this.yaw = turnToward(this.yaw, toward, dt * 7)
        if (this.kind === 'archer') this.archerMove(dt, d, toward)
        else this.meleeMove(dt, d, toward)
      }
      if (this.kind === 'brute' && this.exposed <= 0) pose = SHIELDED
    } else if (this.state === 'windup') {
      const k = this.t / s.windup
      pose = sample(CLIPS[s.clip] as Clip, Math.min(0.45, k * 0.45))
      rate = 20
      if (k < 0.75) this.yaw = turnToward(this.yaw, toward, dt * (this.kind === 'brute' ? 2.6 : 5))
      this.move(dt, 0, 0)
      this.circle?.progress(k)
      if (k >= 1) this.strike()
    } else if (this.state === 'recover') {
      const k = this.t / s.recover
      pose = sample(CLIPS[s.clip] as Clip, 0.45 + Math.min(1, k * 1.6) * 0.55)
      rate = 30
      const drive = this.t < 0.16 && this.kind === 'swordsman' ? 5 : 0
      this.move(dt, Math.sin(this.yaw) * drive, Math.cos(this.yaw) * drive, 14)
      if (k >= 1) {
        this.state = 'chase'
        this.wait = 0.5 + Math.random() * 1.2
        this.strafe = Math.random() < 0.5 ? -1 : 1
      }
    } else {
      pose = HURT
      rate = 20
      this.move(dt, 0, 0, 6)
      if (this.t > this.stunned) this.state = 'chase'
    }
    this.rig.update(dt, Math.hypot(this.vel.x, this.vel.z), pose, rate)
    this.steps(this.kind === 'brute' ? 1.3 : 0.5)
  }

  private meleeMove(dt: number, d: number, toward: number): void {
    const s = this.spec
    const close = s.reach * 0.82 + this.radius
    if (d < close + 0.3 && this.wait <= 0 && this.game.token(this)) return this.begin()
    const hold = this.wait > 0 || !this.game.token(this) ? close + 1.6 : close - 0.2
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
    this.move(dt, Math.sin(side) * 1.5, Math.cos(side) * 1.5)
  }

  private begin(): void {
    this.state = 'windup'
    this.t = 0
    if (this.kind === 'brute') {
      const x = this.pos.x + Math.sin(this.yaw) * 1.9
      const z = this.pos.z + Math.cos(this.yaw) * 1.9
      this.circle = new Telegraph(this.game.view.scene, x, z, 2.1, 0xff5a2a)
      this.game.audio.play('growl', this.pos.x, this.pos.z)
    }
  }

  private strike(): void {
    const g = this.game
    const p = g.player
    const s = this.spec
    this.state = 'recover'
    this.t = 0
    const dx = p.pos.x - this.pos.x
    const dz = p.pos.z - this.pos.z
    if (this.kind === 'archer') {
      g.shoot(this.pos.x + Math.sin(this.yaw) * 0.7, 1.35, this.pos.z + Math.cos(this.yaw) * 0.7, Math.atan2(dx, dz), 21, s.damage, 'arrow', this)
      return g.audio.play('bow', this.pos.x, this.pos.z)
    }
    if (this.kind === 'brute') {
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
    if (Math.hypot(dx, dz) < s.reach + 0.75 && Math.abs(angleDelta(this.yaw, Math.atan2(dx, dz))) < 0.95) {
      if (p.hurt(s.damage, this.pos) === 'parried') this.stagger(1.9)
    }
  }

  private stagger(time: number): void {
    this.state = 'stagger'
    this.t = 0
    this.stunned = time
    this.exposed = time + 0.4
    this.circle?.remove()
    this.circle = null
  }

  hurt(damage: number, heavy: boolean, from: THREE.Vector3): boolean {
    const g = this.game
    this.awake = true
    const a = Math.atan2(from.x - this.pos.x, from.z - this.pos.z)
    const front = Math.abs(angleDelta(this.yaw, a)) < 1.2
    if (this.kind === 'brute' && front && this.exposed <= 0 && this.state !== 'windup' && this.state !== 'stagger' && g.freeze <= 0) {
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
    if (this.kind !== 'brute') this.vel.set(-Math.sin(a) * force, 0, -Math.cos(a) * force)
    if (this.hp <= 0) {
      this.alive = false
      this.circle?.remove()
      this.circle = null
      g.fx.emit(this.pos.x, 1, this.pos.z, 34, 0x7ff0e0, { speed: 4.5, size: 0.055, life: 0.9, spread: 0.9, gravity: 3 })
      g.audio.play('shatter', this.pos.x, this.pos.z)
      g.onKill(this)
    } else if (this.state !== 'stagger' && (this.kind !== 'brute' || heavy)) this.stagger(heavy ? 0.8 : 0.36)
    else if (this.state === 'idle') this.state = 'chase'
    return true
  }

  override dispose(): void {
    this.circle?.remove()
    super.dispose()
  }
}

type Move = 'sweep' | 'slam' | 'bolts' | 'ring'
const MOVES: Record<Move, { time: number; clip: string; split: number }> = {
  sweep: { time: 2.0, clip: 'slashA', split: 0.8 },
  slam: { time: 2.3, clip: 'overhead', split: 1.15 },
  bolts: { time: 1.7, clip: 'cast', split: 0.8 },
  ring: { time: 1.9, clip: 'cast', split: 1.0 },
}

export class Warden extends Foe {
  readonly boss = true
  stage = 1
  private move_: Move | null = null
  private t = 0
  private rest = 2
  private fired = 0
  private circle: Telegraph | null = null
  private from = new THREE.Vector3()
  private spot = new THREE.Vector3()
  private dazed = 0
  private last: Move | null = null
  private blink = 8
  private trail: Trail

  constructor(game: Game) {
    super(game, { kind: 'warden', cloth: 0x2a1420 }, 500, 0.85, 2.9)
    this.trail = new Trail(game.view.scene, 0xff7a3c)
  }

  think(dt: number): void {
    const g = this.game
    const p = g.player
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
    } else if (!this.move_) {
      this.rest -= dt * pace
      this.blink -= dt
      this.yaw = turnToward(this.yaw, toward, dt * 3.4)
      const go = p.alive && d > 3.2 ? 2.7 * pace : 0
      this.move(dt, Math.sin(toward) * go, Math.cos(toward) * go)
      if (p.alive && this.rest <= 0) {
        if (this.stage > 1 && this.blink <= 0 && d > 4) this.step()
        this.choose(d)
      }
    } else {
      const m = MOVES[this.move_]
      const k = this.t < m.split ? (this.t / m.split) * 0.45 : 0.45 + ((this.t - m.split) / (m.time - m.split)) * 0.55
      pose = sample(CLIPS[this.move_ === 'sweep' && this.fired > 0 ? 'slashB' : m.clip], Math.min(1, k))
      rate = 22
      if (this.move_ === 'sweep') {
        if (this.fired === 0 && this.t < 0.6) this.yaw = turnToward(this.yaw, toward, dt * 4.5)
        const drive = (this.t > 0.7 && this.t < 0.95) || (this.t > 1.2 && this.t < 1.42) ? 6 : 0
        this.move(dt, Math.sin(this.yaw) * drive, Math.cos(this.yaw) * drive, 12)
        trailing = (this.t > 0.72 && this.t < 1.0) || (this.t > 1.22 && this.t < 1.5)
        if (this.fired > 0) pose = this.t < 1.3 ? sample(CLIPS.slashB, ((this.t - 0.84) / 0.46) * 0.3) : sample(CLIPS.slashB, 0.3 + Math.min(1, (this.t - 1.3) / 0.5) * 0.7)
        if ((this.fired === 0 && this.t > 0.84) || (this.fired === 1 && this.t > 1.32)) {
          this.fired++
          g.audio.play('heavy', this.pos.x, this.pos.z)
          if (d < 4.4 && Math.abs(angleDelta(this.yaw, toward)) < 1.3) {
            if (p.hurt(13, this.pos) === 'parried') this.daze(1.8)
          }
          if (this.fired === 1) this.yaw = turnToward(this.yaw, toward, 0.8)
        }
      } else if (this.move_ === 'slam') {
        this.circle?.progress(this.t / m.split)
        const jump = Math.min(1, Math.max(0, (this.t - 0.62) / (m.split - 0.62)))
        if (this.t < m.split) {
          this.pos.lerpVectors(this.from, this.spot, jump)
          this.rig.body.position.y = Math.sin(jump * Math.PI) * 1.7
        } else this.rig.body.position.y = 0
        trailing = this.t > 1 && this.t < 1.4
        if (this.fired === 0 && this.t >= m.split) {
          this.fired = 1
          this.circle?.remove()
          this.circle = null
          g.world.resolve(this.pos, this.radius)
          g.audio.play('slam', this.pos.x, this.pos.z)
          g.fx.shake = 0.8
          g.fx.emit(this.spot.x, 0.2, this.spot.z, 46, 0xff9a5a, { speed: 8, up: 4, size: 0.08, life: 0.8, spread: 2.5, glow: 1.4 })
          g.fx.ring(this.spot.x, 0.12, this.spot.z, 0xff9a4a, 0.6, 5.4, 0.45)
          if (Math.hypot(p.pos.x - this.spot.x, p.pos.z - this.spot.z) < 4.1) p.hurt(20, this.pos, true)
        }
      } else {
        this.yaw = turnToward(this.yaw, toward, dt * 5)
        this.move(dt, 0, 0)
        if (this.fired === 0 && this.t >= m.split) {
          this.fired = 1
          if (this.move_ === 'ring') g.launchRing(this.pos.x, this.pos.z)
          else {
            const n = this.stage > 1 ? 7 : 5
            for (let i = 0; i < n; i++) g.shoot(this.pos.x + Math.sin(this.yaw) * 1.2, 1.5, this.pos.z + Math.cos(this.yaw) * 1.2, this.yaw + (i - (n - 1) / 2) * 0.2, 13, 9, 'hand', this)
            g.audio.play('bow', this.pos.x, this.pos.z)
          }
        }
      }
      if (this.t >= m.time) {
        this.last = this.move_
        this.move_ = null
        this.rest = this.stage === 3 ? 0.55 : this.stage === 2 ? 0.8 : 1.1
        this.rig.body.position.y = 0
      }
    }
    this.rig.update(dt, this.move_ ? 0 : Math.hypot(this.vel.x, this.vel.z), pose, rate)
    this.steps(1.7)
    this.trail.update(dt, trailing, this.rig.base, this.rig.tip)
  }

  private choose(d: number): void {
    const options: Move[] = d < 5 ? ['sweep', 'sweep', 'slam', 'ring'] : ['slam', 'bolts', 'ring', 'bolts']
    const pool = options.filter((m) => m !== this.last || m === 'sweep')
    this.move_ = pool[Math.floor(Math.random() * pool.length)]
    this.t = 0
    this.fired = 0
    if (this.move_ === 'slam') {
      this.from.copy(this.pos)
      this.spot.copy(this.game.player.pos)
      this.circle = new Telegraph(this.game.view.scene, this.spot.x, this.spot.z, 4.1, 0xff4a20)
      this.game.audio.play('growl', this.pos.x, this.pos.z)
    }
  }

  private step(): void {
    const g = this.game
    const p = g.player
    this.blink = 7 + Math.random() * 4
    g.fx.emit(this.pos.x, 1.4, this.pos.z, 40, 0xffb060, { speed: 3, size: 0.06, life: 0.7, spread: 1.4 })
    const a = p.yaw + Math.PI + (Math.random() - 0.5)
    this.pos.set(p.pos.x + Math.sin(a) * 4, 0, p.pos.z + Math.cos(a) * 4)
    g.world.resolve(this.pos, this.radius)
    this.yaw = Math.atan2(p.pos.x - this.pos.x, p.pos.z - this.pos.z)
    g.fx.emit(this.pos.x, 1.4, this.pos.z, 40, 0xffb060, { speed: 3, size: 0.06, life: 0.7, spread: 1.4 })
    g.audio.play('slow', this.pos.x, this.pos.z)
  }

  private daze(t: number): void {
    this.dazed = t
    this.move_ = null
    this.rest = 0.4
    this.circle?.remove()
    this.circle = null
    this.rig.body.position.y = 0
  }

  hurt(damage: number, heavy: boolean, from: THREE.Vector3): boolean {
    const g = this.game
    this.hp -= damage * (this.dazed > 0 ? 1.4 : 1)
    this.rig.hit(0.6)
    this.sparks(from, heavy ? 26 : 14, 0xffc070)
    g.audio.play('hit', this.pos.x, this.pos.z)
    if (this.hp <= 0) {
      this.alive = false
      this.hp = 0
      this.circle?.remove()
      this.circle = null
      this.rig.body.position.y = 0
      g.fx.emit(this.pos.x, 1.6, this.pos.z, 120, 0xffc070, { speed: 8, size: 0.09, life: 1.8, spread: 1.6, gravity: 2 })
      g.audio.play('shatter')
      g.audio.play('bossRoar')
      g.onKill(this)
      return true
    }
    const next = this.hp < this.maxHp * 0.3 ? 3 : this.hp < this.maxHp * 0.64 ? 2 : 1
    if (next > this.stage) {
      this.stage = next
      this.daze(1.3)
      g.onBossStage(next)
    }
    return true
  }

  override dispose(): void {
    this.circle?.remove()
    this.trail.remove()
    super.dispose()
  }
}
