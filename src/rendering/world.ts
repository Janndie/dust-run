import { DEPTH, deck, section } from './layers'
import * as T from 'three'
import { height, points, obstacles, obstacleProfile, LENGTH, START_BARRIER } from '../track'
import { random } from './sky'

const sand = 0xc57d4c,
  steel = 0x453632,
  rust = 0x98422a,
  black = 0x272126
function roadMap() {
  const c = document.createElement('canvas')
  c.width = c.height = 1024
  const g = c.getContext('2d')!,
    rand = random(5)
  g.fillStyle = '#776051'
  g.fillRect(0, 0, 1024, 1024)
  for (let i = 0; i < 67000; i++) {
    const x = rand() * 1024,
      y = rand() * 1024
    g.fillStyle = rand() < 0.5 ? '#f3b47933' : '#301f2540'
    g.fillRect(x, y, 1 + rand() ** 6 * 56, rand() * 4)
  }
  for (const y of [95, 918]) {
    g.fillStyle = '#e6c190a8'
    g.fillRect(0, y, 1024, 16)
    for (let i = 0; i < 3800; i++) {
      g.fillStyle = rand() < 0.5 ? '#c88951a6' : '#6c5044bf'
      g.fillRect(rand() * 1024, y + (rand() - 0.5) * 270, rand() * 52, rand() * 6)
    }
  }
  for (const y of [337, 687]) {
    for (let i = 0; i < 2000; i++) {
      g.fillStyle = '#241d2415'
      g.fillRect(rand() * 1024, y + (rand() + rand() - 1) * 59, rand() * 110, rand() * 3)
    }
  }
  for (let i = 0; i < 25; i++) {
    let x = rand() * 1024,
      y = rand() * 1024
    g.beginPath()
    g.moveTo(x, y)
    for (let j = 0; j < 11; j++) g.lineTo((x += rand() * 27 - 5), (y += rand() * 32 - 15))
    g.strokeStyle = '#231b2066'
    g.lineWidth = rand() * 3
    g.stroke()
  }
  const tex = new T.CanvasTexture(c)
  tex.colorSpace = T.SRGBColorSpace
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.anisotropy = 4
  return tex
}
function desertMap() {
  const c = document.createElement('canvas')
  c.width = c.height = 512
  const g = c.getContext('2d')!,
    rand = random(761)
  g.fillStyle = '#fff4e8'
  g.fillRect(0, 0, 512, 512)
  for (let i = 0; i < 21000; i++) {
    const x = rand() * 512,
      y = rand() * 512
    g.fillStyle = rand() > 0.82 ? '#ffeabc88' : '#66352a28'
    g.fillRect(x, y, 1 + rand() ** 8 * 21, rand() * 1.9)
  }
  for (let i = 0; i < 11; i++) {
    const y = rand() * 512
    g.fillStyle = '#682a1e0d'
    g.beginPath()
    g.moveTo(0, y)
    for (let x = 0; x <= 512; x += 16) g.lineTo(x, y + Math.sin((x / 512) * Math.PI * 2) * rand() * 17)
    g.lineTo(512, y + rand() * 7)
    g.fill()
  }
  const tex = new T.CanvasTexture(c)
  tex.colorSpace = T.SRGBColorSpace
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.anisotropy = 4
  return tex
}
function ribbon(scene: T.Scene, profile: number[][], mat: T.Material) {
  const verts: number[] = [],
    uv: number[] = [],
    idx: number[] = []
  for (const [i, { x, y }] of points.entries()) {
    for (const [j, [z, dy]] of profile.entries()) {
      verts.push(x, y + dy, z)
      uv.push(x / 8, j / (profile.length - 1))
      const n = verts.length / 3 - 1,
        k = profile.length
      if (i && j) idx.push(n - k - 1, n - k, n, n - k - 1, n, n - 1)
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(verts, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  const mesh = new T.Mesh(geo, mat)
  mesh.receiveShadow = true
  scene.add(mesh)
}
export function world(scene: T.Scene) {
  const r = random(74)
  ribbon(scene, deck, new T.MeshStandardMaterial({ map: roadMap(), side: T.DoubleSide }))
  ribbon(
    scene,
    [
      [-15, -1.6],
      [-10, -0.62],
      [-5, -0.24],
      [DEPTH.shoulder, 0],
    ],
    new T.MeshStandardMaterial({ color: sand, map: desertMap(), flatShading: true, side: T.DoubleSide }),
  )
  ribbon(
    scene,
    section,
    new T.MeshStandardMaterial({ color: 0xaa5e37, map: desertMap(), flatShading: true, side: T.DoubleSide }),
  )
  const boxGeo = new T.BoxGeometry(),
    stoneGeo = new T.DodecahedronGeometry(0.5, 0),
    tubeGeo = new T.CylinderGeometry(0.5, 0.5, 1, 12)
  const temp = new T.Object3D(),
    color = new T.Color()
  const batches = new Map<string, { g: T.BufferGeometry; ms: T.Matrix4[]; cs: T.Color[] }>()
  function put(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    c: number,
    a = 0,
    g: T.BufferGeometry = boxGeo,
    b = 0,
  ) {
    temp.position.set(x, y, z)
    temp.scale.set(w, h, d)
    temp.rotation.set(0, b, a)
    temp.updateMatrix()
    const id = Math.floor(x / 28) + '_' + g.id
    if (!batches.has(id)) batches.set(id, { g, ms: [], cs: [] })
    const batch = batches.get(id)!
    batch.ms.push(temp.matrix.clone())
    batch.cs.push(color.setHex(c).clone())
  }
  function beam(x: number, y: number, u: number, v: number, z: number, s: number, c = steel) {
    put((x + u) / 2, (y + v) / 2, z, Math.hypot(u - x, v - y), s, s, c, Math.atan2(v - y, u - x))
  }
  function sign(text: string, x: number, y: number, z: number, w: number, h: number, check = false) {
    const canvas = document.createElement('canvas')
    canvas.width = 768
    canvas.height = 256
    const g = canvas.getContext('2d')!
    g.fillStyle = check ? '#ef9b26' : '#235354'
    g.fillRect(0, 0, 768, 256)
    g.strokeStyle = '#e7dcc1'
    g.lineWidth = 7
    g.strokeRect(13, 13, 742, 230)
    g.fillStyle = check ? '#211e22' : '#fff2cf'
    g.font = '900 118px Arial'
    g.textAlign = 'center'
    g.fillText(text, 384, check ? 150 : 171, 684)
    if (check) for (let i = 0; i < 24; i++) g.fillRect(i * 32, 174 + (i % 2) * 32, 32, 32)
    for (let i = 0; i < 1200; i++) {
      g.fillStyle = '#361f1c59'
      g.fillRect(768 * r(), 256 * r(), r() * 27, r() * 6)
    }
    const tex = new T.CanvasTexture(canvas)
    tex.colorSpace = T.SRGBColorSpace
    const panel = new T.Mesh(new T.BoxGeometry(w, h, 0.14), new T.MeshStandardMaterial({ map: tex }))
    panel.position.set(x, y, z)
    scene.add(panel)
  }
  function pylon(x: number, y: number, z: number, s: number) {
    for (const dir of [-1, 1]) {
      const a = x + dir * s * 0.17,
        b = x + dir * s * 0.032
      beam(a, y, b, y + s, z, 0.115)
      for (let i = 0; i < 8; i++) {
        const u = i / 8,
          v = (i + 1) / 8
        beam(
          x + dir * s * (0.17 - u * 0.138),
          y + s * u,
          x - dir * s * (0.17 - v * 0.138),
          y + s * v,
          z,
          0.054,
        )
      }
      for (const t of [0.66, 0.82, 0.98]) {
        beam(x, y + s * t, x + dir * s * 0.28, y + s * (t - 0.06), z, 0.08)
        beam(x, y + s * (t - 0.13), x + dir * s * 0.28, y + s * (t - 0.06), z, 0.064)
        put(x + dir * s * 0.27, y + s * (t - 0.085), z, 0.12, 0.45, 0.12, black)
      }
    }
  }
  function refinery(x: number, y: number, z: number) {
    for (let i = 0; i < 6; i++) {
      const a = x + i * 2.3,
        h = 2 + r() * 4
      put(a, y + h / 2 - 1, z, 2.1, h + 2, 3, i % 2 ? steel : rust)
      for (let j = 0; j < 4; j++) put(a - 0.74 + j * 0.46, y + h - 1, z + 1.53, 0.33, 0.65, 0.05, black)
      if (i % 2 === 0) {
        const H = h + 2 + r() * 6
        put(a, y + H / 2, z, 0.76, H, 0.76, steel, 0, tubeGeo)
        for (let k = 0; k < 3; k++) put(a, y + H - k * 0.8, z, 0.8, 0.32, 0.8, 0xc97d57, 0, tubeGeo)
      }
      put(a, y + h, z, 2.4, 0.17, 3.3, black)
    }
    for (let j = 0; j < 2; j++) put(x + 5, y + 1 + j * 0.6, z + 2, 17, 0.39, 0.4, steel)
  }
  function wreck(x: number, y: number, z: number) {
    put(x, y + 0.42, z, 4, 0.7, 1.7, rust, -0.09)
    put(x - 0.2, y + 0.97, z, 2.2, 0.68, 1.54, steel, -0.09)
    put(x - 0.2, y + 1.34, z, 2.35, 0.13, 1.7, rust, -0.09)
    for (const i of [-1, 1]) {
      put(x + i * 1.24, y + 0.22, z + 0.84, 0.78, 0.78, 0.32, black, 0, stoneGeo)
      put(x - 0.2 + i * 0.5, y + 1, z + 0.786, 0.84, 0.48, 0.04, black, -0.09)
    }
  }
  for (let x = -28; x < 525; x += 0.27 + r() * 0.47) {
    const z = r() < 0.48 ? DEPTH.scenery - r() * 3.4 : DEPTH.foreground + r() * 0.5,
      s = 0.03 + r() ** 4 * 0.66
    put(
      x,
      height(x) - (z > 0 ? 1.1 + s + r() * 2.25 : 0.12),
      z,
      s * 2,
      s,
      s * 1.4,
      [0x945132, 0x593c32, sand, 0xe69f62][Math.floor(r() * 4)],
      r(),
      stoneGeo,
      r() * 3,
    )
    if (z < 0 && r() < 0.32)
      for (let j = 0; j < 8; j++) {
        put(x, height(x) + 0.04, Math.min(z, 3.8), 0.04, 0.22 + r() * 0.49, 0.05, 0x786037, r() * 2.4 - 1.2)
      }
  }
  for (let x = -26; x < 530; x += 1.6 + r() * 3) {
    put(
      x,
      height(x) - 0.54,
      -7 - r() * 6,
      5 + r() * 7,
      (x < 4 ? 0.64 : 1) + r() * (x < 4 ? 0.61 : 2.6),
      5,
      0xb7673c,
      r() * 0.3 - 0.15,
      stoneGeo,
    )
    put(
      x,
      height(x) - 5.4,
      DEPTH.foreground,
      4 + r() * 5,
      3.8 + r() * 2.2,
      1.5 + r(),
      r() > 0.5 ? 0x724031 : 0x86472d,
      r() * 0.18,
      stoneGeo,
    )
  }
  for (let x = 31; x < 530; x += 44) refinery(x, height(x) - 3.2, -16 - r() * 5)
  const barrier = START_BARRIER
  put(barrier.x - barrier.width / 2, barrier.height / 2, 0, barrier.width, barrier.height, 5, steel)
  for (let i = 0; i < 5; i++) put(barrier.x - 0.5, 0.31 + i * 0.62, 2.51, 1, 0.24, 0.07, 0xff9924, -0.24)
  for (let i = 0; i < 2; i++) {
    const wire = (t: number) => 3.56 - t * 0.56 - 4 * t * (1 - t) * (0.87 + i * 0.46) - i * 0.7
    for (let j = 0; j < 22; j++)
      beam(
        -11.7 + (8.5 * j) / 22,
        wire(j / 22),
        -11.7 + (8.5 * (j + 1)) / 22,
        wire((j + 1) / 22),
        -11.5,
        0.018,
      )
  }
  pylon(-11.7, -0.7, -11, 4.8)
  pylon(-3.2, -0.8, -12, 4.1)
  for (let x = 51; x < 530; x += 58) pylon(x, height(x) - 1, -9, 8 + r() * 5)
  for (let x = 14; x < 530; x += 19) {
    const z = -4.9,
      y = height(x),
      next = height(x + 19)
    put(x, y + 2.7, z, 0.16, 6.2, 0.18, steel, 0.045)
    put(x - 0.12, y + 5.32, z, 1.2, 0.12, 0.17, black)
    for (let j = 0; j < 2; j++) {
      let last = y + 5.45 - j * 0.44
      for (let i = 1; i <= 14; i++) {
        const t = i / 14,
          v = y + (next - y) * t + 5.45 - j * 0.44 - 4 * t * (1 - t) * (1.05 + j * 0.36)
        beam(x - 0.12 + (19 * (i - 1)) / 14, last, x - 0.12 + 19 * t, v, z, 0.026, black)
        last = v
      }
    }
    if (x > 0 && r() < 0.74) wreck(x + 3, height(x + 3) - 0.29, -3.8)
    if (r() < 0.7)
      for (let i = 0; i < 5; i++) {
        const a = x + i * 1.8
        put(a, height(a) + 0.35, -3, 0.13, 0.92, 0.14, steel)
        if (i < 4) beam(a, height(a) + 0.64, a + 1.8, height(a + 1.8) + 0.64, -3, 0.22, 0x8c7461)
      }
  }
  // Broken trusses and shelters along the industrial stretch.
  for (const x of [80, 156, 245, 305, 325, 352, 380, 409, 462]) {
    const y = height(x) - 0.5
    for (let k = 0; k < 4; k++) {
      const a = x + k * 3.2
      put(a, y + 2, -6, 0.2, 5.4, 0.23, rust)
      put(a, y + 2, -8, 0.2, 5.4, 0.23, steel)
      put(a, y + 4.74, -7, 0.23, 0.18, 2.5, steel)
      if (k === 3) break
      beam(a, y + 4.6, a + 3.2, y + 4.6, -6, 0.2, rust)
      beam(a, y + 3.7, a + 3.2, y + 3.7, -6, 0.12)
      beam(a, y + 3.7, a + 3.2, y + 4.6, -6, 0.1)
      if (k === 1) continue
      put(a + 1.55, y + 4.86, -7, 3.18, 0.11, 2.3, 0x735248, k ? -0.04 : 0.05)
      for (let j = 0; j < 7; j++) put(a + j * 0.5, y + 4.95, -7, 0.05, 0.04, 2.26, steel, k ? -0.04 : 0.05)
    }
    put(x + 6, y + 0.7, -8, 4.3, 2.9, 2.5, 0x935135)
    for (let j = 0; j < 13; j++) put(x + 4 + j * 0.33, y + 0.7, -6.73, 0.07, 2.86, 0.05, 0x623729)
    for (let k = 0; k < 3; k++)
      put(x + k * 0.71, y + 0.85, -3.4, 0.63, 1.04, 0.63, k === 1 ? steel : rust, 0, tubeGeo)
  }
  for (let x = 28; x < 490; x += 50) {
    for (const k of [-1, 1]) put(x + k * 1.36, height(x) + 1.35, -4, 0.15, 3.7, 0.16, steel)
    sign(
      x === 28 ? 'MERIDIAN   →' : x % 100 === 28 ? 'SECTOR  07' : '→  EAST',
      x,
      height(x) + 3.35,
      -4,
      4.1,
      1.5,
    )
  }
  for (const o of obstacles) {
    const shape = new T.Shape(obstacleProfile(o).map((p) => new T.Vector2(p.x, p.y)))
    const geo = new T.ExtrudeGeometry(shape, { depth: 2 * DEPTH.obstacle, bevelEnabled: false })
    const mesh = new T.Mesh(
      geo,
      new T.MeshStandardMaterial({
        color:
          o.kind === 'concrete'
            ? 0xb8a896
            : o.kind === 'metal'
              ? steel
              : o.kind === 'wreck'
                ? rust
                : 0x925537,
      }),
    )
    mesh.position.z = -DEPTH.obstacle
    mesh.castShadow = true
    scene.add(mesh)
    const face = DEPTH.obstacle + 0.012
    if (o.kind === 'concrete') {
      for (let i = -2; i <= 2; i++)
        put(
          o.x + i * 0.29,
          o.y + o.h * 0.52,
          face,
          0.15,
          o.h * 0.65,
          0.024,
          i % 2 ? 0x201e21 : 0xffae22,
          -0.42,
        )
    } else if (o.kind === 'wreck') {
      put(o.x, o.y + o.h * 0.75, face, o.w * 0.33, o.h * 0.32, 0.025, 0x293d3c)
      put(o.x, o.y + o.h * 0.75, face + 0.015, 0.08, o.h * 0.34, 0.02, rust)
      for (const s of [-1, 1]) {
        put(o.x + s * o.w * 0.24, o.y + 0.19, face, 0.55, 0.55, 0.17, black, 0, stoneGeo)
        put(o.x + s * o.w * 0.24, o.y + 0.19, face + 0.085, 0.27, 0.27, 0.04, steel, 0, stoneGeo)
      }
    } else if (o.kind === 'metal') {
      for (const side of [-1, 1])
        put(o.x, o.y + o.h * (0.5 + side * 0.26), face, o.w * (side > 0 ? 0.56 : 0.78), 0.064, 0.05, 0xb48157)
    }
    if (o.kind === 'metal')
      for (let i = 0; i < 6; i++) put(o.x, o.y + o.h, -0.46 + i * 0.18, o.w * 0.39, 0.025, 0.1, 0xe4a338)
  }
  for (const x of [193, 246, 358]) {
    for (let i = 0; i < 5; i++) {
      const a = x - 4 + i * 0.82
      for (const s of [-1, 1])
        beam(a - 0.26, height(a) - 0.32 + s * 0.14, a, height(a) - 0.32, 1, 0.075, 0xffbb29)
    }
  }
  for (let i = 0; i < 12; i++) {
    const a = 202 + i * 7,
      y = height(a)
    put(a, y - 1, -7, 1.22, 7, 1.8, 0x715249)
    if (i % 4 !== 2) put(a + 2, y + 2.45, -7, 6, 0.63, 2.1, steel, i % 2 ? 0.13 : -0.11)
  }
  for (const x of [100, 200, 300, 420, LENGTH]) {
    const y = height(x),
      finish = x === LENGTH
    for (const a of [-1, 1]) {
      put(x + a * (finish ? 3 : 1), y + 1.85, -2.69, 0.19, 4.3, 0.15, steel)
      for (let j = 0; j < 6; j++)
        put(x + a * (finish ? 3 : 1), y + 0.45 + j * 0.64, -2.69, 0.2, 0.27, 0.2, 0xf9ab31)
    }
    sign(
      finish
        ? 'EVAC  •  FINISH'
        : (
            { 100: 'WRECK YARD', 200: 'HIGHWAY', 300: 'DEAD FACTORY', 420: 'EVAC POINT' } as Record<
              number,
              string
            >
          )[x],
      x,
      y + 4.5,
      -2.6,
      finish ? 7 : 5,
      finish ? 2 : 1.28,
      finish,
    )
    if (finish)
      for (let i = 0; i < 12; i++)
        put(x + (i % 2) * 0.43, y + 0.03, -2.49 + i * 0.282, 0.43, 0.04, 0.28, 0xffebc8)
  }
  for (let i = 0; i < 8; i++) {
    const x = -10.5 + i * 1.85
    put(x, 0.18, -4.45, 0.13, 0.88, 0.16, steel)
    if (i !== 4) put(x + 0.91, 0.52, -4.45, 1.92, 0.16, 0.1, 0x6a493a, i === 3 ? -0.13 : 0)
  }
  const mat = new T.MeshStandardMaterial({ flatShading: true })
  for (const { g, ms, cs } of batches.values()) {
    const batch = new T.InstancedMesh(g, mat, ms.length)
    ms.forEach((m, i) => {
      batch.setMatrixAt(i, m)
      batch.setColorAt(i, cs[i])
    })
    batch.castShadow = batch.receiveShadow = true
    scene.add(batch)
  }
}
