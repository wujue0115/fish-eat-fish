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
        <p class="tagline">吃掉小魚，避開大魚，探索更深的海域。</p>
      </div>

      <p v-if="error" class="error glass">你的瀏覽器無法啟動 WebGL：{{ error }}</p>
      <div v-else class="actions">
        <template v-if="saved">
          <button class="btn btn-filled btn-m start" @click="emit('continue')">
            <UiIcon name="play" :size="24" fill />繼續潛水
          </button>
          <p class="saved num">{{ savedText }}</p>
          <button class="btn btn-elevated" @click="emit('start')">
            <UiIcon name="refresh" />重新開始一局
          </button>
        </template>
        <button v-else class="btn btn-filled btn-m start" @click="emit('start')">
          <UiIcon name="play" :size="24" fill />開始潛水
        </button>

        <button type="button" class="loadout card-btn" @click="sheet = 'loadout'">
          <span class="lo-item">
            <small>{{ saved ? '下一局形態' : '形態' }}</small
            ><b>{{ loadoutForm.name }}</b>
          </span>
          <span class="lo-item">
            <small>出生地</small><b>{{ loadoutOrigin }}</b>
          </span>
          <span class="lo-change">更換<UiIcon name="chevron" :size="18" class="right" /></span>
        </button>

        <div class="links">
          <button class="btn btn-elevated" @click="emit('collection', 'dex')">
            <UiIcon name="book" />收藏
            <small class="num">{{ dexFound }}/{{ dexTotal }}</small>
          </button>
          <button class="btn btn-elevated" @click="sheet = 'shop'">
            <UiIcon name="pearl" />商店
            <small class="num">{{ store.record.pearls.toLocaleString() }}</small>
          </button>
          <button class="btn btn-elevated" @click="sheet = 'howto'">
            <UiIcon name="help" />怎麼玩
          </button>
        </div>

        <p v-if="best > 0" class="best">
          最高分 <b class="num">{{ best.toLocaleString() }}</b>
        </p>
        <p v-if="!isTouch" class="enter">按 <kbd>Enter</kbd> {{ saved ? '繼續' : '開始' }}</p>
      </div>
    </main>

    <UiSheet v-if="sheet === 'loadout'" title="選擇形態與出生地" @close="sheet = null">
      <p class="sheet-note">
        已解鎖 {{ formCount }} 種形態。{{ saved ? '從「重新開始一局」生效。' : '' }}
      </p>
      <LoadoutPanel />
    </UiSheet>
    <UiSheet v-if="sheet === 'shop'" title="商店" @close="sheet = null">
      <ShopPanel />
    </UiSheet>
    <UiSheet v-if="sheet === 'howto'" title="怎麼玩" action="知道了" @close="sheet = null">
      <HowToPlay :is-touch="isTouch" />
    </UiSheet>
  </div>
</template>

<style scoped>
.menu {
  position: absolute;
  inset: 0;
  overflow: auto;
  display: flex;
  padding: calc(72px + var(--safe-t)) calc(16px + var(--safe-r)) calc(48px + var(--safe-b))
    calc(16px + var(--safe-l));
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
  gap: clamp(32px, 10vh, 128px);
  text-align: center;
}
.intro {
  color: var(--md-on-surface);
  text-shadow: 0 2px 14px rgb(var(--md-scrim-rgb) / 0.6);
}
.emblem {
  width: clamp(96px, 19vh, 176px);
  margin: 0 auto var(--md-space-4);
  filter: drop-shadow(0 6px 10px rgb(var(--md-scrim-rgb) / 0.45));
  animation: bob 4s var(--md-ease-standard) infinite alternate;
}
.kicker {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--md-space-3);
  margin: 0 0 var(--md-space-2);
  font: var(--md-type-label-l-em);
  letter-spacing: 0.32em;
  text-indent: 0.32em;
  color: var(--md-primary);
}
.kicker::before,
.kicker::after {
  content: '';
  height: 1px;
  width: 32px;
  background: rgb(var(--md-primary-rgb) / 0.6);
}
/* Display large, emphasised: the one place the expressive weight shows */
.title {
  margin: 0;
  font-family: var(--font-brand);
  font-size: clamp(var(--md-display-s), min(15vw, 11vh), 104px);
  font-weight: 900;
  line-height: 1.12;
  letter-spacing: 0.06em;
  text-indent: 0.06em;
  text-shadow:
    0 4px 0 rgb(var(--md-surface-rgb) / 0.55),
    0 10px 28px rgb(var(--md-scrim-rgb) / 0.55);
}
.tagline {
  margin: var(--md-space-3) 0 0;
  font: var(--md-type-body-l);
  color: var(--md-on-surface-variant);
}
.actions {
  width: min(100%, 384px);
  display: grid;
  gap: var(--md-space-3);
}
.start {
  width: 100%;
  box-shadow: var(--md-elevation-3);
}
.start:hover {
  box-shadow: var(--md-elevation-4);
}
/* Small buttons in a group sit 12 apart */
.links {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--md-space-3);
}
.links .btn {
  padding: 0 var(--md-space-3);
}
.links small {
  font: var(--md-type-label-m);
  color: var(--md-on-surface-variant);
}
/* The loadout summary is a two-line list item on an elevated card */
.loadout {
  display: flex;
  align-items: center;
  gap: var(--md-space-4);
  min-height: 56px;
  padding: var(--md-space-2) var(--md-space-2) var(--md-space-2) var(--md-space-4);
  border: 0;
  border-radius: var(--md-shape-md);
  background: var(--md-glass);
  box-shadow: var(--md-elevation-1);
  color: var(--md-on-surface);
  text-align: left;
  backdrop-filter: var(--md-blur);
  -webkit-backdrop-filter: var(--md-blur);
}
.lo-item {
  display: grid;
  font: var(--md-type-title-s);
}
.lo-item b {
  font-weight: inherit;
}
.lo-item small {
  font: var(--md-type-label-m);
  color: var(--md-on-surface-variant);
}
.lo-change {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: var(--md-space-1);
  height: 40px;
  padding: 0 var(--md-space-2) 0 var(--md-space-3);
  font: var(--md-type-label-l);
  color: var(--md-primary);
}
.right {
  rotate: -90deg;
}
.saved,
.best,
.enter {
  margin: 0;
  font: var(--md-type-body-m);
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
  padding: var(--md-space-4);
}
.sheet-note {
  margin: 0 0 var(--md-space-2);
  font: var(--md-type-body-m);
  color: var(--md-on-surface-variant);
}
@media (max-height: 650px) {
  .menu {
    padding-block: calc(24px + var(--safe-t)) calc(16px + var(--safe-b));
  }
  .emblem {
    width: 88px;
  }
  .center {
    gap: var(--md-space-6);
  }
}
@media (min-width: 560px) and (max-height: 550px) {
  .menu {
    padding: calc(16px + var(--safe-t)) calc(80px + var(--safe-r)) calc(16px + var(--safe-b))
      calc(16px + var(--safe-l));
  }
  .center {
    display: grid;
    grid-template-columns: 1fr 1.2fr;
    max-width: 848px;
    gap: var(--md-space-6);
  }
  .emblem {
    width: 72px;
    margin-bottom: var(--md-space-2);
  }
  .title {
    font-size: clamp(36px, 7vw, 57px);
  }
  .actions {
    gap: var(--md-space-2);
  }
  .links {
    gap: var(--md-space-2);
  }
  .enter {
    display: none;
  }
}
</style>
