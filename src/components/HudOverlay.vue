<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue'
import type { Game } from '@/game/Game'
import { ZONES } from '@/game/sim/terrain'
import { SPECIES } from '@/game/sim/species'
import { useGameStore } from '@/stores/game'
import UiIcon from './UiIcon.vue'

const props = defineProps<{ game: Game; isTouch: boolean }>()
const store = useGameStore()
const sonar = useTemplateRef<HTMLCanvasElement>('sonar')
const isDev = import.meta.env.DEV

// 深度計用開根號的刻度：淺海分得細，最深的海溝也放得下
const MAX_DEPTH = 8000
const scale = (d: number) => Math.min(100, Math.sqrt(Math.max(0, d) / MAX_DEPTH) * 100)
const depthPct = computed(() => scale(store.hud.depth))
const ticks = ZONES.slice(1).map((z) => scale(z.top))
const zoneName = computed(() =>
  store.hud.cave ? '洞窟' : (ZONES[store.hud.zone]?.name ?? ZONES[0]!.name),
)

onMounted(() => props.game.setSonarCanvas(sonar.value))
onBeforeUnmount(() => props.game.setSonarCanvas(null))

// 操作說明只在開局時顯示幾秒
const showHint = ref(true)
const hintTimer = window.setTimeout(() => (showHint.value = false), 9000)
onBeforeUnmount(() => clearTimeout(hintTimer))

// 吃到新物種時在畫面上方提示幾秒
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

// 受傷、中毒、麻痺等提示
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
  <div class="hud" :class="{ touch: isTouch }">
    <div class="vignette" :class="{ on: store.hud.threat, low: store.hud.hp < 0.3 }" />
    <div v-if="notice" :key="'flash' + notice.id" class="hurt-flash" />

    <!-- 左上：狀態卡 -->
    <section class="status glass">
      <div class="size">
        <span class="num">{{ store.hud.size.toFixed(2) }}</span
        ><small>m</small>
      </div>
      <div class="bar hp" :class="{ low: store.hud.hp < 0.3 }" title="血量">
        <UiIcon name="heart" :size="13" fill />
        <div class="track"><i :style="{ width: store.hud.hp * 100 + '%' }" /></div>
      </div>
      <div class="bar stamina" :class="{ low: store.hud.stamina < 0.25 }" title="體力（衝刺）">
        <UiIcon name="bolt" :size="13" fill />
        <div class="track"><i :style="{ width: store.hud.stamina * 100 + '%' }" /></div>
      </div>
      <div class="meta">
        <span class="chip"
          ><UiIcon name="depth" :size="12" /><b class="num">{{ Math.round(store.hud.depth) }}</b>
          m</span
        >
        <span class="chip">{{ zoneName }}</span>
        <span v-if="store.hud.biome" class="chip">{{ store.hud.biome }}</span>
        <span class="chip" :class="{ night: store.hud.night }"
          ><UiIcon :name="store.hud.night ? 'moon' : 'sun'" :size="12" /><span class="num">{{
            store.hud.clock
          }}</span></span
        >
      </div>
      <div class="score">
        <span title="分數"
          ><UiIcon name="trophy" :size="13" /><b class="num">{{
            store.hud.score.toLocaleString()
          }}</b></span
        >
        <span title="吃掉"
          ><UiIcon name="fish" :size="13" /><b class="num">{{ store.hud.kills }}</b></span
        >
        <span v-if="isDev" class="fps num">{{ store.hud.fps }} fps</span>
      </div>
      <div v-if="store.hud.shield || store.hud.poison || store.hud.stun" class="effects">
        <span v-if="store.hud.shield" class="chip fx shield"
          ><UiIcon name="shield" :size="12" />保護中</span
        >
        <span v-if="store.hud.poison" class="chip fx poison">中毒</span>
        <span v-if="store.hud.stun" class="chip fx stun">麻痺</span>
      </div>
    </section>

    <!-- 右上：雷達 -->
    <canvas ref="sonar" class="sonar" />

    <!-- 左側：深度計 -->
    <div class="gauge" aria-hidden="true">
      <div class="rail">
        <i v-for="t in ticks" :key="t" class="tick" :style="{ top: t + '%' }" />
        <div class="marker" :style="{ top: depthPct + '%' }">
          <span>{{ zoneName }}</span>
        </div>
      </div>
    </div>

    <!-- 上方中間：提示 -->
    <div class="center-stack">
      <div v-if="store.hud.threat" class="pill danger">
        <UiIcon name="warn" :size="16" />掠食者正在追你
      </div>
      <div v-if="notice" :key="notice.id" class="pill">{{ notice.text }}</div>
      <div v-if="toast" :key="'t' + toast.id" class="pill discover">
        <UiIcon name="sparkle" :size="16" fill />
        <span><small>新物種收錄</small>{{ toast.name }}</span>
      </div>
    </div>

    <div v-if="!isTouch && showHint" class="hint glass">
      <span>魚會朝滑鼠游過去</span>
      <span><kbd>左鍵</kbd> 或 <kbd>Space</kbd> 衝刺</span>
      <span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> 也能操作</span>
    </div>
  </div>
</template>

<style scoped>
.hud {
  position: absolute;
  inset: 0;
  pointer-events: none;
  color: var(--ink);
}

/* 被追時畫面邊緣泛紅；血量低時更明顯 */
.vignette {
  position: absolute;
  inset: 0;
  opacity: 0;
  transition: opacity 0.4s;
  background: radial-gradient(ellipse at center, transparent 55%, rgba(255, 40, 60, 0.38));
}
.vignette.on {
  opacity: 1;
  animation: throb 1.1s ease-in-out infinite;
}
.vignette.low {
  opacity: 0.8;
}
@keyframes throb {
  50% {
    opacity: 0.55;
  }
}
.hurt-flash {
  position: absolute;
  inset: 0;
  background: radial-gradient(ellipse at center, transparent 40%, rgba(255, 60, 60, 0.35));
  animation: flash 0.5s ease-out forwards;
}
@keyframes flash {
  to {
    opacity: 0;
  }
}

/* 狀態卡 */
.status {
  position: absolute;
  top: calc(14px + var(--safe-t));
  left: calc(14px + var(--safe-l));
  width: 214px;
  padding: 12px 14px 12px;
  display: flex;
  flex-direction: column;
  gap: 7px;
  box-shadow: none;
}
.size {
  display: flex;
  align-items: baseline;
  gap: 4px;
  line-height: 1;
}
.size .num {
  font-size: 32px;
  font-weight: 800;
  letter-spacing: -0.01em;
}
.size small {
  font-size: 14px;
  color: var(--ink-2);
  font-weight: 600;
}
.bar {
  display: flex;
  align-items: center;
  gap: 7px;
}
.bar .track {
  flex: 1;
  height: 7px;
  border-radius: 4px;
  background: rgba(255, 255, 255, 0.12);
  overflow: hidden;
}
.bar i {
  display: block;
  height: 100%;
  border-radius: inherit;
  transition: width 0.2s ease;
}
.hp {
  color: #ff7a8a;
}
.hp i {
  background: linear-gradient(90deg, #ff6b7d, #ff9d6b);
}
.hp.low i {
  animation: blink 0.6s infinite alternate;
}
@keyframes blink {
  to {
    opacity: 0.4;
  }
}
.stamina {
  color: var(--aqua);
}
.stamina .track {
  height: 5px;
}
.stamina i {
  background: linear-gradient(90deg, #3fc9e8, var(--aqua));
}
.stamina.low i {
  background: #ffb35c;
}
.meta,
.effects {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
.meta .chip b {
  font-weight: 700;
  color: var(--ink);
}
.chip.night {
  color: #c9d4ff;
}
.score {
  display: flex;
  gap: 14px;
  font-size: 13px;
  color: var(--ink-2);
}
.score span {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
.score b {
  color: var(--ink);
  font-weight: 700;
}
.fps {
  margin-left: auto;
  font-size: 11px;
  color: var(--ink-3);
}
.fx.shield {
  color: var(--aqua);
  border-color: rgba(94, 230, 216, 0.4);
}
.fx.poison {
  color: var(--poison);
  border-color: rgba(197, 139, 255, 0.45);
}
.fx.stun {
  color: var(--gold);
  border-color: rgba(255, 215, 106, 0.45);
}

/* 雷達 */
.sonar {
  position: absolute;
  top: calc(14px + var(--safe-t));
  right: calc(14px + var(--safe-r));
  width: 124px;
  height: 124px;
  border-radius: 50%;
}

/* 深度計：一條細細的漸層軌道，刻度是各水層的分界，只標出現在的水層 */
.gauge {
  position: absolute;
  left: calc(22px + var(--safe-l));
  top: 50%;
  height: 34vh;
  transform: translateY(-20%);
}
.rail {
  position: relative;
  width: 4px;
  height: 100%;
  border-radius: 2px;
  background: linear-gradient(#7fe3ff, #2c7fc0 30%, #19306e 60%, #07081c);
  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.2);
}
.tick {
  position: absolute;
  left: -3px;
  width: 10px;
  height: 1px;
  background: rgba(255, 255, 255, 0.45);
}
.marker {
  position: absolute;
  left: -4px;
  width: 12px;
  height: 12px;
  margin-top: -6px;
  border-radius: 50%;
  background: var(--ink);
  box-shadow: 0 0 0 3px rgba(255, 255, 255, 0.2);
  transition: top 0.3s ease;
}
.marker span {
  position: absolute;
  left: 18px;
  top: 50%;
  transform: translateY(-50%);
  font-size: 12px;
  font-weight: 600;
  color: var(--ink-2);
  white-space: nowrap;
  text-shadow: 0 1px 4px rgba(0, 0, 0, 0.5);
}

/* 上方中間的提示 */
.center-stack {
  position: absolute;
  top: calc(16px + var(--safe-t));
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  width: max-content;
  max-width: calc(100vw - 520px);
}
.pill {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 9px 16px;
  border-radius: 999px;
  background: var(--glass-strong);
  border: 1px solid var(--line);
  backdrop-filter: var(--blur);
  -webkit-backdrop-filter: var(--blur);
  font-size: 14px;
  font-weight: 600;
  animation: pop-in 0.25s ease-out;
}
@keyframes pop-in {
  from {
    opacity: 0;
    transform: translateY(-8px) scale(0.96);
  }
}
.pill.danger {
  color: #ffd0d0;
  border-color: rgba(255, 107, 107, 0.5);
  background: rgba(70, 10, 20, 0.75);
}
.pill.discover {
  color: var(--gold);
  border-color: rgba(255, 215, 106, 0.45);
}
.pill.discover span {
  display: flex;
  flex-direction: column;
  line-height: 1.25;
  color: var(--ink);
  font-size: 15px;
}
.pill.discover small {
  font-size: 11px;
  color: var(--gold);
  letter-spacing: 0.1em;
}

.hint {
  position: absolute;
  left: 50%;
  bottom: calc(18px + var(--safe-b));
  transform: translateX(-50%);
  display: flex;
  gap: 16px;
  padding: 8px 16px;
  border-radius: 999px;
  font-size: 12px;
  color: var(--ink-2);
  white-space: nowrap;
  box-shadow: none;
  animation: rise-in 0.4s ease-out;
}
.hint span {
  display: inline-flex;
  align-items: center;
  gap: 3px;
}

/* 手機：卡片縮小，深度計移到雷達下面，提示排在方向圈的範圍上方 */
@media (max-width: 640px) {
  .status {
    top: calc(10px + var(--safe-t));
    left: calc(10px + var(--safe-l));
    width: 168px;
    padding: 10px 11px;
    gap: 6px;
  }
  .size .num {
    font-size: 26px;
  }
  .sonar {
    top: calc(10px + var(--safe-t));
    right: calc(10px + var(--safe-r));
    width: 96px;
    height: 96px;
  }
  .center-stack {
    top: auto;
    bottom: calc(43vh + 8px);
    max-width: calc(100vw - 24px);
  }
  .gauge {
    left: auto;
    right: calc(18px + var(--safe-r));
    top: calc(170px + var(--safe-t));
    height: 20vh;
    transform: none;
  }
  .marker span {
    left: auto;
    right: 18px;
  }
}
@media (max-height: 500px) {
  .gauge {
    display: none;
  }
  .status .score {
    display: none;
  }
  .center-stack {
    top: calc(10px + var(--safe-t));
    bottom: auto;
    max-width: calc(100vw - 440px);
  }
}
</style>
