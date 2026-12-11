import type { Species } from './species'

/**
 * 魚的身形，畫面的模型和碰撞判斷共用同一套數字，看起來碰到才會真的碰到。
 * 座標以體長 1 為單位：t 從尾端 -1 到吻端 +1（身體中段是 0）。
 */

/** 身體在 t 處的粗細比例（0～1）。鰻形魚前後都細長。 */
export function taper(t: number, eel: boolean): number {
  if (eel) return t < 0 ? 1 - Math.pow(-t, 2.2) * 0.85 : 1 - Math.pow(t, 3) * 0.45
  return t < 0 ? 1 - Math.pow(-t, 1.3) * 0.72 : 1 - t * t * 0.2
}

/** 尾鰭根部的 z（體長 1 的座標）。 */
export const TAIL_Z = -0.44

/**
 * 側面看，在身體座標 (z, y) 處的半高：z 是頭尾方向（吻端為正），y 是上下。
 * 回傳那個位置身體（或尾鰭）上緣／下緣到中線的距離；0 表示那裡沒有身體。
 */
export function profileHalfHeight(sp: Species, z: number, y: number): number {
  const b = sp.body
  const snout = b.snout ?? 0
  const eel = b.eel ?? false
  const front = 0.5 * (1 + snout)
  if (z > front) return 0
  if (z >= -0.5) {
    // 吻部是把前半身往前拉長，所以換回原本的 t 再算粗細；兩端照球面收尖
    const t = z > 0 ? z / front : z / 0.5
    const k = Math.max(0, taper(t, eel)) * Math.sqrt(Math.max(0, 1 - t * t))
    // 和模型一樣，腹側比背側扁一點
    return b.height * k * (y < 0 ? 0.85 : 1)
  }
  // 尾鰭：從根部往後張開成扇形
  const len = b.tail * (b.tailShape === 'point' ? 1.4 : 1.05)
  const u = (TAIL_Z - z) / len
  if (u > 1) return 0
  const spread = b.tailShape === 'point' ? 0.6 * (1 - u) : b.tail * 0.85 * u
  return Math.max(spread, b.height * 0.28 * (1 - u))
}

/** 吻端到身體中心的距離（體長 1 的座標）。 */
export function snoutReach(sp: Species): number {
  return 0.5 * (1 + (sp.body.snout ?? 0))
}

/**
 * 嘴巴的大小（體長 1 的座標）：身體越高的魚嘴越大；有餌球的深海魚嘴特別大。
 */
export function mouthRadius(sp: Species): number {
  const big = sp.body.lure ? 1.6 : 1
  return Math.max(0.035, sp.body.height * 0.3 * big)
}
