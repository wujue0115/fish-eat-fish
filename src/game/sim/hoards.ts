import { floorFit } from './placement'
import { systemsIn, type CaveSystem } from './geo'
import {
  CAVE_CELL,
  caveDarkness,
  caveOfCell,
  column,
  newColumn,
  getMapSeed,
  hasRoof,
  mapHash,
  waterSpan,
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
  slope: number
  lift: number
  pearls: number
}

const CHANCE = 0.5
/** 碰到要多近。 */
export const HOARD_SCALE = 1.25
export const HOARD_RADIUS = 0.85 * HOARD_SCALE
export function hoardCenter(h: Hoard) {
  const y = (0.45 + 0.6 * HOARD_SCALE) / Math.hypot(1, h.slope)
  return { x: h.x - h.slope * y, y: h.y + h.lift + y }
}

const cache = new Map<number, Hoard | null>()
let cacheSeed = Number.NaN

function checkSeed() {
  if (cacheSeed !== getMapSeed()) {
    cache.clear()
    geoCache.clear()
    cacheCache.clear()
    cacheSeed = getMapSeed()
  }
}

export function hoardInCell(c: number): Hoard | null {
  checkSeed()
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
  const col = newColumn()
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
    const fit = floorFit(x, col.floor, 1.3, 2.5)
    if (!fit) continue
    return { id: c, x, y: col.floor, ...fit, pearls: 3 + Math.floor(mapHash(c, 1503) * 3) }
  }
  return null
}

/** 新洞窟系統的寶藏編號從這裡開始（不和舊式洞窟的重複）。 */
const GEO_ID = 1_000_000
const geoCache = new Map<number, Hoard | null>()

/**
 * 新洞窟系統的寶藏：大部分系統都有一份，放在離每個洞口都最遠的那間洞窟的地板上，
 * 而且份量多一點（4～6 顆珍珠）：要游過很長、很深的通道才拿得到。
 */
function hoardInSystem(sys: CaveSystem): Hoard | null {
  checkSeed()
  const hit = geoCache.get(sys.id)
  if (hit !== undefined) return hit
  let h: Hoard | null = null
  const id = GEO_ID + sys.id + 100_000
  if (mapHash(id, 1504) < 0.85) {
    const doors = sys.nodes.filter((n) => n.kind === 'entrance')
    const far = (n: { x: number; y: number }) =>
      Math.min(...doors.map((d) => Math.hypot(d.x - n.x, d.y - n.y)))
    const room = sys.nodes.filter((n) => n.room).sort((a, b) => far(b) - far(a))[0]
    if (room) {
      const span: [number, number] = [0, 0]
      const [lo, hi] = waterSpan(room.x, room.y, span)
      const fit = floorFit(room.x, lo, 1.3, 2.5)
      if (hi - lo > 4 && fit)
        h = { ...fit, id, x: room.x, y: lo, pearls: 4 + Math.floor(mapHash(id, 1505) * 3) }
    }
  }
  if (geoCache.size > 50) geoCache.clear()
  geoCache.set(sys.id, h)
  return h
}

/** 死路盡頭的小寶藏編號從這裡開始。 */
const CACHE_ID = 5_000_000
const cacheCache = new Map<number, Hoard[]>()

/**
 * 死路盡頭的小寶藏：岔出去的死路大多藏著一小份（2 顆珍珠），
 * 繞進岔路不會白跑一趟，也讓玩家有理由把整個洞窟系統游遍。
 */
function cachesInSystem(sys: CaveSystem): Hoard[] {
  checkSeed()
  const hit = cacheCache.get(sys.id)
  if (hit) return hit
  const out: Hoard[] = []
  const span: [number, number] = [0, 0]
  sys.nodes.forEach((n, k) => {
    if (n.kind !== 'deadend') return
    const id = CACHE_ID + (sys.id + 100_000) * 50 + k
    if (mapHash(id, 1506) > 0.7) return
    const [lo, hi] = waterSpan(n.x, n.y, span)
    if (hi - lo < 2.5 || hi >= 0) return
    const fit = floorFit(n.x, lo, 1.3, 2.5)
    if (fit) out.push({ ...fit, id, x: n.x, y: lo, pearls: 2 })
  })
  if (cacheCache.size > 50) cacheCache.clear()
  cacheCache.set(sys.id, out)
  return out
}

/** [x0, x1] 範圍裡的寶藏。 */
export function hoardsIn(x0: number, x1: number): Hoard[] {
  const out: Hoard[] = []
  for (let c = Math.floor(x0 / CAVE_CELL) - 1; c <= Math.floor(x1 / CAVE_CELL) + 1; c++) {
    const h = hoardInCell(c)
    if (h && h.x >= x0 && h.x <= x1) out.push(h)
  }
  for (const sys of systemsIn(x0, x1)) {
    const h = hoardInSystem(sys)
    if (h && h.x >= x0 && h.x <= x1) out.push(h)
    for (const c of cachesInSystem(sys)) if (c.x >= x0 && c.x <= x1) out.push(c)
  }
  return out
}
