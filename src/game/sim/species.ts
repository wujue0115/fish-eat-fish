import { secondWave } from './fauna/lostSea2'
import { bankFauna } from './fauna/lostSea'
import { JURASSIC, CRETACEOUS } from './fauna/mesozoic'
import { DEVONIAN } from './fauna/devonian'
import { CAMBRIAN } from './fauna/cambrian'
import { Coastal } from './fauna/Coastal'
import { Benthic } from './fauna/Benthic'
import { PolarCaves } from './fauna/PolarCaves'
import { Abyss } from './fauna/Abyss'
import { REEF_HUNTERS } from './fauna/reefHunters'
import { BIRDS } from './fauna/birds'
import { realMotion } from './motion'
import { CAVES } from './fauna/caves'
import { CAVES_MORE } from './fauna/cavesMore'
import { CAVE_HUNTERS } from './fauna/caveHunters'
import { CAVE_GIANTS } from './fauna/caveGiants'
import { CEPHALOPODS } from './fauna/cephalopods'
import { CETACEANS } from './fauna/cetaceans'
import { CRUSTACEANS } from './fauna/crustaceans'
import { DEEP_SEA } from './fauna/deep'
import { DEEP_MORE } from './fauna/deepMore'
import { DEEP_MID } from './fauna/deepMid'
import { INVERTEBRATES } from './fauna/invertebrates'
import { ELASMO } from './fauna/elasmo'
import { LEGENDS } from './fauna/legends'
import { JELLIES } from './fauna/jellies'
import { MAMMALS } from './fauna/mammals'
import { MANGROVE } from './fauna/mangrove'
import { OCEAN } from './fauna/ocean'
import { PELAGIC } from './fauna/pelagic'
import { PENGUINS } from './fauna/penguins'
import { POLAR } from './fauna/polar'
import { RAYS } from './fauna/rays'
import { REEF } from './fauna/reef'
import { REEF_MORE } from './fauna/reefMore'
import { REPTILES } from './fauna/reptiles'
import { SHARKS } from './fauna/sharks'
import { TEMPERATE } from './fauna/temperate'
import { WRECK_REEF } from './fauna/wreckReef'
import { COLD, COOL, TEMPS, WARM } from './fauna/temps'
import { WRECK_HOLD } from './fauna/wreckHold'
import type { Def } from './fauna/types'
import { DEEP } from './constants'
import type { Biome } from './terrain'

export interface BodyShape {
  /** 半身高（相對於體長 1）。 */
  height: number
  /** 半身寬。 */
  width: number
  tail: number
  dorsal: number
  snout?: number
  /** 頭上的發光誘餌。 */
  lure?: boolean
  /** 身側發光點數量。 */
  photophores?: number
  /** 身上的花紋：直條、橫紋、斑點、背上的波浪紋、背部深色鞍斑。 */
  pattern?: 'bands' | 'stripes' | 'spots' | 'tiger' | 'saddle'
  patternColor?: number
  /** bands 的條數。 */
  bands?: number
  /** 細長的鰻形身體，背鰭一路連到尾巴。 */
  eel?: boolean
  /** 尾鰭形狀：分叉（預設）、新月、圓扇、尖尾。 */
  tailShape?: 'fork' | 'lunate' | 'round' | 'point'
  /** 高大的帆狀背鰭高度。 */
  sail?: number
  /** 背鰭與臀鰭往後拖長。 */
  finTrail?: number
  /** 身上的刺。 */
  spikes?: number
  /** 眼睛大小倍率。 */
  eyeScale?: number
  /** 沒有眼睛（洞穴魚）。 */
  eyeless?: boolean
  /** 下巴的發光觸鬚。 */
  barbel?: boolean
  /** 額頭隆起的程度（鬼頭刀、鸚哥魚的方頭）。 */
  brow?: number
  /** 腹部往下凸出的程度（銀斧魚的斧形肚子）。 */
  keel?: number
  /** 身體後半截像被切掉一樣（翻車魚），尾鰭換成一圈舵鰭。 */
  truncate?: boolean
  /** 圓球形的身體（河豚膨脹後）。 */
  ball?: boolean
  /** 鯊魚體型：上長下短的歪尾、鰓裂、往後掠的大胸鰭、嘴巴在吻部下方。 */
  shark?: boolean
  /** 吻部前方的長劍（旗魚）。 */
  bill?: number
  /** 第二背鰭（與對應的臀鰭）的高度；鮪魚的是長長的鐮刀形。 */
  dorsal2?: number
  /** 第二背鰭到尾巴之間的小離鰭數量（鮪魚、鯖魚）。 */
  finlets?: number
  /** 背鰭是一根根硬棘，棘的數量（石狗公、獅子魚、石斑）。 */
  spinyDorsal?: number
  /** 扇形的大胸鰭長度（獅子魚、石狗公）。 */
  fanPectoral?: number
  /** 鰭上有條紋。 */
  stripedFins?: boolean
  /** 沒有胸鰭（裸胸鯙）。 */
  noPectoral?: boolean
  /** 腹鰭拖成長絲（神仙魚）。 */
  pelvicTrail?: number
  /** 露在嘴外的尖牙長度（蝰魚、梭魚、燈籠巨口）。 */
  fangs?: number
  /** 頭頂的紅色冠羽長度（皇帶魚）。 */
  crest?: number
  /** 撐在海底的三根長鰭條長度（三腳魚）。 */
  tripod?: number
  /** 尾巴後面細長的鞭狀尾長度（銀鮫、寬咽魚、鼠尾鱈）。 */
  whip?: number
  /** 鰭尖的顏色（黑鰭礁鯊的黑色鰭尖）。 */
  finTip?: number
  /** 嘴巴大小倍率（畫出來的嘴縫長度）。 */
  mouth?: number
  /** 雙髻鯊的槌狀頭寬（左右各伸出多少）。 */
  hammer?: number
  /** 方方的箱形身體（箱魨）。 */
  boxy?: boolean
  /** 身體的大類，決定用哪一套模型與動作（預設是魚）。 */
  kind?: BodyKind
  /** 同一大類裡的變化，例如寄居蟹、箱水母、抹香鯨的方頭。 */
  variant?: Variant
  /** 海鳥的翼展（體長的倍數）。 */
  wingspan?: number
  /** 海鳥、企鵝的喙長；海鳥喙的顏色用 patternColor。 */
  beak?: number
  /** 鰭狀肢、腳、腕足或觸手的長度（體長的倍數）。 */
  limb?: number
  /** 螯的大小。 */
  claw?: number
  /** 觸角長度。 */
  antenna?: number
  /** 腕足、觸手或腳的數量（成對的算一對）。 */
  arms?: number
  /** 頭鰭、角之類往前伸的突起長度（鬼蝠魟的頭鰭、角箱魨的角）。 */
  horns?: number
  /** 眼睛後上方的色斑顏色（虎鯨的白色眼斑）。 */
  eyePatch?: number
}

/**
 * 模型的大類：
 * - fish：一般的魚（鯊魚、鰻也是）；flat：躺在海底的比目魚
 * - cetacean：鯨豚與海牛；seal：海豹、海獅、海象；penguin：企鵝；mammal：海獺、北極熊
 * - turtle：海龜；reptile：鱷魚、海鬣蜥
 * - ray：魟、鰩、鬼蝠魟
 * - squid：魷魚、烏賊；octopus：章魚；nautilus：鸚鵡螺；jelly：水母與其他膠質浮游生物
 * - crab：螃蟹、鱟、海蜘蛛；lobster：龍蝦、螳螂蝦；shrimp：蝦、磷蝦、等足類
 * - seahorse：海馬、海龍；bird：海鳥
 */
export type BodyKind =
  | 'fish'
  | 'flat'
  | 'cetacean'
  | 'seal'
  | 'penguin'
  | 'mammal'
  | 'turtle'
  | 'reptile'
  | 'ray'
  | 'squid'
  | 'octopus'
  | 'nautilus'
  | 'jelly'
  | 'crab'
  | 'lobster'
  | 'shrimp'
  | 'seahorse'
  | 'bird'

export type Variant =
  // 鯨豚
  | 'sperm'
  | 'baleen'
  | 'sirenian'
  // 海豹類
  | 'sealion'
  | 'walrus'
  // 哺乳類
  | 'otter'
  | 'bear'
  // 爬蟲類
  | 'croc'
  | 'iguana'
  | 'leatherback'
  // 魟
  | 'manta'
  | 'stingray'
  // 頭足類
  | 'cuttlefish'
  | 'vampire'
  | 'bigfin'
  | 'bobtail'
  | 'dumbo'
  // 水母
  | 'box'
  | 'manowar'
  | 'comb'
  | 'pyrosome'
  | 'lionsmane'
  // 甲殼類
  | 'hermit'
  | 'horseshoe'
  | 'seaspider'
  | 'spiny'
  | 'slipper'
  | 'mantis'
  | 'krill'
  | 'isopod'
  | 'amphipod'
  // 海馬
  | 'leafy'
  | 'pipefish'

/**
 * 魚種的特殊性質：
 * - puff：受威脅時膨脹成刺球，膨脹時吃不下去，咬下去的會被刺傷。
 * - venom：身上有毒刺，比牠大不到三倍就吃下去會中毒，變慢一陣子。
 * - shock：放電，把靠近的大魚電到麻痺。
 * - dash：盯上獵物、距離夠近時突然爆發衝刺。
 * - ambush：平常幾乎不動，等獵物靠近才突襲。
 * - lure：用發光的誘餌把小魚引過來。
 * - gulp：大嘴，可以吞下跟自己差不多大的獵物。
 * - leap：會躍出水面。
 * - glide：躍出水面後張開胸鰭滑翔很遠（飛魚）。
 * - filter：濾食，只吃很小的東西，對大魚無害（鯨鯊）。
 * - slime：被咬時噴出大量黏液，讓對方噎住麻痺，自己趁機逃走（盲鰻）。
 * - ink：被追時噴出墨汁，掠食者跟丟，自己趁機衝走（魷魚、章魚）。
 * - punch：被咬時用螯或捕肢重擊對方，打得對方受傷縮小（螳螂蝦、槍蝦）。
 */
export type Trait =
  | 'ink'
  | 'punch'
  | 'puff'
  | 'venom'
  | 'shock'
  | 'dash'
  | 'ambush'
  | 'lure'
  | 'gulp'
  | 'leap'
  | 'glide'
  | 'filter'
  | 'slime'

/** 圖鑑分類。 */
export type Group =
  | 'fish'
  | 'shark'
  | 'ray'
  | 'cephalopod'
  | 'crustacean'
  | 'jelly'
  | 'cetacean'
  | 'mammal'
  | 'penguin'
  | 'reptile'
  | 'bird'

export interface Species {
  key: string
  name: string
  group: Group
  /** 實際體長的範圍（公尺；水母是傘徑、章魚和螃蟹是展開的寬度）。 */
  length: readonly [number, number]
  /**
   * 遊戲裡的體型：由實際體長壓縮換算，最小的生物也看得見、最大的鯨魚也塞得進畫面。
   * size 是代表值（範圍的幾何中間），minSize～maxSize 是實際生成時的範圍。
   */
  size: number
  minSize: number
  maxSize: number
  /** 棲息深度範圍（公尺，正值）。 */
  minDepth: number
  maxDepth: number
  /**
   * 代表體型的個體衝刺時的遊戲速度（每秒幾個遊戲單位，一公尺 = 2 單位，和體型一樣的比例，
   * 畫面上每秒游幾個身長才會跟真實的一樣）。海鳥則是飛行速度（公尺/秒）。
   */
  speed: number
  /** 真實的衝刺速度（公尺/秒），圖鑑顯示用。 */
  burst: number
  /** 真實的巡游速度（公尺/秒）。 */
  cruise: number
  /** 轉彎半徑（身長的倍數）：越小越靈活。 */
  turnRadius: number
  school: boolean
  /** 會主動獵食比自己小的生物。 */
  hunter: boolean
  spawnWeight: number
  /** cave：只住在洞窟裡（不看深度）；air：海鳥，在海面上飛。 */
  habitat?: 'cave' | 'air'
  /** 允許出現的生態域；未指定時仍受 habitat 和生成水深限制。 */
  biomes?: readonly Biome[]
  /** 只在偏好的生態域出現。 */
  biomeOnly?: boolean
  /** 適合的海面水溫（°C，見 fauna/temps.ts）；null 是哪裡都能出現。 */
  temp: readonly [number, number] | null
  /** 海鳥俯衝入水能到的深度（公尺；遊戲裡最多衝到水下 6 公尺就浮上來）。 */
  dive?: number
  /** 海鳥吃得下的獵物最大遊戲體型（由實際體長換算）。 */
  maxPreySize?: number
  /** 底棲：貼著海床爬行或休息（螃蟹、比目魚、章魚）。 */
  bottom: boolean
  traits?: readonly Trait[]
  color: number
  belly: number
  fin: number
  /** 鰭與發光器的發光強度 0..1。 */
  glow: number
  body: BodyShape
  /** 圖鑑介紹：外觀、習性、棲地。 */
  look: string
  habit: string
  home: string
  /** 圖鑑分區（不給就依深度判斷）。 */
  zone?: number
  /** 活動的時段：night 夜行性、day 日行性，不給就是日夜都活動。 */
  active?: 'night' | 'day'
  /** 日夜垂直洄游：晚上浮到表層。 */
  migrate: boolean
  /** 傳說生物。 */
  legend: boolean
}

export { DEEP }

/**
 * 實際體長換成遊戲體型：完全照實際比例，不壓縮（30 公分 = 0.6、1 公尺 = 2、
 * 大白鯊約 11、藍鯨約 60），小魚、你、鯊魚和鯨魚的體型差距跟真實世界一樣。
 */
export function gameSize(len: number): number {
  return Math.round(len * 200) / 100
}

/** gameSize 的反函數：遊戲體型換回實際體長（公尺），介面顯示用。 */
export function realLength(size: number): number {
  return size / 2
}

/** 依 0..1 的隨機數，在物種的體長範圍內挑一個遊戲體型。 */
export function sizeAt(sp: Species, r: number): number {
  return sp.minSize + (sp.maxSize - sp.minSize) * r
}

const WARM_BIOMES: ReadonlySet<Biome> = new Set(['reef', 'mangrove', 'wreck', 'sargassum'])

/** 適合的海面水溫：明確寫了的照寫的，不然從生態域推（只住熱帶、冰海或海藻林的才推得出來）。 */
function tempOf(d: Def): readonly [number, number] | null {
  if (d.temp) return d.temp
  const listed = TEMPS[d.key]
  if (listed) return listed
  if (!d.biomes) return null
  const warm = d.biomes.some((b) => WARM_BIOMES.has(b))
  const ice = d.biomes.includes('ice')
  const kelp = d.biomes.includes('kelp')
  if (warm && !ice && !kelp) return WARM
  if (ice && !warm) return COLD
  if (kelp && !warm) return COOL
  return null
}

function define(d: Def): Species {
  const [lo, hi] = d.len
  const motion = realMotion(d.key, d.group, Math.sqrt(lo * hi), d.speed, d.biomes)
  return {
    key: d.key,
    name: d.name,
    group: d.group,
    length: d.len,
    size: gameSize(Math.sqrt(lo * hi)),
    minSize: gameSize(lo),
    maxSize: gameSize(hi),
    minDepth: d.depth[0],
    maxDepth: d.depth[1],
    speed: (d.group === 'bird' ? d.speed : motion.burst * 2) * PACE,
    burst: motion.burst,
    cruise: motion.cruise,
    turnRadius: motion.turnRadius,
    school: d.school ?? false,
    hunter: d.hunter ?? false,
    spawnWeight: d.w ?? 1.5,
    habitat: d.habitat,
    biomes: d.biomes,
    biomeOnly: d.biomeOnly,
    temp: tempOf(d),
    dive: d.dive,
    maxPreySize: d.maxPrey !== undefined ? gameSize(d.maxPrey) : undefined,
    bottom: d.bottom ?? false,
    traits: d.traits,
    color: d.color,
    belly: d.belly,
    fin: d.fin,
    glow: d.glow ?? 0,
    body: d.body,
    look: d.look,
    habit: d.habit,
    home: d.home,
    zone: d.zone,
    active: d.active,
    migrate: d.migrate ?? false,
    legend: d.legend ?? false,
  }
}

/**
 * 遊戲的節奏：所有生物（包含玩家）實際游的速度是真實速度的幾成。
 * 真實的魚以身長來看快得驚人，照真實速度在畫面上看起來太急躁。
 */
export const PACE = 0.7

const PLAYER: Def = {
  key: 'player',
  name: '你',
  group: 'fish',
  len: [1, 1],
  depth: [0, DEEP],
  speed: 8,
  hunter: true,
  w: 0,
  color: 0xff7a2f,
  belly: 0xffe0b0,
  fin: 0xff4d1a,
  body: { height: 0.2, width: 0.12, tail: 0.28, dorsal: 0.12 },
  look: '',
  habit: '',
  home: '',
}

export const PLAYER_SPECIES = 0

/** 圖鑑的編號就是這個順序。 */
export const SPECIES: readonly Species[] = [
  PLAYER,
  ...REEF,
  ...PELAGIC,
  ...SHARKS,
  ...RAYS,
  ...DEEP_SEA,
  ...CAVES,
  ...POLAR,
  ...CEPHALOPODS,
  ...CRUSTACEANS,
  ...JELLIES,
  ...CETACEANS,
  ...MAMMALS,
  ...PENGUINS,
  ...REPTILES,
  ...BIRDS,
  ...MANGROVE,
  ...REEF_MORE,
  ...WRECK_REEF,
  ...TEMPERATE,
  ...OCEAN,
  ...DEEP_MORE,
  ...INVERTEBRATES,
  ...ELASMO,
  // 傳說生物放在最後，原本的圖鑑編號都不變
  ...LEGENDS,
  // 之後新增的物種接在最後，前面的圖鑑編號才不會變
  ...WRECK_HOLD,
  ...CAVES_MORE,
  ...CAVE_HUNTERS,
  ...CAVE_GIANTS,
  ...DEEP_MID,
  ...REEF_HUNTERS,
  ...Abyss,
  ...PolarCaves,
  ...Benthic,
  ...Coastal,
  ...CAMBRIAN,
  ...DEVONIAN,
  ...JURASSIC,
  ...CRETACEOUS,
  ...bankFauna.flat(),
  ...secondWave.flat(),
].map(define)

export function hasTrait(sp: Species, t: Trait): boolean {
  return sp.traits?.includes(t) ?? false
}
