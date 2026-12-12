<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue'

const props = defineProps<{
  isTouch: boolean
  best: number
  error: string
  dexFound: number
  dexTotal: number
}>()
const emit = defineEmits<{ start: []; dex: [] }>()

function onKey(e: KeyboardEvent): void {
  if (props.error) return
  if (e.code === 'Enter' || e.code === 'Space') {
    e.preventDefault()
    emit('start')
  }
}
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <div class="menu">
    <div class="shade" />

    <main class="center">
      <img class="emblem" src="/favicon.svg" alt="" width="112" height="112" />
      <h1 class="logo" aria-label="Fish Eat Fish">
        <span>FISH</span>
        <span class="eat">EAT</span>
        <span>FISH</span>
      </h1>
      <p class="title-zh">深海獵食</p>
      <p class="tag">從最小的魚開始，一口一口吃到深淵之王。</p>

      <p v-if="error" class="error">你的瀏覽器無法啟動 WebGL：{{ error }}</p>
      <template v-else>
        <button class="start" @click="emit('start')">
          <span>開始潛水</span>
        </button>
        <p v-if="!isTouch" class="hint">或按 <kbd>Enter</kbd></p>
        <button class="dex-btn" @click="emit('dex')">
          生物圖鑑 <span>{{ dexFound }} / {{ dexTotal }}</span>
        </button>
        <p v-if="best > 0" class="best">
          最高分 <b>{{ best.toLocaleString() }}</b>
        </p>
      </template>
    </main>

    <footer v-if="!error" class="guide">
      <section class="tips">
        <div class="tip">
          <span class="num">1</span>
          <p>吃掉<b>比你小</b>的魚來長大</p>
        </div>
        <div class="tip">
          <span class="num">2</span>
          <p>看清楚體型，<b>比你大</b>的魚可能會吃你</p>
        </div>
        <div class="tip">
          <span class="num">3</span>
          <p>越往深處，魚越大也越危險</p>
        </div>
      </section>

      <section v-if="isTouch" class="keys">
        <span><i class="chip">拖曳</i>任何地方游動</span>
        <span><i class="chip">右下按鈕</i>衝刺</span>
        <span><i class="chip">橫放</i>視野更寬</span>
      </section>
      <section v-else class="keys">
        <span><i class="chip">滑鼠</i>魚朝游標游</span>
        <span><i class="chip">左鍵</i>衝刺</span>
        <span><i class="chip">WASD</i><i class="chip">Space</i>鍵盤操作</span>
      </section>
    </footer>
  </div>
</template>

<style scoped>
.menu {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: space-between;
  padding: max(24px, env(safe-area-inset-top)) 20px max(20px, env(safe-area-inset-bottom));
  color: #e6f6ff;
  text-align: center;
  overflow: auto;
  animation: fade-in 0.8s ease-out both;
}
/* 讓後面的海保留可見，只壓暗上下方讓文字清楚 */
.shade {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background:
    radial-gradient(ellipse 70% 55% at 50% 42%, rgba(2, 16, 28, 0.55), transparent 75%),
    linear-gradient(rgba(2, 14, 26, 0.35), transparent 30%, transparent 62%, rgba(2, 12, 22, 0.75));
}
.center,
.guide {
  position: relative;
}
.center {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
}
.emblem {
  width: 112px;
  height: 112px;
  border-radius: 26px;
  box-shadow:
    0 0 0 3px rgba(255, 241, 194, 0.25),
    0 18px 40px rgba(0, 0, 0, 0.45),
    0 0 60px rgba(95, 200, 255, 0.35);
  animation: bob 3.2s ease-in-out infinite;
}
.logo {
  margin: 18px 0 0;
  display: flex;
  gap: 0.28em;
  font-size: clamp(40px, 9vw, 84px);
  font-weight: 900;
  line-height: 1;
  letter-spacing: 0.04em;
  color: #fff1c2;
  -webkit-text-stroke: 2px #0a1626;
  paint-order: stroke fill;
  text-shadow:
    0 4px 0 #0a1626,
    0 10px 30px rgba(0, 0, 0, 0.5);
}
.logo .eat {
  color: #ff7a2f;
  transform: rotate(-4deg) translateY(-0.04em);
}
.title-zh {
  margin: 10px 0 0;
  font-size: clamp(16px, 2.6vw, 22px);
  font-weight: 700;
  letter-spacing: 0.6em;
  padding-left: 0.6em;
  color: #9fdcff;
  text-shadow: 0 2px 8px rgba(0, 0, 0, 0.6);
}
.tag {
  margin: 14px 0 26px;
  font-size: 15px;
  opacity: 0.9;
  text-shadow: 0 2px 6px rgba(0, 0, 0, 0.7);
}
.start {
  position: relative;
  min-width: 240px;
  padding: 16px 40px;
  border: 3px solid #0a1626;
  border-radius: 999px;
  font-size: 20px;
  font-weight: 800;
  letter-spacing: 0.2em;
  color: #0a1626;
  background: linear-gradient(#ffd08a, #ff8a3d);
  box-shadow:
    0 6px 0 #0a1626,
    0 12px 30px rgba(255, 122, 47, 0.35);
  cursor: pointer;
  transition:
    transform 0.12s,
    box-shadow 0.12s;
  animation: pulse 2.4s ease-in-out infinite;
}
.start span {
  padding-left: 0.2em;
}
.start:hover {
  transform: translateY(-2px);
}
.start:active {
  transform: translateY(4px);
  box-shadow:
    0 2px 0 #0a1626,
    0 6px 16px rgba(255, 122, 47, 0.3);
}
.hint {
  margin: 14px 0 0;
  font-size: 13px;
  opacity: 0.7;
}
kbd {
  padding: 1px 7px;
  border: 1px solid rgba(200, 240, 255, 0.4);
  border-bottom-width: 2px;
  border-radius: 5px;
  font-family: inherit;
  font-size: 12px;
  background: rgba(255, 255, 255, 0.08);
}
.dex-btn {
  margin-top: 14px;
  padding: 8px 18px;
  border: 1px solid rgba(255, 241, 194, 0.45);
  border-radius: 999px;
  background: rgba(4, 24, 40, 0.55);
  backdrop-filter: blur(6px);
  color: #fff1c2;
  font: inherit;
  font-size: 14px;
  font-weight: 700;
  letter-spacing: 0.1em;
  cursor: pointer;
  transition: background 0.15s;
}
.dex-btn:hover {
  background: rgba(255, 241, 194, 0.16);
}
.dex-btn span {
  margin-left: 6px;
  font-weight: 400;
  opacity: 0.75;
  letter-spacing: 0;
}
.best {
  margin: 12px 0 0;
  padding: 4px 14px;
  border-radius: 999px;
  font-size: 13px;
  background: rgba(255, 241, 194, 0.12);
  border: 1px solid rgba(255, 241, 194, 0.3);
}
.best b {
  color: #fff1c2;
}
.guide {
  width: 100%;
  max-width: 760px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  margin-top: 20px;
}
.tips {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
}
.tip {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 14px;
  border-radius: 14px;
  background: rgba(4, 24, 40, 0.6);
  border: 1px solid rgba(160, 230, 255, 0.18);
  backdrop-filter: blur(6px);
  text-align: left;
}
.tip p {
  margin: 0;
  font-size: 13px;
  line-height: 1.45;
}
.tip b {
  color: #fff1c2;
}
.num {
  flex: none;
  display: grid;
  place-items: center;
  width: 26px;
  height: 26px;
  border-radius: 50%;
  font-size: 13px;
  font-weight: 800;
  color: #0a1626;
  background: #9fdcff;
}
.keys {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px 20px;
  font-size: 13px;
  opacity: 0.8;
}
.keys span {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.chip {
  font-style: normal;
  padding: 2px 8px;
  border-radius: 6px;
  border: 1px solid rgba(200, 240, 255, 0.35);
  border-bottom-width: 2px;
  background: rgba(255, 255, 255, 0.08);
  font-size: 12px;
}
.error {
  max-width: 420px;
  color: #fecaca;
}

@media (max-width: 640px) {
  .tips {
    grid-template-columns: 1fr;
  }
}
/* 手機橫放：高度不夠，縮小並省略說明卡片 */
@media (max-height: 520px) {
  .emblem {
    width: 64px;
    height: 64px;
    border-radius: 16px;
  }
  .logo {
    margin-top: 8px;
    font-size: 40px;
  }
  .tag {
    margin: 6px 0 12px;
  }
  .start {
    padding: 11px 32px;
    font-size: 17px;
  }
  .tips {
    display: none;
  }
  .guide {
    margin-top: 10px;
  }
}

@keyframes fade-in {
  from {
    opacity: 0;
  }
}
@keyframes bob {
  50% {
    transform: translateY(-8px) rotate(-3deg);
  }
}
@keyframes pulse {
  50% {
    box-shadow:
      0 6px 0 #0a1626,
      0 12px 40px rgba(255, 122, 47, 0.6);
  }
}
@media (prefers-reduced-motion: reduce) {
  .menu,
  .emblem,
  .start {
    animation: none;
  }
}
</style>
