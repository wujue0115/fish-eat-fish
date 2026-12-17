import { faultAt, FAULT_DEPTH, SHAFT_X, SHAFT_DEPTH } from './fault'
import { regionAt, regions, nearestRegion, regionWidth } from './lostSea'
import { FossilTrail, type Passage } from './fossils'
import { ancientSea, getMapSeed, setMapSeed } from './terrain'
import { AncientSurvey, ancientIds, indices } from './ancientSurvey'
import { bodySpan } from './terrainContact'
import { shelterAt } from './habitats'
import { inKelp, screened } from './kelp'
import { grounded, fitsWater, floorFit, whaleLanding } from './placement'
import type { Procession, ProcessionKind } from './ancientChallenges'
import { bonusSize, growSize, habitatFactor, huntFactor, nutrientSize } from './growth'
export { growSize } from './growth'
import { Trawl, offshore, trawlLane } from './trawl'
import { Expedition, eligible } from './expedition'
import { advancePose, initialPose, poseOf, type Pose } from './pose'
import { contact, circleContact } from './contact'
import { profileHalfHeight, snoutReach } from './bodyShape'
import { dayPhase, daylight } from './daylight'
import { lightningAt, STORM_DEPTH, weatherAt, type Weather } from './weather'
import {
  bigEnoughToEat,
  dangerAt,
  eatsFish,
  girth,
  growthCapAt,
  preyRatio,
  preySize,
  sizeLimitAt,
} from './threat'
import { clamp, hash2, lerp, mulberry32, smoothstep } from './math'
import { hasTrait, PACE, PLAYER_SPECIES, sizeAt, SPECIES, type Species } from './species'
import { SpatialHash } from './spatialHash'
import { ESCAPES } from './escape'
import { clamCenter, clamsIn, clamSize } from './clams'
import { hoardsIn, HOARD_RADIUS, hoardCenter } from './hoards'
import { HYPOXIA_DAMAGE, HYPOXIA_KILLER, oxygenRate, SPRING_RADIUS, springsIn } from './oxygen'
import {
  GLOW_TIME,
  GUARD_SHIELD,
  HASTE_MULTIPLIER,
  HASTE_TIME,
  VIGOR_RATE,
  VIGOR_TIME,
  type Item,
  type ItemKind,
} from './items'
import {
  type Biome,
  biomeAt,
  biomeHere,
  caveBiomeAt,
  caveDarkness,
  caveForksIn,
  surfaceTemp,
  waterBiomeAt,
  column,
  floorY,
  inCave,
  SPAWN_POINT,
  waterSpan,
  wreckChest,
  WRECK_CHEST_SCALE,
  wrecksIn,
  type WreckKind,
} from './terrain'
import { baseMods, formOf, formSpecies, type FormId, type Mods, type Skill } from './forms'
import { relicsIn, type RelicSite } from './relics'
import { vitalsIn, type VitalKind } from './vitals'
import { LEGEND_RULES } from './legends'
import { BITE_SHIELD, biteDamage } from './bite'
import type { PhenomenonKind } from './phenomena'

/**
 * 稀有生物事件：隔幾分鐘，偶爾有一群平常難得一見的大型生物從玩家附近游過。
 * 只挑不會吃玩家的（濾食的大魚、鯨、溫和的怪魚），出現的地方仍要合牠的深度與生態域。
 */
export const RARE_EVENTS: readonly { key: string; group: readonly [number, number] }[] = [
  { key: 'whaleshark', group: [1, 1] },
  { key: 'manta', group: [3, 6] },
  { key: 'humpback', group: [1, 2] },
  { key: 'blue-whale', group: [1, 1] },
  { key: 'fin-whale', group: [1, 2] },
  { key: 'sperm-whale', group: [2, 4] },
  { key: 'basking-shark', group: [1, 2] },
  { key: 'megamouth', group: [1, 1] },
  { key: 'oarfish', group: [1, 1] },
  { key: 'sunfish', group: [1, 1] },
  { key: 'leatherback', group: [1, 1] },
  { key: 'giant-squid', group: [1, 1] },
  { key: 'coelacanth', group: [1, 2] },
  { key: 'narwhal', group: [3, 6] },
  { key: 'bowhead', group: [1, 2] },
  { key: 'spinner', group: [8, 14] },
]
/** 第一次稀有事件最快在開局多久後（秒）。 */
const RARE_FIRST = 90
/** 第一次自然奇景最快在開局多久後（秒）。 */
const PHENOMENON_FIRST = 120
/** 每隔多久檢查一次傳說生物會不會出現（秒）。 */
const LEGEND_CHECK = 20
/** 預兆之後幾秒才發生。 */
const OMEN_LEAD = 6
/** 自然奇景撒出來的道具彼此至少隔這麼遠（公尺）。 */
const ITEM_GAP = 4
/** 比這更深（公尺）是中後期的深海：自然奇景比淺海常見。 */
const DEEP_WONDERS = 200
/** 海雪暴落在這些深海海底。 */
const SNOW_FLOORS: ReadonlySet<Biome> = new Set([
  'plain',
  'slope',
  'hadal',
  'sponge',
  'seep',
  'coldcoral',
  'whalefall',
])

/** 所有魚都在 x-y 垂直平面上（側視角），多人同步時每條魚只需要傳 x、y。 */
export interface Fish {
  pose?: Pose
  id: number
  species: number
  size: number
  x: number
  y: number
  vx: number
  vy: number
  /** AI 想要的速度（每次思考時更新，平時朝它轉向）。 */
  dx: number
  dy: number
  thinkTimer: number
  /** 閒晃時的水平方向：1 往右、-1 往左。 */
  wanderDir: number
  wanderPitch: number
  chaseTime: number
  /** 盯著目前這個玩家多久了（秒），見 STARE_TIME。 */
  stare: number
  restTime: number
  /** 正在逃（逃的時候要拉開到比較遠才停）。 */
  fleeing: boolean
  /** 稀有生物事件生成的：一路游過玩家附近，不會半路掉頭。 */
  rare: boolean
  /** 正在追的獵物 id，-1 表示沒有。 */
  targetId: number
  /** 餓著的大魚在遠處（玩家雷達範圍內）盯上的玩家 id，-1 表示沒有；與已經盯了幾秒。 */
  stalkId: number
  stalkTime: number
  playerId: string | null
  stamina: number
  /** 氧氣 0..1：洞窟深處的乏氧水裡會慢慢用掉，用完就開始扣血（只有玩家用得到）。 */
  oxygen: number
  /** 體力用光了：要回到 TIRED_RECOVER 才能再衝刺。 */
  tired: boolean
  /** 無敵剩餘秒數（剛出生的玩家）。 */
  shield: number
  alive: boolean
  /** 上一步水平方向被岩壁擋住（AI 用來掉頭）。 */
  blocked: boolean
  /** 玩家前後左右都動不了（卡在岩縫、地形改版後存檔落在岩石裡）已經幾秒。 */
  stuckTime?: number
  /** 玩家推著方向卻幾乎沒動，已經掙扎了幾秒；離上次試著掙脫幾秒。 */
  struggle?: number
  struggleRoll?: number
  /** 掙扎時推過哪些方向（右、上、左、下各一個位元）。 */
  struggleDirs?: number
  /** 用力扭動中：還有幾秒身體縮得過窄縫；這次已經縮了幾秒。 */
  squeeze?: number
  squeezeFor?: number
  /** 河豚的膨脹程度 0..1，與還要維持膨脹的秒數。 */
  puff: number
  puffTimer: number
  /** 河豚膨脹過後要休息幾秒才能再鼓起來：這段時間消下去了，吃得掉。 */
  puffRest: number
  /** 被電到或撞到而麻痺的剩餘秒數：無法控制方向。 */
  stun: number
  /** 中毒的剩餘秒數：游得慢、不能衝刺。 */
  poison: number
  /** 被刺傷後短暫無敵的秒數，避免連續受傷。 */
  hurtTimer: number
  /** 血量 0..1：碰到大魚的身體、被刺、被螫都會扣血，扣光就死；沒在衝刺時慢慢回復。 */
  hp: number
  shelter: string
  /** 這一步正在衝刺（畫面用來畫加速效果）。 */
  boosting: boolean
  /** 爆發衝刺剩餘的秒數，與下次可以衝刺前的冷卻。 */
  dash: number
  dashCooldown: number
  /** 放電等特殊能力的冷卻。 */
  cooldown: number
  /** 飛魚還能滑翔的秒數。 */
  glide: number
  /** 正在往上衝準備躍出水面的剩餘秒數。 */
  leap: number
  /** 剛從空中落回水裡的剩餘秒數：這段時間順著慣性往下鑽，不會馬上被拉回水面。 */
  reentry: number
  /** 急流的加速還剩幾秒。 */
  haste: number
  /** 營養團持續回體力還剩幾秒。 */
  vigor: number
  /** 背著空貝殼：下一次被咬會擋下來。 */
  guard: boolean
  /** 背著的貝殼還能用幾秒（時間到就掉了）。 */
  guardTime: number
  /** 發光藻的光還剩幾秒。 */
  glowTime: number
  /** 上一個模擬步的位置，畫面用來在兩步之間插值，讓移動平滑。 */
  px: number
  py: number
  /** 玩家的能力倍率（形態加上演化天賦）；其他生物是 null。 */
  mods: Mods | null
}

/** 玩家輸入：想前進的方向（長度 ≤ 1）與是否衝刺。多人時這就是要傳給伺服器的封包。 */
export interface PlayerInput {
  x: number
  y: number
  boost: boolean
  /** 按下技能鍵（這一步按著就會在冷卻好的時候發動）。 */
  skill?: boolean
}

export interface PlayerState {
  fishId: number
  score: number
  kills: number
  alive: boolean
  /** 這一局的形態。 */
  form: FormId
  /** 正在一個圖鑑已經集滿的生態域裡（專精加成：游速、長大、道具）。 */
  mastery: boolean
  schoolStreak: number
  schoolUntil: number
}

/** 生態域專精的加成：游速、長大效率的倍率，與附近多放幾個道具。 */
export const MASTERY_SPEED = 1.1
export const MASTERY_GROWTH = 1.1
const MASTERY_ITEMS = 2

export type WorldEvent =
  | { type: 'ancientEvent'; kind: ProcessionKind; species: number; depth: number }
  | { type: 'expedition'; playerId: string; pearls: number; label: string; x: number; y: number }
  | {
      type: 'eat'
      eaterId: number
      preyId: number
      preySize: number
      preySpecies: number
      playerId: string | null
      x: number
      y: number
    }
  | {
      type: 'playerDied'
      playerId: string
      killerId: number
      killerSpecies: number
      killerPlayerId: string | null
    }
  | {
      /** 玩家的魚衝出或落回水面。 */
      type: 'splash'
      x: number
      size: number
      /** 出入水面時的垂直速度（絕對值）。 */
      speed: number
    }
  | {
      /** 有魚受傷：被刺到（spike）、吃到有毒的魚（venom）或被電到（shock）。 */
      type: 'hurt'
      fishId: number
      playerId: string | null
      kind: HurtKind
      /** 造成傷害的魚種。 */
      sourceSpecies: number
      x: number
      y: number
    }
  | {
      /** 河豚膨脹起來。 */
      type: 'puff'
      x: number
      y: number
      size: number
    }
  | {
      /** 電鰻放電。 */
      type: 'shock'
      x: number
      y: number
      radius: number
    }
  | {
      /** 稀有生物（鯨鯊、大翅鯨、皇帶魚……）出現在玩家附近、正要游過。 */
      type: 'rare'
      species: number
      x: number
      y: number
      playerId: string
    }
  | {
      /** 玩家撿到道具。 */
      type: 'item'
      kind: ItemKind
      playerId: string
      x: number
      y: number
    }
  | {
      /** 玩家背著的空貝殼擋下了一次被咬。 */
      type: 'guard'
      playerId: string
      x: number
      y: number
    }
  | {
      /** 玩家發動了技能。 */
      type: 'skill'
      playerId: string
      skill: Skill
      x: number
      y: number
    }
  | {
      /** 玩家閃過了一口（演化天賦「閃身」）。 */
      type: 'dodge'
      playerId: string
      x: number
      y: number
    }
  | {
      /** 玩家撿到了永久道具（赤心珊瑚、海流結晶）。 */
      type: 'vital'
      playerId: string
      id: number
      kind: VitalKind
      x: number
      y: number
    }
  | {
      /** 玩家打開了沉船裡的寶箱；id 是那艘沉船的編號。 */
      type: 'chest'
      playerId: string
      id: number
      kind: WreckKind
      x: number
      y: number
    }
  | {
      /** 玩家打開了洞窟深處的遠古寶藏；id 是洞窟格子編號。 */
      type: 'hoard'
      playerId: string
      id: number
      pearls: number
      x: number
      y: number
    }
  | {
      /** 玩家游到洞窟裡的湧流口，氧氣補滿了。 */
      type: 'spring'
      playerId: string
      x: number
      y: number
    }
  | {
      /** 玩家撞開了巨蚌、寶箱或寶藏：被彈開一點，裡面的寶物露出來，要再游過去才拿得到。 */
      type: 'crack'
      playerId: string
      what: 'clam' | 'chest' | 'hoard'
      x: number
      y: number
    }
  | {
      /** 玩家拿走了巨蚌裡的珍珠（先衝刺撞開，再游過去拿）；id 是巨蚌的編號。 */
      type: 'clam'
      playerId: string
      id: number
      x: number
      y: number
    }
  | {
      /** 玩家碰到了一塊遠古遺跡。 */
      type: 'relic'
      playerId: string
      id: number
      site: RelicSite
      x: number
      y: number
    }
  | {
      /** 自然奇景或傳說生物出現前的預兆。 */
      type: 'omen'
      playerId: string
      phenomenon?: PhenomenonKind
      legend?: number
      /** 奇景會發生的地方（傳說生物的預兆沒有位置）。 */
      x?: number
      y?: number
    }
  | {
      /** 自然奇景開始了。 */
      type: 'phenomenon'
      playerId: string
      kind: PhenomenonKind
      x: number
      y: number
    }
  | {
      /** 傳說生物現身。 */
      type: 'legend'
      playerId: string
      species: number
      x: number
      y: number
    }
  | {
      /** 頭足類噴墨逃走。 */
      type: 'ink'
      x: number
      y: number
      size: number
      /** 被噴的是不是玩家。 */
      playerId: string | null
    }

/** 受傷的種類：被刺、中毒、被電、被黏液噎住、被螯打到。 */
export type HurtKind = 'spike' | 'venom' | 'shock' | 'slime' | 'punch' | 'bump' | 'bite'

const THINK_INTERVAL = 0.15
/** 餓著的大魚每秒有多少機率注意到雷達範圍內的玩家，開始遠遠地盯著、慢慢游過去。 */
const STALK_CHANCE = 0.04
/** 同一位玩家最多同時被幾條魚遠遠盯著。 */
const STALK_MAX = 2
/** 盯太久還沒靠近就失去興趣（秒）。 */
const STALK_GIVE_UP = 45
/** 貼著海底的獵物：掠食者不容易注意到（這個比例的機會略過），追起來也比較快放棄（累得快這麼多倍）。 */
const FLOOR_HIDE_SKIP = 0.35
const FLOOR_HIDE_TIRE = 1.5
/** 盯著玩家的路上，附近有別的獵物時每秒被引開的機率。 */
const STALK_DISTRACT = 0.15
/** 膨脹到這個程度以上就吃不下去，咬下去會被刺傷。 */
export const PUFF_GUARD = 0.4
/** 河豚鼓起來撐幾秒，消下去之後（大約一秒）還要再等幾秒才能再鼓。 */
const PUFF_HOLD = 4
const PUFF_COOLDOWN = 5
/** 中毒時的速度倍率。 */
const POISON_SLOW = 0.55
/** 爆發衝刺的速度倍率。 */
const DASH_MULTIPLIER = 1.35
/**
 * 追玩家的魚最快是玩家衝刺速度的幾倍：平常追 0.8 倍（不衝刺會被慢慢追上，衝刺甩得掉），
 * 撲咬的那一下 1.15 倍。
 */
const PURSUIT_CHASE = 0.8
const PURSUIT_LUNGE = 1.15
/**
 * 注視：大魚盯上玩家後，要在玩家看得到的距離裡盯著這麼久（秒），才會衝過來咬。
 * 這段時間牠只會慢慢靠近，游到嘴邊也停住盯著，不會衝刺，畫面上一定先出現「有大魚在盯著你」。
 * 不管是從畫面外衝進來、從岩縫冒出來，還是埋伏在原地的魚，都要先盯過。
 */
export const STARE_TIME = 1.2
/** 盯著的時候游到攻擊距離就停住：停住時的速度（游速的幾倍）。 */
const STARE_HOLD = 0.08
/** 氧氣泡只出現在上下至少這麼寬（公尺）的空曠洞室裡。 */
const AIR_OPEN = 10
/** 共用的暫存，避免每條魚每步都配置陣列。 */
const span: [number, number] = [0, 0]
/** 衝刺是平常游速的 1.6 倍（就是真實魚的衝刺速度）。 */
const BOOST_MULTIPLIER = 1.6
/** 體力用光後要回復到多少才能再衝刺。 */
const TIRED_RECOVER = 0.3
/** 魚能順著滑上去的最陡坡度（每往前一公尺升高幾公尺，約 68°），再陡就當作牆。 */
const MAX_CLIMB = 2.5
/** 玩家上下左右都動不了這麼多秒，就把牠搬到最近的水裡。 */
const STUCK_RESCUE = 1.5
/** 推著方向卻比這還慢（公尺/秒）就算在掙扎。 */
const STRUGGLE_SPEED = 0.4
/** 掙扎這麼多秒以後，每 STRUGGLE_EVERY 秒扭一下，其中 STRUGGLE_CHANCE 的機會扭得夠用力。 */
const STRUGGLE_MIN = 0.6
const STRUGGLE_EVERY = 0.25
const STRUGGLE_CHANCE = 0.35
/** 用力扭的時候身體當成多大（碰撞用），維持幾秒；放不下整個身體時最多延長到幾秒。 */
const SQUEEZE_BODY = 0.5
const SQUEEZE_TIME = 0.6
const SQUEEZE_MAX = 3

function popcount4(m: number): number {
  return (m & 1) + ((m >> 1) & 1) + ((m >> 2) & 1) + ((m >> 3) & 1)
}
/** 沒在衝刺時每秒回復的血量（約 25 秒回滿）。 */
const HP_REGEN = 0.04
/** 各種傷害扣的血量。 */
const DAMAGE: Record<HurtKind, number> = {
  bump: 0.2,
  spike: 0.3,
  punch: 0.3,
  venom: 0.25,
  shock: 0.1,
  slime: 0,
  // 被咬扣多少血看咬的那隻（bite.ts），不用這個
  bite: 0,
}
/** 衝出水面需要的垂直速度是正常游速的幾倍：只有衝刺往上才跳得出去，慢慢游只會停在水面下。 */
const BREACH_FACTOR = 1.1
/** 落回水裡後順著慣性的時間。 */
const REENTRY_TIME = 0.5
const ZERO_INPUT: PlayerInput = { x: 0, y: 0, boost: false }

/** 特化的生態域：四處游的大洋性生物很少進來。 */
/**
 * 各生態域養得起多少魚（相對於最熱鬧的珊瑚礁）：珊瑚礁、海藻林、紅樹林擠滿了魚，
 * 外洋藍水其實很空曠（大洋的「沙漠」），深海平原與海溝更是難得看到一隻。
 */
const RICHNESS: Readonly<Record<Biome, number>> = {
  reef: 1,
  kelp: 0.9,
  wreck: 0.85,
  mangrove: 0.8,
  rocky: 0.7,
  meadow: 0.65,
  coldcoral: 0.68,
  vents: 0.68,
  whalefall: 0.68,
  ice: 0.5,
  seep: 0.6,
  sargassum: 0.45,
  sand: 0.4,
  sponge: 0.56,
  // 洞窟是一個個封閉的小生態系：洞穴生物擠在裡面，游進去要一直有東西看、有東西吃
  cave: 0.75,
  crystal: 0.6,
  cavern: 0.65,
  undersea: 0.65,
  lavatube: 0.4,
  icecave: 0.55,
  seacave: 0.75,
  glowcave: 0.8,
  wreckhold: 0.5,
  bluehole: 0.36,
  slope: 0.44,
  ocean: 0.25,
  plain: 0.28,
  hadal: 0.2,
}
/** 深海裡的綠洲：靠化學能或鯨骨維生，不因為深就變少。 */
const OASIS: ReadonlySet<Biome> = new Set(['vents', 'seep', 'whalefall', 'coldcoral', 'sponge'])

/** 數附近有多少魚時，群游的魚每隻只算這麼多（一群十幾隻大約算三四隻）。 */
const SCHOOL_WEIGHT = 0.4

/** 這片海養得起多少魚（0..1）：看生態域，越深（食物越少）越空曠。 */
export function richnessAt(x: number, y: number): number {
  const depth = Math.max(0, -y)
  const [, hi] = waterSpan(x, y, span)
  const biome = hi < 0 ? caveBiomeAt(x, y) : waterBiomeAt(x, depth)
  const floor = biomeAt(x)
  // 靠近海床時算海床的生態域（珊瑚礁上方的水），離海床遠的是開闊水層
  const nearFloor = -floorY(x) - depth < 40
  const b = hi < 0 ? biome : nearFloor ? floor : biome
  const r = RICHNESS[b]
  // 洞窟裡住的是洞穴生物，不因為深就變少（和深海綠洲一樣）
  return OASIS.has(b) || hi < 0 ? r : r * lerp(1, 0.45, smoothstep(150, 1200, depth))
}

/**
 * 一群有幾隻（真實的魚群：小魚成群結隊，越大的魚群越小）；不群游的魚單獨出現。
 * 大型的群游魚（鮪、鯊、海豚）常常只有兩三隻，甚至落單。
 */
function schoolRange(size: number): [number, number] {
  return size <= 0.3 ? [7, 17] : size <= 1 ? [4, 8] : size <= 3 ? [2, 4] : [2, 3]
}

function groupSize(sp: Species, rng: () => number): number {
  if (!sp.school) return 1
  if (sp.size > 2 && rng() < Math.min(0.6, (sp.size - 2) * 0.15)) return 1
  const [lo, hi] = schoolRange(sp.size)
  return lo + Math.floor(rng() * (hi - lo + 1))
}

// 依預期個體數平衡，而非每群都算一隻。僅調整已通過棲地篩選的物種。
const TARGET_SHARES = [0.25, 0.25, 0.25, 0.1, 0.15]
const EXPECTED_GROUP = SPECIES.map((sp) => {
  if (!sp.school) return 1
  const [lo, hi] = schoolRange(sp.size)
  const solo = clamp((sp.size - 2) * 0.15, 0, 0.6)
  return lerp((lo + hi) / 2, 1, solo)
})

function balancePrey(weights: number[], total: number, playerSize: number): number {
  const mix = smoothstep(2, 4, playerSize)
  const sums = [0, 0, 0, 0, 0]
  const buckets: number[] = []
  let individuals = 0
  for (let i = 0; i < weights.length; i++) {
    if (!weights[i]) continue
    const sp = SPECIES[i]!
    const r = (sp.size * girth(sp)) / playerSize
    const b = r < 0.2 ? 0 : r < 0.4 ? 1 : r < 0.7 ? 2 : r < 0.9 ? 3 : 4
    buckets[i] = b
    const n = weights[i]! * EXPECTED_GROUP[i]!
    sums[b] = sums[b]! + n
    individuals += n
  }
  // 限制放大幅度，避免某區間只有極罕見物種時大量出現。
  const scales = sums.map((n, i) =>
    n ? lerp(1, Math.min(8, (individuals * TARGET_SHARES[i]!) / n), mix) : 1,
  )
  let adjusted = 0
  for (let i = 0; i < weights.length; i++) {
    if (!weights[i]) continue
    weights[i] = weights[i]! * scales[buckets[i]!]!
    adjusted += weights[i]!
  }
  return adjusted || total
}

const SPECIALIZED: ReadonlySet<Biome> = new Set([
  'reef',
  'ice',
  'mangrove',
  'wreck',
  'coldcoral',
  'seep',
])

/** 玩家一開始的體型：約 10 公分的小魚（見 gameSize）。 */
export const PLAYER_START_SIZE = 0.2

/**
 * 小體型的縮放比例：30 公分（0.6）以上是 1；更小的時候鏡頭、生成範圍、雷達都跟著縮小，
 * 小魚在畫面上看起來還是有一定大小，長大後才慢慢拉遠。
 */
export function smallScale(size: number): number {
  return size >= 0.6 ? 1 : Math.pow(Math.max(size, 0.02) / 0.6, 0.75)
}
export const SPAWN_SHIELD = 3

/**
 * 鏡頭的縮放（30 公分時是 1）：所有體型都用同一條平滑的曲線，畫面看得到的範圍
 * 跟著體長的 0.8 次方變大。你的魚在畫面上一直慢慢變大（體長每長三倍、畫面上約大 1.25 倍），
 * 不會過了某個大小突然長得特別快。
 */
/** 背上空貝殼能撐多久（秒）。 */
export const GUARD_TIME = 60
/** 撞開巨蚌、寶箱之後要過多久才拿得到裡面的東西（秒）：先看到魚被彈開、蓋子打開。 */
const CRACK_DELAY = 0.6
/** 撞開時被彈開的速度（玩家游速的幾倍）與愣住的時間（秒）。 */
const CRACK_BOUNCE = 1.1
const CRACK_STUN = 0.3
/** 發光藻的光吸引得到體長不到玩家幾分之一的魚。 */
const GLOW_LURE_RATIO = 1.6

/** 背上一個空貝殼：不能疊加，再撿一個只是把時間重新算回滿的。 */
export function giveGuard(f: Fish): void {
  // 時間可以疊加：已經背著貝殼再撿一個，剩下的時間再加 60 秒
  f.guardTime = (f.guard ? f.guardTime : 0) + GUARD_TIME
  f.guard = true
}

export function viewScale(size: number): number {
  return Math.pow(Math.max(size, 0.02) / 0.6, 0.8)
}

/**
 * 道具在畫面上的倍率：跟著玩家的鏡頭縮放，玩家長大了道具也畫大一點才看得到。
 * 撿道具的碰撞用同一個大小，看起來碰到了才撿得到。
 */
export function itemScale(size: number): number {
  return viewScale(size) * 0.6
}

/** 遠古石碑、永久道具這些大東西的畫面倍率（最小是原本的大小）。 */
export function landmarkScale(size: number): number {
  return Math.max(1, viewScale(size) * 0.45)
}

/** 道具本體的半徑（倍率 1 的時候，公尺）。 */
export const ITEM_RADIUS = 0.42

/**
 * 玩家平常的游速（遊戲單位/秒）。照真實的魚：衝刺速度約 6 × 體長^0.6 公尺/秒
 * （十公分約每秒 1.5 公尺、一公尺約 6 公尺），平常游六成多，按住衝刺才是全速。
 */
export function playerSpeed(size: number): number {
  return 6.1 * Math.pow(size / 2, 0.6) * 2 * 0.65 * PACE
}

/** 跳出水面時重力的倍率（調小一點，衝出水面的弧線看起來比較舒服）。 */
const AIR_FLOAT = 0.49

/** 玩家的轉彎半徑（身長的倍數）。 */
const PLAYER_TURN = 0.3

/**
 * 這個個體的全速（遊戲單位/秒）：物種的 speed 是代表體型的速度，
 * 同一種魚大隻的快一點、小隻的慢一點（體長的 0.6 次方）。
 */
export function topSpeed(sp: Species, size: number): number {
  if (sp.habitat === 'air') return sp.speed
  return sp.speed * Math.pow(size / sp.size, 0.6)
}

/** 這個個體平常巡游的速度。 */
function cruiseSpeed(sp: Species, size: number): number {
  return topSpeed(sp, size) * (sp.burst > 0 ? sp.cruise / sp.burst : 0.3)
}

/**
 * 把速度往目標轉：沿著游動方向的加減速照 k；轉向（垂直於游動方向的改變）受轉彎半徑限制，
 * 游得越快轉彎越大，所以魚是畫著弧線轉彎，不會一瞬間調頭或從朝上翻到朝下。
 * 停下來的時候可以靠胸鰭原地慢慢轉。
 */
function steer(f: Fish, tx: number, ty: number, k: number, radius: number, dt: number): void {
  let dvx = (tx - f.vx) * k
  let dvy = (ty - f.vy) * k
  const s = Math.hypot(f.vx, f.vy)
  if (s > 1e-3) {
    const ux = f.vx / s
    const uy = f.vy / s
    const along = dvx * ux + dvy * uy
    let px = dvx - along * ux
    let py = dvy - along * uy
    const r = Math.max(0.02, radius * f.size)
    // 側向加速度上限 = 速度² / 轉彎半徑；慢的時候至少能原地轉
    const lim = (Math.max((s * s) / r, s * 1.5) + 0.5) * dt
    const pl = Math.hypot(px, py)
    if (pl > lim) {
      px *= lim / pl
      py *= lim / pl
    }
    dvx = along * ux + px
    dvy = along * uy + py
  }
  f.vx += dvx
  f.vy += dvy
}

/** 魚身中心可以到的水面高度（再高就是露出水面）。 */
export function surfaceTop(size: number): number {
  return -0.2 - size * 0.15
}

/** 魚在空中。 */
export function isAirborne(f: Fish): boolean {
  return f.y > surfaceTop(f.size)
}

/**
 * 空中的重力加速度。鏡頭隨體長拉遠、速度也隨體長變快，重力跟著變大，
 * 大魚小魚跳出水面的弧線在畫面上看起來差不多。
 */
export function airGravity(size: number): number {
  // 游速整體放慢後重力也跟著調小，跳出水面的高度不變，只是在空中停留久一點
  return (12 + 10 * size) * AIR_FLOAT * PACE ** 2
}

/**
 * 魚跳出水面最高跳多高：大約一到兩個體長（海豚、旗魚跳得最高也就幾公尺），
 * 再大的魚也不超過 5 公尺。
 */
export function leapHeight(size: number): number {
  return Math.min(1 + size * 1.2, 5)
}

/** 跳到 leapHeight 需要的出水速度。 */
function leapSpeed(size: number): number {
  return Math.sqrt(2 * airGravity(size) * leapHeight(size))
}

function localGrowthFactor(f: Fish): number {
  return habitatFactor(f.size, growthCapAt(f.x, Math.max(0, -f.y)))
}

/** 盯上玩家後，進入這個距離才全速追咬。 */
export function attackRange(size: number): number {
  return 2 + size * 1.5
}

/** 這種魚看得到多遠（公尺）：掠食者看得比較遠，獵物才會被盯上。 */
export function senseRange(sp: Species, size: number): number {
  return Math.min(90, (sp.hunter ? 14 : 10) + size * (sp.hunter ? 5 : 4))
}

/**
 * AI 移動朝向的單位向量：左右看水平速度，上下的傾角有上限。
 */
export function heading(f: Fish): [number, number] {
  const pitch = clamp(Math.atan2(f.vy, Math.max(Math.abs(f.vx), 0.5)), -1.1, 1.1)
  const side = f.vx < 0 ? -1 : 1
  return [side * Math.cos(pitch), Math.sin(pitch)]
}

/** 道具也使用和生物接觸相同的輪廓。 */
export const touchesBody = circleContact

/** 不看河豚有沒有膨脹時，eater 吃不吃得下 prey。 */
export function wouldEat(eater: Fish, prey: Fish): boolean {
  if (prey === eater || !prey.alive || !eater.alive) return false
  if (prey.shield > 0 || eater.stun > 0) return false
  const ratio =
    eater.playerId !== null ? (eater.mods?.mouth ?? 0.9) : preyRatio(SPECIES[eater.species]!)
  // 看的是獵物吞起來有多大：又高又胖的魚比同樣長的細長魚難吞
  const bulk = preySize(prey)
  if (bulk > eater.size * ratio) return false
  // 海鳥的嘴和食道有限，只吃得下比自己小很多的魚
  const maxPrey = SPECIES[eater.species]!.maxPreySize
  if (maxPrey !== undefined && bulk > maxPrey) return false
  // 濾食性的魚只吃很小的東西
  if (
    eater.playerId === null &&
    hasTrait(SPECIES[eater.species]!, 'filter') &&
    bulk > eater.size * 0.08
  )
    return false
  // AI 不吃同類
  if (eater.playerId === null && prey.playerId === null && prey.species === eater.species)
    return false
  return true
}

const biteCache = new Map<string, number>()

/**
 * 嘴的判定圓半徑（體長 1 的座標）：照頭部實際的粗細，大嘴的魚（gulp）張得比較開。
 * 不能只看體長，不然細長的鰻、管水母咬得到離頭好幾公尺遠、看起來根本沒碰到的東西。
 */
export function biteRadius(sp: Species): number {
  let r = biteCache.get(sp.key)
  if (r !== undefined) return r
  const front = snoutReach(sp)
  let hh = 0
  for (let i = 0; i <= 10; i++) {
    const z = front * (0.4 + 0.06 * i)
    hh = Math.max(hh, profileHalfHeight(sp, z, 1), profileHalfHeight(sp, z, -1))
  }
  r = hasTrait(sp, 'gulp') ? Math.min(0.4, hh * 2.2) : Math.min(0.25, hh * 1.5)
  r = Math.max(r, 0.03)
  biteCache.set(sp.key, r)
  return r
}

/** a 的嘴（吻端附近）有沒有碰到 b 的身體。大魚要用嘴咬到才算吃掉。 */
export function mouthTouches(a: Fish, b: Fish): boolean {
  const sp = SPECIES[a.species]!
  return contact(a, b, biteRadius(sp))
}

export const bodiesTouch = (a: Fish, b: Fish) => contact(a, b)

export function canEat(eater: Fish, prey: Fish): boolean {
  return wouldEat(eater, prey) && prey.puff < PUFF_GUARD
}

/** 海鳥最多衝進水面下幾公尺（潛水很深的鳥在遊戲裡也只衝一下就浮上來）。 */
const BIRD_DIVE_MAX = 6

/** 小地圖（雷達）看得到的半徑：大約畫面寬度的三、四倍，只預告附近的動靜。 */
export function sonarRange(size: number): number {
  return SONAR_SCREENS * screenHalfWidth(size)
}

/** 雷達的半徑是幾個（電腦畫面的）半寬。 */
const SONAR_SCREENS = 3.5

/** 電腦橫向畫面的半寬（遊戲單位），跟著鏡頭的縮放。 */
export function screenHalfWidth(size: number): number {
  return 5.25 * viewScale(size)
}

/**
 * 魚只在這個半徑外生成：在雷達範圍外，雷達上不會突然冒出點來；
 * 魚游進雷達、再游進畫面，一路都看得到。
 */
export function spawnRange(size: number): number {
  return sonarRange(size) + 0.3 * screenHalfWidth(size)
}

export interface WorldConfig {
  /** 每位玩家周圍（到生成帶外緣）維持多少條魚，再乘上這片海養得起的比例。 */
  targetPopulation: number
  /** 生成帶的寬度（幾個畫面半寬）。 */
  spawnBand: number
  /** 超出生成帶再遠多少就回收（幾個畫面半寬）。 */
  despawnExtra: number
  /** 每位玩家周圍維持幾個道具（再加上熱鬧程度的加成）。0 就不放道具。 */
  targetItems: number
}

/** 以個體實際位置判斷棲地。海鳥看海面，底棲生物看海床，洞穴專屬種不能出洞。 */
export function habitatAllows(sp: Species, x: number, y: number): boolean {
  if (ancientSea()) {
    // Allow visitors across adjacent banks, but keep large predators away from the entrance.
    if ((sp.key === 'pliosaurus' || sp.key === 'mosasaurus') && Math.abs(x) < 210) return false
    return true
  }
  // 水溫不對的海域不去：熱帶魚不會游進冷水裡，海豹也不會跑到熱帶
  if (sp.temp) {
    const t = surfaceTemp(x)
    if (t < sp.temp[0] || t > sp.temp[1]) return false
  }
  if (sp.habitat === 'air') return !sp.biomes || sp.biomes.includes(waterBiomeAt(x, 0))
  const cave = inCave(x, y)
  if (sp.habitat === 'cave' && !cave) return false
  if (!sp.biomes) return true
  const here = cave ? caveBiomeAt(x, y) : sp.bottom ? biomeAt(x) : waterBiomeAt(x, -y)
  return sp.biomes.includes(here)
}

export class World {
  trawl?: Trawl
  private trawlIn = 18
  private updateTrawl(dt: number) {
    const net = this.trawl
    if (net) {
      net.previous = net.x
      net.x += net.dir * dt * 1.65
      net.age += dt
      if (net.age > 105 || !offshore(net.x + net.dir * 30)) {
        this.trawl = undefined
        this.trawlIn = 140 + this.rng() * 100
      }
      return
    }
    if (this.config.targetPopulation === 0) return
    this.trawlIn -= dt
    if (this.trawlIn > 0) return
    const f = this.wonderAnchor()?.fish
    this.trawlIn = 6
    if (!f || f.size < 4 || f.y < -70 || !offshore(f.x)) return
    const dir = f.vx > 0 ? -1 : 1
    const x = f.x - dir * (spawnRange(f.size) + 30)
    if (!trawlLane(x, dir)) return
    this.trawl = new Trawl(x, dir)
    this.trawl.stock(this, this.rng)
  }
  readonly expedition = new Expedition()
  readonly trail = new FossilTrail()
  readonly survey = new AncientSurvey()
  restorePassage(p: Passage) {
    this.trail.passage = { seed: p.seed, x: p.x, y: p.y }
    this.survey.region = 0
    setMapSeed(-1 - p.seed)
    this.clearVisitors()
  }
  private clearVisitors() {
    for (const other of this.fish) if (other.playerId === null) other.alive = false
    this.removeDead()
    this.items.length = 0
    this.trawl = undefined
    this.pending = null
    this.expedition.event = undefined
    this.expedition.fall = undefined
    this.populationTimer = 0
    this.challengeBank = -1
    this.procession = undefined
    this.nextProcession = this.time + 14
    this.huntNext = false
    this.survey.challenges.reset()
    this.survey.resetTarget()
    this.survey.route = 'auto'
    this.rebuildGrid()
  }
  // Change local coordinates in the overlapping throat. Shift both interpolation
  // samples together so crossing preserves the exact path and momentum.
  crossFault(f: Fish) {
    if (!f.alive || f.playerId === null) return false
    const home = this.trail.passage
    const center = faultAt(home?.x ?? f.x)
    const dx = SHAFT_X - center,
      dy = FAULT_DEPTH - SHAFT_DEPTH
    if (home) {
      if (
        Math.abs(f.x - SHAFT_X) > 65 ||
        f.y < -SHAFT_DEPTH ||
        f.y > -SHAFT_DEPTH + 20 ||
        f.vy <= 0
      )
        return false
      this.survey.region = 0
      setMapSeed(home.seed)
      this.trail.passage = undefined
      this.clearVisitors()
    } else {
      if (Math.abs(f.x - center) > 65 || f.y > -FAULT_DEPTH || !this.trail.canEnter(f.size))
        return false
      this.restorePassage({ seed: getMapSeed(), x: center, y: -FAULT_DEPTH })
      this.trail.unlocked = true
    }
    const sign = home ? -1 : 1
    f.x += sign * dx
    f.px += sign * dx
    f.y += sign * dy
    f.py += sign * dy
    f.shield = Math.max(f.shield, 3)
    this.trail.survey(f)
    // Leave the throat empty. New arrivals must swim in from beyond sonar.
    this.rebuildGrid()
    return true
  }
  private faultCurrent(f: Fish, input: PlayerInput) {
    const home = this.trail.passage
    if (home) {
      if (Math.abs(f.x - SHAFT_X) < 35 && f.y < -SHAFT_DEPTH && input.y > 0.4)
        f.vy = Math.max(f.vy, 24)
      return
    }
    if (Math.abs(f.x - faultAt(f.x)) > 80 || f.y > -600) return
    if (f.y < -FAULT_DEPTH + 100 && !this.trail.canEnter(f.size)) {
      f.vy = Math.max(f.vy, 14)
    } else if (input.y > 0.4) f.vy = Math.max(f.vy, 42)
    else if (input.y < -0.4) f.vy = Math.min(f.vy, -32)
  }
  private nextProcession = 0
  private readonly leedsId = indices[2]!.find((id) => SPECIES[id]!.key === 'leedsichthys')!
  private huntNext = false
  private procession?: Procession
  private challengeBank = -1
  get migrants() {
    return this.procession?.kind === 'migration' && this.time < this.procession.until
      ? this.procession.members
      : undefined
  }
  private ancientEvent(f: Fish, entry: number) {
    if (this.procession && this.time >= this.procession.until) this.procession = undefined
    if (this.time < this.nextProcession || !this.config.targetPopulation) return
    // Guide a resident across the shelf without spawning a second filter feeder.
    if (this.challengeBank === 2) {
      const depth = clamp(-f.y, 18, 30)
      const dir = f.x > nearestRegion(f.x, 2) ? 1 : -1
      const giant =
        this.fish.find((g) => g.playerId === null && g.alive && g.species === this.leedsId) ??
        this.spawnWild(
          this.leedsId,
          f.x - dir * entry,
          -depth,
          sizeAt(SPECIES[this.leedsId]!, 0.62),
          dir,
        )
      if (!giant) {
        this.nextProcession = this.time + 4
        return
      }
      const duration = Math.max(
        40,
        Math.abs(giant.x - f.x) / (SPECIES[giant.species]!.speed * 0.52) + 10,
      )
      this.procession = {
        kind: 'passage',
        origin: 2,
        members: [giant],
        depth,
        direction: giant.x > f.x ? -1 : 1,
        until: this.time + duration,
      }
      this.events.push({ type: 'ancientEvent', kind: 'passage', species: giant.species, depth })
      this.nextProcession = this.time + duration + 5
      return
    }
    const hunt = this.huntNext && this.survey.region >= 2
    // Near a boundary, lead migrating groups from their home shelf into its neighbour.
    const towardEdge = f.x - nearestRegion(f.x, this.survey.region)
    const direction =
      !hunt && Math.abs(towardEdge) > regionWidth / 2 - 90
        ? Math.sign(towardEdge)
        : this.rng() < 0.5
          ? 1
          : -1
    const species = this.survey.ids[hunt ? 2 : 1]!
    const sp = SPECIES[species]!
    // Leave room for residents and avoid stacking multiple packs around a stationary player.
    if (
      this.fish.length > (this.survey.region === 1 ? 21 : 16) ||
      (hunt && this.fish.filter((g) => g.species === species).length > 1)
    ) {
      this.nextProcession = this.time + 5
      return
    }
    const depth = clamp(-f.y, 18, 30)
    // Account for travel from the radar edge before the encounter timer expires.
    const duration = (hunt ? 10 : 20) + Math.max(0, entry - 56) / (sp.speed * 0.52)
    const members: Fish[] = []
    for (let i = 0; i < (hunt ? 2 : 3); i++) {
      const dir = hunt && i === 1 ? -direction : direction
      const x = f.x - dir * (entry + (hunt ? 0 : i * 14))
      const y = -depth + (hunt ? i * 12 - 6 : (i - 1) * 9)
      const g = this.spawnWild(species, x, y, sizeAt(sp, 0.62), dir)
      if (g) {
        g.restTime = hunt ? 0 : duration
        members.push(g)
      }
    }
    if (members.length < 2) {
      for (const g of members) g.alive = false
      this.removeDead()
      this.nextProcession = this.time + 4
      return
    }
    const kind = hunt ? 'hunt' : 'migration'
    this.procession = {
      origin: this.survey.region,
      members,
      kind,
      direction,
      depth,
      until: this.time + duration,
    }
    this.events.push({ type: 'ancientEvent', kind, species, depth: Math.round(depth) })
    this.nextProcession =
      this.time +
      (hunt ? Math.max(duration, 60) : this.challengeBank === 1 ? Math.max(duration, 35) : 35)
    this.huntNext = !hunt && this.survey.region >= 2
  }
  private ancientPopulation(f: Fish) {
    const area = regionAt(f.x)
    this.survey.region = area
    const [inner, outer, despawn] = this.populationRadii(f.size)
    const entry = inner + 2
    for (const g of this.fish) {
      if (g.playerId === null && (g.x - f.x) ** 2 + (g.y - f.y) ** 2 > despawn ** 2) g.alive = false
    }
    this.removeDead()
    const bank =
      this.survey.route === 'giant' &&
      !this.survey.challenges.cleared.has(area) &&
      (area === 1 || area === 2)
        ? area
        : -1
    if (bank !== this.challengeBank) {
      this.challengeBank = bank
      if (bank !== -1) {
        const until = this.procession?.members.some((g) => g.alive) ? this.procession.until : 0
        this.nextProcession = Math.min(this.nextProcession, Math.max(until, this.time + 5))
      }
    }
    if (area !== 0 && f.y >= -85) this.ancientEvent(f, entry)
    else if (this.procession && this.time >= this.procession.until) this.procession = undefined
    this.fillAncientBand(f, entry, outer, 5)
  }
  // Seed nearby residents only before the first rendered frame, as in the modern sea.
  seedAncientPopulation(f: Fish) {
    if (!this.trail.passage) return
    this.survey.region = regionAt(f.x)
    this.fillAncientBand(f, f.size + 4, screenHalfWidth(f.size) * 1.8, 30)
    this.rebuildGrid()
  }
  private fillAncientBand(f: Fish, entry: number, outer: number, budget: number) {
    const area = this.survey.region
    const inBand = (x: number, y: number) => {
      const d2 = (x - f.x) ** 2 + (y - f.y) ** 2
      return d2 >= entry ** 2 && d2 <= outer ** 2
    }
    const limit = Math.min(this.config.targetPopulation, area >= 2 ? 12 : 20)
    for (let i = 0; i < budget && this.fish.length <= limit; i++) {
      // Choose the roster at the actual spawn point. A boundary can host both rosters.
      const side = Math.abs(f.vx) > 1 ? Math.sign(f.vx) : this.rng() < 0.5 ? -1 : 1
      const radius = entry + this.rng() * Math.max(0, outer - entry)
      // Below the lip, enter down the shaft when the lateral band is solid rock.
      let x = f.x + side * radius
      const vertical = f.y < -radius && waterSpan(x, 0, span)[0] > f.y + 68
      if (vertical) x = f.x + side * this.rng() * screenHalfWidth(f.size)
      const origin = regionAt(x)
      const ids = indices[origin]!
      const hasGiant =
        origin >= 2 &&
        this.fish.some((g) => g.species === indices[2]![2] || g.species === indices[3]![2])
      const missing = ids.find(
        (id) => !(hasGiant && id === ids[2]) && !this.fish.some((g) => g.species === id),
      )
      // Fill each niche before adding shoals. Never roll an extra apex predator.
      const pick = Math.floor(this.rng() * (ids.length - (origin >= 2 ? 1 : 0)))
      const id = missing ?? ids[origin >= 2 && pick >= 2 ? pick + 1 : pick]!
      const sp = SPECIES[id]!
      if (
        missing === undefined &&
        (sp.key === 'leedsichthys' || sp.key === 'archelon' || sp.key === 'xiphactinus')
      )
        continue
      const floor = waterSpan(x, 0, span)[0]
      const low = Math.max(floor + 4, vertical ? f.y + radius : f.y - 68)
      const high = Math.min(-5, vertical ? low + 8 : f.y + 68)
      if (low >= high) continue
      const y = sp.bottom
        ? floor + 1
        : sp.key === 'opabinia' || sp.key === 'waptia' || sp.key === 'hurdia'
          ? floor + 2 + this.rng() * 6
          : low + this.rng() * (high - low)
      if (!inBand(x, y) || Math.hypot(x - f.x, y - f.y) < f.size + sp.maxSize) continue
      const dir = x > f.x ? -1 : 1
      const leader = this.spawnWild(id, x, y, sizeAt(sp, this.rng()), dir)
      if (!leader || !sp.school) continue
      // Stagger the followers within schooling range. Charge them to both spawn budgets.
      const gap = Math.max(0.55, sp.maxSize * 1.25)
      for (let k = 1; k <= 2 && this.fish.length <= limit && i + 1 < budget; k++) {
        const px = x - dir * k * gap,
          py = y + (k === 1 ? 1 : -1) * gap * 0.52
        if (regionAt(px) !== origin || !inBand(px, py)) continue
        if (this.spawnWild(id, px, py, sizeAt(sp, this.rng()), dir)) i++
      }
    }
  }
  rewardExplorer(f: Fish, pearls: number, label: string) {
    if (f.playerId === null) return
    const ps = this.players.get(f.playerId)
    if (ps) ps.score += 250 * pearls
    if (!this.trail.passage) this.scatterItems('nutrient', 3, f.x, f.y, 8)
    this.events.push({ type: 'expedition', playerId: f.playerId, pearls, label, x: f.x, y: f.y })
  }

  readonly fish: Fish[] = []
  /** 海裡可以撿的道具。 */
  readonly items: Item[] = []
  private nextItemId = 1
  readonly players = new Map<string, PlayerState>()
  readonly config: WorldConfig = {
    targetPopulation: 23,
    spawnBand: 1.4,
    despawnExtra: 1,
    targetItems: 1,
  }
  time = 0

  private readonly byId = new Map<number, Fish>()
  private readonly grid = new SpatialHash<Fish>(24)
  private readonly queryBuf: Fish[] = []
  private readonly rng: () => number
  private nextId = 1
  /** 已經做過開局補魚的玩家；開局（在選單或剛重生）時才會在玩家身邊直接補滿。 */
  private readonly filled = new Set<string>()
  private populationTimer = 0
  /** 補魚時玩家附近已經有的物種（群數），挑魚種時避免同一種一直重複。 */
  private present: Map<number, number> | null = null
  /** 下一次稀有生物事件的倒數（秒）。 */
  private rareTimer = RARE_FIRST
  /** 這一步產生的事件（AI 思考時也會用到）。 */
  private events: WorldEvent[] = []
  /** 這一局已經被碰過的遺跡（遺跡 id）。 */
  readonly relicsTaken = new Set<number>()
  /** 正在挑選生成物種的地方的海面水溫（只在挑選的時候有值）。 */
  private spawnTemp: number | null = null
  /** 打開過的沉船寶箱（沉船編號）。 */
  readonly chestsTaken = new Set<number>()
  /** 撞開過的巨蚌（巨蚌編號）。 */
  readonly clamsTaken = new Set<number>()
  /** 打開過的洞窟寶藏（洞窟格子編號）。 */
  readonly hoardsTaken = new Set<number>()
  /**
   * 撞開了、寶物還沒拿的巨蚌、寶箱和寶藏 → 撞開的時間：剛撞開時魚被彈開，
   * 過一下子才拿得到。只記在這一局的記憶裡（重新載入又是關著的）。
   */
  readonly clamsOpen = new Map<number, number>()
  readonly chestsOpen = new Map<number, number>()
  readonly hoardsOpen = new Map<number, number>()
  /** 這一局撿走的永久道具。 */
  readonly vitalsTaken = new Set<number>()
  /** 已經撿滿的永久道具種類：碰到也不會撿起來，留在原地。 */
  vitalFull: ReadonlySet<VitalKind> = new Set()
  /** 玩家讀完了全部遠古記憶（深淵之母才會出現）。 */
  loreComplete = false
  /** 圖鑑已經集滿的生態域：玩家在裡面有專精加成。 */
  mastered: ReadonlySet<Biome> = new Set()
  /** 這一局已經出現過的傳說生物（物種 key）。 */
  readonly legendsMet = new Set<string>()
  /** 下一次自然奇景的倒數（秒）與傳說生物的檢查倒數。 */
  private phenomenonTimer = PHENOMENON_FIRST
  private reachedOpenSea = false
  private legendTimer = LEGEND_CHECK
  /** 已經出現預兆、幾秒後才發生的事。 */
  private pending:
    | {
        what: 'phenomenon'
        kind: PhenomenonKind
        x: number
        y: number
        at: number
        playerId: string
      }
    | { what: 'legend'; species: number; at: number; playerId: string }
    | null = null

  /** 世界的亂數種子。 */
  private readonly seed: number

  constructor(seed = 1, config: Partial<WorldConfig> = {}) {
    this.seed = seed
    this.rng = mulberry32(seed)
    Object.assign(this.config, config)
  }

  /** 一天裡的時刻 0..1（0 午夜、0.5 正午）。 */
  get phase(): number {
    return dayPhase(this.time)
  }

  /** 日照 0（夜）..1（白天）。 */
  get light(): number {
    return daylight(this.phase)
  }

  /** 現在的天氣（整片海都一樣）。 */
  get weather(): Weather {
    if (this.weatherTime !== this.time) {
      this.weatherNow = weatherAt(this.time, this.seed)
      this.weatherTime = this.time
    }
    return this.weatherNow
  }
  private weatherNow: Weather = weatherAt(0, 0)

  /** 閃電的亮度 0..1（暴風雨時才有）。 */
  get lightning(): number {
    return lightningAt(this.time, this.seed, this.weather.storm)
  }
  private weatherTime = NaN

  /**
   * 暴風雨時海面附近的水流（每秒幾個遊戲單位）：越靠近海面越急，十公尺以下就沒有了；
   * 魚越快越不怕，最多推得動自己全速的三成五，用力游還是游得回去。洞裡不受影響。
   */
  private stormDrift(f: Fish, sp: Species): number {
    const w = this.weather
    if (w.storm <= 0 || f.y < -STORM_DEPTH || f.y > 0) return 0
    if (inCave(f.x, f.y)) return 0
    const k = w.storm * (1 + f.y / STORM_DEPTH)
    const top = f.playerId !== null ? playerSpeed(f.size) : topSpeed(sp, f.size)
    // 海面的浪一陣一陣的：強弱隨時間和位置起伏
    const gust = 0.7 + 0.3 * Math.sin(this.time * 0.9 + f.x * 0.05)
    return w.wind * k * gust * Math.min(3, top * 0.35)
  }

  /** 這種生物現在醒著（夜行性的白天休息、日行性的晚上休息）。 */
  awake(sp: Species): boolean {
    if (sp.active === 'night') return this.light < 0.6
    if (sp.active === 'day') return this.light > 0.4
    return true
  }

  /** 現在的棲息深度範圍：會洄游的生物晚上浮到表層。 */
  depthRange(sp: Species): [number, number] {
    // 地圖沒有潮間帶，海溝也比圖鑑記錄的極限深度淺。只調整遊戲內可活動水深。
    if (this.trail.passage) return [0, 1900]
    const min = sp.migrate && this.light < 0.5 ? 0 : sp.minDepth
    return [Math.min(min, 5500), sp.bottom ? Math.max(20, sp.maxDepth) : sp.maxDepth]
  }

  getFish(id: number): Fish | undefined {
    return this.byId.get(id)
  }

  playerFish(playerId: string): Fish | undefined {
    const ps = this.players.get(playerId)
    if (!ps || !ps.alive) return undefined
    return this.byId.get(ps.fishId)
  }

  spawnFish(species: number, x: number, y: number, size?: number, dir?: number): Fish {
    const sp = SPECIES[species]!
    const facing = dir ?? (this.rng() < 0.5 ? -1 : 1)
    const cruise = cruiseSpeed(sp, size ?? sp.size)
    const f: Fish = {
      id: this.nextId++,
      species,
      size: size ?? sp.size,
      x,
      y,
      vx: facing * cruise,
      vy: 0,
      dx: facing * cruise,
      dy: 0,
      thinkTimer: this.rng() * THINK_INTERVAL,
      wanderDir: facing,
      wanderPitch: 0,
      chaseTime: 0,
      stare: 0,
      restTime: 0,
      fleeing: false,
      rare: false,
      targetId: -1,
      stalkId: -1,
      stalkTime: 0,
      playerId: null,
      stamina: 1,
      oxygen: 1,
      tired: false,
      shield: 0,
      alive: true,
      blocked: false,
      puff: 0,
      puffTimer: 0,
      puffRest: 0,
      stun: 0,
      poison: 0,
      hurtTimer: 0,
      hp: 1,
      shelter: '',
      boosting: false,
      dash: 0,
      dashCooldown: 0,
      cooldown: 0,
      reentry: 0,
      haste: 0,
      vigor: 0,
      guard: false,
      guardTime: 0,
      glowTime: 0,
      glide: 0,
      leap: 0,
      px: x,
      py: y,
      mods: null,
    }
    // 不是每隻掠食者都餓著：約一半剛吃飽，要過一陣子才會開始獵食
    if (sp.hunter && this.rng() < 0.5) f.restTime = this.rng() * 40
    this.fish.push(f)
    this.byId.set(f.id, f)
    return f
  }

  /**
   * 放一位玩家進海裡。form 是這一局的形態（決定外表與技能），mods 是能力倍率
   * （不給就是形態的基本值）。
   */
  addPlayer(
    playerId: string,
    pos: { x: number; y: number } = SPAWN_POINT,
    form: FormId = 'classic',
    mods?: Mods,
  ): Fish {
    const existing = this.playerFish(playerId)
    if (existing) return existing
    const candidate = pos.x + (this.rng() - 0.5) * 20
    const radius = PLAYER_START_SIZE * 0.6
    const half = PLAYER_START_SIZE * 0.3
    let x = candidate
    let y = pos.y
    if (!fitsWater(x, y, radius, half)) {
      // 隨機偏移落進礁岩時，從原出生點往兩側找可容納整條魚的水域。
      x = SPAWN_POINT.x
      y = SPAWN_POINT.y
      for (let i = 0; i <= 40; i++) {
        const px = pos.x + Math.ceil(i / 2) * (i % 2 ? 1 : -1)
        const [lo, hi] = waterSpan(px, pos.y, span)
        const py = clamp(pos.y, lo + radius, hi - radius)
        if (!fitsWater(px, py, radius, half)) continue
        x = px
        y = py
        break
      }
    }
    const f = this.spawnFish(formSpecies(form) ?? PLAYER_SPECIES, x, y, PLAYER_START_SIZE, 1)
    f.vx = f.vy = 0
    f.playerId = playerId
    f.shield = SPAWN_SHIELD
    f.restTime = 0
    f.mods = mods ?? { ...baseMods(), ...formOf(form).mods }
    this.players.set(playerId, {
      fishId: f.id,
      score: 0,
      kills: 0,
      alive: true,
      form,
      mastery: false,
      schoolStreak: 0,
      schoolUntil: 0,
    })
    return f
  }

  respawnPlayer(playerId: string, form?: FormId, mods?: Mods): Fish {
    const prev = this.players.get(playerId)?.form
    this.removePlayer(playerId)
    return this.addPlayer(playerId, SPAWN_POINT, form ?? prev, mods)
  }

  /** 換掉玩家的能力倍率（選了新的演化天賦）。 */
  setMods(playerId: string, mods: Mods): void {
    const f = this.playerFish(playerId)
    if (f) f.mods = mods
  }

  removePlayer(playerId: string): void {
    const f = this.playerFish(playerId)
    if (f) f.alive = false
    this.players.delete(playerId)
    this.filled.delete(playerId)
    this.removeDead()
  }

  /** 某體型玩家周圍的生成範圍：[內半徑, 外半徑, 回收半徑]。 */
  populationRadii(size: number): [number, number, number] {
    const c = this.config
    const hw = screenHalfWidth(size)
    const min = spawnRange(size)
    const max = min + c.spawnBand * hw
    return [min, max, max + c.despawnExtra * hw]
  }

  step(dt: number, inputs: ReadonlyMap<string, PlayerInput> = new Map()): WorldEvent[] {
    const events: WorldEvent[] = []
    this.events = events
    this.time += dt
    if (!this.trail.passage) this.updateTrawl(dt)
    for (const f of this.fish) {
      f.px = f.x
      f.py = f.y
      f.shelter = inKelp(f.x, f.y, f.size) ? '巨藻' : shelterAt(f.x, f.y, f.size)
    }

    this.rebuildGrid()
    for (const f of this.fish) {
      const puff = f.puff
      if (f.playerId !== null) {
        const input = inputs.get(f.playerId) ?? ZERO_INPUT
        this.updatePlayer(f, input, dt)
        this.faultCurrent(f, input)
      } else if (SPECIES[f.species]!.habitat === 'air') this.updateBird(f, dt)
      else this.updateAI(f, dt)
      if (f.puff > puff) {
        bodySpan(f, f.x, f.y, f.squeeze ? SQUEEZE_BODY : 1, span)
        if (f.y < span[0] || f.y > span[1]) f.puff = puff
      }
    }
    for (const f of this.fish) {
      this.integrate(f, dt, events)
      if (this.trawl && SPECIES[f.species]!.habitat !== 'air') this.trawl.constrain(f)
      if (f.playerId !== null) {
        this.unstick(f, dt, inputs.get(f.playerId) ?? ZERO_INPUT)
        continue
      }
      const sp = SPECIES[f.species]!
      if (!sp.biomes && !sp.temp && sp.habitat !== 'cave') continue
      if (habitatAllows(sp, f.x, f.y) || !habitatAllows(sp, f.px, f.py)) continue
      // 追獵或逃跑也不能越界，掉頭回到原水域。
      f.x = f.px
      f.y = f.py
      f.vx = -f.vx
      f.vy = -f.vy
      f.dx = -f.dx
      f.dy = -f.dy
      f.wanderDir = f.vx < 0 ? -1 : 1
      f.targetId = -1
      f.stalkId = -1
    }

    const fall = this.expedition.fall
    if (fall) {
      if (fall.y > fall.bottom) {
        fall.y = Math.max(fall.bottom, fall.y - dt * 4)
        if (fall.y === fall.bottom) {
          fall.until = this.time + 75
          this.feedScavengers(fall.x, fall.y, this.wonderAnchor()?.fish.size ?? 4)
        }
      } else if (this.time >= fall.until) this.expedition.fall = undefined
    }
    for (const f of this.fish) {
      if (f.alive) {
        const style = poseOf(SPECIES[f.species]!)
        const pose = (f.pose ??= initialPose(f, style))
        const { yaw, pitch } = pose
        advancePose(
          f,
          style,
          dt,
          f.playerId !== null && isAirborne(f),
          f.targetId >= 0 ? this.getFish(f.targetId) : undefined,
        )
        if ((pose.yaw !== yaw || pose.pitch !== pitch) && SPECIES[f.species]!.habitat !== 'air') {
          bodySpan(f, f.x, f.y, f.squeeze ? SQUEEZE_BODY : 1, span)
          if (f.y < span[0] - 0.001 || f.y > span[1] + 0.001) {
            pose.yaw = yaw
            pose.pitch = pitch
          }
        }
      }
    }
    this.rebuildGrid()
    this.huntGiants()
    this.resolveEating(events)
    this.resolveContacts(events)
    if (!this.trail.passage) this.pickItems(events)
    this.breathe(dt, events)
    this.removeDead()

    if (this.trail.passage) {
      const player = this.wonderAnchor()?.fish
      if (player) {
        const region = regionAt(player.x)
        if (!this.survey.visited.has(region)) {
          this.survey.visited.add(region)
          this.rewardExplorer(player, 1, '探索失落之海 · ' + regions[region])
        }
        const challenges = this.survey.challenges
        if (this.survey.route === 'giant') {
          const active =
            this.procession && this.time < this.procession.until ? this.procession : undefined
          const cleared = challenges.update(player, region, dt, active)
          if (cleared) {
            player.size += bonusSize(player.size, 1)
            this.rewardExplorer(player, 4, cleared + '完成 · 體長 +1 cm')
          }
        } else challenges.reset()
        const reward = this.survey.update(player, this.fish, dt)
        if (reward) this.rewardExplorer(player, reward.pearls, reward.label)
      } else {
        this.survey.resetTarget()
        this.survey.challenges.reset()
      }
    }
    this.populationTimer -= dt
    if (this.populationTimer <= 0) {
      this.populationTimer = 0.25
      const focus = this.wonderAnchor()?.fish
      if (focus) this.trail.survey(focus)
      if (this.trail.passage) {
        if (focus) this.ancientPopulation(focus)
        return events
      }
      this.maintainPopulation()
      this.updateMastery()
      this.maintainItems()
      this.rareTimer -= 0.25
      if (this.rareTimer <= 0) {
        // 每兩三分鐘到五分鐘一次；這次附近沒有合適的就晚一點再試
        this.rareTimer = this.rareEvent() ? 150 + this.rng() * 150 : 30
      }
      const anchor = this.wonderAnchor()
      if (anchor && anchor.fish.size >= 4 && !this.reachedOpenSea) {
        this.reachedOpenSea = true
        this.phenomenonTimer = Math.min(45, this.phenomenonTimer)
      }
      if (anchor) this.expedition.update(this, anchor.fish, 0.25)
      this.updateWonders()
    }
    return events
  }

  private rebuildGrid(): void {
    this.grid.clear()
    for (const f of this.fish) if (f.alive) this.grid.insert(f)
  }

  /** 每條魚共通的計時器。 */
  private tickTimers(f: Fish, dt: number): void {
    f.stun = Math.max(0, f.stun - dt)
    f.poison = Math.max(0, f.poison - dt)
    f.hurtTimer = Math.max(0, f.hurtTimer - dt)
    // 缺氧的時候不會回血
    if (!f.boosting && f.oxygen > 0) f.hp = Math.min(1, f.hp + dt * HP_REGEN * (f.mods?.regen ?? 1))
    f.dash = Math.max(0, f.dash - dt)
    f.dashCooldown = Math.max(0, f.dashCooldown - dt)
    f.cooldown = Math.max(0, f.cooldown - dt)
    f.reentry = Math.max(0, f.reentry - dt)
    f.haste = Math.max(0, f.haste - dt)
    f.vigor = Math.max(0, f.vigor - dt)
    f.puffRest = Math.max(0, f.puffRest - dt)
    f.guardTime = Math.max(0, f.guardTime - dt)
    if (f.guard && f.guardTime <= 0) f.guard = false
    f.glowTime = Math.max(0, f.glowTime - dt)
  }

  private updatePlayer(f: Fish, input: PlayerInput, dt: number): void {
    f.shield = Math.max(0, f.shield - dt)
    this.tickTimers(f, dt)
    const mods = f.mods ?? baseMods()
    // 河豚形態鼓起來之後慢慢消下去
    if (f.puffTimer > 0 || f.puff > 0) {
      f.puffTimer = Math.max(0, f.puffTimer - dt)
      f.puff = clamp(f.puff + (f.puffTimer > 0 ? dt * 6 : -dt * 0.8), 0, 1)
    }
    if (input.skill && f.cooldown <= 0 && f.stun <= 0 && f.alive) this.useSkill(f)
    let ix = input.x
    let iy = input.y
    const len = Math.hypot(ix, iy)
    if (len > 1) {
      ix /= len
      iy /= len
    }
    const moving = len > 0.1
    const airborne = f.y > surfaceTop(f.size)
    // 體力用光就累了，要回復到一定程度才能再衝；否則體力在 0 附近一跳一跳，
    // 每隔一幀就衝刺一下，看起來沒體力還是游得很快
    if (f.tired && f.stamina >= TIRED_RECOVER) f.tired = false
    const boosting = input.boost && moving && !f.tired && !airborne && f.poison <= 0
    f.boosting = boosting
    f.stamina = clamp(
      f.stamina +
        (boosting ? ((-dt / 2.5) * mods.drain * 100) / mods.maxStamina : (dt / 5) * mods.recover) +
        // 營養團：一段時間內持續回體力，衝刺時也回（衝得比較久）
        (f.vigor > 0 ? dt * VIGOR_RATE : 0),
      0,
      1,
    )
    if (f.stamina <= 0) f.tired = true
    if (airborne) {
      // 在空中無法控制，只受重力影響；飛魚形態按住衝刺可以張開胸鰭滑翔一陣子
      const gliding = mods.glide && input.boost && f.glide > 0 && f.vy < 0
      if (gliding) {
        f.glide = Math.max(0, f.glide - dt)
        f.vy = Math.max(f.vy - airGravity(f.size) * 0.08 * dt, -1.5)
        f.vx += (ix * playerSpeed(f.size) * 1.2 - f.vx) * Math.min(1, dt * 0.8)
      } else {
        f.vy -= airGravity(f.size) * dt
      }
      return
    }
    f.glide = mods.glide ? 3 : 0
    if (f.stun > 0) {
      // 麻痺：無法控制，慢慢停下來
      const k = Math.min(1, dt * 2)
      f.vx -= f.vx * k
      f.vy -= f.vy * k
      return
    }
    const speed =
      playerSpeed(f.size) *
      mods.speed *
      (this.players.get(f.playerId!)?.mastery ? MASTERY_SPEED : 1) *
      (boosting ? BOOST_MULTIPLIER : 1) *
      (f.poison > 0 ? POISON_SLOW : 1) *
      (f.haste > 0 ? HASTE_MULTIPLIER : 1) *
      (f.dash > 0 ? DASH_MULTIPLIER : 1) *
      (1 - f.puff * 0.5)
    // 剛落水：順著慣性往下鑽，水的阻力慢慢把魚停下來，之後才恢復控制
    const k = Math.min(1, dt * (f.reentry > 0 ? 1.2 : 3))
    steer(f, ix * speed, iy * speed, k, PLAYER_TURN, dt)
  }

  private updateAI(f: Fish, dt: number): void {
    const sp = SPECIES[f.species]!
    f.restTime = Math.max(0, f.restTime - dt)
    this.tickTimers(f, dt)
    // 河豚：受威脅時很快鼓起來，危險過去才慢慢消下去
    if (f.puffTimer > 0 || f.puff > 0) {
      f.puffTimer = Math.max(0, f.puffTimer - dt)
      f.puff = clamp(f.puff + (f.puffTimer > 0 ? dt * 6 : -dt * 0.6), 0, 1)
    }
    if (isAirborne(f)) {
      // 躍出水面：只受重力；飛魚張開胸鰭滑翔，慢慢往下飄
      f.leap = 0
      f.glide = Math.max(0, f.glide - dt)
      const gliding = f.glide > 0 && f.vy < 0
      f.vy -= airGravity(f.size) * (gliding ? 0.08 : 1) * dt
      if (gliding) f.vy = Math.max(f.vy, -1.5)
      return
    }
    if (f.stun > 0) {
      const k = Math.min(1, dt * 2)
      f.vx -= f.vx * k
      f.vy -= f.vy * k
      return
    }
    if (f.leap > 0) {
      // 往斜上方全力衝刺，直到衝出水面
      f.leap -= dt
      const sp = SPECIES[f.species]!
      const k = Math.min(1, dt * 6)
      const up = Math.min(topSpeed(sp, f.size) * 1.1, leapSpeed(f.size))
      f.vx += ((f.vx < 0 ? -1 : 1) * up * 0.55 - f.vx) * k
      f.vy += (up - f.vy) * k
      return
    }
    f.thinkTimer -= dt
    if (f.thinkTimer <= 0) {
      f.thinkTimer += THINK_INTERVAL
      this.think(f, sp)
    }
    let mul = Math.pow(f.size / sp.size, 0.6)
    if (f.poison > 0) mul *= POISON_SLOW
    if (f.puff > 0) mul *= 1 - f.puff * 0.8
    if (f.dash > 0) mul *= DASH_MULTIPLIER
    // 追玩家的魚有速度上限：再大的魚，玩家衝刺都逃得掉；只有撲上來那一下比玩家衝刺快一點
    const chasedId = f.targetId >= 0 ? f.targetId : f.stalkId
    const chased = chasedId >= 0 ? this.byId.get(chasedId) : undefined
    if (chased && chased.playerId !== null) {
      const run = playerSpeed(chased.size) * (chased.mods?.speed ?? 1) * BOOST_MULTIPLIER
      const lunge = Math.hypot(chased.x - f.x, chased.y - f.y) <= attackRange(f.size)
      const cap = run * (lunge ? PURSUIT_LUNGE : PURSUIT_CHASE)
      const v = Math.hypot(f.dx, f.dy) * mul
      if (v > cap) mul *= cap / v
    }
    // 水有阻力也有慣性：轉向、加速都要一點時間，不會一瞬間掉頭
    const k = Math.min(
      1,
      dt * (1 + 1.2 / Math.sqrt(f.size)) * (f.dash > 0 ? 3 : 1) * (f.reentry > 0 ? 0.3 : 1),
    )
    steer(f, f.dx * mul, f.dy * mul, k, sp.turnRadius, dt)
  }

  /** 玩家發動形態的技能。 */
  private useSkill(f: Fish): void {
    const form = formOf(this.players.get(f.playerId!)?.form)
    if (!form.skill) return
    f.cooldown = form.cooldown * (f.mods?.cooldown ?? 1)
    if (form.skill === 'puff') {
      f.puffTimer = 3.5
      this.events.push({ type: 'puff', x: f.x, y: f.y, size: f.size })
    } else if (form.skill === 'ink') {
      // 墨汁擋住視線：盯上你的全部跟丟、愣一下；自己往前爆衝
      f.dash = 1
      f.stamina = Math.min(1, f.stamina + 0.3)
      f.tired = false
      const r = 8 + f.size * 5
      for (const o of this.grid.query(f.x, f.y, r, this.queryBuf)) {
        if (o.playerId !== null || !o.alive) continue
        if (o.targetId === f.id || (o.x - f.x) ** 2 + (o.y - f.y) ** 2 < (r * 0.5) ** 2) {
          o.targetId = -1
          o.restTime = Math.max(o.restTime, 3)
          o.stun = Math.max(o.stun, 0.6)
        }
      }
      this.events.push({ type: 'ink', x: f.x, y: f.y, size: f.size * 1.5, playerId: null })
    } else {
      // 放電：身邊體型不比你小太多的全部麻痺
      this.discharge(f, 0.4, 2.2)
      f.cooldown = form.cooldown * (f.mods?.cooldown ?? 1)
    }
    this.events.push({ type: 'skill', playerId: f.playerId!, skill: form.skill, x: f.x, y: f.y })
  }

  /** 電鰻放電：附近比牠大的魚全部麻痺一陣子。 */
  private discharge(f: Fish, minRatio = 0.8, stun = 1.6): void {
    const radius = 6 + f.size * 3
    f.cooldown = 6
    this.events.push({ type: 'shock', x: f.x, y: f.y, radius })
    for (const o of this.grid.query(f.x, f.y, radius, this.queryBuf)) {
      if (o === f || !o.alive || o.size < f.size * minRatio || o.shield > 0) continue
      if ((o.x - f.x) ** 2 + (o.y - f.y) ** 2 > radius * radius) continue
      o.stun = stun
      o.targetId = -1
      if (o.playerId === null) o.restTime = 4
      this.events.push({
        type: 'hurt',
        fishId: o.id,
        playerId: o.playerId,
        kind: 'shock',
        sourceSpecies: f.species,
        x: o.x,
        y: o.y,
      })
      this.damage(o, f, DAMAGE.shock, this.events)
    }
  }

  /**
   * 每條魚、每個時刻固定的亂數 0..1（salt 區分用途）。不動共用的亂數序列，
   * 加新的行為不會改變其他行為的隨機結果。
   */
  /** 這條魚貼著海底（或洞底）：離底下的岩面不到自己一個多身長。 */
  private hugsFloor(f: Fish): boolean {
    return f.y < waterSpan(f.x, f.y, this.hugSpan)[0] + f.size * 1.2 + 0.8
  }
  private readonly hugSpan: [number, number] = [0, 0]

  private roll(f: Fish, salt: number): number {
    return hash2(f.id, Math.floor(this.time / THINK_INTERVAL), this.seed * 8 + salt)
  }

  /**
   * 餓著的大魚遠遠盯著的玩家：已經盯著的就繼續（離開雷達範圍、吃不下了、盯太久就放棄），
   * 還沒盯的偶爾注意到雷達範圍內最近、吃得下的玩家。able 是這條魚現在能不能獵食。
   */
  private stalkTarget(f: Fish, sp: Species, able: boolean): Fish | null {
    if (!able || f.rare || sp.habitat === 'cave') {
      f.stalkId = -1
      return null
    }
    if (f.stalkId >= 0) {
      const t = this.byId.get(f.stalkId)
      f.stalkTime += THINK_INTERVAL
      if (
        t &&
        t.alive &&
        t.playerId !== null &&
        canEat(f, t) &&
        !screened(f, t, Math.hypot(t.x - f.x, t.y - f.y)) &&
        habitatAllows(sp, t.x, t.y) &&
        Math.hypot(t.x - f.x, t.y - f.y) <= sonarRange(t.size) * 1.2 &&
        f.stalkTime <= STALK_GIVE_UP
      )
        return t
      // 跟丟了或沒耐心了：晃一陣子再說
      if (f.stalkTime > STALK_GIVE_UP) f.restTime = 10 + this.roll(f, 2) * 10
      f.stalkId = -1
      return null
    }
    // 正在追別的魚就專心追，不會分心去盯玩家
    if (f.targetId >= 0 && this.byId.get(f.targetId)?.playerId == null) return null
    if (this.roll(f, 1) >= STALK_CHANCE * THINK_INTERVAL) return null
    let best: Fish | null = null
    let bestD = Infinity
    for (const ps of this.players.values()) {
      const p = ps.alive ? this.byId.get(ps.fishId) : undefined
      if (!p || !p.alive || p.y >= 0 || !canEat(f, p) || !habitatAllows(sp, p.x, p.y)) continue
      // 躲在海底：有一部分機會沒被注意到
      if (this.hugsFloor(p) && this.roll(f, 5) < FLOOR_HIDE_SKIP) continue
      const d = Math.hypot(p.x - f.x, p.y - f.y)
      if (d > sonarRange(p.size) || d >= bestD || screened(f, p, d)) continue
      let watchers = 0
      for (const o of this.fish) if (o.stalkId === p.id) watchers++
      if (watchers >= STALK_MAX) continue
      best = p
      bestD = d
    }
    if (best) {
      f.stalkId = best.id
      f.stalkTime = 0
    }
    return best
  }

  private think(f: Fish, sp: Species): void {
    const sense = senseRange(sp, f.size)
    const near = this.grid.query(f.x, f.y, sense, this.queryBuf)
    const awake = this.awake(sp)
    const canHunt = sp.hunter && f.restTime <= 0 && awake
    // 水母不會逃，只是隨波漂
    const drifter = sp.group === 'jelly'
    const inker = hasTrait(sp, 'ink')
    const ambush = hasTrait(sp, 'ambush')
    /** 伏擊型的魚只在獵物進入這個距離時才出擊。 */
    const strike = f.size * 3 + 5
    const puffer = hasTrait(sp, 'puff')
    const shocker = hasTrait(sp, 'shock')
    let lure: Fish | null = null
    let lureD = Infinity
    const schoolR = 4 + f.size * 5

    let threat: Fish | null = null
    let threatD = Infinity
    let prey: Fish | null = null
    let preyD = Infinity
    let preyPriority = -1
    let n = 0
    let cx = 0,
      cy = 0
    let ax = 0,
      ay = 0
    let sx = 0,
      sy = 0

    for (const o of near) {
      if (o === f || !o.alive) continue
      const ox = o.x - f.x
      const oy = o.y - f.y
      const d = Math.hypot(ox, oy)
      if (screened(f, o, d)) continue
      const osp = SPECIES[o.species]!
      // 只怕真的吞得下自己的：體型差不多、嘴巴太小或濾食的大魚都不怕
      const mouth = o.playerId !== null ? (o.mods?.mouth ?? 0.9) : preyRatio(osp)
      const bulk = f.size * girth(sp)
      const dangerous =
        bulk <= o.size * mouth &&
        (o.playerId !== null || osp.hunter) &&
        (o.playerId !== null || !hasTrait(osp, 'filter') || bulk <= o.size * 0.08) &&
        bulk <= (osp.maxPreySize ?? Infinity) &&
        // 海鳥只威脅得到靠近水面、牠吞得下的魚
        (osp.habitat !== 'air' ||
          (f.y > -Math.min(osp.dive ?? 1, BIRD_DIVE_MAX) - 2 &&
            bulk <= (osp.maxPreySize ?? Infinity)))
      if (dangerous && (puffer || shocker) && f.stun <= 0) {
        // 天敵靠太近：河豚膨脹，電鰻放電
        const close = d < f.size * 2 + o.size
        // 鼓一次撐 PUFF_HOLD 秒就消下去，之後要休息一陣子才能再鼓：
        // 天敵一直待在旁邊也不會永遠鼓著，消下去的這段時間吃得掉
        if (close && puffer && f.puffRest <= 0 && f.puffTimer <= 0 && f.puff < 0.1) {
          this.events.push({ type: 'puff', x: f.x, y: f.y, size: f.size })
          f.puffTimer = PUFF_HOLD
          f.puffRest = PUFF_HOLD + PUFF_COOLDOWN
        }
        if (close && shocker && f.cooldown <= 0) this.discharge(f)
      }
      // 頭足類被追近了就噴墨
      if (dangerous && inker && f.cooldown <= 0 && f.stun <= 0 && d < f.size * 2 + o.size * 0.8)
        this.squirt(f, o)
      // 身上有發光藻的玩家也像一盞誘餌燈：比自己小很多的魚被光吸引游過來（真的海裡，
      // 浮游生物和小魚會往光聚集）
      const glowing = o.playerId !== null && o.glowTime > 0 && o.size > f.size * GLOW_LURE_RATIO
      if (dangerous && (glowing || (hasTrait(osp, 'lure') && o.size > f.size * 2.5))) {
        // 小魚被深海魚的發光誘餌吸引，不把牠當成危險
        if (d < lureD && d < 10 + o.size * 2.5) {
          lureD = d
          lure = o
        }
        continue
      }
      if (dangerous && !drifter) {
        if (d < threatD) {
          threatD = d
          threat = o
        }
      } else if (
        canHunt &&
        (o.playerId !== null || o.size > f.size * 0.05) &&
        // 天上的鳥只有會跳的魚追得到
        (o.y < 0 || hasTrait(sp, 'leap')) &&
        canEat(f, o) &&
        d <= sense &&
        (!ambush || d < strike || f.targetId === o.id)
      ) {
        // 已鎖定或游到嘴邊的玩家，不會被路過的小魚引開。
        const priority = o.playerId !== null && (f.targetId === o.id || d <= strike) ? 1 : 0
        if (priority > preyPriority || (priority === preyPriority && d < preyD)) {
          preyPriority = priority
          preyD = d
          prey = o
        }
      }
      if (sp.school && o.species === f.species && d < schoolR) {
        n++
        cx += ox
        cy += oy
        ax += o.vx
        ay += o.vy
        if (d < f.size * 1.5 + 0.5 && d > 1e-4) {
          sx -= ox / d
          sy -= oy / d
        }
      }
    }

    let dirX: number
    let dirY: number
    let speed: number

    // 真的魚看到掠食者不會馬上狂奔，而是分級反應：
    // 1. 警戒：掠食者在一兩個身長外，只是慢慢游開、保持距離，速度跟著對方逼近的快慢
    //    （對方停著或只是經過，就悠哉地避開；對方慢慢靠過來，就差不多的速度退開）；
    // 2. 驚逃：真的被衝過來、或靠到快咬得到的距離，才爆發全速逃命。
    // 睡覺（不是活動時段）的魚反應比較慢，讓掠食者靠得更近
    let fleeD = 0
    let panic = false
    let closing = 0
    if (threat) {
      const rx = f.x - threat.x
      const ry = f.y - threat.y
      closing = (threat.vx * rx + threat.vy * ry) / (Math.hypot(rx, ry) || 1)
      const pace =
        threat.playerId !== null
          ? playerSpeed(threat.size) * 0.5
          : topSpeed(SPECIES[threat.species]!, threat.size) * 0.3
      const coming = clamp(closing / Math.max(0.1, pace), 0, 1)
      fleeD = (0.2 + threat.size * 1.6 + f.size * 1.0) * (0.5 + coming * 0.5)
      if (f.fleeing) fleeD *= 1.3
      if (!awake) fleeD *= 0.6
      // 掠食者多的危險海域，魚比較機警，早一點就避開
      fleeD *= 1 + dangerAt(f.x, -f.y) * 0.5
      fleeD = Math.min(sense * 0.7, fleeD)
      // 快被咬到的距離（大約對方半個身長加上自己），或對方正全力衝過來而且已經不遠
      const bite = 0.3 + threat.size * 0.7 + f.size * 0.8
      panic = threatD < bite || (coming > 0.8 && threatD < fleeD * 0.6)
    }
    const fleeing = threat !== null && threatD < fleeD
    f.fleeing = fleeing
    // 餓著的大魚會在遠處（玩家雷達看得到的範圍）盯上玩家，慢慢游過去，靠近了才加速追；
    // 路上附近有別的獵物，就可能被吸引過去，不再盯著玩家
    let stalk = fleeing ? null : this.stalkTarget(f, sp, canHunt && !ambush && !drifter)
    if (
      stalk &&
      prey &&
      prey !== stalk &&
      prey.playerId === null &&
      this.roll(f, 3) < STALK_DISTRACT * THINK_INTERVAL
    ) {
      f.stalkId = -1
      stalk = null
    }
    let hiding = false
    const formation = this.procession
    const slot = formation ? formation.members.indexOf(f) : -1
    // A hunting pair converges from opposite sides, retaining normal shields,
    // cover, pursuit speed limits and mouth contact checks.
    let approaching = false
    if (formation && slot >= 0 && formation.kind === 'hunt' && canHunt) {
      const focus = this.wonderAnchor()?.fish
      if (focus && canEat(f, focus)) {
        const d = Math.hypot(focus.x - f.x, focus.y - f.y)
        if (d >= 90) approaching = true
        else if (!screened(f, focus, d)) {
          stalk = null
          prey = focus
          preyD = d
        }
      }
    }
    if (formation && slot >= 0 && (formation.kind !== 'hunt' || approaching) && !fleeing) {
      dirX = approaching && slot === 1 ? -formation.direction : formation.direction
      dirY = clamp(
        (-formation.depth + (formation.kind === 'passage' ? 0 : (slot - 1) * 9) - f.y) * 0.13,
        -0.6,
        0.6,
      )
      speed = sp.speed * 0.52
      f.targetId = -1
    } else if (fleeing && threat) {
      dirX = f.x - threat.x
      dirY = f.y - threat.y
      // 每種生物逃命的方式不同（見 escape.ts）：能全速衝多久、衝完還剩多快、會不會躲起來
      const esc = ESCAPES[f.species]!
      if (panic && f.dashCooldown <= 0) f.dashCooldown = esc.burst + esc.rest
      if (panic && f.dashCooldown > esc.rest) {
        speed = sp.speed
      } else {
        // 警戒（或衝完沒力了）：往旁邊斜斜地避開，不是一直線背對著跑；
        // 速度比對方逼近得快一點就好，但不超過這種魚撐得住的速度
        const cruise = (sp.speed * sp.cruise) / Math.max(sp.burst, 1e-3)
        dirX += f.wanderDir * 0.4
        speed = clamp(Math.max(cruise * 0.7, closing * 1.2), 0, sp.speed * esc.tired)
        // 礁石魚、底棲的魚衝完就往海底、礁石躲
        hiding = esc.hide && panic
      }
      f.targetId = -1
    } else if (stalk) {
      const d = Math.hypot(stalk.x - f.x, stalk.y - f.y)
      const lead = Math.min(1, d / sp.speed)
      const [hx, hy] = heading(f)
      const tip = snoutReach(sp) * f.size * 0.8
      dirX = stalk.x + stalk.vx * lead - (f.x + hx * tip)
      dirY = stalk.y + stalk.vy * lead - (f.y + hy * tip)
      // 遠處：用巡游速度慢慢游過去；游進玩家畫面附近才加速，到了攻擊距離全速撲上去
      const near = d < screenHalfWidth(stalk.size) * 1.5
      const attacking = d <= attackRange(f.size)
      const cruise = (sp.speed * sp.cruise) / Math.max(sp.burst, 1e-3)
      speed = attacking ? sp.speed : near ? Math.max(cruise, sp.speed * 0.55) : cruise
      if (near) {
        if (f.targetId !== stalk.id) {
          f.chaseTime = 0
          f.stare = 0
        }
        f.targetId = stalk.id
        f.chaseTime += THINK_INTERVAL * (this.hugsFloor(stalk) ? FLOOR_HIDE_TIRE : 1)
        const staring = this.staring(f, stalk, d)
        if (staring && this.holdsStare(f, d)) speed = sp.speed * STARE_HOLD
        if ((hasTrait(sp, 'dash') || ambush) && f.dashCooldown <= 0 && attacking && !staring) {
          f.dash = 0.6
          f.dashCooldown = 4
        }
        // 靠近後追太久還是會累，讓玩家有機會逃掉
        if (f.chaseTime > 9) {
          f.restTime = 6
          f.chaseTime = 0
          f.targetId = -1
          f.stalkId = -1
        }
      } else f.targetId = -1
    } else if (prey) {
      const lead = Math.min(1, preyD / sp.speed)
      // 用嘴巴（吻端）去對準獵物，不是用身體中心，否則會繞著獵物打轉
      const [hx, hy] = heading(f)
      const tip = snoutReach(sp) * f.size * 0.8
      dirX = prey.x + prey.vx * lead - (f.x + hx * tip)
      dirY = prey.y + prey.vy * lead - (f.y + hy * tip)
      const playerTarget = prey.playerId !== null
      const attacking = preyD <= attackRange(f.size)
      speed = sp.speed * (playerTarget ? (attacking ? 1 : 0.42) : 0.75)
      if (f.targetId !== prey.id) {
        f.chaseTime = 0
        f.stare = 0
      }
      f.targetId = prey.id
      f.chaseTime += THINK_INTERVAL * (this.hugsFloor(prey) ? FLOOR_HIDE_TIRE : 1)
      const staring = playerTarget && this.staring(f, prey, preyD)
      if (staring && this.holdsStare(f, preyD)) speed = sp.speed * STARE_HOLD
      const burst = hasTrait(sp, 'dash') || ambush
      if (burst && f.dashCooldown <= 0 && !staring && (playerTarget ? attacking : preyD < strike)) {
        f.dash = 0.6
        f.dashCooldown = ambush ? 3 : 4
      }
      // 追太久會累，休息一陣子，讓玩家有機會逃掉
      if (f.chaseTime > (playerTarget ? 9 : 5)) {
        f.restTime = 6
        f.chaseTime = 0
        f.targetId = -1
        f.stalkId = -1
      }
    } else if (lure) {
      // 游向誘餌的光點
      const [hx] = heading(lure)
      const tip = snoutReach(SPECIES[lure.species]!) * lure.size * 1.1
      dirX = lure.x + hx * tip - f.x
      dirY = lure.y + lure.size * 0.3 - f.y
      // 玩家身上發光藻的光一大片，小魚游過來得比較快
      speed = sp.speed * (lure.playerId !== null ? 0.75 : 0.45)
      f.targetId = -1
    } else {
      f.targetId = -1
      f.chaseTime = Math.max(0, f.chaseTime - THINK_INTERVAL)
      if (this.rng() < 0.015 && !f.rare) f.wanderDir = -f.wanderDir
      f.wanderPitch = clamp(f.wanderPitch * 0.85 + (this.rng() - 0.5) * 0.2, -0.45, 0.45)
      dirX = f.wanderDir * Math.cos(f.wanderPitch)
      dirY = Math.sin(f.wanderPitch)
      if (n > 0) {
        const al = Math.hypot(ax, ay) || 1
        const co = Math.hypot(cx, cy) || 1
        dirX = dirX * 0.4 + ax / al + (cx / co) * 0.5 + sx * 1.5
        dirY = dirY * 0.4 + ay / al + (cy / co) * 0.5 + sy * 1.5
      }
      speed = (sp.speed * sp.cruise) / Math.max(sp.burst, 1e-3)
      // 真實的魚大部分時間只是在附近慢慢晃（每秒半個到一個多身長），
      // 偶爾才用巡游速度換個地方；每隻魚的步調錯開
      const roaming = f.rare || Math.sin(this.time * 0.06 + f.id * 1.7) > 0.55
      if (!roaming) {
        const mill = f.size * (0.5 + ((f.id * 0.618) % 1) * 0.8) * PACE
        speed = Math.min(speed, mill)
        // 晃的時候常常原地轉個方向
        if (this.rng() < 0.04) f.wanderDir = -f.wanderDir
      } else if (sp.school) speed *= 1.1
      // 伏擊型的魚平常幾乎不動，靜靜等獵物上門；不是活動時段就找地方休息
      if (ambush) speed = sp.speed * 0.06
      if (!awake) speed = sp.speed * 0.08
      if (drifter) {
        dirY += Math.sin(this.time * 0.7 + f.id) * 0.6
        speed = (sp.speed * sp.cruise) / Math.max(sp.burst, 1e-3)
      }
    }

    let len = Math.hypot(dirX, dirY) || 1
    dirX /= len
    dirY /= len

    // 環境：維持在棲息深度、避開海床、洞頂與海面
    const [lo, hi] = waterSpan(f.x, f.y, span)
    const caveFish = sp.habitat === 'cave'
    if (hi < 0) {
      // 在洞窟裡：洞穴魚不出洞，其他魚不在意深度
      // 前方快到洞口（沒有岩頂了）就掉頭
      if (caveFish && !inCave(f.x + f.wanderDir * 25, f.y)) f.wanderDir = -f.wanderDir
    } else if (f.targetId < 0 && !stalk) {
      // 追獵物（或盯著玩家）時不管偏好的深度
      const [minD, maxD] = this.depthRange(sp)
      if (f.y > -minD - 2) dirY -= 0.8
      else if (f.y < -maxD) dirY += 0.8
    }
    if (sp.bottom && f.targetId < 0 && !fleeing) {
      // 底棲：貼著海床爬或趴著
      dirY = clamp((lo + f.size * 0.45 - f.y) * 0.6, -1.5, 1.5)
      if (lo + f.size * 3 < f.y) {
        // 離海床太遠（被追上來、剛生成）：休息中也要先沉回去
        dirY -= 1
        speed = Math.max(speed, sp.speed * 0.6)
      }
    } else if (f.y < lo + (f.targetId >= 0 ? f.size * 0.35 : 2 + f.size)) {
      // 平常離海床遠一點；追獵物時可以貼著海底撲下去，不然躲在海底的魚永遠吃不到
      dirY += 1.5
    }
    if (f.y > hi - 1 - f.size * 0.4) dirY -= 1.5
    if (hiding) dirY += clamp((lo + f.size * 0.6 - f.y) * 0.4, -1.5, 0)
    if (f.blocked) {
      // 撞到岩壁或洞口太窄：掉頭
      f.wanderDir = f.vx > 0 ? -1 : 1
      dirX = f.wanderDir
      f.blocked = false
    }

    len = Math.hypot(dirX, dirY) || 1
    f.dx = (dirX / len) * speed
    f.dy = (dirY / len) * speed

    // 會跳的魚：靠近水面時偶爾（被追時更常）往上衝出水面
    // 只在貼近水面時跳；在水裡追獵物時專心追，不會突然往上跳（追的是水面上的鳥才跳）
    const huntingBelow = f.targetId >= 0 && (this.byId.get(f.targetId)?.y ?? 0) < -2
    if (
      hasTrait(sp, 'leap') &&
      f.cooldown <= 0 &&
      !huntingBelow &&
      f.y > surfaceTop(f.size) - 3 - f.size * 0.5
    ) {
      if ((fleeing && panic) || this.rng() < 0.03) {
        f.leap = 1.2
        f.cooldown = 4 + this.rng() * 4
        if (hasTrait(sp, 'glide')) f.glide = 2.5 + this.rng() * 1.5
      }
    }
  }

  /**
   * 海鳥：在海面上空巡航，看到靠近水面、吃得下的魚就俯衝入水去抓；
   * 入水後游不快，會慢慢浮回水面再飛起來，這時候最容易被大魚吃掉。
   */
  private updateBird(f: Fish, dt: number): void {
    const sp = SPECIES[f.species]!
    f.restTime = Math.max(0, f.restTime - dt)
    this.tickTimers(f, dt)
    const underwater = f.y < surfaceTop(f.size)
    // 只在水面啄食的鳥（鷗、信天翁）一碰到水就停住；會俯衝的鳥靠衝力鑽得比較深
    const shallow = (sp.dive ?? 1) < 2
    const k = Math.min(1, dt * (underwater && shallow ? 12 : 3))
    if (f.stun > 0) {
      // 被電暈：在空中往下掉，在水裡靠羽毛的浮力漂上去（鳥不會沉到海底）
      if (underwater) f.vy += (3 - f.vy) * k
      else f.vy -= airGravity(f.size) * 0.5 * dt
      return
    }
    const prey = f.targetId >= 0 ? this.byId.get(f.targetId) : undefined
    // 鳥只衝進水面下幾公尺就浮上來，不會在水裡游來游去
    const dive = Math.min(sp.dive ?? 1, BIRD_DIVE_MAX)
    const preyOk =
      !!prey &&
      prey.alive &&
      prey.y > -dive - 1 &&
      canEat(f, prey) &&
      !screened(f, prey, Math.hypot(prey.x - f.x, prey.y - f.y))
    if (underwater) {
      // 剛衝進水裡：還有一點時間追獵物
      if (preyOk && f.leap > 0 && f.y > -dive) {
        f.leap -= dt
        const tx = prey!.x - f.x
        const ty = prey!.y - f.y
        const d = Math.hypot(tx, ty) || 1
        // 入水後靠俯衝的餘勢和翅膀划水追，比在空中慢很多（真實約每秒兩三公尺）
        const swim = Math.min(5, sp.speed * 0.35)
        f.vx += ((tx / d) * swim - f.vx) * k
        f.vy += ((ty / d) * swim - f.vy) * k
        return
      }
      // 之後靠浮力浮上去，衝出水面再飛
      f.leap = 0
      f.targetId = -1
      f.vx += (f.wanderDir * sp.speed * 0.2 - f.vx) * k
      f.vy += (Math.max(6, sp.speed) - f.vy) * k
      return
    }
    let tx: number
    let ty: number
    if (preyOk) {
      // 俯衝：瞄準獵物稍微前方；入水後還能追一小段（潛得越深的鳥追越久）
      // 入水後能追的時間：潛得深的鳥追得久一點（塘鵝約一兩秒）
      f.leap = 0.4 + dive * 0.2
      tx = prey!.x + prey!.vx * 0.3 - f.x
      ty = prey!.y - f.y
      const d = Math.hypot(tx, ty) || 1
      f.vx += ((tx / d) * sp.speed * 1.8 - f.vx) * k
      f.vy += ((ty / d) * sp.speed * 1.8 - f.vy) * k
      // 水面啄食的鳥斜斜地掠下來，不會垂直插進水裡
      if (shallow && f.y < 4) f.vy = Math.max(f.vy, -sp.speed * 0.4)
      return
    }
    if (prey) {
      // 撲空了：盤旋一陣子再找下一個目標
      f.targetId = -1
      f.restTime = 12 + this.rng() * 12
    }
    // 巡航：在自己的高度上飛，偶爾掉頭
    const alt = 5 + (f.id % 7) + f.size * 2
    if (this.rng() < dt * 0.15) f.wanderDir = -f.wanderDir
    f.vx += (f.wanderDir * sp.speed * 0.7 - f.vx) * k
    f.vy += (clamp((alt - f.y) * 1.5, -sp.speed * 0.5, sp.speed * 0.5) - f.vy) * k
    f.thinkTimer -= dt
    if (f.thinkTimer > 0 || f.restTime > 0) return
    f.thinkTimer = 0.25
    const reach = 15 + f.size * 4
    let best: Fish | null = null
    let bestD = Infinity
    for (const o of this.grid.query(f.x, f.y - reach * 0.5, reach, this.queryBuf)) {
      if (SPECIES[o.species]!.habitat === 'air') continue
      if (o.y < -Math.min(sp.dive ?? 1, BIRD_DIVE_MAX) || o.y > 0.5 || !canEat(f, o)) continue
      if (screened(f, o, Math.hypot(o.x - f.x, o.y - f.y))) continue
      const d = Math.abs(o.x - f.x) + Math.abs(o.y - f.y) * 0.5
      if (d < bestD) {
        bestD = d
        best = o
      }
    }
    if (best) f.targetId = best.id
  }

  /** 噴墨：墨汁擋住掠食者的視線，牠跟丟了；自己往反方向衝刺。 */
  private squirt(f: Fish, from: Fish): void {
    const sp = SPECIES[f.species]!
    f.cooldown = 7
    f.dash = 0.9
    f.dashCooldown = 2
    const dx = f.x - from.x
    const dy = f.y - from.y
    const d = Math.hypot(dx, dy) || 1
    f.dx = (dx / d) * sp.speed
    f.dy = (dy / d) * sp.speed
    f.targetId = -1
    this.events.push({ type: 'ink', x: f.x, y: f.y, size: f.size, playerId: from.playerId })
    for (const o of this.grid.query(f.x, f.y, 6 + f.size * 4, this.queryBuf)) {
      if (o.targetId === f.id && o.playerId === null) {
        o.targetId = -1
        o.restTime = 2.5
      }
    }
  }

  /** 咬到還能噴墨的頭足類：牠噴墨逃走，咬的一方眼前一黑、愣一下。回傳 true 表示沒被吃掉。 */
  private inked(e: Fish, o: Fish): boolean {
    if (!hasTrait(SPECIES[o.species]!, 'ink') || o.cooldown > 0 || e.size > o.size * 5) return false
    e.stun = Math.max(e.stun, 0.5)
    e.targetId = -1
    if (e.playerId === null) e.restTime = 3
    this.squirt(o, e)
    return true
  }

  /** 玩家背著空貝殼：被咬的那一下擋了下來，咬的一方被殼崩到愣住。回傳 true 表示沒被吃掉。 */
  private guarded(e: Fish, o: Fish, events: WorldEvent[]): boolean {
    if (!o.guard || o.playerId === null) return false
    // 擋下一次就碎了（疊加的只是背著的時間，不是次數）
    o.guard = false
    o.guardTime = 0
    o.shield = GUARD_SHIELD
    e.stun = Math.max(e.stun, 0.8)
    e.targetId = -1
    if (e.playerId === null) e.restTime = Math.max(e.restTime, 4)
    events.push({ type: 'guard', playerId: o.playerId, x: o.x, y: o.y })
    return true
  }

  /** 玩家（天賦「閃身」）閃過了這一口：短暫無敵，咬空的一方愣一下。回傳 true 表示沒被吃掉。 */
  private dodged(e: Fish, o: Fish, events: WorldEvent[]): boolean {
    const chance = o.mods?.dodge ?? 0
    if (o.playerId === null || chance <= 0 || this.rng() >= chance) return false
    o.shield = 1
    e.stun = Math.max(e.stun, 0.5)
    e.targetId = -1
    if (e.playerId === null) e.restTime = Math.max(e.restTime, 3)
    events.push({ type: 'dodge', playerId: o.playerId, x: o.x, y: o.y })
    return true
  }

  /**
   * 玩家的氧氣：洞窟深處慢慢用掉，洞外很快補滿，碰到湧流口直接補滿；
   * 用完了每秒扣血，扣光就是缺氧而死。
   */
  private breathe(dt: number, events: WorldEvent[]): void {
    for (const ps of this.players.values()) {
      const f = ps.alive ? this.byId.get(ps.fishId) : undefined
      if (!f || !f.alive) continue
      const reach = SPRING_RADIUS + f.size * 0.5
      let fresh = false
      for (const s of springsIn(f.x - reach, f.x + reach))
        if ((s.x - f.x) ** 2 + (s.y + 1 - f.y) ** 2 < reach * reach) fresh = true
      if (fresh) {
        if (f.oxygen < 0.98) events.push({ type: 'spring', playerId: f.playerId!, x: f.x, y: f.y })
        f.oxygen = 1
        continue
      }
      f.oxygen = clamp(f.oxygen + dt * oxygenRate(f.x, f.y), 0, 1)
      if (f.oxygen > 0 || f.shield > 0) continue
      f.hp -= HYPOXIA_DAMAGE * dt
      if (f.hp > 0) continue
      f.hp = 0
      f.alive = false
      ps.alive = false
      ps.fishId = -1
      events.push({
        type: 'playerDied',
        playerId: f.playerId!,
        killerId: -1,
        killerSpecies: HYPOXIA_KILLER,
        killerPlayerId: null,
      })
    }
  }

  /** 玩家碰到道具就撿起來生效。 */
  private pickItems(events: WorldEvent[]): void {
    for (const ps of this.players.values()) {
      const f = ps.alive ? this.byId.get(ps.fishId) : undefined
      if (!f || !f.alive) continue
      // 魚身的輪廓碰到道具畫出來的大小才撿得到（覓食升級會放大一點撿取範圍）
      const r = ITEM_RADIUS * itemScale(f.size) * (f.mods?.pickup ?? 1)
      const reach = f.size * 1.5 + r
      for (const it of this.items) {
        if (!it.alive || Math.abs(it.x - f.x) > reach || Math.abs(it.y - f.y) > reach) continue
        if (!touchesBody(f, it.x, it.y, r)) continue
        it.alive = false
        this.applyItem(f, it.kind)
        ps.score += 5
        events.push({ type: 'item', kind: it.kind, playerId: f.playerId!, x: it.x, y: it.y })
      }
      // 遠古遺跡：游到石碑旁邊就讀到
      // 大東西：一樣用畫面上的大小判斷碰到了沒（中心是造型的中間，不是放置點）
      const L = landmarkScale(f.size)
      const rr = f.size * 1.5 + 2 * L
      for (const relic of relicsIn(f.x - rr, f.x + rr)) {
        if (this.relicsTaken.has(relic.id)) continue
        const site = grounded(relic, 1.2, 0.8, 2.4, 1)
        const size = Math.min(site.max, L * 1.4)
        const h = (1.2 * size) / Math.hypot(1, site.slope)
        if (!touchesBody(f, relic.x - site.slope * h, relic.y - 1.2 + site.lift + h, 0.9 * size))
          continue
        this.relicsTaken.add(relic.id)
        events.push({
          type: 'relic',
          playerId: f.playerId!,
          id: relic.id,
          site: relic.site,
          x: relic.x,
          y: relic.y,
        })
      }
      // 永久道具：游到旁邊就撿起來
      for (const v of vitalsIn(f.x - rr, f.x + rr)) {
        if (this.vitalsTaken.has(v.id) || this.vitalFull.has(v.kind)) continue
        // 碰到身體就撿；大魚擠不進珊瑚旁邊的角落，游到身長一半的距離內也算
        const reach = Math.hypot(v.x - f.x, v.y - f.y) < f.size * 0.6 + 1.5
        if (!reach && !touchesBody(f, v.x, v.y - 0.9 + 0.75 * L, 0.7 * L)) continue
        this.vitalsTaken.add(v.id)
        ps.score += 500
        events.push({
          type: 'vital',
          playerId: f.playerId!,
          id: v.id,
          kind: v.kind,
          x: v.x,
          y: v.y,
        })
      }
      // 沉船寶箱：撞一下蓋子彈開，再游過去拿裡面的東西，撒出一些道具
      for (const w of wrecksIn(f.x - rr, f.x + rr)) {
        if (this.chestsTaken.has(w.seed)) continue
        const c = wreckChest(w)
        if (!touchesBody(f, c.x, c.y, 0.85 * WRECK_CHEST_SCALE)) continue
        if (!this.crackOpen(f, this.chestsOpen, w.seed, 'chest', c.x, c.y, events)) continue
        this.chestsTaken.add(w.seed)
        ps.score += 300
        this.scatterItems('nutrient', 2, c.x, c.y + 1, 2)
        this.scatterItems('glowalgae', 1, c.x, c.y + 1, 1)
        events.push({
          type: 'chest',
          playerId: f.playerId!,
          id: w.seed,
          kind: w.kind,
          x: c.x,
          y: c.y,
        })
      }
      // 洞窟深處的寶藏：一樣先撞開，再游過去拿
      for (const h of hoardsIn(f.x - rr, f.x + rr)) {
        if (this.hoardsTaken.has(h.id)) continue
        const center = hoardCenter(h)
        if (!touchesBody(f, center.x, center.y, HOARD_RADIUS)) continue
        if (!this.crackOpen(f, this.hoardsOpen, h.id, 'hoard', center.x, center.y, events)) continue
        this.hoardsTaken.add(h.id)
        ps.score += 500
        this.scatterItems('glowalgae', 1, h.x, h.y + 1, 1)
        events.push({
          type: 'hoard',
          playerId: f.playerId!,
          id: h.id,
          pearls: h.pearls,
          x: h.x,
          y: h.y + 0.6,
        })
      }
      // 巨蚌：慢慢碰不會開，要衝刺撞上去；撞開之後再游過去拿珍珠
      for (const clam of clamsIn(f.x - rr, f.x + rr)) {
        if (this.clamsTaken.has(clam.id)) continue
        const c = clamCenter(clam)
        if (!touchesBody(f, c.x, c.y, 0.8 * clamSize(clam))) continue
        if (!this.clamsOpen.has(clam.id) && !f.boosting) continue
        if (!this.crackOpen(f, this.clamsOpen, clam.id, 'clam', c.x, c.y, events)) continue
        this.clamsTaken.add(clam.id)
        ps.score += 100
        events.push({ type: 'clam', playerId: f.playerId!, id: clam.id, x: c.x, y: c.y })
      }
    }
    this.removeDeadItems()
  }

  /**
   * 碰到還關著的巨蚌、寶箱、寶藏：撞開它，魚被彈開一點（回傳 false，這次還拿不到）。
   * 已經撞開、過了一下子的：回傳 true，可以拿裡面的寶物了。
   */
  private crackOpen(
    f: Fish,
    open: Map<number, number>,
    id: number,
    what: 'clam' | 'chest' | 'hoard',
    x: number,
    y: number,
    events: WorldEvent[],
  ): boolean {
    const at = open.get(id)
    if (at !== undefined) return this.time - at >= CRACK_DELAY
    open.set(id, this.time)
    // 往撞上去的反方向彈開，稍微愣一下，看得到蓋子打開、裡面的寶物
    let dx = f.x - x
    let dy = f.y - y
    const d = Math.hypot(dx, dy)
    if (d < 1e-3) {
      dx = -Math.sign(f.vx) || -1
      dy = 0
    } else {
      dx /= d
      dy /= d
    }
    const push = playerSpeed(f.size) * CRACK_BOUNCE
    f.vx = dx * push
    f.vy = dy * push + push * 0.25
    f.stun = Math.max(f.stun, CRACK_STUN)
    events.push({ type: 'crack', playerId: f.playerId!, what, x, y })
    return false
  }

  private applyItem(f: Fish, kind: ItemKind): void {
    if (kind === 'nutrient') {
      // 不是一口氣回滿：之後十二秒持續回體力；再撿一個，時間疊加上去
      f.vigor += VIGOR_TIME * (f.mods?.pickup ?? 1)
      f.hp = Math.min(1, f.hp + 0.25)
      f.size += nutrientSize(f.size) * localGrowthFactor(f)
    } else if (kind === 'bubbles') {
      f.haste += HASTE_TIME * (f.mods?.pickup ?? 1)
      f.stamina = Math.max(f.stamina, 0.6)
    } else if (kind === 'shell') {
      giveGuard(f)
    } else if (kind === 'air') {
      f.oxygen = 1
    } else {
      // 時間可以疊加
      f.glowTime += GLOW_TIME * (f.mods?.pickup ?? 1)
    }
  }

  private removeDeadItems(): void {
    let w = 0
    for (let r = 0; r < this.items.length; r++) {
      const it = this.items[r]!
      if (it.alive) this.items[w++] = it
    }
    this.items.length = w
  }

  /**
   * 道具和魚一樣只在雷達外生成、在更外面回收；數量很少，
   * 每位玩家周圍大約三個（熱鬧的海多一點），一個畫面裡最多偶爾看到一兩個。
   */
  private maintainItems(): void {
    const anchors: Fish[] = []
    for (const ps of this.players.values()) {
      const f = ps.alive ? this.byId.get(ps.fishId) : undefined
      if (f) anchors.push(f)
    }
    if (anchors.length === 0) return
    for (const it of this.items) {
      let keep = false
      for (const a of anchors) {
        const des = this.populationRadii(a.size)[2]
        if ((it.x - a.x) ** 2 + (it.y - a.y) ** 2 <= des * des) keep = true
      }
      if (!keep) it.alive = false
    }
    this.removeDeadItems()
    for (const a of anchors) {
      const [spawnMin, pop] = this.populationRadii(a.size)
      let count = 0
      for (const it of this.items) if ((it.x - a.x) ** 2 + (it.y - a.y) ** 2 < pop * pop) count++
      const base = this.config.targetItems
      const bonus = this.players.get(a.playerId!)?.mastery ? MASTERY_ITEMS : 0
      // 平常周圍一兩個，熱鬧的海兩三個
      const target = base > 0 ? Math.round(base + richnessAt(a.x, a.y) * 1.2) + bonus : 0
      for (let tries = 0; count < target && tries < 4; tries++) {
        if (this.spawnItem(a, spawnMin, pop)) count++
      }
      if (this.config.targetItems > 0) this.stockForks(a, spawnMin, pop)
    }
  }

  /**
   * 分岔的下層通道又窄又暗，大魚鑽不進去，裡面一定藏著一個道具（還不在畫面上的時候補上）。
   */
  private stockForks(a: Fish, spawnMin: number, pop: number): void {
    for (const x of caveForksIn(a.x - pop, a.x + pop)) {
      if (Math.abs(x - a.x) < spawnMin) continue
      const c = column(x)
      if (!c.isle) continue
      const y = (c.floor + c.isleBottom) / 2
      if (this.items.some((it) => Math.abs(it.x - x) < 15 && Math.abs(it.y - y) < 6)) continue
      const kind: ItemKind = this.rng() < 0.75 ? 'glowalgae' : 'nutrient'
      if (fitsWater(x, y, 0.45, 0.55))
        this.items.push({ id: this.nextItemId++, kind, x, y, alive: true })
    }
  }

  private spawnItem(a: Fish, spawnMin: number, pop: number): boolean {
    const side = this.rng() < 0.5 ? -1 : 1
    const x = a.x + side * (spawnMin + this.rng() * (pop - spawnMin))
    const wantY = a.y + (this.rng() * 2 - 1) * pop * 0.3
    const [lo, hi] = waterSpan(x, wantY, span)
    if (hi - lo < 2) return false
    const cave = hi < 0
    let y = clamp(wantY, lo + 0.8, hi - 0.8)
    const depth = -y
    const biome = cave ? caveBiomeAt(x, y) : biomeAt(x)
    // 依環境挑道具：急流在淺海或熱泉、貝殼躺在淺海的海底、發光藻在洞窟和深海
    const w: Record<ItemKind, number> = {
      // 營養團一段時間內持續回體力，太常見就不用管體力了：比例壓低
      nutrient: 0.45,
      bubbles: !cave && (depth < 30 || biome === 'vents') ? 0.5 : 0,
      // 洞底也常撿到貝殼：洞窟裡危險，多一層護殼值得鑽進去找
      shell: cave ? 0.4 : depth < 200 ? 0.35 : 0,
      // 洞窟越深處越常見：黑暗裡要靠它照路
      glowalgae: cave ? 0.7 + caveDarkness(x, y) * 0.9 : depth > 200 ? 0.7 : 0,
      // 氧氣泡：洞窟深處（會缺氧的地方）比較空曠、上下至少十公尺寬的洞室裡偶爾有
      air: cave && hi - lo >= AIR_OPEN && caveDarkness(x, y) >= 0.4 ? 0.6 : 0,
    }
    let pick = this.rng() * (w.nutrient + w.bubbles + w.shell + w.glowalgae + w.air)
    let kind: ItemKind = 'nutrient'
    for (const k of ['nutrient', 'bubbles', 'shell', 'glowalgae', 'air'] as const) {
      pick -= w[k]
      if (pick <= 0) {
        kind = k
        break
      }
    }
    if (kind === 'shell') {
      if (!floorFit(x, lo, 0.65 * 0.7, 1.15 * 0.7)) return false
      y = lo + 0.3
    }
    if (kind === 'bubbles' && biome === 'vents') y = lo + 2
    if (kind !== 'shell' && !fitsWater(x, y, 0.45, 0.55)) return false
    this.items.push({ id: this.nextItemId++, kind, x, y, alive: true })
    return true
  }

  /** 被咬的螳螂蝦、槍蝦一拳打回去：咬的一方受傷彈開。回傳 true 表示沒被吃掉。 */
  private punched(e: Fish, o: Fish, events: WorldEvent[]): boolean {
    if (!hasTrait(SPECIES[o.species]!, 'punch') || o.cooldown > 0 || e.size > o.size * 10)
      return false
    o.cooldown = 3
    this.prick(e, o, events, 'punch')
    return true
  }

  /** 被咬的盲鰻噴出黏液：咬牠的魚被噎住麻痺，盲鰻趁機溜走。回傳 true 表示沒被吃掉。 */
  private slimed(e: Fish, o: Fish, events: WorldEvent[]): boolean {
    if (!hasTrait(SPECIES[o.species]!, 'slime') || o.cooldown > 0 || e.size > o.size * 6)
      return false
    o.cooldown = 8
    e.stun = 1.5
    e.targetId = -1
    if (e.playerId === null) e.restTime = 4
    e.vx *= -0.3
    e.vy *= -0.3
    events.push({
      type: 'hurt',
      fishId: e.id,
      playerId: e.playerId,
      kind: 'slime',
      sourceSpecies: o.species,
      x: e.x,
      y: e.y,
    })
    return true
  }

  /**
   * 體型 size 的魚在 x 處、y 所在的水域裡放不放得下；同時把魚身中心可以到的上下界寫進 span。
   * 回傳 0 表示放不下，1 表示在開放海域，2 表示在洞窟裡。
   */
  private fits(size: number, x: number, y: number): 0 | 1 | 2 {
    const [lo, hi] = waterSpan(x, y, span)
    const cave = hi < 0
    span[0] = lo + size * 0.25
    span[1] = cave ? hi - size * 0.3 : surfaceTop(size)
    return span[1] < span[0] ? 0 : cave ? 2 : 1
  }

  /**
   * 玩家卡住了：
   * - 一直亂推方向卻幾乎沒移動（夾在岩石和海面之間、塞在縫裡）：魚會扭動掙扎，
   *   每隔一下有機會扭得比較用力：身體晃一下，而且一小段時間縮得過比較窄的縫，
   *   自己游出來（不是傳送）；
   * - 整條魚卡進岩石裡（地形改版後存檔落在岩石裡），連扭都扭不動：STUCK_RESCUE 秒後
   *   搬到最近一處放得下的水裡。
   */
  private unstick(f: Fish, dt: number, input: PlayerInput): void {
    if (!f.alive) return
    if (f.squeeze) {
      // 扭出來以後還放不下整個身體就繼續縮著（最多 SQUEEZE_MAX 秒）
      f.squeeze = Math.max(0, f.squeeze - dt)
      f.squeezeFor = (f.squeezeFor ?? 0) + dt
      if (!f.squeeze && f.squeezeFor < SQUEEZE_MAX && this.swimBounds(f, f.x) === 0) f.squeeze = dt
      if (!f.squeeze) f.squeezeFor = 0
    }
    const push = Math.hypot(input.x, input.y)
    const moved = Math.hypot(f.x - f.px, f.y - f.py)
    if (push > 0.5 && moved < STRUGGLE_SPEED * dt) {
      f.struggle = (f.struggle ?? 0) + dt
      // 往哪幾個方向（右、上、左、下）推過都動不了：只頂著一面牆游不算卡住
      const sector = Math.round(Math.atan2(input.y, input.x) / (Math.PI / 2)) & 3
      f.struggleDirs = (f.struggleDirs ?? 0) | (1 << sector)
      if (f.struggle >= STRUGGLE_MIN && popcount4(f.struggleDirs) >= 3) {
        f.struggleRoll = (f.struggleRoll ?? 0) + dt
        if (f.struggleRoll >= STRUGGLE_EVERY) {
          f.struggleRoll = 0
          // 扭一下：身體晃動，用力扭的那幾下縮得過窄縫
          const a = Math.atan2(input.y, input.x) + (this.rng() - 0.5) * 2
          const kick = playerSpeed(f.size) * 0.6
          f.vx += Math.cos(a) * kick
          f.vy += Math.sin(a) * kick
          if (this.rng() < STRUGGLE_CHANCE) {
            f.squeeze = SQUEEZE_TIME
            f.squeezeFor = 0
          }
        }
      }
    } else if (moved >= STRUGGLE_SPEED * dt) {
      // 游得動了
      f.struggle = 0
      f.struggleRoll = 0
      f.struggleDirs = 0
    }
    // 整條魚卡進岩石裡：縮小也放不下才搬
    if (f.y > -0.3 || this.fits(f.size * SQUEEZE_BODY, f.x, f.y) !== 0) {
      f.stuckTime = 0
      return
    }
    f.stuckTime = (f.stuckTime ?? 0) + dt
    if (f.stuckTime < STUCK_RESCUE) return
    f.stuckTime = 0
    // 同一圈先往上找
    this.relocate(f, Math.PI / 2, 80)
  }

  /** 舊存檔的位置可能已被新礁體覆蓋。優先沿原位置垂直調整，保留水面跳躍。 */
  fitSavedPosition(f: Fish): void {
    if (f.y >= 0) return
    const where = this.swimBounds(f, f.x)
    if (where === 0) {
      this.relocate(f, Math.PI / 2, 80)
      return
    }
    f.y = f.py = where === 1 ? Math.max(span[0], f.y) : clamp(f.y, span[0], span[1])
  }

  /** 由近而遠一圈一圈找放得下又游得動的水，同一圈從 angle 方向開始找；找到就搬過去。 */
  private relocate(f: Fish, angle: number, maxR: number): boolean {
    for (let r = 1; r <= maxR; r += 1) {
      const n = Math.max(8, Math.round(r * 2))
      for (let k = 0; k < n; k++) {
        const a = angle + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * ((2 * Math.PI) / n)
        const x = f.x + Math.cos(a) * r
        const y = f.y + Math.sin(a) * r
        if (y > -0.5 || this.fits(f.size, x, y) === 0) continue
        if (y < span[0] || y > span[1] || this.trapped(f.size, x, y)) continue
        bodySpan(f, x, y, 1, span)
        if (y < span[0] || y > span[1]) continue
        f.x = f.px = x
        f.y = f.py = y
        f.vx = f.vy = 0
        return true
      }
    }
    return false
  }

  /** 體型 size 的魚在 (x, y) 是不是上下左右都動不了。 */
  private trapped(size: number, x: number, y: number): boolean {
    if (this.fits(size, x, y) === 0) return true
    // 上下還有空間
    if (span[1] > y + 0.2 || span[0] < y - 0.2) return false
    // 左右任一邊游得過去（地面沒有陡到變成牆，洞裡的洞頂也沒有壓下來）
    const step = 0.6
    for (const dir of [-1, 1]) {
      const where = this.fits(size, x + dir * step, y)
      if (where === 0) continue
      const climb = step * MAX_CLIMB + 0.01
      if (span[0] <= y + climb && (where === 1 || span[1] >= y - climb)) return false
    }
    return true
  }

  private integrate(f: Fish, dt: number, events: WorldEvent[]): void {
    const sp = SPECIES[f.species]!
    if (sp.habitat === 'air') {
      // 海鳥不受水域限制：只是不能鑽進海床、飛太高；進出水面時濺起水花
      const top = surfaceTop(f.size)
      const wasAir = f.y > top
      f.x += f.vx * dt
      f.y = clamp(f.y + f.vy * dt, waterSpan(f.x, -0.1, span)[0] + f.size * 0.3, 30)
      if (wasAir !== f.y > top)
        events.push({ type: 'splash', x: f.x, size: f.size, speed: Math.abs(f.vy) })
      return
    }
    // 一步不能跨過整道薄牆。每一步仍從移動前所在的水層決定上下界。
    const steps = Math.max(1, Math.ceil((Math.max(Math.abs(f.vx), Math.abs(f.vy)) * dt) / 0.4))
    for (let i = 0; i < steps; i++) this.swimStep(f, sp, dt / steps, events)
  }

  private swimBounds(f: Fish, x: number): 0 | 1 | 2 {
    const scale = f.squeeze ? SQUEEZE_BODY : 1
    bodySpan(f, x, f.y, scale, span)
    // 保留玩家原本的腹鰭間距和艙門所需淨高，身體傾斜時取更嚴格的輪廓。
    if (f.playerId !== null) {
      const [floor, roof] = waterSpan(x, f.y, this.hugSpan)
      span[0] = Math.max(span[0], floor + f.size * scale * 0.25)
      if (roof < 0) span[1] = Math.min(span[1], roof - f.size * scale * 0.3)
    }
    const cave = Number.isFinite(span[1])
    if (!cave) span[1] = surfaceTop(f.size * scale)
    return span[1] < span[0] ? 0 : cave ? 2 : 1
  }

  private swimStep(f: Fish, sp: Species, dt: number, events: WorldEvent[]): void {
    const oldY = f.y
    const nx = f.x + (f.vx + this.stormDrift(f, sp)) * dt
    // 掙扎扭動的時候身體縮得過比較窄的縫
    const where = this.swimBounds(f, nx)
    // 前方的地面（洞裡也看洞頂）比 MAX_CLIMB 還陡就是一面牆：水平方向停住，
    // 不能直接把魚推到牆頂上（看起來像被彈上去）。緩坡照樣順著滑過去
    const climb = Math.abs(nx - f.x) * MAX_CLIMB + 0.01
    const wall = where !== 0 && (span[0] > f.y + climb || (where === 2 && span[1] < f.y - climb))
    if (where !== 0 && !wall) {
      // 順著坡滑上去時，沿坡面走的距離不超過原本的速度（不會越爬坡越快）
      const rise = Math.max(0, span[0] - f.y, where === 2 ? f.y - span[1] : 0)
      const d = Math.abs(nx - f.x)
      f.x = rise > 0 && d > 0 ? f.x + ((nx - f.x) * d) / Math.hypot(d, rise) : nx
    } else {
      // 正面撞上分岔的岩島尖端：往所在的那一側滑開，鑽進上面或下面那條通道
      const c = where === 2 ? column(nx) : null
      if (c?.isle) {
        const up = f.y > (c.isleTop + c.isleBottom) / 2
        f.y += (up ? 1 : -1) * Math.min(Math.abs(nx - f.x) * MAX_CLIMB, 0.2)
      }
      // 前方的洞太窄或撞上岩壁：水平方向停住
      f.vx = 0
      f.blocked = true
    }
    const here = f.x === nx && f.y === oldY ? where : this.swimBounds(f, f.x)
    f.y += f.vy * dt
    if (!here) {
      // A changed pose or a narrow opening must not teleport the body through a wall.
      this.fits(f.size * (f.squeeze ? SQUEEZE_BODY : 1), f.x, oldY)
      span[1] = Math.max(span[0], span[1])
    } else if (here === 1) {
      // 往上夠快就能衝出水面（玩家要衝刺、其他魚要全速往上衝），落回水面時也發出水花
      const top = span[1]
      const wasAir = oldY > top
      const need =
        f.playerId !== null
          ? playerSpeed(f.size) * BREACH_FACTOR
          : Math.min(topSpeed(sp, f.size) * 0.7, leapSpeed(f.size) * 0.8)
      if (f.y > top && (wasAir || f.vy >= need)) {
        if (!wasAir) {
          // 出水的那一刻限制往上的速度，不會飛得不合理地高（玩家照原本的手感）
          if (f.playerId === null) f.vy = Math.min(f.vy, leapSpeed(f.size))
          events.push({ type: 'splash', x: f.x, size: f.size, speed: f.vy })
        }
        span[1] = Infinity
      } else if (wasAir && f.y <= top) {
        events.push({ type: 'splash', x: f.x, size: f.size, speed: -f.vy })
        f.reentry = REENTRY_TIME
      }
    }
    if (f.y < span[0]) {
      f.y = span[0]
      if (f.vy < 0) f.vy = 0
    }
    if (f.y > span[1]) {
      f.y = span[1]
      if (f.vy > 0) f.vy = 0
    }
  }

  /**
   * 還在盯著玩家嗎（見 STARE_TIME）：玩家看得到牠（在玩家畫面附近）才開始算時間，
   * 從畫面外遠遠盯上的不算，游進畫面後還是要再盯一陣子。
   */
  private staring(f: Fish, target: Fish, d: number): boolean {
    if (f.stare >= STARE_TIME) return false
    // 很大的魚停在攻擊距離外盯著，可能比玩家畫面還遠，但那麼大一條一定看得到
    if (d <= Math.max(screenHalfWidth(target.size) * 1.2, attackRange(f.size) * 1.4))
      f.stare += THINK_INTERVAL
    return f.stare < STARE_TIME
  }

  /** 盯著的時候游到攻擊距離附近就停住（之前照常游過來）。 */
  private holdsStare(f: Fish, d: number): boolean {
    return d <= attackRange(f.size) * 1.2
  }

  // 只在追蹤巨獸時啟用。每次尾擊後要拉開距離，重新接近。
  private huntGiants() {
    const e = this.expedition
    if (this.trail.passage || e.route !== 'giant') return
    const f = this.wonderAnchor()?.fish
    if (!f || f.size < 6 || !f.boosting || f.stun > 0) return
    if (e.hunt && this.time - e.hunt.last < 2) return
    for (const g of this.grid.query(f.x, f.y, f.size * 2, this.queryBuf)) {
      if (!e.canHunt(f, g) || g.shield > 0 || this.trawl?.separates(f, g)) continue
      const [hx, hy] = heading(g)
      const [fx, fy] = heading(f)
      if (fx * hx + fy * hy < 0.4 || (g.x - f.x) * hx + (g.y - f.y) * hy < g.size * 0.28) continue
      if (!mouthTouches(f, g)) continue
      const count = e.hunt?.id === g.id && this.time - e.hunt.last < 20 ? e.hunt.count + 1 : 1
      e.hunt = { id: g.id, count, last: this.time }
      f.vx = -hx * 5
      f.vy = -hy * 5
      g.vx += hx * 4
      g.vy += hy * 4
      if (count === 3) {
        g.alive = false
        e.hunt = undefined
        this.rewardExplorer(f, 2, '狩獵成功 · ' + SPECIES[g.species]!.name)
      }
      break
    }
  }

  private resolveEating(events: WorldEvent[]): void {
    for (const e of this.fish) {
      if (!e.alive) continue
      const isPlayer = e.playerId !== null
      // 休息中的掠食者即使嘴碰到獵物也不吞食。
      if (!isPlayer && (e.restTime > 0 || !SPECIES[e.species]!.hunter)) continue
      const near = this.grid.query(e.x, e.y, e.size * 1.5, this.queryBuf)
      for (const o of near) {
        if (!wouldEat(e, o) || this.trawl?.separates(e, o)) continue
        // 玩家身體任何部位碰到就吃；AI 要用嘴咬到（碰到身體其他地方由 resolveContacts 扣血）
        if (isPlayer ? !bodiesTouch(e, o) : !mouthTouches(e, o)) continue
        if (!isPlayer && o.playerId !== null && (e.targetId !== o.id || e.stare < STARE_TIME))
          continue
        if (o.puff >= PUFF_GUARD) {
          // 碰到膨脹的河豚：被刺傷、彈開
          this.prick(e, o, events)
          break
        }
        if (this.slimed(e, o, events)) break
        if (this.inked(e, o)) break
        if (this.punched(e, o, events)) break
        if (this.guarded(e, o, events)) break
        if (this.dodged(e, o, events)) break
        // 玩家被咬：先扣一大口血，扣光了才被吃掉
        if (o.playerId !== null) this.bite(e, o, events)
        else this.eat(e, o, events)
        if (!isPlayer) break
      }
    }
  }

  /**
   * 掠食者 e 咬了玩家 o 一口：扣多少血看 e 有多兇、比 o 大多少，扣光了就被吃掉。
   * 沒死的話 o 被甩開、短暫無敵；e 要重新盯住才會再撲上來。
   */
  private bite(e: Fish, o: Fish, events: WorldEvent[]): void {
    // 扣固定的血量點數：血量上限越高，同樣一口佔的比例越小
    const points = biteDamage(SPECIES[e.species]!, e.size, preySize(o))
    const lost = (points * (o.mods?.armor ?? 1)) / (o.mods?.maxHp ?? 100)
    if (o.hp - lost <= 0) {
      this.eat(e, o, events)
      return
    }
    o.hp -= lost
    o.shield = Math.max(o.shield, BITE_SHIELD)
    const dx = o.x - e.x
    const dy = o.y - e.y
    const d = Math.hypot(dx, dy) || 1
    const push = playerSpeed(o.size) * 1.5
    o.vx = (dx / d) * push
    o.vy = (dy / d) * push
    e.stare = 0
    e.stun = Math.max(e.stun, 0.3)
    events.push({
      type: 'hurt',
      fishId: o.id,
      playerId: o.playerId,
      kind: 'bite',
      sourceSpecies: e.species,
      x: o.x,
      y: o.y,
    })
  }

  /** e 咬到膨脹的河豚 o：被刺傷、往後彈開；玩家的魚會縮小一點。 */
  private prick(e: Fish, o: Fish, events: WorldEvent[], kind: HurtKind = 'spike'): void {
    if (e.hurtTimer > 0 || e.shield > 0) return
    e.hurtTimer = 1.2
    const dx = e.x - o.x
    const dy = e.y - o.y
    const d = Math.hypot(dx, dy) || 1
    // 自己的游速當基準：撞到身體只是輕輕彈開一點，被刺、被螫才會被彈遠一點、愣一下
    const own = e.playerId !== null ? playerSpeed(e.size) : topSpeed(SPECIES[e.species]!, e.size)
    if (kind === 'bump') {
      const push = own * 0.5
      e.vx = e.vx * 0.3 + (dx / d) * push
      e.vy = e.vy * 0.3 + (dy / d) * push
    } else {
      e.stun = e.playerId !== null ? 0.3 : 0.8
      const push = own * 1.3
      e.vx = (dx / d) * push
      e.vy = (dy / d) * push
    }
    e.targetId = -1
    if (e.playerId === null) e.restTime = 4
    if (kind === 'venom') e.poison = Math.max(e.poison, 4)
    events.push({
      type: 'hurt',
      fishId: e.id,
      playerId: e.playerId,
      kind,
      sourceSpecies: o.species,
      x: e.x,
      y: e.y,
    })
    this.damage(e, o, DAMAGE[kind], events)
  }

  /** e 被 o 弄傷扣血；扣光就死掉（玩家的話算是被 o 殺死）。 */
  private damage(e: Fish, o: Fish, amount: number, events: WorldEvent[]): void {
    // hp 存的是 0..1 的比例：上限越高，同樣一口扣掉的比例越小
    e.hp -= (amount * (e.mods?.armor ?? 1) * 100) / (e.mods?.maxHp ?? 100)
    if (e.hp > 0 || !e.alive) return
    e.hp = 0
    e.alive = false
    if (e.playerId === null) return
    const ps = this.players.get(e.playerId)
    if (ps) {
      ps.alive = false
      ps.fishId = -1
    }
    events.push({
      type: 'playerDied',
      playerId: e.playerId,
      killerId: o.id,
      killerSpecies: o.species,
      killerPlayerId: o.playerId,
    })
  }

  /**
   * 玩家碰到紅魚身體會受傷，其他魚只會彈開；
   * 碰到有毒的生物（自己吞不下牠）會被螫、中毒扣血。
   */
  private resolveContacts(events: WorldEvent[]): void {
    for (const p of this.fish) {
      if (!p.alive || p.playerId === null) continue
      const near = this.grid.query(p.x, p.y, p.size * 1.5 + 14, this.queryBuf)
      for (const o of near) {
        if (o === p || !o.alive || o.playerId !== null) continue
        if (wouldEat(p, o) || this.trawl?.separates(p, o)) continue
        if (!bodiesTouch(p, o)) continue
        if (hasTrait(SPECIES[o.species]!, 'venom') && p.shield <= 0 && p.hurtTimer <= 0) {
          this.prick(p, o, events, 'venom')
          break
        }
        if (bigEnoughToEat(o, preySize(p)) && p.shield <= 0 && p.hurtTimer <= 0 && o.stun <= 0) {
          this.prick(p, o, events, 'bump')
          break
        }
        this.nudge(p, o)
      }
    }
  }

  /**
   * 玩家 p 碰到 o 的身體：不扣血、不麻痺，沿著兩者連線互相推開。
   * 推開的力道照體重（體長的三次方）分：撞到小魚，小魚被撞開、自己幾乎不受影響；
   * 差不多大就各退一點；撞到鯨魚這種大傢伙，被彈開的是自己。
   */
  private nudge(p: Fish, o: Fish): void {
    const dx = p.x - o.x
    const dy = p.y - o.y
    const d = Math.hypot(dx, dy) || 1
    const nx = dx / d
    const ny = dy / d
    // 至少要用這個速度分開（跟著玩家的游速，撞得快彈得也比較開）
    const sep = Math.max(playerSpeed(p.size) * 0.35, Math.hypot(p.vx, p.vy) * 0.5)
    // 兩者沿連線分開的相對速度：已經夠快在分開就不用再推
    const rel = (p.vx - o.vx) * nx + (p.vy - o.vy) * ny
    if (rel >= sep) return
    const mp = p.size ** 3
    const mo = o.size ** 3
    const share = mo / (mp + mo)
    const kick = sep - rel
    p.vx += nx * kick * share
    p.vy += ny * kick * share
    // 被撞的魚：往反方向被推開（被撞得太猛也只到牠衝刺的速度），之後靠自己的慣性慢慢恢復
    const cap = topSpeed(SPECIES[o.species]!, o.size) * 1.5
    o.vx = clamp(o.vx - nx * kick * (1 - share), -cap, cap)
    o.vy = clamp(o.vy - ny * kick * (1 - share), -cap, cap)
  }

  private eat(e: Fish, o: Fish, events: WorldEvent[]): void {
    o.alive = false
    // 有毒的魚：沒有比牠大上三倍就吃下去會中毒
    if (hasTrait(SPECIES[o.species]!, 'venom') && e.size < o.size * 3) {
      e.poison = 5
      this.damage(e, o, DAMAGE.venom, events)
      events.push({
        type: 'hurt',
        fishId: e.id,
        playerId: e.playerId,
        kind: 'venom',
        sourceSpecies: o.species,
        x: e.x,
        y: e.y,
      })
    }
    events.push({
      type: 'eat',
      eaterId: e.id,
      preyId: o.id,
      preySize: o.size,
      preySpecies: o.species,
      playerId: e.playerId,
      x: o.x,
      y: o.y,
    })
    if (e.playerId !== null) {
      const ps = this.players.get(e.playerId)
      if (ps) {
        ps.score += Math.round(o.size ** 3 * 10 + 1)
        ps.kills++
      }
      // 超過當地體型門檻後逐步降低收益
      const grown = growSize(e.size, o.size)
      const mastery = ps?.mastery ? MASTERY_GROWTH : 1
      const prey = SPECIES[o.species]!
      if (ps) {
        ps.schoolStreak = prey.school ? (this.time <= ps.schoolUntil ? ps.schoolStreak + 1 : 1) : 0
        ps.schoolUntil = this.time + 3
      }
      const reward = huntFactor(eatsFish(prey), o.rare, ps?.schoolStreak ?? 0)
      e.size += (grown - e.size) * localGrowthFactor(e) * (e.mods?.growth ?? 1) * mastery * reward
    } else {
      // 吃飽了：好一陣子不再獵食（真的掠食者一天只獵幾次）
      e.targetId = -1
      e.restTime = 25 + this.rng() * 35
    }
    if (o.playerId !== null) {
      const ps = this.players.get(o.playerId)
      if (ps) {
        ps.alive = false
        ps.fishId = -1
      }
      events.push({
        type: 'playerDied',
        playerId: o.playerId,
        killerId: e.id,
        killerSpecies: e.species,
        killerPlayerId: e.playerId,
      })
    }
  }

  private removeDead(): void {
    let w = 0
    for (let r = 0; r < this.fish.length; r++) {
      const f = this.fish[r]!
      if (f.alive) this.fish[w++] = f
      else this.byId.delete(f.id)
    }
    this.fish.length = w
  }

  private maintainPopulation(): void {
    const anchors: Fish[] = []
    for (const ps of this.players.values()) {
      const f = ps.alive ? this.byId.get(ps.fishId) : undefined
      if (f) anchors.push(f)
    }
    if (anchors.length === 0) return

    for (const f of this.fish) {
      if (f.playerId !== null) continue
      let keep = false
      for (const a of anchors) {
        // 以玩家為中心回收：一定在雷達範圍外才消失
        const des = this.populationRadii(a.size)[2]
        if ((f.x - a.x) ** 2 + (f.y - a.y) ** 2 <= des * des) {
          keep = true
          break
        }
      }
      if (!keep && !this.trawl?.catchIds.has(f.id)) f.alive = false
    }
    this.removeDead()

    const { targetPopulation } = this.config
    for (const a of anchors) {
      const pop = this.populationRadii(a.size)[1]
      // 左右兩邊分開數、分開補：游過去的魚落到身後也還沒回收，
      // 如果兩邊一起數，前方要等身後整批回收才一口氣補一批，魚就會一陣有一陣沒有
      const cx = a.x
      let left = 0
      let right = 0
      // 附近已經有哪些物種、幾群：同一種已經在附近的，就少放一點（真實的海裡不會每種都好幾群）
      const present = new Map<number, number>()
      for (const f of this.fish) {
        if (f.playerId !== null) continue
        if ((f.x - cx) ** 2 + (f.y - a.y) ** 2 < pop * pop) {
          // 群游的魚一群算幾隻就好：不然一大群就把整區的名額用光，
          // 游過一大群之後要游很久才遇到下一群
          const w = SPECIES[f.species]!.school ? SCHOOL_WEIGHT : 1
          if (f.x < cx) left += w
          else right += w
          present.set(f.species, (present.get(f.species) ?? 0) + 1)
        }
      }
      for (const [k, n] of present) present.set(k, SPECIES[k]!.school ? n / 10 : n)
      this.present = present
      // 這片海養得起的數量：熱鬧的珊瑚礁滿滿都是魚，外洋與深海空曠得多
      const half = (targetPopulation * richnessAt(a.x, a.y)) / 2
      // 開局直接在身邊補滿；之後只在畫面與雷達範圍外補，每次最多補一些，前方持續補進來
      const first = !this.filled.has(a.playerId!)
      if (first) this.filled.add(a.playerId!)
      // 正在往前游的時候，身後那一側不補：補在身後的魚還沒被看到就會被回收
      const moving = Math.abs(a.vx) > 1 ? Math.sign(a.vx) : 0
      for (const [side, count] of [
        [-1, left],
        [1, right],
      ] as const) {
        if (!first && moving !== 0 && side !== moving) continue
        const deficit = Math.round(half - count)
        if (deficit <= 0) continue
        let budget = first ? deficit : Math.min(deficit, 15)
        for (let attempt = 0; budget > 0 && attempt < 50; attempt++) {
          budget -= this.spawnAround(a, first, anchors, side)
        }
      }
    }
    this.present = null
  }

  /**
   * 在某位玩家的雷達邊緣放一群稀有生物，朝玩家這邊游過來（不受「大生物只在遠方」的限制）。
   * 只挑這裡的深度、生態域、空間都合適，而且不會吃掉玩家的。成功就回傳 true。
   */
  private rareEvent(): boolean {
    const ps = [...this.players.entries()].find(([, p]) => p.alive)
    const a = ps ? this.byId.get(ps[1].fishId) : undefined
    if (!ps || !a || a.y > -1) return false
    const order = RARE_EVENTS.map((e) => ({ e, r: this.rng() })).sort((p, q) => p.r - q.r)
    for (const { e } of order) {
      const species = SPECIES.findIndex((sp) => sp.key === e.key)
      const sp = SPECIES[species]
      if (!sp || (eatsFish(sp) && sp.maxSize * preyRatio(sp) >= preySize(a))) continue
      // 稀有的大傢伙也要離開出生點一段距離才會出現，不會一開局就看到鯨鯊
      if (sp.size > sizeLimitAt(a.x, Math.max(0, -a.y)) * 3) continue
      const side = this.rng() < 0.5 ? -1 : 1
      // 放在雷達外，游進雷達時才看得到
      const x = a.x + side * spawnRange(a.size)
      const [lo, hi] = waterSpan(x, a.y, span)
      if (hi < 0 || hi - lo < sp.size * 2) continue
      const y = clamp(
        a.y,
        Math.max(lo + sp.size, -sp.maxDepth),
        Math.min(hi - sp.size, -sp.minDepth),
      )
      if (y < -sp.maxDepth || y > -sp.minDepth || y < lo || y > hi) continue
      const biome = sp.bottom ? biomeAt(x) : waterBiomeAt(x, -y)
      if (sp.biomes && !sp.biomes.includes(biome)) continue
      let spawned = false
      const n = e.group[0] + Math.floor(this.rng() * (e.group[1] - e.group[0] + 1))
      for (let i = 0; i < n; i++) {
        const fx = x + side * (this.rng() * 3 + i * sp.size * 0.8)
        const fy = clamp(
          y + (this.rng() - 0.5) * sp.size * 3,
          lo + sp.size * 0.6,
          hi - sp.size * 0.6,
        )
        const f = this.spawnWild(species, fx, fy, sizeAt(sp, this.rng()), -side)
        if (!f) continue
        spawned = true
        f.rare = true
        f.restTime = 0
        f.wanderDir = -side
        f.vx = -side * topSpeed(sp, f.size) * 0.3
      }
      if (!spawned) continue
      this.events.push({ type: 'rare', species, x, y, playerId: ps[0] })
      return true
    }
    return false
  }

  /** 每位玩家是不是在專精的生態域裡（每 0.25 秒看一次）。 */
  private updateMastery(): void {
    for (const ps of this.players.values()) {
      const f = ps.alive ? this.byId.get(ps.fishId) : undefined
      ps.mastery = !!f && f.y < 0 && this.mastered.has(biomeHere(f.x, f.y))
    }
  }

  /** 所有自然生成途徑都要在散開、調整水深後逐隻檢查。 */
  private spawnWild(
    species: number,
    x: number,
    y: number,
    size: number,
    dir?: number,
  ): Fish | null {
    const sp = SPECIES[species]!
    if (sp.habitat !== 'air') {
      if (sp.bottom) {
        const [lo] = waterSpan(x, y, span)
        y = lo + size * 0.45
      }
      if (!fitsWater(x, y, size * 0.56, size * Math.max(0.15, sp.body.height))) return null
    }
    if (!habitatAllows(sp, x, y)) return null
    const f = this.spawnFish(species, x, y, size, dir)
    if (sp.habitat !== 'air') {
      bodySpan(f, x, y, 1, span)
      if (y < span[0] || y > span[1]) {
        this.fish.pop()
        this.byId.delete(f.id)
        return null
      }
    }
    return f
  }

  /** 第一位活著、在水裡的玩家（自然奇景、傳說生物以她為中心）。 */
  private wonderAnchor(): { fish: Fish; playerId: string } | null {
    for (const [id, ps] of this.players) {
      const f = ps.alive ? this.byId.get(ps.fishId) : undefined
      if (f && f.alive && f.y < -1) return { fish: f, playerId: id }
    }
    return null
  }

  /** 自然奇景與傳說生物：先有預兆，幾秒後才發生。每 0.25 秒呼叫一次。 */
  private updateWonders(): void {
    const p = this.pending
    if (p) {
      if (this.time < p.at) return
      this.pending = null
      if (p.what === 'phenomenon') this.startPhenomenon(p.kind, p.x, p.y, p.playerId)
      else this.spawnLegend(p.species, p.playerId)
      return
    }
    this.legendTimer -= 0.25
    if (this.legendTimer <= 0) {
      this.legendTimer = LEGEND_CHECK
      if (this.omenLegend()) return
    }
    this.phenomenonTimer -= 0.25
    if (this.phenomenonTimer <= 0) {
      // 中後期的深海（DEEP_WONDERS 以下）比淺海常發生
      const anchor = this.wonderAnchor()?.fish
      const deep = !!anchor && (anchor.y < -DEEP_WONDERS || anchor.size >= 4)
      this.phenomenonTimer = this.omenPhenomenon()
        ? deep
          ? 120 + this.rng() * 90
          : 260 + this.rng() * 200
        : deep
          ? 20
          : 40
    }
  }

  /** 看看玩家這裡現在可以發生哪些自然奇景，挑一個發出預兆。 */
  private omenPhenomenon(): boolean {
    const a = this.wonderAnchor()
    if (!a) return false
    const f = a.fish
    if (inCave(f.x, f.y)) return false
    const depth = -f.y
    const night = this.light < 0.5
    const floor = biomeAt(f.x)
    const kinds: PhenomenonKind[] = []
    if (depth < 250 || (f.size >= 4 && depth <= 300)) kinds.push('baitball')
    if (night && depth < 60 && ['reef', 'rocky', 'kelp', 'meadow'].includes(floor))
      kinds.push('spawning')
    if (night && depth < 200) kinds.push('bloom')
    if (floor === 'vents' && depth > 400) kinds.push('eruption')
    if (depth > 300 && !this.expedition.fall) kinds.push('carcass')
    if (night && depth > DEEP_WONDERS && depth < 1000) kinds.push('migration')
    if (depth > 500 && SNOW_FLOORS.has(floor)) kinds.push('snowfall')
    if (!kinds.length) return false
    const kind = kinds[Math.floor(this.rng() * kinds.length)]!
    // 在玩家前方（還不在畫面上）發生
    const dir = Math.abs(f.vx) > 0.5 ? Math.sign(f.vx) : this.rng() < 0.5 ? -1 : 1
    const x = f.x + dir * screenHalfWidth(f.size) * 2.2
    const y = this.phenomenonY(kind, x, f.y)
    if (y === null) return false
    this.pending = {
      what: 'phenomenon',
      kind,
      x,
      y,
      at: this.time + OMEN_LEAD,
      playerId: a.playerId,
    }
    this.expedition.event = { kind, x, y, until: this.time + OMEN_LEAD }
    this.events.push({ type: 'omen', playerId: a.playerId, phenomenon: kind, x, y })
    return true
  }

  /** 在 (x, y) 附近撒一團道具：彼此至少隔 ITEM_GAP，不會擠成一堆一口氣全吃到。 */
  private scatterItems(kind: ItemKind, n: number, x: number, y: number, r: number): void {
    let placed = 0
    for (let tries = 0; placed < n && tries < n * 4; tries++) {
      const ix = x + (this.rng() - 0.5) * 2 * r
      const [lo, hi] = waterSpan(ix, y, span)
      if (hi - lo < 1.5) continue
      const iy = clamp(y + (this.rng() - 0.5) * r, lo + 0.6, hi - 0.6)
      if (this.items.some((it) => it.alive && (it.x - ix) ** 2 + (it.y - iy) ** 2 < ITEM_GAP ** 2))
        continue
      if (!fitsWater(ix, iy, 0.45, 0.55)) continue
      this.items.push({ id: this.nextItemId++, kind, x: ix, y: iy, alive: true })
      placed++
    }
  }

  /** 挑一種體型相對玩家在 [lo, hi] 倍之間、這個深度住得下的生物。 */
  private pickNear(
    size: number,
    lo: number,
    hi: number,
    x: number,
    depth: number,
    filter: (sp: Species) => boolean,
  ): number {
    const list: number[] = []
    SPECIES.forEach((sp, i) => {
      if (
        i === PLAYER_SPECIES ||
        ancientIds.includes(i) ||
        sp.legend ||
        sp.habitat === 'air' ||
        sp.habitat === 'cave'
      )
        return
      if (!habitatAllows(sp, x, -depth)) return
      if (sp.size < size * lo || sp.size > size * hi) return
      const [min, max] = this.depthRange(sp)
      if (depth < min || depth > max || !filter(sp)) return
      list.push(i)
    })
    return list.length ? list[Math.floor(this.rng() * list.length)]! : -1
  }

  /** 在 (x, y) 附近放一群某種生物。 */
  private crowd(
    species: number,
    n: number,
    x: number,
    y: number,
    spread: number,
    size: number,
  ): void {
    const sp = SPECIES[species]!
    for (let i = 0; i < n; i++) {
      const fx = x + (this.rng() - 0.5) * spread * 2
      const fy = y + (this.rng() - 0.5) * spread
      const s = clamp(sizeAt(sp, this.rng()), sp.minSize, Math.max(sp.minSize, size))
      if (this.fits(s, fx, fy) !== 1) continue
      const f = this.spawnWild(species, fx, clamp(fy, span[0], span[1]), s)
      if (!f) continue
      f.restTime = 0
    }
  }

  /** 自然現象在 x 處發生的高度；那裡不適合（水太淺、生態域不對）就是 null。 */
  private phenomenonY(kind: PhenomenonKind, x: number, y: number): number | null {
    const [lo, hi] = waterSpan(x, y, span)
    if (hi < 0 || hi - lo < 6) return null
    if (kind === 'eruption' && biomeAt(x) !== 'vents') return null
    if (kind === 'spawning' && !['reef', 'rocky', 'kelp', 'meadow'].includes(biomeAt(x)))
      return null
    if (kind === 'carcass') return whaleLanding(x)?.bottom ?? null
    if (kind === 'snowfall' && !SNOW_FLOORS.has(biomeAt(x))) return null
    return kind === 'eruption' || kind === 'snowfall' ? lo + 4 : clamp(y, lo + 3, hi - 3)
  }

  private startPhenomenon(kind: PhenomenonKind, px: number, py: number, playerId: string): void {
    const ps = this.players.get(playerId)
    const a = ps?.alive ? this.byId.get(ps.fishId) : undefined
    if (!a) return
    const size = a.size
    // 預兆之後玩家可能已經游過去了：魚群要放在雷達外，游近時才一路從雷達邊緣、畫面邊緣進來，
    // 不會在眼前或雷達中間憑空冒出來
    const dir = Math.sign(px - a.x) || 1
    const far = spawnRange(size) + 4 + size * 3
    let x = px
    let y = py
    if (Math.hypot(px - a.x, py - a.y) < far) {
      x = a.x + dir * far
      const fy = this.phenomenonY(kind, x, a.y)
      if (fy === null) return
      y = fy
    }
    const depth = -y
    if (kind === 'baitball') {
      // 一大團吃得下的小魚，再加幾隻圍上來的掠食者
      const prey = this.pickNear(size, 0.2, 0.6, x, depth, (sp) => sp.school && !sp.hunter)
      if (prey >= 0)
        this.crowd(prey, 45 + Math.floor(this.rng() * 25), x, y, 3 + size * 3, size * 0.6)
      const hunter = this.pickNear(size, 1.1, 2.5, x + 8, depth, (sp) => sp.hunter && !sp.bottom)
      if (hunter >= 0) this.crowd(hunter, 2 + Math.floor(this.rng() * 2), x + 8, y, 6, size * 2.5)
    } else if (kind === 'spawning') {
      this.scatterItems('nutrient', 6, x, y, 16 + size * 4)
      const prey = this.pickNear(size, 0.15, 0.6, x, depth, (sp) => sp.school && !sp.hunter)
      if (prey >= 0) this.crowd(prey, 20, x, y, 4 + size * 3, size * 0.6)
    } else if (kind === 'bloom') {
      this.scatterItems('glowalgae', 4, x, y, 18 + size * 4)
      this.scatterItems('nutrient', 2, x, y, 18 + size * 4)
    } else if (kind === 'migration') {
      // 一大群往上游的深海小魚，幾隻跟上來的掠食者，沿路掉下一些發光藻
      const prey = this.pickNear(size, 0.15, 0.6, x, depth, (sp) => sp.school && !sp.hunter)
      if (prey >= 0)
        this.crowd(prey, 30 + Math.floor(this.rng() * 20), x, y, 4 + size * 3, size * 0.6)
      const hunter = this.pickNear(size, 1.1, 2.5, x - 8, depth, (sp) => sp.hunter && !sp.bottom)
      if (hunter >= 0)
        this.crowd(hunter, 2 + Math.floor(this.rng() * 2), x - 8, y - 4, 6, size * 2.5)
      this.scatterItems('glowalgae', 2, x, y, 16 + size * 4)
    } else if (kind === 'snowfall') {
      // 海底鋪滿有機碎屑：營養團撒得很開，底棲的小生物出來吃
      this.scatterItems('nutrient', 5, x, y, 20 + size * 4)
      this.scatterItems('glowalgae', 1, x, y, 20 + size * 4)
      // 很深的海底不一定有底棲的小生物：那就找其他不獵食的（水母之類）
      let grazer = this.pickNear(size, 0.1, 0.8, x, depth, (sp) => sp.bottom && !sp.hunter)
      if (grazer < 0) grazer = this.pickNear(size, 0.05, 0.8, x, depth, (sp) => !sp.hunter)
      if (grazer >= 0) this.crowd(grazer, 8, x, y, 10 + size * 2, size)
    } else if (kind === 'eruption') {
      this.scatterItems('bubbles', 6, x, y + 3, 14 + size * 3)
      this.scatterItems('nutrient', 2, x, y + 3, 14 + size * 3)
    } else {
      const landing = whaleLanding(x)
      if (!landing) return
      y = landing.bottom
      this.expedition.fall = {
        angle: landing.angle,
        x,
        y: Math.min(-22, Math.max(y + 48, a.y + 20)),
        bottom: y,
        until: Infinity,
      }
    }
    this.expedition.event = { kind, x, y, until: this.time + 40 }
    this.events.push({ type: 'phenomenon', playerId, kind, x, y })
  }

  private feedScavengers(x: number, y: number, size: number) {
    const depth = -y
    this.scatterItems('nutrient', 4, x, y + 1, 14 + size * 3)
    const scav = this.pickNear(
      size,
      0.1,
      1.2,
      x,
      depth,
      (sp) => sp.biomes?.includes('whalefall') ?? false,
    )
    if (scav >= 0) this.crowd(scav, 14, x, y + 2, 6 + size * 2, size)
  }

  /** 玩家所在的地方、時間、體型都對了，就有機會讓一隻傳說生物發出預兆。 */
  private omenLegend(): boolean {
    const a = this.wonderAnchor()
    if (!a) return false
    const f = a.fish
    for (const rule of LEGEND_RULES) {
      if (!eligible(rule, f, this)) continue
      if ((this.expedition.clues.get(rule.key)?.length ?? 0) < 3 && this.rng() >= rule.chance)
        continue
      const species = SPECIES.findIndex((sp) => sp.key === rule.key)
      if (species < 0) continue
      this.pending = { what: 'legend', species, at: this.time + OMEN_LEAD, playerId: a.playerId }
      this.events.push({ type: 'omen', playerId: a.playerId, legend: species })
      return true
    }
    return false
  }

  /** 傳說生物從雷達外朝玩家游過來。 */
  private spawnLegend(species: number, playerId: string): void {
    const ps = this.players.get(playerId)
    const a = ps?.alive ? this.byId.get(ps.fishId) : undefined
    const sp = SPECIES[species]
    if (!a || !sp) return
    const size = sizeAt(sp, this.rng())
    const range = spawnRange(a.size)
    const first = this.rng() < 0.5 ? -1 : 1
    // 狹窄的生態域兩側都可能越界，改從同一水柱的上方或下方進場。
    for (const [dx, dy] of [
      [first, 0],
      [-first, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const side = dx || first
      const x = a.x + dx * range
      const [lo, hi] = waterSpan(x, a.y, span)
      if (hi - lo < size * 0.5) continue
      const y = clamp(a.y + dy * range, lo + size * 0.25, hi - size * 0.25)
      if (Math.hypot(x - a.x, y - a.y) + 1e-6 < range) continue
      const f = this.spawnWild(species, x, y, size, -side)
      if (!f) continue
      this.legendsMet.add(sp.key)
      f.rare = true
      f.restTime = sp.hunter ? 6 : 0
      f.wanderDir = -side
      f.vx = -side * topSpeed(sp, size) * 0.3
      this.events.push({ type: 'legend', playerId, species, x, y })
      return
    }
  }

  /** (x, y) 是不是離任何一位玩家太近（在生成半徑裡）。 */
  private nearAnyPlayer(x: number, y: number, anchors: readonly Fish[]): boolean {
    for (const a of anchors) {
      const r = spawnRange(a.size) + 2
      if ((x - a.x) ** 2 + (y - a.y) ** 2 < r * r) return true
    }
    return false
  }

  /**
   * 在玩家某一側（side：-1 左、1 右）的生成帶裡放一群魚。
   * anywhere（開局）時才會放在玩家身邊。
   */
  private spawnAround(
    anchor: Fish,
    anywhere: boolean,
    anchors: readonly Fish[],
    side: -1 | 1,
  ): number {
    const [spawnMin, pop] = this.populationRadii(anchor.size)
    const minR = anywhere ? (3 + anchor.size) * smallScale(anchor.size) : spawnMin
    const x = anchor.x + side * (minR + this.rng() * (pop - minR))
    // 上下不要散太開：大部分的魚在玩家附近的水層，畫面裡才看得到
    const wantY = anchor.y + (this.rng() * 2 - 1) * pop * 0.3
    const [lo, hi] = waterSpan(x, wantY, span)
    if (hi - lo < 3) return 0
    const cave = hi < 0
    const y = clamp(wantY, lo + 1.5, hi - 1.5)
    // 斜坡上被夾到海床的高度可能離玩家很遠，超出生成帶就會馬上被回收，不放
    if ((x - anchor.x) ** 2 + (y - anchor.y) ** 2 > pop * pop) return 0
    // 靠近海面時偶爾換成一群海鳥（晚上少很多；真實的海鳥數量比魚少得多）
    if (!cave && anchor.y > -80 && this.rng() < 0.025 * (0.15 + 0.85 * this.light))
      return this.spawnBirds(anchor, x, anywhere, anchors)
    // 游泳的看所在水層的生態域（深海上方的表層是外洋），底棲的看海床的
    const biome = cave ? caveBiomeAt(x, y) : waterBiomeAt(x, -y)
    const floorBiome = cave ? biome : biomeAt(x)
    // 危險的海域保證有一定比例是吃得下玩家的掠食者（出生點附近約 2%，遠方深海約兩成），
    // 不然玩家一長大，附近就只剩獵物，後面完全沒有挑戰
    const danger = dangerAt(x, -y)
    const args = [
      -y,
      anchor.size,
      cave ? hi - lo : 0,
      biome,
      hi - lo,
      -lo,
      danger,
      floorBiome,
      sizeLimitAt(x, -y),
      preySize(anchor),
    ] as const
    let species = -1
    this.spawnTemp = surfaceTemp(x)
    if (!cave && this.rng() < lerp(0.02, 0.2, danger)) species = this.pickSpecies(...args, true)
    if (species < 0) species = this.pickSpecies(...args, false, cave ? caveDarkness(x, y) : 0)
    this.spawnTemp = null
    if (species < 0) return 0
    const sp = SPECIES[species]!
    const group = groupSize(sp, this.rng)
    // 每一隻也不超過這裡的上限：靠近出生點連一般的魚都不會長得特別大
    const maxHere = Math.max(sp.minSize, sizeLimitAt(x, -y) * 1.25)
    if (this.present) this.present.set(species, (this.present.get(species) ?? 0) + 1)
    const dir = this.rng() < 0.5 ? -1 : 1
    const spread = Math.min(1 + sp.size * 2, cave ? (hi - lo) * 0.4 : Infinity)
    // 底棲的放在海床上
    const baseY = sp.bottom ? lo + sp.size * 0.5 : y
    let n = 0
    for (let i = 0; i < group; i++) {
      const fx = x + (this.rng() - 0.5) * spread * 2
      const fy = baseY + (sp.bottom ? this.rng() * 0.5 : (this.rng() - 0.5) * spread)
      const size = Math.min(sizeAt(sp, this.rng()), maxHere)
      // 散開後落在岩層另一側、擠不下，或跑進玩家的雷達範圍就不要
      if (this.fits(size, fx, fy) !== (cave ? 2 : 1)) continue
      const sy = clamp(fy, span[0], span[1])
      if (!anywhere && this.nearAnyPlayer(fx, sy, anchors)) continue
      if (!this.spawnWild(species, fx, sy, size, dir)) continue
      n++
    }
    return n
  }

  /**
   * 依深度挑魚種，並偏向挑玩家吃得下或差不多大的，讓每個階段都有食物。
   * caveHeight > 0 表示在洞窟裡：洞穴魚只在這裡出現，其他魚要擠得進去才行。
   */
  /** 在 x 附近的海面上空放一小群海鳥。 */
  private spawnBirds(anchor: Fish, x: number, anywhere: boolean, anchors: readonly Fish[]): number {
    let total = 0
    const biome = waterBiomeAt(x, 0)
    const sst = surfaceTemp(x)
    // 下雨、起霧時海鳥少，暴風雨裡幾乎看不到
    const w = this.weather
    const flying = (1 - w.rain * 0.7) * (1 - w.storm * 0.9) * (1 - w.fog * 0.5)
    if (this.rng() > flying) return 0
    const weights = SPECIES.map((sp) => {
      if (sp.habitat !== 'air') return 0
      if (sp.temp && (sst < sp.temp[0] || sst > sp.temp[1])) return 0
      // 海鳥也看生態域：北極海鸚、賊鷗只在冰海上空
      if (sp.biomes && !sp.biomes.includes(biome)) return 0
      const rel = sp.size / anchor.size
      const w = sp.spawnWeight * (rel < 0.9 ? 1.5 : rel < 3 ? 1 : 0.5)
      total += w
      return w
    })
    if (total <= 0) return 0
    let pick = this.rng() * total
    let species = weights.findIndex((w) => (pick -= w) <= 0)
    if (species < 0) species = weights.length - 1
    const sp = SPECIES[species]!
    const group = 1 + Math.floor(this.rng() * 3)
    let n = 0
    for (let i = 0; i < group; i++) {
      const fx = x + (this.rng() - 0.5) * 12
      const fy = 4 + this.rng() * 8 + sp.size * 2
      if (!anywhere && this.nearAnyPlayer(fx, fy, anchors)) continue
      if (!this.spawnWild(species, fx, fy, sizeAt(sp, this.rng()))) continue
      n++
    }
    return n
  }

  /**
   * room 是那裡水域的高度，大型生物要擠得進去；floorDepth 是海床的深度，底棲生物看的是它。
   */
  private pickSpecies(
    depth: number,
    playerSize: number,
    caveHeight = 0,
    biome?: Biome,
    room = Infinity,
    floorDepth = depth,
    danger = 1,
    floorBiome = biome,
    sizeLimit = Infinity,
    /** 玩家吞起來有多大（身長乘上身形的胖瘦），判斷掠食者吃不吃得下玩家用。 */
    playerBulk = playerSize,
    /** 只挑吃得下玩家的掠食者（大洋性的也能出現在特化的生態域）。 */
    onlyThreats = false,
    /** 離洞口多深（0..1）：越深處，沒有眼睛的洞穴生物越多，靠視覺的越少。 */
    dark = 0,
  ): number {
    let total = 0
    const weights: number[] = []
    const night = 1 - this.light
    const sst = this.spawnTemp
    for (const sp of SPECIES) {
      let w = 0
      if (sst !== null && sp.temp && (sst < sp.temp[0] || sst > sp.temp[1])) {
        weights.push(0)
        continue
      }
      const [minD, maxD] = this.depthRange(sp)
      const d = sp.bottom ? floorDepth : depth
      // 洞穴物種在洞裡不管深度；沉船艙是人造的，一樣看棲息深度（深海沉船裡不會有淺水洞穴魚）
      const habitatOk =
        caveHeight > 0
          ? sp.size * 1.3 < caveHeight &&
            ((sp.habitat === 'cave' && biome !== 'wreckhold') || (d >= minD && d <= maxD))
          : sp.habitat !== 'cave' && d >= minD && d <= maxD && sp.minSize * 1.2 < room
      if (sp.spawnWeight > 0 && habitatOk && sp.habitat !== 'air') {
        // 和玩家比的是吞起來的大小：一樣長的翻車魚對玩家來說吃不下，細長的鰻吃得下
        const rel = (sp.size * girth(sp)) / playerSize
        // 太大的生物只在遠方和深海出現：超過這裡的上限就越來越少，到 1.25 倍就沒有
        const over = sp.size / sizeLimit
        const fits = over > 1 ? Math.max(0, 1 - (over - 1) / 0.25) : 1
        // 越大的物種越稀有（大型動物本來數量就少）：50 公分以下照常，1 m 剩一半多，
        // 3 m 剩兩成，10 m 的大鯨不到一成
        const rarity =
          Math.min(1, (1 / sp.size) ** 0.9) / (1 + (this.present?.get(weights.length) ?? 0) * 1.2)
        // 比玩家小很多的（不到一成二長）幾乎不放：對玩家沒意義，只會讓畫面變雜。
        // 洞穴專屬的小生物例外：洞裡就是靠牠們（發光的、透明的小蝦小蟹）撐起氣氛和圖鑑
        const tiny = sp.habitat === 'cave' ? 0.5 : 0.03
        w =
          fits * rarity * sp.spawnWeight * (rel < 0.12 ? tiny : rel < 0.9 ? 1.6 : rel < 3 ? 1 : 0.6)
        // 中後期的深海：原本不是巴掌大的小魚就是巨鯨大魷，多放一些跟玩家差不多大的
        // （0.4～2.5 倍：再長一點就吃得下的、勢均力敵的），少一點太小的
        if (caveHeight <= 0) {
          const mid = rel >= 0.4 && rel <= 2.5 ? 2.2 : rel < 0.3 ? 0.7 : 1
          w *= lerp(1, mid, smoothstep(150, 300, depth))
        }
        // 越大的群游物種，成群出現的機會越少（50 公分以下照常，1 m 剩六成多，3 m 剩三成多）
        if (sp.school) w *= clamp((1 / sp.size) ** 0.6, 0.3, 1)
        // 難度：出生點附近（danger 低）吃得下你的掠食者較少、小魚多；
        // 離出生點越遠、越深，危險的生物越多
        const threat = eatsFish(sp) && sp.size * preyRatio(sp) >= playerBulk
        if (onlyThreats && (!threat || sp.bottom)) w = 0
        if (threat) w *= lerp(0.1, 2.4, danger)
        else if (rel > 3) w *= lerp(0.5, 1.2, danger)
        else if (rel < 0.9) w *= lerp(1.4, 0.6, danger)
        // 玩家還很小（30 公分以下）時，比牠小的生物種類本來就少，多放一些才有東西吃
        if (rel < 0.9 && rel > 0.1) w *= 1 / smallScale(playerSize) ** 2
        // 洞窟裡以洞穴魚為主
        if (caveHeight > 0) w *= sp.habitat === 'cave' ? 4 : 0.35
        // 洞口的微光區還有一般的洞穴魚；完全黑暗的深處幾乎只剩眼睛退化的生物
        if (caveHeight > 0) w *= sp.body.eyeless ? lerp(0.15, 3, dark) : lerp(1, 0.3, dark)
        // 日夜（陽光照得到的兩百公尺內才分）：夜行性的白天幾乎看不到、晚上大量出來；
        // 日行性的相反。玩家想找某種生物，就得挑對時間
        // 夜行性的白天就躲在洞穴和沉船艙裡休息，在那裡反而常見
        const lit = smoothstep(260, 160, depth)
        if (sp.active === 'night' && caveHeight <= 0) w *= lerp(1, 0.05 + 2.5 * night, lit)
        else if (sp.active === 'day') w *= lerp(1, 1 - 0.95 * night, lit)
        // 垂直遷移：晚上浮到淺海的深海生物（燈籠魚、魷魚）
        if (sp.migrate && night > 0.5) w *= 3
        // 生態域：只出現在自己的生態域；沒有指定的是四處游的大洋性生物，
        // 在珊瑚礁這種特化的生態域裡很少見
        const here = sp.bottom ? floorBiome : biome
        if (here) {
          if (sp.biomes) w *= sp.biomes.includes(here) ? 4 : 0
          else if (caveHeight <= 0 && SPECIALIZED.has(here) && !onlyThreats) w *= 0.15
          // 四處游的大洋性生物很少鑽進沉船艙
          else if (here === 'wreckhold' && sp.habitat !== 'cave') w *= 0.1
        }
      }
      weights.push(w)
      total += w
    }
    if (total <= 0) return -1
    if (playerSize > 2 && !onlyThreats && caveHeight <= 0)
      total = balancePrey(weights, total, playerSize)
    let pick = this.rng() * total
    for (let i = 0; i < weights.length; i++) {
      if (!weights[i]) continue
      pick -= weights[i]!
      if (pick <= 0) return i
    }
    return weights.length - 1
  }
}
