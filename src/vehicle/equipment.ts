// Local vertices in the vehicle frame, metres, Y up. Same silhouette in both engines.
export interface Equipment {
  name: string
  slot: 'front' | 'frame' | 'wheels' | 'boost'
  mass: number
  speedFactor: number
  damageFactor: number
  profile: readonly (readonly [number, number])[]
}
export const ram: Equipment = {
  name: 'WASTELAND RAM',
  slot: 'front',
  mass: 58,
  speedFactor: 0.98,
  damageFactor: 0.67,
  profile: [
    [2.24, 0.44],
    [2.43, 0.5],
    [3.04, -0.2],
    [2.72, -0.34],
    [2.42, -0.33],
  ],
}

export const modules = {
  wheels: { name: 'HEAVY DUTY WHEELS', price: 240, mass: 36, grip: 1.15, damping: 1.14 },
  armor: { name: 'REINFORCED FRAME', price: 520, mass: 100, protection: 0.75 },
  turret: { name: 'ROOF TURRET', price: 880, mass: 64 },
}
export type Mod = keyof typeof modules
export type Kit = Record<Mod, boolean>
export const stock: Kit = Object.freeze({ armor: false, turret: false, wheels: false })
export const ids = Object.keys(modules) as Mod[]
export const enginePrices = [0,210,410,660]
export function configuration(kit: Kit) {
  const chassis = 1050 + ram.mass + (kit.armor ? modules.armor.mass : 0) + (kit.turret ? modules.turret.mass : 0)
  const wheel = 105 + (kit.wheels ? modules.wheels.mass/2 : 0)
  return { chassis, wheel, mass: chassis + wheel*2, grip: kit.wheels ? modules.wheels.grip : 1,
    damping: kit.wheels ? modules.wheels.damping : 1, damageFactor: kit.armor ? modules.armor.protection : 1 }
}
