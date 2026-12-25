import * as THREE from 'three'
import { AIR } from './materials'

const SWAY = 'float gust = sin(wind * 1.3 + wp.x * 0.22 + wp.z * 0.17) * 0.6 + sin(wind * 2.9 + wp.x * 0.7) * 0.25; gust = (gust + force * 0.9) * (0.35 + force * 2.1);'

export function grassField(count: number, mask: THREE.Texture, hex: number, focus: { value: THREE.Vector3 }): THREE.Mesh {
  const positions: number[] = []
  const normals: number[] = []
  const heights: number[] = []
  const index: number[] = []
  for (let b = 0; b < 6; b++) {
    const a = b * 1.05 + 0.3
    const ox = Math.sin(b * 2.4) * 0.17
    const oz = Math.cos(b * 2.4) * 0.17
    const w = 0.022 + (b % 3) * 0.006
    const h = 0.62 + (b % 4) * 0.13
    const bend = 0.12 + (b % 3) * 0.08
    const base = positions.length / 3
    for (let i = 0; i <= 3; i++) {
      const t = i / 3
      const c = bend * t * t
      for (const s of i === 3 ? [0] : [-1, 1]) {
        positions.push(ox + Math.cos(a) * w * s * (1 - t * 0.7) + Math.sin(a) * c, h * t, oz - Math.sin(a) * w * s * (1 - t * 0.7) + Math.cos(a) * c)
        normals.push(Math.sin(a) * 0.3, 1, Math.cos(a) * 0.3)
        heights.push(t)
      }
    }
    for (const q of [0, 2]) index.push(base + q, base + q + 1, base + q + 2, base + q + 1, base + q + 3, base + q + 2)
    index.push(base + 4, base + 5, base + 6)
  }
  const g = new THREE.InstancedBufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  g.setAttribute('tall', new THREE.Float32BufferAttribute(heights, 1))
  g.setIndex(index)
  const offsets = new Float32Array(count * 4)
  for (let i = 0; i < count; i++) offsets.set([Math.random() * 44, Math.random() * 44, Math.random(), Math.random()], i * 4)
  g.setAttribute('tuft', new THREE.InstancedBufferAttribute(offsets, 4))
  g.instanceCount = count
  const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, color: 0xffffff })
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { wind: AIR.time, force: AIR.force, uSnow: AIR.snow, focus, mask: { value: mask }, tone: { value: new THREE.Color(hex) } })
    s.vertexShader = s.vertexShader
      .replace('void main() {', `attribute vec4 tuft; attribute float tall; uniform float wind, force; uniform vec3 focus; uniform sampler2D mask; varying float vTall; varying float vTone;
        void main() {
        vec2 cell = focus.xz + mod(tuft.xy - focus.xz, 44.0) - 22.0;
        float keep = texture2D(mask, cell / 160.0 + 0.5).r;
        float far = smoothstep(21.5, 15.0, distance(cell, focus.xz));
        float size = step(0.35, keep) * mix(0.45, 1.0, keep) * far * (0.34 + tuft.z * 0.44);
        vTall = tall; vTone = tuft.w;`)
      .replace('#include <begin_vertex>', `float ca = cos(tuft.w * 6.28), sa = sin(tuft.w * 6.28);
        vec3 transformed = position; transformed.xz = mat2(ca, sa, -sa, ca) * transformed.xz; transformed *= size;
        vec3 wp = vec3(cell.x, 0.0, cell.y);
        ${SWAY}
        transformed.xz += vec2(0.2, 0.11) * gust * tall * tall * size;
        vec2 away = cell - focus.xz; float near = smoothstep(0.95, 0.2, length(away));
        transformed.xz += normalize(away + 0.001) * near * tall * 0.4; transformed.y *= 1.0 - near * 0.55;
        transformed += wp;`)
    s.fragmentShader = s.fragmentShader
      .replace('void main() {', 'uniform vec3 tone; uniform float uSnow; varying float vTall; varying float vTone;\nvoid main() {')
      .replace('#include <color_fragment>', 'diffuseColor.rgb = tone * mix(vec3(0.42, 0.46, 0.34), mix(vec3(1.05, 1.05, 0.85), vec3(1.5, 1.25, 0.8), vTone * vTone), vTall); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.8, 0.86, 0.95), uSnow * vTall * 0.75);')
      .replace('#include <opaque_fragment>', 'outgoingLight += diffuseColor.rgb * directionalLights[0].color * (0.05 + 0.13 * vTall);\n#include <opaque_fragment>')
  }
  const mesh = new THREE.Mesh(g, m)
  mesh.frustumCulled = false
  mesh.receiveShadow = true
  mesh.userData.veil = true
  return mesh
}

let leaves: THREE.CanvasTexture | null = null
let needles: THREE.CanvasTexture | null = null

function leafTexture(pine: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const x = c.getContext('2d')!
  for (let i = 0; i < (pine ? 260 : 150); i++) {
    const a = i * 2.39996
    const r = Math.sqrt(i / (pine ? 260 : 150)) * 106
    const px = 128 + Math.cos(a) * r
    const py = 128 + Math.sin(a) * r
    const v = 110 + ((i * 53) % 146)
    x.save()
    x.translate(px, py)
    x.rotate(a + ((i * 37) % 10) * 0.2)
    x.fillStyle = `rgb(${v},${v},${v * 0.92})`
    x.beginPath()
    if (pine) x.ellipse(0, 0, 21, 2.2, 0, 0, 6.3)
    else {
      x.moveTo(-15, 0)
      x.quadraticCurveTo(0, -11, 16, 0)
      x.quadraticCurveTo(0, 11, -15, 0)
    }
    x.fill()
    if (!pine) {
      x.strokeStyle = 'rgba(40,40,30,.35)'
      x.beginPath()
      x.moveTo(-14, 0)
      x.lineTo(14, 0)
      x.stroke()
    }
    x.restore()
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}

export function leafMaterial(hex: number): THREE.Material {
  const pine = hex === 0x5d7d42
  const map = pine ? (needles ??= leafTexture(true)) : (leaves ??= leafTexture(false))
  const m = new THREE.MeshLambertMaterial({ map, color: hex, alphaTest: 0.45, side: THREE.DoubleSide, vertexColors: true })
  m.onBeforeCompile = (s) => {
    s.uniforms.wind = AIR.time
    s.uniforms.force = AIR.force
    s.vertexShader = s.vertexShader
      .replace('void main() {', 'uniform float wind, force;\nvoid main() {')
      .replace('#include <begin_vertex>', `vec3 transformed = position; vec3 wp = (instanceMatrix * vec4(position, 1.0)).xyz;
        ${SWAY} transformed += vec3(gust * 0.07, sin(wind * 3.1 + wp.x * 3.0) * 0.025, gust * 0.05);`)
    s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight += diffuseColor.rgb * directionalLights[0].color * 0.09;\n#include <opaque_fragment>')
  }
  m.customProgramCacheKey = () => 'leaf'
  return m
}

export function leafCrown(tips: [number, number, number, number][], pine: boolean, rand: () => number): THREE.BufferGeometry {
  const position: number[] = []
  const normal: number[] = []
  const uv: number[] = []
  const color: number[] = []
  const u = new THREE.Vector3()
  const w = new THREE.Vector3()
  const n = new THREE.Vector3()
  const at = new THREE.Vector3()
  const out = new THREE.Vector3()
  const mid = tips.reduce((s, t) => s + t[1], 0) / tips.length
  for (const [x, y, z, r] of tips) {
    const cards = pine ? 13 : 24
    for (let i = 0; i < cards; i++) {
      if (pine) {
        const a = (i / cards) * Math.PI * 2 + y
        u.set(Math.sin(a), -0.42, Math.cos(a)).normalize()
        at.set(x, y, z).addScaledVector(u, r * 0.55)
        w.set(Math.cos(a), (rand() - 0.5) * 0.5, -Math.sin(a)).normalize()
        out.copy(u).setY(0.8)
      } else {
        out.set(rand() - 0.5, (rand() - 0.42) * 0.9, rand() - 0.5).normalize()
        at.set(x, y, z).addScaledVector(out, r * (0.45 + rand() * 0.5))
        u.set(rand() - 0.5, rand() - 0.5, rand() - 0.5).cross(out).normalize()
        w.copy(out).cross(u).addScaledVector(out, (rand() - 0.5) * 0.9).normalize()
      }
      const s = pine ? r * 0.62 : 0.62 + rand() * 0.3
      n.set(at.x - x * 0.4, at.y - mid + 1.2, at.z - z * 0.4).normalize().lerp(out, 0.4).normalize()
      const shade = Math.min(1.15, 0.55 + Math.max(0, n.y) * 0.4 + rand() * 0.25)
      const corners = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]
      for (const [a, b] of corners) {
        position.push(at.x + (u.x * a + w.x * b * 0.8) * s, at.y + (u.y * a + w.y * b * 0.8) * s, at.z + (u.z * a + w.z * b * 0.8) * s)
        normal.push(n.x, n.y, n.z)
        uv.push(a * 0.5 + 0.5, b * 0.5 + 0.5)
        color.push(shade, shade, shade)
      }
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3))
  return g
}

let puff: THREE.CanvasTexture | null = null

export function softTexture(): THREE.CanvasTexture {
  if (puff) return puff
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const x = c.getContext('2d')!
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.4, 'rgba(255,255,255,.45)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  x.fillStyle = g
  x.fillRect(0, 0, 128, 128)
  puff = new THREE.CanvasTexture(c)
  return puff
}

export function mist(hex: number, opacity: number): THREE.Sprite {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTexture(), color: hex, opacity, transparent: true, depthWrite: false, fog: false }))
  s.userData.veil = true
  return s
}
