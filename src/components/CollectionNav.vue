<script setup lang="ts">
import { computed } from 'vue'
import { useGameStore } from '@/stores/game'
import { ACHIEVEMENTS } from '@/game/achievements'
import { ITEM_KINDS } from '@/game/sim/items'
import { LORE_TOTAL } from '@/game/lore'
import { SPECIES, PLAYER_SPECIES } from '@/game/sim/species'
import UiIcon, { type IconName } from './UiIcon.vue'

/** 「收藏」視窗最上面那一排：生物、道具、傳說、成就四個分頁，加上關閉。 */
export type CollectionTab = 'dex' | 'items' | 'lore' | 'achievements'

defineProps<{ tab: CollectionTab }>()
const emit = defineEmits<{ go: [tab: CollectionTab]; close: [] }>()
const store = useGameStore()

const dexTotal = SPECIES.length - (PLAYER_SPECIES >= 0 ? 1 : 0)
const tabs = computed(() => [
  {
    id: 'dex' as const,
    icon: 'book' as IconName,
    label: '生物',
    got: store.dex.seen.length,
    total: dexTotal,
  },
  {
    id: 'items' as const,
    icon: 'sparkle' as IconName,
    label: '道具',
    got: ITEM_KINDS.filter((k) => (store.record.items[k] ?? 0) > 0).length,
    total: ITEM_KINDS.length,
  },
  {
    id: 'lore' as const,
    icon: 'scroll' as IconName,
    label: '傳說',
    got: store.record.lore.length,
    total: LORE_TOTAL,
  },
  {
    id: 'achievements' as const,
    icon: 'trophy' as IconName,
    label: '成就',
    got: Object.keys(store.record.done).length,
    total: ACHIEVEMENTS.length,
  },
])
</script>

<template>
  <header class="cnav">
    <h2>收藏</h2>
    <nav class="tabs" role="tablist" aria-label="收藏分頁">
      <button
        v-for="t in tabs"
        :key="t.id"
        type="button"
        role="tab"
        class="tab"
        :aria-selected="tab === t.id"
        @click="emit('go', t.id)"
      >
        <span>
          <UiIcon :name="t.icon" />
          {{ t.label }}
          <small class="num">{{ t.got }}/{{ t.total }}</small>
        </span>
      </button>
    </nav>
    <button class="icon-btn close" aria-label="關閉" @click="emit('close')">
      <UiIcon name="close" :size="24" />
    </button>
  </header>
</template>

<style scoped>
/* One row: headline, primary tabs sitting on the divider, close */
.cnav {
  flex: none;
  display: flex;
  align-items: flex-end;
  gap: var(--md-space-4);
  min-height: 64px;
  padding: 0 var(--md-space-4) 0 var(--md-space-6);
  box-shadow: inset 0 -1px 0 var(--md-outline-variant);
}
h2 {
  align-self: center;
  margin: 0;
  font: var(--md-type-headline-s);
  white-space: nowrap;
}
.tabs {
  flex: 1;
  min-width: 0;
  box-shadow: none;
}
.tab small {
  font: var(--md-type-label-m);
  color: var(--md-on-surface-variant);
}
.tab[aria-selected='true'] small {
  color: inherit;
  opacity: 0.8;
}
.close {
  align-self: center;
}
/* Full-screen dialog: close leads, the headline makes room for the tabs */
@media (max-width: 720px), (max-height: 479px) {
  .cnav {
    gap: 0;
    padding: 0 var(--md-space-1);
  }
  h2 {
    display: none;
  }
  .close {
    order: -1;
  }
  .tab {
    flex: 1 1 0;
    padding: 0 var(--md-space-2);
  }
  .tab small {
    display: none;
  }
}
@media (max-width: 400px) {
  .tab :deep(svg) {
    display: none;
  }
}
</style>
