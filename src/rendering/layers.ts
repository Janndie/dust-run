// Camera looks from +Z. Near tread sits on the lip of the road.
// Background is the sky canvas. Scenery stays beyond the far shoulder.
export const DEPTH = {
  scenery: -3.4,
  shoulder: -2.85,
  roadEdge: 0.82,
  side: 0.78,
  tire: 0.834,
  obstacle: 0.56,
  foreground: 1.65,
} as const
export const deck = [
  [DEPTH.shoulder, 0],
  [DEPTH.roadEdge, 0],
]
export const section = [
  [DEPTH.roadEdge, 0],
  [DEPTH.side, -0.16],
  [0.73, -0.42],
  [0.6, -0.87],
  [0.4, -1.35],
  [0.35, -4],
  [0.2, -24],
]
