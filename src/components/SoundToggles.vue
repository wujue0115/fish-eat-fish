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
      class="icon-btn surface"
      title="海洋地圖（M）"
      aria-label="海洋地圖"
      @click="emit('map')"
    >
      <UiIcon name="map" :size="24" />
    </button>
    <button
      type="button"
      class="icon-btn surface"
      :aria-expanded="open"
      title="設定"
      aria-label="設定"
      @click="open = !open"
    >
      <UiIcon name="gear" :size="24" />
    </button>
    <UiSheet v-if="open" title="設定" @close="open = false">
      <h3 class="subhead">聲音</h3>
      <ul class="list">
        <li>
          <label class="list-item">
            <UiIcon name="music" :size="24" class="lead-icon" />
            <span class="content headline">背景音樂</span>
            <input
              type="checkbox"
              class="switch"
              :checked="store.settings.music"
              @change="toggle('music')"
            />
          </label>
        </li>
        <li>
          <label class="list-item">
            <UiIcon :name="store.settings.sfx ? 'volume' : 'mute'" :size="24" class="lead-icon" />
            <span class="content headline">音效</span>
            <input
              type="checkbox"
              class="switch"
              :checked="store.settings.sfx"
              @change="toggle('sfx')"
            />
          </label>
        </li>
      </ul>
      <h3 class="subhead">介面</h3>
      <ul class="list">
        <li>
          <label class="list-item slider">
            <UiIcon name="search" :size="24" class="lead-icon" />
            <span class="content">
              <span class="headline">整體大小</span>
              <input
                type="range"
                :min="UI_SCALE[0]"
                :max="UI_SCALE[1]"
                step="0.05"
                :value="store.settings.layout.scale"
                @input="setScale"
              />
            </span>
            <b class="trailing num">{{ Math.round(store.settings.layout.scale * 100) }}%</b>
          </label>
        </li>
        <li>
          <label class="list-item slider">
            <UiIcon name="sparkle" :size="24" class="lead-icon" />
            <span class="content">
              <span class="headline">不透明度</span>
              <input
                type="range"
                :min="UI_OPACITY[0]"
                :max="UI_OPACITY[1]"
                step="0.05"
                :value="store.settings.layout.opacity"
                @input="setOpacity"
              />
            </span>
            <b class="trailing num">{{ Math.round(store.settings.layout.opacity * 100) }}%</b>
          </label>
        </li>
        <li v-if="besideSonar">
          <button type="button" class="list-item" @click="editLayout">
            <UiIcon name="grid" :size="24" class="lead-icon" />
            <span class="content headline">調整各元件的位置與大小</span>
            <UiIcon name="chevron" :size="24" class="lead-icon go" />
          </button>
        </li>
        <li>
          <button type="button" class="list-item" @click="resetLayout">
            <UiIcon name="refresh" :size="24" class="lead-icon" />
            <span class="content headline">重設介面</span>
          </button>
        </li>
      </ul>
      <ul v-if="besideSonar" class="list home">
        <li>
          <button type="button" class="list-item" @click="goHome">
            <UiIcon name="home" :size="24" class="lead-icon" />
            <span class="content">
              <span class="headline">回到首頁</span>
              <span class="supporting">進度會保存</span>
            </span>
          </button>
        </li>
      </ul>
    </UiSheet>
  </div>
</template>

<style scoped>
.settings {
  position: fixed;
  top: calc(16px + var(--safe-t));
  right: calc(16px + var(--safe-r));
  z-index: 20;
  display: flex;
  gap: var(--md-space-2);
}
.settings.beside {
  position: relative;
  top: auto;
  right: auto;
  pointer-events: auto;
}
.subhead:first-child {
  padding-top: 0;
}
.home {
  margin-top: var(--md-space-4);
}
.slider .content {
  gap: var(--md-space-1);
}
.slider input {
  width: 100%;
  margin: 0;
  accent-color: var(--md-primary);
}
.slider .trailing {
  width: 3em;
  text-align: right;
  font: var(--md-type-label-l);
  color: var(--md-on-surface-variant);
}
/* 進入另一個畫面，不是展開選單：箭頭朝右 */
.go {
  rotate: -90deg;
}
</style>
