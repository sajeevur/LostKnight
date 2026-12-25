import * as THREE from 'three'
import { AIR, mapsOf, pack } from './materials'

const W = 9
const H = 11
const FINE = 4
const COLS = (W - 1) * FINE + 1
const ROWS = (H - 1) * 2 + 1

export class Cape {
  readonly mesh: THREE.Mesh
  private now: THREE.Vector3[] = []
  private old: THREE.Vector3[] = []
  private dx: number
  private dy: number
  private anchorL = new THREE.Vector3()
  private anchorR = new THREE.Vector3()
  private ready = false
  private time = Math.random() * 10
  private sway = Math.random() * 6
  private across = new THREE.Vector3()
  private down = new THREE.Vector3()
  private out = new THREE.Vector3()

  constructor(hex: number, lining: number, private width: number, length: number, torn: boolean, private size: number) {
    this.dx = width / (W - 1)
    this.dy = length / (H - 1)
    for (let i = 0; i < W * H; i++) {
      this.now.push(new THREE.Vector3())
      this.old.push(new THREE.Vector3())
    }
    const g = new THREE.PlaneGeometry(1, 1, COLS - 1, ROWS - 1)
    const uv = g.getAttribute('uv') as THREE.BufferAttribute
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * width, uv.getY(i) * length)
    const m = new THREE.MeshStandardMaterial({ color: hex, side: THREE.DoubleSide, roughness: 1, ...mapsOf('cloth') })
    pack(m)
    m.onBeforeCompile = (s) => {
      s.uniforms.lining = { value: new THREE.Color(lining) }
      s.vertexShader = s.vertexShader.replace('void main() {', 'varying vec2 vCape;\nvoid main() {\n vCape = uv;')
      s.fragmentShader = s.fragmentShader
        .replace('void main() {', `uniform vec3 lining; varying vec2 vCape; float vThread = 0.0;
          float ch(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          float cn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(ch(i), ch(i + vec2(1, 0)), f.x), mix(ch(i + vec2(0, 1)), ch(i + vec2(1, 1)), f.x), f.y); }
          void main() {
          ${torn ? 'float rag = 0.1 + 0.16 * cn(vec2(vCape.x * 9.0, 2.0)) + 0.07 * cn(vec2(vCape.x * 42.0, vCape.y * 5.0)); if (vCape.y < rag) discard;' : ''}`)
        .replace('#include <map_fragment>', `#include <map_fragment>
          if (!gl_FrontFacing) diffuseColor.rgb *= lining / max(diffuse, vec3(0.02));
          float worn = cn(vCape * 7.0) * 0.6 + cn(vCape * 23.0) * 0.4;
          ${torn ? '' : `float sideways = min(vCape.x, ${width.toFixed(3)} - vCape.x); float hem = min(sideways, vCape.y); float along = sideways < vCape.y ? vCape.y : vCape.x;
          float bead = abs(fract(along * 17.0) - 0.5) + abs((hem - 0.031) / 0.03) * 0.55;
          vThread = max(max(step(hem, 0.0145) * step(0.006, hem), step(0.0475, hem) * step(hem, 0.054)), step(0.018, hem) * step(hem, 0.044) * smoothstep(0.46, 0.38, bead));
          vThread *= step(0.18, worn);
          vec3 band = mix(diffuseColor.rgb * 0.7, vec3(0.8, 0.52, 0.17) * (0.75 + 0.25 * sin(along * 900.0)), vThread);
          diffuseColor.rgb = mix(diffuseColor.rgb, band, step(hem, 0.056));`}
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.15, 0.1), smoothstep(0.34, 0.0, vCape.y + (worn - 0.5) * 0.3) * 0.62);`)
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor = vThread * 0.85; roughnessFactor = mix(roughnessFactor, 0.38, vThread);')
        .replace('#include <opaque_fragment>', 'outgoingLight += diffuseColor.rgb * pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 2.6) * 0.5;\n#include <opaque_fragment>')
    }
    m.customProgramCacheKey = () => `cape-${torn}-${width}`
    this.mesh = new THREE.Mesh(g, m)
    this.mesh.frustumCulled = false
    this.mesh.castShadow = true
    this.mesh.receiveShadow = true
  }

  update(dt: number, torso: THREE.Object3D, root: THREE.Object3D): void {
    const s = this.size
    this.anchorL.set(this.width * 0.36, 0.545, -0.1)
    this.anchorR.set(-this.width * 0.36, 0.545, -0.1)
    torso.localToWorld(this.anchorL)
    torso.localToWorld(this.anchorR)
    const yaw = root.rotation.y
    const bx = -Math.sin(yaw)
    const bz = -Math.cos(yaw)
    if (!this.ready || this.now[0].distanceTo(this.anchorL) > 1.4 * s) {
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const p = this.now[y * W + x].lerpVectors(this.anchorL, this.anchorR, x / (W - 1))
        p.y -= y * this.dy * s
        p.x += bx * y * 0.02
        p.z += bz * y * 0.02
        this.old[y * W + x].copy(p)
      }
      this.ready = true
    }
    this.time += dt
    const step = Math.min(dt, 0.034) / 2
    if (step > 0) for (let k = 0; k < 2; k++) this.step(step, bx, bz, root.position)
    this.drape()
  }

  private drape(): void {
    const g = this.mesh.geometry
    const pos = g.getAttribute('position') as THREE.BufferAttribute
    const s = this.size
    const at = (x: number, y: number) => this.now[Math.min(H - 1, Math.max(0, y)) * W + Math.min(W - 1, Math.max(0, x))]
    const mix = (a: number, b: number, c: number, d: number, t: number) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)))
    const line = (y: number, xi: number, t: number, k: 'x' | 'y' | 'z') => mix(at(xi - 1, y)[k], at(xi, y)[k], at(xi + 1, y)[k], at(xi + 2, y)[k], t)
    const spot = (u: number, v: number, k: 'x' | 'y' | 'z') => {
      const xi = Math.min(W - 2, Math.floor(u))
      const yi = Math.min(H - 2, Math.floor(v))
      const t = u - xi
      return mix(line(yi - 1, xi, t, k), line(yi, xi, t, k), line(yi + 1, xi, t, k), line(yi + 2, xi, t, k), v - yi)
    }
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const u = c / FINE
      const v = r / 2
      const across = c / (COLS - 1)
      const down = r / (ROWS - 1)
      const x = spot(u, v, 'x')
      const y = spot(u, v, 'y')
      const z = spot(u, v, 'z')
      const a = at(Math.max(0, Math.round(u) - 1), Math.round(v))
      const b = at(Math.min(W - 1, Math.round(u) + 1), Math.round(v))
      const e = at(Math.round(u), Math.max(0, Math.round(v) - 1))
      const f = at(Math.round(u), Math.min(H - 1, Math.round(v) + 1))
      this.across.subVectors(b, a)
      this.down.subVectors(f, e)
      this.out.crossVectors(this.down, this.across).normalize()
      const wander = Math.sin(down * 2.6 + this.sway) * 0.7 + Math.sin(this.time * 0.9 + across * 3) * 0.12
      const wide = Math.sin(across * 25 + wander) * 0.7 + Math.sin(across * 14.5 - wander * 1.4 + 1) * 0.5
      const tight = Math.sin(across * 52 + 0.6) * 0.0075 * (1 - down) ** 3
      const d = (wide * (0.009 + 0.026 * down) * Math.min(1, 0.35 + down * 2.4) + tight) * s
      pos.setXYZ(r * COLS + c, x + this.out.x * d, y + this.out.y * d, z + this.out.z * d)
    }
    pos.needsUpdate = true
    g.computeVertexNormals()
  }

  private step(dt: number, bx: number, bz: number, root: THREE.Vector3): void {
    const s = this.size
    for (let y = 1; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x
      const p = this.now[i]
      const o = this.old[i]
      const gust = Math.sin(this.time * 1.7 + x * 0.5 + y * 0.25) * 0.5 + Math.sin(this.time * 3.1 + x) * 0.3
      const blow = AIR.force.value
      const wx = (bx * 1.1 + gust * (0.6 + blow * 2.4) + blow * 1.7) * (y / H)
      const wz = (bz * 1.1 + gust * (0.3 + blow * 1.2) + blow * 0.8) * (y / H)
      const speed = Math.hypot(p.x - o.x, p.y - o.y, p.z - o.z)
      const calm = 0.965 * Math.min(1, (10 * s * dt) / (speed || 1))
      const vx = (p.x - o.x) * calm
      const vy = Math.min((p.y - o.y) * calm, 2.4 * s * dt)
      const vz = (p.z - o.z) * calm
      o.copy(p)
      p.x += vx + wx * dt * dt * 3
      p.y += vy - 9.8 * dt * dt
      p.z += vz + wz * dt * dt * 3
    }
    for (let n = 0; n < 5; n++) {
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = y * W + x
        const flare = (0.7 + (y / H) * 0.62) * s
        if (x < W - 1) this.link(i, i + 1, this.dx * flare, y === 0)
        if (y < H - 1) this.link(i, i + W, this.dy * s, false)
        if (y < H - 2) this.link(i, i + W * 2, this.dy * 2 * s, false)
      }
      for (let x = 0; x < W; x++) {
        const t = x / (W - 1)
        const p = this.now[x].lerpVectors(this.anchorL, this.anchorR, t)
        const bow = Math.sin(t * Math.PI) * 0.085 * s
        p.x += bx * bow
        p.z += bz * bow
      }
      const r = 0.235 * s
      for (let i = W; i < W * H; i++) {
        const p = this.now[i]
        const dx = p.x - root.x
        const dz = p.z - root.z
        const side = dx * bx + dz * bz
        if (side < 0.12 * s) {
          p.x += bx * (0.12 * s - side)
          p.z += bz * (0.12 * s - side)
        }
        const d = Math.hypot(p.x - root.x, p.z - root.z)
        if (d < r) {
          p.x = root.x + ((p.x - root.x) / (d || 1)) * r
          p.z = root.z + ((p.z - root.z) / (d || 1)) * r
        }
        p.y = Math.min(Math.max(p.y, root.y + 0.04), this.anchorL.y + 0.06 * s)
      }
    }
  }

  private link(a: number, b: number, rest: number, fixed: boolean): void {
    if (fixed) return
    const p = this.now[a]
    const q = this.now[b]
    const dx = q.x - p.x
    const dy = q.y - p.y
    const dz = q.z - p.z
    const d = Math.hypot(dx, dy, dz) || 1e-5
    const pinned = a < W
    const k = ((d - rest) / d) * (pinned ? 1 : 0.5)
    if (!pinned) {
      p.x += dx * k
      p.y += dy * k
      p.z += dz * k
    }
    q.x -= dx * k
    q.y -= dy * k
    q.z -= dz * k
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    ;(this.mesh.material as THREE.Material).dispose()
  }
}
