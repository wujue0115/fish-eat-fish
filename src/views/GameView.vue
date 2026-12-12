<script setup lang="ts">
import {
  onBeforeUnmount,
  onMounted,
  ref,
  shallowRef,
  useTemplateRef,
  watch,
  watchEffect,
} from 'vue'
import { Game, type MapData } from '@/game/Game'
import type { PerkId } from '@/game/sim/perks'
import PerkPicker from '@/components/PerkPicker.vue'
import { researchOf } from '@/game/meta'
import MapScreen from '@/components/MapScreen.vue'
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
const journal = ref<'items' | 'achievements' | 'lore' | null>(null)
/** 打開地圖時的資料（null 是關著）；地圖開著時遊戲暫停。 */
const mapData = shallowRef<MapData | null>(null)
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
        onPerkOffer: store.offerPerks,
        onRelic: store.readRelic,
        onPhenomenon: store.recordWonder,
      },
      isTouch,
      store.run?.mapSeed,
    )
  } catch (e) {
    webglError.value = e instanceof Error ? e.message : String(e)
    return
  }
  game.value.setUnlocked(store.dex.seen)
  window.addEventListener('keydown', onKey)
  // 開發模式下方便在主控台除錯，例如傳送到深海
  if (import.meta.env.DEV) (window as unknown as { __game: Game }).__game = game.value
  // 切到背景或關掉頁面前先存一次
  document.addEventListener('visibilitychange', saveNow)
  window.addEventListener('pagehide', saveNow)
  observer = new ResizeObserver(() => game.value?.resize(el.clientWidth, el.clientHeight))
  observer.observe(el)
  game.value.resize(el.clientWidth, el.clientHeight)
})

// 讀完全部遠古記憶，深淵之母才會出現
watchEffect(() => game.value?.setLoreComplete(store.loreComplete))
// 研究員等級（下一局生效）與生態域專精
watchEffect(() => game.value?.setResearch(researchOf(store.research)))
watchEffect(() => game.value?.setMastered(store.masteredBiomes))
// 死掉或回到首頁時，關掉還開著的選天賦與地圖
watch(
  () => store.phase,
  (p) => {
    if (p !== 'playing') {
      store.clearPerkOffer()
      mapData.value = null
    }
  },
)

// 聲音設定同步到遊戲
watchEffect(() => {
  game.value?.setMusic(store.settings.music)
  game.value?.setSfx(store.settings.sfx)
})

function saveNow(): void {
  game.value?.saveNow()
}

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey)
  document.removeEventListener('visibilitychange', saveNow)
  window.removeEventListener('pagehide', saveNow)
  observer?.disconnect()
  game.value?.dispose()
})

function start(): void {
  // 重新開始：放棄上一局的存檔
  store.saveRun(null)
  store.play()
  game.value?.begin(store.loadout)
}

function continueRun(): void {
  const save = store.run
  if (!save) return start()
  store.play()
  game.value?.resume(save)
}

function respawn(): void {
  store.play()
  game.value?.respawn(store.loadout)
}

function pickPerk(id: PerkId): void {
  store.clearPerkOffer()
  game.value?.choosePerk(id)
}

function openMap(): void {
  const g = game.value
  if (!g || store.phase !== 'playing' || store.perkOffer) return
  g.setPaused('map', true)
  g.sfx.click()
  mapData.value = g.mapData()
}

function closeMap(): void {
  game.value?.setPaused('map', false)
  mapData.value = null
}

/** M 打開地圖（地圖自己處理關閉）。 */
function onKey(e: KeyboardEvent): void {
  if (e.code === 'KeyM' && !mapData.value && !e.repeat) {
    e.preventDefault()
    openMap()
  }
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

function openJournal(tab: 'items' | 'achievements' | 'lore'): void {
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
      <TouchControls
        v-if="isTouch"
        :controls="game.controls"
        :tired="store.hud.tired"
        :skill="store.hud.skill"
        :skill-cd="store.hud.skillCd"
      />
      <PerkPicker
        v-if="store.perkOffer"
        :offer="store.perkOffer.offer"
        :length="store.perkOffer.length"
        :chosen="game.chosenPerks"
        :rerolls="store.perkOffer.rerolls"
        @pick="pickPerk"
        @reroll="game.rerollPerks()"
      />
      <MapScreen v-if="mapData" :data="mapData" @close="closeMap" />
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
      @map="openMap"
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
