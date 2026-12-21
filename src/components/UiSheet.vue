<script setup lang="ts">
import UiDialog from './UiDialog.vue'

import UiIcon from './UiIcon.vue'

/**
 * 共用的彈出視窗，照 M3 的對話框：
 * 大螢幕是一般對話框（標題在上、動作按鈕在右下）；
 * 手機是全螢幕對話框（左上關閉、標題、右上動作按鈕）。點外面或按 Esc 也會關閉。
 */
withDefaults(defineProps<{ title: string; action?: string }>(), { action: '完成' })
const emit = defineEmits<{ close: [] }>()
</script>

<template>
  <UiDialog class="sheet" fullscreen :label="title" @close="emit('close')">
    <header>
      <button class="icon-btn close" aria-label="關閉" @click="emit('close')">
        <UiIcon name="close" :size="24" />
      </button>
      <h2>{{ title }}</h2>
      <button class="btn btn-text bar-action" @click="emit('close')">{{ action }}</button>
    </header>
    <div class="body">
      <slot />
    </div>
    <footer>
      <button class="btn btn-text" @click="emit('close')">{{ action }}</button>
    </footer>
  </UiDialog>
</template>

<style scoped>
/* Basic dialog: 24 padding, headline 16 above the content, actions 24 below it */
.sheet {
  --dialog-padding: 0;
  display: flex;
  flex-direction: column;
  width: min(560px, 100%);
}
header,
footer {
  flex: none;
  display: flex;
  align-items: center;
}
header {
  gap: var(--md-space-1);
  padding: var(--md-space-6) var(--md-space-6) var(--md-space-4);
}
h2 {
  flex: 1;
  min-width: 0;
  margin: 0;
  font: var(--md-type-headline-s);
  color: var(--md-on-surface);
}
.close,
.bar-action {
  display: none;
}
.body {
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
  overscroll-behavior: contain;
  padding: 0 var(--md-space-6);
  color: var(--md-on-surface-variant);
}
footer {
  justify-content: flex-end;
  gap: var(--md-space-2);
  padding: var(--md-space-6);
}

/* Full-screen dialog: a 64 px top bar with close, title and the action */
@media (max-width: 599px), (max-height: 479px) {
  .sheet {
    width: 100%;
  }
  header {
    height: 64px;
    box-sizing: border-box;
    padding: 0 var(--md-space-2) 0 var(--md-space-1);
  }
  h2 {
    padding-left: var(--md-space-1);
    font: var(--md-type-title-l);
  }
  .close {
    display: inline-grid;
  }
  .bar-action {
    display: inline-flex;
  }
  .body {
    padding: 0 var(--md-space-4) var(--md-space-4);
  }
  footer {
    display: none;
  }
}
</style>
