import { LENGTH, sectors } from '../track'
import { modules, stock, enginePrices, type Mod, type Kit } from '../vehicle/equipment'
export type Progress = {
  owned: Kit
  equipped: Kit
  money: number
  level: number
  best: number
  runs: number
  wins: number
  total: number
  sound: boolean
}
export const initial: Progress = { owned: stock, equipped: stock, money: 0, level: 1, best: 0, runs: 0, wins: 0, total: 0, sound: true }
export const prices = enginePrices
export function changeModule(p: Progress, id: Mod) {
  if (!p.owned[id]) {
    if (p.money < modules[id].price) return false
    p.money -= modules[id].price
    p.owned = {...p.owned, [id]:true}
  } else p.equipped = {...p.equipped, [id]: !p.equipped[id]}
  return true
}
export function purchase(p: Progress) {
  const price = prices[p.level]
  if (!price || price > p.money) return false
  p.level++
  p.money -= price
  return true
}
export interface RunStats {
  kills: number
  loot: number
  cans: number
  health: number
}
export function settle(
  p: Progress,
  x: number,
  finish: boolean,
  stats: RunStats = { kills: 0, loot: 0, cans: 0, health: 100 },
) {
  const { kills, loot, cans, health } = stats
  const distance = finish ? LENGTH : Math.max(0, Math.min(LENGTH - 1, Math.floor(x)))
  const gates = sectors.slice(1).filter((s) => distance >= s.x).length
  const reward = 25 + distance + gates * 35 + kills * 8 + loot + (finish ? 250 : 0)
  p.runs++
  p.money += reward
  p.best = Math.max(distance, p.best)
  p.total += distance
  if (finish) p.wins++
  return { distance, gates, reward, finish, kills, loot, cans, health }
}
