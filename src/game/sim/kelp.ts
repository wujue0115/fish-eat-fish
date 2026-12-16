import { geoMouthFloor } from './geo'
import { hash2 } from './math'
import { backdropFloorY, biomeAt, column, getMapSeed, wreckAt } from './terrain'
import type { Fish } from './world'

/** 造景以聚落為單位擺放，每格一個主題。 */
export const CLUSTER = 28
interface Stand {
  x: number
  z: number
  bottom: number
  height: number
  scale: number
  index: number
}

export function kelpHeight(room: number, t: number) {
  return room > 20 && t < 0.45 ? 20 : room > 13 && t < 0.8 ? 13 : room > 7 ? 7 : 0
}

let seed = NaN
const banks = new Map<number, Stand[]>()

// Only the three near stems share the swimming lane. Distant ribbons are scenery.
export function kelpBank(cell: number): readonly Stand[] {
  if (seed !== getMapSeed()) {
    seed = getMapSeed()
    banks.clear()
  }
  const cached = banks.get(cell)
  if (cached) return cached
  const stands: Stand[] = []
  banks.set(cell, stands)
  const center = (cell + 0.5) * CLUSTER
  if (biomeAt(center) !== 'kelp' || column(center).seabed <= -150) return stands
  const r = (i: number) => hash2(cell, i, 500 + seed * 7919)
  for (let j = 0; j < 3; j++) {
    const index = j * 4
    const x = center + (j - 1) * 8 + (r(2400 + j) - 0.5) * 5
    if (column(x).cave || wreckAt(x) || geoMouthFloor(x) !== null) continue
    const z = Math.min(-5, -4.12 - r(2410 + j) * 2)
    const bottom = backdropFloorY(x, z) - 0.2
    const scale = 0.76 + r(30 + index) * 0.49
    const room = (-bottom - 2.2) / scale
    const t = r(40 + index)
    const height = kelpHeight(room, t)
    if (height) stands.push({ x, z, bottom, height, scale, index })
  }
  return stands
}

export function inKelp(x: number, y: number, size: number): boolean {
  if (size > 5 || y > -1 || y < -180) return false
  for (const s of kelpBank(Math.floor(x / CLUSTER))) {
    const t = (y - s.bottom) / (s.height * s.scale)
    if (t < 0 || t > 0.94) continue
    const width = Math.min(3.4, (1.35 + s.height * 0.12) * s.scale)
    if (Math.abs(x - s.x) + size * 0.3 < width * (1 - t ** 4)) return true
  }
  return false
}

export function coverLevel(target: Fish) {
  if (!target.kelpCover || target.boosting || target.dash > 0 || target.glowTime > 0) return 0
  // A resting hunter can wait for prey to swim within striking distance.
  const quiet = target.vx ** 2 + target.vy ** 2 < (0.45 + target.size * 0.35) ** 2
  return quiet ? 2 : 1
}

export function screened(observer: Fish, target: Fish, distance: number): boolean {
  const level = coverLevel(target)
  if (!level) return false
  const quiet = level === 2
  return distance > (observer.size + target.size) * (quiet ? 0.57 : 1.45) + (quiet ? 0.08 : 1)
}
