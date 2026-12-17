import { waterSpan } from './terrain'

/** 同一段水的底部與頂部都要容得下物件，不能只檢查中心。 */
export function fitsWater(x: number, y: number, radius: number, halfHeight: number) {
  const span: [number, number] = [0, 0]
  const n = Math.max(1, Math.ceil(radius / 0.5))
  for (let i = -n; i <= n; i++) {
    const [lo, hi] = waterSpan(x + (radius * i) / n, y, span)
    if (y - halfHeight < lo || y + halfHeight > hi) return false
  }
  return true
}

/** 用物件底座左右兩端估算坡度，再檢查底座中間有沒有岩壁、凹洞或低矮的洞頂。 */
export function floorFit(x: number, floor: number, radius: number, height: number) {
  const span: [number, number] = [0, 0]
  const probe = floor + Math.min(0.5, height * 0.5)
  const left = waterSpan(x - radius, probe, span)[0]
  const right = waterSpan(x + radius, probe, span)[0]
  const slope = (right - left) / (2 * radius)
  if (Math.abs(slope) > 1.25) return null
  let lift = 0
  const n = Math.max(2, Math.ceil(radius / 0.25))
  for (let i = -n; i <= n; i++) {
    const dx = (i * radius) / n
    const base = floor + dx * slope
    const [lo, hi] = waterSpan(x + dx, base + Math.min(0.5, height * 0.5), span)
    if (Math.abs(lo - base) > 0.15 || hi < base + height + 0.15) return null
    lift = Math.max(lift, lo - base)
  }
  // 傾斜後頂端會往下坡偏移，還需要檢查那一側的岩簷。
  const c = 1 / Math.hypot(1, slope)
  const s = slope * c
  for (let i = -n; i <= n; i++) {
    const u = (i * radius) / n
    const top = floor + lift + u * s + height * c
    const [lo, hi] = waterSpan(x + u * c - height * s, top, span)
    if (top < lo || top > hi) return null
  }
  return { slope, lift }
}

export const WHALE_SIZE = 32
// 翻肚藍鯨在側視圖的下緣，單位為公尺。最左側包含尾鰭，背鰭在 -7 附近。
const keel = [
  [-20, 0.45],
  [-16, 0.45],
  [-9, 1.8],
  [-7, 2.95],
  [-2, 2.95],
  [7, 2.95],
  [10, 2.55],
  [14, 1.65],
  [16, 0.8],
] as const

/** 從海面沿整條鯨身找第一個接觸點，下沉途中維持相同傾角。 */
export function whaleLanding(x: number) {
  const span: [number, number] = [0, 0]
  const ground = (dx: number) => waterSpan(x + dx, -0.1, span)[0]
  let angle = 0
  for (let i = 0; i < 4; i++) {
    const r = 12 * Math.cos(angle)
    angle = Math.atan2(ground(r) - ground(-r), 2 * r)
  }
  const c = Math.cos(angle),
    s = Math.sin(angle)
  let bottom = -Infinity
  const groundCenter = ground(0)
  let deviation = 0
  // 將每段下緣投影到世界座標。端面也要檢查，陡坡上最先碰到的可能是頭或尾端。
  const edge = [[-20, -0.6], ...keel, [16, -1]] as const
  for (let i = 1; i < edge.length; i++) {
    const [u, h] = edge[i - 1]!
    const [v, k] = edge[i]!
    const steps = Math.ceil(Math.hypot(v - u, k - h) * 5)
    for (let j = 0; j <= steps; j++) {
      const a = u + ((v - u) * j) / steps,
        b = h + ((k - h) * j) / steps
      const dx = a * c + b * s
      const base = ground(dx)
      if (span[1] < 0 || base > -30) return null
      bottom = Math.max(bottom, base - a * s + b * c)
      deviation = Math.max(deviation, Math.abs(base - groundCenter - dx * Math.tan(angle)) * c)
    }
  }
  if (deviation > 3 || bottom > -25) return null
  return { angle, bottom: bottom + 0.06 }
}

// 鏡頭拉遠時只放大到當地容得下的尺寸。地形固定，每個物件只需算一次。
const limits = new WeakMap<object, { slope: number; lift: number; max: number }>()
export function grounded(
  o: { x: number; y: number },
  offset: number,
  radius: number,
  height: number,
  minimum: number,
) {
  const cached = limits.get(o)
  if (cached) return cached
  const floor = o.y - offset
  let max = minimum
  const fit = floorFit(o.x, floor, radius * minimum, height * minimum)
  while (max < 12) {
    const next = max * 1.25
    const larger = floorFit(o.x, floor, radius * next, height * next)
    if (
      !larger ||
      !fit ||
      Math.abs(larger.slope - fit.slope) * radius * next + larger.lift > fit.lift + 0.04
    )
      break
    max = next
  }
  const result = { max, slope: fit?.slope ?? 0, lift: fit?.lift ?? 0 }
  limits.set(o, result)
  return result
}
