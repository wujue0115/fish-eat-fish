<script setup lang="ts">
import { onBeforeUnmount, onMounted, useTemplateRef } from 'vue'

/** fullscreen：手機（窄於 600 或矮於 480）時改成 M3 的全螢幕對話框。 */
defineProps<{ label: string; fullscreen?: boolean }>()
const emit = defineEmits<{ close: [] }>()
const dialog = useTemplateRef<HTMLDialogElement>('dialog')
onMounted(() => dialog.value?.showModal())
onBeforeUnmount(() => dialog.value?.close())

function outside(event: MouseEvent) {
  const rect = dialog.value!.getBoundingClientRect()
  if (
    event.clientX < rect.left ||
    event.clientX > rect.right ||
    event.clientY < rect.top ||
    event.clientY > rect.bottom
  )
    emit('close')
}
</script>

<template>
  <dialog
    ref="dialog"
    class="game-dialog"
    :class="{ fullscreen }"
    :aria-label="label"
    @cancel.prevent="emit('close')"
    @click.self="outside"
  >
    <slot />
  </dialog>
</template>

<style scoped>
/*
 * M3 dialog: extra-large shape (28), 24 padding, surface container high,
 * elevation 3, no outline. At least 24 px from the window edges.
 */
dialog.game-dialog {
  --gap: 24px;
  --left: calc(var(--gap) + var(--safe-l));
  --right: calc(var(--gap) + var(--safe-r));
  --top: calc(var(--gap) + var(--safe-t));
  --bottom: calc(var(--gap) + var(--safe-b));
  position: fixed;
  inset: var(--top) var(--right) var(--bottom) var(--left);
  margin: auto;
  box-sizing: border-box;
  max-width: calc(100% - var(--left) - var(--right));
  max-height: calc(100dvh - var(--top) - var(--bottom));
  min-width: min(280px, 100%);
  min-height: 0;
  padding: var(--dialog-padding, var(--md-space-6));
  color: var(--md-on-surface);
  font: var(--md-type-body-m);
  background: var(--md-glass-high);
  border: 0;
  border-radius: var(--md-shape-xl);
  box-shadow: var(--md-elevation-3);
  backdrop-filter: var(--md-blur);
  -webkit-backdrop-filter: var(--md-blur);
  animation: dialog-in var(--md-dur-medium) var(--md-ease-spatial-slow);
  overscroll-behavior: contain;
  pointer-events: auto;
}
@media (max-width: 599px), (max-height: 479px) {
  dialog.game-dialog {
    --gap: 16px;
  }
  /* Full-screen dialog: no corners, edge to edge, content keeps clear of the notch */
  dialog.game-dialog.fullscreen {
    inset: 0;
    width: 100%;
    height: 100%;
    max-width: none;
    max-height: none;
    padding: calc(var(--safe-t) + var(--fs-pad, 0px)) calc(var(--safe-r) + var(--fs-pad, 0px))
      calc(var(--safe-b) + var(--fs-pad, 0px)) calc(var(--safe-l) + var(--fs-pad, 0px));
    border-radius: 0;
    background: var(--md-surface-container-high);
    box-shadow: none;
    animation-name: fullscreen-in;
  }
}
dialog::backdrop {
  background: rgb(var(--md-scrim-rgb) / 0.5);
}
@keyframes dialog-in {
  from {
    opacity: 0;
    transform: scale(0.94);
  }
}
@keyframes fullscreen-in {
  from {
    opacity: 0;
    transform: translateY(24px);
  }
}
</style>
