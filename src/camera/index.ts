import { OrthographicCamera, Vector3, MathUtils } from 'three'
import type { Drive, DriveRenderPose } from '../physics'
import { height } from '../track'

/** Camera framing is damped across screen-mode changes to avoid a visible snap
 * (the showroom and race cameras use different yaw, zoom and target offsets). */
export class Camera {
  eye = new OrthographicCamera(-1, 1, 1, -1, 0.1, 115)
  target = new Vector3()
  private initialized = false
  private targetInitialized = false
  private width = 1
  private yaw = 0
  private pitch = 0

  update(
    d: Drive,
    showroom: boolean,
    time: number,
    dt: number,
    aspect: number,
    pose?: Pick<DriveRenderPose, 'x' | 'y'>,
  ) {
    const portrait = aspect < 0.92
    const desiredWidth = showroom
      ? Math.max(portrait ? 6.5 : 9.7, Math.min(11.3, aspect * 6.16))
      : Math.max(13, Math.min(34, aspect * 14.4))
    const desiredYaw = showroom ? 0.53 + Math.sin(time * 0.17) * 0.045 : 0
    const desiredPitch = showroom ? 0.102 : 0.134
    const x = pose?.x ?? d.x
    const y = pose?.y ?? d.y

    if (!this.initialized) {
      this.width = desiredWidth
      this.yaw = desiredYaw
      this.pitch = desiredPitch
      this.initialized = true
    } else {
      // Smooth the showroom-to-race transition instead of instantly rotating,
      // zooming and reframing the truck in the same frame.
      this.width = MathUtils.damp(this.width, desiredWidth, 7.5, dt)
      this.yaw = MathUtils.damp(this.yaw, desiredYaw, showroom ? 3.5 : 6.5, dt)
      this.pitch = MathUtils.damp(this.pitch, desiredPitch, 6.5, dt)
    }

    const w = this.width
    const h = w / aspect
    const cx = showroom
      ? x - (portrait ? 0 : w * 0.185) / Math.cos(this.yaw)
      : x + w * 0.158 + Math.max(-1, d.speed * 0.13)
    const cy = showroom
      ? 1.2 + h * (portrait ? (document.body.dataset.screen === 'garage' ? -0.17 : 0.003) : 0.099)
      : Math.max(y - 0.8, height(x) * 0.63 + height(x + 5) * 0.37) + h * 0.19

    if (!this.targetInitialized) {
      this.target.set(cx, cy, 0)
      this.targetInitialized = true
    } else {
      const follow = showroom ? 8.5 : 6.6
      this.target.x = MathUtils.damp(this.target.x, cx, follow, dt)
      this.target.y = MathUtils.damp(this.target.y, cy, follow, dt)
    }

    const cam = this.eye
    cam.left = -w / 2
    cam.right = w / 2
    cam.top = h / 2
    cam.bottom = -h / 2
    cam.updateProjectionMatrix()
    cam.position
      .set(Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), Math.cos(this.yaw) * Math.cos(this.pitch))
      .multiplyScalar(45)
      .add(this.target)
    cam.lookAt(this.target)
    return (this.target.y - height(x)) / h - 0.18
  }
}
