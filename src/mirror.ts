import * as THREE from 'three'
import { AIR } from './materials'

const WINDOWS = `vec2 grid = abs(vN.x) > abs(vN.z) ? vW.zy : vW.xy; if (abs(vN.y) > 0.5 || vW.y < 3.6) discard;
  vec2 pane = grid / vec2(1.5, 2.3); vec2 id = floor(pane); vec2 f = fract(pane);
  float key = fract(sin(dot(id, vec2(12.9898, 78.233)) + floor(vW.x / 9.0) * 3.1) * 43758.5453);
  float lit = step(0.58, key) * smoothstep(0.02, 0.2, f.x) * smoothstep(0.98, 0.8, f.x) * smoothstep(0.06, 0.24, f.y) * smoothstep(0.94, 0.78, f.y) * smoothstep(0.03, 0.07, vC.g);
  vec3 tone = (key > 0.9 ? vec3(1.0, 0.25, 0.55) : key > 0.74 ? vec3(1.0, 0.72, 0.4) : vec3(0.35, 0.8, 1.0)) * lit * 0.75;`

export function wetReflection(source: THREE.BufferGeometry, windows: boolean, strength: number): THREE.Mesh {
  const g = new THREE.InstancedBufferGeometry()
  for (const name of ['position', 'normal', 'color']) g.setAttribute(name, source.getAttribute(name))
  const p = source.getAttribute('position')
  const old = source.index
  const near: number[] = []
  for (let i = 0; i < (old ? old.count : p.count); i += 3) {
    const v = [0, 1, 2].map((k) => (old ? old.getX(i + k) : i + k))
    if (v.every((k) => Math.abs(p.getX(k)) > 46 || p.getZ(k) < -62 || p.getZ(k) > 74 || p.getY(k) > (windows ? 60 : 15))) continue
    near.push(...v)
  }
  g.setIndex(near)
  g.instanceCount = windows ? 5 : 7
  const eye = { value: new THREE.Matrix4() }
  const m = new THREE.ShaderMaterial({
    uniforms: { eye, wet: AIR.wet, time: AIR.time, haze: AIR.murk, strength: { value: strength } },
    vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: `varying vec3 vW; varying vec3 vN; varying vec3 vC; varying float vK;
      void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normal; vC = color; float k = float(gl_InstanceID); vK = ${windows ? '0.32 - k * 0.055' : '0.26 - k * 0.032'};
        w.y = -w.y * (1.0 + k * ${windows ? '0.1' : '0.07'}) - k * 0.03; w.x += sin(k * 2.4) * 0.018 * k; gl_Position = projectionMatrix * viewMatrix * w; w.y = min(w.y, -0.001); vW.y = -w.y; }`,
    fragmentShader: `uniform mat4 eye; uniform float wet, time, haze, strength; varying vec3 vW; varying vec3 vN; varying vec3 vC; varying float vK;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      void main(){
        ${windows ? WINDOWS : 'if (abs(vN.y) > 0.6) discard; vec3 tone = vC * 1.5;'}
        vec3 ray = vec3(vW.x, -vW.y, vW.z) - cameraPosition; float t = -cameraPosition.y / ray.y; if (t <= 0.0 || t >= 1.0) discard;
        vec3 at = cameraPosition + ray * t; vec4 clip = eye * vec4(at.x, 0.02, at.z, 1.0); gl_FragDepth = clip.z / clip.w * 0.5 + 0.5;
        float slant = 1.0 - abs(normalize(ray).y); float pool = smoothstep(0.3, 0.72, n(at.xz * 0.34) * 0.65 + n(at.xz * 1.3 + 7.0) * 0.35);
        float ripple = 0.62 + 0.38 * n(vec2(at.x * 9.0, at.z * 2.2 + time * 0.7)); float far = exp(-length(ray) * haze * 1.6);
        gl_FragColor = vec4(tone * vK * strength * (0.18 + pow(slant, 5.0) * 0.95) * mix(0.35, 1.0, pool) * mix(0.55, 1.0, wet) * ripple * far, 1.0); }`,
  })
  const mesh = new THREE.Mesh(g, m)
  mesh.frustumCulled = false
  mesh.renderOrder = 1
  mesh.userData.veil = true
  mesh.onBeforeRender = (_r, _s, camera) => {
    eye.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
  }
  return mesh
}
