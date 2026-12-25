import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js'
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { AIR } from './materials'
import type { World } from './world'

export type Tier = 'low' | 'medium' | 'high'

export const TIERS: Record<Tier, { ratio: number; shadow: number; grass: number; density: number; post: boolean; ao: boolean; rays: number; samples: number; flame: number }> = {
  low: { ratio: 1, shadow: 1024, grass: 1700, density: 0.3, post: false, ao: false, rays: 0, samples: 0, flame: 8 },
  medium: { ratio: 1.5, shadow: 1024, grass: 5200, density: 0.6, post: true, ao: false, rays: 14, samples: 2, flame: 12 },
  high: { ratio: 2, shadow: 2048, grass: 11000, density: 1, post: true, ao: true, rays: 32, samples: 4, flame: 22 },
}

const GRADE = {
  uniforms: {
    tDiffuse: { value: null },
    sun: { value: new THREE.Vector3() },
    sunColor: { value: new THREE.Color() },
    time: { value: 0 },
    slow: { value: 0 },
    freeze: { value: 0 },
    curse: { value: 0 },
    hurt: { value: 0 },
    aspect: { value: 1 },
    lens: { value: 0 },
  },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform vec3 sun, sunColor; uniform float time, slow, freeze, curse, hurt, aspect, lens; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main(){
      vec2 bent = vUv;
      if (lens > 0.02) for (int k = 0; k < 2; k++) {
        float n = 9.0 + float(k) * 7.0; vec2 g = vUv * vec2(aspect, 1.0) * n; g.y += time * (0.12 + 0.1 * float(k)); vec2 id = floor(g);
        float life = fract(time * 0.23 + h(id) * 7.0); vec2 o = fract(g) - 0.5 - (vec2(h(id + 3.0), h(id + 5.0)) - 0.5) * 0.6; o.y *= 0.75;
        float drop = smoothstep(0.13, 0.02, length(o)) * step(0.86, h(id + 11.0)) * smoothstep(1.0, 0.4, life) * smoothstep(0.0, 0.05, life);
        bent += o * drop * 0.16 * lens;
      }
      vec2 d = bent - 0.5; float r = length(d);
      float split = (slow * 0.006 + curse * 0.01 + freeze * 0.003) * r;
      vec3 c = vec3(texture2D(tDiffuse, bent + d * split * 2.0).r, texture2D(tDiffuse, bent).g, texture2D(tDiffuse, bent - d * split * 2.0).b);
      #if RAYS > 0
      if (sun.z > 0.0) {
        vec2 stepv = (sun.xy - vUv) / float(RAYS) * 0.85; vec2 p = vUv + stepv * h(vUv + fract(time)); float w = 1.0; float acc = 0.0;
        for (int i = 0; i < RAYS; i++) { vec3 s = texture2D(tDiffuse, clamp(p, 0.001, 0.999)).rgb; acc += smoothstep(1.3, 5.0, dot(s, vec3(0.333))) * w; w *= 0.95; p += stepv; }
        c += sunColor * acc / float(RAYS) * sun.z * 0.24 * exp(-2.6 * length((sun.xy - vUv) * vec2(aspect, 1.0)));
      }
      #endif
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(c, vec3(l) * vec3(0.62, 1.05, 1.06), freeze * 0.72);
      c = mix(c, vec3(l) * vec3(0.8, 1.04, 0.98) + c * 0.25, slow * 0.5);
      c = mix(c, vec3(l) * vec3(1.35, 0.72, 0.6), curse * 0.6);
      float edge = smoothstep(0.35, 0.85, length(d * vec2(min(aspect, 1.4), 1.0)));
      c *= 1.0 - edge * 0.5;
      c += vec3(0.1, 0.6, 0.55) * edge * (slow * 0.5 + freeze * 0.7);
      c = mix(c, vec3(0.5, 0.03, 0.02), edge * hurt * 0.75);
      c = max(vec3(0.0), (c - 0.18) * 1.06 + 0.18);
      c += (h(vUv + fract(time * 0.7)) - 0.5) * 0.012;
      gl_FragColor = vec4(c, 1.0);
    }`,
}

export class View {
  readonly renderer: THREE.WebGLRenderer
  readonly scene = new THREE.Scene()
  readonly camera = new THREE.PerspectiveCamera(58, 1, 0.12, 420)
  readonly state = { slow: 0, freeze: 0, curse: 0, hurt: 0 }
  tier: Tier
  private sun = new THREE.DirectionalLight(0xffffff, 1)
  private fill = new THREE.HemisphereLight(0xffffff, 0x444444, 0.5)
  private composer: EffectComposer | null = null
  private grade: ShaderPass | null = null
  private pmrem: THREE.PMREMGenerator
  private env: THREE.WebGLRenderTarget | null = null
  private sunDir = new THREE.Vector3(0, 1, 0)
  private scaleDown = 1
  private frames: number[] = []
  private mood: World['mood'] | null = null
  private grey = new THREE.Color(0x6b7480)
  private white = new THREE.Color(0xe6eefc)
  private glare = 1
  private lens = 0

  constructor(canvas: HTMLCanvasElement, tier: Tier) {
    this.tier = tier
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: tier === 'low', powerPreference: 'high-performance' })
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.pmrem = new THREE.PMREMGenerator(this.renderer)
    this.sun.castShadow = true
    this.sun.shadow.bias = -0.0004
    this.sun.shadow.normalBias = 0.035
    this.scene.add(this.sun, this.sun.target, this.fill)
    this.setTier(tier)
    addEventListener('resize', () => this.resize())
  }

  setTier(tier: Tier): void {
    this.tier = tier
    const t = TIERS[tier]
    this.sun.shadow.map?.dispose()
    this.sun.shadow.map = null
    this.sun.shadow.mapSize.set(t.shadow, t.shadow)
    const c = this.sun.shadow.camera
    const e = tier === 'high' ? 26 : 18
    c.left = c.bottom = -e
    c.right = c.top = e
    c.near = 1
    c.far = 110
    c.updateProjectionMatrix()
    this.composer?.dispose()
    this.composer = null
    this.grade = null
    if (t.post) {
      const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: t.samples })
      this.composer = new EffectComposer(this.renderer, target)
      this.composer.addPass(new RenderPass(this.scene, this.camera))
      if (t.ao) {
        const ao = new GTAOPass(this.scene, this.camera, 4, 4)
        ao.blendIntensity = 0.85
        ao.updateGtaoMaterial({ radius: 0.55, distanceExponent: 1.4, thickness: 1.2, samples: 10 })
        const draw = ao.render.bind(ao)
        ao.render = (...args: Parameters<typeof draw>) => {
          const veils: THREE.Object3D[] = []
          this.scene.traverseVisible((o) => {
            const m = (o as THREE.Mesh).material as THREE.Material | undefined
            if (o.userData.veil || (m && !Array.isArray(m) && m.transparent)) veils.push(o)
          })
          veils.forEach((o) => (o.visible = false))
          draw(...args)
          veils.forEach((o) => (o.visible = true))
        }
        this.composer.addPass(ao)
      }
      const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.34, 0.7, 1.05)
      const bright = bloom.materialHighPassFilter
      bright.fragmentShader = bright.fragmentShader.replace('vec4 texel = texture2D( tDiffuse, vUv );', 'vec4 texel = min(texture2D(tDiffuse, vUv), vec4(4.0));')
      this.composer.addPass(bloom)
      this.grade = new ShaderPass({ ...GRADE, defines: { RAYS: t.rays } } as never)
      this.composer.addPass(this.grade)
      this.composer.addPass(new OutputPass())
    }
    this.resize()
  }

  resize(): void {
    const w = innerWidth
    const h = innerHeight
    const ratio = Math.min(devicePixelRatio, TIERS[this.tier].ratio) * this.scaleDown
    this.renderer.setPixelRatio(ratio)
    this.renderer.setSize(w, h, false)
    this.composer?.setPixelRatio(ratio)
    this.composer?.setSize(w, h)
    this.camera.aspect = w / h
    this.camera.fov = w < h ? 72 : 56
    this.camera.updateProjectionMatrix()
  }

  dressFor(world: World): void {
    const m = world.mood
    this.mood = m
    this.sunDir.copy(world.sunDir)
    this.sun.color.setHex(m.sunColor)
    this.sun.intensity = m.sunPower
    this.fill.color.setHex(m.horizon).lerp(new THREE.Color(m.top), 0.4)
    this.fill.groundColor.setHex(m.ground)
    this.fill.intensity = m.ambient * 0.9
    this.scene.fog = new THREE.FogExp2(m.fogColor, m.fog)
    AIR.haze.value.setHex(m.fogColor)
    AIR.murk.value = m.fog
    this.renderer.toneMappingExposure = m.exposure
    const sky = new THREE.Scene()
    const parent = world.skyDome.parent!
    sky.add(world.skyDome)
    this.env?.dispose()
    this.env = this.pmrem.fromScene(sky, 0.02, 1, 400)
    parent.add(world.skyDome)
    this.scene.environment = this.env.texture
    this.scene.environmentIntensity = m.ambient
  }

  setAir(sun: number, fog: number, cloud: number, flash: number, snow: number): void {
    const m = this.mood
    if (!m) return
    const f = this.scene.fog as THREE.FogExp2
    this.sun.intensity = m.sunPower * sun
    f.density = m.fog * fog
    f.color.setHex(m.fogColor).lerp(this.grey, (1 - sun) * 0.75).multiplyScalar(1 - cloud * 0.18 * (1 - sun)).lerp(this.white, flash * 0.35 + snow * 0.12)
    AIR.haze.value.copy(f.color)
    AIR.murk.value = f.density
    this.fill.intensity = m.ambient * (0.66 + sun * 0.24 + snow * 0.25) + flash * 1.6
    this.scene.environmentIntensity = m.ambient * (0.56 + sun * 0.44) + flash * 0.7
    this.glare = sun
    this.lens = AIR.wet.value * Math.min(1, this.rain)
  }

  rain = 0

  follow(p: THREE.Vector3): void {
    const texel = (this.sun.shadow.camera.right * 2) / this.sun.shadow.mapSize.x
    const x = Math.round(p.x / texel) * texel
    const z = Math.round(p.z / texel) * texel
    this.sun.target.position.set(x, 0, z)
    this.sun.position.set(x, 0, z).addScaledVector(this.sunDir, 55)
  }

  render(dt: number): void {
    if (this.composer && this.grade) {
      const u = this.grade.uniforms
      u.time.value += dt
      u.aspect.value = this.camera.aspect
      Object.assign(u.slow, { value: this.state.slow })
      Object.assign(u.freeze, { value: this.state.freeze })
      Object.assign(u.curse, { value: this.state.curse })
      Object.assign(u.hurt, { value: this.state.hurt })
      const s = this.sunDir.clone().multiplyScalar(200).add(this.camera.position)
      const facing = this.camera.getWorldDirection(new THREE.Vector3()).dot(this.sunDir)
      s.project(this.camera)
      u.sun.value.set(s.x * 0.5 + 0.5, s.y * 0.5 + 0.5, Math.max(0, Math.min(1, (facing - 0.35) * 2.2)) * this.glare * this.glare)
      u.lens.value = this.lens
      u.sunColor.value.copy(this.sun.color)
      this.composer.render(dt)
    } else this.renderer.render(this.scene, this.camera)
  }

  measure(ms: number): Tier | null {
    this.frames.push(ms)
    if (this.frames.length < 90) return null
    const sorted = this.frames.sort((a, b) => a - b)
    const median = sorted[45]
    this.frames = []
    if (median < 25) return null
    if (this.scaleDown > 0.75) {
      this.scaleDown -= 0.15
      this.resize()
      return null
    }
    if (this.tier === 'low') return null
    this.scaleDown = 1
    return this.tier === 'high' ? 'medium' : 'low'
  }
}
