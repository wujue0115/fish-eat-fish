import { PLAYER_SPECIES, SPECIES } from './sim/species'
import { type Biome, BIOME_NAMES } from './sim/terrain'

/** 第一次抵達生態域時畫面上的一句介紹。 */
export const BIOME_INTRO: Readonly<Record<Biome, string>> = {
  reef: '色彩繽紛的珊瑚叢，小魚最多的地方',
  mangrove: '盤根錯節的樹根間，是幼魚的育嬰房',
  wreck: '沉沒的船骸長滿了珊瑚，大魚愛在這裡埋伏',
  ocean: '一望無際的藍水，大型洄游魚和鯨在這裡穿梭',
  sargassum: '漂浮的馬尾藻海，藏著許多偽裝高手',
  coldcoral: '黑暗冰冷的深處也有珊瑚林',
  seep: '海底滲出甲烷，細菌養活了一整群生物',
  kelp: '躲進巨藻，停下來等獵物靠近。衝刺或發光會暴露位置',
  meadow: '一大片海草原，海龜和海牛在這裡吃草',
  rocky: '岩縫裡躲著章魚、海鱔和龍蝦',
  sand: '平坦的沙地，花園鰻從沙裡探出頭',
  ice: '冰山漂浮的極地冷海，海豹和白鯨的家',
  slope: '陸棚的邊緣，海底急遽往深淵落下',
  sponge: '深海海綿長成一片花園',
  plain: '漆黑寂靜的深海平原，到處是發光的生物',
  vents: '滾燙的熱泉噴出礦物，管蟲在旁邊成群生長',
  whalefall: '一具鯨魚的骨骸，深海生物圍著牠吃上好幾十年',
  hadal: '地球最深的海溝，水壓大得驚人',
  bluehole: '淺海裡突然出現的圓形深井，往下一片深藍',
  cave: '石灰岩被海水溶出的洞穴，掛滿鐘乳石，有窄縫也有深井',
  crystal: '閃閃發光的地底晶洞',
  cavern: '寬闊的地底大洞室',
  undersea: '岩層深處一整片廣闊的地底海，黑得看不見盡頭',
  lavatube: '火山熔岩流過留下的圓管，牆壁又黑又光滑',
  icecave: '冰山底下的洞，冰壁透著藍光',
  seacave: '海浪在岸邊岩壁鑿出的洞，洞口透著光',
  glowcave: '牆上長滿會發光的藻類和菌類，像滿天星斗',
  wreckhold: '沉在深處的船艙，一間間艙房只靠窄門相通，大魚擠不進來',
}

/** 圖鑑裡的生態域分類：牠有指定生態域就歸到那幾個；沒有指定的是「到處都有」。 */
export type DexBiome = Biome | 'any'

export const DEX_BIOME_NAMES: Readonly<Record<DexBiome, string>> = {
  ...BIOME_NAMES,
  any: '到處都有',
}

/** 每個生態域有哪些物種（圖鑑的收集進度用）。 */
export const BIOME_MEMBERS: ReadonlyMap<DexBiome, readonly string[]> = (() => {
  const map = new Map<DexBiome, string[]>()
  SPECIES.forEach((sp, i) => {
    // 傳說生物不算在生態域的收集進度裡（另外有傳說的頁面）
    if (i === PLAYER_SPECIES || sp.legend) return
    for (const b of sp.biomes?.length ? sp.biomes : (['any'] as const)) {
      const list = map.get(b) ?? []
      list.push(sp.key)
      map.set(b, list)
    }
  })
  return map
})()

/** 有物種的生態域，照 BIOME_NAMES 的順序，最後是「到處都有」。 */
export const DEX_BIOMES: readonly DexBiome[] = [
  ...(Object.keys(BIOME_NAMES) as Biome[]),
  'any' as const,
].filter((b) => BIOME_MEMBERS.has(b))

/** 某個生態域收集了幾種、總共幾種。 */
export function biomeProgress(b: DexBiome, seen: readonly string[]): [number, number] {
  const list = BIOME_MEMBERS.get(b) ?? []
  return [list.filter((k) => seen.includes(k)).length, list.length]
}
