<script setup lang="ts">
/** 遊戲標誌：張大嘴的大魚追著小魚。和 public/favicon.svg 是同一張圖，tile 時連藍色底板一起畫。 */
withDefaults(defineProps<{ tile?: boolean }>(), { tile: false })
</script>

<template>
  <svg class="brand-mark" :viewBox="tile ? '0 0 64 64' : '4 6 58 52'" aria-hidden="true">
    <defs v-if="tile">
      <linearGradient id="brand-sea" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#11618c" />
        <stop offset="1" stop-color="#06263b" />
      </linearGradient>
    </defs>
    <rect v-if="tile" width="64" height="64" rx="18" fill="url(#brand-sea)" />
    <circle cx="54" cy="15" r="2.6" fill="none" stroke="#91f4e6" stroke-width="1.8" />
    <circle cx="58.5" cy="8.5" r="1.5" fill="#91f4e6" />
    <path
      d="M18 33 7 22.5Q10.5 33 7 43.5Z"
      fill="#ff8c5a"
      stroke="#ff8c5a"
      stroke-width="3"
      stroke-linejoin="round"
    />
    <path
      d="M24 17.5Q30 12 38 15L33 18Z"
      fill="#ff8c5a"
      stroke="#ff8c5a"
      stroke-width="2"
      stroke-linejoin="round"
    />
    <path d="M45.4 24.4A18 18 0 1 0 45.4 41.6L33.5 33Z" fill="#ff8c5a" />
    <path
      d="M25 22.5Q20.5 33 25 43.5"
      fill="none"
      stroke="#ea6b30"
      stroke-width="2.4"
      stroke-linecap="round"
    />
    <circle cx="34" cy="24.6" r="3" fill="#06263b" />
    <circle cx="35" cy="23.6" r="1" fill="#fff" />
    <path
      d="M46.5 33 43 29.6V36.4Z"
      fill="#ffb952"
      stroke="#ffb952"
      stroke-width="1.6"
      stroke-linejoin="round"
    />
    <ellipse cx="52" cy="33" rx="6" ry="4" fill="#ffb952" />
    <circle cx="54.6" cy="32" r="1" fill="#06263b" />
  </svg>
</template>

<style scoped>
.brand-mark {
  display: block;
}
</style>
