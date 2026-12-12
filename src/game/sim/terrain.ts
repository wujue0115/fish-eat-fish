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
 * 深海平原上偶爾有海溝。
 */
export function seabedY(x: number): number {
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
  return base + hills + ripples - trench(x, far) * smoothstep(0.55, 0.85, t) - blueHoleHere(x)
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
  return (1 - smoothstep(h.floor, h.r, Math.abs(x - h.x))) * h.depth
}

/** x 是不是在藍洞裡。 */
export function inBlueHole(x: number): boolean {
  return blueHoleHere(x) > 20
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

const CAVE_CELL = 1200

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
  const s0 = seabedY(x0)
  let best = len
  let drop = 0
  for (let l = 450; l <= CAVE_CELL - 150; l += 50) {
    const d = s0 - seabedY(x0 + l)
    if (d > drop) {
      drop = d
      best = l
    }
  }
  return drop > 150 ? best : len
}

function caveInCell(c: number): CaveDef | null {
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
    if (len > 150 && (x1 < -SAFE_HALF * 0.5 || x0 > SAFE_HALF * 0.5) && !shoal)
      def = makeCave(c, x0, x1)
  }
  if (caveCache.size > 4000) caveCache.clear()
  caveCache.set(c, def)
  return def
}

function makeCave(c: number, x0: number, x1: number): CaveDef {
  const h = (k: number) => hash2(c, k, 630)
  const len = x1 - x0
  const s0 = seabedY(x0)
  const s1 = seabedY(x1)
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
  const def: CaveDef = {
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
  const seabed = seabedY(x)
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
  const thick = Math.max(cave.roof * 0.5, seabed - pathTop)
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
  const seabed = seabedY(x)
  out.seabed = seabed
  out.cave = false
  out.ceil = seabed
  out.floor = seabed
  out.isle = false
  out.isleTop = out.isleBottom = seabed
  out.air = seabed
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
    valueNoise2(x * 0.12, cave.seed, 613) * 0.5 * open * (cave.theme === 'lava' ? 0.2 : 1)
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
export function caveDarkness(x: number): number {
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

const THEME_BIOME: Readonly<Record<CaveTheme, CaveBiome>> = {
  limestone: 'cave',
  lava: 'lavatube',
  ice: 'icecave',
  sea: 'seacave',
  glow: 'glowcave',
}

/** x 所在的洞窟的兩端（不在洞窟範圍裡就是 null）。 */
export function caveBounds(x: number): { x0: number; x1: number } | null {
  const cave = caveInCell(Math.floor(x / CAVE_CELL))
  if (!cave || x <= cave.x0 || x >= cave.x1) return null
  return { x0: cave.x0, x1: cave.x1 }
}

/** 洞窟裡的生態域：看洞窟的種類，洞室裡則是晶洞、大洞室或地底海。 */
export function caveBiomeAt(x: number): CaveBiome {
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
  if (inBlueHole(x)) return 'bluehole'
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
  if (floor === 'ice' || floor === 'bluehole' || depth > 200 || -seabedY(x) < 300) return floor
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
