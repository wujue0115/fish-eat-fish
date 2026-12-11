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

  /** 出入水面的水花聲：一小段濾過的噪音，strength 越大越響、越低沉。 */
  splash(strength: number): void {
    const ctx = this.ctx
    if (!ctx || ctx.state !== 'running') return
    const dur = 0.25 + Math.min(1, strength) * 0.25
    const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * dur), ctx.sampleRate)
    const data = buf.getChannelData(0)
    for (let i = 0; i < data.length; i++)
      data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 2
    const src = ctx.createBufferSource()
    src.buffer = buf
    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.value = 2200 - Math.min(1, strength) * 1400
    const gain = ctx.createGain()
    gain.gain.value = 0.08 + Math.min(1, strength) * 0.12
    src.connect(filter).connect(gain).connect(ctx.destination)
    src.start()
  }

  /** 河豚鼓起來的「啵」。 */
  pop(): void {
    this.tone('sine', 260, 720, 0.12, 0.12)
  }

  /** 被刺到。 */
  hurt(): void {
    this.tone('square', 480, 120, 0.2, 0.09)
  }

  /** 中毒：往下滑的悶聲。 */
  poison(): void {
    this.tone('triangle', 360, 90, 0.5, 0.14)
  }

  /** 電鰻放電：一串快速抖動的鋸齒波。 */
  zap(strength = 1): void {
    for (let i = 0; i < 3; i++)
      setTimeout(() => this.tone('sawtooth', 900 - i * 180, 220, 0.09, 0.07 * strength), i * 60)
  }

  death(): void {
    this.tone('sawtooth', 220, 40, 0.6, 0.15)
  }
}
