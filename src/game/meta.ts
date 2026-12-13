import { FORMS, type FormId } from './sim/forms'
import { ORIGINS, type OriginId } from './sim/origins'
import { hasTrait, SPECIES, type Trait } from './sim/species'
import { LORE_TOTAL } from './lore'

/** 判斷形態、出生地有沒有解鎖需要的累積紀錄。 */
export interface UnlockContext {
  /** 各物種吃掉的數量（物種 key）。 */
  eaten: Readonly<Record<string, number>>
  /** 去過的生態域。 */
  visited: readonly string[]
  maxLength: number
  maxDepth: number
  /** 讀過的遠古記憶段數。 */
  lore: number
  /** 圖鑑收集了幾種。 */
  species: number
}

function eatenWith(ctx: UnlockContext, trait: Trait): number {
  let n = 0
  for (const sp of SPECIES) if (hasTrait(sp, trait)) n += ctx.eaten[sp.key] ?? 0
  return n
}

/** 灰鯖鮫形態要收集幾種（研究員最高等級）。 */
const MAKO_SPECIES = 500

/** 每個形態怎麼解鎖：說明與 [目前, 目標]。 */
export const FORM_UNLOCK: Readonly<
  Record<FormId, { text: string; goal: (ctx: UnlockContext) => [number, number] }>
> = {
  classic: { text: '一開始就有', goal: () => [1, 1] },
  puffer: { text: '吃掉 9 隻會膨脹的魨類', goal: (c) => [eatenWith(c, 'puff'), 9] },
  cuttle: { text: '吃掉 15 隻會噴墨的頭足類', goal: (c) => [eatenWith(c, 'ink'), 15] },
  ray: { text: '吃掉 6 隻會放電的電鰩', goal: (c) => [eatenWith(c, 'shock'), 6] },
  lantern: { text: '下潛到 900 公尺', goal: (c) => [Math.floor(c.maxDepth), 900] },
  flyer: { text: '吃掉 9 隻會滑翔的飛魚', goal: (c) => [eatenWith(c, 'glide'), 9] },
  tuna: { text: '長到 6 公尺', goal: (c) => [Math.floor(c.maxLength * 10) / 10, 6] },
  mako: {
    text: `研究員 Lv.5：圖鑑收集 ${MAKO_SPECIES} 種`,
    goal: (c) => [c.species, MAKO_SPECIES],
  },
  coelacanth: { text: '讀完全部的遠古記憶', goal: (c) => [c.lore, LORE_TOTAL] },
}

export function formUnlocked(id: FormId, ctx: UnlockContext): boolean {
  const [now, goal] = FORM_UNLOCK[id].goal(ctx)
  return now >= goal
}

/** 出生地：去過那個生態域就能選（珊瑚礁一開始就有）。 */
export function originUnlocked(id: OriginId, ctx: UnlockContext): boolean {
  if (id === 'reef') return true
  const o = ORIGINS.find((x) => x.id === id)
  return !!o && ctx.visited.includes(o.biome)
}

export const FORM_IDS: readonly FormId[] = FORMS.map((f) => f.id)

/**
 * 研究員等級：圖鑑收集到一定種數就升一級，每一級都是永久的局外能力，
 * 收集越多，每一局能做的選擇越多。
 */
export interface ResearchLevel {
  level: number
  /** 需要收集幾種。 */
  species: number
  /** 獎勵的名字與說明。 */
  reward: string
  desc: string
}

export const RESEARCH_LEVELS: readonly ResearchLevel[] = [
  { level: 1, species: 25, reward: '起始天賦', desc: '每一局出發前先挑一個演化天賦' },
  { level: 2, species: 75, reward: '重抽', desc: '每一局可以重抽一次天賦的選項' },
  { level: 3, species: 150, reward: '四選一', desc: '演化天賦從三選一變成四選一' },
  { level: 4, species: 250, reward: '背殼出發', desc: '每一局出生時背著一個空貝殼（60 秒）' },
  { level: 5, species: MAKO_SPECIES, reward: '灰鯖鮫', desc: '解鎖新形態：海裡最快的鯊魚' },
]

/** 研究員等級帶來的能力（遊戲每一局開始時用）。 */
export interface Research {
  /** 出發前先挑一個天賦。 */
  startPerk: boolean
  /** 每一局可以重抽天賦幾次。 */
  rerolls: number
  /** 天賦一次給幾個選項。 */
  choices: number
  /** 出生時背著空貝殼。 */
  startShell: boolean
}

/** 收集了 species 種時的研究員等級（0 是還沒升級）。 */
export function researchLevel(species: number): number {
  let lv = 0
  for (const r of RESEARCH_LEVELS) if (species >= r.species) lv = r.level
  return lv
}

export function researchOf(level: number): Research {
  return {
    startPerk: level >= 1,
    rerolls: level >= 2 ? 1 : 0,
    choices: level >= 3 ? 4 : 3,
    startShell: level >= 4,
  }
}
