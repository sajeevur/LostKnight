import * as THREE from 'three'
import { AIR } from './materials'

export interface Flame { x: number; y: number; z: number; s: number; blue?: boolean }

const NOISE = `float h3(vec3 p){ p = fract(p * vec3(0.1031, 0.103, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
  float n3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }`

const FLAME_VERTEX = `attribute vec4 spot; attribute vec2 kind; uniform float time, wind; varying vec3 vRay; varying vec3 vEye; varying float vSeed; varying float vBlue; varying float vLean;
  void main(){
    float s = spot.w; vSeed = kind.x; vBlue = kind.y; vLean = wind * 0.55;
    vec3 centre = spot.xyz + vec3(0.0, s * 0.95, 0.0);
    vec3 fwd = cameraPosition - centre; fwd.y = 0.0; fwd = normalize(fwd + vec3(0.0001));
    vec3 right = vec3(fwd.z, 0.0, -fwd.x);
    vec3 world = centre + right * position.x * s * 1.5 + vec3(0.0, position.y * s * 2.7, 0.0) + fwd * s * 0.45;
    vEye = (cameraPosition - spot.xyz) / s; vRay = (world - cameraPosition) / s;
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
  }`

const FLAME_FRAGMENT = `uniform float time; varying vec3 vRay; varying vec3 vEye; varying float vSeed; varying float vBlue; varying float vLean;
  ${NOISE}
  float body(vec3 p){
    float y = p.y; if (y < -0.05 || y > 2.2) return 0.0;
    float t = time * 1.9 + vSeed * 37.0;
    p.x -= vLean * y * y * 0.28;
    vec3 q = vec3(p.x * 2.3, y * 1.7 - t * 1.7, p.z * 2.3) + vSeed * 11.0;
    float lick = n3(q) * 0.62 + n3(q * 2.1 + 5.0) * 0.28 + n3(q * 4.3) * 0.1;
    float stray = 0.6 * y * (1.0 - 0.62 * smoothstep(0.6, 1.7, y));
    p.x += (n3(vec3(y * 1.5 - t * 1.5, vSeed * 9.0, t * 0.4)) - 0.5) * stray;
    p.z += (n3(vec3(y * 1.5 - t * 1.5, vSeed * 5.0 + 20.0, t * 0.4)) - 0.5) * stray;
    float r = length(p.xz);
    float wide = 0.42 * pow(max(0.0, 1.0 - y / 2.15), 0.85) * smoothstep(-0.08, 0.28, y) + 0.02;
    return clamp((1.0 - r / wide) * 1.25 + (lick - 0.52) * (1.0 + y * 2.5), 0.0, 1.0) * smoothstep(2.15, 0.9, y + (0.5 - lick) * 0.9);
  }
  void main(){
    vec3 dir = normalize(vRay); vec3 o = vEye;
    float b = dot(o.xz, dir.xz); float a = max(dot(dir.xz, dir.xz), 0.0001); float c = dot(o.xz, o.xz) - 0.72;
    float disc = b * b - a * c; if (disc < 0.0) discard;
    float t0 = (-b - sqrt(disc)) / a; float t1 = (-b + sqrt(disc)) / a;
    float stepv = (t1 - t0) / float(STEPS); float t = t0 + stepv * fract(sin(dot(gl_FragCoord.xy, vec2(12.9, 78.2))) * 43758.5);
    vec3 col = vec3(0.0); float solid = 0.0;
    for (int i = 0; i < STEPS; i++) {
      vec3 p = o + dir * t; float d = body(p);
      if (d > 0.0) {
        float heat = clamp(d * 1.5 - p.y * 0.26, 0.0, 1.0);
        vec3 warm = mix(vec3(0.55, 0.035, 0.003), vec3(1.0, 0.24, 0.018), smoothstep(0.04, 0.42, heat));
        warm = mix(warm, vec3(1.0, 0.56, 0.12), smoothstep(0.46, 1.0, heat));
        vec3 cold = mix(vec3(0.01, 0.1, 0.62), vec3(0.16, 0.62, 1.0), smoothstep(0.2, 0.95, heat));
        col += mix(warm, cold, vBlue) * d * stepv * (1.9 + heat * 3.4); solid += d * stepv * 1.7;
      }
      t += stepv;
    }
    if (solid < 0.01) discard;
    col = col / (1.0 + dot(col, vec3(0.3, 0.12, 0.05))); gl_FragColor = vec4(col * 1.05, min(0.86, solid));
  }`

const SMOKE_VERTEX = `attribute vec4 spot; attribute vec3 seed; uniform float time, wind; varying vec2 q; varying float a; varying float hot; varying float turn;
  void main(){ float life = fract(time * (0.13 + seed.x * 0.06) + seed.y); float s = spot.w; q = position.xy; turn = seed.x * 6.28 + life * 2.0;
    vec3 p = spot.xyz + vec3((seed.x - 0.5) * 0.3 * s + life * life * wind * 5.0 + sin(life * 6.0 + seed.z * 9.0) * 0.3 * s * life, s * (1.3 + life * 4.6), (seed.z - 0.5) * 0.3 * s + life * wind * 1.6);
    a = smoothstep(0.0, 0.15, life) * (1.0 - life) * 0.34; hot = (1.0 - smoothstep(0.0, 0.3, life)) * step(0.2, s);
    vec4 v = viewMatrix * vec4(p, 1.0); v.xy += position.xy * s * (0.7 + life * 2.7); gl_Position = projectionMatrix * v; }`
const SMOKE_FRAGMENT = `uniform vec3 tone; uniform float time; varying vec2 q; varying float a; varying float hot; varying float turn; ${NOISE}
  void main(){ float r = length(q) * 2.0; if (r > 1.0) discard; vec2 c = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * q;
    float n = n3(vec3(c * 5.0, turn)) * 0.65 + n3(vec3(c * 11.0, turn * 2.0)) * 0.35; float d = smoothstep(1.0, 0.1, r + (0.5 - n) * 1.1);
    vec3 col = tone * (0.55 + n * 0.5 + q.y * 0.5) + vec3(0.9, 0.28, 0.05) * hot * 0.5; gl_FragColor = vec4(col, d * a);
  }`

const EMBER_VERTEX = `attribute vec4 spot; attribute vec3 seed; uniform float time, wind; varying float a; varying vec2 q;
  void main(){ float life = fract(time * (0.35 + seed.x * 0.4) + seed.y); float s = spot.w; q = position.xy;
    vec3 p = spot.xyz + vec3((seed.x - 0.5) * 0.5 * s + sin(time * 3.0 + seed.z * 40.0) * 0.18 * s * life + wind * life * 1.6, s * (0.5 + life * 3.6), (seed.z - 0.5) * 0.5 * s + cos(time * 2.6 + seed.x * 40.0) * 0.18 * s * life);
    a = (1.0 - life) * step(0.35, s); vec4 v = viewMatrix * vec4(p, 1.0); v.xy += position.xy * (0.012 + seed.z * 0.014); gl_Position = projectionMatrix * v; }`

export class Fires {
  readonly group = new THREE.Group()
  private clock = { time: { value: Math.random() * 50 }, wind: { value: 0.2 } }
  private lights: { light: THREE.PointLight; seed: number }[] = []

  constructor(readonly spots: Flame[], smokes: Flame[], steps: number, smokeTone: number) {
    for (let i = 0; i < 2; i++) {
      const light = new THREE.PointLight(0xff8a3a, 0, 13, 1.7)
      this.lights.push({ light, seed: i * 7.3 })
      this.group.add(light)
    }
    if (spots.length) {
      this.add(spots, 1, { vertexShader: FLAME_VERTEX, fragmentShader: FLAME_FRAGMENT, defines: { STEPS: steps }, uniforms: this.clock, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }, 4)
      this.add(spots.filter((s) => s.s > 0.3), 9, {
        vertexShader: EMBER_VERTEX, uniforms: this.clock, blending: THREE.AdditiveBlending,
        fragmentShader: 'varying float a; varying vec2 q; void main(){ gl_FragColor = vec4(vec3(2.6, 0.72, 0.1), smoothstep(0.5, 0.0, length(q)) * a); }',
      }, 6)
    }
    const smoky = spots.filter((s) => s.s > 0.3).concat(smokes)
    this.add(smoky, 11, { vertexShader: SMOKE_VERTEX, fragmentShader: SMOKE_FRAGMENT, uniforms: { ...this.clock, tone: { value: new THREE.Color(smokeTone) } } }, 3)
  }

  private add(spots: Flame[], each: number, material: THREE.ShaderMaterialParameters, order: number): void {
    if (!spots.length) return
    const g = new THREE.InstancedBufferGeometry()
    const quad = new THREE.PlaneGeometry(1, 1)
    g.setAttribute('position', quad.getAttribute('position'))
    g.setIndex(quad.getIndex())
    const n = spots.length * each
    const spot = new Float32Array(n * 4)
    const kind = new Float32Array(n * 2)
    const seed = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) {
      const f = spots[Math.floor(i / each)]
      spot.set([f.x, f.y, f.z, f.s], i * 4)
      kind.set([Math.random(), f.blue ? 1 : 0], i * 2)
      seed.set([Math.random(), Math.random(), Math.random()], i * 3)
    }
    g.setAttribute('spot', new THREE.InstancedBufferAttribute(spot, 4))
    g.setAttribute('kind', new THREE.InstancedBufferAttribute(kind, 2))
    g.setAttribute('seed', new THREE.InstancedBufferAttribute(seed, 3))
    g.instanceCount = n
    const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ ...material, transparent: true, depthWrite: false, side: THREE.DoubleSide }))
    mesh.frustumCulled = false
    mesh.renderOrder = order
    this.group.add(mesh)
  }

  update(dt: number, wind: number, focus: THREE.Vector3): void {
    this.clock.time.value += dt
    this.clock.wind.value = wind
    const t = this.clock.time.value
    const near = this.spots.filter((s) => s.s > 0.2).map((s) => ({ s, d: (s.x - focus.x) ** 2 + (s.z - focus.z) ** 2 })).sort((a, b) => a.d - b.d)
    this.lights.forEach(({ light, seed }, i) => {
      const f = near[i]
      if (!f || f.d > 700) {
        light.intensity = 0
        return
      }
      const flick = 0.78 + 0.13 * Math.sin(t * 11 + seed) + 0.09 * Math.sin(t * 23.7 + seed * 3) + 0.08 * Math.sin(t * 5.3 + seed)
      light.color.setHex(f.s.blue ? 0x5ab8ff : 0xff8a3a)
      light.position.set(f.s.x + Math.sin(t * 9 + seed) * 0.05, f.s.y + f.s.s * 0.9, f.s.z + Math.cos(t * 8 + seed) * 0.05)
      light.intensity = flick * (7 + f.s.s * 22) * (1 - AIR.snow.value * 0.35)
    })
  }

  dispose(): void {
    this.group.removeFromParent()
    this.group.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return
      o.geometry.dispose()
      ;(o.material as THREE.Material).dispose()
    })
  }
}
