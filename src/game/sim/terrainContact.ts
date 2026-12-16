import { moundFloor } from './mounds'
import { hull } from './contact'
import { ancientSea, getMapSeed, waterSpan } from './terrain'
import type { Fish } from './world'

const water: [number, number] = [0, 0]

// Cache the highest obstacle in short strips, including the edges. Only skip
// detailed tests when the entire hull is above it by more than one swim step.
const peaks = new Map<number, number>()
let seed = NaN
function openWater(left: number, right: number, bottom: number) {
  if (seed !== getMapSeed() || peaks.size > 4096) {
    peaks.clear()
    seed = getMapSeed()
  }
  for (let i = Math.floor(left / 4); i <= Math.floor(right / 4); i++) {
    let peak = peaks.get(i)
    if (peak === undefined) {
      peak = -Infinity
      for (let j = 0; j <= 16; j++) {
        const [floor, roof] = waterSpan(i * 4 + j * 0.25, 0, water)
        peak = Math.max(peak, roof < 0 ? 0 : floor)
      }
      peaks.set(i, peak)
    }
    if (bottom <= peak + 2) return false
  }
  return true
}

/** Intersect the water columns across the projected body. Each sample covers
 * half a bin on either side so thin tails and snouts cannot fall between probes. */
export function bodySpan(f: Fish, x: number, y: number, scale: number, out: [number, number]) {
  const h = hull(f)
  if (openWater(x + h.left * scale, x + h.right * scale, y + h.bottom * scale)) {
    out[0] = -Infinity
    out[1] = Infinity
    return
  }
  const width = h.right - h.left
  const player = f.playerId !== null
  const n = Math.min(
    player ? 96 : 32,
    Math.max(player ? 8 : 3, Math.ceil((width * scale) / (player ? 0.31 : 0.65))),
  )
  const step = width / n
  let bottom = -Infinity,
    top = Infinity
  for (let i = 0; i <= n; i++) {
    const dx = h.left + i * step
    let low = Infinity,
      high = -Infinity
    for (let j = 0; j < h.points.length; j += 3) {
      const d = Math.max(0, Math.abs(h.points[j]! - dx) - step * 0.5)
      const r = h.points[j + 2]!
      if (d > r) continue
      const half = Math.sqrt(r * r - d * d)
      const cy = h.points[j + 1]!
      low = Math.min(low, cy - half)
      high = Math.max(high, cy + half)
    }
    if (low > high) continue
    const [floor, roof] = waterSpan(x + dx * scale, y + (low + high) * scale * 0.5, water)
    bottom = Math.max(bottom, floor - low * scale)
    if (roof < 0) top = Math.min(top, roof - high * scale)
  }
  // Narrow reef crowns can fall between columns. Probe the lowest point
  // of each body circle too, without sampling the full terrain a second time.
  if (player && ancientSea()) {
    for (let j = 0; j < h.points.length; j += 3) {
      const low = (h.points[j + 1]! - h.points[j + 2]!) * scale
      const floor = moundFloor(x + h.points[j]! * scale, -Infinity)
      bottom = Math.max(bottom, floor - low)
    }
  }
  out[0] = bottom
  out[1] = top
}
