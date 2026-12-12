<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import type { RunSave } from '@/game/Game'
import { realLength } from '@/game/sim/species'
import { formOf } from '@/game/sim/forms'
import { ORIGIN_BY_ID } from '@/game/sim/origins'
import { useGameStore } from '@/stores/game'
import UiIcon from './UiIcon.vue'
import LoadoutPanel from './LoadoutPanel.vue'
import UiSheet from './UiSheet.vue'
import HowToPlay from './HowToPlay.vue'
import type { CollectionTab } from './CollectionNav.vue'

const props = defineProps<{
  isTouch: boolean
  best: number
  error: string
  dexFound: number
  dexTotal: number
  /** 上一局沒結束的存檔，有的話可以繼續。 */
  saved: RunSave | null
}>()
const emit = defineEmits<{
  start: []
  continue: []
  collection: [tab: CollectionTab]
}>()
const store = useGameStore()
/** 開著的小視窗：選形態與出生地、怎麼玩。第一次玩（沒有最高分）先看怎麼玩。 */
const sheet = ref<'loadout' | 'howto' | null>(
  props.best <= 0 && !props.saved && props.dexFound === 0 ? 'howto' : null,
)
const formCount = computed(() => store.unlockedForms.length)
const loadoutForm = computed(() => formOf(store.loadout.form))
const loadoutOrigin = computed(() => ORIGIN_BY_ID.get(store.loadout.origin)?.name ?? '珊瑚礁')

const savedText = computed(() => {
  const s = props.saved
  if (!s) return ''
  const len = realLength(s.size)
  const size = len < 1 ? `${Math.round(len * 100)} cm` : `${len.toFixed(2)} m`
  return `${formOf(s.form).name} · ${size} · 深 ${Math.round(Math.max(0, -s.y))} m · ${s.score.toLocaleString()} 分`
})

function onKey(e: KeyboardEvent): void {
  if (props.error || sheet.value) return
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
      <div v-else class="actions">
        <template v-if="saved">
          <button class="btn btn-primary start" @click="emit('continue')">
            <UiIcon name="play" :size="20" fill />繼續潛水
          </button>
          <p class="saved num">{{ savedText }}</p>
          <button class="btn btn-quiet" @click="emit('start')">
            <UiIcon name="refresh" :size="16" />重新開始一局
          </button>
        </template>
        <button v-else class="btn btn-primary start" @click="emit('start')">
          <UiIcon name="play" :size="20" fill />開始潛水
        </button>

        <!-- 這一局的形態與出生地：一行說明，點了才打開選擇 -->
        <button type="button" class="loadout" @click="sheet = 'loadout'">
          <span class="lo-item">
            <small>形態</small><b>{{ loadoutForm.name }}</b>
          </span>
          <span class="lo-item">
            <small>出生地</small><b>{{ loadoutOrigin }}</b>
          </span>
          <span class="lo-change">更換<UiIcon name="chevron" :size="14" class="right" /></span>
        </button>

        <div class="links">
          <button class="btn" @click="emit('collection', 'dex')">
            <UiIcon name="book" :size="18" />收藏
            <small class="num">{{ dexFound }}/{{ dexTotal }}</small>
          </button>
          <button class="btn" @click="sheet = 'howto'">
            <UiIcon name="help" :size="18" />怎麼玩
          </button>
        </div>

        <p v-if="best > 0" class="best">
          最高分 <b class="num">{{ best.toLocaleString() }}</b>
        </p>
        <p v-if="!isTouch" class="enter">按 <kbd>Enter</kbd> {{ saved ? '繼續' : '開始' }}</p>
      </div>
    </main>

    <UiSheet v-if="sheet === 'loadout'" title="選擇形態與出生地" wide @close="sheet = null">
      <p class="sheet-note">
        已解鎖 {{ formCount }} 種形態。{{ saved ? '從「重新開始一局」生效。' : '' }}
      </p>
      <LoadoutPanel />
      <template #footer>
        <button class="btn btn-primary" @click="sheet = null">完成</button>
      </template>
    </UiSheet>
    <UiSheet v-if="sheet === 'howto'" title="怎麼玩" @close="sheet = null">
      <HowToPlay :is-touch="isTouch" />
      <template #footer>
        <button class="btn btn-primary" @click="sheet = null">知道了</button>
      </template>
    </UiSheet>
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
  padding: calc(24px + var(--safe-t)) calc(20px + var(--safe-r)) calc(24px + var(--safe-b))
    calc(20px + var(--safe-l));
  box-sizing: border-box;
  overflow: hidden auto;
}
/* 中間壓暗，標題和按鈕才讀得清楚 */
.shade {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background:
    radial-gradient(ellipse 70% 60% at 50% 48%, rgba(3, 20, 38, 0.6), transparent 75%),
    linear-gradient(rgba(2, 14, 28, 0.3), transparent 30%, transparent 70%, rgba(2, 14, 28, 0.45));
}
.center {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  width: min(420px, 100%);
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
.actions {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 12px;
  width: 100%;
}
.start {
  min-height: 60px;
  font-size: 20px;
}
.btn-quiet {
  align-self: center;
  min-height: 36px;
  padding: 0 14px;
  border-color: transparent;
  background: none;
  font-size: 14px;
  color: var(--ink-2);
  gap: 6px;
}
.saved {
  margin: -4px 0 0;
  font-size: 13px;
  color: var(--ink-2);
}
.loadout {
  display: flex;
  align-items: center;
  gap: 16px;
  min-height: 56px;
  padding: 0 16px;
  border: 1px solid var(--line-2);
  border-radius: 16px;
  background: rgba(6, 26, 44, 0.55);
  color: var(--ink);
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.loadout:hover {
  border-color: var(--aqua);
}
.lo-item {
  display: flex;
  flex-direction: column;
  line-height: 1.25;
}
.lo-item small {
  font-size: 11.5px;
  color: var(--ink-3);
}
.lo-item b {
  font-size: 15px;
}
.lo-change {
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  gap: 2px;
  font-size: 13px;
  font-weight: 700;
  color: var(--aqua);
}
.right {
  rotate: -90deg;
}
.links {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}
.links .btn {
  gap: 8px;
}
.links small {
  font-size: 12px;
  color: var(--ink-3);
}
.best {
  margin: 4px 0 0;
  font-size: 14px;
  color: var(--ink-2);
}
.best b {
  color: var(--gold);
  font-size: 16px;
}
.enter {
  margin: 0;
  font-size: 12px;
  color: var(--ink-3);
}
.enter kbd {
  padding: 0 5px;
  border: 1px solid var(--line-2);
  border-radius: 4px;
  font: inherit;
}
.error {
  max-width: 420px;
  padding: 14px 18px;
  color: #ffd0d0;
}
.sheet-note {
  margin: 0 0 4px;
  font-size: 13px;
  color: var(--ink-3);
}
@media (max-height: 560px) {
  .tag {
    margin: 6px 0 14px;
  }
  .title {
    font-size: 48px;
  }
}
</style>
