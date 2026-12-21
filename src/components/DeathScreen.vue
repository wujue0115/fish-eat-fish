<script setup lang="ts">
import UiDialog from './UiDialog.vue'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import type { DeathInfo } from '@/game/Game'
import { formOf } from '@/game/sim/forms'
import { ORIGIN_BY_ID } from '@/game/sim/origins'
import { PERK_BY_ID, perkLevel, type PerkId } from '@/game/sim/perks'
import { useGameStore } from '@/stores/game'
import UiIcon from './UiIcon.vue'
import LoadoutPanel from './LoadoutPanel.vue'

const props = defineProps<{ info: DeathInfo; best: number; newBest: boolean }>()
const store = useGameStore()
const showLoadout = ref(false)
/** 這一局選過的天賦（同一個疊幾級寫成 ×2）。 */
const perkList = computed(() =>
  [...new Set(props.info.perks)].map((id: PerkId) => ({
    name: PERK_BY_ID.get(id)?.name ?? id,
    level: perkLevel(props.info.perks, id),
  })),
)
const loadoutText = computed(
  () =>
    `${formOf(store.loadout.form).name} · ${ORIGIN_BY_ID.get(store.loadout.origin)?.name ?? '珊瑚礁'}`,
)
const emit = defineEmits<{ respawn: []; dex: []; home: [] }>()

function onKey(e: KeyboardEvent): void {
  if (e.target instanceof Element && e.target.closest('button')) return
  if (e.code === 'Enter' || e.code === 'Space') {
    e.preventDefault()
    emit('respawn')
  }
}
// 死掉時通常正按著衝刺，稍等一下才接受鍵盤，避免一死就馬上重來
let timer = 0
onMounted(() => (timer = window.setTimeout(() => window.addEventListener('keydown', onKey), 700)))
onBeforeUnmount(() => {
  clearTimeout(timer)
  window.removeEventListener('keydown', onKey)
})
</script>

<template>
  <UiDialog class="card" label="旅程結束">
    <p class="kicker">旅程結束</p>
    <h2>
      死因<span class="killer">{{ info.killer }}</span>
    </h2>

    <div class="stats">
      <div class="card-filled">
        <UiIcon name="trophy" />
        <b class="num">{{ info.score.toLocaleString() }}</b>
        <span>分數</span>
      </div>
      <div class="card-filled">
        <UiIcon name="ruler" />
        <b class="num">{{ info.size.toFixed(2) }}<small>m</small></b>
        <span>體長</span>
      </div>
      <div class="card-filled">
        <UiIcon name="fish" />
        <b class="num">{{ info.kills }}</b>
        <span>吃掉</span>
      </div>
    </div>

    <p v-if="store.runPearls > 0" class="pearls">
      <UiIcon name="pearl" :size="18" />這一局拿到 <b class="num">{{ store.runPearls }}</b> 顆珍珠
      <small>（共 {{ store.record.pearls.toLocaleString() }} 顆，回到首頁可以去商店）</small>
    </p>

    <p class="run">
      <span class="tag">{{ formOf(info.form).name }}</span>
      <span v-if="info.relics" class="tag relic"
        ><UiIcon name="scroll" :size="14" />讀到 {{ info.relics }} 塊石碑</span
      >
      <span v-for="p in perkList" :key="p.name" class="tag perk"
        >{{ p.name }}<small v-if="p.level > 1">×{{ p.level }}</small></span
      >
    </p>

    <p v-if="newBest" class="best new"><UiIcon name="sparkle" :size="18" fill />新紀錄！</p>
    <p v-else class="best">
      最高分 <b class="num">{{ best.toLocaleString() }}</b>
    </p>

    <button class="btn btn-filled btn-m again" @click="emit('respawn')">
      <UiIcon name="refresh" :size="24" />再潛一次
    </button>
    <button
      type="button"
      class="chip next"
      :class="{ selected: showLoadout }"
      :aria-expanded="showLoadout"
      @click="showLoadout = !showLoadout"
    >
      <UiIcon name="compass" :size="18" />下一局：{{ loadoutText }}
      <UiIcon name="chevron" :size="18" class="chev" :class="{ up: showLoadout }" />
    </button>
    <LoadoutPanel v-if="showLoadout" compact />
    <div class="more">
      <button class="btn btn-outlined" @click="emit('dex')"><UiIcon name="book" />生物圖鑑</button>
      <button class="btn btn-outlined" @click="emit('home')"><UiIcon name="home" />回到首頁</button>
    </div>
  </UiDialog>
</template>

<style scoped>
.card {
  width: min(440px, 100%);
  overflow: auto;
  text-align: center;
}
.kicker {
  margin: 0;
  font: var(--md-type-label-l-em);
  letter-spacing: 0.32em;
  text-indent: 0.32em;
  color: var(--md-error);
}
h2 {
  display: flex;
  flex-direction: column;
  margin: var(--md-space-2) 0 var(--md-space-6);
  font: var(--md-type-body-l);
  color: var(--md-on-surface-variant);
}
.killer {
  font: var(--md-type-headline-m);
  font-weight: 700;
  color: var(--md-on-surface);
}
.stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--md-space-2);
}
.stats .card-filled {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--md-space-1);
  padding: var(--md-space-3) var(--md-space-2);
  color: var(--md-on-surface-variant);
}
.stats b {
  font: var(--md-type-title-l);
  color: var(--md-on-surface);
}
.stats small {
  margin-left: 2px;
  font: var(--md-type-body-s);
  color: var(--md-on-surface-variant);
}
.stats span {
  font: var(--md-type-label-m);
}
.pearls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: var(--md-space-1);
  margin: var(--md-space-4) 0 0;
  font: var(--md-type-body-m);
  color: var(--md-on-surface-variant);
}
.pearls b {
  font: var(--md-type-title-m);
  color: var(--md-primary);
}
.pearls :deep(svg) {
  color: var(--md-primary);
}
.pearls small {
  width: 100%;
  font: var(--md-type-body-s);
}
.run {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: var(--md-space-2);
  margin: var(--md-space-4) 0 0;
}
.relic {
  color: var(--md-primary);
}
.perk {
  background: var(--md-tertiary-container);
  color: var(--md-on-tertiary-container);
}
.perk small {
  margin-left: 2px;
}
.best {
  margin: var(--md-space-4) 0 var(--md-space-6);
  font: var(--md-type-body-m);
  color: var(--md-on-surface-variant);
}
.best b {
  color: var(--md-primary);
}
.best.new {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--md-space-2);
  font: var(--md-type-title-m);
  color: var(--md-primary);
  animation: glow 1.2s ease-in-out infinite alternate;
}
@keyframes glow {
  to {
    text-shadow: 0 0 14px rgb(var(--md-primary-rgb) / 0.8);
  }
}
.again {
  width: 100%;
}
.next {
  max-width: 100%;
  margin-top: var(--md-space-4);
}
.chev {
  transition: rotate var(--md-dur-short) var(--md-ease-standard);
}
.chev.up {
  rotate: 180deg;
}
@media (max-height: 479px) {
  h2 {
    margin-bottom: var(--md-space-4);
  }
  .killer {
    font: var(--md-type-headline-s);
    font-weight: 700;
  }
  .best {
    margin: var(--md-space-3) 0 var(--md-space-4);
  }
}
.more {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--md-space-2);
  margin-top: var(--md-space-4);
}
</style>
