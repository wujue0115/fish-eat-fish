import { smoothstep } from './math'

/**
 * 天氣：整片海共用同一個天氣，每隔一段時間換一次，換的時候慢慢過渡。
 * 跟晝夜一樣只由時間和世界種子決定，存檔只要記時間就好。
 */
export type WeatherKind = 'clear' | 'cloudy' | 'rain' | 'storm' | 'fog'

export interface Weather {
  /** 現在主要的天氣（過渡中是正要換成的那一種）。 */
  kind: WeatherKind
  /** 雲量 0..1：遮住太陽，海裡跟著變暗。 */
  cloud: number
  /** 雨量 0..1（冷的海域下的是雪）。 */
  rain: number
  /** 暴風雨的強度 0..1：浪大、海面附近的水流很急、會打雷。 */
  storm: number
  /** 霧 0..1：海面上看不遠。 */
  fog: number
  /** 風向與風力 -1..1：正的往右吹。 */
  wind: number
}

/** 每段天氣的長度（秒）。一天 480 秒，一天裡大約換三次。 */
export const WEATHER_SPAN = 160
/** 換天氣時的過渡時間（秒）。 */
const BLEND = 30

const LOOKS: Record<WeatherKind, readonly [number, number, number, number]> = {
  // 雲量、雨量、暴風、霧
  clear: [0.1, 0, 0, 0],
  cloudy: [0.7, 0, 0, 0],
  rain: [0.85, 0.6, 0, 0.1],
  storm: [1, 1, 1, 0.2],
  fog: [0.5, 0, 0, 1],
}

const CHANCES: readonly [WeatherKind, number][] = [
  ['clear', 0.38],
  ['cloudy', 0.24],
  ['rain', 0.18],
  ['fog', 0.1],
  ['storm', 0.1],
]

function hash(a: number, b: number): number {
  let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1)
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

/** 第 slot 段的天氣：開局的第一段一定是晴天；暴風雨不會連著兩段。 */
export function weatherKind(slot: number, seed: number): WeatherKind {
  if (slot <= 0) return 'clear'
  let r = hash(slot, seed)
  let kind: WeatherKind = 'clear'
  for (const [k, p] of CHANCES) {
    if (r < p) {
      kind = k
      break
    }
    r -= p
  }
  if (kind === 'storm' && weatherKind(slot - 1, seed) === 'storm') return 'rain'
  return kind
}

/** 第 slot 段的風：方向每段隨機，暴風雨時最強。 */
function windOf(slot: number, seed: number, kind: WeatherKind): number {
  const dir = hash(slot, seed + 7) < 0.5 ? -1 : 1
  const force = kind === 'storm' ? 1 : kind === 'rain' ? 0.35 : 0.15
  return dir * force
}

/** 某個時刻的天氣。 */
export function weatherAt(time: number, seed: number): Weather {
  const slot = Math.floor(time / WEATHER_SPAN)
  const kind = weatherKind(slot, seed)
  const prev = weatherKind(slot - 1, seed)
  // 每段的開頭從上一段的天氣慢慢過渡過來
  const t = smoothstep(0, BLEND, time - slot * WEATHER_SPAN)
  const a = LOOKS[prev]
  const b = LOOKS[kind]
  const mix = (i: number) => a[i]! + (b[i]! - a[i]!) * t
  const wa = windOf(slot - 1, seed, prev)
  const wb = windOf(slot, seed, kind)
  return {
    kind,
    cloud: mix(0),
    rain: mix(1),
    storm: mix(2),
    fog: mix(3),
    wind: wa + (wb - wa) * t,
  }
}

/** 每隔幾秒可能打一次閃電。 */
export const LIGHTNING_PERIOD = 1.7

/** 那一次閃電打在畫面的哪裡（-0.8..0.8，以畫面半寬為單位）。 */
export function boltX(time: number): number {
  const i = Math.floor(time / LIGHTNING_PERIOD)
  return ((((i * 0.618034) % 1) + 1) % 1) * 1.6 - 0.8
}

/**
 * 閃電的亮度 0..1：暴風雨裡每隔幾秒打一次，一次閃兩下。
 * 只看時間，畫面和雷聲都用它，不會對不上。
 */
export function lightningAt(time: number, seed: number, storm: number): number {
  if (storm < 0.5) return 0
  const i = Math.floor(time / LIGHTNING_PERIOD)
  if (hash(i, seed + 31) > 0.22 * storm) return 0
  const t = time - i * LIGHTNING_PERIOD
  const flash = (s: number) => (t < s ? 0 : Math.exp(-(t - s) * 9))
  return Math.min(1, flash(0) + flash(0.18) * 0.7)
}

/** 暴風雨時，海面下這麼深以內的水會被風浪推著走（公尺）。 */
export const STORM_DEPTH = 10

/** 給 HUD 看的天氣名稱：冷的海域下的是雪。 */
export function weatherName(kind: WeatherKind, snow: boolean): string {
  switch (kind) {
    case 'clear':
      return '晴天'
    case 'cloudy':
      return '多雲'
    case 'rain':
      return snow ? '下雪' : '下雨'
    case 'storm':
      return snow ? '暴風雪' : '暴風雨'
    case 'fog':
      return '起霧'
  }
}

/** 海面水溫低於這個就下雪。 */
export const SNOW_TEMP = 4
