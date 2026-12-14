import { baseMods, formOf, type FormId, type Mods } from './forms'

/**
 * 演化天賦：每長到一個體長門檻，從三個隨機的天賦裡挑一個。同一個天賦最多疊三級，
 * 每一局的組合都不一樣。
 */
export type PerkId =
  | 'fins'
  | 'lungs'
  | 'scales'
  | 'mend'
  | 'jaw'
  | 'gut'
  | 'forager'
  | 'reflex'
  | 'focus'
  | 'glow'

export interface Perk {
  id: PerkId
  name: string
  /** 每一級的效果。 */
  desc: string
  icon: 'bolt' | 'heart' | 'shield' | 'fish' | 'sparkle' | 'compass' | 'ruler'
  apply(m: Mods): void
  /** 只有有主動技能的形態才會出現。 */
  needsSkill?: boolean
}

/** 每個天賦最多疊幾級。 */
export const PERK_MAX = 3

export const PERKS: readonly Perk[] = [
  {
    id: 'fins',
    name: '流線鰭',
    desc: '游速 +8%',
    icon: 'bolt',
    apply: (m) => (m.speed *= 1.08),
  },
  {
    id: 'lungs',
    name: '強韌肌肉',
    desc: '衝刺耗體力 -18%，體力回復 +20%',
    icon: 'bolt',
    apply: (m) => {
      m.drain *= 0.82
      m.recover *= 1.2
    },
  },
  {
    id: 'scales',
    name: '硬鱗',
    desc: '受到的傷害 -15%',
    icon: 'shield',
    apply: (m) => (m.armor *= 0.85),
  },
  {
    id: 'mend',
    name: '癒合',
    desc: '血量回復 +50%',
    icon: 'heart',
    apply: (m) => (m.regen *= 1.5),
  },
  {
    id: 'jaw',
    name: '大嘴',
    desc: '吃得下更大一點的獵物',
    icon: 'fish',
    apply: (m) => (m.mouth = Math.min(1.02, m.mouth + 0.04)),
  },
  {
    id: 'gut',
    name: '好胃口',
    desc: '吃東西長大的效率 +12%',
    icon: 'ruler',
    apply: (m) => (m.growth *= 1.12),
  },
  {
    id: 'forager',
    name: '拾荒者',
    desc: '撿道具的範圍、道具效果的時間 +40%',
    icon: 'compass',
    apply: (m) => (m.pickup *= 1.4),
  },
  {
    id: 'reflex',
    name: '閃身',
    desc: '被咬時有 12% 的機會閃開',
    icon: 'shield',
    apply: (m) => (m.dodge = 1 - (1 - m.dodge) * 0.88),
  },
  {
    id: 'focus',
    name: '專注',
    desc: '技能冷卻 -20%',
    icon: 'sparkle',
    needsSkill: true,
    apply: (m) => (m.cooldown *= 0.8),
  },
  {
    id: 'glow',
    name: '發光細胞',
    desc: '身上發出微光，暗處看得更遠',
    icon: 'sparkle',
    apply: (m) => (m.lamp = Math.min(1, m.lamp + 0.35)),
  },
]

export const PERK_BY_ID: ReadonlyMap<PerkId, Perk> = new Map(PERKS.map((p) => [p.id, p]))

/** 保留既有門檻，補上中後期空檔（公尺）。 */
export const PERK_LENGTHS: readonly number[] = [0.5, 1, 2, 3, 4, 5.5, 7, 8.5, 10, 12, 13.5, 15]

/** 舊存檔保留已領的天賦，跳過改版前已游過的新增門檻。 */
export function restorePerkStage(length: number, stage: number, version?: number): number {
  if (version === 2) return stage
  const previous = [0.5, 1, 2, 4, 7, 12]
  const earned = previous[Math.min(stage, previous.length) - 1] ?? 0
  return PERK_LENGTHS.filter((m) => m <= earned || (m < length && !previous.includes(m))).length
}

/** 形態的基本能力疊上天賦。 */
export function computeMods(form: FormId | undefined, perks: readonly PerkId[]): Mods {
  const m = baseMods()
  Object.assign(m, formOf(form).mods)
  for (const id of perks) PERK_BY_ID.get(id)?.apply(m)
  return m
}

/** 某個天賦已經疊了幾級。 */
export function perkLevel(perks: readonly PerkId[], id: PerkId): number {
  return perks.filter((p) => p === id).length
}

/** 隨機挑三個還能升級的天賦給玩家選。 */
export function offerPerks(
  form: FormId | undefined,
  perks: readonly PerkId[],
  rng: () => number = Math.random,
  count = 3,
): PerkId[] {
  const hasSkill = formOf(form).skill !== null
  const pool = PERKS.filter(
    (p) => perkLevel(perks, p.id) < PERK_MAX && (!p.needsSkill || hasSkill),
  ).map((p) => p.id)
  const out: PerkId[] = []
  while (out.length < count && pool.length) {
    const i = Math.floor(rng() * pool.length)
    out.push(pool.splice(i, 1)[0]!)
  }
  return out
}
