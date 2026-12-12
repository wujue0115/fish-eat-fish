<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, useTemplateRef } from 'vue'
import type { Game } from '@/game/Game'
import { useGameStore } from '@/stores/game'
import UiIcon from './UiIcon.vue'

/** 設定按鈕：聲音開關收在裡面。besideSonar：遊戲中右上角有雷達，按鈕排在雷達左邊。 */
const props = defineProps<{ game: Game; besideSonar: boolean }>()
const emit = defineEmits<{ home: []; map: [] }>()
const store = useGameStore()
const open = ref(false)
const root = useTemplateRef<HTMLElement>('root')

function toggle(which: 'music' | 'sfx'): void {
  if (which === 'music') store.toggleMusic()
  else store.toggleSfx()
  props.game.sfx.click()
}

function goHome(): void {
  open.value = false
  props.game.sfx.click()
  emit('home')
}

// 點設定面板以外的地方就收起來
function onDown(e: PointerEvent): void {
  if (open.value && !root.value?.contains(e.target as Node)) open.value = false
}
onMounted(() => window.addEventListener('pointerdown', onDown, true))
onBeforeUnmount(() => window.removeEventListener('pointerdown', onDown, true))
</script>

<template>
  <div ref="root" class="settings" :class="{ beside: besideSonar }">
    <button
      v-if="besideSonar"
      type="button"
      class="icon-btn map-btn glass"
      title="海洋地圖（M）"
      aria-label="海洋地圖"
      @click="emit('map')"
    >
      <UiIcon name="map" :size="18" />
    </button>
    <button
      type="button"
      class="icon-btn gear glass"
      :class="{ on: open }"
      :aria-expanded="open"
      title="設定"
      @click="open = !open"
    >
      <UiIcon name="gear" :size="18" />
    </button>
    <div v-if="open" class="menu glass" role="menu">
      <label class="row">
        <UiIcon name="music" :size="16" />
        <span>背景音樂</span>
        <input
          type="checkbox"
          class="switch"
          :checked="store.settings.music"
          @change="toggle('music')"
        />
      </label>
      <label class="row">
        <UiIcon :name="store.settings.sfx ? 'volume' : 'mute'" :size="16" />
        <span>音效</span>
        <input
          type="checkbox"
          class="switch"
          :checked="store.settings.sfx"
          @change="toggle('sfx')"
        />
      </label>
      <button v-if="besideSonar" type="button" class="row home" @click="goHome">
        <UiIcon name="home" :size="16" />
        <span>回到首頁</span>
        <small>進度會保存</small>
      </button>
    </div>
  </div>
</template>

<style scoped>
.settings {
  position: fixed;
  top: calc(14px + var(--safe-t));
  right: calc(14px + var(--safe-r));
  z-index: 20;
}
.settings.beside {
  position: relative;
  top: auto;
  right: auto;
  pointer-events: auto;
}
.map-btn {
  position: absolute;
  top: 0;
  right: 48px;
  width: 40px;
  height: 40px;
  border-radius: 9px;
  box-shadow: none;
}
.gear {
  width: 40px;
  height: 40px;
  border-radius: 9px;
  box-shadow: none;
  transition: transform 0.3s ease;
}
.gear.on {
  color: var(--accent-ink);
  background: var(--accent);
}
.menu {
  position: absolute;
  top: 48px;
  right: 0;
  min-width: 180px;
  padding: 6px;
  border-radius: 14px;
  display: flex;
  flex-direction: column;
  gap: 2px;
  animation: rise-in 0.18s ease-out;
}
.row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  border-radius: 10px;
  font-size: 14px;
  cursor: pointer;
  white-space: nowrap;
}
.home {
  width: 100%;
  margin-top: 4px;
  border: 0;
  border-top: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 0 0 10px 10px;
  background: none;
  color: inherit;
  font: inherit;
  font-size: 14px;
  text-align: left;
}
.home small {
  font-size: 11px;
  color: var(--ink-2);
}
.row:hover {
  background: rgba(255, 255, 255, 0.08);
}
.row span {
  flex: 1;
}
.switch {
  appearance: none;
  position: relative;
  flex: none;
  width: 36px;
  height: 20px;
  margin: 0;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.2);
  cursor: pointer;
  transition: background 0.2s;
}
.switch::after {
  content: '';
  position: absolute;
  top: 2px;
  left: 2px;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: #fff;
  transition: transform 0.2s;
}
.switch:checked {
  background: var(--accent);
}
.switch:checked::after {
  transform: translateX(16px);
}

.settings {
  display: flex;
  padding: 3px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--glass-strong);
  backdrop-filter: var(--blur);
  gap: 2px;
}
.map-btn,
.gear {
  position: static;
  border: none;
  background: transparent;
}
.menu {
  top: 52px;
  background: var(--glass-strong);
  backdrop-filter: var(--blur);
}
.row {
  min-height: 44px;
  box-sizing: border-box;
}
@media (max-width: 820px), (max-height: 500px) {
  .settings.beside .menu {
    max-height: calc(100dvh - 186px - var(--safe-t) - var(--safe-b));
    overflow: auto;
  }
}
</style>
