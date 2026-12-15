import { icon, button, route, distress } from './art'
import { specs, type Drive } from '../physics'
import { prices, type Progress, type settle } from '../progression'
import { LENGTH, sectorAt } from '../track'
import { modules, ram, type Mod } from '../vehicle/equipment'
export type Screen = 'menu' | 'garage' | 'settings' | 'race' | 'pause' | 'result'
export type Result = ReturnType<typeof settle>
const start = button('start', 'Начать заезд', 'start', true)
const garage = button('garage', 'Гараж', 'garage')
const home = button('menu', 'Главное меню', 'back')
const back = '<button data-action="menu" class="back">' + icon('back') + 'В меню</button>'
const money = (n: number) => `<strong>${icon('cash')}${n.toLocaleString('ru-RU')}</strong>`
const row = (a: string, b: string | number) => `<div class="row"><span>${a}</span><b>${b}</b></div>`
const sound = (p: Progress) =>
  `<button class="square" aria-label="${p.sound ? 'Выключить' : 'Включить'} звук" data-action="sound">${icon(p.sound ? 'sound' : 'mute')}</button>`
type GarageTab = Mod | 'engine' | 'ram'
const glyph = (path: string) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`
const tabs: [GarageTab, string, string][] = [
  ['engine', 'Мотор', icon('bolt')],
  ['ram', 'RAM', glyph('M3 5h10l8 13H3l6-6z M12 11l2 3')],
  ['armor', 'Броня', icon('shield')],
  ['turret', 'Турель', glyph('M12 2v5m0 10v5M2 12h5m10 0h5M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M12 12h.1')],
  ['wheels', 'Колёса', glyph('M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M18 12a6 6 0 1 1-12 0 6 6 0 1 1 12 0M12 9v3l3 2m-3-2-3 2')],
]
function shop(p: Progress, tab: GarageTab) {
  const strip = tabs.map(([id, label, symbol]) =>
    `<button data-action="tab-${id}" aria-pressed="${tab === id}">${symbol}${label}</button>`
  ).join('')
  return `${back}<section class="panel shop"><h2>Гараж</h2>
    <div class="parts" role="group" aria-label="Оборудование">${strip}</div>
    ${partDetails(p, tab)}${start}</section>`
}
function partDetails(p: Progress, tab: GarageTab) {
  if (tab === 'ram') {
    return `<h3>${ram.name}<em>Штатный</em></h3>
      ${row('Урон при ударе тараном', '−' + Math.round(100 * (1 - ram.damageFactor)) + '%')}
      ${row('Масса', '+' + ram.mass + ' кг')}
      ${row('Макс. скорость', '−' + Math.round(100 * (1 - ram.speedFactor)) + '%')}
      <button class="action buy" disabled>Установлен</button><small>Входит в базовую комплектацию</small>`
  }
  const engine = tab === 'engine'
  const installed = !engine && p.equipped[tab]
  const owned = !engine && p.owned[tab]
  const cost = engine ? prices[p.level] : owned ? 0 : modules[tab].price
  const current = specs(p.level, p.equipped)
  const next = engine
    ? specs(Math.min(p.level + 1, 4), p.equipped)
    : specs(p.level, { ...p.equipped, [tab]: !installed })
  function stat(name: string, key: keyof typeof current, unit: string, lowerBetter = false) {
    const format = (v: number) => unit === '%' ? Math.round(v * 100) : v
    const a = format(current[key]), b = format(next[key])
    const change = a === b ? '' : ` <em class="${(b < a) === lowerBetter ? 'gain' : 'loss'}">→ ${b}</em>`
    return row(name, a + change + ' ' + unit)
  }
  const benefit = engine ? stat('Крутящий момент', 'torque', 'Н·м')
    : tab === 'armor' ? stat('Получаемый урон', 'damageFactor', '%', true)
    : tab === 'wheels' ? stat('Сцепление', 'grip', '%')
    : row('Автоимпульс по зомби', installed ? 'Вкл → Выкл' : 'Выкл → Вкл')
  const status = engine ? `Ур. ${p.level} / 4` : installed ? 'На машине' : owned ? 'В наличии' : 'В продаже'
  const label = engine ? cost ? 'Улучшить' : 'Максимальный уровень'
    : installed ? 'Снять' : owned ? 'Установить' : 'Купить'
  const hint = cost > p.money ? 'Не хватает ' + (cost - p.money) + ' кр.'
    : engine ? cost ? 'Доступно улучшение' : 'Двигатель полностью улучшен'
    : installed ? 'После снятия модуль останется в гараже'
    : owned ? 'Масса модуля +' + modules[tab].mass + ' кг' : 'После покупки установите модуль'
  return `<h3>${engine ? 'Двигатель' : modules[tab].name}<em>${status}</em></h3>
    ${benefit}${stat('Разгон', 'acceleration', 'м/с²')}
    ${engine ? stat('Макс. скорость', 'speed', 'км/ч') : stat('Масса машины', 'mass', 'кг', true)}
    <button data-action="${engine ? 'buy' : 'module'}" class="action buy" ${(engine && !cost) || cost > p.money ? 'disabled' : ''}>${label}${cost ? money(cost) : ''}</button>
    <small>${hint}</small>`
}
function results(p: Progress, result: Result) {
  const { finish, distance, reward, gates, health, kills, loot, cans } = result
  return `<section class="panel results"><small>DRY MERIDIAN &nbsp; // &nbsp; ЗАЕЗД ${p.runs}</small>
    <h2 class="${health <= 0 ? 'wrecked' : ''}">${finish ? 'Финиш!' : health <= 0 ? 'Автомобиль уничтожен' : 'Бак пуст'}</h2>
    ${row('Дистанция', distance + ' / 500 м')}${row('Рекорд', p.best + ' м')}
    ${row('Прочность', Math.ceil(health) + '%')}${row('Сбито зомби', kills + ' × 8')}${row('Припасы и тайники', '+' + loot)}${row('Точки / канистры', gates + ' / ' + cans)}
    <div class="reward">Награда ${money(reward)}</div>
    <small>25 + ${distance} м + ${gates * 35} за точки + ${kills * 8 + loot} бонус${finish ? ' + 250 за финиш' : ''}</small>
    ${button('garage', 'Гараж', 'garage', true)}${button('start', 'Ещё заезд', 'retry')}${home}</section>`
}
const hud = `<div class="telemetry">
    <div class="velocity"><b id="speed">0</b> КМ/Ч</div>
    <div class="vitals">
      <div class="fuel" title="Топливо">${icon('gas')}<div class="meter"><div id="tank"></div></div><span id="litres"></span></div>
      <div class="fuel health" title="Прочность">${icon('shield')}<div class="meter"><div id="armor"></div></div><span id="hp"></span></div>
      <div class="fuel boost" title="Boost">${icon('bolt')}<div class="meter"><div id="nitro"></div></div><span id="charge"></span></div>
    </div>
  </div>
  <div class="distance"><small id="zone"></small><div><b id="meters"></b> / 500 М</div><div class="meter"><div id="progress"></div></div></div>
  <div class="score">${icon('skull')}<span id="kills">0</span></div>
  <div id="notice"></div><div id="warning"></div>
  <div class="controls">
    <button data-pedal="up" aria-label="Нос вверх">${icon('up')}</button>
    <button data-pedal="down" aria-label="Нос вниз">${icon('down')}</button>
    <button data-pedal="boost">${icon('bolt')}Boost</button>
    <button data-pedal="brake">Тормоз</button><button data-pedal="gas">Газ</button>
  </div>
  <div id="hint"><kbd>W</kbd> Газ &nbsp; <kbd>S</kbd> Тормоз &nbsp; <kbd>A</kbd> <kbd>D</kbd> Наклон &nbsp; <kbd>X</kbd> Boost</div>`
export class UI {
  root = document.querySelector<HTMLElement>('#ui')!
  private lastKills = 0
  private lastLoot = 0
  private lastCans = 0
  private until = 0
  constructor() {
    distress()
  }
  show(screen: Screen, p: Progress, result?: Result, tab: GarageTab = 'engine') {
    document.body.dataset.screen = screen
    const top = `<header>${money(p.money)}${screen === 'race' ? `<button class="square" data-action="pause" aria-label="Пауза">${icon('pause')}</button>` : sound(p)}</header>`
    let html = ''
    switch (screen) {
      case 'menu':
        html = `<main><div class="brand"><h1>DUST<span>//</span>RUN</h1><div>THE LAST MILE</div></div><nav>${start}${garage}${button('settings', 'Настройки', 'settings')}</nav></main>${route}`
        break
      case 'settings':
        html =
          back +
          `<section class="panel"><h2>Настройки</h2>
        ${button('sound', 'Звук ' + (p.sound ? 'вкл' : 'выкл'), p.sound ? 'sound' : 'mute')}
        <h3>Управление</h3>${row('Газ / тормоз', 'W / S или ↑ / ↓')}${row('Нос вверх / вниз', 'A / D или ← / →')}${row('Boost', 'X / Shift')}${row('Пауза / коллайдеры', 'Esc / F3')}
        <h3>Статистика</h3>${row('Заезды / финиши', p.runs + ' / ' + p.wins)}${row('Рекорд', p.best + ' м')}${row('Пробег', p.total + ' м')}</section>`
        break
      case 'garage':
        html = shop(p, tab)
        break
      case 'race':
        this.lastKills = this.lastCans = this.lastLoot = this.until = 0
        html = hud
        break
      case 'pause':
        html = `<section class="panel"><h2>Пауза</h2>${button('resume', 'Продолжить', 'start', true)}${button('start', 'Заново', 'retry')}${home}</section>`
        break
      case 'result':
        html = results(p, result!)
        break
    }
    this.root.innerHTML = top + html
  }
  hud(d: Drive, distance: number) {
    const fuel = Math.ceil(d.fuel * 100)
    const hp = Math.ceil(d.health),
      boost = Math.ceil(d.boost * 100)
    const { kills, cans, loot, broken, barrels } = d.encounters
    const el = (id: string) => document.getElementById(id)!
    const live = this.root.dataset
    live.airborne = String(d.wheels.every((w) => !w.grounded))
    live.broken = String(broken)
    live.barrels = String(barrels)
    live.boosting = String(d.boosting)
    live.critical = String(d.health < 30)
    el('armor').style.width = hp + '%'
    el('hp').textContent = hp + '%'
    el('nitro').style.width = boost + '%'
    el('charge').textContent = boost + '%'
    el('kills').textContent = String(kills)
    el('zone').textContent = sectorAt(d.x).name
    const now = performance.now()
    const notice = el('notice')
    if (cans > this.lastCans || loot > this.lastLoot || kills > this.lastKills) {
      notice.textContent =
        cans > this.lastCans
          ? 'Канистра  +6%'
          : loot > this.lastLoot
            ? 'Припасы  +' + (loot - this.lastLoot)
            : 'Зомби  +' + 8 * (kills - this.lastKills)
      this.until = now + 850
    } else if (now > this.until) notice.textContent = ''
    this.lastKills = kills
    this.lastLoot = loot
    this.lastCans = cans
    document.getElementById('speed')!.textContent = String(Math.round(Math.abs(d.speed) * 3.6))
    document.getElementById('meters')!.textContent = String(Math.floor(distance))
    document.getElementById('litres')!.textContent = fuel + '%'
    document.getElementById('tank')!.style.width = fuel + '%'
    document.getElementById('progress')!.style.width = (distance / LENGTH) * 100 + '%'
    document.getElementById('warning')!.textContent = [
      d.health < 30 ? 'Двигатель повреждён' : '',
      fuel === 0 ? 'Бак пуст' : fuel <= 15 ? 'Мало топлива' : '',
    ]
      .filter(Boolean)
      .join('  •  ')
    this.root.classList.toggle('low', fuel <= 15)
    document.getElementById('hint')!.hidden = distance > 12
  }
}
