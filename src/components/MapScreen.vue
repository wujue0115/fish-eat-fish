<script setup lang="ts">
import { regions, regionColors, regionAt } from '@/game/sim/lostSea'
import UiDialog from './UiDialog.vue'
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
import { cellKey, keyCol, keyRow } from '@/game/explore'
import { drawGeoPreview } from '@/game/geoPreview'
import { systemsIn } from '@/game/sim/geo'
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
/** 沒探索過的地方。 */
const FOG = '#071019'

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
  wreckhold: '#a0623a',
}

/** 探索過的欄（水平方向）與最深探索到第幾格。 */
const columns = new Set<number>()
let deepestRow = 0
for (const k of props.data.explored) {
  columns.add(keyCol(k))
  deepestRow = Math.max(deepestRow, keyRow(k))
}
const cells = computed<[number, number]>(() => {
  let lo = Infinity
  let hi = -Infinity
  for (const c of columns) {
    if (c < lo) lo = c
    if (c > hi) hi = c
  }
  return lo <= hi ? [lo, hi] : [0, 0]
})
const exploredKm = computed(() => ((columns.size * props.data.cell) / 1000).toFixed(1))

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
const exploredDepth =
  Math.max(60, -props.data.player.y + 20, (deepestRow + 1) * props.data.cell) * 1.1
let maxDepth = exploredDepth

/** 開發用：預覽新一代的地質（岩體與洞窟網路），不管探索迷霧。 */
const isDev = import.meta.env.DEV
const preview = ref(false)
/** 預覽時用真實比例（橫縱同一個比例尺），畫面最上緣是多深，可以上下拖曳。 */
const viewTop = ref(0)
/** 預覽時每個像素幾公尺。 */
let mpp = 1
/** 下一次畫的時候把縱向對到畫面中間那段海床。 */
let recenter = false
function togglePreview(): void {
  preview.value = !preview.value
  recenter = true
  draw()
}

/** 深度換成畫面 y：平常是開根號的刻度，淺海分得細，深溝也放得下；預覽時是真實比例。 */
function depthToY(depth: number, top: number, h: number): number {
  if (preview.value) return top + (Math.max(0, depth) - viewTop.value) / mpp
  return top + Math.sqrt(Math.max(0, depth) / maxDepth) * h
}

/**
 * 一般地圖上的新洞窟：洞窟畫成填色的形狀，通道畫成線（換算成地圖的深度刻度，形狀會被拉扁一點）。
 * 沒探索過的地方之後會被迷霧蓋住。
 */
function drawGeoCaves(ctx: CanvasRenderingContext2D, W: number, toY: (y: number) => number): void {
  const x0 = cx.value - span.value / 2
  const x1 = cx.value + span.value / 2
  const toX = (x: number) => ((x - x0) / span.value) * W
  ctx.fillStyle = '#0d2a40'
  ctx.strokeStyle = '#0d2a40'
  ctx.lineCap = 'round'
  for (const sys of systemsIn(x0, x1)) {
    for (const n of sys.nodes) {
      if (!n.room) continue
      for (const l of n.room.lobes) {
        ctx.beginPath()
        for (let k = 0; k <= 24; k++) {
          const a = (k / 24) * Math.PI * 2
          const px = toX(n.x + l.x + Math.cos(a) * l.rx)
          const py = toY(n.y + l.y + Math.sin(a) * l.ry)
          if (k) ctx.lineTo(px, py)
          else ctx.moveTo(px, py)
        }
        ctx.fill()
      }
    }
    for (const sg of sys.segs) {
      if (Math.max(sg.ax, sg.bx) < x0 || Math.min(sg.ax, sg.bx) > x1) continue
      ctx.lineWidth = Math.max(1.5, ((sg.r0 + sg.r1) / span.value) * W)
      ctx.beginPath()
      ctx.moveTo(toX(sg.ax), toY(sg.ay))
      ctx.lineTo(toX(sg.bx), toY(sg.by))
      ctx.stroke()
    }
  }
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
  maxDepth = exploredDepth
  mpp = span.value / W
  if (recenter) {
    recenter = false
    viewTop.value = Math.max(0, -seabedY(cx.value) - h * mpp * 0.25)
  }
  // 天空
  ctx.fillStyle = 'rgba(120, 190, 230, 0.18)'
  ctx.fillRect(0, 0, W, top)
  const water = ctx.createLinearGradient(0, top, 0, H)
  water.addColorStop(0, '#2a7fb8')
  water.addColorStop(0.35, '#134a78')
  water.addColorStop(1, '#06162c')
  const step = 2
  /** 縱軸上看得到的最後一格。 */
  const rows = Math.ceil(maxDepth / props.data.cell)
  for (let px = 0; px < W; px += step) {
    const x = cx.value + (px / W - 0.5) * span.value
    const cell = Math.floor(x / props.data.cell)
    if (!preview.value && !columns.has(cell)) {
      ctx.fillStyle = FOG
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
    ctx.fillStyle = props.data.lostRegions ? regionColors[regionAt(x)]! : BIOME_COLOR[biomeAt(x)]
    ctx.fillRect(px, sy - 1, step, 3)
    const col = column(x)
    if (!preview.value && hasRoof(col)) {
      const y0 = depthToY(-col.ceil, top, h)
      const y1 = depthToY(-col.floor, top, h)
      ctx.fillStyle = '#0d2a40'
      ctx.fillRect(px, y0, step, Math.max(1, y1 - y0))
      ctx.fillStyle = BIOME_COLOR[caveBiomeAt(x)]
      ctx.fillRect(px, y1 - 1, step, 2)
    }
  }
  // 新一代的洞窟網路（預覽時由 drawGeoPreview 畫）
  if (!preview.value) drawGeoCaves(ctx, W, (y) => depthToY(-y, top, h))
  for (let px = 0; px < W && !preview.value; px += step) {
    const x = cx.value + (px / W - 0.5) * span.value
    const cell = Math.floor(x / props.data.cell)
    if (!columns.has(cell)) {
      ctx.fillStyle = FOG
      ctx.fillRect(px, top, step, h + 6)
      continue
    }
    // 這一欄沒看過的深度蓋上一片黑：連續沒看過的格子合成一塊畫
    ctx.fillStyle = FOG
    let run = -1
    for (let r = 0; r <= rows + 1; r++) {
      const seen = r <= rows && props.data.explored.has(cellKey(cell, r))
      if (!seen && r <= rows) {
        if (run < 0) run = r
        continue
      }
      if (run >= 0) {
        const y0 = depthToY(run * props.data.cell, top, h)
        const y1 = r > rows ? H : depthToY(r * props.data.cell, top, h)
        ctx.fillRect(px, y0, step, y1 - y0)
        run = -1
      }
    }
  }
  if (preview.value)
    drawGeoPreview(ctx, {
      W,
      H,
      x0: cx.value - span.value / 2,
      x1: cx.value + span.value / 2,
      toY: (y) => depthToY(-y, top, h),
      fromY: (py) => -(viewTop.value + (py - top) * mpp),
    })
  // 海面
  ctx.strokeStyle = 'rgba(220, 245, 255, 0.6)'
  ctx.lineWidth = 1
  const surface = Math.round(depthToY(0, top, h)) + 0.5
  ctx.beginPath()
  ctx.moveTo(0, surface)
  ctx.lineTo(W, surface)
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
  const fault = props.data.fault
  if (fault) {
    const px = toX(fault.x),
      py = depthToY(-fault.y, top, h)
    const x = Math.max(46, Math.min(W - 46, px)),
      y = Math.min(H - 18, py)
    const direction = px < 0 ? ' ←' : px > W ? ' →' : py > H ? ' ↓' : ''
    ctx.save()
    ctx.fillStyle = '#83ffe4'
    ctx.textAlign = 'center'
    ctx.font = 'bold 12px system-ui'
    ctx.fillText((fault.confirmed ? '遠古斷層' : '地質異常 ？') + direction, x, y - 9)
    ctx.beginPath()
    ctx.arc(x, y, fault.confirmed ? 4 : 12, 0, Math.PI * 2)
    ctx.globalAlpha = fault.confirmed ? 1 : 0.28
    ctx.fill()
    ctx.restore()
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
  if (preview.value)
    viewTop.value = Math.max(
      0,
      -props.data.player.y - (canvas.value?.clientHeight ?? 400) * mpp * 0.4,
    )
  draw()
}

// 拖曳平移
let dragX: number | null = null
let dragY = 0
function onDown(e: PointerEvent): void {
  dragX = e.clientX
  dragY = e.clientY
  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
}
function onMove(e: PointerEvent): void {
  if (dragX === null || !canvas.value) return
  cx.value -= ((e.clientX - dragX) / canvas.value.clientWidth) * span.value
  if (preview.value) viewTop.value = Math.max(0, viewTop.value - (e.clientY - dragY) * mpp)
  dragX = e.clientX
  dragY = e.clientY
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
  props.data.lostRegions
    ? regions.map((name, i) => ({
        b: name,
        name,
        color: regionColors[i]!,
        seen: props.data.lostRegions!.includes(i),
      }))
    : (Object.keys(BIOME_COLOR) as Biome[]).map((b) => ({
        b,
        name: BIOME_NAMES[b],
        color: BIOME_COLOR[b],
        seen: store.dex.visited.includes(b),
      })),
)
const seenCount = computed(() => legend.value.filter((l) => l.seen).length)
const relicCount = computed(() => props.data.relics.filter((r) => r.taken).length)

function onKey(e: KeyboardEvent): void {
  if (e.code === 'KeyM') {
    e.preventDefault()
    emit('close')
  } else if (isDev && e.code === 'KeyG') togglePreview()
  else if (e.code === 'Equal' || e.code === 'NumpadAdd') zoom(1 / 1.3)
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
  <UiDialog class="panel" fullscreen label="海洋地圖" @close="emit('close')">
    <header>
      <div>
        <h2>{{ data.lostRegions ? '失落之海' : '海洋地圖' }}</h2>
        <p v-if="data.lostRegions" class="sub num">
          探索 {{ exploredKm }} km · 已到訪 {{ seenCount }}/4 區
        </p>
        <p v-else class="sub num">
          這一局探索了 {{ exploredKm }} km · 讀到 {{ relicCount }} 塊石碑 · 到過的生態域
          {{ seenCount }}/{{ legend.length }}
        </p>
      </div>
      <div class="tools">
        <button class="icon-btn" aria-label="放大" @click="zoom(1 / 1.3)">
          <UiIcon name="plus" :size="24" />
        </button>
        <button class="icon-btn" aria-label="縮小" @click="zoom(1.3)">
          <UiIcon name="minus" :size="24" />
        </button>
        <button
          v-if="isDev"
          class="icon-btn geo"
          :aria-pressed="preview"
          aria-label="地質預覽（開發用）"
          title="地質預覽（G）"
          @click="togglePreview"
        >
          地
        </button>
        <button class="icon-btn" aria-label="回到我的位置" @click="locate">
          <UiIcon name="compass" :size="24" />
        </button>
        <button class="icon-btn" aria-label="關閉" @click="emit('close')">
          <UiIcon name="close" :size="24" />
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
      <span><i class="home" />{{ data.lostRegions ? '返程水道' : '出生點' }}</span>
      <span v-if="!data.lostRegions"><i class="relic" />遠古石碑</span>
      <span v-if="!data.lostRegions"><i class="wonder" />自然奇景</span>
      <span v-if="preview" class="tip"
        >地質預覽（真實比例，可上下拖曳）：棕色是凸起的岩體、深藍是洞窟；綠點洞口（側／天／壁／坑）、白字洞窟、金點死路</span
      >
      <span v-else class="tip">沒去過的地方是黑的；游過去就會畫出來</span>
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
  </UiDialog>
</template>

<style scoped>
.panel {
  --dialog-padding: var(--md-space-6);
  display: flex;
  flex-direction: column;
  width: min(1100px, 100%);
  height: min(680px, 100%);
}
header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: var(--md-space-3);
}
h2 {
  margin: 0;
  font: var(--md-type-headline-s);
}
.sub {
  margin: var(--md-space-1) 0 0;
  font: var(--md-type-body-m);
  color: var(--md-on-surface-variant);
}
.tools {
  display: flex;
  gap: var(--md-space-1);
  margin: -4px -8px 0 0;
}
.tools .geo {
  font: var(--md-type-label-l);
}
.chart {
  flex: 1;
  min-height: 0;
  width: 100%;
  box-sizing: border-box;
  margin-top: var(--md-space-4);
  border-radius: var(--md-shape-lg);
  cursor: grab;
  touch-action: none;
}
.chart:active {
  cursor: grabbing;
}
.keys {
  display: flex;
  flex-wrap: wrap;
  gap: var(--md-space-1) var(--md-space-4);
  margin-top: var(--md-space-3);
  font: var(--md-type-body-s);
  color: var(--md-on-surface-variant);
}
.keys span {
  display: inline-flex;
  align-items: center;
  gap: var(--md-space-1);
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
  color: var(--md-on-surface-variant);
}
.legend {
  display: flex;
  flex-wrap: wrap;
  gap: var(--md-space-1) var(--md-space-3);
  max-height: 64px;
  margin: var(--md-space-2) 0 0;
  padding: 0;
  overflow: auto;
  list-style: none;
  font: var(--md-type-body-s);
  color: var(--md-on-surface);
}
.legend li {
  display: inline-flex;
  align-items: center;
  gap: var(--md-space-1);
}
.legend i {
  width: 10px;
  height: 4px;
  border-radius: var(--md-shape-full);
  border: 1px solid var(--md-outline);
}
.legend .unseen {
  color: var(--md-on-surface-variant);
}
.wonders {
  margin: var(--md-space-2) 0 0;
  font: var(--md-type-body-s);
  color: var(--md-tertiary);
}
@media (max-width: 640px), (max-height: 500px) {
  .panel {
    --dialog-padding: var(--md-space-2) var(--md-space-4) var(--md-space-3);
    --fs-pad: var(--md-space-3);
  }
  header {
    align-items: center;
    gap: var(--md-space-1);
  }
  h2 {
    font: var(--md-type-title-l);
  }
  .tools {
    margin: 0 -8px 0 0;
    gap: 0;
  }
  .sub {
    font: var(--md-type-body-s);
  }
  .chart {
    margin-top: var(--md-space-2);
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
