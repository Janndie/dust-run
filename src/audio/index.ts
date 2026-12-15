export class AudioBus {
  private ctx?: AudioContext
  private level?: GainNode
  private motor?: OscillatorNode
  private volume?: GainNode
  enable(on: boolean) {
    if (!window.AudioContext) return
    if (!this.ctx && on) {
      try {
        const c = (this.ctx = new AudioContext())
        this.level = c.createGain()
        this.level.connect(c.destination)
        this.volume = c.createGain()
        this.volume.gain.value = 0
        const filter = c.createBiquadFilter()
        filter.frequency.value = 250
        this.motor = c.createOscillator()
        this.motor.type = 'sawtooth'
        this.motor.connect(filter).connect(this.volume).connect(this.level)
        this.motor.start()
      } catch {
        return
      }
    }
    if (this.ctx && this.level) {
      this.level.gain.value = on ? 0.34 : 0
      if (on) void this.ctx.resume().catch(() => {})
    }
  }
  engine(speed: number, gas: boolean, active: boolean, health = 100, boosting = false) {
    if (!this.ctx || !this.motor || !this.volume) return
    const t = this.ctx.currentTime
    this.motor.frequency.setTargetAtTime(
      32 +
        (boosting ? 23 : 0) +
        (health < 60 ? 7 * Math.sin(t * 22) : 0) +
        Math.abs(speed) * 3.65 +
        (gas ? 16 : 0) +
        2 * Math.sin(t * 36),
      t,
      0.065,
    )
    this.volume.gain.setTargetAtTime(active ? (gas ? 0.38 : 0.16) * (health < 60 ? 1.32 : 1) : 0, t, 0.07)
  }
  note(from: number, to: number, duration = 0.24) {
    if (!this.ctx || !this.level) return
    const c = this.ctx,
      t = c.currentTime,
      o = c.createOscillator(),
      v = c.createGain()
    o.type = from < 100 ? 'triangle' : 'sine'
    o.frequency.setValueAtTime(from, t)
    o.frequency.exponentialRampToValueAtTime(to, t + duration)
    v.gain.setValueAtTime(0.45, t)
    v.gain.exponentialRampToValueAtTime(0.001, t + duration)
    o.connect(v).connect(this.level)
    o.start()
    o.stop(t + duration)
  }
}
