<script setup lang="ts">
import { onBeforeUnmount, reactive } from 'vue'
import type { Controls } from '@/game/input/controls'

const props = defineProps<{ controls: Controls; stamina: number }>()

const RADIUS = 50

/** 浮動搖桿：手指按在哪裡，搖桿中心就在哪裡。單指就能玩。 */
const joy = reactive({ id: -1, ox: 0, oy: 0, kx: 0, ky: 0 })
const boost = reactive({ id: -1 })

function onDown(e: PointerEvent): void {
  if (joy.id !== -1) return
  joy.id = e.pointerId
  joy.ox = e.clientX
  joy.oy = e.clientY
  joy.kx = joy.ky = 0
  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
}

function onMove(e: PointerEvent): void {
  if (e.pointerId !== joy.id) return
  let dx = e.clientX - joy.ox
  let dy = e.clientY - joy.oy
  const len = Math.hypot(dx, dy)
  if (len > RADIUS) {
    // 拖超過範圍時，搖桿中心跟著手指走，方向更好控制
    joy.ox += (dx / len) * (len - RADIUS)
    joy.oy += (dy / len) * (len - RADIUS)
    dx = (dx / len) * RADIUS
    dy = (dy / len) * RADIUS
  }
  joy.kx = dx
  joy.ky = dy
  props.controls.setJoystick(dx / RADIUS, -dy / RADIUS)
}

function onUp(e: PointerEvent): void {
  if (e.pointerId !== joy.id) return
  joy.id = -1
  props.controls.setJoystick(0, 0)
}

function onBoostDown(e: PointerEvent): void {
  boost.id = e.pointerId
  props.controls.setTouchBoost(true)
  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
}

function onBoostUp(e: PointerEvent): void {
  if (e.pointerId !== boost.id) return
  boost.id = -1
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
    >
      <div v-if="joy.id !== -1" class="joy" :style="{ left: joy.ox + 'px', top: joy.oy + 'px' }">
        <div class="knob" :style="{ transform: `translate(${joy.kx}px, ${joy.ky}px)` }" />
      </div>
      <div v-else class="joy-hint">在任何地方按住拖曳來游動</div>
    </div>
    <button
      class="boost"
      :class="{ active: boost.id !== -1 }"
      :style="{ '--p': stamina }"
      @pointerdown.stop="onBoostDown"
      @pointerup="onBoostUp"
      @pointercancel="onBoostUp"
      @contextmenu.prevent
    >
      衝刺
    </button>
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
  width: 100px;
  height: 100px;
  margin: -50px 0 0 -50px;
  border-radius: 50%;
  border: 2px solid rgba(220, 245, 255, 0.4);
  background: rgba(0, 30, 50, 0.25);
  pointer-events: none;
}
.knob {
  position: absolute;
  left: 28px;
  top: 28px;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  background: rgba(220, 245, 255, 0.7);
}
.joy-hint {
  position: absolute;
  bottom: calc(34px + env(safe-area-inset-bottom));
  left: 50%;
  transform: translateX(-50%);
  white-space: nowrap;
  font-size: 12px;
  color: rgba(230, 246, 255, 0.55);
  pointer-events: none;
}
.boost {
  position: absolute;
  right: calc(24px + env(safe-area-inset-right));
  bottom: calc(40px + env(safe-area-inset-bottom));
  width: 78px;
  height: 78px;
  border-radius: 50%;
  border: none;
  color: #e6f6ff;
  font-size: 15px;
  font-weight: 700;
  touch-action: none;
  background:
    radial-gradient(circle, rgba(0, 40, 60, 0.6) 60%, transparent 61%),
    conic-gradient(#67e8f9 calc(var(--p) * 360deg), rgba(255, 255, 255, 0.15) 0);
}
.boost.active {
  transform: scale(0.94);
}
</style>
