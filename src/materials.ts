import * as THREE from 'three'

export type Surface =
  | 'plain' | 'stone' | 'cobble' | 'plaster' | 'wood' | 'thatch' | 'slate' | 'bark' | 'dirt' | 'grass' | 'rock'
  | 'marble' | 'cloth' | 'leather' | 'steel' | 'mail' | 'brass' | 'skin' | 'glow'

export const AIR = {
  time: { value: 0 },
  force: { value: 0.2 },
  wet: { value: 0 },
  snow: { value: 0 },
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

export interface Maps { map: THREE.Texture; normalMap: THREE.Texture; roughnessMap: THREE.Texture }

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

export function bakeSteps(): (() => void)[] {
  let A: Float32Array
  let B: Float32Array
  let C: Float32Array
  let V: Cells
  let W: Cells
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
      W = voronoi(40, 8)
    },
    set('stone', 3.2, 5, (x, y, o) => {
      const row = Math.floor(y / 64)
      const wob = (at(B, x, y) - 0.5) * 9
      const sx = x + row * 57 + wob
      const width = 128
      const col = ((Math.floor(sx / width) % 4) + 4) % 4
      const lx = (((sx % width) + width) % width)
      const ly = (((y + wob) % 64) + 64) % 64
      const e = Math.min(lx, width - lx, ly, 64 - ly)
      const block = smooth(1.5, 9, e)
      const id = hash(col, row, 3)
      const chip = smooth(0.62, 0.75, at(A, x + 90, y))
      o.h = block * (0.7 + id * 0.35) + at(B, x, y) * 0.35 + at(C, x, y) * 0.2 - chip * 0.35
      const v = (0.62 + id * 0.24 + (at(A, x, y) - 0.5) * 0.45 + (at(C, x, y) - 0.5) * 0.25) * (0.5 + block * 0.5)
      const moss = smooth(0.56, 0.72, at(A, x + 200, y + 60)) * (1.1 - block * 0.6)
      o.r = v * (1 - moss * 0.35)
      o.g = v * (1 - moss * 0.12)
      o.b = v * (0.97 - moss * 0.5)
      o.rough = 0.82 + at(B, x, y) * 0.18
    }),
    set('cobble', 3.4, 6, (x, y, o) => {
      const i = (y & M) * S + (x & M)
      const dome = smooth(0.03, 0.45, V.edge[i])
      const v = 0.5 + V.id[i] * 0.3 + (at(B, x, y) - 0.5) * 0.35
      o.h = dome * 1.1 + at(C, x, y) * 0.2
      const k = smooth(0.02, 0.16, V.edge[i])
      o.r = v * (0.45 + 0.55 * k)
      o.g = v * (0.43 + 0.56 * k)
      o.b = v * (0.38 + 0.6 * k)
      o.rough = 0.95 - dome * 0.3
    }),
    set('plaster', 3, 3, (x, y, o) => {
      const crack = 1 - smooth(0, 0.03, Math.abs(at(A, x, y) - 0.5))
      const stain = at(A, x + 77, y * 2)
      o.h = at(B, x, y) * 0.6 + at(C, x, y) * 0.3 - crack * 0.12
      const v = 0.8 + (at(B, x, y) - 0.5) * 0.22 + (stain - 0.5) * 0.34
      o.r = v
      o.g = v * (0.99 - (1 - stain) * 0.05)
      o.b = v * (0.97 - (1 - stain) * 0.12)
      o.rough = 0.92
    }),
    set('wood', 1.6, 4, (x, y, o) => {
      const plank = Math.floor(y / 128)
      const g = at(B, (x >> 2) + plank * 91, y * 3 + Math.floor(at(A, x, y) * 40))
      const fine = at(C, x >> 3, y * 2)
      const seam = smooth(0, 5, Math.min(y & 127, 127 - (y & 127)))
      o.h = g * 0.8 + fine * 0.4 + seam * 0.7
      const v = (0.5 + g * 0.45 + fine * 0.15 + hash(plank, 1, 2) * 0.12) * (0.45 + seam * 0.55)
      o.r = v
      o.g = v * 0.95
      o.b = v * 0.88
      o.rough = 0.72 + g * 0.25
    }),
    set('thatch', 1.8, 7, (x, y, o) => {
      const s = at(C, x * 2, y >> 4)
      const t = at(B, x * 3, y >> 2)
      const layer = 1 - (((y % 128) + 128) % 128) / 128
      o.h = s * 1.1 + t * 0.6 + layer * 0.9
      const v = 0.42 + s * 0.42 + t * 0.25 - (layer < 0.08 ? 0.25 : 0)
      o.r = v
      o.g = v * 0.95
      o.b = v * 0.78
      o.rough = 0.96
    }),
    set('slate', 2.4, 6, (x, y, o) => {
      const row = Math.floor(y / 64)
      const sx = x + (row & 1) * 32
      const id = hash(Math.floor((sx & M) / 64), row, 8)
      const lx = sx & 63
      const ly = y & 63
      const e = smooth(0, 4, Math.min(lx, 63 - lx))
      const lip = ly / 64
      o.h = (1 - lip) * 1.6 * e + at(B, x, y) * 0.3 + id * 0.3
      const v = (0.55 + id * 0.35 + (at(A, x, y) - 0.5) * 0.35) * (0.55 + 0.45 * e) * (ly > 58 ? 0.55 : 1)
      o.r = v
      o.g = v * 0.97
      o.b = v * 0.95
      o.rough = 0.75 + id * 0.2
    }),
    set('bark', 1.2, 8, (x, y, o) => {
      const r = at(B, x * 2, y >> 1)
      const ridge = 1 - Math.abs(r - 0.5) * 2.6
      o.h = ridge + at(C, x, y) * 0.4
      grey(o, 0.35 + ridge * 0.4 + at(A, x, y) * 0.25)
      o.b *= 0.9
      o.rough = 0.95
    }),
    set('dirt', 4, 4, (x, y, o) => {
      const i = (y & M) * S + (x & M)
      const peb = smooth(0.25, 0.6, W.edge[i]) * (W.id[i] > 0.72 ? 1 : 0)
      const v = 0.52 + at(A, x, y) * 0.4 + (at(C, x, y) - 0.5) * 0.3
      o.h = at(B, x, y) * 0.6 + at(C, x, y) * 0.4 + peb * 0.7
      o.r = v * (1 - peb * 0.05) + peb * 0.08
      o.g = v * 0.95 + peb * 0.1
      o.b = v * 0.86 + peb * 0.15
      o.rough = 0.95 - peb * 0.15
    }),
    set('grass', 5, 4, (x, y, o) => {
      const s = at(C, x * 2, y)
      const v = 0.42 + s * 0.4 + (at(A, x, y) - 0.5) * 0.5
      const dry = smooth(0.45, 0.7, at(B, x + 30, y))
      o.h = s + at(B, x, y) * 0.5
      o.r = v * (0.9 + dry * 0.35)
      o.g = v
      o.b = v * (0.8 - dry * 0.15)
      o.rough = 0.97
    }),
    set('rock', 3, 7, (x, y, o) => {
      const strata = at(A, x >> 1, y * 2)
      const c = Math.abs(at(B, x, y) - 0.5) * 2
      o.h = strata * 1.4 + c * 0.7 + at(C, x, y) * 0.3
      const v = 0.45 + strata * 0.45 + c * 0.2
      o.r = v
      o.g = v * 0.98
      o.b = v * 0.96
      o.rough = 0.9
    }),
    set('marble', 4, 1.2, (x, y, o) => {
      const vein = 1 - smooth(0, 0.05, Math.abs(at(A, x + Math.floor(at(B, x, y) * 60), y) - 0.5))
      o.h = at(B, x, y) * 0.4 - vein * 0.2
      const v = 0.8 + (at(A, x, y) - 0.5) * 0.35
      o.r = v - vein * 0.25
      o.g = v * 0.96 - vein * 0.28
      o.b = v * 0.92 - vein * 0.28
      o.rough = 0.32 + at(B, x, y) * 0.4 + vein * 0.2
    }),
    set('cloth', 0.3, 2.2, (x, y, o) => {
      const wx = Math.sin((x / S) * Math.PI * 2 * 48)
      const wy = Math.sin((y / S) * Math.PI * 2 * 48)
      o.h = Math.max(wx * (((y >> 5) & 1) ? 1 : 0.4), wy * (((x >> 5) & 1) ? 1 : 0.4)) * 0.35 + at(B, x, y) * 0.5
      grey(o, 0.72 + at(A, x, y) * 0.3 + (at(C, x, y) - 0.5) * 0.2)
      o.rough = 0.92
    }),
    set('leather', 0.5, 3, (x, y, o) => {
      const i = (y & M) * S + (x & M)
      const e = smooth(0, 0.2, W.edge[i])
      o.h = e * 0.6 + at(B, x, y) * 0.5
      grey(o, 0.55 + e * 0.15 + (at(A, x, y) - 0.5) * 0.5 + 0.12)
      o.rough = 0.5 + at(B, x, y) * 0.4
    }),
    set('steel', 0.55, 1.1, (x, y, o) => {
      const dent = at(A, x, y)
      const scratch = smooth(0.68, 0.8, at(C, x >> 2, y * 2)) * smooth(0.5, 0.7, at(B, x, y))
      const grime = smooth(0.42, 0.85, at(B, x + 40, y + 200))
      o.h = dent * 1.5 - scratch * 0.12
      const v = 0.9 - grime * 0.16 + scratch * 0.03
      o.r = v
      o.g = v * (1 - grime * 0.03)
      o.b = v * (1 - grime * 0.08)
      o.rough = 0.2 + dent * 0.16 + grime * 0.3 + scratch * 0.1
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
    set('brass', 0.6, 1, (x, y, o) => {
      const p = smooth(0.5, 0.75, at(B, x, y))
      o.h = at(A, x, y)
      o.r = 0.96 - p * 0.35
      o.g = 0.96 - p * 0.3
      o.b = 0.96 - p * 0.25
      o.rough = 0.26 + p * 0.4 + at(A, x, y) * 0.12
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
          roughnessFactor = mix(roughnessFactor, 0.8, cap);`)
    }
    m.customProgramCacheKey = () => 'world'
  }
  cache.set(name, m)
  return m
}

export function makeSurface(name: Surface): THREE.Material {
  if (name === 'glow') return new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(2.6, 2.6, 2.6), toneMapped: true })
  const metal = name === 'steel' || name === 'mail' || name === 'brass'
  const cloth = name === 'cloth' || name === 'mail' || name === 'steel'
  return new THREE.MeshStandardMaterial({
    vertexColors: true,
    metalness: metal ? (name === 'mail' ? 0.85 : 1) : 0,
    roughness: name === 'plain' ? 0.8 : 1,
    side: cloth ? THREE.DoubleSide : THREE.FrontSide,
    ...(maps.get(name) ?? {}),
  })
}

export function mapsOf(name: Surface): Maps {
  return maps.get(name)!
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
