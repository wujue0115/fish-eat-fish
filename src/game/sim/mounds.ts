import { hash2 } from './math'
import { biomeAt, column, getMapSeed, newColumn, rawWaterSpan, wreckAt } from './terrain'

export const MOUND_CELL = 14

export interface Mound {
  x: number
  base: number
  radius: number
  height: number
  color: number
}

// Keep the cross section identical to the profile used by the mesh.
export function dome(t: number) {
  return (1 - t * t) * (1 - 0.11 * Math.sin(5 * t) ** 2 - 0.055 * Math.sin(9 * t) ** 2)
}

const cache = new Map<number, Mound | null>()
let seed = NaN
export function moundIn(cell: number) {
  if (seed !== getMapSeed()) {
    cache.clear()
    seed = getMapSeed()
  }
  const known = cache.get(cell)
  if (known !== undefined) return known
  const mound = makeMound(cell)
  if (cache.size >= 4096) cache.clear()
  cache.set(cell, mound)
  return mound
}

function makeMound(cell: number): Mound | null {
  const r = (i: number) => hash2(cell, i, seed + 3613)
  const x = (cell + 0.28 + r(0) * 0.44) * MOUND_CELL
  const b = biomeAt(x)
  if (b !== 'reef' && b !== 'rocky' && b !== 'coldcoral' && b !== 'sponge') return null
  if (r(1) > (b === 'reef' ? 0.83 : 0.48) || wreckAt(x)) return null
  const radius = 1.35 + r(2) * 1.55
  const height = radius * (0.48 + r(3) * 0.39)
  const span: [number, number] = [0, 0]
  const c = newColumn()
  const base = rawWaterSpan(x, -0.1, span)[0] - 0.16
  if (base + height > -6) return null
  // Only add solid growth to gently sloping, exposed seabed. Never seal a mouth.
  for (let i = -6; i <= 6; i++) {
    const px = x + (i * radius) / 6
    const floor = rawWaterSpan(px, -0.1, span)[0]
    if (rawWaterSpan(px, base + height, span)[1] !== 0 || Math.abs(span[0] - floor) > 0.05)
      return null
    column(px, c)
    if (
      c.cave ||
      Math.abs(floor - c.seabed) > 0.05 ||
      floor < base + 0.025 ||
      floor > base + height * 0.47
    )
      return null
  }
  const color =
    b === 'reef' ? (r(4) < 0.5 ? 0xc88d60 : 0xae756c) : b === 'coldcoral' ? 0x968689 : 0x62746b
  return { x, base, radius, height, color }
}

export function moundFloor(x: number, bed: number) {
  const m = moundIn(Math.floor(x / MOUND_CELL))
  if (!m || Math.abs(x - m.x) >= m.radius) return bed
  return Math.max(bed, m.base + m.height * dome((x - m.x) / m.radius))
}
