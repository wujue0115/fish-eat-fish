import { floorFit } from './placement'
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
  type Biome,
} from './terrain'

/**
 * 非常稀有的永久道具：撿到一次，血量或體力的上限就永遠多 10。
 * - 赤心珊瑚（血量）：長在洞窟深處，水晶洞、熔岩管、冰洞、螢光洞、沉船艙、大洞穴與海底洞窟；
 * - 海流結晶（體力）：躺在深海特別的海底，熱泉、冷泉、鯨落、海溝、藍洞底、冷水珊瑚與海綿原。
 * 位置跟著地圖種子；大約每 1.5 公里有一次機會，還得剛好落在對的地方。
 */
export type VitalKind = 'heart' | 'current'

export interface Vital {
  /** 格子編號 × 2，體力的再加 1：兩種各自獨立。 */
  id: number
  kind: VitalKind
  x: number
  y: number
}

/** 每撿一個，上限增加多少（滿值 100）。 */
export const VITAL_STEP = 10
/** 每種最多撿幾個（上限最多到 200）。 */
export const VITAL_MAX = 10

const VITAL_CELL = 1500
/** 一格裡有機會出現的機率（赤心珊瑚要的洞窟比較少見，機率給高一點，兩種才差不多稀有）。 */
const VITAL_CHANCE: Readonly<Record<VitalKind, number>> = { heart: 0.5, current: 0.22 }

const HEART_CAVES: ReadonlySet<Biome> = new Set([
  'crystal',
  'lavatube',
  'icecave',
  'glowcave',
  'wreckhold',
  'cavern',
  'undersea',
])
const CURRENT_FLOORS: ReadonlySet<Biome> = new Set([
  'vents',
  'seep',
  'whalefall',
  'hadal',
  'bluehole',
  'coldcoral',
  'sponge',
])

/** 赤心珊瑚所在的洞要多高（公尺），長到好幾公尺的魚也游得過去。 */
const HEART_ROOM = 9

const roomSpan: [number, number] = [0, 0]
/** (x, y) 所在那段水有多高。 */
function roomAt(x: number, y: number): number {
  const [lo, hi] = waterSpan(x, y, roomSpan)
  return hi - lo
}

/** 這個位置放得下哪一種；不是特別的地方就是 null。 */
function siteAt(x: number, kind: VitalKind): number | null {
  const c = column(x)
  if (kind === 'heart') {
    const bounds = caveBounds(x)
    if (!hasRoof(c) || !bounds || c.isle) return null
    // 洞窟裡比較深的地方（離洞口至少五分之一）
    const u = (x - bounds.x0) / (bounds.x1 - bounds.x0)
    if (u < 0.2 || u > 0.8) return null
    if (!HEART_CAVES.has(caveBiomeAt(x))) return null
    const y = c.floor + 0.9
    // 只長在寬敞的地方：洞裡窄的那段大魚擠不過去，看得到卻吃不到
    if (roomAt(x, y) < HEART_ROOM || roomAt(x - 5, y) < HEART_ROOM * 0.75) return null
    if (roomAt(x + 5, y) < HEART_ROOM * 0.75) return null
    return y
  }
  if (hasRoof(c) || !CURRENT_FLOORS.has(biomeAt(x))) return null
  // 只放在平一點的海底：海溝的陡壁上會被岩壁蓋住
  if (Math.abs(seabedY(x + 3) - seabedY(x - 3)) > 2.5) return null
  return seabedY(x) + 0.9
}

const cache = new Map<number, Vital | null>()
let cacheSeed = -1

function vitalInCell(cell: number, kind: VitalKind): Vital | null {
  if (cacheSeed !== getMapSeed()) {
    cache.clear()
    cacheSeed = getMapSeed()
  }
  const id = cell * 2 + (kind === 'heart' ? 0 : 1)
  const hit = cache.get(id)
  if (hit !== undefined) return hit
  const salt = kind === 'heart' ? 920 : 930
  let vital: Vital | null = null
  if (mapHash(cell, salt) < VITAL_CHANCE[kind]) {
    for (let k = 0; k < 16 && !vital; k++) {
      const x = (cell + 0.05 + mapHash(cell * 32 + k, salt + 1) * 0.9) * VITAL_CELL
      const y = siteAt(x, kind)
      if (y !== null && floorFit(x, y - 0.9, 0.9 * 0.65, 1.85 * 0.65)) vital = { id, kind, x, y }
    }
  }
  if (cache.size > 2000) cache.clear()
  cache.set(id, vital)
  return vital
}

/** x0..x1 之間的永久道具（出生點附近不放）。 */
export function vitalsIn(x0: number, x1: number): Vital[] {
  const out: Vital[] = []
  for (let c = Math.floor(x0 / VITAL_CELL); c <= Math.floor(x1 / VITAL_CELL); c++)
    for (const kind of ['heart', 'current'] as const) {
      const v = vitalInCell(c, kind)
      if (v && v.x >= x0 && v.x <= x1 && Math.abs(v.x - SPAWN_POINT.x) > 300) out.push(v)
    }
  return out
}
