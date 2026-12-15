import assert from 'node:assert/strict'
import { test } from 'node:test'
import { initial, prices, purchase, settle, type Progress } from '../src/progression'
import { key, load, save } from '../src/storage'
import { Drive } from '../src/physics'
import { LENGTH } from '../src/track'

function memoryStorage() {
  const values = new Map<string, string>()
  return {
    getItem(name: string) {
      return values.get(name) ?? null
    },
    setItem(name: string, value: string) {
      values.set(name, String(value))
    },
  }
}

function withStorage<T>(storage: ReturnType<typeof memoryStorage>, run: () => T): T {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage })
  try {
    return run()
  } finally {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous)
    else Reflect.deleteProperty(globalThis, 'localStorage')
  }
}

test('settle awards distance, gate, kill, loot and finish rewards and updates progress', () => {
  const progress = { ...initial }
  assert.deepEqual(settle(progress, 249.9, false, { kills: 2, loot: 17, health: 73, cans: 1 }), {
    distance: 249,
    gates: 2,
    reward: 377,
    finish: false,
    kills: 2,
    loot: 17,
    health: 73,
    cans: 1,
  })
  assert.equal(progress.money, 377)
  assert.equal(progress.runs, 1)
  assert.equal(progress.total, 249)
  assert.equal(progress.best, 249)
  assert.equal(progress.wins, 0)

  assert.deepEqual(settle(progress, 0, true), {
    distance: LENGTH,
    gates: 4,
    reward: 915,
    finish: true,
    kills: 0,
    loot: 0,
    health: 100,
    cans: 0,
  })
  assert.equal(progress.money, 1292)
  assert.equal(progress.runs, 2)
  assert.equal(progress.total, 749)
  assert.equal(progress.best, LENGTH)
  assert.equal(progress.wins, 1)
})

test('settle clamps unfinished distances and still rewards a zero-distance run', () => {
  const progress = { ...initial }
  assert.deepEqual(settle(progress, -10, false), {
    distance: 0,
    gates: 0,
    reward: 25,
    finish: false,
    kills: 0,
    loot: 0,
    health: 100,
    cans: 0,
  })
  assert.deepEqual(settle(progress, LENGTH + 50, false), {
    distance: 499,
    gates: 4,
    reward: 664,
    finish: false,
    kills: 0,
    loot: 0,
    health: 100,
    cans: 0,
  })
  assert.equal(progress.best, LENGTH - 1)
  assert.equal(progress.total, LENGTH - 1)
})

test('purchase rejects insufficient funds without changing progress and charges exact prices', () => {
  assert.deepEqual(prices.slice(1), [210, 410, 660])
  const progress = { ...initial, level: 2, money: prices[2] - 1 }
  const before = { ...progress }
  assert.equal(purchase(progress), false)
  assert.deepEqual(progress, before)

  progress.money++
  assert.equal(purchase(progress), true)
  assert.equal(progress.level, 3)
  assert.equal(progress.money, 0)
})

test('save and load round-trip through a test localStorage and recover invalid data safely', () => {
  const storage = memoryStorage()
  withStorage(storage, () => {
    const progress: Progress = {
      ...initial, money: 789,
      level: 3,
      best: 410,
      runs: 8,
      wins: 2,
      total: 1800,
      sound: false,
    }
    assert.equal(save(progress), true)
    assert.equal(storage.getItem(key), JSON.stringify(progress))
    assert.deepEqual(load(), progress)

    storage.setItem(
      key,
      JSON.stringify({ money: -1, level: 99, best: 900, runs: 1.5, wins: 1, total: 20, sound: false }),
    )
    assert.deepEqual(load(), { ...initial, level: 4, best: LENGTH, wins: 1, total: 20, sound: false })
    storage.setItem(key, '{broken')
    assert.deepEqual(load(), initial)
  })
})

test('four real runs settle and fund purchases up to the maximum level', () => {
  const progress = { ...initial }
  const run = (level: number) => {
    const drive = new Drive(level)
    let maxX = drive.x
    for (let tick = 0; tick < 4500 && drive.status === 'running'; tick++) {
      drive.step(true, false, 0, drive.x >= 460)
      maxX = Math.max(maxX, drive.x)
    }
    assert.notEqual(drive.status, 'running', `level ${level} run should end`)
    return settle(progress, maxX, drive.status === 'finish', {
      kills: drive.encounters.kills,
      loot: drive.encounters.loot,
      cans: drive.encounters.cans,
      health: drive.health,
    })
  }

  const first = run(1)
  assert.equal(first.finish, false)
  assert.equal(first.reward, 25 + first.distance + first.gates * 35 + 8 * first.kills + first.loot)
  assert(progress.money >= prices[1])
  assert.equal(purchase(progress), true)
  assert.equal(progress.level, 2)

  const second = run(2)
  assert.equal(second.finish, false)
  assert.equal(second.reward, 25 + second.distance + second.gates * 35 + 8 * second.kills + second.loot)
  assert.equal(progress.money >= prices[2], true)
  assert(progress.money >= prices[2])
  assert.equal(purchase(progress), true)
  assert.equal(progress.level, 3)

  const third = run(3)
  assert.equal(third.finish, false)
  assert.equal(
    third.reward,
    25 + third.distance + third.gates * 35 + 8 * third.kills + third.loot + (third.finish ? 250 : 0),
  )
  assert(progress.money >= prices[3])
  assert.equal(purchase(progress), true)
  assert.equal(progress.level, 4)
  const fourth = run(4)
  assert.equal(fourth.finish, true)
  assert.equal(fourth.reward, 25 + fourth.distance + fourth.gates * 35 + 8 * fourth.kills + fourth.loot + 250)
  assert.equal(purchase(progress), false)
  assert.equal(progress.runs, 4)
  assert.equal(
    progress.wins,
    Number(first.finish) + Number(second.finish) + Number(third.finish) + Number(fourth.finish),
  )
})

import { changeModule } from '../src/progression'
import { modules, ids, stock } from '../src/vehicle/equipment'
test('legacy save migrates, purchase is separate, removal and refit are free',()=>{
 const storage=memoryStorage()
 withStorage(storage,()=>{
   const old={money:2000,level:3,best:389,runs:7,wins:0,total:1430,sound:false}
   storage.setItem(key,JSON.stringify(old))
   const p=load()
   assert.deepEqual(p,{...old,owned:stock,equipped:stock})
   for(const id of ids){
     const money=p.money
     assert(!changeModule({...p,money:modules[id].price-1},id))
     assert(changeModule(p,id))
     assert(!p.equipped[id] && p.owned[id])
     for(const installed of [true,false,true]){
       assert(changeModule(p,id))
       save(p)
       assert.equal(load().equipped[id],installed)
       assert.equal(p.money,money-modules[id].price)
     }
   }
   assert.deepEqual(load(),p)
 })
})

