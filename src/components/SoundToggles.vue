<script setup lang="ts">
import { ref, watchEffect } from 'vue'
import UiSheet from './UiSheet.vue'
import type { Game } from '@/game/Game'
import { useGameStore } from '@/stores/game'
import UiIcon from './UiIcon.vue'
import { UI_OPACITY, UI_SCALE } from '@/game/hudLayout'

/** 設定按鈕：聲音開關收在裡面。besideSonar：遊戲中右上角有雷達，按鈕排在雷達左邊。 */
const props = defineProps<{ game: Game; besideSonar: boolean }>()
const emit = defineEmits<{ home: []; map: [] }>()
const store = useGameStore()
const open = ref(false)

function toggle(which: 'music' | 'sfx'): void {
  if (which === 'music') store.toggleMusic()
  else store.toggleSfx()
  props.game.sfx.click()
}

function setScale(e: Event): void {
  store.setLayout({ scale: Number((e.target as HTMLInputElement).value) })
}

function setOpacity(e: Event): void {
  store.setLayout({ opacity: Number((e.target as HTMLInputElement).value) })
}

/** 關掉設定，進入拖曳介面元件的模式。 */
function editLayout(): void {
  open.value = false
  props.game.sfx.click()
  store.editingLayout = true
}

function resetLayout(): void {
  store.resetLayout()
  props.game.sfx.click()
}

function goHome(): void {
  open.value = false
  props.game.sfx.click()
  emit('home')
}

watchEffect((cleanup) => {
  if (!open.value || !props.besideSonar) return
  const game = props.game
  game.setPaused('settings', true)
  cleanup(() => game.setPaused('settings', false))
})
</script>

<template>
  <div class="settings" :class="{ beside: besideSonar }">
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
    <UiSheet v-if="open" title="設定" @close="open = false">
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
      <h3 class="group">介面</h3>
      <label class="row slider">
        <UiIcon name="search" :size="16" />
        <span>整體大小</span>
        <input
          type="range"
          :min="UI_SCALE[0]"
          :max="UI_SCALE[1]"
          step="0.05"
          :value="store.settings.layout.scale"
          @input="setScale"
        />
        <b class="num">{{ Math.round(store.settings.layout.scale * 100) }}%</b>
      </label>
      <label class="row slider">
        <UiIcon name="sparkle" :size="16" />
        <span>不透明度</span>
        <input
          type="range"
          :min="UI_OPACITY[0]"
          :max="UI_OPACITY[1]"
          step="0.05"
          :value="store.settings.layout.opacity"
          @input="setOpacity"
        />
        <b class="num">{{ Math.round(store.settings.layout.opacity * 100) }}%</b>
      </label>
      <button v-if="besideSonar" type="button" class="row action" @click="editLayout">
        <UiIcon name="grid" :size="16" />
        <span>調整各元件的位置與大小</span>
        <UiIcon name="chevron" :size="14" class="go" />
      </button>
      <button type="button" class="row action" @click="resetLayout">
        <UiIcon name="refresh" :size="16" />
        <span>重設介面</span>
      </button>
      <button v-if="besideSonar" type="button" class="row home" @click="goHome">
        <UiIcon name="home" :size="16" />
        <span>回到首頁</span>
        <small>進度會保存</small>
      </button>
    </UiSheet>
  </div>
</template>

<style scoped>
.settings {
  position: fixed;
  top: calc(14px + var(--safe-t));
  right: calc(14px + var(--safe-r));
  z-index: 20;
  display: flex;
  gap: 8px;
}
.settings.beside {
  position: relative;
  top: auto;
  right: auto;
  pointer-events: auto;
}
.map-btn,
.gear {
  width: 44px;
  height: 44px;
  background: var(--glass);
  box-shadow: none;
}
.map-btn:hover,
.gear:hover {
  background: var(--glass-strong);
}
.gear.on {
  color: var(--accent-ink);
  background: var(--accent);
}
.row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  border-radius: var(--md-shape-md);
  font-size: var(--md-body-m);
  cursor: pointer;
  white-space: nowrap;
}
.home {
  width: 100%;
  margin-top: 4px;
  border: 0;
  border-top: 1px solid rgb(var(--md-on-surface-rgb) / 0.1);
  border-radius: 0 0 10px 10px;
  background: none;
  color: inherit;
  font: inherit;
  font-size: var(--md-body-m);
  text-align: left;
}
.home small {
  font-size: var(--md-label-s);
  color: var(--ink-2);
}
.row:hover {
  background: rgb(var(--md-on-surface-rgb) / 0.08);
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
  border-radius: var(--md-shape-full);
  background: rgb(var(--md-on-surface-rgb) / 0.2);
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
  background: var(--md-on-surface);
  transition: transform 0.2s;
}
.switch:checked {
  background: var(--accent);
}
.switch:checked::after {
  transform: translateX(16px);
}

.row {
  min-height: 44px;
  box-sizing: border-box;
}
.group {
  margin: 10px 10px 2px;
  padding-top: 10px;
  border-top: 1px solid rgb(var(--md-on-surface-rgb) / 0.1);
  font-size: var(--md-body-s);
  font-weight: 600;
  letter-spacing: 0.08em;
  color: var(--ink-2);
}
.slider span {
  flex: 0 0 auto;
}
.slider input {
  flex: 1;
  min-width: 80px;
  accent-color: var(--accent);
}
.slider b {
  width: 3.2em;
  text-align: right;
  font-weight: 500;
  font-size: var(--md-body-m);
}
.action {
  width: 100%;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  font-size: var(--md-body-m);
  text-align: left;
}
/* 進入另一個畫面，不是展開選單：箭頭朝右 */
.go {
  rotate: -90deg;
}
</style>
