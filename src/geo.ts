import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { shape, type Prop } from './assets'
import type { Surface } from './materials'

export type Vec = [number, number, number]
export type Paint = number | { hex: number; mat: Surface }

export interface PartOptions {
  p?: Vec
  r?: Vec
  s?: Vec
  noise?: number
  vary?: number
  round?: number
  shape?: (v: THREE.Vector3) => void
  blend?: { to: number; from: number; until: number }
}

export function rng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const matrix = new THREE.Matrix4()
const euler = new THREE.Euler()
const quat = new THREE.Quaternion()
const pos = new THREE.Vector3()
const unit = new THREE.Vector3(1, 1, 1)
const v = new THREE.Vector3()
const color = new THREE.Color()

function smoothNormals(g: THREE.BufferGeometry): void {
  g.computeVertexNormals()
  const p = g.getAttribute('position')
  const n = g.getAttribute('normal') as THREE.BufferAttribute
  const sums = new Map<string, THREE.Vector3>()
  const keys: string[] = []
  for (let i = 0; i < p.count; i++) {
    const k = `${Math.round(p.getX(i) * 500)},${Math.round(p.getY(i) * 500)},${Math.round(p.getZ(i) * 500)}`
    keys.push(k)
    const s = sums.get(k) ?? new THREE.Vector3()
    s.add(v.fromBufferAttribute(n, i))
    sums.set(k, s)
  }
  sums.forEach((s) => s.normalize())
  keys.forEach((k, i) => {
    const s = sums.get(k)!
    n.setXYZ(i, s.x, s.y, s.z)
  })
}

export class Builder {
  bone = 0
  bind: THREE.Matrix4 | null = null
  grounded = false
  private parts = new Map<Surface, THREE.BufferGeometry[]>()
  private rand: () => number

  constructor(seed = 1) {
    this.rand = rng(seed)
  }

  add(source: THREE.BufferGeometry, paint: Paint, o: PartOptions = {}, wrap = false): this {
    const hex = typeof paint === 'number' ? paint : paint.hex
    const mat = typeof paint === 'number' ? 'plain' : paint.mat
    const mapped = !!source.userData.mapped
    const g = source.index ? source.toNonIndexed() : source.clone()
    if (!mapped) source.dispose()
    if (o.s) g.scale(...o.s)
    const p = g.getAttribute('position') as THREE.BufferAttribute
    if (o.noise) {
      const amount = o.noise
      const seed = this.rand() * 40
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i)
        const f = 2.2 / Math.max(0.3, amount * 2.4)
        const a = Math.sin(v.x * f + seed) + Math.sin(v.y * f * 1.3 + seed * 2.1) + Math.sin(v.z * f * 1.1 + seed * 0.7)
        const b = Math.sin(v.x * f * 2.7 + v.y * f * 2.1 + seed) + Math.sin(v.z * f * 2.9 - v.x * f * 1.7 + seed)
        p.setXYZ(i, v.x + (a * 0.2 + b * 0.16) * amount * Math.sign(v.x || 1), v.y + (b * 0.2) * amount, v.z + (a * 0.16 - b * 0.18) * amount * Math.sign(v.z || 1))
      }
    }
    if (o.shape) {
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i)
        o.shape(v)
        p.setXYZ(i, v.x, v.y, v.z)
      }
    }
    if (o.noise || o.shape) smoothNormals(g)
    if (!mapped) this.project(g, mat, wrap)
    if (mat === 'banner') {
      g.computeBoundingBox()
      const { min, max } = g.boundingBox!
      const hang = new Float32Array(p.count)
      for (let i = 0; i < p.count; i++) hang[i] = (max.y - p.getY(i)) / (max.y - min.y)
      g.setAttribute('hang', new THREE.BufferAttribute(hang, 1))
    }
    if (this.bind) this.skin(g, o)
    matrix.compose(pos.set(...(o.p ?? [0, 0, 0])), quat.setFromEuler(euler.set(...(o.r ?? [0, 0, 0]))), unit)
    g.applyMatrix4(matrix)
    if (this.bind) g.applyMatrix4(this.bind)

    const colors = new Float32Array(p.count * 3)
    const shade = 1 + (this.rand() - 0.5) * 2 * (o.vary ?? 0.05)
    color.setHex(hex).multiplyScalar(shade)
    for (let i = 0; i < p.count; i++) {
      const ground = this.grounded && !mapped ? 0.55 + 0.45 * Math.min(1, Math.max(0, p.getY(i) / 0.9)) : 1
      colors[i * 3] = color.r * ground
      colors[i * 3 + 1] = color.g * ground
      colors[i * 3 + 2] = color.b * ground
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    const list = this.parts.get(mat) ?? []
    list.push(g)
    this.parts.set(mat, list)
    return this
  }

  private skin(g: THREE.BufferGeometry, o: PartOptions): void {
    const p = g.getAttribute('position')
    const index = new Uint16Array(p.count * 4)
    const weight = new Float32Array(p.count * 4)
    for (let i = 0; i < p.count; i++) {
      let w = 0
      if (o.blend) {
        w = clamp((p.getY(i) - o.blend.from) / (o.blend.until - o.blend.from), 0, 1)
        w = w * w * (3 - 2 * w)
        index[i * 4 + 1] = o.blend.to
      }
      index[i * 4] = this.bone
      weight[i * 4] = 1 - w
      weight[i * 4 + 1] = w
    }
    g.setAttribute('skinIndex', new THREE.BufferAttribute(index, 4))
    g.setAttribute('skinWeight', new THREE.BufferAttribute(weight, 4))
  }

  private project(g: THREE.BufferGeometry, mat: Surface, wrap: boolean): void {
    const p = g.getAttribute('position')
    const uv = new Float32Array(p.count * 2)
    g.computeBoundingBox()
    const size = g.boundingBox!.getSize(new THREE.Vector3())
    const grain = mat === 'wood' ? (size.x >= size.y && size.x >= size.z ? 0 : size.y >= size.z ? 1 : 2) : -1
    const ou = grain >= 0 ? this.rand() : 0
    const ov = grain >= 0 ? this.rand() * 3 : 0
    const a = new THREE.Vector3()
    const b = new THREE.Vector3()
    const c = new THREE.Vector3()
    const n = new THREE.Vector3()
    for (let i = 0; i < p.count; i += 3) {
      a.fromBufferAttribute(p, i)
      b.fromBufferAttribute(p, i + 1)
      c.fromBufferAttribute(p, i + 2)
      n.copy(b).sub(a).cross(v.copy(c).sub(a)).normalize()
      const ax = Math.abs(n.x)
      const ay = Math.abs(n.y)
      const az = Math.abs(n.z)
      const tri = [a, b, c]
      if (wrap && ay < 0.75) {
        const r = Math.max(size.x, size.z) / 2
        const th = tri.map((q) => Math.atan2(q.x, q.z))
        const ref = th.reduce((m, t) => (Math.abs(t) > Math.abs(m) ? t : m), 0)
        tri.forEach((q, k) => {
          let t = th[k]
          if (ref - t > Math.PI) t += Math.PI * 2
          if (t - ref > Math.PI) t -= Math.PI * 2
          uv[(i + k) * 2] = t * r
          uv[(i + k) * 2 + 1] = q.y
        })
        continue
      }
      tri.forEach((q, k) => {
        let s: number
        let t: number
        if (ax > ay && ax > az) {
          s = q.z
          t = q.y
          if (grain === 1) [s, t] = [q.y, q.z]
        } else if (ay > az) {
          s = q.x
          t = q.z
          if (grain === 2) [s, t] = [q.z, q.x]
        } else {
          s = q.x
          t = q.y
          if (grain === 1) [s, t] = [q.y, q.x]
        }
        uv[(i + k) * 2] = s + ou
        uv[(i + k) * 2 + 1] = t + ov
      })
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  }

  box(paint: Paint, w: number, h: number, d: number, o: PartOptions = {}): this {
    const min = Math.min(w, h, d)
    if (o.noise) return this.add(new THREE.BoxGeometry(w, h, d, 3, 3, 3), paint, o)
    const r = o.round ?? (typeof paint !== 'number' && paint.mat === 'glow' ? 0 : min > 0.2 ? Math.min(0.07, min * 0.14) : 0)
    return this.add(r ? (new RoundedBoxGeometry(w, h, d, 1, r) as THREE.BufferGeometry) : new THREE.BoxGeometry(w, h, d), paint, o)
  }

  cyl(paint: Paint, top: number, bottom: number, h: number, sides: number, o: PartOptions = {}): this {
    return this.add(new THREE.CylinderGeometry(top, bottom, h, sides), paint, o, Math.max(top, bottom) > 0.05)
  }

  ball(paint: Paint, r: number, o: PartOptions = {}, detail = 14): this {
    return this.add(new THREE.SphereGeometry(r, detail, Math.ceil(detail * 0.7)), paint, o)
  }

  lathe(paint: Paint, points: [number, number][], o: PartOptions & { seg?: number; fine?: number; arc?: [number, number] } = {}): this {
    const curve = new THREE.SplineCurve(points.map(([x, y]) => new THREE.Vector2(x, y)))
    const pts = o.fine === 0 ? points.map(([x, y]) => new THREE.Vector2(x, y)) : curve.getPoints(o.fine ?? points.length * 3)
    pts.forEach((q) => (q.x = Math.max(0.0005, q.x)))
    pts.sort((p, q) => (o.fine === 0 ? 0 : p.y - q.y))
    const [start, len] = o.arc ?? [Math.PI, Math.PI * 2]
    return this.add(new THREE.LatheGeometry(pts, o.seg ?? 18, start, len), paint, o, true)
  }

  tube(paint: Paint, points: Vec[], radius: number, o: PartOptions & { taper?: number; sides?: number; steps?: number } = {}): this {
    const curve = new THREE.CatmullRomCurve3(points.map((q) => new THREE.Vector3(...q)))
    const steps = o.steps ?? points.length * 4
    const sides = o.sides ?? 7
    const g = new THREE.TubeGeometry(curve, steps, radius, sides)
    if (o.taper !== undefined) {
      const p = g.getAttribute('position') as THREE.BufferAttribute
      for (let i = 0; i <= steps; i++) {
        const c = curve.getPointAt(i / steps)
        const k = 1 + (o.taper - 1) * (i / steps)
        for (let j = 0; j <= sides; j++) {
          const q = i * (sides + 1) + j
          p.setXYZ(q, c.x + (p.getX(q) - c.x) * k, c.y + (p.getY(q) - c.y) * k, c.z + (p.getZ(q) - c.z) * k)
        }
      }
    }
    return this.add(g, paint, o)
  }

  torus(paint: Paint, r: number, t: number, o: PartOptions & { arc?: number; seg?: number } = {}): this {
    return this.add(new THREE.TorusGeometry(r, t, 7, o.seg ?? 26, o.arc ?? Math.PI * 2), paint, o)
  }

  rock(paint: Paint, radius: number, o: PartOptions = {}, far = false): this {
    const k = Math.floor(this.rand() * 6)
    const [x, y, z] = o.s ?? [1, 1, 1]
    const turn: Vec = o.r ?? [(this.rand() - 0.5) * 0.7, this.rand() * 6.28, (this.rand() - 0.5) * 0.7]
    return this.add(shape(`${far ? 'far' : 'rock'}${k}`), { hex: typeof paint === 'number' ? paint : paint.hex, mat: 'rocks' }, { vary: 0.12, ...o, r: turn, s: [x * radius, y * radius, z * radius] })
  }

  model(name: Prop, o: PartOptions = {}, hex = 0xffffff, part: string = name): this {
    return this.add(shape(part), { hex, mat: name }, { vary: 0.06, ...o })
  }

  panel(name: Prop, w: number, h: number, o: PartOptions = {}, flip = false): this {
    const g = new THREE.PlaneGeometry(w, h)
    g.userData.mapped = true
    const uv = g.getAttribute('uv')
    if (flip) for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i))
    return this.add(g, { hex: 0xffffff, mat: name }, { vary: 0.04, ...o })
  }

  prism(paint: Paint, w: number, h: number, d: number, o: PartOptions = {}): this {
    const shape = new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(0, h)])
    const g = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false })
    g.translate(0, 0, -d / 2)
    return this.add(g, paint, o)
  }

  banner(hex: number, w: number, h: number, o: PartOptions = {}): this {
    const g = new THREE.PlaneGeometry(w, h, 8, 14)
    const p = g.getAttribute('position') as THREE.BufferAttribute
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i)
      const y = p.getY(i)
      if (y < -h * 0.499) p.setY(i, y + (Math.abs(x) / w) * h * 0.16)
      p.setZ(i, Math.sin((x / w) * 14) * 0.035)
    }
    g.computeVertexNormals()
    return this.add(g, { hex, mat: 'banner' }, o)
  }

  build(): Map<Surface, THREE.BufferGeometry> {
    const out = new Map<Surface, THREE.BufferGeometry>()
    for (const [mat, list] of this.parts) {
      out.set(mat, mergeGeometries(list))
      list.forEach((g) => g.dispose())
    }
    this.parts.clear()
    return out
  }

  group(material: (s: Surface) => THREE.Material, shadows = true): THREE.Group {
    const group = new THREE.Group()
    for (const [mat, g] of this.build()) {
      const m = new THREE.Mesh(g, material(mat))
      m.castShadow = shadows && mat !== 'glow'
      m.receiveShadow = mat !== 'glow'
      group.add(m)
    }
    return group
  }
}

export function clamp(x: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, x))
}

export function damp(a: number, b: number, rate: number, dt: number): number {
  return a + (b - a) * (1 - Math.exp(-rate * dt))
}

export function angleDelta(from: number, to: number): number {
  let d = (to - from) % (Math.PI * 2)
  if (d > Math.PI) d -= Math.PI * 2
  if (d < -Math.PI) d += Math.PI * 2
  return d
}

export function turnToward(from: number, to: number, maxStep: number): number {
  return from + clamp(angleDelta(from, to), -maxStep, maxStep)
}
