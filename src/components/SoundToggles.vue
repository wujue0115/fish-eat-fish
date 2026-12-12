<script setup lang="ts">
import type { Game } from '@/game/Game'
import { useGameStore } from '@/stores/game'
import UiIcon from './UiIcon.vue'

/** besideSonar：遊戲中右上角有雷達，按鈕排在雷達左邊。 */
const props = defineProps<{ game: Game; besideSonar: boolean }>()
const store = useGameStore()

function toggle(which: 'music' | 'sfx'): void {
  if (which === 'music') store.toggleMusic()
  else store.toggleSfx()
  props.game.sfx.click()
}
</script>

<template>
  <div class="sound glass" :class="{ beside: besideSonar }">
    <button
      type="button"
      class="icon-btn"
      :class="{ off: !store.settings.music }"
      :aria-pressed="store.settings.music"
      :title="store.settings.music ? '關閉背景音樂' : '開啟背景音樂'"
      @click="toggle('music')"
    >
      <UiIcon name="music" :size="18" />
      <i v-if="!store.settings.music" class="slash" />
    </button>
    <button
      type="button"
      class="icon-btn"
      :class="{ off: !store.settings.sfx }"
      :aria-pressed="store.settings.sfx"
      :title="store.settings.sfx ? '關閉音效' : '開啟音效'"
      @click="toggle('sfx')"
    >
      <UiIcon :name="store.settings.sfx ? 'volume' : 'mute'" :size="18" />
    </button>
  </div>
</template>

<style scoped>
.sound {
  position: fixed;
  top: calc(14px + var(--safe-t));
  right: calc(14px + var(--safe-r));
  display: flex;
  gap: 2px;
  padding: 3px;
  border-radius: 999px;
  z-index: 20;
  box-shadow: none;
}
.sound.beside {
  right: calc(150px + var(--safe-r));
}
.icon-btn {
  position: relative;
  width: 36px;
  height: 36px;
}
/* 音樂關掉時畫一條斜線 */
.slash {
  position: absolute;
  left: 9px;
  right: 9px;
  top: 50%;
  height: 2px;
  border-radius: 1px;
  background: currentColor;
  transform: rotate(-45deg);
}
/* 手機：排在雷達正下方，不跟左上的狀態卡搶位置 */
@media (max-width: 640px) {
  .sound.beside {
    top: calc(112px + var(--safe-t));
    right: calc(14px + var(--safe-r));
  }
}
</style>
