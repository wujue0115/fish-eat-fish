<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, useTemplateRef } from 'vue'
import type { Game } from '@/game/Game'
import { ZONES } from '@/game/sim/terrain'
import { useGameStore } from '@/stores/game'

const props = defineProps<{ game: Game; isTouch: boolean }>()
const store = useGameStore()
const sonar = useTemplateRef<HTMLCanvasElement>('sonar')

const MAX_DEPTH = 1000
const depthPct = computed(() => Math.min(100, (store.hud.depth / MAX_DEPTH) * 100))
const zones = ZONES.map((z, i) => ({
  name: z.name,
  top: (z.top / MAX_DEPTH) * 100,
  bottom: ((ZONES[i + 1]?.top ?? MAX_DEPTH) / MAX_DEPTH) * 100,
}))

onMounted(() => props.game.setSonarCanvas(sonar.value))
onBeforeUnmount(() => props.game.setSonarCanvas(null))
const isDev = import.meta.env.DEV
</script>

<template>
  <div class="hud">
    <div class="vignette" :class="{ on: store.hud.threat }" />

    <div class="stats">
      <div class="big">{{ store.hud.size.toFixed(2) }}<small> m</small></div>
      <div class="depth-now">
        深度 <b>{{ Math.round(store.hud.depth) }}</b> m
        <span class="zone">{{ zones[store.hud.zone]?.name }}</span>
      </div>
      <div class="row">分數 {{ store.hud.score.toLocaleString() }}</div>
      <div class="row">吃掉 {{ store.hud.kills }}</div>
      <div v-if="store.hud.shield" class="shield">保護中</div>
      <div v-if="isDev" class="row fps">FPS {{ store.hud.fps }}</div>
    </div>

    <canvas ref="sonar" class="sonar" />

    <div class="depth">
      <div class="bar">
        <div
          v-for="(z, i) in zones"
          :key="z.name"
          class="band"
          :class="{ current: i === store.hud.zone }"
          :style="{ top: z.top + '%', height: z.bottom - z.top + '%' }"
        >
          <span>{{ z.name }}</span>
        </div>
        <div class="marker" :style="{ top: depthPct + '%' }" />
      </div>
      <div class="depth-label">{{ Math.round(store.hud.depth) }} m</div>
    </div>

    <div v-if="store.hud.threat" class="warn">⚠ 掠食者正在追你！</div>

    <div class="stamina" :class="{ low: store.hud.stamina < 0.25 }">
      <div class="fill" :style="{ width: store.hud.stamina * 100 + '%' }" />
    </div>

    <div v-if="!isTouch" class="hint">魚會朝滑鼠游過去 · 按住左鍵衝刺 · 也可以用 WASD ＋ Space</div>
  </div>
</template>

<style scoped>
.hud {
  position: absolute;
  inset: 0;
  pointer-events: none;
  color: #e6f6ff;
  text-shadow:
    0 1px 3px rgba(0, 20, 40, 0.8),
    0 0 8px rgba(0, 20, 40, 0.5);
}
.vignette {
  position: absolute;
  inset: 0;
  box-shadow: inset 0 0 120px 30px rgba(255, 40, 60, 0.55);
  opacity: 0;
  transition: opacity 0.3s;
}
.vignette.on {
  opacity: 1;
  animation: pulse 0.9s ease-in-out infinite;
}
@keyframes pulse {
  50% {
    opacity: 0.45;
  }
}
.stats {
  position: absolute;
  top: calc(12px + env(safe-area-inset-top));
  left: calc(14px + env(safe-area-inset-left));
}
.big {
  font-size: 30px;
  font-weight: 700;
  line-height: 1;
}
.big small {
  font-size: 15px;
  opacity: 0.8;
}
.depth-now {
  margin-top: 6px;
  font-size: 15px;
}
.depth-now b {
  font-size: 22px;
}
.depth-now .zone {
  margin-left: 6px;
  padding: 1px 8px;
  border-radius: 10px;
  font-size: 12px;
  background: rgba(0, 30, 60, 0.45);
}
.row {
  font-size: 13px;
  opacity: 0.9;
  margin-top: 4px;
}
.shield {
  margin-top: 6px;
  font-size: 12px;
  color: #a5f3fc;
}
.sonar {
  position: absolute;
  top: calc(12px + env(safe-area-inset-top));
  right: calc(12px + env(safe-area-inset-right));
  width: 120px;
  height: 120px;
}
.depth {
  position: absolute;
  top: 50%;
  left: calc(14px + env(safe-area-inset-left));
  transform: translateY(-50%);
}
.bar {
  position: relative;
  width: 8px;
  height: 200px;
  border-radius: 4px;
  background: linear-gradient(#3fa7d6, #0d3a5c 30%, #061d33 50%, #01050a);
  border: 1px solid rgba(200, 240, 255, 0.3);
}
.band {
  position: absolute;
  left: 14px;
  white-space: nowrap;
  font-size: 11px;
  opacity: 0.45;
}
.band.current {
  opacity: 1;
  font-weight: 700;
}
.marker {
  position: absolute;
  left: -4px;
  width: 16px;
  height: 3px;
  margin-top: -1px;
  background: #fff;
  border-radius: 2px;
  box-shadow: 0 0 6px #fff;
}
.depth-label {
  margin-top: 6px;
  font-size: 12px;
}
.warn {
  position: absolute;
  top: calc(70px + env(safe-area-inset-top));
  left: 50%;
  transform: translateX(-50%);
  font-weight: 700;
  color: #fecaca;
}
.stamina {
  position: absolute;
  left: 50%;
  bottom: calc(18px + env(safe-area-inset-bottom));
  transform: translateX(-50%);
  width: min(240px, 40vw);
  height: 6px;
  border-radius: 3px;
  background: rgba(0, 0, 0, 0.35);
  overflow: hidden;
}
.stamina .fill {
  height: 100%;
  background: #67e8f9;
}
.stamina.low .fill {
  background: #fb7185;
}
.hint {
  position: absolute;
  bottom: calc(34px + env(safe-area-inset-bottom));
  left: 50%;
  transform: translateX(-50%);
  font-size: 12px;
  opacity: 0.7;
  white-space: nowrap;
}
@media (max-height: 500px) {
  .depth {
    top: auto;
    bottom: calc(16px + env(safe-area-inset-bottom));
    transform: none;
  }
  .bar {
    height: 90px;
  }
  .band span {
    display: none;
  }
  .band.current span {
    display: inline;
  }
  .hint {
    display: none;
  }
}
@media (max-width: 640px) {
  .sonar {
    width: 96px;
    height: 96px;
  }
  .bar {
    height: 150px;
  }
}
</style>
