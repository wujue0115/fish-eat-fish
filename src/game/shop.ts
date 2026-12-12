import type { Mods } from './sim/forms'

/**
 * 商店：用跨局累積的珍珠買東西。出發補給只用一局（下一次出發時帶著），
 * 永久升級每一局都有效，但幅度刻意壓低，只是讓之後的每一局輕鬆一點點。
 */

export type SupplyId = 'shell' | 'glow' | 'reroll' | 'headstart'
export type UpgradeId = 'forage' | 'regen' | 'stamina' | 'armor'

export type ShopIcon = 'shield' | 'sparkle' | 'refresh' | 'ruler' | 'compass' | 'heart' | 'bolt'

export interface Supply {
  id: SupplyId
  name: string
  desc: string
  icon: ShopIcon
  cost: number
}

export interface Upgrade {
  id: UpgradeId
  name: string
  /** 每一級的效果。 */
  desc: string
  icon: ShopIcon
  /** 每一級的價錢；長度就是最高等級。 */
  costs: readonly number[]
}

export const SUPPLIES: readonly Supply[] = [
  {
    id: 'shell',
    name: '背殼出發',
    desc: '出生時背著一個空貝殼，60 秒內擋下第一次被咬',
    icon: 'shield',
    cost: 8,
  },
  {
    id: 'glow',
    name: '發光藻',
    desc: '出生時身上沾著發光藻，照亮周圍 30 秒',
    icon: 'sparkle',
    cost: 4,
  },
  {
    id: 'reroll',
    name: '多一次重抽',
    desc: '這一局的演化天賦可以多重抽一次',
    icon: 'refresh',
    cost: 6,
  },
  {
    id: 'headstart',
    name: '大一號出生',
    desc: '出生時體長 15 公分（平常是 10 公分）',
    icon: 'ruler',
    cost: 10,
  },
]

export const UPGRADES: readonly Upgrade[] = [
  {
    id: 'forage',
    name: '拾荒本能',
    desc: '撿道具的範圍、道具效果的時間 +10%',
    icon: 'compass',
    costs: [15, 35, 60],
  },
  { id: 'regen', name: '強健體質', desc: '回血速度 +10%', icon: 'heart', costs: [15, 35, 60] },
  { id: 'stamina', name: '耐力訓練', desc: '衝刺耗體力 -6%', icon: 'bolt', costs: [15, 35, 60] },
  { id: 'armor', name: '厚實鱗片', desc: '受到的傷害 -5%', icon: 'shield', costs: [20, 45, 80] },
]

export const SUPPLY_BY_ID = new Map(SUPPLIES.map((s) => [s.id, s]))
export const UPGRADE_BY_ID = new Map(UPGRADES.map((u) => [u.id, u]))

export type UpgradeLevels = Partial<Record<UpgradeId, number>>

/** 大一號出生的體型（遊戲單位，真實體長是一半）。 */
export const HEADSTART_SIZE = 0.3

/** 永久升級加到能力倍率上（每一局開始、每次選天賦後重新算）。 */
export function applyUpgrades(m: Mods, lv: UpgradeLevels): Mods {
  m.pickup *= 1 + 0.1 * (lv.forage ?? 0)
  m.regen *= 1 + 0.1 * (lv.regen ?? 0)
  m.drain *= 0.94 ** (lv.stamina ?? 0)
  m.armor *= 0.95 ** (lv.armor ?? 0)
  return m
}

/** 下一級的價錢；已經滿級是 null。 */
export function nextCost(u: Upgrade, level: number): number | null {
  return u.costs[level] ?? null
}

/** 珍珠只有兩個來源，每次都只給一點點：完成成就、打開沉船寶箱（古帆船的多一點）。 */
export const PEARL_REWARD = {
  achievement: 3,
  freighter: 2,
  galleon: 4,
} as const
