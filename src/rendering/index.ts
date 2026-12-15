import * as T from 'three'
import { ActorView } from './actors'
import { DebugView } from './debug'
import { world } from './world'
import { Sky } from './sky'
import { Camera } from '../camera'
import { Vehicle } from '../vehicle'
import { Particles } from '../particles'
import type { Drive } from '../physics'
export class View {
  private scene = new T.Scene()
  readonly debug = new DebugView()
  private actors = new ActorView(this.scene)
  private tremor = 0
  private camera = new Camera()
  private sky = new Sky()
  private vehicle = new Vehicle()
  private pulses: T.Mesh[] = []
  private sun = new T.DirectionalLight(0xffdcaa, 3.3)
  private renderer: T.WebGLRenderer
  private fx: Particles
  private low = matchMedia('(pointer:coarse)').matches || navigator.hardwareConcurrency <= 4
  constructor(canvas: HTMLCanvasElement, context: WebGL2RenderingContext) {
    const renderer = (this.renderer = new T.WebGLRenderer({ canvas, context, alpha: true, antialias: true }))
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = T.PCFSoftShadowMap
    renderer.toneMapping = T.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.16
    const s = this.sun
    s.castShadow = true
    const size = this.low ? 512 : 1536
    s.shadow.mapSize.set(size, size)
    Object.assign(s.shadow.camera, { left: -15, right: 15, top: 12, bottom: -12, near: 1, far: 68 })
    s.shadow.normalBias = 0.024
    s.shadow.bias = -0.00035
    this.scene.add(s, s.target, new T.HemisphereLight(0xfff4ee, 0xc18e80, 1.66))
    const fill = new T.DirectionalLight(0xa3dcff, 0.75)
    fill.position.set(0, 6, 9)
    this.scene.add(fill)
    this.scene.fog = new T.Fog(0xf3a465, 47, 73)
    world(this.scene)
    this.scene.add(this.vehicle.root)
    const core = new T.SphereGeometry(0.115, 8, 6)
    const light = new T.MeshBasicMaterial({ color: 0xbbffff, toneMapped:false })
    const halo = new T.MeshBasicMaterial({ color: 0x31ffe8, transparent:true, opacity:.34, depthWrite:false })
    for(let i=0;i<8;i++){
      const bolt = new T.Mesh(core,light)
      const glow = new T.Mesh(core,halo)
      glow.scale.setScalar(1.9)
      bolt.add(glow)
      this.pulses.push(bolt)
      this.scene.add(bolt)
    }
    this.fx = new Particles(this.scene, this.low)
    this.resize()
    window.addEventListener('resize', () => { this.resizePending = true })
  }
  private resizePending = false
  private resize() {
    this.resizePending = false
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, this.low ? 1.15 : 1.65))
    this.renderer.setSize(innerWidth, innerHeight, false)
  }
  frame(d: Drive, showroom: boolean, time: number, dt: number, hit: number, alpha = 1) {
    if (this.resizePending) this.resize()
    const pose = d.renderPose(alpha)
    const offset = this.camera.update(d, showroom, time, dt, innerWidth / innerHeight, pose)
    this.tremor = showroom ? 0 : Math.max(this.tremor * Math.exp(-dt * 12), hit * 0.115)
    this.camera.eye.position.y += this.tremor * Math.sin(time * 86)
    this.camera.eye.position.x += this.tremor * Math.cos(time * 75) * 0.6
    this.sky.draw(pose.x, offset, innerWidth / innerHeight)
    this.vehicle.update({ ...pose, kit: d.kit, aim: d.aim })
    const pulses = String(d.encounters.bolts.length)
    if(this.renderer.domElement.dataset.pulses !== pulses) this.renderer.domElement.dataset.pulses = pulses
    this.pulses.forEach((sphere,i)=>{
      const b = d.encounters.bolts?.[i]
      sphere.visible = !!b
      if(b) sphere.position.set(b.x,b.y,0)
    })
    this.actors.update(d, showroom, time)
    this.sun.position.set(pose.x + 9, pose.y + 11, -10)
    this.sun.target.position.set(pose.x, pose.y, 0)
    this.fx.update(d, dt, showroom, hit)
    this.renderer.render(this.scene, this.camera.eye)
    this.debug.draw(d, this.camera.eye, !showroom)
  }
}
