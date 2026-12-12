<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useGameStore } from '@/stores/game'
import { ACHIEVEMENTS, ITEM_INFO } from '@/game/achievements'
import { ITEM_KINDS, type ItemKind } from '@/game/sim/items'
import { fragmentId, LORE, LORE_TOTAL } from '@/game/lore'
import { LEGEND_RULES, legendHint } from '@/game/sim/legends'
import { PHENOMENON_INFO, PHENOMENON_KINDS } from '@/game/sim/phenomena'
import { SPECIES } from '@/game/sim/species'
import { BIOME_NAMES } from '@/game/sim/terrain'
import UiIcon from './UiIcon.vue'

/** 道具圖鑑、成就與傳說（遠古記憶、傳說生物、自然奇景）：首頁打開，三個分頁。 */
const props = defineProps<{ initial: 'items' | 'achievements' | 'lore' }>()
const emit = defineEmits<{ close: [] }>()
const store = useGameStore()
const tab = ref(props.initial)

const ITEM_COLOR: Readonly<Record<ItemKind, string>> = {
  nutrient: '#d8ff6a',
  bubbles: '#bff4ff',
  shell: '#ffd9a8',
  glowalgae: '#5effd0',
}
const itemsFound = computed(() => ITEM_KINDS.filter((k) => (store.record.items[k] ?? 0) > 0).length)

const achievements = computed(() =>
  ACHIEVEMENTS.map((a) => {
    const [now, goal] = a.goal(store.progress)
    const done = !!store.record.done[a.id]
    return { ...a, done, ratio: done ? 1 : Math.min(1, now / goal), now, goal }
  }),
)
const doneCount = computed(() => achievements.value.filter((a) => a.done).length)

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

function onKey(e: KeyboardEvent): void {
  if (e.code === 'Escape') emit('close')
}
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <div class="journal" @click.self="emit('close')">
    <section class="panel glass">
      <header>
        <nav class="tabs">
          <button :class="{ on: tab === 'items' }" @click="tab = 'items'">
            <UiIcon name="sparkle" :size="15" />道具圖鑑
            <small class="num">{{ itemsFound }}/{{ ITEM_KINDS.length }}</small>
          </button>
          <button :class="{ on: tab === 'lore' }" @click="tab = 'lore'">
            <UiIcon name="scroll" :size="15" />傳說
            <small class="num">{{ store.record.lore.length }}/{{ LORE_TOTAL }}</small>
          </button>
          <button :class="{ on: tab === 'achievements' }" @click="tab = 'achievements'">
            <UiIcon name="trophy" :size="15" />成就
            <small class="num">{{ doneCount }}/{{ achievements.length }}</small>
          </button>
        </nav>
        <button class="icon-btn close" aria-label="關閉" @click="emit('close')">
          <UiIcon name="close" />
        </button>
      </header>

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
            <p class="where"><UiIcon name="compass" :size="12" />{{ ITEM_INFO[k].where }}</p>
            <p v-if="store.record.items[k]" class="note">{{ ITEM_INFO[k].note }}</p>
          </div>
        </li>
      </ul>

      <div v-else-if="tab === 'lore'" class="lore">
        <h4>遠古記憶 <small>碰到海底發金光的石碑就能讀到一段；讀完全部會發生一些事</small></h4>
        <div class="chapters">
          <article v-for="c in chapters" :key="c.site" class="chapter">
            <h3>
              {{ c.title }}
              <small class="num"
                >{{ c.read.filter(Boolean).length }}/{{ c.fragments.length }}</small
              >
            </h3>
            <p class="where"><UiIcon name="compass" :size="12" />{{ c.where }}</p>
            <ol>
              <li v-for="(f, i) in c.fragments" :key="i" :class="{ unread: !c.read[i] }">
                {{ c.read[i] ? f : '（還沒找到這一段）' }}
              </li>
            </ol>
          </article>
        </div>

        <h4>
          傳說生物 <small class="num">{{ legendCount }}/{{ legends.length }}</small>
          <small>條件都對了才會偶爾現身，游近看清楚就算遇到</small>
        </h4>
        <ul class="legends">
          <li v-for="l in legends" :key="l.key" :class="{ met: l.met }">
            <span class="badge"><UiIcon :name="l.met ? 'sparkle' : 'lock'" :size="18" /></span>
            <div class="text">
              <h3>{{ l.met ? l.sp.name : '？？？' }}</h3>
              <p class="where"><UiIcon name="compass" :size="12" />{{ l.hint }}</p>
              <p v-if="l.met" class="note">{{ l.sp.habit }}</p>
            </div>
          </li>
        </ul>

        <h4>自然奇景 <small>隔幾分鐘偶爾發生一次，先有預兆</small></h4>
        <ul class="legends">
          <li
            v-for="k in PHENOMENON_KINDS"
            :key="k"
            :class="{ met: (store.record.wonders[k] ?? 0) > 0 }"
          >
            <span class="badge"><UiIcon name="sparkle" :size="18" /></span>
            <div class="text">
              <h3>
                {{ (store.record.wonders[k] ?? 0) > 0 ? PHENOMENON_INFO[k].name : '？？？' }}
                <small v-if="store.record.wonders[k]" class="num"
                  >看過 {{ store.record.wonders[k] }} 次</small
                >
              </h3>
              <p class="where">
                <UiIcon name="compass" :size="12" />{{ PHENOMENON_INFO[k].where }}
              </p>
            </div>
          </li>
        </ul>
      </div>

      <ul v-else class="achievements">
        <li v-for="a in achievements" :key="a.id" :class="{ done: a.done }">
          <span class="badge"><UiIcon :name="a.icon" :size="20" /></span>
          <div class="text">
            <h3>{{ a.name }}</h3>
            <p>{{ a.desc }}</p>
            <span v-if="!a.done" class="bar"><i :style="{ width: a.ratio * 100 + '%' }" /></span>
            <small v-if="!a.done" class="num"
              >{{ fmt(Math.min(a.now, a.goal)) }} / {{ fmt(a.goal) }}</small
            >
          </div>
        </li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
.journal {
  position: absolute;
  inset: 0;
  z-index: 10;
  display: grid;
  place-items: center;
  padding: calc(14px + var(--safe-t)) calc(14px + var(--safe-r)) calc(14px + var(--safe-b))
    calc(14px + var(--safe-l));
  background: rgba(2, 12, 24, 0.55);
  animation: fade-in 0.25s ease-out both;
}
.panel {
  width: 100%;
  max-width: 820px;
  max-height: 100%;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: var(--glass-strong);
  animation: rise-in 0.3s ease-out;
}
header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 16px 16px 14px 24px;
  border-bottom: 1px solid var(--line);
}
.tabs {
  display: flex;
  gap: 6px;
}
.tabs button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 34px;
  padding: 0 14px;
  border-radius: 999px;
  border: 1px solid var(--line);
  background: transparent;
  color: var(--ink-2);
  font-size: 14px;
  cursor: pointer;
}
.tabs button:hover {
  background: rgba(255, 255, 255, 0.08);
}
.tabs button.on {
  background: var(--ink);
  border-color: var(--ink);
  color: #06203a;
  font-weight: 700;
}
.tabs small {
  font-size: 11px;
  opacity: 0.65;
}
ul {
  list-style: none;
  margin: 0;
  padding: 16px 24px 20px;
  overflow: auto;
  display: grid;
  gap: 10px;
}
.items {
  grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
}
.achievements {
  grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
}
li {
  display: flex;
  gap: 14px;
  padding: 14px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(255, 255, 255, 0.08);
}
.text {
  min-width: 0;
  flex: 1;
}
h3 {
  margin: 0;
  display: flex;
  align-items: baseline;
  gap: 8px;
  font-size: 15px;
  font-weight: 800;
}
h3 small {
  font-size: 11.5px;
  font-weight: 500;
  color: var(--ink-3);
}
p {
  margin: 4px 0 0;
  font-size: 12.5px;
  color: var(--ink-2);
  line-height: 1.5;
}
.orb {
  flex: none;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  background: radial-gradient(circle at 40% 35%, #fff 0 8%, var(--c) 30%, transparent 72%);
  box-shadow: 0 0 18px var(--c);
}
.items .effect {
  color: var(--ink);
  font-weight: 600;
}
.where {
  display: flex;
  align-items: center;
  gap: 4px;
  color: var(--ink-3);
}
.note {
  font-size: 12px;
  color: var(--ink-3);
}
.items .locked .orb {
  filter: grayscale(1) brightness(0.5);
  box-shadow: none;
}
.items .locked h3 {
  color: var(--ink-3);
}
.badge {
  flex: none;
  display: grid;
  place-items: center;
  width: 42px;
  height: 42px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.07);
  color: var(--ink-3);
}
.achievements li:not(.done) h3 {
  color: var(--ink-2);
}
.achievements .done {
  border-color: rgba(255, 215, 106, 0.4);
  background: rgba(255, 215, 106, 0.08);
}
.achievements .done .badge {
  background: linear-gradient(160deg, #ffe7a0, var(--gold));
  color: #4a3000;
}
.bar {
  display: block;
  height: 4px;
  margin-top: 8px;
  border-radius: 2px;
  background: rgba(255, 255, 255, 0.12);
  overflow: hidden;
}
.bar i {
  display: block;
  height: 100%;
  background: var(--aqua);
}
.lore {
  overflow: auto;
  padding: 6px 24px 20px;
}
.lore h4 {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 8px;
  margin: 14px 0 10px;
  font-size: 14px;
  color: var(--gold);
}
.lore h4 small {
  font-size: 11.5px;
  font-weight: 500;
  color: var(--ink-3);
}
.chapters {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
  gap: 10px;
}
.chapter {
  padding: 14px;
  border-radius: 14px;
  background: rgba(255, 215, 106, 0.05);
  border: 1px solid rgba(255, 215, 106, 0.2);
}
.chapter ol {
  margin: 8px 0 0;
  padding-left: 18px;
  font-size: 12.5px;
  line-height: 1.6;
  color: var(--ink);
}
.chapter li {
  display: list-item;
  padding: 2px 0;
  background: none;
  border: none;
}
.chapter .unread {
  color: var(--ink-3);
}
.legends {
  padding: 0;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  overflow: visible;
}
.legends .met {
  border-color: rgba(255, 215, 106, 0.4);
  background: rgba(255, 215, 106, 0.08);
}
.legends .met .badge {
  background: linear-gradient(160deg, #ffe7a0, var(--gold));
  color: #4a3000;
}
.achievements small {
  display: block;
  margin-top: 3px;
  font-size: 11px;
  color: var(--ink-3);
}
</style>
