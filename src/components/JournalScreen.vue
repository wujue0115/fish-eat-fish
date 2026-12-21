<script setup lang="ts">
import UiDialog from './UiDialog.vue'
import { computed } from 'vue'
import { useGameStore } from '@/stores/game'
import { ACHIEVEMENTS, ITEM_INFO } from '@/game/achievements'
import { ITEM_KINDS, type ItemKind } from '@/game/sim/items'
import { fragmentId, LORE } from '@/game/lore'
import { LEGEND_RULES, legendHint } from '@/game/sim/legends'
import { PHENOMENON_INFO, PHENOMENON_KINDS } from '@/game/sim/phenomena'
import { SPECIES } from '@/game/sim/species'
import { BIOME_NAMES } from '@/game/sim/terrain'
import UiIcon from './UiIcon.vue'
import CollectionNav, { type CollectionTab } from './CollectionNav.vue'

/** 道具圖鑑、成就與傳說（遠古記憶、傳說生物、自然奇景）：首頁打開，三個分頁。 */
defineProps<{ tab: 'items' | 'achievements' | 'lore' }>()
const emit = defineEmits<{ close: []; go: [tab: CollectionTab] }>()
const store = useGameStore()

const ITEM_COLOR: Readonly<Record<ItemKind, string>> = {
  nutrient: '#d8ff6a',
  bubbles: '#ffda65',
  shell: '#ffd9a8',
  glowalgae: '#5effd0',
  air: '#9fe4ff',
}
const achievements = computed(() =>
  ACHIEVEMENTS.map((a) => {
    const [now, goal] = a.goal(store.progress)
    const done = !!store.record.done[a.id]
    return { ...a, done, ratio: done ? 1 : Math.min(1, now / goal), now, goal }
  }),
)
const chapters = computed(() =>
  LORE.map((c) => ({
    ...c,
    read: c.fragments.map((_, i) => store.record.lore.includes(fragmentId(c.site, i))),
  })),
)
const legends = computed(() =>
  LEGEND_RULES.map((r) => {
    const sp = SPECIES.find((x) => x.key === r.key)!
    return {
      key: r.key,
      sp,
      met: store.record.legends.includes(r.key),
      hint: legendHint(r, BIOME_NAMES),
    }
  }),
)
const legendCount = computed(() => legends.value.filter((l) => l.met).length)

function fmt(n: number): string {
  return n >= 100 ? Math.floor(n).toLocaleString() : String(Math.round(n * 10) / 10)
}
</script>

<template>
  <UiDialog class="panel" fullscreen label="收藏" @close="emit('close')">
    <CollectionNav :tab="tab" @go="(t) => emit('go', t)" @close="emit('close')" />

    <ul v-if="tab === 'items'" class="items">
      <li
        v-for="k in ITEM_KINDS"
        :key="k"
        :class="{ locked: !store.record.items[k] }"
        :style="{ '--c': ITEM_COLOR[k] }"
      >
        <span class="orb" />
        <div class="text">
          <h3>
            {{ store.record.items[k] ? ITEM_INFO[k].name : '？？？' }}
            <small v-if="store.record.items[k]" class="num"
              >撿過 {{ store.record.items[k] }} 次</small
            >
          </h3>
          <p class="effect">{{ ITEM_INFO[k].effect }}</p>
          <p class="where"><UiIcon name="compass" :size="14" />{{ ITEM_INFO[k].where }}</p>
          <p v-if="store.record.items[k]" class="note">{{ ITEM_INFO[k].note }}</p>
        </div>
      </li>
    </ul>

    <div v-else-if="tab === 'lore'" class="lore">
      <h4 class="subhead">
        遠古記憶 <small>碰到海底發金光的石碑就能讀到一段；讀完全部會發生一些事</small>
      </h4>
      <div class="chapters">
        <article v-for="c in chapters" :key="c.site" class="chapter">
          <h3>
            {{ c.title }}
            <small class="num">{{ c.read.filter(Boolean).length }}/{{ c.fragments.length }}</small>
          </h3>
          <p class="where"><UiIcon name="compass" :size="14" />{{ c.where }}</p>
          <ol>
            <li v-for="(f, i) in c.fragments" :key="i" :class="{ unread: !c.read[i] }">
              {{ c.read[i] ? f : '（還沒找到這一段）' }}
            </li>
          </ol>
        </article>
      </div>

      <h4 class="subhead">
        傳說生物 <small class="num">{{ legendCount }}/{{ legends.length }}</small>
        <small>條件都對了才會偶爾現身，游近看清楚就算遇到</small>
      </h4>
      <ul class="legends">
        <li v-for="l in legends" :key="l.key" :class="{ met: l.met }">
          <span class="badge"><UiIcon :name="l.met ? 'sparkle' : 'lock'" :size="24" /></span>
          <div class="text">
            <h3>{{ l.met ? l.sp.name : '？？？' }}</h3>
            <p class="where"><UiIcon name="compass" :size="14" />{{ l.hint }}</p>
            <p v-if="l.met" class="note">{{ l.sp.habit }}</p>
          </div>
        </li>
      </ul>

      <h4 class="subhead">自然奇景 <small>隔幾分鐘偶爾發生一次，先有預兆</small></h4>
      <ul class="legends">
        <li
          v-for="k in PHENOMENON_KINDS"
          :key="k"
          :class="{ met: (store.record.wonders[k] ?? 0) > 0 }"
        >
          <span class="badge"><UiIcon name="sparkle" :size="24" /></span>
          <div class="text">
            <h3>
              {{ (store.record.wonders[k] ?? 0) > 0 ? PHENOMENON_INFO[k].name : '？？？' }}
              <small v-if="store.record.wonders[k]" class="num"
                >看過 {{ store.record.wonders[k] }} 次</small
              >
            </h3>
            <p class="where"><UiIcon name="compass" :size="14" />{{ PHENOMENON_INFO[k].where }}</p>
          </div>
        </li>
      </ul>
    </div>

    <ul v-else class="achievements">
      <li v-for="a in achievements" :key="a.id" :class="{ done: a.done }">
        <span class="badge"><UiIcon :name="a.icon" :size="24" /></span>
        <div class="text">
          <h3>{{ a.name }}</h3>
          <p>{{ a.desc }}</p>
          <span v-if="!a.done" class="progress" :style="{ '--v': a.ratio }" />
          <small v-if="!a.done" class="num"
            >{{ fmt(Math.min(a.now, a.goal)) }} / {{ fmt(a.goal) }}</small
          >
        </div>
      </li>
    </ul>
  </UiDialog>
</template>

<style scoped>
.panel {
  --dialog-padding: 0;
  width: min(840px, 100%);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
ul {
  display: grid;
  gap: var(--md-space-2);
  margin: 0;
  padding: var(--md-space-4) var(--md-space-6) var(--md-space-6);
  overflow: auto;
  list-style: none;
}
.items {
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 320px), 1fr));
}
.achievements {
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 240px), 1fr));
}
/* Each entry is a filled card with a 40 px avatar */
li {
  display: flex;
  gap: var(--md-space-4);
  padding: var(--md-space-4);
  border-radius: var(--md-shape-md);
  background: var(--md-surface-container-highest);
}
.text {
  min-width: 0;
  flex: 1;
}
h3 {
  display: flex;
  align-items: baseline;
  gap: var(--md-space-2);
  margin: 0;
  font: var(--md-type-title-m);
}
h3 small {
  font: var(--md-type-label-m);
  color: var(--md-on-surface-variant);
}
p {
  margin: var(--md-space-1) 0 0;
  font: var(--md-type-body-m);
  color: var(--md-on-surface-variant);
}
.where {
  display: flex;
  align-items: center;
  gap: var(--md-space-1);
  font: var(--md-type-body-s);
}
.note {
  font: var(--md-type-body-s);
}
.orb {
  flex: none;
  width: 40px;
  height: 40px;
  border-radius: 50%;
  background: radial-gradient(circle at 40% 35%, #fff 0 8%, var(--c) 30%, transparent 72%);
  box-shadow: 0 0 18px var(--c);
}
.items .effect {
  color: var(--md-on-surface);
}
.items .locked {
  background: var(--md-surface-container);
}
.items .locked .orb {
  filter: grayscale(1) brightness(0.5);
  box-shadow: none;
}
.items .locked h3 {
  color: var(--md-on-surface-variant);
}
.badge {
  flex: none;
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: var(--md-shape-full);
  background: var(--md-surface-container);
  color: var(--md-on-surface-variant);
}
.achievements li:not(.done) h3 {
  color: var(--md-on-surface-variant);
}
.achievements .done .badge,
.legends .met .badge {
  background: var(--md-primary-container);
  color: var(--md-on-primary-container);
}
.achievements .progress {
  margin-top: var(--md-space-3);
}
.achievements small {
  display: block;
  margin-top: var(--md-space-1);
  font: var(--md-type-label-s);
  color: var(--md-on-surface-variant);
}
.lore {
  overflow: auto;
  padding: 0 var(--md-space-6) var(--md-space-6);
}
.lore h4 {
  flex-wrap: wrap;
  align-items: baseline;
  padding-top: var(--md-space-6);
}
.lore h4:first-child {
  padding-top: var(--md-space-4);
}
.chapters {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 240px), 1fr));
  gap: var(--md-space-2);
}
.chapter {
  padding: var(--md-space-4);
  border-radius: var(--md-shape-md);
  background: var(--md-surface-container-highest);
}
.chapter ol {
  margin: var(--md-space-2) 0 0;
  padding-left: var(--md-space-5);
  font: var(--md-type-body-m);
  color: var(--md-on-surface);
}
.chapter li {
  display: list-item;
  padding: 2px 0;
  background: none;
}
.chapter .unread {
  color: var(--md-on-surface-variant);
}
.legends {
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 260px), 1fr));
  padding: 0;
  overflow: visible;
}
@media (max-width: 640px) {
  ul,
  .lore {
    padding-left: var(--md-space-4);
    padding-right: var(--md-space-4);
  }
  .legends {
    padding: 0;
  }
}
@media (max-width: 720px), (max-height: 479px) {
  .panel {
    height: 100%;
  }
}
</style>
