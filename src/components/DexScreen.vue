<script setup lang="ts">
import UiDialog from './UiDialog.vue'
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  shallowRef,
  useTemplateRef,
  watch,
} from 'vue'
import { type Group, PLAYER_SPECIES, SPECIES, type Species } from '@/game/sim/species'
import UiIcon from './UiIcon.vue'
import CollectionNav, { type CollectionTab } from './CollectionNav.vue'
import { DEX_ZONES, dexZone, GROUP_NAMES, lengthText, TRAIT_INFO } from '@/game/dexInfo'
import { cachedPortraits, onPortraits, requestPortraits } from '@/game/render/portraits'
import type { Biome } from '@/game/sim/terrain'
import { biomeProgress, DEX_BIOMES, DEX_BIOME_NAMES, type DexBiome } from '@/game/biomeInfo'
import { ESCAPES, ESCAPE_TEXT } from '@/game/sim/escape'
import { DIFFICULTY, RARITY, stars } from '@/game/dexRating'
import { useGameStore } from '@/stores/game'
import { RESEARCH_LEVELS } from '@/game/meta'

const emit = defineEmits<{ close: []; go: [tab: CollectionTab] }>()
const store = useGameStore()

interface Entry {
  index: number
  no: number
  sp: Species
  seen: boolean
  eaten: number
  zone: string
}

const entries = computed<Entry[]>(() =>
  SPECIES.map((sp, index) => ({ sp, index }))
    .filter(({ index }) => index !== PLAYER_SPECIES)
    .map(({ sp, index }, i) => ({
      index,
      no: i + 1,
      sp,
      seen: store.dex.seen.includes(sp.key),
      eaten: store.dex.eaten[sp.key] ?? 0,
      zone: DEX_ZONES[dexZone(sp)]!,
    })),
)
const found = computed(() => entries.value.filter((e) => e.seen).length)
/** 研究員等級：下一級要收集幾種、獎勵是什麼。 */
const nextLevel = computed(() => RESEARCH_LEVELS.find((r) => r.level === store.research + 1))
const showLevels = ref(false)

/** 分類頁籤：全部，或某一類生物。 */
const groups = Object.keys(GROUP_NAMES) as Group[]
const tab = ref<Group | 'all'>('all')
/** 生態域篩選：全部、某個生態域，或「到處都有」（不限生態域的物種）。 */
const biome = ref<Biome | 'all' | 'any'>('all')
/** 搜尋：比對名字（還沒收集的只比對編號，免得被搜尋爆雷）。 */
const query = ref('')
const grid = useTemplateRef<HTMLElement>('grid')
watch([tab, biome, query], () => grid.value?.scrollTo({ top: 0 }))

/** 每個生態域的收集進度：[收集到, 總數, 去過沒有]。 */
const biomeStats = computed(() =>
  DEX_BIOMES.map((b) => {
    const [got, total] = biomeProgress(b, store.dex.seen)
    return {
      b,
      got,
      total,
      done: got === total,
      visited: b === 'any' || store.dex.visited.includes(b),
    }
  }),
)
function pickBiome(b: DexBiome): void {
  biome.value = biome.value === b ? 'all' : b
}

function inBiome(e: Entry): boolean {
  if (biome.value === 'all') return true
  if (biome.value === 'any') return !e.sp.biomes?.length
  return e.sp.biomes?.includes(biome.value) ?? false
}
function matches(e: Entry): boolean {
  const q = query.value.trim().toLowerCase()
  if (!q) return true
  if (String(e.no).padStart(3, '0').includes(q)) return true
  return e.seen && (e.sp.name.toLowerCase().includes(q) || e.sp.key.includes(q))
}
/** 套用生態域與搜尋後的清單（頁籤的數量也跟著變）。 */
const filtered = computed(() => entries.value.filter((e) => inBiome(e) && matches(e)))
const shown = computed(() =>
  tab.value === 'all' ? filtered.value : filtered.value.filter((e) => e.sp.group === tab.value),
)
function countOf(g: Group): [number, number] {
  const list = filtered.value.filter((e) => e.sp.group === g)
  return [list.filter((e) => e.seen).length, list.length]
}
const filteredFound = computed(() => filtered.value.filter((e) => e.seen).length)

// 肖像捲到哪畫到哪：卡片進入畫面才排進去畫
const portraits = shallowRef<ReadonlyMap<number, string>>(new Map(cachedPortraits()))
const selected = ref<Entry | null>(null)
let stopPortraits: (() => void) | null = null
let seenObserver: IntersectionObserver | null = null

function observeCards(): void {
  const root = grid.value
  if (!root || !seenObserver) return
  seenObserver.disconnect()
  for (const el of root.querySelectorAll('[data-index]')) seenObserver.observe(el)
}
watch(shown, () => void nextTick(observeCards))
watch(selected, (e) => e && requestPortraits([e.index]))

function depthText(sp: Species): string {
  if (sp.habitat === 'cave') return '只在洞窟裡'
  if (sp.habitat === 'air') return '海面上空'
  return sp.maxDepth >= 10000 ? `${sp.minDepth} m 以下` : `${sp.minDepth}–${sp.maxDepth} m`
}

/** 速度（公尺/秒）寫成好懂的文字：很慢的用每秒幾公分，快的用時速。 */
function speedText(mps: number): string {
  if (mps < 0.28) return `每秒約 ${Math.max(1, Math.round(mps * 100))} 公分`
  const kmh = mps * 3.6
  return `時速約 ${kmh < 10 ? kmh.toFixed(1) : Math.round(kmh)} 公里`
}

function swimText(sp: Species): string {
  if (sp.habitat === 'air') return `飛行${speedText(sp.cruise)}，俯衝${speedText(sp.burst)}`
  return `平常${speedText(sp.cruise)}，最快${speedText(sp.burst)}`
}

function turnText(sp: Species): string {
  const r = sp.turnRadius
  const feel = r <= 0.25 ? '非常靈活' : r <= 0.45 ? '靈活' : r <= 0.75 ? '普通' : '轉彎很大'
  return `半徑約 ${r} 個身長（${feel}）`
}

function activeText(sp: Species): string {
  if (sp.migrate) return '白天在深處，晚上浮上來'
  if (sp.active === 'night') return '夜行性'
  if (sp.active === 'day') return '日行性'
  return '日夜都活動'
}

onMounted(() => {
  stopPortraits = onPortraits((urls) => (portraits.value = new Map(urls)))
  seenObserver = new IntersectionObserver(
    (list) => {
      const want = list
        .filter((x) => x.isIntersecting)
        .map((x) => Number((x.target as HTMLElement).dataset.index))
      try {
        if (want.length) requestPortraits(want)
      } catch {
        // 無法建立額外的 WebGL context 時就不顯示肖像
      }
    },
    { root: grid.value, rootMargin: '200px 0px' },
  )
  observeCards()
})
onBeforeUnmount(() => {
  stopPortraits?.()
  seenObserver?.disconnect()
})
</script>

<template>
  <UiDialog class="panel" fullscreen label="收藏" @close="emit('close')">
    <CollectionNav tab="dex" @go="(t) => emit('go', t)" @close="emit('close')" />
    <div class="browse">
      <div class="summary">
        <p class="found">
          已收集 <b class="num">{{ found }}</b
          ><span class="num">/{{ entries.length }}</span>
          <span class="progress" :style="{ '--v': found / entries.length }" />
        </p>
        <button
          type="button"
          class="chip research"
          :class="{ selected: showLevels }"
          :aria-expanded="showLevels"
          @click="showLevels = !showLevels"
        >
          <b>研究員 Lv.{{ store.research }}</b>
          <span v-if="nextLevel"
            >再 <b class="num">{{ nextLevel.species - store.dex.seen.length }}</b> 種升級：{{
              nextLevel.reward
            }}</span
          >
          <span v-else>已經是最高等級</span>
          <UiIcon name="chevron" :size="18" class="chev" :class="{ up: showLevels }" />
        </button>
      </div>
      <ol v-if="showLevels" class="levels">
        <li v-for="r in RESEARCH_LEVELS" :key="r.level" :class="{ got: store.research >= r.level }">
          <b class="num">Lv.{{ r.level }}</b>
          <span class="num">{{ r.species }} 種</span>
          <span>{{ r.desc }}</span>
        </li>
      </ol>
      <nav class="chips groups" aria-label="生物分類">
        <button class="chip" :aria-pressed="tab === 'all'" @click="tab = 'all'">
          全部 <small class="num">{{ filteredFound }}/{{ filtered.length }}</small>
        </button>
        <button
          v-for="g in groups"
          v-show="countOf(g)[1] > 0"
          :key="g"
          class="chip"
          :aria-pressed="tab === g"
          @click="tab = g"
        >
          {{ GROUP_NAMES[g] }} <small class="num">{{ countOf(g)[0] }}/{{ countOf(g)[1] }}</small>
        </button>
      </nav>

      <div class="filters">
        <label class="search-bar">
          <UiIcon name="search" :size="24" />
          <input v-model="query" type="search" placeholder="搜尋名字或編號" />
        </label>
      </div>

      <!-- 各生態域的收集進度：點一下只看那一區；集滿的變金色，沒去過的暗暗的 -->
      <div class="chips biome-progress" role="list" aria-label="各生態域的收集進度">
        <button
          v-for="s in biomeStats"
          :key="s.b"
          role="listitem"
          class="chip"
          :class="{ selected: biome === s.b, done: s.done, unvisited: !s.visited }"
          :title="
            !s.visited
              ? '還沒去過這個生態域'
              : s.done && s.b !== 'any'
                ? '專精：在這裡游速、長大 +10%，道具也比較多'
                : '集滿這個生態域的生物，就能在這裡得到專精加成'
          "
          @click="pickBiome(s.b)"
        >
          <UiIcon v-if="s.done" name="trophy" :size="18" />
          {{ DEX_BIOME_NAMES[s.b] }}
          <small class="num">{{ s.got }}/{{ s.total }}</small>
        </button>
      </div>
    </div>
    <p v-if="!shown.length" class="empty">找不到符合的生物</p>
    <ul ref="grid" class="grid">
      <li v-for="e in shown" :key="e.sp.key" :data-index="e.index">
        <button
          class="card card-btn"
          :class="{ locked: !e.seen }"
          :disabled="!e.seen"
          @click="selected = e"
        >
          <span class="no num">{{ String(e.no).padStart(3, '0') }}</span>
          <span class="pic">
            <img v-if="portraits.get(e.index)" :src="portraits.get(e.index)" alt="" />
          </span>
          <span class="name">{{ e.seen ? e.sp.name : '尚未發現' }}</span>
          <span class="zone">{{ e.zone }}</span>
        </button>
      </li>
    </ul>
  </UiDialog>
  <UiDialog v-if="selected" class="detail" :label="selected.sp.name" @close="selected = null">
    <button class="icon-btn close" aria-label="返回" @click="selected = null">
      <UiIcon name="close" :size="24" />
    </button>
    <span class="no num">No.{{ String(selected.no).padStart(3, '0') }}</span>
    <div class="big-pic">
      <img v-if="portraits.get(selected.index)" :src="portraits.get(selected.index)" alt="" />
    </div>
    <h3>{{ selected.sp.name }}</h3>
    <p class="tags">
      <span class="tag">{{ GROUP_NAMES[selected.sp.group] }}</span>
      <span class="tag">{{ selected.zone }}</span>
      <span class="tag">{{ selected.sp.school ? '成群活動' : '獨自行動' }}</span>
      <span v-if="selected.sp.hunter" class="tag hunter">掠食者</span>
      <span v-if="selected.sp.glow > 0" class="tag glow">會發光</span>
    </p>
    <dl>
      <div class="card-filled">
        <dt>稀有度</dt>
        <dd>
          <span class="stars">{{ stars(RARITY[selected.index]!) }}</span>
          {{ RARITY[selected.index]!.text }}
        </dd>
      </div>
      <div class="card-filled">
        <dt>難抓程度</dt>
        <dd>
          <span class="stars">{{ stars(DIFFICULTY[selected.index]!) }}</span>
          {{ DIFFICULTY[selected.index]!.text }}
        </dd>
      </div>
      <div class="card-filled">
        <dt>{{ selected.sp.group === 'jelly' ? '傘徑' : '體長' }}</dt>
        <dd>{{ lengthText(selected.sp.length) }}</dd>
      </div>
      <div class="card-filled">
        <dt>出沒深度</dt>
        <dd>{{ depthText(selected.sp) }}</dd>
      </div>
      <div class="card-filled">
        <dt>{{ selected.sp.habitat === 'air' ? '飛行速度' : '游速' }}</dt>
        <dd>{{ swimText(selected.sp) }}</dd>
      </div>
      <div v-if="selected.sp.habitat !== 'air'" class="card-filled">
        <dt>轉彎</dt>
        <dd>{{ turnText(selected.sp) }}</dd>
      </div>
      <div v-if="selected.sp.habitat !== 'air'" class="card-filled">
        <dt>逃跑</dt>
        <dd>{{ ESCAPE_TEXT[ESCAPES[selected.index]!.style] }}</dd>
      </div>
      <div class="card-filled">
        <dt>活動時段</dt>
        <dd>{{ activeText(selected.sp) }}</dd>
      </div>
      <div class="card-filled">
        <dt>你吃掉過</dt>
        <dd>{{ selected.eaten }} 隻</dd>
      </div>
    </dl>
    <section class="desc">
      <h4>外觀</h4>
      <p>{{ selected.sp.look }}</p>
      <h4>習性</h4>
      <p>{{ selected.sp.habit }}</p>
      <h4>棲地</h4>
      <p>{{ selected.sp.home }}</p>
    </section>
    <ul v-if="selected.sp.traits?.length" class="traits">
      <li v-for="t in selected.sp.traits" :key="t">
        <b>{{ TRAIT_INFO[t].name }}</b
        >{{ TRAIT_INFO[t].desc }}
      </li>
    </ul>
  </UiDialog>
</template>

<style scoped>
.panel {
  --dialog-padding: 0;
  width: min(960px, 100%);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.summary {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--md-space-2) var(--md-space-4);
  padding: var(--md-space-4) var(--md-space-6) 0;
}
.found {
  display: flex;
  align-items: center;
  gap: var(--md-space-1);
  margin: 0;
  font: var(--md-type-body-m);
  color: var(--md-on-surface-variant);
}
.found b {
  font: var(--md-type-title-m);
  color: var(--md-primary);
}
.found .progress {
  width: 160px;
  margin-left: var(--md-space-3);
}
.research {
  max-width: 100%;
  overflow: hidden;
}
.research > b {
  font-weight: inherit;
  color: var(--md-primary);
}
.research span b {
  font-weight: inherit;
  color: var(--md-on-surface);
}
.chev {
  transition: rotate var(--md-dur-short) var(--md-ease-standard);
}
.chev.up {
  rotate: 180deg;
}
.levels {
  flex: none;
  display: grid;
  gap: var(--md-space-1);
  max-height: 20vh;
  overflow: auto;
  margin: var(--md-space-3) var(--md-space-6) 0;
  padding: var(--md-space-3) var(--md-space-4);
  border-radius: var(--md-shape-md);
  background: var(--md-surface-container);
  list-style: none;
  font: var(--md-type-body-s);
  color: var(--md-on-surface-variant);
}
.levels li {
  display: flex;
  gap: var(--md-space-3);
}
.levels li b {
  width: 36px;
  font-weight: 500;
}
.levels li span:first-of-type {
  width: 48px;
}
.levels .got {
  color: var(--md-on-surface);
}
.levels .got b {
  color: var(--md-primary);
}
/* Rows of filter chips, 8 apart, scrolling sideways */
.chips {
  flex: none;
  display: flex;
  gap: var(--md-space-2);
  padding: var(--md-space-4) var(--md-space-6) 0;
  overflow-x: auto;
  scrollbar-width: none;
}
.biome-progress {
  padding-bottom: var(--md-space-4);
}
.biome-progress .done:not(.selected) {
  color: var(--md-primary);
}
.biome-progress .unvisited {
  opacity: 0.38;
}
.filters {
  flex: none;
  padding: var(--md-space-4) var(--md-space-6) 0;
}
.empty {
  margin: var(--md-space-6);
  text-align: center;
  font: var(--md-type-body-m);
  color: var(--md-on-surface-variant);
}
.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(136px, 1fr));
  align-content: start;
  gap: var(--md-space-2);
  margin: 0;
  padding: var(--md-space-4) var(--md-space-6) var(--md-space-6);
  overflow: auto;
  list-style: none;
  border-top: 1px solid var(--md-outline-variant);
}
/* Filled cards; the ones not found yet keep only a silhouette */
.card {
  width: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  padding: var(--md-space-3);
  border: 0;
  border-radius: var(--md-shape-md);
  background: var(--md-surface-container-highest);
  color: var(--md-on-surface);
}
.card.locked {
  background: var(--md-surface-container);
}
.no {
  align-self: flex-start;
  font: var(--md-type-label-s);
  color: var(--md-on-surface-variant);
}
.pic {
  width: 100%;
  aspect-ratio: 18 / 11;
  display: grid;
  place-items: center;
}
.pic img {
  max-width: 100%;
  max-height: 100%;
}
.locked .pic img {
  filter: brightness(0) invert(0.2);
  opacity: 0.6;
}
.name {
  font: var(--md-type-title-s);
  text-align: center;
}
.locked .name {
  font-weight: 400;
  color: var(--md-on-surface-variant);
}
.zone {
  font: var(--md-type-label-s);
  color: var(--md-on-surface-variant);
}

/* Species detail: a basic dialog */
.detail {
  width: min(480px, 100%);
  overflow: auto;
}
.detail .close {
  position: absolute;
  top: var(--md-space-3);
  right: var(--md-space-3);
}
.detail .no {
  font: var(--md-type-label-m);
}
.big-pic {
  display: grid;
  place-items: center;
  aspect-ratio: 18 / 11;
  margin-top: var(--md-space-2);
  border-radius: var(--md-shape-lg);
  background:
    radial-gradient(
      ellipse at center,
      rgb(var(--md-on-surface-variant-rgb) / 0.3),
      transparent 70%
    ),
    var(--md-surface-container);
}
.big-pic img {
  width: 82%;
}
h3 {
  margin: var(--md-space-4) 0 var(--md-space-3);
  font: var(--md-type-headline-s-em);
  text-align: center;
}
.tags {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: var(--md-space-2);
  margin: 0 0 var(--md-space-4);
}
.tags .hunter {
  background: var(--md-error-container);
  color: var(--md-on-error-container);
}
.tags .glow {
  background: var(--md-tertiary-container);
  color: var(--md-on-tertiary-container);
}
dl {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--md-space-2);
  margin: 0;
}
dl .card-filled {
  padding: var(--md-space-3) var(--md-space-4);
}
dt {
  font: var(--md-type-label-m);
  color: var(--md-on-surface-variant);
}
dd {
  margin: 2px 0 0;
  font: var(--md-type-title-m);
}
.stars {
  margin-right: var(--md-space-1);
  color: var(--md-primary);
  letter-spacing: 0.05em;
}
.desc h4 {
  margin: var(--md-space-6) 0 var(--md-space-1);
  font: var(--md-type-title-s);
  color: var(--md-primary);
}
.desc h4 + p + h4,
.desc p + h4 {
  margin-top: var(--md-space-4);
}
.desc p {
  margin: 0;
  font: var(--md-type-body-m);
  color: var(--md-on-surface-variant);
}
.traits {
  margin: var(--md-space-6) 0 0;
  padding: var(--md-space-4);
  border-radius: var(--md-shape-md);
  background: var(--md-secondary-container);
  list-style: none;
  font: var(--md-type-body-m);
  color: var(--md-on-secondary-container);
}
.traits li + li {
  margin-top: var(--md-space-2);
}
.traits b {
  margin-right: var(--md-space-2);
  font-weight: 500;
}

@media (max-width: 640px) {
  .summary,
  .chips,
  .filters {
    padding-left: var(--md-space-4);
    padding-right: var(--md-space-4);
  }
  .levels {
    margin-inline: var(--md-space-4);
  }
  .grid {
    grid-template-columns: repeat(auto-fill, minmax(104px, 1fr));
    padding: var(--md-space-4);
  }
  .found .progress {
    width: 80px;
  }
}
@media (max-width: 720px), (max-height: 479px) {
  .panel {
    height: 100%;
  }
}
/* Short screens: tighter rows so the grid still gets room */
@media (max-height: 500px) {
  .summary,
  .chips,
  .filters {
    padding-top: var(--md-space-2);
  }
  .biome-progress {
    padding-bottom: var(--md-space-2);
  }
  .search-bar {
    height: 48px;
  }
  .grid {
    padding: var(--md-space-2) var(--md-space-4) var(--md-space-4);
    grid-template-columns: repeat(auto-fill, minmax(96px, 1fr));
  }
}
/* Landscape phone: filters on the left, the grid on the right */
@media (min-width: 560px) and (max-height: 500px) {
  .panel {
    display: grid;
    grid-template-columns: 40% minmax(0, 1fr);
    grid-template-rows: auto minmax(0, 1fr);
  }
  .cnav {
    grid-column: 1/-1;
  }
  .browse {
    min-width: 0;
    overflow: auto;
    padding-bottom: var(--md-space-4);
  }
  .browse .chips {
    flex-wrap: wrap;
    overflow: visible;
  }
  .grid {
    grid-column: 2;
    grid-row: 2;
    min-height: 0;
    border-top: 0;
    border-left: 1px solid var(--md-outline-variant);
  }
  .empty {
    grid-column: 2;
    grid-row: 2;
  }
}
@media (min-height: 501px), (max-width: 559px) {
  .browse {
    display: contents;
  }
}
@media (max-height: 500px) and (max-width: 559px) {
  .panel {
    overflow-y: auto;
  }
  .panel > * {
    flex: none;
  }
  .grid {
    min-height: 65dvh;
  }
}
</style>
