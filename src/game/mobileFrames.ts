// 以累積期限對齊螢幕刷新。90 Hz 也能交替等待一或兩次刷新。
export class MobileFrames {
  private next = 0
  private rate = 0
  private start = 0
  private frames = 0
  private healthy = 0
  pixelRatio = 1.25

  due(now: number, playing: boolean, paused: boolean) {
    const rate = paused ? 15 : playing ? 60 : 30
    const period = 1000 / rate
    if (rate !== this.rate || now - this.next > 250) {
      this.rate = rate
      this.next = this.start = now
      this.frames = this.healthy = 0
    }
    if (now < this.next - 1) return false
    this.next += period
    if (this.next <= now + 1) this.next = now + period
    return true
  }

  // 以兩秒平均濾掉單次卡頓。連續穩定 20 秒才逐級恢復。
  sample(now: number) {
    if (this.rate !== 60) return false
    const elapsed = now - this.start
    if (elapsed < 2000) {
      this.frames++
      return false
    }
    const fps = (this.frames * 1000) / elapsed
    this.start = now
    this.frames = 1
    this.healthy = fps >= 59 ? this.healthy + 1 : 0
    const old = this.pixelRatio
    if (fps < 55) this.pixelRatio = Math.max(0.875, old - 0.125)
    if (this.healthy >= 10) {
      this.pixelRatio = Math.min(1.25, old + 0.125)
      this.healthy = 0
    }
    return old !== this.pixelRatio
  }
}
