import {
  fbm2 as fbm2Raw,
  hash2 as hash2Raw,
  lerp,
  smoothstep,
  valueNoise2 as noiseRaw,
} from './math'

/**
 * 地圖種子：每一局換一個，海床起伏、生態域、海溝、洞窟、沉船、鯨落的位置都跟著不同。
 * 出生點附近的安排（淺海珊瑚礁）不看種子，每局都一樣安全。0 是原本的地圖。
 */
let mapSeed = 0

export function getMapSeed(): number {
  return mapSeed
}

export function setMapSeed(seed: number): void {
  if (seed === mapSeed) return
  mapSeed = seed
  caveCache.clear()
}

/** 地形用的雜訊都加上地圖種子。 */
function hash2(ix: number, iz: number, salt: number): number {
  return hash2Raw(ix, iz, salt + mapSeed * 7919)
}
function valueNoise2(x: number, z: number, salt: number): number {
  return noiseRaw(x, z + mapSeed * 13.37, salt)
}
function fbm2(x: number, z: number, octaves: number, salt: number): number {
  return fbm2Raw(x, z + mapSeed * 13.37, octaves, salt)
}

/**
 * 世界是一個垂直切面：x 往左右無限延伸，y 往下為負。
 * 地形全由 x 決定（雜訊＋格子雜湊），所以不用存地圖，走多遠都能即時算出來，回頭看也一樣。
 */
/** 出生點：陽光淺海，水深約 8 公尺。 */
export const SPAWN_POINT = { x: 0, y: -8 }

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
  // 離出生點越遠，深海平原越深
  const far = smoothstep(3500, 14000, Math.abs(x))
  // 淺海陸棚越靠近出生點越淺：出生點一帶只有十幾公尺深，一兩公里外才到三四十公尺
  const shelf = lerp(16, 38, smoothstep(200, 1800, Math.abs(x)))
  // 紅樹林那幾段淺海陸棚抬高成十幾公尺深的淺水區
  const mangrove = mangroveAt(x) * (1 - t)
  const base = lerp(-shelf * (1 - mangrove * 0.55), lerp(-680, -2600, far), t)
  const hills =
    fbm2(x * 0.006, 1.7, 4, 23) * lerp(shelf * 0.3, 60 + far * 90, t) * (1 - mangrove * 0.6)
  const ripples = valueNoise2(x * 0.08, 2.3, 37) * 0.8
  return base + hills + ripples - trench(x, far) * smoothstep(0.55, 0.85, t)
}

/**
 * 紅樹林的程度 0..1：只看 x 的雜訊，不看海床（海床高度反過來要用它）。
 * 離出生點至少三百五十公尺，一段大約綿延一兩百公尺。
 */
export function mangroveAt(x: number): number {
  // 第二層較密的雜訊把太長的紅樹林切成幾段
  const big = smoothstep(0.4, 0.55, valueNoise2(x * 0.0024, 6.1, 850))
  const cut = smoothstep(-0.25, 0.05, valueNoise2(x * 0.008, 6.3, 853))
  return big * cut * smoothstep(350, 550, Math.abs(x))
}

const TRENCH_CELL = 2600

/** 海溝：每格最多一條。近處深 250～400 m；遠處的海溝深達數千公尺，一路通到超深淵。 */
function trench(x: number, far: number): number {
  const c = Math.floor(x / TRENCH_CELL)
  if (hash2(c, 0, 701) > 0.45) return 0
  const center = (c + 0.25 + hash2(c, 0, 702) * 0.5) * TRENCH_CELL
  const depth = (250 + hash2(c, 0, 703) * 150) * (1 + far * 9)
  const width = 220 + far * 700
  return (1 - smoothstep(0, width, Math.abs(x - center))) * depth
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

const CAVE_CELL = 1200

interface CaveDef {
  x0: number
  x1: number
  /** 洞頂岩層的基本厚度。 */
  roof: number
  /** 洞窟半高。 */
  half: number
  seed: number
  /** 兩端入口的海床高度：隧道沿著這兩點的連線走。 */
  s0: number
  s1: number
  /** 中段往下潛的深度，以及上下彎曲的次數。 */
  dive: number
  turns: number
  /** 中途的大洞室（位置與寬度以隧道長度的比例表示）；crystal 是長滿水晶的晶洞。 */
  chamber: { u: number; w: number; h: number; crystal: boolean } | null
}

const caveCache = new Map<number, CaveDef | null>()

function caveInCell(c: number): CaveDef | null {
  const hit = caveCache.get(c)
  if (hit !== undefined) return hit
  let def: CaveDef | null = null
  if (hash2(c, 0, 601) < 0.5) {
    // 多數是短洞，少數是長達上千公尺、一路往下鑽的深洞
    const len = 220 + hash2(c, 0, 602) ** 2 * 900
    const x0 = c * CAVE_CELL + 50 + hash2(c, 0, 603) * (CAVE_CELL - len - 100)
    const x1 = x0 + len
    // 出生點附近和紅樹林的淺灘不放洞窟
    const shoal = Math.max(mangroveAt(x0), mangroveAt((x0 + x1) / 2), mangroveAt(x1)) > 0.05
    if ((x1 < -SAFE_HALF * 0.5 || x0 > SAFE_HALF * 0.5) && !shoal) {
      const big = len > 500 && hash2(c, 0, 606) < 0.65
      def = {
        x0,
        x1,
        roof: 7 + hash2(c, 0, 604) * 16,
        half: 4 + hash2(c, 0, 605) * 5,
        seed: c,
        s0: seabedY(x0),
        s1: seabedY(x1),
        dive: len > 400 ? (len - 300) * (0.12 + hash2(c, 0, 607) * 0.18) : hash2(c, 0, 607) * 20,
        turns: 2 + Math.floor(hash2(c, 0, 608) * 3),
        chamber: big
          ? {
              u: 0.35 + hash2(c, 0, 609) * 0.3,
              w: 0.08 + hash2(c, 0, 610) * 0.08,
              h: 5 + hash2(c, 0, 611) * 9,
              crystal: hash2(c, 0, 612) < 0.5,
            }
          : null,
      }
    }
  }
  if (caveCache.size > 4000) caveCache.clear()
  caveCache.set(c, def)
  return def
}

/** 大洞室在 u 處的程度（0..1）。 */
function chamberAt(cave: CaveDef, u: number): number {
  const ch = cave.chamber
  if (!ch) return 0
  return 1 - smoothstep(ch.w * 0.4, ch.w, Math.abs(u - ch.u))
}

/**
 * 洞窟是海床底下的一條隧道，兩端各有一個往下凹的入口：
 * 入口處先是開放的凹地，往內才慢慢長出岩頂。隧道沿著兩端入口的連線走，
 * 中段往下潛、上下彎來彎去；長的洞窟中途可能有一間大洞室，或從淺海一路通到深海的另一頭。
 */
export function column(x: number, out: Column = sharedColumn): Column {
  const seabed = seabedY(x)
  out.seabed = seabed
  out.cave = false
  out.ceil = seabed
  out.floor = seabed
  const cave = caveInCell(Math.floor(x / CAVE_CELL))
  if (!cave || x <= cave.x0 || x >= cave.x1) return out
  const len = cave.x1 - cave.x0
  const u = (x - cave.x0) / len
  // 入口長度以公尺計，長洞短洞的入口一樣大
  const ue = Math.min(0.2, 40 / len)
  const open = smoothstep(0, ue, u) * smoothstep(1, 1 - ue, u)
  const roofT = smoothstep(ue * 0.7, ue * 2, u) * smoothstep(1 - ue * 0.7, 1 - ue * 2, u)
  const wob = valueNoise2(x * 0.018, cave.seed * 0.37, 611)
  const half = cave.half * open * (1 + 0.3 * wob)
  // 隧道頂的走向：兩端入口連線，再往下潛、上下彎曲
  const arch = Math.sin(Math.PI * u)
  const dive =
    cave.dive * Math.pow(arch, 0.8) +
    cave.dive * 0.35 * Math.sin(u * Math.PI * cave.turns + cave.seed) * arch
  const roofBase = cave.roof + (valueNoise2(x * 0.011, cave.seed * 0.71, 612) + 1) * 7
  const pathTop = lerp(cave.s0, cave.s1, u) - roofBase - dive
  const thick = Math.max(cave.roof * 0.5, seabed - pathTop)
  const chamber = chamberAt(cave, u) * (cave.chamber?.h ?? 0)
  out.cave = true
  out.ceil = seabed - roofT * thick
  out.floor = out.ceil - half * 2 - chamber * 2 + valueNoise2(x * 0.12, cave.seed, 613) * 0.5 * open
  return out
}

/** 洞窟裡的生態域：一般洞窟、晶洞或大洞室。 */
export function caveBiomeAt(x: number): 'cave' | 'crystal' | 'cavern' {
  const cave = caveInCell(Math.floor(x / CAVE_CELL))
  if (!cave?.chamber || x <= cave.x0 || x >= cave.x1) return 'cave'
  const k = chamberAt(cave, (x - cave.x0) / (cave.x1 - cave.x0))
  if (k < 0.3) return 'cave'
  return cave.chamber.crystal ? 'crystal' : 'cavern'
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

/**
 * 生態域，依 x 與那裡的海床深度決定：
 * 淺海有珊瑚礁、海藻林、海草床、岩礁、沙地；暮光層有大陸坡與海綿花園；
 * 深海有深海平原、熱泉區、鯨落；最深的海溝是超深淵。遠方的極地海域整片是冰海。
 */
export type Biome =
  | 'reef'
  | 'mangrove'
  | 'wreck'
  | 'ocean'
  | 'sargassum'
  | 'coldcoral'
  | 'seep'
  | 'kelp'
  | 'meadow'
  | 'rocky'
  | 'sand'
  | 'ice'
  | 'slope'
  | 'sponge'
  | 'plain'
  | 'vents'
  | 'whalefall'
  | 'hadal'
  | 'cave'
  | 'crystal'
  | 'cavern'

export const BIOME_NAMES: Readonly<Record<Biome, string>> = {
  reef: '珊瑚礁',
  mangrove: '紅樹林',
  wreck: '沉船礁',
  ocean: '外洋藍水',
  sargassum: '馬尾藻海',
  coldcoral: '冷水珊瑚林',
  seep: '冷泉',
  kelp: '海藻林',
  meadow: '海草床',
  rocky: '岩礁',
  sand: '沙地',
  ice: '冰海',
  slope: '大陸坡',
  sponge: '海綿花園',
  plain: '深海平原',
  vents: '熱泉區',
  whalefall: '鯨落',
  hadal: '超深淵海溝',
  cave: '洞窟',
  crystal: '地底晶洞',
  cavern: '地底大洞室',
}

/** 極地海域：遠方的一大片冷水區，海面漂著冰山。 */
export function isIcy(x: number): boolean {
  // 冰海離出生的熱帶珊瑚礁很遠，中間隔著大片溫帶海域
  return Math.abs(x) > 3500 && valueNoise2(x * 0.0004, 4.2, 830) > 0.3
}

const WHALE_CELL = 1500

/** 鯨落的位置：每格最多一具鯨魚骨骸，只在深海。 */
export function whaleFallAt(x: number): number | null {
  const c = Math.floor(x / WHALE_CELL)
  if (hash2(c, 0, 840) > 0.4) return null
  return (c + 0.2 + hash2(c, 0, 841) * 0.6) * WHALE_CELL
}

/** 海床上（洞窟外）的生態域。 */
export function biomeAt(x: number): Biome {
  const depth = -seabedY(x)
  if (isIcy(x) && depth < 900) return 'ice'
  if (depth < 150) {
    // 出生點附近是一片珊瑚礁；其他淺海生態域每片大約一兩百公尺，游一下就會換到下一區
    if (Math.abs(x) < 220) return 'reef'
    if (mangroveAt(x) > 0.5 && depth < 60) return 'mangrove'
    if (Math.abs(x) > 400 && valueNoise2(x * 0.006, 7.3, 851) > 0.35) return 'wreck'
    const n = valueNoise2(x * 0.003, 0.5, 801) + valueNoise2(x * 0.009, 1.5, 802) * 0.35
    if (n < -0.55) return 'sand'
    return n < -0.3 ? 'meadow' : n < 0.05 ? 'reef' : n < 0.4 ? 'kelp' : 'rocky'
  }
  if (depth < 700) {
    const n = valueNoise2(x * 0.007, 2.5, 803)
    return n > 0.25 ? 'sponge' : n < -0.3 ? 'coldcoral' : 'slope'
  }
  if (depth > 3000) return 'hadal'
  const wf = whaleFallAt(x)
  if (wf !== null && Math.abs(x - wf) < 70) return 'whalefall'
  const n = valueNoise2(x * 0.006, 3.5, 804)
  return n > 0.3 ? 'vents' : n < -0.35 ? 'seep' : 'plain'
}

/**
 * 開放水域裡某個深度的生態域：深海上方兩百公尺內的表層是外洋藍水，
 * 其中幾段海面漂著馬尾藻；其他地方就看海床的生態域。
 */
export function waterBiomeAt(x: number, depth: number): Biome {
  const floor = biomeAt(x)
  if (floor === 'ice' || depth > 200 || -seabedY(x) < 300) return floor
  return valueNoise2(x * 0.005, 8.7, 852) > 0.2 ? 'sargassum' : 'ocean'
}

/** 某個位置所在的生態域：洞窟裡就看洞窟的種類。 */
export function biomeHere(x: number, y: number): Biome {
  return inCave(x, y) ? caveBiomeAt(x) : waterBiomeAt(x, -y)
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
  { name: '超深淵', top: 3000 },
]

export function zoneIndexAt(depth: number): number {
  let idx = 0
  for (let i = 0; i < ZONES.length; i++) if (depth >= ZONES[i]!.top) idx = i
  return idx
}
