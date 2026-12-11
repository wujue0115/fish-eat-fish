import { fbm2, hash2, lerp, smoothstep, valueNoise2 } from './math'

/**
 * 世界是一個垂直切面：x 往左右無限延伸，y 往下為負。
 * 地形全由 x 決定（雜訊＋格子雜湊），所以不用存地圖，走多遠都能即時算出來，回頭看也一樣。
 */
export const SPAWN_POINT = { x: 0, y: -22 }

/** 出生點附近一定是淺海，讓新手先在陽光淺海長大。 */
const SAFE_HALF = 450

/**
 * 外側海床的高度（y，負值），不含洞窟。大尺度上是淺海陸棚、斜坡與深海平原交錯，
 * 深海平原上偶爾有海溝。
 */
export function seabedY(x: number): number {
  const n = fbm2(x * 0.00025, 0.37, 2, 11)
  // 斜坡要拉得夠長（坡度約 15°），太陡的話鏡頭前方整片都是坡面
  const t = smoothstep(-0.2, 0.6, n) * smoothstep(SAFE_HALF, SAFE_HALF + 2400, Math.abs(x))
  const base = lerp(-34, -680, t)
  const hills = fbm2(x * 0.006, 1.7, 4, 23) * lerp(12, 60, t)
  const ripples = valueNoise2(x * 0.08, 2.3, 37) * 0.8
  return base + hills + ripples - trench(x) * smoothstep(0.55, 0.85, t)
}

const TRENCH_CELL = 2600

/** 海溝：每格最多一條，寬約 400 m、深 250～400 m。 */
function trench(x: number): number {
  const c = Math.floor(x / TRENCH_CELL)
  if (hash2(c, 0, 701) > 0.45) return 0
  const center = (c + 0.25 + hash2(c, 0, 702) * 0.5) * TRENCH_CELL
  const depth = 250 + hash2(c, 0, 703) * 150
  return (1 - smoothstep(0, 220, Math.abs(x - center))) * depth
}

/** 某個 x 的地形剖面：外側海床，以及（若有洞窟）洞窟的地板與天花板。 */
export interface Column {
  seabed: number
  cave: boolean
  /** 洞窟頂（岩層底面），只有 cave 時有意義。 */
  ceil: number
  /** 洞窟地板。 */
  floor: number
}

const CAVE_CELL = 640

interface CaveDef {
  x0: number
  x1: number
  /** 洞頂岩層厚度。 */
  roof: number
  /** 洞窟半高。 */
  half: number
  seed: number
}

const caveCache = new Map<number, CaveDef | null>()

function caveInCell(c: number): CaveDef | null {
  const hit = caveCache.get(c)
  if (hit !== undefined) return hit
  let def: CaveDef | null = null
  if (hash2(c, 0, 601) < 0.42) {
    const len = 170 + hash2(c, 0, 602) * 280
    const x0 = c * CAVE_CELL + 50 + hash2(c, 0, 603) * (CAVE_CELL - len - 100)
    const x1 = x0 + len
    // 出生點附近不放洞窟
    if (x1 < -SAFE_HALF * 0.5 || x0 > SAFE_HALF * 0.5) {
      def = {
        x0,
        x1,
        roof: 7 + hash2(c, 0, 604) * 16,
        half: 4 + hash2(c, 0, 605) * 5,
        seed: c,
      }
    }
  }
  if (caveCache.size > 4000) caveCache.clear()
  caveCache.set(c, def)
  return def
}

/**
 * 洞窟是海床底下的一條隧道，兩端各有一個往下凹的入口：
 * 入口處先是開放的凹地，往內才慢慢長出岩頂，所以魚可以自然地游進去。
 */
export function column(x: number, out: Column = sharedColumn): Column {
  const seabed = seabedY(x)
  out.seabed = seabed
  out.cave = false
  out.ceil = seabed
  out.floor = seabed
  const cave = caveInCell(Math.floor(x / CAVE_CELL))
  if (!cave || x <= cave.x0 || x >= cave.x1) return out
  const u = (x - cave.x0) / (cave.x1 - cave.x0)
  const open = smoothstep(0, 0.1, u) * smoothstep(1, 0.9, u)
  const roofT = smoothstep(0.07, 0.2, u) * smoothstep(0.93, 0.8, u)
  const wob = valueNoise2(x * 0.018, cave.seed * 0.37, 611)
  const half = cave.half * open * (1 + 0.3 * wob)
  // 洞頂岩層：中段更厚，而且上下起伏，隧道才不會像一條直管
  const roof = roofT * (cave.roof + (valueNoise2(x * 0.011, cave.seed * 0.71, 612) + 1) * 7)
  out.cave = true
  out.ceil = seabed - roof
  out.floor = out.ceil - half * 2 + valueNoise2(x * 0.12, cave.seed, 613) * 0.5 * open
  return out
}

const sharedColumn: Column = { seabed: 0, cave: false, ceil: 0, floor: 0 }

/** 遊玩平面上最低的地面（洞窟裡就是洞窟地板）。 */
export function floorY(x: number): number {
  const c = column(x)
  return c.cave ? c.floor : c.seabed
}

/** 有岩頂（不是開放凹地）的洞窟。 */
export function hasRoof(c: Column): boolean {
  return c.cave && c.ceil < c.seabed - 0.3
}

/**
 * y 所在（或最接近）的那一段水域的上下界 [底, 頂]。
 * 洞窟上方的開放海域是 [海床, 0]，洞窟裡是 [洞窟地板, 洞頂]；以岩層中線決定屬於哪一段。
 */
export function waterSpan(x: number, y: number, out: [number, number]): [number, number] {
  const c = column(x)
  if (!hasRoof(c)) {
    out[0] = c.floor
    out[1] = 0
  } else if (y < (c.ceil + c.seabed) / 2) {
    out[0] = c.floor
    out[1] = c.ceil
  } else {
    out[0] = c.seabed
    out[1] = 0
  }
  return out
}

/** 在有岩頂的洞窟裡（y 在洞頂以下）。 */
export function inCave(x: number, y: number): boolean {
  const c = column(x)
  return hasRoof(c) && y < (c.ceil + c.seabed) / 2
}

/** 淺海的生物群落，依 x 決定：珊瑚礁、海草林、海草原、岩礁輪流出現。 */
export type Biome = 'reef' | 'kelp' | 'meadow' | 'rocky'

export function biomeAt(x: number): Biome {
  const n = valueNoise2(x * 0.0045, 0.5, 801) + valueNoise2(x * 0.013, 1.5, 802) * 0.3
  if (Math.abs(x) < 120) return 'reef'
  return n < -0.35 ? 'meadow' : n < 0.05 ? 'reef' : n < 0.4 ? 'kelp' : 'rocky'
}

/** 洞窟背壁平均所在的 z：比它更靠鏡頭的海床就是洞窟地板。 */
export const CAVE_BACK_Z = -7
/** 洞頂岩層往後延伸到這裡，蓋住背壁的上半部。 */
export const CAVE_ROOF_BACK_Z = -12.5
/** 洞頂岩層面向鏡頭的岩面平均所在的 z。 */
export const CAVE_ROOF_FRONT_Z = 1.6

/** 洞窟背壁在 x 處的 z：前後彎曲，牆才不會是一直線。 */
export function caveBackZ(x: number): number {
  return CAVE_BACK_Z + valueNoise2(x * 0.06, 0.3, 621) * 1.6 + valueNoise2(x * 0.25, 0.7, 622) * 0.5
}

/**
 * 背景與前景的海床（只用於畫面）。z = 0 是遊玩平面；z < 0 在後方，地勢起伏、慢慢隆起；
 * z > 0 在鏡頭這側，往下斜以免擋住魚。洞窟處，背壁以前是洞窟地板，背壁後方是外側海床。
 */
export function backdropFloorY(x: number, z: number): number {
  const c = column(x)
  const wall = c.cave ? caveBackZ(x) : 0
  const caveHere = c.cave && z > wall - 2.5
  let f = c.seabed
  if (caveHere) {
    if (z > wall) {
      // 洞窟地板凹凸不平（遊玩平面上保持和碰撞一致；只往下凹，才不會從岩頂穿出）
      const away = Math.min(1, Math.abs(z) / 2.5)
      f = c.floor - (valueNoise2(x * 0.35, z * 0.45, 623) + 1) * 0.3 * away
    } else {
      f = lerp(c.seabed, c.floor, smoothstep(wall - 2.5, wall, z))
    }
  }
  if (z >= 0) return f - z * 0.15
  const back = -z
  // 洞窟旁的海床要接得上洞頂岩層，起伏從岩層後方才開始
  const calm = c.cave ? smoothstep(-CAVE_ROOF_BACK_Z, -CAVE_ROOF_BACK_Z + 20, back) : 1
  const hills = fbm2(x * 0.004, z * 0.01, 3, 51) * Math.min(1, back / 40) * 40 * calm
  return Math.min(-3, f + hills + smoothstep(20, 150, back) * 25 * calm)
}

export interface Zone {
  name: string
  /** 此區上緣深度（公尺，正值）。 */
  top: number
}

export const ZONES: readonly Zone[] = [
  { name: '陽光淺海', top: 0 },
  { name: '暮光層', top: 120 },
  { name: '午夜層', top: 300 },
  { name: '深淵', top: 500 },
]

export function zoneIndexAt(depth: number): number {
  let idx = 0
  for (let i = 0; i < ZONES.length; i++) if (depth >= ZONES[i]!.top) idx = i
  return idx
}
