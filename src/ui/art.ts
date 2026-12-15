const paths = {
  shield: 'M12 2 3 6v5q0 7 9 11 9-4 9-11V6z M8 12h8m-4-4v8',
  skull: 'M5 16Q2 14 3 9 4 2 12 2t9 7q1 5-2 7l-2 1v4H7v-4z M8 10l2 2m6-2-2 2m-4 6v3m4-3v3',
  up: 'M18 18a8 8 0 1 0-13-8m-3-4 3 5 5-4 M8 17l9-5',
  down: 'M6 18a8 8 0 1 1 13-8m3-4-3 5-5-4 M16 17l-9-5',
  start: 'M4 4l7 8-7 8M13 4l7 8-7 8',
  garage: 'M2 21V8l10-5 10 5v13M6 21V11h12v10M7 15h10M7 19h10',
  settings:
    'M10 2h4l.75 2.7 2.25.95 2.45-1.25 2.15 3.5-1.95 2v4.2l1.95 2-2.15 3.5L17 18.35l-2.25.95L14 22h-4l-.75-2.7L7 18.35 4.55 19.6l-2.15-3.5 1.95-2V9.9l-1.95-2 2.15-3.5L7 5.65l2.25-.95z M15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0',
  sound: 'M3 9h4l5-5v16l-5-5H3z M16 8q4 4 0 8 M19 5q7 7 0 14',
  mute: 'M3 9h4l5-5v16l-5-5H3z M16 9l6 6m0-6-6 6',
  back: 'M21 12H3m8-8-8 8 8 8',
  pause: 'M7 4v16m10-16v16',
  cash: 'M12 2l9 5v10l-9 5-9-5V7z M16 8h-6l-2 4 2 4h6',
  gas: 'M3 21V4h10v17M2 21h13M4 11h8m1 2h2q2 0 2 2v2a2 2 0 0 0 4 0V9l-4-5m4 6h-3V6',
  flag: 'M4 22V3m1 1q4-2 8 0t8 0v10q-4 2-8 0t-8 0',
  bolt: 'M13 2 4 14h7l-1 8 10-13h-8z',
  retry: 'M4 10a8 8 0 1 1 1 7M4 4v6h6',
}
export type Icon = keyof typeof paths
export const icon = (name: Icon) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[name]}"/></svg>`
export function button(action: string, label: string, i: Icon, primary = false) {
  return `<button data-action="${action}" class="action ${primary ? 'primary' : ''}">${icon(i)}<span>${label}</span></button>`
}
export const route = `<div class="route"><svg viewBox="0 0 65 38" aria-hidden="true"><path d="M2 33 22 8l10 13L44 3l19 30H2Zm15-19 6 3 3-3M35 17l7-3 5 3 3-4M27 29l5-8"/></svg><div><b>DRY MERIDIAN</b><small>СУХОЙ МЕРИДИАН <i>/</i> 500 М</small></div></div>`
export function distress() {
  const el = document.createElement('canvas')
  el.width = 1150
  el.height = 260
  const g = el.getContext('2d')!
  g.fillRect(0, 0, 1150, 260)
  g.globalCompositeOperation = 'destination-out'
  for (let n = 0; n < 5300; n++) {
    g.globalAlpha = Math.random() * 0.86
    g.fillRect(Math.random() * 1150, Math.random() * 260, 0.8 + Math.random() ** 5 * 10, Math.random() * 3)
  }
  document.documentElement.style.setProperty('--wear', 'url(' + el.toDataURL() + ')')
}
