import * as T from 'three'
import type { Drive } from '../physics'
import { RADIUS } from '../physics/dimensions'
import { height } from '../track'
function sprite() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const g = canvas.getContext('2d')!,
    grad = g.createRadialGradient(32, 32, 0, 32, 32, 32)
  grad.addColorStop(0, 'white')
  grad.addColorStop(0.5, '#ffffff88')
  grad.addColorStop(1, '#fff0')
  g.fillStyle = grad
  g.fillRect(0, 0, 64, 64)
  return new T.CanvasTexture(canvas)
}
export class Particles {
  private pool: T.Sprite[] = []
  private next = 0
  private tracks: T.Mesh[] = []
  private contact: T.Mesh<T.PlaneGeometry, T.MeshBasicMaterial>[] = []
  private trackIndex = 0
  private last = -100
  private previous?: Drive
  private smoke = 0
  constructor(scene: T.Scene, low: boolean) {
    const map = sprite()
    for (let n = 0; n < (low ? 42 : 98); n++) {
      const s = new T.Sprite(new T.SpriteMaterial({ map, transparent: true, depthWrite: false }))
      s.visible = false
      scene.add(s)
      this.pool.push(s)
    }
    for (let i = 0; i < 3; i++) {
      const shape = new T.PlaneGeometry(i === 2 ? 6.8 : 1.55, i === 2 ? 2.86 : 2.45)
      shape.rotateX(-Math.PI / 2)
      const shade = new T.Mesh(
        shape,
        new T.MeshBasicMaterial({ color: 0x160f15, map, transparent: true, depthWrite: false }),
      )
      scene.add(shade)
      this.contact.push(shade)
    }
    const plane = new T.PlaneGeometry(0.62, 0.24)
    plane.rotateX(-Math.PI / 2)
    const mat = new T.MeshBasicMaterial({
      color: 0x201820,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    })
    for (let i = 0; i < 64; i++) {
      const t = new T.Mesh(plane, mat)
      t.visible = false
      scene.add(t)
      this.tracks.push(t)
    }
  }
  private emit(x: number, y: number, z: number, type: number) {
    const s = this.pool[this.next++ % this.pool.length],
      r = Math.random
    s.position.set(x, y, z)
    s.visible = true
    s.userData = {
      type,
      life: 1,
      vx: type === 1 ? r() * 8 - 5 : -0.5 - r() * 2,
      vy: type === 1 ? 1 + r() * 4 : r() * 0.7 + 0.29,
    }
    s.material.color.setHex([0xf4ae69, 0xffb431, 0x413b3b, 0xffdb9a][type])
  }
  update(d: Drive, dt: number, showroom: boolean, hit: number) {
    const r = Math.random,
      wheel = d.wheels[0]
    if (this.previous !== d) {
      this.previous = d
      this.pool.forEach((s) => (s.visible = false))
      this.tracks.forEach((t) => (t.visible = false))
      this.last = -100
      this.smoke = 0
    }
    this.contact.forEach((s, i) => {
      const p = i === 2 ? d : d.wheels[i],
        h = height(p.x)
      s.position.set(p.x, h + 0.015, -0.39)
      s.rotation.z = Math.atan((height(p.x + 0.25) - height(p.x - 0.25)) * 2)
      s.material.opacity = Math.max(0, 0.92 - Math.max(0, p.y - h - (i === 2 ? 1 : RADIUS)) * 0.66)
    })
    if (Math.abs(this.last - d.x) > 35) this.tracks.forEach((t) => (t.visible = false))
    if (!showroom && wheel.grounded && Math.abs(d.speed) > 1) {
      const count = Math.max(1, Math.min(8, Math.round(dt * 55)))
      for (let n = 0; n < count; n++) {
        const x = wheel.x - 0.46 - (d.speed * dt * n) / count
        this.emit(x, height(x) + 0.21 + r() * 0.36, 1.13, 0)
      }
      if (Math.abs(this.last - wheel.x) > 0.49) {
        this.last = wheel.x
        for (const side of [-1, 1]) {
          const t = this.tracks[this.trackIndex++ % this.tracks.length]
          t.position.set(wheel.x, height(wheel.x) + 0.018, side * 0.75 - 0.18)
          t.visible = true
          t.rotation.z = Math.atan((height(wheel.x + 0.3) - height(wheel.x - 0.3)) / 0.6)
        }
      }
    }
    if (hit > 0.15)
      for (let i = 0; i < 9; i++)
        this.emit(d.x + 2.64 * Math.cos(d.angle), d.y - 0.22 + 2.64 * Math.sin(d.angle), 1.13, i % 2)
    if (hit > 0.4) this.smoke = 0.65
    this.smoke = Math.max(0, this.smoke - dt)
    if (!showroom && (d.health < 60 || this.smoke > 0) && r() < (d.health < 30 ? 1 : 0.5)) {
      this.emit(d.x + 1.5 * Math.cos(d.angle), d.y + 0.42 + 1.5 * Math.sin(d.angle), 1, 2)
      if (d.health < 30) this.emit(d.x + 1.73, d.y + 0.58, 1, 2)
    }
    if (!showroom && d.boosting)
      for (let k = 0; k < 4; k++)
        this.emit(d.x - 2.27 - r() * 0.62, d.y - 0.37 - 2 * Math.sin(d.angle), 0.7, 1)
    if (r() < 0.75) this.emit(d.x + 10 * r() - 4, d.y + r() * 5 - 1, 1.5 + r(), 3)
    for (const s of this.pool) {
      if (!s.visible) continue
      const u = s.userData
      u.life -= dt * [1.35, 2.6, 1, 0.46][u.type]
      if (u.life <= 0) {
        s.visible = false
        continue
      }
      s.position.x += u.vx * dt
      s.position.y += u.vy * dt
      if (u.type === 1) u.vy -= dt * 9
      s.material.opacity = u.life * [0.71, 1, 0.4, 0.82][u.type]
      s.scale.setScalar(u.type === 3 ? 0.032 : u.type === 1 ? 0.14 : 0.43 + (1 - u.life) * 1.95)
    }
  }
}
