import { fitsWater } from '../sim/placement'
export { grounded } from '../sim/placement'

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
