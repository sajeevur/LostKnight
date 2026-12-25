import * as THREE from 'three'
import { Builder, clamp, rng, type Paint } from './geo'
import { crown, foliage, grassField, mist, plantOut, standee, type Plant, type Standee } from './nature'
import { land, LANDS, loadLand, loadSky, SCANS, shape, SKIES, sky, skyAzimuth, type LandPhoto, type Prop, type Scan, type SkyPhoto } from './assets'
import { AIR, mapsOf, pack, prepareSurfaces, surface, type Surface } from './materials'
import type { Ground } from './audio'
import { Fires, type Flame } from './fire'
import { buildRealm } from './realms'
import type { Castle } from './save'

export type Era = 'past' | 'future' | 'final' | 'ancient' | 'temple' | 'frozen' | 'palace' | 'city' | 'spire' | 'field'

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
  photo: SkyPhoto
  tint: number
  gain: number
  land?: { photo: LandPhoto; turn: number; tint: number; gain: number; rim: number }
}

const MOODS: Record<Era, Mood> = {
  past: {
    top: 0x3a6ea8, horizon: 0xffcf96, sunColor: 0xffc98a, sun: [-26, 17, -34], sunPower: 4.6,
    ground: 0x6b6238, ambient: 1.05, fog: 0.0062, fogColor: 0xc4a27c, grass: 0xa8a868, path: 0xc2a27a,
    exposure: 1.0, mist: 0xffe2b8, stars: 0,
    photo: 'wasteland_clouds', tint: 0xffeeda, gain: 1.0,
    land: { photo: 'alps', turn: 0.055, tint: 0xffe6c4, gain: 1.5, rim: 2.2 },
  },
  future: {
    top: 0x101c38, horizon: 0x6d7ba0, sunColor: 0xa9c0ff, sun: [24, 22, -30], sunPower: 3.4,
    ground: 0x4a5264, ambient: 1.9, fog: 0.018, fogColor: 0x5d6a8a, grass: 0x8b9a92, path: 0x9a97a0,
    exposure: 1.4, mist: 0x9fb2e0, stars: 1,
    photo: 'kloppenheim_07', tint: 0x9db4e6, gain: 0.5,
    land: { photo: 'alps', turn: 0.055, tint: 0x9fb4e4, gain: 0.62, rim: 2.2 },
  },
  final: {
    top: 0x33264a, horizon: 0xd98a62, sunColor: 0xffb684, sun: [-20, 13, -30], sunPower: 4.4,
    ground: 0x5c4246, ambient: 1.85, fog: 0.006, fogColor: 0x8a5a58, grass: 0x6b5a56, path: 0x8e7a70,
    exposure: 1.05, mist: 0xff8a50, stars: 0.6,
    photo: 'kloppenheim_06', tint: 0xffae88, gain: 0.85,
  },
  ancient: {
    top: 0x2f86c8, horizon: 0xf6dcae, sunColor: 0xfff0cf, sun: [-20, 27, -26], sunPower: 5,
    ground: 0xa8844e, ambient: 1.0, fog: 0.0062, fogColor: 0xe6c999, grass: 0xf2d09a, path: 0xe6c795,
    exposure: 0.95, mist: 0xffe6bd, stars: 0,
    photo: 'kloofendal_48d_partly_cloudy', tint: 0xffffff, gain: 1.0,
    land: { photo: 'desert', turn: 0.09, tint: 0xfff0d8, gain: 1.75, rim: 4.5 },
  },
  temple: {
    top: 0x3c4f92, horizon: 0xff9f5e, sunColor: 0xffab62, sun: [-30, 13, 8], sunPower: 4.6,
    ground: 0x7a5238, ambient: 1.15, fog: 0.0072, fogColor: 0xd98f62, grass: 0xeab984, path: 0xe0b585,
    exposure: 1.05, mist: 0xffc18a, stars: 0.3,
    photo: 'qwantani_sunset', tint: 0xffdcc0, gain: 0.95,
    land: { photo: 'desert', turn: 0.09, tint: 0xffb884, gain: 1.35, rim: 4.5 },
  },
  frozen: {
    top: 0x3c79b4, horizon: 0xd6e8f6, sunColor: 0xfff1dd, sun: [22, 15, -30], sunPower: 4,
    ground: 0x90a8c4, ambient: 1.15, fog: 0.011, fogColor: 0xb8cfe4, grass: 0xeef5ff, path: 0xbfd2e6,
    exposure: 0.95, mist: 0xe0efff, stars: 0,
    photo: 'snow_field', tint: 0xe0edff, gain: 1.35,
    land: { photo: 'snow', turn: 0.26, tint: 0xe4efff, gain: 1.6, rim: 5 },
  },
  palace: {
    top: 0x35456e, horizon: 0x9ab4cc, sunColor: 0xd8e6ff, sun: [-22, 24, 10], sunPower: 3,
    ground: 0x66768e, ambient: 1.75, fog: 0.012, fogColor: 0x5478a0, grass: 0xd6e6fb, path: 0xa8c4e2,
    exposure: 1.25, mist: 0x9cc8f0, stars: 1,
    photo: 'qwantani_moonrise', tint: 0xb4ccf4, gain: 0.46,
    land: { photo: 'snow', turn: 0.26, tint: 0x8fb4f0, gain: 0.55, rim: 5 },
  },
  city: {
    top: 0x2c2c4c, horizon: 0x8a6c8c, sunColor: 0xd0c4f4, sun: [26, 24, -20], sunPower: 2.2,
    ground: 0x434a5c, ambient: 2.1, fog: 0.0115, fogColor: 0x4a3f6c, grass: 0x8e98ac, path: 0x9ca6ba,
    exposure: 1.3, mist: 0x8f7fd0, stars: 0.5,
    photo: 'belfast_sunset', tint: 0xc4b4ec, gain: 0.52,
  },
  spire: {
    top: 0x2c3454, horizon: 0x7d92ac, sunColor: 0xc8d8f4, sun: [-22, 25, 12], sunPower: 1.3,
    ground: 0x4a5062, ambient: 2.3, fog: 0.011, fogColor: 0x33507a, grass: 0x8e98ac, path: 0xa4aec2,
    exposure: 1.3, mist: 0x7fb0e8, stars: 0.8,
    photo: 'qwantani_moonrise', tint: 0xa4b8e8, gain: 0.38,
  },
  field: {
    top: 0x4a4a5e, horizon: 0xe0935e, sunColor: 0xffb27a, sun: [-28, 13, -26], sunPower: 4.2,
    ground: 0x6a584c, ambient: 1.65, fog: 0.0095, fogColor: 0xa87e66, grass: 0x8a7462, path: 0x94806e,
    exposure: 1.05, mist: 0xd9a27c, stars: 0,
    photo: 'kloppenheim_06', tint: 0xffc79c, gain: 0.85,
    land: { photo: 'koppie', turn: -0.07, tint: 0xffbe94, gain: 1.2, rim: 3.4 },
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

const HORIZON: Record<SkyPhoto, [number, number, number]> = {
  belfast_sunset: [0.235, 0.217, 0.258], kloofendal_48d_partly_cloudy: [0.326, 0.344, 0.418], kloppenheim_06: [0.448, 0.44, 0.418],
  kloppenheim_07: [0.369, 0.356, 0.363], overcast_soil: [0.201, 0.193, 0.186], qwantani_moonrise: [0.5, 0.62, 0.74],
  qwantani_sunset: [0.676, 0.676, 0.606], snow_field: [0.293, 0.293, 0.288], wasteland_clouds: [0.403, 0.456, 0.418],
}

export function ruin(b: Builder, paint: Paint, x: number, z: number, w: number, d: number, tops: number[], rand: () => number): void {
  const along = w > d
  const long = Math.max(w, d)
  const thick = Math.min(w, d)
  const high = Math.max(...tops)
  for (let c = 0; c < Math.ceil(high / 0.46); c++) {
    let o = -long / 2 - (c % 2) * 0.45
    while (o < long / 2) {
      const len = 0.75 + rand() * 0.45
      const from = Math.max(o, -long / 2)
      const to = Math.min(o + len, long / 2)
      const mid = (from + to) / 2
      const u = Math.min(tops.length - 1.001, Math.max(0, ((mid + long / 2) / long) * tops.length - 0.5))
      const k = Math.floor(u)
      const top = tops[k] + ((tops[k + 1] ?? tops[k]) - tops[k]) * (u - k) + (rand() - 0.5) * 0.55
      o += len
      if (to - from < 0.12 || c * 0.46 + 0.3 > top) continue
      const loose = c * 0.46 + 0.9 > top ? 0.16 : 0.02
      const size: [number, number, number] = [to - from - 0.02, 0.45, thick * (0.9 + rand() * 0.14)]
      b.box(paint, ...size, { p: [x + (along ? mid : (rand() - 0.5) * loose), c * 0.46 + 0.22, z + (along ? (rand() - 0.5) * loose : mid)], r: [(rand() - 0.5) * loose, (along ? 0 : Math.PI / 2) + (rand() - 0.5) * loose, (rand() - 0.5) * loose], vary: 0.16, round: loose > 0.1 ? 0.05 : 0 })
    }
  }
}

const both = (list: [number, number][]): [number, number][] => list.flatMap(([x, z]): [number, number][] => (x ? [[x, z], [-x, z]] : [[x, z]]))
const VILLAGE = both([[0, 54], [0, 46], [0, 38], [0, 31], [0, 26], [4, 24], [6, 20], [4, 15], [0, 12], [0, 6], [0, 0], [0, -6], [0, -9.5], [0, -12], [0, -15], [0, -20], [0, -26], [0, -33], [0, -37], [10, 40], [23, 40], [24, 27], [10, 26], [10, 9], [22, 9], [24, -5], [9, -7], [11, -16], [11, -27], [12, -36], [14, -38], [14.5, -30], [30, 40], [30, 20], [30, 4]])
const grid = (z0: number) => Array.from({ length: 12 * 18 }, (_, i): [number, number] => [-33 + (i % 12) * 6, z0 + Math.floor(i / 12) * 6]).filter(([, z]) => z < 56)
const NAV: Partial<Record<Era, [number, number][]>> = {
  past: VILLAGE,
  future: VILLAGE,
  ancient: both([[0, 54], [0, 46], [0, 38], [0, 30], [0, 22], [0, 14], [0, 6], [0, -1], [3, -5], [0, -9], [0, -13], [0, -17], [11, 42], [11, 34], [11, 27], [11, 7], [11, 0], [20, 46], [21, 36], [21, 28], [21, 14], [21, 4], [22, -5], [29, 46], [30, 32], [30, 18], [30, 4], [5, 34], [5, 18], [5, 2]]).concat(grid(-6)),
  temple: both([[0, -9], [0, -13], [0, -17], [0, -24], [0, -32], [0, -38], [0, -41], [4, -20], [12, -18], [13, -24], [12.5, -30], [13, -36], [12, -41], [4, -30], [4, -37]]),
  frozen: [[4, 52], [2, 44], [-12, 46], [-26, 46], [22, 46], [11, 38], [11, 33], [11, 27], [2, 24], [-6, 20], [-22, 24], [22, 22], [26, 18], [-11, 17], [-11, 13], [-11, 9], [-20, 4], [-4, 5], [2, 2], [12, 6], [24, 4], [0, -3], [0, -8], [0, -12], [0, -16]],
  palace: both([[0, -9], [0, -13], [0, -17], [0, -24], [0, -32], [0, -39], [5, -20], [5, -30], [13, -18], [13.5, -24], [13.5, -32], [13, -40], [6, -42]]),
  city: both([[0, 54], [0, 46], [0, 38], [0, 31], [0, 24], [0, 16], [0, 8], [0, 3], [0, -4], [0, -8], [0, -12], [0, -16], [5, 31], [12, 31], [22, 31], [29, 31], [5, 5.5], [12, 5.5], [22, 5.5], [29, 5.5], [29, 18], [29, 44], [29, -4], [5, 44], [5, 18], [5, -5]]),
  field: grid(-46),
  spire: both([[0, -9], [0, -13], [0, -17], [0, -24], [0, -32], [0, -40], [5, -20], [5, -30], [13, -17], [13.5, -27], [13, -40]]),
}

const NEEDS: Record<Era, (Scan | Prop)[]> = {
  past: ['stone', 'rock', 'wood', 'plaster', 'thatch', 'slate', 'bark', 'dirt', 'grass', 'cobble', 'rocks', 'barrel', 'crate', 'bucket', 'basket', 'lantern', 'door', 'pit', 'stump', 'log'],
  future: ['stone', 'rock', 'wood', 'plaster', 'thatch', 'slate', 'bark', 'dirt', 'grass', 'cobble', 'rocks', 'barrel', 'crate', 'bucket', 'basket', 'lantern', 'door', 'pit', 'stump', 'log', 'chest'],
  ancient: ['stone', 'sandstone', 'flagstone', 'rock', 'sand', 'wood', 'bark', 'plaster', 'rocks', 'palm', 'basket', 'crate', 'sphinx', 'relief'],
  temple: ['stone', 'sandstone', 'flagstone', 'rock', 'sand', 'wood', 'bark', 'plaster', 'rocks', 'palm', 'basket', 'crate', 'sphinx', 'relief'],
  frozen: ['stone', 'rock', 'snow', 'wood', 'bark', 'rocks', 'stump', 'log', 'crate', 'barrel'],
  palace: ['stone', 'rock', 'snow', 'wood', 'bark', 'rocks', 'chest'],
  city: ['stone', 'panel', 'wood', 'bark', 'rocks', 'car'],
  spire: ['stone', 'panel', 'wood', 'bark', 'rocks'],
  field: ['stone', 'sandstone', 'scorched', 'dirt', 'rock', 'wood', 'bark', 'panel', 'plaster', 'rocks', 'stump', 'log', 'cannon', 'barrel', 'crate', 'sphinx', 'relief', 'car'],
  final: ['stone', 'rock', 'wood', 'bark', 'rocks'],
}

export async function prepareWorld(era: Era): Promise<void> {
  const { photo, land } = MOODS[era]
  await Promise.all([prepareSurfaces(NEEDS[era]), loadSky(photo), loadSky('overcast_soil'), land && loadLand(land.photo)])
}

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
        vertexShader: 'varying vec2 p; varying vec3 eye; void main(){ p = position.xy / 2.05; vec4 w = modelMatrix * vec4(position, 1.0); eye = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz - position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `varying vec2 p; varying vec3 eye; uniform float time, open; uniform vec3 color;
          float hh(vec2 q){ return fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5453); }
          float nn(vec2 q){ vec2 i = floor(q), f = fract(q); f = f * f * (3.0 - 2.0 * f); return mix(mix(hh(i), hh(i + vec2(1, 0)), f.x), mix(hh(i + vec2(0, 1)), hh(i + vec2(1, 1)), f.x), f.y); }
          void main(){ float r = length(p); vec3 v = normalize(eye); float body = 0.0; float edge = smoothstep(1.0, 0.9, r);
          for (int i = 0; i < 9; i++) { float d = float(i) * 0.24; vec2 q = p - v.xy / max(abs(v.z), 0.25) * d * 0.55; float qr = length(q); float qa = atan(q.y, q.x) + time * (0.9 - d * 0.22) + (1.0 - qr) * (2.4 + d);
            vec2 u = vec2(cos(qa), sin(qa)) * (qr * 3.2 + d * 0.6); float c = nn(u * 1.5 + d * 7.0 - time * 0.35) * 0.6 + nn(u * 3.7 - time * 0.6) * 0.4;
            body += pow(c, 2.6) * (1.55 - d * 0.55) * smoothstep(1.35, 0.35, qr); }
          body = body * 0.42 + pow(r, 6.0) * 0.9 + 0.12;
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
  mood: Mood
  boxes: Box[] = []
  rounds: Round[] = []
  portal: Portal | null = null
  arena = false
  flames: Flame[] = []
  fires!: Fires
  private smokes: Flame[] = []
  readonly skyDome: THREE.Mesh
  private focus = { value: new THREE.Vector3() }
  private mists: THREE.Object3D[] = []
  private castles: Partial<Record<Castle, { group: THREE.Group; boxes: Box[]; rounds: Round[] }>> = {}
  private castle: Castle | null = null
  private merged: { key: string; value: [Box[], Round[]] } | null = null
  private links: { key: string; near: number[][] } | null = null
  private falling = 0
  private skyTime = { value: 0 }
  private skyMix = { cloud: { value: 0.3 }, sunlit: { value: 1 }, flash: { value: 0 } }
  private gears: { mesh: THREE.Object3D; speed: number }[] = []
  private floaters: THREE.Object3D[] = []

  constructor(readonly era: Era, castle: Castle, tufts: number, private flameSteps = 14) {
    this.mood = MOODS[era]
    this.sunDir.set(...this.mood.sun).normalize()
    const [hr, hg, hb] = HORIZON[this.mood.photo]
    this.mood = { ...this.mood, fogColor: new THREE.Color(hr, hg, hb).multiply(new THREE.Color(this.mood.tint)).multiplyScalar(this.mood.gain * 0.92).getHex() }
    this.skyDome = this.sky()
    if (era === 'final') this.buildArena()
    else if (era !== 'past' && era !== 'future') {
      this.ground()
      const { flames, smokes } = buildRealm(this)
      this.flames = flames
      this.smokes = smokes
      if (era === 'spire') this.machinery()
    } else {
      this.ground()
      this.village(era, castle)
      for (const c of era === 'past' ? (['stood', 'fallen'] as const) : [castle]) this.buildCastle(c)
      this.setCastle(castle)
      if (tufts) this.group.add(grassField(tufts, this.grassMask(), this.focus, era === 'future'))
    }
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4
      const m = mist(this.mood.mist, era === 'future' ? 0.2 : era === 'final' ? 0.1 : era === 'frozen' || era === 'palace' ? 0.16 : era === 'field' ? 0.2 : 0.09)
      m.position.set(Math.sin(a) * (12 + i * 3), era === 'final' ? -3 + (i % 3) : 1.4, Math.cos(a) * (14 + i * 3))
      m.scale.set(26, era === 'future' ? 7 : 5, 1)
      this.group.add(m)
      this.mists.push(m)
    }
    this.kindle()
  }

  kindle(): void {
    this.fires?.dispose()
    const extra = this.castle === 'stood' && this.era === 'future' ? [-6, 6].flatMap((x) => [-18, -30].map((z) => ({ x, y: 1.1, z, s: 0.62 }))) : []
    this.fires = new Fires(this.flames.concat(extra), this.smokes, this.flameSteps, this.era === 'field' ? 0x2c2624 : this.era === 'future' ? 0x4d5464 : 0x6f675f)
    this.group.add(this.fires.group)
  }

  light(x: number, z: number): void {
    this.flames.push({ x, y: 1.2, z, s: 0.7 })
    this.kindle()
  }

  dispose(): void {
    this.fires.dispose()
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

  machinery(): void {
    const steel: Paint = { hex: 0xaab4c8, mat: 'steel' }
    const dark: Paint = { hex: 0x566076, mat: 'panel' }
    const wheel = (r: number, teeth: number, tone: number) => {
      const b = new Builder(teeth)
      b.add(new THREE.TorusGeometry(r, r * 0.09, 8, 80), steel, { s: [1, 1, 1.5] }).torus(dark, r * 0.8, r * 0.04, { seg: 64 }).torus(lamp(tone), r * 0.9, r * 0.018, { p: [0, 0, r * 0.12], seg: 80 })
      b.cyl(dark, r * 0.26, r * 0.26, r * 0.34, 32, { r: [Math.PI / 2, 0, 0] }).ball(lamp(tone), r * 0.11, { p: [0, 0, r * 0.2], s: [1, 1, 0.5] }, 20)
      for (let i = 0; i < teeth; i++) b.box(steel, r * 0.14, r * 0.2, r * 0.24, { p: [Math.sin((i / teeth) * 6.283) * r * 1.13, Math.cos((i / teeth) * 6.283) * r * 1.13, 0], r: [0, 0, -(i / teeth) * 6.283], round: r * 0.02 })
      for (let i = 0; i < 6; i++) b.box(steel, r * 0.12, r * 0.62, r * 0.1, { p: [Math.sin(i * 1.0472) * r * 0.54, Math.cos(i * 1.0472) * r * 0.54, 0], r: [0, 0, -i * 1.0472], round: r * 0.02 })
      return b.group(surface, false)
    }
    for (const [x, y, z, r, turn, speed, tone] of [
      [0, 7.6, -45.4, 3.9, 0, 0.22, 0xff4f9a], [-6.9, 5.2, -45.3, 2.5, 0, -0.34, 0x37d6ff], [6.9, 5.2, -45.3, 2.5, 0, -0.34, 0x37d6ff], [-4.2, 11.4, -45.5, 1.7, 0, -0.5, 0x37d6ff], [4.2, 11.4, -45.5, 1.7, 0, -0.5, 0x37d6ff],
      [-16.5, 6.4, -24, 2.7, 1.5708, 0.3, 0xff4f9a], [-16.4, 4.6, -29.1, 2, 1.5708, -0.4, 0x37d6ff], [16.5, 6.4, -34, 2.7, -1.5708, 0.3, 0xff4f9a], [16.4, 4.6, -28.9, 2, -1.5708, -0.4, 0x37d6ff],
    ]) {
      const holder = new THREE.Group()
      const g = wheel(r, Math.round(r * 7), tone)
      holder.position.set(x, y, z)
      holder.rotation.y = turn
      holder.add(g)
      this.group.add(holder)
      this.gears.push({ mesh: g, speed })
    }
    const b = new Builder(12)
    for (const s of [-1, 1]) for (const z of [-21, -34]) b.tube(dark, [[s * 9, 8.8, z], [s * 7.5, 11.2, z], [s * 3.6, 12.6, z], [0, 13, z]], 0.34, { sides: 8, steps: 16 })
    b.torus(dark, 4.2, 0.34, { p: [0, 12.4, -28], r: [Math.PI / 2, 0, 0], seg: 60 }).torus(lamp(0x37d6ff), 4.2, 0.09, { p: [0, 12.02, -28], r: [Math.PI / 2, 0, 0], seg: 70 }).torus(lamp(0xff4f9a), 3.4, 0.05, { p: [0, 12.1, -28], r: [Math.PI / 2, 0, 0], seg: 60 })
    for (let k = 0; k < 4; k++) b.cyl(dark, 0.09, 0.09, 6, 8, { p: [Math.sin(k * 1.5708) * 4.2, 15.4, -28 + Math.cos(k * 1.5708) * 4.2] })
    this.group.add(b.group(surface, false))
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
    this.fires.update(dt, AIR.force.value, focus)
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
    if (this.era === 'frozen' || this.era === 'palace') return this.paved(x, z) > 0.4 ? 'stone' : 'snow'
    if (AIR.snow.value > 0.45 && !this.arena) return 'snow'
    if (this.arena) return 'stone'
    const p = this.paved(x, z)
    if (p > 0.3) return AIR.wet.value > 0.5 && Math.sin(x * 1.7 + z) > 0.2 ? 'wet' : 'stone'
    if (AIR.wet.value > 0.5) return 'wet'
    return p > -0.6 || this.era === 'ancient' || this.era === 'field' ? 'dirt' : 'grass'
  }

  get braziers(): { x: number; z: number }[] {
    return this.fires.spots.filter((f) => f.s > 0.3)
  }

  setSky(cloud: number, sunlit: number, flash: number): void {
    this.skyMix.cloud.value = cloud
    this.skyMix.sunlit.value = sunlit
    this.skyMix.flash.value = flash
  }

  private solids(): [Box[], Round[]] {
    const c = this.castle && this.castles[this.castle]
    if (!c) return [this.boxes, this.rounds]
    const key = `${this.castle}|${this.boxes.length}|${this.rounds.length}`
    if (this.merged?.key !== key) this.merged = { key, value: [this.boxes.concat(c.boxes), this.rounds.concat(c.rounds)] }
    return this.merged.value
  }

  open(ax: number, az: number, bx: number, bz: number, pad = 0.36): boolean {
    if (this.clearance(ax, 0.2, az, bx, 0.2, bz, pad) < 1) return false
    const dx = bx - ax
    const dz = bz - az
    const l = dx * dx + dz * dz || 1
    return !this.solids()[1].some((c) => {
      const t = ((c.x - ax) * dx + (c.z - az) * dz) / l
      return t > 0 && t < 1 && Math.hypot(ax + dx * t - c.x, az + dz * t - c.z) < c.r + pad
    })
  }

  route(ax: number, az: number, bx: number, bz: number): [number, number] {
    const nodes = NAV[this.era]
    if (!nodes || this.open(ax, az, bx, bz, 0.08)) return [bx, bz]
    const key = `${this.castle}|${this.boxes.length}|${this.rounds.length}`
    if (this.links?.key !== key) {
      this.links = { key, near: nodes.map((a, i) => nodes.flatMap((b, j) => (i !== j && Math.hypot(a[0] - b[0], a[1] - b[1]) < (this.era === 'field' ? 9 : this.era === 'ancient' ? 13 : 24) && this.open(a[0], a[1], b[0], b[1]) ? [j] : []))) }
    }
    const cost = nodes.map(([x, z]) => (this.open(bx, bz, x, z) ? Math.hypot(x - bx, z - bz) : Infinity))
    const onward = nodes.map((): [number, number] => [bx, bz])
    const closest = (x: number, z: number) => nodes.reduce((m, n, i) => (Math.hypot(n[0] - x, n[1] - z) < Math.hypot(nodes[m][0] - x, nodes[m][1] - z) ? i : m), 0)
    if (cost.every((c) => c === Infinity)) {
      const k = closest(bx, bz)
      cost[k] = Math.hypot(nodes[k][0] - bx, nodes[k][1] - bz)
    }
    const done = new Set<number>()
    for (;;) {
      let k = -1
      for (let i = 0; i < nodes.length; i++) if (!done.has(i) && cost[i] < Infinity && (k < 0 || cost[i] < cost[k])) k = i
      if (k < 0) break
      done.add(k)
      for (const j of this.links.near[k]) {
        const c = cost[k] + Math.hypot(nodes[k][0] - nodes[j][0], nodes[k][1] - nodes[j][1])
        if (c >= cost[j]) continue
        cost[j] = c
        onward[j] = nodes[k]
      }
    }
    let best = -1
    let least = Infinity
    nodes.forEach(([x, z], i) => {
      const d = Math.hypot(x - ax, z - az)
      if (d + cost[i] >= least || !this.open(ax, az, x, z, 0.08)) return
      least = d + cost[i]
      best = i
    })
    if (best < 0) best = closest(ax, az)
    return Math.hypot(nodes[best][0] - ax, nodes[best][1] - az) < 0.7 ? onward[best] : nodes[best]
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

  solid(x: number, z: number, w: number, d: number, h: number): void {
    this.boxes.push({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, h })
  }

  private sky(): THREE.Mesh {
    const m = this.mood
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(240, 32, 20),
      new THREE.ShaderMaterial({
        uniforms: {
          photo: { value: sky(m.photo) },
          storm: { value: sky('overcast_soil') },
          tint: { value: new THREE.Color(m.tint).multiplyScalar(m.gain) },
          gloom: { value: new THREE.Color(m.tint).lerp(new THREE.Color(0xffffff), 0.45).multiplyScalar(0.3 + m.gain * 0.36) },
          place: { value: new THREE.Vector4(Math.atan2(this.sunDir.x, this.sunDir.z), THREE.MathUtils.radToDeg(Math.asin(this.sunDir.y)), skyAzimuth(m.photo) / 360, SKIES[m.photo]) },
          glow: { value: new THREE.Color(m.sunColor) },
          sun: { value: this.sunDir },
          time: this.skyTime,
          ground: { value: new THREE.Color(m.ground) },
          stars: { value: m.stars },
          ...(m.land && {
            range: { value: land(m.land.photo) },
            rise: { value: new THREE.Vector2(LANDS[m.land.photo], m.land.turn) },
            earth: { value: new THREE.Color(m.land.tint).multiplyScalar(m.land.gain) },
            haze: AIR.haze, murk: AIR.murk, uSnow: AIR.snow,
          }),
          ...this.skyMix,
        },
        defines: m.land ? { LAND: '' } : {},
        vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `varying vec3 d; uniform sampler2D photo, storm; uniform vec3 tint, gloom, glow, sun, ground; uniform vec4 place; uniform float time, stars, cloud, sunlit, flash;
          #ifdef LAND
          uniform sampler2D range; uniform vec2 rise; uniform vec3 earth, haze; uniform float murk, uSnow;
          #endif
          float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
            return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
          vec3 decode(vec3 e){ e = pow(e, vec3(1.4)); return 0.6 * e / max(vec3(0.03), 1.0 - e); }
          void main(){ vec3 v = normalize(d); float el = degrees(asin(clamp(v.y, -1.0, 1.0))); float az = atan(v.x, v.z) / 6.2831853;
            float lifted = el < place.y ? el * place.w / place.y : place.w + (el - place.y) * (90.0 - place.w) / (90.0 - place.y);
            vec3 clear = decode(texture2D(photo, vec2(az - place.x / 6.2831853 + place.z, 1.0 - (90.0 - max(lifted, -7.0)) / 98.0)).rgb) * tint;
            vec3 heavy = decode(texture2D(storm, vec2(az + time * 0.0016, 1.0 - (90.0 - max(el, -7.0)) / 98.0)).rgb);
            float lum = dot(heavy, vec3(0.333));
            float w = smoothstep(0.4, 0.95, cloud);
            float s = max(dot(v, sun), 0.0);
            clear += glow * (pow(s, 1600.0) * 26.0 + pow(s, 90.0) * 0.55 + pow(s, 9.0) * 0.16) * sunlit * sunlit;
            clear *= mix(0.6, 1.0, sunlit);
            vec2 g = v.xz / (abs(v.y) + 0.4) * 90.0;
            clear += vec3(0.9, 0.95, 1.0) * step(0.994, h(floor(g))) * smoothstep(0.15, 0.5, v.y) * stars * h(floor(g) + 3.0);
            vec3 c = mix(clear, heavy * gloom * (0.75 + sunlit * 0.5), w);
            c += vec3(0.75, 0.85, 1.2) * flash * (0.15 + lum * 1.6);
            #ifdef LAND
            float up = (el + 7.0) / (rise.x + 7.0);
            vec4 far = texture2D(range, vec2(az + rise.y, clamp(up, 0.004, 0.996)));
            far.a *= smoothstep(1.0, 0.985, up);
            vec3 hill = decode(far.rgb) * earth * mix(0.3, 1.0, sunlit);
            hill = mix(hill, vec3(0.82, 0.9, 1.05) * (0.12 + dot(hill, vec3(0.5))), uSnow * 0.72);
            hill += vec3(0.6, 0.7, 1.0) * flash * 0.25;
            float air = 1.0 - exp(-murk * mix(95.0, 34.0, smoothstep(0.0, 20.0, el)));
            hill = mix(hill, mix(haze, c, smoothstep(2.0, 22.0, el) * 0.6), clamp(air, 0.0, 0.97));
            c = mix(c, hill, far.a);
            #endif
            c = mix(c, ground * mix(0.45, 1.0, sunlit), smoothstep(0.0, -0.2, v.y));
            gl_FragColor = vec4(c, 1.0);
          }`,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
      }),
    )
    mesh.frustumCulled = false
    mesh.renderOrder = 2
    this.group.add(mesh)
    return mesh
  }

  rim(x: number, z: number): number {
    const high = this.mood.land?.rim ?? 0
    const edge = Math.max(Math.abs(x) - 37, Math.abs(z - 4) - 56, 0)
    if (!edge || !high) return 0
    return Math.min(edge * high * 0.05, high) + (Math.sin(x * 0.31) * Math.cos(z * 0.23) + Math.sin(x * 0.11 + z * 0.17)) * Math.min(edge * 0.05, high * 0.24)
  }

  private paved(x: number, z: number): number {
    if (this.era === 'city' || this.era === 'spire') return 9
    if (this.era === 'field') return 0.4 + Math.sin(x * 0.21) * Math.cos(z * 0.17) * 1.6
    if (this.era === 'ancient' || this.era === 'temple') return Math.max(4.6 - Math.abs(x) + (z > 62 ? -9 : 0), Math.min(18 - Math.abs(x), z < -9 && z > -47 ? 9 : -9))
    if (this.era === 'frozen' || this.era === 'palace') return Math.max(Math.min(18 - Math.abs(x), z < -11 && z > -47 ? 9 : -9), 7 - Math.hypot(x * 0.55, z - 23), 5 - Math.hypot(x * 0.6, z - 1))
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
    const line = (from: number, to: number, step: number) => {
      const out: number[] = []
      for (let v = from; v < to; v += step) out.push(v)
      return out
    }
    const xs = [...line(-130, -44, 8.6), ...line(-44, 44, 1.3), ...line(44, 131, 8.6)]
    const zs = [...line(-130, -56, 8.2), ...line(-56, 64, 1.3), ...line(64, 131, 8.2)]
    const g = new THREE.PlaneGeometry(1, 1, xs.length - 1, zs.length - 1)
    const p = g.getAttribute('position') as THREE.BufferAttribute
    for (let i = 0; i < p.count; i++) p.setXYZ(i, xs[i % xs.length], 0, zs[Math.floor(i / xs.length)])
    const uv = g.getAttribute('uv') as THREE.BufferAttribute
    const mix = new Float32Array(p.count)
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i)
      const z = p.getZ(i)
      p.setY(i, this.rim(x, z))
      uv.setXY(i, x, z)
      mix[i] = clamp(this.paved(x, z) * 0.45 + 0.5, 0, 1)
    }
    g.setAttribute('paved', new THREE.BufferAttribute(mix, 1))
    g.computeVertexNormals()
    const desert = this.era === 'ancient' || this.era === 'temple'
    const cold = this.era === 'frozen' || this.era === 'palace'
    const tech = this.era === 'city' || this.era === 'spire'
    const field = this.era === 'field'
    const layers: [Surface & Scan, Surface & Scan, Surface] = desert ? ['sand', 'sand', 'flagstone'] : cold ? ['snow', 'snow', 'ice'] : tech ? ['panel', 'panel', 'panel'] : field ? ['scorched', 'dirt', 'dirt'] : ['grass', 'dirt', 'cobble']
    const [base, worn, laid] = layers.map((l) => mapsOf(l))
    const size = layers.map((l) => (l in SCANS ? SCANS[l as Scan] : 5))
    const mat = new THREE.MeshStandardMaterial({ map: base.map, normalMap: base.normalMap, roughness: 1 })
    pack(mat)
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, {
        cobbleMap: { value: laid.map }, cobbleN: { value: laid.normalMap }, dirtMap: { value: worn.map }, dirtN: { value: worn.normalMap },
        grassTint: { value: new THREE.Color(m.grass) }, pathTint: { value: new THREE.Color(m.path) },
        wet: AIR.wet, uSnow: AIR.snow,
      })
      sh.vertexShader = sh.vertexShader
        .replace('void main() {', 'attribute float paved; varying float vPaved; varying vec2 vGround;\nvoid main() {\n vPaved = paved; vGround = position.xz;')
      sh.fragmentShader = sh.fragmentShader
        .replace('void main() {', `uniform sampler2D cobbleMap, cobbleN, dirtMap, dirtN; uniform vec3 grassTint, pathTint; uniform float wet, uSnow; varying float vPaved; varying vec2 vGround;
          #define H(q) fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5453)
          float gn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
            return mix(mix(H(i), H(i + vec2(1, 0)), f.x), mix(H(i + vec2(0, 1)), H(i + vec2(1, 1)), f.x), f.y); }
          vec3 spread(sampler2D t, vec2 uv, float k){ vec3 a = vec3(0.0), b = vec3(0.0); if (k < 1.0) a = texture2D(t, uv).rgb; if (k > 0.0) b = texture2D(t, uv * 0.61 + 0.37).rgb; return mix(a, b, k); }
          void main() {
          vec2 gu = vGround / ${size[0].toFixed(2)}; vec2 du = vGround / ${size[1].toFixed(2)}; vec2 cu = vGround / ${size[2].toFixed(2)};
          float swap = smoothstep(0.35, 0.65, gn(vGround * 0.21 + 3.0));
          float broad = gn(vGround * 0.35) * 0.6 + gn(vGround * 1.7) * 0.4;
          float lean = vPaved + (broad - 0.5) * 0.55;
          float room = ${tech ? '1.0' : 'smoothstep(0.24, 0.46, gn(vGround * 0.22 + 7.0) + 0.22)'};
          vec3 cobbleC = vec3(0.6), dirtC = vec3(0.6), baseC = vec3(0.6); vec3 cobbleR = vec3(0.5, 0.5, 0.8), dirtR = cobbleR, baseR = cobbleR;
          if (lean > 0.03 && room > 0.0) { cobbleC = texture2D(cobbleMap, cu).rgb; cobbleR = texture2D(cobbleN, cu).rgb; }
          bool covered = room >= 1.0 && lean - 0.3 + (cobbleC.g - 0.6) * 0.9 >= 0.78;
          if (lean > 0.12 && !covered) { dirtC = spread(dirtMap, du, swap); dirtR = spread(dirtN, du, swap); }
          float edge = lean + (dirtC.g - 0.6) * 0.5;
          float wDirt = smoothstep(0.32, 0.52, edge);
          float wCobble = smoothstep(0.6, 0.78, edge + (cobbleC.g - 0.6) * 0.9) * room;
          if ((wDirt < 1.0 && !covered) || uSnow > 0.0) { baseC = spread(map, gu, swap); baseR = spread(normalMap, gu, swap); }
          float puddle = wet > 0.0 ? wet * smoothstep(0.6, 0.7, gn(vGround * 0.28 + 20.0) - (cobbleC.g - 0.6) * 0.12 * wCobble) * wDirt : 0.0;`)
        .replace('#include <map_fragment>', `vec3 gc = baseC * grassTint * (0.8 + broad * 0.42);
          ${this.era === 'past' || this.era === 'future' ? 'float meadow = smoothstep(0.15, 0.95, clamp((0.5 - vPaved) * 1.56 + 0.2, 0.0, 1.0)) * smoothstep(41.0, 37.0, abs(vGround.x)); gc *= mix(vec3(1.0), vec3(0.62, 0.6, 0.5), meadow);' : ''}
          vec3 dc = dirtC * pathTint * 0.92;
          vec3 cc = cobbleC * pathTint * 1.08;
          diffuseColor.rgb = mix(mix(gc, dc, wDirt), cc, wCobble) * (1.0 - puddle * 0.6) * (1.0 - wet * 0.34);
          float drift = smoothstep(0.75 - uSnow * 0.62, 0.95 - uSnow * 0.62, broad + (baseC.g - 0.55) * 0.6) * smoothstep(0.02, 0.3, uSnow) * (1.0 - wCobble * 0.35);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.82, 0.88, 0.98), drift);`)
        .replace('#include <roughnessmap_fragment>', `float roughnessFactor = mix(mix(baseR.b, dirtR.b, wDirt), ${cold ? '0.14 + (1.0 - cobbleC.g) * 0.4' : tech ? 'cobbleR.b * 0.62' : 'cobbleR.b'}, wCobble) * (1.0 - wet * 0.42);
          roughnessFactor = mix(roughnessFactor, 0.05, puddle);`)
        .replace('#include <normal_fragment_maps>', THREE.ShaderChunk.normal_fragment_maps.replace('vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;', `vec3 mapN = mix(mix(baseR, dirtR, wDirt), cobbleR, wCobble) * 2.0 - 1.0;
          mapN.xy *= 1.0 - max(puddle * 0.95, drift * 0.6);`))
    }
    const mesh = new THREE.Mesh(g, mat)
    mesh.receiveShadow = true
    mesh.renderOrder = 1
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
          ruin(b, DARK_STONE, x + dx, z + dz, ww, dd, [h, h * (0.4 + rand() * 0.6), h * (0.5 + rand() * 0.7)], rand)
          this.solid(x + dx, z + dz, ww, dd, h)
        }
        b.box(TIMBER, 0.3, 3.8, 0.3, { p: [x - w / 2, 1.8, z - d / 2], r: [0.1, 0, 0.12] })
        b.box(TIMBER, 0.3, w * 0.9, 0.3, { p: [x, 1.4, z], r: [0.3, 0.4, 1.2] })
        for (let k = 0; k < 4; k++) b.rock(DARK_STONE, 0.4 + rand() * 0.4, { p: [x + (rand() - 0.5) * w, 0.2, z + (rand() - 0.5) * d] })
        return
      }
      const wall: Paint = era === 'past' ? PLASTER : { hex: 0xa9a49c, mat: 'plaster' }
      const roof: Paint = era === 'past' ? (i % 2 ? THATCH : { hex: 0xa8745c, mat: 'slate' }) : { hex: 0x6b7488, mat: 'slate' }
      b.box(STONE, w + 0.3, 0.7, d + 0.3, { p: [x, 0.35, z], vary: 0.12 })
      b.box(wall, w, 3.1, d, { p: [x, 1.9, z] })
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(TIMBER, 0.26, 3.3, 0.26, { p: [x + (sx * w) / 2, 1.9, z + (sz * d) / 2] })
      for (const sz of [-1, 1]) {
        b.box(TIMBER, w, 0.2, 0.12, { p: [x, 2.1, z + (sz * d) / 2] })
        b.box(TIMBER, 0.18, 2.3, 0.1, { p: [x - w * 0.22, 2.5, z + (sz * d) / 2 + sz * 0.02], r: [0, 0, 0.6] })
        b.box(TIMBER, 0.18, 2.3, 0.1, { p: [x + w * 0.22, 2.5, z + (sz * d) / 2 + sz * 0.02], r: [0, 0, -0.6] })
      }
      b.prism(wall, w, 2.3, d - 0.1, { p: [x, 3.4, z] })
      const back = x - (facing * w) / 2
      for (const sz of [-1, 1]) {
        const face = z + sz * (d / 2 + 0.015)
        b.box(TIMBER, w + 0.1, 0.22, 0.13, { p: [x, 3.42, face] }).box(TIMBER, w + 0.1, 0.2, 0.13, { p: [x, 0.8, face] })
        b.box(TIMBER, 0.2, 2.6, 0.11, { p: [x, 2.1, face] }).box(TIMBER, 0.18, 1.9, 0.11, { p: [x, 4.35, face - sz * 0.03] })
        for (const e of [-1, 1]) b.box(TIMBER, 0.16, 1.25, 0.1, { p: [x + e * w * 0.2, 4.0, face - sz * 0.03], r: [0, 0, e * 0.72] })
      }
      for (const [px, near] of [[back, true], [x + (facing * w) / 2, false]] as const) {
        const out = near ? -facing : facing
        b.box(TIMBER, 0.12, 0.2, d + 0.1, { p: [px + out * 0.015, 3.38, z] }).box(TIMBER, 0.12, 0.18, d + 0.1, { p: [px + out * 0.015, 0.8, z] })
        if (!near) continue
        b.box(TIMBER, 0.11, 0.18, d, { p: [px + out * 0.01, 2.1, z] })
        for (const e of [-0.25, 0.02, 0.27]) b.box(TIMBER, 0.11, 2.6, 0.18, { p: [px + out * 0.01, 2.1, z + e * d] })
        for (const e of [-1, 1]) b.box(TIMBER, 0.1, 1.55, 0.15, { p: [px + out * 0.005, 1.45, z + e * d * 0.38], r: [e * 0.75, 0, 0] })
      }
      const slope = Math.atan2(2.3, w / 2)
      const len = Math.hypot(w / 2, 2.3) + 0.9
      for (const s of [-1, 1]) {
        b.box(roof, len, 0.28, d + 1.2, { p: [x + s * (w / 4 + 0.2), 4.55 - 0.02, z], r: [0, 0, -s * slope], vary: 0.08 })
      }
      b.box(TIMBER, 0.4, 0.24, d + 1.4, { p: [x, 5.82, z] })
      b.box(STONE, 0.9, 3.2, 0.9, { p: [x - facing * w * 0.3, 5, z - d * 0.28], vary: 0.12 })
      const fx = x + (facing * w) / 2
      b.box({ hex: 0x6a4527, mat: 'wood' }, 0.14, 2.1, 1.2, { p: [fx + facing * 0.05, 1.55, z] })
      for (const e of [-0.72, 0.72]) b.box(TIMBER, 0.34, 2.4, 0.2, { p: [fx + facing * 0.14, 1.7, z + e] })
      b.box(TIMBER, 0.42, 0.24, 1.75, { p: [fx + facing * 0.16, 2.88, z] })
      b.prism(roof, 2.2, 0.62, 1.1, { p: [fx + facing * 0.5, 3.02, z], r: [0, Math.PI / 2, 0] })
      for (const y of [1, 2.1]) b.box(IRON, 0.05, 0.07, 0.95, { p: [fx + facing * 0.13, y, z] })
      b.torus(IRON, 0.07, 0.013, { p: [fx + facing * 0.15, 1.5, z + 0.42], r: [0, Math.PI / 2, 0], seg: 12 })
      b.box(STONE, 1, 0.28, 1.6, { p: [fx + facing * 0.4, 0.14, z] })
      for (const dz of [-d * 0.3, d * 0.3]) {
        for (const e of [-1, 1]) {
          b.box(TIMBER, 0.24, 1.2, 0.14, { p: [fx + facing * 0.1, 2.2, z + dz + e * 0.52] })
          b.box(TIMBER, e > 0 ? 0.26 : 0.42, 0.14, 1.3, { p: [fx + facing * (e > 0 ? 0.11 : 0.18), 2.2 + e * 0.52, z + dz] })
        }
        b.box({ hex: era === 'past' ? 0xd08a40 : 0xffa040, mat: 'pane' }, 0.05, 0.9, 0.92, { p: [fx - facing * 0.0, 2.2, z + dz] })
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
        for (let k = 0; k < 3; k++) {
          const bx = x - 0.9 + k * 0.9
          b.model('basket', { p: [bx, 0.9, z + (k % 2 ? 0.12 : -0.08)], r: [0, (rand() - 0.5) * 0.4, 0], s: [1.9, 1.7, 1.9] })
          for (let q = 0; q < 17; q++) b.ball({ hex: [0xa8321f, 0xd0982c, 0x86953a][k], mat: 'skin' }, 0.062 + rand() * 0.012, { p: [bx + (rand() - 0.5) * 0.5, 1.02 + (q > 11 ? 0.09 : 0) + rand() * 0.02, z + (k % 2 ? 0.12 : -0.08) + (rand() - 0.5) * 0.38], vary: 0.18 }, 7)
        }
        b.model('crate', { p: [x + 2.1, 0, z + 0.3], r: [0, 0.3, 0], s: [1.15, 1.15, 1.15] }).model('crate', { p: [x + 2.05, 0.39, z + 0.25], r: [0, 0.75, 0] })
        this.rounds.push({ x: x + 2.1, z: z + 0.3, r: 0.5 })
        this.solid(x, z, 2.9, 1.5, 1.2)
      }
      for (const [x, z] of [[-4.5, 38], [4.5, 38], [-4.5, 8], [4.5, 8]]) {
        b.cyl(TIMBER, 0.08, 0.1, 2.8, 6, { p: [x, 1.4, z] })
        b.box(TIMBER, 0.42, 0.06, 0.42, { p: [x, 2.76, z] })
        b.model('lantern', { p: [x, 2.79, z], s: [1.45, 1.45, 1.45], r: [0, x, 0] })
        this.flames.push({ x, y: 2.93, z, s: 0.14 })
        this.rounds.push({ x, z, r: 0.15 })
      }
    }
    this.rounds.push({ x: 0, z: 20, r: 1.45 })
    if (!empty) {
      b.model('bucket', { p: [1.72, 0, 20.9], s: [1.15, 1.15, 1.15] }).model('bucket', { p: [-0.5, 1.02, 21.05], r: [0, 1, 0] })
      b.model('pit', { p: [-9, 0.14, 20.4], s: [1.1, 1.1, 1.1] })
      for (let k = 0; k < 6; k++) b.tube({ hex: 0x4a3526, mat: 'bark' }, [[-9 + Math.sin(k * 1.05) * 0.42, 0.08, 20.4 + Math.cos(k * 1.05) * 0.42], [-9, 0.34, 20.4], [-9 - Math.sin(k * 1.05) * 0.1, 0.46, 20.4 - Math.cos(k * 1.05) * 0.1]], 0.055, { taper: 0.7, sides: 7 })
      this.flames.push({ x: -9, y: 0.16, z: 20.4, s: 0.62 })
      this.rounds.push({ x: -9, z: 20.4, r: 0.95 })
      b.model('log', { p: [-10.9, 0.1, 21.4], r: [0, 1.15, 0], s: [0.55, 0.55, 0.55] })
      this.rounds.push({ x: -10.9, z: 21.4, r: 0.6 })
    }
    for (let i = 0; i < 9; i++) {
      const x = (rand() < 0.5 ? -1 : 1) * (9.5 + rand() * 2)
      const z = -6 + rand() * 48
      if (this.boxes.some((q) => x > q.x0 - 1 && x < q.x1 + 1 && z > q.z0 - 1 && z < q.z1 + 1)) continue
      b.model('barrel', { p: [x, 0, z], r: [0, rand() * 6, 0], s: [1.12, 1.12, 1.12] })
      this.rounds.push({ x, z, r: 0.45 })
    }

    for (let i = 0; i < 26; i++) b.rock(era === 'past' ? ROCK : DARK_ROCK, 0.25 + rand() * 0.6, { p: [(rand() < 0.5 ? -1 : 1) * (6 + rand() * 28), 0.1, -8 + rand() * 62] })
    for (let i = 0; i < 46; i++) {
      const a = rand() * Math.PI * 2
      const d = 48 + rand() * 40
      if (this.rim(Math.sin(a) * d, Math.cos(a) * d + 4) < 0.25) continue
      b.rock(era === 'past' ? 0x8d877a : 0x6c6e7e, 1.2 + rand() * 2.4, { p: [Math.sin(a) * d, this.rim(Math.sin(a) * d, Math.cos(a) * d + 4) - 0.2, Math.cos(a) * d + 4], s: [1, 0.7, 1] }, true)
    }
    for (const s of [-1, 1]) for (let z = 43; z < 56; z += 2.6) {
      b.box(TIMBER, 0.16, 1.25, 0.16, { p: [s * 5.4, 0.6, z] })
      for (const y of [0.5, 0.95]) b.box(TIMBER, 0.07, 0.12, 2.7, { p: [s * 5.4, y, z + 1.3], r: [(rand() - 0.5) * 0.04, 0, 0] })
    }
    this.group.add(b.group(surface))
    this.forest(era === 'future', rand)
  }

  private forest(dead: boolean, rand: () => number): void {
    const plant = (x: number, z: number, s: number, tint: number, gain = 1): Plant => ({ x, y: this.rim(x, z), z, s, r: rand() * 6.28, tint: new THREE.Color(tint).multiplyScalar(gain) })
    const free = (x: number, z: number, gap: number) => !this.boxes.some((q) => x > q.x0 - gap && x < q.x1 + gap && z > q.z0 - gap && z < q.z1 + gap) && !this.rounds.some((c) => Math.hypot(c.x - x, c.z - z) < c.r + gap)
    const keep: [number, number][] = [[-29, 32], [27, 24], [-26, 8], [27, 27], [-27, 8]]
    const near: Plant[] = []
    for (let tries = 0; near.length < 16 && tries < 900; tries++) {
      const x = (rand() < 0.5 ? -1 : 1) * (22.5 + rand() * 11)
      const z = -7 + rand() * 61
      if (!free(x, z, 2.4) || near.some((o) => Math.hypot(o.x - x, o.z - z) < 5.2) || keep.some(([a, b]) => Math.hypot(a - x, b - z) < 5)) continue
      near.push(plant(x, z, 1.45 + rand() * 0.55, [0xe0a03c, 0xc8b048, 0xd97a30, 0x9fae48, 0xb8c050][near.length % 5]))
      this.rounds.push({ x, z, r: 0.42 })
    }
    const wood = new Builder(200)
    const bark: Paint = { hex: dead ? 0x8a8794 : 0xb09478, mat: 'bark' }
    wood.add(shape('trunk'), bark).add(shape('branches'), bark)
    for (const [mat, g] of wood.build()) this.group.add(plantOut(g, surface(mat), near.map((p) => ({ ...p, tint: new THREE.Color(1, 1, 1) })), true))
    if (!dead) this.group.add(plantOut(crown(rand), foliage('leaves'), near, true))

    const stand = (kind: Standee, flat: boolean, list: Plant[], shadows: boolean) => list.length && this.group.add(plantOut(standee(kind, flat), foliage('plants'), list, shadows))
    const ring = (n: number, from: number, to: number): [number, number][] => Array.from({ length: n }, () => {
      const a = rand() * 6.28
      const d = from + rand() * (to - from)
      return [Math.sin(a) * d * 0.94, Math.cos(a) * d * 1.12 + 4]
    })
    const clear = ([x, z]: [number, number]) => Math.max(Math.abs(x) - 37, Math.abs(z - 4) - 57) > 0.5
    const mid = ring(150, 40, 68).filter(clear)
    const back = ring(190, 66, 122).filter(clear)
    const green = () => plant(0, 0, 0, dead ? 0x9aa0a8 : [0xc8d09a, 0xd8d8a8, 0xb8c890][Math.floor(rand() * 3)], 1.25)
    const gold = () => plant(0, 0, 0, [0xffb060, 0xffd070, 0xff8a48, 0xd8e080][Math.floor(rand() * 4)], 2.3)
    const at = (p: Plant, [x, z]: [number, number], s: number): Plant => ({ ...p, x, y: this.rim(x, z), z, s })
    for (const [list, flat] of [[mid, false], [back, true]] as const) {
      const group: Record<Standee, Plant[]> = { fir: [], spruce: [], tree: [], bare: [], bush: [] }
      for (const q of list) {
        const r = rand()
        if (r < (flat ? 0.38 : 0.26)) group.fir.push(at(green(), q, 0.95 + rand() * 0.75))
        else if (r < (flat ? 0.66 : 0.48)) group.spruce.push(at(green(), q, 1 + rand() * 0.8))
        else if (dead) group.bare.push(at(plant(0, 0, 0, 0xffffff, 1), q, 1.4 + rand() * 0.8))
        else group.tree.push(at(gold(), q, 1.5 + rand() * 0.8))
      }
      for (const k of Object.keys(group) as Standee[]) stand(k, flat, group[k], false)
    }
    const bushes: Plant[] = []
    for (let tries = 0; bushes.length < 34 && tries < 900; tries++) {
      const x = (rand() < 0.5 ? -1 : 1) * (11 + rand() * 24)
      const z = -8 + rand() * 63
      if (!free(x, z, 0.7) || this.paved(x, z) > -1.2 || keep.some(([a, b]) => Math.hypot(a - x, b - z) < 3)) continue
      bushes.push(plant(x, z, 0.42 + rand() * 0.42, dead ? 0xa89a90 : 0xd8d8a0, 1.2))
    }
    stand('bush', false, bushes, true)
    const litter = new Builder(77)
    for (const [k, p] of near.entries()) if (k % 4 === 0) litter.model('stump', { p: [p.x + 2.3, 0.08, p.z + 1.2], r: [0, k, 0], s: [0.8, 0.8, 0.8] })
    for (const [x, z, r] of [[-24, 47, 0.6], [25, 45, 2.2], [31, 12, 1.4]]) {
      litter.model('log', { p: [x, 0.2, z], r: [0, r, 0] })
      for (const o of [-1.2, 0, 1.2]) this.rounds.push({ x: x + Math.cos(r) * o, z: z - Math.sin(r) * o, r: 0.5 })
    }
    this.group.add(litter.group(surface))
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
          b.box(stone, w > d ? 0.95 : w, 0.8, w > d ? d : 0.95, { p: [x + (w > d ? o : 0), H + 0.4, z + (w > d ? 0 : o)], vary: 0.1 })
        }
        b.box(stone, w > d ? w : w + 0.7, 0.9, w > d ? d + 0.7 : d, { p: [x, 0.45, z] })
        for (let i = 0; i < long / 0.9; i++) {
          const o = -long / 2 + (i + 0.5) * 0.9
          if (o > long / 2) break
          for (const s of [-1, 1]) b.box(stone, 0.32, 0.55, 0.32, { p: [x + (w > d ? o : s * (w / 2 + 0.12)), H - 1.35, z + (w > d ? s * (d / 2 + 0.12) : o)], round: 0 })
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
      const tops = Array.from({ length: n }, () => (rand() < 0.28 ? 0.45 : 0.9 + rand() * 3))
      ruin(b, stone, x, z, w, d, tops, rand)
      tops.forEach((h, i) => {
        const o = -long / 2 + (i + 0.5) * (long / n)
        const px = x + (w > d ? o : 0)
        const pz = z + (w > d ? 0 : o)
        if (h > 0.8) add(px, pz, w > d ? long / n : w, w > d ? d : long / n, h)
        b.rock(loose, 0.4 + rand() * 0.5, { p: [px + (rand() - 0.5) * 4.6, 0.12, pz + (rand() - 0.5) * 4.6] })
      })
    }
    wall(-10.5, -12, 13, 1.8)
    wall(10.5, -12, 13, 1.8)
    wall(-18, -29, 1.8, 34)
    wall(18, -29, 1.8, 34)
    wall(-12.6, -45, 9, 1.8)
    wall(12.6, -45, 9, 1.8)

    const tower = (x: number, z: number, r: number, h: number) => {
      if (kind === 'fallen') {
        const k = 1.4 + rand() * 2.6
        for (let c = 0; c < Math.ceil(k / 0.46); c++) for (let i = 0; i < 16; i++) {
          const a = ((i + (c % 2) * 0.5) / 16) * 6.283
          if (c * 0.46 > k * (0.45 + 0.55 * Math.sin(a * 1.5 + x) ** 2)) continue
          b.box(stone, r * 0.4, 0.45, 0.7, { p: [x + Math.sin(a) * r * 0.86, c * 0.46 + 0.22, z + Math.cos(a) * r * 0.86], r: [(rand() - 0.5) * 0.05, a + (rand() - 0.5) * 0.06, 0], vary: 0.16, round: 0 })
        }
        b.cyl(stone, r * 0.62, r * 0.7, k * 0.3, 18, { p: [x, k * 0.15, z] })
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
        b.banner(0xa3202e, 1.2, 3.6, { p: [s * 4, H - 0.6, -10.34] })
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
      b.model('door', { p: [0, 0, -40.42], s: [1.62, 1.62, 1.62] })
      b.box(stone, 4.6, 0.5, 0.6, { p: [0, 5.05, -40.3] })
      for (const s of [-1, 1]) b.box(stone, 0.6, 5, 0.6, { p: [s * 1.95, 2.5, -40.3] })
      for (const x of [-5, -2.6, 2.6, 5]) b.box({ hex: future ? 0xff5a30 : 0xe09a48, mat: 'pane' }, 0.7, 1.6, 0.1, { p: [x, kh * 0.65, -40.46] })
      for (const s of [-1, 1]) b.banner(0xa3202e, 1.8, 5.2, { p: [s * 3.8, 5, -40.2] })
      add(0, -44, 15, 7, kh)
      for (const s of [-1, 1]) {
        b.box(TIMBER, 4, 2.6, 6, { p: [s * 14.6, 1.3, -22], vary: 0.08 })
        b.box(THATCH, 4.6, 0.25, 6.8, { p: [s * 14.4, 2.9, -22], r: [0, 0, s * 0.18] })
        add(s * 14.6, -22, 4, 6, 3)
        for (const [dx, dz, y] of [[-2.6, -2.2, 0], [-2.7, -1.2, 0], [-2.65, -1.7, 0.97]]) b.model('barrel', { p: [s * 14.6 + s * dx, y, -22 + dz], r: [0, dz * 3, 0], s: [1.12, 1.12, 1.12] })
        b.model('crate', { p: [s * 11.9, 0, -20.4], r: [0, 1.4, 0], s: [1.2, 1.2, 1.2] }).model('crate', { p: [s * 11.95, 0.42, -20.3], r: [0, 1.75, 0] })
        rounds.push({ x: s * 12, z: -23.7, r: 0.75 }, { x: s * 11.9, z: -20.4, r: 0.55 })
      }
      if (future) {
        for (const x of [-6, 6]) for (const z of [-18, -30]) {
          b.lathe(IRON, [[0.3, 0], [0.08, 0.16], [0.06, 0.7], [0.36, 1.0], [0.4, 1.14]], { p: [x, 0, z] })
          for (let k = 0; k < 6; k++) b.tube({ hex: 0x33251c, mat: 'bark' }, [[x + Math.sin(k) * 0.3, 1.05, z + Math.cos(k) * 0.3], [x, 1.22, z], [x - Math.sin(k) * 0.16, 1.3, z - Math.cos(k) * 0.16]], 0.045)
          rounds.push({ x, z, r: 0.4 })
        }
      }
    } else {
      for (const s of [-1, 1]) {
        const h = 1.5 + rand() * 1.5
        ruin(b, stone, s * 4, -12, 1.6, 3, [h, h * 0.6], rand)
        add(s * 4, -12, 1.6, 3, h)
      }
      ruin(b, stone, 0, -42, 15, 1.4, [4.2, 5.4, 2.2, 0.9, 3.4, 4.8], rand)
      ruin(b, stone, -7, -44.5, 1.4, 5, [4.6, 2.6], rand)
      ruin(b, stone, 7, -44.5, 1.4, 5, [5.2, 3], rand)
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
        b.banner(0xa3202e, 1.3, 3, { p: [x * 0.955, Math.max(2, h - 1.3), z * 0.955], r: [0, a, 0] })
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
