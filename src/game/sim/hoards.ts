import {
  CAVE_CELL,
  caveDarkness,
  caveOfCell,
  column,
  getMapSeed,
  hasRoof,
  mapHash,
} from './terrain'

/**
 * 洞窟深處的遠古寶藏：大約一半的洞窟裡藏著一份，放在離洞口最遠、最黑的那一段洞底。
 * 游過去碰到就打開，裡面有 3～5 顆珍珠，比海底的巨蚌和沉船寶箱多很多，
 * 值得冒著缺氧的風險鑽進去。一局裡打開過的就不會再開（記在存檔裡）。
 */
export interface Hoard {
  /** 洞窟格子編號。 */
  id: number
  x: number
  /** 洞底的高度。 */
  y: number
  pearls: number
}

const CHANCE = 0.5
/** 碰到要多近。 */
export const HOARD_RADIUS = 1

const cache = new Map<number, Hoard | null>()
let cacheSeed = Number.NaN

export function hoardInCell(c: number): Hoard | null {
  if (cacheSeed !== getMapSeed()) {
    cache.clear()
    cacheSeed = getMapSeed()
  }
  const hit = cache.get(c)
  if (hit !== undefined) return hit
  const h = makeHoard(c)
  if (cache.size > 2000) cache.clear()
  cache.set(c, h)
  return h
}

function makeHoard(c: number): Hoard | null {
  const b = caveOfCell(c)
  if (!b || mapHash(c, 1501) > CHANCE) return null
  // 在最黑的那一段裡挑一處洞底夠寬、上面有空間的地方
  const col = column(b.x0)
  const start = mapHash(c, 1502)
  const n = 24
  for (let k = 0; k < n; k++) {
    const u = 0.35 + ((start + k / n) % 1) * 0.3
    const x = b.x0 + u * (b.x1 - b.x0)
    if (caveDarkness(x) < 0.95) continue
    column(x, col)
    if (!col.cave || !hasRoof(col) || col.isle || col.ceil - col.floor < 4) continue
    column(x + 1, col)
    const flat = col.floor
    column(x - 1, col)
    if (Math.abs(flat - col.floor) > 0.8) continue
    column(x, col)
    return { id: c, x, y: col.floor, pearls: 3 + Math.floor(mapHash(c, 1503) * 3) }
  }
  return null
}

/** [x0, x1] 範圍裡的寶藏。 */
export function hoardsIn(x0: number, x1: number): Hoard[] {
  const out: Hoard[] = []
  for (let c = Math.floor(x0 / CAVE_CELL) - 1; c <= Math.floor(x1 / CAVE_CELL) + 1; c++) {
    const h = hoardInCell(c)
    if (h && h.x >= x0 && h.x <= x1) out.push(h)
  }
  return out
}
