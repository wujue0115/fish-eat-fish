import type { Biome } from './terrain'

/**
 * 傳說生物出現的條件。每隔一陣子檢查一次：玩家所在的生態域、深度、時間、體型都符合，
 * 才有一點機會現身；同一局同一種最多一次。
 */
export interface LegendRule {
  key: string
  /** 玩家要在這些生態域裡。 */
  biomes: readonly Biome[]
  /** 玩家至少要在多深（公尺）。 */
  minDepth: number
  /** 只在夜裡。 */
  night?: boolean
  /** 玩家至少要長到多長（公尺）。 */
  minLength: number
  /** 要先讀完全部遠古記憶。 */
  lore?: boolean
  /** 每次檢查出現的機率。 */
  chance: number
  /** 出現前的預兆。 */
  omen: string
}

export const LEGEND_RULES: readonly LegendRule[] = [
  {
    key: 'legend-lantern-elder',
    biomes: ['plain', 'hadal'],
    minDepth: 1200,
    minLength: 3,
    chance: 0.12,
    omen: '黑暗深處亮起一盞金色的燈，慢慢朝這裡晃過來……別被它吸引',
  },
  {
    key: 'legend-vent-serpent',
    biomes: ['vents'],
    minDepth: 700,
    minLength: 2,
    chance: 0.15,
    omen: '熱泉的水突然變得更燙，有什麼又長又亮的東西在煙囪之間游動',
  },
  {
    key: 'legend-frost-ray',
    biomes: ['ice', 'icecave'],
    minDepth: 0,
    night: true,
    minLength: 1,
    chance: 0.15,
    omen: '冰層下的海水忽然泛起淡藍色的光，像有一片冰原在水裡飛',
  },
  {
    key: 'legend-bone-shark',
    biomes: ['whalefall', 'plain'],
    minDepth: 300,
    minLength: 2,
    chance: 0.1,
    omen: '四周的盲鰻和等足蟲突然都散開了……有個蒼白的大傢伙聞到了這裡',
  },
  {
    key: 'legend-moon-whale',
    biomes: ['ocean', 'sargassum'],
    minDepth: 0,
    night: true,
    minLength: 1.5,
    chance: 0.12,
    omen: '海面上的月光好亮，遠方傳來一段很低、很長的歌聲',
  },
  {
    key: 'legend-cave-wyrm',
    biomes: ['undersea', 'cavern'],
    minDepth: 400,
    minLength: 1.5,
    chance: 0.15,
    omen: '洞裡的水滴聲忽然全停了……黑暗深處，有什麼很長很長的東西在呼吸',
  },
  {
    key: 'legend-abyss-mother',
    biomes: ['hadal'],
    minDepth: 2500,
    minLength: 4,
    lore: true,
    chance: 0.3,
    omen: '你想起了遠古記憶的最後一句話。海溝底下，有一雙巨大的眼睛睜開了',
  },
]

/** 這個傳說生物出現條件的提示（圖鑑、傳說頁用）。 */
export function legendHint(r: LegendRule, biomeNames: Readonly<Record<string, string>>): string {
  const where = r.biomes.map((b) => biomeNames[b]).join('、')
  const parts = [where]
  if (r.minDepth > 0) parts.push(`${r.minDepth} 公尺以下`)
  if (r.night) parts.push('夜裡')
  parts.push(`體長 ${r.minLength} 公尺以上`)
  if (r.lore) parts.push('讀完全部遠古記憶')
  return parts.join('・')
}
