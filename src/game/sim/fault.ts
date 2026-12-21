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
export const MOUTH = 108
export const TUNNEL_Y = -474
export function tunnelFloor(d: number) {
  return TUNNEL_Y - 29 + 3 * Math.sin(d / 9) + 1.4 * Math.sin(d / 3)
}
function throat(d: number) {
  return lerp(tunnelFloor(d), -278, smoothstep(20, 54, d))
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
  // A narrow chimney opens through a shelf on each side of the rock arch.
  const lip = lerp(throat(d), tunnelFloor(d), smoothstep(58, MOUTH - 22, d))
  const shelf = lerp(lip, -356 + 5 * Math.sin(d / 6), smoothstep(MOUTH + 22, 154, d))
  return lerp(shelf, bed, smoothstep(156, 195, d))
}
