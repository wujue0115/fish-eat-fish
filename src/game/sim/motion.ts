import type { Group } from './species'

/**
 * 依真實世界估算生物的游速和轉向能力。
 *
 * 魚類的衝刺速度大約和體長的 0.6 次方成正比（小魚每秒能游十幾個身長，大魚只有幾個身長），
 * 巡游速度大約是衝刺的三成。各物種資料裡的 speed 是「同體型裡算快還是慢」的相對值：
 * 先用全部物種的 speed 對體長做回歸，比回歸值快的（鮪魚、旗魚、鯖鯊）乘上比較大的倍率，
 * 慢的（海馬、翻車魚、箱魨）倍率小；最後再用各類生物已知的極速封頂。
 */

/** 全部物種 speed 對體長的回歸：speed ≈ 4.56 × 體長^0.26。 */
const FIT_K = 4.56
const FIT_P = 0.26

interface GroupMotion {
  /** 一公尺長、普通體能的個體衝刺速度（公尺/秒）。 */
  base: number
  /** 速度隨體長變化的次方。 */
  exp: number
  /** 這一類生物已知的最快速度（公尺/秒）。 */
  cap: number
  /** 巡游速度是衝刺速度的幾成。 */
  cruise: number
  /** 轉彎半徑（身長的倍數）。 */
  turn: number
}

const MOTION: Record<Group, GroupMotion> = {
  fish: { base: 4, exp: 0.6, cap: 20, cruise: 0.3, turn: 0.4 },
  shark: { base: 3.5, exp: 0.6, cap: 12, cruise: 0.3, turn: 0.7 },
  ray: { base: 3, exp: 0.6, cap: 7, cruise: 0.35, turn: 0.6 },
  cephalopod: { base: 3, exp: 0.6, cap: 11, cruise: 0.25, turn: 0.3 },
  cetacean: { base: 3, exp: 0.6, cap: 15, cruise: 0.3, turn: 0.8 },
  mammal: { base: 2.5, exp: 0.6, cap: 10, cruise: 0.3, turn: 0.5 },
  penguin: { base: 3, exp: 0.6, cap: 10, cruise: 0.35, turn: 0.4 },
  reptile: { base: 2.5, exp: 0.6, cap: 8, cruise: 0.3, turn: 0.7 },
  // 螃蟹、龍蝦主要是用腳走，甩尾逃跑才快一點
  crustacean: { base: 1.2, exp: 0.5, cap: 2.5, cruise: 0.25, turn: 0.2 },
  // 水母靠傘收縮，每秒只有幾公分到十幾公分
  jelly: { base: 0.15, exp: 0.3, cap: 0.3, cruise: 0.7, turn: 1 },
  // 海鳥的 speed 就是實際的飛行速度，不用這裡的換算
  bird: { base: 10, exp: 0, cap: 30, cruise: 0.7, turn: 1 },
}

/** 游得特別慢的體型：海馬、海龍、躄魚、翻車魚、箱魨、河豚、深海鮟鱇。 */
const SLOW =
  /seahorse|pipefish|seadragon|frogfish|sargassumfish|handfish|batfish|sunfish|mola|boxfish|cowfish|puffer|porcupine|angler|seadevil|footballfish/
/** 細長、靠擺動身體鑽來鑽去的：鰻、海鱔、盲鰻，轉彎很靈活。 */
const EEL = /eel|moray|conger|hagfish|lamprey/

export interface Motion {
  /** 衝刺（最快）速度，公尺/秒。 */
  burst: number
  /** 平常巡游速度，公尺/秒。 */
  cruise: number
  /** 轉彎半徑，身長的倍數。 */
  turnRadius: number
}

/** 依體長（公尺）、分類和相對的快慢估算一種生物的真實游速與轉彎半徑。 */
export function realMotion(
  key: string,
  group: Group,
  length: number,
  speed: number,
  biomes?: readonly string[],
): Motion {
  const m = MOTION[group]
  if (group === 'bird') return { burst: speed * 1.8, cruise: speed * 0.7, turnRadius: m.turn }
  // 相對體能：比同體型的平均快幾倍
  const fit = speed / (FIT_K * Math.pow(length, FIT_P))
  let burst = m.base * Math.pow(length, m.exp) * Math.pow(fit, 0.9)
  if (SLOW.test(key)) burst *= key.includes('seahorse') || key.includes('seadragon') ? 0.08 : 0.35
  // 鰻類靠扭動身體前進，衝刺不快（海鱔約每秒一兩公尺）
  if (group === 'fish' && EEL.test(key)) burst *= 0.3
  // 巨大的鯨（藍鯨、長鬚鯨）最快也只有時速三十公里上下
  const cap = group === 'cetacean' && length > 8 ? 9 : m.cap
  burst = Math.min(burst, cap)
  let turn = m.turn
  if (group === 'fish') {
    if (EEL.test(key)) turn = 0.2
    // 高速的大洋性魚（鮪、旗魚、鬼頭刀）身體硬、轉彎大
    else if (fit > 2 && length > 0.5) turn = 0.8
    // 珊瑚礁裡側扁的小魚在礁縫間鑽，最靈活
    else if (length < 0.4 && biomes?.includes('reef')) turn = 0.25
  }
  if (group === 'shark' && fit < 0.8) turn = 0.5
  if (group === 'cetacean' && length > 8) turn = 1.2
  return {
    burst: Math.round(burst * 100) / 100,
    cruise: Math.round(burst * m.cruise * 100) / 100,
    turnRadius: turn,
  }
}
