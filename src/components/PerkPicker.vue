<script setup lang="ts">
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
  <div class="overlay">
    <section class="box">
      <p class="kicker">演化</p>
      <h2>{{ title }}</h2>
      <div class="cards" :style="{ '--n': cards.length }">
        <button
          v-for="(c, i) in cards"
          :key="c.id"
          type="button"
          class="card glass"
          @click="emit('pick', c.id)"
        >
          <span class="key num">{{ i + 1 }}</span>
          <span class="ico"><UiIcon :name="c.perk.icon" :size="22" /></span>
          <b>{{ c.perk.name }}</b>
          <span class="desc">{{ c.perk.desc }}</span>
          <span class="lv">
            <i v-for="n in PERK_MAX" :key="n" :class="{ on: n <= c.level }" />
          </span>
        </button>
      </div>
      <button v-if="rerolls > 0" type="button" class="btn reroll" @click="emit('reroll')">
        <UiIcon name="refresh" :size="16" />重抽選項 <kbd>R</kbd>
        <small class="num">這一局還剩 {{ rerolls }} 次</small>
      </button>
    </section>
  </div>
</template>

<style scoped>
.overlay {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  padding: 16px;
  background: radial-gradient(ellipse at center, rgba(2, 20, 36, 0.35), rgba(2, 14, 28, 0.7));
  animation: fade-in 0.3s ease-out;
  z-index: 5;
}
.box {
  width: min(940px, 100%);
  text-align: center;
}
.kicker {
  margin: 0;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.5em;
  margin-right: -0.5em;
  color: var(--aqua);
}
h2 {
  margin: 8px 0 20px;
  font-family: var(--font-round);
  font-size: clamp(18px, 3.4vw, 24px);
  font-weight: 800;
}
.cards {
  display: grid;
  grid-template-columns: repeat(var(--n, 3), minmax(0, 1fr));
  gap: 12px;
  max-width: calc(var(--n, 3) * 240px);
  margin: 0 auto;
}
.reroll {
  margin-top: 16px;
  min-height: 40px;
  font-size: 13.5px;
}
.reroll kbd {
  padding: 0 5px;
  border: 1px solid var(--line-2);
  border-radius: 4px;
  font: inherit;
  font-size: 11px;
}
.reroll small {
  color: var(--ink-3);
  font-size: 11.5px;
}
.card:nth-child(4) {
  animation-delay: 0.18s;
}
.card {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 22px 14px 16px;
  cursor: pointer;
  text-align: center;
  transition:
    transform 0.15s ease,
    border-color 0.15s ease;
  animation: rise-in 0.35s ease-out backwards;
}
.card:nth-child(2) {
  animation-delay: 0.06s;
}
.card:nth-child(3) {
  animation-delay: 0.12s;
}
.card:hover {
  transform: translateY(-4px);
  border-color: var(--accent);
}
.key {
  position: absolute;
  top: 8px;
  left: 10px;
  font-size: 12px;
  color: var(--ink-3);
}
.ico {
  display: grid;
  place-items: center;
  width: 46px;
  height: 46px;
  border-radius: 50%;
  background: rgba(255, 179, 92, 0.16);
  color: var(--accent);
}
.card b {
  font-size: 17px;
}
.desc {
  font-size: 13px;
  line-height: 1.5;
  color: var(--ink-2);
}
.lv {
  display: flex;
  gap: 4px;
  margin-top: 4px;
}
.lv i {
  width: 16px;
  height: 4px;
  border-radius: 2px;
  background: rgba(255, 255, 255, 0.16);
}
.lv i.on {
  background: var(--gold);
}
@media (max-width: 560px) {
  .cards {
    grid-template-columns: 1fr;
  }
  .card {
    flex-direction: row;
    text-align: left;
    padding: 14px;
  }
  .card .desc {
    flex: 1;
  }
  .key {
    display: none;
  }
}

.overlay {
  overflow: auto;
  align-items: safe center;
  padding: calc(12px + var(--safe-t)) calc(12px + var(--safe-r)) calc(12px + var(--safe-b))
    calc(12px + var(--safe-l));
}
.box {
  min-width: 0;
}
</style>
