import { defineStore } from 'pinia'
import { computed, reactive, ref } from 'vue'
import type { DeathInfo, HudState, Loadout, RunSave } from '@/game/Game'
import { PLAYER_SPECIES, SPECIES } from '@/game/sim/species'
import { biomeProgress, DEX_BIOME_NAMES, DEX_BIOMES } from '@/game/biomeInfo'
import type { Biome, WreckKind } from '@/game/sim/terrain'
import { VITAL_MAX, VITAL_STEP, type VitalKind } from '@/game/sim/vitals'
import { VITAL_INFO } from '@/game/vitalInfo'
import type { ItemKind } from '@/game/sim/items'
import { ACHIEVEMENTS, achieved, type Progress } from '@/game/achievements'
import type { RelicSite } from '@/game/sim/relics'
import type { PhenomenonKind } from '@/game/sim/phenomena'
import type { PerkId } from '@/game/sim/perks'
import { FORMS, formOf, type FormId } from '@/game/sim/forms'
import { ORIGINS, type OriginId } from '@/game/sim/origins'
import { chapterOf, fragmentId, LORE_TOTAL } from '@/game/lore'
import {
  formUnlocked,
  originUnlocked,
  RESEARCH_LEVELS,
  researchLevel,
  type UnlockContext,
} from '@/game/meta'
import {
  defaultLayout,
  readLayout,
  type HudLayout,
  type HudPart,
  type PartLayout,
} from '@/game/hudLayout'
import {
  PEARL_REWARD,
  SUPPLY_BY_ID,
  UPGRADE_BY_ID,
  nextCost,
  type SupplyId,
  type UpgradeId,
  type UpgradeLevels,
} from '@/game/shop'

const BEST_KEY = 'fish-eat-fish:best'
const DEX_KEY = 'fish-eat-fish:dex'
const SETTINGS_KEY = 'fish-eat-fish:settings'
const RUN_KEY = 'fish-eat-fish:run'
const RECORD_KEY = 'fish-eat-fish:record'
const LOADOUT_KEY = 'fish-eat-fish:loadout'

/** 跨局累積的紀錄：道具、最大體長、最深深度、完成的成就。 */
interface Record_ {
  items: Partial<Record<ItemKind, number>>
  guards: number
  maxLength: number
  maxDepth: number
  /** 完成的成就與完成的時間。 */
  done: Record<string, number>
  /** 讀過的遠古記憶（段落 id）。 */
  lore: string[]
  /** 各種自然奇景看過幾次。 */
  wonders: Partial<Record<PhenomenonKind, number>>
  /** 遇過的傳說生物（物種 key）。 */
  legends: string[]
  /** 已經宣告過解鎖的形態（新解鎖時跳提示）。 */
  forms: string[]
  /** 珍珠：商店的貨幣。 */
  pearls: number
  /** 撿過幾個永久道具（每個讓血量或體力的上限多 10）。 */
  vitality: Record<VitalKind, number>
  /** 打開過的沉船寶箱數量、開過寶箱的沉船種類。 */
  chests: number
  chestKinds: WreckKind[]
  /** 買過的永久升級與等級。 */
  upgrades: UpgradeLevels
  /** 買好、下一次出發時帶著的補給。 */
  supplies: SupplyId[]
}

function readRecord(): Record_ {
  const empty: Record_ = {
    items: {},
    guards: 0,
    maxLength: 0,
    maxDepth: 0,
    done: {},
    lore: [],
    wonders: {},
    legends: [],
    forms: [],
    pearls: 0,
    vitality: { heart: 0, current: 0 },
    chests: 0,
    chestKinds: [],
    upgrades: {},
    supplies: [],
  }
  try {
    const raw = JSON.parse(localStorage.getItem(RECORD_KEY) ?? 'null') as Partial<Record_> | null
    return { ...empty, ...raw }
  } catch {
    return empty
  }
}

/** 設定：背景音樂與音效各自的開關、遊戲介面的版面。 */
interface Settings {
  music: boolean
  sfx: boolean
  layout: HudLayout
}

function readSettings(): Settings {
  try {
    const raw = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? 'null') as Partial<Settings> | null
    return { music: raw?.music ?? true, sfx: raw?.sfx ?? true, layout: readLayout(raw?.layout) }
  } catch {
    return { music: true, sfx: true, layout: defaultLayout() }
  }
}

/** 圖鑑紀錄：收集到（吃過）的魚種與各魚種吃掉的數量（依魚種 key 存，魚種順序改了也不會亂掉）。 */
interface DexRecord {
  seen: string[]
  eaten: Record<string, number>
  /** 沒吃到、但游近看到就收錄的魚種（稀有生物事件裡那些吃不下的大傢伙）。 */
  sighted: string[]
  /** 到過的生態域（第一次抵達才有獎勵）。 */
  visited: string[]
}

function readDex(): DexRecord {
  try {
    const raw = JSON.parse(localStorage.getItem(DEX_KEY) ?? 'null') as Partial<DexRecord> | null
    const eaten = raw?.eaten ?? {}
    const sighted = raw?.sighted ?? []
    // 圖鑑是吃到（或稀有生物目擊到）才算收集：舊紀錄裡只看過、沒吃過的魚種不算
    const seen = (raw?.seen ?? []).filter((k) => (eaten[k] ?? 0) > 0 || sighted.includes(k))
    for (const k of Object.keys(eaten)) if (!seen.includes(k)) seen.push(k)
    return { seen, eaten, sighted, visited: raw?.visited ?? [] }
  } catch {
    return { seen: [], eaten: {}, sighted: [], visited: [] }
  }
}

/** 上一局還沒結束的進度。 */
function readRun(): RunSave | null {
  try {
    const raw = JSON.parse(localStorage.getItem(RUN_KEY) ?? 'null') as Partial<RunSave> | null
    if (!raw) return null
    const nums = [raw.x, raw.y, raw.size, raw.hp, raw.score, raw.kills, raw.time]
    if (!nums.every((n) => typeof n === 'number' && Number.isFinite(n))) return null
    return raw as RunSave
  } catch {
    return null
  }
}

function readLoadout(): Loadout {
  try {
    const raw = JSON.parse(localStorage.getItem(LOADOUT_KEY) ?? 'null') as Partial<Loadout> | null
    return { form: raw?.form ?? 'classic', origin: raw?.origin ?? 'reef' }
  } catch {
    return { form: 'classic', origin: 'reef' }
  }
}

function readBest(): number {
  try {
    return Number(localStorage.getItem(BEST_KEY) ?? 0) || 0
  } catch {
    return 0
  }
}

export const useGameStore = defineStore('game', () => {
  const phase = ref<'menu' | 'playing' | 'dead'>('menu')
  const hud = reactive<HudState>({
    skill: '',
    skillCd: 0,
    mastery: false,
    size: 0.3,
    growthRate: 1,
    recentGain: 0,
    score: 0,
    kills: 0,
    depth: 0,
    zone: 0,
    cave: false,
    wreck: false,
    biome: '',
    temp: 28,
    weather: 'clear',
    weatherName: '晴天',
    clock: '',
    hp: 1,
    hpMax: 100,
    staminaMax: 100,
    oxygen: 1,
    night: false,
    stamina: 1,
    tired: false,
    threat: false,
    chased: false,
    threatArrow: null,
    shield: false,
    haste: 0,
    vigor: 0,
    guard: 0,
    glow: 0,
    poison: false,
    poisonLeft: 0,
    poisonTime: 0,
    stun: false,
    fps: 60,
  })
  const death = ref<DeathInfo | null>(null)
  const best = ref(readBest())
  const newBest = ref(false)
  const dex = reactive<DexRecord>(readDex())
  const settings = reactive<Settings>(readSettings())
  const record = reactive<Record_>(readRecord())
  const unlockCtx = computed<UnlockContext>(() => ({
    eaten: dex.eaten,
    visited: dex.visited,
    maxLength: record.maxLength,
    maxDepth: record.maxDepth,
    lore: record.lore.length,
    species: dex.seen.length,
  }))
  const unlockedForms = computed<FormId[]>(() =>
    FORMS.filter((f) => formUnlocked(f.id, unlockCtx.value)).map((f) => f.id),
  )
  const unlockedOrigins = computed<OriginId[]>(() =>
    ORIGINS.filter((o) => originUnlocked(o.id, unlockCtx.value)).map((o) => o.id),
  )
  const loreComplete = computed(() => record.lore.length >= LORE_TOTAL)
  /** 研究員等級：圖鑑收集的種數換來的局外能力。 */
  const research = computed(() => researchLevel(dex.seen.length))
  /** 圖鑑集滿的生態域（專精：在裡面游速、長大、道具都有加成）。 */
  const masteredBiomes = computed<Biome[]>(() =>
    DEX_BIOMES.filter((b): b is Biome => {
      if (b === 'any') return false
      const [got, total] = biomeProgress(b, dex.seen)
      return total > 0 && got === total
    }),
  )
  /** 出發前選好的形態與出生地（選到還沒解鎖的就退回預設）。 */
  const loadoutRaw = reactive<Loadout>(readLoadout())
  const loadout = computed<Loadout>(() => ({
    form: unlockedForms.value.includes(loadoutRaw.form) ? loadoutRaw.form : 'classic',
    origin: unlockedOrigins.value.includes(loadoutRaw.origin) ? loadoutRaw.origin : 'reef',
  }))
  function setLoadout(next: Partial<Loadout>): void {
    Object.assign(loadoutRaw, next)
    try {
      localStorage.setItem(LOADOUT_KEY, JSON.stringify(loadoutRaw))
    } catch {
      // 無痕模式等情況存不了，忽略
    }
  }
  const progress = computed<Progress>(() => ({
    species: dex.seen.length,
    sighted: dex.sighted.length,
    eaten: Object.values(dex.eaten).reduce((a, b) => a + b, 0),
    visited: dex.visited,
    items: record.items,
    guards: record.guards,
    maxLength: record.maxLength,
    maxDepth: record.maxDepth,
    best: best.value,
    lore: record.lore.length,
    wonders: Object.keys(record.wonders).length,
    legends: record.legends.length,
    forms: unlockedForms.value.length,
    chests: record.chests,
    chestKinds: record.chestKinds.length,
  }))
  /** 可以繼續的進度。 */
  const run = ref<RunSave | null>(readRun())

  function saveRun(save: RunSave | null): void {
    run.value = save
    // 順便把最大體長、最深深度的紀錄存起來
    saveRecord()
    try {
      if (save) localStorage.setItem(RUN_KEY, JSON.stringify(save))
      else localStorage.removeItem(RUN_KEY)
    } catch {
      // 無痕模式等情況存不了，忽略
    }
  }

  function saveSettings(): void {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings))
    } catch {
      // 無痕模式等情況存不了，忽略
    }
  }

  function toggleMusic(): void {
    settings.music = !settings.music
    saveSettings()
  }

  function toggleSfx(): void {
    settings.sfx = !settings.sfx
    saveSettings()
  }

  /** 正在拖曳、縮放介面元件（遊戲暫停）。 */
  const editingLayout = ref(false)

  function setLayout(patch: Partial<Pick<HudLayout, 'scale' | 'opacity'>>): void {
    Object.assign(settings.layout, patch)
    saveSettings()
  }

  function setPart(id: HudPart, patch: Partial<PartLayout>): void {
    const cur = settings.layout.parts[id] ?? { x: 0, y: 0, scale: 1 }
    settings.layout.parts[id] = { ...cur, ...patch }
    saveSettings()
  }

  function resetLayout(): void {
    Object.assign(settings.layout, defaultLayout())
    saveSettings()
  }
  /** 遊戲中剛發現的魚種，HUD 用來跳出提示；id 每次遞增，同一種魚也能重新觸發。 */
  const discovery = ref<{ species: number; id: number } | null>(null)
  let discoveryId = 0
  /** 遊戲中的警告提示（被刺傷、中毒等）。 */
  const notice = ref<{ text: string; id: number; hurt: boolean } | null>(null)
  let noticeId = 0

  /** hurt：真的受傷了（被咬、被刺、被電），畫面邊緣才閃一下紅光；撿道具之類的不閃。 */
  function warn(text: string, hurt = false): void {
    notice.value = { text, id: ++noticeId, hurt }
  }

  /** 探索的提示（不是警告，不閃紅光）。 */
  const tip = ref<{ text: string; id: number } | null>(null)
  let tipId = 0
  function showTip(text: string): void {
    tip.value = { text, id: ++tipId }
  }

  function saveDex(): void {
    try {
      localStorage.setItem(DEX_KEY, JSON.stringify(dex))
    } catch {
      // 無痕模式等情況存不了，忽略
    }
  }

  /** 剛集滿某個生態域的圖鑑、剛抵達新生態域這類成就，HUD 跳出金色提示。 */
  const achievement = ref<{ text: string; id: number } | null>(null)
  let achievementId = 0
  /** 進入生態域時畫面上方的名牌；first 是這輩子第一次到。 */
  const biomeBanner = ref<{ biome: Biome; first: boolean; id: number } | null>(null)
  let bannerId = 0

  function saveRecord(): void {
    try {
      localStorage.setItem(RECORD_KEY, JSON.stringify(record))
    } catch {
      // 無痕模式等情況存不了，忽略
    }
  }

  /** 這一局拿到的珍珠（死掉時顯示）。 */
  const runPearls = ref(0)
  function earn(n: number): void {
    if (n <= 0) return
    record.pearls += n
    runPearls.value += n
    saveRecord()
  }

  /** 買一份出發補給（每種最多備一份），買得起就回傳 true。 */
  function buySupply(id: SupplyId): boolean {
    const item = SUPPLY_BY_ID.get(id)
    if (!item || record.supplies.includes(id) || record.pearls < item.cost) return false
    record.pearls -= item.cost
    record.supplies.push(id)
    saveRecord()
    return true
  }

  /** 永久升級升一級，買得起就回傳 true。 */
  function buyUpgrade(id: UpgradeId): boolean {
    const u = UPGRADE_BY_ID.get(id)
    const level = record.upgrades[id] ?? 0
    const cost = u ? nextCost(u, level) : null
    if (cost === null || record.pearls < cost) return false
    record.pearls -= cost
    record.upgrades[id] = level + 1
    saveRecord()
    return true
  }

  /** 出發：把備好的補給全部帶走。 */
  function takeSupplies(): SupplyId[] {
    const out = [...record.supplies]
    if (out.length === 0) return out
    record.supplies = []
    saveRecord()
    return out
  }

  /**
   * 看看有沒有新完成的成就，有的話記下來並跳出提示。silent 時只記下不提示
   * （第一次開啟成就系統時，以前就達成的不必一個一個跳出來）。
   */
  function checkAchievements(silent = false): void {
    const p = progress.value
    let changed = false
    for (const a of ACHIEVEMENTS) {
      if (record.done[a.id] || !achieved(a, p)) continue
      record.done[a.id] = Date.now()
      changed = true
      if (silent) continue
      achievement.value = {
        text: `成就達成：${a.name} · +${PEARL_REWARD.achievement} 珍珠`,
        id: ++achievementId,
      }
      earn(PEARL_REWARD.achievement)
    }
    // 新解鎖的形態：跳一次提示，下一局就能選
    for (const id of unlockedForms.value) {
      if (record.forms.includes(id)) continue
      record.forms.push(id)
      changed = true
      if (!silent && id !== 'classic')
        achievement.value = {
          text: `新形態解鎖：${formOf(id).name}（下一局出發前可以選）`,
          id: ++achievementId,
        }
    }
    if (changed) saveRecord()
  }

  /** 正在等玩家挑的演化天賦（遊戲暫停中）。 */
  const perkOffer = ref<{ offer: PerkId[]; length: number; rerolls: number } | null>(null)
  function offerPerks(offer: PerkId[], length: number, rerolls: number): void {
    perkOffer.value = { offer, length, rerolls }
  }
  function clearPerkOffer(): void {
    perkOffer.value = null
  }

  /** 剛讀到的遠古記憶：HUD 上顯示幾秒。 */
  const memory = ref<{
    title: string
    text: string
    no: number
    total: number
    id: number
  } | null>(null)
  let memoryId = 0

  /** 碰到遠古遺跡：讀這一卷還沒讀過的下一段。 */
  function readRelic(site: RelicSite): void {
    const ch = chapterOf(site)
    const i = ch.fragments.findIndex((_, k) => !record.lore.includes(fragmentId(site, k)))
    if (i < 0) {
      showTip(`這塊石碑上的${ch.title}你都讀過了。去別的地方找找其他卷吧`)
      return
    }
    record.lore.push(fragmentId(site, i))
    memory.value = {
      title: ch.title,
      text: ch.fragments[i]!,
      no: i + 1,
      total: ch.fragments.length,
      id: ++memoryId,
    }
    if (record.lore.length >= LORE_TOTAL)
      achievement.value = {
        text: '全部遠古記憶都讀完了！深淵之母在最深的海溝等你',
        id: ++achievementId,
      }
    checkAchievements()
  }

  /** 撿到永久道具：上限永遠多 10，跳一個大大的通知。 */
  function gainVital(kind: VitalKind): void {
    record.vitality[kind] = Math.min(VITAL_MAX, record.vitality[kind] + 1)
    saveRecord()
    const info = VITAL_INFO[kind]
    achievement.value = {
      text: `撿到${info.name}！${info.stat}上限永久 +${VITAL_STEP}（現在 ${100 + VITAL_STEP * record.vitality[kind]}）`,
      id: ++achievementId,
    }
  }

  /** 打開沉船寶箱：拿珍珠。 */
  function openChest(kind: WreckKind): void {
    record.chests++
    if (!record.chestKinds.includes(kind)) record.chestKinds.push(kind)
    const n = PEARL_REWARD[kind]
    earn(n)
    showTip(
      `${kind === 'galleon' ? '古帆船' : '貨輪'}的寶箱打開了！裡面有 ${n} 顆珍珠，還飄出一些營養團`,
    )
    checkAchievements()
  }

  /** 撞開了海底的巨蚌：拿一顆珍珠。 */
  function openClam(): void {
    const n = PEARL_REWARD.clam
    earn(n)
    showTip(`巨蚌被撞開了！裡面有 ${n} 顆珍珠`)
  }

  /** 打開了洞窟深處的遠古寶藏：拿 3～5 顆珍珠。 */
  function openHoard(n: number): void {
    earn(n)
    showTip(`洞窟深處的遠古寶藏打開了！裡面有 ${n} 顆珍珠`)
  }

  function recordWonder(kind: PhenomenonKind): void {
    record.wonders[kind] = (record.wonders[kind] ?? 0) + 1
    saveRecord()
    checkAchievements()
  }

  function recordLegend(species: number): void {
    const sp = SPECIES[species]
    if (!sp || record.legends.includes(sp.key)) return
    record.legends.push(sp.key)
    saveRecord()
    checkAchievements()
  }

  function pickItem(kind: ItemKind): void {
    record.items[kind] = (record.items[kind] ?? 0) + 1
    saveRecord()
    checkAchievements()
  }

  function guarded(): void {
    record.guards++
    saveRecord()
    checkAchievements()
  }

  /** 收進圖鑑：吃到的，或（sighted）游近看到的稀有大傢伙。集滿一個生態域時跳出成就。 */
  function discover(species: number, sighted = false): void {
    const sp = SPECIES[species]
    if (!sp || species === PLAYER_SPECIES || dex.seen.includes(sp.key)) return
    const levelBefore = research.value
    dex.seen.push(sp.key)
    if (sighted) dex.sighted.push(sp.key)
    saveDex()
    // 傳說生物：游近看清楚才算遇到
    if (sp.legend) recordLegend(species)
    discovery.value = { species, id: ++discoveryId }
    for (const b of sp.biomes?.length ? sp.biomes : (['any'] as const)) {
      const [got, total] = biomeProgress(b, dex.seen)
      if (got === total)
        achievement.value = {
          text:
            b === 'any'
              ? `${DEX_BIOME_NAMES[b]}的生物全部收集完成！`
              : `${DEX_BIOME_NAMES[b]}專精！之後在這裡游速、長大都 +10%，道具也比較多`,
          id: ++achievementId,
        }
    }
    // 研究員升級
    const lv = RESEARCH_LEVELS.find((r) => r.level === research.value)
    if (research.value > levelBefore && lv)
      achievement.value = {
        text: `研究員 Lv.${lv.level}：${lv.desc}（下一局生效）`,
        id: ++achievementId,
      }
    checkAchievements()
  }

  /** 進入某個生態域：記下來，回傳是不是第一次到（第一次有獎勵）。 */
  function enterBiome(biome: Biome): boolean {
    const first = !dex.visited.includes(biome)
    if (first) {
      dex.visited.push(biome)
      saveDex()
    }
    biomeBanner.value = { biome, first, id: ++bannerId }
    if (first) checkAchievements()
    return first
  }

  function recordEat(species: number): boolean {
    const sp = SPECIES[species]
    if (!sp || species === PLAYER_SPECIES) return false
    const first = !dex.eaten[sp.key]
    dex.eaten[sp.key] = (dex.eaten[sp.key] ?? 0) + 1
    saveDex()
    checkAchievements()
    return first
  }

  function setHud(h: HudState): void {
    Object.assign(hud, h)
    // 最大體長與最深深度：刷新紀錄就檢查成就，進步夠多才存檔（成就達成時也會存）
    if (phase.value !== 'playing') return
    const len = h.size
    if (len <= record.maxLength && h.depth <= record.maxDepth) return
    const saveNow = len > record.maxLength * 1.05 || h.depth > record.maxDepth + 20
    record.maxLength = Math.max(record.maxLength, len)
    record.maxDepth = Math.max(record.maxDepth, h.depth)
    if (saveNow) saveRecord()
    checkAchievements()
  }

  function play(): void {
    phase.value = 'playing'
    editingLayout.value = false
    death.value = null
    runPearls.value = 0
  }

  function toHome(): void {
    phase.value = 'menu'
    editingLayout.value = false
  }

  function die(info: DeathInfo): void {
    death.value = info
    phase.value = 'dead'
    editingLayout.value = false
    newBest.value = info.score > best.value
    if (newBest.value) {
      best.value = info.score
      try {
        localStorage.setItem(BEST_KEY, String(info.score))
      } catch {
        // 無痕模式等情況存不了，忽略
      }
      checkAchievements()
    }
  }

  // 以前就達成的成就直接記下，不跳提示
  checkAchievements(true)

  return {
    phase,
    hud,
    death,
    best,
    newBest,
    dex,
    settings,
    run,
    saveRun,
    toggleMusic,
    toggleSfx,
    editingLayout,
    setLayout,
    setPart,
    resetLayout,
    discovery,
    notice,
    warn,
    tip,
    showTip,
    setHud,
    play,
    toHome,
    die,
    discover,
    recordEat,
    achievement,
    biomeBanner,
    enterBiome,
    record,
    progress,
    pickItem,
    guarded,
    loadout,
    setLoadout,
    unlockCtx,
    unlockedForms,
    unlockedOrigins,
    loreComplete,
    research,
    masteredBiomes,
    perkOffer,
    offerPerks,
    clearPerkOffer,
    memory,
    readRelic,
    openChest,
    openClam,
    openHoard,
    rewardExpedition(n: number, label: string) {
      earn(n)
      showTip(label + ' · 獲得 ' + n + ' 顆珍珠')
    },
    gainVital,
    recordWonder,
    recordLegend,
    runPearls,
    buySupply,
    buyUpgrade,
    takeSupplies,
  }
})
