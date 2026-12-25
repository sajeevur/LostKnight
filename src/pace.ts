import type { Settings } from './save'

export type Heat = 0 | 1 | 2 | 3

interface Bridge { heat?(): number; preferRate?(hz: number): void }
interface Pressure { observe(source: string, options: { sampleInterval: number }): Promise<void> }
type PressureObserverType = new (read: (records: { state: string }[]) => void) => Pressure

const PRESSURE: Record<string, Heat> = { serious: 1, critical: 2 }
const COOL_OFF = 45000

export class Pace {
  heat: Heat = 0
  onHeat: (heat: Heat) => void = () => {}
  private bridge = (window as unknown as { LostKnightScreen?: Bridge }).LostKnightScreen
  private drawn = -1e4
  private since = 0

  constructor(private touch: boolean, private settings: Settings) {
    this.ask()
    if (!touch) return
    const Observer = (window as unknown as { PressureObserver?: PressureObserverType }).PressureObserver
    if (this.bridge?.heat) setInterval(() => this.feel(this.bridge!.heat!() as Heat), 10000)
    else if (Observer) new Observer((records) => this.feel(PRESSURE[records[records.length - 1].state] ?? 0)).observe('cpu', { sampleInterval: 5000 }).catch(() => {})
  }

  get limit(): number {
    const chosen = { auto: this.touch ? 60 : Infinity, '30': 30, '60': 60, max: Infinity }[this.settings.frames]
    const hot = this.heat > 2 ? 30 : this.heat > 1 && this.settings.frames === 'auto' ? 40 : Infinity
    return Math.min(chosen, hot)
  }

  ask(): void {
    this.bridge?.preferRate?.(this.settings.frames === 'max' ? 0 : 60)
  }

  due(now: number, calm: boolean): boolean {
    const limit = calm && this.touch ? Math.min(30, this.limit) : this.limit
    if (now - this.drawn < 1000 / limit - 2) return false
    this.drawn = now
    return true
  }

  feel(heat: Heat): void {
    const now = performance.now()
    if (heat >= this.heat) this.since = now
    else if (now - this.since < COOL_OFF) return
    if (heat === this.heat) return
    this.heat = heat > this.heat ? heat : ((this.heat - 1) as Heat)
    this.since = now
    this.onHeat(this.heat)
  }
}
