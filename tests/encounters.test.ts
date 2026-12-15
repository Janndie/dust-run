import assert from 'node:assert/strict'
import { test } from 'node:test'
import Matter from 'matter-js'
import { Encounters, type Actor } from '../src/gameplay'
import { SCALE } from '../src/physics/dimensions'
import { height, obstacles } from '../src/track'

const { Bodies, Body, Composite, Engine } = Matter
const STEP = 1000 / 60
const zombies = (actor: Actor) => ['walker', 'crawler', 'heavy'].includes(actor.kind)

function fixture(x = 0, floor?: number, front = false) {
  const engine = Engine.create({ gravity: { x: 0, y: 1, scale: floor === undefined ? 0 : 0.00023544 } })
  const chassis = Bodies.rectangle(x * SCALE, -SCALE, 3.45 * SCALE, 0.87 * SCALE, {
    collisionFilter: { category: 2 },
  })
  Body.setMass(chassis, 1260)
  Composite.add(engine.world, chassis)
  if (floor !== undefined) {
    Composite.add(
      engine.world,
      Bodies.rectangle(x * SCALE, (-floor + 3) * SCALE, 90 * SCALE, 6 * SCALE, {
        isStatic: true,
      }),
    )
  }
  const encounters = new Encounters(engine, chassis, [], front ? chassis : undefined)
  const place = (x: number, y = 1) => {
    Body.setPosition(chassis, { x: x * SCALE, y: -y * SCALE })
    Body.setVelocity(chassis, { x: 0, y: 0 })
  }
  const tick = () => {
    encounters.beforeStep()
    Engine.update(engine, STEP / 2)
    Engine.update(engine, STEP / 2)
    encounters.afterStep()
  }
  return { engine, chassis, encounters, place, tick }
}

test('the encounter plan repeats and keeps a bounded active window over dense hordes', () => {
  function survey() {
    const { encounters, place } = fixture()
    const seen = new Map<number, { kind: Actor['kind']; x: number; w: number; y: number }>()
    for (let x = 0; x <= 500; x += 10) {
      place(x)
      encounters.beforeStep()
      encounters.afterStep()
      assert(encounters.actors.length < 30)
      for (const actor of encounters.actors) {
        const spot = {
          kind: actor.kind,
          x: actor.body.position.x / SCALE,
          w: actor.w,
          y: -actor.body.position.y / SCALE,
        }
        const before = seen.get(actor.id)
        if (before) assert.deepEqual(spot, before)
        else seen.set(actor.id, spot)
      }
    }
    return Array.from(seen.values())
  }

  const route = survey()
  assert.deepEqual(route, survey())
  const enemies = route.filter(({ kind }) => kind === 'walker' || kind === 'crawler' || kind === 'heavy')
  assert(enemies.length >= 40 && enemies.length <= 48)
  assert.equal(enemies.filter(({ x }) => x < 100).length, 3)
  assert.equal(enemies[0].x, 20)
  for (const [start, end] of [
    [219, 228],
    [320, 332],
    [449, 460],
  ]) {
    assert(enemies.filter(({ x }) => x >= start && x <= end).length >= 5)
  }
  for (const { x, w, y } of route) {
    assert(y > height(x))
    assert(obstacles.every((obstacle) => Math.abs(x - obstacle.x) > (w + obstacle.w) / 2))
  }
})

test('nearby zombies pursue the vehicle without the horde collapsing together', () => {
  const { encounters, tick } = fixture(212.5, height(221))
  const horde = encounters.actors.filter(
    (actor) => zombies(actor) && actor.body.position.x / SCALE >= 219 && actor.body.position.x / SCALE < 228,
  )
  const start = horde.map((actor) => actor.body.position.x / SCALE)
  const startPhase = horde[0].phase

  for (let i = 0; i < 180; i++) tick()

  const end = horde.map((actor) => actor.body.position.x / SCALE)
  assert(end[0] < start[0] - 0.4)
  assert.notEqual(horde[0].phase, startPhase)
  for (let i = 1; i < end.length; i++) assert(end[i] - end[i - 1] > 0.85, `${end}`)
})

test('a physical zombie hit slows the vehicle and creates one ragdoll that expires', () => {
  const { chassis, encounters, engine, place, tick } = fixture()
  const target = encounters.actors.find(zombies)!
  const activeBody = target.body
  place(17.8, 1)
  Body.setVelocity(chassis, { x: 5, y: 0 })
  tick()

  assert.equal(encounters.kills, 1)
  assert(encounters.damage > 0)
  assert(Body.getVelocity(chassis).x < 5)
  assert.equal(target.hit, true)
  assert.equal(target.state, 'hit')
  assert.equal(target.limbs.length, 9)
  assert.equal(
    Composite.allConstraints(engine.world).filter((joint) => target.limbs.includes(joint.bodyB!)).length,
    9,
  )
  assert.equal(target.body, activeBody)
  assert(Body.getVelocity(target.body).x > 0)

  place(27, 3)
  tick()
  assert.equal(encounters.damage, 0)
  assert.equal(target.state, 'ragdoll')
  for (let i = 0; i < 196; i++) tick()
  assert(!encounters.actors.includes(target))
  assert.equal(target.state, 'removed')
  assert(!Composite.allConstraints(engine.world).some((joint) => target.limbs.includes(joint.bodyB!)))
  for (const body of [target.body, ...target.limbs]) {
    assert(!Composite.allBodies(engine.world).includes(body))
  }

  place(90, 4)
  tick()
  place(20, 1)
  tick()
  assert.equal(encounters.kills, 1)
  assert(!encounters.actors.some((actor) => actor.id === target.id))
})

test('crates shatter into light debris and barrels tumble without repeated credit', () => {
  const { chassis, encounters, place, tick } = fixture()
  const crate = encounters.actors.find((actor) => actor.kind === 'crate')!
  place(crate.body.position.x / SCALE - 2.2, -crate.body.position.y / SCALE)
  Body.setVelocity(chassis, { x: 5, y: 0 })
  tick()

  assert.equal(encounters.broken, 1)
  assert(!encounters.actors.includes(crate))
  const debris = encounters.actors.filter((actor) => actor.kind === 'fragment')
  assert.equal(debris.length, 5)
  assert(debris.every((actor) => actor.body.mass < 2))

  place(84, height(84) + 1)
  tick()
  const barrel = encounters.actors.find((actor) => actor.kind === 'barrel')!
  place(barrel.body.position.x / SCALE - 2.15, -barrel.body.position.y / SCALE)
  Body.setVelocity(chassis, { x: 5, y: 0 })
  tick()

  assert.equal(encounters.barrels, 1)
  assert.notEqual(Body.getAngularVelocity(barrel.body), 0)
  place(barrel.body.position.x / SCALE + 3, -barrel.body.position.y / SCALE)
  Body.setVelocity(chassis, { x: -5, y: 0 })
  tick()
  assert.equal(encounters.barrels, 1)
  assert.equal(encounters.damage, 0)
})

test('elevated pickups require real collision and credit fuel and loot only once', () => {
  const { encounters, place, tick } = fixture(190)
  const fuel = encounters.actors.find((actor) => actor.kind === 'fuel')!
  const x = fuel.body.position.x / SCALE
  place(x, height(x) + 1.2)
  tick()
  assert.equal(encounters.cans, 0)
  assert.equal(fuel.hit, false)
  place(x, -fuel.body.position.y / SCALE)
  tick()
  assert.equal(encounters.cans, 1)
  assert.equal(encounters.refuel, 0.06)
  assert.equal(fuel.hit, true)
  tick()
  assert.equal(encounters.refuel, 0)

  place(140, height(140) + 3)
  tick()
  place(x, -fuel.body.position.y / SCALE)
  tick()
  assert.equal(encounters.cans, 1)
  const cash = encounters.actors.find((actor) => actor.kind === 'cash')!
  place(cash.body.position.x / SCALE, -cash.body.position.y / SCALE)
  tick()
  const loot = encounters.loot
  assert(loot > 0)
  tick()
  assert.equal(encounters.loot, loot)
})

test('stronger contacts and a front implement give more lift, with protection from the implement', () => {
  function strike(speed: number, front = false) {
    const { chassis, encounters, place, tick } = fixture(0, undefined, front)
    const target = encounters.actors.find(zombies)!
    assert.equal(target.state, 'idle')
    const parts = [target.body, ...target.limbs]
    const positions = parts.map((part) => ({ ...part.position }))
    place(18, 1)
    Body.setVelocity(chassis, { x: speed, y: 0 })
    tick()
    assert.equal(encounters.kills, 1)
    assert.equal(encounters.impulses.length, 1)
    const impulse = encounters.impulses[0]
    assert(impulse.x > 18 && impulse.x < 21 && impulse.y > 0)
    for (const [i, part] of parts.entries()) {
      assert.equal(part, i ? target.limbs[i - 1] : target.body)
      assert(Matter.Vector.magnitude(Matter.Vector.sub(part.position, positions[i])) < SCALE * 0.6)
    }
    return { ...impulse, damage: encounters.damage }
  }
  const weak = strike(0.7)
  const strong = strike(7)
  const protectedHit = strike(7, true)
  assert(strong.dx > weak.dx && strong.dy > weak.dy)
  assert(strong.damage > weak.damage)
  assert(protectedHit.dy > strong.dy)
  assert(protectedHit.damage < strong.damage)
})

for (const count of [5, 10]) {
  test(`contact with a group of ${count} keeps limbs finite and cleans up the physical window`, () => {
    const start = 454
    const floor = height(start)
    const { encounters, chassis, tick, place, engine } = fixture(start, floor)
    place(start, floor + 0.85)
    const group = encounters.actors.filter(zombies).slice(0, count)
    assert.equal(group.length, count)
    // Pack exactly this many complete rigs onto a level test lane.
    for (const [i, actor] of group.entries()) {
      const dx = (start + 3 + i * 1.42) * SCALE - actor.body.position.x
      const rig = Composite.allBodies(engine.world).filter(
        (part) => part.collisionFilter.group === actor.body.collisionFilter.group,
      )
      const bottom = Math.max(...rig.map((part) => part.bounds.max.y))
      for (const part of rig) Body.translate(part, { x: dx, y: -floor * SCALE - bottom })
    }
    const seen = new Set<Actor>()
    let peak = 0
    for (let i = 0; i < 240 && seen.size < count; i++) {
      Body.setVelocity(chassis, { x: 7, y: Body.getVelocity(chassis).y })
      tick()
      for (const actor of encounters.actors.filter(zombies)) {
        if (actor.hit && group.includes(actor)) seen.add(actor)
        for (const part of [actor.body, ...actor.limbs]) {
          assert(Number.isFinite(part.position.x + part.position.y + part.angle))
          peak = Math.max(peak, Body.getSpeed(part))
        }
      }
    }
    assert.equal(seen.size, count)
    assert(peak < 24, `peak speed ${peak}`)
    place(600, 5)
    tick()
    assert.equal(Composite.allConstraints(engine.world).length, 0)
    assert.equal(Composite.allBodies(engine.world).length, 2)
  })
}

test('a grounded ragdoll settles, then releases all its bodies and debug vectors', () => {
  const floor = height(20)
  const { encounters, chassis, tick, place, engine } = fixture(0, floor)
  const target = encounters.actors.find(zombies)!
  place(18, floor + 1)
  Body.setVelocity(chassis, { x: 2, y: 0 })
  tick()
  assert.equal(target.state, 'hit')
  place(19, floor + 5)
  let settled = false
  for (let i = 0; i < 196; i++) {
    tick()
    if (encounters.actors.some((actor) => actor.id === target.id && actor.state === 'fallen')) settled = true
  }
  assert(settled)
  assert.equal(target.state, 'removed')
  assert.equal(encounters.impulses.length, 0)
  assert(!Composite.allBodies(engine.world).includes(target.body))
})
