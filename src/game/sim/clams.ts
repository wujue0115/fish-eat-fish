import { floorFit, grounded } from './placement'
import { systemsIn, type CaveSystem } from './geo'
import {
  ancientSea,
  biomeAt,
  column,
  getMapSeed,
  hasRoof,
  mapHash,
  seabedY,
  waterSpan,
  type Biome,
} from './terrain'

/**
 * 巨蚌：躺在海底的大蚌殼，裡面有一顆珍珠。慢慢游過去碰它不會開，要衝刺撞上去才會打開。
 * 位置跟著地圖種子：每 260 m 有一次機會，淺一點、平一點的海底比較常見；
 * 一局裡打開過的就不會再開（跟寶箱一樣記在存檔裡）。
 */
export interface Clam {
  /** 格子編號。 */
  id: number
  x: number
  /** 殼底貼著海床的高度。 */
  y: number
  /** 外觀：0..1，決定大小與顏色。 */
  look: number
  /** 殼底兩端的地面坡度。 */
  slope: number
  lift: number
}

export const CLAM_CELL = 260
/** 撞開要多近（殼的半徑，公尺）。 */
export function clamSize(c: Clam) {
  return Math.min((0.7 + c.look * 0.35) * 1.6, grounded(c, 0, 1, 2, 1).max)
}
/** 出生點附近不放：一開局就有珍珠太容易了。 */
const SPAWN_CLEAR = 300

/** 每種海底出現巨蚌的機率；沒列出來的地方不會有。 */
const CLAM_CHANCE: Partial<Record<Biome, number>> = {
  reef: 0.75,
  sand: 0.68,
  meadow: 0.6,
  kelp: 0.45,
  rocky: 0.45,
  wreck: 0.45,
  mangrove: 0.38,
  slope: 0.22,
  coldcoral: 0.3,
  sponge: 0.22,
  ice: 0.15,
}

const cache = new Map<number, Clam | null>()
let cacheSeed = Number.NaN

function checkSeed() {
  if (cacheSeed !== getMapSeed()) {
    cache.clear()
    geoCache.clear()
    cacheSeed = getMapSeed()
  }
}

export function clamInCell(c: number): Clam | null {
  checkSeed()
  const hit = cache.get(c)
  if (hit !== undefined) return hit
  const clam = makeClam(c)
  if (cache.size > 4000) cache.clear()
  cache.set(c, clam)
  return clam
}

function makeClam(c: number): Clam | null {
  const x = (c + 0.15 + mapHash(c, 1301) * 0.7) * CLAM_CELL
  if (Math.abs(x) < SPAWN_CLEAR) return null
  if (mapHash(c, 1302) > (CLAM_CHANCE[biomeAt(x)] ?? 0)) return null
  // 洞窟裡、太陡的地方都不放
  if (hasRoof(column(x))) return null
  if (Math.abs(seabedY(x + 1.5) - seabedY(x - 1.5)) > 2) return null
  const y = seabedY(x)
  const fit = floorFit(x, y, 1, 2)
  if (!fit || waterSpan(x, y + 0.5, [0, 0])[1] < 0) return null
  return { id: c, x, y, look: mapHash(c, 1303), ...fit }
}

/** 洞窟系統裡的巨蚌編號從這裡開始（不和海底的重複）。 */
const GEO_ID = 2_000_000
const geoCache = new Map<number, Clam[]>()

/**
 * 洞窟系統裡的巨蚌：大約六成的洞窟地板上躺著一個，找得到就是一顆珍珠，
 * 讓游進洞窟除了最深處的寶藏，一路上也有東西可以撿。
 */
function clamsInSystem(sys: CaveSystem): Clam[] {
  checkSeed()
  const hit = geoCache.get(sys.id)
  if (hit) return hit
  const out: Clam[] = []
  const span: [number, number] = [0, 0]
  sys.nodes.forEach((n, k) => {
    if (!n.room) return
    const id = GEO_ID + (sys.id + 100_000) * 100 + k
    if (mapHash(id, 1304) > 0.6) return
    const x = n.x + (mapHash(id, 1305) - 0.5) * n.room.rx
    const [lo, hi] = waterSpan(x, n.y, span)
    if (hi - lo < 4 || hi >= 0) return
    const fit = floorFit(x, lo, 1, 2)
    if (!fit) return
    out.push({ id, x, y: lo, look: mapHash(id, 1303), ...fit })
  })
  if (geoCache.size > 50) geoCache.clear()
  geoCache.set(sys.id, out)
  return out
}

/** [x0, x1] 範圍裡的巨蚌。 */
export function clamsIn(x0: number, x1: number): Clam[] {
  if (ancientSea()) return []
  const out: Clam[] = []
  for (let c = Math.floor(x0 / CLAM_CELL); c <= Math.floor(x1 / CLAM_CELL); c++) {
    const clam = clamInCell(c)
    if (clam && clam.x >= x0 && clam.x <= x1) out.push(clam)
  }
  for (const sys of systemsIn(x0, x1))
    for (const clam of clamsInSystem(sys)) if (clam.x >= x0 && clam.x <= x1) out.push(clam)
  return out
}

/** 撞的那一點：殼的中心，在海床上面一點。 */
export function clamCenter(c: Clam): { x: number; y: number } {
  const h = (0.4 * clamSize(c)) / Math.hypot(1, c.slope)
  return { x: c.x - h * c.slope, y: c.y + c.lift + h }
}
