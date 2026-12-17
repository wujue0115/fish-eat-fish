import { faultAt, FAULT_DEPTH, SHAFT_X, SHAFT_DEPTH } from './sim/fault'
import { surveyRoutes } from './sim/ancientSurvey'
import { legacyOffsets, regions } from './sim/lostSea'
import { fossils, type Passage } from './sim/fossils'
import { coverLevel } from './sim/kelp'
import { bonusSize, habitatFactor } from './sim/growth'
import { Sfx, type EerieKind, type MoodName } from './audio'
import type { ItemKind } from './sim/items'
import { Controls } from './input/controls'
import { MobileFrames } from './mobileFrames'
import { GameRenderer } from './render/renderer'
import { clamp } from './sim/math'
import { PLAYER_SPECIES, realLength, SPECIES } from './sim/species'
import { clockText } from './sim/daylight'
import { SNOW_TEMP, weatherName, type WeatherKind } from './sim/weather'
import { routes, type Route } from './sim/expedition'
import { growthCapAt, threatOf } from './sim/threat'
import {
  BIOME_NAMES,
  biomeHere,
  floorY,
  getMapSeed,
  inCave,
  setMapSeed,
  surfaceTemp,
  waterTemp,
  wreckAt,
  wreckChest,
  wrecksIn,
  type WreckKind,
  setSpawnPoint,
  SPAWN_POINT,
  zoneIndexAt,
  type Biome,
  caveDarkness,
  waterSpan,
} from './sim/terrain'
import {
  PLAYER_START_SIZE,
  attackRange,
  STARE_TIME,
  screenHalfWidth,
  sonarRange,
  SPAWN_SHIELD,
  giveGuard,
  World,
  type Fish,
  type PlayerInput,
} from './sim/world'
import { formOf, SKILL_INFO, type FormId, type Mods, type Skill } from './sim/forms'
import { computeMods, offerPerks, restorePerkStage, PERK_LENGTHS, type PerkId } from './sim/perks'
import { researchOf, type Research } from './meta'
import { applyUpgrades, HEADSTART_SIZE, type SupplyId, type UpgradeLevels } from './shop'
import { GLOW_TIME } from './sim/items'
import { findOrigin, type OriginId } from './sim/origins'
import { relicsIn, type RelicSite } from './sim/relics'
import { cellKey, EXPLORE_CELL, fromColumns, revealAround } from './explore'
import { VITAL_MAX, VITAL_STEP, vitalsIn, type VitalKind } from './sim/vitals'
import { clamCenter, clamsIn } from './sim/clams'
import { HYPOXIA_KILLER, springsIn } from './sim/oxygen'
import { hoardsIn } from './sim/hoards'
import { VITAL_INFO } from './vitalInfo'
import { PHENOMENON_INFO, type PhenomenonKind } from './sim/phenomena'
import { LEGEND_RULES } from './sim/legends'

/** 撿到道具時的提示。 */
const ITEM_NOTICE: Readonly<Record<ItemKind, string>> = {
  nutrient: '營養團加速成長，12 秒內持續回體力',
  bubbles: '乘上急流，加速 10 秒！',
  shell: '背上空貝殼：60 秒內可以擋下一次被咬，多撿幾個時間會疊加',
  glowalgae: '沾上發光藻：身邊亮起來，小魚會被光吸引游過來',
  air: '吸入氧氣泡，氧氣補滿了！',
}
/** 撞開巨蚌、寶箱、寶藏時的提示。 */
const CRACK_NOTICE: Readonly<Record<'clam' | 'chest' | 'hoard', string>> = {
  clam: '巨蚌被撞開了！游過去拿珍珠',
  chest: '寶箱的蓋子彈開了！游過去拿寶物',
  hoard: '寶藏打開了！游過去拿珍珠',
}
/** 道具在雷達上的顏色。 */
const ITEM_SONAR: Readonly<Record<ItemKind, string>> = {
  nutrient: '#d8ff6a',
  bubbles: '#ffda65',
  shell: '#ffd9a8',
  glowalgae: '#5effd0',
  air: '#9fe4ff',
}

/** 第一次抵達一個生態域的獎勵分數。 */
const FIRST_VISIT_SCORE = 100

export interface HudState {
  growthRate: number
  recentGain: number
  journal?: string
  localDepth?: number
  surveyJournal?: string
  fossilJournal?: string
  guide?: string
  route?: Route
  /** 在圖鑑集滿的生態域裡（專精加成）。 */
  mastery: boolean
  /** 這一局的形態與技能：技能名稱（沒有技能是空字串）、冷卻剩幾成（0 是好了）。 */
  skill: string
  skillCd: number
  size: number
  score: number
  kills: number
  depth: number
  zone: number
  /** 在洞窟裡。 */
  cave: boolean
  /** 在沉船的船艙裡。 */
  wreck: boolean
  /** 目前所在的生態域名稱。 */
  biome: string
  /** 所在位置的水溫（°C）。 */
  temp: number
  /** 天氣。 */
  weather: WeatherKind
  weatherName: string
  /** 時刻「06:30」與是不是夜裡。 */
  clock: string
  night: boolean
  stamina: number
  /** 體力用光了，還不能衝刺。 */
  tired: boolean
  /** 血量 0..1。 */
  hp: number
  /** 血量與體力的上限（一開始都是 100）。 */
  hpMax: number
  staminaMax: number
  /** 氧氣 0..1：洞窟深處的乏氧水裡會用掉（滿的時候 HUD 不顯示）。 */
  oxygen: number
  /** 有吃得下你的大魚正在注視你（你在牠看得到的範圍內，牠正面朝著你）。 */
  threat: boolean
  /** 牠已經盯上你、正在追。 */
  chased: boolean
  /** 掠食者在畫面外時，畫面邊緣的警示箭頭（0..1 的畫面位置與指向角度）；在畫面內就是 null。 */
  threatArrow: { x: number; y: number; angle: number } | null
  shield: boolean
  /** 道具效果：急流加速、背著的空貝殼、發光藻各剩幾秒（0 是沒有）。 */
  haste: number
  vigor: number
  guard: number
  shelter?: string
  glow: number
  /** 中毒中（變慢、不能衝刺），與中毒還剩幾成（0..1，畫面邊緣的紫色跟著慢慢淡掉）。 */
  poison: boolean
  poisonLeft: number
  /** 中毒還剩幾秒。 */
  poisonTime: number
  /** 麻痺中（無法控制）。 */
  stun: boolean
  /** 每秒畫面數（開發模式顯示，用來判斷卡頓是不是效能不足）。 */
  fps: number
}

export interface DeathInfo {
  killer: string
  score: number
  kills: number
  size: number
  /** 這一局的形態、選過的演化天賦、讀到的遠古記憶數。 */
  form: FormId
  perks: PerkId[]
  relics: number
}

/** 出發前的準備：這一局的形態與出生地。 */
export interface Loadout {
  form: FormId
  origin: OriginId
}

/** 遠古遺跡在地圖上的標記。 */
export interface MapRelic {
  id: number
  x: number
  y: number
  site: RelicSite
  taken: boolean
}

/** 探索地圖需要的資料。 */
export interface MapData {
  fault?: { x: number; y: number; confirmed: boolean }
  lostRegions?: number[]
  /** 探索過的格子（水平、深度都是 EXPLORE_CELL 公尺一格，見 explore.ts 的 cellKey）。 */
  explored: ReadonlySet<number>
  cell: number
  player: { x: number; y: number }
  home: { x: number; y: number }
  relics: readonly MapRelic[]
  /** 這一局看過自然奇景的地方。 */
  wonders: readonly { x: number; y: number; kind: PhenomenonKind }[]
}

export interface GameHooks {
  onHud(hud: HudState): void
  onDeath(info: DeathInfo): void
  /** 第一次吃到某個魚種：收進圖鑑。 */
  onDiscover?(species: number, sighted?: boolean): void
  /** 進入某個生態域（停留一下才算），回傳是不是第一次到這裡（第一次有獎勵）。 */
  onEnterBiome?(biome: Biome): boolean
  /** 撿到道具。 */
  onItem?(kind: ItemKind): void
  /** 背著的空貝殼擋下了一次被咬。 */
  onGuard?(): void
  /** 玩家吃掉了某個魚種。 */
  onEat?(species: number): boolean
  /** 畫面上方的警告提示（被刺傷、中毒、麻痺）。 */
  /** hurt：受傷的提示（畫面邊緣閃紅光）。 */
  onNotice?(text: string, hurt?: boolean): void
  /** 探索的提示（例如這一帶的魚太小了，該往外游）。 */
  onTip?(text: string): void
  /** 每隔幾秒存一次進度（死掉時傳 null，清掉存檔）。 */
  onSave?(save: RunSave | null): void
  /**
   * 長到門檻了：從這幾個演化天賦裡選一個（遊戲暫停，選完呼叫 choosePerk）。
   * length 是門檻的體長（公尺），0 是出發前的起始天賦；rerolls 是這一局還能重抽幾次。
   */
  onPerkOffer?(offer: PerkId[], length: number, rerolls: number): void
  /** 碰到遠古遺跡：回傳畫面上的提示。 */
  onRelic?(site: RelicSite): void
  /** 打開了沉船寶箱。 */
  onChest?(kind: WreckKind): void
  /** 撞開了海底的巨蚌。 */
  onClam?(): void
  /** 打開了洞窟深處的寶藏，裡面有幾顆珍珠。 */
  onExpedition?(pearls: number, label: string): void
  onHoard?(pearls: number): void
  /** 撿到永久道具（赤心珊瑚、海流結晶）。 */
  onVital?(kind: VitalKind): void
  /** 自然奇景開始了。 */
  onPhenomenon?(kind: PhenomenonKind): void
  /** 傳說生物現身。 */
  onLegend?(species: number): void
}

/** 一局遊戲的存檔：重新整理頁面後可以從這裡繼續。 */
export interface RunSave {
  x: number
  y: number
  size: number
  hp: number
  score: number
  kills: number
  /** 世界時間（決定日夜）。 */
  time: number
  /** 這一局的地圖種子（舊存檔沒有，就是原本的地圖 0）。 */
  passage?: Passage
  mapSeed?: number
  /** 形態、演化天賦、出生點（舊存檔沒有就是小橘魚、沒有天賦、珊瑚礁）。 */
  form?: FormId
  perks?: PerkId[]
  /** 已經過了幾個天賦門檻、這一局還能重抽幾次。 */
  perkStage?: number
  perkSchedule?: number
  rerolls?: number
  home?: { x: number; y: number }
  /** 舊存檔：只記了水平方向探索過的格子，存成 [起, 迄, 起, 迄……] 的區段。 */
  explored?: number[]
  surveyRoute?: keyof typeof surveyRoutes
  observations?: string[]
  ancientChallenges?: number[]
  /** 探索過的格子（含深度，見 explore.ts 的 cellKey），一樣存成區段。 */
  lostSeaCells?: number[]
  visitedRegions?: number[]
  jurassicCells?: number[]
  cretaceousCells?: number[]
  devonianCells?: number[]
  ancientCells?: number[]
  exploredCells?: number[]
  /** 這一局碰過的遺跡、看過的遺跡、出現過的傳說生物。 */
  relicsTaken?: number[]
  relicsSeen?: MapRelic[]
  /** 這一局打開過的沉船寶箱（沉船編號）、撿走的永久道具。 */
  chestsTaken?: number[]
  vitalsTaken?: number[]
  /** 這一局撞開過的巨蚌。 */
  clamsTaken?: number[]
  /** 這一局打開過的洞窟寶藏。 */
  expedition?: {
    studied: string[]
    clues: [string, { x: number; y: number }[]][]
    route: Route
  }
  hoardsTaken?: number[]
  legends?: string[]
  wonders?: { x: number; y: number; kind: PhenomenonKind }[]
}

/** 把探索過的格子壓成區段。 */
function packCells(cells: ReadonlySet<number>): number[] {
  const sorted = [...cells].sort((a, b) => a - b)
  const out: number[] = []
  for (const c of sorted) {
    if (out.length && out[out.length - 1] === c - 1) out[out.length - 1] = c
    else out.push(c, c)
  }
  return out
}

function unpackCells(ranges: readonly number[] | undefined, into: Set<number>): void {
  if (!Array.isArray(ranges)) return
  for (let i = 0; i + 1 < ranges.length; i += 2) {
    const start = ranges[i]!,
      end = ranges[i + 1]!
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || end < start) continue
    for (let c = start; c <= end && c - start < 100000; c++) into.add(c)
  }
}

/** 新的一局用的地圖種子。 */
function randomMapSeed(): number {
  return 1 + Math.floor(Math.random() * 1_000_000)
}

/** 中毒最長的秒數（吃到有毒的魚）：畫面邊緣的紫色從這裡開始淡掉。 */
const POISON_FULL = 5

/** 自動存檔的間隔（秒）。 */
const SAVE_EVERY = 5

/** 受傷時的提示文字。 */
const HURT_TEXT = {
  spike: (name: string) => `被${name}的刺扎傷了！`,
  venom: (name: string) => `被${name}的毒螫到了！中毒變慢`,
  shock: (name: string) => `被${name}電到了！暫時麻痺`,
  slime: (name: string) => `被${name}的黏液噎住了！`,
  punch: (name: string) => `被${name}一拳打中！`,
  bump: (name: string) => `撞到${name}受傷了！小心牠的嘴`,
  bite: (name: string) => `被${name}咬了一大口！快逃`,
} as const

const LOCAL_ID = 'local'

const DEFAULT_LOADOUT: Loadout = { form: 'classic', origin: 'reef' }

/** 發動技能時的提示。 */
const SKILL_NOTICE: Readonly<Record<Skill, string>> = {
  puff: '鼓起來了！咬你的會被刺傷',
  ink: '噴墨！掠食者看不到你了',
  shock: '放電！附近的生物都麻了',
}

/** 每個生態域的背景音樂；深海生態域的上層還是暮光層的音樂。 */
const BIOME_MOOD: Record<Biome, MoodName> = {
  reef: 'shallow',
  meadow: 'shallow',
  sand: 'shallow',
  kelp: 'kelp',
  rocky: 'kelp',
  mangrove: 'mangrove',
  wreck: 'wreck',
  ocean: 'ocean',
  sargassum: 'sargassum',
  ice: 'ice',
  slope: 'twilight',
  sponge: 'twilight',
  coldcoral: 'coldcoral',
  plain: 'abyss',
  vents: 'vents',
  seep: 'seep',
  whalefall: 'whalefall',
  hadal: 'hadal',
  bluehole: 'twilight',
  cave: 'cave',
  crystal: 'crystal',
  cavern: 'cavern',
  undersea: 'cavern',
  lavatube: 'cave',
  icecave: 'ice',
  seacave: 'cave',
  glowcave: 'crystal',
  wreckhold: 'wreck',
}
const DEEP_BIOMES: ReadonlySet<Biome> = new Set(['plain', 'vents', 'seep', 'whalefall', 'hadal'])

/** 洞窟裡黑到這個程度（caveDarkness），音樂就換成恐怖的。 */
const DREAD_DARK = 0.55
/** 晶洞、螢光洞再暗也閃閃發光，沉船艙有自己的音樂：不換。 */
const BRIGHT_CAVES: ReadonlySet<Biome> = new Set(['crystal', 'glowcave', 'wreckhold'])

/** 洞穴深處每隔多久（秒）傳來一次怪聲。 */
const EERIE_GAP: readonly [number, number] = [22, 50]
/** 怪聲有多少機率配一句提示（不是每次都說，才不會變成例行公事）。 */
const EERIE_TIP = 0.45
/** 洞穴裡的怪聲與它的提示；side 是「左邊」或「右邊」。 */
const EERIE_TEXT: Record<Exclude<EerieKind, 'heartbeat'>, readonly ((side: string) => string)[]> = {
  knock: [
    (side) => `${side}的岩壁裡傳來一下、一下的敲擊聲……`,
    () => '咚……咚……咚。聲音停了，又響了一次',
  ],
  whisper: [
    () => '好像有什麼在耳邊低語……回頭卻什麼都沒有',
    (side) => `${side}的黑暗裡，有聽不懂的細碎聲音`,
  ],
  moan: [() => '洞穴深處傳來一聲很長、很長的低鳴', () => '整個洞好像在呻吟，水都跟著震了一下'],
  scrape: [
    (side) => `有什麼東西刮過岩石，從${side}慢慢拖過去`,
    () => '岩石摩擦的聲音……是什麼在通道裡爬？',
  ],
  breath: [
    (side) => `${side}忽然冒出一大串氣泡，像有什麼在吐氣`,
    () => '背後的水流動了一下，好像有東西剛剛游過',
  ],
}
const EERIE_KINDS = Object.keys(EERIE_TEXT) as Exclude<EerieKind, 'heartbeat'>[]
/** 吃得下你、大你兩倍以上的東西在這個距離內（但多半還在畫面外），心跳會加快。 */
const LURK_RANGE: readonly [number, number] = [30, 90]
const LURK_COOLDOWN = 60

/** 長到過第幾個 25 公分。 */
function growStepsOf(size: number): number {
  return Math.min(GROW_MAX_STEPS, Math.floor(realLength(size) / GROW_EVERY + 1e-6))
}

function moodFor(biome: Biome, depth: number, dark = 0): MoodName {
  // 洞窟深處（光照不到的地方）：很深的大洞室和地底海是 depths，其他是 dread
  if (dark >= DREAD_DARK && !BRIGHT_CAVES.has(biome))
    return (biome === 'cavern' || biome === 'undersea') && depth > 300 ? 'depths' : 'dread'
  if (DEEP_BIOMES.has(biome) && depth < 600) return 'twilight'
  return BIOME_MOOD[biome]
}

/** 雷達上各種生物的顏色：只分兩種，紅色是吃得下你的，其他都是白色。 */
/** 雷達上吃得下你的是紅點，其他都是白點。 */
const SONAR_WHITE = 'rgba(255, 255, 255, 0.92)'
const SONAR_RED = '#ff4a4a'
const SONAR_CHEST = '#ffd76a'
const STEP = 1 / 60

/**
 * 長大的加成：每長 25 公分，血量上限 +15、體力上限 +10（最多算到 15 公尺）。
 * 2 公尺是 +120 / +80，4 公尺 +240 / +160，15 公尺 +900 / +600。
 */
const GROW_EVERY = 0.25
const GROW_MAX_STEPS = 60
const GROW_HP = 15
const GROW_STAMINA = 10

/** 超過這一帶成長上限的幾倍（成長已經明顯變慢），而且持續幾秒，才提示往別處去。 */
const STUCK_OVER = 1.15
const STUCK_TIME = 20
/** 雷達上事件方向提示顯示多久（毫秒）。 */
const EVENT_HINT_MS = 3000

export class Game {
  world = new World(Math.floor(Math.random() * 2 ** 31))
  readonly renderer: GameRenderer
  readonly controls: Controls
  readonly sfx = new Sfx()

  private active = false
  private raf = 0
  private readonly mobile?: MobileFrames
  private last = 0
  private acc = 0
  /** 已經收進圖鑑（吃過）的魚種。 */
  private readonly unlocked = new Set<number>([PLAYER_SPECIES])
  private wasThreat = false
  /** 目前所在、已經宣告過的生態域。 */
  private biome: Biome | null = null
  /** 剛游進、還在確認的生態域（停留一秒半才算進入，在邊界來回不會一直跳）。 */
  private pendingBiome: Biome | null = null
  private pendingFor = 0
  /** 上次檢查時是不是晚上（天黑、天亮時提示一次）。 */
  private wasNight: boolean | null = null
  /** 下次可以再提示「往外探索」的倒數（秒）。 */
  private exploreTipIn = 20
  /** 已經長不太大的狀態持續了幾秒。 */
  private stuckFor = 0
  private wasBoost = false
  private birdTimer = 0
  private lastSize = 1
  private fps = 60
  private hudTimer = 0
  private recentGain = 0
  private gainUntil = 0
  private sonar: HTMLCanvasElement | null = null
  /** 雷達上短暫指出的事件方向（鯨落、沙丁魚風暴、傳說生物⋯⋯）：位置與消失的時間。 */
  private eventHint: { x: number; y: number; until: number } | null = null
  private lastFish: Fish | undefined
  private readonly inputs = new Map<string, PlayerInput>()
  private saveTimer = SAVE_EVERY
  /** 暫停（選演化天賦、看地圖時）：海不動，畫面照畫。 */
  private paused = false
  private pauseReasons = new Set<string>()
  private loadout: Loadout = DEFAULT_LOADOUT
  /** 這一局選過的演化天賦，與正在等玩家選的。 */
  private perks: PerkId[] = []
  private offer: PerkId[] | null = null
  /** 正在選的天賦是哪個門檻（體長，0 是出發前）。 */
  private offerLength = 0
  /** 已經過了幾個天賦門檻（起始天賦不算）。 */
  private perkStage = 0
  /** 這一局長到過第幾個 25 公分（縮水了也不會變少）。 */
  private growSteps = 0
  /** 研究員等級給的能力，與這一局還能重抽幾次。 */
  private research: Research = researchOf(0)
  /** 商店買的永久升級。 */
  private upgrades: UpgradeLevels = {}
  private rerolls = 0
  /** 圖鑑集滿的生態域（專精）。 */
  private mastered: ReadonlySet<Biome> = new Set()
  /** 探索過的格子、看過的遺跡、看過的自然奇景。 */
  private get currentExplored() {
    return this.world.trail.passage ? this.ancientExplored : this.explored
  }
  private readonly ancientExplored = new Set<number>()
  private readonly explored = new Set<number>()
  /** 上次記錄探索範圍時的位置。 */
  private revealedMap?: Set<number>
  private readonly revealedAt = { x: Infinity, y: Infinity }
  private readonly relicsSeen = new Map<number, MapRelic>()
  private wonders: { x: number; y: number; kind: PhenomenonKind }[] = []
  private loreComplete = false
  /** 遺跡進到雷達範圍時提示一次。 */
  private relicTipFor = -1
  /** 撿過幾個永久道具。 */
  private vitality: Record<VitalKind, number> = { heart: 0, current: 0 }
  /** 提示過的永久道具。 */
  private readonly vitalTips = new Set<number>()
  /** 最近提示過的沉船寶箱（沉船編號）。 */
  private chestTipFor = -1
  /** 提示過怎麼打開巨蚌了沒（一局只講一次）。 */
  private clamTipped = false
  /** 缺氧與湧流口的提示（一局各講一次）。 */
  private springTipped = false
  private oxygenTipped = false
  /** 最近提示過的洞窟寶藏。 */
  private hoardTipFor = -1

  constructor(
    canvas: HTMLCanvasElement,
    private readonly hooks: GameHooks,
    lowPower = false,
    /** 首頁背後的海用哪張地圖：有存檔就用存檔的，繼續時才不用換。 */
    mapSeed = randomMapSeed(),
  ) {
    setMapSeed(mapSeed)
    this.world.trail.read()
    if (lowPower) this.mobile = new MobileFrames()
    this.renderer = new GameRenderer(canvas, lowPower)
    this.controls = new Controls(canvas)
    this.world.addPlayer(LOCAL_ID)
    this.world.step(STEP)
    this.raf = requestAnimationFrame(this.frame)
  }

  /** 這一局的能力倍率：形態、天賦，加上商店的永久升級。 */
  /** 撿滿的永久道具種類告訴世界：碰到也不撿。 */
  private markVitalFull(): void {
    const full = new Set<VitalKind>()
    for (const k of ['heart', 'current'] as const) if (this.vitality[k] >= VITAL_MAX) full.add(k)
    this.world.vitalFull = full
  }

  private mods(form: FormId, perks: readonly PerkId[]): Mods {
    const m = applyUpgrades(computeMods(form, perks), this.upgrades)
    m.maxHp += VITAL_STEP * this.vitality.heart
    m.maxStamina += VITAL_STEP * this.vitality.current
    // 每長 25 公分，血量和體力的上限各加固定的量
    m.maxHp += GROW_HP * this.growSteps
    m.maxStamina += GROW_STAMINA * this.growSteps
    return m
  }

  /**
   * 撿過幾個永久道具（血量、體力的上限）。正在玩的話馬上換上新的上限，
   * 目前的血量和體力保持一樣多（不是一樣的比例）。
   */
  setVitality(v: Readonly<Record<VitalKind, number>>): void {
    this.vitality = { heart: v.heart, current: v.current }
    this.markVitalFull()
    const f = this.world.playerFish(LOCAL_ID)
    if (!f?.alive || !f.mods) return
    const next = this.mods(this.loadout.form, this.perks)
    f.hp = Math.min(1, (f.hp * f.mods.maxHp) / next.maxHp)
    f.stamina = Math.min(1, (f.stamina * f.mods.maxStamina) / next.maxStamina)
    f.mods = next
  }

  /** 商店的永久升級（下一次算能力時生效）。 */
  setUpgrades(lv: UpgradeLevels): void {
    this.upgrades = { ...lv }
  }

  /** 從選單進入遊戲。supplies 是從商店帶出門的補給。 */
  begin(loadout: Loadout = this.loadout, supplies: readonly SupplyId[] = []): void {
    void this.sfx.resume().then(() => this.sfx.open())
    // 重新開始：換一片新的海（新的地形、新的一群生物），在選好的出生地放一條小魚
    this.freshSea(randomMapSeed(), loadout)
    const f = this.world.playerFish(LOCAL_ID)!
    f.shield = SPAWN_SHIELD
    // 研究員等級：背著空貝殼出發、出發前先挑一個天賦
    if (this.research.startShell) giveGuard(f)
    this.rerolls = this.research.rerolls
    // 商店的補給
    if (supplies.includes('shell')) giveGuard(f)
    if (supplies.includes('glow')) f.glowTime = GLOW_TIME
    if (supplies.includes('reroll')) this.rerolls++
    if (supplies.includes('headstart')) f.size = HEADSTART_SIZE
    this.active = true
    this.controls.enabled = true
    if (this.research.startPerk) this.offerNow(0)
  }

  respawn(loadout: Loadout = this.loadout, supplies: readonly SupplyId[] = []): void {
    this.begin(loadout, supplies)
  }

  /** 從存檔繼續：回到存檔時的位置、體型、血量、分數和時刻。 */
  resume(save: RunSave): void {
    void this.sfx.resume().then(() => this.sfx.open())
    // 回到存檔那一局的海
    const loadout: Loadout = { form: save.form ?? 'classic', origin: 'reef' }
    if ((save.mapSeed ?? 0) !== getMapSeed()) this.freshSea(save.mapSeed ?? 0, loadout)
    this.resetJourney()
    this.loadout = loadout
    const home = save.home ?? { x: 0, y: -8 }
    setSpawnPoint(home.x, home.y)
    this.perks = [...(save.perks ?? [])]
    this.perkStage = restorePerkStage(
      realLength(save.size),
      save.perkStage ?? this.perks.length,
      save.perkSchedule,
    )
    this.growSteps = growStepsOf(save.size)
    this.rerolls = save.rerolls ?? 0
    this.offer = null
    this.ancientExplored.clear()
    this.explored.clear()
    this.revealedAt.x = this.revealedAt.y = Infinity
    this.world.survey.challenges.restore(
      Array.isArray(save.ancientChallenges) ? save.ancientChallenges : [],
    )
    this.world.survey.restore(Array.isArray(save.observations) ? save.observations : [])
    this.world.survey.visited.clear()
    if (Array.isArray(save.visitedRegions))
      for (const id of save.visitedRegions)
        if (Number.isInteger(id) && regions[id]) this.world.survey.visited.add(id)
    if (Array.isArray(save.lostSeaCells)) unpackCells(save.lostSeaCells, this.ancientExplored)
    else {
      // Legacy maps all used x=0. Shift each set of cells to its new centre.
      const old = [save.ancientCells, save.devonianCells, save.jurassicCells, save.cretaceousCells]
      old.forEach((ranges, i) => {
        if (!ranges?.length) return
        const cells = new Set<number>()
        unpackCells(ranges, cells)
        const shift = cellKey(legacyOffsets[i]! / EXPLORE_CELL, 0)
        for (const cell of cells) this.ancientExplored.add(cell + shift)
      })
    }
    if (save.exploredCells) unpackCells(save.exploredCells, this.explored)
    else if (save.explored) {
      const cols = new Set<number>()
      unpackCells(save.explored, cols)
      fromColumns(cols, this.explored)
    }
    this.relicsSeen.clear()
    for (const r of save.relicsSeen ?? []) this.relicsSeen.set(r.id, { ...r })
    this.wonders = [...(save.wonders ?? [])]
    this.world.time = save.time
    let legacyShift = 0
    if (
      save.passage &&
      save.passage.seed === save.mapSeed &&
      Number.isFinite(save.passage.x) &&
      Number.isFinite(save.passage.y)
    ) {
      if (!Array.isArray(save.lostSeaCells)) {
        const oldRegion = save.passage.stage ?? (save.passage.devonian ? 1 : 0)
        legacyShift = legacyOffsets[oldRegion] ?? 0
      }
      this.world.restorePassage(save.passage)
      if (typeof save.surveyRoute === 'string' && Object.hasOwn(surveyRoutes, save.surveyRoute))
        this.world.survey.route = save.surveyRoute
      this.renderer.resetWorld()
    }
    for (const id of save.relicsTaken ?? []) this.world.relicsTaken.add(id)
    for (const id of save.chestsTaken ?? []) this.world.chestsTaken.add(id)
    for (const id of save.clamsTaken ?? []) this.world.clamsTaken.add(id)
    if (save.expedition) {
      const e = this.world.expedition,
        saved = save.expedition
      e.studied = new Set(saved.studied)
      e.clues = new Map(saved.clues)
      // 舊存檔可能選了已下架的路線。
      e.route = Object.hasOwn(routes, saved.route) ? saved.route : 'auto'
    }
    for (const id of save.hoardsTaken ?? []) this.world.hoardsTaken.add(id)
    for (const id of save.vitalsTaken ?? []) this.world.vitalsTaken.add(id)
    for (const k of save.legends ?? []) this.world.legendsMet.add(k)
    const f = this.world.respawnPlayer(LOCAL_ID, loadout.form, this.mods(loadout.form, this.perks))
    f.x = f.px = save.x + legacyShift
    f.y = f.py = save.y
    f.size = save.size
    this.world.fitSavedPosition(f)
    if (this.world.trail.passage) this.world.seedAncientPopulation(f)
    f.hp = Math.max(0.2, save.hp)
    f.shield = SPAWN_SHIELD
    const ps = this.world.players.get(LOCAL_ID)
    if (ps) {
      ps.score = save.score
      ps.kills = save.kills
    }
    this.lastSize = save.size
    this.active = true
    this.controls.enabled = true
    this.saveTimer = SAVE_EVERY
  }

  /** 現在的進度（玩家活著、正在玩的時候才有）。 */
  snapshot(): RunSave | null {
    const f = this.world.playerFish(LOCAL_ID)
    const ps = this.world.players.get(LOCAL_ID)
    if (!this.active || !f || !f.alive || !ps) return null
    return {
      x: f.x,
      y: f.y,
      size: f.size,
      hp: f.hp,
      score: ps.score,
      kills: ps.kills,
      time: this.world.time,
      passage: this.world.trail.passage,
      mapSeed: this.world.trail.passage?.seed ?? getMapSeed(),
      form: this.loadout.form,
      perks: [...this.perks],
      perkSchedule: 2,
      // 讀檔後重新開啟尚未選完的體長天賦。
      perkStage: this.perkStage - (this.offer && this.offerLength > 0 ? 1 : 0),
      rerolls: this.rerolls,
      home: { x: SPAWN_POINT.x, y: SPAWN_POINT.y },
      surveyRoute: this.world.trail.passage ? this.world.survey.route : undefined,
      observations: [...this.world.survey.completed],
      ancientChallenges: [...this.world.survey.challenges.cleared],
      lostSeaCells: packCells(this.ancientExplored),
      visitedRegions: [...this.world.survey.visited],
      exploredCells: packCells(this.explored),
      relicsTaken: [...this.world.relicsTaken],
      relicsSeen: [...this.relicsSeen.values()],
      chestsTaken: [...this.world.chestsTaken],
      clamsTaken: [...this.world.clamsTaken],
      expedition: {
        studied: [...this.world.expedition.studied],
        clues: [...this.world.expedition.clues].map(([key, points]) => [key, [...points]]),
        route: this.world.expedition.route,
      },
      hoardsTaken: [...this.world.hoardsTaken],
      vitalsTaken: [...this.world.vitalsTaken],
      legends: [...this.world.legendsMet],
      wonders: this.wonders,
    }
  }

  /** 換一片新的海：照種子產生地形，海裡的生物全部重新生成，畫面上的地形也重建。 */
  private freshSea(seed: number, loadout: Loadout = DEFAULT_LOADOUT): void {
    setMapSeed(seed)
    // 出生地跟著地圖種子找（找不到就在珊瑚礁）
    const home = findOrigin(loadout.origin) ?? { x: 0, y: -8 }
    setSpawnPoint(home.x, home.y)
    this.loadout = loadout
    this.perks = []
    this.perkStage = 0
    this.growSteps = 0
    this.offer = null
    this.ancientExplored.clear()
    this.explored.clear()
    this.revealedAt.x = this.revealedAt.y = Infinity
    this.relicsSeen.clear()
    this.wonders = []
    this.exploreTipIn = 20
    this.stuckFor = 0
    this.relicTipFor = -1
    this.chestTipFor = -1
    this.clamTipped = false
    this.springTipped = false
    this.oxygenTipped = false
    this.hoardTipFor = -1
    this.vitalTips.clear()
    this.pauseReasons.clear()
    this.paused = false
    this.world = new World(Math.floor(Math.random() * 2 ** 31))
    this.world.trail.read()
    this.world.loreComplete = this.loreComplete
    this.world.mastered = this.mastered
    this.markVitalFull()
    this.world.addPlayer(LOCAL_ID, SPAWN_POINT, loadout.form, this.mods(loadout.form, []))
    this.world.step(STEP)
    this.renderer.resetWorld()
    this.lastFish = undefined
    this.wasThreat = false
    this.resetJourney()
  }

  /** 新的一局（或從存檔繼續）：重新偵測所在的生態域和日夜。 */
  private resetJourney(): void {
    this.recentGain = this.gainUntil = 0
    this.biome = null
    this.pendingBiome = null
    this.wasNight = null
  }

  /** 回到首頁：先存檔，把玩家的魚從海裡拿掉（不會在選單畫面被吃掉），停止操作。 */
  leave(): void {
    this.saveNow()
    this.world.removePlayer(LOCAL_ID)
    this.active = false
    this.controls.enabled = false
    this.pauseReasons.clear()
    this.paused = false
    this.offer = null
  }

  /** 暫停或繼續（reason 讓地圖和選天賦各自暫停，不會互相解除）。 */
  setPaused(reason: string, on: boolean): void {
    if (on) this.pauseReasons.add(reason)
    else this.pauseReasons.delete(reason)
    this.paused = this.pauseReasons.size > 0
    this.controls.enabled = this.active && !this.paused
  }

  /** 選好了演化天賦。 */
  choosePerk(id: PerkId): void {
    if (!this.offer?.includes(id)) return
    this.perks.push(id)
    this.offer = null
    this.world.setMods(LOCAL_ID, this.mods(this.loadout.form, this.perks))
    this.sfx.grow()
    this.setPaused('perk', false)
  }

  /** 重抽這一次的天賦選項（研究員等級的獎勵，一局有限次數）。 */
  rerollPerks(): void {
    if (!this.offer || this.rerolls <= 0) return
    this.rerolls--
    const offer = offerPerks(this.loadout.form, this.perks, Math.random, this.research.choices)
    if (!offer.length) return
    this.offer = offer
    this.sfx.click()
    this.hooks.onPerkOffer?.(offer, this.offerLength, this.rerolls)
  }

  /** 研究員等級（圖鑑收集的種數換來的局外能力），下一局開始時生效。 */
  setResearch(r: Research): void {
    this.research = r
  }

  /** 圖鑑集滿的生態域：在裡面有專精加成。 */
  setMastered(biomes: readonly Biome[]): void {
    this.mastered = new Set(biomes)
    this.world.mastered = this.mastered
  }

  /** 這一局選過的演化天賦。 */
  get chosenPerks(): readonly PerkId[] {
    return this.perks
  }

  get currentForm(): FormId {
    return this.loadout.form
  }

  /** 讀完全部遠古記憶（深淵之母才會出現）。 */
  setLoreComplete(on: boolean): void {
    this.loreComplete = on
    this.world.loreComplete = on
  }

  /** 探索地圖的資料。 */
  mapData(): MapData {
    const f = this.lastFish
    return {
      fault:
        f && !this.world.trail.passage && (f.size >= 12 || this.world.trail.found.size >= 3)
          ? {
              x: faultAt(f.x),
              y: -FAULT_DEPTH,
              confirmed: f.size >= 12 && this.world.trail.found.size >= 5,
            }
          : undefined,
      lostRegions: this.world.trail.passage ? [...this.world.survey.visited] : undefined,
      explored: this.currentExplored,
      cell: EXPLORE_CELL,
      player: { x: f?.x ?? SPAWN_POINT.x, y: f?.y ?? SPAWN_POINT.y },
      home: this.world.trail.passage
        ? { x: SHAFT_X, y: -SHAFT_DEPTH }
        : { x: SPAWN_POINT.x, y: SPAWN_POINT.y },
      relics: this.world.trail.passage ? [] : [...this.relicsSeen.values()],
      wonders: this.world.trail.passage ? [] : this.wonders,
    }
  }

  /** 立刻存一次（切到背景、關掉頁面時）。 */
  saveNow(): void {
    const snap = this.snapshot()
    if (snap) this.hooks.onSave?.(snap)
  }

  /** 圖鑑裡已經有的魚種（魚種 key）。 */
  setUnlocked(keys: readonly string[]): void {
    this.unlocked.clear()
    SPECIES.forEach((sp, i) => {
      if (i === PLAYER_SPECIES || keys.includes(sp.key)) this.unlocked.add(i)
    })
  }

  /** 背景音樂開關。 */
  setMusic(on: boolean): void {
    this.sfx.music.setEnabled(on)
  }

  /** 音效開關。 */
  setSfx(on: boolean): void {
    this.sfx.setEnabled(on)
  }

  trackRoute(route: Route): void {
    if (this.world.trail.passage) {
      if (route === 'auto' || route === 'off' || route === 'fossil' || route === 'giant')
        this.world.survey.route = route
      return
    }
    this.world.expedition.route = route
  }

  setSonarCanvas(el: HTMLCanvasElement | null): void {
    this.sonar = el
  }

  resize(width: number, height: number): void {
    this.renderer.resize(width, height)
  }

  private readonly frame = (now: number): void => {
    this.raf = requestAnimationFrame(this.frame)
    if (this.mobile) {
      if (document.hidden || !this.mobile.due(now, this.active, this.paused)) return
      if (this.mobile.sample(now)) this.renderer.setMobileRatio(this.mobile.pixelRatio)
    }
    const dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : STEP
    this.last = now
    if (dt > 0) this.fps += (1 / dt - this.fps) * 0.05

    const me = this.world.playerFish(LOCAL_ID)
    const initialSize = me?.size
    this.inputs.set(LOCAL_ID, this.buildInput(me))

    this.acc = this.paused ? 0 : this.acc + dt
    let steps = 0
    while (this.acc >= STEP && steps < 5) {
      this.acc -= STEP
      steps++
      if (!this.active && me) me.shield = SPAWN_SHIELD
      for (const ev of this.world.step(STEP, this.inputs)) {
        if (ev.type === 'ancientEvent') {
          const name = SPECIES[ev.species]!.name
          this.hooks.onNotice?.(
            ev.kind === 'passage'
              ? name + '通過 · 靠近伴游 6 秒'
              : ev.kind === 'migration'
                ? name + '群遷徙 · 水深 ' + ev.depth + ' m'
                : name + '群體狩獵 · 注意兩側',
            ev.kind === 'hunt',
          )
        } else if (ev.type === 'eat' && ev.playerId === LOCAL_ID) {
          if (!this.unlocked.has(ev.preySpecies)) {
            this.unlocked.add(ev.preySpecies)
            this.hooks.onDiscover?.(ev.preySpecies)
            this.sfx.unlock()
          }
          const f = this.world.playerFish(LOCAL_ID)
          if (this.active && this.hooks.onEat?.(ev.preySpecies) && f)
            f.size += bonusSize(f.size, 0.5)
          if (SPECIES[ev.preySpecies]?.habitat === 'air') this.sfx.eatBird()
          else this.sfx.gulp(f ? ev.preySize / f.size : 0.5)
        } else if (ev.type === 'splash') {
          if (this.audible(ev.x, 0)) {
            this.renderer.splash(ev.x, ev.size, ev.speed)
            this.sfx.splash((ev.speed * Math.sqrt(ev.size)) / 25)
          }
        } else if (ev.type === 'hurt') {
          const f = this.world.getFish(ev.fishId)
          this.renderer.hurtFlash(ev.x, ev.y, f?.size ?? 1, ev.kind)
          if (ev.playerId === LOCAL_ID) {
            this.hooks.onNotice?.(HURT_TEXT[ev.kind](SPECIES[ev.sourceSpecies]?.name ?? '牠'), true)
            if (ev.kind === 'venom') this.sfx.poison()
            else if (ev.kind === 'spike' || ev.kind === 'bump' || ev.kind === 'bite')
              this.sfx.hurt()
            else if (ev.kind === 'slime') this.sfx.slime()
            else if (ev.kind === 'punch') this.sfx.punch()
          }
        } else if (ev.type === 'skill' && ev.playerId === LOCAL_ID) {
          this.hooks.onNotice?.(SKILL_NOTICE[ev.skill])
          if (ev.skill === 'puff') this.sfx.pop()
        } else if (ev.type === 'dodge' && ev.playerId === LOCAL_ID) {
          this.hooks.onNotice?.('閃身！躲過了這一口')
          this.sfx.dash()
        } else if (ev.type === 'expedition' && ev.playerId === LOCAL_ID) {
          this.renderer.pickup(ev.x, ev.y, 'relic')
          this.sfx.unlock()
          this.hooks.onExpedition?.(ev.pearls, ev.label)
          if (this.world.trail.passage) this.saveNow()
        } else if (ev.type === 'vital' && ev.playerId === LOCAL_ID) {
          this.renderer.pickup(ev.x, ev.y, 'relic')
          this.sfx.unlock()
          this.setVitality({ ...this.vitality, [ev.kind]: this.vitality[ev.kind] + 1 })
          // 多出來的那 10 點直接補滿
          const f = this.world.playerFish(LOCAL_ID)
          if (f?.mods) {
            if (ev.kind === 'heart') f.hp = Math.min(1, f.hp + VITAL_STEP / f.mods.maxHp)
            else f.stamina = Math.min(1, f.stamina + VITAL_STEP / f.mods.maxStamina)
          }
          this.hooks.onVital?.(ev.kind)
        } else if (ev.type === 'hoard' && ev.playerId === LOCAL_ID) {
          this.renderer.pickup(ev.x, ev.y, 'relic')
          this.sfx.unlock()
          this.hooks.onHoard?.(ev.pearls)
        } else if (ev.type === 'spring' && ev.playerId === LOCAL_ID) {
          this.renderer.pickup(ev.x, ev.y, 'air')
          this.sfx.pop()
          if (!this.springTipped) {
            this.springTipped = true
            this.hooks.onTip?.('湧流口有新鮮的海水湧進來：氧氣補滿了')
          }
        } else if (ev.type === 'crack' && ev.playerId === LOCAL_ID) {
          // 撞開了：咚一聲、蓋子彈開，寶物露出來，再游過去拿
          this.sfx.punch()
          this.renderer.pickup(ev.x, ev.y, 'shell')
          this.hooks.onNotice?.(CRACK_NOTICE[ev.what])
        } else if (ev.type === 'clam' && ev.playerId === LOCAL_ID) {
          this.renderer.pickup(ev.x, ev.y, 'relic')
          this.sfx.unlock()
          this.hooks.onClam?.()
        } else if (ev.type === 'chest' && ev.playerId === LOCAL_ID) {
          this.renderer.pickup(ev.x, ev.y, 'relic')
          this.sfx.unlock()
          this.hooks.onChest?.(ev.kind)
        } else if (ev.type === 'relic' && ev.playerId === LOCAL_ID) {
          const seen = this.relicsSeen.get(ev.id)
          this.relicsSeen.set(ev.id, { id: ev.id, x: ev.x, y: ev.y, site: ev.site, taken: true })
          if (seen) seen.taken = true
          this.renderer.pickup(ev.x, ev.y, 'relic')
          this.sfx.unlock()
          const ps = this.world.players.get(LOCAL_ID)
          if (ps) ps.score += 200
          this.hooks.onRelic?.(ev.site)
        } else if (ev.type === 'omen' && ev.playerId === LOCAL_ID) {
          if (ev.phenomenon) this.hooks.onTip?.(PHENOMENON_INFO[ev.phenomenon].omen)
          if (ev.x !== undefined && ev.y !== undefined) this.hintEvent(ev.x, ev.y)
          if (ev.legend !== undefined) {
            const rule = LEGEND_RULES.find((r) => r.key === SPECIES[ev.legend!]?.key)
            if (rule) this.hooks.onTip?.(rule.omen)
            this.sfx.threat()
          }
        } else if (ev.type === 'phenomenon' && ev.playerId === LOCAL_ID) {
          this.wonders.push({ x: ev.x, y: ev.y, kind: ev.kind })
          this.hintEvent(ev.x, ev.y)
          this.hooks.onTip?.(PHENOMENON_INFO[ev.kind].start)
          this.hooks.onPhenomenon?.(ev.kind)
          this.sfx.unlock()
        } else if (ev.type === 'legend' && ev.playerId === LOCAL_ID) {
          this.hooks.onLegend?.(ev.species)
          this.hintEvent(ev.x, ev.y)
        } else if (ev.type === 'ink') {
          this.renderer.ink(ev.x, ev.y, ev.size)
          if (this.audible(ev.x, ev.y)) this.sfx.ink()
          if (ev.playerId === LOCAL_ID) this.hooks.onNotice?.('牠噴墨逃走了！')
        } else if (ev.type === 'shock') {
          this.renderer.shock(ev.x, ev.y, ev.radius)
          if (this.audible(ev.x, ev.y)) this.sfx.zap()
        } else if (ev.type === 'puff') {
          if (this.audible(ev.x, ev.y)) this.sfx.pop()
        } else if (ev.type === 'item' && ev.playerId === LOCAL_ID) {
          this.hooks.onItem?.(ev.kind)
          this.hooks.onNotice?.(ITEM_NOTICE[ev.kind])
          this.renderer.pickup(ev.x, ev.y, ev.kind)
          this.sfx.unlock()
        } else if (ev.type === 'guard' && ev.playerId === LOCAL_ID) {
          this.hooks.onGuard?.()
          this.hooks.onNotice?.('貝殼擋下了這一口！快逃')
          this.sfx.punch()
        } else if (ev.type === 'rare' && ev.playerId === LOCAL_ID) {
          const me = this.world.playerFish(LOCAL_ID)
          const side = !me ? '' : ev.x < me.x ? '左邊' : '右邊'
          this.hooks.onTip?.(`${side}遠方好像有什麼大傢伙正朝這裡游過來……`)
        } else if (ev.type === 'playerDied' && ev.playerId === LOCAL_ID) {
          this.handleDeath(ev.killerSpecies)
        }
      }
    }
    if (steps === 5) this.acc = 0

    const focus = this.world.playerFish(LOCAL_ID)
    if (focus) this.lastFish = focus
    if (focus && this.active && !this.paused) {
      const trail = this.world.trail
      if (focus.size >= 8 || trail.passage) {
        for (const site of trail.sites) {
          if (!trail.collect(site, focus)) continue
          this.renderer.pickup(site.x, site.y, 'relic')
          this.sfx.unlock()
          this.hooks.onNotice?.('發現' + fossils[site.kind] + '化石 · ' + trail.found.size + '/7')
          if (!trail.save()) this.hooks.onTip?.('無法儲存化石進度，請檢查瀏覽器儲存空間')
          this.saveNow()
        }
        const oldX = focus.x,
          oldY = focus.y
        if (this.world.crossFault(focus)) {
          this.renderer.followFault(focus.x - oldX, focus.y - oldY)
          this.resetJourney()
          this.sfx.unlock()
          this.hooks.onNotice?.(trail.passage ? '穿越遠古斷層 · 失落之海' : '已返回現代海域')
          if (!trail.save()) this.hooks.onTip?.('無法儲存化石進度，請檢查瀏覽器儲存空間')
          this.saveNow()
        }
      }
      this.explore(focus)
      this.checkGrowth(focus)
      this.checkPerk(focus)
    }
    this.renderer.render(
      this.world,
      focus,
      dt,
      this.acc / STEP,
      !this.active,
      this.active ? this.unlocked : undefined,
    )

    if (focus) this.updateAudio(focus, dt)

    if (this.active && focus === me && focus && initialSize && focus.size > initialSize) {
      if (now > this.gainUntil) this.recentGain = 0
      this.recentGain += (focus.size - initialSize) * 50
      this.gainUntil = now + 1100
    }
    if (now > this.gainUntil) this.recentGain = 0
    this.saveTimer -= dt
    if (this.saveTimer <= 0) {
      this.saveTimer = SAVE_EVERY
      this.saveNow()
    }

    this.hudTimer -= dt
    if (this.hudTimer <= 0 && focus) {
      this.hudTimer = 0.1
      this.pushHud(focus)
    }
    // 雷達每一幀都畫，點才會跟著魚順順地移動
    if (focus) this.drawSonar(focus)
  }

  /**
   * 玩家已經長到這一帶養得起的上限（再吃也幾乎長不大）：隔一陣子提示一次該往哪裡探索。
   * 附近有更深的海就叫玩家往下，否則換到外洋或更深的生態域。
   */
  private exploreTip(me: Fish, dt: number): void {
    this.exploreTipIn -= dt
    const depth = Math.max(0, -me.y)
    // 持續超過當地成長上限就提醒換獵場。
    const mature = me.size >= 4
    const stuck =
      !inCave(me.x, me.y) && me.size >= growthCapAt(me.x, depth) * (mature ? 1.04 : STUCK_OVER)
    this.stuckFor = stuck ? this.stuckFor + dt : 0
    if (this.exploreTipIn > 0 || this.stuckFor < (mature ? 8 : STUCK_TIME)) return
    this.exploreTipIn = 90
    const deeper = -floorY(me.x) > depth + 60
    this.hooks.onTip?.(
      deeper
        ? '這裡成長較慢，往下潛找更大的獵物，長得更快'
        : '這裡成長較慢，去外洋或深海找更大的獵物，長得更快',
    )
  }

  /**
   * 探索：游進新的生態域時宣告（第一次到有獎勵：加分、短暫保護）；
   * 天黑、天亮時提示哪些生物出來了；游近稀有的大傢伙就收進圖鑑。
   */
  private journey(me: Fish, dt: number): void {
    const here = biomeHere(me.x, me.y)
    if (here !== this.pendingBiome) {
      this.pendingBiome = here
      this.pendingFor = 0
    } else {
      this.pendingFor += dt
    }
    if (me.y < 0 && this.pendingFor > 1.5 && here !== this.biome) {
      this.biome = here
      if (this.hooks.onEnterBiome?.(here)) {
        const ps = this.world.players.get(LOCAL_ID)
        if (ps) ps.score += FIRST_VISIT_SCORE
        me.size += bonusSize(me.size, 1)
        me.shield = Math.max(me.shield, 4)
        this.sfx.unlock()
      }
    }

    const night = this.world.light < 0.5
    if (this.wasNight !== null && night !== this.wasNight && me.y > -260) {
      this.hooks.onTip?.(
        night
          ? '天黑了：夜行性的生物出來活動，深海的魷魚、燈籠魚也正往上游到淺海'
          : '天亮了：夜行性的生物躲回岩縫，晚上浮上來的深海生物也回到深處',
      )
    }
    this.wasNight = night

    this.sightSpecies()
  }

  private sightSpecies() {
    const t = this.world.trail
    if (t.passage) {
      const migrants = this.world.migrants
      if (
        !t.witnessedMigration &&
        migrants?.some((g) => {
          if (!g.alive) return false
          const p = this.renderer.worldToNdc(g.x, g.y)
          return Math.abs(p.x) < 0.9 && Math.abs(p.y) < 0.9
        })
      ) {
        t.witnessedMigration = true
        this.hooks.onNotice?.('獲得徽章 · 遷徙目擊者')
        if (!t.save()) this.hooks.onTip?.('無法儲存徽章')
      }
      if (!t.naturalist && this.world.survey.completed.size >= 12) {
        t.naturalist = true
        this.hooks.onNotice?.('獲得徽章 · 失落之海博物家')
        if (!t.save()) this.hooks.onTip?.('無法儲存徽章')
      }
    }
    // 稀有的大傢伙吃不下，游近看清楚（在畫面裡）就收錄
    for (const f of this.world.fish) {
      if (
        f.playerId !== null ||
        (!f.rare && !this.world.trail.passage) ||
        this.unlocked.has(f.species)
      )
        continue
      const p = this.renderer.worldToNdc(f.x, f.y)
      if (Math.abs(p.x) < 0.9 && Math.abs(p.y) < 0.9) {
        this.unlocked.add(f.species)
        this.hooks.onDiscover?.(f.species, true)
        this.sfx.unlock()
      }
    }
  }

  /** 記下探索過的地方，以及游進雷達範圍的遺跡。 */
  private explore(me: Fish): void {
    // 游動幾公尺才重新算一次看得到的格子
    if (
      this.revealedMap !== this.currentExplored ||
      Math.hypot(me.x - this.revealedAt.x, me.y - this.revealedAt.y) >= 3
    ) {
      this.revealedMap = this.currentExplored
      this.revealedAt.x = me.x
      this.revealedAt.y = me.y
      revealAround(me.x, me.y, Math.max(40, screenHalfWidth(me.size) * 2.5), this.currentExplored)
    }
    if (this.world.trail.passage) return
    const sense = sonarRange(me.size)
    for (const relic of relicsIn(me.x - sense, me.x + sense)) {
      if (Math.abs(relic.y - me.y) > sense) continue
      const taken = this.world.relicsTaken.has(relic.id)
      if (!this.relicsSeen.has(relic.id)) {
        this.relicsSeen.set(relic.id, { ...relic, taken })
        if (!taken && this.relicTipFor !== relic.id) {
          this.relicTipFor = relic.id
          this.hooks.onTip?.('雷達上出現了金色的記號：附近有一塊古老的石碑')
        }
      }
    }
    for (const w of wrecksIn(me.x - sense, me.x + sense)) {
      if (this.world.chestsTaken.has(w.seed) || this.chestTipFor === w.seed) continue
      if (Math.abs(wreckChest(w).y - me.y) > sense) continue
      this.chestTipFor = w.seed
      this.hooks.onTip?.('雷達上出現了方形的記號：沉船深處的艙房裡好像有寶箱')
    }
    if (!this.oxygenTipped && me.oxygen < 0.85) {
      this.oxygenTipped = true
      this.hooks.onTip?.(
        '洞窟深處的水不流動、氧氣很少：氧氣用完會開始扣血。找冒著氣泡的湧流口，或游回洞口',
      )
    }
    for (const h of hoardsIn(me.x - sense, me.x + sense)) {
      if (this.world.hoardsTaken.has(h.id) || this.hoardTipFor === h.id) continue
      if (Math.abs(h.y - me.y) > sense) continue
      this.hoardTipFor = h.id
      this.hooks.onTip?.('雷達上出現了金色的星號：洞窟深處好像藏著一份古老的寶藏')
    }
    if (!this.clamTipped)
      for (const clam of clamsIn(me.x - sense * 0.6, me.x + sense * 0.6)) {
        if (this.world.clamsTaken.has(clam.id) || Math.abs(clam.y - me.y) > sense * 0.6) continue
        this.clamTipped = true
        this.hooks.onTip?.('海底躺著一顆大蚌殼：衝刺撞上去把它撞開，再游過去拿裡面的珍珠')
        break
      }
    for (const v of vitalsIn(me.x - sense, me.x + sense)) {
      if (this.world.vitalsTaken.has(v.id) || this.vitalTips.has(v.id)) continue
      if (Math.abs(v.y - me.y) > sense) continue
      this.vitalTips.add(v.id)
      const name = VITAL_INFO[v.kind].name
      this.hooks.onTip?.(
        this.world.vitalFull.has(v.kind)
          ? `附近有一個${name}，不過你的${VITAL_INFO[v.kind].stat}上限已經到頂了`
          : `雷達上出現了閃亮的星號：附近有非常罕見的${name}！`,
      )
    }
  }

  /** 長到下一個門檻：暫停，讓玩家挑一個演化天賦。 */
  private checkPerk(me: Fish): void {
    if (this.offer || this.perkStage >= PERK_LENGTHS.length) return
    const need = PERK_LENGTHS[this.perkStage]!
    if (realLength(me.size) < need) return
    this.perkStage++
    this.offerNow(need)
  }

  /** 每長 25 公分：血量和體力的上限各加固定的量，多出來的那一截直接補上。 */
  private checkGrowth(me: Fish): void {
    const steps = growStepsOf(me.size)
    if (steps <= this.growSteps || !me.mods) return
    const hp = GROW_HP * (steps - this.growSteps)
    const stamina = GROW_STAMINA * (steps - this.growSteps)
    this.growSteps = steps
    const next = this.mods(this.loadout.form, this.perks)
    me.hp = Math.min(1, (me.hp * me.mods.maxHp + hp) / next.maxHp)
    me.stamina = Math.min(1, (me.stamina * me.mods.maxStamina + stamina) / next.maxStamina)
    me.mods = next
    const len = steps * GROW_EVERY
    const at = len >= 1 ? `${len} 公尺` : `${Math.round(len * 100)} 公分`
    this.hooks.onNotice?.(`長到 ${at}：血量上限 +${hp}、體力上限 +${stamina}`)
  }

  /** 暫停，給玩家幾個天賦選（length 是門檻的體長，0 是出發前的起始天賦）。 */
  private offerNow(length: number): void {
    const offer = offerPerks(this.loadout.form, this.perks, Math.random, this.research.choices)
    if (!offer.length) return
    this.offer = offer
    this.offerLength = length
    this.setPaused('perk', true)
    this.sfx.unlock()
    this.hooks.onPerkOffer?.(offer, length, this.rerolls)
  }

  /** 依所在位置換背景音樂的氣氛；被盯上、開始衝刺、附近有海鳥時播提示音。 */
  /** 天氣：打雷、天氣變壞的提示。 */
  private weatherFx(me: Fish): void {
    const w = this.world.weather
    const flash = this.world.lightning
    // 閃電亮起的那一刻打雷：在海面附近最響，越深越悶；洞裡聽不到
    if (flash > 0.5 && this.lastFlash <= 0.5 && !inCave(me.x, me.y)) {
      const depth = Math.max(0, -me.y)
      this.sfx.thunder(Math.max(0, 1 - depth / 120), 0.25 + Math.random() * 0.6)
    }
    this.lastFlash = flash
    if (w.kind !== this.lastWeather) {
      const snow = surfaceTemp(me.x) < SNOW_TEMP
      if (w.kind === 'storm')
        this.hooks.onTip?.(
          snow
            ? '暴風雪來了：海面的浪又大又急，潛到十公尺以下就不會被沖走'
            : '暴風雨來了：海面的浪又大又急，潛到十公尺以下就不會被沖走',
        )
      else if (w.kind === 'fog') this.hooks.onTip?.('起霧了：海面上什麼都看不清楚')
      else if (w.kind === 'rain' && this.lastWeather !== 'storm')
        this.hooks.onTip?.(snow ? '下雪了，海鳥都躲起來了' : '下雨了，海鳥都躲起來了')
      this.lastWeather = w.kind
    }
  }
  private lastFlash = 0
  private lastWeather: WeatherKind = 'clear'
  private eerieIn = 12
  private wasDeep = false
  private deepTipAt = -Infinity
  private lurkCd = 0

  /**
   * 洞穴深處的驚悚感：剛摸黑進去時說一句；之後隔一陣子就從左邊或右邊傳來怪聲，
   * 有時配一句提示。真的有大傢伙在附近的黑暗裡時，聽得到自己的心跳。
   */
  private caveDread(me: Fish, dt: number, deep: boolean): void {
    this.lurkCd = Math.max(0, this.lurkCd - dt)
    if (!deep) {
      this.wasDeep = false
      this.eerieIn = Math.max(this.eerieIn, 10 + Math.random() * 10)
      return
    }
    const now = this.world.time
    if (!this.wasDeep && now - this.deepTipAt > 180) {
      this.deepTipAt = now
      this.hooks.onTip?.('光照不到這裡了……水裡迴盪著說不出來的聲音')
    }
    this.wasDeep = true
    // 真的有東西：大你兩倍、吃得下你，在附近的黑暗裡
    if (this.lurkCd <= 0) {
      for (const f of this.world.fish) {
        if (!f.alive || f === me || f.size < me.size * 2 || threatOf(f, me) !== 'eats-you') continue
        const d = Math.hypot(f.x - me.x, f.y - me.y)
        if (d < LURK_RANGE[0] || d > LURK_RANGE[1]) continue
        this.lurkCd = LURK_COOLDOWN
        this.sfx.eerie('heartbeat')
        this.hooks.onTip?.(`心跳越來越快……${f.x < me.x ? '左邊' : '右邊'}的黑暗裡，有個很大的東西`)
        this.eerieIn = Math.max(this.eerieIn, 15)
        return
      }
    }
    this.eerieIn -= dt
    if (this.eerieIn > 0) return
    this.eerieIn = EERIE_GAP[0] + Math.random() * (EERIE_GAP[1] - EERIE_GAP[0])
    const kind = EERIE_KINDS[Math.floor(Math.random() * EERIE_KINDS.length)]!
    const right = Math.random() < 0.5
    this.sfx.eerie(kind, (right ? 1 : -1) * (0.5 + Math.random() * 0.4))
    if (Math.random() < EERIE_TIP) {
      const lines = EERIE_TEXT[kind]
      this.hooks.onTip?.(lines[Math.floor(Math.random() * lines.length)]!(right ? '右邊' : '左邊'))
    }
  }
  private readonly span: [number, number] = [0, 0]

  private updateAudio(me: Fish, dt: number): void {
    const [, hi] = waterSpan(me.x, me.y, this.span)
    const dark = hi < 0 ? caveDarkness(me.x, me.y) : 0
    const biome = biomeHere(me.x, me.y)
    const shaft = this.world.trail.passage
      ? Math.abs(me.x - SHAFT_X) < 155 && me.y < -340
      : Math.abs(me.x - faultAt(me.x)) < 90 && me.y < -3300
    this.sfx.music.setMood(shaft ? 'depths' : moodFor(biome, -me.y, dark))
    if (!this.active) {
      this.lastSize = me.size
      return
    }
    if (!this.paused) this.caveDread(me, dt, dark >= DREAD_DARK && !BRIGHT_CAVES.has(biome))
    if (!this.world.trail.passage) this.exploreTip(me, dt)
    if (!this.paused) {
      if (this.world.trail.passage) this.sightSpecies()
      else this.journey(me, dt)
    }
    this.weatherFx(me)
    // 每長大一公尺響一聲
    if (Math.floor(me.size) > Math.floor(this.lastSize)) this.sfx.grow()
    this.lastSize = me.size
    const threat = this.danger(me) !== null
    if (threat && !this.wasThreat) this.sfx.threat()
    this.wasThreat = threat
    const boosting = me.boosting
    if (boosting && !this.wasBoost) this.sfx.dash()
    this.wasBoost = boosting
    this.birdTimer -= dt
    if (this.birdTimer <= 0) {
      this.birdTimer = 2 + Math.random() * 4
      const bird = this.world.fish.find(
        (f) => SPECIES[f.species]?.habitat === 'air' && this.audible(f.x, f.y),
      )
      if (bird) this.sfx.birdCall()
    }
  }

  /** 事件發生在畫面附近才播音效。 */
  private audible(x: number, y: number): boolean {
    const v = this.renderer.view
    return Math.abs(x - v.x) < v.halfW * 1.2 && Math.abs(y - v.y) < v.halfH * 1.2
  }

  private buildInput(me: Fish | undefined): PlayerInput {
    const boost = this.controls.boost
    const skill = this.controls.skill
    const dir = this.controls.direction
    if (dir) return { x: dir.x, y: dir.y, boost, skill }
    // 滑鼠：朝游標游，越遠越快
    const mouse = this.controls.mouse
    const target = mouse && me ? this.renderer.screenToWorld(mouse.x, mouse.y) : null
    if (!target || !me) return { x: 0, y: 0, boost: false, skill }
    const dx = target.x - me.x
    const dy = target.y - me.y
    const d = Math.hypot(dx, dy)
    if (d < me.size * 0.3) return { x: 0, y: 0, boost: false, skill }
    const k = Math.min(1, d / (me.size * 2.5 + 1.5)) / d
    return { x: dx * k, y: dy * k, boost, skill }
  }

  private handleDeath(killerSpecies: number): void {
    const ps = this.world.players.get(LOCAL_ID)
    this.active = false
    this.controls.enabled = false
    this.sfx.death()
    // 死了就沒有可以繼續的進度
    this.hooks.onSave?.(null)
    this.pauseReasons.clear()
    this.paused = false
    this.offer = null
    this.hooks.onDeath({
      killer:
        killerSpecies === HYPOXIA_KILLER
          ? '缺氧（洞窟深處的水不流動）'
          : (SPECIES[killerSpecies]?.name ?? '未知生物'),
      score: ps?.score ?? 0,
      kills: ps?.kills ?? 0,
      size: realLength(this.lastFish?.size ?? PLAYER_START_SIZE),
      form: this.loadout.form,
      perks: [...this.perks],
      relics: this.world.relicsTaken.size,
    })
  }

  private pushHud(me: Fish): void {
    const ps = this.world.players.get(LOCAL_ID)
    const danger = this.danger(me)
    let threatArrow: HudState['threatArrow'] = null
    if (danger) {
      const p = this.renderer.worldToNdc(danger.fish.x, danger.fish.y)
      const m = this.renderer.worldToNdc(me.x, me.y)
      // 還在畫面外才需要箭頭：從玩家往掠食者的方向，貼在畫面邊緣
      if (Math.abs(p.x) > 0.95 || Math.abs(p.y) > 0.95) {
        const dx = p.x - m.x
        const dy = p.y - m.y
        const t = Math.min(0.78 / Math.max(Math.abs(dx), 1e-6), 0.78 / Math.max(Math.abs(dy), 1e-6))
        threatArrow = {
          x: (m.x + dx * Math.min(1, t) + 1) / 2,
          y: (1 - (m.y + dy * Math.min(1, t))) / 2,
          angle: Math.atan2(-dy, dx),
        }
      }
    }
    const depth = Math.max(0, -me.y)
    const absoluteDepth = this.world.trail.passage ? depth + FAULT_DEPTH - SHAFT_DEPTH : depth
    const form = formOf(this.loadout.form)
    const cd = form.cooldown * (me.mods?.cooldown ?? 1)
    const cover = coverLevel(me)
    this.hooks.onHud({
      growthRate: habitatFactor(me.size, growthCapAt(me.x, depth)),
      recentGain: this.recentGain,
      journal:
        '奇景 ' +
        new Set(this.wonders.map((w) => w.kind)).size +
        ' · 傳說 ' +
        this.world.legendsMet.size +
        ' · 伴游 ' +
        this.world.expedition.studied.size,
      fossilJournal:
        this.world.trail.journal + (me.size >= 12 ? ' · ' + this.world.trail.hint(me, true) : ''),
      surveyJournal: this.world.trail.passage
        ? this.world.survey.journal + this.world.trail.badges
        : undefined,
      guide: this.world.trail.passage
        ? (this.world.survey.route === 'auto' && this.world.trail.galleryHint(me)) ||
          this.world.survey.hint(me, this.world.trail.hint(me))
        : this.world.expedition.text,
      route: this.world.trail.passage ? this.world.survey.route : this.world.expedition.route,
      mastery: this.world.players.get(LOCAL_ID)?.mastery ?? false,
      skill: form.skill ? SKILL_INFO[form.skill].name : '',
      skillCd: form.skill && cd > 0 ? clamp(me.cooldown / cd, 0, 1) : 0,
      size: realLength(me.size),
      score: ps?.score ?? 0,
      kills: ps?.kills ?? 0,
      depth: absoluteDepth,
      localDepth: this.world.trail.passage ? depth : undefined,
      zone: zoneIndexAt(absoluteDepth),
      cave: inCave(me.x, me.y),
      wreck: inCave(me.x, me.y) && wreckAt(me.x) !== null,
      biome: this.world.trail.passage
        ? this.world.survey.era
        : me.y > 0
          ? '海面上'
          : BIOME_NAMES[biomeHere(me.x, me.y)],
      temp: Math.round(waterTemp(me.x, Math.min(me.y, 0))),
      clock: clockText(this.world.phase),
      weather: this.world.weather.kind,
      weatherName: weatherName(this.world.weather.kind, surfaceTemp(me.x) < SNOW_TEMP),
      night: this.world.light < 0.5,
      stamina: me.stamina,
      tired: me.tired,
      hp: me.hp,
      hpMax: me.mods?.maxHp ?? 100,
      staminaMax: me.mods?.maxStamina ?? 100,
      oxygen: me.oxygen,
      threat: danger !== null,
      chased: danger?.chasing ?? false,
      threatArrow,
      shield: me.shield > 0,
      haste: Math.ceil(me.haste),
      vigor: Math.ceil(me.vigor),
      guard: me.guard ? Math.ceil(me.guardTime) : 0,
      shelter: cover === 2 ? '藏身伏擊' : cover ? me.shelter + '遮蔽' : '',
      glow: Math.ceil(me.glowTime),
      poison: me.poison > 0,
      poisonLeft: clamp(me.poison / POISON_FULL, 0, 1),
      poisonTime: Math.ceil(me.poison),
      stun: me.stun > 0,
      fps: Math.round(this.fps),
    })
  }

  /** 只提示真的鎖定玩家的掠食者，優先顯示已進入攻擊距離的。 */
  private danger(me: Fish): { fish: Fish; chasing: boolean } | null {
    let best: Fish | null = null
    let bestD = Infinity
    let chasing = false
    for (const f of this.world.fish) {
      if (f === me || !f.alive) continue
      if (
        f.targetId !== me.id ||
        f.restTime > 0 ||
        f.stun > 0 ||
        me.shield > 0 ||
        threatOf(f, me) !== 'eats-you'
      )
        continue
      const d = Math.hypot(me.x - f.x, me.y - f.y)
      // 還在注視（見 STARE_TIME）的不算在追：畫面上先顯示「有大魚在盯著你」
      const hunting = d <= attackRange(f.size) && f.stare >= STARE_TIME
      if (chasing && !hunting) continue
      if (hunting && !chasing) {
        chasing = true
        best = f
        bestD = d
      } else if (d < bestD) {
        best = f
        bestD = d
      }
    }
    return best ? { fish: best, chasing } : null
  }

  /** 雷達（側視）：只標出附近魚的位置與大小，不分能不能吃。範圍比畫面大，看得到畫面外的魚。 */
  /** 雷達上指出事件的方向，顯示一小段時間。 */
  private hintEvent(x: number, y: number): void {
    this.eventHint = { x, y, until: performance.now() + EVENT_HINT_MS }
  }

  private drawSonar(me: Fish): void {
    const c = this.sonar
    if (!c) return
    const ctx = c.getContext('2d')
    if (!ctx) return
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const size = c.clientWidth
    if (c.width !== Math.round(size * dpr)) {
      c.width = c.height = Math.round(size * dpr)
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, size, size)
    const r = size / 2
    ctx.save()
    // 和介面一致的深海玻璃底，外圈一條細邊
    ctx.fillStyle = 'rgba(6, 26, 44, 0.6)'
    ctx.beginPath()
    ctx.arc(r, r, r - 1, 0, Math.PI * 2)
    ctx.fill()
    ctx.clip()
    ctx.strokeStyle = 'rgba(190, 235, 255, 0.12)'
    ctx.lineWidth = 1
    for (const k of [0.36, 0.68]) {
      ctx.beginPath()
      ctx.arc(r, r, (r - 2) * k, 0, Math.PI * 2)
      ctx.stroke()
    }
    const range = sonarRange(me.size)
    const scale = (r - 4) / range
    // 未收錄的魚用青色，紅色警示優先。
    // 每隻魚只判斷一次，同色的點合成一條路徑一次畫完，危險的（紅）畫在最上層
    const white = new Path2D()
    const unseen = new Path2D()
    const red = new Path2D()
    const r2 = range * range
    const maxDot = r * 0.3
    for (const f of this.world.fish) {
      if (f === me) continue
      const dx = f.x - me.x
      const dy = f.y - me.y
      if (dx * dx + dy * dy > r2) continue
      const x = r + dx * scale
      const y = r - dy * scale
      const rad = clamp(f.size * scale * 0.55, 1.3, maxDot)
      const path =
        threatOf(f, me) === 'eats-you'
          ? red
          : f.playerId === null && !this.unlocked.has(f.species)
            ? unseen
            : white
      path.moveTo(x + rad, y)
      path.arc(x, y, rad, 0, Math.PI * 2)
    }
    ctx.fillStyle = SONAR_WHITE
    ctx.fill(white)
    ctx.fillStyle = '#24ffe1'
    ctx.fill(unseen)
    ctx.fillStyle = SONAR_RED
    ctx.fill(red)
    // 道具：小小的彩色菱形
    for (const it of this.world.items) {
      const dx = it.x - me.x
      const dy = it.y - me.y
      if (dx * dx + dy * dy > r2) continue
      const x = r + dx * scale
      const y = r - dy * scale
      ctx.fillStyle = ITEM_SONAR[it.kind]
      ctx.beginPath()
      ctx.moveTo(x, y - 3)
      ctx.lineTo(x + 2.4, y)
      ctx.lineTo(x, y + 3)
      ctx.lineTo(x - 2.4, y)
      ctx.fill()
    }
    // 永久道具：閃爍的四角星（赤心珊瑚紅色、海流結晶青色）
    const twinkle = 0.7 + 0.3 * Math.sin(performance.now() / 180)
    for (const v of vitalsIn(me.x - range, me.x + range)) {
      if (this.world.vitalsTaken.has(v.id)) continue
      const dx = v.x - me.x
      const dy = v.y - me.y
      if (dx * dx + dy * dy > r2) continue
      const x = r + dx * scale
      const y = r - dy * scale
      const k = 4.5 * twinkle
      ctx.fillStyle = VITAL_INFO[v.kind].sonar
      ctx.beginPath()
      ctx.moveTo(x, y - k)
      ctx.lineTo(x + 1.3, y - 1.3)
      ctx.lineTo(x + k, y)
      ctx.lineTo(x + 1.3, y + 1.3)
      ctx.lineTo(x, y + k)
      ctx.lineTo(x - 1.3, y + 1.3)
      ctx.lineTo(x - k, y)
      ctx.lineTo(x - 1.3, y - 1.3)
      ctx.fill()
    }
    // 沉船寶箱：金色的小方塊
    ctx.strokeStyle = SONAR_CHEST
    ctx.lineWidth = 1.5
    for (const w of wrecksIn(me.x - range, me.x + range)) {
      if (this.world.chestsTaken.has(w.seed)) continue
      const c = wreckChest(w)
      const dx = c.x - me.x
      const dy = c.y - me.y
      if (dx * dx + dy * dy > r2) continue
      ctx.strokeRect(r + dx * scale - 2.5, r - dy * scale - 2.5, 5, 5)
    }
    // 洞窟寶藏：金色的四角星
    ctx.fillStyle = SONAR_CHEST
    for (const h of hoardsIn(me.x - range, me.x + range)) {
      if (this.world.hoardsTaken.has(h.id)) continue
      const dx = h.x - me.x
      const dy = h.y - me.y
      if (dx * dx + dy * dy > r2) continue
      const px = r + dx * scale
      const py = r - dy * scale
      ctx.beginPath()
      ctx.moveTo(px, py - 4)
      ctx.lineTo(px + 1.2, py - 1.2)
      ctx.lineTo(px + 4, py)
      ctx.lineTo(px + 1.2, py + 1.2)
      ctx.lineTo(px, py + 4)
      ctx.lineTo(px - 1.2, py + 1.2)
      ctx.lineTo(px - 4, py)
      ctx.lineTo(px - 1.2, py - 1.2)
      ctx.fill()
    }
    // 湧流口：淡藍色的三個小泡泡
    ctx.fillStyle = 'rgba(160, 230, 255, 0.9)'
    for (const sp of springsIn(me.x - range, me.x + range)) {
      const dx = sp.x - me.x
      const dy = sp.y - me.y
      if (dx * dx + dy * dy > r2) continue
      const px = r + dx * scale
      const py = r - dy * scale
      for (const [ox, oy, rr] of [
        [0, 0, 1.6],
        [1.8, -2.4, 1.1],
        [-1.2, -4, 0.8],
      ] as const) {
        ctx.beginPath()
        ctx.arc(px + ox, py + oy, rr, 0, Math.PI * 2)
        ctx.fill()
      }
    }
    // 巨蚌：白色的小圓圈
    ctx.strokeStyle = 'rgba(240, 236, 255, 0.85)'
    ctx.lineWidth = 1.2
    for (const clam of clamsIn(me.x - range, me.x + range)) {
      if (this.world.clamsTaken.has(clam.id)) continue
      const c = clamCenter(clam)
      const dx = c.x - me.x
      const dy = c.y - me.y
      if (dx * dx + dy * dy > r2) continue
      ctx.beginPath()
      ctx.arc(r + dx * scale, r - dy * scale, 2.2, 0, Math.PI * 2)
      ctx.stroke()
    }
    // 海面
    ctx.strokeStyle = 'rgba(200, 240, 255, 0.5)'
    ctx.beginPath()
    const surfaceY = r + me.y * scale
    if (surfaceY > 0) {
      ctx.moveTo(0, surfaceY)
      ctx.lineTo(size, surfaceY)
    }
    ctx.stroke()
    ctx.fillStyle = '#ffb35c'
    ctx.beginPath()
    ctx.arc(r, r, 3.5, 0, Math.PI * 2)
    ctx.fill()
    this.drawEventHint(ctx, me, r, scale, range)
    ctx.restore()
    ctx.strokeStyle = 'rgba(190, 235, 255, 0.28)'
    ctx.beginPath()
    ctx.arc(r, r, r - 0.75, 0, Math.PI * 2)
    ctx.stroke()
  }

  /**
   * 事件方向：在雷達範圍內就在那裡畫一圈擴散的光環，範圍外就在外圈畫一個指向它的箭頭；
   * 一閃一閃，最後半秒淡出。
   */
  private drawEventHint(
    ctx: CanvasRenderingContext2D,
    me: Fish,
    r: number,
    scale: number,
    range: number,
  ): void {
    const h = this.eventHint
    if (!h) return
    const now = performance.now()
    const left = h.until - now
    if (left <= 0) {
      this.eventHint = null
      return
    }
    const fade = Math.min(1, left / 500)
    const pulse = 0.55 + 0.45 * Math.sin(now / 120)
    const dx = h.x - me.x
    const dy = h.y - me.y
    const d = Math.hypot(dx, dy) || 1
    ctx.strokeStyle = ctx.fillStyle = `rgba(255, 214, 102, ${(fade * pulse).toFixed(3)})`
    ctx.lineWidth = 2
    if (d < range) {
      const px = r + dx * scale
      const py = r - dy * scale
      const t = (now / 900) % 1
      ctx.beginPath()
      ctx.arc(px, py, 3 + t * 9, 0, Math.PI * 2)
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(px, py, 2.5, 0, Math.PI * 2)
      ctx.fill()
      return
    }
    // 箭頭貼著外圈，尖端朝外指向事件
    const ux = dx / d
    const uy = -dy / d
    const tip = r - 3
    const base = r - 13
    const tx = r + ux * tip
    const ty = r + uy * tip
    const bx = r + ux * base
    const by = r + uy * base
    ctx.beginPath()
    ctx.moveTo(tx, ty)
    ctx.lineTo(bx - uy * 6, by + ux * 6)
    ctx.lineTo(bx + uy * 6, by - ux * 6)
    ctx.closePath()
    ctx.fill()
  }

  dispose(): void {
    cancelAnimationFrame(this.raf)
    this.sfx.music.dispose()
    this.controls.dispose()
    this.renderer.dispose()
  }
}
