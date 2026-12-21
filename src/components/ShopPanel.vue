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
      <span class="lead"><UiIcon name="pearl" :size="24" /></span>
      <span>
        <span
          ><b class="num">{{ store.record.pearls.toLocaleString() }}</b> 顆珍珠</span
        >
        <small v-if="store.record.supplies.length"
          >下一局帶著 {{ store.record.supplies.length }} 份補給</small
        >
      </span>
    </p>

    <h3 class="subhead">
      <UiIcon name="compass" :size="18" />出發補給<small>只用一局，下一次出發時帶著</small>
    </h3>
    <ul class="list">
      <li v-for="s in supplies" :key="s.id" class="list-item" :class="{ on: s.ready }">
        <span class="lead"><UiIcon :name="s.icon" :size="24" /></span>
        <span class="content">
          <span class="headline">{{ s.name }}</span>
          <span class="supporting">{{ s.desc }}</span>
        </span>
        <span v-if="s.owned" class="tag">研究員已有</span>
        <span v-else-if="s.ready" class="tag ready"
          ><UiIcon name="sparkle" :size="14" />已備好</span
        >
        <button
          v-else
          type="button"
          class="btn btn-tonal buy"
          :disabled="!s.afford"
          @click="store.buySupply(s.id)"
        >
          <UiIcon name="pearl" :size="18" /><span class="num">{{ s.cost }}</span>
        </button>
      </li>
    </ul>

    <h3 class="subhead"><UiIcon name="sparkle" :size="18" />永久升級<small>每一局都有效</small></h3>
    <ul class="list">
      <li v-for="u in upgrades" :key="u.id" class="list-item">
        <span class="lead"><UiIcon :name="u.icon" :size="24" /></span>
        <span class="content">
          <span class="headline">{{ u.name }}</span>
          <span class="supporting">每級 {{ u.desc }}</span>
          <span class="pips" :aria-label="`等級 ${u.level} / ${u.costs.length}`">
            <i v-for="k in u.costs.length" :key="k" :class="{ lit: k <= u.level }" />
          </span>
        </span>
        <span v-if="u.cost === null" class="tag ready">滿級</span>
        <button
          v-else
          type="button"
          class="btn btn-tonal buy"
          :disabled="!u.afford"
          @click="store.buyUpgrade(u.id)"
        >
          <UiIcon name="pearl" :size="18" /><span class="num">{{ u.cost }}</span>
        </button>
      </li>
    </ul>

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
  text-align: left;
}
.wallet {
  display: flex;
  align-items: center;
  gap: var(--md-space-4);
  margin: 0;
  font: var(--md-type-body-m);
  color: var(--md-on-surface-variant);
}
.wallet > span:last-child {
  display: grid;
}
.wallet b {
  font: var(--md-type-headline-s);
  color: var(--md-primary);
}
.wallet small {
  font: var(--md-type-body-s);
}
.wallet .lead {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: var(--md-shape-full);
  background: var(--md-primary-container);
  color: var(--md-on-primary-container);
}
.list-item.on {
  background: var(--md-secondary-container);
}
.list-item.on .supporting {
  color: var(--md-on-secondary-container);
}
.pips {
  display: flex;
  gap: 4px;
  margin-top: var(--md-space-1);
}
.pips i {
  width: 16px;
  height: 4px;
  border-radius: var(--md-shape-full);
  background: var(--md-secondary-container);
}
.pips i.lit {
  background: var(--md-primary);
}
.buy {
  flex: none;
  min-width: 72px;
}
.tag.ready {
  background: var(--md-primary-container);
  color: var(--md-on-primary-container);
}
.hint {
  margin: var(--md-space-4) 0 0;
  font: var(--md-type-body-s);
  color: var(--md-on-surface-variant);
}
</style>
