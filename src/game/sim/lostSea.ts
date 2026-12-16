import { smoothstep } from './math'

export const regions = ['寒武紀淺海', '泥盆紀岩棚', '侏羅紀礁海', '白堊紀峽谷']
export const regionColors = ['#36c7ad', '#74ac68', '#459dea', '#9175d7']
export const regionWidth = 800
export const legacyOffsets = [0, regionWidth, 2 * regionWidth, -regionWidth]
export function regionAt(x: number) {
  return Math.round(x / regionWidth) & 3
}
// Mix only adjacent shelves. Both sides of a boundary use the same weight.
export function regionBlend(x: number) {
  const u = x / regionWidth
  return smoothstep(0.33, 0.67, u - Math.floor(u))
}
export function nearestRegion(x: number, id: number) {
  const period = regionWidth * 4
  const center = id * regionWidth
  return center + Math.round((x - center) / period) * period
}
