<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef } from 'vue'
import type { MapData } from '@/game/Game'
import {
  biomeAt,
  BIOME_NAMES,
  caveBiomeAt,
  column,
  hasRoof,
  seabedY,
  type Biome,
} from '@/game/sim/terrain'
import { PHENOMENON_INFO } from '@/game/sim/phenomena'
import { useGameStore } from '@/stores/game'
import UiIcon from './UiIcon.vue'

/**
 * 探索地圖：側視的海洋剖面。游過的地方才畫出海床、洞窟與生態域的顏色，沒去過的是一片黑；
 * 標出出生點、你的位置、看過的遠古石碑與自然奇景。拖曳平移、滾輪或按鈕縮放。
 */
const props = defineProps<{ data: MapData }>()
const emit = defineEmits<{ close: [] }>()
const store = useGameStore()
const canvas = useTemplateRef<HTMLCanvasElement>('canvas')

/** 地圖上各生態域的顏色（畫在海床上的一條色帶）。 */
const BIOME_COLOR: Readonly<Record<Biome, string>> = {
  reef: '#ff8a6a',
  mangrove: '#7bbf5a',
  wreck: '#c9a06a',
  ocean: '#3a8ad8',
  sargassum: '#c8b040',
  coldcoral: '#d86aa8',
  seep: '#8a7ad0',
  kelp: '#3fae6a',
  meadow: '#9ad86a',
  rocky: '#9a9aa8',
  sand: '#e8d8a0',
  ice: '#d8f4ff',
  slope: '#5a7a9a',
  sponge: '#e8a85a',
  plain: '#4a5a8a',
  vents: '#ff6a2a',
  whalefall: '#f0e8d0',
  hadal: '#6a3ab0',
  bluehole: '#2a6aff',
  cave: '#b0987a',
  crystal: '#a8f0ff',
  cavern: '#8a7a6a',
  undersea: '#3a5a7a',
  lavatube: '#ff4a2a',
  icecave: '#bfe8ff',
  seacave: '#c8b898',
  glowcave: '#5effd0',
}

const cells = computed<[number, number]>(() => {
  let lo = Infinity
  let hi = -Infinity
  for (const c of props.data.explored) {
    if (c < lo) lo = c
    if (c > hi) hi = c
  }
  return lo <= hi ? [lo, hi] : [0, 0]
})
const exploredKm = computed(() => ((props.data.explored.size * props.data.cell) / 1000).toFixed(1))

// 鏡頭：中心 x 與看得到的寬度（公尺）
const view = (() => {
  const [lo, hi] = cells.value
  const x0 = lo * props.data.cell
  const x1 = (hi + 1) * props.data.cell
  const width = x1 - x0
  if (width < 900) return { cx: props.data.player.x, span: 900 }
  return { cx: (x0 + x1) / 2, span: width * 1.08 }
})()
const cx = ref(view.cx)
const span = ref(view.span)

/** 探索過的地方最深到哪裡（決定縱軸的範圍）。 */
const maxDepth = (() => {
  let d = Math.max(60, -props.data.player.y + 20)
  const [lo, hi] = cells.value
  for (let c = lo; c <= hi; c += Math.max(1, Math.floor((hi - lo) / 400))) {
    if (!props.data.explored.has(c)) continue
    const x = (c + 0.5) * props.data.cell
    d = Math.max(d, -seabedY(x), hasRoof(column(x)) ? -column(x).floor : 0)
  }
  return d * 1.1
})()

/** 深度換成畫面 y：開根號的刻度，淺海分得細，深溝也放得下。 */
function depthToY(depth: number, top: number, h: number): number {
  return top + Math.sqrt(Math.max(0, depth) / maxDepth) * h
}

function draw(): void {
  const c = canvas.value
  if (!c) return
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  const W = c.clientWidth
  const H = c.clientHeight
  if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) {
    c.width = Math.round(W * dpr)
    c.height = Math.round(H * dpr)
  }
  const ctx = c.getContext('2d')
  if (!ctx) return
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, W, H)
  const top = 18
  const h = H - top - 6
  const toX = (x: number) => ((x - cx.value) / span.value + 0.5) * W
  // 天空
  ctx.fillStyle = 'rgba(120, 190, 230, 0.18)'
  ctx.fillRect(0, 0, W, top)
  const water = ctx.createLinearGradient(0, top, 0, H)
  water.addColorStop(0, '#2a7fb8')
  water.addColorStop(0.35, '#134a78')
  water.addColorStop(1, '#06162c')
  const step = 2
  for (let px = 0; px < W; px += step) {
    const x = cx.value + (px / W - 0.5) * span.value
    const cell = Math.floor(x / props.data.cell)
    if (!props.data.explored.has(cell)) {
      ctx.fillStyle = '#071019'
      ctx.fillRect(px, top, step, h + 6)
      continue
    }
    const sea = -seabedY(x)
    const sy = depthToY(sea, top, h)
    ctx.fillStyle = water
    ctx.fillRect(px, top, step, sy - top)
    ctx.fillStyle = '#2a2622'
    ctx.fillRect(px, sy, step, H - sy)
    // 生態域：海床上一條色帶
    ctx.fillStyle = BIOME_COLOR[biomeAt(x)]
    ctx.fillRect(px, sy - 1, step, 3)
    const col = column(x)
    if (hasRoof(col)) {
      const y0 = depthToY(-col.ceil, top, h)
      const y1 = depthToY(-col.floor, top, h)
      ctx.fillStyle = '#0d2a40'
      ctx.fillRect(px, y0, step, Math.max(1, y1 - y0))
      ctx.fillStyle = BIOME_COLOR[caveBiomeAt(x)]
      ctx.fillRect(px, y1 - 1, step, 2)
    }
  }
  // 海面
  ctx.strokeStyle = 'rgba(220, 245, 255, 0.6)'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(0, top + 0.5)
  ctx.lineTo(W, top + 0.5)
  ctx.stroke()

  // 自然奇景
  for (const w of props.data.wonders) {
    const x = toX(w.x)
    const y = depthToY(-w.y, top, h)
    star(ctx, x, y, 6, '#5ee6d8')
  }
  // 遠古石碑：讀過的金色實心，看過還沒讀的是空心問號
  for (const r of props.data.relics) {
    const x = toX(r.x)
    const y = depthToY(-r.y, top, h)
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(Math.PI / 4)
    ctx.fillStyle = r.taken ? '#ffd76a' : 'rgba(255, 215, 106, 0.15)'
    ctx.strokeStyle = '#ffd76a'
    ctx.lineWidth = 1.5
    ctx.fillRect(-5, -5, 10, 10)
    ctx.strokeRect(-5, -5, 10, 10)
    ctx.restore()
    if (!r.taken) {
      ctx.fillStyle = '#ffd76a'
      ctx.font = 'bold 10px system-ui'
      ctx.textAlign = 'center'
      ctx.fillText('?', x, y + 3.5)
    }
  }
  // 出生點
  {
    const x = toX(props.data.home.x)
    const y = depthToY(-props.data.home.y, top, h)
    ctx.fillStyle = '#eaf6ff'
    ctx.beginPath()
    ctx.moveTo(x, y - 8)
    ctx.lineTo(x + 6, y - 2)
    ctx.lineTo(x + 4, y - 2)
    ctx.lineTo(x + 4, y + 4)
    ctx.lineTo(x - 4, y + 4)
    ctx.lineTo(x - 4, y - 2)
    ctx.lineTo(x - 6, y - 2)
    ctx.closePath()
    ctx.fill()
  }
  // 你
  {
    const x = toX(props.data.player.x)
    const y = depthToY(-props.data.player.y, top, h)
    ctx.fillStyle = 'rgba(255, 179, 92, 0.3)'
    ctx.beginPath()
    ctx.arc(x, y, 11, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#ffb35c'
    ctx.strokeStyle = '#2a1300'
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.arc(x, y, 5, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
  }
  // 比例尺
  const km = span.value > 6000 ? 2000 : span.value > 2500 ? 1000 : span.value > 1000 ? 500 : 100
  const len = (km / span.value) * W
  ctx.strokeStyle = 'rgba(234, 246, 255, 0.7)'
  ctx.fillStyle = 'rgba(234, 246, 255, 0.8)'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(12, H - 14)
  ctx.lineTo(12 + len, H - 14)
  ctx.stroke()
  ctx.font = '11px system-ui'
  ctx.textAlign = 'left'
  ctx.fillText(km >= 1000 ? `${km / 1000} km` : `${km} m`, 16 + len, H - 10)
}

function star(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string): void {
  ctx.fillStyle = color
  ctx.beginPath()
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 - Math.PI / 2
    const rr = i % 2 ? r * 0.4 : r
    ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr)
  }
  ctx.closePath()
  ctx.fill()
}

function zoom(k: number): void {
  span.value = Math.min(80000, Math.max(200, span.value * k))
  draw()
}
function locate(): void {
  cx.value = props.data.player.x
  draw()
}

// 拖曳平移
let dragX: number | null = null
function onDown(e: PointerEvent): void {
  dragX = e.clientX
  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
}
function onMove(e: PointerEvent): void {
  if (dragX === null || !canvas.value) return
  cx.value -= ((e.clientX - dragX) / canvas.value.clientWidth) * span.value
  dragX = e.clientX
  draw()
}
function onUp(): void {
  dragX = null
}
function onWheel(e: WheelEvent): void {
  e.preventDefault()
  zoom(e.deltaY > 0 ? 1.2 : 1 / 1.2)
}

const legend = computed(() =>
  (Object.keys(BIOME_COLOR) as Biome[]).map((b) => ({
    b,
    name: BIOME_NAMES[b],
    color: BIOME_COLOR[b],
    seen: store.dex.visited.includes(b),
  })),
)
const seenCount = computed(() => legend.value.filter((l) => l.seen).length)
const relicCount = computed(() => props.data.relics.filter((r) => r.taken).length)

function onKey(e: KeyboardEvent): void {
  if (e.code === 'Escape' || e.code === 'KeyM') {
    e.preventDefault()
    emit('close')
  } else if (e.code === 'Equal' || e.code === 'NumpadAdd') zoom(1 / 1.3)
  else if (e.code === 'Minus' || e.code === 'NumpadSubtract') zoom(1.3)
}
let observer: ResizeObserver | null = null
onMounted(() => {
  window.addEventListener('keydown', onKey)
  observer = new ResizeObserver(draw)
  if (canvas.value) observer.observe(canvas.value)
  draw()
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey)
  observer?.disconnect()
})
</script>

<template>
  <div class="map" @click.self="emit('close')">
    <section class="panel glass">
      <header>
        <div>
          <h2><UiIcon name="map" :size="18" />海洋地圖</h2>
          <p class="sub num">
            這一局探索了 {{ exploredKm }} km · 讀到 {{ relicCount }} 塊石碑 · 到過的生態域
            {{ seenCount }}/{{ legend.length }}
          </p>
        </div>
        <div class="tools">
          <button class="icon-btn" aria-label="放大" @click="zoom(1 / 1.3)">＋</button>
          <button class="icon-btn" aria-label="縮小" @click="zoom(1.3)">－</button>
          <button class="icon-btn" aria-label="回到我的位置" @click="locate">
            <UiIcon name="compass" :size="18" />
          </button>
          <button class="icon-btn" aria-label="關閉" @click="emit('close')">
            <UiIcon name="close" />
          </button>
        </div>
      </header>
      <canvas
        ref="canvas"
        class="chart"
        @pointerdown="onDown"
        @pointermove="onMove"
        @pointerup="onUp"
        @pointercancel="onUp"
        @wheel="onWheel"
      />
      <div class="keys">
        <span><i class="me" />你</span>
        <span><i class="home" />出生點</span>
        <span><i class="relic" />遠古石碑</span>
        <span><i class="wonder" />自然奇景</span>
        <span class="tip">沒去過的地方是黑的；游過去就會畫出來</span>
      </div>
      <ul class="legend" aria-label="生態域">
        <li v-for="l in legend" :key="l.b" :class="{ unseen: !l.seen }">
          <i :style="{ background: l.seen ? l.color : 'transparent' }" />{{
            l.seen ? l.name : '？？？'
          }}
        </li>
      </ul>
      <p v-if="data.wonders.length" class="wonders">
        這一局看過：{{ data.wonders.map((w) => PHENOMENON_INFO[w.kind].name).join('、') }}
      </p>
    </section>
  </div>
</template>

<style scoped>
.map {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  padding: calc(12px + var(--safe-t)) calc(12px + var(--safe-r)) calc(12px + var(--safe-b))
    calc(12px + var(--safe-l));
  background: rgba(2, 12, 24, 0.2);
  animation: fade-in 0.25s ease-out;
  z-index: 6;
}
.panel {
  display: flex;
  flex-direction: column;
  width: min(1100px, 100%);
  height: min(680px, 100%);
  padding: 14px 16px;
  box-sizing: border-box;
  background: var(--glass-strong);
}
header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
}
h2 {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  font-size: 18px;
}
.sub {
  margin: 4px 0 0;
  font-size: 12.5px;
  color: var(--ink-2);
}
.tools {
  display: flex;
  gap: 6px;
}
.tools .icon-btn {
  font-size: 18px;
  font-weight: 700;
}
.chart {
  flex: 1;
  min-height: 0;
  width: 100%;
  margin-top: 10px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--line);
  cursor: grab;
  touch-action: none;
}
.chart:active {
  cursor: grabbing;
}
.keys {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 14px;
  margin-top: 8px;
  font-size: 12px;
  color: var(--ink-2);
}
.keys span {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
.keys i {
  width: 10px;
  height: 10px;
  display: inline-block;
}
.keys .me {
  border-radius: 50%;
  background: #ffb35c;
}
.keys .home {
  background: #eaf6ff;
  clip-path: polygon(50% 0, 100% 50%, 85% 50%, 85% 100%, 15% 100%, 15% 50%, 0 50%);
}
.keys .relic {
  background: #ffd76a;
  transform: rotate(45deg) scale(0.8);
}
.keys .wonder {
  background: #5ee6d8;
  clip-path: polygon(50% 0, 62% 38%, 100% 50%, 62% 62%, 50% 100%, 38% 62%, 0 50%, 38% 38%);
}
.keys .tip {
  color: var(--ink-3);
}
.legend {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 10px;
  margin: 8px 0 0;
  padding: 0;
  list-style: none;
  font-size: 11.5px;
  color: var(--ink-2);
  max-height: 64px;
  overflow: auto;
}
.legend li {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.legend i {
  width: 10px;
  height: 4px;
  border-radius: 2px;
  border: 1px solid var(--line-2);
}
.legend .unseen {
  color: var(--ink-3);
}
.wonders {
  margin: 6px 0 0;
  font-size: 12px;
  color: var(--aqua);
}

.map {
  grid-template: minmax(0, 1fr) / minmax(0, 1fr);
}
.chart {
  box-sizing: border-box;
}
@media (max-width: 640px), (max-height: 500px) {
  .map {
    padding: var(--safe-t) var(--safe-r) var(--safe-b) var(--safe-l);
  }
  .panel {
    padding: 8px;
    border-radius: 0;
  }
  header {
    align-items: center;
    gap: 4px;
  }
  h2 {
    font-size: 15px;
  }
  .tools {
    gap: 2px;
  }
  .sub {
    font-size: 11px;
  }
}
@media (max-width: 480px) {
  header {
    display: grid;
    grid-template-columns: 1fr auto;
  }
  header > div:first-child {
    display: contents;
  }
  .sub {
    grid-row: 2;
    grid-column: 1/-1;
  }
}
</style>
