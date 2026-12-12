<script setup lang="ts">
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

function onKey(e: KeyboardEvent): void {
  if (e.code !== 'Escape') return
  if (selected.value) selected.value = null
  else emit('close')
}
onMounted(() => {
  window.addEventListener('keydown', onKey)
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
  window.removeEventListener('keydown', onKey)
  stopPortraits?.()
  seenObserver?.disconnect()
})
</script>

<template>
  <div class="dex" @click.self="emit('close')">
    <section class="panel glass">
      <CollectionNav tab="dex" @go="(t) => emit('go', t)" @close="emit('close')" />
      <div class="browse">
        <div class="summary">
          <p class="progress">
            已收集 <b class="num">{{ found }}</b
            ><span class="num">/{{ entries.length }}</span>
            <span class="bar"><i :style="{ width: `${(found / entries.length) * 100}%` }" /></span>
          </p>
          <button
            type="button"
            class="research"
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
            <UiIcon name="chevron" :size="14" class="chev" :class="{ up: showLevels }" />
          </button>
        </div>
        <ol v-if="showLevels" class="levels">
          <li
            v-for="r in RESEARCH_LEVELS"
            :key="r.level"
            :class="{ got: store.research >= r.level }"
          >
            <b class="num">Lv.{{ r.level }}</b>
            <span class="num">{{ r.species }} 種</span>
            <span>{{ r.desc }}</span>
          </li>
        </ol>
        <nav class="tabs">
          <button :class="{ on: tab === 'all' }" @click="tab = 'all'">
            全部 <small class="num">{{ filteredFound }}/{{ filtered.length }}</small>
          </button>
          <button
            v-for="g in groups"
            v-show="countOf(g)[1] > 0"
            :key="g"
            :class="{ on: tab === g }"
            @click="tab = g"
          >
            {{ GROUP_NAMES[g] }} <small class="num">{{ countOf(g)[0] }}/{{ countOf(g)[1] }}</small>
          </button>
        </nav>

        <div class="filters">
          <label class="search">
            <UiIcon name="search" :size="16" />
            <input v-model="query" type="search" placeholder="搜尋名字或編號" />
          </label>
        </div>

        <!-- 各生態域的收集進度：點一下只看那一區；集滿的變金色，沒去過的暗暗的 -->
        <div class="biome-progress" role="list" aria-label="各生態域的收集進度">
          <button
            v-for="s in biomeStats"
            :key="s.b"
            role="listitem"
            :class="{ on: biome === s.b, done: s.done, unvisited: !s.visited }"
            :title="
              !s.visited
                ? '還沒去過這個生態域'
                : s.done && s.b !== 'any'
                  ? '專精：在這裡游速、長大 +10%，道具也比較多'
                  : '集滿這個生態域的生物，就能在這裡得到專精加成'
            "
            @click="pickBiome(s.b)"
          >
            <UiIcon v-if="s.done" name="trophy" :size="13" />
            {{ DEX_BIOME_NAMES[s.b] }}
            <small class="num">{{ s.got }}/{{ s.total }}</small>
          </button>
        </div>
      </div>
      <p v-if="!shown.length" class="empty">找不到符合的生物</p>
      <ul ref="grid" class="grid">
        <li v-for="e in shown" :key="e.sp.key" :data-index="e.index">
          <button
            class="card"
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
    </section>

    <div v-if="selected" class="detail" @click.self="selected = null">
      <article class="glass">
        <button class="icon-btn close" aria-label="返回" @click="selected = null">
          <UiIcon name="close" />
        </button>
        <span class="no num">No.{{ String(selected.no).padStart(3, '0') }}</span>
        <div class="big-pic">
          <img v-if="portraits.get(selected.index)" :src="portraits.get(selected.index)" alt="" />
        </div>
        <h3>{{ selected.sp.name }}</h3>
        <p class="tags">
          <span>{{ GROUP_NAMES[selected.sp.group] }}</span>
          <span>{{ selected.zone }}</span>
          <span>{{ selected.sp.school ? '成群活動' : '獨自行動' }}</span>
          <span v-if="selected.sp.hunter" class="hunter">掠食者</span>
          <span v-if="selected.sp.glow > 0" class="glow">會發光</span>
        </p>
        <dl>
          <div>
            <dt>稀有度</dt>
            <dd>
              <span class="stars">{{ stars(RARITY[selected.index]!) }}</span>
              {{ RARITY[selected.index]!.text }}
            </dd>
          </div>
          <div>
            <dt>難抓程度</dt>
            <dd>
              <span class="stars">{{ stars(DIFFICULTY[selected.index]!) }}</span>
              {{ DIFFICULTY[selected.index]!.text }}
            </dd>
          </div>
          <div>
            <dt>{{ selected.sp.group === 'jelly' ? '傘徑' : '體長' }}</dt>
            <dd>{{ lengthText(selected.sp.length) }}</dd>
          </div>
          <div>
            <dt>出沒深度</dt>
            <dd>{{ depthText(selected.sp) }}</dd>
          </div>
          <div>
            <dt>{{ selected.sp.habitat === 'air' ? '飛行速度' : '游速' }}</dt>
            <dd>{{ swimText(selected.sp) }}</dd>
          </div>
          <div v-if="selected.sp.habitat !== 'air'">
            <dt>轉彎</dt>
            <dd>{{ turnText(selected.sp) }}</dd>
          </div>
          <div v-if="selected.sp.habitat !== 'air'">
            <dt>逃跑</dt>
            <dd>{{ ESCAPE_TEXT[ESCAPES[selected.index]!.style] }}</dd>
          </div>
          <div>
            <dt>活動時段</dt>
            <dd>{{ activeText(selected.sp) }}</dd>
          </div>
          <div>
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
      </article>
    </div>
  </div>
</template>

<style scoped>
.dex {
  position: absolute;
  inset: 0;
  z-index: 10;
  display: grid;
  place-items: center;
  padding: calc(14px + var(--safe-t)) calc(14px + var(--safe-r)) calc(14px + var(--safe-b))
    calc(14px + var(--safe-l));
  background: rgba(2, 12, 24, 0.2);
  animation: fade-in 0.25s ease-out both;
}
.panel {
  width: 100%;
  max-width: 960px;
  max-height: 100%;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: var(--glass-strong);
  animation: rise-in 0.3s ease-out;
}
header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 20px 20px 12px 24px;
}
h2 {
  margin: 0;
  font-family: var(--font-round);
  font-size: 22px;
  font-weight: 800;
  letter-spacing: 0.08em;
}
.progress {
  display: flex;
  align-items: center;
  gap: 4px;
  margin: 8px 0 0;
  font-size: 13px;
  color: var(--ink-3);
}
.progress b {
  color: var(--gold);
  font-size: 15px;
}
.bar {
  width: 140px;
  height: 5px;
  margin-left: 10px;
  border-radius: 3px;
  background: rgba(255, 255, 255, 0.12);
  overflow: hidden;
}
.bar i {
  display: block;
  height: 100%;
  background: linear-gradient(90deg, var(--gold), var(--accent));
}
.biome-progress {
  flex: none;
  display: flex;
  gap: 6px;
  padding: 0 24px 10px;
  overflow-x: auto;
  scrollbar-width: none;
}
.biome-progress button {
  flex: none;
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 4px 10px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.04);
  color: var(--ink);
  font: inherit;
  font-size: 12.5px;
  cursor: pointer;
}
.biome-progress small {
  color: var(--ink-2);
  font-size: 11px;
}
.biome-progress .on {
  background: rgba(94, 230, 216, 0.18);
  border-color: rgba(94, 230, 216, 0.6);
}
.research {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 10px;
  margin: 6px 0 0;
  padding: 0;
  border: none;
  background: none;
  font-size: 12.5px;
  color: var(--ink-2);
  cursor: pointer;
  text-align: left;
}
.research > b {
  color: var(--gold);
}
.research span b {
  color: var(--ink);
}
.levels {
  margin: 8px 0 0;
  padding: 0;
  list-style: none;
  display: grid;
  gap: 3px;
  font-size: 12px;
  color: var(--ink-3);
}
.levels li {
  display: flex;
  gap: 10px;
}
.levels li b {
  width: 34px;
}
.levels li span:first-of-type {
  width: 46px;
}
.levels .got {
  color: var(--ink);
}
.levels .got b {
  color: var(--gold);
}
.biome-progress .done {
  color: var(--gold);
  border-color: rgba(255, 215, 106, 0.5);
}
.biome-progress .unvisited {
  opacity: 0.45;
}
.filters {
  flex: none;
  display: flex;
  gap: 8px;
  padding: 0 24px 10px;
}
.search {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 0 12px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.08);
  border: 1px solid rgba(255, 255, 255, 0.12);
  color: var(--ink-2);
}
.search input,
.filters select {
  font: inherit;
  font-size: 14px;
  color: var(--ink);
  background: transparent;
  border: 0;
  outline: none;
}
.search input {
  flex: 1;
  min-width: 0;
  padding: 8px 0;
}
.search input::placeholder {
  color: var(--ink-3, rgba(255, 255, 255, 0.45));
}
.filters select {
  flex: none;
  padding: 8px 12px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.08);
  border: 1px solid rgba(255, 255, 255, 0.12);
  cursor: pointer;
}
.filters select option {
  color: #0c2236;
}
.empty {
  margin: 24px;
  text-align: center;
  color: var(--ink-2);
}
.tabs {
  flex: none;
  display: flex;
  gap: 6px;
  padding: 0 24px 12px;
  overflow-x: auto;
  scrollbar-width: none;
}
.tabs button {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 13px;
  border-radius: 999px;
  border: 1px solid var(--line);
  background: transparent;
  color: var(--ink-2);
  font-size: 13px;
  cursor: pointer;
  transition: background 0.15s;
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
.grid {
  list-style: none;
  margin: 0;
  padding: 4px 24px 16px;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
  gap: 10px;
  overflow: auto;
  border-top: 1px solid var(--line);
  padding-top: 16px;
}
.card {
  position: relative;
  width: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  padding: 10px 8px 12px;
  border: 1px solid var(--line);
  border-radius: 14px;
  background:
    radial-gradient(ellipse at 50% 35%, rgba(70, 150, 210, 0.22), transparent 70%),
    rgba(255, 255, 255, 0.03);
  cursor: pointer;
  transition:
    transform 0.15s ease,
    border-color 0.15s ease;
}
.card:not(.locked):hover {
  transform: translateY(-2px);
  border-color: var(--line-2);
}
.card.locked {
  cursor: default;
  background: rgba(255, 255, 255, 0.02);
}
.no {
  align-self: flex-start;
  font-size: 11px;
  color: var(--ink-3);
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
/* 還沒收集的生物只看得到剪影 */
.locked .pic img {
  filter: brightness(0) invert(0.2);
  opacity: 0.6;
}
.name {
  font-size: 14px;
  font-weight: 700;
  text-align: center;
}
.locked .name {
  color: var(--ink-3);
  font-weight: 500;
}
.zone {
  font-size: 11px;
  color: var(--ink-3);
}
.foot {
  margin: 0;
  padding: 10px 24px 16px;
  font-size: 12px;
  color: var(--ink-3);
  border-top: 1px solid var(--line);
}

.detail {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  padding: inherit;
  background: rgba(2, 10, 20, 0.5);
  animation: fade-in 0.2s ease-out;
}
article {
  position: relative;
  width: min(460px, 100%);
  max-height: 100%;
  box-sizing: border-box;
  overflow: auto;
  padding: 22px 24px 24px;
  background: var(--glass-strong);
  animation: rise-in 0.25s ease-out;
}
.close {
  flex: none;
}
article .close {
  position: absolute;
  top: 12px;
  right: 12px;
}
article .no {
  font-size: 12px;
}
.big-pic {
  margin: 4px -24px 0;
  aspect-ratio: 18 / 11;
  display: grid;
  place-items: center;
  background: radial-gradient(ellipse at center, rgba(70, 150, 210, 0.35), transparent 70%);
}
.big-pic img {
  width: 82%;
}
h3 {
  margin: 4px 0 10px;
  font-family: var(--font-round);
  font-size: 26px;
  font-weight: 800;
  text-align: center;
  letter-spacing: 0.06em;
}
.tags {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 6px;
  margin: 0 0 16px;
}
.tags span {
  padding: 2px 10px;
  border-radius: 999px;
  border: 1px solid var(--line);
  background: rgba(255, 255, 255, 0.06);
  font-size: 12px;
  color: var(--ink-2);
}
.tags .hunter {
  color: #ffc9a0;
  border-color: rgba(255, 179, 92, 0.45);
}
.tags .glow {
  color: #a8fff2;
  border-color: rgba(94, 230, 216, 0.45);
}
dl {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  margin: 0 0 16px;
}
dl div {
  padding: 10px 12px;
  border-radius: var(--radius-sm);
  background: rgba(255, 255, 255, 0.05);
}
dt {
  font-size: 11px;
  color: var(--ink-3);
}
dd {
  margin: 2px 0 0;
  font-family: var(--font-round);
  font-size: 15px;
  font-weight: 700;
}
.desc h4 {
  margin: 14px 0 4px;
  font-size: 12px;
  letter-spacing: 0.2em;
  color: var(--accent);
}
.desc p {
  margin: 0;
  font-size: 14px;
  line-height: 1.75;
  color: var(--ink-2);
}
.traits {
  list-style: none;
  margin: 16px 0 0;
  padding: 12px 14px;
  border-radius: var(--radius-sm);
  background: rgba(255, 179, 92, 0.08);
  border: 1px solid rgba(255, 179, 92, 0.25);
  font-size: 13px;
  line-height: 1.6;
  color: var(--ink-2);
}
.traits li + li {
  margin-top: 6px;
}
.traits b {
  margin-right: 8px;
  color: var(--accent);
}
@media (max-width: 640px) {
  header {
    padding: 16px 12px 10px 16px;
  }
  .tabs,
  .filters,
  .grid,
  .foot {
    padding-left: 14px;
    padding-right: 14px;
  }
  .grid {
    grid-template-columns: repeat(auto-fill, minmax(104px, 1fr));
    gap: 8px;
  }
  .bar {
    width: 80px;
  }
}
.stars {
  color: var(--gold);
  letter-spacing: 0.05em;
  margin-right: 4px;
}

.dex {
  grid-template: minmax(0, 1fr) / minmax(0, 1fr);
}
.panel {
  box-sizing: border-box;
}
@media (max-width: 720px), (max-height: 500px) {
  .dex {
    padding: var(--safe-t) var(--safe-r) var(--safe-b) var(--safe-l);
    background: rgba(0, 24, 46, 0.18);
  }
  .panel {
    height: 100%;
    border: 0;
    border-radius: 0;
  }
  .panel > .cnav {
    padding: 8px;
    align-items: center;
  }
}

.summary,
.levels {
  padding: 8px 16px;
}
.levels {
  overflow: auto;
  max-height: 20vh;
  flex: none;
}
.search input {
  font-size: 16px;
}
@media (max-width: 720px), (max-height: 500px) {
  .tabs button,
  .biome-progress button {
    border-radius: 8px;
    min-height: 38px;
  }
  .biome-progress,
  .filters,
  .tabs {
    padding: 4px 10px;
    flex: none;
  }
  .grid {
    padding: 10px;
    grid-template-columns: repeat(auto-fill, minmax(94px, 1fr));
  }
  .progress {
    margin: 0;
  }
}
@media (max-height: 500px) {
  .panel {
    overflow-y: auto;
  }
  .panel > * {
    flex: none;
  }
  .cnav {
    position: sticky;
    top: 0;
    background: rgba(0, 24, 46, 0.18);
    z-index: 2;
  }
  .grid {
    min-height: 65dvh;
  }
}
@media (min-width: 560px) and (max-height: 500px) {
  .panel {
    display: grid;
    grid-template-columns: 42% minmax(0, 1fr);
    grid-template-rows: auto minmax(0, 1fr);
    overflow: hidden;
  }
  .cnav {
    grid-column: 1/-1;
  }
  .browse {
    min-width: 0;
    overflow: auto;
  }
  .grid {
    min-height: 0;
    grid-column: 2;
    grid-row: 2;
    align-content: start;
    border-left: 1px solid var(--line);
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
</style>
