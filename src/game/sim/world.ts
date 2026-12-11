import { mouthRadius, profileHalfHeight, snoutReach } from './bodyShape'
import { clamp, mulberry32 } from './math'
import { hasTrait, PLAYER_SPECIES, SPECIES, type Species } from './species'
import { SpatialHash } from './spatialHash'
import { column, hasRoof, SPAWN_POINT, waterSpan } from './terrain'

/** 所有魚都在 x-y 垂直平面上（側視角），多人同步時每條魚只需要傳 x、y。 */
export interface Fish {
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
  restTime: number
  /** 正在追的獵物 id，-1 表示沒有。 */
  targetId: number
  playerId: string | null
  stamina: number
  /** 無敵剩餘秒數（剛出生的玩家）。 */
  shield: number
  alive: boolean
  /** 上一步水平方向被岩壁擋住（AI 用來掉頭）。 */
  blocked: boolean
  /** 河豚的膨脹程度 0..1，與還要維持膨脹的秒數。 */
  puff: number
  puffTimer: number
  /** 被電到或撞到而麻痺的剩餘秒數：無法控制方向。 */
  stun: number
  /** 中毒的剩餘秒數：游得慢、不能衝刺。 */
  poison: number
  /** 被刺傷後短暫無敵的秒數，避免連續受傷。 */
  hurtTimer: number
  /** 爆發衝刺剩餘的秒數，與下次可以衝刺前的冷卻。 */
  dash: number
  dashCooldown: number
  /** 放電等特殊能力的冷卻。 */
  cooldown: number
  /** 剛從空中落回水裡的剩餘秒數：這段時間順著慣性往下鑽，不會馬上被拉回水面。 */
  reentry: number
  /** 上一個模擬步的位置，畫面用來在兩步之間插值，讓移動平滑。 */
  px: number
  py: number
}

/** 玩家輸入：想前進的方向（長度 ≤ 1）與是否衝刺。多人時這就是要傳給伺服器的封包。 */
export interface PlayerInput {
  x: number
  y: number
  boost: boolean
}

export interface PlayerState {
  fishId: number
  score: number
  kills: number
  alive: boolean
}

export type WorldEvent =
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
      kind: 'spike' | 'venom' | 'shock'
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

const THINK_INTERVAL = 0.15
/** 膨脹到這個程度以上就吃不下去，咬下去會被刺傷。 */
export const PUFF_GUARD = 0.4
/** 中毒時的速度倍率。 */
const POISON_SLOW = 0.55
/** 爆發衝刺的速度倍率。 */
const DASH_MULTIPLIER = 2.2
/** 共用的暫存，避免每條魚每步都配置陣列。 */
const span: [number, number] = [0, 0]
const BOOST_MULTIPLIER = 1.7
/** 衝出水面需要的垂直速度是正常游速的幾倍：只有衝刺往上才跳得出去，慢慢游只會停在水面下。 */
const BREACH_FACTOR = 1.1
/** 落回水裡後順著慣性的時間。 */
const REENTRY_TIME = 0.5
const ZERO_INPUT: PlayerInput = { x: 0, y: 0, boost: false }

export const PLAYER_START_SIZE = 1
export const SPAWN_SHIELD = 3

/**
 * 玩家速度。鏡頭可見範圍隨體長線性放大，速度也跟體長成正比，
 * 不論長多大，在畫面上的速度感都一樣。
 */
export function playerSpeed(size: number): number {
  return 6 + 2.2 * size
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
  return 12 + 10 * size
}

/** 吃掉獵物後的新體長：依體積累加，吸收率 40%。 */
export function growSize(size: number, preySize: number): number {
  return Math.cbrt(size ** 3 + preySize ** 3 * 0.4)
}

/**
 * 魚頭朝向的單位向量，和畫面上魚的姿勢一致：左右看水平速度，上下的傾角有上限。
 */
export function heading(f: Fish): [number, number] {
  const pitch = clamp(Math.atan2(f.vy, Math.max(Math.abs(f.vx), 0.5)), -1.1, 1.1)
  const side = f.vx < 0 ? -1 : 1
  return [side * Math.cos(pitch), Math.sin(pitch)]
}

/**
 * 半徑 r 的圓（中心在 (x, y)）是否碰到魚 f 的身體。身形照該魚種的模型：
 * 沿著頭尾方向逐段算體高，包含吻部和尾鰭，所以細長的鰻、高身的翻車魚都各自不同。
 */
export function touchesBody(f: Fish, x: number, y: number, r: number): boolean {
  const sp = SPECIES[f.species]!
  // 膨脹中的河豚是一顆帶刺的球
  if (f.puff > 0.05) {
    const R = f.size * (0.3 + 0.25 * f.puff)
    if ((x - f.x) ** 2 + (y - f.y) ** 2 < (R + r) ** 2) return true
  }
  const [hx, hy] = heading(f)
  const dx = (x - f.x) / f.size
  const dy = (y - f.y) / f.size
  const rr = r / f.size
  const z = dx * hx + dy * hy
  const v = -dx * hy + dy * hx
  // 圓碰到輪廓：在圓的前後幾個位置取樣輪廓高度
  for (let i = -2; i <= 2; i++) {
    const oz = (i / 2) * rr
    const reach = Math.sqrt(Math.max(0, rr * rr - oz * oz))
    const h = profileHalfHeight(sp, z + oz, v)
    if (h > 0 && Math.abs(v) < h + reach) return true
  }
  return false
}

/** 不看河豚有沒有膨脹時，eater 吃不吃得下 prey。 */
export function wouldEat(eater: Fish, prey: Fish): boolean {
  if (prey === eater || !prey.alive || !eater.alive) return false
  if (prey.shield > 0 || eater.stun > 0) return false
  const gulp = hasTrait(SPECIES[eater.species]!, 'gulp')
  const ratio = gulp ? 1.05 : eater.playerId !== null ? 0.9 : 0.8
  if (prey.size > eater.size * ratio) return false
  // AI 不吃同類
  if (eater.playerId === null && prey.playerId === null && prey.species === eater.species)
    return false
  return true
}

export function canEat(eater: Fish, prey: Fish): boolean {
  return wouldEat(eater, prey) && prey.puff < PUFF_GUARD
}

/** 小地圖（雷達）看得到的半徑。魚只在這個範圍外生成，才不會憑空出現在畫面或雷達上。 */
export function sonarRange(size: number): number {
  return 80 + size * 8
}

export interface WorldConfig {
  /** 每位玩家周圍維持多少條魚。 */
  targetPopulation: number
  /** 生成帶的內緣在雷達範圍外再多這麼遠。 */
  spawnMargin: number
  /** 生成帶的寬度。 */
  spawnBand: number
  /** 超出生成帶再遠多少就回收。 */
  despawnExtra: number
}

export class World {
  readonly fish: Fish[] = []
  readonly players = new Map<string, PlayerState>()
  readonly config: WorldConfig = {
    targetPopulation: 170,
    spawnMargin: 15,
    spawnBand: 80,
    despawnExtra: 60,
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
  /** 這一步產生的事件（AI 思考時也會用到）。 */
  private events: WorldEvent[] = []

  constructor(seed = 1, config: Partial<WorldConfig> = {}) {
    this.rng = mulberry32(seed)
    Object.assign(this.config, config)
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
    const cruise = sp.speed * 0.4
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
      restTime: 0,
      targetId: -1,
      playerId: null,
      stamina: 1,
      shield: 0,
      alive: true,
      blocked: false,
      puff: 0,
      puffTimer: 0,
      stun: 0,
      poison: 0,
      hurtTimer: 0,
      dash: 0,
      dashCooldown: 0,
      cooldown: 0,
      reentry: 0,
      px: x,
      py: y,
    }
    this.fish.push(f)
    this.byId.set(f.id, f)
    return f
  }

  addPlayer(playerId: string, pos: { x: number; y: number } = SPAWN_POINT): Fish {
    const existing = this.playerFish(playerId)
    if (existing) return existing
    const f = this.spawnFish(
      PLAYER_SPECIES,
      pos.x + (this.rng() - 0.5) * 20,
      pos.y,
      PLAYER_START_SIZE,
      1,
    )
    f.vx = f.vy = 0
    f.playerId = playerId
    f.shield = SPAWN_SHIELD
    this.players.set(playerId, { fishId: f.id, score: 0, kills: 0, alive: true })
    return f
  }

  respawnPlayer(playerId: string): Fish {
    this.removePlayer(playerId)
    return this.addPlayer(playerId)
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
    const min = sonarRange(size) + c.spawnMargin
    const max = min + c.spawnBand
    return [min, max, max + c.despawnExtra]
  }

  step(dt: number, inputs: ReadonlyMap<string, PlayerInput> = new Map()): WorldEvent[] {
    const events: WorldEvent[] = []
    this.events = events
    this.time += dt
    for (const f of this.fish) {
      f.px = f.x
      f.py = f.y
    }

    this.rebuildGrid()
    for (const f of this.fish) {
      if (f.playerId !== null) this.updatePlayer(f, inputs.get(f.playerId) ?? ZERO_INPUT, dt)
      else this.updateAI(f, dt)
    }
    for (const f of this.fish) this.integrate(f, dt, events)

    this.rebuildGrid()
    this.resolveEating(events)
    this.removeDead()

    this.populationTimer -= dt
    if (this.populationTimer <= 0) {
      this.populationTimer = 0.25
      this.maintainPopulation()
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
    f.dash = Math.max(0, f.dash - dt)
    f.dashCooldown = Math.max(0, f.dashCooldown - dt)
    f.cooldown = Math.max(0, f.cooldown - dt)
    f.reentry = Math.max(0, f.reentry - dt)
  }

  private updatePlayer(f: Fish, input: PlayerInput, dt: number): void {
    f.shield = Math.max(0, f.shield - dt)
    this.tickTimers(f, dt)
    let ix = input.x
    let iy = input.y
    const len = Math.hypot(ix, iy)
    if (len > 1) {
      ix /= len
      iy /= len
    }
    const moving = len > 0.1
    const airborne = f.y > surfaceTop(f.size)
    const boosting = input.boost && moving && f.stamina > 0 && !airborne && f.poison <= 0
    f.stamina = clamp(f.stamina + (boosting ? -dt / 2.5 : dt / 5), 0, 1)
    if (airborne) {
      // 在空中無法控制，只受重力影響
      f.vy -= airGravity(f.size) * dt
      return
    }
    if (f.stun > 0) {
      // 麻痺：無法控制，慢慢停下來
      const k = Math.min(1, dt * 2)
      f.vx -= f.vx * k
      f.vy -= f.vy * k
      return
    }
    const speed =
      playerSpeed(f.size) * (boosting ? BOOST_MULTIPLIER : 1) * (f.poison > 0 ? POISON_SLOW : 1)
    // 剛落水：順著慣性往下鑽，水的阻力慢慢把魚停下來，之後才恢復控制
    const k = Math.min(1, dt * (f.reentry > 0 ? 1.2 : 4))
    f.vx += (ix * speed - f.vx) * k
    f.vy += (iy * speed - f.vy) * k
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
    if (f.stun > 0) {
      const k = Math.min(1, dt * 2)
      f.vx -= f.vx * k
      f.vy -= f.vy * k
      return
    }
    f.thinkTimer -= dt
    if (f.thinkTimer <= 0) {
      f.thinkTimer += THINK_INTERVAL
      this.think(f, sp)
    }
    let mul = 1
    if (f.poison > 0) mul *= POISON_SLOW
    if (f.puff > 0) mul *= 1 - f.puff * 0.8
    if (f.dash > 0) mul *= DASH_MULTIPLIER
    const k = Math.min(1, dt * (1.5 + 3 / Math.sqrt(f.size)) * (f.dash > 0 ? 3 : 1))
    f.vx += (f.dx * mul - f.vx) * k
    f.vy += (f.dy * mul - f.vy) * k
  }

  /** 電鰻放電：附近比牠大的魚全部麻痺一陣子。 */
  private discharge(f: Fish): void {
    const radius = 6 + f.size * 3
    f.cooldown = 6
    this.events.push({ type: 'shock', x: f.x, y: f.y, radius })
    for (const o of this.grid.query(f.x, f.y, radius, this.queryBuf)) {
      if (o === f || !o.alive || o.size < f.size * 0.8 || o.shield > 0) continue
      if ((o.x - f.x) ** 2 + (o.y - f.y) ** 2 > radius * radius) continue
      o.stun = 1.6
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
    }
  }

  private think(f: Fish, sp: Species): void {
    const sense = Math.min(70, 10 + f.size * 4)
    const near = this.grid.query(f.x, f.y, sense, this.queryBuf)
    const canHunt = sp.hunter && f.restTime <= 0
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
      const osp = SPECIES[o.species]!
      const dangerous = o.size > f.size * 1.15 && (o.playerId !== null || osp.hunter)
      if (dangerous && (puffer || shocker) && f.stun <= 0) {
        // 天敵靠太近：河豚膨脹，電鰻放電
        const close = d < f.size * 2 + o.size
        if (close && puffer) {
          if (f.puffTimer <= 0 && f.puff < 0.1)
            this.events.push({ type: 'puff', x: f.x, y: f.y, size: f.size })
          f.puffTimer = 4
        }
        if (close && shocker && f.cooldown <= 0) this.discharge(f)
      }
      if (dangerous && hasTrait(osp, 'lure') && o.size > f.size * 2.5) {
        // 小魚被深海魚的發光誘餌吸引，不把牠當成危險
        if (d < lureD && d < 10 + o.size * 2.5) {
          lureD = d
          lure = o
        }
        continue
      }
      if (dangerous) {
        if (d < threatD) {
          threatD = d
          threat = o
        }
      } else if (
        canHunt &&
        o.size > f.size * 0.05 &&
        canEat(f, o) &&
        d < preyD &&
        (!ambush || d < strike || f.targetId === o.id)
      ) {
        preyD = d
        prey = o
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

    if (threat && threatD < sense * 0.7) {
      dirX = f.x - threat.x
      dirY = f.y - threat.y
      speed = sp.speed
      f.targetId = -1
    } else if (prey) {
      const lead = Math.min(1, preyD / sp.speed)
      // 用嘴巴（吻端）去對準獵物，不是用身體中心，否則會繞著獵物打轉
      const [hx, hy] = heading(f)
      const tip = snoutReach(sp) * f.size * 0.8
      dirX = prey.x + prey.vx * lead - (f.x + hx * tip)
      dirY = prey.y + prey.vy * lead - (f.y + hy * tip)
      speed = sp.speed * 0.95
      f.targetId = prey.id
      f.chaseTime += THINK_INTERVAL
      // 距離夠近就爆發衝刺；伏擊型的魚一出擊就是全力突襲
      const burst = hasTrait(sp, 'dash') || ambush
      if (burst && f.dashCooldown <= 0 && preyD < strike) {
        f.dash = 0.6
        f.dashCooldown = ambush ? 3 : 4
      }
      // 追太久會累，休息一陣子，讓玩家有機會逃掉
      if (f.chaseTime > 5) {
        f.restTime = 6
        f.chaseTime = 0
        f.targetId = -1
      }
    } else if (lure) {
      // 游向誘餌的光點
      const [hx] = heading(lure)
      const tip = snoutReach(SPECIES[lure.species]!) * lure.size * 1.1
      dirX = lure.x + hx * tip - f.x
      dirY = lure.y + lure.size * 0.3 - f.y
      speed = sp.speed * 0.45
      f.targetId = -1
    } else {
      f.targetId = -1
      f.chaseTime = Math.max(0, f.chaseTime - THINK_INTERVAL)
      if (this.rng() < 0.015) f.wanderDir = -f.wanderDir
      f.wanderPitch = clamp(f.wanderPitch * 0.85 + (this.rng() - 0.5) * 0.2, -0.45, 0.45)
      dirX = f.wanderDir * Math.cos(f.wanderPitch)
      dirY = Math.sin(f.wanderPitch)
      if (n > 0) {
        const al = Math.hypot(ax, ay) || 1
        const co = Math.hypot(cx, cy) || 1
        dirX = dirX * 0.4 + ax / al + (cx / co) * 0.5 + sx * 1.5
        dirY = dirY * 0.4 + ay / al + (cy / co) * 0.5 + sy * 1.5
      }
      speed = sp.speed * (sp.school ? 0.5 : 0.4)
      // 伏擊型的魚平常幾乎不動，靜靜等獵物上門
      if (ambush) speed = sp.speed * 0.06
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
      if (caveFish && !hasRoof(column(f.x + f.wanderDir * 25))) f.wanderDir = -f.wanderDir
    } else if (f.targetId < 0) {
      // 追獵物時不管偏好的深度
      if (f.y > -sp.minDepth - 2) dirY -= 0.8
      else if (f.y < -sp.maxDepth) dirY += 0.8
    }
    if (f.y < lo + 2 + f.size) dirY += 1.5
    if (f.y > hi - 1 - f.size * 0.4) dirY -= 1.5
    if (f.blocked) {
      // 撞到岩壁或洞口太窄：掉頭
      f.wanderDir = f.vx > 0 ? -1 : 1
      dirX = f.wanderDir
      f.blocked = false
    }

    len = Math.hypot(dirX, dirY) || 1
    f.dx = (dirX / len) * speed
    f.dy = (dirY / len) * speed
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

  private integrate(f: Fish, dt: number, events: WorldEvent[]): void {
    const nx = f.x + f.vx * dt
    if (this.fits(f.size, nx, f.y)) {
      f.x = nx
    } else {
      // 前方的洞太窄或撞上岩壁：水平方向停住
      f.vx = 0
      f.blocked = true
    }
    f.y += f.vy * dt
    const where = this.fits(f.size, f.x, f.y)
    if (!where) {
      // 原地也放不下（洞頂往下壓）：寧可貼著地板
      span[1] = span[0]
    } else if (where === 1 && f.playerId !== null) {
      // 玩家的魚可以衝出水面：往上夠快就不擋，落回水面時也發出水花
      const top = span[1]
      const wasAir = f.py > top
      if (f.y > top && (wasAir || f.vy >= playerSpeed(f.size) * BREACH_FACTOR)) {
        if (!wasAir) events.push({ type: 'splash', x: f.x, size: f.size, speed: f.vy })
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

  private resolveEating(events: WorldEvent[]): void {
    for (const e of this.fish) {
      if (!e.alive) continue
      const isPlayer = e.playerId !== null
      if (!isPlayer && e.targetId < 0) continue
      // 嘴巴在吻端；只有嘴巴真的碰到獵物的身體才算吃到
      const [hx, hy] = heading(e)
      const esp = SPECIES[e.species]!
      const tip = snoutReach(esp) * e.size
      const mouth = mouthRadius(esp) * e.size
      const mx = e.x + hx * (tip - mouth * 0.5)
      const my = e.y + hy * (tip - mouth * 0.5)
      const near = this.grid.query(mx, my, mouth + e.size * 0.5, this.queryBuf)
      for (const o of near) {
        if (!wouldEat(e, o)) continue
        if (!touchesBody(o, mx, my, mouth)) continue
        if (o.puff >= PUFF_GUARD) {
          // 咬到膨脹的河豚：被刺傷、彈開
          this.prick(e, o, events)
          break
        }
        this.eat(e, o, events)
        if (!isPlayer) break
      }
    }
  }

  /** e 咬到膨脹的河豚 o：被刺傷、往後彈開；玩家的魚會縮小一點。 */
  private prick(e: Fish, o: Fish, events: WorldEvent[]): void {
    if (e.hurtTimer > 0 || e.shield > 0) return
    e.hurtTimer = 1.2
    e.stun = e.playerId !== null ? 0.35 : 0.8
    const dx = e.x - o.x
    const dy = e.y - o.y
    const d = Math.hypot(dx, dy) || 1
    const push = 10 + o.size * 4
    e.vx = (dx / d) * push
    e.vy = (dy / d) * push
    e.targetId = -1
    if (e.playerId !== null) e.size = Math.max(0.6, e.size * 0.88)
    else e.restTime = 4
    o.puffTimer = Math.max(o.puffTimer, 2)
    events.push({
      type: 'hurt',
      fishId: e.id,
      playerId: e.playerId,
      kind: 'spike',
      sourceSpecies: o.species,
      x: e.x,
      y: e.y,
    })
  }

  private eat(e: Fish, o: Fish, events: WorldEvent[]): void {
    o.alive = false
    // 有毒的魚：沒有比牠大上三倍就吃下去會中毒
    if (hasTrait(SPECIES[o.species]!, 'venom') && e.size < o.size * 3) {
      e.poison = 5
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
      e.size = growSize(e.size, o.size)
    } else {
      e.targetId = -1
      e.restTime = 2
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
        const des = this.populationRadii(a.size)[2]
        if ((f.x - a.x) ** 2 + (f.y - a.y) ** 2 <= des * des) {
          keep = true
          break
        }
      }
      if (!keep) f.alive = false
    }
    this.removeDead()

    const { targetPopulation } = this.config
    for (const a of anchors) {
      const pop = this.populationRadii(a.size)[1]
      let count = 0
      for (const f of this.fish) {
        if (f.playerId !== null) continue
        if ((f.x - a.x) ** 2 + (f.y - a.y) ** 2 < pop * pop) count++
      }
      const deficit = targetPopulation - count
      if (deficit <= 0) continue
      // 開局直接在身邊補滿；之後只在畫面與雷達範圍外補，游得快時一次補多一點
      const first = !this.filled.has(a.playerId!)
      if (first) this.filled.add(a.playerId!)
      let budget = first ? deficit : Math.min(deficit, 30)
      for (let attempt = 0; budget > 0 && attempt < 100; attempt++) {
        budget -= this.spawnAround(a, first, anchors)
      }
    }
  }

  /** (x, y) 是不是在任何一位玩家的雷達範圍裡。 */
  private nearAnyPlayer(x: number, y: number, anchors: readonly Fish[]): boolean {
    for (const a of anchors) {
      const r = sonarRange(a.size) + 2
      if ((x - a.x) ** 2 + (y - a.y) ** 2 < r * r) return true
    }
    return false
  }

  /**
   * 在玩家左右兩側的生成帶裡放一群魚，偏向玩家游動的前方，讓前方的魚提早準備好。
   * anywhere（開局）時才會放在玩家身邊。
   */
  private spawnAround(anchor: Fish, anywhere: boolean, anchors: readonly Fish[]): number {
    const [spawnMin, pop] = this.populationRadii(anchor.size)
    const minR = anywhere ? 8 + anchor.size * 2 : spawnMin
    const ahead = Math.abs(anchor.vx) > 1 ? Math.sign(anchor.vx) : 0
    const side = ahead !== 0 && this.rng() < 0.75 ? ahead : this.rng() < 0.5 ? -1 : 1
    const x = anchor.x + side * (minR + this.rng() * (pop - minR))
    const wantY = anchor.y + (this.rng() * 2 - 1) * pop * 0.5
    const [lo, hi] = waterSpan(x, wantY, span)
    if (hi - lo < 3) return 0
    const cave = hi < 0
    const y = clamp(wantY, lo + 1.5, hi - 1.5)
    const species = this.pickSpecies(-y, anchor.size, cave ? hi - lo : 0)
    if (species < 0) return 0
    const sp = SPECIES[species]!
    const group = sp.school ? 4 + Math.floor(this.rng() * 9) : 1
    const dir = this.rng() < 0.5 ? -1 : 1
    const spread = Math.min(1 + sp.size * 2, cave ? (hi - lo) * 0.4 : Infinity)
    let n = 0
    for (let i = 0; i < group; i++) {
      const fx = x + (this.rng() - 0.5) * spread * 2
      const fy = y + (this.rng() - 0.5) * spread
      const size = sp.size * (0.8 + this.rng() * 0.4)
      // 散開後落在岩層另一側、擠不下，或跑進玩家的雷達範圍就不要
      if (this.fits(size, fx, fy) !== (cave ? 2 : 1)) continue
      const sy = clamp(fy, span[0], span[1])
      if (!anywhere && this.nearAnyPlayer(fx, sy, anchors)) continue
      this.spawnFish(species, fx, sy, size, dir)
      n++
    }
    return n
  }

  /**
   * 依深度挑魚種，並偏向挑玩家吃得下或差不多大的，讓每個階段都有食物。
   * caveHeight > 0 表示在洞窟裡：洞穴魚只在這裡出現，其他魚要擠得進去才行。
   */
  private pickSpecies(depth: number, playerSize: number, caveHeight = 0): number {
    let total = 0
    const weights: number[] = []
    for (const sp of SPECIES) {
      let w = 0
      const habitatOk =
        caveHeight > 0
          ? sp.size * 1.3 < caveHeight && (sp.habitat === 'cave' || depth <= sp.maxDepth)
          : sp.habitat !== 'cave' && depth >= sp.minDepth && depth <= sp.maxDepth
      if (sp.spawnWeight > 0 && habitatOk) {
        const rel = sp.size / playerSize
        w = sp.spawnWeight * (rel < 0.08 ? 0.4 : rel < 0.9 ? 1.6 : rel < 3 ? 1 : 0.6)
        // 洞窟裡以洞穴魚為主
        if (caveHeight > 0) w *= sp.habitat === 'cave' ? 4 : 0.35
      }
      weights.push(w)
      total += w
    }
    if (total <= 0) return -1
    let pick = this.rng() * total
    for (let i = 0; i < weights.length; i++) {
      pick -= weights[i]!
      if (pick <= 0) return i
    }
    return weights.length - 1
  }
}
