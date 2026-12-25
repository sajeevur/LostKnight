import * as THREE from 'three'
import { CARVED, PROPS, propMaps, SCANS, scan, type Maps, type Prop, type Scan } from './assets'

export type Surface =
  | Scan | Prop | 'plain' | 'pane' | 'water' | 'marble' | 'ice' | 'facade' | 'banner' | 'mail' | 'skin' | 'glow'

export const AIR = {
  time: { value: 0 },
  force: { value: 0.2 },
  wet: { value: 0 },
  snow: { value: 0 },
  haze: { value: new THREE.Color(0x8090a0) },
  murk: { value: 0.006 },
}

const S = 512
const M = S - 1

function hash(x: number, y: number, seed: number): number {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1274126177)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

function fbm(period: number, octaves: number, seed: number): Float32Array {
  const out = new Float32Array(S * S)
  let amp = 0.5
  let total = 0
  for (let o = 0; o < octaves; o++) {
    const p = period << o
    const cell = S / p
    if (cell < 1) break
    total += amp
    for (let y = 0; y < S; y++) {
      const fy = y / cell
      const y0 = Math.floor(fy)
      let v = fy - y0
      v = v * v * (3 - 2 * v)
      for (let x = 0; x < S; x++) {
        const fx = x / cell
        const x0 = Math.floor(fx)
        let u = fx - x0
        u = u * u * (3 - 2 * u)
        const x1 = (x0 + 1) % p
        const y1 = (y0 + 1) % p
        const a = hash(x0, y0, seed + o)
        const b = hash(x1, y0, seed + o)
        const c = hash(x0, y1, seed + o)
        const d = hash(x1, y1, seed + o)
        out[y * S + x] += amp * (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v)
      }
    }
    amp *= 0.5
  }
  for (let i = 0; i < out.length; i++) out[i] /= total
  return out
}

interface Cells { edge: Float32Array; id: Float32Array }

function voronoi(n: number, seed: number): Cells {
  const edge = new Float32Array(S * S)
  const id = new Float32Array(S * S)
  const cell = S / n
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const cx = Math.floor(x / cell)
      const cy = Math.floor(y / cell)
      let f1 = 9
      let f2 = 9
      let best = 0
      for (let j = -1; j <= 1; j++) {
        for (let i = -1; i <= 1; i++) {
          const gx = (cx + i + n) % n
          const gy = (cy + j + n) % n
          const px = cx + i + 0.15 + 0.7 * hash(gx, gy, seed)
          const py = cy + j + 0.15 + 0.7 * hash(gx, gy, seed + 9)
          const d = Math.hypot(x / cell - px, y / cell - py)
          if (d < f1) {
            f2 = f1
            f1 = d
            best = hash(gx, gy, seed + 17)
          } else if (d < f2) f2 = d
        }
      }
      edge[y * S + x] = f2 - f1
      id[y * S + x] = best
    }
  }
  return { edge, id }
}

interface Texel { h: number; r: number; g: number; b: number; rough: number }
type Shader = (x: number, y: number, o: Texel) => void

const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

function bake(repeat: number, strength: number, shader: Shader): Maps {
  const height = new Float32Array(S * S)
  const albedo = new Uint8Array(S * S * 4)
  const normal = new Uint8Array(S * S * 4)
  const rough = new Uint8Array(S * S * 4)
  const t: Texel = { h: 0, r: 1, g: 1, b: 1, rough: 1 }
  const byte = (v: number) => Math.max(0, Math.min(255, v * 255))
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const i = y * S + x
      t.h = 0
      t.r = t.g = t.b = t.rough = 1
      shader(x, y, t)
      height[i] = t.h
      albedo[i * 4] = byte(t.r)
      albedo[i * 4 + 1] = byte(t.g)
      albedo[i * 4 + 2] = byte(t.b)
      albedo[i * 4 + 3] = 255
      rough[i * 4] = 255
      rough[i * 4 + 1] = byte(t.rough)
      rough[i * 4 + 2] = 255
      rough[i * 4 + 3] = 255
    }
  }
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const i = y * S + x
      const dx = (height[y * S + ((x + 1) & M)] - height[y * S + ((x - 1) & M)]) * strength
      const dy = (height[((y + 1) & M) * S + x] - height[((y - 1) & M) * S + x]) * strength
      const n = 1 / Math.hypot(dx, dy, 1)
      normal[i * 4] = byte(-dx * n * 0.5 + 0.5)
      normal[i * 4 + 1] = byte(-dy * n * 0.5 + 0.5)
      normal[i * 4 + 2] = byte(n * 0.5 + 0.5)
      normal[i * 4 + 3] = 255
    }
  }
  const tex = (data: Uint8Array, srgb: boolean) => {
    const d = new THREE.DataTexture(data, S, S, THREE.RGBAFormat)
    d.wrapS = d.wrapT = THREE.RepeatWrapping
    d.magFilter = THREE.LinearFilter
    d.minFilter = THREE.LinearMipmapLinearFilter
    d.generateMipmaps = true
    d.anisotropy = 8
    d.repeat.setScalar(1 / repeat)
    if (srgb) d.colorSpace = THREE.SRGBColorSpace
    d.needsUpdate = true
    return d
  }
  return { map: tex(albedo, true), normalMap: tex(normal, false), roughnessMap: tex(rough, false) }
}

const maps = new Map<Surface, Maps>()

THREE.ShaderChunk.normal_fragment_maps = THREE.ShaderChunk.normal_fragment_maps.replace(
  'vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;',
  `vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;
  #ifdef PACKED
    mapN.z = sqrt(max(0.04, 1.0 - dot(mapN.xy, mapN.xy)));
  #endif`,
)
THREE.ShaderChunk.roughnessmap_fragment = `${THREE.ShaderChunk.roughnessmap_fragment}
#if defined(PACKED) && !defined(METAL)
  roughnessFactor *= texture2D( normalMap, vNormalMapUv ).b;
#endif`
THREE.ShaderChunk.metalnessmap_fragment = `${THREE.ShaderChunk.metalnessmap_fragment}
#ifdef METAL
  float coded = texture2D( normalMap, vNormalMapUv ).b;
  metalnessFactor = smoothstep(0.47, 0.53, coded);
  roughnessFactor = roughness * clamp((coded - mix(0.02, 0.54, step(0.5, coded))) / 0.44, 0.05, 1.0);
#endif`

const HELD: (Scan | Prop)[] = ['cloth', 'leather', 'steel', 'brass', 'shield', 'shieldrim', 'mace']
const isProp = (n: Surface): n is Prop => (PROPS as readonly string[]).includes(n)

export async function prepareSurfaces(wanted: (Scan | Prop)[]): Promise<void> {
  const names = [...wanted, ...HELD]
  for (const [name, m] of maps) {
    if (!(name in SCANS || isProp(name)) || names.includes(name as Scan)) continue
    m.map.dispose()
    m.normalMap.dispose()
    maps.delete(name)
    for (const user of [name, ...(name === 'panel' ? ['facade'] : [])] as Surface[]) {
      cache.get(user)?.dispose()
      cache.delete(user)
    }
  }
  await Promise.all(names.filter((n) => !maps.has(n)).map(async (n) => {
    maps.set(n, isProp(n) ? await propMaps(n) : await scan(n))
  }))
}

export function bakeSteps(): (() => void)[] {
  let A: Float32Array
  let B: Float32Array
  let C: Float32Array
  let V: Cells
  const at = (f: Float32Array, x: number, y: number) => f[(y & M) * S + (x & M)]
  const grey = (o: Texel, v: number) => {
    o.r = o.g = o.b = v
  }
  const set = (name: Surface, repeat: number, strength: number, shader: Shader) => () => {
    maps.set(name, bake(repeat, strength, shader))
  }
  return [
    () => {
      A = fbm(4, 6, 11)
      B = fbm(16, 4, 23)
    },
    () => {
      C = fbm(64, 3, 37)
      V = voronoi(12, 5)
    },
    set('marble', 4, 1.2, (x, y, o) => {
      const vein = 1 - smooth(0, 0.05, Math.abs(at(A, x + Math.floor(at(B, x, y) * 60), y) - 0.5))
      o.h = at(B, x, y) * 0.4 - vein * 0.2
      const v = 0.8 + (at(A, x, y) - 0.5) * 0.35
      o.r = v - vein * 0.25
      o.g = v * 0.96 - vein * 0.28
      o.b = v * 0.92 - vein * 0.28
      o.rough = 0.32 + at(B, x, y) * 0.4 + vein * 0.2
    }),
    set('ice', 5, 2.4, (x, y, o) => {
      const crack = 1 - smooth(0.0, 0.035, V.edge[(y & M) * S + (x & M)])
      const vein = 1 - smooth(0, 0.03, Math.abs(at(A, x, y) - 0.5))
      const frost = smooth(0.45, 0.75, at(B, x + 9, y))
      o.h = at(A, x, y) * 0.9 - crack * 0.5 + frost * 0.2
      const v = 0.62 + at(A, x, y) * 0.3 + frost * 0.16 + crack * 0.22 + vein * 0.12
      o.r = v * 0.86
      o.g = v * 0.97
      o.b = Math.min(1, v * 1.06)
      o.rough = 0.1 + frost * 0.5 + crack * 0.3
    }),
    set('mail', 0.16, 4, (x, y, o) => {
      const row = Math.floor(y / 32)
      const lx = ((x + (row & 1) * 16) & 31) - 16
      const ly = (y & 31) - 16
      const d = Math.abs(Math.hypot(lx, ly * 1.1) - 11)
      const ring = 1 - smooth(1, 5, d)
      o.h = ring * 1.4 + (lx > 0 ? ring * 0.3 : 0)
      grey(o, 0.22 + ring * 0.7)
      o.rough = 0.62 - ring * 0.25
    }),
    set('skin', 0.4, 0.6, (x, y, o) => {
      o.h = at(C, x, y) * 0.5
      const v = 0.9 + (at(B, x, y) - 0.5) * 0.16
      o.r = v
      o.g = v * 0.97
      o.b = v * 0.96
      o.rough = 0.62
    }),
  ]
}

const cache = new Map<Surface, THREE.Material>()

const EXTRA: Partial<Record<Surface, string>> = {
  water: `vec3 flow = vec3(0.0); for (int i = 0; i < 4; i++) { float k = float(i); vec2 dir = vec2(cos(k * 1.9 + 0.4), sin(k * 1.9 + 0.4)); float w = 3.1 + k * 2.7; float ph = dot(vPlace.xz, dir) * w + uTime * (0.9 + k * 0.45) + sin(dot(vPlace.xz, dir.yx) * 2.3 + k) * 0.7; flow.xz += dir * cos(ph) * (0.034 / (1.0 + k * 0.5)); }
    normal = normalize(normal + (viewMatrix * vec4(flow, 0.0)).xyz); vec3 eyeward = normalize(vViewPosition); float graze = pow(1.0 - saturate(dot(normal, eyeward)), 3.0);
    float depth = 0.55 + 0.45 * sin(vPlace.x * 1.3 + 0.4) * sin(vPlace.z * 0.9); vec2 net = vPlace.xz * 1.7 + flow.xz * 14.0; float light = pow(max(0.0, 1.0 - abs(sin(net.x + sin(net.y * 1.3 + uTime * 0.6)) + sin(net.y * 1.1 + uTime * 0.4)) * 0.75), 4.0);
    diffuseColor.rgb = mix(vColor * (0.4 + depth * 0.4) + light * 0.22 * vColor, vec3(0.02, 0.05, 0.06), graze); roughnessFactor = 0.03; metalnessFactor = 0.0;`,
  banner: `
    #if NUM_DIR_LIGHTS > 0
    totalEmissiveRadiance += diffuseColor.rgb * directionalLights[0].color * 0.34 * saturate(-dot(normal, directionalLights[0].direction));
    #endif`,
  pane: `vec3 side = inverseTransformDirection(normalize(vNormal), viewMatrix); vec2 at = (abs(side.x) > abs(side.z) ? vPlace.zy : vPlace.xy) / vec2(0.15, 0.21);
    vec2 slope = vec2(at.x + at.y, at.x - at.y); vec2 cell = floor(slope); vec2 f = abs(fract(slope) - 0.5); float lead = smoothstep(0.43, 0.47, max(f.x, f.y));
    float wave = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453); vec3 look = normalize(vViewPosition);
    float room = 0.42 + 0.58 * smoothstep(0.1, 0.9, fract(vPlace.y * 0.5 - 0.6)) * (0.75 + 0.25 * sin(at.x * 0.7 + look.x * 3.0));
    diffuseColor.rgb = mix(vec3(0.03, 0.028, 0.025), vec3(0.05), lead); roughnessFactor = mix(0.07 + wave * 0.12, 0.7, lead);
    normal = normalize(normal + (vec3(wave, fract(wave * 7.3), 0.5) - 0.5) * 0.09);
    totalEmissiveRadiance += vColor * (1.0 - lead) * (0.35 + 0.65 * wave) * room * 1.7;`,
  ice: `vec3 toEye = normalize(vViewPosition); float facing = saturate(dot(normal, toEye)); float edgeOn = pow(1.0 - facing, 3.0);
    vec3 within = inverseTransformDirection(refract(-toEye, normal, 0.76), viewMatrix); float fracture = 0.0; float milk = 0.0;
    for (int i = 1; i < 4; i++) { vec3 q = vPlace + within * (float(i) * 0.24 - 0.12); vec3 layer = texture2D(map, vec2(q.x + q.z * 0.62, q.y + q.z * 0.31) * (0.2 + float(i) * 0.05)).rgb; fracture += smoothstep(0.86, 1.0, layer.g) / float(i); milk += layer.g / 3.0; }
    vec3 depthTint = exp(-vec3(1.9, 0.5, 0.2) * (0.25 + facing * 0.85)) * (0.35 + vColor * 0.95);
    vec3 passing = vec3(0.12, 0.2, 0.26);
    #if defined(USE_ENVMAP) && defined(ENVMAP_TYPE_CUBE_UV)
    passing = textureCubeUV(envMap, envMapRotation * within, 0.34).rgb * envMapIntensity;
    #endif
    totalEmissiveRadiance += passing * depthTint * (0.4 + milk * 0.75 + fracture * 0.55) * (1.0 - edgeOn) * (1.0 - cap);
    diffuseColor.rgb = mix(diffuseColor.rgb * 0.2 + fracture * 0.16 * vColor, diffuseColor.rgb, cap); roughnessFactor = mix(clamp(roughnessFactor * 0.55, 0.05, 0.5), roughnessFactor, cap);`,
  facade: `vec3 face = inverseTransformDirection(normalize(vNormal), viewMatrix); bool sideways = abs(face.x) > abs(face.z); vec2 grid = sideways ? vPlace.zy : vPlace.xy;
    if (abs(face.y) < 0.5 && vPlace.y > 3.6) {
      vec2 pane = grid / vec2(1.5, 2.3); vec2 id = floor(pane); vec2 f = fract(pane);
      float key = fract(sin(dot(id, vec2(12.9898, 78.233)) + floor(vPlace.x / 9.0) * 3.1) * 43758.5453); float kin = fract(key * 57.31);
      vec3 ray = normalize(vPlace - cameraPosition); vec3 d = vec3((sideways ? ray.z : ray.x) / 0.75, ray.y / 1.15, abs(sideways ? ray.x : ray.z) / 1.5);
      vec3 at = vec3((f - vec2(0.5, 0.51)) * vec2(2.5, 2.7), -1.0); vec3 inv = 1.0 / d; vec3 k = abs(inv) - at * inv; float reach = min(min(k.x, k.y), k.z); vec3 hit = at + d * reach;
      vec3 shade = k.z < k.x && k.z < k.y ? vec3(0.7) : k.y < k.x ? (hit.y > 0.0 ? vec3(0.95) : vec3(0.22)) : vec3(0.42);
      float deep = hit.z * 0.5 + 0.5; float lampSpot = hit.y > 0.95 ? smoothstep(0.55, 0.2, length(vec2(hit.x, hit.z))) * 4.0 : 0.0;
      if (hit.z > 0.95) { float shelf = step(0.25 + 0.3 * kin, abs(hit.x - 0.4 + kin * 0.8)); shade *= mix(0.35, 1.0, max(shelf, step(-0.1 + kin * 0.6, hit.y))); }
      float person = smoothstep(0.02, 0.0, length((vec2(hit.x - 0.6 + kin * 1.2, hit.y + 0.12)) * vec2(1.0, 0.85)) - 0.13) + step(abs(hit.x - 0.6 + kin * 1.2), 0.2) * step(hit.y, -0.24);
      if (hit.z > 0.95 && key > 0.86) shade *= 1.0 - 0.9 * min(1.0, person);
      float frame = smoothstep(0.09, 0.1, f.x) * smoothstep(0.91, 0.9, f.x) * smoothstep(0.13, 0.14, f.y) * smoothstep(0.89, 0.88, f.y) * (1.0 - step(abs(f.x - 0.5), 0.018));
      float on = step(0.52, key) * smoothstep(0.03, 0.07, vColor.g); vec3 lampColor = key > 0.93 ? vec3(1.0, 0.25, 0.55) : key > 0.72 ? vec3(1.0, 0.68, 0.36) : key > 0.62 ? vec3(0.35, 0.72, 1.0) : vec3(0.85, 0.92, 1.0);
      float blind = step(0.8 - 0.62 * fract(kin * 13.7), f.y) * step(0.45, fract(kin * 5.3)); shade = mix(shade, vec3(0.5) * (0.6 + 0.4 * step(0.5, fract(f.y * 26.0))), blind);
      diffuseColor.rgb *= mix(1.0, 0.12, frame); roughnessFactor = mix(roughnessFactor, 0.06, frame);
      totalEmissiveRadiance += lampColor * (shade + lampSpot) * frame * (on * (1.05 - deep * 0.5) + 0.025) * (0.35 + 0.5 * key);
    }`,
}

export function pack(m: THREE.Material): void {
  Object.assign(m, { defines: { STANDARD: '', PACKED: '' } })
}

export function surface(name: Surface): THREE.Material {
  const hit = cache.get(name)
  if (hit) return hit
  const m = makeSurface(name)
  if (name !== 'glow') {
    m.onBeforeCompile = (s) => {
      s.uniforms.uWet = AIR.wet
      s.uniforms.uSnow = AIR.snow
      s.vertexShader = s.vertexShader
        .replace('void main() {', 'varying vec3 vPlace;\nvoid main() {')
        .replace('#include <project_vertex>', `#include <project_vertex>
          vec4 placed = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
          placed = instanceMatrix * placed;
          #endif
          vPlace = (modelMatrix * placed).xyz;`)
      s.fragmentShader = s.fragmentShader
        .replace('void main() {', 'uniform float uWet, uSnow; varying vec3 vPlace;\nvoid main() {')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          float upward = inverseTransformDirection(normal, viewMatrix).y;
          float streak = 0.7 + 0.3 * sin(vPlace.x * 9.0 + vPlace.z * 7.0);
          diffuseColor.rgb *= 1.0 - uWet * 0.38 * streak;
          roughnessFactor = mix(roughnessFactor, roughnessFactor * (0.36 + 0.3 * (1.0 - max(upward, 0.0))), uWet);
          float grain = fract(sin(dot(floor(vPlace.xz * 14.0), vec2(12.9, 78.2))) * 43758.5);
          float cap = smoothstep(0.42, 0.72, upward + (grain - 0.5) * 0.16) * uSnow;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.91, 1.0), cap);
          roughnessFactor = mix(roughnessFactor, 0.8, cap);
          ${EXTRA[name] ?? ''}`)
      if (name === 'water') {
        s.uniforms.uTime = AIR.time
        s.fragmentShader = s.fragmentShader.replace('uniform float uWet, uSnow;', 'uniform float uWet, uSnow, uTime;')
      }
      if (name === 'banner') {
        s.uniforms.uTime = AIR.time
        s.uniforms.uForce = AIR.force
        s.vertexShader = s.vertexShader
          .replace('void main() {', 'uniform float uTime, uForce;\nvoid main() {')
          .replace('#include <begin_vertex>', `vec3 transformed = position; float loose = smoothstep(0.0, 1.0, vColorFree()); float ph = uTime * 2.4 + position.x * 1.7 + position.z * 1.7 - position.y * 1.9;
            transformed += normal * (sin(ph) * 0.13 + sin(ph * 2.3 + 1.0) * 0.05) * loose * (0.5 + uForce * 1.7); transformed.x += uForce * loose * 0.12;`)
          .replace('uniform float uTime, uForce;', 'uniform float uTime, uForce; attribute float hang; float vColorFree(){ return hang; }')
      }
    }
    m.customProgramCacheKey = () => (EXTRA[name] || name === 'banner' ? `world-${name}` : 'world')
  }
  cache.set(name, m)
  return m
}

export function makeSurface(name: Surface): THREE.Material {
  if (name === 'glow') return new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(2.6, 2.6, 2.6), toneMapped: true })
  if (name === 'water') return new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.03, envMapIntensity: 1.5 })
  if (name === 'pane') return new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.1 })
  const maps_ = maps.get(name === 'facade' ? 'panel' : name === 'banner' ? 'cloth' : name)
  const metal = name === 'steel' || name === 'mail' || name === 'brass'
  const prop = isProp(name)
  const cloth = name === 'palm' || name === 'cloth' || name === 'mail' || name === 'steel' || name === 'banner'
  return new THREE.MeshStandardMaterial({
    vertexColors: true,
    metalness: metal ? (name === 'mail' ? 0.85 : 1) : name === 'panel' || name === 'facade' ? 0.45 : 0,
    roughness: name === 'plain' ? 0.8 : 1,
    side: cloth ? THREE.DoubleSide : THREE.FrontSide,
    ...(maps_ ?? {}),
    ...(name in SCANS || name === 'facade' || name === 'banner' || prop ? { defines: { STANDARD: '', PACKED: '', ...(prop && !CARVED.includes(name) ? { METAL: '' } : {}) } } : {}),
  })
}

export function mapsOf(name: Surface): Maps {
  return maps.get(name)!
}

let strands: THREE.CanvasTexture | null = null

function strandTexture(): THREE.CanvasTexture {
  if (strands) return strands
  const c = document.createElement('canvas')
  c.width = c.height = 512
  const x = c.getContext('2d')!
  x.lineCap = 'round'
  for (let i = 0; i < 330; i++) {
    const px = 6 + Math.random() * 500
    const v = 95 + Math.random() * 160
    const y0 = Math.random() ** 1.5 * 110
    const y1 = 512 - Math.random() ** 1.6 * 230
    const w = 1 + Math.random() * 2.6
    const bend = (Math.random() - 0.5) * 26
    const sweep = (Math.random() - 0.5) * 44
    x.strokeStyle = `rgb(${v},${v},${v})`
    for (let k = 0; k < 9; k++) {
      const t0 = k / 9
      const t1 = (k + 1) / 9
      x.lineWidth = Math.max(0.5, w * (1 - 0.75 * t0 * t0))
      x.beginPath()
      x.moveTo(px + bend * t0 * (1 - t0) * 2 + sweep * t0 * t0, y0 + (y1 - y0) * t0)
      x.lineTo(px + bend * t1 * (1 - t1) * 2 + sweep * t1 * t1, y0 + (y1 - y0) * t1)
      x.stroke()
    }
  }
  strands = new THREE.CanvasTexture(c)
  strands.colorSpace = THREE.SRGBColorSpace
  strands.flipY = false
  strands.anisotropy = 8
  return strands
}

export function hairMaterial(color: THREE.Color): THREE.Material {
  const m = new THREE.MeshStandardMaterial({ map: strandTexture(), color, alphaTest: 0.4, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 0.62 })
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'))
  }
  m.customProgramCacheKey = () => 'hair'
  return m
}

export function skinMaterial(h: { map: THREE.Texture; normalMap: THREE.Texture; roughnessMap: THREE.Texture }, tint: number): THREE.Material {
  const m = new THREE.MeshStandardMaterial({ map: h.map, normalMap: h.normalMap, roughnessMap: h.roughnessMap, color: tint })
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      #if NUM_DIR_LIGHTS > 0
      float turn = dot(normal, directionalLights[0].direction);
      reflectedLight.directDiffuse += diffuseColor.rgb * directionalLights[0].color * vec3(0.05, 0.018, 0.012) * smoothstep(-0.4, 0.1, turn) * (1.0 - smoothstep(0.1, 0.6, turn));
      #endif`)
  }
  m.customProgramCacheKey = () => 'skin'
  return m
}

export interface CharacterUniforms {
  dissolve: { value: number }
  tint: { value: THREE.Color }
  rim: { value: THREE.Color }
}

export function characterMaterial(name: Surface, u: CharacterUniforms): THREE.Material {
  const m = makeSurface(name)
  m.onBeforeCompile = (s) => {
    s.uniforms.uDissolve = u.dissolve
    s.uniforms.uTint = u.tint
    s.uniforms.uRim = u.rim
    s.vertexShader = s.vertexShader.replace('void main() {', 'varying vec3 vBind;\nvoid main() {\n vBind = position;')
    const lit = name !== 'glow'
    s.fragmentShader = s.fragmentShader
      .replace(
        'void main() {',
        `varying vec3 vBind; uniform float uDissolve; uniform vec3 uTint; uniform vec3 uRim;
        float hh(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
        float nn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(hh(i), hh(i + vec3(1,0,0)), f.x), mix(hh(i + vec3(0,1,0)), hh(i + vec3(1,1,0)), f.x), f.y),
                     mix(mix(hh(i + vec3(0,0,1)), hh(i + vec3(1,0,1)), f.x), mix(hh(i + vec3(0,1,1)), hh(i + vec3(1,1,1)), f.x), f.y), f.z); }
        void main() {
          float burn = uDissolve > 0.001 ? nn(vBind * 13.0) * 0.7 + nn(vBind * 31.0) * 0.3 : 1.0;
          if (burn < uDissolve) discard;`,
      )
      .replace(
        lit ? '#include <emissivemap_fragment>' : '#include <opaque_fragment>',
        lit
          ? `#include <emissivemap_fragment>
          float facing = 1.0 - saturate(dot(normal, normalize(vViewPosition)));
          totalEmissiveRadiance += uTint * (0.35 + facing) + uRim * pow(facing, 3.5);
          if (uDissolve > 0.001) totalEmissiveRadiance += vec3(0.5, 1.6, 1.4) * 5.0 * smoothstep(uDissolve + 0.09, uDissolve, burn);`
          : '#include <opaque_fragment>',
      )
  }
  m.customProgramCacheKey = () => `character-${name === 'glow'}`
  return m
}
