import { floorFit } from './placement'
import { systemsIn, type CaveSystem } from './geo'
import {
  CAVE_CELL,
  caveOfCell,
  caveDarkness,
  column,
  newColumn,
  getMapSeed,
  hasRoof,
  inCave,
  mapHash,
  waterSpan,
  wreckAt,
} from './terrain'

/**
 * 洞窟深處的乏氧水：真實的海水洞穴裡，越往深處水越不流動、溶氧越低（鹽躍層底下常常完全缺氧）。
 * 魚在洞窟深處氧氣會慢慢用掉，用完就開始扣血；回到洞口附近或洞外很快就恢復。
 * 洞裡有幾處「湧流口」：岩縫裡有新鮮海水湧進來、冒著氣泡，碰到就把氧氣補滿。
 * 沉船艙不算（船艙通常連著外面的海水）。
 */

/** 在完全黑暗的深處，氧氣從滿到用完要幾秒。 */
export const OXYGEN_TIME = 140
/** 洞外或洞口附近，從空到滿要幾秒。 */
export const OXYGEN_REFILL = 4
/** 缺氧時每秒扣多少血（滿血的比例）。 */
export const HYPOXIA_DAMAGE = 0.06
/** 缺氧死掉時的「兇手」物種編號（不是任何生物）。 */
export const HYPOXIA_KILLER = -2
/** 碰到湧流口的距離。 */
export const SPRING_RADIUS = 1.6

/** 這個位置每秒氧氣的變化（負的是在消耗）。 */
export function oxygenRate(x: number, y: number): number {
  if (!inCave(x, y) || wreckAt(x)) return 1 / OXYGEN_REFILL
  const dark = caveDarkness(x, y)
  // 洞口的微光區還有新鮮的水
  if (dark < 0.2) return 1 / OXYGEN_REFILL
  return -dark / OXYGEN_TIME
}

export interface Spring {
  id: number
  x: number
  /** 湧流口在洞底的高度。 */
  y: number
}

const cache = new Map<number, Spring[]>()
let cacheSeed = Number.NaN

function checkSeed() {
  if (cacheSeed !== getMapSeed()) {
    cache.clear()
    geoCache.clear()
    cacheSeed = getMapSeed()
  }
}

/** 一個洞窟格子裡的湧流口：在黑暗的那一段，大約每 110 m 一處（位置跟著地圖種子）。 */
function springsInCell(c: number): Spring[] {
  checkSeed()
  const hit = cache.get(c)
  if (hit) return hit
  const out: Spring[] = []
  const b = caveOfCell(c)
  if (b) {
    const col = newColumn()
    for (let k = 0, x = b.x0 + 60; x < b.x1 - 60; k++, x += 110) {
      const sx = x + (mapHash(c * 64 + k, 1401) - 0.5) * 60
      if (caveDarkness(sx) < 0.4) continue
      column(sx, col)
      if (!col.cave || !hasRoof(col) || col.isle || col.ceil - col.floor < 3) continue
      if (floorFit(sx, col.floor, 0.35, 1)) out.push({ id: c * 64 + k, x: sx, y: col.floor + 0.6 })
    }
  }
  if (cache.size > 2000) cache.clear()
  cache.set(c, out)
  return out
}

/** 新洞窟系統的湧流口編號從這裡開始（不和舊式洞窟的重複）。 */
const GEO_ID = 1_000_000
const geoCache = new Map<number, Spring[]>()

/**
 * 新洞窟系統的湧流口：每間洞窟的地板上一處，通道裡大約每 160 m 一處。
 * 系統又深又長，沒有它們游不到深處。
 */
function springsInSystem(sys: CaveSystem): Spring[] {
  checkSeed()
  const hit = geoCache.get(sys.id)
  if (hit) return hit
  const out: Spring[] = []
  const span: [number, number] = [0, 0]
  const id = (k: number) => GEO_ID + (sys.id + 100_000) * 1000 + k
  const add = (k: number, x: number, y: number) => {
    const [lo, hi] = waterSpan(x, y, span)
    if (hi - lo < 3 || !inCave(x, lo + 0.6) || caveDarkness(x, lo + 0.6) < 0.4) return
    if (floorFit(x, lo, 0.35, 1)) out.push({ id: id(k), x, y: lo + 0.6 })
  }
  sys.nodes.forEach((n, k) => {
    if (n.room) add(k, n.x + (mapHash(id(k), 1402) - 0.5) * n.room.rx, n.y)
  })
  let run = 80
  sys.segs.forEach((s, k) => {
    run += Math.hypot(s.bx - s.ax, s.by - s.ay)
    if (run < 160) return
    run = 0
    add(500 + (k % 490), s.ax, s.ay)
  })
  if (geoCache.size > 50) geoCache.clear()
  geoCache.set(sys.id, out)
  return out
}

/** [x0, x1] 範圍裡的湧流口。 */
export function springsIn(x0: number, x1: number): Spring[] {
  const out: Spring[] = []
  for (let c = Math.floor(x0 / CAVE_CELL) - 1; c <= Math.floor(x1 / CAVE_CELL) + 1; c++)
    for (const s of springsInCell(c)) if (s.x >= x0 && s.x <= x1) out.push(s)
  for (const sys of systemsIn(x0, x1))
    for (const s of springsInSystem(sys)) if (s.x >= x0 && s.x <= x1) out.push(s)
  return out
}
