import { ITEM_KINDS, type ItemKind } from './sim/items'
import { PHENOMENON_KINDS } from './sim/phenomena'

/** 道具圖鑑的說明。 */
export const ITEM_INFO: Readonly<
  Record<ItemKind, { name: string; effect: string; where: string; note: string }>
> = {
  nutrient: {
    name: '營養團',
    effect: '12 秒內持續回體力（衝刺時也回），回一點血，長大一丁點',
    where: '到處都有，熱鬧的海比較多',
    note: '一團聚在一起發光的浮游生物。海裡大部分的生命，最後都要靠這些看不見的小東西養活。',
  },
  bubbles: {
    name: '氣泡串',
    effect: '十秒內游得比較快',
    where: '靠近海面的淺海、熱泉口',
    note: '從海底或熱泉冒上來的一串氣泡。順著氣泡往前衝，水的阻力好像都變小了。',
  },
  shell: {
    name: '空貝殼',
    effect: '背在身上 60 秒，擋下一次被咬；再撿一個時間疊加 60 秒（還是只擋一次）',
    where: '兩百公尺內的海底，躺在沙地或岩石上',
    note: '貝類死後留下的殼。寄居蟹、章魚都會借用空殼躲藏，你也可以。',
  },
  glowalgae: {
    name: '發光藻',
    effect: '三十秒內身邊亮起一大圈，比你小的魚會被光吸引游過來；可以疊加',
    where: '洞窟裡、兩百公尺以下的深海',
    note: '會發出冷光的藻類與渦鞭毛藻。被攪動時發出藍綠色的光，在黑暗的洞窟裡格外顯眼。',
  },
  air: {
    name: '氣穴',
    effect: '氧氣立刻補滿',
    where: '洞窟深處比較空曠的洞室，偶爾才有',
    note: '洞頂的凹處困住的一團空氣，被水流帶下來變成一顆晃動的大氣泡。潛水員在海水洞穴裡也會靠這種氣穴換氣。',
  },
}

/** 成就判斷需要的累積紀錄。 */
export interface Progress {
  /** 收集到的魚種數、稀有目擊數。 */
  species: number
  sighted: number
  /** 總共吃掉幾隻。 */
  eaten: number
  /** 到過的生態域。 */
  visited: readonly string[]
  /** 各種道具撿過幾次。 */
  items: Readonly<Partial<Record<ItemKind, number>>>
  /** 空貝殼擋下過幾次。 */
  guards: number
  /** 長到過的最大體長（公尺）、潛到過的最深（公尺）、最高分。 */
  maxLength: number
  maxDepth: number
  best: number
  /** 讀過的遠古記憶段數、看過幾種自然奇景、遇過幾種傳說生物、解鎖了幾種形態。 */
  lore: number
  wonders: number
  legends: number
  forms: number
  /** 打開過幾個沉船寶箱、開過哪幾種沉船的寶箱。 */
  chests: number
  chestKinds: number
}

export interface Achievement {
  id: string
  name: string
  desc: string
  icon: 'fish' | 'book' | 'ruler' | 'depth' | 'compass' | 'sparkle' | 'shield' | 'trophy'
  /** 目前進度與目標（顯示進度條）。 */
  goal: (p: Progress) => [number, number]
}

const CAVES = [
  'cave',
  'crystal',
  'cavern',
  'undersea',
  'lavatube',
  'icecave',
  'seacave',
  'glowcave',
]
const itemTotal = (p: Progress): number => Object.values(p.items).reduce((a, b) => a + (b ?? 0), 0)

export const ACHIEVEMENTS: readonly Achievement[] = [
  { id: 'eat1', name: '第一口', desc: '吃掉第一隻魚', icon: 'fish', goal: (p) => [p.eaten, 1] },
  {
    id: 'eat100',
    name: '小獵手',
    desc: '總共吃掉 100 隻',
    icon: 'fish',
    goal: (p) => [p.eaten, 100],
  },
  {
    id: 'eat1000',
    name: '大胃王',
    desc: '總共吃掉 1,000 隻',
    icon: 'fish',
    goal: (p) => [p.eaten, 1000],
  },
  {
    id: 'eat10000',
    name: '海洋饕客',
    desc: '總共吃掉 10,000 隻',
    icon: 'fish',
    goal: (p) => [p.eaten, 10000],
  },
  {
    id: 'dex25',
    name: '初級研究員',
    desc: '圖鑑收集 25 種',
    icon: 'book',
    goal: (p) => [p.species, 25],
  },
  {
    id: 'dex100',
    name: '海洋學者',
    desc: '圖鑑收集 100 種',
    icon: 'book',
    goal: (p) => [p.species, 100],
  },
  {
    id: 'dex250',
    name: '活的百科',
    desc: '圖鑑收集 250 種',
    icon: 'book',
    goal: (p) => [p.species, 250],
  },
  {
    id: 'rare1',
    name: '難得一見',
    desc: '親眼看到一次稀有生物',
    icon: 'sparkle',
    goal: (p) => [p.sighted, 1],
  },
  {
    id: 'rare5',
    name: '追蹤者',
    desc: '看過 5 種稀有生物',
    icon: 'sparkle',
    goal: (p) => [p.sighted, 5],
  },
  {
    id: 'len03',
    name: '站穩腳步',
    desc: '長到 30 公分',
    icon: 'ruler',
    goal: (p) => [p.maxLength * 100, 30],
  },
  { id: 'len1', name: '一公尺', desc: '長到 1 公尺', icon: 'ruler', goal: (p) => [p.maxLength, 1] },
  { id: 'len5', name: '大傢伙', desc: '長到 5 公尺', icon: 'ruler', goal: (p) => [p.maxLength, 5] },
  {
    id: 'len15',
    name: '深淵之王',
    desc: '長到 15 公尺',
    icon: 'ruler',
    goal: (p) => [p.maxLength, 15],
  },
  {
    id: 'dep200',
    name: '告別陽光',
    desc: '下潛到 200 公尺',
    icon: 'depth',
    goal: (p) => [p.maxDepth, 200],
  },
  {
    id: 'dep1000',
    name: '午夜之境',
    desc: '下潛到 1,000 公尺',
    icon: 'depth',
    goal: (p) => [p.maxDepth, 1000],
  },
  {
    id: 'dep4000',
    name: '深淵',
    desc: '下潛到 4,000 公尺',
    icon: 'depth',
    goal: (p) => [p.maxDepth, 4000],
  },
  {
    id: 'biome5',
    name: '旅人',
    desc: '到過 5 個生態域',
    icon: 'compass',
    goal: (p) => [p.visited.length, 5],
  },
  {
    id: 'biome15',
    name: '環遊海洋',
    desc: '到過 15 個生態域',
    icon: 'compass',
    goal: (p) => [p.visited.length, 15],
  },
  {
    id: 'caves3',
    name: '洞穴探險家',
    desc: '到過 3 種不同的洞窟',
    icon: 'compass',
    goal: (p) => [p.visited.filter((b) => CAVES.includes(b)).length, 3],
  },
  {
    id: 'undersea',
    name: '地心之海',
    desc: '找到地底海',
    icon: 'compass',
    goal: (p) => [p.visited.includes('undersea') ? 1 : 0, 1],
  },
  {
    id: 'bluehole',
    name: '藍色深淵',
    desc: '游進藍洞',
    icon: 'compass',
    goal: (p) => [p.visited.includes('bluehole') ? 1 : 0, 1],
  },
  {
    id: 'item1',
    name: '撿到寶',
    desc: '撿到第一個道具',
    icon: 'sparkle',
    goal: (p) => [itemTotal(p), 1],
  },
  {
    id: 'item50',
    name: '拾荒者',
    desc: '總共撿到 50 個道具',
    icon: 'sparkle',
    goal: (p) => [itemTotal(p), 50],
  },
  {
    id: 'itemall',
    name: '道具收藏家',
    desc: '每一種道具都撿過',
    icon: 'sparkle',
    goal: (p) => [Object.values(p.items).filter((n) => (n ?? 0) > 0).length, ITEM_KINDS.length],
  },
  {
    id: 'guard',
    name: '好險！',
    desc: '靠空貝殼逃過一劫',
    icon: 'shield',
    goal: (p) => [p.guards, 1],
  },
  {
    id: 'lore4',
    name: '解讀者',
    desc: '讀到 4 段遠古記憶',
    icon: 'book',
    goal: (p) => [p.lore, 4],
  },
  {
    id: 'loreall',
    name: '海的記憶',
    desc: '讀完全部 12 段遠古記憶',
    icon: 'book',
    goal: (p) => [p.lore, 12],
  },
  {
    id: 'wonder1',
    name: '大開眼界',
    desc: '親眼看到一次自然奇景',
    icon: 'sparkle',
    goal: (p) => [p.wonders, 1],
  },
  {
    id: 'wonderall',
    name: '見證者',
    desc: `${PHENOMENON_KINDS.length} 種自然奇景都看過`,
    icon: 'sparkle',
    goal: (p) => [p.wonders, PHENOMENON_KINDS.length],
  },
  {
    id: 'legend1',
    name: '傳說是真的',
    desc: '遇到一隻傳說生物',
    icon: 'sparkle',
    goal: (p) => [p.legends, 1],
  },
  {
    id: 'legendall',
    name: '傳說獵人',
    desc: '六隻傳說生物都遇過',
    icon: 'trophy',
    goal: (p) => [p.legends, 6],
  },
  {
    id: 'chest1',
    name: '尋寶人',
    desc: '打開一個沉船寶箱',
    icon: 'compass',
    goal: (p) => [p.chests, 1],
  },
  {
    id: 'chestkinds',
    name: '船艙探險家',
    desc: '貨輪和古帆船的寶箱都打開過',
    icon: 'compass',
    goal: (p) => [p.chestKinds, 2],
  },
  {
    id: 'chest10',
    name: '沉船獵人',
    desc: '總共打開 10 個沉船寶箱',
    icon: 'trophy',
    goal: (p) => [p.chests, 10],
  },
  {
    id: 'forms4',
    name: '千變萬化',
    desc: '解鎖 4 種形態',
    icon: 'fish',
    goal: (p) => [p.forms, 4],
  },
  {
    id: 'score1e4',
    name: '一萬分',
    desc: '單局拿到 10,000 分',
    icon: 'trophy',
    goal: (p) => [p.best, 10000],
  },
  {
    id: 'score1e5',
    name: '十萬分',
    desc: '單局拿到 100,000 分',
    icon: 'trophy',
    goal: (p) => [p.best, 100000],
  },
]

export function achieved(a: Achievement, p: Progress): boolean {
  const [now, goal] = a.goal(p)
  return now >= goal
}
