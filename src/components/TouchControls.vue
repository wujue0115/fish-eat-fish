<script setup lang="ts">
import { computed, onBeforeUnmount, reactive } from 'vue'
import type { Controls } from '@/game/input/controls'

const props = defineProps<{ controls: Controls; stamina: number }>()

/** 方向圈半徑：手指在這個範圍內只控制方向與力道。 */
const RADIUS = 100
/** 手指離中心超過這個距離就衝刺（拖出方向圈）。 */
const BOOST_AT = 124
/** 小圓點最遠畫到這裡，會凸出方向圈外，看得出正在衝刺。 */
const KNOB_MAX = 112
/** 超過這個距離，搖桿中心跟著手指走，讓手指能一直停在衝刺區。 */
const FOLLOW_AT = 168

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

function onDown(e: PointerEvent): void {
  if (joy.id !== -1) return
  joy.id = e.pointerId
  joy.ox = e.clientX
  joy.oy = e.clientY
  joy.dx = joy.dy = 0
  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
}

function onMove(e: PointerEvent): void {
  if (e.pointerId !== joy.id) return
  let dx = e.clientX - joy.ox
  let dy = e.clientY - joy.oy
  const l = Math.hypot(dx, dy)
  if (l > FOLLOW_AT) {
    joy.ox += (dx / l) * (l - FOLLOW_AT)
    joy.oy += (dy / l) * (l - FOLLOW_AT)
    dx = (dx / l) * FOLLOW_AT
    dy = (dy / l) * FOLLOW_AT
  }
  joy.dx = dx
  joy.dy = dy
  const d = Math.hypot(dx, dy)
  const k = d > RADIUS ? 1 / d : 1 / RADIUS
  props.controls.setJoystick(dx * k, -dy * k)
  props.controls.setTouchBoost(d > BOOST_AT)
}

function onUp(e: PointerEvent): void {
  if (e.pointerId !== joy.id) return
  joy.id = -1
  joy.dx = joy.dy = 0
  props.controls.setJoystick(0, 0)
  props.controls.setTouchBoost(false)
}

onBeforeUnmount(() => {
  props.controls.setJoystick(0, 0)
  props.controls.setTouchBoost(false)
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
      @contextmenu.prevent
    >
      <div v-if="joy.id !== -1" class="joy" :style="{ left: joy.ox + 'px', top: joy.oy + 'px' }">
        <div class="ring" :class="{ boosting }" />
        <div
          v-if="len > 20"
          class="arrows"
          :class="{ boosting, tired: stamina <= 0 }"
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
      <div v-else class="joy-hint">按住拖曳來游動，拖出圈外就衝刺</div>
    </div>
  </div>
</template>

<style scoped>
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
  left: -100px;
  top: -100px;
  width: 200px;
  height: 200px;
  box-sizing: border-box;
  border-radius: 50%;
  border: 2px solid rgba(220, 245, 255, 0.4);
  background: rgba(0, 30, 50, 0.25);
  transition: border-color 0.12s;
}
.ring.boosting {
  border-color: rgba(103, 232, 249, 0.75);
}
.knob {
  position: absolute;
  left: -32px;
  top: -32px;
  width: 64px;
  height: 64px;
  border-radius: 50%;
  background: rgba(220, 245, 255, 0.7);
  transition: background 0.12s;
}
.knob.boosting {
  background: rgba(103, 232, 249, 0.9);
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
  top: -20px;
  font-size: 36px;
  line-height: 40px;
  font-weight: 700;
  color: #e6f6ff;
}
.arrows span:nth-child(1) {
  left: 148px;
}
.arrows span:nth-child(2) {
  left: 164px;
}
.arrows.boosting {
  opacity: 1;
}
.arrows.boosting span {
  color: #67e8f9;
  animation: dash 0.5s linear infinite;
}
.arrows.boosting span:nth-child(2) {
  animation-delay: 0.12s;
}
.arrows.tired {
  opacity: 0.2;
}
.arrows.tired span {
  color: #e6f6ff;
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
