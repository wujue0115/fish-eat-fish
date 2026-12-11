<script setup lang="ts">
import { onBeforeUnmount, onMounted, shallowRef, useTemplateRef } from 'vue'
import { Game } from '@/game/Game'
import { useGameStore } from '@/stores/game'
import HudOverlay from '@/components/HudOverlay.vue'
import TouchControls from '@/components/TouchControls.vue'
import MenuScreen from '@/components/MenuScreen.vue'
import DeathScreen from '@/components/DeathScreen.vue'

const store = useGameStore()
const canvas = useTemplateRef<HTMLCanvasElement>('canvas')
const game = shallowRef<Game | null>(null)
const isTouch = window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window
const webglError = shallowRef('')
let observer: ResizeObserver | null = null

onMounted(() => {
  const el = canvas.value
  if (!el) return
  try {
    game.value = new Game(el, { onHud: store.setHud, onDeath: store.die }, isTouch)
  } catch (e) {
    webglError.value = e instanceof Error ? e.message : String(e)
    return
  }
  // 開發模式下方便在主控台除錯，例如傳送到深海
  if (import.meta.env.DEV) (window as unknown as { __game: Game }).__game = game.value
  observer = new ResizeObserver(() => game.value?.resize(el.clientWidth, el.clientHeight))
  observer.observe(el)
  game.value.resize(el.clientWidth, el.clientHeight)
})

onBeforeUnmount(() => {
  observer?.disconnect()
  game.value?.dispose()
})

function start(): void {
  store.play()
  game.value?.begin()
}

function respawn(): void {
  store.play()
  game.value?.respawn()
}
</script>

<template>
  <div class="stage">
    <canvas ref="canvas" class="scene" />
    <template v-if="game && store.phase === 'playing'">
      <HudOverlay :game="game" :is-touch="isTouch" />
      <TouchControls v-if="isTouch" :controls="game.controls" :stamina="store.hud.stamina" />
    </template>
    <MenuScreen
      v-if="store.phase === 'menu'"
      :is-touch="isTouch"
      :best="store.best"
      :error="webglError"
      @start="start"
    />
    <DeathScreen
      v-if="store.phase === 'dead' && store.death"
      :info="store.death"
      :best="store.best"
      :new-best="store.newBest"
      @respawn="respawn"
    />
  </div>
</template>

<style scoped>
.stage {
  position: fixed;
  inset: 0;
  overflow: hidden;
}
.scene {
  display: block;
  width: 100%;
  height: 100%;
  touch-action: none;
}
</style>
