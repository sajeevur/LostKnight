import * as THREE from 'three'
import { Trail } from './fx'
import { angleDelta, clamp, damp, turnToward } from './geo'
import type { Game } from './game'
import { CLIPS, GUARD, HURT, KNEEL, Rig, sample, type Pose } from './rig'

interface Swing { clip: string; time: number; hit: number; reach: number; arc: number; damage: number; heavy: boolean; lunge: number }

const COMBO: Swing[] = [
  { clip: 'slashA', time: 0.46, hit: 0.19, reach: 2.5, arc: 1.25, damage: 15, heavy: false, lunge: 3.2 },
  { clip: 'slashB', time: 0.46, hit: 0.19, reach: 2.5, arc: 1.25, damage: 15, heavy: false, lunge: 3.2 },
  { clip: 'spin', time: 0.66, hit: 0.3, reach: 2.7, arc: 3.2, damage: 24, heavy: false, lunge: 2.4 },
]
const HEAVY: Swing = { clip: 'overhead', time: 0.88, hit: 0.5, reach: 2.9, arc: 0.95, damage: 42, heavy: true, lunge: 3.6 }

export type HitResult = 'missed' | 'blocked' | 'parried' | 'hit'

export const COST = { slow: 35, freeze: 55 }

export class Player {
  readonly pos = new THREE.Vector3()
  readonly rig: Rig
  yaw = Math.PI
  hp = 100
  stamina = 100
  energy = 100
  state: 'free' | 'attack' | 'dodge' | 'hurt' | 'cast' | 'dead' = 'free'
  blocking = false
  speed = 0
  curse = 0
  private vel = new THREE.Vector3()
  private t = 0
  private swing = COMBO[0]
  private combo = 0
  private comboWindow = 0
  private struck = false
  private guardTime = 0
  private guardLock = 0
  private invulnerable = 0
  private tired = 0
  private dir = new THREE.Vector3()
  private trail: Trail

  constructor(private game: Game, readonly geared: boolean) {
    this.rig = new Rig({ kind: 'knight', cloth: 0x1f4f73, gilded: geared })
    this.rig.addTo(game.view.scene)
    this.trail = new Trail(game.view.scene, geared ? 0xffcf7a : 0x9ff5ea)
  }

  get alive(): boolean {
    return this.state !== 'dead'
  }

  place(x: number, z: number, yaw: number): void {
    this.pos.set(x, 0, z)
    this.vel.set(0, 0, 0)
    this.yaw = yaw
    this.rig.root.position.copy(this.pos)
    this.rig.root.rotation.y = yaw
  }

  revive(): void {
    this.hp = 100
    this.stamina = 100
    this.energy = Math.max(60, this.energy)
    this.state = 'free'
    this.curse = 0
    this.blocking = false
    this.invulnerable = 1
  }

  heal(n: number): void {
    this.hp = Math.min(100, this.hp + n)
  }

  charge(n: number): void {
    this.energy = Math.min(100, this.energy + n)
  }

  hurt(damage: number, from: THREE.Vector3, sure = false): HitResult {
    const g = this.game
    if (!this.alive || this.invulnerable > 0) return 'missed'
    const toward = Math.atan2(from.x - this.pos.x, from.z - this.pos.z)
    if (this.blocking && !sure && Math.abs(angleDelta(this.yaw, toward)) < 1.35) {
      const at = this.pos.clone().add(new THREE.Vector3(Math.sin(this.yaw) * 0.7, 1.25, Math.cos(this.yaw) * 0.7))
      if (this.guardTime < 0.24) {
        g.audio.play('parry')
        g.fx.emit(at.x, at.y, at.z, 26, 0xfff0b8, { speed: 7, size: 0.045, life: 0.4 })
        g.fx.ring(at.x, at.y, at.z, 0xffe9a8, 0.2, 1.8, 0.3)
        g.stop(0.09)
        this.charge(14)
        return 'parried'
      }
      this.stamina -= damage * 1.1
      this.vel.set(-Math.sin(this.yaw) * 4, 0, -Math.cos(this.yaw) * 4)
      g.audio.play('clang')
      g.fx.emit(at.x, at.y, at.z, 12, 0xffd38a, { speed: 5, size: 0.035, life: 0.3 })
      g.fx.shake = Math.max(g.fx.shake, 0.18)
      if (this.stamina <= 0) {
        this.stamina = 0
        this.tired = 1
        this.guardLock = 1.1
        this.state = 'hurt'
        this.t = 0
      }
      return 'blocked'
    }
    this.hp -= damage * (this.geared ? 0.75 : 1) * (g.settings.gentle ? 0.5 : 1)
    this.rig.hit()
    this.invulnerable = 0.45
    this.vel.set(-Math.sin(toward) * 5, 0, -Math.cos(toward) * 5)
    g.audio.play('hurt')
    g.fx.shake = Math.max(g.fx.shake, 0.4)
    g.fx.emit(this.pos.x, 1.2, this.pos.z, 14, 0xffb27a, { speed: 5, size: 0.04, life: 0.35 })
    g.sting = 1
    if (this.hp <= 0) {
      this.hp = 0
      this.state = 'dead'
      this.t = 0
      g.onDeath()
    } else if (this.state !== 'attack' || !this.swing.heavy) {
      this.state = 'hurt'
      this.t = 0
    }
    return 'hit'
  }

  update(dt: number): void {
    const g = this.game
    const input = g.input
    this.invulnerable -= dt
    this.guardLock -= dt
    this.comboWindow -= dt
    this.tired -= dt
    this.t += dt
    if (this.comboWindow < 0) this.combo = 0
    if (this.curse > 0) this.curse = Math.max(0, this.curse - dt)
    if (this.alive && this.tired <= 0 && this.state === 'free') this.stamina = Math.min(100, this.stamina + dt * (this.blocking ? 9 : 34))

    const wish = this.dir.set(0, 0, 0)
    if (g.controllable && this.alive) {
      const { x, y } = input.move
      const c = g.camYaw
      wish.set(Math.sin(c) * y - Math.cos(c) * x, 0, Math.cos(c) * y + Math.sin(c) * x)
    }
    const push = Math.min(1, wish.length())
    const wasBlocking = this.blocking
    this.blocking = false
    let pose: Pose | null = null
    let rate = 14
    let trailing = false

    if (this.state === 'free') {
      this.blocking = g.controllable && input.block && this.guardLock <= 0
      this.guardTime = this.blocking ? (wasBlocking ? this.guardTime + dt : 0) : 9
      const top = this.blocking ? 2.4 : input.sprint ? 7.6 : 5.2
      const target = wish.clone().multiplyScalar(top)
      this.vel.x = damp(this.vel.x, target.x, 11, dt)
      this.vel.z = damp(this.vel.z, target.z, 11, dt)
      const lock = g.locked
      if (lock && (this.blocking || !input.sprint)) this.yaw = turnToward(this.yaw, Math.atan2(lock.pos.x - this.pos.x, lock.pos.z - this.pos.z), dt * 11)
      else if (this.blocking) this.yaw = turnToward(this.yaw, g.nearestFoeYaw(7) ?? g.camYaw, dt * 9)
      else if (push > 0.1) this.yaw = turnToward(this.yaw, Math.atan2(wish.x, wish.z), dt * 12)
      if (this.blocking) {
        pose = { ...GUARD }
        if (push > 0.1) {
          delete pose.legL
          delete pose.legR
          delete pose.shinL
          delete pose.shinR
        }
        rate = 24
      }
      if (g.controllable) this.act(push)
    } else if (this.state === 'attack') {
      const s = this.swing
      const k = this.t / s.time
      pose = sample(CLIPS[s.clip], Math.min(1, k))
      rate = 30
      const drive = this.t < s.hit ? s.lunge : 0
      this.vel.x = damp(this.vel.x, Math.sin(this.yaw) * drive, 14, dt)
      this.vel.z = damp(this.vel.z, Math.cos(this.yaw) * drive, 14, dt)
      trailing = this.t > s.hit - 0.1 && this.t < s.hit + 0.16
      if (!this.struck && this.t >= s.hit) {
        this.struck = true
        this.land(s)
      }
      if (this.t > s.hit + 0.1 && g.controllable && input.peek('dodge')) this.act(push)
      else if (this.t >= s.time * 0.82 && g.controllable && (input.peek('light') || input.peek('heavy'))) this.act(push)
      if (this.state === 'attack' && this.t >= s.time) this.state = 'free'
    } else if (this.state === 'dodge') {
      pose = sample(CLIPS.roll, Math.min(1, this.t / 0.46))
      rate = 26
      const sp = 11.5 * (1 - this.t / 0.6)
      this.vel.set(this.vel.x, 0, this.vel.z).normalize().multiplyScalar(Math.max(2, sp))
      if (this.t > 0.46) this.state = 'free'
    } else if (this.state === 'hurt') {
      pose = HURT
      rate = 22
      this.vel.multiplyScalar(Math.exp(-dt * 7))
      if (this.t > (this.tired > 0 ? 0.75 : 0.3)) this.state = 'free'
    } else if (this.state === 'cast') {
      pose = sample(CLIPS.cast, Math.min(1, this.t / 0.42))
      rate = 24
      this.vel.multiplyScalar(Math.exp(-dt * 9))
      if (this.t > 0.42) this.state = 'free'
    } else {
      pose = KNEEL
      rate = 5
      this.vel.multiplyScalar(Math.exp(-dt * 6))
    }

    this.pos.addScaledVector(this.vel, dt)
    g.world.resolve(this.pos, 0.42)
    this.speed = Math.hypot(this.vel.x, this.vel.z)
    this.rig.root.position.copy(this.pos)
    this.rig.root.rotation.y = this.yaw
    if (this.curse > 0) this.rig.setTint(0xff4a20, 0.5)
    else this.rig.setTint(0x3fe0c8, g.slow > 0 || g.freeze > 0 ? 0.35 : 0)
    this.rig.update(dt, this.state === 'free' ? this.speed : 0, pose, rate)
    if (this.rig.takeStep() && this.state === 'free') {
      const ground = g.world.footing(this.pos.x, this.pos.z)
      g.audio.footstep(ground, this.pos.x, this.pos.z, input.sprint ? 1.15 : 0.8)
      if (ground === 'dirt') g.fx.emit(this.pos.x, 0.08, this.pos.z, 3, 0x9a8468, { speed: 0.8, size: 0.035, life: 0.4, gravity: 1, glow: 0.5 })
      if (ground === 'wet') g.fx.emit(this.pos.x, 0.08, this.pos.z, 5, 0x9fb4c8, { speed: 1.5, size: 0.022, life: 0.3, glow: 0.7 })
      if (ground === 'snow') g.fx.emit(this.pos.x, 0.08, this.pos.z, 4, 0xe8f0ff, { speed: 0.9, size: 0.03, life: 0.45, gravity: 3, glow: 0.8 })
    }
    this.trail.update(dt, trailing, this.rig.base, this.rig.tip)
  }

  visuals(dt: number): void {
    this.rig.shade(dt)
  }

  private act(push: number): void {
    const g = this.game
    const input = g.input
    if (input.take('dodge')) {
      if (this.stamina < 12) return g.audio.play('deny')
      this.spend(22)
      this.state = 'dodge'
      this.t = 0
      this.blocking = false
      this.invulnerable = 0.36
      if (push > 0.1) {
        this.vel.copy(this.dir)
        if (!g.locked) this.yaw = Math.atan2(this.dir.x, this.dir.z)
      } else this.vel.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw))
      return g.audio.play('roll')
    }
    if (input.take('heavy')) return this.start(HEAVY, 26)
    if (input.take('light')) {
      this.start(COMBO[this.combo], 9)
      if (this.state === 'attack' && this.t === 0) {
        this.combo = (this.combo + 1) % COMBO.length
        this.comboWindow = 1.0
      }
      return
    }
    for (const power of ['slow', 'freeze'] as const) {
      if (!input.take(power)) continue
      if (!g.powers || this.energy < COST[power]) return g.audio.play('deny')
      this.energy -= COST[power]
      this.curse = 0
      this.state = 'cast'
      this.t = 0
      g.bend(power)
      return
    }
  }

  private spend(n: number): void {
    this.stamina = Math.max(0, this.stamina - n)
    this.tired = 0.45
  }

  private start(s: Swing, cost: number): void {
    const g = this.game
    if (this.stamina < cost * 0.4) return g.audio.play('deny')
    this.spend(cost)
    const target = g.aim(this.pos, this.dir.lengthSq() > 0.01 ? Math.atan2(this.dir.x, this.dir.z) : this.yaw)
    if (target !== null) this.yaw = target
    else if (this.dir.lengthSq() > 0.01) this.yaw = Math.atan2(this.dir.x, this.dir.z)
    this.state = 'attack'
    this.blocking = false
    this.swing = s
    this.struck = false
    this.t = 0
    g.audio.play(s.heavy ? 'heavy' : 'swing')
  }

  private land(s: Swing): void {
    const g = this.game
    let hits = 0
    for (const f of g.foes) {
      if (!f.alive) continue
      const dx = f.pos.x - this.pos.x
      const dz = f.pos.z - this.pos.z
      if (Math.hypot(dx, dz) > s.reach + f.radius) continue
      if (Math.abs(angleDelta(this.yaw, Math.atan2(dx, dz))) > s.arc) continue
      if (f.hurt(s.damage * (this.geared ? 1.35 : 1), s.heavy, this.pos)) hits++
    }
    if (hits) {
      this.charge(3 * hits)
      g.stop(s.heavy ? 0.09 : 0.045)
      g.fx.shake = Math.max(g.fx.shake, s.heavy ? 0.3 : 0.12)
    }
    if (s.heavy) {
      const x = this.pos.x + Math.sin(this.yaw) * 1.7
      const z = this.pos.z + Math.cos(this.yaw) * 1.7
      g.fx.emit(x, 0.1, z, 12, 0xb59c78, { speed: 3, up: 2, size: 0.05, life: 0.5, glow: 0.5 })
      g.audio.play('slam', x + clamp(x, -1, 1) * 4, z)
    }
  }

  dispose(): void {
    this.rig.dispose()
    this.trail.remove()
  }
}
