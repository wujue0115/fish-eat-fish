<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import type { RunSave } from '@/game/Game'
import { realLength } from '@/game/sim/species'
import { formOf } from '@/game/sim/forms'
import { ORIGIN_BY_ID } from '@/game/sim/origins'
import { useGameStore } from '@/stores/game'
import UiIcon from './UiIcon.vue'
import LoadoutPanel from './LoadoutPanel.vue'

const props = defineProps<{
  isTouch: boolean
  best: number
  error: string
  dexFound: number
  dexTotal: number
  /** 道具圖鑑、成就的進度。 */
  itemsFound: number
  itemsTotal: number
  achievementsDone: number
  achievementsTotal: number
  /** 上一局沒結束的存檔，有的話可以繼續。 */
  saved: RunSave | null
}>()
const emit = defineEmits<{
  start: []
  continue: []
  dex: []
  journal: [tab: 'items' | 'achievements' | 'lore']
}>()
const store = useGameStore()
const showLoadout = ref(false)
const loadoutText = computed(
  () =>
    `${formOf(store.loadout.form).name} · ${ORIGIN_BY_ID.get(store.loadout.origin)?.name ?? '珊瑚礁'}`,
)
const newForms = computed(() => store.unlockedForms.length - 1)

const savedText = computed(() => {
  const s = props.saved
  if (!s) return ''
  const len = realLength(s.size)
  const size = len < 1 ? `${Math.round(len * 100)} cm` : `${len.toFixed(2)} m`
  return `${formOf(s.form).name} · ${size} · 深 ${Math.round(Math.max(0, -s.y))} m · ${s.score.toLocaleString()} 分`
})

function onKey(e: KeyboardEvent): void {
  if (props.error) return
  if (e.code === 'Enter' || e.code === 'Space') {
    e.preventDefault()
    if (props.saved) emit('continue')
    else emit('start')
  }
}
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <div class="menu">
    <div class="shade" />

    <main class="center">
      <p class="kicker">FISH EAT FISH</p>
      <h1 class="title">深海獵食</h1>
      <p class="tag">從最小的魚開始，一口一口吃到深淵之王。</p>

      <p v-if="error" class="error glass">你的瀏覽器無法啟動 WebGL：{{ error }}</p>
      <template v-else>
        <template v-if="saved">
          <button class="btn btn-primary start" @click="emit('continue')">
            <UiIcon name="play" :size="18" fill />繼續潛水
          </button>
          <p class="saved num">{{ savedText }}</p>
          <button class="btn restart" @click="emit('start')">
            <UiIcon name="refresh" :size="16" />重新開始
          </button>
        </template>
        <button v-else class="btn btn-primary start" @click="emit('start')">
          <UiIcon name="play" :size="18" fill />開始潛水
        </button>
        <p v-if="!isTouch" class="enter">按 <kbd>Enter</kbd> {{ saved ? '繼續' : '開始' }}</p>

        <button
          type="button"
          class="btn loadout-chip"
          :class="{ on: showLoadout }"
          :aria-expanded="showLoadout"
          @click="showLoadout = !showLoadout"
        >
          <UiIcon name="compass" :size="16" />
          <span>{{ saved ? '新的一局' : '出發準備' }}：{{ loadoutText }}</span>
          <small v-if="newForms > 0" class="num">{{ newForms }} 種形態</small>
        </button>
        <div v-if="showLoadout" class="loadout-card glass">
          <LoadoutPanel />
        </div>

        <div class="row">
          <button class="btn dex" @click="emit('dex')">
            <UiIcon name="book" :size="18" />
            <span>生物圖鑑</span>
            <span class="progress">
              <i :style="{ width: (dexFound / dexTotal) * 100 + '%' }" />
            </span>
            <span class="num count"
              >{{ dexFound }}<small>/{{ dexTotal }}</small></span
            >
          </button>
          <button class="btn dex" @click="emit('journal', 'items')">
            <UiIcon name="sparkle" :size="18" />
            <span>道具圖鑑</span>
            <span class="num count"
              >{{ itemsFound }}<small>/{{ itemsTotal }}</small></span
            >
          </button>
          <button class="btn dex" @click="emit('journal', 'lore')">
            <UiIcon name="scroll" :size="18" />
            <span>傳說</span>
            <span class="num count">{{ store.record.lore.length }}<small>/12</small></span>
          </button>
          <button class="btn dex" @click="emit('journal', 'achievements')">
            <UiIcon name="trophy" :size="18" />
            <span>成就</span>
            <span class="progress">
              <i :style="{ width: (achievementsDone / achievementsTotal) * 100 + '%' }" />
            </span>
            <span class="num count"
              >{{ achievementsDone }}<small>/{{ achievementsTotal }}</small></span
            >
          </button>
        </div>
        <div v-if="best > 0" class="row best-row">
          <span class="best">
            <UiIcon name="trophy" :size="16" />
            最高分 <b class="num">{{ best.toLocaleString() }}</b>
          </span>
        </div>
      </template>
    </main>

    <footer v-if="!error" class="guide glass">
      <div class="tip">
        <span class="ico"><UiIcon name="fish" :size="18" /></span>
        <p><b>比你小的</b>碰到就能吃，吃越多長越大</p>
      </div>
      <div class="tip">
        <span class="ico warn"><UiIcon name="heart" :size="18" fill /></span>
        <p>大魚的<b>嘴</b>咬到你就完了，碰到身體只會輕輕彈開</p>
      </div>
      <div class="tip">
        <span class="ico dots"><i class="r" /><i class="y" /><i class="p" /></span>
        <p>
          發光的要小心：<b class="red">紅</b>吃得下你、<b class="yel">黃</b>會吃魚、<b class="pur"
            >紫</b
          >有毒
        </p>
      </div>
    </footer>
  </div>
</template>

<style scoped>
.menu {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: calc(24px + var(--safe-t)) calc(20px + var(--safe-r)) calc(20px + var(--safe-b))
    calc(20px + var(--safe-l));
  box-sizing: border-box;
  overflow: hidden auto;
}
/* 上下壓暗、中間透出海景，標題才讀得清楚 */
.shade {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background:
    radial-gradient(ellipse 60% 50% at 50% 42%, rgba(3, 20, 38, 0.55), transparent 70%),
    linear-gradient(rgba(2, 14, 28, 0.35), transparent 30%, transparent 70%, rgba(2, 14, 28, 0.5));
}
.center {
  position: relative;
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  animation: rise-in 0.6s ease-out;
}
.kicker {
  margin: 0;
  font-family: var(--font-round);
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.5em;
  margin-right: -0.5em;
  color: var(--aqua);
}
.title {
  margin: 6px 0 0;
  font-family: var(--font-round);
  font-size: clamp(56px, 11vw, 112px);
  font-weight: 900;
  line-height: 1.05;
  letter-spacing: 0.08em;
  margin-right: -0.08em;
  background: linear-gradient(180deg, #ffffff 10%, #ffe2b8 55%, #ffb35c 100%);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  filter: drop-shadow(0 6px 18px rgba(0, 20, 40, 0.55));
}
.tag {
  margin: 14px 0 30px;
  font-size: 16px;
  color: var(--ink-2);
  text-shadow: 0 1px 8px rgba(0, 0, 0, 0.4);
}
.start {
  min-width: 220px;
}
.enter {
  margin: 10px 0 0;
  font-size: 12px;
  color: var(--ink-3);
}
.row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 12px;
  margin-top: 22px;
}
.dex {
  gap: 10px;
}
.progress {
  width: 56px;
  height: 5px;
  border-radius: 3px;
  background: rgba(255, 255, 255, 0.16);
  overflow: hidden;
}
.progress i {
  display: block;
  height: 100%;
  background: var(--gold);
}
.best-row {
  margin-top: 14px;
}
.loadout-chip {
  margin-top: 14px;
  min-height: 40px;
  padding: 0 16px;
  font-size: 13.5px;
  gap: 8px;
}
.loadout-chip small {
  padding: 2px 8px;
  border-radius: 999px;
  background: rgba(255, 215, 106, 0.18);
  color: var(--gold);
  font-size: 11px;
}
.loadout-chip.on {
  border-color: var(--aqua);
}
.loadout-card {
  width: min(600px, 100%);
  margin-top: 10px;
  padding: 4px 18px 16px;
  box-sizing: border-box;
  animation: rise-in 0.25s ease-out;
}
.count {
  font-size: 14px;
  font-weight: 700;
}
.count small {
  font-weight: 500;
  color: var(--ink-3);
}
.saved {
  margin: 8px 0 0;
  font-size: 13px;
  color: var(--ink-2);
  text-shadow: 0 1px 3px rgba(0, 20, 40, 0.5);
}
.restart {
  margin-top: 10px;
  padding: 8px 16px;
  font-size: 14px;
  gap: 6px;
}
.best {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 14px;
  color: var(--ink-2);
}
.best b {
  color: var(--gold);
  font-size: 16px;
}
.error {
  max-width: 420px;
  padding: 14px 18px;
  color: #ffd0d0;
}

.guide {
  position: relative;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;
  width: min(860px, 100%);
  padding: 10px;
  box-shadow: none;
  animation: rise-in 0.8s ease-out;
}
.tip {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 6px 8px;
}
.tip p {
  margin: 0;
  font-size: 13px;
  line-height: 1.45;
  color: var(--ink-2);
  text-align: left;
}
.tip b {
  color: var(--ink);
}
.ico {
  flex: none;
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background: rgba(94, 230, 216, 0.14);
  color: var(--aqua);
}
.ico.warn {
  background: rgba(255, 107, 125, 0.14);
  color: #ff7a8a;
}
.ico.dots {
  display: flex;
  gap: 3px;
  justify-content: center;
  background: rgba(255, 255, 255, 0.08);
}
.dots i {
  width: 7px;
  height: 7px;
  border-radius: 50%;
}
.dots .r {
  background: #ff3b3b;
  box-shadow: 0 0 8px #ff3b3b;
}
.dots .y {
  background: #ffc21a;
  box-shadow: 0 0 8px #ffc21a;
}
.dots .p {
  background: #b04dff;
  box-shadow: 0 0 8px #b04dff;
}
b.red {
  color: #ff6b6b;
}
b.yel {
  color: #ffc21a;
}
b.pur {
  color: var(--poison);
}

@media (max-width: 640px) {
  .guide {
    grid-template-columns: 1fr;
    gap: 0;
    padding: 6px;
  }
  .tag {
    font-size: 14px;
    margin-bottom: 26px;
  }
}
@media (max-height: 520px) {
  .guide {
    display: none;
  }
  .tag {
    margin: 8px 0 16px;
  }
  .row {
    margin-top: 12px;
  }
}
</style>
