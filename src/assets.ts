import * as THREE from 'three'

export const SCANS = {
  stone: 2.7, sandstone: 3, flagstone: 3, cobble: 2.3, plaster: 3, wood: 1.7, thatch: 2, slate: 2.2, bark: 1.3,
  dirt: 3, scorched: 3.6, grass: 2.6, rock: 4.2, sand: 4, snow: 4.2, panel: 3,
  cloth: 0.95, leather: 0.45, steel: 0.9, brass: 0.7,
} as const
export type Scan = keyof typeof SCANS

export const SKIES = {
  wasteland_clouds: 7.5, overcast_soil: 34.9, kloofendal_48d_partly_cloudy: 47.9, qwantani_sunset: 6.1, snow_field: 17.3,
  kloppenheim_07: 38.4, qwantani_moonrise: 13.8, belfast_sunset: 2.4, kloppenheim_06: 7.8,
} as const
export type SkyPhoto = keyof typeof SKIES
const SKY_AZIMUTH: Record<SkyPhoto, number> = {
  wasteland_clouds: 215.9, overcast_soil: 169, kloofendal_48d_partly_cloudy: 214.2, qwantani_sunset: 215.9, snow_field: 222.6,
  kloppenheim_07: 216.1, qwantani_moonrise: 216.1, belfast_sunset: 218.6, kloppenheim_06: 218.6,
}
export const skyAzimuth = (s: SkyPhoto): number => SKY_AZIMUTH[s]

export const LANDS = { alps: 30, desert: 27, snow: 27, koppie: 27 } as const
export type LandPhoto = keyof typeof LANDS

export const PROPS = ['barrel', 'crate', 'chest', 'bucket', 'basket', 'lantern', 'mace', 'door', 'pit', 'stump', 'log', 'cannon', 'palm', 'shield', 'shieldrim', 'rocks', 'sphinx', 'relief', 'car'] as const
export type Prop = (typeof PROPS)[number]
export const CARVED: Prop[] = ['rocks', 'sphinx', 'relief']

export interface Maps { map: THREE.Texture; normalMap: THREE.Texture; roughnessMap?: THREE.Texture }

const ROOT = 'assets/'
let detail = 2

export function useDetail(level: 0 | 1 | 2): void {
  detail = level
}

const cap = (...limits: [number, number, number]): number => limits[detail]

async function picture(path: string, limit = 0): Promise<HTMLImageElement | HTMLCanvasElement> {
  const im = new Image()
  im.src = ROOT + path
  await im.decode()
  if (!limit || im.width <= limit) return im
  const c = document.createElement('canvas')
  c.width = limit
  c.height = Math.round((im.height * limit) / im.width)
  const x = c.getContext('2d')!
  x.imageSmoothingQuality = 'high'
  x.drawImage(im, 0, 0, c.width, c.height)
  return c
}

async function packed(path: string): Promise<ArrayBuffer> {
  const { data } = (await (await fetch(ROOT + path)).json()) as { data: string }
  return Uint8Array.from(atob(data), (c) => c.charCodeAt(0)).buffer
}

export async function texture(path: string, srgb: boolean, repeat = 0, limit = 0): Promise<THREE.Texture> {
  const t = new THREE.Texture(await picture(path, limit))
  if (srgb) t.colorSpace = THREE.SRGBColorSpace
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.anisotropy = cap(2, 4, 8)
  if (repeat) t.repeat.setScalar(1 / repeat)
  t.needsUpdate = true
  return t
}

export async function scan(name: Scan): Promise<Maps> {
  const limit = cap(512, 0, 0)
  const [map, normalMap] = await Promise.all([
    texture(`surfaces/${name}_c.webp`, true, SCANS[name], limit),
    texture(`surfaces/${name}_n.jpg`, false, SCANS[name], limit),
  ])
  return { map, normalMap }
}

const skies = new Map<SkyPhoto, THREE.Texture>()

export async function loadSky(name: SkyPhoto): Promise<void> {
  if (skies.has(name)) return
  const t = await texture(`skies/${name}.webp`, false)
  t.wrapT = THREE.ClampToEdgeWrapping
  t.generateMipmaps = false
  t.minFilter = THREE.LinearFilter
  skies.set(name, t)
}

export const sky = (name: SkyPhoto): THREE.Texture => skies.get(name)!

const lands = new Map<LandPhoto, THREE.Texture>()

export async function loadLand(name: LandPhoto): Promise<void> {
  if (lands.has(name)) return
  const t = await texture(`skies/land_${name}.webp`, false)
  t.wrapT = THREE.ClampToEdgeWrapping
  t.generateMipmaps = false
  t.minFilter = THREE.LinearFilter
  lands.set(name, t)
}

export const land = (name: LandPhoto): THREE.Texture => lands.get(name)!

const shapes = new Map<string, THREE.BufferGeometry>()
let twigs: { cards: Float32Array; middle: [number, number, number] } | null = null
let plants: Record<'plants' | 'leaves', Maps> | null = null

interface ShapeHeader { name: string; s: number; n: number; i: number; p: number; nr: number; uv: number; ix: number; mid?: [number, number, number] }

export async function loadShapes(): Promise<void> {
  const data = await packed('props/props.json')
  const size = new DataView(data).getUint32(0, true)
  const base = 4 + size
  for (const h of JSON.parse(new TextDecoder().decode(new Uint8Array(data, 4, size))) as ShapeHeader[]) {
    if (h.mid) {
      twigs = { cards: new Float32Array(data, base + h.p, h.n * 12), middle: h.mid }
      continue
    }
    const p = new Int16Array(data, base + h.p, h.n * 4)
    const nr = new Int8Array(data, base + h.nr, h.n * 4)
    const uv = new Int16Array(data, base + h.uv, h.n * 2)
    const position = new Float32Array(h.n * 3)
    const normal = new Float32Array(h.n * 3)
    const coords = new Float32Array(h.n * 2)
    const long = h.name === 'branches' ? 3 : 1
    for (let i = 0; i < h.n; i++) {
      for (let k = 0; k < 3; k++) {
        position[i * 3 + k] = (p[i * 4 + k] / 32767) * h.s
        normal[i * 3 + k] = nr[i * 4 + k] / 127
      }
      coords[i * 2] = (uv[i * 2] / 16383) * long
      coords[i * 2 + 1] = h.name === 'branches' || h.name === 'trunk' ? (uv[i * 2 + 1] / 16383) * (h.name === 'trunk' ? 2 : long) : 1 - uv[i * 2 + 1] / 16383
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(position, 3))
    g.setAttribute('normal', new THREE.BufferAttribute(normal, 3))
    g.setAttribute('uv', new THREE.BufferAttribute(coords, 2))
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(data, base + h.ix, h.i), 1))
    g.userData.mapped = true
    shapes.set(h.name, g)
  }
  const flat = async (name: string): Promise<Maps> => {
    const [map, normalMap] = await Promise.all([texture(`props/${name}_c.webp`, true, 0, cap(1024, 0, 0)), texture(`props/${name}_n.jpg`, false, 0, cap(512, 0, 0))])
    map.wrapS = map.wrapT = normalMap.wrapS = normalMap.wrapT = THREE.ClampToEdgeWrapping
    return { map, normalMap }
  }
  plants = { plants: await flat('plants'), leaves: await flat('leaves') }
}

export const shape = (name: string): THREE.BufferGeometry => shapes.get(name)!
export const twigCards = () => twigs!
export const plantMaps = (name: 'plants' | 'leaves'): Maps => plants![name]

export async function propMaps(name: Prop): Promise<Maps> {
  const fine = name === 'shield' || name === 'sphinx' || name === 'relief' || name === 'car'
  const [map, normalMap] = await Promise.all([texture(`props/${name}_c.webp`, true, 0, cap(fine ? 512 : 256, fine ? 1024 : 512, 0)), texture(`props/${name}_n.jpg`, false, 0, cap(fine ? 512 : 256, name === 'shield' || !fine ? 512 : 1024, 0))])
  return { map, normalMap }
}

export type HeadName = 'man' | 'elder' | 'woman'
export interface HeadPart { geometry: THREE.BufferGeometry; mat: 'face' | 'hair' | 'cloth'; color: THREE.Color; part: string }
export interface Head { parts: HeadPart[]; map: THREE.Texture; normalMap: THREE.Texture; roughnessMap: THREE.Texture }

const heads = new Map<HeadName, Head>()

interface PartHeader { head: HeadName; part: string; color: string; mat: HeadPart['mat']; n: number; i: number; p: number; nr: number; uv: number; ix: number }

export async function loadHeads(): Promise<void> {
  const data = await packed('people/heads.json')
  const size = new DataView(data).getUint32(0, true)
  const list = JSON.parse(new TextDecoder().decode(new Uint8Array(data, 4, size))) as PartHeader[]
  const base = 4 + size
  for (const name of ['man', 'elder', 'woman'] as const) {
    const [map, normalMap, roughnessMap] = await Promise.all([
      texture(`people/${name}_c.webp`, true, 0, cap(512, 0, 0)),
      texture(`people/${name}_n.webp`, false, 0, cap(512, 0, 0)),
      texture(`people/${name}_r.webp`, false, 0, cap(256, 512, 0)),
    ])
    const parts = list.filter((h) => h.head === name).map((h): HeadPart => {
      const g = new THREE.BufferGeometry()
      const p = new Int16Array(data, base + h.p, h.n * 4)
      const nr = new Int8Array(data, base + h.nr, h.n * 4)
      const uv = new Int16Array(data, base + h.uv, h.n * 2)
      const position = new Float32Array(h.n * 3)
      const normal = new Float32Array(h.n * 3)
      const coords = new Float32Array(h.n * 2)
      for (let i = 0; i < h.n; i++) {
        for (let k = 0; k < 3; k++) {
          position[i * 3 + k] = (p[i * 4 + k] / 32767) * 0.4
          normal[i * 3 + k] = nr[i * 4 + k] / 127
        }
        coords[i * 2] = uv[i * 2] / 16383
        coords[i * 2 + 1] = uv[i * 2 + 1] / 16383
      }
      g.setAttribute('position', new THREE.BufferAttribute(position, 3))
      g.setAttribute('normal', new THREE.BufferAttribute(normal, 3))
      g.setAttribute('uv', new THREE.BufferAttribute(coords, 2))
      g.setIndex(new THREE.BufferAttribute(new Uint16Array(data, base + h.ix, h.i), 1))
      return { geometry: g, mat: h.mat, color: new THREE.Color(h.color), part: h.part }
    })
    heads.set(name, { parts, map, normalMap, roughnessMap })
  }
}

export const head = (name: HeadName): Head | undefined => heads.get(name)
