export interface Point {
  x: number
  y: number
}

export interface Obstacle {
  x: number
  y: number
  w: number
  h: number
  kind: 'rock' | 'metal' | 'wreck' | 'concrete'
}

export const sectors = [
  { x: 0, name: 'OUTSKIRTS', title: 'Окраина' },
  { x: 100, name: 'WRECK YARD', title: 'Свалка' },
  { x: 200, name: 'COLLAPSED HIGHWAY', title: 'Обвал шоссе' },
  { x: 300, name: 'DEAD FACTORY', title: 'Мёртвый завод' },
  { x: 420, name: 'EVACUATION POINT', title: 'Эвакуация' },
]
export function sectorAt(x: number) {
  return sectors.reduce((s, item) => (x >= item.x ? item : s), sectors[0])
}
export const LENGTH = 500
export const START_BARRIER = { x: -9, width: 1, height: 3.2 }

const terrain = [
  [-30, 0],
  [32, 0],
  [45, 1.2],
  [64, 6.4],
  [73, 7.6],
  [84, 5.8],
  [103, -0.2],
  [114, -1.4],
  [125, -0.8],
  [133, 0.1],
  [140, -0.4],
  [148, 0.5],
  [153, 0.15],
  [162, 1.2],
  [174, 1.7],
  [183, 2.2],
  [190, 3.6],
  [193, 4.45],
  [197, 2.7],
  [207, -0.1],
  [221, -0.2],
  [233, 1.4],
  [239, 2.2],
  [243, 3.22],
  [246, 4.44],
  [249, 2.27],
  [254, 0.35],
  [260, 0.28],
  [274, 0.1],
  [286, -0.4],
  [301, 0.9],
  [312, 1],
  [323, 1.65],
  [331, 1.7],
  [343, 1.3],
  [349, 1.7],
  [355, 3.3],
  [358, 4.3],
  [362, 2.4],
  [375, 0.1],
  [392, 0],
  [401, -0.25],
  [415, 0.1],
  [426, 0.75],
  [429, 0.47],
  [432, 1.1],
  [445, 4.1],
  [461, 9.8],
  [477, 15.2],
  [484, 16.97],
  [486, 16.74],
  [488, 17.4],
  [502, 17.8],
  [529, 17.8],
].map(([x, y]) => ({ x, y }))

const slopes = terrain.slice(1).map(({ x, y }, index) => {
  const previous = terrain[index]
  return (y - previous.y) / (x - previous.x)
})

function tangent(index: number): number {
  const left = slopes[index - 1] ?? 0
  const right = slopes[index] ?? 0
  if (left * right <= 0) return 0
  return 2 / (1 / left + 1 / right)
}

function interpolate(index: number, x: number): number {
  const start = terrain[index]
  const end = terrain[index + 1]
  const width = end.x - start.x
  const t = (x - start.x) / width
  const left = [193, 246, 358].includes(start.x) ? slopes[index] : tangent(index)
  const right = [193, 246, 358].includes(end.x) ? slopes[index] : tangent(index + 1)
  return (
    (2 * t ** 3 - 3 * t ** 2 + 1) * start.y +
    (t ** 3 - 2 * t ** 2 + t) * width * left +
    (-2 * t ** 3 + 3 * t ** 2) * end.y +
    (t ** 3 - t ** 2) * width * right
  )
}

export const points: Point[] = terrain.slice(0, -1).flatMap((start, index) => {
  const end = terrain[index + 1]
  const segments = Math.ceil((end.x - start.x) / 2)
  return Array.from({ length: segments }, (_, segment) => {
    const x = start.x + ((end.x - start.x) * segment) / segments
    return { x, y: interpolate(index, x) }
  })
})
points.push(terrain[terrain.length - 1])

export function height(x: number): number {
  if (x <= points[0].x) return points[0].y
  if (x >= points[points.length - 1].x) return points[points.length - 1].y

  let left = 0
  let right = points.length - 1
  while (right - left > 1) {
    const middle = (left + right) >>> 1
    if (points[middle].x <= x) left = middle
    else right = middle
  }
  const a = points[left]
  const b = points[right]
  return a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x)
}

const debris: Array<[number, number, number, Obstacle['kind']]> = [
  [43, 1.58, 0.23, 'rock'],
  [78, 2.15, 0.31, 'rock'],
  [109, 4.65, 0.83, 'wreck'],
  [132, 3.2, 0.36, 'metal'],
  [157, 4.95, 1.04, 'wreck'],
  [178, 2.38, 0.48, 'rock'],
  [214, 3.12, 0.48, 'metal'],
  [230, 2.74, 0.61, 'rock'],
  [269, 5.1, 1.08, 'wreck'],
  [288, 3.3, 0.54, 'metal'],
  [315, 3.1, 0.65, 'concrete'],
  [338, 3.4, 0.55, 'metal'],
  [376, 3.35, 0.72, 'concrete'],
  [394, 5.2, 1.08, 'wreck'],
  [410, 3.2, 0.68, 'concrete'],
  [438, 2.84, 0.75, 'rock'],
  [467, 4.9, 1.24, 'wreck'],
  [482, 3.1, 0.61, 'concrete'],
]

export const obstacles: Obstacle[] = debris.map(([x, w, h, kind]) => ({
  x,
  y: Math.min(height(x - w / 2), height(x), height(x + w / 2)) - 0.06,
  w,
  h,
  kind,
}))

const profiles: Record<Obstacle['kind'], ReadonlyArray<readonly [number, number]>> = {
  concrete: [
    [-0.5, 0],
    [0.5, 0],
    [0.28, 0.9],
    [0.19, 1],
    [-0.17, 1],
    [-0.32, 0.75],
  ],
  rock: [
    [-0.5, 0],
    [0.5, 0],
    [0.37, 0.48],
    [0.13, 1],
    [-0.15, 0.92],
    [-0.37, 0.53],
  ],
  metal: [
    [-0.5, 0],
    [0.5, 0],
    [0.25, 1],
    [-0.24, 1],
  ],
  wreck: [
    [-0.5, 0],
    [0.5, 0],
    [0.37, 0.43],
    [0.11, 1],
    [-0.12, 1],
  ],
}

export function obstacleProfile(obstacle: Obstacle): Point[] {
  return profiles[obstacle.kind].map(([x, y]) => ({
    x: obstacle.x + x * obstacle.w,
    y: obstacle.y + y * obstacle.h,
  }))
}
