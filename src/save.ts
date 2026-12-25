export type Castle = 'stood' | 'fallen'

export interface Save {
  level: number
  phase: number
  castle: Castle
  gear: boolean
  started: boolean
  endings: string[]
}

export interface Settings {
  volume: number
  music: number
  sensitivity: number
  gentle: boolean
  calmFlashes: boolean
  graphics: 'auto' | 'low' | 'medium' | 'high'
}

const SAVE_KEY = 'lost-knight-save'
const SETTINGS_KEY = 'lost-knight-settings'

export const freshSave = (endings: string[] = []): Save => ({ level: 0, phase: 0, castle: 'stood', gear: false, started: false, endings })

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

export const loadSave = (): Save => read(SAVE_KEY, freshSave())
export const storeSave = (s: Save): void => write(SAVE_KEY, s)
export const loadSettings = (): Settings => read(SETTINGS_KEY, { volume: 0.7, music: 0.4, sensitivity: 1, gentle: false, calmFlashes: matchMedia('(prefers-reduced-motion: reduce)').matches, graphics: 'auto' })
export const storeSettings = (s: Settings): void => write(SETTINGS_KEY, s)
