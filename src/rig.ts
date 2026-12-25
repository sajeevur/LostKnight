import * as THREE from 'three'
import { head, type HeadName } from './assets'
import { Cape } from './cloth'
import { Builder, damp, type Paint, type Vec } from './geo'
import { characterMaterial, hairMaterial, mapsOf, pack, skinMaterial, type CharacterUniforms, type Surface } from './materials'

export type Joint =
  | 'hips' | 'torso' | 'head'
  | 'armR' | 'foreR' | 'hand' | 'armL' | 'foreL'
  | 'legR' | 'shinR' | 'legL' | 'shinL'

export type Pose = Partial<Record<Joint, [number, number, number]>> & { drop?: number; spin?: number }
export type Clip = [number, Pose][]

export type Kind = 'knight' | 'swordsman' | 'archer' | 'brute' | 'warden' | 'villager' | 'drone'
export type Theme = 'gold' | 'ice' | 'chrome' | 'stone'

export interface Look {
  kind: Kind
  cloth: number
  trim?: number
  head?: HeadName
  hair?: number
  skin?: number
  veil?: number
  theme?: Theme
  size?: number
  weapon?: 'spear' | 'axe' | 'staff' | 'energy' | 'icicle'
  gown?: boolean
  gilded?: boolean
}

const JOINTS: Joint[] = ['hips', 'torso', 'head', 'armR', 'foreR', 'hand', 'armL', 'foreL', 'legR', 'shinR', 'legL', 'shinL']
const TABS = ['front', 'frontLow', 'back', 'backLow'] as const
const BONES = [...JOINTS, ...TABS]
type Bone = Joint | (typeof TABS)[number]

export const CLIPS: Record<string, Clip> = {
  slashA: [
    [0.3, { torso: [0.05, -0.8, 0], armR: [-1.4, -1.2, 0], foreR: [-0.7, 0, 0], hand: [0.5, 0, 0], armL: [-0.4, 0.3, 0], legL: [-0.4, 0, 0], legR: [0.35, 0, 0], drop: 0.06 }],
    [0.55, { torso: [0.18, 0.75, 0], armR: [-1.45, 0.9, 0], foreR: [-0.05, 0, 0], hand: [1.35, 0, 0], armL: [0.5, 0.4, 0], legL: [-0.65, 0, 0], shinL: [0.6, 0, 0], legR: [0.55, 0, 0], drop: 0.12 }],
    [1, { torso: [0.1, 0.5, 0], armR: [-1.0, 0.7, 0], foreR: [-0.4, 0, 0], hand: [0.9, 0, 0], drop: 0.05 }],
  ],
  slashB: [
    [0.25, { torso: [0.05, 0.8, 0], armR: [-1.4, 1.1, 0], foreR: [-0.8, 0, 0], hand: [0.6, 0, 0], drop: 0.06 }],
    [0.55, { torso: [0.15, -0.75, 0], armR: [-1.5, -1.3, 0], foreR: [-0.05, 0, 0], hand: [1.35, 0, 0], armL: [-0.5, 0, 0], legR: [-0.6, 0, 0], shinR: [0.6, 0, 0], legL: [0.5, 0, 0], drop: 0.12 }],
    [1, { torso: [0.1, -0.4, 0], armR: [-1.0, -0.9, 0], foreR: [-0.4, 0, 0], hand: [0.8, 0, 0], drop: 0.05 }],
  ],
  spin: [
    [0.25, { torso: [0.1, -0.7, 0], armR: [-1.4, -1.2, 0], foreR: [-0.4, 0, 0], hand: [1.1, 0, 0], drop: 0.14, spin: 0 }],
    [0.65, { torso: [0.12, 0.3, 0], armR: [-1.5, -0.6, 0], foreR: [0, 0, 0], hand: [1.45, 0, 0], armL: [-0.6, 1.2, 0], legL: [-0.4, 0, 0], legR: [0.4, 0, 0], drop: 0.16, spin: 6.283 }],
    [1, { torso: [0.1, 0.4, 0], armR: [-1.0, 0.4, 0], foreR: [-0.3, 0, 0], hand: [0.9, 0, 0], drop: 0.05, spin: 6.283 }],
  ],
  overhead: [
    [0.45, { torso: [-0.25, -0.2, 0], armR: [-2.9, 0.1, 0], foreR: [-0.7, 0, 0], hand: [-0.3, 0, 0], armL: [-2.6, -0.4, 0], foreL: [-0.8, 0, 0], legL: [-0.5, 0, 0], shinL: [0.5, 0, 0], legR: [0.3, 0, 0], drop: 0 }],
    [0.6, { torso: [0.6, 0.1, 0], armR: [-1.0, 0.2, 0], foreR: [-0.05, 0, 0], hand: [1.15, 0, 0], armL: [-0.9, -0.5, 0], foreL: [-0.3, 0, 0], legL: [-0.9, 0, 0], shinL: [0.9, 0, 0], legR: [0.7, 0, 0], drop: 0.24 }],
    [1, { torso: [0.45, 0, 0], armR: [-0.8, 0.2, 0], foreR: [-0.2, 0, 0], hand: [1.0, 0, 0], drop: 0.18 }],
  ],
  bow: [
    [0.45, { torso: [0, 0.9, 0], head: [0, -0.8, 0], armL: [-1.5, -0.8, 0], foreL: [0, 0, 0], armR: [-1.45, 0.5, 0], foreR: [-2.1, 0, 0] }],
    [0.55, { torso: [0, 0.9, 0], head: [0, -0.8, 0], armL: [-1.5, -0.8, 0], foreL: [0, 0, 0], armR: [-1.3, -0.6, 0], foreR: [-1.2, 0, 0] }],
    [1, { torso: [0, 0.4, 0], armL: [-0.8, -0.4, 0] }],
  ],
  cast: [
    [0.4, { torso: [-0.1, 0, 0], armL: [-2.4, 0, 0], foreL: [-0.6, 0, 0], armR: [0.2, -0.3, 0], head: [-0.2, 0, 0] }],
    [0.7, { torso: [0.12, 0.2, 0], armL: [-1.6, -0.2, 0], foreL: [0, 0, 0], armR: [0.3, -0.4, 0] }],
    [1, { armL: [-0.8, 0, 0] }],
  ],
  thrust: [
    [0.45, { torso: [0.05, -0.75, 0], armR: [-0.55, -0.55, 0], foreR: [-1.55, 0, 0], hand: [0.62, 0, 0], armL: [-1.1, 0.1, 0], foreL: [-0.5, 0, 0], legL: [-0.4, 0, 0], shinL: [0.4, 0, 0], legR: [0.4, 0, 0], drop: 0.1 }],
    [0.58, { torso: [0.26, 0.55, 0], armR: [-1.42, 0.2, 0], foreR: [-0.08, 0, 0], hand: [1.5, 0, 0], armL: [0.4, 0.3, 0], legL: [-0.9, 0, 0], shinL: [0.8, 0, 0], legR: [0.7, 0, 0], drop: 0.2 }],
    [1, { torso: [0.12, 0.2, 0], armR: [-0.9, 0, 0], foreR: [-0.6, 0, 0], hand: [1.1, 0, 0], drop: 0.08 }],
  ],
  roll: [
    [0.2, { torso: [0.9, 0, 0], head: [0.6, 0, 0], armR: [-1.2, 0.4, 0], armL: [-1.2, -0.4, 0], foreR: [-1.4, 0, 0], foreL: [-1.4, 0, 0], legR: [-1.6, 0, 0], legL: [-1.6, 0, 0], shinR: [2, 0, 0], shinL: [2, 0, 0], drop: 0.5 }],
    [1, { torso: [0.4, 0, 0], drop: 0.15 }],
  ],
}

export const GUARD: Pose = {
  torso: [0.12, 0.35, 0], armL: [-1.25, -0.75, 0], foreL: [-1.0, 0, 0], armR: [-0.5, -0.4, 0], foreR: [-0.9, 0, 0],
  legL: [-0.45, 0, 0], shinL: [0.5, 0, 0], legR: [0.35, 0, 0], shinR: [0.2, 0, 0], drop: 0.1,
}

export const HURT: Pose = { torso: [-0.4, 0.3, 0], head: [-0.3, 0, 0], armR: [0.4, -0.6, 0], armL: [0.4, 0.6, 0], drop: 0.1 }
export const CHEER: Pose = { torso: [-0.12, 0, 0], head: [-0.25, 0, 0], armR: [-2.75, 0, -0.35], foreR: [-0.35, 0, 0], armL: [-2.75, 0, 0.35], foreL: [-0.35, 0, 0] }
export const KNEEL: Pose = { torso: [0.7, 0, 0], head: [0.5, 0, 0], legR: [0.2, 0, 0], shinR: [1.5, 0, 0], legL: [-1.4, 0, 0], shinL: [1.4, 0, 0], armR: [-0.4, 0, 0], drop: 0.45 }

function ease(t: number): number {
  return t * t * (3 - 2 * t)
}

export function sample(clip: Clip, t: number): Pose {
  let prevT = 0
  let prev: Pose = {}
  for (const [time, pose] of clip) {
    if (t <= time) {
      const k = ease((t - prevT) / Math.max(1e-4, time - prevT))
      const out: Pose = {}
      for (const j of JOINTS) {
        const a = prev[j] ?? [0, 0, 0]
        const b = pose[j] ?? [0, 0, 0]
        if (prev[j] || pose[j]) out[j] = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]
      }
      out.drop = (prev.drop ?? 0) + ((pose.drop ?? 0) - (prev.drop ?? 0)) * k
      out.spin = (prev.spin ?? 0) + ((pose.spin ?? 0) - (prev.spin ?? 0)) * k
      return out
    }
    prevT = time
    prev = pose
  }
  return prev
}

const BUILD: Record<Kind, { scale: number; bulk: number }> = {
  knight: { scale: 1.04, bulk: 1 },
  swordsman: { scale: 1, bulk: 0.98 },
  archer: { scale: 0.98, bulk: 0.88 },
  brute: { scale: 1.2, bulk: 1.28 },
  warden: { scale: 1.62, bulk: 1.12 },
  villager: { scale: 0.96, bulk: 0.95 },
  drone: { scale: 1, bulk: 1 },
}

const FIRES: Record<Theme | 'none', number> = { none: 0xff6a2a, gold: 0xffc648, ice: 0x6fd0ff, chrome: 0xff4f9a, stone: 0xffb038 }
const AQUA = { hex: 0x6ff5e0, mat: 'glow' } as const
const VOID: Paint = 0x050407

export class Rig {
  readonly root = new THREE.Group()
  readonly body = new THREE.Group()
  readonly joints = {} as Record<Bone, THREE.Bone>
  readonly tip = new THREE.Object3D()
  readonly base = new THREE.Object3D()
  readonly scale: number
  readonly uniforms: CharacterUniforms = {
    dissolve: { value: 0 },
    tint: { value: new THREE.Color(0) },
    rim: { value: new THREE.Color(0x1a2730) },
  }
  stepped = false
  private cape: Cape | null = null
  private halo: THREE.Group | null = null
  private readonly fire: { hex: number; mat: 'glow' }
  private hands: THREE.Object3D[] = []
  private materials = new Map<Surface, THREE.Material>()
  private extras: THREE.Material[] = []
  private phase = Math.random() * 6
  private clock = Math.random() * 6
  private flash = 0
  private foot = false
  private tint = new THREE.Color(0)
  private glow = 0

  constructor(private look: Look) {
    const build = BUILD[look.kind]
    const scale = look.size ?? build.scale
    const bulk = look.kind === 'villager' ? (look.gown ? 0.83 : 0.91) : build.bulk
    this.scale = scale
    this.fire = { hex: FIRES[look.theme ?? 'none'], mat: 'glow' }
    for (const j of BONES) {
      const b = new THREE.Bone()
      b.rotation.order = 'YXZ'
      this.joints[j] = b
    }
    const J = this.joints
    this.root.add(this.body)
    this.body.add(J.hips)
    J.hips.position.y = 0.95
    J.hips.add(J.torso, J.legR, J.legL, J.front, J.back)
    J.front.position.set(0, 0.04, 0.14 * bulk)
    J.back.position.set(0, 0.04, -0.14 * bulk)
    J.front.add(J.frontLow)
    J.back.add(J.backLow)
    J.frontLow.position.y = -0.24
    J.backLow.position.y = -0.24
    J.torso.add(J.head, J.armR, J.armL)
    J.head.position.y = 0.585
    const reach = (look.kind === 'villager' || look.kind === 'archer' ? 0.24 : 0.262) * bulk
    J.armR.position.set(-reach, 0.49, 0)
    J.armL.position.set(reach, 0.49, 0)
    J.armR.add(J.foreR)
    J.armL.add(J.foreL)
    J.foreR.position.y = J.foreL.position.y = -0.3
    J.foreR.add(J.hand)
    J.hand.position.y = -0.33
    J.legR.position.set(-0.115 * bulk, 0, 0)
    J.legL.position.set(0.115 * bulk, 0, 0)
    J.legR.add(J.shinR)
    J.legL.add(J.shinL)
    J.shinR.position.y = J.shinL.position.y = -0.45

    this.root.updateMatrixWorld(true)
    const b = new Builder(look.cloth & 255)
    this.dress(b, bulk)
    const skeleton = new THREE.Skeleton(BONES.map((j) => J[j]))
    for (const [mat, g] of b.build()) {
      const mesh = new THREE.SkinnedMesh(g, this.material(mat))
      mesh.castShadow = mat !== 'glow'
      mesh.receiveShadow = mat !== 'glow'
      mesh.frustumCulled = false
      this.root.add(mesh)
      mesh.bind(skeleton, new THREE.Matrix4())
    }
    if (look.head) this.wearHead(look.head)
    J.hand.add(this.base, this.tip)
    this.root.scale.setScalar(scale)
    if (look.kind === 'warden') this.addHalo()
    if (look.theme) this.uniforms.rim.value.setHex(({ gold: 0x5a4420, ice: 0x3a78a8, chrome: 0x7a2a58, stone: 0x4a3a20 })[look.theme])
    else if (look.kind === 'warden') this.uniforms.rim.value.setHex(0x9a4a28)
    else if (look.kind !== 'knight' && look.kind !== 'villager') this.uniforms.rim.value.setHex(0x5a2a2a)
    if (look.kind === 'knight') this.cape = new Cape(look.cloth, 0x5d1f24, 0.7, 1.16, false, scale)
    if (look.kind === 'warden') this.cape = new Cape(look.cloth, look.theme === 'ice' ? 0x1a3a5c : look.theme === 'chrome' ? 0x3a1030 : 0x3b0d18, 0.74, 1.26, true, scale)
  }

  private wearHead(name: HeadName): void {
    const h = head(name)
    if (!h) return
    for (const p of h.parts) {
      const tint = p.part === 'hair' && this.look.hair ? new THREE.Color(this.look.hair) : p.color
      const m = p.mat === 'face' ? skinMaterial(h, this.look.skin ?? 0xffffff)
        : p.mat === 'hair' ? hairMaterial(tint)
          : new THREE.MeshStandardMaterial({ color: this.look.veil ?? p.color, side: THREE.DoubleSide, roughness: 1, ...mapsOf('cloth') })
      if (p.mat === 'cloth') pack(m)
      this.extras.push(m)
      const mesh = new THREE.Mesh(p.geometry, m)
      mesh.castShadow = p.mat === 'face'
      mesh.receiveShadow = true
      mesh.userData.shared = true
      mesh.scale.setScalar(1.1)
      this.joints.head.add(mesh)
    }
  }

  addTo(scene: THREE.Object3D): void {
    scene.add(this.root)
    if (this.cape) scene.add(this.cape.mesh)
  }

  private material(s: Surface): THREE.Material {
    let m = this.materials.get(s)
    if (!m) {
      m = characterMaterial(s, this.uniforms)
      this.materials.set(s, m)
    }
    return m
  }

  private dress(b: Builder, w: number): void {
    const { kind, cloth: hue, gilded } = this.look
    const at = (j: Bone, f: () => void) => {
      b.bone = BONES.indexOf(j)
      b.bind = this.joints[j].matrixWorld
      f()
    }
    const idx = (j: Bone) => BONES.indexOf(j)
    const theme = this.look.theme
    if (kind === 'drone') return at('torso', () => this.drone(b))
    const plate = kind === 'knight' || kind === 'brute' || kind === 'warden' || theme === 'chrome'
    const steelHex = { knight: gilded ? 0xe9edf2 : 0xc4ccd6, swordsman: 0x77747a, archer: 0x6b6870, brute: 0x59565f, warden: 0x3a3644, villager: 0x999999 }[kind]
    const trimHex = this.look.trim ?? { knight: 0xe0a94a, swordsman: 0x8a5a2e, archer: 0x7a5230, brute: 0xa04a2c, warden: 0xf0b04a, villager: 0x8a6a3a }[kind]
    const metals: Record<Theme, Paint> = {
      gold: { hex: 0xe9b860, mat: 'brass' }, ice: { hex: kind === 'warden' ? 0x86a8c6 : 0x9dbdd6, mat: 'steel' },
      chrome: { hex: kind === 'warden' ? 0x3c4254 : 0xc6cede, mat: 'steel' }, stone: { hex: 0xd9bb88, mat: 'sandstone' },
    }
    const trims: Record<Theme, Paint> = { gold: { hex: 0x2a6fa8, mat: 'steel' }, ice: { hex: 0xcfe9fa, mat: 'ice' }, chrome: { hex: 0xff4f9a, mat: 'glow' }, stone: { hex: 0xe9b860, mat: 'brass' } }
    const steel: Paint = theme ? metals[theme] : { hex: steelHex, mat: 'steel' }
    const brass: Paint = theme ? trims[theme] : { hex: trimHex, mat: 'brass' }
    const cloth: Paint = { hex: hue, mat: 'cloth' }
    const dark: Paint = { hex: 0x2c2a30, mat: 'cloth' }
    const mail: Paint = theme === 'gold' ? { hex: 0xe6dcc6, mat: 'cloth' } : theme === 'chrome' ? { hex: 0x2c3240, mat: 'leather' } : theme === 'stone' ? { hex: 0xb99a68, mat: 'sandstone' } : { hex: kind === 'knight' ? 0xa9b2bd : theme === 'ice' ? 0x8aa6be : 0x8f8c94, mat: 'mail' }
    const leather: Paint = { hex: 0x6a452a, mat: 'leather' }
    const boot: Paint = { hex: 0x3b281b, mat: 'leather' }
    const skin: Paint = { hex: 0xd8a184, mat: 'skin' }
    const under = kind === 'villager' ? cloth : kind === 'archer' ? dark : mail

    at('hips', () => {
      b.lathe(under, [[0.15 * w, 0.16], [0.17 * w, 0.06], [0.185 * w, -0.04], [0.16 * w, -0.12], [0.06, -0.17]], { s: [1, 1, 0.78] })
      b.lathe(leather, [[0.176 * w, 0.1], [0.186 * w, 0.08], [0.188 * w, 0.045], [0.18 * w, 0.03]], { s: [1, 1, 0.82] })
      b.torus(brass, 0.035, 0.008, { p: [0, 0.065, 0.158 * w], seg: 14 })
      b.box(brass, 0.008, 0.06, 0.008, { p: [0.01, 0.065, 0.162 * w] })
      if (plate) {
        for (let i = 0; i < 3; i++) {
          b.lathe(steel, [[(0.182 + i * 0.012) * w, 0.045 - i * 0.05], [(0.2 + i * 0.012) * w, 0.01 - i * 0.05], [(0.206 + i * 0.012) * w, -0.02 - i * 0.05]], { s: [1, 1, 0.84] })
          b.torus(brass, (0.206 + i * 0.012) * w, 0.004, { p: [0, -0.02 - i * 0.05, 0], r: [Math.PI / 2, 0, 0], s: [1, 0.84, 1] })
        }
      }
      if (kind === 'swordsman' || kind === 'archer') {
        b.box(leather, 0.07, 0.09, 0.05, { p: [0.13 * w, 0, 0.09 * w], r: [0, 0.6, 0], round: 0.015 })
        b.tube(leather, [[-0.15 * w, 0.05, 0.02], [-0.21 * w, -0.2, -0.06], [-0.24 * w, -0.46, -0.16]], 0.022, { taper: 0.5 })
      }
      if (kind === 'villager') {
        const long = !!this.look.gown
        b.lathe(cloth, long ? [[0.17, 0.1], [0.19, -0.04], [0.235, -0.36], [0.33, -0.9]] : [[0.165, 0.1], [0.19, -0.02], [0.225, -0.2], [0.262, -0.46]], {
          seg: 84, fine: 22, s: [1, 1, 0.86],
          shape: (v) => {
            const k = Math.min(1, Math.max(0, (0.06 - v.y) / (long ? 0.8 : 0.48)))
            const a = Math.atan2(v.x, v.z)
            const f = 1 + (Math.sin(a * 11 + Math.sin(v.y * 3) * 0.7) * 0.075 + Math.sin(a * 19 + 1.3) * 0.035) * Math.sqrt(k)
            v.x *= f
            v.z *= f
            if (k > 0.97) v.y += Math.sin(a * 11) * 0.008
          },
        })
      }
    })

    const fold = (v: THREE.Vector3) => {
      v.z += Math.sin(v.x * 34) * 0.012
    }
    if (kind !== 'villager') {
      for (const [top, low, dir] of [['front', 'frontLow', 1], ['back', 'backLow', -1]] as const) {
        if (dir < 0 && (kind === 'knight' || kind === 'warden')) continue
        const wide = (kind === 'archer' ? 0.32 : 0.27) * w
        at(top, () => {
          b.add(new THREE.CylinderGeometry(wide * 0.92, wide, 0.5, 14, 8, true, dir > 0 ? -0.62 : Math.PI - 0.62, 1.24), cloth, {
            p: [0, -0.22, -dir * wide * 0.72], s: [1, 1, 1], shape: fold, blend: { to: idx(low), from: 0.08, until: -0.16 },
          })
          if (kind === 'knight' || kind === 'warden') {
            b.add(new THREE.CylinderGeometry(wide + 0.003, wide + 0.005, 0.025, 14, 1, true, dir > 0 ? -0.62 : Math.PI - 0.62, 1.24), brass, {
              p: [0, -0.455, -dir * wide * 0.72], shape: fold, blend: { to: idx(low), from: 1, until: 0.5 },
            })
          }
        })
      }
    }

    at('torso', () => {
      b.lathe(under, [[0.155 * w, 0.02], [0.16 * w, 0.12], [0.195 * w, 0.28], [0.21 * w, 0.42], [0.17 * w, 0.53], [0.08, 0.59], [0.065, 0.66]], { s: [1, 1, 0.76], blend: { to: idx('hips'), from: 0.14, until: 0 } })
      const chest = (v: THREE.Vector3) => {
        const up = Math.exp(-(((v.y - 0.36) / 0.16) ** 2))
        if (v.z > 0) v.z += (0.045 * up + 0.012) * Math.max(0, 1 - Math.abs(v.x) / (0.16 * w)) * w
        else v.z -= 0.018 * up * Math.min(1, Math.abs(v.x) / 0.08) * w
      }
      if (plate) {
        b.lathe(steel, [[0.168 * w, 0.1], [0.176 * w, 0.15], [0.21 * w, 0.27], [0.228 * w, 0.39], [0.205 * w, 0.49], [0.14 * w, 0.555]], { seg: 40, fine: 24, s: [1, 1, 0.8], shape: chest })
        b.lathe(brass, [[0.17 * w, 0.095], [0.177 * w, 0.105], [0.176 * w, 0.118]], { seg: 40, s: [1, 1, 0.8], shape: chest })
        for (const s of [-1, 1]) {
          b.tube(steel, [[s * 0.03 * w, 0.13, 0.166 * w], [s * 0.09 * w, 0.27, 0.196 * w], [s * 0.15 * w, 0.4, 0.158 * w]], 0.006, { taper: 0.6 })
          b.tube(leather, [[s * 0.15 * w, 0.53, 0.07], [s * 0.17 * w, 0.565, 0], [s * 0.15 * w, 0.53, -0.09]], 0.018, { s: [1, 1, 1] })
        }
        b.lathe(steel, [[0.17 * w, 0.52], [0.125, 0.565], [0.1, 0.61], [0.104, 0.665], [0.112, 0.675]], { seg: 28, s: [1, 1, 0.92] })
        b.torus(brass, 0.111, 0.006, { p: [0, 0.674, 0], r: [Math.PI / 2, 0, 0], s: [1, 0.92, 1] })
      }
      if (kind === 'knight') {
        b.cyl(brass, 0.002, 0.042, 0.055, 24, { p: [0, 0.405, 0.236], s: [1, 1, 0.25], r: [Math.PI, 0, 0] })
        b.cyl(brass, 0.002, 0.042, 0.055, 24, { p: [0, 0.352, 0.238], s: [1, 1, 0.25] })
        b.ball(AQUA, 0.011, { p: [0, 0.378, 0.244] })
        for (const y of [0.436, 0.322]) b.box(brass, 0.1, 0.012, 0.016, { p: [0, y, 0.233] })
        b.tube(leather, [[-0.16, 0.52, 0.09], [-0.05, 0.42, 0.225], [0.1, 0.24, 0.195], [0.17, 0.12, 0.08]], 0.016, { s: [1, 1, 1] })
        for (const s of [-1, 1]) {
          b.cyl(brass, 0.036, 0.036, 0.016, 20, { p: [s * 0.15, 0.5, 0.1], r: [1.2, 0, s * -0.3] })
          b.ball(AQUA, 0.013, { p: [s * 0.153, 0.503, 0.112] })
        }
      } else if (kind === 'swordsman') {
        b.lathe(cloth, [[0.17, 0.05], [0.178, 0.14], [0.21, 0.28], [0.226, 0.4], [0.195, 0.5], [0.12, 0.555]], { seg: 30, s: [1, 1, 0.82] })
        for (let r = 0; r < 6; r++) for (let i = 0; i < 16; i++) {
          const a = (i / 16) * Math.PI * 2
          const y = 0.1 + r * 0.068
          const rr = [0.176, 0.19, 0.206, 0.219, 0.226, 0.22][r] + 0.003
          b.ball(brass, 0.007, { p: [Math.sin(a) * rr, y, Math.cos(a) * rr * 0.82] }, 5)
        }
        b.lathe(mail, [[0.215, 0.44], [0.19, 0.52], [0.13, 0.585], [0.105, 0.68]], { seg: 24, s: [1, 1, 0.85] })
        b.tube(leather, [[0.17, 0.5, 0.07], [0.03, 0.36, 0.2], [-0.12, 0.18, 0.17], [-0.17, 0.08, 0.05]], 0.02)
      } else if (kind === 'archer') {
        b.lathe(leather, [[0.155, 0.04], [0.165, 0.14], [0.19, 0.28], [0.2, 0.4], [0.17, 0.5], [0.1, 0.56]], { seg: 24, s: [1, 1, 0.82] })
        b.lathe(cloth, [[0.31, 0.32], [0.26, 0.44], [0.17, 0.56], [0.12, 0.66]], {
          seg: 30, s: [1, 1, 0.85],
          shape: (v) => {
            v.y += Math.sin(Math.atan2(v.x, v.z) * 7) * 0.018 * (0.7 - v.y) * 3
          },
        })
        b.cyl(leather, 0.055, 0.045, 0.5, 14, { p: [0.07, 0.33, -0.2], r: [0.12, 0, -0.35] })
        for (let i = 0; i < 6; i++) {
          const x = 0.155 + (i % 3) * 0.022
          b.cyl({ hex: 0xb99a6b, mat: 'wood' }, 0.004, 0.004, 0.2, 5, { p: [x, 0.62, -0.17 - (i > 2 ? 0.025 : 0)], r: [0.12, 0, -0.35] })
          b.box(cloth, 0.022, 0.07, 0.003, { p: [x + 0.03, 0.69, -0.16 - (i > 2 ? 0.025 : 0)], r: [0.12, i, -0.35] })
        }
      } else if (kind === 'brute') {
        for (let i = 0; i < 5; i++) b.cyl(brass, 0, 0.02, 0.055, 8, { p: [(i - 2) * 0.09, 0.45 - Math.abs(i - 2) * 0.03, 0.24 - Math.abs(i - 2) * 0.022], r: [Math.PI / 2, 0, 0] })
        b.lathe(mail, [[0.25, 0.42], [0.2, 0.55], [0.12, 0.66]], { seg: 24, s: [1, 1, 0.85] })
      } else if (kind === 'warden') {
        b.torus(brass, 0.088, 0.011, { p: [0, 0.37, 0.266] })
        b.cyl(this.fire, 0.076, 0.076, 0.01, 28, { p: [0, 0.37, 0.262], r: [Math.PI / 2, 0, 0] })
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2
          b.box(brass, 0.007, 0.022, 0.012, { p: [Math.sin(a) * 0.064, 0.37 + Math.cos(a) * 0.064, 0.27], r: [0, 0, -a] })
        }
        b.box(brass, 0.007, 0.058, 0.01, { p: [0.012, 0.395, 0.273], r: [0, 0, -0.5] })
        b.box(brass, 0.007, 0.042, 0.01, { p: [-0.014, 0.36, 0.273], r: [0, 0, 1.1] })
      } else if (kind === 'villager') {
        b.lathe(cloth, [[0.17, -0.02], [0.176, 0.12], [0.206, 0.28], [0.228, 0.42], [0.214, 0.51], [0.1, 0.58]], { seg: 32, s: [w, 1, 0.8 * w] })
        b.lathe({ hex: trimHex, mat: 'cloth' }, [[0.272, 0.36], [0.268, 0.42], [0.242, 0.51], [0.15, 0.59], [0.09, 0.625]], {
          seg: 64, s: [w, 1, 0.86 * w],
          shape: (v) => {
            const a = Math.atan2(v.x, v.z)
            const f = 1 + (Math.sin(a * 9 + 0.6) * 0.035 + Math.sin(a * 17) * 0.018) * Math.min(1, Math.max(0, (0.58 - v.y) / 0.16))
            v.x *= f
            v.z *= f
            v.y += Math.sin(a * 9 + 0.6) * 0.012 * Math.min(1, Math.max(0, (0.46 - v.y) / 0.08))
          },
        })
      }
    })

    at('head', () => this.head(b, { steel, brass, cloth, mail, leather }))

    for (const side of ['R', 'L'] as const) {
      const d = side === 'R' ? -1 : 1
      const arm: Bone = `arm${side}`
      const fore: Bone = `fore${side}`
      const leg: Bone = `leg${side}`
      const shin: Bone = `shin${side}`
      at(arm, () => {
        b.lathe(under, [[0.002, 0.075], [0.05 * w, 0.055], [0.078 * w, -0.02], [0.07 * w, -0.15], [0.058 * w, -0.28], [0.06 * w, -0.36], [0.052 * w, -0.48], [0.042 * w, -0.58]], { fine: 22, seg: 14, blend: { to: idx(fore), from: -0.24, until: -0.36 } })
        if (plate) {
          const big = kind === 'brute' || kind === 'warden' ? 1.22 : 1
          b.lathe(steel, [[0.002, 0.098], [0.07, 0.085], [0.112, 0.045], [0.127, -0.02], [0.124, -0.06]], { seg: 28, s: [w * big, big, w * big * 1.02], p: [d * 0.012, 0, 0], r: [0, 0, -d * 0.24] })
          b.torus(brass, 0.125 * w * big, 0.006, { p: [d * 0.026 * big, -0.058 * big, 0], r: [Math.PI / 2, d * 0.24, 0] })
          for (let i = 0; i < 3; i++) {
            b.lathe(steel, [[(0.112 - i * 0.008) * w * big, -0.05 - i * 0.042], [(0.12 - i * 0.008) * w * big, -0.085 - i * 0.042], [(0.118 - i * 0.008) * w * big, -0.105 - i * 0.042]], { seg: 24, p: [d * 0.012, 0, 0], r: [0, 0, -d * 0.12] })
          }
          b.ball(brass, 0.02, { p: [d * 0.03, 0.095 * big, 0], s: [1, 0.6, 1] })
          b.lathe(steel, [[0.07 * w, -0.14], [0.075 * w, -0.19], [0.066 * w, -0.26]], { seg: 18 })
          if (kind === 'brute') for (let i = 0; i < 3; i++) b.cyl(steel, 0, 0.026, 0.13, 8, { p: [d * (0.07 + i * 0.05), 0.17 - i * 0.055, 0], r: [0, 0, -d * (0.4 + i * 0.35)] })
          if (kind === 'warden') for (let i = 0; i < 3; i++) b.box(steel, 0.02, 0.2 - i * 0.04, 0.07 - i * 0.014, { p: [d * (0.05 + i * 0.055), 0.2 - i * 0.06, 0], r: [0, 0, -d * (0.35 + i * 0.3)] })
        } else if (kind === 'swordsman') {
          b.lathe(steel, [[0.002, 0.095], [0.065, 0.075], [0.098, 0.02], [0.102, -0.03]], { seg: 22, r: [0, 0, -d * 0.2] })
          b.torus(brass, 0.101, 0.005, { p: [d * 0.008, -0.03, 0], r: [Math.PI / 2, d * 0.2, 0] })
        }
      })
      at(fore, () => {
        if (plate) {
          b.ball(steel, 0.068 * w, { s: [1, 1.05, 1.08] })
          b.cyl(steel, 0.062, 0.05, 0.02, 7, { p: [d * 0.062 * w, 0, 0.005], r: [0, 0, Math.PI / 2] })
          b.ball(brass, 0.013, { p: [d * 0.076 * w, 0, 0.005] }, 8)
          b.lathe(steel, [[0.06 * w, -0.04], [0.068 * w, -0.1], [0.06 * w, -0.18], [0.05 * w, -0.25]], { seg: 20 })
          b.lathe(steel, [[0.086 * w, -0.155], [0.072 * w, -0.2], [0.052 * w, -0.262], [0.05 * w, -0.285]], { seg: 20 })
          b.torus(brass, 0.086 * w, 0.005, { p: [0, -0.156, 0], r: [Math.PI / 2, 0, 0] })
        } else {
          b.lathe(leather, [[0.05, -0.09], [0.056, -0.14], [0.049, -0.24], [0.046, -0.27]], { seg: 16 })
          for (const y of [-0.12, -0.18, -0.24]) b.torus(brass, 0.054, 0.004, { p: [0, y, 0], r: [Math.PI / 2, 0, 0] })
        }
        if (kind === 'villager') {
          b.lathe(skin, [[0.03, -0.24], [0.026, -0.27], [0.027, -0.3]], { seg: 14, s: [0.8, 1, 1.05] })
          b.ball(skin, 0.04, { p: [0, -0.325, 0.002], s: [0.52, 1.15, 0.98] }, 18)
          for (let i = 0; i < 4; i++) {
            const z = 0.03 - i * 0.0185
            const l = [0.066, 0.076, 0.071, 0.056][i]
            b.tube(skin, [[0, -0.345, z * 0.92], [-d * 0.003, -0.362 - l * 0.35, z], [-d * 0.011, -0.36 - l * 0.72, z * 0.98], [-d * 0.026, -0.357 - l, z * 0.95]], 0.0092 - (i === 3 ? 0.0012 : 0), { taper: 0.72, sides: 9, steps: 9 })
            b.ball(skin, 0.0072, { p: [-d * 0.026, -0.357 - l, z * 0.95] }, 8)
          }
          b.tube(skin, [[-d * 0.004, -0.292, 0.026], [-d * 0.013, -0.318, 0.046], [-d * 0.02, -0.35, 0.053], [-d * 0.022, -0.368, 0.05]], 0.0118, { taper: 0.72, sides: 9, steps: 8 })
          b.ball(skin, 0.0086, { p: [-d * 0.022, -0.368, 0.05] }, 8)
          return
        }
        const glove = plate ? steel : leather
        b.ball(glove, 0.05, { p: [0, -0.318, 0], s: [0.62, 0.98, 0.9] }, 16)
        for (let i = 0; i < 4; i++) {
          const y = -0.287 - i * 0.0215
          b.tube(glove, [[d * 0.012, y, 0.03], [-d * 0.02, y, 0.041], [-d * 0.042, y, 0.024], [-d * 0.043, y, 0.0], [-d * 0.03, y, -0.012]], 0.0118, { taper: 0.88, sides: 8, steps: 9 })
        }
        b.tube(glove, [[-d * 0.0, -0.268, 0.024], [-d * 0.02, -0.272, 0.05], [-d * 0.044, -0.285, 0.044]], 0.0135, { taper: 0.8, sides: 8, steps: 7 })
      })
      const trousers: Paint = plate ? mail : { hex: kind === 'villager' ? 0x54483a : 0x2f2b2e, mat: 'cloth' }
      at(leg, () => {
        b.lathe(trousers, [[0.08 * w, 0.04], [0.094 * w, -0.05], [0.086 * w, -0.24], [0.066 * w, -0.42], [0.07 * w, -0.52], [0.068 * w, -0.6], [0.05 * w, -0.8], [0.045 * w, -0.86]], {
          fine: 26, seg: 14, blend: { to: idx(shin), from: -0.38, until: -0.52 },
        })
        if (plate) {
          b.lathe(steel, [[0.098 * w, -0.09], [0.103 * w, -0.16], [0.093 * w, -0.28], [0.08 * w, -0.4]], { seg: 22 })
          b.tube(brass, [[d * 0.02, -0.12, 0.103 * w], [d * 0.015, -0.26, 0.097 * w], [0, -0.38, 0.082 * w]], 0.005)
          for (let i = 0; i < 3; i++) {
            b.lathe(steel, [[(0.118 - i * 0.002) * w, 0.03 - i * 0.055], [(0.126 - i * 0.002) * w, -0.01 - i * 0.055], [(0.128 - i * 0.002) * w, -0.035 - i * 0.055]], { seg: 12, arc: [d > 0 ? -0.25 : -1.35, 1.6], p: [0, 0, 0] })
          }
        }
      })
      at(shin, () => {
        if (plate) {
          b.ball(steel, 0.076 * w, { p: [0, 0, 0.008], s: [1, 1.08, 1.1] })
          b.box(brass, 0.012, 0.09, 0.02, { p: [0, 0.005, 0.088 * w], round: 0.005 })
          b.cyl(steel, 0.06, 0.045, 0.018, 7, { p: [d * 0.07 * w, 0, -0.005], r: [0, 0, Math.PI / 2] })
          b.lathe(steel, [[0.068 * w, -0.055], [0.08 * w, -0.14], [0.072 * w, -0.24], [0.055 * w, -0.36], [0.06 * w, -0.41]], {
            seg: 22,
            shape: (v) => {
              if (v.z < 0) v.z *= 1 + 0.24 * Math.exp(-(((v.y + 0.15) / 0.09) ** 2))
              else v.z += 0.012 * Math.max(0, 1 - Math.abs(v.x) / 0.03)
            },
          })
          for (let i = 0; i < 5; i++) {
            b.ball(steel, 0.056 * w, { p: [0, -0.428 - i * 0.004, -0.015 + i * 0.042], s: [0.94 - i * 0.05, 0.82 - i * 0.09, 0.62] }, 12)
          }
          b.ball(steel, 0.045 * w, { p: [0, -0.448, 0.185], s: [0.8, 0.45, 1] }, 12)
          b.box(boot, 0.07 * w, 0.02, 0.235, { p: [0, -0.482, 0.07], round: 0.009 })
        } else {
          b.lathe(boot, [[0.078, -0.13], [0.072, -0.2], [0.058, -0.34], [0.056, -0.42]], { seg: 16 })
          b.lathe(leather, [[0.082, -0.12], [0.084, -0.15], [0.076, -0.17]], { seg: 16 })
          b.ball(boot, 0.058, { p: [0, -0.435, 0.02], s: [0.95, 0.85, 1.1] })
          b.ball(boot, 0.055, { p: [0, -0.448, 0.11], s: [0.9, 0.68, 1.55] })
          b.box(0x1b1410, 0.08, 0.02, 0.225, { p: [0, -0.485, 0.068], round: 0.008 })
        }
      })
    }
    this.arm(b, at, { steel, brass, cloth, leather }, w)
  }

  private drone(b: Builder): void {
    const shell: Paint = { hex: 0xc6cede, mat: 'steel' }
    const dark: Paint = { hex: 0x3a4152, mat: 'panel' }
    b.ball(shell, 0.27, { p: [0, 0.35, 0], s: [1, 0.72, 1.08] }, 28)
    b.torus(dark, 0.275, 0.035, { p: [0, 0.35, 0], r: [Math.PI / 2, 0, 0], seg: 36 })
    b.torus(this.fire, 0.292, 0.01, { p: [0, 0.35, 0], r: [Math.PI / 2, 0, 0], seg: 36 })
    b.cyl(dark, 0.12, 0.14, 0.12, 24, { p: [0, 0.35, 0.25], r: [Math.PI / 2, 0, 0] })
    b.ball(this.fire, 0.085, { p: [0, 0.35, 0.3], s: [1, 1, 0.5] }, 18)
    b.torus(shell, 0.1, 0.016, { p: [0, 0.35, 0.315], seg: 24 })
    for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      b.tube(dark, [[x * 0.16, 0.4, z * 0.16], [x * 0.3, 0.47, z * 0.3], [x * 0.42, 0.46, z * 0.42]], 0.028, { taper: 0.8 })
      b.torus(shell, 0.17, 0.024, { p: [x * 0.46, 0.46, z * 0.46], r: [Math.PI / 2, 0, 0], seg: 28 })
      b.torus(this.fire, 0.15, 0.006, { p: [x * 0.46, 0.44, z * 0.46], r: [Math.PI / 2, 0, 0], seg: 28 })
      b.cyl(dark, 0.03, 0.03, 0.07, 10, { p: [x * 0.46, 0.46, z * 0.46] })
      for (let k = 0; k < 3; k++) b.box(dark, 0.3, 0.006, 0.03, { p: [x * 0.46, 0.485, z * 0.46], r: [0.2, (k * Math.PI) / 3, 0] })
    }
    for (const s of [-1, 1]) b.cyl(dark, 0.022, 0.028, 0.32, 10, { p: [s * 0.1, 0.17, 0.14], r: [Math.PI / 2, 0, 0] })
    b.box(dark, 0.26, 0.09, 0.2, { p: [0, 0.18, 0.02], round: 0.02 })
  }

  private themedHead(b: Builder, m: Record<'steel' | 'brass' | 'cloth' | 'mail' | 'leather', Paint>): boolean {
    const { theme, kind } = this.look
    if (!theme || kind === 'warden') return false
    const big = kind === 'brute' ? 1.12 : 1
    const eyes = (y: number, z: number, r: number) => {
      for (const s of [-1, 1]) b.ball(this.fire, r, { p: [s * 0.04 * big, y, z], s: [1.5, 0.62, 0.5], r: [0, 0, s * 0.22] }, 8)
    }
    if (theme === 'gold') {
      b.ball(VOID, 0.108 * big, { p: [0, 0.1, 0.005], s: [0.95, 1.15, 0.95] })
      b.lathe(m.steel, [[0.07 * big, -0.045], [0.104 * big, 0.0], [0.122 * big, 0.08], [0.126 * big, 0.17], [0.108 * big, 0.255]], {
        seg: 34, fine: 20, arc: [-1.25, 2.5], s: [1, 1, 1.12],
        shape: (v) => {
          v.z += 0.028 * Math.exp(-((v.x / 0.014) ** 2)) * Math.exp(-(((v.y - 0.1) / 0.035) ** 2)) - 0.014 * Math.exp(-(((Math.abs(v.x) - 0.045) / 0.02) ** 2)) * Math.exp(-(((v.y - 0.138) / 0.018) ** 2))
          v.z += 0.008 * Math.exp(-(((v.y - 0.045) / 0.012) ** 2)) * Math.exp(-((v.x / 0.03) ** 2))
        },
      })
      for (const s of [-1, 1]) b.box(VOID, 0.046, 0.014, 0.02, { p: [s * 0.045 * big, 0.138, 0.128 * big], r: [0, s * 0.35, s * 0.1] })
      eyes(0.138, 0.137 * big, 0.009)
      const wrap: Paint = { hex: 0x24608e, mat: 'cloth' }
      b.lathe(wrap, [[0.25 * big, -0.16], [0.215 * big, -0.04], [0.172 * big, 0.1], [0.148 * big, 0.2], [0.09 * big, 0.285], [0.001, 0.31]], { seg: 40, fine: 20, arc: [0.92, Math.PI * 2 - 1.84], s: [1, 1, 1.06] })
      for (let i = 0; i < 6; i++) {
        const y = -0.13 + i * 0.062
        const r = [0.243, 0.226, 0.204, 0.183, 0.167, 0.157][i] * big
        b.lathe(m.steel, [[r + 0.002, y - 0.009], [r + 0.005, y], [r + 0.001, y + 0.009]], { seg: 40, fine: 4, arc: [0.92, Math.PI * 2 - 1.84], s: [1, 1, 1.06] })
      }
      b.lathe(m.steel, [[0.135 * big, 0.235], [0.139 * big, 0.252], [0.125 * big, 0.27]], { seg: 34, s: [1, 1, 1.12] })
      b.cyl(m.steel, 0.042, 0.042, 0.014, 26, { p: [0, 0.285, 0.142 * big], r: [Math.PI / 2 - 0.25, 0, 0] })
      b.ball(this.fire, 0.018, { p: [0, 0.287, 0.151 * big] }, 10)
      if (kind === 'brute') for (let i = 0; i < 9; i++) {
        const a = ((i - 4) / 4) * 1.15
        b.cyl(m.steel, 0.004, 0.024, 0.26, 6, { p: [Math.sin(a) * 0.24, 0.27 + Math.cos(a) * 0.17, -0.06], r: [0, 0, -a], s: [1, 1, 0.4] })
      }
      return true
    }
    if (theme === 'ice') {
      b.ball(VOID, 0.11 * big, { p: [0, 0.1, 0.01], s: [0.95, 1.15, 0.98] })
      const ice: Paint = { hex: 0xb4e0f6, mat: 'ice' }
      const fur: Paint = { hex: 0xb9c0c8, mat: 'cloth' }
      if (kind === 'archer') {
        b.lathe(m.cloth, [[0.16, -0.08], [0.14, 0.02], [0.15, 0.12], [0.142, 0.21], [0.09, 0.28], [0.001, 0.305]], { seg: 30, fine: 18, arc: [0.72, Math.PI * 2 - 1.44], s: [1, 1, 1.14], shape: (v) => { if (v.z < 0 && v.y > 0.12) v.z -= (v.y - 0.12) * 0.55; if (v.z > 0.05 && v.y > 0.1) v.z += 0.03 } })
        for (let i = 0; i < 5; i++) b.cyl(ice, 0.001, 0.014, 0.12 + (i % 2) * 0.05, 6, { p: [(i - 2) * 0.034, 0.005 - (i % 2) * 0.02, 0.105], r: [Math.PI + 0.12, 0, 0] })
      } else {
        b.lathe(m.steel, [[0.142 * big, 0.12], [0.14 * big, 0.18], [0.118 * big, 0.25], [0.06 * big, 0.3], [0.001, 0.315]], { seg: 32, fine: 16, s: [1, 1, 1.1] })
        b.box(m.steel, 0.026, 0.12, 0.016, { p: [0, 0.1, 0.152 * big], round: 0.005 })
        for (let i = 0; i < 26; i++) {
          const a = 0.75 + (i / 25) * (Math.PI * 2 - 1.5)
          b.tube(fur, [[Math.sin(a) * 0.13 * big, 0.13, Math.cos(a) * 0.14 * big], [Math.sin(a) * 0.165 * big, 0.06, Math.cos(a) * 0.175 * big], [Math.sin(a) * 0.17 * big, -0.05 - (i % 3) * 0.018, Math.cos(a) * 0.175 * big]], 0.021, { taper: 0.35, sides: 5, steps: 5, vary: 0.15 })
        }
        for (let i = 0; i < 7; i++) {
          const a = ((i - 3) / 3) * 0.95
          b.cyl(ice, 0.001, 0.022 * big, (0.24 - Math.abs(i - 3) * 0.034) * big, 6, { p: [Math.sin(a) * 0.15 * big, 0.26 + Math.cos(a) * 0.1 * big, -0.02], r: [-0.2, 0, -a * 0.85] })
        }
      }
      eyes(0.128, 0.114 * big, 0.012)
      return true
    }
    if (theme === 'chrome') {
      const dark: Paint = { hex: 0x232938, mat: 'panel' }
      b.lathe(dark, [[0.075, -0.09], [0.08, 0], [0.09, 0.05]], { seg: 20 })
      b.ball(m.steel, 0.128 * big, { p: [0, 0.135, 0], s: [0.94, 1.2, 1.12] }, 30)
      b.lathe(dark, [[0.1185 * big, 0.082], [0.127 * big, 0.13], [0.1235 * big, 0.178]], { seg: 30, arc: [-1.3, 2.6], s: [1, 1, 1.16] })
      b.lathe(this.fire, [[0.1265 * big, 0.118], [0.1285 * big, 0.13], [0.1275 * big, 0.142]], { seg: 30, arc: [-1.1, 2.2], s: [1, 1, 1.16] })
      b.box(m.steel, 0.09 * big, 0.05, 0.06, { p: [0, 0.035, 0.1 * big], round: 0.018 })
      b.box(dark, 0.055, 0.008, 0.02, { p: [0, 0.035, 0.133 * big] })
      for (const s of [-1, 1]) {
        b.cyl(dark, 0.034, 0.038, 0.03, 18, { p: [s * 0.122 * big, 0.13, -0.005], r: [0, 0, Math.PI / 2] })
        b.torus(this.fire, 0.026, 0.004, { p: [s * 0.139 * big, 0.13, -0.005], r: [0, Math.PI / 2, 0], seg: 18 })
        b.cyl(dark, 0.004, 0.007, 0.15, 6, { p: [s * 0.128 * big, 0.24, -0.03], r: [-0.3, 0, -s * 0.12] })
      }
      b.tube(dark, [[0, 0.17, 0.142 * big], [0, 0.29, 0.06], [0, 0.28, -0.07], [0, 0.14, -0.142 * big]], 0.012)
      return true
    }
    b.box(m.steel, 0.3, 0.34, 0.3, { p: [0, 0.14, 0], noise: 0.12 })
    b.box(m.steel, 0.34, 0.09, 0.12, { p: [0, 0.235, 0.13], round: 0.03 })
    b.box(m.steel, 0.09, 0.14, 0.09, { p: [0, 0.13, 0.17], round: 0.025 })
    b.box(m.steel, 0.24, 0.08, 0.1, { p: [0, 0.0, 0.13], round: 0.025 })
    b.lathe(m.brass, [[0.2, 0.29], [0.215, 0.32], [0.2, 0.35]], { seg: 28 })
    for (const s of [-1, 1]) b.box(this.fire, 0.07, 0.03, 0.03, { p: [s * 0.075, 0.172, 0.148] })
    return true
  }

  private head(b: Builder, m: Record<'steel' | 'brass' | 'cloth' | 'mail' | 'leather', Paint>): void {
    if (this.look.head && this.look.kind !== 'villager') {
      b.lathe(m.mail, [[0.15, -0.09], [0.118, -0.03], [0.092, 0.02], [0.088, 0.045]], { seg: 26, s: [1, 1, 0.95] })
      return
    }
    if (this.themedHead(b, m)) return
    const kind = this.look.kind
    if (kind === 'knight') {
      b.ball(VOID, 0.115, { p: [0, 0.13, 0] })
      b.lathe(m.steel, [[0.098, 0.0], [0.118, 0.05], [0.134, 0.13], [0.128, 0.21], [0.092, 0.275], [0.04, 0.305], [0.001, 0.312]], {
        seg: 40, fine: 26, s: [1, 1, 1.14],
        shape: (v) => {
          v.z += 0.02 * Math.max(0, 1 - Math.abs(v.x) / 0.02) * (v.y > 0.16 ? 1 : 0) * Math.sign(v.z || 1) * 0.4
        },
      })
      b.lathe(m.steel, [[0.105, 0.0], [0.13, 0.045], [0.14, 0.1], [0.141, 0.142]], {
        seg: 30, fine: 16, arc: [-1.5, 3], s: [1, 1, 1.16],
        shape: (v) => {
          v.z += 0.062 * Math.exp(-(((v.y - 0.075) / 0.06) ** 2)) * Math.max(0, 1 - Math.abs(v.x) / 0.115)
        },
      })
      b.lathe(m.steel, [[0.142, 0.166], [0.138, 0.2], [0.122, 0.235]], { seg: 30, fine: 8, arc: [-1.5, 3], s: [1, 1, 1.16] })
      b.lathe(VOID, [[0.1375, 0.13], [0.139, 0.154], [0.1375, 0.178]], { seg: 24, arc: [-1.35, 2.7], s: [1, 1, 1.15] })
      b.lathe(m.brass, [[0.143, 0.139], [0.146, 0.143], [0.143, 0.147]], { seg: 30, arc: [-1.5, 3], s: [1, 1, 1.17] })
      b.tube(m.brass, [[0, 0.15, 0.17], [0, 0.23, 0.146], [0, 0.3, 0.07], [0, 0.318, -0.02], [0, 0.26, -0.12], [0, 0.14, -0.155]], 0.008)
      for (let r = 0; r < 3; r++) for (let i = 0; i < 4; i++) b.ball(VOID, 0.0065, { p: [0.035 + i * 0.019, 0.05 + r * 0.021, 0.196 - i * 0.017 - r * 0.001] }, 6)
      for (const s of [-1, 1]) {
        b.cyl(m.brass, 0.022, 0.022, 0.02, 16, { p: [s * 0.138, 0.16, 0], r: [0, 0, Math.PI / 2] })
      }
      b.lathe(m.mail, [[0.15, -0.09], [0.125, -0.02], [0.105, 0.03]], { seg: 24 })
      const plume = { hex: this.look.gilded ? 0xf2ead8 : 0x9c1f27, mat: 'cloth' } as const
      for (let i = 0; i < 118; i++) {
        const t = ((i * 0.618) % 1)
        const s = (((i * 7919) % 97) / 97 - 0.5) * 2
        const q = ((i * 5113) % 89) / 89
        const z = 0.075 - t * 0.215
        const y = 0.318 - Math.max(0, t - 0.35) * 0.13
        const lift = 0.085 + (1 - t) * 0.045 + q * 0.03
        const len = 0.17 + Math.sin(Math.min(1, t * 1.25) * Math.PI) * 0.06 + q * 0.1
        b.tube(plume, [[s * 0.006, y - 0.01, z], [s * 0.02, y + lift, z - 0.02 - t * 0.02], [s * 0.042, y + lift * 0.86 - q * 0.02, z - len * 0.55], [s * 0.058, y - 0.05 - q * 0.05 - t * 0.05, z - len * 0.95], [s * 0.062, y - 0.15 - q * 0.09 - t * 0.04, z - len]], 0.0075, { taper: 0.3, sides: 3, steps: 9, vary: 0.42 })
      }
      b.lathe(m.brass, [[0.012, 0.3], [0.02, 0.315], [0.012, 0.332]], { seg: 14, p: [0, 0, -0.02], s: [1, 1, 4.6] })
      return
    }
    if (kind === 'swordsman') {
      b.ball(VOID, 0.108, { p: [0, 0.1, 0.012], s: [0.95, 1.15, 0.98] })
      b.lathe(m.mail, [[0.15, -0.08], [0.125, 0], [0.12, 0.08], [0.125, 0.17], [0.11, 0.2]], { seg: 24, arc: [0.75, Math.PI * 2 - 1.5] })
      b.lathe(m.steel, [[0.205, 0.158], [0.2, 0.166], [0.15, 0.2], [0.128, 0.215], [0.124, 0.25], [0.09, 0.3], [0.035, 0.325], [0.001, 0.33]], { seg: 32, s: [1, 1, 1.1] })
      b.lathe(m.brass, [[0.13, 0.205], [0.134, 0.215], [0.13, 0.227]], { seg: 32, s: [1, 1, 1.1] })
      for (let i = 0; i < 10; i++) b.ball(m.brass, 0.007, { p: [Math.sin((i / 10) * 6.28) * 0.133, 0.216, Math.cos((i / 10) * 6.28) * 0.147] }, 6)
    } else if (kind === 'archer') {
      b.ball(VOID, 0.108, { p: [0, 0.1, 0.012], s: [0.95, 1.15, 0.98] })
      b.lathe(m.cloth, [[0.15, -0.06], [0.135, 0.02], [0.148, 0.12], [0.14, 0.21], [0.09, 0.275], [0.001, 0.3]], {
        seg: 30, fine: 18, arc: [0.7, Math.PI * 2 - 1.4], s: [1, 1, 1.12],
        shape: (v) => {
          if (v.z < 0 && v.y > 0.12) v.z -= (v.y - 0.12) * 0.5
          if (v.z > 0.05 && v.y > 0.1) v.z += 0.03
          v.x += Math.sin(v.y * 40) * 0.003
        },
      })
      b.lathe(m.leather, [[0.112, 0.0], [0.116, 0.04], [0.11, 0.075]], { seg: 20, arc: [-1.1, 2.2], s: [1, 1, 1.1] })
    } else if (kind === 'brute') {
      b.lathe(m.steel, [[0.125, -0.04], [0.14, 0.02], [0.146, 0.13], [0.138, 0.24], [0.125, 0.275]], { seg: 28, fine: 0, s: [1, 1, 1.12], shape: (v) => { v.z += v.z > 0 ? 0.035 * Math.max(0, 1 - Math.abs(v.x) / 0.1) : 0 } })
      b.cyl(m.steel, 0.09, 0.128, 0.035, 28, { p: [0, 0.29, 0], s: [1, 1, 1.12] })
      b.box(m.brass, 0.02, 0.3, 0.014, { p: [0, 0.12, 0.197], r: [0.0, 0, 0] })
      b.lathe(m.brass, [[0.147, 0.148], [0.152, 0.158], [0.147, 0.168]], { seg: 24, arc: [-1.4, 2.8], s: [1, 1, 1.15], shape: (v) => { v.z += 0.034 * Math.max(0, 1 - Math.abs(v.x) / 0.1) } })
      for (const s of [-1, 1]) {
        b.box(VOID, 0.075, 0.02, 0.02, { p: [s * 0.055, 0.13, 0.176], r: [0, s * 0.36, 0] })
        b.tube({ hex: 0xb8a98a, mat: 'skin' }, [[s * 0.12, 0.23, 0], [s * 0.22, 0.25, 0.02], [s * 0.27, 0.36, 0.04], [s * 0.24, 0.45, 0.06]], 0.034, { taper: 0.12 })
        for (let i = 0; i < 6; i++) b.ball(VOID, 0.007, { p: [s * (0.03 + (i % 3) * 0.022), 0.02 + Math.floor(i / 3) * 0.03, 0.183 - (i % 3) * 0.012] }, 6)
      }
    } else if (kind === 'warden') {
      b.ball(VOID, 0.112, { p: [0, 0.12, 0.005], s: [1, 1.2, 1] })
      b.lathe(m.steel, [[0.1, -0.03], [0.128, 0.04], [0.14, 0.14], [0.128, 0.24], [0.08, 0.31], [0.001, 0.335]], { seg: 32, fine: 22, arc: [0.62, Math.PI * 2 - 1.24], s: [1, 1, 1.12] })
      b.lathe(m.steel, [[0.09, -0.08], [0.112, -0.02], [0.13, 0.05], [0.132, 0.1]], { seg: 24, arc: [-0.9, 1.8], s: [1, 1, 1.15], shape: (v) => { v.z += 0.035 * Math.max(0, 1 - Math.abs(v.x) / 0.08) } })
      b.tube(m.brass, [[0, 0.09, 0.172], [0, 0.2, 0.165], [0, 0.29, 0.1]], 0.01)
      b.lathe(m.brass, [[0.142, 0.21], [0.15, 0.225], [0.143, 0.24]], { seg: 32, s: [1, 1, 1.12] })
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2
        const h = i % 3 === 0 ? 0.24 : 0.13
        b.cyl(m.brass, 0.001, this.look.theme === 'ice' ? 0.026 : 0.017, h * (this.look.theme === 'ice' ? 1.35 : 1), 6, { p: [Math.sin(a) * 0.15, 0.235 + h / 2, Math.cos(a) * 0.168], r: [Math.cos(a) * 0.2, 0, -Math.sin(a) * 0.2], s: [1, 1, 0.6] })
      }
    } else {
      return
    }
    for (const s of [-1, 1]) {
      const z = { swordsman: 0.112, archer: 0.112, brute: 0.18, warden: 0.118, drone: 0 }[kind]
      b.ball(this.fire, kind === 'warden' ? 0.014 : 0.012, { p: [s * 0.04, kind === 'warden' ? 0.142 : 0.128, z], s: [1.5, 0.62, 0.5], r: [0, 0, s * 0.25] }, 8)
    }
  }

  private arm(b: Builder, at: (j: Bone, f: () => void) => void, m: Record<'steel' | 'brass' | 'cloth' | 'leather', Paint>, w: number): void {
    const kind = this.look.kind
    const blade: Paint = { hex: kind === 'warden' ? 0x7a7488 : this.look.gilded ? 0xfff2d0 : kind === 'knight' ? 0xe4eaf0 : 0x8d8a90, mat: 'steel' }
    const wood: Paint = { hex: 0x6e4a2c, mat: 'wood' }
    const X = Math.PI / 2
    const arms = this.look.weapon
    if (arms) at('hand', () => this.themedWeapon(b, arms, m))
    else at('hand', () => {
      if (kind === 'knight' || kind === 'swordsman' || kind === 'warden') {
        const k = kind === 'warden' ? 1.42 : 1
        const L = 0.88 * k
        b.cyl(m.leather, 0.016, 0.018, 0.2, 10, { r: [X, 0, 0], p: [0, 0, -0.02] })
        for (let i = 0; i < 7; i++) b.torus(m.brass, 0.0185, 0.0022, { p: [0, 0, -0.1 + i * 0.027], seg: 10 })
        b.ball(m.brass, 0.032, { p: [0, 0, -0.145], s: [0.7, 1, 1] })
        b.ball(kind === 'knight' ? AQUA : this.fire, 0.013, { p: [0.021, 0, -0.145] }, 8)
        b.tube(m.brass, [[0, -0.135 * k, 0.12], [0, -0.07, 0.092], [0, 0, 0.088], [0, 0.07, 0.092], [0, 0.135 * k, 0.12]], 0.014)
        for (const s of [-1, 1]) b.ball(m.brass, 0.021, { p: [0, s * 0.137 * k, 0.122] }, 10)
        b.box(m.brass, 0.032, 0.066, 0.045, { p: [0, 0, 0.1], round: 0.01 })
        b.cyl(blade, 0.027 * k, 0.034 * k, L, 4, { p: [0, 0, 0.11 + L / 2], r: [X, 0, 0], s: [0.3, 1, 1.15] })
        b.cyl(blade, 0.0005, 0.027 * k, 0.12, 4, { p: [0, 0, 0.17 + L], r: [X, 0, 0], s: [0.3, 1, 1.15] })
        const rune = kind === 'warden' ? this.fire : this.look.gilded ? { hex: 0xffc766, mat: 'glow' as const } : null
        if (rune) for (let i = 0; i < 9; i++) b.box(rune, 0.0245 * k, 0.007, 0.03 + (i % 3) * 0.012, { p: [0, 0, 0.22 + i * 0.07 * k] })
        else for (const s of [-1, 1]) b.box({ hex: 0x9aa3ad, mat: 'steel' }, 0.002, 0.012, L * 0.66, { p: [s * 0.0104, 0, 0.12 + L * 0.34] })
        this.base.position.z = 0.25
        this.tip.position.z = 0.2 + L
      } else if (kind === 'brute' && !this.look.theme) {
        b.model('mace', { p: [0, 0, 0.42], r: [X, 0, 0], s: [2.5, 2.15, 2.5], vary: 0 }, 0xb8b4b8)
        this.base.position.z = 0.6
        this.tip.position.z = 1.05
      } else if (kind === 'brute') {
        b.cyl(wood, 0.019, 0.022, 1.25, 10, { p: [0, 0, 0.34], r: [X, 0, 0] })
        for (const z of [-0.26, 0.2, 0.72]) b.cyl(m.brass, 0.026, 0.026, 0.05, 12, { p: [0, 0, z], r: [X, 0, 0] })
        b.box(m.steel, 0.15, 0.34, 0.16, { p: [0, 0, 0.92], round: 0.025 })
        for (const s of [-1, 1]) {
          b.box(m.steel, 0.18, 0.07, 0.19, { p: [0, s * 0.17, 0.92], round: 0.02 })
          b.cyl(m.brass, 0.001, 0.05, 0.11, 4, { p: [0, s * 0.255, 0.92], r: [s > 0 ? 0 : Math.PI, 0, 0] })
        }
        b.cyl(m.steel, 0.001, 0.035, 0.16, 6, { p: [0, 0, 1.07], r: [X, 0, 0] })
        this.base.position.z = 0.6
        this.tip.position.z = 1.05
      }
    })
    at('foreL', () => {
      if (kind === 'archer' && !arms) {
        b.tube(wood, [[0, -0.33, -0.62], [0, -0.42, -0.5], [0, -0.38, -0.2], [0, -0.33, 0], [0, -0.38, 0.2], [0, -0.42, 0.5], [0, -0.33, 0.62]], 0.017, { steps: 30 })
        b.cyl(m.leather, 0.024, 0.024, 0.13, 10, { p: [0, -0.335, 0], r: [X, 0, 0] })
        b.tube(0xd8d0c0, [[0, -0.33, -0.62], [0, -0.2, 0], [0, -0.33, 0.62]], 0.0025, { sides: 4, steps: 2 })
      }
      if (kind === 'knight' || (kind === 'brute' && !this.look.theme)) {
        const k = kind === 'knight' ? 0.82 : 1.02
        const put = { p: [kind === 'knight' ? 0.115 : 0.15, kind === 'knight' ? -0.2 : -0.12, 0.03] as Vec, r: [0, X, 0.05] as Vec, s: [k, k, k] as Vec, vary: 0 }
        const tone = this.look.gilded ? 0xfff0d2 : kind === 'knight' ? 0xf4f0ea : 0x6e5a56
        b.model('shield', put, tone).model('shieldrim', put, this.look.gilded ? 0xffd48a : kind === 'knight' ? 0xffffff : 0x8a8488)
      } else if (kind === 'brute') {
        const wide = 0.31 * w
        const tall = 0.56
        const put = { p: [0.085, -0.16, 0] as Vec, r: [0, X, 0] as Vec }
        const sheet = (paint: Paint, sx: number, sy: number, depth: number, off: number) =>
          b.add(new THREE.BoxGeometry(wide * 2 * sx, tall * 2 * sy, depth, 18, 24, 1), paint, { ...put, shape: (v) => { v.z += off - v.x * v.x * 0.85 } })
        sheet(m.steel, 1, 1, 0.022, 0)
        sheet(m.cloth, 0.88, 0.9, 0.024, 0.004)
        b.lathe(m.steel, [[0.13, 0], [0.12, 0.03], [0.07, 0.075], [0.001, 0.09]], { p: [0.1, -0.16, 0], r: [0, 0, -X], seg: 24 })
        b.cyl(m.brass, 0.001, 0.03, 0.12, 8, { p: [0.23, -0.16, 0], r: [0, 0, -X] })
        for (const y of [-0.62, 0.3]) for (let i = 0; i < 5; i++) b.ball(m.brass, 0.018, { p: [0.105 - ((i - 2) * 0.14) ** 2 * 0.85, y, (i - 2) * 0.14] }, 8)
      }
    })
  }

  private themedWeapon(b: Builder, kind: NonNullable<Look['weapon']>, m: Record<'steel' | 'brass' | 'cloth' | 'leather', Paint>): void {
    const X = Math.PI / 2
    const wood: Paint = { hex: 0x7a5230, mat: 'leather' }
    if (kind === 'spear' || kind === 'staff') {
      b.cyl(wood, 0.016, 0.018, 2.05, 10, { p: [0, 0, 0.3], r: [X, 0, 0] })
      for (const z of [-0.7, -0.05, 0.12, 1.22]) b.cyl(m.steel, 0.024, 0.024, 0.06, 14, { p: [0, 0, z], r: [X, 0, 0] })
      if (kind === 'spear') {
        b.cyl(m.steel, 0.062, 0.026, 0.12, 4, { p: [0, 0, 1.36], r: [X, 0, 0], s: [0.22, 1, 1] })
        b.cyl(m.steel, 0.001, 0.062, 0.34, 4, { p: [0, 0, 1.59], r: [X, 0, 0], s: [0.22, 1, 1] })
        for (let i = 0; i < 5; i++) b.tube(m.cloth, [[0, 0, 1.24], [Math.sin(i * 1.26) * 0.05, Math.cos(i * 1.26) * 0.05, 1.12], [Math.sin(i * 1.26) * 0.05, Math.cos(i * 1.26) * 0.05 - 0.05, 0.98]], 0.012, { taper: 0.4, sides: 5 })
        this.tip.position.z = 1.75
      } else {
        b.torus(m.steel, 0.15, 0.018, { p: [0, 0, 1.46], r: [0, X, 0], seg: 34 })
        b.ball(this.fire, 0.075, { p: [0, 0, 1.46] }, 18)
        for (let i = 0; i < 12; i++) b.cyl(m.steel, 0.001, 0.016, 0.1, 5, { p: [0, Math.cos(i * 0.5236) * 0.205, 1.46 + Math.sin(i * 0.5236) * 0.205], r: [i * 0.5236, 0, 0] })
        this.tip.position.z = 1.5
      }
      this.base.position.z = 1.1
    } else if (kind === 'axe') {
      const ice: Paint = { hex: 0xa8dcf6, mat: 'ice' }
      b.cyl(wood, 0.02, 0.022, 0.95, 10, { p: [0, 0, 0.24], r: [X, 0, 0] })
      for (const z of [-0.2, 0.5, 0.68]) b.cyl(m.steel, 0.03, 0.03, 0.05, 12, { p: [0, 0, z], r: [X, 0, 0] })
      for (const s of [1, -1]) {
        const k = s > 0 ? 1 : 0.55
        b.add(new THREE.CylinderGeometry(0.24 * k, 0.24 * k, 0.03, 26, 1, false, 0, Math.PI), ice, { p: [0, s * 0.05, 0.6], r: [0, 0, X], s: [1, 1, 1], shape: (v) => { const r = Math.hypot(v.x, v.z); v.y *= 1.2 - Math.min(1, r / (0.24 * k)) * 1.05 } })
        for (let i = 0; i < 3; i++) b.cyl(ice, 0.001, 0.02, 0.15 * k, 5, { p: [0, s * (0.2 * k + 0.05), 0.5 + i * 0.1], r: [s > 0 ? 0 : Math.PI, 0, 0] })
      }
      this.base.position.z = 0.4
      this.tip.position.z = 0.8
    } else {
      const energy = kind === 'energy'
      b.cyl(m.leather, 0.018, 0.02, 0.22, 12, { p: [0, 0, -0.01], r: [X, 0, 0] })
      b.box(m.steel, 0.045, energy ? 0.1 : 0.17, 0.06, { p: [0, 0, 0.12], round: 0.012 })
      if (energy) {
        b.box({ hex: 0x303848, mat: 'panel' }, 0.024, 0.045, 0.92, { p: [0, -0.012, 0.6], round: 0.006 })
        b.box(this.fire, 0.014, 0.02, 0.98, { p: [0, 0.022, 0.64], round: 0 })
        b.cyl(this.fire, 0.001, 0.012, 0.1, 4, { p: [0, 0.018, 1.17], r: [X, 0, 0] })
      } else for (let i = 0; i < 6; i++) b.cyl({ hex: i % 2 ? 0x8ccdf0 : 0xc6ecfc, mat: 'ice' }, 0.001, 0.036 - i * 0.003, 1.05 - i * 0.12, 6, { p: [(i % 2 ? 1 : -1) * 0.007 * i, 0.01 * (i % 3), 0.66 - i * 0.055], r: [X, 0, 0], s: [0.55, 1, 1] })
      this.base.position.z = 0.25
      this.tip.position.z = 1.18
    }
  }

  private addHalo(): void {
    const b = new Builder(12)
    const theme = this.look.theme
    const gold: Paint = theme === 'ice' ? { hex: 0xbfe6fa, mat: 'ice' } : theme === 'chrome' ? { hex: 0xaab4c8, mat: 'steel' } : { hex: 0xf0b04a, mat: 'brass' }
    b.torus(gold, 0.52, 0.016, { seg: 64 }).torus(gold, 0.4, 0.008, { seg: 56 })
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2
      b.box(gold, 0.03, 0.05, 0.03, { p: [Math.sin(a) * 0.548, Math.cos(a) * 0.548, 0], r: [0, 0, -a], round: 0.004 })
      if (i % 2 === 0) b.box(i % 6 === 0 ? this.fire : gold, 0.012, i % 6 === 0 ? 0.09 : 0.05, 0.012, { p: [Math.sin(a) * 0.46, Math.cos(a) * 0.46, 0], r: [0, 0, -a] })
    }
    const halo = b.group((s) => this.material(s))
    halo.position.set(0, 0.72, -0.24)
    this.joints.torso.add(halo)
    this.halo = halo
    for (const [len, t] of [[0.4, 0.02], [0.28, 0.028]]) {
      const h = new Builder(3)
      h.cyl(this.fire, 0.002, t, len, 4, { p: [0, len / 2, 0], s: [1, 1, 0.3] })
      const g = h.group((s) => this.material(s))
      g.position.set(0, 0.72, -0.24)
      this.joints.torso.add(g)
      this.hands.push(g)
    }
  }

  hit(amount = 1): void {
    this.flash = amount
  }

  setTint(hex: number, strength: number): void {
    this.tint.setHex(hex)
    this.glow = strength
  }

  update(dt: number, speed: number, pose: Pose | null, rate = 16): void {
    this.clock += dt
    this.phase += dt * (3.2 + speed * 1.3) * (speed > 0.2 ? 1 : 0)
    const run = Math.min(1, speed / 6)
    const s = Math.sin(this.phase)
    if (speed > 0.4 && s > 0 !== this.foot) {
      this.foot = s > 0
      this.stepped = true
    }
    const c = Math.cos(this.phase)
    const breath = Math.sin(this.clock * 1.8) * 0.018
    const swing = 0.25 + run * 0.6
    const moving = speed > 0.2 ? Math.min(1, speed / 2) : 0
    const still = 1 - moving
    const civil = this.look.kind === 'villager'
    const walk: Record<Joint, [number, number, number]> = {
      hips: [0, s * 0.1 * moving + 0.12 * still, c * 0.03 * moving],
      torso: [0.03 + run * 0.2 + breath, -s * 0.16 * moving - 0.06 * still, 0],
      head: [-run * 0.12 - breath, s * 0.06 * moving - 0.06 * still + Math.sin(this.clock * 0.5) * 0.12 * still, 0],
      armR: [0.05 + s * swing * moving, 0, -0.17],
      foreR: [(civil ? -0.2 : -0.5) - run * 0.6, 0, 0],
      hand: [0.5, 0, 0],
      armL: [0.02 - s * swing * moving, 0, 0.2],
      foreL: [(civil ? -0.25 : -0.45) - run * 0.6, 0, 0],
      legR: [-s * swing * 1.15 * moving + 0.08 * still, 0, -0.05],
      shinR: [Math.max(0, c) * (0.5 + run) * moving + 0.05, 0, 0],
      legL: [s * swing * 1.15 * moving - 0.1 * still, 0.12 * still, 0.06],
      shinL: [Math.max(0, -c) * (0.5 + run) * moving + 0.08, 0, 0],
    }
    const J = this.joints
    for (const j of JOINTS) {
      const t = pose?.[j] ?? walk[j]
      const r = J[j].rotation
      r.x = damp(r.x, t[0], rate, dt)
      r.y = damp(r.y, t[1], rate, dt)
      r.z = damp(r.z, t[2], rate, dt)
    }
    const bob = Math.abs(c) * 0.05 * moving * (0.4 + run)
    J.hips.position.y = damp(J.hips.position.y, 0.95 + bob - (pose?.drop ?? 0), rate, dt)
    this.body.rotation.y = pose?.spin ?? 0
    const lead = Math.min(J.legR.rotation.x, J.legL.rotation.x)
    const lag = Math.max(J.legR.rotation.x, J.legL.rotation.x)
    const flutter = Math.sin(this.clock * (2 + run * 7)) * (0.02 + run * 0.08)
    J.front.rotation.x = damp(J.front.rotation.x, Math.min(0, lead) * 0.92 + flutter * 0.4, 14, dt)
    J.frontLow.rotation.x = damp(J.frontLow.rotation.x, Math.max(0, -lead) * 0.55 + flutter, 8, dt)
    J.back.rotation.x = damp(J.back.rotation.x, Math.max(0, lag) * 0.9 + run * 0.25 - flutter * 0.4, 14, dt)
    J.backLow.rotation.x = damp(J.backLow.rotation.x, run * 0.3 - flutter, 8, dt)
    if (this.halo) {
      this.halo.rotation.z += dt * 0.25
      this.hands[0].rotation.z -= dt * 1.4
      this.hands[1].rotation.z -= dt * 0.35
    }
    if (this.cape) {
      this.root.updateMatrixWorld(true)
      this.cape.update(dt, J.torso, this.root)
    }
  }

  shade(dt: number): void {
    this.flash = Math.max(0, this.flash - dt * 6)
    const t = this.uniforms.tint.value.copy(this.tint).multiplyScalar(this.glow)
    t.r += this.flash * 0.13
    t.g += this.flash * 0.1
    t.b += this.flash * 0.07
  }

  takeStep(): boolean {
    const s = this.stepped
    this.stepped = false
    return s
  }

  setDissolve(v: number): void {
    this.uniforms.dissolve.value = v
    if (this.cape) this.cape.mesh.visible = v < 0.25
    for (const m of this.extras) {
      m.transparent = v > 0
      m.opacity = 1 - v
    }
  }

  dispose(): void {
    this.root.removeFromParent()
    this.root.traverse((o) => {
      if (o instanceof THREE.Mesh && !o.userData.shared) o.geometry.dispose()
      if (o instanceof THREE.SkinnedMesh) o.skeleton.dispose()
    })
    this.materials.forEach((m) => m.dispose())
    this.extras.forEach((m) => m.dispose())
    this.cape?.dispose()
  }
}
