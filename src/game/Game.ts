import { Sfx, type MoodName } from './audio'
import type { ItemKind } from './sim/items'
import { Controls } from './input/controls'
import { GameRenderer } from './render/renderer'
import { clamp } from './sim/math'
import { PLAYER_SPECIES, realLength, SPECIES } from './sim/species'
import { clockText } from './sim/daylight'
import { growthCapAt, threatOf } from './sim/threat'
import {
  BIOME_NAMES,
  biomeHere,
  floorY,
  getMapSeed,
  inCave,
  setMapSeed,
  zoneIndexAt,
  type Biome,
} from './sim/terrain'
import {
  PLAYER_START_SIZE,
  heading,
  senseRange,
  sonarRange,
  SPAWN_SHIELD,
  World,
  type Fish,
  type PlayerInput,
} from './sim/world'

/** 撿到道具時的提示。 */
const ITEM_NOTICE: Readonly<Record<ItemKind, string>> = {
  nutrient: '吃到營養團：體力回滿',
  bubbles: '順著氣泡串加速！',
  shell: '背上空貝殼：可以擋下一次被咬',
  glowalgae: '沾上發光藻：身邊亮起來了',
}
/** 道具在雷達上的顏色。 */
const ITEM_SONAR: Readonly<Record<ItemKind, string>> = {
  nutrient: '#d8ff6a',
  bubbles: '#bff4ff',
  shell: '#ffd9a8',
  glowalgae: '#5effd0',
}

/** 第一次抵達一個生態域的獎勵分數。 */
const FIRST_VISIT_SCORE = 100

/** 掠食者的頭和你的方向夾角在這個餘弦值以上，才算正看著你（約 70 度以內）。 */
const WATCH_COS = 0.35

export interface HudState {
  size: number
  score: number
  kills: number
  depth: number
  zone: number
  /** 在洞窟裡。 */
  cave: boolean
  /** 目前所在的生態域名稱。 */
  biome: string
  /** 時刻「06:30」與是不是夜裡。 */
  clock: string
  night: boolean
  stamina: number
  /** 體力用光了，還不能衝刺。 */
  tired: boolean
  /** 血量 0..1。 */
  hp: number
  /** 有吃得下你的大魚正在注視你（你在牠看得到的範圍內，牠正面朝著你）。 */
  threat: boolean
  /** 牠已經盯上你、正在追。 */
  chased: boolean
  /** 掠食者在畫面外時，畫面邊緣的警示箭頭（0..1 的畫面位置與指向角度）；在畫面內就是 null。 */
  threatArrow: { x: number; y: number; angle: number } | null
  shield: boolean
  /** 道具效果：氣泡串加速剩幾秒、背著空貝殼、發光藻剩幾秒。 */
  haste: number
  guard: boolean
  glow: number
  /** 中毒中（變慢、不能衝刺）。 */
  poison: boolean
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
  onEat?(species: number): void
  /** 畫面上方的警告提示（被刺傷、中毒、麻痺）。 */
  onNotice?(text: string): void
  /** 探索的提示（例如這一帶的魚太小了，該往外游）。 */
  onTip?(text: string): void
  /** 每隔幾秒存一次進度（死掉時傳 null，清掉存檔）。 */
  onSave?(save: RunSave | null): void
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
  mapSeed?: number
}

/** 新的一局用的地圖種子。 */
function randomMapSeed(): number {
  return 1 + Math.floor(Math.random() * 1_000_000)
}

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
} as const

const LOCAL_ID = 'local'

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
}
const DEEP_BIOMES: ReadonlySet<Biome> = new Set(['plain', 'vents', 'seep', 'whalefall', 'hadal'])

function moodFor(biome: Biome, depth: number): MoodName {
  if (DEEP_BIOMES.has(biome) && depth < 600) return 'twilight'
  return BIOME_MOOD[biome]
}

/** 雷達上各種生物的顏色：只分兩種，紅色是吃得下你的，其他都是白色。 */
/** 雷達上吃得下你的是紅點，其他都是白點。 */
const SONAR_WHITE = 'rgba(255, 255, 255, 0.92)'
const SONAR_RED = '#ff4a4a'
const STEP = 1 / 60

export class Game {
  world = new World(Math.floor(Math.random() * 2 ** 31))
  readonly renderer: GameRenderer
  readonly controls: Controls
  readonly sfx = new Sfx()

  private active = false
  private raf = 0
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
  private wasBoost = false
  private birdTimer = 0
  private lastSize = 1
  private fps = 60
  private hudTimer = 0
  private sonar: HTMLCanvasElement | null = null
  private lastFish: Fish | undefined
  private readonly inputs = new Map<string, PlayerInput>()
  private saveTimer = SAVE_EVERY

  constructor(
    canvas: HTMLCanvasElement,
    private readonly hooks: GameHooks,
    lowPower = false,
    /** 首頁背後的海用哪張地圖：有存檔就用存檔的，繼續時才不用換。 */
    mapSeed = randomMapSeed(),
  ) {
    setMapSeed(mapSeed)
    this.renderer = new GameRenderer(canvas, lowPower)
    this.controls = new Controls(canvas)
    this.world.addPlayer(LOCAL_ID)
    this.world.step(STEP)
    this.raf = requestAnimationFrame(this.frame)
  }

  /** 從選單進入遊戲。 */
  begin(): void {
    void this.sfx.resume().then(() => this.sfx.open())
    // 重新開始：換一片新的海（新的地形、新的一群生物），放一條小魚
    this.freshSea(randomMapSeed())
    const f = this.world.playerFish(LOCAL_ID)!
    f.shield = SPAWN_SHIELD
    this.active = true
    this.controls.enabled = true
  }

  respawn(): void {
    void this.sfx.resume().then(() => this.sfx.open())
    // 死掉後再來一局也是一片新的海
    this.freshSea(randomMapSeed())
    this.active = true
    this.controls.enabled = true
  }

  /** 從存檔繼續：回到存檔時的位置、體型、血量、分數和時刻。 */
  resume(save: RunSave): void {
    void this.sfx.resume().then(() => this.sfx.open())
    // 回到存檔那一局的海
    if ((save.mapSeed ?? 0) !== getMapSeed()) this.freshSea(save.mapSeed ?? 0)
    this.resetJourney()
    this.world.time = save.time
    const f = this.world.respawnPlayer(LOCAL_ID)
    f.x = f.px = save.x
    f.y = f.py = save.y
    f.size = save.size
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
      mapSeed: getMapSeed(),
    }
  }

  /** 換一片新的海：照種子產生地形，海裡的生物全部重新生成，畫面上的地形也重建。 */
  private freshSea(seed: number): void {
    setMapSeed(seed)
    this.world = new World(Math.floor(Math.random() * 2 ** 31))
    this.world.addPlayer(LOCAL_ID)
    this.world.step(STEP)
    this.renderer.resetWorld()
    this.lastFish = undefined
    this.wasThreat = false
    this.resetJourney()
  }

  /** 新的一局（或從存檔繼續）：重新偵測所在的生態域和日夜。 */
  private resetJourney(): void {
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

  setSonarCanvas(el: HTMLCanvasElement | null): void {
    this.sonar = el
  }

  resize(width: number, height: number): void {
    this.renderer.resize(width, height)
  }

  private readonly frame = (now: number): void => {
    this.raf = requestAnimationFrame(this.frame)
    const dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : STEP
    this.last = now
    if (dt > 0) this.fps += (1 / dt - this.fps) * 0.05

    const me = this.world.playerFish(LOCAL_ID)
    this.inputs.set(LOCAL_ID, this.buildInput(me))

    this.acc += dt
    let steps = 0
    while (this.acc >= STEP && steps < 5) {
      this.acc -= STEP
      steps++
      if (!this.active && me) me.shield = SPAWN_SHIELD
      for (const ev of this.world.step(STEP, this.inputs)) {
        if (ev.type === 'eat' && ev.playerId === LOCAL_ID) {
          if (!this.unlocked.has(ev.preySpecies)) {
            this.unlocked.add(ev.preySpecies)
            this.hooks.onDiscover?.(ev.preySpecies)
            this.sfx.unlock()
          }
          this.hooks.onEat?.(ev.preySpecies)
          const f = this.world.playerFish(LOCAL_ID)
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
            this.hooks.onNotice?.(HURT_TEXT[ev.kind](SPECIES[ev.sourceSpecies]?.name ?? '牠'))
            if (ev.kind === 'venom') this.sfx.poison()
            else if (ev.kind === 'spike' || ev.kind === 'bump') this.sfx.hurt()
            else if (ev.kind === 'slime') this.sfx.slime()
            else if (ev.kind === 'punch') this.sfx.punch()
          }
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
    this.renderer.render(this.world, focus, dt, this.acc / STEP, !this.active)

    if (focus) this.updateAudio(focus, dt)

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
   * 附近有更深的海就叫玩家往下，否則往離出生點更遠的地方。
   */
  private exploreTip(me: Fish, dt: number): void {
    this.exploreTipIn -= dt
    if (this.exploreTipIn > 0 || inCave(me.x, me.y)) return
    const depth = Math.max(0, -me.y)
    if (me.size < growthCapAt(me.x, depth)) return
    this.exploreTipIn = 60
    const deeper = -floorY(me.x) > depth + 60
    this.hooks.onTip?.(
      deeper
        ? '這片海的食物已經不夠你長大了，往更深的海裡去，那裡的獵物更大'
        : '這片海的食物已經不夠你長大了，往離出生點更遠的海域游，那裡的獵物更大',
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

    // 稀有的大傢伙吃不下，游近看清楚（在畫面裡）就收錄
    for (const f of this.world.fish) {
      if (!f.rare || this.unlocked.has(f.species)) continue
      const p = this.renderer.worldToNdc(f.x, f.y)
      if (Math.abs(p.x) < 0.9 && Math.abs(p.y) < 0.9) {
        this.unlocked.add(f.species)
        this.hooks.onDiscover?.(f.species, true)
        this.sfx.unlock()
      }
    }
  }

  /** 依所在位置換背景音樂的氣氛；被盯上、開始衝刺、附近有海鳥時播提示音。 */
  private updateAudio(me: Fish, dt: number): void {
    this.sfx.music.setMood(moodFor(biomeHere(me.x, me.y), -me.y))
    if (!this.active) {
      this.lastSize = me.size
      return
    }
    this.exploreTip(me, dt)
    this.journey(me, dt)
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
    const dir = this.controls.direction
    if (dir) return { x: dir.x, y: dir.y, boost }
    // 滑鼠：朝游標游，越遠越快
    const mouse = this.controls.mouse
    const target = mouse && me ? this.renderer.screenToWorld(mouse.x, mouse.y) : null
    if (!target || !me) return { x: 0, y: 0, boost: false }
    const dx = target.x - me.x
    const dy = target.y - me.y
    const d = Math.hypot(dx, dy)
    if (d < me.size * 0.3) return { x: 0, y: 0, boost: false }
    const k = Math.min(1, d / (me.size * 2.5 + 1.5)) / d
    return { x: dx * k, y: dy * k, boost }
  }

  private handleDeath(killerSpecies: number): void {
    const ps = this.world.players.get(LOCAL_ID)
    this.active = false
    this.controls.enabled = false
    this.sfx.death()
    // 死了就沒有可以繼續的進度
    this.hooks.onSave?.(null)
    this.hooks.onDeath({
      killer: SPECIES[killerSpecies]?.name ?? '未知生物',
      score: ps?.score ?? 0,
      kills: ps?.kills ?? 0,
      size: realLength(this.lastFish?.size ?? PLAYER_START_SIZE),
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
    this.hooks.onHud({
      size: realLength(me.size),
      score: ps?.score ?? 0,
      kills: ps?.kills ?? 0,
      depth,
      zone: zoneIndexAt(depth),
      cave: inCave(me.x, me.y),
      biome: me.y > 0 ? '海面上' : BIOME_NAMES[biomeHere(me.x, me.y)],
      clock: clockText(this.world.phase),
      night: this.world.light < 0.5,
      stamina: me.stamina,
      tired: me.tired,
      hp: me.hp,
      threat: danger !== null,
      chased: danger?.chasing ?? false,
      threatArrow,
      shield: me.shield > 0,
      haste: Math.ceil(me.haste),
      guard: me.guard,
      glow: Math.ceil(me.glowTime),
      poison: me.poison > 0,
      stun: me.stun > 0,
      fps: Math.round(this.fps),
    })
  }

  /**
   * 最需要注意的大魚：已經盯上你、正在追的優先；否則是正在注視你的——
   * 吃得下你、醒著沒在休息、你在牠看得到的範圍內，而且牠的頭正朝著你。
   * 只是經過、背對你或還沒看到你的掠食者不示警。同樣情況下挑最近的。
   */
  private danger(me: Fish): { fish: Fish; chasing: boolean } | null {
    let best: Fish | null = null
    let bestD = Infinity
    let chasing = false
    for (const f of this.world.fish) {
      if (f === me || !f.alive) continue
      const sp = SPECIES[f.species]!
      const dx = me.x - f.x
      const dy = me.y - f.y
      const d = Math.hypot(dx, dy)
      const hunting = f.targetId === me.id
      if (!hunting) {
        if (chasing || f.restTime > 0 || !this.world.awake(sp)) continue
        if (threatOf(f, me) !== 'eats-you' || d > senseRange(sp, f.size)) continue
        const [hx, hy] = heading(f)
        if ((hx * dx + hy * dy) / Math.max(d, 1e-6) < WATCH_COS) continue
      }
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
    // 紅色是吃得下你的，其他都是白色；點的大小照體型（看得出比你大多少）。
    // 每隻魚只判斷一次，同色的點合成一條路徑一次畫完，危險的（紅）畫在最上層
    const white = new Path2D()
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
      const path = threatOf(f, me) === 'eats-you' ? red : white
      path.moveTo(x + rad, y)
      path.arc(x, y, rad, 0, Math.PI * 2)
    }
    ctx.fillStyle = SONAR_WHITE
    ctx.fill(white)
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
    ctx.restore()
    ctx.strokeStyle = 'rgba(190, 235, 255, 0.28)'
    ctx.beginPath()
    ctx.arc(r, r, r - 0.75, 0, Math.PI * 2)
    ctx.stroke()
  }

  dispose(): void {
    cancelAnimationFrame(this.raf)
    this.sfx.music.dispose()
    this.controls.dispose()
    this.renderer.dispose()
  }
}
