import { regionBlend, regionWidth } from './lostSea'
import { smoothstep } from './math'
import { hasTrait, type Species, SPECIES } from './species'
import { ancientSea, type Biome, SPAWN_POINT, waterBiomeAt } from './terrain'
import type { Fish } from './world'

/**
 * 一隻生物對玩家來說是什麼：
 * - eats-you：會吃魚，而且大到吃得下你（紅）
 * - poison：有毒，碰到會被螫（紫）
 * - hunter：會吃魚，但現在吃不下你（黃）
 * - prey：比你小，吃得下（雷達上標綠色）
 * - neutral：不吃魚、也吃不下
 */
export type Threat = 'eats-you' | 'poison' | 'hunter' | 'prey' | 'neutral'

/** 會吃魚的掠食者（濾食的大魚只吃浮游生物，不算）。 */
export function eatsFish(sp: Species): boolean {
  return sp.hunter && !hasTrait(sp, 'filter')
}

/** 一般身形的半身高、半身寬（體長 1 的比例，所有物種的中位數附近）。 */
const REF_HEIGHT = 0.14
const REF_WIDTH = 0.1
/** 身形最多讓獵物吞起來大到身長的幾倍（不會比身長小）。 */
const GIRTH_MIN = 1
const GIRTH_MAX = 1.15

const girthCache = new Map<Species, number>()

/**
 * 身形讓牠「吞起來」比身長大多少倍：吃不吃得下看身長，身形只讓胖的魚難吞一點點。
 * 又高又胖的魚（翻車魚、蝙蝠魚、石斑）要你再長一點才吃得下；細長的魚不會因此變好吞，
 * 永遠吃不下比你長的魚。身高比身寬重要：側扁的魚就算很薄，高度一樣卡在嘴裡。
 */
export function girth(sp: Species): number {
  let g = girthCache.get(sp)
  if (g === undefined) {
    const shape = (2 * sp.body.height + sp.body.width) / (2 * REF_HEIGHT + REF_WIDTH)
    g = Math.min(GIRTH_MAX, Math.max(GIRTH_MIN, shape ** 0.25))
    girthCache.set(sp, g)
  }
  return g
}

/** 獵物吞起來的大小：身長乘上身形的胖瘦。吃不吃得下都拿這個跟掠食者的身長比。 */
export function preySize(f: Fish): number {
  return f.size * girth(SPECIES[f.species]!)
}

/** 掠食者吞得下的獵物最大是自己身長的幾倍（大嘴一口吞的吞得下跟自己一樣大的）。 */
export function preyRatio(sp: Species): number {
  return hasTrait(sp, 'gulp') ? 1.05 : 0.8
}

/** 掠食者 f 吃得下吞起來是 size 這麼大的魚（size 用 preySize 算；和 wouldEat 的比例一致，不看保護時間）。 */
export function bigEnoughToEat(f: Fish, size: number): boolean {
  const sp = SPECIES[f.species]!
  if (sp.maxPreySize !== undefined && size > sp.maxPreySize) return false
  return eatsFish(sp) && size <= f.size * preyRatio(sp)
}

export function threatOf(f: Fish, me: Fish | undefined): Threat {
  const sp = SPECIES[f.species]!
  const alive = !!me && me.alive
  if (alive && bigEnoughToEat(f, preySize(me))) return 'eats-you'
  if (hasTrait(sp, 'venom') || hasTrait(sp, 'puff')) return 'poison'
  if (eatsFish(sp)) return 'hunter'
  if (alive && preySize(f) <= me.size * (me.mods?.mouth ?? 0.9)) return 'prey'
  return 'neutral'
}

/**
 * 某個位置的危險程度 0..1：離出生點越遠、越深越危險。
 * 出生點附近幾乎沒有吃得下新手的掠食者，往外游、往下潛才慢慢變多。
 */
export function dangerAt(x: number, depth: number): number {
  const far = smoothstep(150, 3000, Math.abs(x - SPAWN_POINT.x))
  const deep = smoothstep(20, 800, depth)
  return 1 - (1 - far) * (1 - deep)
}

/**
 * 每個生態域養得起多大的生物（物種的代表體型，遊戲單位；玩家的成長上限是它的 0.65 倍，
 * 換成公尺再乘 0.325）。淺海的珊瑚礁、紅樹林只有小魚，越外洋、越深越大。
 */
const BIOME_LIMIT: Readonly<Record<Biome, number>> = {
  reef: 1.6, // 成長上限約 0.5 m
  mangrove: 1.6,
  sand: 2.4, // 約 0.8 m
  meadow: 2.4,
  rocky: 3.4, // 約 1.1 m
  kelp: 3.4,
  wreck: 3.4,
  sargassum: 5, // 約 1.6 m
  ice: 7, // 約 2.3 m
  ocean: 8, // 約 2.6 m
  bluehole: 8,
  slope: 12, // 約 3.9 m
  coldcoral: 12,
  sponge: 12,
  seep: 24, // 約 7.8 m
  vents: 24,
  plain: 26,
  whalefall: 30, // 約 9.8 m
  hadal: 46, // 約 15 m
  // 洞窟（sizeLimitAt 看的是洞外的水域，這些只是讓表格完整）
  cave: 3.4,
  seacave: 3.4,
  cavern: 4,
  undersea: 5,
  glowcave: 5,
  wreckhold: 5,
  crystal: 6,
  lavatube: 6,
  icecave: 6,
}

/** 表層兩百公尺內的水裡最大多大（和外洋藍水一樣），再往下每 40 公尺多 1。 */
const WATER_LIMIT = 8

function biomeLimit(x: number, depth: number): number {
  return BIOME_LIMIT[waterBiomeAt(x, depth)]
}

/**
 * 這個地方出現的生物最大大概多大（物種的代表體型，遊戲單位）：看生態域，
 * 玩家長大後得換到更外洋、更深的生態域才找得到夠大的獵物。
 * 生態域交界的前後幾十公尺取平均，不會一越界就突然變大。
 * 出生點附近另外從 0.8（40 公分）慢慢放開，新手周圍不會一出生就有大魚。
 * 每一隻的實際體型也不會超過這裡上限的 1.25 倍。
 */
export function sizeLimitAt(x: number, depth: number): number {
  const d = Math.max(0, Math.abs(x - SPAWN_POINT.x) - 150)
  const near = 0.8 + d / 220
  const here =
    (biomeLimit(x - 60, depth) + biomeLimit(x, depth) * 2 + biomeLimit(x + 60, depth)) / 4
  // 深海的生態域在海底：上方的中層水裡還沒那麼大，越往下潛越接近海底的大小
  const water = WATER_LIMIT + Math.max(0, depth - 200) / 40
  return Math.min(near, here, water)
}

/**
 * 當地正常成長的體型門檻（遊戲單位），
 * 超過後成長效率逐漸降至 30%。出生點約 0.52（26 公分）。
 */
const ancientCaps = [14, 18, 24, 30]
export function growthCapAt(x: number, depth: number): number {
  if (ancientSea()) {
    const tile = Math.floor(x / regionWidth)
    const cap = ancientCaps[tile & 3]!
    return cap + (ancientCaps[(tile + 1) & 3]! - cap) * regionBlend(x)
  }
  return sizeLimitAt(x, depth) * 0.65
}
