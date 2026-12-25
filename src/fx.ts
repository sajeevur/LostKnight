import * as THREE from 'three'

const MAX = 420
const SEGMENTS = 48
const LIFE = 0.13
const dummy = new THREE.Object3D()
const tmp = new THREE.Color()

interface Shard {
  p: THREE.Vector3
  v: THREE.Vector3
  life: number
  max: number
  size: number
  gravity: number
  spin: number
}

interface Ring {
  mesh: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>
  life: number
  max: number
  from: number
  to: number
  alpha: number
}

export class Telegraph {
  readonly group = new THREE.Group()
  private inner: THREE.Mesh

  constructor(scene: THREE.Scene, x: number, z: number, readonly radius: number, color: number) {
    const mat = (opacity: number) =>
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide })
    const edge = new THREE.Mesh(new THREE.RingGeometry(radius - 0.12, radius, 40), mat(0.9))
    const fill = new THREE.Mesh(new THREE.CircleGeometry(radius, 40), mat(0.16))
    this.inner = new THREE.Mesh(new THREE.CircleGeometry(radius, 40), mat(0.32))
    this.group.add(edge, fill, this.inner)
    this.group.rotation.x = -Math.PI / 2
    this.group.position.set(x, 0.07, z)
    scene.add(this.group)
    this.progress(0)
  }

  progress(t: number): void {
    this.inner.scale.setScalar(Math.max(0.01, Math.min(1, t)))
  }

  remove(): void {
    this.group.removeFromParent()
    this.group.children.forEach((c) => {
      const m = c as THREE.Mesh
      m.geometry.dispose()
      ;(m.material as THREE.Material).dispose()
    })
  }
}

export class Lane {
  readonly group = new THREE.Group()
  private inner: THREE.Mesh

  constructor(scene: THREE.Scene, x: number, z: number, yaw: number, length: number, width: number, color: number) {
    const mat = (opacity: number) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide })
    const sheet = () => new THREE.PlaneGeometry(width, length).rotateX(-Math.PI / 2).translate(0, 0, length / 2)
    this.inner = new THREE.Mesh(sheet(), mat(0.34))
    this.group.add(new THREE.Mesh(sheet(), mat(0.16)), this.inner)
    for (const s of [-1, 1]) this.group.add(new THREE.Mesh(new THREE.PlaneGeometry(0.1, length).rotateX(-Math.PI / 2).translate((s * width) / 2, 0.01, length / 2), mat(0.9)))
    this.group.position.set(x, 0.07, z)
    this.group.rotation.y = yaw
    scene.add(this.group)
  }

  progress(t: number): void {
    this.inner.scale.z = Math.max(0.01, Math.min(1, t))
  }

  remove(): void {
    this.group.removeFromParent()
    this.group.children.forEach((c) => {
      const m = c as THREE.Mesh
      m.geometry.dispose()
      ;(m.material as THREE.Material).dispose()
    })
  }
}

export class Trail {
  readonly mesh: THREE.Mesh
  private positions = new Float32Array(SEGMENTS * 2 * 3)
  private alphas = new Float32Array(SEGMENTS * 2)
  private points: { a: THREE.Vector3; b: THREE.Vector3; t: number }[] = []

  constructor(scene: THREE.Scene, color: number) {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(this.positions, 3))
    g.setAttribute('alpha', new THREE.BufferAttribute(this.alphas, 1))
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
        vertexShader: 'attribute float alpha; varying float a; void main(){ a = alpha; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: 'uniform vec3 color; varying float a; void main(){ gl_FragColor = vec4(color * 1.6, a); }',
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
      this.alphas[i * 2] = 0
      this.alphas[i * 2 + 1] = a * a * 0.42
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
  private mesh: THREE.InstancedMesh
  private cursor = 0
  private rings: Ring[] = []

  constructor(private scene: THREE.Scene) {
    this.mesh = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 0), new THREE.MeshBasicMaterial(), MAX)
    this.mesh.frustumCulled = false
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    dummy.scale.setScalar(0)
    dummy.updateMatrix()
    for (let i = 0; i < MAX; i++) {
      this.shards.push({ p: new THREE.Vector3(), v: new THREE.Vector3(), life: 0, max: 1, size: 0, gravity: 0, spin: 0 })
      this.mesh.setMatrixAt(i, dummy.matrix)
      this.mesh.setColorAt(i, tmp.setHex(0xffffff))
    }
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
      s.p.set(x + (Math.random() - 0.5) * spread, y + (Math.random() - 0.5) * spread, z + (Math.random() - 0.5) * spread)
      s.v.set(Math.cos(a) * r * v, u * v + (o.up ?? 1), Math.sin(a) * r * v)
      s.max = s.life = (o.life ?? 0.6) * (0.6 + Math.random() * 0.6)
      s.size = (o.size ?? 0.06) * (0.6 + Math.random() * 0.8)
      s.gravity = o.gravity ?? 9
      s.spin = Math.random() * 10
      this.mesh.setColorAt(i, tmp.setHex(color).multiplyScalar((0.8 + Math.random() * 0.5) * (o.glow ?? 2.4)))
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true
  }

  ring(x: number, y: number, z: number, color: number, from: number, to: number, life: number, alpha = 0.8): void {
    const mesh = new THREE.Mesh(
      new THREE.RingGeometry(0.88, 1, 48),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: alpha, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }),
    )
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
      if (s.life <= 0) continue
      s.life -= dt
      s.v.y -= s.gravity * dt
      s.p.addScaledVector(s.v, dt)
      if (s.p.y < 0.04) {
        s.p.y = 0.04
        s.v.y *= -0.3
        s.v.x *= 0.7
        s.v.z *= 0.7
      }
      dummy.position.copy(s.p)
      dummy.rotation.set(s.spin + s.life * 6, s.spin * 2 + s.life * 4, 0)
      dummy.scale.setScalar(s.life > 0 ? s.size * Math.min(1, (s.life / s.max) * 1.6) : 0)
      dummy.updateMatrix()
      this.mesh.setMatrixAt(i, dummy.matrix)
    }
    this.mesh.instanceMatrix.needsUpdate = true
    this.rings = this.rings.filter((r) => {
      r.life -= dt
      const k = 1 - Math.max(0, r.life) / r.max
      r.mesh.scale.setScalar(r.from + (r.to - r.from) * (1 - (1 - k) * (1 - k)))
      r.mesh.material.opacity = r.alpha * (1 - k)
      if (r.life > 0) return true
      r.mesh.removeFromParent()
      r.mesh.geometry.dispose()
      r.mesh.material.dispose()
      return false
    })
  }
}
