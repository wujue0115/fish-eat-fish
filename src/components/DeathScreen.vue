<script setup lang="ts">
import type { DeathInfo } from '@/game/Game'

defineProps<{ info: DeathInfo; best: number; newBest: boolean }>()
defineEmits<{ respawn: []; dex: [] }>()
</script>

<template>
  <div class="overlay">
    <div class="card">
      <h2>你被{{ info.killer }}吃掉了</h2>
      <div class="grid">
        <div><span>分數</span>{{ info.score.toLocaleString() }}</div>
        <div><span>體長</span>{{ info.size.toFixed(2) }} m</div>
        <div><span>吃掉</span>{{ info.kills }}</div>
      </div>
      <p class="best">{{ newBest ? '新紀錄！' : `最高分 ${best.toLocaleString()}` }}</p>
      <button class="again" @click="$emit('respawn')">再來一次</button>
      <button class="dex" @click="$emit('dex')">生物圖鑑</button>
    </div>
  </div>
</template>

<style scoped>
.overlay {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  padding: 16px;
  background: rgba(30, 0, 10, 0.45);
}
.card {
  max-width: 380px;
  width: 100%;
  padding: 26px 22px;
  border-radius: 18px;
  background: rgba(4, 24, 40, 0.8);
  border: 1px solid rgba(255, 160, 170, 0.25);
  color: #e6f6ff;
  text-align: center;
}
h2 {
  margin: 0 0 18px;
}
.grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
  font-size: 20px;
  font-weight: 700;
}
.grid span {
  display: block;
  font-size: 12px;
  font-weight: 400;
  opacity: 0.7;
}
.best {
  margin: 16px 0;
  opacity: 0.85;
}
.again {
  width: 100%;
  padding: 14px;
  border: none;
  border-radius: 12px;
  font-size: 18px;
  font-weight: 700;
  color: #02202e;
  background: linear-gradient(#a5f3fc, #22d3ee);
  cursor: pointer;
}
.dex {
  margin-top: 10px;
  width: 100%;
  padding: 10px;
  border: 1px solid rgba(160, 230, 255, 0.3);
  border-radius: 12px;
  background: transparent;
  color: #cdeeff;
  font: inherit;
  font-size: 14px;
  cursor: pointer;
}
</style>
