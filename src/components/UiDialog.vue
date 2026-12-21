<script setup lang="ts">
import { onBeforeUnmount, onMounted, useTemplateRef } from 'vue'

defineProps<{ label: string }>()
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
    :aria-label="label"
    @cancel.prevent="emit('close')"
    @click.self="outside"
  >
    <slot />
  </dialog>
</template>

<style scoped>
dialog.game-dialog {
  --gap: clamp(12px, 3vmin, 28px);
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
  min-width: 0;
  min-height: 0;
  padding: var(--dialog-padding, 0);
  color: var(--md-on-surface);
  background: var(--md-glass-high);
  border: 1px solid var(--md-glass-border);
  border-radius: var(--md-shape-xl);
  box-shadow: var(--md-elevation-3);
  backdrop-filter: var(--md-blur);
  -webkit-backdrop-filter: var(--md-blur);
  animation: dialog-in var(--md-dur-medium) var(--md-ease-spatial-slow);
  overscroll-behavior: contain;
  pointer-events: auto;
}
dialog::backdrop {
  background: rgb(var(--md-scrim-rgb) / 0.46);
}
@keyframes dialog-in {
  from {
    opacity: 0;
    transform: scale(0.94);
  }
}
</style>
