import * as THREE from 'three'

const MAX = 640
const SEGMENTS = 48
const LIFE = 0.14
const tmp = new THREE.Color()

const GRAIN = `float gh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float gn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(gh(i), gh(i + vec2(1, 0)), f.x), mix(gh(i + vec2(0, 1)), gh(i + vec2(1, 1)), f.x), f.y); }`

interface Shard {
  p: THREE.Vector3
  v: THREE.Vector3
  life: number
  max: number
  size: number
  gravity: number
  soft: number
}

interface Ring {
  mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>
  life: number
  max: number
  from: number
  to: number
  alpha: number
}

const decal = (vertexScale: string, body: string, uniforms: Record<string, THREE.IUniform>) => new THREE.ShaderMaterial({
  uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  vertexShader: `varying vec2 q; void main(){ q = ${vertexScale}; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `varying vec2 q; ${GRAIN} ${body}`,
})

export class Telegraph {
  readonly group = new THREE.Group()
  private grow = { value: 0 }

  constructor(scene: THREE.Scene, x: number, z: number, readonly radius: number, color: number) {
    const m = decal('(uv - 0.5) * 2.24', `uniform float grow; uniform vec3 color; uniform vec2 at;
      void main(){ float r = length(q); float n = gn(q * 5.0 + at) * 0.6 + gn(q * 13.0 - at) * 0.4;
        float rim = exp(-pow((r - 1.0) / 0.035, 2.0)) + 0.35 * exp(-pow((r - 1.0) / 0.1, 2.0));
        float inside = step(r, 1.0); float fill = inside * smoothstep(grow + 0.02, grow - 0.25, r + (n - 0.5) * 0.2);
        float front = inside * exp(-pow((r - grow) / 0.06, 2.0)) * step(0.02, grow);
        float cracks = smoothstep(0.09, 0.0, abs(n - 0.5)) * inside;
        float a = clamp(rim * 0.95 + front * 0.7 + inside * 0.1 + fill * (0.2 + cracks * 0.75), 0.0, 1.0);
        gl_FragColor = vec4(color * (rim * 2.4 + front * 2.6 + fill * (0.35 + cracks * 2.4) + inside * 0.14), a * 0.62); }`,
    { grow: this.grow, color: { value: new THREE.Color(color) }, at: { value: new THREE.Vector2(x, z) } })
    this.group.add(new THREE.Mesh(new THREE.PlaneGeometry(radius * 2.24, radius * 2.24).rotateX(-Math.PI / 2), m))
    this.group.position.set(x, 0.07, z)
    scene.add(this.group)
  }

  progress(t: number): void {
    this.grow.value = Math.max(0, Math.min(1, t))
  }

  remove(): void {
    strip(this.group)
  }
}

export class Lane {
  readonly group = new THREE.Group()
  private grow = { value: 0 }

  constructor(scene: THREE.Scene, x: number, z: number, yaw: number, length: number, width: number, color: number) {
    const m = decal('uv', `uniform float grow; uniform vec3 color; uniform vec2 size;
      void main(){ vec2 p = vec2((q.x - 0.5) * 1.3, 1.0 - q.y); float side = abs(p.x) * 2.0; float n = gn(vec2(p.x * size.x, p.y * size.y) * 2.2) * 0.6 + gn(vec2(p.x * size.x, p.y * size.y) * 6.0) * 0.4;
        float rim = exp(-pow((side - 1.0) / 0.05, 2.0)); float inside = step(side, 1.0); float fill = inside * smoothstep(grow + 0.02, grow - 0.2, p.y + (n - 0.5) * 0.12);
        float front = inside * exp(-pow((p.y - grow) / 0.03, 2.0)); float cracks = smoothstep(0.09, 0.0, abs(n - 0.5)) * inside; float ends = smoothstep(1.0, 0.86, p.y) * smoothstep(0.0, 0.04, p.y);
        float a = clamp(rim * 0.9 + front * 0.6 + inside * 0.1 + fill * (0.2 + cracks * 0.7), 0.0, 1.0) * ends;
        gl_FragColor = vec4(color * (rim * 2.2 + front * 2.4 + fill * (0.35 + cracks * 2.2) + inside * 0.14) * ends, a * 0.62); }`,
    { grow: this.grow, color: { value: new THREE.Color(color) }, size: { value: new THREE.Vector2(width, length) } })
    this.group.add(new THREE.Mesh(new THREE.PlaneGeometry(width * 1.3, length).rotateX(-Math.PI / 2).translate(0, 0, length / 2), m))
    this.group.position.set(x, 0.07, z)
    this.group.rotation.y = yaw
    scene.add(this.group)
  }

  progress(t: number): void {
    this.grow.value = Math.max(0, Math.min(1, t))
  }

  remove(): void {
    strip(this.group)
  }
}

function strip(g: THREE.Group): void {
  g.removeFromParent()
  g.children.forEach((c) => {
    const m = c as THREE.Mesh
    m.geometry.dispose()
    ;(m.material as THREE.Material).dispose()
  })
}

export class Trail {
  readonly mesh: THREE.Mesh
  private positions = new Float32Array(SEGMENTS * 2 * 3)
  private alphas = new Float32Array(SEGMENTS * 4)
  private points: { a: THREE.Vector3; b: THREE.Vector3; t: number }[] = []

  constructor(scene: THREE.Scene, color: number) {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(this.positions, 3))
    g.setAttribute('alpha', new THREE.BufferAttribute(this.alphas, 2))
    const index: number[] = []
    for (let i = 0; i < SEGMENTS - 1; i++) {
      const k = i * 2
      index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2)
    }
    g.setIndex(index)
    this.mesh = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        uniforms: { color: { value: new THREE.Color(color) } },
        vertexShader: 'attribute vec2 alpha; varying vec2 a; void main(){ a = alpha; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `uniform vec3 color; varying vec2 a; ${GRAIN}
          void main(){ float v = a.y; float edge = smoothstep(0.3, 0.9, v) * smoothstep(1.0, 0.94, v); float grain = 0.45 + 0.75 * gn(vec2(v * 46.0, a.x * 2.0)) * gn(vec2(v * 17.0 + 4.0, 1.0)) * 1.6;
            gl_FragColor = vec4(mix(color, vec3(1.0), 0.45) * 1.5, a.x * a.x * edge * grain * 0.3); }`,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      }),
    )
    this.mesh.frustumCulled = false
    scene.add(this.mesh)
  }

  update(dt: number, active: boolean, base: THREE.Object3D, tip: THREE.Object3D): void {
    this.points.forEach((p) => (p.t -= dt))
    this.points = this.points.filter((p) => p.t > 0)
    if (active) {
      const a = base.getWorldPosition(new THREE.Vector3())
      const b = tip.getWorldPosition(new THREE.Vector3())
      const last = this.points[0]
      const reach = a.distanceTo(b)
      if (last && last.b.distanceTo(b) < 5) {
        for (let k = 1; k < 6; k++) {
          const p = last.a.clone().lerp(a, k / 6)
          const arm = last.b.clone().sub(last.a).lerp(b.clone().sub(a), k / 6).setLength(reach)
          this.points.unshift({ a: p, b: p.clone().add(arm), t: LIFE - dt * (1 - k / 6) })
        }
      }
      this.points.unshift({ a, b, t: LIFE })
      if (this.points.length > SEGMENTS) this.points.length = SEGMENTS
    }
    this.mesh.visible = this.points.length > 1
    if (!this.mesh.visible) return
    for (let i = 0; i < SEGMENTS; i++) {
      const p = this.points[Math.min(i, this.points.length - 1)]
      p.a.toArray(this.positions, i * 6)
      p.b.toArray(this.positions, i * 6 + 3)
      const a = i < this.points.length ? p.t / LIFE : 0
      this.alphas.set([a, 0, a, 1], i * 4)
    }
    this.mesh.geometry.getAttribute('position').needsUpdate = true
    this.mesh.geometry.getAttribute('alpha').needsUpdate = true
  }

  remove(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
  }
}

export class Fx {
  shake = 0
  private shards: Shard[] = []
  private mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>
  private place = new Float32Array(MAX * 4)
  private motion = new Float32Array(MAX * 4)
  private tint = new Float32Array(MAX * 3)
  private cursor = 0
  private rings: Ring[] = []

  constructor(private scene: THREE.Scene) {
    const quad = new THREE.PlaneGeometry(1, 1)
    const g = new THREE.InstancedBufferGeometry()
    g.setAttribute('position', quad.getAttribute('position'))
    g.setIndex(quad.getIndex())
    g.setAttribute('place', new THREE.InstancedBufferAttribute(this.place, 4).setUsage(THREE.DynamicDrawUsage))
    g.setAttribute('motion', new THREE.InstancedBufferAttribute(this.motion, 4).setUsage(THREE.DynamicDrawUsage))
    g.setAttribute('tint', new THREE.InstancedBufferAttribute(this.tint, 3).setUsage(THREE.DynamicDrawUsage))
    g.instanceCount = MAX
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      vertexShader: `attribute vec4 place, motion; attribute vec3 tint; varying vec2 q; varying vec3 vTint; varying float vSoft; varying float vLife; varying float vSeed;
        void main(){ q = position.xy; vTint = tint; vSoft = step(0.0, -motion.w); vLife = abs(motion.w); vSeed = fract(place.x * 7.3 + place.z * 3.1);
          vec4 v = viewMatrix * vec4(place.xyz, 1.0); vec3 m = (viewMatrix * vec4(motion.xyz, 0.0)).xyz; float speed = length(m.xy);
          vec2 dir = speed > 0.05 ? m.xy / speed : vec2(0.0, 1.0); float size = place.w;
          float close = smoothstep(0.8, 3.4, -v.z); vec2 glint = (dir * position.y * size * (1.1 + min(speed, 9.0) * 0.5) + vec2(dir.y, -dir.x) * position.x * size * 0.46) * close;
          float a = vSeed * 6.28 + vLife; vec2 puff = mat2(cos(a), sin(a), -sin(a), cos(a)) * position.xy * size * (3.0 + (1.0 - vLife) * 9.0);
          v.xy += mix(glint, puff, vSoft); gl_Position = projectionMatrix * v; }`,
      fragmentShader: `varying vec2 q; varying vec3 vTint; varying float vSoft; varying float vLife; varying float vSeed; ${GRAIN}
        void main(){ float r = length(q) * 2.0; if (r > 1.0) discard;
          if (vSoft > 0.5) { float n = gn(q * 4.0 + vSeed * 30.0) * 0.6 + gn(q * 9.0 - vSeed * 20.0) * 0.4; float a = smoothstep(1.0, 0.2, r + (0.5 - n) * 0.9) * vLife * 0.42; gl_FragColor = vec4(vTint * (0.7 + n * 0.5) * a, a); return; }
          float core = exp(-r * r * 7.0); float halo = pow(1.0 - r, 2.0) * 0.35; gl_FragColor = vec4((mix(vTint, vec3(dot(vTint, vec3(0.4))), core * 0.5) * (core * 1.5 + halo)) * min(1.0, vLife * 1.6), 0.0); }`,
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }))
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 7
    for (let i = 0; i < MAX; i++) this.shards.push({ p: new THREE.Vector3(), v: new THREE.Vector3(), life: 0, max: 1, size: 0, gravity: 0, soft: 0 })
    scene.add(this.mesh)
  }

  emit(x: number, y: number, z: number, count: number, color: number, o: { speed?: number; up?: number; size?: number; life?: number; gravity?: number; spread?: number; glow?: number } = {}): void {
    for (let n = 0; n < count; n++) {
      const i = this.cursor
      this.cursor = (this.cursor + 1) % MAX
      const s = this.shards[i]
      const a = Math.random() * Math.PI * 2
      const u = Math.random() * 2 - 1
      const r = Math.sqrt(1 - u * u)
      const v = (o.speed ?? 4) * (0.4 + Math.random() * 0.6)
      const spread = o.spread ?? 0.2
      const glow = o.glow ?? 2.4
      s.p.set(x + (Math.random() - 0.5) * spread, y + (Math.random() - 0.5) * spread, z + (Math.random() - 0.5) * spread)
      s.v.set(Math.cos(a) * r * v, u * v + (o.up ?? 1), Math.sin(a) * r * v)
      s.max = s.life = (o.life ?? 0.6) * (0.6 + Math.random() * 0.6)
      s.size = (o.size ?? 0.06) * (0.6 + Math.random() * 0.8)
      s.soft = glow < 1 ? 1 : 0
      s.gravity = (o.gravity ?? 9) * (s.soft ? 0.25 : 1)
      tmp.setHex(color).multiplyScalar(s.soft ? 0.85 : (0.8 + Math.random() * 0.5) * glow).toArray(this.tint, i * 3)
    }
    this.mesh.geometry.getAttribute('tint').needsUpdate = true
  }

  ring(x: number, y: number, z: number, color: number, from: number, to: number, life: number, alpha = 0.8): void {
    const m = decal('(uv - 0.5) * 2.0', `uniform vec3 color; uniform float alpha, age;
      void main(){ float r = length(q); float n = gn(q * 7.0) * 0.6 + gn(q * 17.0) * 0.4; float w = mix(0.05, 0.16, age);
        float band = exp(-pow((r - 0.9 + (n - 0.5) * 0.05) / w, 2.0)) * smoothstep(1.0, 0.93, r); float wake = smoothstep(0.3, 0.88, r) * smoothstep(0.95, 0.85, r) * n * 0.35;
        gl_FragColor = vec4(color * (band * 1.7 + wake) * alpha, 0.0); }`, { color: { value: new THREE.Color(color) }, alpha: { value: alpha }, age: { value: 0 } })
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m)
    mesh.rotation.x = -Math.PI / 2
    mesh.position.set(x, y, z)
    mesh.scale.setScalar(from)
    this.scene.add(mesh)
    this.rings.push({ mesh, life, max: life, from, to, alpha })
  }

  update(dt: number): void {
    this.shake = Math.max(0, this.shake - dt * 2.4)
    for (let i = 0; i < MAX; i++) {
      const s = this.shards[i]
      if (s.life <= 0) {
        this.place[i * 4 + 3] = 0
        continue
      }
      s.life -= dt
      s.v.y -= s.gravity * dt
      if (s.soft) s.v.multiplyScalar(Math.exp(-dt * 2.6))
      s.p.addScaledVector(s.v, dt)
      if (s.p.y < 0.04) {
        s.p.y = 0.04
        s.v.y *= -0.3
        s.v.x *= 0.7
        s.v.z *= 0.7
      }
      const k = Math.max(0, s.life / s.max)
      this.place.set([s.p.x, s.p.y, s.p.z, s.life > 0 ? s.size : 0], i * 4)
      this.motion.set([s.v.x, s.v.y, s.v.z, s.soft ? -k : Math.max(k, 0.001)], i * 4)
    }
    this.mesh.geometry.getAttribute('place').needsUpdate = true
    this.mesh.geometry.getAttribute('motion').needsUpdate = true
    this.rings = this.rings.filter((r) => {
      r.life -= dt
      const k = 1 - Math.max(0, r.life) / r.max
      r.mesh.scale.setScalar(r.from + (r.to - r.from) * (1 - (1 - k) * (1 - k)))
      r.mesh.material.uniforms.alpha.value = r.alpha * (1 - k)
      r.mesh.material.uniforms.age.value = k
      if (r.life > 0) return true
      r.mesh.removeFromParent()
      r.mesh.geometry.dispose()
      r.mesh.material.dispose()
      return false
    })
  }
}
