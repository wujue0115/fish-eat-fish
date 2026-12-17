import { reserved, faultAt } from './fault'
import { clamp, lerp, smoothstep } from './math'
import {
  bareBiomeAt,
  bareSeabedY,
  column,
  columnWaterSpan,
  getMapSeed,
  isIcy,
  wreckAt,
  terrainHash,
  terrainNoise,
  type Biome,
  type CaveBiome,
} from './terrain'

/**
 * 地質（新一代地形）：海床上凸起的岩體，以及地底的洞窟網路。
 * 碰撞、生態域與繪製都接在這上面（見 geoSpan、render/geoRock.ts）。
 *
 * 地形用一個 2D 的「岩石距離場」描述：負的是岩石，正的是水，絕對值大約是到岩壁的距離。
 * 它由三層合成：海床（高度場）∪ 凸起的岩體（礁丘、岩脊、尖塔、海丘）− 洞窟（通道與洞窟）。
 * 所以岩體可以有懸垂的岩簷，洞窟可以有岔路、迴圈、死路，洞口可以開在岩丘側面、頂上的天窗、
 * 陡坡或藍洞、海溝的壁上。全部由地圖種子決定，走多遠都能即時算出來。
 */

// ---------------------------------------------------------------- 凸起的岩體

export type OutcropKind = 'bommie' | 'ridge' | 'pinnacle' | 'knoll'

export interface Lobe {
  x: number
  y: number
  rx: number
  ry: number
  /**
   * 礁丘頂上的那一團：底下留著岩簷。其他團的下半截直直往下接到海床，兩端不會是
   * 懸空的尖角，底下也不會夾出越來越窄、魚會卡住的楔形縫。
   */
  cap?: boolean
}

export interface Outcrop {
  id: number
  kind: OutcropKind
  /** 中心 x、底部（海床）高度、頂端高度。 */
  x: number
  base: number
  top: number
  /** 半寬（底部附近）。 */
  w: number
  lobes: readonly Lobe[]
  /** 範圍（含雜訊的餘裕）。 */
  x0: number
  x1: number
  y0: number
  y1: number
}

/** 每一格最多一個岩體。 */
export const OUTCROP_CELL = 160
/** 出生點附近不放：新手一開始不會卡在岩石中間。 */
const SPAWN_CLEAR = 140
/** 岩體頂端離海面至少這麼深（露出水面就是島了，先不做）。 */
const SURFACE_CLEAR = 3
/** 尖塔的頂離海面至少這麼深（公尺）。 */
const PINNACLE_CLEAR = 10

/** 每種生態域有岩體的機率。 */
const OUTCROP_CHANCE: Partial<Record<Biome, number>> = {
  reef: 0.75,
  rocky: 0.8,
  kelp: 0.6,
  wreck: 0.3,
  meadow: 0.25,
  sand: 0.06,
  ice: 0.5,
  slope: 0.35,
  sponge: 0.4,
  coldcoral: 0.5,
  plain: 0.04,
  vents: 0.35,
  seep: 0.25,
  hadal: 0.1,
}

let cacheSeed = NaN
const outcropCache = new Map<number, Outcrop | null>()
const systemCache = new Map<number, CaveSystem | null>()

function checkSeed(): void {
  const s = getMapSeed()
  if (s === cacheSeed) return
  cacheSeed = s
  outcropCache.clear()
  systemCache.clear()
  usable.clear()
  columns.clear()
  mouthCache.clear()
}

/** 第 c 格的岩體。 */
export function outcropInCell(c: number): Outcrop | null {
  if (getMapSeed() < 0 || reserved(c, OUTCROP_CELL)) return null
  checkSeed()
  const hit = outcropCache.get(c)
  if (hit !== undefined) return hit
  const out = makeOutcrop(c)
  if (outcropCache.size > 6000) outcropCache.clear()
  outcropCache.set(c, out)
  return out
}

function outcropShape(biome: Biome, r: number, shallow: boolean): OutcropKind {
  switch (biome) {
    case 'reef':
      return r < 0.74 ? 'bommie' : 'ridge'
    case 'rocky':
      return r < 0.68 ? 'ridge' : 'pinnacle'
    case 'ice':
      return r < 0.8 ? 'ridge' : 'pinnacle'
    case 'kelp':
      return r < 0.62 ? 'ridge' : 'bommie'
    case 'sand':
    case 'meadow':
    case 'seep':
    case 'plain':
      return 'ridge'
    case 'coldcoral':
      return r < 0.82 ? 'knoll' : 'ridge'
    case 'vents':
      return r < 0.8 ? 'pinnacle' : 'knoll'
    case 'sponge':
    case 'slope':
      return r < 0.65 ? 'ridge' : 'knoll'
    default:
      return shallow ? (r < 0.6 ? 'bommie' : 'ridge') : r < 0.65 ? 'knoll' : 'pinnacle'
  }
}

function makeOutcrop(c: number): Outcrop | null {
  const h = (k: number) => terrainHash(c, k, 910)
  const x = (c + 0.25 + h(0) * 0.5) * OUTCROP_CELL
  if (Math.abs(x) < SPAWN_CLEAR) return null
  const biome = bareBiomeAt(x)
  if (h(1) > (OUTCROP_CHANCE[biome] ?? 0)) return null
  const depth = -bareSeabedY(x)
  const shallow = depth < 150
  const r = h(2)
  const kind = outcropShape(biome, r, shallow)
  let w: number
  let tall: number
  switch (kind) {
    case 'bommie':
      w = 5 + h(3) * 7
      tall = 4 + h(4) * 8
      break
    case 'ridge':
      w = 15 + h(3) * 15
      tall =
        biome === 'meadow' || biome === 'sand' || biome === 'plain'
          ? 2.6 + h(4) * 1.3
          : 3 + h(4) * 6
      break
    case 'pinnacle':
      w = 5 + h(3) * 5
      // 不要細得像根針：最高大約是寬的三倍
      tall = Math.min((shallow ? 10 : 25) + h(4) * (shallow ? 12 : 45), w * 3)
      break
    case 'knoll':
      w = 30 + h(3) * 50
      tall = 20 + h(4) * 40
      break
  }
  // 底部取兩側較低的海床，岩體才不會懸在斜坡上
  // 高度從中心的海床算起；斜坡上下坡那側另外補一塊「腳」，岩體才不會懸空或整個埋進上坡
  const base = bareSeabedY(x)
  const low = Math.min(bareSeabedY(x - w), base, bareSeabedY(x + w))
  // 尖塔的頂上要留得下大魚游過去（海面和塔尖之間不會卡住）
  const top = Math.min(base + tall, kind === 'pinnacle' ? -PINNACLE_CLEAR : -SURFACE_CLEAR)
  tall = top - base
  if (tall < 2.5) return null
  // 幾個橢圓疊成的形狀：底部埋進海床；礁丘上寬下窄（像蘑菇），底下就有岩簷
  const lobes: Lobe[] = []
  const n = kind === 'ridge' ? 5 : kind === 'knoll' ? 6 : 3 + Math.floor(h(5) * 2)
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 0.5 : i / (n - 1)
    const hk = (k: number) => h(20 + i * 7 + k)
    if (kind === 'pinnacle') {
      // 尖塔：一節一節往上縮，頂上是圓的，不是尖刺
      const ry = tall / n
      const up = i === n - 1
      lobes.push({
        x: x + (hk(0) - 0.5) * w * 0.3,
        y: base + ry * (i + 0.5),
        rx: w * lerp(1, 0.65, t) * (0.9 + hk(1) * 0.2),
        ry: ry * 0.75,
        cap: up,
      })
    } else if (kind === 'bommie') {
      // 頂上那一團最寬
      const up = i === n - 1
      lobes.push({
        x: x + (hk(0) - 0.5) * w * 0.6,
        y: up ? top - tall * 0.3 : base + tall * (0.15 + t * 0.4),
        rx: up ? w * (1.05 + hk(1) * 0.25) : w * (0.55 + hk(1) * 0.3),
        ry: up ? tall * 0.32 : tall * 0.45,
        cap: up,
      })
    } else {
      // 岩脊、海丘：沿著寬度排開，中間最高
      const along = (t - 0.5) * 2
      const k = 1 - along * along * 0.6
      lobes.push({
        x: x + along * w * 0.7,
        y: base + tall * 0.5 * k,
        rx: w * (0.35 + hk(1) * 0.2),
        ry: tall * 0.55 * k,
      })
    }
  }
  if (low < base - 1) lobes.push({ x, y: (low + base) / 2, rx: w * 0.9, ry: (base - low) / 2 + 2 })
  // 外框要包住每一團，再加上扭曲（1.4 m）、表面雜訊和平滑接合往外凸出的量；
  // 太緊的話超出的部分會被切掉，岩體就變成平頂、直邊的方塊
  let x0 = Infinity
  let x1 = -Infinity
  let y1 = top
  for (const l of lobes) {
    x0 = Math.min(x0, l.x - l.rx)
    x1 = Math.max(x1, l.x + l.rx)
    y1 = Math.max(y1, l.y + l.ry)
  }
  const pad = 6 + blendK(w, top - base) * 0.5 * Math.max(1, lobes.length - 1)
  return {
    id: c,
    kind,
    x,
    base,
    top,
    w,
    lobes,
    x0: x0 - pad,
    x1: x1 + pad,
    y0: low - 6,
    y1: y1 + pad,
  }
}

/** [x0, x1] 範圍裡的岩體。 */
export function outcropsIn(x0: number, x1: number): Outcrop[] {
  const out: Outcrop[] = []
  for (let c = Math.floor(x0 / OUTCROP_CELL) - 1; c <= Math.floor(x1 / OUTCROP_CELL) + 1; c++) {
    const o = outcropInCell(c)
    if (o && o.x1 >= x0 && o.x0 <= x1) out.push(o)
  }
  return out
}

/** 橢圓的近似距離（負的在裡面）。 */
/**
 * 岩體各團之間平滑接合的強度：看寬度，但扁的岩體（岩脊、海丘）要再受高度限制，
 * 不然幾團接在一起時每次都往外膨脹，累積起來會比外框大好幾公尺。
 */
function blendK(w: number, tall: number): number {
  return Math.max(1.5, Math.min(w * 0.25, tall * 0.6))
}

function ellipse(x: number, y: number, l: Lobe): number {
  // 中線以下（cap 以外）是直直往下的柱子：上半是圓頂，側面垂直接進海床
  const dy = y < l.y && !l.cap ? 0 : (y - l.y) / l.ry
  return (Math.hypot((x - l.x) / l.rx, dy) - 1) * Math.min(l.rx, l.ry)
}

/** 平滑的聯集：接縫是圓的。 */
function smin(a: number, b: number, k: number): number {
  const h = clamp(0.5 + (0.5 * (b - a)) / k, 0, 1)
  return b + (a - b) * h - k * h * (1 - h)
}

/** 岩體的距離（負的在岩石裡）。 */
export function outcropSdf(o: Outcrop, x: number, y: number): number {
  const wx = x + terrainNoise(x * 0.09, y * 0.09, 921) * 1.4
  const wy = y + terrainNoise(x * 0.09 + 50, y * 0.09, 922) * 1.4
  let d = Infinity
  const k = blendK(o.w, o.top - o.base)
  for (const l of o.lobes) d = d === Infinity ? ellipse(wx, wy, l) : smin(d, ellipse(wx, wy, l), k)
  return d + terrainNoise(x * 0.35, y * 0.35, 923) * 0.35
}

// ---------------------------------------------------------------- 洞窟網路

export type EntranceKind = 'side' | 'skylight' | 'wall' | 'pit'
export type RoomKind = 'room' | 'crystal' | 'cavern' | 'undersea'

export interface CaveNode {
  id: number
  /** junction：通道半路上分岔的地方（沒有洞窟，只是幾條通道交會）。 */
  kind: 'entrance' | 'room' | 'deadend' | 'junction'
  x: number
  y: number
  entrance?: EntranceKind
  /** 洞窟：rx、ry 是整間的半寬半高；形狀由幾團橢圓疊成（相對於節點中心）。 */
  room?: { kind: RoomKind; rx: number; ry: number; lobes: Lobe[] }
  /** 入口開在哪個岩體上（沒有就是 -1）。 */
  outcrop: number
}

/** 通道的一小段：膠囊（兩端半徑可以不同）。 */
export interface Seg {
  ax: number
  ay: number
  bx: number
  by: number
  r0: number
  r1: number
}

export interface CaveEdge {
  a: number
  b: number
  /** 這條通道是第幾段到第幾段（在 segs 裡）。 */
  from: number
  to: number
}

export interface CaveSystem {
  id: number
  x0: number
  x1: number
  y0: number
  y1: number
  nodes: CaveNode[]
  edges: CaveEdge[]
  segs: Seg[]
  /** 32 m 一格的加速格子：格子 → 會影響這格的段。 */
  grid: Map<number, number[]>
}

/** 每 4 km 一格，最多一個洞窟系統。 */
export const SYSTEM_CELL = 4000
const GRID = 32
/** 通道和洞窟上方至少留這麼厚的岩石。 */
const ROOF_MIN = 5

export function systemInCell(c: number): CaveSystem | null {
  if (getMapSeed() < 0) return null
  checkSeed()
  const hit = systemCache.get(c)
  if (hit !== undefined) return hit
  const sys = makeSystem(c)
  if (systemCache.size > 200) systemCache.clear()
  systemCache.set(c, sys)
  return sys
}

/** [x0, x1] 範圍裡的洞窟系統。 */
export function systemsIn(x0: number, x1: number): CaveSystem[] {
  const out: CaveSystem[] = []
  for (let c = Math.floor(x0 / SYSTEM_CELL) - 1; c <= Math.floor(x1 / SYSTEM_CELL) + 1; c++) {
    const s = systemInCell(c)
    if (s && s.x1 >= x0 && s.x0 <= x1) out.push(s)
  }
  return out
}

/** 一段範圍裡最低的海床。 */
function minSeabed(x0: number, x1: number): number {
  let m = Infinity
  for (let x = x0; x <= x1; x += 4) m = Math.min(m, bareSeabedY(x))
  return Math.min(m, bareSeabedY(x1))
}

/** 找一處陡坡（藍洞壁、海溝壁、大陸坡）：回傳坡上的點與往岩石裡的方向。 */
function findWall(
  x0: number,
  x1: number,
  pick: number,
): { x: number; y: number; into: number } | null {
  const found: { x: number; y: number; into: number }[] = []
  for (let x = x0; x <= x1; x += 6) {
    const a = bareSeabedY(x - 3)
    const b = bareSeabedY(x + 3)
    const slope = (b - a) / 6
    // 坡度大於 1（45°）、深度至少 25 m 才算壁
    if (Math.abs(slope) < 1 || bareSeabedY(x) > -25) continue
    if (found.length && x - found[found.length - 1]!.x < 60) continue
    found.push({ x, y: bareSeabedY(x), into: slope > 0 ? 1 : -1 })
  }
  return found.length ? found[Math.floor(pick * found.length)]! : null
}

function makeSystem(c: number): CaveSystem | null {
  const h = (k: number) => terrainHash(c, k, 940)
  if (h(0) > 0.75) return null
  const span = 700 + h(1) * 900
  const x0 = c * SYSTEM_CELL + 150 + h(2) * (SYSTEM_CELL - span - 300)
  const x1 = x0 + span
  if (Math.abs(x0 + span / 2 - faultAt(x0 + span / 2)) < span / 2 + 680) return null
  if (x1 > -600 && x0 < 600) return null
  const nodes: CaveNode[] = []
  const levelOf = new Map<number, number>()
  const add = (n: Omit<CaveNode, 'id'>): CaveNode => {
    const node = { ...n, id: nodes.length }
    nodes.push(node)
    return node
  }

  // 洞窟分好幾層往下疊：最上層離地面 20～50 m，往下每層再深 70～150 m。
  // 有些洞窟就疊在上一間的正下方，中間用豎井連起來。
  const nLevels = 2 + Math.floor(h(30) * 3)
  const levelSink: number[] = [20 + h(31) * 30]
  for (let k = 1; k < nLevels; k++) levelSink.push(levelSink[k - 1]! + 70 + h(31 + k) * 80)
  const nRooms = 4 + Math.floor(h(3) * 5)
  const deepest = 1 + Math.floor(h(36) * (nRooms - 2))
  let prev: CaveNode | null = null
  for (let i = 0; i < nRooms; i++) {
    const hk = (k: number) => h(10 + i * 9 + k)
    const stacked = prev !== null && i !== nRooms - 1 && hk(6) < 0.35
    const x = stacked
      ? prev!.x + (hk(0) < 0.5 ? -1 : 1) * (60 + hk(0) * 80)
      : lerp(x0 + span * 0.12, x1 - span * 0.12, (i + 0.2 + hk(0) * 0.6) / nRooms)
    const level =
      i === deepest
        ? nLevels - 1
        : i === 0
          ? 0
          : stacked
            ? Math.min(nLevels - 1, levelOf.get(prev!.id)! + 1)
            : Math.floor(hk(7) * nLevels)
    const big = level === nLevels - 1 && span > 1100 && hk(1) < 0.45
    const kind: RoomKind = big
      ? 'undersea'
      : hk(2) < 0.3
        ? 'crystal'
        : hk(2) < 0.6
          ? 'cavern'
          : 'room'
    const rx = big ? 220 + hk(3) * 180 : kind === 'cavern' ? 110 + hk(3) * 90 : 55 + hk(3) * 55
    // 大洞窟可以很高：像地底的大廳
    const ry = big ? 140 + hk(4) * 120 : kind === 'cavern' ? 80 + hk(4) * 80 : 45 + hk(4) * 45
    const ground = minSeabed(x - rx, x + rx)
    const sink = levelSink[level]! + hk(5) * 20
    const node = add({
      kind: 'room',
      x,
      y: ground - ROOF_MIN - ry - sink,
      room: { kind, rx, ry, lobes: roomLobes(rx, ry, (k) => hk(40 + k)) },
      outcrop: -1,
    })
    levelOf.set(node.id, level)
    prev = node
  }

  // 洞口：3～5 個，種類盡量不同；優先開在岩體側面和陡坡上
  const wantEntrances = 3 + Math.floor(h(4) * 3)
  // 洞口只開在夠大的岩體上：太小的礁丘一挖就空了
  const outcrops = outcropsIn(x0, x1).filter((o) => o.top - o.base >= 8 && o.w >= 6)
  const wall = findWall(x0, x1, h(5))
  const kinds: EntranceKind[] = []
  if (outcrops.length) kinds.push('side')
  if (wall) kinds.push('wall')
  kinds.push(outcrops.length && h(6) < 0.5 ? 'skylight' : 'pit')
  while (kinds.length < wantEntrances)
    kinds.push(h(7 + kinds.length) < 0.5 && outcrops.length ? 'side' : 'skylight')
  const used = new Set<number>()
  for (let i = 0; i < Math.min(wantEntrances, kinds.length); i++) {
    const kind = kinds[i]!
    const hk = (k: number) => h(80 + i * 5 + k)
    if (kind === 'wall' && wall) {
      add({
        kind: 'entrance',
        entrance: 'wall',
        x: wall.x - wall.into * 3,
        y: wall.y + 2,
        outcrop: -1,
      })
      continue
    }
    if ((kind === 'side' || kind === 'skylight') && outcrops.length) {
      // 天窗只開在頂部夠寬的岩體上，細尖塔一挖就空了
      const free = outcrops.filter(
        (o) => !used.has(o.id) && (kind === 'side' || o.kind !== 'pinnacle'),
      )
      const o = free.length ? free[Math.floor(hk(0) * free.length)]! : null
      if (o) {
        used.add(o.id)
        if (kind === 'side') {
          const side = hk(1) < 0.5 ? -1 : 1
          const y = o.base + (o.top - o.base) * (0.2 + hk(2) * 0.2) + 2
          add({
            kind: 'entrance',
            entrance: 'side',
            x: side > 0 ? o.x1 + 2 : o.x0 - 2,
            y,
            outcrop: o.id,
          })
        } else {
          add({
            kind: 'entrance',
            entrance: 'skylight',
            x: o.x + (hk(1) - 0.5) * o.w * 0.4,
            y: o.top + 3,
            outcrop: o.id,
          })
        }
        continue
      }
    }
    // 平地上的坑或天窗：避開岩體，不要把礁丘挖空
    add({
      kind: 'entrance',
      entrance: kind === 'skylight' ? 'skylight' : 'pit',
      ...bareSpot(x0 + 40, x1 - 40, hk(3)),
      outcrop: -1,
    })
  }

  // 死路：從洞窟往旁邊伸出去一小段，盡頭藏東西
  const rooms = nodes.filter((n) => n.kind === 'room')
  const nDead = 2 + Math.floor(h(8) * 4)
  for (let i = 0; i < nDead; i++) {
    const hk = (k: number) => h(120 + i * 5 + k)
    const from = rooms[Math.floor(hk(0) * rooms.length)]!
    // 一半是往旁邊的支洞，一半是往下掉的深井
    const well = hk(4) < 0.5
    const dx = (hk(1) < 0.5 ? -1 : 1) * (well ? 40 + hk(2) * 50 : 60 + hk(2) * 80)
    const x = from.x + dx
    const ground = minSeabed(x - 10, x + 10)
    const y = Math.min(
      well ? from.y - 40 - hk(3) * 60 : from.y + (hk(3) - 0.5) * 60,
      ground - ROOF_MIN - 8,
    )
    add({ kind: 'deadend', x, y, outcrop: -1 })
  }

  // 連線：洞窟之間用最小生成樹連起來，再多一條形成迴圈；每個洞口接到最近的洞窟；死路接回它的洞窟
  const pairs: [number, number][] = []
  const inTree = new Set([rooms[0]!.id])
  while (inTree.size < rooms.length) {
    let best: [number, number] | null = null
    let bestD = Infinity
    for (const a of rooms) {
      if (!inTree.has(a.id)) continue
      for (const b of rooms) {
        if (inTree.has(b.id)) continue
        const d = Math.hypot(a.x - b.x, (a.y - b.y) * 1.2)
        if (d < bestD) {
          bestD = d
          best = [a.id, b.id]
        }
      }
    }
    pairs.push(best!)
    inTree.add(best![1])
  }
  const linked = (a: number, b: number) =>
    pairs.some(([p, q]) => (p === a && q === b) || (p === b && q === a))
  if (rooms.length >= 3 && h(9) < 0.7) {
    const a = rooms[0]!
    const b = rooms[rooms.length - 1]!
    if (!linked(a.id, b.id)) pairs.push([a.id, b.id])
  }
  // 迴圈：大部分洞窟再接一條到還沒直接相連、最近的另一間，洞裡就有好幾條路可以繞
  rooms.forEach((a, i) => {
    if (h(200 + i) > 0.6) return
    let best: CaveNode | null = null
    let bestD = 650
    for (const b of rooms) {
      if (b === a || linked(a.id, b.id)) continue
      const d = Math.hypot(a.x - b.x, (a.y - b.y) * 1.2)
      if (d < bestD) {
        bestD = d
        best = b
      }
    }
    if (best) pairs.push([a.id, best.id])
  })
  // 洞口接到最近的洞窟；有些洞口另外再接到第二近的，一進門就是岔路
  nodes.forEach((e, i) => {
    if (e.kind !== 'entrance') return
    const near = [...rooms].sort((p, q) => Math.abs(p.x - e.x) - Math.abs(q.x - e.x))
    pairs.push([e.id, near[0]!.id])
    if (near[1] && h(220 + i) < 0.45) pairs.push([e.id, near[1].id])
  })
  nodes.forEach((n, i) => {
    if (n.kind !== 'deadend') return
    let best = rooms[0]!
    for (const r of rooms)
      if (Math.hypot(r.x - n.x, r.y - n.y) < Math.hypot(best.x - n.x, best.y - n.y)) best = r
    pairs.push([best.id, i])
  })

  const sys: CaveSystem = {
    id: c,
    x0,
    x1,
    y0: 0,
    y1: 0,
    nodes,
    edges: [],
    segs: [],
    grid: new Map(),
  }
  pairs.forEach(([a, b], k) => tunnel(sys, nodes[a]!, nodes[b]!, c * 100 + k))
  forks(sys, h, rooms, add)
  index(sys)
  return sys
}

/** 平地上（避開岩體）的一個點：t 是在 [x0, x1] 裡的位置，被岩體擋到就往旁邊挪。 */
function bareSpot(x0: number, x1: number, t: number): { x: number; y: number } {
  let x = lerp(x0, x1, t)
  for (let tries = 1; tries <= 8 && outcropsIn(x - 15, x + 15).length; tries++)
    x = lerp(x0, x1, (t + tries * 0.137) % 1)
  return { x, y: bareSeabedY(x) + 3 }
}

/**
 * 岔路：在洞窟之間的通道半路上分出新的通道，通到別的地方：
 * 另一間洞窟（抄近路）、一條藏東西的死路，或另一個出口。
 */
function forks(
  sys: CaveSystem,
  h: (k: number) => number,
  rooms: readonly CaveNode[],
  add: (n: Omit<CaveNode, 'id'>) => CaveNode,
): void {
  // 從洞窟之間、洞口進來的通道分岔（死路那幾條太短，不分）
  const between = sys.edges.filter((e) => sys.nodes[e.b]!.kind === 'room' && e.to - e.from > 12)
  const doors = sys.nodes.filter((n) => n.kind === 'entrance')
  if (!between.length) return
  const nForks = 4 + Math.floor(h(240) * 5)
  for (let i = 0; i < nForks; i++) {
    const hk = (k: number) => h(250 + i * 7 + k)
    const edge = between[Math.floor(hk(0) * between.length)]!
    // 分岔點在通道中間那一段，要在洞窟外面（在洞窟裡分岔就不算岔路了）
    let seg: Seg | null = null
    for (let t = 0; t < 6 && !seg; t++) {
      const cand =
        sys.segs[Math.floor(lerp(edge.from, edge.to, 0.25 + ((hk(1) + t * 0.29) % 1) * 0.5))]!
      const inRoom = rooms.some(
        (r) => ((cand.bx - r.x) / r.room!.rx) ** 2 + ((cand.by - r.y) / r.room!.ry) ** 2 < 1.7,
      )
      const nearDoor = doors.some((d) => Math.hypot(cand.bx - d.x, cand.by - d.y) < 50)
      if (!inRoom && !nearDoor && cand.by < minSeabed(cand.bx - 10, cand.bx + 10) - ROOF_MIN - 12)
        seg = cand
    }
    if (!seg) continue
    const fork = add({ kind: 'junction', x: seg.bx, y: seg.by, outcrop: -1 })
    const goal = hk(2)
    let to: CaveNode | null = null
    if (goal < 0.35) {
      // 抄近路：通到不是這條通道兩端的另一間洞窟
      const others = rooms.filter((r) => r.id !== edge.a && r.id !== edge.b)
      if (others.length) {
        let best = others[0]!
        for (const r of others)
          if (Math.hypot(r.x - fork.x, r.y - fork.y) < Math.hypot(best.x - fork.x, best.y - fork.y))
            best = r
        to = best
      }
    } else if (goal < 0.7) {
      // 出口：往上通到海床的另一個坑
      const side = hk(3) < 0.5 ? -1 : 1
      const x0 = clamp(fork.x + side * 60, sys.x0 + 40, sys.x1 - 40)
      const x1 = clamp(fork.x + side * 260, sys.x0 + 40, sys.x1 - 40)
      to = add({
        kind: 'entrance',
        entrance: 'pit',
        ...bareSpot(Math.min(x0, x1), Math.max(x0, x1), hk(4)),
        outcrop: -1,
      })
    }
    if (!to) {
      // 死路：往旁邊或往下鑽一段，盡頭藏東西
      const x = fork.x + (hk(5) < 0.5 ? -1 : 1) * (70 + hk(6) * 80)
      const g = minSeabed(x - 10, x + 10)
      to = add({
        kind: 'deadend',
        x,
        y: Math.min(fork.y + (hk(3) - 0.6) * 90, g - ROOF_MIN - 8),
        outcrop: -1,
      })
    }
    tunnel(sys, fork, to, sys.id * 100 + 60 + i)
  }
}

/** 洞窟的形狀：一大團在中間，旁邊黏 1～3 團小的，整間就不會是一顆蛋。 */
function roomLobes(rx: number, ry: number, h: (k: number) => number): Lobe[] {
  const lobes: Lobe[] = [{ x: (h(0) - 0.5) * rx * 0.2, y: 0, rx: rx * 0.65, ry: ry * 0.85 }]
  const n = 1 + Math.floor(h(1) * 3)
  for (let i = 0; i < n; i++) {
    const side = i % 2 ? -1 : 1
    const lrx = rx * (0.3 + h(2 + i * 3) * 0.2)
    const lry = ry * (0.4 + h(3 + i * 3) * 0.3)
    lobes.push({
      x: side * (rx - lrx) * (0.7 + h(4 + i * 3) * 0.3),
      y: (h(5 + i * 3) - 0.5) * (ry - lry) * 1.2,
      rx: lrx,
      ry: lry,
    })
  }
  return lobes
}

/** 洞口往裡面的頭幾個轉折點：側面先水平鑽進岩體再往下，天窗直直往下，坑斜斜往下。 */
function entranceLegs(n: CaveNode): [number, number][] {
  const pts: [number, number][] = [[n.x, n.y]]
  switch (n.entrance) {
    case 'side': {
      const o = outcropInCell(n.outcrop)
      const cx = o ? o.x : n.x
      const base = o ? o.base : bareSeabedY(n.x)
      // 先水平鑽進岩體，再斜斜往下（不是直直掉下去）
      const lean = cx >= n.x ? 1 : -1
      pts.push([cx, n.y], [cx + lean * 12, base - ROOF_MIN - 8])
      break
    }
    case 'skylight': {
      const base = bareSeabedY(n.x)
      // 天窗往下也帶一點斜度，角度每個洞口不同
      const lean = (terrainHash(Math.round(n.x), 7, 951) - 0.5) * 2
      pts.push([n.x + lean * 14, base - ROOF_MIN - 10])
      break
    }
    case 'wall': {
      const into = bareSeabedY(n.x + 3) > bareSeabedY(n.x - 3) ? 1 : -1
      pts.push([n.x + into * 25, n.y - 4])
      break
    }
    default:
      pts.push([n.x + 4, bareSeabedY(n.x) - 8], [n.x + 26, bareSeabedY(n.x) - ROOF_MIN - 12])
  }
  return pts
}

/** 在兩個節點之間挖一條彎彎曲曲的通道，加進系統的 segs。 */
function tunnel(sys: CaveSystem, a: CaveNode, b: CaveNode, salt: number): void {
  const from = sys.segs.length
  const head = a.kind === 'entrance' ? entranceLegs(a) : [[a.x, a.y] as [number, number]]
  const tail = b.kind === 'entrance' ? entranceLegs(b).reverse() : [[b.x, b.y] as [number, number]]
  const radius = 4 + terrainHash(salt, 1, 950) * 5
  /** 洞口那一段的半徑：開在岩體上時不能比岩體粗，不然整塊被挖空。 */
  const doorR = (n: CaveNode) => {
    const o = n.outcrop >= 0 ? outcropInCell(n.outcrop) : null
    if (!o) return radius * 1.1
    return Math.min(radius * 1.1, Math.max(1.8, Math.min(o.top - o.base, o.w * 2) * 0.22))
  }
  let px = head[0]![0]
  let py = head[0]![1]
  let pr = a.kind === 'entrance' ? doorR(a) : radius
  const push = (x: number, y: number, r: number) => {
    sys.segs.push({ ax: px, ay: py, bx: x, by: y, r0: pr, r1: r })
    px = x
    py = y
    pr = r
  }
  // 洞口那幾段：直的
  for (let i = 1; i < head.length; i++) {
    const [x, y] = head[i]!
    const n = Math.max(1, Math.ceil(Math.hypot(x - px, y - py) / 6))
    const sx = px
    const sy = py
    for (let j = 1; j <= n; j++) push(lerp(sx, x, j / n), lerp(sy, y, j / n), doorR(a))
  }
  // 中間那段：像真實的洞穴一樣一邊走一邊轉彎，而不是直線。
  const [ex, ey] = tail[0]!
  walk(sys, px, py, ex, ey, radius, salt, push)
  for (let i = 1; i < tail.length; i++) {
    const [x, y] = tail[i]!
    const m = Math.max(1, Math.ceil(Math.hypot(x - px, y - py) / 6))
    const qx = px
    const qy = py
    for (let j = 1; j <= m; j++)
      push(lerp(qx, x, j / m), lerp(qy, y, j / m), b.kind === 'entrance' ? doorR(b) : radius * 1.1)
  }
  sys.edges.push({ a: a.id, b: b.id, from, to: sys.segs.length })
}

/** 通道最陡的斜率（方向向量的垂直分量）：sin 55°。 */
const MAX_SLOPE = 0.82

/**
 * 從 (sx, sy) 走到 (ex, ey)，一步 6 m，每一步都轉一點方向。參考真實洞穴的三種形態，沿路交替出現：
 * - 蜿蜒的管道（潛水面下溶蝕出來的）：方向在目標方向左右大幅擺動，像河道的曲流
 * - 順層通道：沿著岩層走，幾乎水平、只帶一點傾斜，常常先往旁邊繞一大段
 * - 節理豎井：沿著裂隙陡陡地往下（或往上），但不會完全垂直，而且一段一段錯開
 * 每一步能轉的角度有限，所以轉彎是圓滑的；越接近終點越會往終點收。
 */
function walk(
  sys: CaveSystem,
  sx: number,
  sy: number,
  ex: number,
  ey: number,
  radius: number,
  salt: number,
  push: (x: number, y: number, r: number) => void,
): void {
  const STEP = 6
  const n = (t: number, k: number) => terrainNoise(t, salt * 0.37 + k * 13.1, 955 + k)
  let x = sx
  let y = sy
  let hx = ex - sx
  let hy = ey - sy
  const len0 = Math.hypot(hx, hy) || 1
  hx /= len0
  hy /= len0
  const maxSteps = Math.ceil((len0 / STEP) * 1.6) + 12
  let s = 0
  for (let k = 0; k < maxSteps; k++) {
    const dx = ex - x
    const dy = ey - y
    const d = Math.hypot(dx, dy)
    if (d < STEP * 1.5) break
    const tx = dx / d
    const ty = dy / d
    // 這一段是哪一種形態：由沿路的雜訊決定，一段可以延續幾十到幾百米
    const mode = n(s * 0.006, 0)
    const steep = Math.abs(dy) > 30 && mode > 0.35
    const bedding = !steep && mode < -0.15
    let wx: number
    let wy: number
    if (steep) {
      // 節理：斜斜的（大約 35～65°，每段不同），往目標的高度走
      const lean = 0.75 + Math.abs(n(s * 0.02, 1)) * 1.1
      wx = (Math.sign(dx) || 1) * lean + n(s * 0.05, 2) * 0.3
      wy = Math.sign(dy)
    } else if (bedding) {
      // 順層：幾乎水平，岩層的傾角慢慢變；水平方向有時候先往反方向繞
      const away = n(s * 0.004, 3) > 0.45 ? -1 : 1
      wx = (Math.sign(dx) || 1) * away
      wy = n(s * 0.01, 4) * 0.3 + Math.sign(dy) * 0.08
    } else {
      // 曲流：朝目標，但左右擺動最多將近 80°
      const a = (n(s * 0.012, 5) + n(s * 0.035, 6) * 0.5) * 1.5
      const c = Math.cos(a)
      const sn = Math.sin(a)
      wx = tx * c - ty * sn
      wy = tx * sn + ty * c
    }
    // 越接近終點、或已經走太久，越往終點收
    const pull = Math.max(0.12, smoothstep(140, 25, d), smoothstep(maxSteps * 0.5, maxSteps, k))
    wx = lerp(wx, tx, pull)
    wy = lerp(wy, ty, pull)
    let wl = Math.hypot(wx, wy) || 1
    wx /= wl
    wy /= wl
    // 坡度有上限（約 55°）：要往下（上）很深就左右來回折返，不會變成一根垂直的井；
    // 偏離終點太遠就往回折。快到終點才放開。
    if (Math.abs(wy) > MAX_SLOPE && d > 40) {
      const off = ex - x
      const side = Math.abs(off) > 25 ? Math.sign(off) : Math.sign(hx) || 1
      wy = Math.sign(wy) * MAX_SLOPE
      wx = side * Math.sqrt(1 - MAX_SLOPE * MAX_SLOPE)
      wl = 1
    }
    // 每一步最多轉 20° 左右：轉彎是圓的
    const turn = clamp(Math.atan2(hx * wy - hy * wx, hx * wx + hy * wy), -0.35, 0.35)
    const c = Math.cos(turn)
    const sn = Math.sin(turn)
    const nhx = hx * c - hy * sn
    const nhy = hx * sn + hy * c
    hx = nhx
    hy = nhy
    s += STEP
    const vertical = Math.abs(hy)
    const pinch = smoothstep(0.55, 0.8, n(s * 0.03, 7))
    const r = radius * lerp(1, 1.3, vertical) * (1 + n(s * 0.05, 8) * 0.3) * lerp(1, 0.45, pinch)
    const nx = clamp(x + hx * STEP, sys.x0 - 400, sys.x1 + 400)
    let ny = y + hy * STEP
    // 不能穿出地面：碰到岩頂就往下轉
    const lim = bareSeabedY(nx) - ROOF_MIN - r
    if (ny > lim) {
      ny = lim
      if (hy > -0.3) hy = -0.3
    }
    x = nx
    y = ny
    push(x, y, r)
  }
  push(ex, ey, radius)
}

/** 建加速格子與範圍。 */
function index(sys: CaveSystem): void {
  let y0 = Infinity
  let y1 = -Infinity
  let x0 = Infinity
  let x1 = -Infinity
  const touch = (gx0: number, gx1: number, gy0: number, gy1: number, i: number) => {
    for (let gx = gx0; gx <= gx1; gx++)
      for (let gy = gy0; gy <= gy1; gy++) {
        const key = gx * 100003 + gy
        let l = sys.grid.get(key)
        if (!l) sys.grid.set(key, (l = []))
        l.push(i)
      }
  }
  sys.segs.forEach((s, i) => {
    const pad = Math.max(s.r0, s.r1) + 8
    const a = Math.min(s.ax, s.bx) - pad
    const b = Math.max(s.ax, s.bx) + pad
    const c = Math.min(s.ay, s.by) - pad
    const d = Math.max(s.ay, s.by) + pad
    x0 = Math.min(x0, a)
    x1 = Math.max(x1, b)
    y0 = Math.min(y0, c)
    y1 = Math.max(y1, d)
    touch(Math.floor(a / GRID), Math.floor(b / GRID), Math.floor(c / GRID), Math.floor(d / GRID), i)
  })
  // 洞窟用負的編號登記：-(節點編號 + 1)
  sys.nodes.forEach((n) => {
    if (!n.room) return
    const pad = 8
    const a = n.x - n.room.rx - pad
    const b = n.x + n.room.rx + pad
    const c = n.y - n.room.ry - pad
    const d = n.y + n.room.ry + pad
    x0 = Math.min(x0, a)
    x1 = Math.max(x1, b)
    y0 = Math.min(y0, c)
    y1 = Math.max(y1, d)
    touch(
      Math.floor(a / GRID),
      Math.floor(b / GRID),
      Math.floor(c / GRID),
      Math.floor(d / GRID),
      -(n.id + 1),
    )
  })
  sys.x0 = x0
  sys.x1 = x1
  sys.y0 = y0
  sys.y1 = y1
}

/** 洞窟的距離（負的在洞裡）；離所有通道都很遠時回傳一個大的正值。 */
function systemSdf(sys: CaveSystem, x: number, y: number): number {
  if (x < sys.x0 || x > sys.x1 || y < sys.y0 || y > sys.y1) return 50
  // 洞壁的扭曲
  const wx = x + terrainNoise(x * 0.06, y * 0.06, 961) * 1.6
  const wy = y + terrainNoise(x * 0.06 + 70, y * 0.06, 962) * 1.6
  const l = sys.grid.get(Math.floor(wx / GRID) * 100003 + Math.floor(wy / GRID))
  if (!l) return 50
  let d = 50
  for (const i of l) {
    let e: number
    if (i < 0) {
      const n = sys.nodes[-i - 1]!
      // 洞窟：每一團底部平一點（地板）、頂上拱起
      e = Infinity
      for (const l of n.room!.lobes) {
        const ly = n.y + l.y
        const ry = wy < ly ? l.ry * 0.7 : l.ry
        const le = ellipse(wx, wy, { x: n.x + l.x, y: ly, rx: l.rx, ry })
        e = e === Infinity ? le : smin(e, le, Math.min(l.rx, l.ry) * 0.5)
      }
    } else {
      const s = sys.segs[i]!
      const dx = s.bx - s.ax
      const dy = s.by - s.ay
      const t = clamp(((wx - s.ax) * dx + (wy - s.ay) * dy) / (dx * dx + dy * dy || 1), 0, 1)
      e = Math.hypot(wx - s.ax - dx * t, wy - s.ay - dy * t) - lerp(s.r0, s.r1, t)
    }
    d = smin(d, e, 3)
  }
  return d + terrainNoise(x * 0.25, y * 0.25, 963) * 0.5
}

// ---------------------------------------------------------------- 合成

/**
 * 岩石距離場：負的是岩石、正的是水（海面以上不管）。
 * 海床 ∪ 岩體，再挖掉洞窟。
 */
export function rockSdf(x: number, y: number): number {
  return rockField(x, y).rock
}

/** rockField 的結果：rock 是挖掉洞窟以後的岩石，base 是還沒挖洞窟的海床 ∪ 岩體。 */
export interface RockField {
  rock: number
  base: number
}
const field: RockField = { rock: 0, base: 0 }

/**
 * 岩石距離場的兩層（見 RockField）。lower 把海床往下壓一點：畫岩石剖面時用，
 * 剖面的上緣才會藏在海床的網格底下，不會在地面上冒出一道稜線。
 */
export function rockField(x: number, y: number, lower = 0): RockField {
  let d = y - bareSeabedY(x) + lower
  for (const o of outcropsNear(x)) {
    if (x < o.x0 || x > o.x1 || y < o.y0 || y > o.y1) continue
    d = smin(d, outcropSdf(o, x, y), 1.5)
  }
  field.base = d
  for (const s of systemsNear(x)) {
    const cave = systemSdf(s, x, y)
    if (cave < 10) d = Math.max(d, -cave)
  }
  field.rock = d
  return field
}

/** 執行時用得到的岩體（壓在沉船或舊式洞窟上的不算）。 */
export function geoOutcropsIn(x0: number, x1: number): Outcrop[] {
  return outcropsIn(x0, x1).filter(outcropUsable)
}

/**
 * 洞口：x 正下方的地面底下就是水（洞口、天窗、豎井）時，回傳那段水的底（洞底的高度），
 * 不是洞口回傳 null。海床的網格在洞口處降到洞底，才看得到洞口，
 * 又不會停在洞裡半空中變成一片懸空的平台。
 */
const mouthCache = new Map<number, number | null>()
const mouthSpan: [number, number] = [0, 0]
export function geoMouthFloor(x: number): number | null {
  if (!systemAt(x)) return null
  const key = Math.round(x * 4)
  const hit = mouthCache.get(key)
  if (hit !== undefined) return hit
  const y = bareSeabedY(x) - 1.5
  let floor: number | null = null
  if (rockSdf(x, y) > 0) {
    pickSpan(Math.floor(x / COL_W), y, mouthSpan)
    floor = mouthSpan[0]
  }
  if (mouthCache.size > 20000) mouthCache.clear()
  mouthCache.set(key, floor)
  return floor
}

/**
 * 執行時用得到的岩體：壓在沉船（和它整平的海床）或舊式洞窟上的不算，
 * 那些地方還是照舊的地形。生成時不能查（沉船和洞窟反過來要避開新地形），所以第一次用到才算。
 */
const usable = new Map<number, boolean>()
function outcropUsable(o: Outcrop): boolean {
  let ok = usable.get(o.id)
  if (ok === undefined) {
    ok = true
    for (let x = o.x0 - 10; x <= o.x1 + 10 && ok; x += 4)
      if (wreckAt(x) || column(x).cave) ok = false
    if (usable.size > 6000) usable.clear()
    usable.set(o.id, ok)
  }
  return ok
}

const nearOut: Outcrop[] = []
function outcropsNear(x: number): Outcrop[] {
  nearOut.length = 0
  const c = Math.floor(x / OUTCROP_CELL)
  for (let k = c - 1; k <= c + 1; k++) {
    const o = outcropInCell(k)
    if (o && outcropUsable(o)) nearOut.push(o)
  }
  return nearOut
}

const nearSys: CaveSystem[] = []
function systemsNear(x: number): CaveSystem[] {
  nearSys.length = 0
  const c = Math.floor(x / SYSTEM_CELL)
  for (let k = c - 1; k <= c + 1; k++) {
    const s = systemInCell(k)
    if (s && x >= s.x0 && x <= s.x1) nearSys.push(s)
  }
  return nearSys
}

/**
 * 這個長方形裡可能有洞窟（通道或洞窟）嗎：看洞窟系統的加速格子，
 * 格子在建立時已經往外多留了通道半徑加 8 m，再多留一點給洞壁的扭曲。
 * 回傳 false 就保證長方形裡沒有被洞窟挖掉的地方。
 */
export function cavesTouch(x0: number, y0: number, x1: number, y1: number): boolean {
  const m = 3
  for (const sys of systemsIn(x0 - m, x1 + m)) {
    if (y1 + m < sys.y0 || y0 - m > sys.y1) continue
    for (let gx = Math.floor((x0 - m) / GRID); gx <= Math.floor((x1 + m) / GRID); gx++)
      for (let gy = Math.floor((y0 - m) / GRID); gy <= Math.floor((y1 + m) / GRID); gy++)
        if (sys.grid.get(gx * 100003 + gy)?.length) return true
  }
  return false
}

/** 某點在不在新洞窟網路裡（洞窟距離為負，而且在地下）。 */
export function inGeoCave(x: number, y: number): boolean {
  for (const s of systemsNear(x)) if (systemSdf(s, x, y) < 0) return true
  return false
}

// ---------------------------------------------------------------- 給遊戲用的查詢

/** x 所在的洞窟系統（不在任何系統的範圍裡是 null）。 */
export function systemAt(x: number): CaveSystem | null {
  checkSeed()
  const c = Math.floor(x / SYSTEM_CELL)
  for (let k = c - 1; k <= c + 1; k++) {
    const sys = systemInCell(k)
    if (sys && x >= sys.x0 && x <= sys.x1) return sys
  }
  return null
}

/** [x0, x1] 有沒有碰到洞窟系統：舊式洞窟和沉船都要避開。 */
export function geoOverlaps(x0: number, x1: number): boolean {
  return systemsIn(x0, x1).length > 0
}

/** 只看岩體的距離（負的是岩體裡面）。 */
function outcropField(outs: readonly Outcrop[], x: number, y: number): number {
  let d = Infinity
  for (const o of outs) {
    if (y < o.y0 - 2 || y > o.y1 + 2) continue
    d = Math.min(d, outcropSdf(o, x, y))
  }
  return d
}

/** 沿著垂直方向從水裡往 dir 走，找到岩石的邊界；limit 是最遠走到哪裡。 */
function march(f: (y: number) => number, y: number, dir: 1 | -1, limit: number): number {
  let prev = y
  let t = y
  let d = f(t)
  // 走到真的進了岩石才停（再二分貼齊）：擦過岩石邊、距離很小但還是水的地方不能當成邊界，
  // 不然水裡會多出一道看不見的牆
  for (let i = 0; i < 6000 && d > 0; i++) {
    const next = t + dir * clamp(d * 0.7, 0.25, 40)
    if (dir > 0 ? next >= limit : next <= limit) return limit
    prev = t
    t = next
    d = f(t)
  }
  if (d > 0) return t
  // 最後一步穿進了岩石：在上一步（水）和這一步（岩石）之間二分貼齊邊界。
  // 最後一步可能跨很遠，二分到誤差 1 cm 為止：從哪裡開始找都會落在同一個邊界上
  let water = prev
  let rock = t
  for (let i = 0; i < 24 && Math.abs(rock - water) > 0.01; i++) {
    const mid = (water + rock) / 2
    if (f(mid) > 0) water = mid
    else rock = mid
  }
  return water
}

/**
 * 在岩石裡：往上、往下找最近的水。往下不低於 floor：岩體底下是海床，
 * 距離場只看岩體時會把海床底下當成水，從那裡往上找邊界會一步跨過整塊岩體。
 */
function escape(f: (y: number) => number, y: number, floor = -Infinity): number {
  let up = y
  let down = y
  for (let i = 0; i < 300; i++) {
    const du = f(up)
    if (du > 0) return up
    if (down > floor) {
      const dd = f(down)
      if (dd > 0) return down
      down -= clamp(-dd * 0.7, 0.1, 4)
    }
    up += clamp(-du * 0.7, 0.1, 4)
  }
  return up
}

/** 洞窟系統裡的水域一欄一欄記起來：欄寬（公尺）。 */
const COL_W = 0.5
/** 每一欄已經找到的水域區間：[下緣, 上緣, 下緣, 上緣, ...]（上緣是 0 表示通到海面）。 */
const columns = new Map<number, number[]>()
const colField = { x: 0 }
const fieldAt = (y: number) => rockSdf(colField.x, y)

/**
 * 在第 i 欄裡找包含 y 的水域區間（y 在岩石裡就找最近的水），存進 hit：[下緣, 上緣]。
 * 先看這一欄已經找過的區間；沒有才從 y 沿距離場往上、往下走到岩石，記起來下次直接用。
 * 魚通常一直待在同一段水裡，大部分查詢都不用再算距離場。
 */
function pickSpan(i: number, y: number, hit: [number, number]): void {
  let col = columns.get(i)
  if (!col) {
    col = []
    if (columns.size > 60000) columns.clear()
    columns.set(i, col)
  }
  for (let k = 0; k + 1 < col.length; k += 2) {
    if (y >= col[k]! - 0.01 && y <= col[k + 1]! + 0.01) {
      hit[0] = col[k]!
      hit[1] = col[k + 1]!
      return
    }
  }
  colField.x = i * COL_W
  const y0 = Math.min(y, -0.01)
  const t = fieldAt(y0) > 0 ? y0 : escape(fieldAt, y0)
  hit[0] = march(fieldAt, t, -1, -15000)
  hit[1] = march(fieldAt, t, 1, 0)
  // 在岩石裡找到的水可能是已經記過的那段
  for (let k = 0; k + 1 < col.length; k += 2)
    if (Math.abs(col[k]! - hit[0]) < 0.05 && Math.abs(col[k + 1]! - hit[1]) < 0.05) return
  if (col.length < 40) col.push(hit[0], hit[1])
}

const spanA: [number, number] = [0, 0]
const spanB: [number, number] = [0, 0]

/**
 * 新地形的垂直水域：在洞窟系統的範圍裡完全看距離場；只有岩體的地方先看舊的地形，再用岩體切掉。
 * 回傳 false 表示這裡新地形不管（照舊的地形）。out 的意思和 waterSpan 一樣：[下緣, 上緣]，
 * 上緣是 0 表示一路通到海面。
 */
export function geoSpan(x: number, y: number, out: [number, number]): boolean {
  if (systemAt(x)) {
    // 左右兩欄各找包含 y 的那段水，是同一段水（上下有重疊）就內插，斜坡上才準；
    // 不是同一段（中間隔著薄岩壁）就用近的那欄
    checkSeed()
    const i = Math.floor(x / COL_W)
    const w = x / COL_W - i
    pickSpan(i, y, spanA)
    pickSpan(i + 1, y, spanB)
    const same = spanA[0] < spanB[1] && spanB[0] < spanA[1]
    if (same && Math.abs(spanA[0] - spanB[0]) <= 1.5 && Math.abs(spanA[1] - spanB[1]) <= 1.5) {
      out[0] = lerp(spanA[0], spanB[0], w)
      out[1] = lerp(spanA[1], spanB[1], w)
      return true
    }
    // 兩欄差很多（一欄擦過一小片岩石、或兩段不同的水），或根本不是同一段水（陡壁、
    // 薄岩壁旁）：內插會在水裡多出假的邊界，拿近的那欄又會差好幾十公分，而且看是從
    // 哪個高度查的。直接在這個 x 上算
    colField.x = x
    const t = fieldAt(y) > 0 ? Math.min(y, -0.01) : escape(fieldAt, Math.min(y, -0.01))
    out[0] = march(fieldAt, t, -1, -15000)
    out[1] = march(fieldAt, t, 1, 0)
    return true
  }
  const outs = outcropsNear(x).filter((o) => x >= o.x0 && x <= o.x1)
  if (!outs.length) return false
  columnWaterSpan(x, y, out)
  const top = Math.max(...outs.map((o) => o.y1))
  // 舊地形的洞窟裡（岩體底下）照舊
  if (out[1] < 0 && out[1] < top - 30) return true
  const f = (t: number) => outcropField(outs, x, t)
  let t = clamp(y, out[0], out[1])
  if (f(t) <= 0) t = Math.min(escape(f, t, out[0]), out[1])
  const lo = march(f, t, -1, out[0])
  const hi = march(f, t, 1, out[1])
  out[0] = lo
  out[1] = hi
  return true
}

/** 新洞窟網路裡、地面以下的地方（不在系統範圍是 null：照舊的地形判斷）。 */
export function geoInCave(x: number, y: number): boolean | null {
  const sys = systemAt(x)
  if (!sys) return null
  return y < bareSeabedY(x) - 1 && systemSdf(sys, x, y) < 0.5
}

/** 新洞窟裡有多暗（0..1）：離最近的洞口 15 m 開始變暗，70 m 外就全黑。 */
export function geoCaveDarkness(x: number, y: number): number {
  const sys = systemAt(x)
  if (!sys) return 0
  let best = Infinity
  for (const n of sys.nodes)
    if (n.kind === 'entrance') best = Math.min(best, Math.hypot(n.x - x, n.y - y))
  return smoothstep(15, 70, best)
}

/** 新洞窟裡的生態域：在哪一間洞窟裡就是那一種；通道是一般的石灰岩洞（冰海底下是冰洞）。 */
export function geoCaveBiome(x: number, y: number): CaveBiome {
  const sys = systemAt(x)
  if (sys)
    for (const n of sys.nodes) {
      if (!n.room) continue
      if (((x - n.x) / n.room.rx) ** 2 + ((y - n.y) / n.room.ry) ** 2 > 1) continue
      return n.room.kind === 'room' ? (isIcy(x) ? 'icecave' : 'cave') : n.room.kind
    }
  return isIcy(x) ? 'icecave' : 'cave'
}
