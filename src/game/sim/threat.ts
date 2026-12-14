import { smoothstep } from './math'
import { hasTrait, type Species, SPECIES } from './species'
import { seabedY, SPAWN_POINT } from './terrain'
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
 * 這個地方出現的生物最大大概多大（物種的代表體型，遊戲單位）：出生點附近只有中小型的魚，
 * 離出生點越遠、越深，越大的生物才會出現。玩家長大後得往外、往下探索才找得到夠大的獵物。
 * 出生點約 0.8（40 公分）、一公里外約 4.7（2.3 公尺）、四五公里外或深海才有大鯨。
 * 每一隻的實際體型也不會超過這裡上限的 1.25 倍。
 */
export function sizeLimitAt(x: number, depth: number): number {
  const d = Math.max(0, Math.abs(x - SPAWN_POINT.x) - 150)
  const open = 0.8 + d / 220 + Math.max(0, depth - 20) / 30
  // 淺海的大陸棚（海床不到 150 公尺：紅樹林、海草床、沙地、岩礁、海藻林、沉船礁）
  // 再遠也只養得起中型的魚，玩家在這裡大概長到一公尺出頭，要更大得往外洋、往深處去
  // 過了陸棚邊緣（150～350 公尺）上限逐漸放開
  const t = smoothstep(150, 350, -seabedY(x))
  return t >= 1 ? open : Math.min(open, SHELF_LIMIT / (1 - t))
}

/** 淺海大陸棚上生物大小的上限（遊戲單位）：成長上限約 1.1 公尺，生物大多在 1.7 公尺以下。 */
const SHELF_LIMIT = 3.4

/**
 * 玩家在這裡最大長得到多大（遊戲單位）：這一帶的食物只養得起這麼大的魚，
 * 超過以後吃再多也幾乎長不大，得往更遠、更深的海去。出生點附近約 0.52（26 公分）。
 */
export function growthCapAt(x: number, depth: number): number {
  return sizeLimitAt(x, depth) * 0.65
}
