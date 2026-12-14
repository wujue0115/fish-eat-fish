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
import type { CollectionTab } from '@/components/CollectionNav.vue'
import { researchOf } from '@/game/meta'
import MapScreen from '@/components/MapScreen.vue'
import { useGameStore } from '@/stores/game'
import HudOverlay from '@/components/HudOverlay.vue'
import TouchControls from '@/components/TouchControls.vue'
import MenuScreen from '@/components/MenuScreen.vue'
import DeathScreen from '@/components/DeathScreen.vue'
import DexScreen from '@/components/DexScreen.vue'
import JournalScreen from '@/components/JournalScreen.vue'
import SoundToggles from '@/components/SoundToggles.vue'
import LayoutEditor from '@/components/LayoutEditor.vue'
import { PLAYER_SPECIES, SPECIES } from '@/game/sim/species'

const store = useGameStore()
const canvas = useTemplateRef<HTMLCanvasElement>('canvas')
const game = shallowRef<Game | null>(null)
const isTouch = window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window
const webglError = shallowRef('')
/** 道具圖鑑或成就的畫面（null 是關著）。 */
/** 開著的「收藏」分頁（生物、道具、傳說、成就），null 是沒開。 */
const collection = ref<CollectionTab | null>(null)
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
        onChest: store.openChest,
        onClam: store.openClam,
        onExpedition: store.rewardExpedition,
        onHoard: store.openHoard,
        onVital: store.gainVital,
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
// 商店的永久升級
watchEffect(() => game.value?.setUpgrades(store.record.upgrades))
watchEffect(() =>
  game.value?.setVitality({
    heart: store.record.vitality.heart,
    current: store.record.vitality.current,
  }),
)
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
  game.value?.begin(store.loadout, store.takeSupplies())
}

function continueRun(): void {
  const save = store.run
  if (!save) return start()
  store.play()
  game.value?.resume(save)
}

function respawn(): void {
  store.play()
  game.value?.respawn(store.loadout, store.takeSupplies())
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
  if (e.code === 'KeyM' && !mapData.value && !e.repeat && !document.querySelector('dialog[open]')) {
    e.preventDefault()
    openMap()
  }
}

/** 遊戲中回到首頁：存好進度，選單上會出現「繼續潛水」。 */
function goHome(): void {
  game.value?.leave()
  store.toHome()
}

/** 打開「收藏」，從指定的分頁開始。 */
function openCollection(tab: CollectionTab = 'dex'): void {
  const sfx = game.value?.sfx
  if (!collection.value) void sfx?.resume().then(() => sfx.open())
  collection.value = tab
}

function closeCollection(): void {
  game.value?.sfx.close()
  collection.value = null
}
</script>

<template>
  <div class="stage">
    <canvas ref="canvas" class="scene" />
    <template v-if="game && store.phase === 'playing'">
      <HudOverlay :game="game" :is-touch="isTouch">
        <SoundToggles
          v-if="!mapData && !store.perkOffer"
          :game="game"
          beside-sonar
          @home="goHome"
          @map="openMap"
        />
      </HudOverlay>
      <TouchControls
        v-if="isTouch && !mapData && !store.perkOffer"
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
      <LayoutEditor v-if="store.editingLayout && !mapData && !store.perkOffer" :game="game" />
    </template>
    <MenuScreen
      v-if="store.phase === 'menu' && !collection"
      :is-touch="isTouch"
      :best="store.best"
      :error="webglError"
      :dex-found="store.dex.seen.length"
      :dex-total="dexTotal"
      :saved="store.run"
      @collection="openCollection"
      @start="start"
      @continue="continueRun"
    />
    <DeathScreen
      v-if="store.phase === 'dead' && store.death && !collection"
      :info="store.death"
      :best="store.best"
      :new-best="store.newBest"
      @respawn="respawn"
      @home="store.toHome()"
      @dex="openCollection('dex')"
    />
    <DexScreen v-if="collection === 'dex'" @go="openCollection" @close="closeCollection" />
    <JournalScreen
      v-else-if="collection"
      :tab="collection"
      @go="openCollection"
      @close="closeCollection"
    />
    <SoundToggles
      v-if="game && !collection && store.phase !== 'playing'"
      :game="game"
      :beside-sonar="false"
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
@media (max-width: 820px), (max-height: 500px) {
  .stage {
    --radar-size: 96px;
  }
}
.scene {
  display: block;
  width: 100%;
  height: 100%;
  touch-action: none;
}
</style>
