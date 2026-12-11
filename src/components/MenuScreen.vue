<script setup lang="ts">
defineProps<{ isTouch: boolean; best: number; error: string }>()
defineEmits<{ start: [] }>()
</script>

<template>
  <div class="overlay">
    <div class="card">
      <h1>深海獵食</h1>
      <p class="tag">吃掉比你小的魚，長大，然後潛向更深的海。</p>
      <p v-if="error" class="error">你的瀏覽器無法啟動 WebGL：{{ error }}</p>
      <template v-else>
        <ul class="rules">
          <li>雷達上 <b class="g">綠點</b> 吃得下，<b class="r">紅點</b> 會吃你。</li>
          <li>越深的海域，魚越大也越危險。</li>
          <li>被追的時候衝刺逃跑，掠食者追久了會累。</li>
        </ul>
        <ul v-if="isTouch" class="keys">
          <li>在任何地方按住拖曳來游動</li>
          <li>右下按鈕：衝刺</li>
          <li>橫著拿手機視野更寬</li>
        </ul>
        <ul v-else class="keys">
          <li>滑鼠：魚會朝游標游過去，按住左鍵衝刺</li>
          <li>鍵盤：WASD / 方向鍵游動，Space 衝刺</li>
        </ul>
        <button class="start" @click="$emit('start')">開始</button>
        <p v-if="best > 0" class="best">最高分 {{ best.toLocaleString() }}</p>
      </template>
    </div>
  </div>
</template>

<style scoped>
.overlay {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  padding: 16px;
  background: radial-gradient(ellipse at center, rgba(0, 20, 40, 0.25), rgba(0, 10, 20, 0.7));
}
.card {
  max-width: 420px;
  width: 100%;
  padding: 28px 24px;
  border-radius: 18px;
  background: rgba(4, 24, 40, 0.72);
  border: 1px solid rgba(160, 230, 255, 0.2);
  backdrop-filter: blur(8px);
  color: #e6f6ff;
  text-align: center;
}
h1 {
  margin: 0;
  font-size: 40px;
  letter-spacing: 0.12em;
}
.tag {
  margin: 8px 0 18px;
  opacity: 0.85;
}
.rules,
.keys {
  list-style: none;
  padding: 0;
  margin: 0 0 14px;
  font-size: 14px;
  line-height: 1.8;
  text-align: left;
}
.keys {
  opacity: 0.75;
  font-size: 13px;
}
.g {
  color: #5eead4;
}
.r {
  color: #f87171;
}
.start {
  margin-top: 6px;
  width: 100%;
  padding: 14px;
  border: none;
  border-radius: 12px;
  font-size: 18px;
  font-weight: 700;
  color: #02202e;
  background: linear-gradient(#a5f3fc, #22d3ee);
  cursor: pointer;
}
.best {
  margin: 12px 0 0;
  font-size: 13px;
  opacity: 0.7;
}
.error {
  color: #fecaca;
}
</style>
