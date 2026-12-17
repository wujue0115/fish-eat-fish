import { lerp, smoothstep } from './math'

// Both terrain chunks describe the same throat. Depths below the boundary
// are local to the Lost Sea so its habitats and old survey maps stay valid.
export const FAULT_DEPTH = 4100
export const SHAFT_DEPTH = 400
export const SHAFT_X = -200
export const faultAt = (x: number) => Math.floor(x / 24000) * 24000 + 12000
export const reserved = (cell: number, width: number) => {
  const x = (cell + 0.5) * width
  return Math.abs(x - faultAt(x)) < width * 0.5 + 620
}
function throat(d: number) {
  return -640 + 480 * smoothstep(40, 80, d)
}
export function trenchBed(x: number, bed: number) {
  const d = Math.abs(x - faultAt(x))
  if (d >= 600) return bed
  const cliff = throat(d) - FAULT_DEPTH + SHAFT_DEPTH + 1350 * smoothstep(80, 260, d)
  return lerp(cliff, bed, smoothstep(260, 600, d))
}
export function shaftBed(x: number, bed: number) {
  const d = Math.abs(x - SHAFT_X)
  if (d >= 195) return bed
  // The lip folds back down to the lower gallery at its two mouths.
  return lerp(lerp(throat(d), -640, smoothstep(85, 130, d)), bed, smoothstep(130, 195, d))
}
