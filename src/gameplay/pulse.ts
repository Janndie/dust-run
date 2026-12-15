import type Matter from 'matter-js'
import { SCALE } from '../physics/dimensions'
import type { Actor } from './index'

export const PIVOT = { x: -0.35, y: 1.86 } as const
const GLOW_OFFSET = 1.4
const RANGE = 18
const TURN = 0.045
const COOLDOWN = 27
const STEP = 34 / 60
const RADIUS = 0.1 * SCALE

interface Bolt extends Matter.Vector {
  dx: number
  dy: number
  remaining: number
}

// Clip the swept sphere against each convex Matter polygon, in physics units.
function entry(body: Matter.Body, x: number, y: number, dx: number, dy: number) {
  const { min, max } = body.bounds
  if (Math.max(x, x + dx) + RADIUS < min.x || Math.min(x, x + dx) - RADIUS > max.x ||
      Math.max(y, y + dy) + RADIUS < min.y || Math.min(y, y + dy) - RADIUS > max.y) return Infinity

  let start = 0
  let end = 1
  const vertices = body.vertices
  let a = vertices[vertices.length - 1]
  for (const b of vertices) {
    const nx = b.y - a.y
    const ny = a.x - b.x
    const gap = nx * (x - a.x) + ny * (y - a.y) - RADIUS * Math.hypot(nx, ny)
    const rate = nx * dx + ny * dy
    if (rate < 0) start = Math.max(start, -gap / rate)
    else if (rate > 0) end = Math.min(end, -gap / rate)
    else if (gap > 0) return Infinity
    if (start > end) return Infinity
    a = b
  }
  return start
}

export class Pulse {
  aim = 0
  readonly bolts: Bolt[] = []
  private cooldown = 0

  step(
    chassis: Matter.Body,
    targets: readonly Actor[],
    surfaces: readonly Matter.Body[],
    hit: (body: Matter.Body, point: Matter.Vector, direction: number) => void,
  ) {
    const c = Math.cos(chassis.angle)
    const s = Math.sin(chassis.angle)
    const x = chassis.position.x / SCALE + PIVOT.x * c + PIVOT.y * s
    const y = -chassis.position.y / SCALE - PIVOT.x * s + PIVOT.y * c
    let nearest = Infinity
    let desired = 0
    for (const actor of targets) {
      const dx = actor.body.position.x / SCALE - x
      const dy = -actor.body.position.y / SCALE - y
      const distance = Math.hypot(dx, dy)
      if (distance > RANGE || distance < GLOW_OFFSET || distance >= nearest) continue
      const angle = Math.atan2(dx * s + dy * c, dx * c - dy * s)
      if (Math.abs(angle) > 0.8) continue
      desired = angle
      nearest = distance
    }
    this.aim += Math.max(-TURN, Math.min(TURN, desired - this.aim))
    if (this.cooldown > 0) this.cooldown--
    if (nearest < Infinity && !this.cooldown && Math.abs(desired - this.aim) < 0.01 && this.bolts.length < 3) {
      const angle = this.aim - chassis.angle
      this.bolts.push({ x, y, dx: Math.cos(angle), dy: Math.sin(angle), remaining: RANGE })
      this.cooldown = COOLDOWN
    }

    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const bolt = this.bolts[i]
      const travel = Math.min(bolt.remaining, bolt.remaining === RANGE ? GLOW_OFFSET : STEP)
      const px = bolt.x * SCALE
      const py = -bolt.y * SCALE
      const dx = travel * bolt.dx * SCALE
      const dy = -travel * bolt.dy * SCALE
      let first = Infinity
      let struck: Matter.Body | undefined
      for (const body of surfaces) {
        if (body.isStatic && !body.isSensor) first = Math.min(first, entry(body, px, py, dx, dy))
      }
      for (const actor of targets) {
        if (actor.hit) continue
        for (const part of [actor.body, ...actor.limbs]) {
          const t = entry(part, px, py, dx, dy)
          if (t < first) {
            first = t
            struck = part
          }
        }
      }
      if (struck) hit(struck, { x: px + dx * first, y: py + dy * first }, Math.sign(dx))
      bolt.x += travel * bolt.dx
      bolt.y += travel * bolt.dy
      bolt.remaining -= travel
      if (first < Infinity || bolt.remaining <= 0) this.bolts.splice(i, 1)
    }
  }
}
