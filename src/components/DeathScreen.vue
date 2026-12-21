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
      <div>
        <UiIcon name="trophy" :size="16" />
        <b class="num">{{ info.score.toLocaleString() }}</b>
        <span>分數</span>
      </div>
      <div>
        <UiIcon name="ruler" :size="16" />
        <b class="num">{{ info.size.toFixed(2) }}<small>m</small></b>
        <span>體長</span>
      </div>
      <div>
        <UiIcon name="fish" :size="16" />
        <b class="num">{{ info.kills }}</b>
        <span>吃掉</span>
      </div>
    </div>

    <p v-if="store.runPearls > 0" class="pearls">
      <UiIcon name="pearl" :size="15" />這一局拿到 <b class="num">{{ store.runPearls }}</b> 顆珍珠
      <small>（共 {{ store.record.pearls.toLocaleString() }} 顆，回到首頁可以去商店）</small>
    </p>

    <p class="run">
      <span>{{ formOf(info.form).name }}</span>
      <span v-if="info.relics" class="relic"
        ><UiIcon name="scroll" :size="12" />讀到 {{ info.relics }} 塊石碑</span
      >
    </p>
    <p v-if="perkList.length" class="perks">
      <span v-for="p in perkList" :key="p.name"
        >{{ p.name }}<small v-if="p.level > 1">×{{ p.level }}</small></span
      >
    </p>

    <p v-if="newBest" class="best new"><UiIcon name="sparkle" :size="16" fill />新紀錄！</p>
    <p v-else class="best">
      最高分 <b class="num">{{ best.toLocaleString() }}</b>
    </p>

    <button class="btn btn-primary again" @click="emit('respawn')">
      <UiIcon name="refresh" :size="18" />再潛一次
    </button>
    <button
      type="button"
      class="btn chip"
      :aria-expanded="showLoadout"
      @click="showLoadout = !showLoadout"
    >
      <UiIcon name="compass" :size="15" />下一局：{{ loadoutText }}
    </button>
    <LoadoutPanel v-if="showLoadout" compact />
    <button class="btn dex" @click="emit('dex')"><UiIcon name="book" :size="18" />生物圖鑑</button>
    <button class="btn home" @click="emit('home')">
      <UiIcon name="home" :size="18" />回到首頁
    </button>
  </UiDialog>
</template>

<style scoped>
.card {
  --dialog-padding: clamp(14px, 3vmin, 24px);
  width: min(420px, 100%);
  max-height: 100%;
  overflow: auto;
  box-sizing: border-box;
  text-align: center;
}
.kicker {
  margin: 0;
  font-size: var(--md-body-s);
  font-weight: 700;
  letter-spacing: 0.4em;
  margin-right: -0.4em;
  color: var(--danger);
}
h2 {
  margin: 8px 0 22px;
  font-size: var(--md-body-l);
  font-weight: 500;
  color: var(--ink-2);
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.killer {
  font-family: var(--font-round);
  font-size: var(--md-headline-l);
  font-weight: 800;
  color: var(--ink);
}
.stats {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
}
.stats div {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 12px 4px 10px;
  border-radius: var(--md-shape-md);
  background: rgb(var(--md-on-surface-rgb) / 0.06);
  color: var(--ink-3);
}
.stats b {
  font-size: var(--md-title-l);
  font-weight: 800;
  color: var(--ink);
}
.stats small {
  font-size: var(--md-body-s);
  margin-left: 2px;
  color: var(--ink-2);
}
.stats span {
  font-size: var(--md-body-s);
}
.pearls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 4px;
  margin: 12px 0 0;
  font-size: var(--md-body-m);
  color: var(--ink-2);
}
.pearls b {
  color: var(--gold);
  font-size: var(--md-body-l);
}
.pearls :deep(svg) {
  color: var(--gold);
}
.pearls small {
  width: 100%;
  font-size: var(--md-body-s);
  color: var(--ink-3);
}
.best {
  margin: 18px 0;
  font-size: var(--md-body-m);
  color: var(--ink-2);
}
.best b {
  color: var(--gold);
}
.best.new {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--gold);
  font-weight: 800;
  font-size: var(--md-body-l);
  animation: glow 1.2s ease-in-out infinite alternate;
}
@keyframes glow {
  to {
    text-shadow: 0 0 14px rgb(var(--md-primary-rgb) / 0.8);
  }
}
.run {
  display: flex;
  justify-content: center;
  gap: 12px;
  margin: 14px 0 0;
  font-size: var(--md-body-m);
  color: var(--ink-2);
}
.relic {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--gold);
}
.perks {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 6px;
  margin: 8px 0 0;
}
.perks span {
  padding: 3px 10px;
  border-radius: var(--md-shape-full);
  background: rgb(var(--md-tertiary-rgb) / 0.12);
  color: var(--aqua);
  font-size: var(--md-body-s);
}
.perks small {
  margin-left: 2px;
  font-weight: 700;
}
.chip {
  width: 100%;
  margin-top: 10px;
  min-height: 40px;
  font-size: var(--md-body-m);
}
.again,
.dex {
  width: 100%;
}
.dex {
  margin-top: 10px;
}

.home {
  margin-top: 10px;
  width: 100%;
}
</style>
