import type { Group, Species, Trait } from './sim/species'
import { zoneIndexAt, ZONES } from './sim/terrain'

export const CAVE_ZONE = ZONES.length
export const SKY_ZONE = ZONES.length + 1
/** 圖鑑用的分區名稱：深度分區之外，多了洞窟與天空。 */
export const DEX_ZONES: readonly string[] = [...ZONES.map((z) => z.name), '洞窟', '天空']

/**
 * 物種在圖鑑裡歸在哪一區（DEX_ZONES 的索引）：海鳥在天空、洞穴生物在洞窟，
 * 其他看棲息深度偏淺的那一段。
 */
export function dexZone(sp: Species): number {
  if (sp.zone !== undefined) return sp.zone
  if (sp.habitat === 'air') return SKY_ZONE
  if (sp.habitat === 'cave') return CAVE_ZONE
  return zoneIndexAt(sp.minDepth + (sp.maxDepth - sp.minDepth) * 0.15)
}

/** 圖鑑分類的名稱，依圖鑑上的順序。 */
export const GROUP_NAMES: Readonly<Record<Group, string>> = {
  fish: '魚類',
  shark: '鯊魚',
  ray: '魟與鰩',
  cephalopod: '頭足類',
  crustacean: '甲殼類',
  jelly: '水母',
  cetacean: '鯨豚',
  mammal: '海洋哺乳類',
  penguin: '企鵝',
  reptile: '爬蟲類',
  bird: '海鳥',
}

/** 體長範圍的文字，例如「0.5～1.2 公尺」「3～8 公分」。 */
export function lengthText(len: readonly [number, number]): string {
  const [lo, hi] = len
  const fmt = (v: number, unit: number) => {
    const x = v / unit
    return x >= 10 ? String(Math.round(x)) : String(Math.round(x * 10) / 10)
  }
  if (hi < 1) return `${fmt(lo, 0.01)}～${fmt(hi, 0.01)} 公分`
  return `${fmt(lo, 1)}～${fmt(hi, 1)} 公尺`
}

/** 特殊性質在圖鑑裡的名稱與說明。 */
export const TRAIT_INFO: Readonly<Record<Trait, { name: string; desc: string }>> = {
  puff: {
    name: '膨脹',
    desc: '被追時鼓成刺球，這時咬下去會被刺傷、體型縮小。要趁牠還沒鼓起來時一口吃掉。',
  },
  venom: { name: '毒刺', desc: '沒有比牠大上三倍就吃下去會中毒，好一陣子游得慢、不能衝刺。' },
  shock: { name: '放電', desc: '大魚靠太近就放電，附近的魚全部麻痺一陣子，無法控制方向。' },
  dash: { name: '爆發衝刺', desc: '盯上獵物、距離夠近時會突然全速衝過來。' },
  ambush: { name: '伏擊', desc: '平常幾乎一動也不動，獵物靠近才突然出擊。' },
  lure: { name: '誘餌', desc: '頭上的光會把小魚吸引過去，自己送上門。' },
  gulp: { name: '大嘴', desc: '能吞下跟自己差不多大的獵物，不要以為體型接近就安全。' },
  leap: { name: '躍出水面', desc: '靠近海面時會衝出水面，被追的時候更常跳。' },
  glide: { name: '滑翔', desc: '跳出水面後張開翅膀般的胸鰭，在空中滑翔好一段距離。' },
  filter: { name: '濾食', desc: '只吃很小的東西，體型再大也不會攻擊你。' },
  ink: {
    name: '噴墨',
    desc: '被追近或被咬時噴出一團墨汁，趁對方眼前一黑時衝走。要大上很多才吞得下。',
  },
  punch: {
    name: '重拳',
    desc: '被咬時用螯或捕肢狠狠打回去，咬牠的魚會受傷彈開、體型縮小。',
  },
  slime: {
    name: '黏液',
    desc: '被咬時噴出大量黏液，咬牠的魚會噎住麻痺，牠自己趁機溜走。要大上很多才吞得下。',
  },
}
