/** 音效全部即時合成，不需要音檔。 */
export class Sfx {
  private ctx: AudioContext | null = null

  resume(): void {
    if (!this.ctx) {
      try {
        this.ctx = new AudioContext()
      } catch {
        return
      }
    }
    void this.ctx.resume()
  }

  private tone(type: OscillatorType, f0: number, f1: number, dur: number, vol: number): void {
    const ctx = this.ctx
    if (!ctx || ctx.state !== 'running') return
    const t = ctx.currentTime
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(f0, t)
    osc.frequency.exponentialRampToValueAtTime(f1, t + dur)
    gain.gain.setValueAtTime(0.0001, t)
    gain.gain.exponentialRampToValueAtTime(vol, t + 0.01)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    osc.connect(gain).connect(ctx.destination)
    osc.start(t)
    osc.stop(t + dur + 0.02)
  }

  /** ratio：獵物相對於玩家的大小，越大聲音越低沉。 */
  gulp(ratio: number): void {
    const base = 520 - Math.min(1, ratio) * 300
    this.tone('sine', base, base * 0.35, 0.13, 0.18)
  }

  death(): void {
    this.tone('sawtooth', 220, 40, 0.6, 0.15)
  }
}
