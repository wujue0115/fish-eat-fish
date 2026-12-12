import { defineStore } from 'pinia'
import { computed, reactive, ref } from 'vue'
import type { DeathInfo, HudState, RunSave } from '@/game/Game'
import { PLAYER_SPECIES, SPECIES } from '@/game/sim/species'
import { biomeProgress, DEX_BIOME_NAMES } from '@/game/biomeInfo'
import type { Biome } from '@/game/sim/terrain'
import type { ItemKind } from '@/game/sim/items'
import { ACHIEVEMENTS, achieved, type Progress } from '@/game/achievements'

const BEST_KEY = 'fish-eat-fish:best'
const DEX_KEY = 'fish-eat-fish:dex'
const SETTINGS_KEY = 'fish-eat-fish:settings'
const RUN_KEY = 'fish-eat-fish:run'
const RECORD_KEY = 'fish-eat-fish:record'

/** 跨局累積的紀錄：道具、最大體長、最深深度、完成的成就。 */
interface Record_ {
  items: Partial<Record<ItemKind, number>>
  guards: number
  maxLength: number
  maxDepth: number
  /** 完成的成就與完成的時間。 */
  done: Record<string, number>
}

function readRecord(): Record_ {
  const empty: Record_ = { items: {}, guards: 0, maxLength: 0, maxDepth: 0, done: {} }
  try {
    const raw = JSON.parse(localStorage.getItem(RECORD_KEY) ?? 'null') as Partial<Record_> | null
    return { ...empty, ...raw }
  } catch {
    return empty
  }
}

/** 聲音設定：背景音樂與音效各自的開關。 */
interface Settings {
  music: boolean
  sfx: boolean
}

function readSettings(): Settings {
  try {
    const raw = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? 'null') as Partial<Settings> | null
    return { music: raw?.music ?? true, sfx: raw?.sfx ?? true }
  } catch {
    return { music: true, sfx: true }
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
    size: 0.3,
    score: 0,
    kills: 0,
    depth: 0,
    zone: 0,
    cave: false,
    biome: '',
    clock: '',
    hp: 1,
    night: false,
    stamina: 1,
    tired: false,
    threat: false,
    chased: false,
    threatArrow: null,
    shield: false,
    haste: 0,
    guard: false,
    glow: 0,
    poison: false,
    stun: false,
    fps: 60,
  })
  const death = ref<DeathInfo | null>(null)
  const best = ref(readBest())
  const newBest = ref(false)
  const dex = reactive<DexRecord>(readDex())
  const settings = reactive<Settings>(readSettings())
  const record = reactive<Record_>(readRecord())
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
  /** 遊戲中剛發現的魚種，HUD 用來跳出提示；id 每次遞增，同一種魚也能重新觸發。 */
  const discovery = ref<{ species: number; id: number } | null>(null)
  let discoveryId = 0
  /** 遊戲中的警告提示（被刺傷、中毒等）。 */
  const notice = ref<{ text: string; id: number } | null>(null)
  let noticeId = 0

  function warn(text: string): void {
    notice.value = { text, id: ++noticeId }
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
      if (!silent) achievement.value = { text: `成就達成：${a.name}`, id: ++achievementId }
    }
    if (changed) saveRecord()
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
    dex.seen.push(sp.key)
    if (sighted) dex.sighted.push(sp.key)
    saveDex()
    discovery.value = { species, id: ++discoveryId }
    for (const b of sp.biomes?.length ? sp.biomes : (['any'] as const)) {
      const [got, total] = biomeProgress(b, dex.seen)
      if (got === total)
        achievement.value = {
          text: `${DEX_BIOME_NAMES[b]}的生物全部收集完成！`,
          id: ++achievementId,
        }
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

  function recordEat(species: number): void {
    const sp = SPECIES[species]
    if (!sp || species === PLAYER_SPECIES) return
    dex.eaten[sp.key] = (dex.eaten[sp.key] ?? 0) + 1
    saveDex()
    checkAchievements()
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
    death.value = null
  }

  function toHome(): void {
    phase.value = 'menu'
  }

  function die(info: DeathInfo): void {
    death.value = info
    phase.value = 'dead'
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
  }
})
