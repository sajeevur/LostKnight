import type { Tier } from './view'

interface Bridge {
  refreshRate(): number
  maxRefreshRate(): number
}

export interface Rate {
  now: number
  max: number
}

const COMMON = [24, 30, 48, 60, 72, 75, 90, 100, 120, 144, 165, 240]

const nearest = (hz: number): number => COMMON.reduce((a, b) => (Math.abs(b - hz) < Math.abs(a - hz) ? b : a))

export async function refreshRate(): Promise<Rate> {
  const bridge = (window as unknown as { LostKnightScreen?: Bridge }).LostKnightScreen
  if (bridge) return { now: nearest(bridge.refreshRate()), max: nearest(bridge.maxRefreshRate()) }
  const gaps: number[] = []
  await new Promise<void>((done) => {
    const timer = setTimeout(done, 1500)
    let last = 0
    const tick = (t: number) => {
      if (last) gaps.push(t - last)
      last = t
      if (gaps.length < 32) requestAnimationFrame(tick)
      else {
        clearTimeout(timer)
        done()
      }
    }
    requestAnimationFrame(tick)
  })
  const settled = gaps.slice(4).sort((a, b) => a - b)
  const now = settled.length ? nearest(1000 / settled[settled.length >> 1]) : 60
  return { now, max: now }
}

export function rateWarning(tier: Tier, rate: Rate, touch: boolean, unlimited: boolean): string | null {
  if (rate.now < 50) return `Your screen is running at ${rate.now} Hz, so movement will look choppy in every mode. Battery saver is the usual cause.`
  if (touch && unlimited && rate.max >= 90) return `Your screen can run at ${rate.max} Hz. Drawing that often heats the phone and drains the battery quickly.`
  if (touch && tier === 'high') return `Your screen is running at ${rate.now} Hz. High graphics may drop below that, and they heat the phone.`
  if (!touch && tier === 'high' && rate.now >= 90) return `Your screen is running at ${rate.now} Hz. High graphics may not keep up with it, so movement can feel uneven.`
  return null
}
