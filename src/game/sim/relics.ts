import { floorFit } from './placement'
import { systemsIn, type CaveSystem } from './geo'
import {
  biomeAt,
  caveBiomeAt,
  caveBounds,
  column,
  getMapSeed,
  hasRoof,
  mapHash,
  seabedY,
  SPAWN_POINT,
  waterSpan,
  wreckAt,
} from './terrain'

/**
 * 遠古遺跡：散落在海裡特別的地方（洞窟深處、沉船、藍洞底、熱泉、鯨落、海溝）的古老石碑。
 * 碰到一塊就讀到一段「海的記憶」；位置跟著地圖種子，同一張地圖每次都在同一個地方。
 */
export type RelicSite = 'shallows' | 'caves' | 'abyss'

export interface Relic {
  /** 每一格最多一塊，id 就是格子編號。 */
  id: number
  x: number
  y: number
  /** 屬於哪一卷記憶。 */
  site: RelicSite
}

const RELIC_CELL = 650

const cache = new Map<number, Relic | null>()
let cacheSeed = -1

function checkSeed() {
  if (cacheSeed !== getMapSeed()) {
    cache.clear()
    geoCache.clear()
    cacheSeed = getMapSeed()
  }
}

/** 某個位置的遺跡屬於哪一卷；不是特別的地方就是 null。 */
function siteAt(x: number): { site: RelicSite; y: number } | null {
  // 沉船上的遺跡另外安排（船殼裡外都不是放石碑的地方）
  if (wreckAt(x)) return null
  const c = column(x)
  const bounds = caveBounds(x)
  if (hasRoof(c) && bounds) {
    // 只放在洞窟比較深的地方（離洞口至少兩成），游進去才找得到
    const u = (x - bounds.x0) / (bounds.x1 - bounds.x0)
    if (u < 0.2 || u > 0.8 || c.isle) return null
    const b = caveBiomeAt(x)
    if (b === 'seacave') return null
    return { site: 'caves', y: c.floor + 1.2 }
  }
  const b = biomeAt(x)
  const floor = seabedY(x) + 1.2
  if (b === 'wreck' || b === 'bluehole') return { site: 'shallows', y: floor }
  if (b === 'vents' || b === 'whalefall' || b === 'hadal' || b === 'seep')
    return { site: 'abyss', y: floor }
  return null
}

function relicInCell(cell: number): Relic | null {
  checkSeed()
  const hit = cache.get(cell)
  if (hit !== undefined) return hit
  let relic: Relic | null = null
  // 大約一半的格子有遺跡：在格子裡試幾個位置，找到特別的地方才放
  if (mapHash(cell, 910) < 0.55) {
    for (let k = 0; k < 10 && !relic; k++) {
      const x = (cell + 0.05 + mapHash(cell * 16 + k, 911) * 0.9) * RELIC_CELL
      // 出生的珊瑚礁附近不放
      if (Math.abs(x) < 500) continue
      const s = siteAt(x)
      if (s && floorFit(x, s.y - 1.2, 0.8, 2.4)) relic = { id: cell, x, y: s.y, site: s.site }
    }
  }
  if (cache.size > 2000) cache.clear()
  cache.set(cell, relic)
  return relic
}

/** 洞窟系統裡的遺跡編號從這裡開始（不和格子編號重複）。 */
const GEO_ID = 3_000_000
const geoCache = new Map<number, Relic | null>()

/**
 * 洞窟系統裡的石碑：大部分系統有一塊，立在半路上的一間洞窟裡（不是放寶藏的最深處），
 * 游到一半就讀得到一段洞窟的記憶。
 */
function relicInSystem(sys: CaveSystem): Relic | null {
  checkSeed()
  const hit = geoCache.get(sys.id)
  if (hit !== undefined) return hit
  let relic: Relic | null = null
  const id = GEO_ID + sys.id + 100_000
  const rooms = sys.nodes.filter((n) => n.room)
  if (rooms.length > 1 && mapHash(id, 912) < 0.8) {
    const doors = sys.nodes.filter((n) => n.kind === 'entrance')
    const far = (n: { x: number; y: number }) =>
      Math.min(...doors.map((d) => Math.hypot(d.x - n.x, d.y - n.y)))
    rooms.sort((a, b) => far(a) - far(b))
    // 離洞口第二近到中間的那幾間挑一間
    const pick = rooms[1 + Math.floor(mapHash(id, 913) * Math.max(1, rooms.length / 2 - 1))]!
    const span: [number, number] = [0, 0]
    const x = pick.x + (mapHash(id, 914) - 0.5) * pick.room!.rx * 0.6
    const [lo, hi] = waterSpan(x, pick.y, span)
    if (hi - lo > 5 && hi < 0 && floorFit(x, lo, 0.8, 2.4))
      relic = { id, x, y: lo + 1.2, site: 'caves' }
  }
  if (geoCache.size > 50) geoCache.clear()
  geoCache.set(sys.id, relic)
  return relic
}

/** x0..x1 之間的遺跡。 */
export function relicsIn(x0: number, x1: number): Relic[] {
  const out: Relic[] = []
  for (let c = Math.floor(x0 / RELIC_CELL); c <= Math.floor(x1 / RELIC_CELL); c++) {
    const r = relicInCell(c)
    if (r && r.x >= x0 && r.x <= x1 && Math.abs(r.x - SPAWN_POINT.x) > 200) out.push(r)
  }
  for (const sys of systemsIn(x0, x1)) {
    const r = relicInSystem(sys)
    if (r && r.x >= x0 && r.x <= x1) out.push(r)
  }
  return out
}
