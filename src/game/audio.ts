/** 音效與背景音樂全部即時合成，不需要音檔。 */
export class Sfx {
  private ctx: AudioContext | null = null
  /** 音效的總音量（關掉音效時是 0）。 */
  private out: GainNode | null = null
  private enabled = true
  readonly music = new Music()

  resume(): void {
    if (!this.ctx) {
      try {
        this.ctx = new AudioContext()
      } catch {
        return
      }
      this.out = this.ctx.createGain()
      this.out.gain.value = this.enabled ? 1 : 0
      this.out.connect(this.ctx.destination)
      this.music.attach(this.ctx)
    }
    void this.ctx.resume()
  }

  setEnabled(on: boolean): void {
    this.enabled = on
    if (this.out) this.out.gain.value = on ? 1 : 0
  }

  private tone(
    type: OscillatorType,
    f0: number,
    f1: number,
    dur: number,
    vol: number,
    delay = 0,
  ): void {
    const ctx = this.ctx
    if (!ctx || ctx.state !== 'running' || !this.enabled) return
    const t = ctx.currentTime + delay
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(f0, t)
    osc.frequency.exponentialRampToValueAtTime(f1, t + dur)
    gain.gain.setValueAtTime(0.0001, t)
    gain.gain.exponentialRampToValueAtTime(vol, t + 0.01)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    osc.connect(gain).connect(this.out!)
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
    this.noise(
      0.25 + Math.min(1, strength) * 0.25,
      2200 - Math.min(1, strength) * 1400,
      0.08 + Math.min(1, strength) * 0.12,
    )
  }

  /** 一小段濾過、漸弱的噪音。 */
  private noise(
    dur: number,
    cutoff: number,
    vol: number,
    type: BiquadFilterType = 'lowpass',
  ): void {
    const ctx = this.ctx
    if (!ctx || ctx.state !== 'running' || !this.enabled) return
    const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * dur), ctx.sampleRate)
    const data = buf.getChannelData(0)
    for (let i = 0; i < data.length; i++)
      data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 2
    const src = ctx.createBufferSource()
    src.buffer = buf
    const filter = ctx.createBiquadFilter()
    filter.type = type
    filter.frequency.value = cutoff
    const gain = ctx.createGain()
    gain.gain.value = vol
    src.connect(filter).connect(gain).connect(this.out!)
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
      this.tone('sawtooth', 900 - i * 180, 220, 0.09, 0.07 * strength, i * 0.06)
  }

  /** 被黏液噎住：悶悶的咕嚕聲。 */
  slime(): void {
    this.tone('sine', 180, 70, 0.35, 0.16)
    this.tone('sine', 140, 60, 0.3, 0.1, 0.12)
  }

  /** 被螳螂蝦打到：一聲很短的爆裂。 */
  punch(): void {
    this.noise(0.08, 3000, 0.2, 'highpass')
    this.tone('square', 220, 60, 0.12, 0.1)
  }

  /** 噴墨：一陣低沉的噗。 */
  ink(): void {
    this.noise(0.35, 500, 0.12)
  }

  /** 衝刺：一陣往上掃的水流聲。 */
  dash(): void {
    this.noise(0.22, 900, 0.07, 'bandpass')
    this.tone('sine', 200, 420, 0.15, 0.04)
  }

  /** 解鎖新魚種：上行的三個音。 */
  unlock(): void {
    const notes = [659, 880, 1319]
    notes.forEach((f, i) => this.tone('triangle', f, f, 0.22, 0.09, i * 0.09))
  }

  /** 被掠食者盯上：兩聲短促的警示。 */
  threat(): void {
    this.tone('square', 740, 740, 0.07, 0.04)
    this.tone('square', 740, 740, 0.07, 0.04, 0.12)
  }

  /** 吃掉海鳥：先一聲高音的鳥叫，再一聲吞嚥。 */
  eatBird(): void {
    this.birdCall(1)
    this.gulp(0.4)
  }

  /** 海鳥的叫聲：快速往下滑的兩聲。 */
  birdCall(vol = 0.6): void {
    this.tone('triangle', 2100, 1300, 0.1, 0.05 * vol)
    this.tone('triangle', 2000, 1200, 0.12, 0.05 * vol, 0.13)
  }

  /** 長大了一級。 */
  grow(): void {
    this.tone('sine', 392, 523, 0.18, 0.08)
    this.tone('sine', 523, 784, 0.2, 0.07, 0.12)
  }

  death(): void {
    this.tone('sawtooth', 220, 40, 0.6, 0.15)
  }
}

/** 背景音樂的一種氣氛：音階（相對主音的半音）、主音、速度與音色。 */
interface Mood {
  root: number
  scale: readonly number[]
  /** 每一拍的秒數。 */
  beat: number
  /** 旋律的低通濾波：越深越悶。 */
  cutoff: number
  /** 旋律出現的機率。 */
  density: number
}

const MOODS = {
  // 淺海：明亮的大調五聲音階，輕快
  shallow: { root: 57, scale: [0, 2, 4, 7, 9], beat: 0.32, cutoff: 3200, density: 0.55 },
  // 暮光層～深海：小調，慢下來
  twilight: { root: 52, scale: [0, 3, 5, 7, 10], beat: 0.45, cutoff: 1600, density: 0.4 },
  // 深淵：幾乎只剩低音和零星的音
  abyss: { root: 45, scale: [0, 1, 5, 7, 8], beat: 0.7, cutoff: 800, density: 0.22 },
  // 洞窟：有回音感的全音音階
  cave: { root: 50, scale: [0, 2, 4, 6, 8, 10], beat: 0.55, cutoff: 1300, density: 0.3 },
} as const satisfies Record<string, Mood>

export type MoodName = keyof typeof MOODS

const midi = (n: number) => 440 * 2 ** ((n - 69) / 12)

/**
 * 程序產生的背景音樂：持續的和弦墊底＋隨機的五聲音階旋律，再加上簡單的回音。
 * 依所在深度（或洞窟）換氣氛，換的時候交叉淡入淡出。
 */
export class Music {
  private ctx: AudioContext | null = null
  private out: GainNode | null = null
  private bus: BiquadFilterNode | null = null
  private enabled = true
  private mood: MoodName = 'shallow'
  private timer = 0
  private nextBeat = 0
  private step = 0
  private pads: { osc: OscillatorNode[]; gain: GainNode } | null = null

  attach(ctx: AudioContext): void {
    this.ctx = ctx
    this.out = ctx.createGain()
    this.out.gain.value = this.enabled ? 0.5 : 0
    // 回音：一條帶回授的延遲線
    const delay = ctx.createDelay(1)
    delay.delayTime.value = 0.36
    const feedback = ctx.createGain()
    feedback.gain.value = 0.35
    const wet = ctx.createGain()
    wet.gain.value = 0.35
    this.bus = ctx.createBiquadFilter()
    this.bus.type = 'lowpass'
    this.bus.frequency.value = MOODS.shallow.cutoff
    this.bus.connect(this.out)
    this.bus.connect(delay)
    delay.connect(feedback).connect(delay)
    delay.connect(wet).connect(this.out)
    this.out.connect(ctx.destination)
    this.nextBeat = ctx.currentTime + 0.1
    this.startPad()
    this.timer = window.setInterval(() => this.schedule(), 100)
  }

  setEnabled(on: boolean): void {
    this.enabled = on
    if (this.out && this.ctx) this.out.gain.setTargetAtTime(on ? 0.5 : 0, this.ctx.currentTime, 0.3)
  }

  setMood(mood: MoodName): void {
    if (mood === this.mood) return
    this.mood = mood
    if (!this.ctx || !this.bus) return
    this.bus.frequency.setTargetAtTime(MOODS[mood].cutoff, this.ctx.currentTime, 1.5)
    this.startPad()
  }

  dispose(): void {
    clearInterval(this.timer)
    this.out?.disconnect()
  }

  /** 墊底的和弦：主音、五度、高八度，三個稍微走音的鋸齒波經過低通，緩慢淡入。 */
  private startPad(): void {
    const ctx = this.ctx
    if (!ctx || !this.bus) return
    const t = ctx.currentTime
    if (this.pads) {
      const old = this.pads
      old.gain.gain.setTargetAtTime(0, t, 1.2)
      for (const o of old.osc) o.stop(t + 6)
    }
    const m = MOODS[this.mood]
    const gain = ctx.createGain()
    gain.gain.value = 0
    gain.gain.setTargetAtTime(0.045, t, 2)
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 500
    lp.connect(gain).connect(this.bus)
    const osc = [0, 7, 12].map((iv, i) => {
      const o = ctx.createOscillator()
      o.type = 'sawtooth'
      o.frequency.value = midi(m.root - 12 + iv)
      o.detune.value = (i - 1) * 7
      o.connect(lp)
      o.start(t)
      return o
    })
    this.pads = { osc, gain }
  }

  /** 每 100ms 預先排好接下來的音符（WebAudio 的時間比 setInterval 準）。 */
  private schedule(): void {
    const ctx = this.ctx
    if (!ctx || !this.bus || ctx.state !== 'running') return
    if (this.nextBeat < ctx.currentTime) this.nextBeat = ctx.currentTime + 0.05
    while (this.nextBeat < ctx.currentTime + 0.3) {
      const m = MOODS[this.mood]
      if (this.enabled) this.note(m, this.nextBeat)
      this.nextBeat += m.beat
      this.step++
    }
  }

  private note(m: Mood, t: number): void {
    // 每 8 拍一次低音
    if (this.step % 8 === 0) this.pluck(midi(m.root - 12), t, 1.6, 0.09, 'sine')
    if (Math.random() > m.density) return
    const deg = m.scale[Math.floor(Math.random() * m.scale.length)]!
    const oct = Math.random() < 0.3 ? 12 : 0
    this.pluck(midi(m.root + deg + oct), t, m.beat * 2.5, 0.05, 'triangle')
  }

  private pluck(freq: number, t: number, dur: number, vol: number, type: OscillatorType): void {
    const ctx = this.ctx!
    const o = ctx.createOscillator()
    const g = ctx.createGain()
    o.type = type
    o.frequency.value = freq
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(vol, t + 0.02)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    o.connect(g).connect(this.bus!)
    o.start(t)
    o.stop(t + dur + 0.05)
  }
}
