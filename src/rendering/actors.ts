import * as T from 'three'
import type Matter from 'matter-js'
import { dimensions, type Actor } from '../gameplay'
import type { Drive } from '../physics'
import { SCALE } from '../physics/dimensions'

const dark = 0x29262a,
  leather = 0x4b3227,
  metal = 0x88817a,
  ochre = 0xffbb37
const poses = ['walker', 'crawler', 'heavy']
const skinColors = [0x91af7c, 0xb1b273, 0x7da891, 0x83a581]
const clothColors = [0x97412d, 0x386060, 0x754249, 0x45606d, 0x96733b]
const xOf = (b: Matter.Body) => b.position.x / SCALE
const yOf = (b: Matter.Body) => -b.position.y / SCALE

// All actors share a bounded set of instanced geometries. The active window in
// Encounters controls lifetime. Releasing an actor immediately returns its slots.
export class ActorView {
  private batches: T.InstancedMesh[] = []
  private part = new T.Object3D()
  private paint = new T.Color()
  private x = 0
  private y = 0
  private angle = 0
  private z = 0
  constructor(scene: T.Scene) {
    const surface = new T.MeshStandardMaterial({ flatShading: true, roughness: 0.85 })
    const shapes = [
      new T.BoxGeometry(),
      new T.CylinderGeometry(0.5, 0.43, 1, 7),
      new T.DodecahedronGeometry(0.55, 0),
      new T.CylinderGeometry(0.5, 0.5, 1, 14),
      new T.BoxGeometry(),
    ]
    shapes.forEach((g, i) => {
      const mesh = new T.InstancedMesh(
        g,
        i === 4 ? new T.MeshBasicMaterial({ toneMapped: false }) : surface,
        [1350, 560, 210, 128, 320][i],
      )
      mesh.count = 0
      mesh.frustumCulled = false
      mesh.castShadow = i !== 4
      mesh.receiveShadow = i !== 4
      this.batches.push(mesh)
      scene.add(mesh)
    })
  }
  private origin(x: number, y: number, z: number, angle: number) {
    this.x = x
    this.y = y
    this.angle = angle
    this.z = z
  }
  private piece(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    col: number,
    rot = 0,
    shape = 0,
  ) {
    const mesh = this.batches[shape],
      i = mesh.count
    if (i >= mesh.instanceMatrix.count) return
    const s = Math.sin(this.angle),
      c = Math.cos(this.angle),
      p = this.part
    p.position.set(this.x + x * c - y * s, this.y + x * s + y * c, this.z + z)
    p.rotation.set(0, 0, this.angle + rot)
    p.scale.set(w, h, d)
    p.updateMatrix()
    mesh.setMatrixAt(i, p.matrix)
    mesh.setColorAt(i, this.paint.setHex(col))
    mesh.count++
  }
  private zombie(a: Actor, carX: number) {
    const { body, phase, kind, id, hit, limbs } = a
    const crawl = kind === 'crawler',
      heavy = kind === 'heavy'
    const size = heavy ? 1.14 : crawl ? 0.84 : 1
    const x = xOf(body),
      y = yOf(body),
      dir = x >= carX ? 1 : -1
    const skin = skinColors[id % 4],
      cloth = heavy ? 0xac4c22 : clothColors[id % 5]
    const { w, h } = dimensions(a, -1)
    this.origin(x, y, 0, -body.angle)
    this.piece(0, 0, 0, w, h, w * 0.89, cloth, 0, 1)
    this.piece(0, -h * 0.39, 0.005, w * 0.9, h * 0.19, w * 0.94, leather)
    this.piece(-w * 0.1, h * 0.25, w * 0.43, w * 0.71, h * 0.092, 0.033, heavy ? 0xf8bf45 : dark, -0.51)
    this.piece(w * 0.14, -h * 0.04, w * 0.46, w * 0.36, h * 0.11, 0.035, 0x2d3431, 0.18)
    for (let k = 0; k < 3; k++)
      this.piece(
        (k - 1) * w * 0.22,
        -h * 0.43,
        0.07,
        w * 0.22,
        h * (0.12 + 0.07 * (k % 2)),
        0.24,
        cloth,
        0.19 * (k - 1),
      )
    if (heavy) {
      this.piece(0.28, 0.06, 0, 0.23, 0.58, 0.54, 0x4c4d3a, 0.04)
      this.piece(0, 0.04, 0.3, 0.45, 0.28, 0.06, dark)
      this.piece(0, 0.04, 0.34, 0.43, 0.055, 0.02, ochre)
    }
    const head = limbs[0]
    this.origin(xOf(head), yOf(head), 0.02, -head.angle)
    const skull = dimensions(a, 0).w
    this.piece(0, 0, 0, skull, skull * 1.1, skull * 0.98, skin, 0, 2)
    this.piece(
      -dir * skull * 0.18,
      -skull * 0.23,
      0.025,
      skull * 0.69,
      skull * 0.45,
      skull * 0.78,
      skin,
      0.09,
    )
    this.piece(-dir * skull * 0.24, -skull * 0.21, skull * 0.41, skull * 0.47, 0.045, 0.03, 0x332523, 0.12)
    this.piece(
      -dir * skull * 0.22,
      skull * 0.078,
      skull * 0.415,
      skull * 0.54,
      skull * 0.25,
      0.035,
      0x26332b,
      0.09,
    )
    this.piece(-dir * skull * 0.31, skull * 0.075, skull * 0.47, 0.075, 0.05, 0.032, 0xffda53, 0.09, 4)
    this.piece(-dir * skull * 0.45, -0.007, 0, 0.085, 0.078, 0.18, skin)
    if (heavy || id % 3 === 0) {
      this.piece(0, skull * 0.36, 0, skull * 1.08, skull * 0.43, skull, heavy ? 0xe09226 : 0x4c4e37, 0, 1)
      this.piece(-dir * 0.054, skull * 0.23, 0, skull * 1.19, 0.043, skull * 1.02, dark)
    } else {
      this.piece(0.044, skull * 0.36, 0, skull * 0.77, 0.113, skull * 0.83, 0x2a3630, 0.19, 2)
      this.piece(0.124, skull * 0.19, 0, 0.072, 0.13, 0.25, dark, -0.32)
    }
    for (let k = 1; k <= 8; k++) {
      const arm = (k - 1) % 4 < 2,
        upper = k <= 4,
        side = k % 2 ? 1 : -1
      const { w: t, h: length } = dimensions(a, k)
      const limb = limbs[k]
      this.origin(xOf(limb), yOf(limb), side * (arm ? w * 0.52 : w * 0.235), -limb.angle)
      this.piece(0, 0, 0, t, length, t * 1.12, arm ? (upper ? cloth : skin) : 0x354047, 0, 1)
      if (!upper)
        this.piece(
          -0.021,
          -length * 0.37,
          0,
          t * (arm ? 1.09 : 1.55),
          t * 0.72,
          t * 1.15,
          arm ? skin : dark,
          0,
          arm ? 2 : 0,
        )
      else this.piece(0, -length * 0.33, 0, t * 1.13, 0.052, t * 1.17, arm ? leather : dark)
    }
  }
  private prop(a: Actor, time: number) {
    const { body, w, h, kind } = a
    this.origin(xOf(body), yOf(body), a.hit ? 0.38 : 0, -body.angle)
    if (kind === 'fragment') {
      this.piece(0, 0, 0, w, h, 0.17, 0xd28a45)
      return
    }
    if (kind === 'crate') {
      this.piece(0, 0, 0, w, h, 0.66, 0x87502d)
      for (let i = -2; i <= 2; i++)
        this.piece(i * w * 0.18, 0, 0.34, w * 0.165, h * 0.95, 0.034, i % 2 ? 0xaf7134 : 0xc68442)
      for (const s of [-1, 1]) {
        this.piece((s * (w - 0.078)) / 2, 0, 0.38, 0.076, h, 0.063, 0xe0a964)
        this.piece(0, (s * (h - 0.078)) / 2, 0.38, w, 0.076, 0.063, 0xd19958)
        this.piece(0, 0, 0.388, w, 0.063, 0.064, 0xf1b965, s * 0.7)
      }
      return
    }
    if (kind === 'barrel') {
      this.piece(0, 0, 0, w, h, w, 0xb1351e, 0, 3)
      for (const k of [-0.46, -0.23, 0.23, 0.46])
        this.piece(0, k * h, 0, w * 1.035, 0.043, w * 1.035, dark, 0, 3)
      this.piece(0, 0, 0, w * 1.01, 0.17, w * 1.01, 0xe4b767, 0, 3)
      this.piece(0, 0, 0.335, 0.125, 0.125, 0.015, dark, Math.PI / 4)
      return
    }
    const tint = kind === 'fuel' ? 0xffbe32 : kind === 'cash' ? 0xffde79 : 0x66e5ca
    this.piece(0, 0, 0, w, h, 0.34, kind === 'fuel' ? 0xb93d17 : 0x254442)
    for (const side of [-1, 1]) this.piece(side * w * 0.35, 0, 0.185, 0.047, h * 0.98, 0.04, tint)
    if (kind === 'fuel') {
      this.piece(0.11, h * 0.51, 0, 0.13, 0.09, 0.18, dark)
      this.piece(0, 0.045, 0.19, w * 0.54, 0.062, 0.05, tint, 0.84)
      this.piece(0, 0.045, 0.19, w * 0.54, 0.062, 0.05, tint, -0.84)
    } else {
      this.piece(0, 0, 0.185, w * 0.42, 0.065, 0.045, tint, 0, 4)
      this.piece(0, 0, 0.19, 0.056, h * 0.57, 0.045, tint, 0, 4)
    }
    for (const side of [-1, 1])
      this.piece(
        side * 0.093,
        h * 0.5 + 0.33 + Math.sin(time * 4) * 0.065,
        0.06,
        0.255,
        0.066,
        0.05,
        tint,
        side * 0.54,
        4,
      )
  }
  update(d: Drive, showroom: boolean, time: number) {
    for (const b of this.batches) b.count = 0
    if (!showroom)
      for (const a of d.encounters.actors) {
        if (Math.abs(xOf(a.body) - d.x) > 33) continue
        if (poses.includes(a.kind)) this.zombie(a, d.x)
        else this.prop(a, time)
      }
    for (const b of this.batches) {
      b.visible = b.count > 0
      if (!b.visible) continue
      b.instanceMatrix.needsUpdate = true
      if (b.instanceColor) b.instanceColor.needsUpdate = true
    }
  }
}
