import * as THREE from 'three'
import type { Audio } from './audio'
import { damp } from './geo'
import { AIR } from './materials'
import type { View } from './view'
import type { World } from './world'

export type Sky = 'sandstorm' | 'clear' | 'breeze' | 'overcast' | 'rain' | 'storm' | 'fog' | 'snow' | 'blizzard' | 'ash' | 'ashstorm'

interface Mix { cloud: number; rain: number; snow: number; debris: number; wind: number; fog: number; bolts: number; sun: number }

const SKIES: Record<Sky, Mix> = {
  sandstorm: { cloud: 0.5, rain: 0, snow: 0, debris: 1, wind: 1, fog: 3.2, bolts: 0, sun: 0.55 },
  clear: { cloud: 0.25, rain: 0, snow: 0, debris: 0.12, wind: 0.15, fog: 1, bolts: 0, sun: 1 },
  breeze: { cloud: 0.45, rain: 0, snow: 0, debris: 0.8, wind: 0.6, fog: 1, bolts: 0, sun: 0.9 },
  overcast: { cloud: 0.8, rain: 0, snow: 0, debris: 0.3, wind: 0.4, fog: 1.3, bolts: 0, sun: 0.45 },
  rain: { cloud: 0.92, rain: 0.6, snow: 0, debris: 0.1, wind: 0.45, fog: 1.6, bolts: 0.02, sun: 0.28 },
  storm: { cloud: 1, rain: 1, snow: 0, debris: 0.35, wind: 1, fog: 1.8, bolts: 0.13, sun: 0.16 },
  fog: { cloud: 0.7, rain: 0, snow: 0, debris: 0, wind: 0.08, fog: 1.6, bolts: 0, sun: 0.4 },
  snow: { cloud: 0.75, rain: 0, snow: 0.6, debris: 0, wind: 0.3, fog: 1.5, bolts: 0, sun: 0.6 },
  blizzard: { cloud: 1, rain: 0, snow: 1, debris: 0, wind: 1, fog: 2.3, bolts: 0.03, sun: 0.35 },
  ash: { cloud: 0.55, rain: 0, snow: 0, debris: 0.7, wind: 0.45, fog: 1, bolts: 0.035, sun: 0.85 },
  ashstorm: { cloud: 0.85, rain: 0, snow: 0, debris: 1, wind: 1, fog: 1.7, bolts: 0.11, sun: 0.55 },
}

const VERTEX = `attribute vec4 seed; uniform float time, amount, across, along; uniform vec3 focus, drift; uniform int kind; varying vec2 q; varying float fade; varying float tone;
  void main(){
    q = position.xy; tone = seed.w;
    vec3 box = vec3(26.0, 14.0, 26.0);
    vec3 p = seed.xyz * box + drift * time * (0.85 + seed.w * 0.3);
    if (kind > 0) p.xz += vec2(sin(time * 1.3 + seed.w * 40.0), cos(time * 1.1 + seed.x * 40.0)) * 0.7;
    p = mod(p - focus, box) - box * 0.5 + focus;
    vec4 v = viewMatrix * vec4(p, 1.0);
    vec3 dir = kind == 0 ? normalize((viewMatrix * vec4(drift, 0.0)).xyz) : vec3(sin(time * (1.0 + seed.w * 3.0) + seed.x * 30.0), cos(time * 2.0 + seed.y * 30.0), 0.0);
    vec3 side = normalize(cross(dir, vec3(0.0, 0.0, 1.0)) + 0.0001);
    if (kind == 2) side *= 0.3 + 0.7 * abs(sin(time * 5.0 + seed.y * 50.0));
    v.xyz += dir * position.y * along + side * position.x * across * (kind == 0 ? min(1.0, -v.z / 4.5) : 1.0);
    fade = step(seed.w, amount) * smoothstep(kind == 1 ? 1.4 : 0.5, kind == 1 ? 4.0 : 2.0, -v.z) * step(0.0, p.y);
    gl_Position = projectionMatrix * v;
  }`
const FRAGMENT = `uniform vec3 color; uniform float alpha; uniform int kind; varying vec2 q; varying float fade; varying float tone;
  void main(){ float a = fade * alpha;
    if (kind == 0) a *= (1.0 - abs(q.x) * 2.0) * smoothstep(-0.5, 0.4, q.y);
    else if (kind == 1) a *= smoothstep(0.5, 0.1, length(q));
    vec3 c = color;
    if (kind == 2) { float w = 0.42 * sin(clamp(q.y + 0.5, 0.0, 1.0) * 3.14159) * (0.75 + 0.35 * q.y) + 0.03 * sin(q.y * 60.0); if (abs(q.x) > w) discard;
      float vein = smoothstep(0.03, 0.0, abs(q.x)) + smoothstep(0.05, 0.0, abs(fract(q.y * 6.0 + abs(q.x) * 2.2) - 0.5)) * 0.45; c = mix(color * vec3(1.25, 1.35, 0.7), color * vec3(0.7, 0.42, 0.3), tone) * (0.62 + q.x * 0.7 + vein * 0.22); }
    if (a < 0.01) discard;
    gl_FragColor = vec4(c, a); }`

class Fall {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>

  constructor(kind: 0 | 1 | 2, count: number, across: number, along: number, color: number, alpha: number) {
    const g = new THREE.InstancedBufferGeometry()
    const quad = new THREE.PlaneGeometry(1, 1)
    g.setAttribute('position', quad.getAttribute('position'))
    g.setIndex(quad.getIndex())
    const seed = new Float32Array(count * 4)
    for (let i = 0; i < seed.length; i++) seed[i] = Math.random()
    g.setAttribute('seed', new THREE.InstancedBufferAttribute(seed, 4))
    g.instanceCount = count
    this.mesh = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        uniforms: {
          time: { value: 0 }, amount: { value: 0 }, across: { value: across }, along: { value: along }, kind: { value: kind }, alpha: { value: alpha },
          focus: { value: new THREE.Vector3() }, drift: { value: new THREE.Vector3(0, -1, 0) }, color: { value: new THREE.Color(color) },
        },
        vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      }),
    )
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 5
  }

  update(dt: number, amount: number, focus: THREE.Vector3, x: number, y: number, z: number): void {
    const u = this.mesh.material.uniforms
    u.time.value += dt
    u.amount.value = amount
    u.focus.value.copy(focus)
    u.drift.value.set(x, y, z)
    this.mesh.visible = amount > 0.01
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}

class Splashes {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>

  constructor(count: number) {
    const g = new THREE.InstancedBufferGeometry()
    const quad = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
    g.setAttribute('position', quad.getAttribute('position'))
    g.setAttribute('uv', quad.getAttribute('uv'))
    g.setIndex(quad.getIndex())
    const seed = new Float32Array(count * 3)
    for (let i = 0; i < seed.length; i++) seed[i] = Math.random()
    g.setAttribute('seed', new THREE.InstancedBufferAttribute(seed, 3))
    g.instanceCount = count
    this.mesh = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        uniforms: { time: { value: 0 }, amount: { value: 0 }, focus: { value: new THREE.Vector3() } },
        vertexShader: `attribute vec3 seed; uniform float time; uniform vec3 focus; varying vec2 q; varying float life; varying float s;
          void main(){ q = uv - 0.5; s = seed.z; float t = time * 2.1 + seed.z * 9.0; life = fract(t);
          vec2 c = seed.xy * 20.0 + floor(t) * vec2(7.31, 3.77); c = mod(c - focus.xz, 20.0) - 10.0 + focus.xz;
          gl_Position = projectionMatrix * viewMatrix * vec4(vec3(c.x, 0.045, c.y) + position * (0.05 + life * 0.2 + s * 0.05), 1.0); }`,
        fragmentShader: `uniform float amount; varying vec2 q; varying float life; varying float s;
          void main(){ float r = length(q) * 2.0; float a = smoothstep(0.55, 0.85, r) * smoothstep(1.0, 0.85, r) * (1.0 - life) * (1.0 - life) * 0.34 * step(s, amount) * (0.55 + 0.45 * sin(atan(q.y, q.x) * 2.0 + s * 30.0));
          if (a < 0.01) discard; gl_FragColor = vec4(0.75, 0.84, 0.95, a); }`,
        transparent: true, depthWrite: false,
      }),
    )
    this.mesh.frustumCulled = false
    const crown = new THREE.InstancedBufferGeometry()
    const card = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0)
    crown.setAttribute('position', card.getAttribute('position'))
    crown.setIndex(card.getIndex())
    crown.setAttribute('seed', g.getAttribute('seed'))
    crown.instanceCount = count
    const drops = new THREE.Mesh(crown, new THREE.ShaderMaterial({
      uniforms: this.mesh.material.uniforms,
      vertexShader: `attribute vec3 seed; uniform float time; uniform vec3 focus; varying vec2 q; varying float life; varying float s;
        void main(){ q = position.xy; s = seed.z; float t = time * 2.1 + seed.z * 9.0; life = min(1.0, fract(t) * 2.4);
        vec2 c = seed.xy * 20.0 + floor(t) * vec2(7.31, 3.77); c = mod(c - focus.xz, 20.0) - 10.0 + focus.xz;
        vec4 v = viewMatrix * vec4(c.x, 0.03, c.y, 1.0); v.xy += position.xy * vec2(0.1, 0.13) * (0.6 + s * 0.7); gl_Position = projectionMatrix * v; }`,
      fragmentShader: `uniform float amount; varying vec2 q; varying float life; varying float s;
        void main(){ float a = 0.0; float h = life * (1.0 - life) * 4.0;
          for (int i = 0; i < 5; i++) { float k = float(i); float side = (k - 2.0) * 0.19 + sin(s * 40.0 + k) * 0.05; vec2 c = vec2(side * (0.4 + life), h * (0.45 + 0.4 * fract(s * 17.0 + k * 0.37))); a += smoothstep(0.075, 0.02, length((q - c) * vec2(1.0, 0.75))); }
          a *= (1.0 - life) * 0.6 * step(s, amount); if (a < 0.01) discard; gl_FragColor = vec4(0.78, 0.86, 0.95, a); }`,
      transparent: true, depthWrite: false,
    }))
    drops.frustumCulled = false
    this.mesh.add(drops)
  }

  update(dt: number, amount: number, focus: THREE.Vector3): void {
    const u = this.mesh.material.uniforms
    u.time.value += dt
    u.amount.value = amount
    u.focus.value.copy(focus)
    this.mesh.visible = amount > 0.02
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}

export class Weather {
  readonly now: Mix = { ...SKIES.clear }
  sky: Sky = 'clear'
  calmFlashes = false
  private cycle: Sky[] = ['clear']
  private hold = 40
  private rain: Fall
  private flakes: Fall
  private debris: Fall
  private splashes: Splashes
  private light = new THREE.DirectionalLight(0xbfd2ff, 0)
  private bolt: THREE.Mesh | null = null
  private flash = 0
  private wait = 6
  private wet = 0
  private snow = 0

  constructor(private world: World, private view: View, private audio: Audio, density: number) {
    this.rain = new Fall(0, Math.round(5200 * density), 0.014, 0.62, 0xb9cce4, 0.42)
    this.flakes = new Fall(1, Math.round(4200 * density), 0.06, 0.06, 0xe9f1ff, 0.9)
    const ember = world.era === 'final' || world.era === 'field'
    const dust = world.era === 'ancient' || world.era === 'temple'
    this.debris = new Fall(ember || dust ? 1 : 2, Math.round(ember ? 900 * density : dust ? 1500 * density : world.era === 'past' ? 170 : world.era === 'future' ? 60 : 2), ember ? 0.05 : dust ? 0.03 : 0.12, ember ? 0.05 : dust ? 0.03 : 0.17, ember ? 0xff8040 : dust ? 0xe8c48e : world.era === 'past' ? 0xc77a2a : 0x6a6470, 1)
    if (ember) this.debris.mesh.material.uniforms.color.value.multiplyScalar(3)
    this.splashes = new Splashes(Math.round(420 * density))
    this.group.add(this.rain.mesh, this.flakes.mesh, this.debris.mesh, this.splashes.mesh, this.light, this.light.target)
    AIR.snow.value = AIR.wet.value = 0
  }

  readonly group = new THREE.Group()

  play(cycle: Sky[], instant = false): void {
    this.cycle = cycle
    this.sky = cycle[0]
    this.hold = 38 + Math.random() * 20
    if (instant) {
      Object.assign(this.now, SKIES[this.sky])
      if (this.now.snow > 0) this.snow = 0.8
      if (this.now.rain > 0) this.wet = 0.8
    }
  }

  strike(distance = Math.random()): void {
    this.flash = 1
    this.audio.thunder(distance)
    this.bolt?.removeFromParent()
    this.bolt?.geometry.dispose()
    const from = this.view.camera
    const yaw = Math.atan2(from.matrixWorld.elements[8], from.matrixWorld.elements[10]) + Math.PI + (Math.random() - 0.5) * 1.5
    const d = 70 + distance * 45
    const cx = from.position.x + Math.sin(yaw) * d
    const cz = from.position.z + Math.cos(yaw) * d
    const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw))
    const verts: number[] = []
    const arm = (x: number, y: number, end: number, width: number, fork: number) => {
      while (y > end) {
        const ny = y - (2.5 + Math.random() * 4)
        const nx = x + (Math.random() - 0.5) * 6.5
        const w = width
        const push = (u: number, v: number) => verts.push(cx + right.x * u, v, cz + right.z * u)
        push(x - w, y)
        push(x + w, y)
        push(nx - w, ny)
        push(x + w, y)
        push(nx + w, ny)
        push(nx - w, ny)
        if (fork > 0 && Math.random() < 0.2) arm(nx, ny, Math.max(end, ny - 18), width * 0.45, fork - 1)
        x = nx
        y = ny
      }
    }
    arm(0, 78, -2, 0.3, 2)
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3))
    this.bolt = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: new THREE.Color(7, 8, 11), transparent: true, side: THREE.DoubleSide, fog: false, depthWrite: false }))
    this.bolt.frustumCulled = false
    this.group.add(this.bolt)
    this.light.position.set(cx, 60, cz)
    this.light.target.position.set(from.position.x, 0, from.position.z)
  }

  update(dt: number, focus: THREE.Vector3): void {
    this.hold -= dt
    if (this.hold < 0) {
      this.hold = 34 + Math.random() * 26
      this.sky = this.cycle[(this.cycle.indexOf(this.sky) + 1) % this.cycle.length]
    }
    const target = SKIES[this.sky]
    const n = this.now
    for (const k of Object.keys(target) as (keyof Mix)[]) n[k] = damp(n[k], target[k], 0.35, dt)
    this.wet = damp(this.wet, n.rain > 0.2 ? 1 : 0, n.rain > 0.2 ? 0.12 : 0.04, dt)
    this.snow = damp(this.snow, n.snow > 0.2 ? 1 : 0, n.snow > 0.2 ? 0.05 : 0.03, dt)
    AIR.wet.value = this.wet
    AIR.snow.value = this.snow
    const gust = 0.75 + 0.35 * Math.sin(performance.now() / 1900) + 0.2 * Math.sin(performance.now() / 710)
    AIR.force.value = n.wind * gust
    AIR.time.value += dt * (0.7 + n.wind * 1.3)

    const wx = 1.2 + n.wind * 7 * gust
    this.rain.update(dt, n.rain, focus, wx * 0.8, -19, wx * 0.35)
    this.flakes.update(dt, n.snow, focus, wx * 0.8, -1.6 - n.wind * 1.4, wx * 0.4)
    this.debris.update(dt, n.debris, focus, wx, this.world.era === 'final' || this.world.era === 'field' ? 0.7 : -0.55, wx * 0.5)
    this.splashes.update(dt, this.world.arena ? 0 : n.rain, focus)

    if (n.bolts > 0.01 && (this.wait -= dt * n.bolts) < 0) {
      this.wait = 0.8 + Math.random() * 0.9
      this.strike()
    }
    this.flash = Math.max(0, this.flash - dt * 2.6)
    const f = this.flash
    const flicker = this.calmFlashes ? f * f * 0.22 : f > 0.75 ? (f - 0.75) * 4 : f > 0.55 && f < 0.68 ? 0.7 : f * 0.35
    this.light.intensity = flicker * 5
    if (this.bolt) {
      ;(this.bolt.material as THREE.MeshBasicMaterial).opacity = f > 0.45 ? Math.min(1, f * 1.2) : 0
      this.bolt.visible = f > 0.45
    }
    this.world.setSky(n.cloud, n.sun, flicker)
    this.view.rain = n.rain
    this.view.setAir(n.sun, n.fog, n.cloud, flicker, this.snow)
    this.audio.wind = n.wind * gust
    this.audio.rain = n.rain
  }

  dispose(): void {
    this.rain.dispose()
    this.flakes.dispose()
    this.debris.dispose()
    this.splashes.dispose()
    this.bolt?.geometry.dispose()
    this.group.removeFromParent()
  }
}
