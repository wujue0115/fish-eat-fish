import { trenchBed, shaftBed, reserved, SHAFT_X, MOUTH, TUNNEL_Y, tunnelFloor } from './fault'
import { regionAt, regionBlend, regionWidth } from './lostSea'
import { moundFloor } from './mounds'
import { bedRelief, caveDepth } from './relief'
import {
  geoCaveBiome,
  geoCaveDarkness,
  geoInCave,
  geoMouthFloor,
  geoOverlaps,
  geoSpan,
  systemAt,
} from './geo'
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
// Normal runs use nonnegative seeds. Reserve a separate cache namespace for the ancient shelf.
export function ancientSea() {
  return mapSeed < 0
}
let mapSeed = 0

export function getMapSeed(): number {
  return mapSeed
}

export function setMapSeed(seed: number): void {
  if (seed === mapSeed) return
  mapSeed = seed
  reliefKeys.fill(NaN)
  caveCache.clear()
  wreckCache.clear()
}

/** 地形用的雜訊都加上地圖種子。 */
function hash2(ix: number, iz: number, salt: number): number {
  return hash2Raw(ix, iz, salt + mapSeed * 7919)
}
function valueNoise2(x: number, z: number, salt: number): number {
  return noiseRaw(x, z + mapSeed * 13.37, salt)
}
/** 加了地圖種子的格子雜湊（0..1），給其他地形模組用。 */
export function terrainHash(ix: number, iz: number, salt: number): number {
  return hash2(ix, iz, salt)
}
/** 加了地圖種子的平滑雜訊（-1..1），給其他地形模組用。 */
export function terrainNoise(x: number, z: number, salt: number): number {
  return valueNoise2(x, z, salt)
}
function fbm2(x: number, z: number, octaves: number, salt: number): number {
  return fbm2Raw(x, z + mapSeed * 13.37, octaves, salt)
}

/**
 * 世界是一個垂直切面：x 往左右無限延伸，y 往下為負。
 * 地形全由 x 決定（雜訊＋格子雜湊），所以不用存地圖，走多遠都能即時算出來，回頭看也一樣。
 */
/**
 * 出生點：預設是陽光淺海，水深約 8 公尺。選了別的出生地（紅樹林、海藻林……）時會搬過去，
 * 難度與成長上限都以這裡為中心往外算（見 threat.ts）。
 */
export const SPAWN_POINT = { x: 0, y: -8 }

/** 把出生點搬到 (x, y)。 */
export function setSpawnPoint(x: number, y: number): void {
  SPAWN_POINT.x = x
  SPAWN_POINT.y = y
}

/** 地形以外也要跟著地圖種子變的隨機值（遺跡的位置等）：0..1。 */
export function mapHash(ix: number, salt: number): number {
  return hash2(ix, 0, salt)
}

/** 出生點附近一定是淺海，讓新手先在陽光淺海長大。 */
const SAFE_HALF = 450

/**
 * 外側海床的高度（y，負值），不含洞窟。大尺度上是淺海陸棚、斜坡與深海平原交錯，
 * 深海平原上偶爾有海溝。沉船底下與周圍一小段被整平，船身斜躺在上面。
 */
export function seabedY(x: number): number {
  const base = baseSeabed(x)
  const w = wreckBedNear(x)
  if (!w) return base
  const len = w.x1 - w.x0
  const line = lerp(w.k0, w.k1, clamp01((x - w.x0) / len)) + 1
  const out = Math.max(w.x0 - x, x - w.x1, 0)
  // 船身外側沖刷，龍骨支撐線維持平直。
  const edge = out / WRECK_BED
  const scour = 1.15 * smoothstep(0, 0.35, edge) * (1 - smoothstep(0.35, 1, edge))
  return lerp(base, line, smoothstep(WRECK_BED, 0, out)) - scour
}

// Keep the shallows passable above every ridge. Deep channels end before
// the transition so a boundary never interpolates a cliff into open water.
function ancientBed(x: number, tile: number) {
  const zone = tile & 3
  const rock = 6 * valueNoise2(x / 22, 0, 495) + 2 * valueNoise2(x / 6, 0, 496)
  if (zone === 0) return -64 + 18 * valueNoise2(x / 95, 0, 467) + rock
  if (zone === 1) {
    const terrace = smoothstep(-0.36, 0.36, valueNoise2(x / 110, 0, 470))
    return -196 + 104 * terrace + rock + 12 * valueNoise2(x / 48, 0, 471)
  }
  const local = x - tile * regionWidth
  if (zone === 2) {
    const bank = smoothstep(-0.4, 0.4, valueNoise2(x / 75, 0, 499))
    const channel = 1 - smoothstep(24, 204, Math.abs(local - 65))
    return -138 + 74 * bank + rock - 360 * channel
  }
  const axis = (mapHash(tile, 481) - 0.5) * 90
  const gorge = 1 - smoothstep(38, 245, Math.abs(local - axis))
  return -148 - (1140 + 620 * mapHash(tile, 482)) * gorge + rock + 18 * valueNoise2(x / 57, 0, 497)
}

/** 沒有沉船整平之前的海床（洞窟、沉船的位置都用它來決定，免得互相牽動）。 */
function baseSeabed(x: number): number {
  const bed = naturalBed(x)
  return ancientSea() ? shaftBed(x, bed) : trenchBed(x, bed)
}
function naturalBed(x: number): number {
  if (ancientSea()) {
    const tile = Math.floor(x / regionWidth)
    const mix = regionBlend(x)
    if (mix === 0) return ancientBed(x, tile)
    if (mix === 1) return ancientBed(x, tile + 1)
    return lerp(ancientBed(x, tile), ancientBed(x, tile + 1), mix)
  }
  const base = regionalBed(x)
  const u = x / RELIEF_STEP
  const i = Math.floor(u)
  const relief = lerp(reliefAt(i), reliefAt(i + 1), u - i)
  return base + relief * smoothstep(12, 50, Math.abs(x)) * smoothstep(6, 14, -base)
}

// 用原始深度選剖面，避免生態域與修形後的高度互相呼叫。
// 線性內插讓交界連續，碰撞與模型共用取樣。快取只儲存地圖種子決定的數值。
const RELIEF_STEP = 5
// 固定大小，長距離游動時逐格覆寫，不整批清空。
const reliefKeys = new Float64Array(4096).fill(NaN)
const reliefValues = new Float32Array(reliefKeys.length)
function reliefAt(i: number): number {
  const slot = i & (reliefKeys.length - 1)
  if (reliefKeys[slot] === i) return reliefValues[slot]!
  const x = i * RELIEF_STEP
  const biome = biomeFor(x, -regionalBed(x))
  const span = biome === 'slope' || biome === 'hadal' ? 68 : 26
  const offset = bedRelief(biome, valueNoise2(x / span, 0, 931), valueNoise2(x / 8, 0, 932))
  reliefKeys[slot] = i
  reliefValues[slot] = offset
  return reliefValues[slot]!
}

function regionalBed(x: number): number {
  const t = deepness(x)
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
  // 沉積覆蓋深海盆底的小丘，保留陸坡、海溝與局部火山岩起伏。
  const sediment = smoothstep(0.82, 1, t)
  return (
    base +
    hills * (1 - sediment * 0.9) +
    ripples * (1 - sediment * 0.75) -
    trench(x, far) * smoothstep(0.55, 0.85, t) -
    blueHoleHere(x)
  )
}

/** 0 是淺海陸棚、1 是深海：斜坡要拉得夠長（坡度約 15°），太陡的話鏡頭前方整片都是坡面。 */
function deepness(x: number): number {
  const n = fbm2(x * 0.00025, 0.37, 2, 11)
  return smoothstep(-0.2, 0.6, n) * smoothstep(SAFE_HALF, SAFE_HALF + 2400, Math.abs(x))
}

/** 藍洞在 x 處實際往下挖多深：只挖在淺海陸棚上，紅樹林的淺灘不挖。 */
function blueHoleHere(x: number): number {
  const t = deepness(x)
  return blueHole(x) * (1 - smoothstep(0.05, 0.25, t)) * (1 - mangroveAt(x) * (1 - t))
}

const BLUE_HOLE_CELL = 1700

/** 藍洞的位置與大小：每格最多一個，只在離出生點有段距離的淺海陸棚上。 */
function blueHoleIn(c: number): { x: number; floor: number; r: number; depth: number } | null {
  if (hash2(c, 0, 720) > 0.4) return null
  const x = (c + 0.2 + hash2(c, 0, 721) * 0.6) * BLUE_HOLE_CELL
  if (Math.abs(x) < 800) return null
  const depth = 110 + hash2(c, 0, 723) * 170
  // 井底的半徑 18～36 m；井壁寬度跟著深度變寬（最陡大約 75°），
  // 太陡的話畫面上的沙壁每 2.5 m 取一個點會斜斜切進水裡
  const floor = 18 + hash2(c, 0, 722) * 18
  return { x, floor, r: floor + depth * 0.4, depth }
}

/**
 * 藍洞：淺海陸棚上突然出現的圓形深井，四壁很陡，往下一片深藍。
 * 回傳海床在 x 處往下多挖多少公尺。
 */
function blueHole(x: number): number {
  const h = blueHoleIn(Math.floor(x / BLUE_HOLE_CELL))
  if (!h) return 0
  const wall = smoothstep(h.floor, h.r, Math.abs(x - h.x))
  // 井壁溶蝕平台，井底與外緣維持原高度。
  const ledge = smoothstep(0.28, 0.5, wall) * (1 - smoothstep(0.5, 0.9, wall))
  return (1 - wall) * h.depth - ledge * 3
}

/** x 是不是在藍洞裡。 */
export function inBlueHole(x: number): boolean {
  return blueHoleHere(x) > 20
}

/**
 * 生態域的疏密：所有決定生態域（含紅樹林、冰海與冷暖）的雜訊頻率都乘上它。
 * 越大每一片生態域越窄，游一下就換到下一區。
 */
const BIOME_K = 1.25

/**
 * 紅樹林的程度 0..1：只看 x 的雜訊，不看海床（海床高度反過來要用它）。
 * 離出生點至少三百五十公尺，一段大約綿延一兩百公尺。
 */
export function mangroveAt(x: number): number {
  // 第二層較密的雜訊把太長的紅樹林切成幾段
  const big = smoothstep(0.4, 0.55, valueNoise2(x * 0.0024 * BIOME_K, 6.1, 850))
  const cut = smoothstep(-0.25, 0.05, valueNoise2(x * 0.008 * BIOME_K, 6.3, 853))
  // 紅樹林只長在熱帶
  const warm = smoothstep(TROPICAL_TEMP - 2, TROPICAL_TEMP + 2, surfaceTemp(x))
  return big * cut * smoothstep(350, 550, Math.abs(x)) * warm
}

const TRENCH_CELL = 2600

/** 海溝：每格最多一條。近處深 250～400 m；遠處的海溝深達數千公尺，一路通到超深淵。 */
function trench(x: number, far: number): number {
  const c = Math.floor(x / TRENCH_CELL)
  if (hash2(c, 0, 701) > 0.45) return 0
  const center = (c + 0.25 + hash2(c, 0, 702) * 0.5) * TRENCH_CELL
  const depth = (250 + hash2(c, 0, 703) * 150) * (1 + far * 9)
  const width = 220 + far * 700
  // 海溝兩端在格子內收平，避免隔壁沒有海溝時出現數百公尺斷面。
  const room = x < center ? center - c * TRENCH_CELL : (c + 1) * TRENCH_CELL - center
  const d = (x - center) / Math.min(room, width)
  // 谷底沉積帶與不對稱的兩側坡面
  return (1 - smoothstep(0.045, d < 0 ? 0.92 : 1, Math.abs(d))) * depth
}

/** 某個 x 的地形剖面：外側海床，以及（若有洞窟）洞窟的地板與天花板。 */
export interface Column {
  seabed: number
  cave: boolean
  /** 洞窟頂（岩層底面），只有 cave 時有意義。 */
  ceil: number
  /** 洞窟地板。 */
  floor: number
  /** 洞道在這裡被一座岩島分成上下兩條（isleBottom..isleTop 是岩島）。 */
  isle: boolean
  isleTop: number
  isleBottom: number
  /** 水面：氣室裡洞頂困住一團空氣，魚只能游到這裡；沒有氣室就等於 ceil。 */
  air: number
}

/** 一個空的 Column，給要自己保留一份的地方用。 */
export function newColumn(): Column {
  return {
    seabed: 0,
    cave: false,
    ceil: 0,
    floor: 0,
    isle: false,
    isleTop: 0,
    isleBottom: 0,
    air: 0,
  }
}

export const CAVE_CELL = 1200

/**
 * 洞窟的種類，每一種的地形和樣子都不同：
 * - limestone 石灰岩溶洞：寬窄交替、有窄縫、豎井和好幾間洞室，掛滿鐘乳石；
 * - lava 熔岩管：又圓又平滑的長管子，幾乎不彎；
 * - ice 冰洞：冰海裡的洞，藍白色的冰壁；
 * - sea 海蝕洞：淺海邊的短洞，洞口大、不深；
 * - glow 發光洞：深處的洞，牆上長滿會發光的藻類和菌類。
 */
export type CaveTheme = 'limestone' | 'lava' | 'ice' | 'sea' | 'glow'

/** 洞室的種類：晶洞、一般的大洞室，或大到像一片地底海的巨大空間。 */
type ChamberKind = 'crystal' | 'cavern' | 'undersea'

interface CaveDef {
  x0: number
  x1: number
  theme: CaveTheme
  /** 洞頂岩層的基本厚度。 */
  roof: number
  cover: Float32Array
  /** 洞窟半高。 */
  half: number
  /** 洞壁起伏的程度（熔岩管幾乎是平滑的）。 */
  wobble: number
  seed: number
  /** 兩端入口的海床高度：隧道沿著這兩點的連線走。 */
  s0: number
  s1: number
  /** 中段往下潛的深度，以及上下彎曲的次數。 */
  dive: number
  turns: number
  /** 窄縫：u 是位置（隧道長度的比例），w 是半寬（比例），gap 是最窄處的半高（公尺）。 */
  pinches: readonly { u: number; w: number; gap: number }[]
  /** 豎井：在 u 處往下掉 depth 公尺，井的半寬是 a（比例）；之後的隧道慢慢爬回來。 */
  shafts: readonly { u: number; a: number; depth: number }[]
  /** 洞室（位置與寬度以隧道長度的比例表示，h 是往下挖深多少公尺）。 */
  chambers: readonly { u: number; w: number; h: number; kind: ChamberKind }[]
  /**
   * 分岔：u 處（半寬 w，比例）洞道變高，中間長出一座厚 thick 公尺的岩島，
   * 分成上下兩條通道，過了岩島再匯合。上面那條寬，下面那條窄。
   */
  forks: readonly { u: number; w: number; thick: number; low: number }[]
  /** 氣室：u 處（半寬 w）洞頂往上拱起 h 公尺，拱頂困著一團空氣。 */
  bells: readonly { u: number; w: number; h: number }[]
  /** 背壁上往後凹進去的小洞（只是背景）：u 處、半寬 w、深 d 公尺。 */
  alcoves: readonly { u: number; w: number; d: number }[]
}

const caveCache = new Map<number, CaveDef | null>()

/**
 * 洞窟長度：多數是短洞，少數是長達上千公尺、一路往下鑽的深洞。
 * 有些洞會刻意挑一個讓出口落在深得多的海床上的長度：穿過岩層通到另一片海域。
 */
function caveLength(c: number, x0: number): number {
  const len = 220 + hash2(c, 0, 602) ** 2 * 900
  if (hash2(c, 0, 620) > 0.45) return len
  const s0 = baseSeabed(x0)
  let best = len
  let drop = 0
  for (let l = 450; l <= CAVE_CELL - 150; l += 50) {
    const d = s0 - baseSeabed(x0 + l)
    if (d > drop) {
      drop = d
      best = l
    }
  }
  return drop > 150 ? best : len
}

function caveInCell(c: number): CaveDef | null {
  if (ancientSea() || reserved(c, CAVE_CELL)) return null
  const hit = caveCache.get(c)
  if (hit !== undefined) return hit
  let def: CaveDef | null = null
  if (hash2(c, 0, 601) < 0.5) {
    const start = c * CAVE_CELL + 50 + hash2(c, 0, 603) * (CAVE_CELL * 0.35)
    const len = Math.min(caveLength(c, start), c * CAVE_CELL + CAVE_CELL - 50 - start)
    const x0 = start
    const x1 = x0 + len
    // 出生點附近和紅樹林的淺灘不放洞窟
    const shoal = Math.max(mangroveAt(x0), mangroveAt((x0 + x1) / 2), mangroveAt(x1)) > 0.05
    // 新一代的洞窟網路那一段不放舊式洞窟
    if (
      len > 150 &&
      (x1 < -SAFE_HALF * 0.5 || x0 > SAFE_HALF * 0.5) &&
      !shoal &&
      !geoOverlaps(x0 - 150, x1 + 150)
    )
      def = makeCave(c, x0, x1)
  }
  if (caveCache.size > 4000) caveCache.clear()
  caveCache.set(c, def)
  return def
}

function makeCave(c: number, x0: number, x1: number): CaveDef {
  const h = (k: number) => hash2(c, k, 630)
  const len = x1 - x0
  const s0 = baseSeabed(x0)
  const s1 = baseSeabed(x1)
  const theme: CaveTheme = isIcy(x0)
    ? 'ice'
    : len < 340 && s0 > -60 && s1 > -60 && h(0) < 0.7
      ? 'sea'
      : Math.min(s0, s1) < -250 && h(1) < 0.4
        ? 'glow'
        : h(2) < 0.2
          ? 'lava'
          : 'limestone'
  const long = len > 500
  // 洞室：長洞最多三間；很長、潛得很深的洞有機會在深處有一整片地底海
  const chambers: { u: number; w: number; h: number; kind: ChamberKind }[] = []
  if (theme !== 'sea') {
    const n = long ? 1 + Math.floor(h(3) * (theme === 'lava' ? 1 : 3)) : h(3) < 0.3 ? 1 : 0
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n + (h(10 + i) - 0.5) * (0.5 / n)
      const undersea = long && len > 700 && i === Math.floor(n / 2) && h(20) < 0.4
      chambers.push(
        undersea
          ? { u, w: Math.min(0.3, 220 / len), h: 30 + h(21) * 35, kind: 'undersea' }
          : {
              u,
              w: (25 + h(30 + i) * 40) / len,
              h: 4 + h(40 + i) * 10,
              kind: theme !== 'lava' && h(50 + i) < 0.45 ? 'crystal' : 'cavern',
            },
      )
    }
  }
  const clear = (u: number, w: number, gap: number) =>
    chambers.every((ch) => Math.abs(ch.u - u) > ch.w + w + gap)
  // 豎井和窄縫：石灰岩、冰洞、發光洞才有，熔岩管和海蝕洞是一條順順的管子
  const rough = theme === 'limestone' || theme === 'ice' || theme === 'glow'
  const pinches: { u: number; w: number; gap: number }[] = []
  const shafts: { u: number; a: number; depth: number }[] = []
  if (rough) {
    const ns = long ? Math.floor(h(5) * 2.6) : h(5) < 0.25 ? 1 : 0
    for (let i = 0; i < ns; i++) {
      const u = 0.2 + h(90 + i) * 0.4
      if (!clear(u, (5 + 6) / len, 0.04)) continue
      shafts.push({ u, a: (5 + h(100 + i) * 6) / len, depth: 30 + h(110 + i) * (long ? 90 : 40) })
    }
  }
  // 背壁上的凹洞：每隔一段就有一個
  const alcoves: { u: number; w: number; d: number }[] = []
  const na = Math.floor(len / 90)
  for (let i = 0; i < na; i++) {
    if (h(300 + i) < 0.4) continue
    alcoves.push({ u: (i + 0.5) / na, w: (6 + h(400 + i) * 8) / len, d: 1.5 + h(500 + i) * 2 })
  }
  const half = theme === 'sea' ? 6 + h(6) * 4 : theme === 'lava' ? 3.5 + h(6) * 2.5 : 4 + h(6) * 5
  const forks: { u: number; w: number; thick: number; low: number }[] = []
  const bells: { u: number; w: number; h: number }[] = []
  // 預先取樣坡度，避免每次查碰撞都重算兩側的海床。
  const cover = new Float32Array(Math.ceil(len / 12) + 2)
  let prevBed = baseSeabed(x0 - 12)
  for (let i = 0; i < cover.length; i++) {
    const bed = baseSeabed(x0 + i * 12)
    cover[i] = Math.abs(bed - prevBed) * smoothstep(12, 30, Math.abs(bed - prevBed))
    prevBed = bed
  }
  const def: CaveDef = {
    cover,
    x0,
    x1,
    theme,
    roof: theme === 'sea' ? 5 + h(7) * 6 : 7 + h(7) * 16,
    half,
    wobble: theme === 'lava' ? 0.06 : theme === 'sea' ? 0.2 : 0.35,
    seed: c,
    s0,
    s1,
    dive: theme === 'sea' ? h(8) * 8 : len > 400 ? (len - 300) * (0.12 + h(8) * 0.18) : h(8) * 20,
    turns: theme === 'lava' ? 1 : 2 + Math.floor(h(9) * 3),
    pinches,
    shafts,
    chambers,
    forks,
    bells,
    alcoves,
  }
  // 分岔：海蝕洞以外都有機會；熔岩管的岩島就是「管中管」。
  // 挑洞頂平緩的地方：很陡的地方（豎井後往回爬的那段、海溝壁）岩島會把通道擠成斜斜的窄縫
  const gentle = (u: number, w: number) => {
    let prev = caveCeil(def, x0 + (u - w) * len)
    for (let v = u - w + 8 / len; v <= u + w; v += 8 / len) {
      const y = caveCeil(def, x0 + v * len)
      if (Math.abs(y - prev) > 8 * 0.6) return false
      prev = y
    }
    return true
  }
  const free = (u: number, w: number) =>
    clear(u, w, 0.02) &&
    forks.every((f) => Math.abs(f.u - u) > f.w + w + 0.02) &&
    shafts.every((sh) => Math.abs(sh.u - u) > sh.a * 2 + (sh.depth * 0.5) / len + w + 0.03)
  if (theme !== 'sea') {
    const nf = long ? 1 + (h(120) < 0.6 ? 1 : 0) : len > 220 && h(120) < 0.75 ? 1 : 0
    for (let i = 0; forks.length < nf && i < 16; i++) {
      const w = Math.min(0.3, (30 + h(200 + i) * 30) / len)
      const u = 0.15 + w + h(210 + i) * Math.max(0, 0.7 - 2 * w)
      if (u + w > 0.88 || !free(u, w) || !gentle(u, w)) continue
      forks.push({ u, w, thick: 3 + h(220 + i) * 4, low: 2.5 + h(230 + i) * 2.5 })
    }
  }
  // 窄縫：石灰岩、冰洞、發光洞才有，避開洞室和分岔
  if (rough) {
    const np = Math.floor(h(4) * (long ? 4 : 2.5))
    for (let i = 0; i < np; i++) {
      const u = 0.15 + h(60 + i) * 0.7
      if (!clear(u, (12 + 18) / len, 0.03)) continue
      if (forks.some((f) => Math.abs(f.u - u) < f.w + 30 / len + 0.03)) continue
      pinches.push({ u, w: (12 + h(70 + i) * 18) / len, gap: 0.9 + h(80 + i) * 1.1 })
    }
  }
  // 氣室：熔岩管以外都可能有；避開其他地形，免得疊在一起
  if (theme !== 'lava') {
    const nb = long ? 1 + (h(130) < 0.6 ? 1 : 0) : h(130) < 0.7 ? 1 : 0
    for (let i = 0; bells.length < nb && i < 8; i++) {
      const w = (10 + h(240 + i) * 10) / len
      const u = 0.18 + h(250 + i) * 0.64
      const ok =
        free(u, w) &&
        pinches.every((p) => Math.abs(p.u - u) > p.w + w) &&
        shafts.every((sh) => Math.abs(sh.u - u) > sh.a * 4 + w + 0.05) &&
        bells.every((b) => Math.abs(b.u - u) > b.w + w)
      if (ok) bells.push({ u, w, h: 5 + h(260 + i) * 4 })
    }
  }
  return def
}

/** 洞窟在 x 處的洞頂高度（不含氣室）：沿著兩端入口的連線，往下潛、上下彎，豎井處往下掉。 */
function caveCeil(cave: CaveDef, x: number): number {
  const seabed = baseSeabed(x)
  const len = cave.x1 - cave.x0
  const u = (x - cave.x0) / len
  const ue = Math.min(0.2, 40 / len)
  const roofT = smoothstep(ue * 0.7, ue * 2, u) * smoothstep(1 - ue * 0.7, 1 - ue * 2, u)
  const arch = Math.sin(Math.PI * u)
  const dive =
    cave.dive * Math.pow(arch, 0.8) +
    cave.dive * 0.35 * Math.sin(u * Math.PI * cave.turns + cave.seed) * arch
  const roofBase = cave.roof + (valueNoise2(x * 0.011, cave.seed * 0.71, 612) + 1) * 7
  const shaftCeil = shaftDrop(cave, u, 1 - ue * 2)[0]
  const pathTop = lerp(cave.s0, cave.s1, u) - roofBase - dive - shaftCeil
  // 在陡壁上保留橫向岩層厚度。洞底跟著洞頂移動，洞口仍由 roofT 收回地表。
  const sample = (x - cave.x0) / 12 + 0.5
  const i = Math.floor(sample)
  const cover = lerp(cave.cover[i]!, cave.cover[i + 1]!, sample - i)
  const thick = Math.max(cave.roof * 0.5, seabed - pathTop, cover)
  return seabed - roofT * thick
}

/** 分岔在 u 處的程度：k 是洞道加高的比例（0..1），t 是岩島在這裡的厚度。 */
function forkAt(cave: CaveDef, u: number): { k: number; t: number; thick: number; low: number } {
  for (const f of cave.forks) {
    const d = Math.abs(u - f.u)
    if (d >= f.w) continue
    const core = f.w * 0.75
    // 岩島是兩頭尖的梭形（兩端坡度緩，魚會順著滑進上下兩條通道），洞道在岩島開始前就先加高好
    const t = d < core ? f.thick * (1 - (d / core) ** 2) : 0
    return { k: 1 - smoothstep(core, f.w, d), t, thick: f.thick, low: f.low }
  }
  return { k: 0, t: 0, thick: 0, low: 0 }
}

/**
 * 氣室在 u 處讓洞頂拱起多少公尺，以及困在拱頂的那團空氣的水面高度（不在氣室是 NaN）。
 * 水面一定是水平的：取氣室正中央的洞頂往上拱一半的高度，洞頂比它高的地方才有空氣。
 */
function bellAt(cave: CaveDef, u: number): [number, number] {
  for (const b of cave.bells) {
    const d = Math.abs(u - b.u) / b.w
    if (d >= 1) continue
    const xc = cave.x0 + b.u * (cave.x1 - cave.x0)
    return [b.h * Math.cos((d * Math.PI) / 2) ** 1.5, caveCeil(cave, xc) + b.h * 0.5]
  }
  return [0, NaN]
}

/** 洞室在 u 處的程度（0..1）與深度；有好幾間時取最大的一間。 */
function chamberAt(cave: CaveDef, u: number): { k: number; h: number; kind: ChamberKind | null } {
  let best = { k: 0, h: 0, kind: null as ChamberKind | null }
  for (const ch of cave.chambers) {
    // 地底海的四壁比較陡：邊緣很快就挖到最深
    const edge = ch.kind === 'undersea' ? 0.7 : 0.4
    const k = 1 - smoothstep(ch.w * edge, ch.w, Math.abs(u - ch.u))
    if (k * ch.h > best.k * best.h) best = { k, h: ch.h, kind: ch.kind }
  }
  return best
}

/** 豎井讓洞頂與洞底各往下掉多少：洞底先掉、洞頂後掉，中間就是一口直直的深井。 */
function shaftDrop(cave: CaveDef, u: number, end: number): [number, number] {
  let ceil = 0
  let floor = 0
  for (const sh of cave.shafts) {
    // 井壁不能是垂直的：畫面的岩壁每 2.5 m 取一個點，太陡會斜斜地切進水裡；
    // 井壁寬度跟著深度變寬（最陡大約 3 比 1）。洞頂比洞底晚 2a 才往下掉，井口一直開著
    const e = Math.max(3, sh.depth * 0.5) / (cave.x1 - cave.x0)
    const f0 = sh.u - sh.a
    const c0 = sh.u + sh.a
    // 掉下去以後，隧道一路慢慢爬回出口的高度
    const back = smoothstep(c0 + e, end, u)
    floor += sh.depth * (smoothstep(f0, f0 + e, u) - back)
    ceil += sh.depth * (smoothstep(c0, c0 + e, u) - back)
  }
  return [ceil, floor]
}

/** 窄縫讓洞窟在 u 處的半高最多縮到多少（公尺）；不在窄縫裡是 Infinity。 */
function pinchAt(cave: CaveDef, half: number, u: number): number {
  let out = half
  for (const p of cave.pinches) {
    const k = 1 - smoothstep(p.w * 0.3, p.w, Math.abs(u - p.u))
    out = Math.min(out, lerp(half, p.gap, k))
  }
  return out
}

/**
 * 洞窟是海床底下的一條隧道，兩端各有一個往下凹的入口：
 * 入口處先是開放的凹地，往內才慢慢長出岩頂。隧道沿著兩端入口的連線走，
 * 中段往下潛、上下彎來彎去；途中有窄縫、豎井和洞室，長的洞窟可能從淺海一路通到深海的另一頭，
 * 或在深處有一整片地底海。
 */
export function column(x: number, out: Column = sharedColumn): Column {
  const wreck = wreckAt(x)
  if (wreck) return wreckColumn(wreck, x, out)
  const seabed = seabedY(x)
  out.seabed = seabed
  out.cave = false
  out.ceil = seabed
  out.floor = seabed
  out.isle = false
  out.isleTop = out.isleBottom = seabed
  out.air = seabed
  if (ancientSea()) {
    const d = Math.abs(x - SHAFT_X)
    if (d > 20 && d < MOUTH - 22) {
      out.cave = true
      out.floor = tunnelFloor(d)
      const arch = 10 * Math.cos((d - 53) / 12) + 2 * Math.sin(d / 3)
      out.ceil = Math.min(seabed, TUNNEL_Y + 31 + arch)
      out.air = out.ceil
    }
    return out
  }
  const cave = caveInCell(Math.floor(x / CAVE_CELL))
  if (!cave || x <= cave.x0 || x >= cave.x1) return out
  const len = cave.x1 - cave.x0
  const u = (x - cave.x0) / len
  // 入口長度以公尺計，長洞短洞的入口一樣大
  const ue = Math.min(0.2, 40 / len)
  const open = smoothstep(0, ue, u) * smoothstep(1, 1 - ue, u)
  const roofT = smoothstep(ue * 0.7, ue * 2, u) * smoothstep(1 - ue * 0.7, 1 - ue * 2, u)
  const wob = valueNoise2(x * 0.018, cave.seed * 0.37, 611)
  // 寬窄交替：大尺度的起伏，再加上窄縫
  const swell = 1 + cave.wobble * (wob + 0.6 * valueNoise2(x * 0.006, cave.seed * 0.53, 614))
  const half = pinchAt(cave, cave.half * swell, u) * open
  const [shaftCeil, shaftFloor] = shaftDrop(cave, u, 1 - ue * 2)
  const ch = chamberAt(cave, u)
  const fk = forkAt(cave, u)
  out.cave = true
  const ceil = caveCeil(cave, x)
  out.floor =
    ceil -
    half * 2 -
    ch.k * ch.h * 2 -
    (shaftFloor - shaftCeil) * roofT -
    // 分岔處洞道往下加深：岩島本身，再加上底下那條窄縫
    fk.k * (fk.thick + fk.low) +
    valueNoise2(x * 0.12, cave.seed, 613) * 0.5 * open * (cave.theme === 'lava' ? 0.2 : 1) -
    caveDepth(cave.theme, wob) * roofT * (1 - fk.k)
  // 岩島：上面還是原本的隧道，下面是一條只有幾公尺高的窄縫（大魚鑽不進去），
  // 窄縫入口比較寬，像漏斗一樣慢慢收窄
  out.isle = fk.t > 0.4
  if (out.isle) {
    out.isleBottom = out.floor + fk.low + (fk.thick - fk.t) / 2
    out.isleTop = out.isleBottom + fk.t
  } else {
    out.isleTop = out.isleBottom = out.floor
  }
  // 氣室：洞頂往上拱，拱頂上半部是空氣；岩層至少留 2 公尺厚
  const [rise, water] = bellAt(cave, u)
  const lift = Math.min(rise, Math.max(0, seabed - ceil - 2)) * roofT
  out.ceil = ceil + lift
  out.air = Number.isNaN(water) ? out.ceil : Math.min(out.ceil, water)
  return out
}

/** 某個 x 的洞窟種類（不在洞窟裡是 null）。 */
export function caveThemeAt(x: number): CaveTheme | null {
  const cave = caveInCell(Math.floor(x / CAVE_CELL))
  if (!cave || x <= cave.x0 || x >= cave.x1) return null
  return cave.theme
}

/**
 * 洞窟裡離最近的洞口有多深（0..1）：洞口附近還有微光，越往裡越暗，
 * 大約 60 公尺後就完全黑了。不在洞窟裡是 0。
 */
export function caveDarkness(x: number, y?: number): number {
  if (y !== undefined && geoInCave(x, y)) return geoCaveDarkness(x, y)
  const wreck = wreckAt(x)
  if (wreck) return wreckDarkness(wreck, x)
  const cave = caveInCell(Math.floor(x / CAVE_CELL))
  if (!cave || x <= cave.x0 || x >= cave.x1) return 0
  return smoothstep(15, 70, Math.min(x - cave.x0, cave.x1 - x))
}

/** [x0, x1] 之間每個分岔（岩島）中間的 x。 */
export function caveForksIn(x0: number, x1: number): number[] {
  const out: number[] = []
  for (let c = Math.floor(x0 / CAVE_CELL); c <= Math.floor(x1 / CAVE_CELL); c++) {
    const cave = caveInCell(c)
    if (!cave) continue
    for (const f of cave.forks) {
      const x = cave.x0 + f.u * (cave.x1 - cave.x0)
      if (x >= x0 && x <= x1) out.push(x)
    }
  }
  return out
}

/** 某個 x 是不是在窄縫最窄的地方附近（造景在這裡放一根鐘乳石柱）。 */
export function cavePinchAt(x: number): boolean {
  const cave = caveInCell(Math.floor(x / CAVE_CELL))
  if (!cave || x <= cave.x0 || x >= cave.x1) return false
  const u = (x - cave.x0) / (cave.x1 - cave.x0)
  return cave.pinches.some((p) => Math.abs(u - p.u) < p.w * 0.3)
}

export type CaveBiome =
  | 'cave'
  | 'crystal'
  | 'cavern'
  | 'undersea'
  | 'lavatube'
  | 'icecave'
  | 'seacave'
  | 'glowcave'
  | 'wreckhold'

const THEME_BIOME: Readonly<Record<CaveTheme, CaveBiome>> = {
  limestone: 'cave',
  lava: 'lavatube',
  ice: 'icecave',
  sea: 'seacave',
  glow: 'glowcave',
}

/** x 所在的洞窟的兩端（不在洞窟範圍裡就是 null）。 */
/** 第 c 個洞窟格子裡的洞窟範圍（沒有洞窟是 null）。 */
export function caveOfCell(c: number): { x0: number; x1: number } | null {
  const cave = caveInCell(c)
  return cave ? { x0: cave.x0, x1: cave.x1 } : null
}

export function caveBounds(x: number): { x0: number; x1: number } | null {
  const cave = caveInCell(Math.floor(x / CAVE_CELL))
  if (!cave || x <= cave.x0 || x >= cave.x1) return null
  return { x0: cave.x0, x1: cave.x1 }
}

/** 洞窟裡的生態域：看洞窟的種類，洞室裡則是晶洞、大洞室或地底海。 */
export function caveBiomeAt(x: number, y?: number): CaveBiome {
  if (y !== undefined && geoInCave(x, y)) return geoCaveBiome(x, y)
  if (wreckAt(x)) return 'wreckhold'
  const cave = caveInCell(Math.floor(x / CAVE_CELL))
  if (!cave || x <= cave.x0 || x >= cave.x1) return 'cave'
  const ch = chamberAt(cave, (x - cave.x0) / (cave.x1 - cave.x0))
  if (ch.kind && ch.k >= 0.3) return ch.kind
  return THEME_BIOME[cave.theme]
}

const sharedColumn: Column = newColumn()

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
 * 洞窟上方的開放海域是 [海床, 0]，洞窟裡是 [洞窟地板, 洞頂（氣室裡是水面）]；以岩層中線決定屬於哪一段。
 * 有岩島的地方，洞窟裡再分成岩島下面 [地板, 岩島底] 和上面 [岩島頂, 洞頂] 兩段。
 */
export function waterSpan(x: number, y: number, out: [number, number]): [number, number] {
  rawWaterSpan(x, y, out)
  if (out[1] === 0) out[0] = moundFloor(x, out[0])
  return out
}

export function rawWaterSpan(x: number, y: number, out: [number, number]): [number, number] {
  // 新一代地形（洞窟網路與凸起的岩體）管的地方
  if (geoSpan(x, y, out)) return out
  return columnWaterSpan(x, y, out)
}

/** 只看舊式一欄一欄地形的垂直水域（新地形自己也拿它當底）。 */
export function columnWaterSpan(x: number, y: number, out: [number, number]): [number, number] {
  const c = column(x)
  if (!hasRoof(c)) {
    out[0] = c.floor
    out[1] = 0
  } else if (y < (c.ceil + c.seabed) / 2) {
    // 岩島把洞道分成上下兩條：看 y 在岩島中線的哪一邊
    const below = c.isle && y < (c.isleTop + c.isleBottom) / 2
    out[0] = c.isle && !below ? c.isleTop : c.floor
    out[1] = below ? c.isleBottom : c.air
  } else {
    out[0] = c.seabed
    out[1] = 0
  }
  return out
}

/** 在有岩頂的洞窟裡（y 在洞頂以下）。 */
export function inCave(x: number, y: number): boolean {
  const g = geoInCave(x, y)
  if (g !== null) return g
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
  | 'bluehole'
  | CaveBiome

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
  bluehole: '藍洞',
  cave: '石灰岩溶洞',
  crystal: '地底晶洞',
  cavern: '地底大洞室',
  undersea: '地底海',
  lavatube: '熔岩管',
  icecave: '冰洞',
  seacave: '海蝕洞',
  glowcave: '發光洞',
  wreckhold: '沉船艙',
}

/**
 * 這一帶海面的水溫（°C）：出生的熱帶珊瑚礁約 28 度，往外慢慢變冷，冰海只剩 1 度左右。
 * 冷暖跟冰海用同一層雜訊，越靠近冰海越冷；遠方也有幾段暖流經過的溫暖海域。
 */
export function surfaceTemp(x: number): number {
  const n = valueNoise2(x * 0.0004 * BIOME_K, 4.2, 830)
  const cold = smoothstep(500, 3500, Math.abs(x)) * smoothstep(-0.2, 0.3, n)
  return 28 - 27 * cold
}

/** 熱帶的海面至少這麼暖：珊瑚礁、紅樹林、沉船礁、馬尾藻只長在這裡。 */
export const TROPICAL_TEMP = 20

/**
 * 某個位置的水溫（°C）：海面最暖，往下慢慢降到深海的 4 度左右（極地本來就冷，一路都是冷的）；
 * 熱泉口附近的水是熱的。
 */
export function waterTemp(x: number, y: number): number {
  const sea = surfaceTemp(x)
  const depth = Math.max(0, -y)
  const deep = Math.min(sea, 4)
  let t = deep + (sea - deep) * Math.exp(-depth / 250)
  if (biomeAt(x) === 'vents') {
    const above = y - seabedY(x)
    if (above < 40) t += 30 * (1 - Math.max(0, above) / 40)
  }
  return t
}

/** 極地海域：遠方的一大片冷水區，海面漂著冰山。 */
export function isIcy(x: number): boolean {
  // 冰海離出生的熱帶珊瑚礁很遠，中間隔著大片溫帶海域
  return Math.abs(x) > 3500 && valueNoise2(x * 0.0004 * BIOME_K, 4.2, 830) > 0.3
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
  return biomeFor(x, -seabedY(x))
}

/**
 * 用沒整平的原始海床算的生態域：新一代地形（geo.ts）生成時用，
 * 才不會繞回沉船與洞窟（沉船和洞窟反過來要避開新地形）。
 */
export function bareBiomeAt(x: number): Biome {
  return biomeFor(x, -baseSeabed(x))
}

/** 沒有被沉船整平過的原始海床高度（見 bareBiomeAt）。 */
export function bareSeabedY(x: number): number {
  return baseSeabed(x)
}

function biomeFor(x: number, depth: number): Biome {
  if (ancientSea()) {
    const region = regionAt(x)
    return region === 0 ? 'sand' : region === 2 && depth < 124 ? 'sponge' : 'rocky'
  }
  if (inBlueHole(x)) return 'bluehole'
  if (isIcy(x) && depth < 900) return 'ice'
  if (depth < 150) {
    // 出生點附近是一片珊瑚礁；其他淺海生態域每片大約一兩百公尺，游一下就會換到下一區
    if (Math.abs(x) < 220) return 'reef'
    if (mangroveAt(x) > 0.5 && depth < 60) return 'mangrove'
    // 熱帶是珊瑚礁和沉船礁，溫帶的冷水裡是海藻林；岩礁、沙地、海草床哪裡都有
    const warm = surfaceTemp(x) >= TROPICAL_TEMP
    if (warm && Math.abs(x) > 400 && valueNoise2(x * 0.006 * BIOME_K, 7.3, 851) > 0.35)
      return 'wreck'
    const n =
      valueNoise2(x * 0.003 * BIOME_K, 0.5, 801) + valueNoise2(x * 0.009 * BIOME_K, 1.5, 802) * 0.35
    if (n < -0.55) return 'sand'
    if (n < -0.3) return 'meadow'
    if (warm) return n < 0.25 ? 'reef' : 'rocky'
    return n < 0.2 ? 'kelp' : 'rocky'
  }
  if (depth < 700) {
    const n = valueNoise2(x * 0.007 * BIOME_K, 2.5, 803)
    return n > 0.25 ? 'sponge' : n < -0.3 ? 'coldcoral' : 'slope'
  }
  if (depth > 3000) return 'hadal'
  const wf = whaleFallAt(x)
  if (wf !== null && Math.abs(x - wf) < 70) return 'whalefall'
  const n = valueNoise2(x * 0.006 * BIOME_K, 3.5, 804)
  return n > 0.3 ? 'vents' : n < -0.35 ? 'seep' : 'plain'
}

/**
 * 開放水域裡某個深度的生態域：深海上方兩百公尺內的表層是外洋藍水，
 * 其中幾段海面漂著馬尾藻；其他地方就看海床的生態域。
 */
export function waterBiomeAt(x: number, depth: number): Biome {
  const floor = biomeAt(x)
  if (ancientSea()) return floor
  if (floor === 'ice' || floor === 'bluehole' || depth > 200 || -seabedY(x) < 300) return floor
  // 馬尾藻只漂在溫暖的海面
  return surfaceTemp(x) >= TROPICAL_TEMP - 2 && valueNoise2(x * 0.005 * BIOME_K, 8.7, 852) > 0.2
    ? 'sargassum'
    : 'ocean'
}

/** 某個位置所在的生態域：洞窟裡就看洞窟的種類。 */
export function biomeHere(x: number, y: number): Biome {
  return inCave(x, y) ? caveBiomeAt(x, y) : waterBiomeAt(x, -y)
}

/** 洞窟背壁平均所在的 z：比它更靠鏡頭的海床就是洞窟地板。 */
export const CAVE_BACK_Z = -7
/** 洞頂岩層往後延伸到這裡，蓋住背壁的上半部。 */
export const CAVE_ROOF_BACK_Z = -12.5
/** 新一代地形的岩石剖面往後延伸到這裡（洞窟的背壁也在這裡）。 */
export const GEO_BACK_Z = -10
/** 洞頂岩層面向鏡頭的岩面平均所在的 z。 */
export const CAVE_ROOF_FRONT_Z = 1.6

/** 洞窟背壁在 x 處的 z：前後彎曲，牆才不會是一直線。 */
export function caveBackZ(x: number): number {
  // 沉船的內側船殼是平的
  if (wreckAt(x)) return WRECK_BACK_Z
  const z =
    CAVE_BACK_Z + valueNoise2(x * 0.06, 0.3, 621) * 1.6 + valueNoise2(x * 0.25, 0.7, 622) * 0.5
  // 凹洞不能凹到洞頂岩層後緣的後面，不然從洞裡看得到岩層外面
  return Math.max(z - alcoveAt(x), CAVE_ROOF_BACK_Z + 1.5)
}

/** 背壁在 x 處往後凹進去多少公尺（背壁上的小洞）。 */
export function alcoveAt(x: number): number {
  const cave = caveInCell(Math.floor(x / CAVE_CELL))
  if (!cave || x <= cave.x0 || x >= cave.x1) return 0
  const u = (x - cave.x0) / (cave.x1 - cave.x0)
  let d = 0
  for (const a of cave.alcoves) {
    const k = Math.abs(u - a.u) / a.w
    if (k < 1) d = Math.max(d, a.d * Math.cos((k * Math.PI) / 2) ** 2)
  }
  return d
}

/**
 * 背景與前景的海床（只用於畫面）。z = 0 是遊玩平面；z < 0 在後方，地勢起伏、慢慢隆起；
 * z > 0 在鏡頭這側，往下斜以免擋住魚。洞窟處，背壁以前是洞窟地板，背壁後方是外側海床。
 */
export function backdropFloorY(x: number, z: number): number {
  // 船體獨立建模，甲板不能把船後方的沙地一起拉高。
  const ship = wreckAt(x)
  if (ship) {
    // 沙面沉到龍骨下方，避免與木船底板共面閃爍。
    const inset = smoothstep(0, 3, Math.min(x - ship.x0, ship.x1 - x))
    return seabedY(x) - inset * 0.42 - Math.max(0, z) * 0.15
  }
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
  // 新洞窟的洞口：只有岩石剖面那一窄條（遊玩平面前後）的海床在洞口處降到洞底，
  // 露出底下的通道；前面的地面照舊，不會露出剖面又直又平的邊
  if (z > GEO_BACK_Z - 1.5 && z < CAVE_ROOF_FRONT_Z + 1.4) {
    const floor = geoMouthFloor(x)
    if (floor !== null) {
      const k =
        smoothstep(GEO_BACK_Z - 1.5, GEO_BACK_Z - 0.5, z) *
        smoothstep(CAVE_ROOF_FRONT_Z + 1.4, CAVE_ROOF_FRONT_Z + 0.2, z)
      f = lerp(f, Math.min(f, floor - 0.5), k)
    }
  }
  if (z >= 0) return f - z * 0.15
  const back = -z
  // 洞窟旁的海床要接得上洞頂岩層（新洞窟則是岩石剖面），起伏從岩層後方才開始
  const calm = c.cave
    ? smoothstep(-CAVE_ROOF_BACK_Z, -CAVE_ROOF_BACK_Z + 20, back)
    : systemAt(x)
      ? smoothstep(-GEO_BACK_Z, -GEO_BACK_Z + 20, back)
      : 1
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

const WRECK_CELL = 1200
/** 沉船內側船殼（船艙背牆）的 z。 */
export const WRECK_BACK_Z = -7

/**
 * 可以游進去的沉船：貨輪是又長又高的鋼殼，底下是大貨艙，甲板上有貨艙口；
 * 古帆船是比較短的木船，兩層甲板，船尾樓裡是船長室。
 */
export type WreckKind = 'freighter' | 'galleon'

/**
 * 一艘沉船。位置以「離船尾幾公尺」(s) 表示：船尾是完整、實心收尾的一端，
 * 船頭那一端斷掉了，沒有甲板，是主要的入口。
 */
export interface WreckDef {
  x0: number
  x1: number
  kind: WreckKind
  seed: number
  /** 船頭在右邊（x1 那一端）。 */
  bowRight: boolean
  /** 兩端龍骨（船底外側）的高度：船身是直的，順著兩端的海床斜躺。 */
  k0: number
  k1: number
  /** 龍骨到主甲板頂的高度。 */
  height: number
  /** 船底、主甲板、中層甲板的厚度。 */
  hull: number
  deck: number
  tween: number
  /** 下層艙（貨艙）的高度；上層艙就是剩下的。 */
  lower: number
  /** 船尾收圓的長度。 */
  stern: number
  /** 船尾樓（貨輪的駕駛台、帆船的船尾樓）：離船尾 len 公尺內甲板抬高 rise。 */
  castle: { len: number; rise: number }
  /** 船頭斷掉的那一段長度：沒有甲板，直接看得到船艙。 */
  breach: number
  /** 艙壁：離船尾 s 公尺，上下兩層各有一扇貼著地板的門（門高幾公尺）。 */
  bulkheads: readonly { s: number; low: number; up: number }[]
  /** 甲板上的開口（貨艙口、被打穿的洞）：中心離船尾 s、半寬 w，往下一路通到貨艙。 */
  hatches: readonly { s: number; w: number }[]
  /** 中層甲板上的樓梯口：上下兩層在這裡相通。 */
  wells: readonly { s: number; w: number }[]
}

/** 船尾內壁的厚度。 */
const WRECK_WALL = 1.5
/** 艙壁的半厚。 */
const BULKHEAD_HALF = 0.6

const wreckCache = new Map<number, WreckDef | null>()

/** 沉船出現的機率：60 公尺以內的淺海沒有，越深越常見，深海平原上又少一點。 */
function wreckChance(depth: number): number {
  if (depth < 60) return 0
  if (depth < 150) return 0.5
  return depth < 700 ? 0.75 : 0.55
}

function wreckInCell(c: number): WreckDef | null {
  if (reserved(c, WRECK_CELL)) return null
  if (ancientSea()) return null
  const hit = wreckCache.get(c)
  if (hit !== undefined) return hit
  let def: WreckDef | null = null
  const roll = hash2(c, 0, 759)
  // 在格子裡試幾個位置，找一段夠平、沒有洞窟的海床
  for (let k = 0; k < 12 && !def; k++) def = tryWreck(c, k, roll)
  if (wreckCache.size > 4000) wreckCache.clear()
  wreckCache.set(c, def)
  return def
}

function tryWreck(c: number, k: number, roll: number): WreckDef | null {
  const h = (i: number) => hash2(c, k * 64 + i, 760)
  const kind: WreckKind = h(0) < 0.4 ? 'galleon' : 'freighter'
  const freighter = kind === 'freighter'
  const len = freighter ? 150 + h(1) * 70 : 65 + h(1) * 30
  const x0 = c * WRECK_CELL + 60 + h(2) * (WRECK_CELL - len - 120)
  const x1 = x0 + len
  if (x1 > -SAFE_HALF - 250 && x0 < SAFE_HALF + 250) return null
  const s0 = baseSeabed(x0)
  const s1 = baseSeabed(x1)
  const depth = -Math.max(s0, s1)
  // 木造的古帆船只在大陸坡以上
  if (!freighter && depth > 400) return null
  if (roll >= wreckChance(depth)) return null
  if (Math.abs(s1 - s0) > len * 0.3) return null
  // 船身是直的，斜躺在兩端的海床上，船底下的海床會被整平（見 seabedY）；
  // 起伏太大的地方（海溝、藍洞、山丘）整平起來太突兀，不放；深海又暗又空曠，可以放寬一點
  const bumpy = depth > 700 ? 45 : 25
  for (let x = x0 - WRECK_BED; x <= x1 + WRECK_BED; x += 5) {
    const d = baseSeabed(x) - lerp(s0, s1, clamp01((x - x0) / len))
    if (Math.abs(d) > bumpy) return null
  }
  // 不和洞窟重疊（新一代的洞窟網路也是）
  if (geoOverlaps(x0 - WRECK_BED - 60, x1 + WRECK_BED + 60)) return null
  for (let cc = Math.floor((x0 - 60) / CAVE_CELL); cc <= Math.floor((x1 + 60) / CAVE_CELL); cc++) {
    const cave = caveInCell(cc)
    if (cave && cave.x1 > x0 - 60 && cave.x0 < x1 + 60) return null
  }

  const height = freighter ? 20 + h(3) * 4 : 14 + h(3) * 2
  const hull = freighter ? 1.2 : 1
  // 甲板都要有看得出來的厚度，不是一片薄板
  const deck = freighter ? 1.2 : 0.9
  const tween = freighter ? 1.2 : 1
  const upper = freighter ? 5.5 + h(4) : 4.6 + h(4) * 0.6
  const stern = freighter ? 9 : 6
  const castle = {
    len: len * (freighter ? 0.14 + h(5) * 0.04 : 0.22 + h(5) * 0.05),
    rise: freighter ? 7 + h(6) * 2 : 4.5 + h(6),
  }
  const breach = freighter ? 12 + h(7) * 6 : 8 + h(7) * 4
  const start = stern + WRECK_WALL
  const bowEnd = len - breach

  // 艙壁：船尾樓前面一定有一道（門比較小，裡面是駕駛台或船長室），之後每隔一段一道。
  // 門要讓長到一兩公尺的魚也鑽得過去，寶箱才不會只有小魚拿得到
  const door = (i: number, lo: number, hi: number) => lo + h(i) * (hi - lo)
  const bulkheads: { s: number; low: number; up: number }[] = [
    freighter
      ? { s: castle.len, low: door(8, 3.7, 4.2), up: door(9, 3.5, 4) }
      : { s: castle.len, low: door(8, 2.65, 3), up: door(9, 2.6, 3) },
  ]
  const spacing = freighter ? 32 : 22
  const room = bowEnd - 10 - castle.len
  const n = Math.max(0, Math.min(freighter ? 3 : 1, Math.floor(room / spacing)))
  for (let i = 0; i < n; i++) {
    const s = castle.len + (room * (i + 1)) / (n + 1) + (h(10 + i) - 0.5) * 6
    bulkheads.push(
      freighter
        ? { s, low: door(20 + i, 4.3, 5), up: door(30 + i, 3.6, 4.2) }
        : { s, low: door(20 + i, 3.1, 3.6), up: door(30 + i, 2.8, 3.2) },
    )
  }
  // 從各個完整艙間選天井，保留船尾藏寶室。開口兩側都有實心甲板。
  const hatches: { s: number; w: number }[] = []
  const rooms = bulkheads.map((b, i) => {
    const width = (bulkheads[i + 1]?.s ?? bowEnd) - b.s
    return {
      s: b.s + width * (0.44 + 0.12 * h(50 + i)),
      w: Math.min(freighter ? 6 : 4, width * 0.26),
      width,
    }
  })
  const priorities = rooms.sort((a, b) => b.width - a.width)
  for (const { s, w } of priorities.slice(0, freighter ? 2 : 1)) hatches.push({ s, w })
  // 其餘艙室以中層樓梯口相連。
  const wells: { s: number; w: number }[] = []
  const edges = [start, ...bulkheads.map((b) => b.s).sort((a, b) => a - b), bowEnd]
  for (let i = 0; i + 1 < edges.length; i++) {
    const a = edges[i]!
    const b = edges[i + 1]!
    if (hatches.some((o) => o.s > a && o.s < b)) continue
    // 樓梯口寬 5 公尺，窄一點的艙房就縮小，不會擠到艙壁
    const w = Math.min(2.5, (b - a - 8) / 2)
    if (w < 1) continue
    wells.push({ s: a + 4 + w + h(70 + i) * (b - a - 8 - 2 * w), w })
  }

  const bowRight = h(11) < 0.5
  return {
    x0,
    x1,
    kind,
    seed: c,
    bowRight,
    k0: s0 - 1,
    k1: s1 - 1,
    height,
    hull,
    deck,
    tween,
    lower: height - hull - deck - tween - upper,
    stern,
    castle,
    breach,
    bulkheads,
    hatches,
    wells,
  }
}

/** x 所在的沉船（不在沉船範圍裡是 null）。 */
export function wreckAt(x: number): WreckDef | null {
  const w = wreckInCell(Math.floor(x / WRECK_CELL))
  return w && x > w.x0 && x < w.x1 ? w : null
}

/** [x0, x1] 之間的沉船。 */
export function wrecksIn(x0: number, x1: number): WreckDef[] {
  const out: WreckDef[] = []
  for (let c = Math.floor(x0 / WRECK_CELL); c <= Math.floor(x1 / WRECK_CELL); c++) {
    const w = wreckInCell(c)
    if (w && w.x1 > x0 && w.x0 < x1) out.push(w)
  }
  return out
}

/** x 在沉船上離船尾幾公尺。 */
export function wreckS(w: WreckDef, x: number): number {
  return w.bowRight ? x - w.x0 : w.x1 - x
}

/** 沉船上離船尾 s 公尺處的 x。 */
export function wreckX(w: WreckDef, s: number): number {
  return w.bowRight ? w.x0 + s : w.x1 - s
}

/**
 * 沉船所在的地形剖面：外側是船殼（甲板頂當作海床），裡面是船艙（洞窟的地板與洞頂），
 * 中層甲板就像洞窟的岩島，把船艙分成上下兩層。船頭斷口與甲板開口沒有頂，可以直接游進去。
 */
function wreckColumn(w: WreckDef, x: number, out: Column): Column {
  const len = w.x1 - w.x0
  const s = wreckS(w, x)
  const seabed = seabedY(x)
  const keel = lerp(w.k0, w.k1, (x - w.x0) / len)
  const top = keel + w.height + w.castle.rise * smoothstep(w.castle.len + 2, w.castle.len - 2, s)
  // 船尾是圓的：從龍骨一路收到甲板的高度
  const hullTop = keel + (top - keel) * Math.sin((Math.min(1, s / w.stern) * Math.PI) / 2)
  out.cave = false
  out.isle = false
  out.seabed = Math.max(seabed, hullTop)
  out.ceil = out.floor = out.air = out.isleTop = out.isleBottom = out.seabed
  if (s < w.stern + WRECK_WALL) return out
  out.cave = true
  const bowEnd = len - w.breach
  // 船頭斷口的地板，最後幾公尺接回外面的海床
  const floor = lerp(keel + w.hull, seabed, smoothstep(len - 5, len, s))
  out.floor = floor
  const open = s > bowEnd || w.hatches.some((o) => Math.abs(s - o.s) < o.w)
  if (open) {
    // 沒有甲板：往上直通外面的海
    out.seabed = out.ceil = out.air = out.isleTop = out.isleBottom = floor
    return out
  }
  let ceil = top - w.deck
  let isleBottom = floor + w.lower
  const isleTop = isleBottom + w.tween
  const isle = s < bowEnd - 1 && !w.wells.some((o) => Math.abs(s - o.s) < o.w)
  // 艙壁：上下兩層各只留一扇貼著地板的門
  for (const b of w.bulkheads) {
    if (Math.abs(s - b.s) >= BULKHEAD_HALF) continue
    if (isle) {
      isleBottom = floor + b.low
      ceil = Math.min(ceil, isleTop + b.up)
    } else ceil = Math.min(ceil, floor + b.low)
  }
  out.ceil = out.air = ceil
  out.isle = isle
  out.isleBottom = isle ? isleBottom : floor
  out.isleTop = isle ? isleTop : floor
  return out
}

/**
 * 船艙地形突然改變的位置（x）：船尾內壁、艙壁兩面、甲板開口與樓梯口的兩緣、船頭斷口。
 * 畫面的網格在這些地方多取樣，開口和牆的邊緣才會和碰撞切在同一個位置。
 */
export function wreckEdges(w: WreckDef): number[] {
  const len = w.x1 - w.x0
  const bowEnd = len - w.breach
  const s: number[] = [w.stern + WRECK_WALL, bowEnd - 1, bowEnd]
  for (const b of w.bulkheads) s.push(b.s - BULKHEAD_HALF, b.s + BULKHEAD_HALF)
  for (const o of w.hatches) s.push(o.s - o.w, o.s + o.w)
  for (const o of w.wells) s.push(o.s - o.w, o.s + o.w)
  return s.map((v) => wreckX(w, v))
}

/** 沉船兩端往外再整平多遠（公尺）。 */
const WRECK_BED = 40

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v
}

/** 海床被 x 附近的哪一艘沉船整平（含兩端外 WRECK_BED 公尺）。 */
function wreckBedNear(x: number): WreckDef | null {
  const c = Math.floor(x / WRECK_CELL)
  for (const cc of [c, c - 1, c + 1]) {
    const w = wreckInCell(cc)
    if (w && x > w.x0 - WRECK_BED && x < w.x1 + WRECK_BED) return w
  }
  return null
}

/** 船殼外側甲板頂的高度（含船尾樓，不含船尾收圓）。 */
export function wreckDeckTop(w: WreckDef, x: number): number {
  const s = wreckS(w, x)
  const keel = lerp(w.k0, w.k1, clamp01((x - w.x0) / (w.x1 - w.x0)))
  return keel + w.height + w.castle.rise * smoothstep(w.castle.len + 2, w.castle.len - 2, s)
}

/** 沉船外側龍骨的高度。 */
export function wreckKeel(w: WreckDef, x: number): number {
  return lerp(w.k0, w.k1, clamp01((x - w.x0) / (w.x1 - w.x0)))
}

/** 船艙裡離最近的開口（船頭斷口、甲板開口）越遠越暗，大約 35 公尺後就全黑了。 */
function wreckDarkness(w: WreckDef, x: number): number {
  const s = wreckS(w, x)
  let d = Math.max(0, w.x1 - w.x0 - w.breach - s)
  for (const o of w.hatches) d = Math.min(d, Math.max(0, Math.abs(s - o.s) - o.w))
  return smoothstep(6, 35, d)
}

/**
 * 沉船的寶箱：放在最裡面那間艙房（船尾樓底下的下層）的地板上，
 * 要穿過一道道窄門才拿得到。
 */
export const WRECK_CHEST_SCALE = 1.5
export function wreckChest(w: WreckDef): { x: number; y: number } {
  const x = wreckX(w, (w.stern + WRECK_WALL + w.castle.len) / 2)
  return { x, y: column(x).floor + 0.6 * WRECK_CHEST_SCALE }
}
