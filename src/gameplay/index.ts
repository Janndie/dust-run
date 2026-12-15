import Matter from 'matter-js'
import { SCALE } from '../physics/dimensions'
import { height, obstacles } from '../track'
import { Pulse } from './pulse'
export { PIVOT } from './pulse'

const { Bodies, Body, Composite, Constraint, Events, Vector } = Matter
const GROUND = 0x1
const VEHICLE = 0x2
const ACTIVE = 0x4
const PICKUP = 0x8
const DEBRIS = 0x10
const METRES_PER_SECOND = 60 / SCALE
const AHEAD = 46
const BEHIND = 29
const CHASE_RANGE = 17
const LEASH = 5.5

type Zombie = 'walker' | 'crawler' | 'heavy'
type Prop = 'crate' | 'barrel'
type Pickup = 'fuel' | 'supply' | 'cash'
export type Kind = Zombie | Prop | Pickup | 'fragment'

export interface Actor {
  id: number
  kind: Kind
  body: Matter.Body
  w: number
  h: number
  state: 'idle' | 'walking' | 'hit' | 'ragdoll' | 'fallen' | 'removed'
  hit: boolean
  limbs: Matter.Body[]
  phase: number
}

interface Spawn {
  id: number
  kind: Exclude<Kind, 'fragment'>
  x: number
  elevation?: number
}

interface ActiveActor extends Actor {
  support?: Matter.Body
  stance?: Matter.Constraint
  spawn?: Spawn
  lifetime: number
  joints: Matter.Constraint[]
}

interface Impact {
  actor: ActiveActor
  point: Matter.Vector
  struck: Matter.Body
  chain: boolean
  descending: boolean
  front: boolean
  speed: number
  direction: number
}

const MATERIAL = {
  walker: { w: 0.62, h: 1.78, mass: 29, pace: 1.24 },
  crawler: { w: 1, h: 0.7, mass: 18, pace: 0.94 },
  heavy: { w: 0.84, h: 2, mass: 52, pace: 0.77 },
  crate: { w: 0.77, h: 0.67, mass: 20 },
  barrel: { w: 0.64, h: 0.88, mass: 43 },
  fuel: { w: 0.46, h: 0.62 },
  supply: { w: 0.58, h: 0.44 },
  cash: { w: 0.4, h: 0.32 },
} as const

const ZOMBIES: ReadonlyArray<readonly [number, Zombie]> = [
  [20, 'walker'],
  [25, 'crawler'],
  [62, 'walker'],
  [122, 'crawler'],
  [137, 'heavy'],
  [145, 'walker'],
  [175, 'heavy'],
  [184, 'walker'],
  [219.5, 'walker'],
  [221, 'crawler'],
  [222.45, 'walker'],
  [224, 'heavy'],
  [225.55, 'crawler'],
  [227.15, 'walker'],
  [237, 'walker'],
  [241, 'heavy'],
  [259, 'walker'],
  [264, 'crawler'],
  [282, 'walker'],
  [299, 'walker'],
  [309, 'walker'],
  [320, 'heavy'],
  [321.5, 'walker'],
  [323, 'crawler'],
  [324.6, 'walker'],
  [326.1, 'heavy'],
  [327.7, 'crawler'],
  [329.2, 'walker'],
  [346, 'heavy'],
  [384, 'crawler'],
  [398, 'walker'],
  [405, 'heavy'],
  [425, 'crawler'],
  [432, 'walker'],
  [449.9, 'walker'],
  [451.45, 'heavy'],
  [453, 'walker'],
  [454.55, 'crawler'],
  [456.05, 'walker'],
  [457.6, 'heavy'],
  [459.1, 'crawler'],
  [464, 'heavy'],
  [472, 'walker'],
  [477, 'walker'],
  [486, 'crawler'],
  [491, 'heavy'],
  [497, 'walker'],
]

const PROPS: ReadonlyArray<readonly [number, Prop]> = [
  [36, 'crate'],
  [92, 'barrel'],
  [105, 'crate'],
  [118, 'barrel'],
  [143, 'crate'],
  [166, 'crate'],
  [180, 'barrel'],
  [217, 'crate'],
  [234, 'barrel'],
  [267, 'crate'],
  [291, 'barrel'],
  [311, 'crate'],
  [341, 'barrel'],
  [355, 'crate'],
  [388, 'barrel'],
  [413, 'crate'],
  [433, 'barrel'],
  [448, 'crate'],
  [461.5, 'barrel'],
  [488, 'crate'],
]

const PICKUPS: ReadonlyArray<readonly [number, Pickup, number?]> = [
  [53, 'cash'],
  [99, 'fuel'],
  [139, 'supply'],
  [159, 'cash'],
  [199, 'fuel', 4.56],
  [233, 'cash'],
  [250, 'supply', 3.7],
  [271, 'fuel'],
  [295, 'cash'],
  [333.5, 'supply'],
  [363, 'cash', 4.8],
  [386, 'fuel'],
  [403, 'cash'],
  [441, 'supply'],
  [474, 'cash'],
  [495, 'fuel'],
]

const PLACEMENT_OFFSETS = [0, 0.8, -0.8, 1.6, -1.6, 2.4, -2.4, 3.2, -3.2, 4, -4]
const SPAWNS: Spawn[] = []
for (const [preferred, kind, elevation] of [...ZOMBIES, ...PROPS, ...PICKUPS]) {
  const { w } = MATERIAL[kind]
  const x = PLACEMENT_OFFSETS.map((offset) => preferred + offset).find(
    (candidate) =>
      obstacles.every((obstacle) => Math.abs(candidate - obstacle.x) > (w + obstacle.w) / 2 + 0.22) &&
      SPAWNS.every((spawn) => Math.abs(candidate - spawn.x) > (w + MATERIAL[spawn.kind].w) / 2 + 0.3),
  )
  if (x !== undefined) SPAWNS.push({ x, kind, elevation, id: SPAWNS.length + 1 })
}

function isZombie(kind: Kind): kind is Zombie {
  return kind === 'walker' || kind === 'crawler' || kind === 'heavy'
}

function isPickup(kind: Kind): kind is Pickup {
  return kind === 'fuel' || kind === 'supply' || kind === 'cash'
}

function atGround(x: number, w: number) {
  return Math.max(height(x - w / 2), height(x), height(x + w / 2))
}

function velocityAt(body: Matter.Body, contact: Matter.Vector): Matter.Vector {
  const offset = Vector.sub(contact, body.position)
  const rotation = Body.getAngularVelocity(body)
  return Vector.add(Body.getVelocity(body), { x: -offset.y * rotation, y: offset.x * rotation })
}

export function dimensions(actor: Actor, index: number) {
  const { w, h, kind } = actor
  const crawler = kind === 'crawler'
  if (index < 0) return { w: w * (crawler ? 0.57 : 0.64), h: h * (crawler ? 0.44 : 0.39) }
  if (index === 0) {
    const size = crawler ? 0.32 : h * 0.22
    return { w: size * 0.94, h: size }
  }
  const arm = (index - 1) % 4 < 2
  return {
    w: (crawler ? 0.13 : w * (arm ? 0.21 : 0.25)) * (index > 4 ? 0.92 : 1),
    h: crawler ? (arm ? 0.24 : 0.29) : h * (arm ? 0.176 : 0.2),
  }
}

function inWindow(kind: Kind, distance: number) {
  return isZombie(kind) ? distance >= -12 && distance <= 25 : distance >= -BEHIND && distance <= AHEAD
}

function frontContactDown(
  source: Matter.Body,
  relative: Matter.Vector,
  normal: Matter.Vector,
  sourceA: boolean | undefined,
) {
  return (
    source.velocity.y > Math.abs(source.velocity.x) && relative.y > 0 && normal.y * (sourceA ? -1 : 1) > 0.55
  )
}
export class Encounters {
  private readonly pulse = new Pulse()

  get aim() {
    return this.pulse.aim
  }

  get bolts(): readonly Matter.Vector[] {
    return this.pulse.bolts
  }

  pulseStep(): void {
    const targets = this.active.filter((actor) => !actor.hit && isZombie(actor.kind))
    this.pulse.step(this.chassis, targets, Composite.allBodies(this.engine.world), (struck, point, direction) => {
      const actor = this.byBody.get(struck)
      if (!actor || actor.hit) return
      this.resolve({ actor, point, struck, direction, speed: 18, chain: true, front: false, descending: false })
    })
  }

  readonly impulses: { x: number; y: number; dx: number; dy: number }[] = []
  private impulseAge = 0
  damage = 0
  refuel = 0
  kills = 0
  loot = 0
  cans = 0
  broken = 0
  barrels = 0

  private readonly active: ActiveActor[] = []
  private readonly vehicle: Set<Matter.Body>
  private readonly activeSpawns = new Set<number>()
  private readonly consumed = new Set<number>()
  private readonly byBody = new Map<Matter.Body, ActiveActor>()
  private readonly pending = new Map<ActiveActor, Impact>()
  private nextFragment = SPAWNS.length + 1

  constructor(
    private readonly engine: Matter.Engine,
    private readonly chassis: Matter.Body,
    tires: Matter.Body[],
    private readonly front?: Matter.Body,
  ) {
    this.vehicle = new Set([chassis, ...tires])
    if (front) this.vehicle.add(front)
    Events.on(engine, 'collisionStart', ({ pairs }) => this.recordContacts(pairs))
    this.loadNearby()
  }

  get actors(): readonly Actor[] {
    return this.active
  }

  beforeStep(): void {
    if (++this.impulseAge > 18) this.impulses.length = 0
    this.damage = 0
    this.refuel = 0
    this.loadNearby()
    const carX = this.chassis.position.x / SCALE
    const zombies = this.active
      .filter((actor) => !actor.hit && isZombie(actor.kind))
      .sort((a, b) => a.body.position.x - b.body.position.x)
    for (const [index, actor] of zombies.entries()) {
      const { body, kind, spawn } = actor
      if (!spawn || !isZombie(kind)) continue
      const x = body.position.x / SCALE
      const steering = Math.min(spawn.x + LEASH, Math.max(spawn.x - LEASH, carX)) - x
      const active = Math.abs(carX - x) < CHASE_RANGE
      const speed = active ? Math.max(-1, Math.min(1, steering * 2)) * MATERIAL[kind].pace : 0
      const neighbor = zombies[index + Math.sign(speed)]
      const gap = neighbor ? Math.abs(neighbor.body.position.x / SCALE - x) : Infinity
      const clearance = neighbor ? (actor.w + neighbor.w) / 2 + 0.35 : 0
      const crowding = Math.min(1, Math.max(0, (gap - clearance) / 0.55))
      const velocity = Body.getVelocity(body)
      Body.setVelocity(body, {
        x: velocity.x * 0.42 + ((speed * crowding) / METRES_PER_SECOND) * 0.58,
        y: velocity.y,
      })
      actor.state = Math.abs(speed * crowding) > 0.05 ? 'walking' : 'idle'
      if (actor.support) Body.setVelocity(actor.support, Body.getVelocity(body))
      this.walk(actor, Math.sign(steering) || -1)
      actor.phase = (actor.phase + 0.035 + Math.abs(speed) * 0.095) % (2 * Math.PI)
    }
  }

  afterStep(): void {
    for (const impact of this.pending.values()) this.resolve(impact)
    this.pending.clear()

    const carX = this.chassis.position.x / SCALE
    let remaining = 0
    for (const actor of this.active) {
      const actorX = actor.body.position.x / SCALE
      const anchorX = actor.hit ? actorX : (actor.spawn?.x ?? actorX)
      if (actor.state === 'hit' && actor.lifetime < 195) actor.state = 'ragdoll'
      if (
        actor.state === 'ragdoll' &&
        actor.lifetime < 170 &&
        Body.getSpeed(actor.body) < 0.32 &&
        -actor.body.position.y / SCALE < height(actorX) + actor.h * 0.52
      )
        actor.state = 'fallen'
      if (--actor.lifetime <= 0 || !inWindow(actor.kind, anchorX - carX)) {
        this.remove(actor)
      } else {
        this.active[remaining++] = actor
      }
    }
    this.active.length = remaining
  }

  private loadNearby() {
    const x = this.chassis.position.x / SCALE
    for (const spawn of SPAWNS) {
      if (!inWindow(spawn.kind, spawn.x - x)) continue
      if (this.activeSpawns.has(spawn.id) || this.consumed.has(spawn.id)) continue
      this.spawn(spawn)
    }
  }

  private spawn(spawn: Spawn) {
    const { kind, x, elevation, id } = spawn
    const material = MATERIAL[kind]
    const { w, h } = material
    const y = elevation === undefined ? atGround(x, w) + h / 2 + 0.035 : height(x) + elevation
    const pickup = isPickup(kind)
    const body = Bodies.rectangle(x * SCALE, -y * SCALE, w * SCALE, h * SCALE, {
      label: kind,
      isStatic: pickup,
      isSensor: pickup,
      friction: kind === 'barrel' ? 0.58 : 0.78,
      frictionStatic: 0.7,
      frictionAir: 0.026,
      restitution: kind === 'barrel' ? 0.18 : 0.035,
      chamfer: { radius: Math.min(w, h) * SCALE * 0.16 },
      collisionFilter: pickup
        ? { category: PICKUP, mask: VEHICLE }
        : { category: ACTIVE, mask: GROUND | VEHICLE },
    })
    if ('mass' in material) Body.setMass(body, material.mass)
    if (isZombie(kind)) Body.setInertia(body, Infinity)
    const actor: ActiveActor = {
      id,
      kind,
      body,
      w,
      h,
      spawn,
      state: 'idle',
      hit: false,
      limbs: [],
      phase: (id * 1.57) % (2 * Math.PI),
      lifetime: Infinity,
      joints: [],
    }
    if (isZombie(kind)) this.assemble(actor, MATERIAL[kind].mass)
    Composite.add(this.engine.world, actor.body)
    this.activeSpawns.add(id)
    this.byBody.set(actor.body, actor)
    this.active.push(actor)
  }

  private recordContacts(pairs: Matter.Pair[]) {
    for (const { collision } of pairs) {
      const { parentA, parentB, normal, supports } = collision
      const chain = !this.vehicle.has(parentA) && !this.vehicle.has(parentB)
      const sourceA = chain ? this.byBody.get(parentA)?.hit : this.vehicle.has(parentA)
      const source = sourceA ? parentA : parentB
      const struck = sourceA ? parentB : parentA
      if (chain && !this.byBody.get(source)?.hit) continue
      const actor = this.byBody.get(struck)
      if (!actor || actor.hit) continue

      const contact = supports[0] ?? actor.body.position
      const relative = Vector.sub(velocityAt(source, contact), velocityAt(struck, contact))
      const speed = Math.max(0, Vector.dot(relative, normal) * (sourceA ? -1 : 1)) * METRES_PER_SECOND
      if (isZombie(actor.kind) && speed < 0.025) continue
      const descending = frontContactDown(source, relative, normal, sourceA)
      if (chain && (!isZombie(actor.kind) || speed < 3.5)) continue
      if (actor.kind === 'crate' && speed < 2.2) continue
      if (speed <= (this.pending.get(actor)?.speed ?? -1)) continue

      const direction = Math.sign(relative.x) || Math.sign(actor.body.position.x - source.position.x) || 1
      const front = collision.bodyA === this.front || collision.bodyB === this.front
      this.pending.set(actor, {
        actor,
        chain,
        descending,
        speed,
        direction,
        struck,
        point: { x: contact.x, y: contact.y },
        front,
      })
      if (!isZombie(actor.kind)) actor.body.collisionFilter.mask = isPickup(actor.kind) ? 0 : GROUND
    }
  }

  private resolve(impact: Impact) {
    const { actor, speed, direction, front } = impact
    const { kind, body } = actor
    actor.hit = true
    this.consumed.add(actor.id)

    if (isPickup(kind)) {
      if (kind === 'fuel') {
        this.refuel += 0.06
        this.cans++
      } else {
        this.loot += kind === 'supply' ? 8 : 13
      }
      actor.lifetime = 0
      return
    }

    if (impact.chain) {
      this.kills++
      this.ragdoll(impact)
      return
    }

    const mass = isZombie(kind) ? MATERIAL[kind].mass : body.mass
    const reducedMass = (this.chassis.mass * mass) / (this.chassis.mass + mass)
    const shock = Math.min(1.75, 0.22 + reducedMass * Math.min(speed, 24) * 0.00125)
    this.damage += shock * 0.45 * (front ? 0.5 : 1) * (kind === 'crate' ? 0.28 : 1)
    const slowdown = Math.min(0.25, ((reducedMass * speed) / this.chassis.mass) * 0.22)
    for (const vehiclePart of this.vehicle) {
      if (vehiclePart === this.front) continue
      const velocity = Body.getVelocity(vehiclePart)
      if (Math.sign(velocity.x) === direction) {
        const x = Math.max(0, Math.abs(velocity.x) - slowdown / METRES_PER_SECOND)
        Body.setVelocity(vehiclePart, { x: x * direction, y: velocity.y })
      }
    }

    if (isZombie(kind)) {
      this.kills++
      this.ragdoll(impact)
    } else if (kind === 'crate') {
      this.broken++
      this.shatter(actor, speed, direction)
    } else if (kind === 'barrel') {
      this.barrels++
      Body.setAngularVelocity(body, Body.getAngularVelocity(body) + direction * Math.min(0.18, 0.012 * speed))
      actor.lifetime = 240
    }
  }

  private assemble(actor: ActiveActor, mass: number) {
    // A ground-only walking support keeps the hips upright until first impact.
    const support = (actor.support = actor.body)
    const group = Body.nextGroup(true)
    support.label = 'stance'
    support.collisionFilter = { group, category: ACTIVE, mask: GROUND }
    Body.setMass(support, mass * 0.12)
    const crawl = actor.kind === 'crawler'
    const options = {
      friction: 0.23,
      frictionAir: 0.015,
      restitution: 0.025,
      collisionFilter: { group, category: ACTIVE, mask: VEHICLE | ACTIVE | GROUND },
    }
    const size = dimensions(actor, -1)
    const offset = { x: 0, y: -actor.h * SCALE * (crawl ? 0.07 : 0.09) }
    const center = Vector.add(support.position, offset)
    const torso = (actor.body = Bodies.rectangle(center.x, center.y, size.w * SCALE, size.h * SCALE, options))
    Body.setMass(torso, mass * 0.46)
    Body.setInertia(torso, Infinity)
    actor.stance = Constraint.create({
      bodyA: support,
      pointA: offset,
      bodyB: torso,
      length: 0,
      stiffness: 0.88,
    })
    for (let i = 0; i < 9; i++) {
      const lower = i > 4
      const parent = lower ? actor.limbs[i - 4] : torso
      const { w, h } = dimensions(actor, i)
      const side = i % 2 ? -1 : 1
      const arm = i === 1 || i === 2
      const anchor = lower
        ? { x: 0, y: dimensions(actor, i - 4).h / 2 }
        : i === 0
          ? { x: crawl ? -size.w * 0.48 : 0, y: -size.h * (crawl ? 0.17 : 0.5) }
          : {
              x: size.w * (crawl ? (arm ? -0.32 : 0.38) : side * (arm ? 0.44 : 0.24)),
              y: size.h * (arm ? -0.32 : 0.46),
            }
      const pointA = Vector.rotate(Vector.mult(anchor, SCALE), parent.angle)
      const angle = this.pose(actor, i, -1)
      const pointB = Vector.rotate({ x: 0, y: ((i ? -1 : 1) * h * SCALE) / 2 }, angle)
      const pos = Vector.sub(Vector.add(parent.position, pointA), pointB)
      const limb = Bodies.rectangle(pos.x, pos.y, w * SCALE, h * SCALE, { ...options, angle })
      Body.setMass(limb, mass * (i === 0 ? 0.1 : (i - 1) % 4 < 2 ? 0.045 : 0.065))
      actor.limbs.push(limb)
      actor.joints.push(
        Constraint.create({
          bodyA: parent,
          pointA,
          bodyB: limb,
          pointB,
          length: 0,
          stiffness: 0.78,
          damping: 0.12,
        }),
      )
      this.byBody.set(limb, actor)
    }
    Composite.add(this.engine.world, [support, actor.stance, ...actor.limbs, ...actor.joints])
  }

  private pose(actor: Actor, index: number, direction: number) {
    const crawl = actor.kind === 'crawler'
    if (index === 0) return crawl ? -0.48 : direction * 0.12
    const swing = Math.sin(actor.phase) * (index % 2 ? 1 : -1) * (actor.state === 'walking' ? 0.38 : 0.05)
    if ((index - 1) % 4 < 2) return -direction * (crawl ? 0.6 : index > 4 ? 1.32 : 0.95) + swing
    return (crawl ? -1.26 : index > 4 ? -0.17 : 0.05) - swing
  }

  private walk(actor: ActiveActor, direction: number) {
    actor.limbs.forEach((limb, i) => {
      const error = this.pose(actor, i, direction) - limb.angle
      const torque = Math.atan2(Math.sin(error), Math.cos(error)) * 0.24
      Body.setAngularVelocity(limb, Body.getAngularVelocity(limb) * 0.38 + torque)
    })
  }

  private ragdoll({ actor, struck, speed, direction, point, front, descending }: Impact) {
    actor.state = 'hit'
    if (actor.stance) Composite.remove(this.engine.world, actor.stance)
    if (actor.support) Composite.remove(this.engine.world, actor.support)
    actor.stance = actor.support = undefined
    const { w, h } = dimensions(actor, -1)
    Body.setInertia(actor.body, (actor.body.mass * (w * w + h * h) * SCALE * SCALE) / 3)
    // Matter has already resolved normal contact. Add a bounded lift at the
    // actual point of impact, letting the joints transfer momentum.
    const dx = direction * Math.min(5, speed * 0.22)
    const dy = descending
      ? -Math.min(3, speed * 0.12)
      : Math.min(front ? 14 : 9, speed * (front ? 0.74 : 0.39))
    const delta = { x: dx / METRES_PER_SECOND, y: -dy / METRES_PER_SECOND }
    Body.setVelocity(struck, Vector.add(Body.getVelocity(struck), delta))
    const spin = (Vector.cross(Vector.sub(point, struck.position), delta) * struck.mass) / struck.inertia
    Body.setAngularVelocity(struck, Body.getAngularVelocity(struck) + Math.max(-0.3, Math.min(0.3, spin)))
    this.impulses.push({ x: point.x / SCALE, y: -point.y / SCALE, dx, dy })
    if (this.impulses.length > 12) this.impulses.shift()
    this.impulseAge = 0
    actor.lifetime = 195
  }

  private shatter(actor: ActiveActor, speed: number, direction: number) {
    const { x, y } = actor.body.position
    const kick = Math.min(6.5, 1.4 + speed * 0.37) / METRES_PER_SECOND
    for (let i = 0; i < 5; i++) {
      const w = 0.14 + i * 0.036
      const h = 0.055 + (i % 2) * 0.025
      const body = Bodies.rectangle(x + (i - 2) * 3.2, y + (i % 2) * 2.6, w * SCALE, h * SCALE, {
        label: 'fragment',
        mass: 0.6,
        friction: 0.52,
        restitution: 0.24,
        frictionAir: 0.035,
        collisionFilter: { category: DEBRIS, mask: GROUND },
      })
      Body.setVelocity(body, { x: direction * kick * (0.58 + (i % 3) * 0.22), y: -kick * (0.33 + i * 0.19) })
      Body.setAngularVelocity(body, direction * (i - 2) * 0.094)
      this.active.push({
        id: this.nextFragment++,
        kind: 'fragment',
        body,
        w,
        h,
        state: 'fallen',
        hit: true,
        limbs: [],
        phase: 0,
        lifetime: 75 + i * 8,
        joints: [],
      })
      Composite.add(this.engine.world, body)
    }
    actor.lifetime = 0
  }

  private remove(actor: ActiveActor) {
    Composite.remove(this.engine.world, actor.body)
    actor.state = 'removed'
    if (actor.stance) Composite.remove(this.engine.world, actor.stance)
    if (actor.support) Composite.remove(this.engine.world, actor.support)
    for (const limb of actor.limbs) {
      this.byBody.delete(limb)
      Composite.remove(this.engine.world, limb)
    }
    for (const joint of actor.joints) Composite.remove(this.engine.world, joint)
    this.byBody.delete(actor.body)
    this.activeSpawns.delete(actor.id)
  }
}
