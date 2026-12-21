<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import type { Controls } from '@/game/input/controls'
import { clamp } from '@/game/sim/math'
import { partStyle } from '@/game/hudLayout'
import { useGameStore } from '@/stores/game'

const store = useGameStore()
const props = defineProps<{
  controls: Controls
  tired: boolean
  /** 形態的技能名稱（沒有技能是空字串）與冷卻剩幾成。 */
  skill?: string
  skillCd?: number
}>()

function skillDown(e: PointerEvent): void {
  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  props.controls.setTouchSkill(true)
}
function skillUp(): void {
  props.controls.setTouchSkill(false)
}

function syncBoost(): void {
  props.controls.setTouchBoost(len.value > BOOST_AT)
}

/** 還沒碰過畫面：左下角畫一個淡淡的方向圈，提示從這裡拖曳。 */
const touched = ref(false)

/** 方向圈半徑：手指在這個範圍內只控制方向與力道。 */
const RADIUS = 70
/** 手指離中心超過這個距離就衝刺（拖出方向圈）。 */
const BOOST_AT = 88
/** 小圓點最遠畫到這裡，會凸出方向圈外，看得出正在衝刺。 */
const KNOB_MAX = 80
/** 超過這個距離，搖桿中心跟著手指走，讓手指能一直停在衝刺區。 */
const FOLLOW_AT = 120

/** 方向圈只會出現在畫面下方這個比例的高度內（手指按得再高，圈也停在這個範圍的上緣）。 */
const ZONE = 0.5

/** 方向圈的外緣離畫面左右、下方邊界至少留這麼多（再加上瀏海、圓角的安全區域）。 */
const EDGE = 28

/** 安全區域（env(safe-area-inset-*)）的像素值。 */
function safeInset(side: 'left' | 'right' | 'bottom'): number {
  const v = getComputedStyle(document.documentElement).getPropertyValue(`--safe-${side[0]}`)
  const probe = document.createElement('div')
  probe.style.cssText = `position:fixed;visibility:hidden;width:${v.trim() || '0px'}`
  document.body.appendChild(probe)
  const w = probe.getBoundingClientRect().width
  probe.remove()
  return w
}

/** 讓方向圈整個留在畫面下方 ZONE 的範圍裡，左右和下方都離邊界一段距離。 */
let insets: { left: number; right: number; bottom: number } | null = null
function clampCenter(): void {
  insets ??= { left: safeInset('left'), right: safeInset('right'), bottom: safeInset('bottom') }
  const h = window.innerHeight
  const bottom = h - RADIUS - EDGE - insets.bottom
  const top = Math.min(h * (1 - ZONE) + RADIUS, bottom)
  joy.oy = clamp(joy.oy, top, bottom)
  joy.ox = clamp(
    joy.ox,
    RADIUS + EDGE + insets.left,
    window.innerWidth - RADIUS - EDGE - insets.right,
  )
}

/** 浮動搖桿：手指按在哪裡，搖桿中心就在哪裡。拖出方向圈就衝刺，不需要另外的按鈕。 */
const joy = reactive({ id: -1, ox: 0, oy: 0, dx: 0, dy: 0 })

const len = computed(() => Math.hypot(joy.dx, joy.dy))
const boosting = computed(() => len.value > BOOST_AT)
const angle = computed(() => (Math.atan2(joy.dy, joy.dx) * 180) / Math.PI)
const knob = computed(() => {
  const l = len.value
  if (l <= KNOB_MAX) return { x: joy.dx, y: joy.dy }
  return { x: (joy.dx / l) * KNOB_MAX, y: (joy.dy / l) * KNOB_MAX }
})

let offsetX = 0
let offsetY = 0
function onDown(e: PointerEvent): void {
  if (joy.id !== -1) return
  insets = null
  touched.value = true
  joy.id = e.pointerId
  joy.ox = e.clientX
  joy.oy = e.clientY
  clampCenter()
  offsetX = e.clientX - joy.ox
  offsetY = e.clientY - joy.oy
  joy.dx = joy.dy = 0
  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
}

function onMove(e: PointerEvent): void {
  if (e.pointerId !== joy.id) return
  let dx = e.clientX - offsetX - joy.ox
  let dy = e.clientY - offsetY - joy.oy
  const l = Math.hypot(dx, dy)
  if (l > FOLLOW_AT) {
    joy.ox += (dx / l) * (l - FOLLOW_AT)
    joy.oy += (dy / l) * (l - FOLLOW_AT)
    clampCenter()
    dx = e.clientX - offsetX - joy.ox
    dy = e.clientY - offsetY - joy.oy
  }
  joy.dx = dx
  joy.dy = dy
  const d = Math.hypot(dx, dy)
  const k = d > RADIUS ? 1 / d : 1 / RADIUS
  props.controls.setJoystick(dx * k, -dy * k)
  syncBoost()
}

function onUp(e: PointerEvent): void {
  if (e.pointerId !== joy.id) return
  joy.id = -1
  joy.dx = joy.dy = 0
  props.controls.setJoystick(0, 0)
  syncBoost()
}

/** 放開所有觸控：搖桿歸零、不衝刺、不放技能。 */
function releaseAll(): void {
  joy.id = -1
  joy.dx = joy.dy = 0
  props.controls.setJoystick(0, 0)
  props.controls.setTouchBoost(false)
  props.controls.setTouchSkill(false)
}

/**
 * 保險：iOS Safari 有時候不送 pointerup / pointercancel（跳出拷貝選單、從邊緣滑出控制中心、
 * 切到別的 App），搖桿就會卡在按著的狀態，魚一直往前游。
 * 手指全部離開螢幕、頁面被切走或失去焦點時，一律當成放開。
 */
function onTouchEnd(e: TouchEvent): void {
  if (e.touches.length === 0) releaseAll()
}
function onHidden(): void {
  if (document.visibilityState === 'hidden') releaseAll()
}

onMounted(() => {
  window.addEventListener('touchend', onTouchEnd, true)
  window.addEventListener('touchcancel', onTouchEnd, true)
  window.addEventListener('blur', releaseAll)
  window.addEventListener('pagehide', releaseAll)
  document.addEventListener('visibilitychange', onHidden)
})

onBeforeUnmount(() => {
  window.removeEventListener('touchend', onTouchEnd, true)
  window.removeEventListener('touchcancel', onTouchEnd, true)
  window.removeEventListener('blur', releaseAll)
  window.removeEventListener('pagehide', releaseAll)
  document.removeEventListener('visibilitychange', onHidden)
  releaseAll()
})
</script>

<template>
  <div class="touch">
    <div
      class="zone"
      @pointerdown="onDown"
      @pointermove="onMove"
      @pointerup="onUp"
      @pointercancel="onUp"
      @lostpointercapture="onUp"
      @contextmenu.prevent
    >
      <div v-if="!touched" class="joy-hint" aria-hidden="true">
        <div class="ring" />
        <div class="knob" />
        <span>拖曳游動，拖出圈衝刺</span>
      </div>
      <div v-if="joy.id !== -1" class="joy" :style="{ left: joy.ox + 'px', top: joy.oy + 'px' }">
        <div class="ring" :class="{ boosting }" />
        <div
          v-if="len > 20"
          class="arrows"
          :class="{ boosting, tired }"
          :style="{ transform: `rotate(${angle}deg)` }"
        >
          <span>›</span><span>›</span>
        </div>
        <div
          class="knob"
          :class="{ boosting }"
          :style="{ transform: `translate(${knob.x}px, ${knob.y}px)` }"
        />
      </div>
    </div>
    <div
      v-if="skill"
      class="buttons"
      data-part="actions"
      :style="partStyle(store.settings.layout, 'actions')"
    >
      <button
        type="button"
        class="skill"
        :class="{ ready: !skillCd }"
        :style="{ '--cd': (skillCd ?? 0) * 360 + 'deg' }"
        :aria-label="skill"
        @pointerdown.stop.prevent="skillDown"
        @pointerup="skillUp"
        @pointercancel="skillUp"
        @contextmenu.prevent
      >
        {{ skill }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.buttons {
  position: absolute;
  right: calc(20px + var(--safe-r));
  bottom: calc(24px + var(--safe-b));
  display: flex;
  align-items: flex-end;
  gap: 14px;
}
.joy-hint {
  position: absolute;
  left: calc(28px + var(--safe-l));
  bottom: calc(28px + var(--safe-b));
  width: 140px;
  height: 140px;
  pointer-events: none;
  opacity: 0.55;
  animation: hint-pulse 2s ease-in-out infinite;
}
.joy-hint .ring {
  left: 0;
  top: 0;
  transform: none;
}
.joy-hint .knob {
  left: 44px;
  top: 44px;
}
.joy-hint span {
  position: absolute;
  left: 50%;
  top: -26px;
  translate: -50% 0;
  white-space: nowrap;
  font-size: var(--md-body-m);
  font-weight: 700;
  color: var(--ink);
  text-shadow: 0 1px 4px rgb(var(--md-scrim-rgb) / 0.6);
}
@keyframes hint-pulse {
  50% {
    opacity: 0.3;
  }
}
.skill {
  width: 70px;
  height: 70px;
  margin-bottom: 0;
  border-radius: 50%;
  border: 2px solid var(--line-2);
  background:
    conic-gradient(rgb(var(--md-surface-rgb) / 0.7) var(--cd), transparent 0), var(--glass-strong);
  color: var(--ink);
  font-size: var(--md-body-m);
  font-weight: 800;
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
}
.skill.ready {
  border-color: var(--gold);
  background: var(--accent);
  color: var(--accent-ink);
  box-shadow: 0 0 0 4px rgb(var(--md-primary-rgb) / 0.18);
}
.touch {
  position: absolute;
  inset: 0;
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
}
.zone {
  position: absolute;
  inset: 0;
  touch-action: none;
}
.joy {
  position: fixed;
  width: 0;
  height: 0;
  pointer-events: none;
}
.ring {
  position: absolute;
  left: -70px;
  top: -70px;
  width: 140px;
  height: 140px;
  box-sizing: border-box;
  border-radius: 50%;
  border: 1.5px solid var(--line-2);
  background: rgb(var(--md-surface-rgb) / 0.58);
  backdrop-filter: blur(6px);
  -webkit-backdrop-filter: blur(6px);
  transition:
    border-color 0.12s,
    box-shadow 0.12s;
}
.ring.boosting {
  border-color: var(--accent);
  box-shadow: 0 0 0 4px rgb(var(--md-primary-rgb) / 0.18);
}
.knob {
  position: absolute;
  left: -26px;
  top: -26px;
  width: 52px;
  height: 52px;
  border-radius: 50%;
  background: radial-gradient(circle at 40% 35%, #fff, #d7d3c8);
  box-shadow: 0 4px 14px rgb(var(--md-scrim-rgb) / 0.35);
  transition: background 0.12s;
}
.knob.boosting {
  background: var(--accent);
}
/* 沿著拖曳方向、在方向圈外的 >> 提示：平常淡淡的，告訴你再拖出去就能衝刺；衝刺時亮起來。 */
.arrows {
  position: absolute;
  left: 0;
  top: 0;
  width: 0;
  height: 0;
  opacity: 0.35;
  transition: opacity 0.12s;
}
.arrows span {
  position: absolute;
  top: -17px;
  font-size: 30px;
  line-height: 34px;
  font-weight: 700;
  color: var(--ink);
}
.arrows span:nth-child(1) {
  left: 106px;
}
.arrows span:nth-child(2) {
  left: 120px;
}
.arrows.boosting {
  opacity: 1;
}
.arrows.boosting span {
  color: var(--accent);
  animation: dash 0.5s linear infinite;
}
.arrows.boosting span:nth-child(2) {
  animation-delay: 0.12s;
}
.arrows.tired {
  opacity: 0.2;
}
.arrows.tired span {
  color: var(--md-on-surface);
  animation: none;
}
@keyframes dash {
  0%,
  100% {
    transform: translateX(0);
    opacity: 1;
  }
  50% {
    transform: translateX(5px);
    opacity: 0.55;
  }
}
</style>
