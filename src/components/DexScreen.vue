<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { PLAYER_SPECIES, SPECIES, type Species } from '@/game/sim/species'
import { DEX_INFO, DEX_ZONES, TRAIT_INFO } from '@/game/dexInfo'
import { speciesPortraits } from '@/game/render/portraits'
import { useGameStore } from '@/stores/game'

const emit = defineEmits<{ close: [] }>()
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
      zone: DEX_ZONES[DEX_INFO[sp.key]?.zone ?? 0]!,
    })),
)
const found = computed(() => entries.value.filter((e) => e.seen).length)

// 肖像在下一個畫格才渲染，讓圖鑑先顯示出來
const portraits = shallowRef<string[]>([])
const selected = ref<Entry | null>(null)

function depthText(sp: Species): string {
  if (sp.habitat === 'cave') return '只在洞窟裡'
  if (sp.habitat === 'air') return '海面上空'
  return sp.maxDepth >= 4000 ? `${sp.minDepth} m 以下` : `${sp.minDepth}–${sp.maxDepth} m`
}

function onKey(e: KeyboardEvent): void {
  if (e.code !== 'Escape') return
  if (selected.value) selected.value = null
  else emit('close')
}
onMounted(() => {
  window.addEventListener('keydown', onKey)
  requestAnimationFrame(() => {
    try {
      portraits.value = speciesPortraits()
    } catch {
      // 無法建立額外的 WebGL context 時就不顯示肖像
    }
  })
})
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <div class="dex" @click.self="emit('close')">
    <section class="panel">
      <header>
        <div>
          <h2>魚類圖鑑</h2>
          <p class="progress">
            已收集 <b>{{ found }}</b> / {{ entries.length }}
            <span class="bar"><i :style="{ width: `${(found / entries.length) * 100}%` }" /></span>
          </p>
        </div>
        <button class="close" aria-label="關閉" @click="emit('close')">✕</button>
      </header>

      <ul class="grid">
        <li v-for="e in entries" :key="e.sp.key">
          <button
            class="card"
            :class="{ locked: !e.seen }"
            :disabled="!e.seen"
            @click="selected = e"
          >
            <span class="no">No.{{ String(e.no).padStart(2, '0') }}</span>
            <span class="pic">
              <img v-if="portraits[e.index]" :src="portraits[e.index]" alt="" />
            </span>
            <span class="name">{{ e.seen ? e.sp.name : '？？？' }}</span>
            <span class="zone">{{ e.zone }}</span>
          </button>
        </li>
      </ul>
      <p class="foot">吃到一種魚才會把牠收進圖鑑。還沒收集的魚在海裡會發出彩色的光。</p>
    </section>

    <div v-if="selected" class="detail" @click.self="selected = null">
      <article>
        <button class="close" aria-label="返回" @click="selected = null">✕</button>
        <span class="no">No.{{ String(selected.no).padStart(2, '0') }}</span>
        <div class="big-pic">
          <img v-if="portraits[selected.index]" :src="portraits[selected.index]" alt="" />
        </div>
        <h3>{{ selected.sp.name }}</h3>
        <p class="tags">
          <span>{{ selected.zone }}</span>
          <span>{{ selected.sp.school ? '成群活動' : '獨自行動' }}</span>
          <span v-if="selected.sp.hunter" class="hunter">掠食者</span>
          <span v-if="selected.sp.glow > 0" class="glow">會發光</span>
        </p>
        <dl>
          <div>
            <dt>體長</dt>
            <dd>{{ selected.sp.size }} m</dd>
          </div>
          <div>
            <dt>出沒深度</dt>
            <dd>{{ depthText(selected.sp) }}</dd>
          </div>
          <div>
            <dt>最高速度</dt>
            <dd>{{ selected.sp.speed }} m/s</dd>
          </div>
          <div>
            <dt>你吃掉過</dt>
            <dd>{{ selected.eaten }} 條</dd>
          </div>
        </dl>
        <p class="desc">{{ DEX_INFO[selected.sp.key]?.desc }}</p>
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
  padding: max(16px, env(safe-area-inset-top)) 14px max(16px, env(safe-area-inset-bottom));
  background: rgba(2, 12, 22, 0.6);
  backdrop-filter: blur(4px);
  color: #e6f6ff;
  animation: fade 0.25s ease-out both;
}
.panel {
  width: 100%;
  max-width: 920px;
  max-height: 100%;
  display: flex;
  flex-direction: column;
  border-radius: 22px;
  background: linear-gradient(rgba(10, 44, 72, 0.95), rgba(4, 22, 40, 0.97));
  border: 1px solid rgba(160, 230, 255, 0.22);
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.5);
  overflow: hidden;
}
header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 20px 22px 12px;
}
h2 {
  margin: 0;
  font-size: 24px;
  letter-spacing: 0.15em;
  color: #fff1c2;
}
.progress {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 6px 0 0;
  font-size: 13px;
  opacity: 0.85;
}
.progress b {
  color: #fff1c2;
}
.bar {
  width: 140px;
  height: 6px;
  border-radius: 3px;
  background: rgba(255, 255, 255, 0.12);
  overflow: hidden;
}
.bar i {
  display: block;
  height: 100%;
  background: linear-gradient(90deg, #ffd08a, #ff8a3d);
}
.close {
  flex: none;
  width: 36px;
  height: 36px;
  border: 1px solid rgba(200, 240, 255, 0.3);
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.06);
  color: inherit;
  font-size: 15px;
  cursor: pointer;
}
.grid {
  list-style: none;
  margin: 0;
  padding: 6px 22px 8px;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
  gap: 12px;
  overflow: auto;
}
.card {
  position: relative;
  width: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 26px 10px 12px;
  border-radius: 16px;
  border: 1px solid rgba(160, 230, 255, 0.2);
  background: radial-gradient(ellipse at 50% 40%, rgba(60, 160, 210, 0.35), rgba(6, 30, 52, 0.9));
  color: inherit;
  font: inherit;
  cursor: pointer;
  transition:
    transform 0.15s,
    border-color 0.15s;
}
.card:not(.locked):hover {
  transform: translateY(-3px);
  border-color: rgba(255, 241, 194, 0.6);
}
.card.locked {
  cursor: default;
  background: rgba(4, 18, 32, 0.8);
}
.no {
  position: absolute;
  top: 8px;
  left: 12px;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.05em;
  opacity: 0.55;
}
.pic {
  width: 100%;
  aspect-ratio: 36 / 22;
  display: grid;
  place-items: center;
}
.pic img,
.big-pic img {
  width: 100%;
  height: 100%;
  object-fit: contain;
  /* 和遊戲裡一樣的深色外框 */
  filter: drop-shadow(1.5px 0 0 #0a1626) drop-shadow(-1.5px 0 0 #0a1626)
    drop-shadow(0 1.5px 0 #0a1626) drop-shadow(0 -1.5px 0 #0a1626);
}
.locked .pic img {
  filter: brightness(0) opacity(0.55);
}
.name {
  font-size: 15px;
  font-weight: 700;
}
.locked .name {
  opacity: 0.5;
  letter-spacing: 0.2em;
}
.zone {
  font-size: 11px;
  padding: 1px 8px;
  border-radius: 999px;
  background: rgba(159, 220, 255, 0.14);
  color: #9fdcff;
}
.foot {
  margin: 0;
  padding: 8px 22px 16px;
  font-size: 12px;
  opacity: 0.6;
}
.detail {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  padding: 16px;
  background: rgba(2, 10, 18, 0.55);
  animation: fade 0.2s ease-out both;
}
article {
  position: relative;
  width: 100%;
  max-width: 440px;
  max-height: 100%;
  overflow: auto;
  padding: 22px 24px 24px;
  border-radius: 22px;
  background: linear-gradient(rgba(14, 58, 92, 0.98), rgba(4, 22, 40, 0.99));
  border: 1px solid rgba(255, 241, 194, 0.3);
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.55);
  text-align: center;
  animation: pop 0.25s ease-out both;
}
article .close {
  position: absolute;
  top: 14px;
  right: 14px;
}
article .no {
  top: 18px;
  left: 22px;
}
.big-pic {
  margin: 14px auto 4px;
  width: 100%;
  aspect-ratio: 36 / 22;
  border-radius: 16px;
  background: radial-gradient(ellipse at 50% 45%, rgba(80, 180, 230, 0.4), transparent 70%);
}
h3 {
  margin: 4px 0 8px;
  font-size: 26px;
  color: #fff1c2;
  letter-spacing: 0.08em;
}
.tags {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 6px;
  margin: 0 0 14px;
}
.tags span {
  font-size: 12px;
  padding: 2px 10px;
  border-radius: 999px;
  background: rgba(159, 220, 255, 0.14);
  color: #9fdcff;
}
.tags .hunter {
  background: rgba(255, 138, 61, 0.18);
  color: #ffb27a;
}
.tags .glow {
  background: rgba(111, 240, 255, 0.16);
  color: #8ff6ff;
}
dl {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 8px;
  margin: 0 0 14px;
}
dl div {
  padding: 8px 10px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.05);
}
dt {
  font-size: 11px;
  opacity: 0.65;
}
dd {
  margin: 2px 0 0;
  font-size: 16px;
  font-weight: 700;
}
.traits {
  margin: 10px 0 0;
  padding: 0;
  list-style: none;
  font-size: 13px;
  line-height: 1.6;
  text-align: left;
}
.traits li + li {
  margin-top: 4px;
}
.traits b {
  display: inline-block;
  margin-right: 6px;
  padding: 0 8px;
  border-radius: 999px;
  background: #ffb35c;
  color: #0a1626;
  font-size: 12px;
}
.desc {
  margin: 0;
  font-size: 14px;
  line-height: 1.7;
  text-align: left;
  opacity: 0.92;
}
@keyframes fade {
  from {
    opacity: 0;
  }
}
@keyframes pop {
  from {
    transform: scale(0.94);
    opacity: 0;
  }
}
</style>
