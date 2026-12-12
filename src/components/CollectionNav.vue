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
    <nav class="seg" aria-label="收藏分頁">
      <button
        v-for="t in tabs"
        :key="t.id"
        type="button"
        :class="{ on: tab === t.id }"
        :aria-current="tab === t.id ? 'page' : undefined"
        @click="emit('go', t.id)"
      >
        <UiIcon :name="t.icon" :size="15" />
        <span>{{ t.label }}</span>
        <small class="num">{{ t.got }}/{{ t.total }}</small>
      </button>
    </nav>
    <button class="icon-btn close" aria-label="關閉" @click="emit('close')">
      <UiIcon name="close" />
    </button>
  </header>
</template>

<style scoped>
.cnav {
  display: flex;
  align-items: center;
  gap: 14px;
  padding-bottom: 14px;
  border-bottom: 1px solid var(--line);
}
h2 {
  margin: 0;
  font-size: 20px;
  font-weight: 800;
  white-space: nowrap;
}
.seg {
  flex: 1;
  display: flex;
  gap: 4px;
  padding: 4px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.06);
  overflow-x: auto;
  scrollbar-width: none;
}
.seg button {
  flex: 1 0 auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 38px;
  padding: 0 14px;
  border: none;
  border-radius: 7px;
  background: none;
  color: var(--ink-2);
  font: inherit;
  font-size: 14px;
  font-weight: 700;
  cursor: pointer;
  white-space: nowrap;
}
.seg button small {
  font-size: 11.5px;
  font-weight: 600;
  color: var(--ink-3);
}
.seg button.on {
  background: var(--accent);
  color: var(--accent-ink);
}
.seg button.on small {
  color: rgba(31, 33, 38, 0.65);
}
.close {
  flex: none;
}
@media (max-width: 560px) {
  h2 {
    display: none;
  }
  .seg button {
    padding: 0 10px;
    gap: 4px;
  }
  .seg button small {
    display: none;
  }
}

.cnav {
  flex: none;
  align-items: center;
}
@media (max-width: 720px) {
  .cnav {
    gap: 6px;
    padding: 8px;
  }
  h2,
  .seg button small {
    display: none;
  }
  .seg {
    min-width: 0;
    gap: 2px;
    padding: 3px;
  }
  .seg button {
    flex: 1;
    min-width: 0;
    padding: 0;
    min-height: 42px;
    font-size: 13px;
  }
}
@media (max-width: 410px) {
  .seg button :deep(svg) {
    display: none;
  }
}
</style>
