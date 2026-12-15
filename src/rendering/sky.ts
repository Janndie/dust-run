// Painted distant landscape, generated once. Only layer offsets change while driving.
export function random(seed: number) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
}
function layer(w: number, h: number) {
  const el = document.createElement('canvas')
  el.width = w
  el.height = h
  return el.getContext('2d')!
}
function atmosphere() {
  const c = layer(1600, 900),
    r = random(51)
  const noise = Float32Array.from({ length: 65536 }, () => r())
  function sample(x: number, y: number) {
    const ix = Math.floor(x),
      iy = Math.floor(y),
      a = x - ix,
      b = y - iy
    const f = (i: number, j: number) => noise[(i & 255) + (j & 255) * 256]
    const u = a * a * (3 - 2 * a),
      v = b * b * (3 - 2 * b)
    return (
      (1 - v) * ((1 - u) * f(ix, iy) + u * f(ix + 1, iy)) +
      v * ((1 - u) * f(ix, iy + 1) + u * f(ix + 1, iy + 1))
    )
  }
  const data = c.createImageData(1600, 900)
  const colors = [
    [64, 75, 86],
    [146, 100, 91],
    [227, 124, 74],
    [255, 181, 91],
    [255, 216, 143],
    [240, 161, 93],
    [211, 121, 72],
  ]
  for (let y = 0; y < 900; y++) {
    const k = Math.min(5.99, y / 108),
      j = Math.floor(k)
    for (let x = 0; x < 1600; x++) {
      const d = Math.hypot(x - 1160, y - 307)
      const glow = Math.exp(-d / 230),
        haze = Math.exp(-d / 68)
      let n = 0
      const sy = y + x * 0.067 + 22 * sample(x / 250, y / 220)
      for (let o = 1; o < 100; o *= 2) n += (sample((x * o) / 335, (sy * o) / 62) - 0.5) / Math.pow(o, 0.78)
      const cloud = Math.min(1, Math.max(0, (n + 0.04) * 2.8)) * Math.max(0, 1 - y / 480)
      const grain = (r() - 0.5) * 6
      for (let i = 0; i < 3; i++) {
        let value = colors[j][i] + (colors[j + 1][i] - colors[j][i]) * (k - j)
        value += glow * [115, 80, 24][i] + haze * [95, 64, 34][i] + grain
        value +=
          cloud * ([77, 57, 66][i] - value) * 0.66 + Math.max(0, 0.12 - Math.abs(n + 0.015)) * cloud * 350
        if (d < 76) value = [255, 252, 205][i] - cloud * 37 + grain
        data.data[(y * 1600 + x) * 4 + i] = value
      }
      data.data[(y * 1600 + x) * 4 + 3] = 255
    }
  }
  c.putImageData(data, 0, 0)
  return c.canvas
}
function mesas(index: number) {
  const c = layer(3200, 900),
    r = random(46 + index)
  const base = 458 + index * 58
  const color = ['#d6855c', '#ae5940', '#733e37'][index]
  const grad = c.createLinearGradient(0, base - 145, 0, base + 75)
  grad.addColorStop(0, color)
  grad.addColorStop(1, ['#ffc17c', '#e78d56', '#bd6443'][index])
  c.fillStyle = grad
  c.beginPath()
  c.moveTo(0, 900)
  for (let x = 0; x <= 3200; x += 4)
    c.lineTo(x, base - 14 * Math.sin(x / 67) - 23 * Math.cos(x / 144) - 8 * r())
  c.lineTo(3200, 900)
  c.fill()
  let x = -75
  while (x < 3200) {
    const w = 80 + r() * 360,
      h = (48 + r() * 126) * (index === 2 ? 0.74 : 1)
    const top = base - h
    const ledge = 0.28 + r() * 0.22
    c.save()
    c.beginPath()
    c.moveTo(x - 25, base + 34)
    const path = [
      [0, 1],
      [0.18, 0.74],
      [0.21, 0.6],
      [0.25, 0.56],
      [0.27, 0.26],
      [0.31, 0.22],
      [0.33, 0.04],
      [ledge + 0.14, 0],
      [ledge + 0.16, 0.21],
      [ledge + 0.21, 0.24],
      [ledge + 0.24, 0.56],
      [0.79, 0.67],
      [1, 1.2],
    ]
    for (let k = 1; k < path.length; k++) {
      const [a, b] = path[k - 1],
        [u, v] = path[k]
      for (let t = 0; t < 1; t += 0.08)
        c.lineTo(x + w * (a + (u - a) * t) + r() * 4, top + h * (b + (v - b) * t) + r() * 6)
    }
    c.lineTo(x + w, base + 60)
    c.lineTo(x, base + 60)
    c.closePath()
    c.clip()
    c.fillStyle = grad
    c.fillRect(x - 30, top - 5, w + 60, h + 80)
    for (let i = 0; i < 55; i++) {
      const xx = x + r() * w
      c.fillStyle = r() > 0.46 ? 'rgba(83,38,44,.10)' : 'rgba(255,187,100,.13)'
      c.beginPath()
      c.moveTo(xx, top)
      c.lineTo(xx + w * r() * 0.11, top)
      c.lineTo(xx + w * r() * 0.05, top + h * (0.28 + r() * 0.65))
      c.fill()
    }
    c.restore()
    x += w * (0.9 + r() * 1.6)
  }
  return c.canvas
}
export class Sky {
  private sky = atmosphere()
  private layers = [0, 1, 2].map(mesas)
  private c = (document.querySelector('#sky') as HTMLCanvasElement).getContext('2d')!
  private last = ''
  draw(x: number, offset: number, aspect: number) {
    const key = [Math.round(x * 6), Math.round(offset * 800), aspect].join()
    if (key === this.last) return
    this.last = key
    const c = this.c,
      w = Math.min(innerWidth, 1920, Math.round(900 * aspect)),
      h = Math.round(w / aspect)
    if (c.canvas.width !== w || c.canvas.height !== h) {
      c.canvas.width = w
      c.canvas.height = h
    }
    const scale = Math.max(h / 900, w / 1600),
      left = (w - 1600 * scale) * 0.72
    c.drawImage(this.sky, left, (h - 900 * scale) * 0.35, 1600 * scale, 900 * scale)
    this.layers.forEach((l, i) => {
      const a = left - ((x * [0.65, 2.1, 5][i] + 3200) % 3200) * scale
      const y = (offset * (0.2 + i * 0.16) - 0.065) * h
      c.drawImage(l, a, y, 3200 * scale, h)
      c.drawImage(l, a + 3200 * scale, y, 3200 * scale, h)
    })
  }
}
