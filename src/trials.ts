import * as THREE from 'three'
import type { FoeKind } from './foes'
import type { Game } from './game'
import type { Paint } from './geo'
import { AIR } from './materials'
import { SPOTS } from './realms'
import { storeSave } from './save'
import type { Look } from './rig'

export type Wave = [FoeKind, number, number][]

const N = Math.PI
const IRON: Paint = { hex: 0x74747c, mat: 'steel' }
const GOLD: Paint = { hex: 0xe9ae4c, mat: 'brass' }
const WOOD: Paint = { hex: 0x8a6240, mat: 'wood' }

export async function waves(g: Game, list: Wave[], awake = true): Promise<void> {
  for (const [i, w] of list.entries()) {
    if (list.length > 1) g.hud.progress(`Wave ${i + 1} of ${list.length}`)
    g.spawn(w, awake)
    const last = i === list.length - 1
    await g.until(() => g.foes.filter((f) => f.alive).length <= (last ? 0 : 1))
    if (!last) await g.wait(1.1)
  }
  g.hud.progress('')
  await g.wait(0.7)
}

const THANKS = [
  'You came for us. I had stopped counting the days.',
  'The hills still smell the same. Thank you, sir.',
  'They kept us for no reason. War was the reason.',
  'My children are still out there. I can walk from here.',
  'I will tell them a knight came out of the light.',
]

interface Cage { x: number; z: number; free: boolean }

export function cage(g: Game, x: number, z: number, look: Look): Cage {
  const state: Cage = { x, z, free: false }
  const rig = g.person(look, x, z, Math.atan2(-x, 30 - z))
  const bars = g.prop((b) => {
    for (const y of [0.06, 2.35]) for (const s of [-1, 1]) {
      b.box(IRON, 2.2, 0.1, 0.1, { p: [0, y, s * 1.05] })
      b.box(IRON, 0.1, 0.1, 2.2, { p: [s * 1.05, y, 0] })
    }
    for (let i = 0; i <= 7; i++) {
      const u = -1.05 + i * 0.3
      for (const s of [-1, 1]) {
        b.cyl(IRON, 0.026, 0.026, 2.35, 8, { p: [u, 1.2, s * 1.05] })
        b.cyl(IRON, 0.026, 0.026, 2.35, 8, { p: [s * 1.05, 1.2, u] })
      }
      b.box(WOOD, 0.27, 0.07, 2.2, { p: [u, 2.42, 0] })
    }
    b.box(GOLD, 0.2, 0.24, 0.1, { p: [0, 1.15, 1.13] })
    b.torus(IRON, 0.08, 0.02, { p: [0, 1.3, 1.13] })
  }, x, z, Math.atan2(-x, 30 - z))
  const wall = { x, z, r: 1.35 }
  g.world.rounds.push(wall)
  const clear = () => !g.foes.some((f) => f.alive && Math.hypot(f.pos.x - x, f.pos.z - z) < 11)
  const remove = g.addPrompt(x, z, 'Break the lock', () => {
    remove()
    state.free = true
    g.audio.play('clang', x, z)
    g.audio.play('chest', x, z)
    g.fx.emit(x, 1.2, z, 50, 0xffd9a0, { speed: 4, size: 0.05, life: 0.8, spread: 1.8 })
    bars.removeFromParent()
    g.world.rounds = g.world.rounds.filter((r) => r !== wall)
    g.release(rig)
    g.save.rescued++
    storeSave(g.save)
    g.player.heal(25)
    g.hud.bark('Freed prisoner', THANKS[(g.save.rescued - 1) % THANKS.length])
  }, clear)
  return state
}

export async function rescue(g: Game, cages: Cage[]): Promise<void> {
  const p = g.player.pos
  g.tasks.push(() => {
    const left = cages.filter((c) => !c.free)
    left.sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))
    const near = g.foes.some((f) => f.alive && f.pos.distanceTo(p) < 12)
    g.marker = left.length && !near ? left[0] : null
    g.hud.progress(`${cages.length - left.length} of ${cages.length} freed`)
  })
  await g.until(() => cages.every((c) => c.free))
  g.tasks = []
  g.marker = null
  await g.wait(1.2)
  g.hud.progress('')
}

export async function gather(g: Game, spots: [number, number][], hex: number, ambush: (i: number) => Wave): Promise<void> {
  const left = spots.map(([x, z]) => {
    const mesh = g.prop((b) => {
      b.add(new THREE.OctahedronGeometry(0.34, 0), { hex, mat: 'glow' }, { s: [0.7, 1.7, 0.7], p: [0, 1.25, 0] })
      b.torus(GOLD, 0.52, 0.03, { p: [0, 1.25, 0], r: [N / 2, 0, 0], seg: 34 }).torus(GOLD, 0.62, 0.02, { p: [0, 1.25, 0], r: [0.5, 0, 0], seg: 34 })
      b.lathe(IRON, [[0.45, 0], [0.4, 0.1], [0.12, 0.2], [0.1, 0.4], [0.2, 0.5]], { seg: 26 })
    }, x, z)
    return { x, z, mesh, taken: false }
  })
  const p = g.player.pos
  let count = 0
  g.tasks.push((dt) => {
    const rest = left.filter((s) => !s.taken)
    for (const s of rest) {
      s.mesh.rotation.y += dt * 1.2
      if (Math.hypot(s.x - p.x, s.z - p.z) < 1.7) {
        s.taken = true
        s.mesh.removeFromParent()
        g.audio.play('crystal')
        g.player.charge(30)
        g.fx.emit(s.x, 1.2, s.z, 40, hex, { speed: 4, size: 0.06, life: 0.9, gravity: 0 })
        g.spawn(ambush(count++), true)
      }
    }
    rest.sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))
    const near = g.foes.some((f) => f.alive && f.pos.distanceTo(p) < 12)
    g.marker = rest.length && !near ? rest[0] : null
    g.hud.progress(`${count} of ${spots.length} found`)
  })
  await g.until(() => count >= spots.length && g.foes.every((f) => !f.alive))
  g.tasks = []
  g.marker = null
  g.hud.progress('')
  await g.wait(0.6)
}

export async function mirrors(g: Game, interrupt: Wave): Promise<void> {
  const M = SPOTS.mirrors
  const target: [number, number] = [0, -45]
  const aims = M.map(([x, z], i) => {
    const [tx, tz] = M[i + 1] ?? target
    return Math.atan2(tx - x, tz - z)
  })
  const turns = [1, 3, 2, 1]
  const dishes = M.map(([x, z]) => {
    g.prop((b) => {
      b.lathe({ hex: 0xe8c68e, mat: 'sandstone' }, [[0.85, 0], [0.8, 0.25], [0.4, 0.45], [0.32, 1], [0.5, 1.15]], { seg: 28 })
      for (const s of [-1, 1]) b.tube(GOLD, [[s * 0.4, 1.1, 0], [s * 0.86, 1.5, 0], [s * 0.86, 2.1, 0]], 0.06)
    }, x, z)
    g.world.rounds.push({ x, z, r: 0.95 })
    return g.prop((b) => {
      b.cyl(GOLD, 0.8, 0.8, 0.07, 40, { p: [0, 2.1, 0], r: [N / 2, 0, 0] })
      b.torus(GOLD, 0.82, 0.07, { p: [0, 2.1, 0], seg: 40 })
      for (let i = 0; i < 12; i++) b.cyl(GOLD, 0.001, 0.05, 0.22, 5, { p: [Math.sin(i * 0.5236) * 0.96, 2.1 + Math.cos(i * 0.5236) * 0.96, 0], r: [0, 0, -i * 0.5236] })
      b.cyl({ hex: 0xffe7a8, mat: 'glow' }, 0.36, 0.36, 0.02, 30, { p: [0, 2.1, 0.045], r: [N / 2, 0, 0] })
    }, x, z)
  })
  const beam = () => {
    const m = new THREE.Mesh(
      new THREE.CylinderGeometry(0.17, 0.17, 1, 20, 1, true).rotateX(N / 2).translate(0, 0, 0.5),
      new THREE.ShaderMaterial({
        uniforms: { time: AIR.time }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        vertexShader: 'varying vec3 n; varying vec3 e; varying vec3 w; void main(){ vec4 p = modelMatrix * vec4(position, 1.0); w = p.xyz; n = normalize(mat3(modelMatrix) * (normal * vec3(1.0, 1.0, 0.0))); e = cameraPosition - p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
        fragmentShader: `uniform float time; varying vec3 n; varying vec3 e; varying vec3 w;
          float h(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
          float s(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y), mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z); }
          void main(){ float c = pow(abs(dot(normalize(n), normalize(e))), 3.2); float dust = 0.55 + 0.6 * s(w * 1.6 + vec3(0.0, -time * 0.25, time * 0.1)) + 0.5 * pow(s(w * 9.0 + time * 0.4), 6.0) * 4.0;
            float near = smoothstep(0.4, 2.6, length(e)); gl_FragColor = vec4(vec3(1.0, 0.78, 0.42) * c * dust * 0.9 * near, 1.0); }`,
      }),
    )
    g.keep(m)
    return m
  }
  const beams = M.map(beam)
  const shaft = beam()
  shaft.position.set(M[0][0], 16, M[0][1])
  shaft.rotation.x = N / 2
  shaft.scale.set(1.5, 1.5, 14)
  const angle = aims.map((a, i) => a + (turns[i] * N) / 2)
  const shown = [...angle]
  const right = (i: number) => turns[i] % 4 === 0
  const lit = (i: number) => turns.slice(0, i).every((t) => t % 4 === 0)
  let done = false
  let warned = false
  const removers = M.map(([x, z], i) => g.addPrompt(x, z, 'Turn the mirror', () => {
    turns[i] = (turns[i] + 3) % 4
    angle[i] -= N / 2
    g.audio.play('mirror', x, z)
    if (turns.filter((t) => t === 0).length === 2 && !warned) {
      warned = true
      g.spawn(interrupt, true)
    }
    if (turns.every((t) => t === 0)) done = true
  }, () => !done && !g.foes.some((f) => f.alive && f.pos.distanceTo(g.player.pos) < 6)))
  g.tasks.push((dt) => {
    M.forEach(([x, z], i) => {
      shown[i] += (angle[i] - shown[i]) * Math.min(1, dt * 7)
      dishes[i].rotation.y = shown[i]
      const b = beams[i]
      b.visible = lit(i)
      b.position.set(x, 2.1, z)
      b.rotation.y = shown[i]
      const [tx, tz] = M[i + 1] ?? target
      b.scale.z = right(i) ? Math.hypot(tx - x, tz - z) : 26 * g.world.clearance(x, 2.1, z, x + Math.sin(shown[i]) * 26, 2.1, z + Math.cos(shown[i]) * 26)
    })
    const k = turns.findIndex((t) => t !== 0)
    g.marker = k >= 0 && !g.foes.some((f) => f.alive) ? { x: M[k][0], z: M[k][1] } : null
    g.hud.progress(`${turns.filter((t) => t === 0).length} of 4 mirrors set`)
  })
  await g.until(() => done && g.foes.every((f) => !f.alive))
  removers.forEach((r) => r())
  g.audio.play('boon')
  g.fx.emit(0, 4.6, -45, 90, 0xffd27a, { speed: 6, size: 0.08, life: 1.4, spread: 2 })
  await g.wait(1.6)
  g.marker = null
  g.hud.progress('')
}

export function chill(g: Game): void {
  let warmth = 100
  g.hud.meter(1, 'Warmth')
  g.tasks.push((dt) => {
    const p = g.player
    const near = g.world.flames.some((f) => !f.blue && f.s > 0.4 && Math.hypot(f.x - p.pos.x, f.z - p.pos.z) < 6.5)
    warmth = Math.max(0, Math.min(100, warmth + dt * (near ? 34 : g.settings.difficulty === 'story' ? -1.2 : -2.3)))
    if (warmth <= 0 && p.alive) p.freezeOver(dt * 5)
    g.hud.meter(warmth / 100, 'Warmth')
    if (warmth < 35) g.hint('cold')
  })
}

export async function kindle(g: Game, index: number, guards: Wave): Promise<void> {
  const [x, z] = SPOTS.braziers.frozen[index]
  g.spawn(guards)
  await g.interact(x, z, 'Light the brazier')
  g.world.light(x, z)
  g.audio.play('ignite', x, z)
  g.audio.fires = g.world.braziers
  g.fx.emit(x, 1.4, z, 60, 0xffa040, { speed: 4, up: 4, size: 0.06, life: 1.1, gravity: 1 })
  g.player.heal(20)
  g.wake(g.player.pos, 30)
  await g.clearFoes()
}

export async function hold(g: Game, x: number, z: number, r: number, seconds: number, list: Wave[], name: string, hex = 0x37d6ff): Promise<void> {
  await g.reach(x, z, r + 1)
  const base = g.prop((b) => {
    b.torus({ hex, mat: 'glow' }, r, 0.05, { p: [0, 0.06, 0], r: [N / 2, 0, 0], seg: 90 })
    b.torus({ hex, mat: 'glow' }, r - 0.35, 0.02, { p: [0, 0.05, 0], r: [N / 2, 0, 0], seg: 90 })
    b.lathe({ hex: 0x9aa4b8, mat: 'steel' }, [[0.9, 0], [0.85, 0.3], [0.45, 0.5], [0.4, 1.1], [0.7, 1.3]], { seg: 30 })
    b.ball({ hex, mat: 'glow' }, 0.36, { p: [0, 1.75, 0] }, 24)
    for (const a of [0, 1.05, 2.1]) b.torus({ hex: 0xc9d2e0, mat: 'steel' }, 0.55, 0.03, { p: [0, 1.75, 0], r: [a, a * 0.7, 0], seg: 34 })
  }, x, z)
  const block = { x, z, r: 0.95 }
  g.world.rounds.push(block)
  let k = 0
  let sent = 0
  g.hud.meter(0, name)
  g.audio.play('gate', x, z)
  g.tasks.push((dt) => {
    const inside = Math.hypot(g.player.pos.x - x, g.player.pos.z - z) < r
    k = Math.max(0, Math.min(1, k + (inside ? dt / seconds : -dt / (seconds * 2.4))))
    g.hud.meter(k, name)
    g.marker = inside ? null : { x, z }
    base.children.forEach((c) => (c.rotation.y += dt * 0.5))
    if (sent < list.length && k >= sent / list.length && g.foes.filter((f) => f.alive).length < 5) g.spawn(list[sent++], true)
  })
  await g.until(() => k >= 1)
  g.tasks = []
  g.marker = null
  g.hud.meter(null)
  g.audio.play('boon')
  g.fx.ring(x, 0.2, z, hex, 0.5, 22, 1)
  g.foes.forEach((f) => f.alive && f.hurt(60, true, new THREE.Vector3(x, 0, z)))
  await g.clearFoes()
  base.removeFromParent()
  g.world.rounds = g.world.rounds.filter((o) => o !== block)
}

export async function gates(g: Game, rows: number[], beyond: [number, number]): Promise<void> {
  const list = rows.map((z, i) => {
    const mesh = g.prop((b) => {
      for (let k = 0; k < 9; k++) b.cyl({ hex: 0xff4f9a, mat: 'glow' }, 0.035, 0.035, 14.6, 6, { p: [0, 0.35 + k * 0.38, 0], r: [0, 0, N / 2] })
    }, 0, z)
    g.prop((b) => {
      for (const s of [-1, 1]) {
        b.box({ hex: 0x9aa4b8, mat: 'steel' }, 0.6, 3.9, 0.9, { p: [s * 7.55, 1.95, 0] })
        b.box({ hex: 0xff4f9a, mat: 'glow' }, 0.08, 3.4, 0.2, { p: [s * 7.22, 1.95, 0] })
      }
    }, 0, z)
    const box = { x0: -7.8, x1: 7.8, z0: z - 0.14, z1: z + 0.14, h: 3.6 }
    g.addBox(box)
    return { z, mesh, box, phase: i * 0.4, on: true }
  })
  g.hint('gates')
  let drop = 0
  g.tasks.push((dt) => {
    const scale = g.freeze > 0 ? 0 : g.slow > 0 ? 0.24 : 1
    for (const l of list) {
      l.phase += dt * scale
      const on = l.phase % 1.45 > 0.34
      if (on !== l.on) {
        l.on = on
        l.mesh.visible = on
        l.box.x0 = on ? -7.8 : 900
        l.box.x1 = on ? 7.8 : 901
        g.audio.play('gate', g.player.pos.x, l.z)
      }
      const p = g.player
      if (on && Math.abs(p.pos.z - l.z) < 0.62 && Math.abs(p.pos.x) < 7.6) {
        p.hurt(8, new THREE.Vector3(p.pos.x, 0, l.z), true)
        p.pos.z = l.z + (p.pos.z > l.z ? 1.1 : -1.1)
      }
    }
    if (g.player.energy < 30 && (drop -= dt) < 0) {
      drop = 6
      g.gift('crystal', [[g.player.pos.x + 1.6, g.player.pos.z + 2.4]])
    }
    g.marker = { x: beyond[0], z: beyond[1] }
  })
  await g.until(() => g.player.pos.z < beyond[1] + 1.5)
  g.tasks = []
  g.marker = null
  list.forEach((l) => {
    l.mesh.removeFromParent()
    l.box.x0 = 900
    l.box.x1 = 901
  })
}
