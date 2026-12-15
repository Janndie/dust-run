import { ids } from '../vehicle/equipment'
import { initial, type Progress } from '../progression'
export const key = 'dust-run:v1'
export function load(): Progress {
  const p = { ...initial }
  try {
    const raw = JSON.parse(localStorage.getItem(key) ?? '{}')
    for (const k of ['money', 'level', 'best', 'runs', 'wins', 'total'] as const)
      if (Number.isSafeInteger(raw[k]) && raw[k] >= 0) p[k] = raw[k]
    p.level = Math.max(1, Math.min(4, p.level))
    p.best = Math.min(500, p.best)
    p.sound = raw.sound !== false
    for (const id of ids) if (raw.owned?.[id] === true) {
      p.owned = {...p.owned, [id]:true}
      if (raw.equipped?.[id] === true) p.equipped = {...p.equipped, [id]:true}
    }
  } catch {
    /* Private browsing or a corrupt save. */
  }
  return p
}
export function save(p: Progress) {
  try {
    localStorage.setItem(key, JSON.stringify(p))
    return true
  } catch {
    return false
  }
}
