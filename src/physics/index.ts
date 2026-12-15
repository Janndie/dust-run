import { ram, configuration, stock, type Kit } from '../vehicle/equipment'
import Matter from 'matter-js'
import { Encounters } from '../gameplay'
import { height, LENGTH, obstacleProfile, obstacles, points, START_BARRIER, type Point } from '../track'
import { AXLES, AXLE_HEIGHT, RADIUS, SCALE } from './dimensions'

const { Bodies, Body, Composite, Engine, Events, Vector, Vertices } = Matter

const STEP = 1000 / 60
const SUBSTEPS = 2
const TO_METRES_PER_SECOND = 1000 / (STEP * SCALE)
const FORCE_SCALE = SCALE / 1_000_000
const GEAR_RATIO = 15.2
const START = 0
const BOOST_TICKS = 180
const AIR_ANGULAR_LIMIT = 0.054
const LANDING_COOLDOWN = 360

const obstacleDamage: Record<string, { threshold: number; scale: number }> = {
  rock: { threshold: 3.4, scale: 0.32 },
  metal: { threshold: 3, scale: 0.42 },
  wreck: { threshold: 2.8, scale: 0.49 },
  concrete: { threshold: 2.1, scale: 1.03 },
}

const engines = [
  { speed: 55, torque: 195, tankSeconds: 22.8 },
  { speed: 71, torque: 255, tankSeconds: 33.5 },
  { speed: 84, torque: 325, tankSeconds: 41.5 },
  { speed: 99, torque: 410, tankSeconds: 54 },
]

function engineFor(level: number) {
  const index = Number.isFinite(level) ? Math.floor(level) - 1 : 0
  return engines[Math.max(0, Math.min(engines.length - 1, index))]
}

export function specs(level: number, kit: Kit = stock) {
  const setup = configuration(kit)
  const { speed, torque } = engineFor(level)
  const acceleration = (torque * GEAR_RATIO * setup.grip) / (RADIUS * setup.mass)
  return {
    ...setup, launch: acceleration,
    speed: Math.round(speed * ram.speedFactor),
    torque,
    acceleration: Math.round(acceleration * 10) / 10,
  }
}

export interface Wheel {
  x: number
  y: number
  angle: number
  grounded: boolean
}

export interface DriveRenderPose {
  x: number
  y: number
  angle: number
  wheels: Wheel[]
}

type Status = 'running' | 'empty' | 'finish' | 'destroyed'

function toPhysics({ x, y }: Point) {
  return { x: x * SCALE, y: -y * SCALE }
}

function staticPolygon(points: Point[], label: string) {
  const vertices = Vertices.clockwiseSort(points.map(toPhysics))
  return Body.create({
    position: Vertices.centre(vertices),
    vertices,
    isStatic: true,
    label,
    friction: 0.15,
    restitution: 0,
    collisionFilter: { category: 1 },
  })
}

function courseBodies(): Matter.Body[] {
  const ground: Matter.Body[] = []
  let index = 0
  while (index < points.length - 1) {
    const a = points[index]
    let next = index + 1
    while (next < points.length - 1 && points[next].y === a.y && points[next + 1].y === a.y) {
      next++
    }
    const b = points[next]
    ground.push(staticPolygon([a, b, { x: b.x, y: -14 }, { x: a.x, y: -14 }], 'ground'))
    index = next
  }
  const { x, width, height: barrierHeight } = START_BARRIER
  const base = height(x)
  ground.push(
    staticPolygon(
      [
        { x: x - width, y: base - 0.5 },
        { x, y: base - 0.5 },
        { x, y: base + barrierHeight },
        { x: x - width, y: base + barrierHeight },
      ],
      'start barrier',
    ),
  )
  return [...ground, ...obstacles.map((obstacle) => staticPolygon(obstacleProfile(obstacle), obstacle.kind))]
}

function velocityAt(body: Matter.Body, point: Matter.Vector): Matter.Vector {
  const offset = Vector.sub(point, body.position)
  const angularVelocity = Body.getAngularVelocity(body)
  return Vector.add(Body.getVelocity(body), {
    x: -offset.y * angularVelocity,
    y: offset.x * angularVelocity,
  })
}

function force(body: Matter.Body, point: Matter.Vector, direction: Matter.Vector, magnitude: number) {
  Body.applyForce(body, point, Vector.mult(direction, magnitude * FORCE_SCALE))
}

function clamp(value: number, minimum: number, maximum: number) {
  return Math.max(minimum, Math.min(maximum, value))
}

function groundNormal(x: number) {
  const worldX = x / SCALE
  const tangent = height(worldX + 0.22) - height(worldX - 0.22)
  return Vector.normalise({ x: -tangent, y: -0.44 })
}

export class Drive {
  readonly wheels: Wheel[] = AXLES.map(() => ({ x: 0, y: 0, angle: 0, grounded: false }))
  status: Status = 'running'
  x = START
  y = 0
  angle = 0
  speed = 0
  fuel = 1
  boost = 1
  boosting = false
  health = 100
  impact = 0

  readonly engine = Engine.create({
    gravity: { x: 0, y: 1, scale: 9.81 * FORCE_SCALE },
    positionIterations: 8,
    velocityIterations: 8,
  })
  private readonly motor: ReturnType<typeof engineFor>
  readonly chassis: Matter.Body
  readonly tires: Matter.Body[]
  readonly encounters: Encounters
  private readonly tireSupports: Array<Matter.Vector | undefined> = []
  private chassisContact = false
  private readonly rollAngles = AXLES.map(() => 0)
  private readonly rollSpeeds = AXLES.map(() => 0)
  private coastTime = 0
  private overturnedTime = 0
  private rolloverDamaged = false
  private readonly pendingImpacts = new Map<number, number>()
  private readonly lastImpactAt = new Map<number, number>()
  private concreteRetention = 1
  private previousRenderPose?: DriveRenderPose

  readonly initialAxles: number[]
  readonly front: Matter.Body
  readonly kit: Kit
  readonly setup: ReturnType<typeof specs>
  get aim() { return this.encounters.aim ?? 0 }
  private damage(amount: number) {
    this.health = Math.max(0, this.health - amount * this.setup.damageFactor)
  }
  constructor(level: number, kit: Kit = stock) {
    this.kit = Object.freeze({...kit})
    this.setup = specs(level, this.kit)
    this.motor = engineFor(level)
    const group = Body.nextGroup(true)
    const material = { frictionAir: 0.001, restitution: 0.02, collisionFilter: { group, category: 2 } }
    const axleY = height(START) + RADIUS + 0.02
    const start = toPhysics({ x: START, y: axleY + AXLE_HEIGHT })
    const cabin = Bodies.rectangle(start.x + 0.15 * SCALE, start.y, 4.14 * SCALE, 0.87 * SCALE, {
      ...material,
      friction: 0.08,
      chamfer: { radius: 0.22 * SCALE },
      label: 'chassis',
    })
    Body.setMass(cabin, this.setup.chassis - ram.mass)
    const verts = Vertices.clockwiseSort(
      ram.profile.map(([x, y]) => ({ x: start.x + x * SCALE, y: start.y - y * SCALE })),
    )
    this.front = Body.create({
      ...material,
      label: ram.name,
      vertices: verts,
      position: Vertices.centre(verts),
      friction: 0.03,
    })
    Body.setMass(this.front, ram.mass)
    this.chassis = Body.create({ ...material, label: 'chassis', parts: [cabin, this.front] })
    Body.setCentre(this.chassis, start)
    Body.setInertia(this.chassis, cabin.inertia + ram.mass * (2.55 * SCALE) ** 2)

    this.tires = AXLES.map((x) => {
      const axle = toPhysics({ x: START + x, y: axleY })
      const tire = Bodies.circle(
        axle.x,
        axle.y,
        RADIUS * SCALE,
        {
          ...material,
          friction: 0,
          frictionStatic: 0,
          label: 'wheel',
        },
        32,
      )
      Body.setMass(tire, this.setup.wheel)
      // Fixed collider edges keep the circle approximation from behaving like tread.
      Body.setInertia(tire, Infinity)
      return tire
    })
    this.initialAxles = this.tires.map(t => (t.position.x - this.chassis.position.x) / SCALE)
    Composite.add(this.engine.world, [...courseBodies(), this.chassis, ...this.tires])
    for (let i = 0; i < 24 * SUBSTEPS; i++) this.advance(false, false, 0)

    // The settling steps establish wheel support, but their final residual velocity
    // must not leak into the first visible frame of a new run. Keep the settled
    // positions and clear only motion/forces so the vehicle starts visually still.
    for (const body of [this.chassis, ...this.tires]) {
      Body.setVelocity(body, { x: 0, y: 0 })
      Body.setAngularVelocity(body, 0)
      body.force.x = 0
      body.force.y = 0
      body.torque = 0
    }
    this.rollAngles.fill(0)
    this.rollSpeeds.fill(0)
    this.readSupports()
    this.sync(0)
    this.previousRenderPose = this.snapshotRenderPose()
    this.encounters = new Encounters(this.engine, this.chassis, this.tires, this.front)
    Events.on(this.engine, 'collisionStart', ({ pairs }) => this.measureImpacts(pairs))
  }

  step(gas: boolean, brake: boolean, tilt = 0, boost = false): void {
    if (this.status !== 'running') return

    this.previousRenderPose = this.snapshotRenderPose()
    const previousSpeed = this.speed
    const previousVelocity = Body.getVelocity(this.chassis)
    this.boosting = boost && this.boost > 0 && this.fuel > 0 && this.health >= 30 && !brake
    if (this.boosting) this.boost = Math.max(0, this.boost - 1 / BOOST_TICKS)
    if (this.boost < 1e-10) this.boost = 0
    this.pendingImpacts.clear()
    this.concreteRetention = 1
    this.encounters.beforeStep()
    if (this.kit.turret) this.encounters.pulseStep()
    for (let substep = 0; substep < SUBSTEPS; substep++) this.advance(gas || this.boosting, brake, tilt)
    this.applyImpacts()
    this.recoverIfOverturned()

    if (this.fuel > 0) {
      const throttle = brake ? previousSpeed < 0.55 : gas || this.boosting
      this.fuel = Math.max(0, this.fuel - (throttle ? 1 : 0.18) / (60 * this.motor.tankSeconds))
    } else {
      this.coastTime += 1 / 60
    }
    this.encounters.afterStep()
    this.damage(this.encounters.damage)
    this.fuel = Math.min(1, this.fuel + this.encounters.refuel)
    if (this.fuel > 0) this.coastTime = 0
    if (this.health === 0) this.stop()

    const acceleration =
      Vector.magnitude(Vector.sub(Body.getVelocity(this.chassis), previousVelocity)) * TO_METRES_PER_SECOND
    this.sync(acceleration)

    if (this.health === 0) this.status = 'destroyed'
    else if (this.x >= LENGTH) this.status = 'finish'
    else if (
      this.fuel === 0 &&
      (this.coastTime >= 2.8 || (this.coastTime > 0.45 && Math.abs(this.speed) < 0.45))
    ) {
      this.status = 'empty'
    }
    if (this.health < 30 || this.status !== 'running') this.boosting = false
  }

  /**
   * Interpolated presentation pose for rendering between fixed 60 Hz physics ticks.
   * Physics remains authoritative; this never writes interpolated values back to Matter.
   */
  renderPose(alpha: number): DriveRenderPose {
    const current = this.snapshotRenderPose()
    const previous = this.previousRenderPose ?? current
    const t = clamp(alpha, 0, 1)
    const angleDelta = Math.atan2(
      Math.sin(current.angle - previous.angle),
      Math.cos(current.angle - previous.angle),
    )
    return {
      x: previous.x + (current.x - previous.x) * t,
      y: previous.y + (current.y - previous.y) * t,
      angle: previous.angle + angleDelta * t,
      wheels: current.wheels.map((wheel, index) => {
        const before = previous.wheels[index] ?? wheel
        return {
          x: before.x + (wheel.x - before.x) * t,
          y: before.y + (wheel.y - before.y) * t,
          angle: before.angle + (wheel.angle - before.angle) * t,
          grounded: wheel.grounded,
        }
      }),
    }
  }

  private snapshotRenderPose(): DriveRenderPose {
    return {
      x: this.x,
      y: this.y,
      angle: this.angle,
      wheels: this.wheels.map((wheel) => ({ ...wheel })),
    }
  }

  private advance(gas: boolean, brake: boolean, tilt: number) {
    const lateral = Vector.rotate({ x: 1, y: 0 }, this.chassis.angle)
    const down = Vector.rotate({ x: 0, y: 1 }, this.chassis.angle)
    const vehicleVelocity = Body.getVelocity(this.chassis)
    const speed = vehicleVelocity.x * TO_METRES_PER_SECOND
    const condition = this.health < 30 ? 0.62 : 1
    const limit = ram.speedFactor * (this.motor.speed / 3.6) * condition * (this.boosting ? 1.35 : 1)
    const speedFactor = Math.max(0, 1 - Math.max(0, speed) / limit)
    const launchAcceleration =
      this.setup.launch * condition * (this.boosting ? 1.8 : 1)
    const drive =
      launchAcceleration *
      (0.34 + 0.66 * speedFactor ** 0.7) *
      Math.max(0, Math.min(1, (limit + 0.6 - speed) / 0.6))
    let acceleration = -Math.max(-0.24, Math.min(0.24, speed * 0.8))
    if (this.fuel === 0) acceleration = -Math.max(-9, Math.min(9, speed * 3))
    else if (brake) {
      acceleration =
        speed > 0.55 ? -9.5 : -launchAcceleration * 0.63 * Math.max(0, Math.min(1, (speed + 7) / 1.5))
    } else if (gas) {
      acceleration = drive - (this.health < 30 ? clamp((speed - limit) * 1.1, 0, 4) : 0)
    }

    const supportedWheels = this.tireSupports.filter(Boolean).length
    const airborne = supportedWheels === 0 && !this.chassisContact
    for (const [index, tire] of this.tires.entries()) {
      const local = { x: AXLES[index] * SCALE, y: AXLE_HEIGHT * SCALE }
      const anchor = Vector.add(this.chassis.position, Vector.rotate(local, this.chassis.angle))
      const relativePosition = Vector.mult(Vector.sub(tire.position, anchor), 1 / SCALE)
      const relativeVelocity = Vector.mult(
        Vector.sub(Body.getVelocity(tire), velocityAt(this.chassis, anchor)),
        TO_METRES_PER_SECOND,
      )
      const drift = Vector.dot(relativePosition, lateral)
      const travel = Vector.dot(relativePosition, down)
      // A progressive longitudinal stop engages only under large impacts.
      const stop = -1_000_000 * Math.sign(drift) * Math.max(0, Math.abs(drift) - 0.09)
      const linkage = stop - 195_000 * drift - 6_400 * Vector.dot(relativeVelocity, lateral)
      // Axle preload supports the chassis. Progressive stops absorb hard landings.
      const spring = 4_780 - 29_000 * travel - 2_300 * this.setup.damping * Vector.dot(relativeVelocity, down)
      const travelSign = Math.sign(travel)
      const bumpStop = -travelSign * Math.max(0, Math.abs(travel) - 0.22) * 55_000
      const endStop = -travelSign * Math.max(0, Math.abs(travel) - 0.38) * 180_000
      force(tire, tire.position, lateral, linkage)
      force(this.chassis, anchor, lateral, -linkage)
      const suspension = spring + bumpStop + endStop
      force(tire, tire.position, down, suspension)
      force(this.chassis, anchor, down, -suspension)

      const support = this.tireSupports[index]
      if (support) {
        const forward = { x: -support.y, y: support.x }
        const available = supportedWheels === 2 ? 1 : 0.64
        force(tire, tire.position, forward, (acceleration * this.setup.mass * available) / supportedWheels)
        this.rollSpeeds[index] = Vector.dot(Body.getVelocity(tire), forward) / (RADIUS * SCALE)
      } else if (this.fuel > 0 && (gas || brake)) {
        const spin = (brake ? -3.2 : limit) / (TO_METRES_PER_SECOND * RADIUS)
        this.rollSpeeds[index] += (spin - this.rollSpeeds[index]) * 0.12
      } else {
        this.rollSpeeds[index] *= 0.985
      }
      this.rollAngles[index] -= this.rollSpeeds[index] / SUBSTEPS
    }

    if (airborne) {
      const angle = Math.atan2(Math.sin(this.chassis.angle), Math.cos(this.chassis.angle))
      const airControl = -0.000008 * clamp(tilt, -1, 1)
      this.chassis.torque +=
        this.chassis.inertia *
        (-0.000003 * angle - 0.00013 * Body.getAngularVelocity(this.chassis) + airControl)
    }

    Engine.update(this.engine, STEP / SUBSTEPS)
    this.readSupports()
    if (airborne && !this.tireSupports.some(Boolean) && !this.chassisContact) {
      const roll = Body.getAngularVelocity(this.chassis)
      if (Math.abs(roll) > AIR_ANGULAR_LIMIT) {
        Body.setAngularVelocity(this.chassis, clamp(roll, -AIR_ANGULAR_LIMIT, AIR_ANGULAR_LIMIT))
      }
    }
  }

  private readSupports() {
    this.chassisContact = false
    this.tireSupports.length = this.tires.length
    this.tireSupports.fill(undefined)
    for (const pair of this.engine.pairs.list) {
      if (!pair.isActive || pair.isSensor) continue
      const { parentA: bodyA, parentB: bodyB, normal } = pair.collision
      const surface = bodyA.isStatic ? bodyA : bodyB
      if (!surface.isStatic || surface.isSensor) continue
      const vehicle = surface === bodyA ? bodyB : bodyA
      if (vehicle === this.chassis) this.chassisContact = true
      const index = this.tires.indexOf(vehicle)
      if (index < 0) continue
      const support = vehicle === bodyA ? normal : Vector.neg(normal)
      const previousSupport = this.tireSupports[index]
      if (support.y < -0.22 && (!previousSupport || support.y < previousSupport.y)) {
        this.tireSupports[index] = surface.label === 'ground' ? groundNormal(vehicle.position.x) : support
      }
    }
  }

  private measureImpacts(pairs: Matter.Pair[]) {
    const timestamp = this.engine.timing.timestamp
    for (const { isSensor, collision } of pairs) {
      if (isSensor) continue
      const { parentA: bodyA, parentB: bodyB, normal, supports } = collision
      const vehicle = bodyA.isStatic ? bodyB : bodyA
      const surface = bodyA.isStatic ? bodyA : bodyB
      if (
        (!this.tires.includes(vehicle) && vehicle !== this.chassis) ||
        !surface.isStatic ||
        surface.isSensor
      ) {
        continue
      }

      const landing = surface.label === 'ground'
      const material = obstacleDamage[surface.label]
      if (!landing && !material) continue
      const surfaceNormal = vehicle === bodyA ? normal : Vector.neg(normal)
      if (landing && surfaceNormal.y > -0.5 && vehicle !== this.chassis) continue
      const contact = supports[0] ?? vehicle.position
      const impactNormal = landing ? groundNormal(contact.x) : surfaceNormal
      const closingSpeed = -Vector.dot(velocityAt(vehicle, contact), impactNormal) * TO_METRES_PER_SECOND
      const threshold = landing ? (vehicle === this.chassis ? 4.9 : 7.4) : material.threshold
      if (closingSpeed <= threshold) continue
      const key = landing ? -1 : surface.id
      if (timestamp - (this.lastImpactAt.get(key) ?? -Infinity) < LANDING_COOLDOWN) continue
      const lever = Vector.cross(Vector.sub(contact, vehicle.position), impactNormal)
      const effectiveMass = 1 / (vehicle.inverseMass + lever ** 2 * vehicle.inverseInertia)
      const load = effectiveMass / 300
      const scale =
        (landing ? 0.8 : material.scale) *
        ([collision.bodyA, collision.bodyB].includes(this.front) ? ram.damageFactor : 1)
      const damage = clamp((closingSpeed - threshold) ** 1.45 * scale * load, 0, 28)
      this.pendingImpacts.set(key, Math.max(damage, this.pendingImpacts.get(key) ?? 0))

      if (surface.label === 'concrete' && Math.abs(surfaceNormal.x) > 0.4) {
        this.concreteRetention = Math.min(this.concreteRetention, 0.47)
      }
    }
  }

  private applyImpacts() {
    for (const [key, damage] of this.pendingImpacts) {
      this.damage(damage)
      this.impact = Math.max(this.impact, Math.min(1, damage / 9))
      this.lastImpactAt.set(key, this.engine.timing.timestamp)
    }
    if (this.concreteRetention === 1) return
    for (const body of [this.chassis, ...this.tires]) {
      const velocity = Body.getVelocity(body)
      Body.setVelocity(body, { x: velocity.x * this.concreteRetention, y: velocity.y })
    }
  }

  private stop() {
    for (const body of [this.chassis, ...this.tires]) {
      Body.setVelocity(body, { x: 0, y: 0 })
      Body.setAngularVelocity(body, 0)
    }
  }

  private recoverIfOverturned() {
    const upright = Math.cos(this.chassis.angle)
    const upsideDown = upright < 0.1
    if (upright > 0.5) this.rolloverDamaged = false
    if (upsideDown && this.chassisContact) this.damageRollover()
    this.overturnedTime = upsideDown && Body.getSpeed(this.chassis) < 0.45 ? this.overturnedTime + 1 / 60 : 0
    if (this.overturnedTime < 0.75 && this.chassis.position.y / SCALE < 12) return

    const x = Math.max(START_BARRIER.x + 2.2, Math.min(LENGTH - 1, this.chassis.position.x / SCALE))
    const axleY = height(x) + RADIUS + 0.23
    Body.setPosition(this.chassis, toPhysics({ x, y: axleY + AXLE_HEIGHT }))
    Body.setAngle(this.chassis, 0)
    Body.setVelocity(this.chassis, { x: 0, y: 0 })
    Body.setAngularVelocity(this.chassis, 0)
    for (const [index, tire] of this.tires.entries()) {
      Body.setPosition(tire, toPhysics({ x: x + AXLES[index], y: axleY }))
      Body.setVelocity(tire, { x: 0, y: 0 })
      Body.setAngularVelocity(tire, 0)
      this.tireSupports[index] = undefined
    }
    this.overturnedTime = 0
    this.chassisContact = false
    this.damageRollover()
  }

  private damageRollover() {
    if (this.rolloverDamaged) return
    this.rolloverDamaged = true
    this.damage(18)
    this.impact = 1
  }

  private sync(acceleration: number) {
    this.x = this.chassis.position.x / SCALE
    this.y = -this.chassis.position.y / SCALE
    this.angle = -Math.atan2(Math.sin(this.chassis.angle), Math.cos(this.chassis.angle))
    this.speed = Body.getVelocity(this.chassis).x * TO_METRES_PER_SECOND
    this.impact = Math.max(this.impact * 0.9, Math.min(1, Math.max(0, (acceleration - 0.33) / 1.6)))
    this.tires.forEach((tire, index) => {
      Object.assign(this.wheels[index], {
        x: tire.position.x / SCALE,
        y: -tire.position.y / SCALE,
        angle: this.rollAngles[index],
        grounded: Boolean(this.tireSupports[index]),
      })
    })
  }
}

