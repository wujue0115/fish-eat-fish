<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import type { Game } from '@/game/Game'
import { HUD_PARTS, PART_SCALE, type HudPart } from '@/game/hudLayout'
import { useGameStore } from '@/stores/game'
import UiIcon from './UiIcon.vue'

/**
 * 介面編輯模式：遊戲暫停，每個介面元件上蓋一個可以拖曳的框；點一下選取，
 * 四個角和四條邊上有把手可以拉大縮小（元件等比例縮放，拉的時候對面的角或邊不動）。
 * 拖曳和縮放時像簡報軟體的智慧參考線：靠近其他元件或畫面的邊、中線時出現虛線，
 * 距離夠近就吸過去對齊，對齊的線變成實線。
 * 元件用 data-part 標記，這裡直接量它們在畫面上的位置，不用知道各元件的內部結構。
 */
const props = defineProps<{ game: Game }>()
const store = useGameStore()

interface Box {
  id: HudPart
  name: string
  left: number
  top: number
  width: number
  height: number
}

/** 靠近到幾個像素以內就吸過去對齊（實線）；幾個像素以內先出現提示的虛線。 */
const SNAP = 6
const NEAR = 24

/** 把手：dx、dy 是它在框上的位置（-1 左／上，0 中間，1 右／下）。 */
const HANDLES = [
  { id: 'nw', dx: -1, dy: -1 },
  { id: 'n', dx: 0, dy: -1 },
  { id: 'ne', dx: 1, dy: -1 },
  { id: 'e', dx: 1, dy: 0 },
  { id: 'se', dx: 1, dy: 1 },
  { id: 's', dx: 0, dy: 1 },
  { id: 'sw', dx: -1, dy: 1 },
  { id: 'w', dx: -1, dy: 0 },
] as const
type Handle = (typeof HANDLES)[number]

interface Guide {
  /** v：垂直線（x 固定），h：水平線（y 固定）。 */
  dir: 'v' | 'h'
  at: number
  from: number
  to: number
  solid: boolean
}

const root = ref<HTMLElement | null>(null)
const boxes = ref<Box[]>([])
const selected = ref<HudPart | null>(null)
const guides = ref<Guide[]>([])
let raf = 0
let drag: {
  id: HudPart
  /** null 是移動；有值是拉這個把手縮放。 */
  handle: Handle | null
  pointer: number
  px: number
  py: number
  x0: number
  y0: number
  scale0: number
  /** 開始拖的時候元件在畫面上的框。 */
  box: Box
} | null = null

/** 每一幀重新量一次元件的位置（拖曳、縮放、轉向都會變）。 */
function measure(): void {
  const host = root.value?.parentElement
  if (host) {
    const base = host.getBoundingClientRect()
    const out: Box[] = []
    for (const info of HUD_PARTS) {
      const el = host.querySelector<HTMLElement>(`[data-part="${info.id}"]`)
      if (!el) continue
      const r = el.getBoundingClientRect()
      if (!r.width || !r.height) continue
      out.push({
        id: info.id,
        name: info.name,
        left: r.left - base.left,
        top: r.top - base.top,
        width: r.width,
        height: r.height,
      })
    }
    boxes.value = out
  }
  raf = requestAnimationFrame(measure)
}

function part(id: HudPart) {
  return store.settings.layout.parts[id] ?? { x: 0, y: 0, scale: 1 }
}

/** 元件縮放的原點在框上的位置（0..1）：'top right' → [1, 0]。 */
function originOf(id: HudPart): [number, number] {
  const o = HUD_PARTS.find((h) => h.id === id)!.origin
  const x = o.includes('left') ? 0 : o.includes('right') ? 1 : 0.5
  const y = o.includes('top') ? 0 : o.includes('bottom') ? 1 : 0.5
  return [x, y]
}

function host(): { W: number; H: number } {
  const h = root.value?.parentElement
  return { W: h?.clientWidth ?? 0, H: h?.clientHeight ?? 0 }
}

/**
 * 可以對齊的線：其他元件的左、中、右（上、中、下），以及畫面的邊和中線。
 * span 是那條線涵蓋的範圍（畫參考線時從這裡畫到移動中的元件）。
 */
function targets(id: HudPart, axis: 'x' | 'y'): { at: number; from: number; to: number }[] {
  const { W, H } = host()
  const out =
    axis === 'x'
      ? [0, W / 2, W].map((at) => ({ at, from: 0, to: H }))
      : [0, H / 2, H].map((at) => ({ at, from: 0, to: W }))
  for (const b of boxes.value) {
    if (b.id === id) continue
    const [lo, size, from, len] =
      axis === 'x' ? [b.left, b.width, b.top, b.height] : [b.top, b.height, b.left, b.width]
    for (const at of [lo, lo + size / 2, lo + size]) out.push({ at, from, to: from + len })
  }
  return out
}

/**
 * 移動中的線（edges，元件的邊或中線）離哪一條對齊線最近：在 SNAP 以內就回傳要挪多少才對齊。
 */
function nearest(
  edges: readonly number[],
  lines: readonly { at: number }[],
): { shift: number; dist: number } {
  let best = { shift: 0, dist: Infinity }
  for (const e of edges)
    for (const l of lines) {
      const d = Math.abs(l.at - e)
      if (d < best.dist) best = { shift: l.at - e, dist: d }
    }
  return best
}

/** 畫參考線：元件的邊、中線和對齊線很近的，對齊了是實線、還差一點是虛線。 */
function showGuides(b: Box, onlyX?: readonly number[], onlyY?: readonly number[]): void {
  const out: Guide[] = []
  const xs = onlyX ?? [b.left, b.left + b.width / 2, b.left + b.width]
  const ys = onlyY ?? [b.top, b.top + b.height / 2, b.top + b.height]
  for (const t of targets(b.id, 'x'))
    for (const x of xs) {
      const d = Math.abs(t.at - x)
      if (d > NEAR) continue
      out.push({
        dir: 'v',
        at: t.at,
        from: Math.min(t.from, b.top),
        to: Math.max(t.to, b.top + b.height),
        solid: d < 0.75,
      })
    }
  for (const t of targets(b.id, 'y'))
    for (const y of ys) {
      const d = Math.abs(t.at - y)
      if (d > NEAR) continue
      out.push({
        dir: 'h',
        at: t.at,
        from: Math.min(t.from, b.left),
        to: Math.max(t.to, b.left + b.width),
        solid: d < 0.75,
      })
    }
  guides.value = out
}

function down(e: PointerEvent, id: HudPart, handle: Handle | null = null): void {
  selected.value = id
  const b = boxes.value.find((x) => x.id === id)
  if (!b) return
  const p = part(id)
  drag = {
    id,
    handle,
    pointer: e.pointerId,
    px: e.clientX,
    py: e.clientY,
    x0: p.x,
    y0: p.y,
    scale0: p.scale,
    box: { ...b },
  }
  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
}

function move(e: PointerEvent): void {
  if (!drag || e.pointerId !== drag.pointer) return
  const free = e.altKey
  if (drag.handle) resize(e, drag.handle, free)
  else translate(e, free)
}

/** 移動：元件的左、中、右和上、中、下各自找最近的對齊線，夠近就吸過去（按住 Alt 不吸）。 */
function translate(e: PointerEvent, free: boolean): void {
  const d = drag!
  let dx = e.clientX - d.px
  let dy = e.clientY - d.py
  const b0 = d.box
  if (!free) {
    const l = b0.left + dx
    const t = b0.top + dy
    const sx = nearest([l, l + b0.width / 2, l + b0.width], targets(d.id, 'x'))
    const sy = nearest([t, t + b0.height / 2, t + b0.height], targets(d.id, 'y'))
    if (sx.dist <= SNAP) dx += sx.shift
    if (sy.dist <= SNAP) dy += sy.shift
  }
  store.setPart(d.id, { x: d.x0 + dx, y: d.y0 + dy })
  showGuides({ ...b0, left: b0.left + dx, top: b0.top + dy })
}

/**
 * 拉把手縮放：元件等比例縮放（介面元件拉扁會變形），對面的角或邊固定不動；
 * 拉邊的時候另一個方向以中線為準。拉動中的邊會吸到對齊線上。
 */
function resize(e: PointerEvent, h: Handle, free: boolean): void {
  const d = drag!
  const b0 = d.box
  // 固定不動的那一點（0..1）：拉右下角就是左上角；拉右邊就是左邊的中點
  const ax = h.dx === 0 ? 0.5 : h.dx > 0 ? 0 : 1
  const ay = h.dy === 0 ? 0.5 : h.dy > 0 ? 0 : 1
  const Ax = b0.left + ax * b0.width
  const Ay = b0.top + ay * b0.height
  // 拉動的邊在哪：跟著游標走
  const kx = h.dx === 0 ? null : (b0.width + h.dx * (e.clientX - d.px)) / b0.width
  const ky = h.dy === 0 ? null : (b0.height + h.dy * (e.clientY - d.py)) / b0.height
  // 角落：取游標拉得比較多的那個方向
  let k = kx !== null && ky !== null ? (Math.abs(kx - 1) > Math.abs(ky - 1) ? kx : ky) : (kx ?? ky!)
  const lo = PART_SCALE[0] / d.scale0
  const hi = PART_SCALE[1] / d.scale0
  k = Math.min(hi, Math.max(lo, k))
  // 拉動中的邊吸到對齊線上
  const edgeX = (kk: number) => Ax + (h.dx > 0 ? 1 : -1) * b0.width * kk * (h.dx > 0 ? 1 - ax : ax)
  const edgeY = (kk: number) => Ay + (h.dy > 0 ? 1 : -1) * b0.height * kk * (h.dy > 0 ? 1 - ay : ay)
  if (!free) {
    let best: { k: number; dist: number } = { k, dist: Infinity }
    if (h.dx !== 0) {
      const s = nearest([edgeX(k)], targets(d.id, 'x'))
      if (s.dist <= SNAP) best = { k: k + (h.dx * s.shift) / b0.width, dist: s.dist }
    }
    if (h.dy !== 0) {
      const s = nearest([edgeY(k)], targets(d.id, 'y'))
      if (s.dist <= SNAP && s.dist < best.dist)
        best = { k: k + (h.dy * s.shift) / b0.height, dist: s.dist }
    }
    k = Math.min(hi, Math.max(lo, best.k))
  }
  // 元件繞著自己的原點縮放；把位置挪一下，讓固定的那一點留在原地
  const [ox, oy] = originOf(d.id)
  const w = b0.width * k
  const hgt = b0.height * k
  const left = Ax - ax * w
  const top = Ay - ay * hgt
  const naturalLeft = b0.left + ox * b0.width * (1 - k)
  const naturalTop = b0.top + oy * b0.height * (1 - k)
  store.setPart(d.id, {
    scale: d.scale0 * k,
    x: d.x0 + left - naturalLeft,
    y: d.y0 + top - naturalTop,
  })
  const box = { ...b0, left, top, width: w, height: hgt }
  showGuides(
    box,
    h.dx === 0 ? [] : [h.dx > 0 ? left + w : left],
    h.dy === 0 ? [] : [h.dy > 0 ? top + hgt : top],
  )
}

/** 放開時把元件拉回畫面裡（至少露出一半）。 */
function up(e: PointerEvent): void {
  if (!drag || e.pointerId !== drag.pointer) return
  const id = drag.id
  drag = null
  guides.value = []
  keepOnScreen(id)
}

function keepOnScreen(id: HudPart): void {
  requestAnimationFrame(() => {
    const b = boxes.value.find((x) => x.id === id)
    if (!b) return
    const { W, H } = host()
    let dx = 0
    let dy = 0
    if (b.left + b.width * 0.5 < 0) dx = -(b.left + b.width * 0.5)
    if (b.left + b.width * 0.5 > W) dx = W - (b.left + b.width * 0.5)
    if (b.top < 0) dy = -b.top
    if (b.top + b.height * 0.5 > H) dy = H - (b.top + b.height * 0.5)
    if (dx || dy) {
      const p = part(id)
      store.setPart(id, { x: p.x + dx, y: p.y + dy })
    }
  })
}

const current = computed(() => HUD_PARTS.find((h) => h.id === selected.value) ?? null)

/** 工具列的大小拉桿：一樣以縮放原點為準。 */
function setSize(e: Event): void {
  if (!selected.value) return
  store.setPart(selected.value, { scale: Number((e.target as HTMLInputElement).value) })
  keepOnScreen(selected.value)
}

function resetPart(): void {
  if (!selected.value) return
  store.setPart(selected.value, { x: 0, y: 0, scale: 1 })
  props.game.sfx.click()
}

function resetAll(): void {
  store.resetLayout()
  props.game.sfx.click()
}

function done(): void {
  props.game.sfx.click()
  store.editingLayout = false
}

function key(e: KeyboardEvent): void {
  if (e.key === 'Escape' || e.key === 'Enter') done()
}

onMounted(() => {
  props.game.setPaused('layout', true)
  measure()
  window.addEventListener('keydown', key)
})
onBeforeUnmount(() => {
  cancelAnimationFrame(raf)
  props.game.setPaused('layout', false)
  window.removeEventListener('keydown', key)
})
</script>

<template>
  <div ref="root" class="layout-editor" @pointerdown.self="selected = null">
    <p class="intro">拖曳元件換位置，選取後拉四角或四邊調整大小；按住 Alt 不對齊</p>
    <div
      v-for="b in boxes"
      :key="b.id"
      class="box"
      :class="{ on: selected === b.id }"
      :style="{
        left: b.left + 'px',
        top: b.top + 'px',
        width: b.width + 'px',
        height: b.height + 'px',
      }"
      @pointerdown.prevent="down($event, b.id)"
      @pointermove="move"
      @pointerup="up"
      @pointercancel="up"
    >
      <span>{{ b.name }}</span>
      <template v-if="selected === b.id">
        <i
          v-for="h in HANDLES"
          :key="h.id"
          class="handle"
          :class="h.id"
          :style="{ left: (h.dx + 1) * 50 + '%', top: (h.dy + 1) * 50 + '%' }"
          @pointerdown.prevent.stop="down($event, b.id, h)"
          @pointermove="move"
          @pointerup="up"
          @pointercancel="up"
        />
      </template>
    </div>
    <div
      v-for="(g, i) in guides"
      :key="'g' + i"
      class="guide"
      :class="[g.dir, { solid: g.solid }]"
      :style="
        g.dir === 'v'
          ? { left: g.at + 'px', top: g.from + 'px', height: g.to - g.from + 'px' }
          : { top: g.at + 'px', left: g.from + 'px', width: g.to - g.from + 'px' }
      "
    />
    <div class="bar glass">
      <template v-if="current">
        <strong>{{ current.name }}</strong>
        <label class="size">
          <span>大小</span>
          <input
            type="range"
            :min="PART_SCALE[0]"
            :max="PART_SCALE[1]"
            step="0.05"
            :value="part(current.id).scale"
            @input="setSize"
          />
          <b class="num">{{ Math.round(part(current.id).scale * 100) }}%</b>
        </label>
        <button type="button" class="btn" @click="resetPart">
          <UiIcon name="refresh" :size="14" />還原這個
        </button>
      </template>
      <span v-else class="muted">選一個元件</span>
      <button type="button" class="btn" @click="resetAll">全部重設</button>
      <button type="button" class="btn primary" @click="done">完成</button>
    </div>
  </div>
</template>

<style scoped>
.layout-editor {
  position: absolute;
  inset: 0;
  z-index: 40;
  background: rgb(var(--md-scrim-rgb) / 0.35);
  touch-action: none;
  user-select: none;
}
.intro {
  position: absolute;
  left: 50%;
  bottom: calc(150px + var(--safe-b, 0px));
  transform: translateX(-50%);
  margin: 0;
  padding: 6px 12px;
  border-radius: var(--md-shape-full);
  background: rgb(var(--md-surface-rgb) / 0.75);
  color: var(--ink);
  font-size: var(--md-body-m);
  white-space: nowrap;
  pointer-events: none;
}
.box {
  position: absolute;
  box-sizing: border-box;
  border: 2px dashed rgb(var(--md-on-surface-variant-rgb) / 0.7);
  border-radius: var(--md-shape-md);
  background: rgb(var(--md-on-surface-variant-rgb) / 0.08);
  cursor: grab;
  touch-action: none;
}
.box:active {
  cursor: grabbing;
}
.box.on {
  border-color: var(--accent);
  border-style: solid;
  background: rgb(var(--md-primary-rgb) / 0.12);
}
/* 縮放把手：看得到的是小方塊，可以按的範圍大一些（手指也按得到） */
.handle {
  position: absolute;
  width: 26px;
  height: 26px;
  margin: -13px 0 0 -13px;
  touch-action: none;
}
.handle::after {
  content: '';
  position: absolute;
  inset: 8px;
  border: 1.5px solid var(--accent);
  border-radius: var(--md-shape-xs);
  background: var(--md-on-surface);
}
.handle.nw,
.handle.se {
  cursor: nwse-resize;
}
.handle.ne,
.handle.sw {
  cursor: nesw-resize;
}
.handle.n,
.handle.s {
  cursor: ns-resize;
}
.handle.e,
.handle.w {
  cursor: ew-resize;
}
/* 智慧參考線：靠近時是虛線，對齊了是實線 */
.guide {
  position: absolute;
  pointer-events: none;
  z-index: 2;
}
.guide.v {
  width: 0;
  border-left: 1px dashed var(--md-error);
}
.guide.h {
  height: 0;
  border-top: 1px dashed var(--md-error);
}
.guide.solid.v {
  border-left: 1.5px solid var(--md-error);
}
.guide.solid.h {
  border-top: 1.5px solid var(--md-error);
}
.box span {
  position: absolute;
  left: 4px;
  top: 4px;
  padding: 2px 6px;
  border-radius: var(--md-shape-sm);
  background: rgb(var(--md-surface-rgb) / 0.85);
  color: var(--ink);
  font-size: var(--md-label-s);
  white-space: nowrap;
  pointer-events: none;
}
.bar {
  position: absolute;
  left: 50%;
  bottom: calc(64px + var(--safe-b, 0px));
  transform: translateX(-50%);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 8px 10px;
  width: max-content;
  max-width: calc(100% - 24px);
  padding: 10px 12px;
  border-radius: var(--md-shape-lg);
  color: var(--ink);
  font-size: var(--md-body-m);
}
.size {
  display: flex;
  align-items: center;
  gap: 6px;
}
.size input {
  width: 120px;
  accent-color: var(--accent);
}
.size b {
  width: 3em;
  font-weight: 500;
  font-size: var(--md-body-m);
}
.muted {
  color: var(--ink-2);
}
.btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: 36px;
  padding: 0 12px;
  border: 1px solid rgb(var(--md-on-surface-rgb) / 0.18);
  border-radius: var(--md-shape-md);
  background: rgb(var(--md-on-surface-rgb) / 0.06);
  color: inherit;
  font: inherit;
  font-size: var(--md-body-m);
  cursor: pointer;
}
.btn.primary {
  border-color: transparent;
  background: var(--accent);
  color: var(--accent-ink);
  font-weight: 600;
}
</style>
