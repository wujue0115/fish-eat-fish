import type { RelicSite } from './sim/relics'

/**
 * 遠古記憶：碰到遺跡石碑時讀到的故事。三卷，各四段，每一卷的石碑散在不同的地方：
 * 淺海之卷在沉船與藍洞，洞窟之卷在洞窟深處，深淵之卷在熱泉、冷泉、鯨落與海溝。
 * 一塊石碑給你這一卷還沒讀過的下一段；讀完全部十二段，腔棘魚形態解鎖，深淵之母也會現身。
 */
export interface LoreChapter {
  site: RelicSite
  title: string
  /** 哪裡找得到這一卷的石碑。 */
  where: string
  fragments: readonly string[]
}

export const LORE: readonly LoreChapter[] = [
  {
    site: 'shallows',
    title: '淺海之卷',
    where: '沉船礁與藍洞的海底',
    fragments: [
      '很久很久以前，海還沒有名字，陽光第一次照進淺海，水裡亮起了第一點會動的光。',
      '那點光越游越大，牠吃掉比自己小的，躲開比自己大的。後來的每一條魚，都是這樣長大的。',
      '有一天，一艘從天上來的大東西沉進了海裡。魚群在它的骨架上住下，把它變成了一片新的礁。',
      '淺海的老魚說：往深處去吧。陽光照不到的地方，記得這片海所有的事。',
    ],
  },
  {
    site: 'caves',
    title: '洞窟之卷',
    where: '洞窟的深處（海蝕洞太淺，沒有石碑）',
    fragments: [
      '岩石底下還有另一片海。那裡沒有白天，也沒有晚上，只有水滴從鐘乳石落下的聲音。',
      '住在那裡的生物慢慢忘了光的樣子。牠們的眼睛不見了，卻學會了用全身去聽。',
      '在最暗的洞室裡，牆壁自己發著光。洞穴的魚說，那是很久以前沉睡的光，還沒有醒。',
      '洞窟的盡頭通往更深的地方。牠們說：去找海溝吧，那裡有一雙一直張著的眼睛。',
    ],
  },
  {
    site: 'abyss',
    title: '深淵之卷',
    where: '熱泉、冷泉、鯨落與超深淵海溝',
    fragments: [
      '在最深的黑暗裡，地底的熱從裂縫湧出來。沒有陽光的生命，就圍著這些熱泉長大。',
      '一頭鯨老了，沉到海底。牠的身體養活了整片深海好幾十年，什麼都沒有浪費。',
      '海溝的最底下，住著所有生命的母親。海裡的一切，最早都是從她身邊游出去的。',
      '她一直在等。等一條從最淺的海一路游下來、讀過所有記憶的魚，回來告訴她，這片海現在長什麼樣子。',
    ],
  },
]

export const LORE_TOTAL = LORE.reduce((n, c) => n + c.fragments.length, 0)

export function chapterOf(site: RelicSite): LoreChapter {
  return LORE.find((c) => c.site === site)!
}

/** 一段記憶的 id：卷的地點加上第幾段。 */
export function fragmentId(site: RelicSite, i: number): string {
  return `${site}-${i}`
}
