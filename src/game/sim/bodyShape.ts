import { smoothstep } from './math'
import type { BodyShape, Species } from './species'

/**
 * 魚的身形，畫面的模型和碰撞判斷共用同一套數字，看起來碰到才會真的碰到。
 * 座標以體長 1 為單位，魚頭朝 +z。身體上的位置用 t 表示：吻端 +1、身體末端 -1、中段 0。
 */

/** 身體在 t 處的粗細比例（0～1）。 */
export function taper(t: number, b: BodyShape): number {
  if (b.ball) return 1
  if (b.truncate) return t < 0 ? 1 - Math.pow(-t, 4) * 0.25 : 1 - t * t * 0.15
  if (b.eel) return t < 0 ? 1 - Math.pow(-t, 2.2) * 0.85 : 1 - Math.pow(t, 3) * 0.45
  return t < 0 ? 1 - Math.pow(-t, 1.3) * 0.72 : 1 - t * t * 0.2
}

/** 橫切面的外形：一般魚是兩頭尖的紡錘；翻車魚的後端是一刀切齊的。 */
function ringRadius(t: number, b: BodyShape): number {
  if (b.truncate && t < 0) return Math.sqrt(Math.max(0, 1 - Math.pow(-t, 6)))
  return Math.sqrt(Math.max(0, 1 - t * t))
}

/** 吻端到身體中心的距離。 */
export function bodyFront(b: BodyShape): number {
  return 0.5 * (1 + (b.snout ?? 0))
}

/** 身體末端（尾柄）到身體中心的距離。翻車魚的身體後半截很短。 */
export function bodyBack(b: BodyShape): number {
  return b.truncate ? 0.3 : 0.5
}

/** 身體座標 z 換成 t。 */
export function tAt(b: BodyShape, z: number): number {
  return z >= 0 ? z / bodyFront(b) : z / bodyBack(b)
}

/** t 換回身體座標 z。 */
export function zAt(b: BodyShape, t: number): number {
  return t >= 0 ? t * bodyFront(b) : t * bodyBack(b)
}

/** 身體在 t 處的半寬。 */
export function bodyHalfWidth(b: BodyShape, t: number): number {
  return b.width * Math.max(0, taper(t, b)) * ringRadius(t, b)
}

/**
 * 身體在 t 處背側（upper）或腹側的半高。額頭隆起（brow）、腹部的龍骨（keel）都算在內；
 * 腹側本來就比背側扁一點。
 */
export function bodyHalfHeight(b: BodyShape, t: number, upper: boolean): number {
  let s = b.height * Math.max(0, taper(t, b)) * ringRadius(t, b)
  if (upper) {
    if (b.brow) s *= 1 + b.brow * smoothstep(-0.2, 0.55, t)
  } else {
    s *= 0.85
    if (b.keel) s *= 1 + b.keel * Math.exp(-(((t - 0.1) / 0.45) ** 2))
  }
  return s
}

/** 尾鰭根部的 z。 */
export function tailRoot(b: BodyShape): number {
  return -bodyBack(b) + 0.06
}

/**
 * 側面看，在身體座標 (z, y) 處的半高（y 只用來分辨背側或腹側）：
 * 回傳那個位置身體或尾鰭的上緣（或下緣）到中線的距離；0 表示那裡沒有身體。
 */
export function profileHalfHeight(sp: Species, z: number, y: number): number {
  const b = sp.body
  if (z > bodyFront(b)) return 0
  if (z >= -bodyBack(b)) return bodyHalfHeight(b, tAt(b, z), y >= 0)
  // 尾鰭：從根部往後張開成扇形；翻車魚是一圈短短的舵鰭
  const root = tailRoot(b)
  if (b.truncate) {
    const u = (root - z) / (b.tail + 0.06)
    return u > 1 ? 0 : b.height * 0.7
  }
  const len = b.tail * (b.tailShape === 'point' ? 1.4 : 1.05)
  const u = (root - z) / len
  if (u > 1) return 0
  const spread = b.tailShape === 'point' ? 0.6 * (1 - u) : b.tail * 0.85 * u
  return Math.max(spread, b.height * 0.28 * (1 - u))
}

/** 吻端到身體中心的距離（體長 1 的座標）。 */
export function snoutReach(sp: Species): number {
  return bodyFront(sp.body)
}

/**
 * 嘴巴的大小（體長 1 的座標）：身體越高的魚嘴越大；巨口類的魚另外放大。
 */
export function mouthRadius(sp: Species): number {
  return Math.max(0.035, sp.body.height * 0.3 * (sp.body.mouth ?? 1))
}
