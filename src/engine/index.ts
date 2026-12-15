import { Drive } from '../physics'
import { ids, type Mod } from '../vehicle/equipment'
import { purchase, settle, changeModule } from '../progression'
import { save, load } from '../storage'
import { UI, type Screen, type Result } from '../ui'
import { View } from '../rendering'
import { AudioBus } from '../audio'

export class Game {
  private tab: Mod|'engine'|'ram' = 'engine'
  private preview = false
  private progress = load()
  private ui = new UI()
  private audio = new AudioBus()
  private drive = new Drive(this.progress.level, this.progress.equipped)
  private screen: Screen = 'menu'
  private result?: Result
  private keys = new Set<string>()
  private fingers = new Map<number, string>()
  private distance = 0
  private accumulator = 0
  private last = 0
  private lastHit = 0
  private frameId = 0
  private stopped = false
  private braking = false
  private airborne = 0
  stop() {
    this.stopped = true
    cancelAnimationFrame(this.frameId)
    this.clear()
    this.audio.enable(false)
  }
  constructor(private view: View) {
    this.show('menu')
    this.input()
    this.frameId = requestAnimationFrame(this.frame)
  }
  private persist() {
    if (!save(this.progress)) document.body.classList.add('unsaved')
  }
  private clear() {
    this.keys.clear()
    this.fingers.clear()
    document.querySelectorAll('.held').forEach((e) => e.classList.remove('held'))
  }
  private show(screen: Screen) {
    this.clear()
    this.screen = screen
    if (screen === 'menu' || screen === 'garage') {
      const kit = {...this.progress.equipped}
      if (screen === 'garage' && this.preview && this.tab !== 'engine' && this.tab !== 'ram') kit[this.tab] = true
      this.drive = new Drive(this.progress.level, kit)
    }
    this.ui.show(screen, this.progress, this.result, this.tab)
    if (screen === 'race') this.ui.hud(this.drive, this.distance)
    else this.audio.engine(0, false, false)
  }
  private action(name: string) {
    if (name === 'sound') {
      this.progress.sound = !this.progress.sound
      this.persist()
    }
    this.audio.enable(this.progress.sound)
    if (this.screen === 'garage' && name.startsWith('tab-')) {
      const tab = name.slice(4) as typeof this.tab
      if (tab !== 'engine' && tab !== 'ram' && !ids.includes(tab)) return
      this.tab = tab
      this.preview = true
      this.show('garage')
      return
    }
    switch (name) {
      case 'module':
        if (this.screen === 'garage' && this.tab !== 'engine' && this.tab !== 'ram') {
          const id = this.tab
          if (changeModule(this.progress,id)) {
            this.preview = false
            this.persist()
            this.audio.note(390,900)
            this.show('garage')
          }
        }
        break
      case 'sound':
        this.ui.show(this.screen, this.progress, this.result, this.tab)
        break
      case 'start':
        this.drive = new Drive(this.progress.level, this.progress.equipped)
        this.distance = this.accumulator = this.airborne = 0
        this.braking = false
        // Discard the menu frame timestamp so the first race frame always starts
        // with a clean fixed-step interval.
        this.last = 0
        this.show('race')
        this.audio.note(125, 360)
        break
      case 'buy':
        if (purchase(this.progress)) {
          this.audio.note(400, 1050)
          this.persist()
          this.show('garage')
        }
        break
      case 'resume':
        this.last = 0
        this.show('race')
        break
      case 'menu':
      case 'garage':
        this.preview = false
        this.tab = 'engine'
        this.show(name)
        break
      case 'settings':
      case 'pause':
        this.show(name)
        break
    }
  }
  private input() {
    const root = this.ui.root
    root.addEventListener('click', (e) => {
      const action = (e.target as Element).closest<HTMLElement>('[data-action]')?.dataset.action
      if (!action) return
      const restore = e.detail === 0 && this.screen === 'garage'
      this.action(action)
      if (restore && this.screen === 'garage')
        root.querySelector<HTMLElement>('[data-action="' + action + '"]')?.focus({preventScroll:true})
    })
    root.addEventListener('pointerdown', (e) => {
      const el = (e.target as Element).closest<HTMLElement>('[data-pedal]')
      if (!el) return
      e.preventDefault()
      el.setPointerCapture(e.pointerId)
      this.fingers.set(e.pointerId, el.dataset.pedal!)
      el.classList.add('held')
    })
    const release = (e: PointerEvent) => {
      const pedal = this.fingers.get(e.pointerId)
      this.fingers.delete(e.pointerId)
      if (pedal && ![...this.fingers.values()].includes(pedal))
        root.querySelector('[data-pedal=' + pedal + ']')?.classList.remove('held')
    }
    for (const event of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
      root.addEventListener(event, release)
    window.addEventListener('keydown', (e) => {
      if (this.stopped) return
      if (e.code === 'F3') {
        e.preventDefault()
        if (!e.repeat) this.view.debug.toggle()
        return
      }
      if (e.code === 'Escape' && !e.repeat) {
        if (this.screen === 'race') this.action('pause')
        else if (this.screen === 'pause') this.action('resume')
        else this.action('menu')
      }
      if (
        this.screen === 'race' &&
        [
          'ArrowRight',
          'ArrowLeft',
          'KeyA',
          'KeyD',
          'KeyW',
          'KeyS',
          'ArrowUp',
          'ArrowDown',
          'ShiftLeft',
          'ShiftRight',
          'KeyX',
        ].includes(e.code)
      ) {
        e.preventDefault()
        this.keys.add(e.code)
      }
    })
    window.addEventListener('keyup', (e) => this.keys.delete(e.code))
    const pause = () => {
      if (this.stopped) return
      this.clear()
      if (this.screen === 'race') this.show('pause')
      this.last = 0
    }
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) pause()
    })
    window.addEventListener('blur', pause)
  }
  private frame = (now: number) => {
    const dt = this.last ? Math.min(0.16, (now - this.last) / 1000) : 1 / 60
    this.last = now
    const d = this.drive
    let hit = 0
    if (this.screen === 'race') {
      const held = (name: string, ...keys: string[]) =>
        keys.some((k) => this.keys.has(k)) || [...this.fingers.values()].includes(name)
      const gas = held('gas', 'KeyW', 'ArrowUp')
      const brake = held('brake', 'KeyS', 'ArrowDown')
      const tilt = Number(held('up', 'KeyA', 'ArrowLeft')) - Number(held('down', 'KeyD', 'ArrowRight'))
      const boost = held('boost', 'KeyX', 'ShiftLeft', 'ShiftRight')
      this.accumulator += dt
      while (this.accumulator >= 1 / 60 && d.status === 'running') {
        const before = d.health,
          broken = d.encounters.broken
        d.step(gas, brake, tilt, boost)
        if (before > d.health || d.encounters.broken > broken)
          hit = Math.max(hit, Math.min(1, 0.32 + (before - d.health) * 0.13))
        this.accumulator -= 1 / 60
        if (d.wheels.every((w) => !w.grounded)) {
          this.airborne++
          if (this.airborne === 10) this.audio.note(150, 88, 0.28)
        } else {
          if (this.airborne > 11) hit = Math.max(hit, 0.5)
          this.airborne = 0
        }
        this.distance = Math.max(this.distance, d.x)
        if (d.impact > 0.16 && now - this.lastHit > 270) {
          hit = d.impact
          this.lastHit = now
        }
      }
      if (brake && !this.braking && d.speed > 3) this.audio.note(630, 170, 0.23)
      this.braking = brake
      this.audio.engine(
        d.speed,
        (gas || d.boosting) && !brake,
        d.fuel > 0 && d.health > 0,
        d.health,
        d.boosting,
      )
      if (hit) this.audio.note(92, 27, 0.17)
      if (d.status !== 'running') {
        this.result = settle(this.progress, this.distance, d.status === 'finish', {
          health: d.health,
          kills: d.encounters.kills,
          cans: d.encounters.cans,
          loot: d.encounters.loot,
        })
        this.persist()
        this.show('result')
        this.audio.note(375, d.status === 'finish' ? 1100 : 97, 0.63)
      } else this.ui.hud(d, this.distance)
    }
    const showroom = ['menu', 'garage', 'settings'].includes(this.screen)
    this.view.frame(d, showroom, now / 1000, dt, hit, Math.min(1, this.accumulator * 60))
    document.getElementById('boot')?.remove()
    this.frameId = requestAnimationFrame(this.frame)
  }
}
