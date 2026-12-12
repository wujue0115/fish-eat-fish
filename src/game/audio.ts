/**
 * 音效與背景音樂，全部即時合成，不需要音檔。
 *
 * 設計原則：
 * - 主要能量放在 600 Hz～2 kHz，起音柔和（幾毫秒的淡入），避免刺耳的高頻與方波、鋸齒波的硬邊。
 * - 水下的聲音以「泡泡」為基礎：泡泡的共振頻率約 3.26 / 半徑（公尺）Hz（Minnaert），
 *   聲音是快速衰減的正弦波，靠近水面時音高往上滑，聽起來就是「啵」。
 * - 旋律只用五聲音階與五度、八度這些和諧的音程。
 * - 所有聲音共用一個合成的殘響（衰減的立體聲噪音當脈衝響應），再經過壓縮器，音量不會爆。
 * - 背景音樂仿 Eno《Music for Airports》的作法：好幾條長度互不整除的循環，
 *   各自在自己的週期上彈一個音，疊起來永遠不會完全重複；底下墊著低通過的海水聲。
 */

const midi = (n: number) => 440 * 2 ** ((n - 69) / 12)

/** 共用的混音架構：音效、音樂各一條匯流排，都送一部分到殘響，最後經過壓縮器輸出。 */
interface Mixer {
  ctx: AudioContext
  sfx: GainNode
  music: GainNode
  reverb: GainNode
  noise: AudioBuffer
}

/** 殘響的脈衝響應：兩聲道各自的噪音，指數衰減，越後面越悶（高頻先消失）。 */
function impulse(ctx: AudioContext, seconds: number, decay: number): AudioBuffer {
  const len = Math.floor(ctx.sampleRate * seconds)
  const buf = ctx.createBuffer(2, len, ctx.sampleRate)
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch)
    let lp = 0
    for (let i = 0; i < len; i++) {
      const t = i / len
      // 一階低通，係數隨時間變小：尾巴越來越暗
      const k = 0.9 - t * 0.75
      lp += (Math.random() * 2 - 1 - lp) * k
      d[i] = lp * (1 - t) ** decay
    }
  }
  return buf
}

/** 兩秒的粉紅噪音（比白噪音柔和），音效與海水聲共用。 */
function pinkNoise(ctx: AudioContext): AudioBuffer {
  const len = ctx.sampleRate * 2
  const buf = ctx.createBuffer(1, len, ctx.sampleRate)
  const d = buf.getChannelData(0)
  let b0 = 0
  let b1 = 0
  let b2 = 0
  for (let i = 0; i < len; i++) {
    const w = Math.random() * 2 - 1
    b0 = 0.99765 * b0 + w * 0.099046
    b1 = 0.963 * b1 + w * 0.2965164
    b2 = 0.57 * b2 + w * 1.0526913
    d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.2
  }
  return buf
}

function createMixer(ctx: AudioContext): Mixer {
  const comp = ctx.createDynamicsCompressor()
  comp.threshold.value = -18
  comp.knee.value = 12
  comp.ratio.value = 4
  comp.attack.value = 0.004
  comp.release.value = 0.25
  // 最後再柔一點：把 9 kHz 以上的毛邊磨掉
  const tone = ctx.createBiquadFilter()
  tone.type = 'lowpass'
  tone.frequency.value = 9000
  tone.Q.value = 0.5
  comp.connect(tone).connect(ctx.destination)

  const convolver = ctx.createConvolver()
  convolver.buffer = impulse(ctx, 3.2, 2.6)
  const reverb = ctx.createGain()
  reverb.gain.value = 0.9
  reverb.connect(convolver).connect(comp)

  const sfx = ctx.createGain()
  sfx.connect(comp)
  const sfxSend = ctx.createGain()
  sfxSend.gain.value = 0.22
  sfx.connect(sfxSend).connect(reverb)

  const music = ctx.createGain()
  music.connect(comp)
  const musicSend = ctx.createGain()
  musicSend.gain.value = 0.75
  music.connect(musicSend).connect(reverb)

  return { ctx, sfx, music, reverb, noise: pinkNoise(ctx) }
}

/** 一個聲音的包絡：起音秒數、到達的音量、衰減到幾乎無聲的秒數。 */
function envelope(g: AudioParam, t: number, attack: number, peak: number, decay: number): void {
  g.setValueAtTime(0, t)
  g.linearRampToValueAtTime(peak, t + attack)
  g.setTargetAtTime(0, t + attack, decay / 4)
}

export class Sfx {
  private mix: Mixer | null = null
  private enabled = true
  readonly music = new Music()

  constructor() {
    if (typeof document !== 'undefined')
      document.addEventListener('visibilitychange', () => {
        // 切到別的分頁就安靜下來
        const ctx = this.mix?.ctx
        if (!ctx) return
        if (document.hidden) void ctx.suspend()
        else void ctx.resume()
      })
  }

  /** 第一次呼叫時建立音訊（瀏覽器規定要在使用者操作之後）；回傳音訊開始運作的時機。 */
  resume(): Promise<void> {
    if (!this.mix) {
      try {
        this.mix = createMixer(new AudioContext())
      } catch {
        return Promise.resolve()
      }
      this.mix.sfx.gain.value = this.enabled ? 0.9 : 0
      this.music.attach(this.mix)
    }
    return this.mix.ctx.resume().catch(() => {})
  }

  setEnabled(on: boolean): void {
    this.enabled = on
    const m = this.mix
    if (m) m.sfx.gain.setTargetAtTime(on ? 0.9 : 0, m.ctx.currentTime, 0.05)
  }

  /** 可以出聲時回傳現在的時間，否則回傳 null。 */
  private now(): number | null {
    const ctx = this.mix?.ctx
    if (!ctx || ctx.state !== 'running' || !this.enabled) return null
    return ctx.currentTime
  }

  /** 一個聲音的輸出：音量包絡＋左右聲道位置。 */
  private voice(t: number, attack: number, peak: number, decay: number, pan = 0): GainNode {
    const { ctx, sfx } = this.mix!
    const g = ctx.createGain()
    envelope(g.gain, t, attack, peak, decay)
    if (pan !== 0) {
      const p = ctx.createStereoPanner()
      p.pan.value = pan
      g.connect(p).connect(sfx)
    } else {
      g.connect(sfx)
    }
    return g
  }

  /**
   * 一顆泡泡：半徑 r 毫米的泡泡以 Minnaert 頻率共振，衰減很快，音高往上滑。
   * 小泡泡高而短，大泡泡低而長。
   */
  private bubble(t: number, r: number, vol: number, pan = 0): void {
    const { ctx } = this.mix!
    const f = 3260 / r
    const life = 0.025 + r * 0.012
    const o = ctx.createOscillator()
    o.type = 'sine'
    o.frequency.setValueAtTime(f, t)
    o.frequency.exponentialRampToValueAtTime(f * (1.5 + Math.random() * 0.4), t + life)
    o.connect(this.voice(t, 0.002, vol, life, pan))
    o.start(t)
    o.stop(t + life * 2 + 0.05)
  }

  /** 一串泡泡：n 顆，在 spread 秒內冒出，半徑在 r0～r1 毫米之間。 */
  private bubbles(t: number, n: number, spread: number, r0: number, r1: number, vol: number): void {
    for (let i = 0; i < n; i++) {
      const dt = Math.random() ** 1.6 * spread
      const r = r0 + Math.random() * (r1 - r0)
      this.bubble(t + dt, r, vol * (0.5 + Math.random() * 0.5), (Math.random() - 0.5) * 0.6)
    }
  }

  /** 濾過的噪音：可以讓濾波器的頻率從 f0 掃到 f1。 */
  private hiss(
    t: number,
    dur: number,
    type: BiquadFilterType,
    f0: number,
    f1: number,
    q: number,
    vol: number,
    attack = 0.01,
  ): void {
    const { ctx, noise } = this.mix!
    const src = ctx.createBufferSource()
    src.buffer = noise
    src.loop = true
    const filter = ctx.createBiquadFilter()
    filter.type = type
    filter.Q.value = q
    filter.frequency.setValueAtTime(f0, t)
    filter.frequency.exponentialRampToValueAtTime(f1, t + dur)
    src.connect(filter).connect(this.voice(t, attack, vol, dur))
    src.start(t, Math.random() * 1.5)
    src.stop(t + dur * 1.6 + 0.05)
  }

  /** 低沉的悶擊：音高快速往下掉的正弦波，像在水裡撞到東西。 */
  private thump(t: number, f0: number, f1: number, dur: number, vol: number): void {
    const { ctx } = this.mix!
    const o = ctx.createOscillator()
    o.type = 'sine'
    o.frequency.setValueAtTime(f0, t)
    o.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.7)
    o.connect(this.voice(t, 0.003, vol, dur))
    o.start(t)
    o.stop(t + dur * 1.6 + 0.05)
  }

  /**
   * 木琴般的音：基音＋一個很快消失的高泛音（木琴的第二個泛音約在 4 倍），
   * 起音 4 毫秒，不會有「喀」的一聲。
   */
  private mallet(t: number, freq: number, vol: number, decay = 0.7, pan = 0): void {
    const { ctx } = this.mix!
    const out = this.voice(t, 0.004, vol, decay, pan)
    const o = ctx.createOscillator()
    o.frequency.value = freq
    o.connect(out)
    const o2 = ctx.createOscillator()
    o2.frequency.value = freq * 3.93
    const g2 = ctx.createGain()
    envelope(g2.gain, t, 0.002, 0.25, decay * 0.15)
    o2.connect(g2).connect(out)
    for (const x of [o, o2]) {
      x.start(t)
      x.stop(t + decay * 1.6 + 0.05)
    }
  }

  /** 鐘聲：調頻合成，調變器是 1.4 倍（不和諧的泛音才像金屬），調變深度慢慢變小。 */
  private bell(t: number, freq: number, vol: number, decay = 1.6, pan = 0): void {
    const { ctx } = this.mix!
    const car = ctx.createOscillator()
    car.frequency.value = freq
    const mod = ctx.createOscillator()
    mod.frequency.value = freq * 1.4
    const depth = ctx.createGain()
    depth.gain.setValueAtTime(freq * 1.6, t)
    depth.gain.setTargetAtTime(freq * 0.1, t, decay / 5)
    mod.connect(depth).connect(car.frequency)
    car.connect(this.voice(t, 0.006, vol, decay, pan))
    for (const x of [car, mod]) {
      x.start(t)
      x.stop(t + decay * 1.6 + 0.05)
    }
  }

  /** ratio：獵物相對於玩家的大小，越大聲音越低沉、泡泡越多。 */
  gulp(ratio: number): void {
    const t = this.now()
    if (t === null) return
    const k = Math.min(1, ratio)
    // 「咕嚕」：一聲短的悶音，接著幾顆泡泡
    this.thump(t, 340 - k * 160, 120 - k * 40, 0.12 + k * 0.08, 0.28)
    this.bubbles(t + 0.04, 2 + Math.round(k * 4), 0.18, 2 + k * 2, 4 + k * 4, 0.12)
  }

  /** 出入水面的水花聲：一陣往下掃的噪音加上一大串泡泡，strength 越大越響。 */
  splash(strength: number): void {
    const t = this.now()
    if (t === null) return
    const s = Math.min(1, strength)
    this.hiss(t, 0.25 + s * 0.3, 'bandpass', 2400, 500, 0.8, 0.18 + s * 0.22, 0.004)
    this.bubbles(t + 0.05, 6 + Math.round(s * 12), 0.45, 1.5, 6, 0.08)
  }

  /** 河豚鼓起來：一顆大泡泡「啵」地往上滑。 */
  pop(): void {
    const t = this.now()
    if (t === null) return
    this.bubble(t, 4, 0.22)
    this.bubble(t + 0.05, 2.5, 0.12)
  }

  /** 撞傷、被刺：悶悶的一聲撞擊，加上一點被撞散的泡泡。 */
  hurt(): void {
    const t = this.now()
    if (t === null) return
    this.thump(t, 200, 70, 0.22, 0.35)
    this.hiss(t, 0.12, 'lowpass', 1400, 400, 0.7, 0.18, 0.002)
    this.bubbles(t + 0.03, 4, 0.2, 2, 5, 0.07)
  }

  /** 中毒：兩個相差半音、慢慢往下垂的鐘聲，加上一點顫音，聽起來不太舒服但不刺耳。 */
  poison(): void {
    const t = this.now()
    if (t === null) return
    const { ctx } = this.mix!
    for (const [f, d] of [
      [523, 0],
      [554, 0.06],
    ] as const) {
      const o = ctx.createOscillator()
      o.type = 'triangle'
      o.frequency.setValueAtTime(f, t + d)
      o.frequency.exponentialRampToValueAtTime(f * 0.6, t + d + 0.7)
      const lfo = ctx.createOscillator()
      lfo.frequency.value = 7
      const lg = ctx.createGain()
      lg.gain.value = f * 0.03
      lfo.connect(lg).connect(o.frequency)
      o.connect(this.voice(t + d, 0.02, 0.08, 0.8))
      for (const x of [o, lfo]) {
        x.start(t + d)
        x.stop(t + d + 1.4)
      }
    }
  }

  /** 放電：一陣劈啪的細碎爆音，加上低低的電流嗡聲。 */
  zap(strength = 1): void {
    const t = this.now()
    if (t === null) return
    const { ctx } = this.mix!
    for (let i = 0; i < 9; i++)
      this.hiss(t + Math.random() * 0.28, 0.03, 'bandpass', 2600, 1800, 3, 0.16 * strength, 0.001)
    const o = ctx.createOscillator()
    o.type = 'sawtooth'
    o.frequency.value = 98
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 900
    o.connect(lp).connect(this.voice(t, 0.01, 0.07 * strength, 0.35))
    o.start(t)
    o.stop(t + 0.6)
  }

  /** 被黏液噎住：幾顆又大又慢的泡泡，咕嚕咕嚕。 */
  slime(): void {
    const t = this.now()
    if (t === null) return
    this.thump(t, 160, 90, 0.3, 0.22)
    for (let i = 0; i < 4; i++) this.bubble(t + 0.08 + i * 0.09, 7 + Math.random() * 3, 0.16)
  }

  /** 被螳螂蝦打到：又短又紮實的一擊。 */
  punch(): void {
    const t = this.now()
    if (t === null) return
    this.hiss(t, 0.05, 'lowpass', 2200, 800, 0.7, 0.3, 0.001)
    this.thump(t, 150, 48, 0.18, 0.45)
  }

  /** 噴墨：一陣低沉的「噗」，墨汁散開。 */
  ink(): void {
    const t = this.now()
    if (t === null) return
    this.hiss(t, 0.45, 'lowpass', 900, 180, 0.6, 0.28, 0.02)
    this.bubbles(t, 5, 0.3, 4, 8, 0.08)
  }

  /** 衝刺：一陣往上掃的水流聲和一串泡泡。 */
  dash(): void {
    const t = this.now()
    if (t === null) return
    this.hiss(t, 0.3, 'bandpass', 350, 1400, 1.2, 0.16, 0.03)
    this.bubbles(t + 0.05, 6, 0.3, 1.5, 3.5, 0.06)
  }

  /** 解鎖新物種：木琴往上彈一個五聲音階的琶音，最後一聲鐘聲收尾。 */
  unlock(): void {
    const t = this.now()
    if (t === null) return
    const notes = [72, 76, 79, 84]
    notes.forEach((n, i) => this.mallet(t + i * 0.085, midi(n), 0.16, 0.6, (i - 1.5) * 0.25))
    this.bell(t + 0.34, midi(88), 0.06, 1.8)
  }

  /** 被掠食者盯上：低低的兩聲（下行四度），提醒但不驚嚇。 */
  threat(): void {
    const t = this.now()
    if (t === null) return
    this.mallet(t, midi(62), 0.22, 0.45)
    this.mallet(t + 0.16, midi(57), 0.24, 0.7)
  }

  /** 吃掉海鳥：一聲鳥叫，接著吞下去。 */
  eatBird(): void {
    this.birdCall(1)
    this.gulp(0.4)
  }

  /** 海鳥的叫聲：兩聲往下滑、帶一點顫動的「啊——」，經過帶通，像遠遠傳來的。 */
  birdCall(vol = 0.6): void {
    const t = this.now()
    if (t === null) return
    const { ctx } = this.mix!
    for (const d of [0, 0.2]) {
      const o = ctx.createOscillator()
      o.type = 'triangle'
      o.frequency.setValueAtTime(1500, t + d)
      o.frequency.exponentialRampToValueAtTime(1050, t + d + 0.16)
      const lfo = ctx.createOscillator()
      lfo.frequency.value = 32
      const lg = ctx.createGain()
      lg.gain.value = 60
      lfo.connect(lg).connect(o.frequency)
      const bp = ctx.createBiquadFilter()
      bp.type = 'bandpass'
      bp.frequency.value = 1300
      bp.Q.value = 1.5
      o.connect(bp).connect(this.voice(t + d, 0.015, 0.1 * vol, 0.18, 0.4))
      for (const x of [o, lfo]) {
        x.start(t + d)
        x.stop(t + d + 0.4)
      }
    }
  }

  /** 長大了一級：往上的五度，再加一聲輕輕的鐘。 */
  grow(): void {
    const t = this.now()
    if (t === null) return
    this.mallet(t, midi(67), 0.15, 0.5)
    this.mallet(t + 0.1, midi(74), 0.15, 0.8)
    this.bell(t + 0.1, midi(86), 0.04, 1.4)
  }

  /** 死掉：一聲低沉往下垂的鐘聲，泡泡往上散去。 */
  death(): void {
    const t = this.now()
    if (t === null) return
    this.thump(t, 220, 55, 0.6, 0.35)
    this.bell(t + 0.05, midi(50), 0.12, 3)
    this.bell(t + 0.05, midi(57), 0.07, 3)
    this.bubbles(t + 0.1, 14, 1.2, 1.5, 6, 0.07)
  }

  /** 介面：輕點按鈕。短短一聲高音木琴。 */
  click(): void {
    const t = this.now()
    if (t === null) return
    this.mallet(t, midi(84), 0.08, 0.18)
  }

  /** 介面：打開面板或開始遊戲。往上的兩個音。 */
  open(): void {
    const t = this.now()
    if (t === null) return
    this.mallet(t, midi(74), 0.09, 0.3)
    this.mallet(t + 0.06, midi(81), 0.09, 0.45)
  }

  /** 介面：關閉面板。往下的兩個音。 */
  close(): void {
    const t = this.now()
    if (t === null) return
    this.mallet(t, midi(81), 0.08, 0.25)
    this.mallet(t + 0.06, midi(74), 0.08, 0.35)
  }
}

/** 背景音樂的一種氣氛。 */
interface Mood {
  /** 每條循環彈的音（MIDI 音高）。 */
  notes: readonly number[]
  /** 循環的週期（秒）：互不整除，疊起來才不會重複。 */
  periods: readonly number[]
  /** 音色的亮度（低通的截止頻率）。 */
  bright: number
  /** 一個音的長度（起音與釋放，秒）。 */
  attack: number
  release: number
  /** 海水聲的截止頻率與音量。 */
  sea: number
  seaVol: number
  /** 遠方類似鯨魚的長鳴出現的機率（每秒）。 */
  whale: number
}

/** 五聲音階組成的和弦音，循環週期參考《Music for Airports》的作法，取互質的長度。 */
const PERIODS = [11.7, 13.9, 16.3, 17.9, 19.7, 21.1, 23.3, 26.1, 29.3]

const MOODS = {
  // 淺海：D 大調五聲，明亮、較密
  shallow: {
    notes: [62, 66, 69, 71, 74, 76, 78, 81, 86],
    periods: PERIODS.map((p) => p * 0.6),
    bright: 2600,
    attack: 0.08,
    release: 3.5,
    sea: 520,
    seaVol: 0.05,
    whale: 0,
  },
  // 暮光層：B 小調五聲，慢一點、暗一點
  twilight: {
    notes: [47, 54, 59, 62, 64, 66, 69, 71, 74],
    periods: PERIODS.map((p) => p * 0.85),
    bright: 1500,
    attack: 0.5,
    release: 5,
    sea: 340,
    seaVol: 0.06,
    whale: 0.015,
  },
  // 深淵：很少的音，大多是低音，偶爾有遠方的長鳴
  abyss: {
    notes: [38, 45, 50, 52, 57, 62, 64],
    periods: PERIODS.slice(0, 7).map((p) => p * 1.3),
    bright: 800,
    attack: 1.2,
    release: 7,
    sea: 220,
    seaVol: 0.08,
    whale: 0.03,
  },
  // 洞窟：利底亞調（升四級），帶點神秘，水滴般的高音
  cave: {
    notes: [50, 57, 62, 64, 68, 69, 74, 76, 81],
    periods: PERIODS.map((p) => p * 0.75),
    bright: 1900,
    attack: 0.03,
    release: 4,
    sea: 300,
    seaVol: 0.04,
    whale: 0,
  },
} as const satisfies Record<string, Mood>

export type MoodName = keyof typeof MOODS

/**
 * 生成式的背景音樂：每條循環各自在自己的週期上彈一個音，加上底下的海水聲。
 * 換氣氛時不用交叉淡入淡出：之後的音直接換成新氣氛的音，舊的音自然消失。
 */
export class Music {
  private mix: Mixer | null = null
  private out: GainNode | null = null
  private tone: BiquadFilterNode | null = null
  private seaFilter: BiquadFilterNode | null = null
  private seaGain: GainNode | null = null
  private enabled = true
  private mood: MoodName = 'shallow'
  private timer = 0
  /** 每條循環下一次發聲的時間。 */
  private nextAt: number[] = []
  private lastTick = 0

  attach(mix: Mixer): void {
    this.mix = mix
    const { ctx } = mix
    this.out = ctx.createGain()
    this.out.gain.value = this.enabled ? 0.55 : 0
    this.tone = ctx.createBiquadFilter()
    this.tone.type = 'lowpass'
    this.tone.Q.value = 0.4
    this.tone.frequency.value = MOODS[this.mood].bright
    this.tone.connect(this.out).connect(mix.music)
    this.startSea()
    // 每條循環從不同的時間點開始，開頭不會一起響
    const t = ctx.currentTime + 0.5
    this.nextAt = PERIODS.map((_, i) => t + i * 1.7 + Math.random() * 2)
    this.lastTick = t
    this.applyMood(0)
    this.timer = window.setInterval(() => this.schedule(), 250)
  }

  setEnabled(on: boolean): void {
    this.enabled = on
    if (this.out && this.mix)
      this.out.gain.setTargetAtTime(on ? 0.55 : 0, this.mix.ctx.currentTime, 0.4)
  }

  setMood(mood: MoodName): void {
    if (mood === this.mood) return
    this.mood = mood
    this.applyMood(2.5)
  }

  dispose(): void {
    clearInterval(this.timer)
    this.out?.disconnect()
    this.seaGain?.disconnect()
  }

  private applyMood(fade: number): void {
    const m = MOODS[this.mood]
    const ctx = this.mix?.ctx
    if (!ctx) return
    const t = ctx.currentTime
    const tc = Math.max(0.01, fade / 3)
    this.tone?.frequency.setTargetAtTime(m.bright, t, tc)
    this.seaFilter?.frequency.setTargetAtTime(m.sea, t, tc)
    this.seaGain?.gain.setTargetAtTime(m.seaVol, t, tc)
  }

  /** 海水聲：粉紅噪音經過低通，截止頻率與音量用很慢的 LFO 起伏，像遠方的浪湧。 */
  private startSea(): void {
    const mix = this.mix!
    const { ctx } = mix
    const src = ctx.createBufferSource()
    src.buffer = mix.noise
    src.loop = true
    this.seaFilter = ctx.createBiquadFilter()
    this.seaFilter.type = 'lowpass'
    this.seaFilter.Q.value = 0.7
    this.seaGain = ctx.createGain()
    this.seaGain.gain.value = 0
    const swell = ctx.createGain()
    swell.gain.value = 0.75
    const lfo = ctx.createOscillator()
    lfo.frequency.value = 0.07
    const depth = ctx.createGain()
    depth.gain.value = 0.25
    lfo.connect(depth).connect(swell.gain)
    src.connect(this.seaFilter).connect(swell).connect(this.seaGain).connect(this.out!)
    src.start()
    lfo.start()
  }

  /** 每 250ms 排好接下來一秒內要響的音（WebAudio 的時鐘比 setInterval 準）。 */
  private schedule(): void {
    const mix = this.mix
    if (!mix || mix.ctx.state !== 'running') return
    const now = mix.ctx.currentTime
    // 分頁被暫停過：把落後的時間整個往後推，不要一次補彈一堆音
    if (now - this.lastTick > 2) {
      const lag = now - this.lastTick
      this.nextAt = this.nextAt.map((x) => x + lag)
    }
    this.lastTick = now
    const m = MOODS[this.mood]
    const horizon = now + 1
    for (let i = 0; i < this.nextAt.length; i++) {
      const period = m.periods[i]
      if (period === undefined) {
        this.nextAt[i] = horizon + 5
        continue
      }
      while (this.nextAt[i]! < horizon) {
        const at = Math.max(this.nextAt[i]!, now + 0.05)
        if (this.enabled) this.note(midi(m.notes[i % m.notes.length]!), at, m, i)
        this.nextAt[i]! += period
      }
    }
    if (this.enabled && m.whale > 0 && Math.random() < m.whale * 0.25) this.whale(now + 0.2)
  }

  /**
   * 一個音：柔和的正弦波疊上高八度與輕微走音的副本（產生緩慢的拍頻），
   * 起音和釋放都很長，大部分聲音送進殘響。左右位置依循環編號散開。
   */
  private note(freq: number, t: number, m: Mood, i: number): void {
    const { ctx } = this.mix!
    const g = ctx.createGain()
    const peak = 0.11 * (freq > 700 ? 0.6 : 1)
    g.gain.setValueAtTime(0, t)
    g.gain.linearRampToValueAtTime(peak, t + m.attack)
    g.gain.setTargetAtTime(0, t + m.attack, m.release / 4)
    const pan = ctx.createStereoPanner()
    pan.pan.value = ((i % 5) - 2) * 0.3
    g.connect(pan).connect(this.tone!)
    const parts: [number, number, number][] = [
      [1, 0, 1],
      [1, 6, 0.6],
      [2, -4, 0.18],
    ]
    for (const [mul, cents, vol] of parts) {
      const o = ctx.createOscillator()
      o.frequency.value = freq * mul
      o.detune.value = cents
      const og = ctx.createGain()
      og.gain.value = vol
      o.connect(og).connect(g)
      o.start(t)
      o.stop(t + m.attack + m.release * 1.5)
    }
  }

  /** 遠方的長鳴：很低的正弦波慢慢滑上滑下，幾乎全是殘響，偶爾出現在深處。 */
  private whale(t: number): void {
    const mix = this.mix!
    const { ctx } = mix
    const o = ctx.createOscillator()
    const f = 110 + Math.random() * 80
    o.frequency.setValueAtTime(f, t)
    o.frequency.linearRampToValueAtTime(f * 1.5, t + 1.4)
    o.frequency.linearRampToValueAtTime(f * 0.9, t + 3.2)
    const g = ctx.createGain()
    g.gain.setValueAtTime(0, t)
    g.gain.linearRampToValueAtTime(0.05, t + 0.8)
    g.gain.linearRampToValueAtTime(0, t + 3.4)
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 600
    o.connect(lp).connect(g)
    // 幾乎全部送進殘響，聽起來在很遠的地方
    g.connect(mix.reverb)
    const dry = ctx.createGain()
    dry.gain.value = 0.2
    g.connect(dry).connect(this.out!)
    o.start(t)
    o.stop(t + 3.6)
  }
}
