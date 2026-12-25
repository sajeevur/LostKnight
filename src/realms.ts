import * as THREE from 'three'
import type { Flame } from './fire'
import { Builder, rng, type Paint, type Vec } from './geo'
import { surface } from './materials'
import { wetReflection } from './mirror'
import { foliage, plantOut, standee, type Plant, type Standee } from './nature'
import { ruin, type Era, type World } from './world'

const SAND: Paint = { hex: 0xe8c68e, mat: 'sandstone' }
const SAND_ROCK: Paint = { hex: 0xd6ab74, mat: 'rock' }
const LAPIS: Paint = { hex: 0x2a6fa8, mat: 'plaster' }
const TERRACOTTA: Paint = { hex: 0xc25f38, mat: 'plaster' }
const GOLD: Paint = { hex: 0xf0b850, mat: 'brass' }
const ICE: Paint = { hex: 0x9fd4ee, mat: 'ice' }
const DEEP_ICE: Paint = { hex: 0x5fa3cf, mat: 'ice' }
const COLD_STONE: Paint = { hex: 0x9aa6bb, mat: 'stone' }
const COLD_ROCK: Paint = { hex: 0x8493ab, mat: 'rock' }
const IRON: Paint = { hex: 0x74747c, mat: 'steel' }
const WOOD: Paint = { hex: 0x8a6240, mat: 'wood' }
const PANEL: Paint = { hex: 0x9aa4b8, mat: 'panel' }
const DARK_PANEL: Paint = { hex: 0x566076, mat: 'panel' }
const CHROME: Paint = { hex: 0xc9d2e0, mat: 'steel' }
const glow = (hex: number): Paint => ({ hex, mat: 'glow' })

const KEEP: Partial<Record<Era, [number, number, number][]>> = {
  ancient: [[18, 39, 4.4], [-29, 21, 4.4], [24, -1, 4.4], [21, 42, 3], [-21, 36, 3], [22, 10, 3], [-22, 6, 3], [0, 4, 3], [-26, 14, 2.4], [27, 5, 2.4]],
  frozen: [[23, 21, 4.4], [-20, 25, 4.4], [4, 51, 4]],
  field: [[-16, 33, 6.6], [25, 10, 6.6], [0, -14, 6], [0, -20, 6], [0, -40, 4], [0, 10, 5]],
}
const kept = (w: World, x: number, z: number, gap = 0) => (KEEP[w.era] ?? []).some(([a, b, r]) => Math.hypot(a - x, b - z) < r + gap)

export const SPOTS = {
  braziers: { frozen: [[5, 45], [11, 29], [-1, 19], [-11, 8], [0, -7]] as [number, number][] },
  mirrors: [[-12.5, -18], [12.5, -18], [12.5, -35], [-12.5, -35]] as [number, number][],
}

function block(w: number, d: number, h: number, top: number, rows = 1): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(Math.SQRT1_2 * top, Math.SQRT1_2, h, 4, rows).rotateY(Math.PI / 4).scale(w, 1, d).toNonIndexed()
  g.computeVertexNormals()
  return g
}

function column(b: Builder, w: World, x: number, z: number, h: number, r: number, paint: Paint, broken: boolean, trim: Paint): void {
  b.box(paint, r * 2.9, 0.5, r * 2.9, { p: [x, 0.25, z] })
  b.lathe(paint, [[r * 1.25, 0.5], [r * 1.25, 0.8], [r, 1.05], [r * 1.04, h * 0.45], [r * 0.9, h * 0.94], [r * 0.95, h]], {
    p: [x, 0, z], seg: 40, fine: 18,
    shape: (v) => {
      const f = 1 - Math.abs(Math.sin(Math.atan2(v.x, v.z) * 8)) * 0.06
      v.x *= f
      v.z *= f
      if (broken && v.y > h - 0.3) v.y += Math.sin(v.x * 5 + x) * 0.45 + v.z * 0.5
    },
  })
  if (!broken) {
    b.lathe(trim, [[r * 0.98, h - 0.55], [r * 1.05, h - 0.45], [r * 0.98, h - 0.35]], { p: [x, 0, z], seg: 30 })
    b.lathe(paint, [[r * 0.95, h], [r * 1.15, h + 0.35], [r * 1.75, h + 1]], { p: [x, 0, z], seg: 30 })
    b.box(paint, r * 3.5, 0.45, r * 3.5, { p: [x, h + 1.2, z] })
  } else for (let i = 0; i < 3; i++) b.rock(paint, r * 0.6, { p: [x + Math.sin(i * 2 + z) * r * 2.4, 0.2, z + Math.cos(i * 2 + z) * r * 2.4] })
  w.rounds.push({ x, z, r: r * 1.3 })
  if (r > 0.8) w.boxes.push({ x0: x - r * 0.7, x1: x + r * 0.7, z0: z - r * 0.7, z1: z + r * 0.7, h })
}

function brazier(b: Builder, w: World, x: number, z: number, flames: Flame[] | null, s = 0.62): void {
  b.lathe(IRON, [[0.42, 0], [0.12, 0.2], [0.09, 0.75], [0.16, 0.86], [0.5, 1.02], [0.58, 1.26], [0.52, 1.27], [0.4, 1.1]], { p: [x, 0, z], seg: 26 })
  for (let i = 0; i < 7; i++) b.tube({ hex: 0x3a2a20, mat: 'bark' }, [[x + Math.sin(i * 0.9) * 0.34, 1.16, z + Math.cos(i * 0.9) * 0.34], [x, 1.34 + (i % 3) * 0.05, z], [x - Math.sin(i * 0.9) * 0.2, 1.42, z - Math.cos(i * 0.9) * 0.2]], 0.05, { taper: 0.7, sides: 6 })
  flames?.push({ x, y: 1.2, z, s })
  w.rounds.push({ x, z, r: 0.55 })
}

function ancient(w: World, b: Builder, flames: Flame[]): void {
  const rand = rng(301)
  for (let i = 0; i < 7; i++) for (const s of [-1, 1]) {
    const z = 46 - i * 8
    if (z < 0) continue
    column(b, w, s * 8, z, (i + s) % 4 === 1 ? 2 + rand() * 2 : 6.4, 0.72, SAND, (i + s) % 4 === 1, i % 2 ? LAPIS : TERRACOTTA)
    if (i < 5 && (i + s) % 4 !== 1 && (i + 1 + s) % 4 !== 1) b.box(SAND, 1.5, 0.9, 8.6, { p: [s * 8, 8.3, z - 4] })
  }
  for (const s of [-1, 1]) {
    for (const z of [30, 4]) {
      b.box(SAND, 3, 1, 3, { p: [s * 15, 0.5, z] })
      b.add(block(1.63, 1.63, 10, 0.65, 10), SAND, { p: [s * 15, 6, z] })
      b.add(block(1.06, 1.06, 1.3, 0.001), GOLD, { p: [s * 15, 11.65, z] })
      for (let k = 0; k < 6; k++) b.box(k % 2 ? LAPIS : GOLD, 0.5 - (k % 3) * 0.12, 0.16, 0.04, { p: [s * 15, 3 + k * 1.1, z + 0.8 - k * 0.04], r: [-0.04, 0, 0] })
      w.solid(s * 15, z, 3, 3, 9)
    }
    b.box(SAND, 4.6, 0.55, 15, { p: [s * 14.5, 0.27, 17] })
    b.box({ hex: 0x2c7f7c, mat: 'water' }, 3.9, 0.06, 14.3, { p: [s * 14.5, 0.5, 17], round: 0 })
    for (const e of [-1, 1]) b.box(SAND, 0.42, 0.24, 15.2, { p: [s * 14.5 + e * 2.12, 0.6, 17] }).box(SAND, 4.6, 0.24, 0.42, { p: [s * 14.5, 0.6, 17 + e * 7.36] })
    for (let k = 0; k < 7; k++) b.cyl({ hex: k % 2 ? 0x5d8a3c : 0x74994a, mat: 'leather' }, 0.26, 0.24, 0.02, 14, { p: [s * 14.5 + Math.sin(k * 2.4) * 1.3, 0.545, 12 + k * 1.5], r: [0.02, k, 0.01] })
    w.solid(s * 14.5, 17, 4.6, 15, 0.6)
    b.box(SAND, 2.5, 1.1, 5.4, { p: [s * 6.3, 0.55, -6] }).box(SAND, 2.7, 0.22, 5.6, { p: [s * 6.3, 1.18, -6] })
    b.model('sphinx', { p: [s * 6.3, 1.27, -6.15], s: [1.08, 1.08, 1.08], vary: 0.02 })
    w.solid(s * 6.3, -6, 2.6, 5.5, 4)
    b.add(block(12.6, 4.6, 11, 0.86, 11), SAND, { p: [s * 11.5, 5.5, -12.5] })
    b.box(SAND, 11.2, 0.4, 4.3, { p: [s * 11.5, 11.15, -12.5] }).box(SAND, 11.8, 0.7, 4.8, { p: [s * 11.5, 11.7, -12.5] })
    b.box(SAND, 2.1, 8, 3.3, { p: [s * 5.35, 4, -12.5] })
    w.solid(s * 11.6, -12.5, 14.6, 4.2, 11)
    b.panel('relief', 8, 4, { p: [s * 12.3, 5.9, -10.34], r: [-0.0293, 0, 0] }, s < 0)
    b.cyl(WOOD, 0.09, 0.14, 13.6, 12, { p: [s * 7.1, 6.8, -9.95] }).ball(GOLD, 0.2, { p: [s * 7.1, 13.7, -9.95] }, 14)
    b.banner(0x1f6f8a, 1.2, 4.6, { p: [s * 7.75, 10.9, -9.9] })
    b.box(SAND, 1.8, 7, 34, { p: [s * 18, 3.5, -30] })
    w.solid(s * 18, -30, 1.8, 34, 7)
    b.box(SAND, 2.5, 0.45, 34.2, { p: [s * 18, 7.2, -30] })
    for (let k = 0; k < 4; k++) b.panel('relief', 7.7, 3.85, { p: [s * 17.07, 3.75, -18.9 - k * 7.75], r: [0, (-s * Math.PI) / 2, 0] }, s < 0)
    b.panel('relief', 11, 5.5, { p: [s * 9.7, 4.5, -45.77] }, s > 0)
    for (const z of [-24.5, -41]) column(b, w, s * 7, z, 6.6, 0.85, SAND, false, LAPIS)
    brazier(b, w, s * 4.4, -15.5, flames)
    brazier(b, w, s * 10, -43, flames)
    brazier(b, w, s * 5.2, 40, flames, 0.5)
  }
  b.box(SAND, 13, 3.5, 3.7, { p: [0, 9.2, -12.5] }).box(SAND, 13.2, 0.5, 4.3, { p: [0, 11.15, -12.5] })
  b.torus(GOLD, 1.05, 0.13, { p: [0, 9.2, -10.55], seg: 40 })
  b.ball(GOLD, 0.72, { p: [0, 9.2, -10.6], s: [1, 1, 0.4] }, 24)
  for (const s of [-1, 1]) {
    b.tube(GOLD, [[s * 0.8, 9.5, -10.56], [s * 1.9, 9.95, -10.56], [s * 3.2, 9.98, -10.56], [s * 3.85, 9.8, -10.56]], 0.11, { taper: 0.4 })
    for (const [row, paint, long] of [[0, LAPIS, 1.35], [1, TERRACOTTA, 0.85], [2, GOLD, 0.45]] as const) for (let k = 0; k < 15; k++) {
      const a = s * (0.12 + k * 0.066)
      const len = long * (1 - k * 0.028)
      const x = s * (0.98 + k * 0.185)
      const y = 9.62 + Math.sin(0.35 + k * 0.17) * 0.36
      b.ball(paint, 1, { p: [x + Math.sin(a) * len * 0.5, y - Math.cos(a) * len * 0.5, -10.61 + row * 0.035], s: [0.1, len * 0.52, 0.05], r: [0, 0, a] }, 8)
    }
  }
  b.box(SAND, 38, 9, 2.4, { p: [0, 4.5, -47] })
  w.solid(0, -47, 38, 2.4, 9)
  for (let k = 0; k < 3; k++) b.box(SAND, 11 - k * 2.4, 0.3, 5 - k * 1.2, { p: [0, 0.15 + k * 0.3, -43.2 - k * 0.6] })
  b.torus(GOLD, 2.6, 0.24, { p: [0, 4.6, -45.6], seg: 60 })
  for (let k = 0; k < 24; k++) b.box(k % 2 ? GOLD : LAPIS, 0.13, 0.7, 0.2, { p: [Math.sin(k * 0.2618) * 3.15, 4.6 + Math.cos(k * 0.2618) * 3.15, -45.7], r: [0, 0, -k * 0.2618] })
  w.solid(0, -44.6, 9, 2, 0.9)

  for (let i = 0; i < 16; i++) {
    const s = i % 2 ? 1 : -1
    const x = s * (20 + rand() * 12)
    const z = -4 + rand() * 54
    const h = 0.9 + rand() * 2.2
    const wide = rand() < 0.5
    if (kept(w, x, z, 1.8)) continue
    ruin(b, SAND, x, z, wide ? 5 : 1, wide ? 1 : 5, [h, h * (0.3 + rand() * 0.7), h * (0.5 + rand() * 0.6)], rand)
    w.solid(x, z, wide ? 5 : 1, wide ? 1 : 5, h)
  }
  for (let i = 0; i < 40; i++) b.rock(SAND_ROCK, 0.2 + rand() * 0.6, { p: [(rand() < 0.5 ? -1 : 1) * (5 + rand() * 28), 0.05, -8 + rand() * 62] })
  for (let i = 0; i < 26; i++) {
    const a = rand() * 6.28
    const d = 46 + rand() * 36
    if (w.rim(Math.sin(a) * d, Math.cos(a) * d + 4) < 0.4) continue
    b.rock(SAND_ROCK, 1.6 + rand() * 3, { p: [Math.sin(a) * d, w.rim(Math.sin(a) * d, Math.cos(a) * d + 4) - 0.3, Math.cos(a) * d + 4] }, true)
  }
  for (const [x, z, s] of [[-70, -86, 46], [18, -112, 62], [92, -78, 38]]) {
    for (let k = 0; k < 10; k++) {
      const wide = s * 1.02 * (1 - k / 10.4)
      b.add(block(wide, wide, s / 10, (9.4 - k) / (10.4 - k)), { hex: k > 7 ? 0xf3e2c2 : 0xd9b27c, mat: 'sandstone' }, { p: [x, k * (s / 10) + s / 20 - 2, z], vary: 0.03 })
    }
    b.add(block(s * 0.04, s * 0.04, s * 0.04, 0.001), GOLD, { p: [x, s * 1.02 - 2, z] })
  }
  for (let i = 0; i < 20; i++) {
    const near = i < 8
    const x = (rand() < 0.5 ? -1 : 1) * (near ? 12 + rand() * 20 : 38 + rand() * 26)
    const z = near ? 1 + rand() * 50 : -30 + rand() * 90
    if (near && (kept(w, x, z, -1) || w.boxes.some((q) => x > q.x0 - 1.2 && x < q.x1 + 1.2 && z > q.z0 - 1.2 && z < q.z1 + 1.2) || w.rounds.some((q) => Math.hypot(q.x - x, q.z - z) < q.r + 1.6))) continue
    const s = 1.15 + rand() * 0.9
    b.model('palm', { p: [x, near ? -0.05 : w.rim(x, z) - 0.1, z], r: [0, rand() * 6.28, 0], s: [s, s, s] })
    if (near) w.rounds.push({ x, z, r: 0.45 })
  }
  for (const [x, z, q] of [[6.4, 34, 0], [-6.3, 25.5, 1], [9.8, 22, 2], [-9.9, 38.6, 3], [6.2, -14.6, 4], [-6.5, -14.4, 5]]) {
    b.lathe({ hex: q % 2 ? 0xc87a4a : 0xd9a878, mat: 'plaster' }, [[0.18, 0], [0.34, 0.24], [0.38, 0.5], [0.24, 0.82], [0.15, 0.92], [0.2, 1.02]], { p: [x, 0, z], seg: 26 })
    b.lathe({ hex: 0xb86a40, mat: 'plaster' }, [[0.14, 0], [0.26, 0.18], [0.29, 0.38], [0.17, 0.62], [0.13, 0.7], [0.17, 0.76]], { p: [x + 0.62, 0, z + 0.3], seg: 24 })
    b.model('basket', { p: [x - 0.2, 0, z + 0.75], r: [0, q, 0], s: [1.6, 1.5, 1.6] })
    w.rounds.push({ x: x + 0.2, z: z + 0.2, r: 0.7 })
  }
  palms(w, rand)
}

function palms(w: World, rand: () => number): void {
  const b = new Builder(77)
  b.tube({ hex: 0xb08a5c, mat: 'bark' }, [[0, -0.2, 0], [0.25, 2, 0], [0.8, 4.3, 0.1], [1.5, 6.2, 0.1]], 0.24, { taper: 0.62, sides: 10, steps: 16 })
  for (let i = 0; i < 9; i++) b.ball({ hex: 0x7a4a22, mat: 'leather' }, 0.15, { p: [1.5 + Math.sin(i * 2.2) * 0.26, 6.02 - (i % 3) * 0.12, 0.1 + Math.cos(i * 2.2) * 0.26] }, 6)
  for (let i = 0; i < 17; i++) {
    const a = i * 2.4
    const lift = 1.05 - (i / 17) * 1.5
    const len = 2.7 + (i % 3) * 0.3
    const g = new THREE.PlaneGeometry(0.85, len, 4, 8)
    const p = g.getAttribute('position') as THREE.BufferAttribute
    for (let k = 0; k < p.count; k++) {
      const t = p.getY(k) / len + 0.5
      const u = p.getX(k) / 0.85
      const wide = Math.sin(Math.min(1, t * 1.15 + 0.08) * Math.PI) * 0.85
      const ragged = 1 - 0.5 * Math.abs(Math.sin(t * 40)) * Math.abs(u) * 2
      const out = t * len * Math.cos(lift * 0.7)
      p.setXYZ(k, Math.sin(a) * out + Math.cos(a) * u * wide * ragged, lift * t * 1.4 - t * t * 1.75 - Math.abs(u) * 0.34, Math.cos(a) * out - Math.sin(a) * u * wide * ragged)
    }
    g.computeVertexNormals()
    b.add(g, { hex: i % 3 ? 0x7f9f46 : 0x9aaa50, mat: 'cloth' }, { p: [1.5, 6.25, 0.1], vary: 0.18 })
  }
  const spots: [number, number, number][] = []
  for (let i = 0; i < 34; i++) {
    const near = i < 16
    const x = (rand() < 0.5 ? -1 : 1) * (near ? 11.5 + rand() * 20 : 39 + rand() * 22)
    const z = near ? 2 + rand() * 50 : -30 + rand() * 90
    if (near && (kept(w, x, z, -1) || w.boxes.some((q) => x > q.x0 - 1 && x < q.x1 + 1 && z > q.z0 - 1 && z < q.z1 + 1))) continue
    spots.push([x, near ? 0 : w.rim(x, z) - 0.1, z])
    if (near) w.rounds.push({ x, z, r: 0.4 })
  }
  scatter(w, b, spots, rand)
}

function scatter(w: World, b: Builder, spots: [number, number, number][], rand: () => number): void {
  const m = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  const up = new THREE.Vector3(0, 1, 0)
  const turns = spots.map(() => [rand() * 6.28, 0.8 + rand() * 0.5])
  for (const [mat, g] of b.build()) {
    const inst = new THREE.InstancedMesh(g, surface(mat), spots.length)
    spots.forEach(([x, y, z], i) => inst.setMatrixAt(i, m.compose(new THREE.Vector3(x, y, z), q.setFromAxisAngle(up, turns[i][0]), new THREE.Vector3().setScalar(turns[i][1]))))
    inst.castShadow = inst.receiveShadow = true
    inst.frustumCulled = false
    inst.userData.veil = true
    w.group.add(inst)
  }
}

function shard(b: Builder, x: number, y: number, z: number, h: number, r: number, lean: Vec, paint: Paint = ICE): void {
  const n = 5 + (Math.abs(Math.round(x * 7 + z * 3)) % 3)
  const wild = (k: number, q: number) => {
    const f = Math.sin(k * 12.99 + x * 4.1 + z * 7.7 + q * 3.3) * 43758.5
    return f - Math.floor(f)
  }
  const around = Array.from({ length: n }, (_, k) => ({ a: ((k + (wild(k, 1) - 0.5) * 0.7) / n) * Math.PI * 2, d: r * (0.72 + wild(k, 2) * 0.5), top: h * (0.5 + wild(k, 3) * 0.32) }))
  const tip = new THREE.Vector3((wild(1, 4) - 0.5) * r * 0.9, h, (wild(2, 5) - 0.5) * r * 0.9)
  const at = (k: number, up: boolean) => {
    const { a, d, top } = around[k % n]
    return new THREE.Vector3(Math.sin(a) * d * (up ? 0.8 : 1), up ? top : 0, Math.cos(a) * d * (up ? 0.8 : 1))
  }
  const points: THREE.Vector3[] = []
  for (let k = 0; k < n; k++) points.push(at(k, false), at(k + 1, false), at(k + 1, true), at(k, false), at(k + 1, true), at(k, true), at(k, true), at(k + 1, true), tip)
  const g = new THREE.BufferGeometry().setFromPoints(points)
  g.computeVertexNormals()
  b.add(g, paint, { p: [x, y, z], r: lean, vary: 0.12 })
}

function frozen(w: World, b: Builder, flames: Flame[]): void {
  const rand = rng(411)
  const ridge = (x0: number, x1: number, z: number) => {
    w.solid((x0 + x1) / 2, z, x1 - x0, 3.4, 6)
    for (let x = x0 + 0.8; x < x1; x += 1.5) {
      b.rock(COLD_ROCK, 1.75 + rand() * 0.5, { p: [x, 0.7 + rand() * 0.5, z + (rand() - 0.5) * 1.2], s: [1.15, 1, 1] })
      if (rand() < 0.7) b.rock(COLD_ROCK, 1.1 + rand() * 0.5, { p: [x + rand(), 2.3 + rand() * 0.6, z + (rand() - 0.5) * 0.9] })
      if (rand() < 0.75) shard(b, x + (rand() - 0.5), 1.2, z + (rand() - 0.5) * 2, 3 + rand() * 4.6, 0.4 + rand() * 0.5, [(rand() - 0.5) * 0.7, rand() * 3, (rand() - 0.5) * 0.7], rand() < 0.5 ? ICE : DEEP_ICE)
    }
  }
  ridge(-35, 7, 33)
  ridge(15, 35, 33)
  ridge(-35, -15, 13)
  ridge(-7, 35, 13)
  if (w.era === 'frozen') SPOTS.braziers.frozen.forEach(([x, z], i) => brazier(b, w, x, z, i === 0 ? flames : null))
  for (let i = 0; i < 34; i++) {
    const x = (rand() < 0.5 ? -1 : 1) * (9 + rand() * 24)
    const z = -7 + rand() * 60
    if (w.boxes.some((q) => x > q.x0 - 1.5 && x < q.x1 + 1.5 && z > q.z0 - 1.5 && z < q.z1 + 1.5)) continue
    if (kept(w, x, z)) continue
    if (Math.hypot(x - 11, z - 31) < 7 || Math.hypot(x + 11, z - 11) < 7) continue
    const n = 2 + Math.floor(rand() * 4)
    for (let k = 0; k < n; k++) shard(b, x + (rand() - 0.5) * 1.6, -0.2, z + (rand() - 0.5) * 1.6, 1.3 + rand() * 3.4, 0.25 + rand() * 0.4, [(rand() - 0.5) * 0.9, rand() * 3, (rand() - 0.5) * 0.9], k % 2 ? ICE : DEEP_ICE)
    w.rounds.push({ x, z, r: 0.9 })
  }
  for (let i = 0; i < 30; i++) {
    const a = rand() * 6.28
    const d = 47 + rand() * 32
    const y = w.rim(Math.sin(a) * d, Math.cos(a) * d + 4)
    if (y < 0.4) continue
    b.rock(COLD_ROCK, 1.6 + rand() * 3, { p: [Math.sin(a) * d, y - 0.3, Math.cos(a) * d + 4] }, true)
    shard(b, Math.sin(a) * d + 3, y - 1, Math.cos(a) * d, 5 + rand() * 9, 1 + rand() * 1.4, [(rand() - 0.5) * 0.5, 0, (rand() - 0.5) * 0.5], DEEP_ICE)
  }

  for (const s of [-1, 1]) {
    b.box(COLD_STONE, 14, 9, 2.4, { p: [s * 11, 4.5, -12] })
    b.box(COLD_STONE, 14.4, 0.7, 3, { p: [s * 11, 9.2, -12] })
    w.solid(s * 11, -12, 14, 2.4, 9)
    b.box(COLD_STONE, 2, 9, 34, { p: [s * 18, 4.5, -30] })
    w.solid(s * 18, -30, 2, 34, 9)
    for (let k = 0; k < 5; k++) {
      b.box(COLD_STONE, 1.5, 8, 1.3, { p: [s * 16.6, 4, -16 - k * 6.6] })
      b.box(DEEP_ICE, 0.16, 4.4, 2.6, { p: [s * 17, 4.4, -19.3 - k * 6.6] })
      for (const q of [-1.4, 0, 1.4]) b.box(COLD_STONE, 0.32, 4.6, 0.18, { p: [s * 16.95, 4.4, -19.3 - k * 6.6 + q] })
    }
    for (const [z, h] of [[-12, 17], [-45, 21]]) {
      b.lathe(COLD_STONE, [[3.2, 0], [2.9, 1.6], [2.7, 5], [2.65, h * 0.8], [3, h]], { p: [s * 18.6, 0, z], seg: 30 })
      b.lathe(DEEP_ICE, [[3.1, h], [2.2, h + 3], [0.9, h + 8], [0.001, h + 12]], { p: [s * 18.6, 0, z], seg: 8 })
      w.boxes.push({ x0: s * 18.6 - 2.2, x1: s * 18.6 + 2.2, z0: z - 2.2, z1: z + 2.2, h })
      w.rounds.push({ x: s * 18.6, z, r: 3 })
    }
    for (const z of [-20, -28, -36]) {
      column(b, w, s * 9.5, z, 7.6, 0.8, COLD_STONE, false, DEEP_ICE)
      for (let k = 0; k < 5; k++) shard(b, s * 9.5 + Math.sin(k * 1.26) * 0.9, -0.1, z + Math.cos(k * 1.26) * 0.9, 1 + (k % 3) * 0.5, 0.2, [Math.cos(k * 1.26) * 0.4, 0, -Math.sin(k * 1.26) * 0.4])
    }
    flames.push({ x: s * 4.6, y: 1.2, z: -15.6, s: 0.6, blue: true }, { x: s * 6.5, y: 1.2, z: -40, s: 0.6, blue: true })
    brazier(b, w, s * 4.6, -15.6, null)
    brazier(b, w, s * 6.5, -40, null)
    b.banner(0x23456e, 1.8, 5, { p: [s * 5.5, 5.6, -10.7] })
  }
  b.box(COLD_STONE, 8.4, 3.2, 2.6, { p: [0, 7.6, -12] })
  for (let i = 0; i < 17; i++) b.cyl(ICE, 0.12, 0.001, 0.6 + (i * 7 % 5) * 0.28, 6, { p: [-3.8 + i * 0.48, 5.8 - (i * 7 % 5) * 0.14, -11 + (i % 2) * 0.3] })
  b.box(COLD_STONE, 38, 11, 2.4, { p: [0, 5.5, -47] })
  w.solid(0, -47, 38, 2.4, 11)
  for (let k = 0; k < 4; k++) b.box(DEEP_ICE, 10 - k * 1.6, 0.32, 5.4 - k, { p: [0, 0.16 + k * 0.32, -43.4 - k * 0.5] })
  w.solid(0, -44.4, 6, 3, 1.4)
  b.box(ICE, 2, 1.1, 1.6, { p: [0, 1.8, -45] })
  for (let k = -5; k <= 5; k++) shard(b, k * 0.42, 1.2, -45.7, 6.4 - Math.abs(k) * 0.72, 0.32, [-0.05, 0, -k * 0.075], k % 2 ? ICE : DEEP_ICE)
  if (w.era === 'palace') {
    for (const z of [-20, -28, -36]) {
      for (const s of [-1, 1]) {
        b.tube(COLD_STONE, [[s * 17, 8.4, z], [s * 14.6, 10.6, z], [s * 11.5, 10.4, z], [s * 9.5, 8.6, z]], 0.42, { sides: 8 })
        b.tube(COLD_STONE, [[s * 9.5, 8.6, z], [s * 7.6, 12, z], [s * 4, 14.8, z], [0, 15.8, z]], 0.5, { sides: 8, steps: 18 })
        for (let k = 0; k < 7; k++) b.cyl(ICE, 0.13, 0.001, 0.7 + ((k * 5) % 4) * 0.42, 6, { p: [s * (1.2 + k * 1.15), 15.1 - (k * k) * 0.115 - ((k * 5) % 4) * 0.2, z] })
      }
      b.lathe(DEEP_ICE, [[0.05, 12.2], [0.5, 12.6], [0.62, 13.2], [0.2, 14.2], [0.1, 15.6]], { p: [0, 0, z], seg: 8 })
      for (let k = 0; k < 10; k++) shard(b, Math.sin(k * 0.628) * 1.1, 12.1, z + Math.cos(k * 0.628) * 1.1, 1.3, 0.13, [Math.cos(k * 0.628) * 0.5, 0, -Math.sin(k * 0.628) * 0.5])
    }
    b.tube(COLD_STONE, [[0, 15.9, -13], [0, 15.8, -28], [0, 15.9, -46]], 0.42, { sides: 8 })
    for (const s of [-1, 1]) for (let k = 0; k < 9; k++) b.cyl(ICE, 0.16, 0.001, 0.9 + ((k * 7) % 5) * 0.35, 6, { p: [s * 16.7, 8.7 - ((k * 7) % 5) * 0.17, -15 - k * 3.4] })
  } else evergreens(w, rand)
}

function evergreens(w: World, rand: () => number): void {
  const make = (n: number, from: number, to: number, kind: Standee, flat: boolean) => {
    const list: Plant[] = []
    for (let i = 0; i < n * 3 && list.length < n; i++) {
      const a = rand() * 6.28
      const d = from + rand() * (to - from)
      const x = Math.sin(a) * d * 0.94
      const z = Math.cos(a) * d * 1.12 + 4
      if (Math.max(Math.abs(x) - 36.5, z - 58.5, -51 - z) < 0) continue
      list.push({ x, y: w.rim(x, z), z, s: 0.9 + rand() * 0.8, r: rand() * 6.28, tint: new THREE.Color(0xb8c8d0) })
    }
    w.group.add(plantOut(standee(kind, flat), foliage('plants'), list, false))
  }
  make(38, 38, 58, 'fir', false)
  make(34, 38, 58, 'spruce', false)
  make(70, 56, 116, 'fir', true)
  make(60, 56, 116, 'spruce', true)
}

function city(w: World, b: Builder, flames: Flame[]): void {
  const rand = rng(521)
  const tower = (x: number, z: number, ww: number, d: number, h: number, near: boolean) => {
    b.box({ hex: near ? 0x707b92 : 0x525c74, mat: 'facade' }, ww, h, d, { p: [x, h / 2, z], round: 0 })
    if (near) {
      b.box(DARK_PANEL, ww + 0.35, 3.3, d + 0.35, { p: [x, 1.65, z] })
      b.box(CHROME, ww + 0.6, 0.18, d + 0.6, { p: [x, 3.4, z] })
      const tone = [0x37d6ff, 0xff4f9a, 0xffa23c][Math.floor(rand() * 3)]
      b.box(glow(tone), ww + 0.42, 0.07, d + 0.42, { p: [x, 3.24, z], round: 0 })
      for (let i = 0; i < ww / 2.4; i++) for (const s of [-1, 1]) b.box(CHROME, 0.18, h - 3, 0.24, { p: [x - ww / 2 + 1.2 + i * 2.4, h / 2 + 1.6, z + (s * d) / 2] })
      for (let i = 0; i < d / 2.4; i++) for (const s of [-1, 1]) b.box(CHROME, 0.24, h - 3, 0.18, { p: [x + (s * ww) / 2, h / 2 + 1.6, z - d / 2 + 1.2 + i * 2.4] })
      const face = x < 0 ? 1 : -1
      for (const o of [-d * 0.28, d * 0.28]) {
        b.box(DARK_PANEL, 0.5, 2.6, 2.4, { p: [x + face * (ww / 2 + 0.25), 1.3, z + o] })
        b.box({ hex: 0x20303e, mat: 'ice' }, 0.2, 2.1, 1.8, { p: [x + face * (ww / 2 + 0.44), 1.15, z + o] })
        b.box(glow(tone), 0.1, 0.06, 2, { p: [x + face * (ww / 2 + 0.55), 2.42, z + o] })
      }
      if (rand() < 0.8) sign(b, x + face * (ww / 2 + 0.9), 5.6 + rand() * 3, z + (rand() - 0.5) * d * 0.5, tone, rand)
      w.solid(x, z, ww + 0.4, d + 0.4, h)
    }
    b.box(DARK_PANEL, ww * 0.6, 1.6, d * 0.6, { p: [x, h + 0.8, z] })
    b.cyl(CHROME, 0.05, 0.12, 6, 6, { p: [x + ww * 0.2, h + 4.4, z] })
    b.ball(glow(0xff3030), 0.13, { p: [x + ww * 0.2, h + 7.5, z] }, 8)
  }
  for (const s of [-1, 1]) {
    tower(s * 16, 46, 16, 18, 20 + rand() * 10, true)
    tower(s * 16, 18, 16, 14, 24 + rand() * 10, true)
    tower(s * 14, -4, 12, 9, 16, true)
    for (const z of [50, 42, 22, 14, -4]) {
      b.cyl(DARK_PANEL, 0.07, 0.12, 5, 10, { p: [s * 7, 2.5, z] })
      b.tube(DARK_PANEL, [[s * 7, 5, z], [s * 6.6, 5.3, z], [s * 5.6, 5.35, z]], 0.06)
      b.box(glow(0x9fe8ff), 1, 0.06, 0.26, { p: [s * 5.6, 5.28, z] })
      w.rounds.push({ x: s * 7, z, r: 0.2 })
    }
    b.box(CHROME, 0.3, 0.24, 58, { p: [s * 7.6, 0.12, 25] })
    b.box(glow(0x37d6ff), 0.07, 0.04, 56, { p: [s * 6.4, 0.03, 25], round: 0 })
    b.box(PANEL, 13.6, 10, 2, { p: [s * 11.2, 5, -12] })
    b.box(CHROME, 14, 0.4, 2.5, { p: [s * 11.2, 10.1, -12] })
    for (let k = 0; k < 5; k++) b.box(glow(k % 2 ? 0xff4f9a : 0x37d6ff), 0.08, 6.4, 0.08, { p: [s * (6 + k * 2.5), 5, -10.94] })
    w.solid(s * 11.2, -12, 13.6, 2, 10)
    b.box(PANEL, 2, 10, 34, { p: [s * 18, 5, -30] })
    w.solid(s * 18, -30, 2, 34, 10)
    for (let k = 0; k < 6; k++) {
      b.box(DARK_PANEL, 0.7, 9, 1.2, { p: [s * 16.8, 4.5, -16 - k * 5.4] })
      b.box(glow(0x37d6ff), 0.06, 7, 0.08, { p: [s * 16.42, 4.6, -16 - k * 5.4] })
      b.box({ hex: 0x26384a, mat: 'ice' }, 0.14, 4.6, 3.2, { p: [s * 16.95, 4.8, -18.7 - k * 5.4] })
    }
    for (const z of [-21, -34]) {
      b.cyl(DARK_PANEL, 1, 1.3, 1, 8, { p: [s * 9, 0.5, z] })
      b.cyl(CHROME, 0.62, 0.62, 8, 20, { p: [s * 9, 4.9, z] })
      for (let k = 0; k < 5; k++) b.torus(glow(k % 2 ? 0x37d6ff : 0xff4f9a), 0.68, 0.045, { p: [s * 9, 1.8 + k * 1.5, z], r: [Math.PI / 2, 0, 0] })
      w.rounds.push({ x: s * 9, z, r: 1.25 })
      w.boxes.push({ x0: s * 9 - 0.6, x1: s * 9 + 0.6, z0: z - 0.6, z1: z + 0.6, h: 9 })
    }
  }
  b.box(PANEL, 9, 4.4, 2.4, { p: [0, 7.9, -12] })
  b.torus(CHROME, 1.5, 0.16, { p: [0, 7.9, -10.7], seg: 44 })
  for (let k = 0; k < 12; k++) b.box(glow(0xff4f9a), 0.08, 0.3, 0.06, { p: [Math.sin(k * 0.5236) * 1.2, 7.9 + Math.cos(k * 0.5236) * 1.2, -10.7], r: [0, 0, -k * 0.5236] })
  b.box(PANEL, 38, 12, 2.4, { p: [0, 6, -47] })
  w.solid(0, -47, 38, 2.4, 12)
  b.lathe(CHROME, [[7.5, 12], [6, 18], [4.4, 34], [3.4, 56], [4.6, 60], [2.6, 64], [0.4, 90]], { p: [0, 0, -56], seg: 32 })
  for (let k = 0; k < 9; k++) b.torus(glow(k % 3 ? 0x37d6ff : 0xff4f9a), 6.2 - k * 0.31, 0.12, { p: [0, 17 + k * 4.4, -56], r: [Math.PI / 2, 0, 0], seg: 50 })
  for (let i = 0; i < 74; i++) {
    const a = rand() * 6.28
    const d = 58 + rand() * 80
    const x = Math.sin(a) * d
    const z = Math.cos(a) * d + 4
    if (Math.hypot(x, z + 56) < 18) continue
    tower(x, z, 8 + rand() * 9, 8 + rand() * 9, 22 + rand() * 60, false)
  }
  if (w.era === 'city') for (const [x, z, r, hex, lit] of [[-5, 34, 0.3, 0x3a3230, false], [5.2, 25.5, 2.9, 0x2f8f9c, true], [-4.7, 6, 1.2, 0x352c2a, false], [-5.2, 48, 0.04, 0x9c2f3c, true], [5.3, 12.4, 3.2, 0xd8dade, true]] as const) {
    b.model('car', { p: [x, 0, z], r: [0, r, 0], s: [1.06, 1.06, 1.06], vary: 0 }, hex)
    const at = (u: number, y: number, v: number): Vec => [x + u * Math.cos(r) + v * Math.sin(r), y, z - u * Math.sin(r) + v * Math.cos(r)]
    if (lit) for (const e of [-1, 1]) {
      b.box(glow(0xff2a2a), 0.76, 0.035, 0.03, { p: at(e * 0.45, 0.848, -2.29), r: [0, r, 0], round: 0 })
      b.box(glow(0xdff2ff), 0.36, 0.032, 0.05, { p: at(e * 0.63, 0.7, 2.13), r: [0, r, 0], round: 0 })
    }
    for (const v of [-1.3, 1.3]) w.rounds.push({ x: x + v * Math.sin(r), z: z + v * Math.cos(r), r: 1.15 })
  }
  flames.push({ x: -4.6, y: 0.95, z: 35.2, s: 0.85 }, { x: -3.5, y: 0.95, z: 6.4, s: 0.75 })
  for (const s of [-1, 1]) {
    for (const z of [38.5, 29, 23.5, 9.5]) {
      b.cyl(DARK_PANEL, 0.36, 0.42, 1.15, 16, { p: [s * 6.6, 0.58, z] }).torus(CHROME, 0.38, 0.03, { p: [s * 6.6, 1.12, z], r: [Math.PI / 2, 0, 0] })
      w.rounds.push({ x: s * 6.6, z, r: 0.45 })
    }
    for (let k = 0; k < 9; k++) b.rock({ hex: 0x6c7488, mat: 'rock' }, 0.14 + rand() * 0.3, { p: [s * (5.2 + rand() * 2), 0.05, 2 + rand() * 50] })
  }
}

function sign(b: Builder, x: number, y: number, z: number, tone: number, rand: () => number): void {
  b.box(DARK_PANEL, 0.18, 3.2, 1.1, { p: [x, y, z] })
  b.box(glow(tone), 0.22, 3.3, 0.05, { p: [x, y, z - 0.58] })
  b.box(glow(tone), 0.22, 3.3, 0.05, { p: [x, y, z + 0.58] })
  for (let k = 0; k < 4; k++) {
    const v = y + 1.1 - k * 0.74
    if (rand() < 0.5) b.torus(glow(tone), 0.2, 0.035, { p: [x, v, z], r: [0, Math.PI / 2, 0], seg: 18 })
    else for (const o of [-0.14, 0.02, 0.18]) b.box(glow(tone), 0.24, 0.05, 0.3 + rand() * 0.3, { p: [x, v + o, z] })
  }
}

function field(w: World, b: Builder, flames: Flame[], smokes: Flame[]): void {
  const rand = rng(631)
  const clear = (x: number, z: number, r: number) => kept(w, x, z, -1.6) ? false : Math.abs(x) < 4 + r * 0.4 && z > 20 ? false : !w.rounds.some((q) => Math.hypot(q.x - x, q.z - z) < q.r + r + 2)
  for (const [x, z, h] of [[-13, 38, 5], [12, 30, 3], [-20, 14, 6.4], [19, 6, 2.6], [9, -14, 5]]) column(b, w, x, z, h, 0.8, SAND, h < 6, LAPIS)
  b.model('sphinx', { p: [-27, -1, 13], r: [0.16, 1.05, 0.34], s: [1.5, 1.5, 1.5] })
  w.rounds.push({ x: -27, z: 13, r: 3.6 })
  const lean: Vec = [-0.3, -0.75, 0.12]
  const face = new THREE.Vector3(0, 0, 0.47).applyEuler(new THREE.Euler(...lean))
  b.box(SAND, 7.9, 4.1, 0.9, { p: [25, 1.35, -25], r: lean }).panel('relief', 7.7, 3.85, { p: [25 + face.x, 1.35 + face.y, -25 + face.z], r: lean })
  w.rounds.push({ x: 25, z: -25, r: 3.2 })
  for (const [x, z] of [[14, 42], [-16, 26], [22, 18], [-10, -6], [16, -22], [-22, -20]]) {
    for (let k = 0; k < 5; k++) shard(b, x + (rand() - 0.5) * 2.6, -0.3, z + (rand() - 0.5) * 2.6, 2.4 + rand() * 4.4, 0.4 + rand() * 0.5, [(rand() - 0.5) * 0.9, rand() * 3, (rand() - 0.5) * 0.9], k % 2 ? ICE : DEEP_ICE)
    w.rounds.push({ x, z, r: 1.7 })
  }
  for (const [x, z, r, len] of [[-26, 36, 0.5, 18], [27, -6, -0.6, 20], [-14, -30, 1.2, 14]]) {
    b.box({ hex: 0x26282f, mat: 'facade' }, 6, len, 6, { p: [x, len * 0.26, z], r: [0.4, r, 1.05], round: 0 })
    w.rounds.push({ x, z, r: 5.5 })
    flames.push({ x: x + 3, y: 1.4, z: z + 2, s: 1.3 })
  }
  for (const [x, z, ry] of [[6, 16, 0.4], [-8, 22, 2.1], [18, 34, 1.2], [-24, 2, 3], [5, -26, 5.1]]) {
    const at = (u: number, y: number, v: number): Vec => [x + u * Math.cos(ry) + v * Math.sin(ry), y, z - u * Math.sin(ry) + v * Math.cos(ry)]
    for (const v of [-0.9, 0.9]) {
      b.box(WOOD, 4, 0.32, 0.34, { p: at(0, 0.75, v), r: [0, ry, 0] })
      for (const u of [-1.4, 1.4]) {
        b.torus(WOOD, 0.62, 0.09, { p: at(u, 0.66, v * 1.3), r: [0, ry, 0] })
        for (let k = 0; k < 4; k++) b.box(WOOD, 1.2, 0.08, 0.06, { p: at(u, 0.66, v * 1.3), r: [0, ry, (k * Math.PI) / 4] })
        b.ball(IRON, 0.13, { p: at(u, 0.66, v * 1.38) }, 10)
      }
      b.box(WOOD, 0.26, 2.8, 0.26, { p: at(0.3, 2, v * 0.8), r: [0, ry, 0.25] })
    }
    b.tube(WOOD, [at(1.6, 1.1, 0), at(0, 2.6, 0), at(-2.2, 4.6, 0)], 0.15, { taper: 0.7 })
    w.rounds.push({ x, z, r: 1.9 })
  }
  for (let i = 0; i < 26; i++) {
    const x = (rand() - 0.5) * 62
    const z = -44 + rand() * 94
    if (!clear(x, z, 1)) continue
    const lean = (rand() - 0.5) * 0.5
    b.cyl(WOOD, 0.05, 0.07, 4.4, 7, { p: [x, 2.1, z], r: [lean, 0, lean] })
    b.box(WOOD, 1.3, 0.07, 0.07, { p: [x + lean * -2, 4.1, z + lean * 2], r: [0, 0, lean] })
    b.banner([0xa3202e, 0x1f4f73, 0xd0a040, 0x23456e][i % 4], 1.15, 2.1, { p: [x + lean * -1.6, 3, z + lean * 1.6 + 0.05], r: [0, 0, lean] })
    w.rounds.push({ x, z, r: 0.2 })
  }
  for (let i = 0; i < 46; i++) {
    const x = (rand() - 0.5) * 64
    const z = -44 + rand() * 96
    b.box(i % 3 ? WOOD : IRON, 0.05, 0.05, 1.1 + rand(), { p: [x, 0.07 + rand() * 0.3, z], r: [rand() * 0.6, rand() * 6, 0] })
    if (i % 2) b.rock({ hex: 0x7a6a62, mat: 'rock' }, 0.25 + rand() * 0.7, { p: [x + 1, 0.05, z + 1] })
    if (i % 5 === 0) {
      b.lathe({ hex: i % 2 ? 0x8e2a35 : 0x1f4f73, mat: 'leather' }, [[0.001, 0.12], [0.2, 0.1], [0.42, 0]], { p: [x, 0.25, z], r: [0.5, 0, 0.4], seg: 24 })
      b.ball(IRON, 0.09, { p: [x, 0.38, z] }, 10)
    }
  }
  for (const [x, z, s] of [[-7, 40, 0.7], [9, 22, 0.9], [-12, 8, 1], [13, -6, 0.8], [-6, -18, 1.1], [20, -34, 1.2], [-28, -30, 1.4]]) {
    for (let k = 0; k < 7; k++) b.tube({ hex: 0x2c211b, mat: 'bark' }, [[x + Math.sin(k * 0.9) * 0.7 * s, 0, z + Math.cos(k * 0.9) * 0.7 * s], [x, 0.5 * s, z], [x - Math.sin(k * 0.9) * 0.2, 0.7 * s, z - Math.cos(k * 0.9) * 0.2]], 0.09 * s, { taper: 0.6 })
    flames.push({ x, y: 0.12, z, s })
    w.rounds.push({ x, z, r: 0.75 * s })
  }
  for (const [x, z, ry] of [[-10, 30, 0.8], [16, 24, 3.9], [-18, 8, 1.9], [11, 3, 5.4], [-9, -12, 2.6]]) {
    if (kept(w, x, z) || w.rounds.some((q) => Math.hypot(q.x - x, q.z - z) < q.r + 1.4)) continue
    b.model('cannon', { p: [x, 0, z], r: [0, ry, 0], s: [1.35, 1.35, 1.35] })
    w.rounds.push({ x, z, r: 1.15 })
  }
  for (let i = 0; i < 9; i++) {
    const x = (rand() < 0.5 ? -1 : 1) * (7 + rand() * 25)
    const z = -40 + rand() * 88
    if (kept(w, x, z) || w.rounds.some((q) => Math.hypot(q.x - x, q.z - z) < q.r + 1.6)) continue
    if (i % 3) b.model('stump', { p: [x, 0.06, z], r: [0, rand() * 6, 0], s: [1.1, 1.3, 1.1] }, 0x8a7a70)
    else b.model('log', { p: [x, 0.2, z], r: [0, rand() * 6, 0] }, 0x7a6a60)
    if (i % 2) b.model('barrel', { p: [x + 1.6, 0.36, z + 1.2], r: [Math.PI / 2, rand() * 6, 0], s: [1.1, 1.1, 1.1] }, 0x9a8a80)
  }
  for (let i = 0; i < 12; i++) smokes.push({ x: (rand() < 0.5 ? -1 : 1) * (40 + rand() * 40), y: 5, z: -60 + rand() * 110, s: 5 + rand() * 4 })
}

export function buildRealm(w: World): { flames: Flame[]; smokes: Flame[] } {
  const b = new Builder(91)
  b.grounded = true
  const flames: Flame[] = []
  const smokes: Flame[] = []
  if (w.era === 'ancient' || w.era === 'temple') ancient(w, b, flames)
  else if (w.era === 'frozen' || w.era === 'palace') frozen(w, b, flames)
  else if (w.era === 'city' || w.era === 'spire') city(w, b, flames)
  else field(w, b, flames, smokes)
  const built = b.group(surface)
  w.group.add(built)
  if (w.era === 'city' || w.era === 'spire') for (const [mat, windows, strength] of [['glow', false, 1.5], ['facade', true, 1.1]] as const) {
    const m = built.children.find((c) => (c as THREE.Mesh).material === surface(mat)) as THREE.Mesh | undefined
    if (m) w.group.add(wetReflection(m.geometry, windows, w.era === 'spire' ? strength * 1.3 : strength))
  }
  return { flames, smokes }
}
