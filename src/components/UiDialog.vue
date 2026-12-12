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
  color: var(--ink);
  background: rgba(6, 31, 48, 0.92);
  border: 1px solid rgba(205, 236, 255, 0.24);
  border-radius: 16px;
  box-shadow: 0 16px 54px #00101e66;
  backdrop-filter: var(--blur);
  overscroll-behavior: contain;
  pointer-events: auto;
}
dialog::backdrop {
  background: rgba(0, 12, 24, 0.46);
}
</style>
