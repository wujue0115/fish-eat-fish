<script setup lang="ts">
import UiDialog from './UiDialog.vue'
import { computed, onBeforeUnmount, onMounted } from 'vue'
import { PERK_BY_ID, PERK_MAX, perkLevel, type PerkId } from '@/game/sim/perks'
import UiIcon from './UiIcon.vue'

/** 長到門檻時的演化天賦三選一：遊戲暫停，按 1、2、3 或點一下選。 */
const props = defineProps<{
  offer: PerkId[]
  /** 門檻的體長（公尺），0 是出發前的起始天賦。 */
  length: number
  chosen: readonly PerkId[]
  /** 這一局還能重抽幾次。 */
  rerolls: number
}>()
const emit = defineEmits<{ pick: [id: PerkId]; reroll: [] }>()

const cards = computed(() =>
  props.offer.map((id) => ({
    id,
    perk: PERK_BY_ID.get(id)!,
    level: perkLevel(props.chosen, id) + 1,
  })),
)
const title = computed(() => {
  if (props.length <= 0) return '出發前，先挑一個起始能力'
  const len = props.length < 1 ? `${Math.round(props.length * 100)} 公分` : `${props.length} 公尺`
  return `長到 ${len}了，選一個新的能力`
})

// 剛跳出來時通常正按著方向鍵或衝刺，稍等一下才接受按鍵，免得誤選
let ready = false
const timer = window.setTimeout(() => (ready = true), 400)
function onKey(e: KeyboardEvent): void {
  if (!ready) return
  if (e.code === 'KeyR' && props.rerolls > 0) {
    e.preventDefault()
    emit('reroll')
    return
  }
  const i = ['Digit1', 'Digit2', 'Digit3', 'Digit4'].indexOf(e.code)
  const card = cards.value[i]
  if (card) {
    e.preventDefault()
    emit('pick', card.id)
  }
}
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => {
  clearTimeout(timer)
  window.removeEventListener('keydown', onKey)
})
</script>

<template>
  <UiDialog class="box" :label="title">
    <p class="kicker">演化</p>
    <h2>{{ title }}</h2>
    <div class="cards" :style="{ '--n': cards.length }">
      <button
        v-for="(c, i) in cards"
        :key="c.id"
        type="button"
        class="card card-filled card-btn"
        @click="emit('pick', c.id)"
      >
        <span class="key num">{{ i + 1 }}</span>
        <span class="ico"><UiIcon :name="c.perk.icon" :size="24" /></span>
        <b>{{ c.perk.name }}</b>
        <span class="desc">{{ c.perk.desc }}</span>
        <span class="lv">
          <i v-for="n in PERK_MAX" :key="n" :class="{ on: n <= c.level }" />
        </span>
      </button>
    </div>
    <button v-if="rerolls > 0" type="button" class="btn btn-tonal reroll" @click="emit('reroll')">
      <UiIcon name="refresh" />重抽選項 <kbd>R</kbd>
      <small class="num">這一局還剩 {{ rerolls }} 次</small>
    </button>
  </UiDialog>
</template>

<style scoped>
.box {
  width: min(880px, 100%);
  overflow: auto;
  text-align: center;
}
.kicker {
  margin: 0;
  font: var(--md-type-label-l-em);
  letter-spacing: 0.32em;
  text-indent: 0.32em;
  color: var(--md-tertiary);
}
h2 {
  margin: var(--md-space-2) 0 var(--md-space-6);
  font: var(--md-type-headline-s);
}
.cards {
  display: grid;
  grid-template-columns: repeat(var(--n, 3), minmax(0, 1fr));
  gap: var(--md-space-4);
  max-width: calc(var(--n, 3) * 248px);
  margin: 0 auto;
}
.card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--md-space-2);
  padding: var(--md-space-6) var(--md-space-4) var(--md-space-4);
  text-align: center;
  animation: rise-in var(--md-dur-medium) var(--md-ease-spatial-slow) backwards;
}
.card:hover {
  box-shadow: var(--md-elevation-2);
}
.card:nth-child(2) {
  animation-delay: 60ms;
}
.card:nth-child(3) {
  animation-delay: 120ms;
}
.card:nth-child(4) {
  animation-delay: 180ms;
}
.key {
  position: absolute;
  top: var(--md-space-2);
  left: var(--md-space-3);
  font: var(--md-type-label-m);
  color: var(--md-on-surface-variant);
}
.ico {
  display: grid;
  place-items: center;
  width: 48px;
  height: 48px;
  border-radius: var(--md-shape-full);
  background: var(--md-primary-container);
  color: var(--md-on-primary-container);
}
.card b {
  font: var(--md-type-title-l);
}
.desc {
  font: var(--md-type-body-m);
  color: var(--md-on-surface-variant);
}
.lv {
  display: flex;
  gap: 4px;
  margin-top: var(--md-space-1);
}
.lv i {
  width: 16px;
  height: 4px;
  border-radius: var(--md-shape-full);
  background: var(--md-secondary-container);
}
.lv i.on {
  background: var(--md-primary);
}
.reroll {
  margin-top: var(--md-space-6);
}
.reroll kbd {
  border-color: currentColor;
  color: inherit;
}
.reroll small {
  font: var(--md-type-label-m);
  opacity: 0.8;
}
@media (max-height: 479px) {
  h2 {
    margin-bottom: var(--md-space-4);
  }
  .card {
    padding: var(--md-space-4);
  }
  .ico {
    width: 40px;
    height: 40px;
  }
  .reroll {
    margin-top: var(--md-space-4);
  }
}
@media (max-width: 560px) {
  .cards {
    grid-template-columns: 1fr;
    gap: var(--md-space-2);
  }
  .card {
    flex-direction: row;
    gap: var(--md-space-4);
    padding: var(--md-space-4);
    text-align: left;
  }
  .card .desc {
    flex: 1;
  }
  .key {
    display: none;
  }
}
</style>
