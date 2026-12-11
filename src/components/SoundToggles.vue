<script setup lang="ts">
import { useGameStore } from '@/stores/game'

const store = useGameStore()
</script>

<template>
  <div class="sound">
    <button
      type="button"
      :class="{ off: !store.settings.music }"
      :aria-pressed="store.settings.music"
      title="背景音樂"
      @click="store.toggleMusic()"
    >
      ♪
    </button>
    <button
      type="button"
      :class="{ off: !store.settings.sfx }"
      :aria-pressed="store.settings.sfx"
      title="音效"
      @click="store.toggleSfx()"
    >
      🔊
    </button>
  </div>
</template>

<style scoped>
.sound {
  position: fixed;
  top: calc(12px + env(safe-area-inset-top));
  right: calc(142px + env(safe-area-inset-right));
  display: flex;
  gap: 6px;
  z-index: 20;
}
button {
  width: 34px;
  height: 34px;
  border: 1px solid rgba(255, 255, 255, 0.35);
  border-radius: 10px;
  background: rgba(8, 30, 60, 0.45);
  color: #fff;
  font-size: 16px;
  cursor: pointer;
  position: relative;
}
button.off {
  opacity: 0.5;
}
/* 關掉時畫一條斜線 */
button.off::after {
  content: '';
  position: absolute;
  left: 6px;
  right: 6px;
  top: 50%;
  height: 2px;
  background: #ff8a8a;
  transform: rotate(-45deg);
}
</style>
