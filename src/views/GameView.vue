<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, shallowRef, useTemplateRef, watchEffect } from 'vue'
import { Game } from '@/game/Game'
import { useGameStore } from '@/stores/game'
import HudOverlay from '@/components/HudOverlay.vue'
import TouchControls from '@/components/TouchControls.vue'
import MenuScreen from '@/components/MenuScreen.vue'
import DeathScreen from '@/components/DeathScreen.vue'
import DexScreen from '@/components/DexScreen.vue'
import JournalScreen from '@/components/JournalScreen.vue'
import { ACHIEVEMENTS } from '@/game/achievements'
import { ITEM_KINDS } from '@/game/sim/items'
import SoundToggles from '@/components/SoundToggles.vue'
import { PLAYER_SPECIES, SPECIES } from '@/game/sim/species'

const store = useGameStore()
const canvas = useTemplateRef<HTMLCanvasElement>('canvas')
const game = shallowRef<Game | null>(null)
const isTouch = window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window
const webglError = shallowRef('')
const dexOpen = ref(false)
/** 道具圖鑑或成就的畫面（null 是關著）。 */
const journal = ref<'items' | 'achievements' | null>(null)
const dexTotal = SPECIES.length - (PLAYER_SPECIES >= 0 ? 1 : 0)
let observer: ResizeObserver | null = null

onMounted(() => {
  const el = canvas.value
  if (!el) return
  try {
    game.value = new Game(
      el,
      {
        onHud: store.setHud,
        onDeath: store.die,
        onDiscover: store.discover,
        onEnterBiome: store.enterBiome,
        onEat: store.recordEat,
        onItem: store.pickItem,
        onGuard: store.guarded,
        onNotice: store.warn,
        onTip: store.showTip,
        onSave: store.saveRun,
      },
      isTouch,
      store.run?.mapSeed,
    )
  } catch (e) {
    webglError.value = e instanceof Error ? e.message : String(e)
    return
  }
  game.value.setUnlocked(store.dex.seen)
  // 開發模式下方便在主控台除錯，例如傳送到深海
  if (import.meta.env.DEV) (window as unknown as { __game: Game }).__game = game.value
  // 切到背景或關掉頁面前先存一次
  document.addEventListener('visibilitychange', saveNow)
  window.addEventListener('pagehide', saveNow)
  observer = new ResizeObserver(() => game.value?.resize(el.clientWidth, el.clientHeight))
  observer.observe(el)
  game.value.resize(el.clientWidth, el.clientHeight)
})

// 聲音設定同步到遊戲
watchEffect(() => {
  game.value?.setMusic(store.settings.music)
  game.value?.setSfx(store.settings.sfx)
})

function saveNow(): void {
  game.value?.saveNow()
}

onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', saveNow)
  window.removeEventListener('pagehide', saveNow)
  observer?.disconnect()
  game.value?.dispose()
})

function start(): void {
  // 重新開始：放棄上一局的存檔
  store.saveRun(null)
  store.play()
  game.value?.begin()
}

function continueRun(): void {
  const save = store.run
  if (!save) return start()
  store.play()
  game.value?.resume(save)
}

function respawn(): void {
  store.play()
  game.value?.respawn()
}

/** 遊戲中回到首頁：存好進度，選單上會出現「繼續潛水」。 */
function goHome(): void {
  game.value?.leave()
  store.toHome()
}

function openDex(): void {
  const sfx = game.value?.sfx
  void sfx?.resume().then(() => sfx.open())
  dexOpen.value = true
}

function openJournal(tab: 'items' | 'achievements'): void {
  const sfx = game.value?.sfx
  void sfx?.resume().then(() => sfx.open())
  journal.value = tab
}

function closeJournal(): void {
  game.value?.sfx.close()
  journal.value = null
}

function closeDex(): void {
  game.value?.sfx.close()
  dexOpen.value = false
}
</script>

<template>
  <div class="stage">
    <canvas ref="canvas" class="scene" />
    <template v-if="game && store.phase === 'playing'">
      <HudOverlay :game="game" :is-touch="isTouch" />
      <TouchControls v-if="isTouch" :controls="game.controls" :stamina="store.hud.stamina" />
    </template>
    <MenuScreen
      v-if="store.phase === 'menu' && !dexOpen && !journal"
      :is-touch="isTouch"
      :best="store.best"
      :error="webglError"
      :dex-found="store.dex.seen.length"
      :dex-total="dexTotal"
      :saved="store.run"
      :items-found="ITEM_KINDS.filter((k) => (store.record.items[k] ?? 0) > 0).length"
      :items-total="ITEM_KINDS.length"
      :achievements-done="Object.keys(store.record.done).length"
      :achievements-total="ACHIEVEMENTS.length"
      @journal="openJournal"
      @start="start"
      @continue="continueRun"
      @dex="openDex"
    />
    <DeathScreen
      v-if="store.phase === 'dead' && store.death && !dexOpen"
      :info="store.death"
      :best="store.best"
      :new-best="store.newBest"
      @respawn="respawn"
      @dex="openDex"
    />
    <DexScreen v-if="dexOpen" @close="closeDex" />
    <JournalScreen v-if="journal" :initial="journal" @close="closeJournal" />
    <SoundToggles
      v-if="game && !dexOpen && !journal"
      :game="game"
      :beside-sonar="store.phase === 'playing'"
      @home="goHome"
    />
  </div>
</template>

<style scoped>
.stage {
  position: fixed;
  inset: 0;
  overflow: hidden;
}
.scene {
  display: block;
  width: 100%;
  height: 100%;
  touch-action: none;
}
</style>
