<script setup lang="ts">
import UiIcon from './UiIcon.vue'

/** 「怎麼玩」：三條規則與操作方式（電腦、手機各一套）。 */
defineProps<{ isTouch: boolean }>()
</script>

<template>
  <div class="howto">
    <ol class="rules">
      <li>
        <span class="ico"><UiIcon name="fish" :size="18" /></span>
        <p><b>比你小的魚</b>，碰到就吃掉。吃越多長越大。</p>
      </li>
      <li>
        <span class="ico warn"><UiIcon name="heart" :size="18" fill /></span>
        <p><b>紅圈大魚</b>捕獵時會靠近再加速追咬。休息時不會追你或吞掉你，但撞到牠仍會扣血。</p>
      </li>
      <li>
        <span class="ico dots"><i class="r" /><i class="y" /><i class="p" /></span>
        <p>
          魚身上有光圈要小心：<b class="red">紅</b> 吃得下你、<b class="yel">黃</b> 會吃魚、<b
            class="pur"
            >紫</b
          >
          有毒。
        </p>
      </li>
    </ol>

    <h3>操作</h3>
    <dl v-if="isTouch" class="keys">
      <dt>按住畫面拖曳</dt>
      <dd>游動（拖出圓圈外也會衝刺）</dd>
      <dt>拖出方向圈</dt>
      <dd>衝刺，會消耗體力</dd>
      <dt>右下小圓鈕</dt>
      <dd>形態技能（有技能的形態才有）</dd>
      <dt><UiIcon name="map" :size="15" /></dt>
      <dd>地圖</dd>
    </dl>
    <dl v-else class="keys">
      <dt>移動滑鼠</dt>
      <dd>魚會游向游標</dd>
      <dt><kbd>左鍵</kbd> / <kbd>Space</kbd></dt>
      <dd>衝刺</dd>
      <dt><kbd>E</kbd> / <kbd>右鍵</kbd></dt>
      <dd>形態技能</dd>
      <dt><kbd>M</kbd></dt>
      <dd>地圖</dd>
      <dt><kbd>Esc</kbd></dt>
      <dd>暫停／關閉視窗</dd>
    </dl>
  </div>
</template>

<style scoped>
.rules {
  margin: 0;
  padding: 0;
  list-style: none;
  display: grid;
  gap: 10px;
}
.rules li {
  display: flex;
  align-items: center;
  gap: 12px;
}
.rules p {
  margin: 0;
  font-size: 14.5px;
  line-height: 1.5;
  color: var(--ink-2);
}
.rules b {
  color: var(--ink);
}
.ico {
  flex: none;
  display: grid;
  place-items: center;
  width: 38px;
  height: 38px;
  border-radius: 50%;
  background: rgba(94, 230, 216, 0.14);
  color: var(--aqua);
}
.ico.warn {
  background: rgba(255, 107, 125, 0.14);
  color: #ff7a8a;
}
.ico.dots {
  display: flex;
  gap: 3px;
  justify-content: center;
  background: rgba(255, 255, 255, 0.08);
}
.dots i {
  width: 7px;
  height: 7px;
  border-radius: 50%;
}
.dots .r {
  background: #ff3b3b;
}
.dots .y {
  background: #ffc21a;
}
.dots .p {
  background: #b04dff;
}
b.red {
  color: #ff6b6b;
}
b.yel {
  color: #ffc21a;
}
b.pur {
  color: var(--poison);
}
h3 {
  margin: 20px 0 8px;
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.1em;
  color: var(--ink-3);
}
.keys {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 8px 16px;
  margin: 0;
  font-size: 14px;
}
.keys dt {
  display: flex;
  align-items: center;
  gap: 4px;
  color: var(--ink);
  font-weight: 700;
}
.keys dd {
  margin: 0;
  color: var(--ink-2);
}
kbd {
  padding: 1px 7px;
  border: 1px solid var(--line-2);
  border-radius: 5px;
  font: inherit;
  font-size: 12.5px;
}
</style>
