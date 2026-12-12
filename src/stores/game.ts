import { defineStore } from 'pinia'
import { reactive, ref } from 'vue'
import type { DeathInfo, HudState, RunSave } from '@/game/Game'
import { PLAYER_SPECIES, SPECIES } from '@/game/sim/species'

const BEST_KEY = 'fish-eat-fish:best'
const DEX_KEY = 'fish-eat-fish:dex'
const SETTINGS_KEY = 'fish-eat-fish:settings'
const RUN_KEY = 'fish-eat-fish:run'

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
}

function readDex(): DexRecord {
  try {
    const raw = JSON.parse(localStorage.getItem(DEX_KEY) ?? 'null') as Partial<DexRecord> | null
    const eaten = raw?.eaten ?? {}
    // 圖鑑改成吃到才算收集：舊紀錄裡只看過、沒吃過的魚種不算
    const seen = (raw?.seen ?? []).filter((k) => (eaten[k] ?? 0) > 0)
    for (const k of Object.keys(eaten)) if (!seen.includes(k)) seen.push(k)
    return { seen, eaten }
  } catch {
    return { seen: [], eaten: {} }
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
    threat: false,
    chased: false,
    threatArrow: null,
    shield: false,
    poison: false,
    stun: false,
    fps: 60,
  })
  const death = ref<DeathInfo | null>(null)
  const best = ref(readBest())
  const newBest = ref(false)
  const dex = reactive<DexRecord>(readDex())
  const settings = reactive<Settings>(readSettings())
  /** 可以繼續的進度。 */
  const run = ref<RunSave | null>(readRun())

  function saveRun(save: RunSave | null): void {
    run.value = save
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

  function discover(species: number): void {
    const sp = SPECIES[species]
    if (!sp || species === PLAYER_SPECIES || dex.seen.includes(sp.key)) return
    dex.seen.push(sp.key)
    saveDex()
    discovery.value = { species, id: ++discoveryId }
  }

  function recordEat(species: number): void {
    const sp = SPECIES[species]
    if (!sp || species === PLAYER_SPECIES) return
    dex.eaten[sp.key] = (dex.eaten[sp.key] ?? 0) + 1
    saveDex()
  }

  function setHud(h: HudState): void {
    Object.assign(hud, h)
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
    }
  }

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
  }
})
