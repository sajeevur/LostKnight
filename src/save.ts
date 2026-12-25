export type Castle = 'stood' | 'fallen'
export type Boon = 'health' | 'blade' | 'hours' | 'breath' | 'ward' | 'crystal'
export type Difficulty = 'story' | 'knight' | 'legend'

export interface Save {
  level: number
  phase: number
  castle: Castle
  gear: boolean
  started: boolean
  endings: string[]
  reached: number
  boons: Boon[]
  rescued: number
  version: number
}

export interface Settings {
  volume: number
  music: number
  sensitivity: number
  difficulty: Difficulty
  calmFlashes: boolean
  graphics: 'auto' | 'low' | 'medium' | 'high'
  frames: 'auto' | '30' | '60' | 'max'
}

const SAVE_KEY = 'lost-knight-save'
const SETTINGS_KEY = 'lost-knight-settings'

export const freshSave = (endings: string[] = []): Save => ({ level: 0, phase: 0, castle: 'stood', gear: false, started: false, endings, reached: 0, boons: [], rescued: 0, version: 2 })

function read<T extends object>(key: string, fallback: T): T {
  try {
    return { ...fallback, ...JSON.parse(localStorage.getItem(key) ?? '{}') }
  } catch {
    return fallback
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    return
  }
}

export function loadSave(): Save {
  const s = read<Save>(SAVE_KEY, { ...freshSave(), version: 1 })
  if (s.version === 2) return s
  const level = [0, 6, 11][s.level] ?? 0
  return { ...s, level, phase: 0, reached: level, version: 2 }
}

export const storeSave = (s: Save): void => write(SAVE_KEY, s)
export function loadSettings(): Settings {
  const s = read<Settings & { gentle?: boolean }>(SETTINGS_KEY, { volume: 0.7, music: 0.4, sensitivity: 1, difficulty: 'knight', calmFlashes: matchMedia('(prefers-reduced-motion: reduce)').matches, graphics: 'auto', frames: 'auto' })
  if (s.gentle) s.difficulty = 'story'
  delete s.gentle
  return s
}
export const storeSettings = (s: Settings): void => write(SETTINGS_KEY, s)
