import * as THREE from 'three'
import { AIR, mapsOf } from './materials'

const W = 9
const H = 11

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

  constructor(hex: number, lining: number, private width: number, length: number, torn: boolean, private size: number) {
    this.dx = width / (W - 1)
    this.dy = length / (H - 1)
    for (let i = 0; i < W * H; i++) {
      this.now.push(new THREE.Vector3())
      this.old.push(new THREE.Vector3())
    }
    const g = new THREE.PlaneGeometry(1, 1, W - 1, H - 1)
    const uv = g.getAttribute('uv') as THREE.BufferAttribute
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * width, uv.getY(i) * length)
    const m = new THREE.MeshStandardMaterial({ color: hex, side: THREE.DoubleSide, roughness: 0.95, ...mapsOf('cloth') })
    m.onBeforeCompile = (s) => {
      s.uniforms.lining = { value: new THREE.Color(lining) }
      s.vertexShader = s.vertexShader.replace('void main() {', 'varying vec2 vCape;\nvoid main() {\n vCape = uv;')
      s.fragmentShader = s.fragmentShader
        .replace('void main() {', `uniform vec3 lining; varying vec2 vCape;\nvoid main() {
          ${torn ? 'float rag = 0.16 + 0.13 * sin(vCape.x * 31.0) * sin(vCape.x * 13.0 + 1.0) + 0.05 * sin(vCape.x * 90.0); if (vCape.y < rag) discard;' : ''}`)
        .replace('#include <map_fragment>', `#include <map_fragment>\n if (!gl_FrontFacing) diffuseColor.rgb *= lining / max(diffuse, vec3(0.02));
          float hem = min(vCape.x, ${width.toFixed(3)} - vCape.x); hem = min(hem, vCape.y);
          ${torn ? '' : 'if (hem < 0.035) diffuseColor.rgb = vec3(0.62, 0.42, 0.14);'}`)
    }
    m.customProgramCacheKey = () => `cape-${torn}-${width}`
    this.mesh = new THREE.Mesh(g, m)
    this.mesh.frustumCulled = false
    this.mesh.castShadow = true
    this.mesh.receiveShadow = true
  }

  update(dt: number, torso: THREE.Object3D, root: THREE.Object3D): void {
    const s = this.size
    this.anchorL.set(this.width * 0.33, 0.53, -0.13)
    this.anchorR.set(-this.width * 0.33, 0.53, -0.13)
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
    const pos = this.mesh.geometry.getAttribute('position') as THREE.BufferAttribute
    this.now.forEach((p, i) => pos.setXYZ(i, p.x, p.y, p.z))
    pos.needsUpdate = true
    this.mesh.geometry.computeVertexNormals()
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
      const vx = (p.x - o.x) * 0.965
      const vy = (p.y - o.y) * 0.965
      const vz = (p.z - o.z) * 0.965
      o.copy(p)
      p.x += vx + wx * dt * dt * 3
      p.y += vy - 9.8 * dt * dt
      p.z += vz + wz * dt * dt * 3
    }
    for (let n = 0; n < 5; n++) {
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = y * W + x
        const flare = (0.72 + (y / H) * 0.42) * s
        if (x < W - 1) this.link(i, i + 1, this.dx * flare, y === 0)
        if (y < H - 1) this.link(i, i + W, this.dy * s, false)
        if (y < H - 2) this.link(i, i + W * 2, this.dy * 2 * s, false)
      }
      for (let x = 0; x < W; x++) {
        const t = x / (W - 1)
        const p = this.now[x].lerpVectors(this.anchorL, this.anchorR, t)
        const bow = Math.sin(t * Math.PI) * 0.05 * s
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
        if (p.y < root.y + 0.04) p.y = root.y + 0.04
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
