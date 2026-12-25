import './style.css'
import { Audio } from './audio'
import { Game } from './game'
import { Input } from './input'
import { ENDINGS } from './levels'
import { bakeSteps } from './materials'
import { rateWarning, refreshRate } from './screen'
import { loadSave, loadSettings, storeSettings } from './save'
import { $, Hud } from './ui'
import { View, type Tier } from './view'

declare const DEV: boolean

const settings = loadSettings()
const touch = matchMedia('(pointer: coarse)').matches
const automatic = (): Tier => (touch ? 'medium' : 'high')
const tier = (): Tier => (settings.graphics === 'auto' ? automatic() : settings.graphics)

const frame = () => new Promise<void>((r) => requestAnimationFrame(() => r()))

async function start(): Promise<void> {
  const bar = $('#loading i')
  const steps = bakeSteps()
  for (let i = 0; i < steps.length; i++) {
    steps[i]()
    bar.style.transform = `scaleX(${((i + 1) / (steps.length + 2)).toFixed(3)})`
    await frame()
  }

  const view = new View($<HTMLCanvasElement>('#view'), tier())
  const input = new Input($('#stage'), $('#stick'), $('#pad'))
  const audio = new Audio()
  const hud = new Hud()
  const game = new Game(view, input, audio, hud, loadSave(), settings)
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

  const showTitle = () => {
    game.title()
    input.enabled = false
    menu.hidden = true
    $('#ending').hidden = true
    title.hidden = false
    $('#continue').hidden = !game.save.started
    $('#begin').textContent = game.save.started ? 'Start again' : 'Begin'
    $('#begin').classList.toggle('main', !game.save.started)
    const n = game.save.endings.length
    $('#found').textContent = n ? `${n} of 4 endings found` : ''
  }

  const openMenu = (title_: boolean) => {
    fromTitle = title_
    menu.querySelector('h2')!.textContent = title_ ? 'Settings' : 'Paused'
    $('#restart').hidden = $('#quit').hidden = title_
    $('#resume').textContent = title_ ? 'Done' : 'Resume'
    $<HTMLInputElement>('#volume').value = String(settings.volume)
    $<HTMLInputElement>('#music').value = String(settings.music)
    $<HTMLInputElement>('#sense').value = String(settings.sensitivity)
    $<HTMLSelectElement>('#graphics').value = settings.graphics
    $<HTMLInputElement>('#gentle').checked = settings.gentle
    $<HTMLInputElement>('#flashes').checked = settings.calmFlashes
    rateBox.hidden = true
    menu.hidden = false
    if (!title_) game.setPaused(true)
    $('#resume').focus({ focusVisible: false } as FocusOptions)
  }

  const closeMenu = () => {
    menu.hidden = true
    if (!fromTitle) game.setPaused(false)
  }

  const ended = (id: string) => {
    const e = ENDINGS[id]
    const box = $('#ending')
    box.querySelector('h2')!.textContent = e.title
    box.querySelector('.text')!.replaceChildren(
      ...e.text.map((t) => {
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

  const go = (fresh: boolean) => {
    audio.unlock()
    title.hidden = true
    game.begin(fresh, ended)
    input.enabled = true
    input.capture()
  }

  $('#begin').onclick = () => go(true)
  $('#continue').onclick = () => go(false)
  $('#options').onclick = () => {
    audio.unlock()
    openMenu(true)
  }
  $('#resume').onclick = closeMenu
  $('#restart').onclick = () => {
    menu.hidden = true
    game.setPaused(false)
    game.retry()
    input.enabled = true
  }
  $('#quit').onclick = () => {
    game.setPaused(false)
    showTitle()
  }
  $('#ending button').onclick = showTitle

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
    storeSettings(settings)
  }

  const changeGraphics = async (wanted: typeof settings.graphics) => {
    probing = true
    graphics.disabled = true
    const rate = await refreshRate()
    probing = false
    graphics.disabled = false
    const label = (v: string) => graphics.querySelector(`[value=${v}]`)!.textContent
    const warning = rateWarning(wanted === 'auto' ? automatic() : wanted, rate, input.touch)
    const buttons = rateBox.querySelector('div')!
    rateBox.querySelector('p')!.textContent = warning ?? `Screen running at ${rate.now} Hz.`
    rateBox.classList.toggle('plain', !warning)
    buttons.hidden = !warning
    rateBox.hidden = false
    if (!warning) return applyGraphics(wanted)
    const before = settings.graphics
    graphics.value = before
    $('#rate-yes').textContent = `Use ${label(wanted)}`
    $('#rate-no').textContent = `Keep ${label(before)}`
    $('#rate-yes').onclick = () => {
      applyGraphics(wanted)
      rateBox.hidden = true
    }
    $('#rate-no').onclick = () => {
      rateBox.hidden = true
    }
    rateBox.scrollIntoView({ block: 'nearest' })
  }

  $<HTMLSelectElement>('#graphics').onchange = (e) => {
    const wanted = (e.target as HTMLSelectElement).value as typeof settings.graphics
    void changeGraphics(wanted)
  }
  $<HTMLInputElement>('#gentle').onchange = (e) => {
    settings.gentle = (e.target as HTMLInputElement).checked
    storeSettings(settings)
  }
  $<HTMLInputElement>('#flashes').onchange = (e) => {
    settings.calmFlashes = (e.target as HTMLInputElement).checked
    game.weather.calmFlashes = settings.calmFlashes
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

  showTitle()
  if (DEV) Object.assign(window, { game })
  bar.style.transform = 'scaleX(1)'
  await frame()
  $('#loading').classList.add('gone')

  let last = performance.now()
  const loop = (now: number) => {
    requestAnimationFrame(loop)
    const ms = now - last
    last = now
    if (probing) return
    if (DEV && (window as unknown as { hold?: boolean }).hold) return
    game.step(ms / 1000)
    view.render(ms / 1000)
    if (settings.graphics === 'auto' && ms < 400) {
      const lower = view.measure(ms)
      if (lower) view.setTier(lower)
    }
  }
  requestAnimationFrame(loop)
}

void start()
