import {
  BoxGeometry,
  BufferGeometry,
  Color,
  CylinderGeometry,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  Shape,
  ShapeUtils,
  TorusGeometry,
  Vector2,
  Vector3,
} from 'three'
import { ram, type Kit } from './equipment'
import { RADIUS, AXLES, AXLE_HEIGHT } from '../physics/dimensions'
import { DEPTH } from '../rendering/layers'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

type Point = readonly [number, number, number]
type ProfilePoint = readonly [number, number]
type WheelPose = { x: number; y: number; angle: number }
type VehiclePose = { x: number; y: number; angle: number; wheels: WheelPose[]; kit?: Kit; aim?: number }

const palette = {
  shadow: 0x191b1b,
  rubber: 0x252423,
  tread: 0x38332c,
  treadLight: 0x454037,
  sandRubber: 0x554738,
  iron: 0x373c3b,
  steel: 0x5c6461,
  silver: 0xada491,
  cream: 0xf2dfba,
  white: 0xffecd0,
  sill: 0x743918,
  side: 0xc67426,
  gold: 0xeaa746,
  hood: 0xf0a43b,
  top: 0xf6bf60,
  darkPaint: 0x9b4d23,
  primer: 0x613e29,
  accent: 0x283d39,
  glass: 0x254b48,
  glassDark: 0x102f30,
  glassLight: 0x527977,
  glassShine: 0x91a8a3,
  red: 0xb83c24,
  amber: 0xff993b,
  canvas: 0x6f7256,
  rope: 0xb8a07a,
}

const materials = {
  pulse: new MeshStandardMaterial({
    vertexColors: true,
    emissive: 0x35efff,
    emissiveIntensity: 1.8,
  }),
  matte: new MeshStandardMaterial({ vertexColors: true, roughness: 0.83 }),
  metal: new MeshStandardMaterial({ vertexColors: true, roughness: 0.52, metalness: 0.47 }),
  glass: new MeshStandardMaterial({ vertexColors: true, roughness: 0.26, metalness: 0.19 }),
  lamp: new MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.32,
    emissive: 0xffb277,
    emissiveIntensity: 0.34,
  }),
}

type Finish = keyof typeof materials

const axisY = new Vector3(0, 1, 0)
const axisX = new Vector3(1, 0, 0)
const axisZ = new Vector3(0, 0, 1)

class Parts {
  private readonly batches = new Map<Finish, BufferGeometry[]>()

  add(geometry: BufferGeometry, color: number, finish: Finish = 'matte'): void {
    const triangles = geometry.index ? geometry.toNonIndexed() : geometry
    const result = new BufferGeometry()
    for (const name of ['position', 'normal']) {
      result.setAttribute(name, triangles.getAttribute(name))
    }
    const tint = new Color(color)
    const colors = new Float32Array(result.getAttribute('position').count * 3)
    for (let offset = 0; offset < colors.length; offset += 3) {
      tint.toArray(colors, offset)
    }
    result.setAttribute('color', new Float32BufferAttribute(colors, 3))
    const batch = this.batches.get(finish) ?? []
    batch.push(result)
    this.batches.set(finish, batch)
    if (triangles !== geometry) triangles.dispose()
    geometry.dispose()
  }

  box(at: Point, size: Point, color: number, finish: Finish = 'matte', rotation = 0): void {
    const shape = new BoxGeometry(...size)
    if (rotation) shape.rotateZ(rotation)
    this.add(shape.translate(...at), color, finish)
  }

  chamfer(at: Point, size: Point, bevel: number, color: number, finish: Finish = 'matte'): void {
    const [width, height, depth] = size
    const outline = new Shape()
    outline.moveTo(-width / 2 + bevel, -height / 2 + bevel)
    outline.lineTo(width / 2 - bevel, -height / 2 + bevel)
    outline.lineTo(width / 2 - bevel, height / 2 - bevel)
    outline.lineTo(-width / 2 + bevel, height / 2 - bevel)
    outline.closePath()
    const mesh = new ExtrudeGeometry(outline, {
      depth: depth - 2 * bevel,
      bevelSize: bevel,
      bevelThickness: bevel,
      bevelSegments: 1,
      steps: 1,
    })
    this.add(mesh.translate(at[0], at[1], at[2] - depth / 2 + bevel), color, finish)
  }

  rod(from: Point, to: Point, radius: number, color: number, finish: Finish = 'matte', sides = 8): void {
    const start = new Vector3(...from)
    const end = new Vector3(...to)
    const direction = end.clone().sub(start)
    const rotation = new Quaternion().setFromUnitVectors(axisY, direction.clone().normalize())
    const model = new Matrix4().compose(start.lerp(end, 0.5), rotation, new Vector3(1, 1, 1))
    const geometry = new CylinderGeometry(radius, radius, direction.length(), sides)
    this.add(geometry.applyMatrix4(model), color, finish)
  }

  disc(
    at: Point,
    radius: number,
    depth: number,
    axis: Vector3,
    color: number,
    finish: Finish = 'matte',
    sides = 16,
  ): void {
    const half = axis.clone().multiplyScalar(depth / 2)
    const center = new Vector3(...at)
    const from = center.clone().sub(half).toArray()
    const to = center.clone().add(half).toArray()
    this.rod(from, to, radius, color, finish, sides)
  }

  torus(
    at: Point,
    radius: number,
    tube: number,
    axis: Vector3,
    color: number,
    finish: Finish = 'matte',
    sides = 24,
  ): void {
    const rotation = new Quaternion().setFromUnitVectors(axisZ, axis)
    const geometry = new TorusGeometry(radius, tube, 6, sides)
    this.add(geometry.applyQuaternion(rotation).translate(...at), color, finish)
  }

  face(points: readonly Point[], color: number, finish: Finish = 'matte'): void {
    const origin = new Vector3(...points[0])
    const u = new Vector3(...points[1]).sub(origin).normalize()
    const normal = new Vector3()
    for (let index = 1; index < points.length - 1; index++) {
      const a = new Vector3(...points[index]).sub(origin)
      const b = new Vector3(...points[index + 1]).sub(origin)
      normal.add(a.cross(b))
    }
    const v = normal.normalize().cross(u)
    const contour = points.map((point) => {
      const local = new Vector3(...point).sub(origin)
      return new Vector2(local.dot(u), local.dot(v))
    })
    const triangles = ShapeUtils.triangulateShape(contour, [])
    const vertices = triangles.flatMap(([a, b, c]) => [...points[a], ...points[b], ...points[c]])
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3))
    geometry.computeVertexNormals()
    this.add(geometry, color, finish)
  }

  side(points: readonly ProfilePoint[], z: number, color: number, finish: Finish = 'matte'): void {
    const vertices = points.map(([x, y]): Point => [x, y, z])
    const clockwise = ShapeUtils.isClockWise(points.map(([x, y]) => new Vector2(x, y)))
    this.face(clockwise === z < 0 ? vertices : vertices.reverse(), color, finish)
  }

  profile(points: readonly ProfilePoint[], zMin: number, zMax: number, color: number): void {
    this.side(points, zMax, color)
    this.side(points, zMin, color)
    points.forEach(([x, y], index) => {
      const [nextX, nextY] = points[(index + 1) % points.length]
      this.face(
        [
          [x, y, zMax],
          [x, y, zMin],
          [nextX, nextY, zMin],
          [nextX, nextY, zMax],
        ],
        color,
      )
    })
  }

  attach(group: Group): void {
    for (const [finish, batch] of this.batches) {
      const geometry = mergeGeometries(batch)
      for (const part of batch) part.dispose()
      if (!geometry) continue
      const mesh = new Mesh(geometry, materials[finish])
      mesh.castShadow = finish !== 'lamp' && finish !== 'pulse'
      mesh.receiveShadow = true
      group.add(mesh)
    }
    this.batches.clear()
  }
}

function seededRandom(seed: number): () => number {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

function addBodyShell(parts: Parts): void {
  const p = palette
  const belt = 0.947
  const shoulder: ProfilePoint[] = [
    [-2.22, 0.345],
    [-2.16, -0.26],
    [-2.02, -0.29],
    [-2.02, -0.12],
    [-1.94, 0.022],
    [-1.78, 0.144],
    [-1.55, 0.199],
    [-1.34, 0.185],
    [-1.14, 0.083],
    [-0.99, -0.065],
    [-0.91, -0.265],
    [-0.9, -0.32],
    [0.89, -0.32],
    [0.92, -0.22],
    [1.02, -0.018],
    [1.2, 0.119],
    [1.43, 0.18],
    [1.65, 0.157],
    [1.85, 0.053],
    [2.01, -0.118],
    [2.075, -0.265],
    [2.2, -0.19],
    [2.23, 0.19],
    [2.1, 0.345],
    [0.69, 0.425],
    [-2.14, 0.425],
  ]

  parts.chamfer([-0.04, -0.25, 0], [4.38, 0.18, 1.14], 0.029, p.iron)
  parts.chamfer([-0.12, -0.388, 0], [3.91, 0.16, 0.92], 0.043, p.shadow)
  parts.chamfer([0.83, -0.433, 0], [0.95, 0.24, 0.7], 0.066, p.iron)
  parts.chamfer([-0.91, -0.421, 0], [0.78, 0.16, 0.77], 0.038, p.iron)
  parts.profile(shoulder, -belt, belt, p.side)
  parts.face(
    [
      [0.64, 0.425, belt],
      [2.1, 0.345, belt],
      [2.1, 0.345, -belt],
      [0.64, 0.425, -belt],
    ],
    p.gold,
  )
  parts.face(
    [
      [-2.13, 0.425, belt],
      [0.65, 0.425, belt],
      [0.65, 0.425, -belt],
      [-2.13, 0.425, -belt],
    ],
    p.gold,
  )

  const upper: ProfilePoint[] = [
    [-2.13, 0.414],
    [0.66, 0.414],
    [0.008, 1.088],
    [-1.71, 1.118],
    [-1.933, 1.011],
    [-2.105, 0.706],
  ]
  parts.profile(upper, -0.828, 0.828, p.gold)
  parts.chamfer([-0.834, 1.109, 0], [1.96, 0.101, 1.75], 0.04, p.top)
  parts.chamfer([-0.817, 1.16, 0], [1.72, 0.067, 1.54], 0.026, p.gold)
  for (const z of [-0.49, -0.18, 0.18, 0.49]) {
    parts.box([-0.821, 1.198, z], [1.54, 0.012, 0.027], p.hood)
  }

  for (const side of [-1, 1]) {
    const z = side * 0.831
    parts.side(
      [
        [-1.96, 0.488],
        [0.502, 0.488],
        [-0.055, 1.057],
        [-1.687, 1.083],
        [-1.885, 0.983],
        [-1.99, 0.785],
      ],
      z,
      p.accent,
    )
    parts.side(
      [
        [-1.927, 0.561],
        [-1.318, 0.561],
        [-1.318, 1.026],
        [-1.673, 1.03],
        [-1.841, 0.95],
        [-1.936, 0.757],
      ],
      z + side * 0.003,
      p.glassDark,
      'glass',
    )
    parts.side(
      [
        [-1.248, 0.558],
        [-0.594, 0.558],
        [-0.617, 1.026],
        [-1.249, 1.031],
      ],
      z + side * 0.003,
      p.glass,
      'glass',
    )
    parts.side(
      [
        [-0.52, 0.558],
        [0.372, 0.557],
        [-0.081, 1.004],
        [-0.542, 1.025],
      ],
      z + side * 0.003,
      p.glass,
      'glass',
    )
    parts.side(
      [
        [-0.519, 0.56],
        [0.371, 0.56],
        [0.267, 0.667],
        [-0.527, 0.65],
      ],
      z + side * 0.005,
      p.glassDark,
      'glass',
    )
    parts.side(
      [
        [-1.247, 0.56],
        [-0.594, 0.56],
        [-0.598, 0.645],
        [-1.247, 0.653],
      ],
      z + side * 0.005,
      p.glassDark,
      'glass',
    )
    parts.side(
      [
        [-1.235, 0.863],
        [-1.058, 1.011],
        [-0.887, 1.012],
        [-1.231, 0.774],
      ],
      z + side * 0.006,
      p.glassLight,
      'glass',
    )
    parts.side(
      [
        [-0.502, 0.826],
        [-0.299, 0.999],
        [-0.15, 0.995],
        [-0.503, 0.716],
      ],
      z + side * 0.006,
      p.glassLight,
      'glass',
    )
    parts.side(
      [
        [-0.343, 0.753],
        [-0.056, 0.98],
        [-0.024, 0.95],
        [-0.334, 0.729],
      ],
      z + side * 0.007,
      p.glassShine,
      'glass',
    )
    parts.rod([-1.704, 1.102, side * 0.87], [0.104, 1.078, side * 0.87], 0.016, p.cream)
    parts.rod([-2.102, 0.463, side * 0.884], [0.537, 0.461, side * 0.884], 0.018, p.gold)
    parts.box([-1.47, 0.42, side * 0.943], [0.107, 0.036, 0.044], p.gold)
    parts.rod([0.354, 0.469, side * 0.853], [0.428, 0.535, side * 1.044], 0.024, p.shadow)
    parts.chamfer([0.422, 0.567, side * 1.099], [0.138, 0.098, 0.153], 0.023, p.iron)
    parts.box([0.346, 0.566, side * 1.099], [0.016, 0.044, 0.117], p.glassShine, 'glass')
  }

  function windshield(
    points: readonly ProfilePoint[],
    lift: number,
    color: number,
    finish: Finish = 'matte',
  ) {
    parts.face(
      points.map(([z, height]): Point => [0.659 - height * 0.963 + lift, 0.414 + height, z]),
      color,
      finish,
    )
  }
  windshield(
    [
      [0.803, 0.041],
      [-0.803, 0.041],
      [-0.803, 0.603],
      [0.803, 0.603],
    ],
    0.008,
    p.iron,
  )
  windshield(
    [
      [0.027, 0.069],
      [-0.758, 0.069],
      [-0.758, 0.563],
      [0.027, 0.574],
    ],
    0.012,
    p.glass,
    'glass',
  )
  windshield(
    [
      [0.755, 0.069],
      [0.061, 0.069],
      [0.061, 0.574],
      [0.755, 0.563],
    ],
    0.012,
    p.glassDark,
    'glass',
  )
  windshield(
    [
      [0.75, 0.361],
      [0.073, 0.447],
      [0.073, 0.568],
      [0.75, 0.559],
    ],
    0.018,
    p.glass,
    'glass',
  )
  windshield(
    [
      [-0.094, 0.164],
      [-0.66, 0.48],
      [-0.728, 0.558],
      [-0.169, 0.278],
    ],
    0.018,
    p.glassLight,
    'glass',
  )
  windshield(
    [
      [0.702, 0.191],
      [0.111, 0.459],
      [0.11, 0.516],
      [0.718, 0.236],
    ],
    0.018,
    p.glassLight,
    'glass',
  )
  for (const z of [-0.49, 0.43]) {
    parts.rod([0.556, 0.545, z - 0.142], [0.503, 0.598, z + 0.176], 0.012, p.shadow)
    parts.rod([0.625, 0.478, z - 0.208], [0.529, 0.571, z - 0.021], 0.011, p.iron)
  }
  parts.face(
    [
      [-2.077, 0.749, -0.725],
      [-2.077, 0.749, 0.725],
      [-1.949, 0.979, 0.725],
      [-1.949, 0.979, -0.725],
    ],
    p.iron,
  )
  parts.face(
    [
      [-2.073, 0.771, -0.678],
      [-2.073, 0.771, 0.678],
      [-1.971, 0.959, 0.678],
      [-1.971, 0.959, -0.678],
    ],
    p.glass,
    'glass',
  )
}

function addGraphics(parts: Parts): void {
  const p = palette
  const random = seededRandom(70472)
  for (const side of [-1, 1]) {
    const z = side * 0.95
    const draw = (points: readonly ProfilePoint[], color: number, depth = 0) =>
      parts.side(points, z + side * depth, color)
    draw(
      [
        [-1.073, 0.083],
        [0.856, 0.083],
        [0.746, -0.275],
        [-0.877, -0.27],
      ],
      p.darkPaint,
    )
    draw(
      [
        [-0.903, -0.166],
        [0.894, -0.166],
        [0.86, -0.276],
        [-0.875, -0.276],
      ],
      p.sill,
      0.002,
    )
    draw(
      [
        [-0.955, 0.263],
        [0.637, 0.258],
        [0.585, 0.234],
        [-0.982, 0.239],
      ],
      p.top,
      0.002,
    )
    draw(
      [
        [-0.851, 0.342],
        [-0.407, 0.342],
        [-0.651, -0.173],
        [-0.841, -0.173],
        [-0.875, -0.079],
      ],
      p.accent,
      0.003,
    )
    draw(
      [
        [-0.374, 0.342],
        [-0.315, 0.342],
        [-0.563, -0.173],
        [-0.619, -0.173],
      ],
      p.accent,
      0.004,
    )
    draw(
      [
        [-0.372, -0.142],
        [0.319, -0.142],
        [0.422, 0.283],
        [-0.269, 0.283],
      ],
      p.accent,
      0.004,
    )
    draw(
      [
        [-0.352, -0.123],
        [0.304, -0.123],
        [0.399, 0.263],
        [-0.254, 0.263],
      ],
      p.shadow,
      0.005,
    )

    // The numerals use open centres and clean angled edges at gameplay distance.
    const numeral = (pts: readonly ProfilePoint[], shift: number) =>
      draw(
        pts
          .map(([x, y]): ProfilePoint => (side > 0 ? [x + shift, y] : [-(x + shift) + 0.05, y]))
          .map((point, index, all) => (side > 0 ? point : all[all.length - 1 - index])),
        p.white,
        0.007,
      )
    numeral(
      [
        [-0.12, 0.181],
        [0.032, 0.181],
        [0.073, 0.219],
        [-0.084, 0.219],
      ],
      -0.1,
    )
    numeral(
      [
        [-0.151, -0.038],
        [-0.119, -0.079],
        [0.048, -0.079],
        [0.077, -0.041],
        [-0.098, -0.041],
      ],
      -0.1,
    )
    numeral(
      [
        [-0.151, -0.038],
        [-0.098, -0.041],
        [-0.063, 0.182],
        [-0.084, 0.219],
        [-0.122, 0.193],
      ],
      -0.1,
    )
    numeral(
      [
        [0.024, -0.041],
        [0.048, -0.079],
        [0.078, -0.049],
        [0.112, 0.175],
        [0.073, 0.219],
        [0.06, 0.181],
      ],
      -0.1,
    )
    numeral(
      [
        [0.081, 0.174],
        [0.234, 0.174],
        [0.132, -0.077],
        [0.198, -0.077],
        [0.308, 0.189],
        [0.286, 0.218],
        [0.087, 0.218],
      ],
      0,
    )
    parts.rod([0.566, -0.264, side * 0.956], [0.667, 0.353, side * 0.956], 0.011, p.primer, 'matte', 6)
    parts.rod([-0.915, 0.344, side * 0.956], [0.666, 0.353, side * 0.956], 0.009, p.primer, 'matte', 5)
    parts.rod([-0.65, -0.271, side * 0.956], [0.566, -0.264, side * 0.956], 0.009, p.primer, 'matte', 5)
    parts.chamfer([0.511, 0.297, side * 0.966], [0.177, 0.043, 0.044], 0.009, p.shadow)
    parts.box([0.516, 0.301, side * 0.989], [0.11, 0.012, 0.013], p.steel, 'metal')
    parts.box([1.988, 0.21, side * 0.958], [0.161, 0.08, 0.038], p.shadow)
    parts.box([1.993, 0.212, side * 0.98], [0.126, 0.049, 0.016], p.amber, 'lamp')
    parts.box([-2.134, 0.157, side * 0.958], [0.083, 0.183, 0.043], p.red)
    parts.box([-2.104, 0.138, side * 0.982], [0.028, 0.132, 0.015], p.amber)

    for (let index = 0; index < 133; index++) {
      const x = -2.104 + random() * 4.159
      const y = 0.17 + random() * 0.234
      const w = 0.012 + random() * 0.071
      const h = 0.003 + random() * 0.021
      if (x > -0.88 && x < 0.42 && y < 0.35) continue
      if (x > 1.58 && y > 0.375 - (x - 1.58) * 0.12) continue
      draw(
        [
          [x, y],
          [x + w * 0.79, y - h * 0.39],
          [x + w, y + h * 0.62],
          [x + w * 0.19, y + h],
        ],
        index % 3 ? p.primer : p.cream,
        0.005,
      )
    }
    for (let index = 0; index < 38; index++) {
      const x = -0.865 + random() * 1.717
      const y = -0.27 + random() * 0.165
      const length = 0.018 + random() * 0.081
      if (x > -0.37 && x < 0.39 && y > -0.148) continue
      draw(
        [
          [x, y],
          [x + length, y - 0.008],
          [x + length * 0.78, y + 0.004],
          [x + 0.012, y + 0.008],
        ],
        index % 3 ? p.primer : p.rope,
        0.007,
      )
    }
  }

  const hoodHeight = (x: number) => 0.425 - (x - 0.64) * (0.08 / 1.46)
  const hood = (points: readonly ProfilePoint[], lift: number, color: number) => {
    const vertices = points.map(([x, z]): Point => [x, hoodHeight(x) + lift, z])
    parts.face(vertices, color)
  }
  hood(
    [
      [0.657, -0.822],
      [0.657, 0.834],
      [1.989, 0.758],
      [2.054, 0.629],
      [2.054, -0.627],
      [1.99, -0.756],
    ],
    0.016,
    p.hood,
  )
  hood(
    [
      [0.69, 0.345],
      [0.69, 0.591],
      [2.047, 0.561],
      [2.047, 0.341],
    ],
    0.019,
    p.accent,
  )
  hood(
    [
      [0.69, 0.267],
      [0.69, 0.322],
      [2.047, 0.319],
      [2.047, 0.267],
    ],
    0.019,
    p.accent,
  )
  hood(
    [
      [0.674, -0.746],
      [0.674, -0.72],
      [1.973, -0.655],
      [1.973, -0.685],
    ],
    0.02,
    p.darkPaint,
  )
  for (let index = 0; index < 76; index++) {
    const x = 0.714 + random() * 1.28
    const z = -0.698 + random() * 1.404
    const w = 0.012 + random() * 0.053
    const h = 0.005 + random() * 0.017
    hood(
      [
        [x, z],
        [x + w * 0.2, z + h],
        [x + w, z + h * 1.26],
        [x + w * 0.8, z + h * 0.15],
      ],
      0.023,
      index % 5 ? p.primer : p.cream,
    )
  }
  for (const z of [-0.689, 0.694]) {
    parts.chamfer([1.85, hoodHeight(1.85) + 0.028, z], [0.104, 0.029, 0.06], 0.01, p.iron)
    parts.rod(
      [1.83, hoodHeight(1.83) + 0.049, z - 0.022],
      [1.83, hoodHeight(1.83) + 0.049, z + 0.022],
      0.012,
      p.silver,
      'metal',
    )
  }
}
function addFendersAndRunningGear(parts: Parts): void {
  const p = palette
  const arch = (center: number, z: number, outer: number, inner: number, color: number) => {
    const sections = 10
    for (let segment = 0; segment < sections; segment++) {
      const start = -0.123 + (segment * (Math.PI + 0.246)) / sections
      const end = -0.123 + ((segment + 1) * (Math.PI + 0.246)) / sections
      const point = (angle: number, radius: number): ProfilePoint => [
        center + Math.cos(angle) * radius,
        -0.46 + Math.sin(angle) * radius,
      ]
      parts.side(
        [point(start, outer), point(end, outer), point(end, inner), point(start, inner)],
        z,
        segment % 4 ? color : p.iron,
      )
      const [startX, startY] = point(start, outer)
      const [endX, endY] = point(end, outer)
      const band: Point[] = [
        [startX, startY, z],
        [endX, endY, z],
        [endX, endY, z * 0.889],
        [startX, startY, z * 0.889],
      ]
      parts.face(z > 0 ? band.reverse() : band, segment % 4 ? p.shadow : p.iron)
    }
  }

  for (const side of [-1, 1]) {
    for (const x of AXLES) {
      arch(x, side * 1.014, 0.735, 0.653, p.shadow)
      for (let index = 1; index <= 5; index++) {
        const angle = (index * Math.PI) / 6
        parts.disc(
          [x + Math.cos(angle) * 0.697, -0.46 + Math.sin(angle) * 0.697, side * 1.025],
          0.014,
          0.019,
          axisZ,
          p.silver,
          'metal',
          6,
        )
      }
      parts.box([x - 0.566, -0.42, side * 0.718], [0.079, 0.23, 0.488], p.shadow, 'matte', 0.14)
      parts.rod(
        [x + 0.17, -0.064, side * 0.547],
        [x - 0.138, -0.466, side * 0.565],
        0.061,
        p.steel,
        'metal',
        8,
      )
      parts.rod([x + 0.18, -0.072, side * 0.564], [x - 0.02, -0.335, side * 0.565], 0.071, p.red)
      for (let index = 0; index < 7; index++) {
        parts.torus(
          [x + 0.119 - 0.03 * index, -0.14 - 0.038 * index, side * 0.558],
          0.079,
          0.013,
          new Vector3(0.608, 0.794, 0),
          p.silver,
          'metal',
          12,
        )
      }
      parts.rod([x - 0.431, -0.22, side * 0.43], [x, -0.498, side * 0.675], 0.049, p.iron, 'metal', 8)
    }

    parts.chamfer([-0.025, -0.349, side * 0.909], [1.8, 0.075, 0.24], 0.033, p.iron)
    parts.rod([-0.91, -0.342, side * 0.99], [0.904, -0.342, side * 0.99], 0.041, p.steel, 'metal', 8)
    for (let index = 0; index < 9; index++) {
      parts.box(
        [-0.738 + index * 0.153, -0.307, side * 0.926],
        [0.026, 0.009, 0.118],
        p.shadow,
        'matte',
        -0.13,
      )
    }
  }

  parts.rod([-2.184, -0.363, -0.539], [-1.73, -0.363, -0.539], 0.076, p.steel, 'metal', 12)
  parts.rod([-1.73, -0.363, -0.539], [-1.539, -0.36, -0.446], 0.075, p.steel, 'metal', 12)
  parts.rod([-1.579, -0.361, -0.45], [-1.067, -0.361, -0.45], 0.118, p.iron, 'metal', 12)
  parts.torus([-2.196, -0.363, -0.539], 0.063, 0.014, axisX, p.silver, 'metal', 14)
  parts.disc([-2.196, -0.363, -0.539], 0.058, 0.026, axisX, p.shadow)
}

function addNoseAndTail(parts: Parts): void {
  const p = palette
  parts.chamfer([2.109, 0.114, 0], [0.25, 0.411, 1.875], 0.05, p.gold)
  parts.chamfer([2.248, 0.099, 0], [0.055, 0.37, 1.692], 0.021, p.shadow)
  parts.chamfer([2.286, 0.108, 0], [0.061, 0.296, 0.995], 0.023, p.iron)
  parts.chamfer([2.324, 0.11, 0], [0.028, 0.239, 0.916], 0.012, p.shadow)
  for (let index = 0; index < 8; index++) {
    parts.chamfer([2.344, 0.113, -0.395 + index * 0.113], [0.032, 0.218, 0.049], 0.012, p.steel, 'metal')
  }
  for (const y of [0.011, 0.215]) {
    parts.box([2.36, y, 0], [0.023, 0.031, 0.945], p.silver, 'metal')
  }
  parts.chamfer([2.38, 0.133, 0], [0.029, 0.063, 0.13], 0.011, p.gold, 'metal')
  for (const side of [-1, 1]) {
    const z = 0.694 * side
    parts.disc([2.278, 0.121, z], 0.173, 0.106, axisX, p.iron, 'metal', 16)
    parts.torus([2.337, 0.121, z], 0.139, 0.024, axisX, p.silver, 'metal', 18)
    parts.disc([2.336, 0.121, z], 0.132, 0.047, axisX, 0xffe6b3, 'lamp', 16)
    parts.disc([2.367, 0.121, z], 0.085, 0.021, axisX, 0xfff0ca, 'lamp', 14)
    parts.box([2.381, 0.164, z], [0.018, 0.014, 0.145], p.white, 'lamp')
    parts.box([2.379, 0.073, z], [0.019, 0.011, 0.142], p.gold, 'lamp')

    const corner = side * 0.688
    parts.chamfer([2.29, -0.192, corner], [0.372, 0.187, 0.604], 0.04, p.iron)
    parts.chamfer([2.471, -0.181, corner], [0.075, 0.064, 0.458], 0.02, p.steel, 'metal')
    parts.rod([2.213, -0.233, corner], [2.492, -0.236, corner], 0.037, p.steel, 'metal')
    parts.disc([2.487, -0.173, corner - 0.157 * side], 0.026, 0.025, axisX, p.silver, 'metal', 6)
    parts.torus([2.49, -0.297, side * 0.493], 0.065, 0.019, axisX, p.red, 'metal', 12)
    parts.rod([2.439, -0.168, side * 0.481], [2.453, 0.272, side * 0.511], 0.037, p.iron)
    parts.rod([2.453, 0.272, side * 0.511], [2.311, 0.409, side * 0.507], 0.037, p.iron)

    parts.chamfer([-2.177, 0.061, side * 0.771], [0.16, 0.352, 0.224], 0.033, p.iron)
    parts.chamfer([-2.27, 0.121, side * 0.771], [0.042, 0.161, 0.157], 0.018, p.red, 'lamp')
    parts.chamfer([-2.269, -0.01, side * 0.771], [0.043, 0.072, 0.16], 0.012, p.amber, 'lamp')
    parts.rod([-2.24, -0.262, side * 0.578], [-2.24, -0.262, side * 0.968], 0.06, p.steel, 'metal')
  }
  parts.rod([2.311, 0.409, -0.507], [2.311, 0.409, 0.507], 0.037, p.iron)
  parts.chamfer([2.282, -0.193, 0.005], [0.381, 0.125, 0.883], 0.036, p.shadow)
  parts.chamfer([2.458, -0.189, 0.005], [0.095, 0.092, 0.503], 0.022, p.steel, 'metal')
  parts.chamfer([2.51, -0.185, 0.005], [0.041, 0.053, 0.384], 0.013, p.shadow)
  parts.rod([2.534, -0.185, -0.123], [2.534, -0.185, 0.123], 0.019, p.silver, 'metal')
  parts.chamfer([1.856, -0.333, 0], [0.852, 0.159, 1.232], 0.042, p.steel, 'metal')
  for (let index = 0; index < 5; index++) {
    parts.box([1.926, -0.42, -0.354 + index * 0.177], [0.55, 0.038, 0.066], p.iron)
  }

  parts.chamfer([-2.18, -0.214, 0], [0.304, 0.176, 1.928], 0.048, p.shadow)
  parts.chamfer([-2.22, -0.344, 0], [0.252, 0.136, 0.68], 0.024, p.iron)
  parts.torus([-2.352, -0.348, -0.153], 0.068, 0.017, axisX, p.red, 'metal', 12)
  parts.chamfer([-2.234, 0.248, 0.54], [0.042, 0.115, 0.296], 0.014, p.shadow)
  parts.box([-2.258, 0.249, 0.54], [0.018, 0.062, 0.232], p.cream)
}

function addRack(parts: Parts): void {
  const p = palette
  for (const side of [-1, 1]) {
    const z = side * 0.735
    for (const x of [-1.637, -0.973, -0.247]) {
      parts.chamfer([x, 1.194, z], [0.146, 0.059, 0.143], 0.015, p.iron)
      parts.rod([x, 1.215, z], [x, 1.366, z], 0.025, p.iron, 'metal')
    }
    parts.rod([-1.794, 1.288, z], [0.148, 1.288, z], 0.035, p.iron, 'metal')
    parts.rod([-1.794, 1.414, z], [0.148, 1.414, z], 0.025, p.iron, 'metal')
    parts.rod([-1.794, 1.288, z], [-1.794, 1.414, z], 0.035, p.iron, 'metal')
    parts.rod([0.148, 1.288, z], [0.148, 1.414, z], 0.032, p.iron, 'metal')
    parts.rod([-1.782, 1.398, z], [-0.284, 1.398, z], 0.013, p.steel, 'metal')
    parts.rod([-0.247, 1.292, z], [0.155, 1.419, z], 0.02, p.iron, 'metal')
  }
  for (const x of [-1.794, -1.524, -1.256, -0.988, -0.717, -0.444, -0.174, 0.148]) {
    parts.rod([x, 1.287, -0.736], [x, 1.287, 0.736], 0.025, p.iron, 'metal')
  }
  for (const x of [-1.794, 0.148]) {
    parts.rod([x, 1.412, -0.735], [x, 1.412, 0.735], 0.033, p.iron, 'metal')
  }

  parts.chamfer([-1.287, 1.447, -0.294], [0.741, 0.303, 0.641], 0.064, 0x565c4a)
  parts.chamfer([-1.285, 1.589, -0.296], [0.703, 0.069, 0.597], 0.023, p.canvas)
  for (const x of [-1.578, -1.455, -1.12, -0.996]) {
    parts.box([x, 1.452, 0.033], [0.039, 0.207, 0.021], p.iron)
    parts.box([x, 1.628, -0.291], [0.028, 0.017, 0.501], p.iron)
  }
  for (const x of [-1.507, -1.059]) {
    parts.box([x, 1.491, 0.048], [0.071, 0.047, 0.025], p.silver, 'metal')
  }
  parts.box([-1.279, 1.46, 0.035], [0.113, 0.048, 0.011], p.cream)

  parts.rod([-1.624, 1.46, 0.42], [-0.727, 1.46, 0.42], 0.173, 0xa38252, 'matte', 12)
  parts.rod([-1.651, 1.46, 0.42], [-1.581, 1.46, 0.42], 0.145, 0x6d5d42, 'matte', 10)
  for (const x of [-1.514, -1.372, -0.996]) {
    parts.torus([x, 1.46, 0.42], 0.174, 0.022, axisX, p.rope)
    parts.torus([x + 0.03, 1.46, 0.42], 0.174, 0.012, axisX, 0x846d4b)
  }
  for (const radius of [0.044, 0.083, 0.122]) {
    parts.torus([-1.655, 1.46, 0.42], radius, 0.007, axisX, p.rope, 'matte', 16)
  }

  for (const z of [-0.557, -0.277, 0.277, 0.557]) {
    parts.chamfer([0.176, 1.37, z], [0.171, 0.143, 0.216], 0.029, p.iron)
    parts.chamfer([0.257, 1.372, z], [0.056, 0.104, 0.179], 0.022, p.silver, 'metal')
    parts.chamfer([0.284, 1.372, z], [0.04, 0.075, 0.144], 0.017, p.cream, 'lamp')
    parts.box([0.306, 1.372, z], [0.016, 0.012, 0.14], p.gold, 'lamp')
  }
  parts.rod([-1.766, 1.388, -0.637], [-2.02, 1.917, -0.682], 0.011, p.shadow, 'matte', 6)
  parts.rod([-2.021, 1.917, -0.682], [-2.016, 1.95, -0.685], 0.014, p.red, 'matte', 7)
}

function addFrontCargo(parts: Parts): void {
  const p = palette
  for (const z of [0.14, 0.505]) {
    parts.chamfer([-0.41, 1.443, z], [0.423, 0.285, 0.266], 0.037, z > 0.3 ? 0x9c452d : 0x80734a)
    parts.chamfer([-0.453, 1.598, z], [0.209, 0.043, 0.104], 0.02, p.iron)
    parts.disc([-0.277, 1.599, z], 0.042, 0.029, axisY, p.silver, 'metal', 10)
    parts.box([-0.41, 1.455, z + 0.137], [0.063, 0.232, 0.023], p.iron)
    parts.rod([-0.551, 1.365, z + 0.137], [-0.279, 1.525, z + 0.137], 0.015, p.primer)
    parts.rod([-0.551, 1.525, z + 0.137], [-0.279, 1.365, z + 0.137], 0.015, p.primer)
  }

  parts.chamfer([-0.419, 1.374, -0.432], [0.459, 0.121, 0.398], 0.032, p.iron)
  for (let index = 0; index < 7; index++) {
    parts.box([-0.58 + 0.049 * index, 1.44, -0.43], [0.021, 0.013, 0.321], p.steel, 'metal')
  }

}

function addTire(parts: Parts, center: number, side: number, heavy = false): void {
  const p = palette
  const outerZ = center + side * 0.228
  const sections = heavy ? 18 : 30
  const shoulder = RADIUS - (heavy ? 0.052 : 0.014)
  const crossSection: ProfilePoint[] = [
    [0.312, -0.174],
    [0.423, -0.219],
    [0.477, -0.198],
    [shoulder, -0.144],
    [shoulder, 0.144],
    [0.477, 0.198],
    [0.423, 0.219],
    [0.312, 0.174],
  ]

  const ringPoint = (angle: number, [radius, offset]: ProfilePoint): Point => [
    Math.cos(angle) * radius,
    Math.sin(angle) * radius,
    center + offset,
  ]
  const random = seededRandom(990)
  for (let segment = 0; segment < sections; segment++) {
    const start = (segment * Math.PI * 2) / sections
    const end = ((segment + 1) * Math.PI * 2) / sections
    crossSection.forEach((point, index) => {
      const next = crossSection[(index + 1) % crossSection.length]
      const color = index === 0 || index === 6 ? (segment % 5 ? p.rubber : p.tread) : p.rubber
      parts.face(
        [ringPoint(start, point), ringPoint(end, point), ringPoint(end, next), ringPoint(start, next)],
        color,
      )
    })

    for (const strip of [-1, 0, 1]) {
      const angle = start + (heavy ? Math.abs(strip) * 0.092 : strip * 0.04 + (segment % 2) * 0.014)
      const radius = RADIUS - (heavy ? 0.06 : strip === 0 ? 0.0375 : 0.031)
      const color = random() > 0.76 ? p.treadLight : p.tread
      const tread = heavy
        ? new BoxGeometry(0.12, 0.094, 0.175)
        : new BoxGeometry(strip ? 0.061 : 0.075, strip ? 0.063 : 0.043, strip ? 0.137 : 0.122)
      tread.rotateX(strip * (heavy ? -0.38 : segment % 2 ? 0.39 : 0.18))
      tread.translate(radius, 0, center + strip * (heavy ? 0.159 : 0.116))
      // Round the outer corners onto the same circle as the Matter tire.
      const vertices = tread.getAttribute('position')
      for (let i = 0; i < vertices.count; i++) {
        const x = vertices.getX(i),
          y = vertices.getY(i)
        if (Math.hypot(x, y) > RADIUS) vertices.setX(i, Math.sqrt(RADIUS ** 2 - y * y))
      }
      tread.rotateZ(angle)
      parts.add(tread, color)
    }
    if (segment % 2 === 0) {
      const x = Math.cos(start) * 0.439
      const y = Math.sin(start) * 0.439
      parts.box([x, y, outerZ - side * 0.007], [0.04, 0.013, 0.013], p.sandRubber, 'matte', start)
    }
  }

  parts.torus([0, 0, outerZ - side * 0.05], 0.351, 0.011, axisZ, p.tread)
  parts.torus([0, 0, outerZ - side * 0.01], 0.418, 0.008, axisZ, p.tread)
  parts.disc([0, 0, center], 0.328, 0.375, axisZ, p.iron, 'metal', 24)
  parts.disc([0, 0, outerZ - side * 0.039], 0.294, 0.035, axisZ, p.shadow, 'metal', 24)
  if (heavy) {
    parts.torus([0, 0, outerZ], 0.3, 0.043, axisZ, p.gold, 'metal', 18)
    parts.disc([0, 0, outerZ + side * 0.044], 0.138, 0.11, axisZ, p.iron, 'metal', 6)
    parts.disc([0, 0, outerZ + side * 0.105], 0.085, 0.038, axisZ, p.red, 'metal', 6)
    for (let i = 0; i < 12; i++) {
      const a = i * Math.PI / 6
      const radial = (r: number, dz: number): Point => [r * Math.cos(a), r * Math.sin(a), outerZ + side * dz]
      parts.disc(radial(0.3, 0.043), 0.021, 0.025, axisZ, p.silver, 'metal', 6)
      if (i % 2 === 0) parts.box(radial(0.184, 0.012), [0.19, 0.095, 0.06], p.steel, 'metal', a)
    }
    return
  }
  parts.torus([0, 0, outerZ - side * 0.026], 0.299, 0.032, axisZ, p.silver, 'metal')
  parts.torus([0, 0, outerZ + side * 0.003], 0.286, 0.01, axisZ, p.steel, 'metal')
  for (let index = 0; index < 7; index++) {
    const angle = (index * Math.PI * 2) / 7
    parts.box(
      [Math.cos(angle) * 0.176, Math.sin(angle) * 0.176, outerZ - side * 0.019],
      [0.206, 0.062, 0.042],
      p.steel,
      'metal',
      angle + 0.119,
    )
  }
  parts.disc([0, 0, outerZ + side * 0.014], 0.139, 0.071, axisZ, p.iron, 'metal', 14)
  parts.disc([0, 0, outerZ + side * 0.051], 0.071, 0.044, axisZ, p.silver, 'metal', 10)
  parts.disc([0, 0, outerZ + side * 0.075], 0.049, 0.021, axisZ, p.gold, 'metal', 8)
  for (let index = 0; index < 6; index++) {
    const angle = (index * Math.PI) / 3 + 0.155
    parts.disc(
      [Math.cos(angle) * 0.105, Math.sin(angle) * 0.105, outerZ + side * 0.046],
      0.016,
      0.026,
      axisZ,
      p.silver,
      'metal',
      6,
    )
  }
}

function addArmor(parts: Parts): void {
  const p = palette
  const random = seededRandom(905)
  for (const side of [-1, 1]) {
    const z = side * 1.055
    parts.chamfer([0, 0.035, side * 0.99], [1.73, 0.64, 0.1], 0.035, p.shadow)
    for (const x of [-0.56, 0, 0.56]) {
      parts.chamfer([x, 0.04, z], [0.535, 0.6, 0.108], 0.037, 0x53615e, 'metal')
      parts.box([x, -0.115, side * 1.113], [0.46, 0.055, 0.014], p.gold)
      for (const dx of [-0.182, 0.182]) {
        for (const y of [-0.19, 0.26]) {
          parts.disc([x + dx, y, side * 1.117], 0.031, 0.032, axisZ, p.silver, 'metal', 6)
        }
      }
      for (let i = 0; i < 10; i++) {
        const u = x - 0.22 + random() * 0.32
        const v = -0.21 + random() * 0.5
        parts.side([[u,v], [u + random() * 0.12, v + 0.035], [u + 0.01,v + 0.014]],
          side * 1.122, i % 3 ? p.iron : p.silver)
      }
    }
    for (const x of [-1.63, -0.92]) {
      for (const y of [0.64, 0.79, 0.94]) {
        parts.box([x, y, side * 0.865], [0.65, 0.077, 0.082], p.iron, 'metal', 0.04)
        parts.box([x, y + 0.034, side * 0.91], [0.65, 0.012, 0.015], p.silver, 'metal', 0.04)
      }
    }
  }
}

function addEmitter(parts: Parts): void {
  const p = palette
  parts.chamfer([-0.07, 0, 0], [0.71, 0.39, 0.5], 0.079, p.iron, 'metal')
  parts.chamfer([-0.29, 0, 0], [0.23, 0.43, 0.52], 0.05, p.gold)
  parts.disc([0, 0, 0], 0.169, 0.602, axisZ, p.steel, 'metal', 10)
  parts.disc([0, 0, 0], 0.108, 0.618, axisZ, p.shadow)
  parts.disc([0, 0, 0], 0.058, 0.625, axisZ, p.white, 'pulse')
  parts.disc([0.79, 0, 0], 0.066, 1.1, axisX, p.white, 'pulse')
  for (const y of [-0.125, 0.125]) {
    parts.chamfer([0.77, y, 0], [1.02, 0.093, 0.235], 0.025, p.steel, 'metal')
    parts.box([0.54, y, 0], [0.46, 0.105, 0.25], p.gold)
  }
  for (const x of [0.33, 0.49, 0.65, 1.205]) {
    parts.disc([x, 0, 0], 0.18, 0.076, axisX, p.iron, 'metal', 8)
  }
  parts.disc([1.295, 0, 0], 0.154, 0.134, axisX, p.gold, 'metal', 8)
  parts.disc([1.36, 0, 0], 0.112, 0.08, axisX, p.white, 'pulse')
}

function buildGroup(name: string, build: (parts: Parts) => void): Group {
  const group = new Group()
  group.name = name
  const parts = new Parts()
  build(parts)
  parts.attach(group)
  return group
}

export class Vehicle {
  readonly root = new Group()
  private readonly chassis = new Group()
  private readonly axles = [new Group(), new Group()]
  private readonly armor = buildGroup('Armor', addArmor)
  private readonly cargo = buildGroup('Cargo', addFrontCargo)
  private readonly turret = buildGroup('Turret', addEmitter)
  private readonly mount = buildGroup('Mount', (parts) => {
    parts.disc([-0.35, 1.39, 0], 0.35, 0.18, axisY, palette.iron, 'metal', 12)
    parts.disc([-0.35, 1.49, 0], 0.28, 0.06, axisY, palette.gold)
    parts.chamfer([-0.35, 1.625, 0], [0.32, 0.25, 0.38], 0.04, palette.steel, 'metal')
  })
  private readonly tires = [false, true].map((heavy) => {
    const rear = buildGroup(heavy ? 'Heavy' : 'Standard', (parts) => {
      parts.rod([0,0,-0.77], [0,0,0.77], 0.076, palette.iron, 'metal', 10)
      for (const side of [-1, 1]) addTire(parts, side * DEPTH.tire, side, heavy)
    })
    return [rear, rear.clone()]
  })

  constructor() {
    this.root.name = 'Dust Run expedition truck'
    this.chassis.name = 'Chassis'
    this.root.add(this.chassis, ...this.axles)

    const bodyParts = new Parts()
    addBodyShell(bodyParts)
    addGraphics(bodyParts)
    addFendersAndRunningGear(bodyParts)
    addNoseAndTail(bodyParts)
    addRack(bodyParts)
    const p = palette
    const plate = new Shape(ram.profile.map(([x, y]) => new Vector2(x, y)))
    const armor = new ExtrudeGeometry(plate, { depth: 2.18, bevelEnabled: false })
    armor.translate(0, 0, -1.09)
    bodyParts.add(armor, p.iron, 'metal')
    for (const z of [-1.1, 1.1]) {
      bodyParts.rod([2.35, 0.42, z], [2.74, -0.29, z], 0.085, p.steel, 'metal')
      bodyParts.rod([1.98, -0.19, z * 0.83], [2.64, -0.15, z], 0.092, p.shadow)
      for (let j = 0; j < 4; j++)
        bodyParts.disc([2.39 + j * 0.106, 0.35 - j * 0.19, z], 0.045, 0.18, axisZ, p.silver, 'metal', 8)
    }
    for (let i = 0; i < 6; i++) {
      const z = -0.94 + i * 0.376
      const spike = new CylinderGeometry(0.009, 0.125, 0.54, 5)
      spike.rotateZ(-1.48)
      spike.translate(2.79, 0.019, z)
      bodyParts.add(spike, i % 2 ? p.steel : p.silver, 'metal')
      bodyParts.rod([2.444, 0.475, z], [2.564, 0.337, z], 0.062, i % 2 ? p.gold : p.shadow)
      bodyParts.box([2.74, -0.31, z], [0.12, 0.075, 0.32], i % 2 ? p.primer : p.steel)
    }
    bodyParts.attach(this.chassis)

    this.turret.position.set(-0.35, 1.86, 0)
    this.chassis.add(this.armor, this.cargo, this.mount, this.turret)
    this.axles.forEach((axle, index) => axle.add(this.tires[0][index], this.tires[1][index]))
    this.axles[0].name = 'Rear wheels'
    this.axles[1].name = 'Front wheels'

    const spare = new Group()
    const spareParts = new Parts()
    addTire(spareParts, 0, -1)
    spareParts.attach(spare)
    spare.name = 'Spare wheel'
    spare.rotation.y = Math.PI / 2
    spare.rotation.z = 0.27
    spare.scale.setScalar(0.8)
    spare.position.set(-2.265, 0.347, -0.156)
    this.chassis.add(spare)

    this.update({
      x: 0,
      y: RADIUS + AXLE_HEIGHT,
      angle: 0,
      wheels: AXLES.map((x) => ({ x, y: RADIUS, angle: 0 })),
    })
  }

  update(state: VehiclePose): void {
    this.chassis.position.set(state.x, state.y, 0)
    this.chassis.rotation.z = state.angle
    this.armor.visible = !!state.kit?.armor
    this.mount.visible = this.turret.visible = !!state.kit?.turret
    this.cargo.visible = !this.turret.visible
    this.turret.rotation.z = state.aim ?? 0
    this.axles.forEach((axle, index) => {
      this.tires[0][index].visible = !state.kit?.wheels
      this.tires[1][index].visible = !!state.kit?.wheels
      const wheel = state.wheels[index]
      if (wheel) {
        axle.position.set(wheel.x, wheel.y, 0)
        axle.rotation.z = wheel.angle
      }
    })
  }
}
