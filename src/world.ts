import * as THREE from 'three'
import { Builder, clamp, rng, type Paint } from './geo'
import { grassField, leafMaterial, leafCrown, mist } from './nature'
import { AIR, mapsOf, surface } from './materials'
import type { Ground } from './audio'
import type { Castle } from './save'

export type Era = 'past' | 'future' | 'final'

export interface Box { x0: number; x1: number; z0: number; z1: number; h: number }
interface Round { x: number; z: number; r: number }

interface Mood {
  top: number
  horizon: number
  sunColor: number
  sun: [number, number, number]
  sunPower: number
  ground: number
  ambient: number
  fog: number
  fogColor: number
  grass: number
  path: number
  exposure: number
  mist: number
  stars: number
}

const MOODS: Record<Era, Mood> = {
  past: {
    top: 0x3a6ea8, horizon: 0xffcf96, sunColor: 0xffc98a, sun: [-26, 17, -34], sunPower: 4.6,
    ground: 0x6b6238, ambient: 0.85, fog: 0.0078, fogColor: 0xc4a27c, grass: 0x9fb84e, path: 0xc2a27a,
    exposure: 1.0, mist: 0xffe2b8, stars: 0,
  },
  future: {
    top: 0x101c38, horizon: 0x6d7ba0, sunColor: 0xa9c0ff, sun: [24, 22, -30], sunPower: 3.4,
    ground: 0x4a5264, ambient: 1.9, fog: 0.018, fogColor: 0x5d6a8a, grass: 0x8b9a92, path: 0x9a97a0,
    exposure: 1.4, mist: 0x9fb2e0, stars: 1,
  },
  final: {
    top: 0x33264a, horizon: 0xd98a62, sunColor: 0xffb684, sun: [-20, 13, -30], sunPower: 4.4,
    ground: 0x4a3038, ambient: 1.35, fog: 0.006, fogColor: 0x8a5a58, grass: 0x6b5a56, path: 0x8e7a70,
    exposure: 1.05, mist: 0xff8a50, stars: 0.6,
  },
}

const STONE: Paint = { hex: 0xd2c8b6, mat: 'stone' }
const DARK_STONE: Paint = { hex: 0x8d8d9e, mat: 'stone' }
const ROCK: Paint = { hex: 0xbdb5a6, mat: 'rock' }
const DARK_ROCK: Paint = { hex: 0x85869a, mat: 'rock' }
const TIMBER: Paint = { hex: 0x8a6240, mat: 'wood' }
const PLASTER: Paint = { hex: 0xf0e2c4, mat: 'plaster' }
const THATCH: Paint = { hex: 0xd9a95c, mat: 'thatch' }
const IRON: Paint = { hex: 0x6a6a72, mat: 'steel' }
const GOLD: Paint = { hex: 0xe9ae4c, mat: 'brass' }
const MARBLE: Paint = { hex: 0xb8a294, mat: 'marble' }
const FLAG: Paint = { hex: 0xa3202e, mat: 'cloth' }
const lamp = (hex: number): Paint => ({ hex, mat: 'glow' })

export class Portal {
  readonly group = new THREE.Group()
  readonly uniforms = { time: { value: 0 }, open: { value: 0 }, color: { value: new THREE.Color(0x7ff0e0) } }
  readonly light = new THREE.PointLight(0x7ff0e0, 0, 16, 1.6)
  target = 0

  constructor(x: number, z: number, ry = 0) {
    const b = new Builder(11)
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2
      b.box(i % 3 === 0 ? GOLD : DARK_STONE, 0.55, 0.78, 0.6, { p: [Math.sin(a) * 2.2, 2.35 + Math.cos(a) * 2.2, 0], r: [0, 0, -a + Math.PI / 2], vary: 0.1 })
    }
    b.box(DARK_STONE, 3.8, 0.34, 2.4, { p: [0, 0.06, 0] })
    b.torus(GOLD, 2.55, 0.05, { p: [0, 2.35, 0.24], seg: 64 }).torus(GOLD, 2.55, 0.05, { p: [0, 2.35, -0.24], seg: 64 })
    for (let i = 0; i < 12; i++) {
      const a = ((i + 0.5) / 12) * Math.PI * 2
      b.box(lamp(0x6ff5e0), 0.07, 0.3, 0.64, { p: [Math.sin(a) * 2.2, 2.35 + Math.cos(a) * 2.2, 0], r: [0, 0, -a + 0.5] })
    }
    const swirl = new THREE.Mesh(
      new THREE.CircleGeometry(2.05, 48),
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader: 'varying vec2 p; void main(){ p = position.xy / 2.05; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `varying vec2 p; uniform float time, open; uniform vec3 color;
          void main(){ float r = length(p); float a = atan(p.y, p.x);
          float s = sin(a * 5.0 + r * 11.0 - time * 3.2) * 0.5 + 0.5;
          float t = sin(a * 3.0 - r * 17.0 + time * 2.1) * 0.5 + 0.5;
          float edge = smoothstep(1.0, 0.75, r);
          float body = mix(0.35, 1.15, s * t) + pow(r, 5.0) * 0.8;
          float gate = smoothstep(open, open - 0.25, r) * step(0.01, open);
          gl_FragColor = vec4(color * body * 1.9 + vec3(smoothstep(0.5, 0.0, r)) * 1.2, gate * edge * 0.95); }`,
        transparent: true, depthWrite: false, side: THREE.DoubleSide,
      }),
    )
    swirl.position.y = 2.35
    this.group.add(b.group(surface), swirl, this.light)
    this.light.position.y = 2.4
    this.group.position.set(x, 0, z)
    this.group.rotation.y = ry
  }

  update(dt: number): void {
    this.uniforms.time.value += dt
    this.uniforms.open.value += clamp(this.target - this.uniforms.open.value, -dt * 1.2, dt * 0.9)
    this.light.intensity = this.uniforms.open.value * (34 + Math.sin(this.uniforms.time.value * 5) * 5)
  }
}

export class World {
  readonly group = new THREE.Group()
  readonly sunDir = new THREE.Vector3()
  readonly mood: Mood
  boxes: Box[] = []
  rounds: Round[] = []
  portal: Portal | null = null
  arena = false
  readonly skyDome: THREE.Mesh
  private focus = { value: new THREE.Vector3() }
  private mists: THREE.Object3D[] = []
  private castles: Partial<Record<Castle, { group: THREE.Group; boxes: Box[]; rounds: Round[] }>> = {}
  private castle: Castle | null = null
  private falling = 0
  private skyTime = { value: 0 }
  private skyMix = { cloud: { value: 0.3 }, sunlit: { value: 1 }, flash: { value: 0 } }
  private gears: { mesh: THREE.Object3D; speed: number }[] = []
  private floaters: THREE.Object3D[] = []

  constructor(readonly era: Era, castle: Castle, tufts: number) {
    this.mood = MOODS[era]
    this.sunDir.set(...this.mood.sun).normalize()
    this.skyDome = this.sky()
    this.mountains()
    if (era === 'final') this.buildArena()
    else {
      this.ground()
      this.village(era, castle)
      for (const c of era === 'past' ? (['stood', 'fallen'] as const) : [castle]) this.buildCastle(c)
      this.setCastle(castle)
      if (tufts) this.group.add(grassField(tufts, this.grassMask(), this.mood.grass, this.focus))
    }
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4
      const m = mist(this.mood.mist, era === 'future' ? 0.2 : era === 'final' ? 0.1 : 0.09)
      m.position.set(Math.sin(a) * (12 + i * 3), era === 'final' ? -3 + (i % 3) : 1.4, Math.cos(a) * (14 + i * 3))
      m.scale.set(26, era === 'future' ? 7 : 5, 1)
      this.group.add(m)
      this.mists.push(m)
    }
  }

  dispose(): void {
    this.group.removeFromParent()
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose()
      if (o instanceof THREE.InstancedMesh) o.dispose()
    })
  }

  setCastle(c: Castle): void {
    this.castle = c
    for (const k of ['stood', 'fallen'] as const) {
      const v = this.castles[k]
      if (v) v.group.visible = k === c
    }
  }

  collapse(): void {
    this.falling = 3.4
    this.castle = 'fallen'
    if (this.castles.fallen) this.castles.fallen.group.visible = true
  }

  get collapsing(): boolean {
    return this.falling > 0
  }

  openPortal(x: number, z: number, ry = 0): Portal {
    if (!this.portal) {
      this.portal = new Portal(x, z, ry)
      this.group.add(this.portal.group)
    }
    return this.portal
  }

  update(dt: number, focus: THREE.Vector3): void {
    this.skyTime.value += dt
    this.focus.value.copy(focus)
    this.mists.forEach((m, i) => (m.position.x += Math.sin(this.skyTime.value * 0.1 + i) * dt * 0.4))
    this.portal?.update(dt)
    this.gears.forEach((g) => (g.mesh.rotation.z += dt * g.speed))
    this.floaters.forEach((f, i) => (f.position.y += Math.sin(this.skyTime.value * 0.6 + i * 1.7) * dt * 0.25))
    if (this.falling > 0) {
      this.falling -= dt
      const stood = this.castles.stood
      if (stood) {
        const k = 1 - this.falling / 3.4
        stood.group.position.set(Math.sin(this.skyTime.value * 50) * 0.14, -15 * k * k, 0)
        stood.group.rotation.z = Math.sin(this.skyTime.value * 7) * 0.01 + k * 0.03
        if (this.falling <= 0) stood.group.visible = false
      }
    }
  }

  footing(x: number, z: number): Ground {
    if (AIR.snow.value > 0.45 && !this.arena) return 'snow'
    if (this.arena) return 'stone'
    const p = this.paved(x, z)
    if (p > 0.3) return AIR.wet.value > 0.5 && Math.sin(x * 1.7 + z) > 0.2 ? 'wet' : 'stone'
    if (AIR.wet.value > 0.5) return 'wet'
    return p > -0.6 ? 'dirt' : 'grass'
  }

  get braziers(): { x: number; z: number }[] {
    if (this.era !== 'future' || this.castle !== 'stood') return []
    return [-6, 6].flatMap((x) => [-18, -30].map((z) => ({ x, z })))
  }

  setSky(cloud: number, sunlit: number, flash: number): void {
    this.skyMix.cloud.value = cloud
    this.skyMix.sunlit.value = sunlit
    this.skyMix.flash.value = flash
  }

  private solids(): [Box[], Round[]] {
    const c = this.castle && this.castles[this.castle]
    return c ? [this.boxes.concat(c.boxes), this.rounds.concat(c.rounds)] : [this.boxes, this.rounds]
  }

  resolve(p: THREE.Vector3, r: number): void {
    const [boxes, rounds] = this.solids()
    for (const b of boxes) {
      const nx = clamp(p.x, b.x0, b.x1)
      const nz = clamp(p.z, b.z0, b.z1)
      const dx = p.x - nx
      const dz = p.z - nz
      const d = Math.hypot(dx, dz)
      if (d >= r) continue
      if (d > 1e-5) {
        p.x = nx + (dx / d) * r
        p.z = nz + (dz / d) * r
      } else {
        const sides = [p.x - b.x0, b.x1 - p.x, p.z - b.z0, b.z1 - p.z]
        const i = sides.indexOf(Math.min(...sides))
        if (i === 0) p.x = b.x0 - r
        else if (i === 1) p.x = b.x1 + r
        else if (i === 2) p.z = b.z0 - r
        else p.z = b.z1 + r
      }
    }
    for (const c of rounds) {
      const dx = p.x - c.x
      const dz = p.z - c.z
      const d = Math.hypot(dx, dz) || 1e-5
      if (d < c.r + r) {
        p.x = c.x + (dx / d) * (c.r + r)
        p.z = c.z + (dz / d) * (c.r + r)
      }
    }
    if (this.arena) {
      const d = Math.hypot(p.x, p.z)
      if (d > 25.5 - r) {
        p.x *= (25.5 - r) / d
        p.z *= (25.5 - r) / d
      }
    } else {
      p.x = clamp(p.x, -34, 34)
      p.z = clamp(p.z, -46, 56)
    }
  }

  clearance(ax: number, ay: number, az: number, bx: number, by: number, bz: number, pad = 0): number {
    let best = 1
    const [boxes] = this.solids()
    for (const b of boxes) {
      let t0 = 0
      let t1 = 1
      let hit = true
      for (const [o, d, lo, hi] of [
        [ax, bx - ax, b.x0 - pad, b.x1 + pad],
        [ay, by - ay, -1, b.h + pad],
        [az, bz - az, b.z0 - pad, b.z1 + pad],
      ]) {
        if (Math.abs(d) < 1e-6) {
          if (o < lo || o > hi) hit = false
          continue
        }
        const u = (lo - o) / d
        const v = (hi - o) / d
        t0 = Math.max(t0, Math.min(u, v))
        t1 = Math.min(t1, Math.max(u, v))
      }
      if (hit && t0 <= t1 && t0 < best) best = t0
    }
    return best
  }

  sees(ax: number, az: number, bx: number, bz: number): boolean {
    return this.clearance(ax, 1.4, az, bx, 1.4, bz) >= 1
  }

  private solid(x: number, z: number, w: number, d: number, h: number): void {
    this.boxes.push({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, h })
  }

  private sky(): THREE.Mesh {
    const m = this.mood
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(240, 24, 16),
      new THREE.ShaderMaterial({
        uniforms: {
          top: { value: new THREE.Color(m.top) },
          horizon: { value: new THREE.Color(m.horizon) },
          glow: { value: new THREE.Color(m.sunColor) },
          sun: { value: this.sunDir },
          time: this.skyTime,
          ground: { value: new THREE.Color(m.ground) },
          stars: { value: m.stars },
          ...this.skyMix,
        },
        vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `varying vec3 d; uniform vec3 top, horizon, glow, sun; uniform float time, stars, cloud, sunlit, flash; uniform vec3 ground;
          float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
            return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
          void main(){ vec3 v = normalize(d); float y = max(v.y, 0.0);
            vec3 gloom = mix(vec3(dot(horizon, vec3(0.33))), horizon, 0.35) * 0.5; vec3 hz = mix(gloom, horizon, sunlit); vec3 tp = mix(gloom * 0.55, top, sunlit);
            vec3 c = mix(hz, tp, pow(y, 0.55));
            float s = max(dot(v, sun), 0.0);
            c += glow * (pow(s, 1400.0) * 22.0 + pow(s, 60.0) * 0.7 + pow(s, 8.0) * 0.32) * sunlit * sunlit;
            vec2 q = v.xz / (y + 0.18) * 1.5 + time * 0.012;
            float cl = n(q) * 0.5 + n(q * 2.1 + 3.0) * 0.26 + n(q * 4.3) * 0.14 + n(q * 9.1) * 0.07;
            float low = 0.62 - cloud * 0.42; float dense = smoothstep(low, low + 0.3, cl);
            float edge = smoothstep(low, low + 0.13, cl) - smoothstep(low + 0.13, low + 0.38, cl) * 0.6;
            vec3 mass = mix(hz * 0.9, tp * 0.6 + hz * 0.3, dense) * (0.65 + 0.7 * n(q * 3.0 + time * 0.02)) + glow * edge * (0.2 + pow(s, 5.0) * 1.5) * sunlit;
            mass += vec3(0.75, 0.85, 1.2) * flash * (0.35 + n(q * 1.3 + 9.0) * 1.3);
            c = mix(c, mass, dense * smoothstep(-0.02, 0.16, v.y) * (0.75 + cloud * 0.22));
            vec2 g = v.xz / (abs(v.y) + 0.4) * 90.0;
            c += vec3(0.9, 0.95, 1.0) * step(0.994, h(floor(g))) * (1.0 - dense) * smoothstep(0.15, 0.5, v.y) * stars * h(floor(g) + 3.0);
            c = mix(c, ground, smoothstep(0.0, -0.25, v.y));
            gl_FragColor = vec4(c, 1.0);
          }`,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
      }),
    )
    mesh.frustumCulled = false
    this.group.add(mesh)
    return mesh
  }

  private mountains(): void {
    const rand = rng(this.era === 'final' ? 3 : 12)
    const seeds = Array.from({ length: 9 }, () => rand() * 6.28)
    for (let layer = 0; layer < (this.era === 'final' ? 1 : 3); layer++) {
      const n = 420
      const rows = 9
      const g = new THREE.PlaneGeometry(1, 1, n, rows)
      const p = g.getAttribute('position') as THREE.BufferAttribute
      const colors = new Float32Array(p.count * 3)
      const near = new THREE.Color(this.era === 'past' ? 0x5c6f4c : this.era === 'future' ? 0x2c3448 : 0x3a1a20)
      const haze = new THREE.Color(this.mood.fogColor)
      const snow = new THREE.Color(this.era === 'past' ? 0xf3e4d2 : 0x9fb0d8)
      const c = new THREE.Color()
      const R = 128 + layer * 32
      for (let y = 0; y <= rows; y++) for (let x = 0; x <= n; x++) {
        const i = y * (n + 1) + x
        const a = (x / n) * Math.PI * 2
        let h = 0
        for (let k = 0; k < 9; k++) h += Math.abs(Math.sin(a * (2 + k * 3 + layer) + seeds[k] + layer * 2)) / (1.4 + k)
        const t = y / rows
        const top = (8 + layer * 13) * (0.35 + h * 0.62)
        const jag = (Math.sin(a * 97 + t * 13) * Math.cos(a * 61 - t * 9) * 1.7 + Math.sin(a * 211 + layer) * 0.9 + Math.abs(Math.sin(a * 43)) * 2.4) * (0.4 + t)
        const r = R + t * 16 + jag
        p.setXYZ(i, Math.sin(a) * r, (1 - t) * 0 + t * (top + jag) - (this.era === 'final' ? 46 : 3), Math.cos(a) * r)
        c.copy(near).lerp(snow, clamp((t * top - 17) / 12, 0, 0.9)).lerp(haze, 0.66 + layer * 0.12)
        c.toArray(colors, i * 3)
      }
      g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
      g.computeVertexNormals()
      const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false }))
      m.frustumCulled = false
      this.group.add(m)
    }
  }

  private paved(x: number, z: number): number {
    const bend = Math.sin(z * 0.12) * 1.2
    const road = z > -46 && z < 64 ? 3.1 - Math.abs(x - bend) : -9
    const plaza = 10 - Math.hypot(x, z - 20)
    const yard = Math.min(18 - Math.abs(x), z < -11 && z > -47 ? 9 : -9)
    return Math.max(road, plaza, yard)
  }

  private grassMask(): THREE.DataTexture {
    const n = 160
    const data = new Uint8Array(n * n * 4)
    const boxes = this.boxes.concat(...Object.values(this.castles).map((c) => c.boxes))
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = (i / n - 0.5) * 160
      const z = (j / n - 0.5) * 160
      let v = clamp(-this.paved(x, z) * 0.7 + 0.2, 0, 1)
      if (boxes.some((b) => x > b.x0 - 0.5 && x < b.x1 + 0.5 && z > b.z0 - 0.5 && z < b.z1 + 0.5)) v = 0
      if (Math.abs(x) > 38 || Math.abs(z - 4) > 57) v = 0
      data[(j * n + i) * 4] = v * 255
      data[(j * n + i) * 4 + 3] = 255
    }
    const t = new THREE.DataTexture(data, n, n)
    t.magFilter = t.minFilter = THREE.LinearFilter
    t.needsUpdate = true
    return t
  }

  private ground(): void {
    const m = this.mood
    const g = new THREE.PlaneGeometry(260, 260, 200, 200)
    g.rotateX(-Math.PI / 2)
    const p = g.getAttribute('position') as THREE.BufferAttribute
    const uv = g.getAttribute('uv') as THREE.BufferAttribute
    const mix = new Float32Array(p.count)
    const wobble = (x: number, z: number) => Math.sin(x * 0.31) * Math.cos(z * 0.23) + Math.sin(x * 0.11 + z * 0.17)
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i)
      const z = p.getZ(i)
      const edge = Math.max(Math.abs(x) - 37, Math.abs(z - 4) - 56, 0)
      p.setY(i, edge > 0 ? Math.min(edge * 0.34, 17) + wobble(x, z) * Math.min(edge * 0.14, 3) : 0)
      uv.setXY(i, x, z)
      mix[i] = clamp(this.paved(x, z) * 0.45 + 0.5, 0, 1)
    }
    g.setAttribute('paved', new THREE.BufferAttribute(mix, 1))
    g.computeVertexNormals()
    const grass = mapsOf('grass')
    const cobble = mapsOf('cobble')
    const dirt = mapsOf('dirt')
    const mat = new THREE.MeshStandardMaterial({ ...grass, roughness: 1 })
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, {
        cobbleMap: { value: cobble.map }, cobbleN: { value: cobble.normalMap }, dirtMap: { value: dirt.map }, dirtN: { value: dirt.normalMap },
        grassTint: { value: new THREE.Color(m.grass) }, pathTint: { value: new THREE.Color(m.path) },
        wet: AIR.wet, uSnow: AIR.snow,
      })
      sh.vertexShader = sh.vertexShader
        .replace('void main() {', 'attribute float paved; varying float vPaved; varying vec2 vGround;\nvoid main() {\n vPaved = paved; vGround = position.xz;')
      sh.fragmentShader = sh.fragmentShader
        .replace('void main() {', `uniform sampler2D cobbleMap, cobbleN, dirtMap, dirtN; uniform vec3 grassTint, pathTint; uniform float wet, uSnow; varying float vPaved; varying vec2 vGround;
          float gn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
            #define H(q) fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5453)
            return mix(mix(H(i), H(i + vec2(1, 0)), f.x), mix(H(i + vec2(0, 1)), H(i + vec2(1, 1)), f.x), f.y); }
          void main() {
          vec2 cu = vGround / 3.4; vec2 du = vGround / 4.0;
          vec4 cobbleC = texture2D(cobbleMap, cu); vec4 dirtC = texture2D(dirtMap, du);
          float broad = gn(vGround * 0.35) * 0.6 + gn(vGround * 1.7) * 0.4;
          float edge = vPaved + (broad - 0.5) * 0.55 + (dirtC.g - 0.5) * 0.4;
          float wDirt = smoothstep(0.32, 0.5, edge);
          float wCobble = smoothstep(0.62, 0.8, edge + (cobbleC.g - 0.5) * 0.5) * smoothstep(0.28, 0.5, gn(vGround * 0.22 + 7.0) + 0.22);
          float puddle = wet * smoothstep(0.6, 0.7, gn(vGround * 0.28 + 20.0)) * wDirt;`)
        .replace('#include <map_fragment>', `vec3 gc = texture2D(map, vMapUv).rgb * grassTint * (0.72 + broad * 0.6);
          vec3 dc = dirtC.rgb * pathTint * 0.78;
          vec3 cc = cobbleC.rgb * pathTint * 1.12;
          diffuseColor.rgb = mix(mix(gc, dc, wDirt), cc, wCobble) * (1.0 - puddle * 0.6) * (1.0 - wet * 0.34);
          float drift = smoothstep(0.75 - uSnow * 0.62, 0.95 - uSnow * 0.62, broad + (gc.g - 0.4) * 0.5) * smoothstep(0.02, 0.3, uSnow) * (1.0 - wCobble * 0.35);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.82, 0.88, 0.98), drift);`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.95, mix(0.92, 0.66, wCobble), wDirt) * (1.0 - wet * 0.42); roughnessFactor = mix(roughnessFactor, 0.06, puddle);')
        .replace('#include <normal_fragment_maps>', THREE.ShaderChunk.normal_fragment_maps.replace('vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;', `vec3 mapN = mix(mix(texture2D(normalMap, vNormalMapUv).xyz, texture2D(dirtN, du).xyz, wDirt), texture2D(cobbleN, cu).xyz, wCobble) * 2.0 - 1.0;
          mapN = mix(mapN, vec3(0.0, 0.0, 1.0), puddle * 0.95);`))
    }
    const mesh = new THREE.Mesh(g, mat)
    mesh.receiveShadow = true
    this.group.add(mesh)
  }

  private village(era: Era, castle: Castle): void {
    const b = new Builder(21)
    b.grounded = true
    const rand = rng(77)
    const empty = era === 'future' && castle === 'fallen'
    const spots: [number, number, boolean][] = [
      [-15, 33, true], [15, 35, true], [-17, 18, true], [17, 16, true], [-15, 2, false], [15, 1, false],
    ]
    spots.forEach(([x, z, side], i) => {
      const w = side ? 6 : 7
      const d = side ? 7.5 : 6
      const facing = x < 0 ? 1 : -1
      if (empty) {
        for (const [dx, dz, ww, dd] of [[0, -d / 2, w, 0.4], [0, d / 2, w, 0.4], [-w / 2, 0, 0.4, d], [w / 2, 0, 0.4, d]]) {
          const h = 0.8 + rand() * 1.9
          b.box(DARK_STONE, ww, h, dd, { p: [x + dx, h / 2, z + dz], vary: 0.12 })
          this.solid(x + dx, z + dz, ww, dd, h)
        }
        b.box(TIMBER, 0.3, 3.8, 0.3, { p: [x - w / 2, 1.8, z - d / 2], r: [0.1, 0, 0.12] })
        b.box(TIMBER, 0.3, w * 0.9, 0.3, { p: [x, 1.4, z], r: [0.3, 0.4, 1.2] })
        for (let k = 0; k < 4; k++) b.rock(DARK_STONE, 0.4 + rand() * 0.4, { p: [x + (rand() - 0.5) * w, 0.2, z + (rand() - 0.5) * d] })
        return
      }
      const wall: Paint = era === 'past' ? PLASTER : { hex: 0xa9a49c, mat: 'plaster' }
      const roof: Paint = era === 'past' ? (i % 2 ? THATCH : { hex: 0xc4694a, mat: 'slate' }) : { hex: 0x6b7488, mat: 'slate' }
      b.box(STONE, w + 0.3, 0.7, d + 0.3, { p: [x, 0.35, z], vary: 0.12 })
      b.box(wall, w, 3.1, d, { p: [x, 1.9, z] })
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(TIMBER, 0.26, 3.3, 0.26, { p: [x + (sx * w) / 2, 1.9, z + (sz * d) / 2] })
      for (const sz of [-1, 1]) {
        b.box(TIMBER, w, 0.2, 0.12, { p: [x, 2.1, z + (sz * d) / 2] })
        b.box(TIMBER, 0.18, 2.3, 0.1, { p: [x - w * 0.22, 2.5, z + (sz * d) / 2 + sz * 0.02], r: [0, 0, 0.6] })
        b.box(TIMBER, 0.18, 2.3, 0.1, { p: [x + w * 0.22, 2.5, z + (sz * d) / 2 + sz * 0.02], r: [0, 0, -0.6] })
      }
      b.prism(wall, w, 2.3, d - 0.1, { p: [x, 3.4, z] })
      const slope = Math.atan2(2.3, w / 2)
      const len = Math.hypot(w / 2, 2.3) + 0.9
      for (const s of [-1, 1]) {
        b.box(roof, len, 0.28, d + 1.2, { p: [x + s * (w / 4 + 0.2), 4.55 - 0.02, z], r: [0, 0, -s * slope], vary: 0.08 })
      }
      b.box(TIMBER, 0.4, 0.24, d + 1.4, { p: [x, 5.82, z] })
      b.box(STONE, 0.9, 3.2, 0.9, { p: [x - facing * w * 0.3, 5, z - d * 0.28], vary: 0.12 })
      const fx = x + (facing * w) / 2
      b.box({ hex: 0x6a4527, mat: 'wood' }, 0.14, 2.1, 1.2, { p: [fx + facing * 0.05, 1.55, z] })
      for (const y of [1, 2.1]) b.box(IRON, 0.05, 0.07, 0.95, { p: [fx + facing * 0.13, y, z] })
      b.torus(IRON, 0.07, 0.013, { p: [fx + facing * 0.15, 1.5, z + 0.42], r: [0, Math.PI / 2, 0], seg: 12 })
      b.box(STONE, 1, 0.28, 1.6, { p: [fx + facing * 0.4, 0.14, z] })
      for (const dz of [-d * 0.3, d * 0.3]) {
        b.box(TIMBER, 0.12, 1.05, 1.15, { p: [fx + facing * 0.02, 2.2, z + dz] })
        b.box(era === 'past' ? lamp(0x9a7038) : lamp(0xffab4a), 0.14, 0.8, 0.9, { p: [fx + facing * 0.04, 2.2, z + dz] })
        b.box(TIMBER, 0.05, 0.85, 0.06, { p: [fx + facing * 0.13, 2.2, z + dz] })
        b.box(TIMBER, 0.05, 0.06, 0.95, { p: [fx + facing * 0.13, 2.2, z + dz] })
        for (const e of [-0.72, 0.72]) b.box({ hex: era === 'past' ? 0x567a72 : 0x4a5060, mat: 'wood' }, 0.06, 1, 0.44, { p: [fx + facing * 0.09, 2.2, z + dz + e] })
      }
      this.solid(x, z, w + 0.3, d + 0.3, 5)
    })

    b.cyl(STONE, 1.3, 1.4, 1, 24, { p: [0, 0.5, 20], vary: 0.14 })
    b.torus(STONE, 1.22, 0.14, { p: [0, 1.0, 20], r: [Math.PI / 2, 0, 0], seg: 28 })
    b.cyl({ hex: 0x1a2a33, mat: 'marble' }, 1.05, 1.05, 0.05, 20, { p: [0, 1.0, 20] })
    if (!empty) {
      for (const s of [-1, 1]) b.box(TIMBER, 0.18, 2.6, 0.18, { p: [s * 1.2, 1.9, 20] })
      b.prism(era === 'past' ? THATCH : { hex: 0x6b7488, mat: 'slate' }, 3.3, 0.9, 2.4, { p: [0, 3.1, 20] })
      b.cyl(TIMBER, 0.1, 0.1, 2.4, 6, { p: [0, 2.6, 20], r: [0, 0, Math.PI / 2] })
      for (const [x, z, col] of [[-7.5, 26, 0x9e2f3a], [7.8, 25, 0x2f6b7a], [-7.5, 11, 0xc9973a]] as const) {
        b.box(TIMBER, 2.8, 0.9, 1.3, { p: [x, 0.45, z] })
        for (const sx of [-1.3, 1.3]) for (const sz of [-0.8, 0.8]) b.box(TIMBER, 0.12, 2.3, 0.12, { p: [x + sx, 1.15, z + sz] })
        for (let k = 0; k < 5; k++) b.box({ hex: k % 2 ? 0xeadfc6 : era === 'past' ? col : 0x59607a, mat: 'cloth' }, 0.62, 0.08, 2.1, { p: [x - 1.24 + k * 0.62, 2.35, z], r: [0.16, 0, 0] })
        for (let k = 0; k < 5; k++) b.rock([0xc4572e, 0xd9b13b, 0x86a03c][k % 3], 0.16, { p: [x - 1 + k * 0.5, 1.02, z], noise: 0.04 })
        for (let k = 0; k < 9; k++) b.ball([0xb5482a, 0xd9a13b, 0x7a963c][k % 3], 0.1, { p: [x - 1.1 + (k % 5) * 0.52, 1.0, z + (k > 4 ? 0.3 : -0.35)] }, 10)
        this.solid(x, z, 2.9, 1.5, 1.2)
      }
      for (const [x, z] of [[-4.5, 38], [4.5, 38], [-4.5, 8], [4.5, 8]]) {
        b.cyl(TIMBER, 0.08, 0.1, 2.8, 6, { p: [x, 1.4, z] })
        b.cyl(IRON, 0.02, 0.26, 0.2, 4, { p: [x, 3.18, z] })
        b.box(IRON, 0.32, 0.05, 0.32, { p: [x, 2.7, z] })
        for (const [u, v] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) b.box(IRON, 0.025, 0.4, 0.025, { p: [x + u * 0.13, 2.9, z + v * 0.13] })
        b.ball(lamp(0xffab4a), 0.085, { p: [x, 2.87, z], s: [1, 1.35, 1] })
        this.rounds.push({ x, z, r: 0.15 })
      }
    }
    this.rounds.push({ x: 0, z: 20, r: 1.45 })
    for (let i = 0; i < 9; i++) {
      const x = (rand() < 0.5 ? -1 : 1) * (9.5 + rand() * 2)
      const z = -6 + rand() * 48
      if (this.boxes.some((q) => x > q.x0 - 1 && x < q.x1 + 1 && z > q.z0 - 1 && z < q.z1 + 1)) continue
      b.lathe(TIMBER, [[0.3, 0], [0.38, 0.28], [0.4, 0.48], [0.38, 0.68], [0.3, 0.96], [0.001, 0.94]], { p: [x, 0, z], seg: 22 })
      for (const y of [0.2, 0.74]) b.torus(IRON, 0.375, 0.018, { p: [x, y, z], r: [Math.PI / 2, 0, 0] })
      this.rounds.push({ x, z, r: 0.45 })
    }

    for (let i = 0; i < 26; i++) b.rock(era === 'past' ? ROCK : DARK_ROCK, 0.25 + rand() * 0.6, { p: [(rand() < 0.5 ? -1 : 1) * (6 + rand() * 28), 0.1, -8 + rand() * 62] })
    for (let i = 0; i < 46; i++) {
      const a = rand() * Math.PI * 2
      const d = 48 + rand() * 40
      b.rock(era === 'past' ? ROCK : DARK_ROCK, 1.5 + rand() * 3, { p: [Math.sin(a) * d, Math.min(Math.max(0, d - 44) * 0.34, 15), Math.cos(a) * d + 4], s: [1, 0.7, 1] })
    }
    for (const s of [-1, 1]) for (let z = 43; z < 56; z += 2.6) {
      b.box(TIMBER, 0.16, 1.25, 0.16, { p: [s * 5.4, 0.6, z] })
      for (const y of [0.5, 0.95]) b.box(TIMBER, 0.07, 0.12, 2.7, { p: [s * 5.4, y, z + 1.3], r: [(rand() - 0.5) * 0.04, 0, 0] })
    }
    this.group.add(b.group(surface))
    this.forest(era === 'future', rand)
  }

  private forest(dead: boolean, rand: () => number): void {
    const spots: [number, number, number, number, number][] = []
    for (let i = 0; i < 190; i++) {
      const near = i < 36
      const s = rand() < 0.5 ? -1 : 1
      let x = near ? s * (25 + rand() * 9) : s * (38 + rand() * 60)
      let z = near ? -8 + rand() * 62 : -90 + rand() * 180
      if (i > 150) {
        x = -60 + rand() * 120
        z = rand() < 0.5 ? 66 + rand() * 24 : -58 - rand() * 28
      }
      const edge = Math.max(Math.abs(x) - 37, Math.abs(z - 4) - 56, 0)
      spots.push([x, near ? 0 : Math.min(edge * 0.34, 17) - 0.4, z, 0.95 + rand() * 0.85, rand() * 6.28])
      if (near) this.rounds.push({ x, z, r: 0.5 })
    }
    const bark: Paint = { hex: dead ? 0x6d6a78 : 0x9a7a5c, mat: 'bark' }
    const m = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    const up = new THREE.Vector3(0, 1, 0)
    for (let v = 0; v < 3; v++) {
      const b = new Builder(200 + v)
      const pine = v === 2 && !dead
      const tall = pine ? 6.4 : 3.4
      const lean = (rand() - 0.5) * 0.7
      b.tube(bark, [[0, -0.3, 0], [lean * 0.2, tall * 0.4, 0.1], [lean, tall, 0]], 0.3, { taper: 0.3, sides: 10 })
      for (let k = 0; k < 5; k++) b.tube(bark, [[0, 0.35, 0], [Math.sin(k * 1.26) * 0.35, 0.08, Math.cos(k * 1.26) * 0.35], [Math.sin(k * 1.26) * 0.7, -0.15, Math.cos(k * 1.26) * 0.7]], 0.13, { taper: 0.3, sides: 6, steps: 5 })
      const tips: [number, number, number, number][] = []
      if (pine) {
        for (let k = 0; k < 9; k++) tips.push([lean * (k / 9), 1.7 + k * 0.62, 0, 1.9 - k * 0.19])
      } else {
        for (let k = 0; k < 8; k++) {
          const a = k * 2.4 + v
          const h = tall * (0.52 + (k / 8) * 0.48)
          const l = 1.1 + rand() * 0.9
          const e: [number, number, number] = [lean * 0.7 + Math.sin(a) * l, h + 0.6 + rand() * 0.9, Math.cos(a) * l]
          b.tube(bark, [[lean * (h / tall) * 0.8, h, 0], [Math.sin(a) * l * 0.5 + lean * 0.5, h + 0.3, Math.cos(a) * l * 0.5], e], 0.1, { taper: 0.25, sides: 5, steps: 5 })
          if (dead) for (let t = 0; t < 3; t++) b.tube(bark, [e, [e[0] + (rand() - 0.5) * 0.9, e[1] + 0.3 + rand() * 0.6, e[2] + (rand() - 0.5) * 0.9]], 0.028, { taper: 0.2, sides: 4, steps: 3 })
          tips.push([...e, 1.15 + rand() * 0.35])
        }
        tips.push([lean, tall + 1.1, 0, 1.35])
      }
      const mine = spots.filter((_, i) => i % 3 === v)
      const place = (geometry: THREE.BufferGeometry, material: THREE.Material) => {
        for (const close of [true, false]) {
          const some = mine.filter(([x, , z]) => Math.max(Math.abs(x) - 44, Math.abs(z - 4) - 62) < 0 === close)
          const inst = new THREE.InstancedMesh(geometry, material, some.length)
          some.forEach(([x, y, z, s, r], i) => inst.setMatrixAt(i, m.compose(new THREE.Vector3(x, y, z), q.setFromAxisAngle(up, r), new THREE.Vector3(s, s, s))))
          inst.castShadow = close
          inst.receiveShadow = close
          inst.frustumCulled = false
          inst.userData.veil = true
          this.group.add(inst)
        }
      }
      for (const [mat, g] of b.build()) place(g, surface(mat))
      if (!dead) place(leafCrown(tips, pine, rand), leafMaterial(pine ? 0x5d7d42 : v ? 0xa9a845 : 0xd08a3a))
    }
  }

  private buildCastle(kind: Castle): void {
    const group = new THREE.Group()
    const boxes: Box[] = []
    const rounds: Round[] = []
    const b = new Builder(kind === 'stood' ? 41 : 43)
    b.grounded = true
    const rand = rng(kind === 'stood' ? 5 : 8)
    const future = this.era === 'future'
    const stone = future ? DARK_STONE : STONE
    const flag = FLAG
    const loose = future ? DARK_ROCK : ROCK
    const H = future ? 8 : 6
    const add = (x: number, z: number, w: number, d: number, h: number) => boxes.push({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, h })

    const wall = (x: number, z: number, w: number, d: number) => {
      if (kind === 'stood') {
        b.box(stone, w, H, d, { p: [x, H / 2, z] })
        b.box(stone, w + 0.3, 0.5, d + 0.3, { p: [x, H - 0.9, z], vary: 0.1 })
        const long = Math.max(w, d)
        const n = Math.floor(long / 1.7)
        for (let i = 0; i < n; i++) {
          const o = -long / 2 + (i + 0.5) * (long / n)
          b.box(stone, w > d ? 0.95 : d, 0.8, w > d ? d : 0.95, { p: [x + (w > d ? o : 0), H + 0.4, z + (w > d ? 0 : o)], vary: 0.1 })
        }
        b.box(stone, w > d ? w : w + 0.7, 0.9, w > d ? d + 0.7 : d, { p: [x, 0.45, z] })
        for (let i = 0; i < long / 0.9; i++) {
          const o = -long / 2 + (i + 0.5) * 0.9
          if (o > long / 2) break
          for (const s of [-1, 1]) b.box(stone, 0.32, 0.55, 0.32, { p: [x + (w > d ? o : s * (w / 2 + 0.12)), H - 1.35, z + (w > d ? s * (d / 2 + 0.12) : o)] })
        }
        for (let i = 1; i < long / 4.2; i++) {
          const o = -long / 2 + i * 4.2
          b.box(0x08070a, w > d ? 0.16 : w + 0.03, 1.4, w > d ? d + 0.03 : 0.16, { p: [x + (w > d ? o : 0), H * 0.55, z + (w > d ? 0 : o)] })
          b.box(stone, w > d ? 0.95 : w + 0.55, H - 2, w > d ? d + 0.55 : 0.95, { p: [x + (w > d ? o + 2.1 : 0), (H - 2) / 2, z + (w > d ? 0 : o + 2.1)] })
        }
        add(x, z, w, d, H)
        return
      }
      const long = Math.max(w, d)
      const n = Math.round(long / 2.6)
      for (let i = 0; i < n; i++) {
        const o = -long / 2 + (i + 0.5) * (long / n)
        const h = rand() < 0.28 ? 0.35 : 0.9 + rand() * 3
        const px = x + (w > d ? o : 0)
        const pz = z + (w > d ? 0 : o)
        const pw = w > d ? long / n : w
        const pd = w > d ? d : long / n
        b.box(stone, pw, h, pd, { p: [px, h / 2, pz], vary: 0.12, noise: 0.45 })
        if (h > 0.8) add(px, pz, pw, pd, h)
        b.rock(loose, 0.5 + rand() * 0.6, { p: [px + (rand() - 0.5) * 4, 0.25, pz + (rand() - 0.5) * 4] })
      }
    }
    wall(-10.5, -12, 13, 1.8)
    wall(10.5, -12, 13, 1.8)
    wall(-18, -29, 1.8, 34)
    wall(18, -29, 1.8, 34)

    const tower = (x: number, z: number, r: number, h: number) => {
      if (kind === 'fallen') {
        const k = 1.4 + rand() * 2.6
        b.add(new THREE.CylinderGeometry(r * 0.94, r * 1.05, k, 22, 4), stone, { p: [x, k / 2, z], noise: 0.5 }, true)
        for (let i = 0; i < 6; i++) b.rock(loose, 0.6 + rand() * 0.8, { p: [x + (rand() - 0.5) * 8, 0.3, z + (rand() - 0.5) * 7] })
        rounds.push({ x, z, r })
        return
      }
      b.lathe(stone, [[r * 1.2, 0], [r * 1.08, 0.9], [r, 2.2], [r * 0.98, h * 0.6], [r, h - 0.6], [r * 1.18, h - 0.1], [r * 1.18, h + 0.4]], { p: [x, 0, z], seg: 32, fine: 24 })
      for (let i = 0; i < 18; i++) b.box(stone, 0.3, 0.6, 0.45, { p: [x + Math.sin((i / 18) * 6.283) * r * 1.08, h - 0.55, z + Math.cos((i / 18) * 6.283) * r * 1.08], r: [0, (i / 18) * 6.283, 0] })
      for (let i = 0; i < 10; i += 2) {
        const a = (i / 10) * Math.PI * 2
        b.box(stone, 0.9, 0.9, 0.5, { p: [x + Math.sin(a) * r * 1.05, h + 0.8, z + Math.cos(a) * r * 1.05], r: [0, a, 0] })
      }
      b.cyl({ hex: future ? 0x4a4c66 : 0x6b8fb3, mat: 'slate' }, 0.02, r * 1.08, future ? r * 2.4 : r * 1.4, 28, { p: [x, h + 0.5 + (future ? r * 1.2 : r * 0.7), z] })
      for (let i = 0; i < 3; i++) b.box(future ? lamp(0xff5a30) : 0x0a090b, 0.3, 1, 0.3, { p: [x + (x < 0 ? 0.5 : -0.5) * (i - 1), 3 + i * 1.8, z + r * 0.98] })
      rounds.push({ x, z, r: r * 1.08 })
      boxes.push({ x0: x - r * 0.7, x1: x + r * 0.7, z0: z - r * 0.7, z1: z + r * 0.7, h })
    }
    const th = future ? 13 : 9
    tower(-18, -12, 2.7, th)
    tower(18, -12, 2.7, th)
    tower(-18, -44, 2.7, th)
    tower(18, -44, 2.7, th)

    if (kind === 'stood') {
      for (const s of [-1, 1]) {
        b.box(stone, 1.6, H + 2.4, 3, { p: [s * 4, (H + 2.4) / 2, -12], vary: 0.07 })
        add(s * 4, -12, 1.6, 3, H + 2.4)
        b.box(flag, 1.1, 3.4, 0.08, { p: [s * 4, H - 0.6, -10.4] })
        b.cyl(GOLD, 0.24, 0.24, 0.1, 24, { p: [s * 4, H - 0.2, -10.34], r: [Math.PI / 2, 0, 0] })
      }
      b.box(stone, 6.6, H - 2.6, 2.4, { p: [0, 4.4 + (H - 2.6) / 2, -12], vary: 0.07 })
      for (let i = 0; i < 9; i++) {
        b.box(IRON, 0.1, 1.5, 0.1, { p: [-2.6 + i * 0.65, 4, -12] })
        b.cyl(IRON, 0.07, 0.001, 0.22, 4, { p: [-2.6 + i * 0.65, 3.15, -12] })
      }
      for (const y of [3.6, 4.2]) b.box(IRON, 5.6, 0.08, 0.08, { p: [0, y, -11.93] })
      const kh = future ? 17 : 11
      b.box(stone, 15, kh, 7, { p: [0, kh / 2, -44] })
      b.box(stone, 16, 0.8, 8, { p: [0, kh, -44], vary: 0.1 })
      for (let i = 0; i < 8; i++) b.box(stone, 1.1, 1, 0.6, { p: [-7 + i * 2, kh + 0.9, -40.3], vary: 0.1 })
      b.box(TIMBER, 3, 4, 0.3, { p: [0, 2, -40.4] })
      for (const y of [0.8, 2.2, 3.6]) b.box(IRON, 2.9, 0.12, 0.06, { p: [0, y, -40.22] })
      b.torus(stone, 1.72, 0.24, { p: [0, 4, -40.35], arc: Math.PI, seg: 20 })
      for (const s of [-1, 1]) b.box(stone, 0.5, 4, 0.5, { p: [s * 1.74, 2, -40.35] })
      b.cyl(TIMBER, 1.5, 1.5, 0.3, 24, { p: [0, 4, -40.4], r: [Math.PI / 2, 0, 0] })
      for (const x of [-5, -2.6, 2.6, 5]) b.box(future ? lamp(0xff5a30) : lamp(0xc98a40), 0.7, 1.6, 0.1, { p: [x, kh * 0.65, -40.46] })
      for (const s of [-1, 1]) b.box(flag, 1.7, 5, 0.1, { p: [s * 3.8, 5, -40.3] })
      add(0, -44, 15, 7, kh)
      for (const s of [-1, 1]) {
        b.box(TIMBER, 4, 2.6, 6, { p: [s * 14.6, 1.3, -22], vary: 0.08 })
        b.box(THATCH, 4.6, 0.25, 6.8, { p: [s * 14.4, 2.9, -22], r: [0, 0, s * 0.18] })
        add(s * 14.6, -22, 4, 6, 3)
      }
      if (future) {
        for (const x of [-6, 6]) for (const z of [-18, -30]) {
          b.lathe(IRON, [[0.3, 0], [0.08, 0.16], [0.06, 0.7], [0.36, 1.0], [0.4, 1.14]], { p: [x, 0, z] })
          for (let k = 0; k < 5; k++) b.cyl(lamp(k % 2 ? 0xff7a2a : 0xffb84a), 0.001, 0.13, 0.5 + k * 0.08, 7, { p: [x + Math.sin(k * 1.3) * 0.13, 1.35, z + Math.cos(k * 1.3) * 0.13] })
          rounds.push({ x, z, r: 0.4 })
        }
      }
    } else {
      for (const s of [-1, 1]) {
        const h = 1.5 + rand() * 1.5
        b.box(stone, 1.6, h, 3, { p: [s * 4, h / 2, -12], noise: 0.4 })
        add(s * 4, -12, 1.6, 3, h)
      }
      for (let i = 0; i < 5; i++) {
        const h = 1 + rand() * 4.4
        b.box(stone, 3, h, 5, { p: [-6 + i * 3, h / 2, -44], noise: 0.6, vary: 0.12 })
      }
      add(0, -44, 15, 5, 3)
      b.box(flag, 1.6, 0.08, 3.2, { p: [7, 0.3, -27], r: [0.1, 0.7, 0.05] })
      for (let i = 0; i < 34; i++) {
        const x = (rand() - 0.5) * 32
        const z = -15 - rand() * 25
        if (Math.abs(x) < 3.5) continue
        const r = 0.35 + rand() * 0.95
        b.rock(loose, r, { p: [x, r * 0.35, z] })
        if (r > 0.8) rounds.push({ x, z, r: r * 0.8 })
      }
      if (future) for (let i = 0; i < 12; i++) b.cyl(0x7f9a6a, 0.001, 0.05, 0.8, 5, { p: [(rand() - 0.5) * 30, 0.4, -15 - rand() * 25] })
    }
    group.add(b.group(surface))
    this.group.add(group)
    this.castles[kind] = { group, boxes, rounds }
  }

  private buildArena(): void {
    this.arena = true
    const b = new Builder(61)
    const rand = rng(9)
    b.cyl({ hex: 0x9a8078, mat: 'stone' }, 27, 26, 2.4, 72, { p: [0, -1.22, 0] })
    b.torus({ hex: 0x9a8078, mat: 'stone' }, 26.8, 0.3, { p: [0, 0, 0], r: [Math.PI / 2, 0, 0], seg: 90 })
    b.add(new THREE.ConeGeometry(26, 26, 40, 9), { hex: 0x8d6a68, mat: 'rock' }, { p: [0, -15, 0], r: [Math.PI, 0, 0], noise: 5 }, true)
    for (let ring = 0; ring < 5; ring++) {
      const n = 10 + ring * 8
      for (let i = 0; i < n; i++) {
        const r0 = 1.5 + ring * 4.9
        const g = new THREE.RingGeometry(r0 + 0.05, r0 + 4.85, 6, 1, (i / n) * Math.PI * 2 + 0.006, (Math.PI * 2) / n - 0.012)
        b.add(g, rand() < 0.3 ? { hex: 0x5a4648, mat: 'marble' } : MARBLE, { p: [0, 0.015, 0], r: [-Math.PI / 2, 0, 0], vary: 0.14 })
      }
    }
    b.cyl(MARBLE, 1.56, 1.56, 0.03, 40, { p: [0, 0.01, 0] })
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * Math.PI * 2
      const big = i % 5 === 0
      b.box(big ? GOLD : { hex: 0xb07a3a, mat: 'brass' }, big ? 0.34 : 0.12, 0.05, big ? 2.2 : 0.9, { p: [Math.sin(a) * (big ? 21.6 : 22.2), 0.035, Math.cos(a) * (big ? 21.6 : 22.2)], r: [0, a, 0] })
    }
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + Math.PI / 12
      const h = 2.5 + rand() * 6
      const x = Math.sin(a) * 25.4
      const z = Math.cos(a) * 25.4
      b.lathe(MARBLE, [[0.92, 0.5], [0.78, 0.8], [0.76, h * 0.5], [0.7, h]], {
        p: [x, 0, z], seg: 48, fine: 10,
        shape: (v) => {
          const f = 1 - Math.abs(Math.sin(Math.atan2(v.x, v.z) * 8)) * 0.07
          v.x *= f
          v.z *= f
          if (v.y > h - 0.4) v.y += Math.sin(v.x * 5 + i) * 0.35 + v.z * 0.3
        },
      })
      b.box(MARBLE, 2.2, 0.5, 2.2, { p: [x, 0.25, z], r: [0, a, 0] })
      b.torus(GOLD, 0.88, 0.07, { p: [x, 0.62, z], r: [Math.PI / 2, 0, 0] })
      if (i % 3 === 0) {
        b.box(FLAG, 0.03, 2.8, 1.2, { p: [x * 0.955, Math.max(2, h - 1.3), z * 0.955], r: [0, a + Math.PI / 2, 0] })
      }
      this.rounds.push({ x, z, r: 1.1 })
    }
    for (const [x, z, ry] of [[-15, -13, 0.6], [16, 12, 2.2], [-13, 15, 3.6]]) {
      const c = Math.cos(ry)
      const s = Math.sin(ry)
      const at = (u: number, y: number, v: number): [number, number, number] => [x + u * c + v * s, y, z - u * s + v * c]
      b.box(TIMBER, 3.4, 0.3, 0.35, { p: at(0, 0.6, 0.8), r: [0, ry, 0] })
      b.box(TIMBER, 3.4, 0.3, 0.35, { p: at(0, 0.6, -0.8), r: [0, ry, 0] })
      b.box(TIMBER, 0.3, 3.2, 0.3, { p: at(0.3, 1.8, 0), r: [0, ry, 0.7] })
      for (const v of [-1.1, 1.1]) b.cyl(TIMBER, 0.7, 0.7, 0.16, 24, { p: at(-1.1, 0.7, v), r: [Math.PI / 2, 0, ry] })
      this.rounds.push({ x, z, r: 1.7 })
    }
    b.torus(GOLD, 1.5, 0.05, { p: [0, 0.03, 0], r: [Math.PI / 2, 0, 0], s: [1, 1, 0.5], seg: 50 })
    b.torus(GOLD, 20.4, 0.05, { p: [0, 0.03, 0], r: [Math.PI / 2, 0, 0], s: [1, 1, 0.5], seg: 100 })
    for (const [a, len, wide] of [[0.6, 15, 0.7], [-1.9, 10, 1]]) b.add(new THREE.CylinderGeometry(0.02, wide, len, 4), GOLD, { s: [1, 1, 0.03], p: [Math.sin(a) * (len / 2 + 1.4), 0.03, Math.cos(a) * (len / 2 + 1.4)], r: [Math.PI / 2, 0, -a] })
    this.group.add(b.group(surface))

    const gear = (r: number, teeth: number) => {
      const g = new Builder(teeth)
      const face: Paint = { hex: 0xb98444, mat: 'brass' }
      g.add(new THREE.TorusGeometry(r, r * 0.07, 8, 72), face, { s: [1, 1, 1.4] })
      g.torus(face, r * 0.78, r * 0.025, { seg: 60 }).torus(face, r * 0.24, r * 0.06, { seg: 36 })
      for (let i = 0; i < teeth; i++) {
        const a = (i / teeth) * Math.PI * 2
        g.box(face, r * 0.12, r * 0.17, r * 0.16, { p: [Math.sin(a) * r * 1.1, Math.cos(a) * r * 1.1, 0], r: [0, 0, -a], round: r * 0.02 })
      }
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2
        g.box(face, r * 0.07, r * 0.74, r * 0.07, { p: [Math.sin(a) * r * 0.6, Math.cos(a) * r * 0.6, 0], r: [0, 0, -a], round: r * 0.015 })
      }
      return g.group(surface, false)
    }
    for (const [x, y, z, r, sp] of [[-46, 20, -58, 20, 0.05], [2, 34, -88, 32, -0.03], [52, 14, -48, 15, 0.08], [60, 26, 40, 20, -0.05], [-62, 16, 34, 18, 0.06]]) {
      const g = gear(r, 28)
      g.position.set(x, y, z)
      g.lookAt(0, y * 0.7, 0)
      this.group.add(g)
      this.gears.push({ mesh: g, speed: sp })
    }
    for (let i = 0; i < 22; i++) {
      const f = new Builder(100 + i)
      const s = 1.5 + rand() * 4
      f.add(new THREE.IcosahedronGeometry(s, 4), { hex: 0x8d6a68, mat: 'rock' }, { s: [1, 0.7, 1], noise: s * 0.6 })
      if (i % 3 === 0) f.box(MARBLE, s * 0.5, s * 0.9, s * 0.5, { p: [0, s * 0.9, 0], r: [0.1, 0, 0.15] })
      const m = f.group(surface, false)
      const a = rand() * Math.PI * 2
      const d = 36 + rand() * 45
      m.position.set(Math.sin(a) * d, -8 + rand() * 24, Math.cos(a) * d)
      this.group.add(m)
      this.floaters.push(m)
    }
  }
}
