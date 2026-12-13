<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import type { Game } from '@/game/Game'
import { HUD_PARTS, PART_SCALE, type HudPart } from '@/game/hudLayout'
import { useGameStore } from '@/stores/game'
import UiIcon from './UiIcon.vue'

/**
 * 介面編輯模式：遊戲暫停，每個介面元件上蓋一個可以拖曳的框；點一下選取，下面的工具列調大小。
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

const root = ref<HTMLElement | null>(null)
const boxes = ref<Box[]>([])
const selected = ref<HudPart | null>(null)
let raf = 0
let drag: { id: HudPart; px: number; py: number; x0: number; y0: number; pointer: number } | null =
  null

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

function down(e: PointerEvent, id: HudPart): void {
  selected.value = id
  const p = part(id)
  drag = { id, px: e.clientX, py: e.clientY, x0: p.x, y0: p.y, pointer: e.pointerId }
  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
}

function move(e: PointerEvent): void {
  if (!drag || e.pointerId !== drag.pointer) return
  store.setPart(drag.id, { x: drag.x0 + e.clientX - drag.px, y: drag.y0 + e.clientY - drag.py })
}

/** 放開時把元件拉回畫面裡（至少露出一半）。 */
function up(e: PointerEvent): void {
  if (!drag || e.pointerId !== drag.pointer) return
  const id = drag.id
  drag = null
  keepOnScreen(id)
}

function keepOnScreen(id: HudPart): void {
  requestAnimationFrame(() => {
    const host = root.value?.parentElement
    const b = boxes.value.find((x) => x.id === id)
    if (!host || !b) return
    const W = host.clientWidth
    const H = host.clientHeight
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
    <p class="intro">拖曳介面元件換位置，點一下可以調整大小</p>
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
    </div>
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
  background: rgba(2, 12, 24, 0.35);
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
  border-radius: 999px;
  background: rgba(6, 26, 44, 0.75);
  color: var(--ink);
  font-size: 13px;
  white-space: nowrap;
  pointer-events: none;
}
.box {
  position: absolute;
  box-sizing: border-box;
  border: 2px dashed rgba(190, 235, 255, 0.7);
  border-radius: 10px;
  background: rgba(120, 200, 255, 0.08);
  cursor: grab;
  touch-action: none;
}
.box:active {
  cursor: grabbing;
}
.box.on {
  border-color: var(--accent);
  border-style: solid;
  background: rgba(255, 200, 80, 0.12);
}
.box span {
  position: absolute;
  left: 4px;
  top: 4px;
  padding: 2px 6px;
  border-radius: 6px;
  background: rgba(6, 26, 44, 0.85);
  color: var(--ink);
  font-size: 11px;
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
  border-radius: 14px;
  color: var(--ink);
  font-size: 14px;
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
  font-size: 13px;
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
  border: 1px solid rgba(255, 255, 255, 0.18);
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.06);
  color: inherit;
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}
.btn.primary {
  border-color: transparent;
  background: var(--accent);
  color: var(--accent-ink);
  font-weight: 600;
}
</style>
