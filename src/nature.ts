import * as THREE from 'three'
import { plantMaps, twigCards } from './assets'
import { AIR } from './materials'

const SWAY = 'float gust = sin(wind * 1.3 + wp.x * 0.22 + wp.z * 0.17) * 0.6 + sin(wind * 2.9 + wp.x * 0.7) * 0.25; gust = (gust + force * 0.9) * (0.35 + force * 2.1);'
const LEVEL = `vec2 texel = vMapUv * vec2(textureSize(map, 0)); vec2 ex = dFdx(texel), ey = dFdy(texel);
  diffuseColor.a = min(1.0, diffuseColor.a * (1.0 + max(0.0, 0.5 * log2(max(dot(ex, ex), dot(ey, ey)))) * SHARP));`
const THROUGH = `#if NUM_DIR_LIGHTS > 0
  vec3 away = normalize(vViewPosition);
  outgoingLight += diffuseColor.rgb * directionalLights[0].color * (0.05 + 0.3 * pow(saturate(dot(-away, directionalLights[0].direction)), 2.0));
  #endif
  #include <opaque_fragment>`

export function grassField(count: number, mask: THREE.Texture, focus: { value: THREE.Vector3 }, winter: boolean): THREE.Mesh {
  const position: number[] = []
  const uv: number[] = []
  const index: number[] = []
  for (let q = 0; q < 2; q++) {
    const a = q * 1.45 + 0.2
    const base = position.length / 3
    for (let y = 0; y <= 2; y++) for (const x of [-0.5, 0.5]) {
      position.push(Math.cos(a) * x, y / 2, Math.sin(a) * x)
      uv.push(x + 0.5, y / 2)
    }
    for (const k of [0, 2]) index.push(base + k, base + k + 1, base + k + 2, base + k + 1, base + k + 3, base + k + 2)
  }
  const g = new THREE.InstancedBufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(position.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(index)
  const offsets = new Float32Array(count * 4)
  for (let i = 0; i < count; i++) offsets.set([Math.random() * 44, Math.random() * 44, Math.random(), Math.random()], i * 4)
  g.setAttribute('tuft', new THREE.InstancedBufferAttribute(offsets, 4))
  g.instanceCount = count
  const m = new THREE.MeshLambertMaterial({ map: plantMaps('plants').map, side: THREE.DoubleSide, alphaTest: 0.34, alphaToCoverage: true })
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { wind: AIR.time, force: AIR.force, uSnow: AIR.snow, focus, mask: { value: mask }, winter: { value: winter ? 1 : 0 } })
    s.vertexShader = s.vertexShader
      .replace('void main() {', `attribute vec4 tuft; uniform float wind, force, winter, uSnow; uniform vec3 focus; uniform sampler2D mask; varying float vTall; varying float vTone;
        float vh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(vh(i), vh(i + vec2(1, 0)), f.x), mix(vh(i + vec2(0, 1)), vh(i + vec2(1, 1)), f.x), f.y); }
        void main() {
        vec2 cell = focus.xz + mod(tuft.xy - focus.xz, 44.0) - 22.0;
        float keep = texture2D(mask, cell / 160.0 + 0.5).r;
        float far = smoothstep(21.5, 16.0, distance(cell, focus.xz));
        float patchy = vn(cell * 0.23 + 4.0);
        float size = step(0.3, keep) * mix(0.42, 1.0, keep) * far * (0.62 + tuft.z * 0.62) * mix(0.72, 1.12, patchy);
        vTall = position.y; vTone = vn(cell * 0.11) * 0.7 + tuft.w * 0.3;
        float pickOne = fract(tuft.w * 53.7); float column = floor(fract(tuft.w * 17.3) * 4.0);
        float flowers = step(0.9, pickOne) * step(0.42, vn(cell * 0.16 + 30.0)) * (1.0 - winter);`)
      .replace('#include <uv_vertex>', '#include <uv_vertex>\n vMapUv = vec2((column + mix(uv.x, 1.0 - uv.x, step(0.5, fract(tuft.w * 91.0)))) * 0.25, 0.125 * (1.0 - flowers) + uv.y * 0.125 + 0.0008);')
      .replace('#include <begin_vertex>', `float ca = cos(tuft.w * 6.28), sa = sin(tuft.w * 6.28);
        vec3 transformed = position * vec3(1.05, 0.52 * (1.0 - uSnow * 0.4), 1.05); transformed.xz = mat2(ca, sa, -sa, ca) * transformed.xz; transformed *= size;
        vec3 wp = vec3(cell.x, 0.0, cell.y);
        ${SWAY}
        transformed.xz += vec2(0.13, 0.07) * gust * vTall * vTall * size;
        vec2 aside = cell - focus.xz; float near = smoothstep(1.1, 0.2, length(aside));
        transformed.xz += normalize(aside + 0.001) * near * vTall * 0.35; transformed.y *= 1.0 - near * 0.6;
        transformed += wp; transformed.y -= 0.02;`)
    s.fragmentShader = s.fragmentShader
      .replace('void main() {', 'uniform float uSnow, winter; varying float vTall; varying float vTone;\nvoid main() {')
      .replace('#include <alphatest_fragment>', `${LEVEL.replace('SHARP', '0.1')}
        diffuseColor.a *= smoothstep(-0.02, 0.2, vTall + sin(vMapUv.x * 210.0) * 0.06);
        #include <alphatest_fragment>
        vec3 lush = mix(vec3(0.94, 1.18, 0.56), vec3(1.16, 1.08, 0.74), smoothstep(0.3, 0.75, vTone));
        diffuseColor.rgb *= mix(lush, vec3(0.72, 0.74, 0.76), winter) * mix(0.62, 1.2, smoothstep(0.0, 0.6, vTall));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.82, 0.88, 0.97), uSnow * (0.4 + 0.5 * smoothstep(0.0, 0.7, vTall)));`)
      .replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'))
      .replace('#include <opaque_fragment>', THROUGH)
  }
  const mesh = new THREE.Mesh(g, m)
  mesh.frustumCulled = false
  mesh.receiveShadow = true
  mesh.userData.veil = true
  return mesh
}

const made = new Map<string, THREE.Material>()

export function foliage(atlas: 'plants' | 'leaves'): THREE.Material {
  const hit = made.get(atlas)
  if (hit) return hit
  const { map, normalMap } = plantMaps(atlas)
  const m = new THREE.MeshStandardMaterial({ map, normalMap, alphaTest: 0.4, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 0.82 })
  const shadow = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: 0.4, side: THREE.DoubleSide })
  const move = (s: { uniforms: Record<string, THREE.IUniform>; vertexShader: string }) => {
    s.uniforms.wind = AIR.time
    s.uniforms.force = AIR.force
    s.vertexShader = s.vertexShader
      .replace('void main() {', 'attribute float loose; uniform float wind, force;\nvoid main() {')
      .replace('#include <begin_vertex>', `vec3 transformed = position; vec3 wp = (instanceMatrix * vec4(position, 1.0)).xyz;
        ${SWAY} transformed += vec3(gust * 0.05, sin(wind * 3.1 + wp.x * 3.0) * 0.018, gust * 0.035) * loose;`)
  }
  shadow.onBeforeCompile = move
  m.onBeforeCompile = (s) => {
    move(s)
    s.uniforms.uSnow = AIR.snow
    s.vertexShader = s.vertexShader.replace('attribute float loose;', 'attribute float loose; attribute float shade; varying float vShade;').replace('#include <begin_vertex>', '#include <begin_vertex>').replace('vec3 transformed = position;', 'vShade = shade; vec3 transformed = position;')
    s.fragmentShader = s.fragmentShader
      .replace('void main() {', 'uniform float uSnow; varying float vShade;\nvoid main() {')
      .replace('#include <color_fragment>', atlas === 'leaves'
        ? 'float lum = dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1)); diffuseColor.rgb = mix(diffuseColor.rgb * 1.2, lum * vColor * 3.4, 0.82);'
        : 'diffuseColor.rgb *= mix(vec3(1.0), vColor, smoothstep(-0.004, 0.02, diffuseColor.g - diffuseColor.r));')
      .replace('#include <alphatest_fragment>', `${LEVEL.replace('SHARP', '0.3')}\n#include <alphatest_fragment>\n diffuseColor.rgb *= vShade;`)
      .replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'))
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float high = inverseTransformDirection(normal, viewMatrix).y;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.84, 0.9, 1.0), smoothstep(-0.05, 0.55, high + (diffuseColor.g - 0.2) * 0.6) * uSnow * 0.92);`)
      .replace('#include <opaque_fragment>', THROUGH)
  }
  m.customProgramCacheKey = () => `foliage-${atlas}`
  m.userData.shadow = shadow
  made.set(atlas, m)
  return m
}

interface Sheet { position: number[]; normal: number[]; uv: number[]; loose: number[]; shade: number[]; index: number[] }
const sheet = (): Sheet => ({ position: [], normal: [], uv: [], loose: [], shade: [], index: [] })

function finish(s: Sheet): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(s.position, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(s.normal, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(s.uv, 2))
  g.setAttribute('loose', new THREE.Float32BufferAttribute(s.loose, 1))
  g.setAttribute('shade', new THREE.Float32BufferAttribute(s.shade, 1))
  g.setIndex(s.index)
  return g
}

export function crown(rand: () => number): THREE.BufferGeometry {
  const { cards, middle } = twigCards()
  const s = sheet()
  const c = new THREE.Vector3()
  const u = new THREE.Vector3()
  const w = new THREE.Vector3()
  const n = new THREE.Vector3()
  const mid = new THREE.Vector3(...middle)
  const round = new THREE.Vector3()
  const count = cards.length / 12
  for (let i = 0; i < count; i++) {
    const v = cards.subarray(i * 12)
    for (let q = 0; q < 2; q++) {
      c.set(v[0], v[1], v[2])
      u.set(v[3], v[4], v[5]).multiplyScalar(1.15)
      w.set(v[6], v[7], v[8]).multiplyScalar(1.15)
      n.set(v[9], v[10], v[11])
      if (q) {
        const spin = 1.2 + rand() * 0.7
        const len = w.length()
        w.multiplyScalar(Math.cos(spin) / len).addScaledVector(n, Math.sin(spin)).normalize().multiplyScalar(len)
        c.addScaledVector(n, (rand() - 0.5) * 0.12)
      }
      const cell = Math.floor(rand() * 8)
      const flip = rand() < 0.5 ? -1 : 1
      const base = s.position.length / 3
      const depth = round.copy(c).sub(mid).length()
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const x = c.x + u.x * a + w.x * b
        const y = c.y + u.y * a + w.y * b
        const z = c.z + u.z * a + w.z * b
        s.position.push(x, y, z)
        round.set(x - mid.x, (y - mid.y) * 1.2 + 0.35, z - mid.z).normalize()
        s.normal.push(round.x, round.y, round.z)
        s.uv.push(((cell % 4) + 0.5 + a * flip * 0.49) / 4, 1 - (Math.floor(cell / 4) + 0.5 - b * 0.49) / 2)
        s.loose.push(1)
        s.shade.push(Math.min(1.1, 0.5 + depth * 0.36 + Math.max(0, y - mid.y) * 0.14))
      }
      s.index.push(base, base + 1, base + 2, base, base + 2, base + 3)
    }
  }
  return finish(s)
}

export type Standee = 'fir' | 'spruce' | 'tree' | 'bare' | 'bush'
const STANDEES: Record<Standee, { cells: [number, number, number, number][]; w: number[]; h: number[]; planes: number }> = {
  fir: { cells: [[0, 0, 512, 1024], [512, 0, 512, 1024]], w: [5.4, 5.6], h: [10.8, 11.2], planes: 4 },
  spruce: { cells: [[1024, 0, 512, 1024], [1536, 0, 512, 1024]], w: [4.4, 4.3], h: [8.8, 8.6], planes: 4 },
  tree: { cells: [[0, 1024, 512, 512], [512, 1024, 512, 512]], w: [4.67, 5.96], h: [4.67, 5.96], planes: 4 },
  bare: { cells: [[1536, 1024, 512, 512]], w: [4.82], h: [4.82], planes: 3 },
  bush: { cells: [[1024, 1024, 512, 512]], w: [2.4], h: [2.4], planes: 4 },
}

export function standee(kind: Standee, flat = false): THREE.BufferGeometry {
  const k = STANDEES[kind]
  const s = sheet()
  const planes = flat ? 2 : k.planes
  for (let i = 0; i < planes; i++) {
    const a = (i / planes) * Math.PI + 0.2
    const v = i % k.cells.length
    const [x0, y0, cw, ch] = k.cells[v]
    const base = s.position.length / 3
    for (const [e, t] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) {
      const x = Math.cos(a) * e * k.w[v] * 0.5
      const z = Math.sin(a) * e * k.w[v] * 0.5
      s.position.push(x, t * k.h[v] - 0.08, z)
      const lift = 0.35 + t * 0.5
      const l = Math.hypot(x, z) * 1.4
      s.normal.push((x / k.w[v]) * 1.4 / Math.hypot(l / k.w[v], lift), lift / Math.hypot(l / k.w[v], lift), (z / k.w[v]) * 1.4 / Math.hypot(l / k.w[v], lift))
      s.uv.push((x0 + cw * (0.5 + e * 0.498)) / 2048, 1 - (y0 + ch * (1 - (0.002 + t * 0.996))) / 2048)
      s.loose.push(t)
      s.shade.push(0.78 + t * 0.3)
    }
    s.index.push(base, base + 1, base + 2, base, base + 2, base + 3)
  }
  return finish(s)
}

export interface Plant { x: number; y: number; z: number; s: number; r: number; tint: THREE.Color }

export function plantOut(g: THREE.BufferGeometry, m: THREE.Material, list: Plant[], shadows: boolean): THREE.InstancedMesh {
  const inst = new THREE.InstancedMesh(g, m, list.length)
  const at = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  const up = new THREE.Vector3(0, 1, 0)
  list.forEach((p, i) => {
    inst.setMatrixAt(i, at.compose(new THREE.Vector3(p.x, p.y, p.z), q.setFromAxisAngle(up, p.r), new THREE.Vector3(p.s, p.s, p.s)))
    inst.setColorAt(i, p.tint)
  })
  inst.castShadow = inst.receiveShadow = shadows
  inst.frustumCulled = false
  inst.userData.veil = true
  if (m.userData.shadow) inst.customDepthMaterial = m.userData.shadow as THREE.Material
  return inst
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
  const seen = new THREE.Vector3()
  s.onBeforeRender = (_renderer, _scene, camera) => {
    const depth = -seen.setFromMatrixPosition(s.matrixWorld).applyMatrix4(camera.matrixWorldInverse).z
    s.material.opacity = opacity * THREE.MathUtils.smoothstep(depth, 10, 26)
  }
  return s
}
