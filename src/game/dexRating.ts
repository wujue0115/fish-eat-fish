import { ESCAPES, type EscapeStyle } from './sim/escape'
import { hasTrait, PLAYER_SPECIES, SPECIES, type Species } from './sim/species'
import { RARE_EVENTS } from './sim/world'

/** 1～5 級的評等：星數與文字。 */
export interface Rating {
  level: 1 | 2 | 3 | 4 | 5
  text: string
}

/** 依分數在全部物種裡的排名分成五級（分數越高級數越高），各級大約佔的比例。 */
function tiers(
  scores: readonly number[],
  shares: readonly number[],
  names: readonly string[],
): Rating[] {
  const sorted = scores
    .map((s, i) => [s, i] as const)
    .filter(([, i]) => i !== PLAYER_SPECIES)
    .sort((a, b) => a[0] - b[0])
  const out: Rating[] = scores.map(() => ({ level: 1, text: names[0]! }))
  let acc = 0
  let tier = 0
  sorted.forEach(([, i], rank) => {
    while (tier < 4 && rank >= (acc + shares[tier]!) * sorted.length) acc += shares[tier++]!
    out[i] = { level: (tier + 1) as Rating['level'], text: names[tier]! }
  })
  return out
}

/** 逃跑方式對難抓程度的影響。 */
const STYLE_K: Readonly<Record<EscapeStyle, number>> = {
  endurance: 1.5,
  jet: 1.1,
  normal: 1,
  darter: 0.65,
  crawler: 0.6,
  defender: 0.5,
  none: 0.15,
}

/**
 * 難抓的程度：同體型裡游得多快、逃跑能撐多久、轉彎多靈活，會噴墨、會跳出水面的更難。
 * 海鳥要衝出水面才咬得到，算最難的一級。
 */
function difficultyScore(sp: Species, i: number): number {
  if (sp.habitat === 'air') return Infinity
  const len = sp.size / 2
  const fast = Math.min(2, sp.burst / (4 * Math.pow(Math.max(len, 0.01), 0.6)))
  const agile = 1 + Math.max(0, 0.5 - sp.turnRadius) * 0.6
  // 逃跑能撐多久比瞬間有多快更重要（小魚爆發很快，但衝一下就沒力）
  let k = Math.sqrt(fast) * STYLE_K[ESCAPES[i]!.style] * agile
  if (hasTrait(sp, 'ink')) k *= 1.15
  if (hasTrait(sp, 'leap')) k *= 1.1
  return k
}

const RARE_KEYS = new Set(RARE_EVENTS.map((e) => e.key))

/**
 * 出現的機會：生成權重、體型（越大的越稀少）、生態域多寡、只在夜晚或白天、
 * 只在深海或洞窟（很少游到那裡），成群的一次就看到一大群。
 */
function commonScore(sp: Species): number {
  let w = sp.spawnWeight * Math.min(1, (1 / sp.size) ** 0.9)
  w *= sp.biomes ? 0.6 + 0.2 * Math.min(3, sp.biomes.length) : 1
  if (sp.active) w *= 0.7
  if (sp.minDepth > 200) w *= 0.6
  if (sp.minDepth > 1000) w *= 0.6
  if (sp.habitat === 'cave') w *= 0.5
  if (sp.school) w *= 1.3
  if (RARE_KEYS.has(sp.key)) w *= 0.3
  return w
}

const DIFFICULTY_NAMES = ['很好抓', '好抓', '普通', '難抓', '很難抓'] as const
const RARITY_NAMES = ['常見', '普通', '少見', '稀有', '極稀有'] as const

/** 各物種的難抓程度，順序和 SPECIES 一樣。 */
export const DIFFICULTY: readonly Rating[] = tiers(
  SPECIES.map(difficultyScore),
  [0.2, 0.25, 0.25, 0.2, 0.1],
  DIFFICULTY_NAMES,
)

/** 各物種的稀有度，順序和 SPECIES 一樣（分數取負號：越少見級數越高）。 */
export const RARITY: readonly Rating[] = tiers(
  SPECIES.map((sp) => -commonScore(sp)),
  [0.3, 0.3, 0.2, 0.13, 0.07],
  RARITY_NAMES,
)

/** 星星：★★★☆☆。 */
export function stars(r: Rating): string {
  return '★'.repeat(r.level) + '☆'.repeat(5 - r.level)
}
