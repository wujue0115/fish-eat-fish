import { defineStore } from 'pinia'
import { reactive, ref } from 'vue'
import type { DeathInfo, HudState } from '@/game/Game'

const BEST_KEY = 'fish-eat-fish:best'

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
    size: 1,
    score: 0,
    kills: 0,
    depth: 0,
    zone: 0,
    stamina: 1,
    threat: false,
    shield: false,
    fps: 60,
  })
  const death = ref<DeathInfo | null>(null)
  const best = ref(readBest())
  const newBest = ref(false)

  function setHud(h: HudState): void {
    Object.assign(hud, h)
  }

  function play(): void {
    phase.value = 'playing'
    death.value = null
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

  return { phase, hud, death, best, newBest, setHud, play, die }
})
