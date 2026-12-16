import { fitsWater, floorFit } from '../sim/placement'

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

const floating = new WeakMap<object, number>()
export function floatingScale(o: { x: number; y: number }, scale: number) {
  let max = floating.get(o)
  if (max === undefined) {
    max = 0.5
    while (max < 12 && fitsWater(o.x, o.y, max * 0.9, max * 1.05)) max *= 1.25
    floating.set(o, max)
  }
  return Math.min(max, scale)
}
