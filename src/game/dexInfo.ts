export interface DexInfo {
  /** 主要出沒的分區（ZONES 的索引）。 */
  zone: number
  desc: string
}

/** 圖鑑裡每種魚的分區與介紹文字，依魚種 key 對應。 */
export const DEX_INFO: Readonly<Record<string, DexInfo>> = {
  sardine: {
    zone: 0,
    desc: '成千上萬一起游的小魚，身體閃著銀光。單獨一條毫無威脅，是淺海裡最常見的一口點心，但魚群一散開就很難追。',
  },
  damsel: {
    zone: 0,
    desc: '在海草與珊瑚間打轉的小型魚，身上有醒目的條紋。游得不快，喜歡和同伴聚在一起。',
  },
  jack: {
    zone: 0,
    desc: '藍色背脊的快速泳者，成群在開闊水域巡游。比看起來更難追，一受驚就會一起轉向逃走。',
  },
  snapper: {
    zone: 0,
    desc: '淺海到暮光層之間的獨行獵手，紅色身體很好認。會盯上比自己小的魚，體型差不多時要特別小心。',
  },
  barracuda: {
    zone: 1,
    desc: '細長的身體像一支箭，是淺海速度最快的掠食者。爆發力驚人，但追久了也會累。',
  },
  grouper: {
    zone: 1,
    desc: '在海底徘徊的龐然大物，嘴巴大得驚人。平常游得很慢，卻能突然一口吞下靠太近的魚。',
  },
  'twilight-lantern': {
    zone: 1,
    desc: '住在光線漸暗的暮光層，身側排著一列發光點。成群出現時像一串移動的燈，深海獵手很愛牠們。',
  },
  shark: {
    zone: 1,
    desc: '暮光層的霸主，又快又有耐力。看到牠的影子時，最好先確定自己夠大，或者跑得夠快。',
  },
  glowfish: {
    zone: 2,
    desc: '午夜層以下的小型發光魚，全身散發青色微光。在一片漆黑中，牠們是少數看得見的食物。',
  },
  lanternmouth: {
    zone: 2,
    desc: '頭上掛著發光誘餌的深海獵手。會用光把好奇的小魚引到嘴邊，再一口吞下。',
  },
  leviathan: {
    zone: 3,
    desc: '只在最深的深淵出沒，體長超過二十公尺的傳說巨獸。能把牠當成食物的魚，大概還不存在。',
  },
}
