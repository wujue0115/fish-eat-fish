<script setup lang="ts">
import { computed } from 'vue'
import { nextCost, PEARL_REWARD, SUPPLIES, UPGRADES } from '@/game/shop'
import { useGameStore } from '@/stores/game'
import UiIcon from './UiIcon.vue'

/** 商店：用珍珠買下一局的出發補給和永久升級。 */
const store = useGameStore()

const supplies = computed(() =>
  SUPPLIES.map((s) => {
    const ready = store.record.supplies.includes(s.id)
    // 研究員 Lv.4 本來就背著殼出發，不必再買
    const owned = s.id === 'shell' && store.research >= 4
    return { ...s, ready, owned, afford: store.record.pearls >= s.cost }
  }),
)
const upgrades = computed(() =>
  UPGRADES.map((u) => {
    const level = store.record.upgrades[u.id] ?? 0
    const cost = nextCost(u, level)
    return { ...u, level, cost, afford: cost !== null && store.record.pearls >= cost }
  }),
)
</script>

<template>
  <section class="shop">
    <p class="wallet">
      <UiIcon name="pearl" :size="18" />
      <b class="num">{{ store.record.pearls.toLocaleString() }}</b> 顆珍珠
    </p>

    <div class="group">
      <h3><UiIcon name="compass" :size="15" />出發補給<small>只用一局，下一次出發時帶著</small></h3>
      <ul class="items">
        <li v-for="s in supplies" :key="s.id" class="item" :class="{ on: s.ready }">
          <span class="ico"><UiIcon :name="s.icon" :size="18" /></span>
          <span class="text">
            <b>{{ s.name }}</b>
            <small>{{ s.desc }}</small>
          </span>
          <span v-if="s.owned" class="state">研究員已有</span>
          <span v-else-if="s.ready" class="state ready"
            ><UiIcon name="sparkle" :size="13" />已備好</span
          >
          <button
            v-else
            type="button"
            class="btn buy"
            :disabled="!s.afford"
            @click="store.buySupply(s.id)"
          >
            <UiIcon name="pearl" :size="14" /><span class="num">{{ s.cost }}</span>
          </button>
        </li>
      </ul>
    </div>

    <div class="group">
      <h3><UiIcon name="sparkle" :size="15" />永久升級<small>每一局都有效</small></h3>
      <ul class="items">
        <li v-for="u in upgrades" :key="u.id" class="item">
          <span class="ico"><UiIcon :name="u.icon" :size="18" /></span>
          <span class="text">
            <b>{{ u.name }}</b>
            <small>每級 {{ u.desc }}</small>
            <span class="pips" :aria-label="`等級 ${u.level} / ${u.costs.length}`">
              <i v-for="k in u.costs.length" :key="k" :class="{ lit: k <= u.level }" />
            </span>
          </span>
          <span v-if="u.cost === null" class="state ready">滿級</span>
          <button
            v-else
            type="button"
            class="btn buy"
            :disabled="!u.afford"
            @click="store.buyUpgrade(u.id)"
          >
            <UiIcon name="pearl" :size="14" /><span class="num">{{ u.cost }}</span>
          </button>
        </li>
      </ul>
    </div>

    <p class="hint">
      珍珠的拿法：完成成就 +{{ PEARL_REWARD.achievement }}，衝刺撞開海底的巨蚌 +{{
        PEARL_REWARD.clam
      }}，打開沉船寶箱 +{{ PEARL_REWARD.freighter }}～{{
        PEARL_REWARD.galleon
      }}，找到洞窟深處的遠古寶藏 +3～6。
    </p>
  </section>
</template>

<style scoped>
.shop {
  display: grid;
  gap: 16px;
  text-align: left;
}
.wallet {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0;
  font-size: var(--md-body-m);
  color: var(--ink-2);
}
.wallet b {
  font-size: var(--md-title-l);
  font-weight: 800;
  color: var(--gold);
}
.wallet :deep(svg) {
  color: var(--gold);
}
h3 {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 6px;
  margin: 0 0 8px;
  font-size: var(--md-body-m);
  font-weight: 700;
  letter-spacing: 0.1em;
  color: var(--aqua);
}
h3 :deep(svg) {
  align-self: center;
}
h3 small {
  font-weight: 500;
  letter-spacing: 0;
  color: var(--ink-3);
}
.items {
  display: grid;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  border: 1px solid var(--line);
  border-radius: var(--md-shape-md);
  background: rgb(var(--md-on-surface-rgb) / 0.05);
}
.item.on {
  border-color: var(--accent);
  background: rgb(var(--md-secondary-rgb) / 0.12);
}
.ico {
  flex: none;
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  border-radius: 50%;
  background: rgb(var(--md-on-surface-rgb) / 0.08);
  color: var(--gold);
}
.text {
  display: grid;
  gap: 2px;
  min-width: 0;
  flex: 1;
  font-size: var(--md-body-m);
}
.text small {
  font-size: var(--md-body-s);
  line-height: 1.45;
  color: var(--ink-2);
}
.pips {
  display: flex;
  gap: 4px;
  margin-top: 2px;
}
.pips i {
  width: 18px;
  height: 3px;
  border-radius: var(--md-shape-xs);
  background: rgb(var(--md-on-surface-rgb) / 0.16);
}
.pips i.lit {
  background: var(--gold);
}
.buy {
  flex: none;
  gap: 4px;
  min-width: 72px;
  min-height: 40px;
  padding: 0 12px;
  border-radius: var(--md-shape-md);
  font-size: var(--md-body-m);
  font-weight: 700;
}
.buy:disabled {
  opacity: 0.45;
  cursor: default;
}
.state {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: var(--md-body-s);
  color: var(--ink-3);
}
.state.ready {
  color: var(--gold);
}
.hint {
  margin: 0;
  font-size: var(--md-body-s);
  line-height: 1.6;
  color: var(--ink-3);
}
</style>
