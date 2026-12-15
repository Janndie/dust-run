import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Mesh } from 'three'
import { Drive } from '../src/physics'
import { RADIUS, AXLES } from '../src/physics/dimensions'
import { Vehicle } from '../src/vehicle'
import { DEPTH, deck, section } from '../src/rendering/layers'

test('actual tread vertices, deck and side wall share a single contact envelope', () => {
  const model = new Vehicle(),
    d = new Drive(4)
  assert(Math.max(...deck.concat(section).map((p) => p[0])) <= DEPTH.tire)
  assert.deepEqual(deck.at(-1), section[0])
  assert(section.slice(1).every((p) => p[1] < 0))
  const axles = ['Rear wheels', 'Front wheels'].map((name) => model.root.getObjectByName(name)!)
  let outer = 0
  axles[0].traverse((o) => {
    if (!(o instanceof Mesh)) return
    const p = o.geometry.getAttribute('position')
    for (let i = 0; i < p.count; i++) outer = Math.max(outer, Math.hypot(p.getX(i), p.getY(i)))
  })
  assert(Math.abs(outer - RADIUS) < 0.0001, 'visible tread radius ' + outer)
  let maxX = 0
  for (let i = 0; i < 3600 && d.status === 'running'; i++) {
    d.step(true, false)
    maxX = Math.max(maxX, d.x)
    model.update(d)
    axles.forEach((axle, k) => {
      assert.equal(axle.position.x, d.wheels[k].x)
      assert.equal(axle.position.y, d.wheels[k].y)
      assert.equal(axle.rotation.z, d.wheels[k].angle)
    })
  }
  assert(maxX > 200)
})
import Matter from 'matter-js'
import { SCALE } from '../src/physics/dimensions'
import { ram } from '../src/vehicle/equipment'
import { height } from '../src/track'
test('ram contacts below, near torso, from above and at rest use actual compound parts', () => {
  function strike(x: number, y: number, vx: number, vy: number) {
    const d = new Drive(3)
    for (const b of [d.chassis, ...d.tires]) {
      Matter.Body.translate(b, { x: x * SCALE, y: (d.y - y) * SCALE })
      Matter.Body.setVelocity(b, { x: (vx * SCALE) / 60, y: (vy * SCALE) / 60 })
    }
    let hits: number[] = []
    Matter.Events.on(d.engine, 'collisionStart', ({ pairs }) => {
      for (const p of pairs) if ([p.bodyA, p.bodyB].includes(d.front)) hits.push(p.collision.supports[0]?.y)
    })
    for (let i = 0; i < 12 && !d.encounters.kills; i++) d.step(false, false)
    assert(hits.length > 0)
    assert.equal(d.front.parent, d.chassis)
    assert.equal(d.chassis.mass, 1050 + ram.mass)
    for (const [u, v] of ram.profile) {
      const target = Matter.Vector.add(
        d.chassis.position,
        Matter.Vector.rotate({ x: u * SCALE, y: -v * SCALE }, d.chassis.angle),
      )
      assert(d.front.vertices.some((p) => Math.hypot(p.x - target.x, p.y - target.y) < 0.001))
    }
    return d.encounters.impulses[0]
  }
  const low = strike(16, 0.73, 15, 0),
    mid = strike(16, 1.31, 15, 0)
  assert(low.dy > 0 && mid.dy > 0 && low.y < mid.y)
  assert(strike(17.35, 2.3, 0, 20).dy <= 0)
  assert.equal(strike(16.55, 1.04, 0, 0), undefined)
})
test('actual wheel clearance across downhill seams, ramps, rubble and landing', () => {
  const d = new Drive(4)
  let min = Infinity,
    sampleCount = 0
  for (let i = 0; i < 4200 && d.status === 'running'; i++) {
    d.step(true, false, 0, d.x >= 460)
    for (const w of d.wheels) {
      min = Math.min(min, w.y - height(w.x))
      sampleCount++
    }
  }
  assert(sampleCount > 3000 && d.x > 475)
  assert(min > RADIUS - 0.035, 'minimum wheel height ' + min)
})

test('startup and retry retain longitudinal alignment in Matter and Three', () => {
  const model = new Vehicle()
  for (const level of [1,4,4]) {
    const d = new Drive(level)
    for (let i=0;i<=180;i++) {
      model.update(d)
      d.tires.forEach((t,j)=>{
        const expected = AXLES[j]
        assert(Math.abs(d.initialAxles[j]-expected)<1e-6)
        const axle=model.root.getObjectByName(j?'Front wheels':'Rear wheels')!
        assert.equal(axle.position.x,t.position.x/SCALE)
        assert.equal(axle.position.y,-t.position.y/SCALE)
        const local=Matter.Vector.rotate(Matter.Vector.sub(t.position,d.chassis.position),-d.chassis.angle)
        assert(Math.abs(local.x/SCALE-expected)<(i?0.10:0.01))
      })
      d.step(true,false)
    }
  }
})


test('all eight kits keep physical and visible wheel centres aligned on launch',()=>{
  const model=new Vehicle()
  for(let mask=0;mask<8;mask++){
    const kit={armor:!!(mask&1),wheels:!!(mask&2),turret:!!(mask&4)}
    const d=new Drive(4,kit)
    for(let i=0;i<=180;i++){
      model.update(d)
      for(const [j,tire] of d.tires.entries()){
        const a=model.root.getObjectByName(j?'Front wheels':'Rear wheels')!
        assert.equal(a.position.x,tire.position.x/SCALE)
        assert.equal(a.position.y,-tire.position.y/SCALE)
        const offset=Matter.Vector.rotate(Matter.Vector.sub(tire.position,d.chassis.position),-d.chassis.angle)
        assert(Math.abs(offset.x/SCALE-AXLES[j])<(i?0.15:0.01))
        assert.equal(tire.circleRadius,RADIUS*SCALE)
      }
      d.step(true,false)
    }
    assert.equal(model.root.getObjectByName('Armor')!.visible,kit.armor)
    assert.equal(model.root.getObjectByName('Turret')!.visible,kit.turret)
    const heavy=model.root.getObjectByName('Heavy')!
    assert.equal(heavy.visible,kit.wheels)
    let r=0
    heavy.traverse(o=>{
      if(!(o instanceof Mesh))return
      const p=o.geometry.getAttribute('position')
      for(let j=0;j<p.count;j++)r=Math.max(r,Math.hypot(p.getX(j),p.getY(j)))
    })
    assert(Math.abs(r-RADIUS)<1e-5)
  }
})
