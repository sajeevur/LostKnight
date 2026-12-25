import './style.css'
import { Audio } from './audio'
import { Game } from './game'
import { Input } from './input'
import { ENDINGS, LEVELS } from './levels'
import { loadHeads, loadShapes, useDetail } from './assets'
import { bakeSteps } from './materials'
import { Pace } from './pace'
import { rateWarning, refreshRate, type Rate } from './screen'
import { loadSave, loadSettings, storeSettings } from './save'
import { $, Hud } from './ui'
import { View, type Tier } from './view'

declare const DEV: boolean

const settings = loadSettings()
const touch = matchMedia('(pointer: coarse)').matches
const memory = (navigator as { deviceMemory?: number }).deviceMemory ?? 8
const automatic = (): Tier => (touch ? (memory < 4 ? 'low' : 'medium') : 'high')
const tier = (): Tier => (settings.graphics === 'auto' ? automatic() : settings.graphics)

const detail = () => ({ low: 0, medium: 1, high: 2 } as const)[tier()]

const frame = () => new Promise<void>((r) => requestAnimationFrame(() => r()))

async function start(): Promise<void> {
  const bar = $('#loading i')
  const steps = bakeSteps()
  useDetail(detail())
  const heads = Promise.all([loadHeads(), loadShapes()])
  for (let i = 0; i < steps.length; i++) {
    steps[i]()
    bar.style.transform = `scaleX(${((i + 1) / (steps.length + 2)).toFixed(3)})`
    await frame()
  }
  await heads

  const view = new View($<HTMLCanvasElement>('#view'), tier(), touch)
  const input = new Input($('#stage'), $('#stick'), $('#pad'))
  const audio = new Audio()
  const hud = new Hud()
  const game = new Game(view, input, audio, hud, loadSave(), settings)
  const pace = new Pace(touch, settings)
  let warned = false
  pace.onHeat = (heat) => {
    view.cool(heat)
    if (heat < 2 || warned) return
    warned = true
    hud.note('Your phone is getting warm, so graphics are turned down until it cools.')
  }
  audio.setVolume(settings.volume)
  audio.setMusic(settings.music)
  hud.device(input.touch)
  input.onDevice = () => hud.device(input.touch)

  const menu = $('#menu')
  const title = $('#title')
  let fromTitle = false
  let probing = false
  const rateBox = $('#rate')
  const graphics = $<HTMLSelectElement>('#graphics')
  const frames = $<HTMLSelectElement>('#frames')

  const pick = $('#pick')

  const showTitle = async () => {
    pick.hidden = true
    input.enabled = false
    menu.hidden = true
    $('#ending').hidden = true
    await game.title()
    title.hidden = false
    $('#continue').hidden = !game.save.started
    $('#begin').textContent = game.save.started ? 'Start again' : 'Begin'
    $('#begin').classList.toggle('main', !game.save.started)
    const n = game.save.endings.length
    $('#found').textContent = n ? `${n} of 4 endings found` : ''
    $('#stages').hidden = game.save.reached < 1
  }

  const openMenu = (title_: boolean) => {
    fromTitle = title_
    menu.querySelector('h2')!.textContent = title_ ? 'Settings' : 'Paused'
    $('#restart').hidden = $('#quit').hidden = title_
    $('#resume').textContent = title_ ? 'Done' : 'Resume'
    $<HTMLInputElement>('#volume').value = String(settings.volume)
    $<HTMLInputElement>('#music').value = String(settings.music)
    $<HTMLInputElement>('#sense').value = String(settings.sensitivity)
    graphics.value = settings.graphics
    frames.value = settings.frames
    $<HTMLSelectElement>('#difficulty').value = settings.difficulty
    $<HTMLInputElement>('#flashes').checked = settings.calmFlashes
    rateBox.hidden = true
    menu.hidden = false
    if (title_) title.hidden = true
    if (!title_) game.setPaused(true)
    $('#resume').focus({ focusVisible: false } as FocusOptions)
  }

  const closeMenu = () => {
    menu.hidden = true
    if (fromTitle) title.hidden = false
    if (!fromTitle) game.setPaused(false)
  }

  const ended = (id: string) => {
    const e = ENDINGS[id]
    const box = $('#ending')
    box.querySelector('h2')!.textContent = e.title
    const freed = game.lastRescued ? [`You freed ${game.lastRescued} people along the way. Every one of them got to live in a year of their own.`] : []
    box.querySelector('.text')!.replaceChildren(
      ...e.text.concat(freed).map((t) => {
        const p = document.createElement('p')
        p.textContent = t
        return p
      }),
    )
    input.enabled = false
    input.release()
    hud.play(false)
    audio.mood = 'quiet'
    box.hidden = false
    $('#fade').classList.remove('on')
  }

  const go = (level: number | null) => {
    audio.unlock()
    title.hidden = true
    pick.hidden = true
    input.capture()
    void game.begin(level, ended)
  }

  $('#begin').onclick = () => go(0)
  $('#continue').onclick = () => go(null)
  $('#stages').onclick = () => {
    audio.unlock()
    const host = pick.querySelector('.options')!
    host.replaceChildren(
      ...LEVELS.map((l, i) => {
        const b = document.createElement('button')
        const name = document.createElement('b')
        const open = i <= game.save.reached
        name.textContent = open ? `${i + 1}. ${l.name}` : `${i + 1}. Not reached yet`
        b.append(name, open ? l.when : 'Finish the stage before it')
        b.disabled = !open
        b.onclick = () => go(i)
        return b
      }),
    )
    title.hidden = true
    pick.hidden = false
  }
  $('#pick-back').onclick = () => {
    pick.hidden = true
    title.hidden = false
  }
  $('#options').onclick = () => {
    audio.unlock()
    openMenu(true)
  }
  $('#resume').onclick = closeMenu
  $('#restart').onclick = () => {
    menu.hidden = true
    game.setPaused(false)
    void game.retry()
  }
  $('#quit').onclick = () => {
    game.setPaused(false)
    void showTitle()
  }
  $('#ending button').onclick = () => void showTitle()

  $<HTMLInputElement>('#volume').oninput = (e) => {
    settings.volume = Number((e.target as HTMLInputElement).value)
    audio.setVolume(settings.volume)
    storeSettings(settings)
  }
  $<HTMLInputElement>('#music').oninput = (e) => {
    settings.music = Number((e.target as HTMLInputElement).value)
    audio.setMusic(settings.music)
    storeSettings(settings)
  }
  $<HTMLInputElement>('#sense').oninput = (e) => {
    settings.sensitivity = Number((e.target as HTMLInputElement).value)
    storeSettings(settings)
  }
  const applyGraphics = (wanted: typeof settings.graphics) => {
    settings.graphics = wanted
    graphics.value = wanted
    view.setTier(tier())
    useDetail(detail())
    storeSettings(settings)
  }

  const applyFrames = (wanted: typeof settings.frames) => {
    settings.frames = wanted
    frames.value = wanted
    pace.ask()
    storeSettings(settings)
  }

  const change = async (select: HTMLSelectElement, before: string, warn: (rate: Rate) => string | null, apply: () => void) => {
    const wanted = select.value
    probing = true
    graphics.disabled = frames.disabled = true
    const rate = await refreshRate()
    probing = false
    graphics.disabled = frames.disabled = false
    const label = (v: string) => select.querySelector(`[value="${v}"]`)!.textContent
    const warning = warn(rate)
    const buttons = rateBox.querySelector('div')!
    rateBox.querySelector('p')!.textContent = warning ?? `Screen running at ${rate.now} Hz.`
    rateBox.classList.toggle('plain', !warning)
    buttons.hidden = !warning
    rateBox.hidden = false
    if (!warning) return apply()
    select.value = before
    $('#rate-yes').textContent = `Use ${label(wanted)}`
    $('#rate-no').textContent = `Keep ${label(before)}`
    $('#rate-yes').onclick = () => {
      apply()
      rateBox.hidden = true
    }
    $('#rate-no').onclick = () => {
      rateBox.hidden = true
    }
    rateBox.scrollIntoView({ block: 'nearest' })
  }

  graphics.onchange = () => {
    const wanted = graphics.value as typeof settings.graphics
    void change(graphics, settings.graphics, (rate) => rateWarning(wanted === 'auto' ? automatic() : wanted, rate, input.touch, settings.frames === 'max'), () => applyGraphics(wanted))
  }
  frames.onchange = () => {
    const wanted = frames.value as typeof settings.frames
    void change(frames, settings.frames, (rate) => rateWarning(tier(), rate, input.touch, wanted === 'max'), () => applyFrames(wanted))
  }
  $<HTMLSelectElement>('#difficulty').onchange = (e) => {
    settings.difficulty = (e.target as HTMLSelectElement).value as typeof settings.difficulty
    storeSettings(settings)
  }
  $<HTMLInputElement>('#flashes').onchange = (e) => {
    settings.calmFlashes = (e.target as HTMLInputElement).checked
    if (game.weather) game.weather.calmFlashes = settings.calmFlashes
    storeSettings(settings)
  }

  input.onPause = () => {
    if (!menu.hidden) closeMenu()
    else if (game.mode === 'play' && !game.modal && game.player.alive) openMenu(false)
  }
  input.onLost = () => {
    if (menu.hidden && game.mode === 'play' && !game.modal && game.player.alive) openMenu(false)
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      input.onLost()
      audio.suspend()
    } else if (game.mode !== 'title' || audio.mood !== 'off') audio.unlock()
  })
  document.addEventListener('gesturestart', (e) => e.preventDefault())

  if (DEV) Object.assign(window, { game, pace })
  bar.style.transform = 'scaleX(1)'
  await frame()
  await showTitle()

  let last = performance.now()
  const loop = (now: number) => {
    requestAnimationFrame(loop)
    if (probing || (game.paused && !view.stale)) {
      last = now
      return
    }
    if (!pace.due(now, game.mode !== 'play' || game.modal)) return
    const ms = now - last
    last = now
    if (DEV && (window as unknown as { hold?: boolean }).hold) return
    game.step(ms / 1000)
    view.render(ms / 1000)
    if (settings.graphics === 'auto' && game.mode === 'play' && !game.modal && ms < 400) {
      view.gauge(pace.limit)
      const lower = view.measure(ms, pace.limit)
      if (lower) view.setTier(lower)
    }
  }
  requestAnimationFrame(loop)
}

void start()
