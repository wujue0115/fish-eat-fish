<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue'
import type { Game } from '@/game/Game'
import { ZONES } from '@/game/sim/terrain'
import { SPECIES } from '@/game/sim/species'
import { useGameStore } from '@/stores/game'

const props = defineProps<{ game: Game; isTouch: boolean }>()
const store = useGameStore()
const sonar = useTemplateRef<HTMLCanvasElement>('sonar')

// 深度條用開根號的刻度：淺海分得細，最深的海溝也放得下
const MAX_DEPTH = 8000
const scale = (d: number) => Math.min(100, Math.sqrt(Math.max(0, d) / MAX_DEPTH) * 100)
const depthPct = computed(() => scale(store.hud.depth))
const zones = ZONES.map((z, i) => ({
  name: z.name,
  top: scale(z.top),
  bottom: scale(ZONES[i + 1]?.top ?? MAX_DEPTH),
}))

onMounted(() => props.game.setSonarCanvas(sonar.value))
onBeforeUnmount(() => props.game.setSonarCanvas(null))
const isDev = import.meta.env.DEV

// 吃到新魚種時在畫面上方提示幾秒
const toast = ref<{ name: string; id: number } | null>(null)
let toastTimer = 0
watch(
  () => store.discovery,
  (d) => {
    if (!d) return
    toast.value = { name: SPECIES[d.species]?.name ?? '', id: d.id }
    clearTimeout(toastTimer)
    toastTimer = window.setTimeout(() => (toast.value = null), 2800)
  },
)
onBeforeUnmount(() => clearTimeout(toastTimer))

// 受傷、中毒、麻痺的警告
const notice = ref<{ text: string; id: number } | null>(null)
let noticeTimer = 0
watch(
  () => store.notice,
  (n) => {
    if (!n) return
    notice.value = n
    clearTimeout(noticeTimer)
    noticeTimer = window.setTimeout(() => (notice.value = null), 2400)
  },
)
onBeforeUnmount(() => clearTimeout(noticeTimer))
</script>

<template>
  <div class="hud">
    <div class="vignette" :class="{ on: store.hud.threat }" />
    <div v-if="notice" :key="'hurt' + notice.id" class="hurt-flash" />
    <div v-if="toast" :key="toast.id" class="toast">
      <small>解鎖新魚種</small><b>{{ toast.name }}</b
      ><span>已收進圖鑑</span>
    </div>

    <div class="stats">
      <div class="big">{{ store.hud.size.toFixed(2) }}<small> m</small></div>
      <div class="depth-now">
        深度 <b>{{ Math.round(store.hud.depth) }}</b> m
        <span class="zone">{{ store.hud.cave ? '洞窟' : zones[store.hud.zone]?.name }}</span>
        <span class="biome">{{ store.hud.biome }}</span>
      </div>
      <div class="row clock">
        {{ store.hud.night ? '☾' : '☀' }} {{ store.hud.clock }}
        <small>{{ store.hud.night ? '夜行性生物出沒中' : '' }}</small>
      </div>
      <div class="row">分數 {{ store.hud.score.toLocaleString() }}</div>
      <div class="row">吃掉 {{ store.hud.kills }}</div>
      <div v-if="store.hud.shield" class="shield">保護中</div>
      <div v-if="store.hud.poison" class="status poison">中毒</div>
      <div v-if="store.hud.stun" class="status stun">麻痺</div>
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
    <div v-if="notice" :key="notice.id" class="notice">{{ notice.text }}</div>

    <div class="hp" :class="{ low: store.hud.hp < 0.3 }">
      <span>♥</span>
      <div class="track"><div class="fill" :style="{ width: store.hud.hp * 100 + '%' }" /></div>
    </div>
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
  /* 被追殺是黃色警示；受傷才閃紅色（hurt-flash） */
  box-shadow: inset 0 0 120px 30px rgba(255, 200, 40, 0.5);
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
.hurt-flash {
  position: absolute;
  inset: 0;
  box-shadow: inset 0 0 140px 40px rgba(255, 30, 50, 0.7);
  animation: hurt 0.7s ease-out both;
  pointer-events: none;
}
@keyframes hurt {
  0% {
    opacity: 1;
  }
  100% {
    opacity: 0;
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
.depth-now .biome {
  margin-left: 6px;
  padding: 1px 6px;
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.14);
  font-size: 0.85em;
}
.clock small {
  margin-left: 4px;
  font-size: 11px;
  opacity: 0.75;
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
.status {
  display: inline-block;
  margin: 6px 6px 0 0;
  padding: 1px 8px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 700;
}
.status.poison {
  background: rgba(150, 80, 230, 0.55);
  color: #f1e4ff;
}
.status.stun {
  background: rgba(60, 190, 240, 0.5);
  color: #eafcff;
}
.notice {
  position: absolute;
  top: calc(100px + env(safe-area-inset-top));
  left: 50%;
  transform: translateX(-50%);
  padding: 6px 16px;
  border-radius: 999px;
  background: rgba(120, 20, 30, 0.7);
  border: 1px solid rgba(255, 160, 160, 0.5);
  color: #ffe4e4;
  font-size: 14px;
  font-weight: 700;
  white-space: nowrap;
  animation: toast 2.4s ease-out both;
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
.toast {
  position: absolute;
  top: calc(16px + env(safe-area-inset-top));
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 16px;
  border-radius: 999px;
  background: rgba(4, 24, 40, 0.75);
  border: 1px solid rgba(255, 241, 194, 0.45);
  backdrop-filter: blur(6px);
  font-size: 13px;
  white-space: nowrap;
  /* 每次發現新魚種都會重新掛載，從頭播放：淡入、停留、淡出 */
  animation: toast 2.8s ease-out both;
}
.toast small {
  padding: 1px 8px;
  border-radius: 999px;
  background: #ffb35c;
  color: #0a1626;
  font-size: 11px;
  font-weight: 800;
}
.toast b {
  color: #fff1c2;
  font-size: 15px;
}
.toast span {
  opacity: 0.75;
}
@keyframes toast {
  0% {
    opacity: 0;
    transform: translate(-50%, -12px);
  }
  10%,
  85% {
    opacity: 1;
    transform: translate(-50%, 0);
  }
  100% {
    opacity: 0;
    transform: translate(-50%, -12px);
  }
}
.warn {
  position: absolute;
  top: calc(70px + env(safe-area-inset-top));
  left: 50%;
  transform: translateX(-50%);
  font-weight: 700;
  color: #fde68a;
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
.hp {
  position: absolute;
  left: 50%;
  bottom: calc(30px + env(safe-area-inset-bottom));
  transform: translateX(-50%);
  width: min(240px, 40vw);
  display: flex;
  align-items: center;
  gap: 6px;
  pointer-events: none;
}
.hp span {
  font-size: 13px;
  line-height: 1;
  color: #fb7185;
  margin-left: -19px;
}
.hp .track {
  flex: 1;
  height: 8px;
  border-radius: 4px;
  background: rgba(0, 0, 0, 0.35);
  overflow: hidden;
}
.hp .fill {
  height: 100%;
  background: #4ade80;
  transition: width 0.15s;
}
.hp.low .fill {
  background: #f43f5e;
  animation: hp-blink 0.6s infinite alternate;
}
@keyframes hp-blink {
  to {
    opacity: 0.45;
  }
}
.hint {
  position: absolute;
  bottom: calc(48px + env(safe-area-inset-bottom));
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
