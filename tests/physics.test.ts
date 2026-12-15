import assert from 'node:assert/strict'
import { test } from 'node:test'
import Matter from 'matter-js'
import { Drive, specs } from '../src/physics'
import { AXLES, AXLE_HEIGHT, SCALE } from '../src/physics/dimensions'
import { height, LENGTH, START_BARRIER } from '../src/track'

const { Bodies, Body, Composite, Vector } = Matter

function placeVehicle(drive: Drive, y: number, angle = 0) {
  Body.setPosition(drive.chassis, { x: 0, y: -y * SCALE })
  Body.setAngle(drive.chassis, angle)
  for (const [index, tire] of drive.tires.entries()) {
    const offset = Vector.rotate({ x: AXLES[index] * SCALE, y: AXLE_HEIGHT * SCALE }, angle)
    Body.setPosition(tire, Vector.add(drive.chassis.position, offset))
  }
}

test('the base engines run out at progressively greater distances and the top engine reaches the finish', () => {
  const runs = [1, 2, 3, 4].map((level) => {
    const drive = new Drive(level)
    const { x, fuel } = drive
    assert.equal(x, 0)
    assert.equal(fuel, 1)
    assert(drive.wheels.every((wheel) => wheel.grounded))

    let peakSpeed = 0
    let launchSpeed = 0
    let ticks = 0
    for (; ticks < 4200 && drive.status === 'running'; ticks++) {
      drive.step(true, false, 0, level === 4 && drive.x >= 460)
      assert(Number.isFinite(drive.y))
      if (ticks === 119) launchSpeed = drive.speed
      // Compare on the same clear approach. Later impacts and slope launches change the peak.
      if (drive.x < 14) peakSpeed = Math.max(peakSpeed, drive.speed)
    }

    return { drive, peakSpeed, launchSpeed }
  })

  for (const [index, [minimum, maximum]] of [
    [160, 230],
    [260, 340],
    [370, 450],
  ].entries()) {
    const { drive } = runs[index]
    assert.equal(drive.status, 'empty')
    assert(drive.x >= minimum && drive.x <= maximum, `level ${index + 1} stopped at ${drive.x} m`)
    assert.equal(drive.fuel, 0)
    const stoppedAt = drive.x
    drive.step(true, false)
    assert.equal(drive.x, stoppedAt)
  }

  assert.equal(runs[3].drive.status, 'finish')
  assert(runs[3].drive.x >= LENGTH && runs[3].drive.health > 0)

  for (let i = 1; i < runs.length; i++) {
    assert(runs[i].launchSpeed > runs[i - 1].launchSpeed)
    assert(runs[i].peakSpeed > runs[i - 1].peakSpeed)
    const previous = specs(i)
    const current = specs(i + 1)
    assert(current.acceleration > previous.acceleration)
    assert(current.speed > previous.speed)
    assert(current.torque > previous.torque)
  }
})

test('both wheels regain support after the ramps and suspension stays attached across the course', () => {
  const drive = new Drive(4)
  const ramps = [193, 246, 358].map((x) => ({ x, airborneTicks: 0, landed: false }))
  const contacts = new Set<number>()
  let greatestTravel = 0

  for (let tick = 0; tick < 4200 && drive.status === 'running'; tick++) {
    drive.step(true, false, 0, drive.x >= 460)

    for (const [index, wheel] of drive.wheels.entries()) {
      const offset = Vector.rotate({ x: wheel.x - drive.x, y: wheel.y - drive.y }, -drive.angle)
      greatestTravel = Math.max(greatestTravel, Math.abs(offset.y + AXLE_HEIGHT))
      assert(Math.abs(offset.x - AXLES[index]) < 0.30)
    }

    if (drive.wheels.every((wheel) => wheel.grounded)) contacts.add(Math.floor(drive.x / 50))
    for (const ramp of ramps) {
      if (drive.x < ramp.x || drive.x > ramp.x + 38) continue
      if (drive.y - height(drive.x) > 1.45 && drive.wheels.every((wheel) => !wheel.grounded))
        ramp.airborneTicks++
      if (ramp.airborneTicks > 15 && drive.wheels.every((wheel) => wheel.grounded)) ramp.landed = true
    }
  }

  for (const ramp of ramps) {
    assert(ramp.airborneTicks > 15 && ramp.landed, `ramp ${ramp.x} m`)
  }
  for (let sector = 0; sector < LENGTH / 50; sector++) {
    assert(contacts.has(sector), `both wheels should find support in sector ${sector}`)
  }
  assert(greatestTravel > 0.18 && greatestTravel < 0.66, `suspension travel ${greatestTravel}`)
})

test('static course uses category 1, tires and chassis use category 2 and sensors grant no support', () => {
  const drive = new Drive(4)
  const statics = Composite.allBodies(drive.engine.world).filter((body) => body.isStatic && !body.isSensor)
  assert(statics.length > 0 && statics.every((body) => body.collisionFilter.category === 1))
  assert([drive.chassis, ...drive.tires].every((body) => body.collisionFilter.category === 2))
  placeVehicle(drive, 9)
  const sensor = Bodies.rectangle(0, -7.95 * SCALE, 6 * SCALE, 0.24 * SCALE, {
    isStatic: true,
    isSensor: true,
  })
  Composite.add(drive.engine.world, sensor)
  let overlapping = false
  for (let tick = 0; tick < 20; tick++) {
    drive.step(true, false)
    overlapping ||= drive.engine.pairs.list.some((pair: Matter.Pair) => pair.isActive && pair.isSensor)
    assert(drive.wheels.every((wheel) => !wheel.grounded))
  }
  assert(overlapping)
})

test('tilt acts in both directions in the air, and throttle and brake do not rotate the chassis there', () => {
  const airAngle = (gas: boolean, brake: boolean, tilt: number) => {
    const drive = new Drive(4)
    placeVehicle(drive, 17)
    drive.step(false, false)
    for (let tick = 0; tick < 60; tick++) {
      drive.step(gas, brake, tilt)
      assert(drive.wheels.every((wheel) => !wheel.grounded))
      assert(Math.abs(Body.getAngularVelocity(drive.chassis)) <= 0.055)
    }
    return drive.angle
  }

  const level = airAngle(false, false, 0)
  assert(Math.abs(airAngle(true, false, 0) - level) < 0.001)
  assert(Math.abs(airAngle(false, true, 0) - level) < 0.001)
  assert(airAngle(false, false, 1) > level + 0.5)
  assert(airAngle(false, false, -1) < level - 0.5)

  const grounded = new Drive(4)
  for (let tick = 0; tick < 90; tick++) grounded.step(false, false, 1)
  assert(Math.abs(grounded.angle) < 0.03)
})

test('boost accelerates the vehicle for three seconds and disabled boost consumes no charge', () => {
  const boosted = new Drive(4)
  const cruising = new Drive(4)
  for (let tick = 0; tick < 180; tick++) {
    boosted.step(true, false, 0, true)
    cruising.step(true, false)
    assert(boosted.boosting)
    if (tick === 59) assert(boosted.speed > cruising.speed + 2)
  }
  assert.equal(boosted.boost, 0)
  boosted.step(true, false, 0, true)
  assert.equal(boosted.boosting, false)
  assert.equal(cruising.boost, 1)
  cruising.step(true, true, 0, true)
  assert.equal(cruising.boost, 1)
  assert.equal(cruising.boosting, false)
})

test('hard landings and rollovers damage the vehicle while a light landing does not', () => {
  const settle = (y: number, angle = 0) => {
    const drive = new Drive(4)
    placeVehicle(drive, y, angle)
    for (let tick = 0; tick < 180; tick++) drive.step(false, false)
    return drive
  }

  const easy = settle(2)
  const hard = settle(11)
  assert.equal(easy.health, 100)
  assert(hard.health >= 85 && hard.health < 98)
  assert(hard.wheels.every((wheel) => wheel.grounded))
  assert(settle(0.56, Math.PI).health <= 82)
})

test('concrete causes more damage and braking than rock without continuous damage from one contact', () => {
  const hit = (label: string, armor=false) => {
    const drive = new Drive(4,{...stock,armor})
    const block = Bodies.rectangle(8 * SCALE, -0.35 * SCALE, 2 * SCALE, 0.7 * SCALE, {
      isStatic: true,
      label,
    })
    Composite.add(drive.engine.world, block)
    for (const body of [drive.chassis, ...drive.tires]) Body.setVelocity(body, { x: 8, y: 0 })
    for (let tick = 0; tick < 20 && drive.health === 100; tick++) drive.step(true, false)
    const { speed, health } = drive
    for (let tick = 0; tick < 12; tick++) drive.step(true, false)
    assert.equal(drive.health, health)
    return { speed, health }
  }

  for (const kind of ['rock','wreck','concrete']) {
    const protectedHit=hit(kind,true)
    assert(protectedHit.health<100 && protectedHit.health>hit(kind).health,kind)
  }
  const rock = hit('rock')
  const concrete = hit('concrete')
  assert(rock.health < 100)
  assert(concrete.health + 10 < rock.health)
  assert(concrete.speed < rock.speed * 0.65)
})

test('critical health limits engine output, locks boost and stops the vehicle when exhausted', () => {
  const healthy = new Drive(4)
  const damaged = new Drive(4)
  damaged.health = 29
  for (let tick = 0; tick < 95; tick++) {
    healthy.step(true, false)
    damaged.step(true, false, 0, true)
  }
  assert(healthy.speed > damaged.speed + 3)
  assert.equal(damaged.boost, 1)
  assert.equal(damaged.boosting, false)

  damaged.health = 0
  damaged.step(true, false, 0, true)
  assert.equal(damaged.status, 'destroyed')
  assert.equal(damaged.speed, 0)
  const x = damaged.x
  damaged.step(true, false, 0, true)
  assert.equal(damaged.x, x)
})

test('holding the brake slows the truck before engaging reverse', () => {
  const drive = new Drive(2)
  for (let tick = 0; tick < 120; tick++) drive.step(true, false)
  assert(drive.speed > 8)

  for (let tick = 0; tick < 45; tick++) drive.step(false, true)
  assert(drive.speed > 0 && drive.speed < 3)

  for (let tick = 0; tick < 25; tick++) drive.step(false, true)
  const turningPoint = drive.x
  for (let tick = 0; tick < 45; tick++) drive.step(false, true)
  assert(drive.speed < -2)
  assert(drive.x < turningPoint - 1)
})

test('sustained reverse meets the start barrier and forward drive can leave it', () => {
  const drive = new Drive(4)
  for (let tick = 0; tick < 600; tick++) {
    drive.step(false, true)
    assert(drive.x > START_BARRIER.x)
    assert(drive.wheels.every((wheel) => wheel.x >= START_BARRIER.x + 0.4))
  }
  assert(drive.x < START_BARRIER.x + 3)
  assert(Math.abs(drive.speed) < 0.5)

  for (let tick = 0; tick < 180; tick++) drive.step(true, false)
  assert(drive.x > 0)
  assert(drive.speed > 5)
  assert.equal(drive.status, 'running')
})

test('during a real run wheels contact zombie parts and different rigs collide', () => {
  const d = new Drive(4)
  let wheelContacts = 0
  let groupContacts = 0
  Matter.Events.on(d.engine, 'collisionStart', ({ pairs }) => {
    const owner = (body: Matter.Body) =>
      d.encounters.actors.find((a) => a.limbs.length === 9 && (a.body === body || a.limbs.includes(body)))
    for (const { bodyA, bodyB } of pairs) {
      const a = owner(bodyA)
      const b = owner(bodyB)
      if ((a && d.tires.includes(bodyB)) || (b && d.tires.includes(bodyA))) wheelContacts++
      if (a && b && a !== b) groupContacts++
    }
  })
  for (let t = 0; t < 3000 && d.x < 240 && d.status === 'running'; t++) d.step(true, false)
  assert(wheelContacts > 0)
  assert(groupContacts > 0)
})

import {stock} from '../src/vehicle/equipment'
test('module mass, traction and central damage scaling',()=>{
 const base=new Drive(2), armor=new Drive(2,{...stock,armor:true}), heavy=new Drive(2,{...stock,wheels:true})
 assert.equal(armor.chassis.mass-base.chassis.mass,100)
 assert.equal(heavy.setup.grip,1.15)
 assert(heavy.tires[0].mass>base.tires[0].mass)
 for(const d of [base,armor,heavy]){
   assert.equal(d.setup.mass,d.chassis.mass+d.tires[0].mass*2)
   for(let i=0;i<80;i++)d.step(true,false)
   const after=d.encounters.afterStep.bind(d.encounters)
   d.encounters.afterStep=()=>{after();d.encounters.damage=20}
   d.step(false,false)
 }
 assert.equal(base.health,80)
 assert.equal(armor.health,85)
 assert(armor.speed<base.speed && heavy.speed>base.speed)
})


test('new runs begin without residual warm-up motion', () => {
  const drive = new Drive(4)
  for (const body of [drive.chassis, ...drive.tires]) {
    assert.equal(Body.getSpeed(body), 0)
    assert.equal(Body.getAngularVelocity(body), 0)
    assert.equal(body.force.x, 0)
    assert.equal(body.force.y, 0)
    assert.equal(body.torque, 0)
  }
  assert(drive.wheels.every((wheel) => wheel.angle === 0))
})

test('render pose interpolates between fixed physics ticks without mutating physics', () => {
  const drive = new Drive(4)
  const before = drive.renderPose(0)
  drive.step(true, false)
  const middle = drive.renderPose(0.5)
  const after = drive.renderPose(1)

  assert(after.x >= before.x)
  assert(Math.abs(middle.x - (before.x + after.x) / 2) < 1e-9)
  assert(Math.abs(middle.y - (before.y + after.y) / 2) < 1e-9)
  for (const [index, wheel] of middle.wheels.entries()) {
    assert(Math.abs(wheel.x - (before.wheels[index].x + after.wheels[index].x) / 2) < 1e-9)
    assert(Math.abs(wheel.y - (before.wheels[index].y + after.wheels[index].y) / 2) < 1e-9)
  }
  assert.equal(drive.x, after.x)
  assert.equal(drive.y, after.y)
})
