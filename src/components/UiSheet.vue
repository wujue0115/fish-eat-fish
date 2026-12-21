<script setup lang="ts">
import UiDialog from './UiDialog.vue'

import UiIcon from './UiIcon.vue'

/** 共用的彈出視窗：標題、關閉鈕、內容，底下可以放一顆主要按鈕。點外面或按 Esc 關閉。 */
defineProps<{ title: string; wide?: boolean }>()
const emit = defineEmits<{ close: [] }>()
</script>

<template>
  <UiDialog class="sheet" :label="title" :class="{ wide }" @close="emit('close')">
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
  </UiDialog>
</template>

<style scoped>
.sheet {
  --dialog-padding: clamp(14px, 3vmin, 24px);
  display: flex;
  flex-direction: column;
  width: min(520px, 100%);
  max-height: 100%;
  box-sizing: border-box;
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
  font-size: var(--md-title-l);
  line-height: 28px;
  font-weight: 700;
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
header,
footer {
  flex: none;
}
.body {
  overscroll-behavior: contain;
}
@media (max-height: 500px) {
  header {
    margin-bottom: 6px;
  }
  footer {
    margin-top: 6px;
  }
}
</style>
