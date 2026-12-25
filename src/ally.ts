import * as THREE from 'three'
import type { Foe } from './foes'
import { Trail } from './fx'
import type { Game } from './game'
import { damp, turnToward } from './geo'
import { CLIPS, Rig, sample, type Look, type Pose } from './rig'

export class Ally {
  readonly pos = new THREE.Vector3()
  readonly rig: Rig
  gone = false
  private yaw = 0
  private vel = new THREE.Vector3()
  private swing = -1
  private rest = 0
  private struck = false
  private foe: Foe | null = null
  private think = 0
  private path: [number, number] = [0, 0]
  private leaving = -1
  private trail: Trail

  constructor(private game: Game, look: Look, x: number, z: number, private power: number, private side: number) {
    this.rig = new Rig(look)
    this.rig.addTo(game.view.scene)
    this.trail = new Trail(game.view.scene, 0xffe0b0)
    this.pos.set(x, 0, z)
    this.yaw = Math.atan2(game.player.pos.x - x, game.player.pos.z - z)
  }

  dismiss(): void {
    if (this.leaving < 0) this.leaving = 0
  }

  update(dt: number): void {
    const g = this.game
    const p = g.player
    let pose: Pose | null = null
    let gx = 0
    let gz = 0
    let trailing = false
    this.rest -= dt
    if ((this.think -= dt) <= 0) {
      this.think = 0.35
      this.foe = null
      let best = 15
      for (const f of g.foes) {
        const d = f.pos.distanceTo(this.pos)
        if (f.alive && f.awake && d < best) {
          best = d
          this.foe = f
        }
      }
      const to = this.foe ? this.foe.pos : new THREE.Vector3(p.pos.x - Math.sin(p.yaw + this.side) * 2.4, 0, p.pos.z - Math.cos(p.yaw + this.side) * 2.4)
      this.path = g.world.route(this.pos.x, this.pos.z, to.x, to.z)
      if (!this.foe && this.pos.distanceTo(p.pos) > 34) this.pos.set(to.x, 0, to.z)
    }
    if (this.leaving >= 0) {
      this.leaving += dt
      this.rig.setDissolve(Math.min(1, this.leaving / 1.3))
      if (this.leaving > 1.3) this.gone = true
    } else if (this.swing >= 0) {
      this.swing += dt
      const k = this.swing / 0.62
      pose = sample(CLIPS[this.side > 0 ? 'slashA' : 'slashB'], Math.min(1, k))
      trailing = k > 0.32 && k < 0.66
      if (!this.struck && k > 0.48) {
        this.struck = true
        g.audio.play('swing', this.pos.x, this.pos.z)
        if (this.foe?.alive && this.foe.pos.distanceTo(this.pos) < 2.4 + this.foe.radius) this.foe.hurt(this.power, false, this.pos)
      }
      if (k >= 1) {
        this.swing = -1
        this.rest = 0.7 + Math.random() * 0.6
      }
    } else {
      const aim = this.foe?.alive ? this.foe.pos : null
      const far = aim ? aim.distanceTo(this.pos) : this.pos.distanceTo(p.pos)
      const reach = aim ? 1.7 + this.foe!.radius : 2.9
      if (aim && far < reach + 0.4 && this.rest <= 0) {
        this.swing = 0
        this.struck = false
      }
      const want = aim && far < 5 ? Math.atan2(aim.x - this.pos.x, aim.z - this.pos.z) : Math.atan2(this.path[0] - this.pos.x, this.path[1] - this.pos.z)
      if (far > reach) {
        const pace = far > 7 ? 6.2 : 4.2
        gx = Math.sin(want) * pace
        gz = Math.cos(want) * pace
      }
      if (far > reach || aim) this.yaw = turnToward(this.yaw, want, dt * 8)
    }
    this.vel.x = damp(this.vel.x, gx, 9, dt)
    this.vel.z = damp(this.vel.z, gz, 9, dt)
    this.pos.addScaledVector(this.vel, dt)
    for (const o of [p.pos, ...g.allies.filter((a) => a !== this).map((a) => a.pos)]) {
      const dx = this.pos.x - o.x
      const dz = this.pos.z - o.z
      const d = Math.hypot(dx, dz) || 0.01
      if (d < 0.95) {
        this.pos.x += (dx / d) * (0.95 - d)
        this.pos.z += (dz / d) * (0.95 - d)
      }
    }
    g.world.resolve(this.pos, 0.42)
    this.rig.root.position.copy(this.pos)
    this.rig.root.rotation.y = this.yaw
    this.rig.update(dt, pose ? 0 : Math.hypot(this.vel.x, this.vel.z), pose, 24)
    this.rig.shade(dt)
    this.trail.update(dt, trailing, this.rig.base, this.rig.tip)
    if (this.rig.takeStep()) g.audio.footstep(g.world.footing(this.pos.x, this.pos.z), this.pos.x, this.pos.z, 0.5)
  }

  dispose(): void {
    this.rig.dispose()
    this.trail.remove()
  }
}
