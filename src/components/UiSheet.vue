<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue'
import UiIcon from './UiIcon.vue'

/** 共用的彈出視窗：標題、關閉鈕、內容，底下可以放一顆主要按鈕。點外面或按 Esc 關閉。 */
defineProps<{ title: string; wide?: boolean }>()
const emit = defineEmits<{ close: [] }>()

function onKey(e: KeyboardEvent): void {
  if (e.code !== 'Escape') return
  e.stopPropagation()
  emit('close')
}
onMounted(() => window.addEventListener('keydown', onKey, true))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey, true))
</script>

<template>
  <div class="sheet-wrap" @click.self="emit('close')">
    <section class="sheet glass" :class="{ wide }" role="dialog" :aria-label="title">
      <header>
        <h2>{{ title }}</h2>
        <button class="icon-btn" aria-label="關閉" @click="emit('close')">
          <UiIcon name="close" />
        </button>
      </header>
      <div class="body">
        <slot />
      </div>
      <footer v-if="$slots.footer">
        <slot name="footer" />
      </footer>
    </section>
  </div>
</template>

<style scoped>
.sheet-wrap {
  position: absolute;
  inset: 0;
  z-index: 40;
  display: grid;
  place-items: center;
  padding: calc(16px + var(--safe-t)) calc(16px + var(--safe-r)) calc(16px + var(--safe-b))
    calc(16px + var(--safe-l));
  background: rgba(0, 8, 15, 0.34);
  animation: fade-in 0.2s ease-out;
}
.sheet {
  display: flex;
  flex-direction: column;
  width: min(520px, 100%);
  max-height: 100%;
  padding: 22px 24px;
  box-sizing: border-box;
  animation: rise-in 0.25s ease-out;
}
.sheet.wide {
  width: min(680px, 100%);
}
header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
}
h2 {
  margin: 0;
  font-size: 19px;
  font-weight: 800;
}
.body {
  overflow: auto;
  min-height: 0;
}
footer {
  display: flex;
  gap: 10px;
  margin-top: 16px;
}
footer :slotted(.btn) {
  flex: 1;
}
@keyframes fade-in {
  from {
    opacity: 0;
  }
}
@media (max-width: 560px) {
  .sheet-wrap {
    align-items: end;
    padding: 0;
  }
  .sheet {
    width: 100%;
    max-height: 88%;
    border-radius: 16px 16px 0 0;
    padding-bottom: calc(18px + var(--safe-b));
  }
}

.sheet-wrap {
  grid-template: minmax(0, 1fr) / minmax(0, 1fr);
}
.sheet {
  background: var(--glass-strong);
  min-height: 0;
}
@media (max-height: 500px) {
  .sheet-wrap {
    padding: var(--safe-t) var(--safe-r) var(--safe-b) var(--safe-l);
  }
  .sheet {
    padding: 8px 16px;
    max-height: 100%;
  }
  header,
  footer {
    margin: 0;
  }
}

.body {
  overscroll-behavior: contain;
}
header,
footer {
  flex: none;
}
@media (max-width: 560px) {
  .sheet.wide {
    padding: 12px 14px calc(14px + var(--safe-b));
    max-height: calc(100% - var(--safe-t) - 12px);
  }
}
</style>
