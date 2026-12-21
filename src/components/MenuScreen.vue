<script setup lang="ts">
import { lengthDisplay } from '@/game/sim/growth'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import type { RunSave } from '@/game/Game'
import { realLength } from '@/game/sim/species'
import { formOf } from '@/game/sim/forms'
import { ORIGIN_BY_ID } from '@/game/sim/origins'
import { useGameStore } from '@/stores/game'
import UiIcon from './UiIcon.vue'
import BrandMark from './BrandMark.vue'
import LoadoutPanel from './LoadoutPanel.vue'
import UiSheet from './UiSheet.vue'
import HowToPlay from './HowToPlay.vue'
import ShopPanel from './ShopPanel.vue'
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
const sheet = ref<'loadout' | 'howto' | 'shop' | null>(null)
const formCount = computed(() => store.unlockedForms.length)
const loadoutForm = computed(() => formOf(store.loadout.form))
const loadoutOrigin = computed(() => ORIGIN_BY_ID.get(store.loadout.origin)?.name ?? '珊瑚礁')

const savedText = computed(() => {
  const s = props.saved
  if (!s) return ''
  const { value, unit } = lengthDisplay(realLength(s.size))
  const size = value + (unit === 'cm' ? ' cm' : ' m')
  return `${formOf(s.form).name} · ${size} · 深 ${Math.round(Math.max(0, -s.y))} m · ${s.score.toLocaleString()} 分`
})

function onKey(e: KeyboardEvent): void {
  if (
    document.querySelector('dialog[open]') ||
    props.error ||
    sheet.value ||
    (e.target instanceof Element && e.target.closest('button'))
  )
    return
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
        <BrandMark class="emblem" />
        <p class="kicker">FISH EAT FISH</p>
        <h1 class="title">深海獵食</h1>
        <p class="tag">吃掉小魚，避開大魚，探索更深的海域。</p>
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

        <button type="button" class="loadout" @click="sheet = 'loadout'">
          <span class="lo-item">
            <small>{{ saved ? '下一局形態' : '形態' }}</small
            ><b>{{ loadoutForm.name }}</b>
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
          <button class="btn" @click="sheet = 'shop'">
            <UiIcon name="pearl" :size="18" />商店
            <small class="num">{{ store.record.pearls.toLocaleString() }}</small>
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
        <div class="selection">
          <span>{{ loadoutForm.name }} · {{ loadoutOrigin }}</span>
          <button class="btn btn-primary" @click="sheet = null">完成</button>
        </div>
      </template>
    </UiSheet>
    <UiSheet v-if="sheet === 'shop'" title="商店" @close="sheet = null">
      <ShopPanel />
      <template #footer>
        <div class="selection">
          <span v-if="store.record.supplies.length"
            >下一局帶著 {{ store.record.supplies.length }} 份補給</span
          >
          <span v-else />
          <button class="btn btn-primary" @click="sheet = null">完成</button>
        </div>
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
  overflow: auto;
  display: flex;
  padding: calc(64px + var(--safe-t)) calc(18px + var(--safe-r)) calc(46px + var(--safe-b))
    calc(18px + var(--safe-l));
}
.shade {
  position: fixed;
  inset: 0;
}
.shade {
  pointer-events: none;
  background:
    radial-gradient(ellipse at 50% 26%, rgb(var(--md-surface-rgb) / 0.42), transparent 65%),
    linear-gradient(
      180deg,
      rgb(var(--md-surface-rgb) / 0.3),
      rgb(var(--md-surface-rgb) / 0.12) 45%,
      rgb(var(--md-surface-rgb) / 0.55) 85%,
      rgb(var(--md-surface-rgb) / 0.75)
    );
}
.center {
  position: relative;
  margin: auto;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  align-items: center;
  width: 100%;
  min-height: min(100%, 780px);
  gap: clamp(32px, 10vh, 130px);
  text-align: center;
}
.intro {
  color: var(--md-on-surface);
  text-shadow: 0 2px 14px rgb(var(--md-scrim-rgb) / 0.6);
}
.emblem {
  width: clamp(104px, 19vh, 176px);
  margin: auto;
  filter: drop-shadow(0 6px 10px rgb(var(--md-scrim-rgb) / 0.45));
  animation: bob 4s var(--md-ease-standard) infinite alternate;
}
.kicker {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 14px;
  font-family: var(--font-brand);
  font-size: var(--md-label-l);
  font-weight: 800;
  letter-spacing: 0.32em;
  color: var(--md-primary);
  margin: 12px 0 6px;
}
.kicker::before,
.kicker::after {
  content: '';
  height: 1px;
  width: 36px;
  background: rgb(var(--md-primary-rgb) / 0.6);
}
.title {
  margin: 0;
  font-family: var(--font-brand);
  font-size: clamp(var(--md-display-s), min(15vw, 11vh), 104px);
  font-weight: 900;
  line-height: 1.15;
  letter-spacing: 0.06em;
  text-indent: 0.06em;
  text-shadow:
    0 4px 0 rgb(var(--md-surface-rgb) / 0.55),
    0 10px 28px rgb(var(--md-scrim-rgb) / 0.55);
}
.tag {
  margin: 12px 0 0;
  font-weight: 500;
  font-size: clamp(var(--md-body-m), 3.6vw, var(--md-body-l));
  color: var(--md-on-surface-variant);
}
.actions {
  width: min(100%, 380px);
  display: grid;
  gap: 10px;
}
.start {
  font-size: var(--md-title-l);
  min-height: 64px;
  letter-spacing: 0.08em;
  box-shadow: var(--md-elevation-3);
  margin-bottom: 4px;
}
.links {
  display: grid;
  grid-template-columns: 1.2fr 1.1fr 1fr;
  gap: 8px;
}
.links .btn,
.btn-quiet,
.loadout {
  border-radius: var(--md-shape-lg);
  min-height: 48px;
  padding: 0 10px;
  white-space: nowrap;
}
.links small {
  font-size: var(--md-label-m);
  color: var(--md-on-surface-variant);
}
.loadout {
  display: flex;
  align-items: center;
  text-align: left;
  gap: 18px;
  padding: 9px 16px;
  border: 1px solid var(--md-glass-border);
  background: var(--md-glass);
  color: var(--md-on-surface);
  backdrop-filter: var(--md-blur);
  -webkit-backdrop-filter: var(--md-blur);
  cursor: pointer;
  transition: border-color var(--md-dur-short) var(--md-ease-effects);
}
.loadout:hover {
  border-color: var(--md-primary);
}
.lo-item {
  display: grid;
  gap: 2px;
  font-size: var(--md-body-m);
}
.lo-item small,
.sheet-note {
  color: var(--ink-2);
}
.lo-change {
  margin-left: auto;
  color: var(--md-primary);
  font-weight: 600;
  display: flex;
  align-items: center;
  font-size: var(--md-body-m);
}
.right {
  rotate: -90deg;
}
.saved,
.best,
.enter {
  margin: 0;
  font-size: var(--md-body-m);
  color: var(--md-on-surface);
  text-shadow: 0 1px 6px rgb(var(--md-scrim-rgb) / 0.8);
}
.best b {
  color: var(--md-primary);
}
@keyframes bob {
  to {
    transform: translateY(-6px) rotate(-2deg);
  }
}
.error {
  padding: 16px;
}
@media (max-height: 650px) {
  .menu {
    padding-block: calc(20px + var(--safe-t)) calc(18px + var(--safe-b));
  }
  .emblem {
    width: 90px;
  }
  .center {
    gap: 24px;
  }
}
@media (min-width: 560px) and (max-height: 550px) {
  .menu {
    padding: calc(14px + var(--safe-t)) calc(76px + var(--safe-r)) calc(14px + var(--safe-b))
      calc(14px + var(--safe-l));
  }
  .center {
    display: grid;
    grid-template-columns: 1fr 1.2fr;
    max-width: 850px;
    gap: 16px;
  }
  .title {
    font-size: clamp(34px, 7vw, 58px);
  }
  .actions {
    gap: 6px;
  }
  .start {
    min-height: 46px;
  }
  .links .btn,
  .btn-quiet,
  .loadout {
    min-height: 42px;
    padding: 4px;
    gap: 4px;
  }
  .enter {
    display: none;
  }
}
.sheet-note {
  margin: 0 0 12px;
  font-size: var(--md-body-m);
}
.selection {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: var(--md-body-m);
  border-top: 1px solid var(--line);
  padding-top: 8px;
}
.selection button {
  flex: none;
  min-height: 44px;
  padding: 0 20px;
}
</style>
