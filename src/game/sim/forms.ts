import { PLAYER_SPECIES, SPECIES } from './species'

/**
 * 玩家的形態：每一局出生時選一種。圖鑑裡收集到的生物，有些可以「變成」牠出生，
 * 各有自己的長處與主動技能（按 E、滑鼠右鍵或手機的技能鈕）。
 * 形態只決定外表、技能與基本能力；體型照樣從十公分的小魚開始長。
 */
export type FormId =
  | 'classic'
  | 'puffer'
  | 'cuttle'
  | 'ray'
  | 'lantern'
  | 'flyer'
  | 'tuna'
  | 'mako'
  | 'coelacanth'

/**
 * 主動技能：
 * - puff：鼓成刺球幾秒，咬你的會被刺傷；鼓著時游得慢。
 * - ink：噴墨，盯上你的掠食者全部跟丟，自己往前爆衝一段。
 * - shock：放電，身邊不比你小太多的生物全部麻痺。
 */
export type Skill = 'puff' | 'ink' | 'shock'

/** 玩家的能力倍率：形態的基本值，再疊上一路選的演化天賦。 */
export interface Mods {
  /** 游速倍率。 */
  speed: number
  /** 衝刺耗體力的倍率（越小越省）。 */
  drain: number
  /** 體力回復倍率。 */
  recover: number
  /** 受到傷害的倍率。 */
  armor: number
  /** 回血倍率。 */
  regen: number
  /** 吃得下的獵物最大是自己的幾倍。 */
  mouth: number
  /** 吃東西長大的效率倍率。 */
  growth: number
  /** 撿道具的範圍、道具效果時間的倍率。 */
  pickup: number
  /** 被咬時閃開的機率。 */
  dodge: number
  /** 技能冷卻倍率。 */
  cooldown: number
  /** 自己發的光 0..1（暗處照亮身邊）。 */
  lamp: number
  /** 躍出水面後可以滑翔。 */
  glide: boolean
  /** 血量與體力的上限（滿值，一開始都是 100）。 */
  maxHp: number
  maxStamina: number
}

export function baseMods(): Mods {
  return {
    speed: 1,
    drain: 1,
    recover: 1,
    armor: 1,
    regen: 1,
    mouth: 0.9,
    growth: 1,
    pickup: 1,
    dodge: 0,
    cooldown: 1,
    lamp: 0,
    glide: false,
    maxHp: 100,
    maxStamina: 100,
  }
}

export interface Form {
  id: FormId
  /** 用哪一種生物的模型（物種 key；classic 是原本的小橘魚）。 */
  species: string
  name: string
  /** 一句話的特色。 */
  tagline: string
  /** 被動能力的說明（一條一行）。 */
  perks: readonly string[]
  skill: Skill | null
  /** 技能冷卻（秒）。 */
  cooldown: number
  mods: Partial<Mods>
}

export const SKILL_INFO: Readonly<Record<Skill, { name: string; desc: string }>> = {
  puff: { name: '膨脹', desc: '鼓成刺球 3.5 秒，咬你的會被刺傷；鼓著時游得慢' },
  ink: { name: '噴墨', desc: '盯上你的掠食者全部跟丟，自己往前爆衝一段' },
  shock: { name: '放電', desc: '身邊體型不比你小太多的生物全部麻痺一陣子' },
}

export const FORMS: readonly Form[] = [
  {
    id: 'classic',
    species: 'player',
    name: '小橘魚',
    tagline: '什麼都會一點，長得最快',
    perks: ['吃東西長大的效率 +10%'],
    skill: null,
    cooldown: 0,
    mods: { growth: 1.1 },
  },
  {
    id: 'puffer',
    species: 'puffer',
    name: '河豚',
    tagline: '游得慢，但誰咬誰倒楣',
    perks: ['受到的傷害 -15%', '游速 -8%'],
    skill: 'puff',
    cooldown: 12,
    mods: { armor: 0.85, speed: 0.92 },
  },
  {
    id: 'cuttle',
    species: 'cuttlefish',
    name: '烏賊',
    tagline: '被盯上也甩得掉',
    perks: ['被咬到時自動噴墨逃走（和技能共用冷卻）', '衝刺耗體力 -15%'],
    skill: 'ink',
    cooldown: 10,
    mods: { drain: 0.85 },
  },
  {
    id: 'ray',
    species: 'electric-ray',
    name: '電鰩',
    tagline: '先電再吃',
    perks: ['血量回復 +25%', '游速 -5%'],
    skill: 'shock',
    cooldown: 9,
    mods: { regen: 1.25, speed: 0.95 },
  },
  {
    id: 'lantern',
    species: 'lanternfish',
    name: '燈籠魚',
    tagline: '自己就是光',
    perks: ['身上一直發光，洞窟和深海看得清楚', '體力回復 +25%'],
    skill: null,
    cooldown: 0,
    mods: { lamp: 0.75, recover: 1.25 },
  },
  {
    id: 'flyer',
    species: 'flyingfish',
    name: '飛魚',
    tagline: '水面上才是我的地盤',
    perks: ['衝出水面後按住衝刺可以滑翔', '游速 +5%', '受到的傷害 +10%'],
    skill: null,
    cooldown: 0,
    mods: { glide: true, speed: 1.05, armor: 1.1 },
  },
  {
    id: 'tuna',
    species: 'tuna',
    name: '鮪魚',
    tagline: '天生的長跑選手',
    perks: ['游速 +12%', '衝刺耗體力 -25%', '長大的效率 -10%'],
    skill: null,
    cooldown: 0,
    mods: { speed: 1.12, drain: 0.75, growth: 0.9 },
  },
  {
    id: 'mako',
    species: 'mako',
    name: '灰鯖鮫',
    tagline: '海裡最快的鯊魚',
    perks: ['游速 +10%', '吃得下的獵物大一點', '受到的傷害 +10%'],
    skill: null,
    cooldown: 0,
    mods: { speed: 1.1, mouth: 0.94, armor: 1.1 },
  },
  {
    id: 'coelacanth',
    species: 'coelacanth',
    name: '腔棘魚',
    tagline: '看過整片海的記憶',
    perks: ['受到的傷害 -30%', '血量回復 +50%', '吃得下的獵物大一點'],
    skill: null,
    cooldown: 0,
    mods: { armor: 0.7, regen: 1.5, mouth: 0.95 },
  },
]

export const FORM_BY_ID: ReadonlyMap<FormId, Form> = new Map(FORMS.map((f) => [f.id, f]))

export function formOf(id: FormId | undefined): Form {
  return FORM_BY_ID.get(id ?? 'classic') ?? FORMS[0]!
}

/** 這個形態用的物種編號。 */
export function formSpecies(id: FormId | undefined): number {
  const key = formOf(id).species
  if (key === 'player') return PLAYER_SPECIES
  const i = SPECIES.findIndex((sp) => sp.key === key)
  return i < 0 ? PLAYER_SPECIES : i
}
