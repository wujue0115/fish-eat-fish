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
      <div class="intro">
        <p class="kicker"><span class="live-dot" /> FISH EAT FISH <span class="edition">深海探索</span></p>
        <h1 class="title">深海獵食</h1>
        <p class="tag">從最小的魚開始，一口一口吃到深淵之王。</p>
      </div>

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

        <p class="group-label">本次旅程</p>
        <button type="button" class="loadout" @click="sheet = 'loadout'">
          <span class="lo-item">
            <small>形態</small><b>{{ loadoutForm.name }}</b>
          </span>
          <span class="lo-item">
            <small>出生地</small><b>{{ loadoutOrigin }}</b>
          </span>
          <span class="lo-change">更換<UiIcon name="chevron" :size="14" class="right" /></span>
        </button>

        <p class="group-label">探索紀錄</p>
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
    radial-gradient(ellipse 70% 65% at 50% 50%, rgba(4, 17, 26, 0.16), rgba(3, 12, 20, 0.74)),
    linear-gradient(90deg, rgba(0, 10, 18, 0.45), transparent 45%, rgba(0, 10, 18, 0.45));
}
.center {
  position: relative;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  width: min(460px, 100%);
  padding: 30px;
  border: 1px solid var(--line-2);
  border-radius: 18px;
  background: var(--glass-strong);
  box-shadow: 0 22px 70px rgba(0, 7, 15, 0.42);
  backdrop-filter: var(--blur);
  animation: rise-in 0.6s ease-out;
}
.intro { width: 100%; text-align: left; }
.kicker {
  margin: 0;
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.14em;
  color: var(--ink-2);
}
.live-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--accent); box-shadow: 0 0 0 3px rgba(237,179,42,.15); }
.edition { margin-left: auto; padding: 4px 8px; border: 1px solid var(--line); border-radius: 6px; letter-spacing: 0; color: var(--ink-3); }
.title {
  margin: 18px 0 0;
  font-family: var(--font-round);
  font-size: clamp(40px, 8vw, 58px);
  font-weight: 800;
  line-height: 1.15;
  letter-spacing: 0.02em;
  color: var(--ink);
}
.tag {
  margin: 8px 0 26px;
  font-size: 14px;
  color: var(--ink-2);
}
.actions {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 10px;
  width: 100%;
}
.start {
  min-height: 52px;
  font-size: 16px;
}
.group-label { align-self: start; margin: 12px 0 -4px; color: var(--ink-3); font-size: 11px; font-weight: 700; letter-spacing: .12em; }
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
  min-height: 62px;
  padding: 0 14px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: rgba(255,255,255,.04);
  color: var(--ink);
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.loadout:hover {
  border-color: var(--accent);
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
  color: var(--gold);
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
@media (max-width: 560px) {
  .menu { justify-content: flex-start; padding: calc(64px + var(--safe-t)) 12px calc(16px + var(--safe-b)); }
  .center { padding: 22px 18px; }
  .title { font-size: 42px; }
  .tag { margin-bottom: 16px; }
}
</style>
