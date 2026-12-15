import { test } from 'node:test'
import assert from 'node:assert/strict'
import Matter from 'matter-js'
import { Encounters, PIVOT } from '../src/gameplay'
import { SCALE } from '../src/physics/dimensions'
import { height } from '../src/track'

function fixture() {
  const engine = Matter.Engine.create({ gravity: { x: 0, y: 0, scale: 0 } })
  const chassis = Matter.Bodies.rectangle(10 * SCALE, -(height(20) + 1) * SCALE, 72, 24)
  Matter.Composite.add(engine.world, chassis)
  const encounters = new Encounters(engine, chassis, [])
  function tick() {
    encounters.beforeStep()
    encounters.pulseStep()
    Matter.Engine.update(engine, 1000 / 120)
    Matter.Engine.update(engine, 1000 / 120)
    encounters.afterStep()
  }
  return { engine, chassis, encounters, tick }
}

test('pulse turns, travels from the pivot, releases the stance and credits each zombie once', () => {
  const { encounters, chassis, tick } = fixture()
  tick()
  assert(encounters.aim < 0 && encounters.aim > -0.1)
  assert.equal(encounters.bolts.length, 0)
  for (let i = 0; i < 10 && !encounters.bolts.length; i++) tick()
  const bolt = encounters.bolts[0]
  assert(bolt)
  assert(Math.abs(bolt.x - chassis.position.x / SCALE - PIVOT.x - Math.cos(encounters.aim) * 1.4) < 1e-6)
  assert(Math.abs(bolt.y + chassis.position.y / SCALE - PIVOT.y - Math.sin(encounters.aim) * 1.4) < 1e-6)
  assert.equal(encounters.kills, 0)
  for (let frame = 0; frame < 110; frame++) {
    tick()
    assert.equal(encounters.damage, 0)
    if (frame < 26) assert(!encounters.bolts.length || encounters.bolts[0] === bolt)
  }
  assert.equal(encounters.kills, 2)
  assert(encounters.actors.filter(a => a.hit).every(a => a.state === 'ragdoll' || a.state === 'fallen'))
  assert.equal(encounters.bolts.length, 0)
  assert.equal(encounters.aim, 0)
})

test('a thin solid surface stops pulses between frames, sensors do not', () => {
  const { engine, encounters, tick } = fixture()
  const wall = Matter.Bodies.rectangle(13.45 * SCALE, 0, 0.02 * SCALE, 100 * SCALE, { isStatic: true })
  Matter.Composite.add(engine.world, wall)
  for (let i = 0; i < 100; i++) {
    tick()
    assert(encounters.bolts.every(b => b.x < 13.45))
  }
  assert.equal(encounters.kills, 0)
  wall.isSensor = true
  for (let i = 0; i < 60; i++) tick()
  assert(encounters.kills > 0)
})

test('a missed pulse expires when the target leaves the active window', () => {
  const { chassis, encounters, tick } = fixture()
  for (let i = 0; i < 10 && !encounters.bolts.length; i++) tick()
  assert.equal(encounters.bolts.length, 1)
  Matter.Body.translate(chassis, { x: -40 * SCALE, y: 0 })
  for (let i = 0; i < 40; i++) tick()
  assert.equal(encounters.kills, 0)
  assert.equal(encounters.aim, 0)
  assert.equal(encounters.bolts.length, 0)
})


test('aim stays local to the tilted chassis and returns to neutral outside the arc', () => {
  const { chassis, encounters, tick } = fixture()
  Matter.Body.setAngle(chassis, 0.4)
  for (let i = 0; i < 12 && !encounters.bolts.length; i++) tick()
  const bolt = encounters.bolts[0]
  assert(bolt)
  assert(encounters.aim > 0)
  const c = Math.cos(chassis.angle)
  const s = Math.sin(chassis.angle)
  const x = chassis.position.x / SCALE + PIVOT.x * c + PIVOT.y * s
  const y = -chassis.position.y / SCALE - PIVOT.x * s + PIVOT.y * c
  assert(Math.abs(Math.atan2(bolt.y - y, bolt.x - x) - encounters.aim + chassis.angle) < 1e-6)
  Matter.Body.setAngle(chassis, Math.PI)
  for (let i = 0; i < 60; i++) tick()
  assert.equal(encounters.aim, 0)
  assert.equal(encounters.bolts.length, 0)
})
