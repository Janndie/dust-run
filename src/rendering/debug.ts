import Matter from 'matter-js'
import { Vector3, type OrthographicCamera } from 'three'
import type { Drive } from '../physics'
import { AXLES, AXLE_HEIGHT, SCALE } from '../physics/dimensions'
import { DEPTH } from './layers'

// Project actual Matter vertices through the active camera, including its pitch and shake.
export class DebugView {
  private canvas = document.createElement('canvas')
  private pen = this.canvas.getContext('2d')!
  private v = new Vector3()
  constructor() {
    this.canvas.id = 'colliders'
    this.canvas.hidden = true
    this.canvas.style.pointerEvents = 'none'
    document.body.appendChild(this.canvas)
  }
  toggle() {
    this.canvas.hidden = !this.canvas.hidden
  }
  draw(d: Drive, cam: OrthographicCamera, enabled: boolean) {
    if (this.canvas.hidden) return
    const c = this.pen
    if (this.canvas.width !== innerWidth || this.canvas.height !== innerHeight) {
      this.canvas.width = innerWidth
      this.canvas.height = innerHeight
    }
    c.clearRect(0, 0, innerWidth, innerHeight)
    if (!enabled) return
    const map = (p: Matter.Vector, z: number) => {
      const v = this.v.set(p.x / SCALE, -p.y / SCALE, z).project(cam)
      return [(1 + v.x) * innerWidth * 0.5, (1 - v.y) * innerHeight * 0.5] as const
    }
    const dot = (p: Matter.Vector, z: number, col: string) => {
      c.fillStyle = col
      c.beginPath()
      c.arc(...map(p, z), 3.6, 0, Math.PI * 2)
      c.fill()
    }
    c.lineWidth = 1.5
    for (const parent of Matter.Composite.allBodies(d.engine.world))
      for (const b of parent.parts.length > 1 ? parent.parts.slice(1) : [parent]) {
        if (b.bounds.max.x / SCALE < d.x - 19 || b.bounds.min.x / SCALE > d.x + 42) continue
        const wheel = d.tires.includes(b)
        const z = wheel || (b.isStatic && !b.isSensor) ? DEPTH.tire : 0
        c.strokeStyle = wheel
          ? '#00f7ff'
          : b.parent === d.chassis
            ? '#f9ff79'
            : b.isSensor
              ? '#91fe8f'
              : b.label === 'ground'
                ? '#fff8'
                : '#f795e5'
        c.beginPath()
        b.vertices.forEach((v, i) => (i ? c.lineTo(...map(v, z)) : c.moveTo(...map(v, z))))
        c.closePath()
        c.stroke()
      }
    d.tires.forEach((b, i) => {
      const local = { x: AXLES[i] * SCALE, y: AXLE_HEIGHT * SCALE }
      const anchor = Matter.Vector.add(d.chassis.position, Matter.Vector.rotate(local, d.chassis.angle))
      const top = Matter.Vector.add(anchor, Matter.Vector.rotate({ x: 0, y: -0.66 * SCALE }, d.chassis.angle))
      c.beginPath()
      c.moveTo(...map(top, DEPTH.tire))
      c.lineTo(...map(b.position, DEPTH.tire))
      c.strokeStyle = '#fff486'
      c.stroke()
      dot(anchor, DEPTH.tire, '#ffad31')
      dot(b.position, DEPTH.tire, 'cyan')
    })
    for (const pair of d.engine.pairs.list) {
      if (!pair.isActive || pair.isSensor) continue
      const { bodyA, bodyB, supports } = pair.collision
      if (Math.abs(bodyA.position.x / SCALE - d.x) > 35 && Math.abs(bodyB.position.x / SCALE - d.x) > 35)
        continue
      const count = (pair.collision as Matter.Collision & { supportCount: number }).supportCount
      const z = d.tires.includes(bodyA) || d.tires.includes(bodyB) ? DEPTH.tire : 0
      for (let i = 0; i < count; i++) if (supports[i]) dot(supports[i], z, '#65ff40')
    }
    c.strokeStyle = '#7affa0'
    for (const joint of Matter.Composite.allConstraints(d.engine.world)) {
      const a = Matter.Constraint.pointAWorld(joint),
        b = Matter.Constraint.pointBWorld(joint)
      c.beginPath()
      c.moveTo(...map(a, 0))
      c.lineTo(...map(b, 0))
      c.stroke()
      dot(a, 0, '#7affa0')
    }
    for (const v of d.encounters.impulses) {
      const [x, y] = map({ x: v.x * SCALE, y: -v.y * SCALE }, 0)
      const theta = Math.atan2(-v.dy, v.dx),
        length = Math.min(80, 10 + Math.hypot(v.dx, v.dy) * 4)
      c.save()
      c.translate(x, y)
      c.rotate(theta)
      c.strokeStyle = '#ff581c'
      c.lineWidth = 3
      c.beginPath()
      c.moveTo(0, 0)
      c.lineTo(length, 0)
      c.lineTo(length - 7, -5)
      c.moveTo(length, 0)
      c.lineTo(length - 7, 5)
      c.stroke()
      c.restore()
    }
    c.fillStyle = '#0d171cdd'
    c.fillRect(12, innerHeight * 0.33, 194, 52)
    c.font = 'bold 12px monospace'
    c.fillStyle = '#fff'
    c.fillText('F3  ·  MATTER  /  ' + d.x.toFixed(1) + ' м', 22, innerHeight * 0.33 + 19)
    c.fillStyle = '#65ff91'
    c.fillText(
      'КОНТАКТ   ' + d.wheels.map((w) => (w.grounded ? '●' : '○')).join('  '),
      22,
      innerHeight * 0.33 + 39,
    )
  }
}
