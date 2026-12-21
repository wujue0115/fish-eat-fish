<script setup lang="ts">
import { lengthDisplay } from '@/game/sim/growth'
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue'
import { surveyRoutes } from '@/game/sim/ancientSurvey'
import { routes, type Route } from '@/game/sim/expedition'
import type { Game } from '@/game/Game'
import { ZONES } from '@/game/sim/terrain'
import { SPECIES } from '@/game/sim/species'
import { BIOME_INTRO } from '@/game/biomeInfo'
import { BIOME_NAMES, type Biome } from '@/game/sim/terrain'
import { useGameStore } from '@/stores/game'
import { partStyle, type HudPart } from '@/game/hudLayout'
import UiIcon from './UiIcon.vue'

const props = defineProps<{ game: Game; isTouch: boolean }>()
const store = useGameStore()
const part = (id: HudPart) => partStyle(store.settings.layout, id)
const sonar = useTemplateRef<HTMLCanvasElement>('sonar')
const menuRoutes = computed<Partial<Record<Route, string>>>(() =>
  store.hud.surveyJournal ? surveyRoutes : routes,
)
const guideOpen = ref(false)
function chooseRoute(route: Route) {
  props.game.trackRoute(route)
  guideOpen.value = false
}
const isDev = import.meta.env.DEV

// 深度計用開根號的刻度：淺海分得細，最深的海溝也放得下
const MAX_DEPTH = 8000
const scale = (d: number) => Math.min(100, Math.sqrt(Math.max(0, d) / MAX_DEPTH) * 100)
const depthPct = computed(() => scale(store.hud.depth))
const ticks = ZONES.slice(1).map((z) => scale(z.top))
const length = computed(() => lengthDisplay(store.hud.size))
/** 天氣圖示：晴天看日夜，下的是雪就用雪花。 */
const weatherIcon = computed(() => {
  const w = store.hud.weather
  if (w === 'clear') return store.hud.night ? 'moon' : 'sun'
  if (w === 'rain' && store.hud.weatherName.includes('雪')) return 'snow'
  return w === 'cloudy' ? 'cloud' : w
})
const zoneName = computed(() =>
  store.hud.wreck
    ? '沉船'
    : store.hud.cave
      ? '洞窟'
      : (ZONES[store.hud.zone]?.name ?? ZONES[0]!.name),
)

onMounted(() => props.game.setSonarCanvas(sonar.value))
onBeforeUnmount(() => props.game.setSonarCanvas(null))

// 操作說明只在開局時顯示幾秒
const showHint = ref(true)
const hintTimer = window.setTimeout(() => (showHint.value = false), 9000)
onBeforeUnmount(() => clearTimeout(hintTimer))

// 吃到新物種時在畫面上方提示幾秒
const toast = ref<{ name: string; id: number } | null>(null)
let toastTimer = 0
watch(
  () => store.discovery,
  (d) => {
    if (!d) return
    toast.value = { name: SPECIES[d.species]?.name ?? '', id: d.id }
    clearTimeout(toastTimer)
    toastTimer = window.setTimeout(() => (toast.value = null), 2200)
  },
)
onBeforeUnmount(() => clearTimeout(toastTimer))

// 受傷、中毒、麻痺等提示
const notice = ref<{ text: string; id: number; hurt: boolean } | null>(null)
let noticeTimer = 0
watch(
  () => store.notice,
  (n) => {
    if (!n) return
    notice.value = n
    clearTimeout(noticeTimer)
    noticeTimer = window.setTimeout(() => (notice.value = null), 1800)
  },
)
onBeforeUnmount(() => clearTimeout(noticeTimer))

// 探索提示：停久一點，讓玩家看得完
const tip = ref<{ text: string; id: number } | null>(null)
let tipTimer = 0
watch(
  () => store.tip,
  (t) => {
    if (!t) return
    tip.value = t
    clearTimeout(tipTimer)
    tipTimer = window.setTimeout(() => (tip.value = null), 5000)
  },
)
onBeforeUnmount(() => clearTimeout(tipTimer))

// 游進生態域時的名牌；第一次到的多一行獎勵
const banner = ref<{ biome: Biome; first: boolean; id: number } | null>(null)
let bannerTimer = 0
watch(
  () => store.biomeBanner,
  (b) => {
    if (!b) return
    banner.value = b
    clearTimeout(bannerTimer)
    bannerTimer = window.setTimeout(() => (banner.value = null), b.first ? 4500 : 2600)
  },
)
onBeforeUnmount(() => clearTimeout(bannerTimer))

// 成就（某個生態域的圖鑑集滿）
const achievement = ref<{ text: string; id: number } | null>(null)
let achievementTimer = 0
watch(
  () => store.achievement,
  (a) => {
    if (!a) return
    achievement.value = a
    clearTimeout(achievementTimer)
    achievementTimer = window.setTimeout(() => (achievement.value = null), 4500)
  },
)
onBeforeUnmount(() => clearTimeout(achievementTimer))

// 讀到遠古記憶：畫面下方的卷軸停久一點，讓玩家看得完
const memory = ref<typeof store.memory>(null)
let memoryTimer = 0
watch(
  () => store.memory,
  (m) => {
    if (!m) return
    memory.value = m
    clearTimeout(memoryTimer)
    memoryTimer = window.setTimeout(() => (memory.value = null), 10000)
  },
)
onBeforeUnmount(() => clearTimeout(memoryTimer))
</script>

<template>
  <div class="hud" :class="{ touch: isTouch }">
    <div class="vignette" :class="{ on: store.hud.threat, low: store.hud.hp < 0.3 }" />
    <!-- 中毒：畫面邊緣泛紫，隨著毒性退去慢慢淡掉 -->
    <div
      class="poison-veil"
      :style="{ opacity: Math.min(1, store.hud.poisonLeft * 1.15) }"
      aria-hidden="true"
    />
    <!-- 只有真的受傷才閃紅光；撿道具、撞開寶箱等提示不閃 -->
    <div v-if="notice?.hurt" :key="'flash' + notice.id" class="hurt-flash" />
    <!-- 畫面外的掠食者：邊緣的紅色箭頭指向牠來的方向 -->
    <div
      v-if="store.hud.threatArrow"
      class="threat-arrow"
      :style="{
        left: store.hud.threatArrow.x * 100 + '%',
        top: store.hud.threatArrow.y * 100 + '%',
        transform: `translate(-50%, -50%) rotate(${store.hud.threatArrow.angle}rad)`,
      }"
    >
      <svg viewBox="0 0 24 24" width="34" height="34" aria-hidden="true">
        <path d="M5 4 21 12 5 20 9 12z" />
      </svg>
    </div>

    <Transition name="gain">
      <span v-if="store.hud.recentGain >= 0.01" class="gain num"
        >+{{ store.hud.recentGain.toFixed(2) }} cm</span
      >
    </Transition>
    <!-- 狀態資訊保持緊湊，避免遮住遊戲視野。 -->
    <section class="status" data-part="status" :style="part('status')">
      <div class="top">
        <span class="size"
          ><b class="num">{{ length.value }}</b
          ><small>{{ length.unit }}</small></span
        >
        <span class="score num" title="分數">{{ store.hud.score.toLocaleString() }}</span>
      </div>
      <div class="stat" title="血量">
        <div class="bar hp" :class="{ low: store.hud.hp < 0.3 }">
          <i :style="{ width: store.hud.hp * 100 + '%' }" />
        </div>
        <span class="value num hp-text"
          >{{ Math.ceil(store.hud.hp * store.hud.hpMax)
          }}<small>/{{ store.hud.hpMax }}</small></span
        >
      </div>
      <div class="stat" title="體力（衝刺）">
        <div class="bar stamina" :class="{ low: store.hud.stamina < 0.25, tired: store.hud.tired }">
          <i :style="{ width: store.hud.stamina * 100 + '%' }" />
        </div>
        <span class="value num stamina-text"
          >{{ Math.floor(store.hud.stamina * store.hud.staminaMax)
          }}<small>/{{ store.hud.staminaMax }}</small></span
        >
      </div>
      <div class="stat" title="成長：吃東西會長大，填滿就長 1 公分">
        <div class="bar growth">
          <!-- 換到下一公分時換一個元素，長條從頭開始，不會倒著縮回去 -->
          <i :key="length.cm" :style="{ width: length.percent + '%' }" />
        </div>
        <span class="value num growth-text"
          ><small>+1cm </small>{{ length.percent.toFixed(1) }}%</span
        >
      </div>
      <div v-if="store.hud.oxygen < 0.995" class="stat" title="氧氣（洞窟深處會用掉）">
        <div class="bar oxygen" :class="{ low: store.hud.oxygen < 0.25 }">
          <i :style="{ width: store.hud.oxygen * 100 + '%' }" />
        </div>
        <span class="value num oxygen-text">O₂ {{ Math.ceil(store.hud.oxygen * 100) }}%</span>
      </div>
      <div v-if="store.hud.growthRate < 0.995" class="growth-rate">
        當地成長 {{ Math.round(store.hud.growthRate * 100) }}% · 換獵場更快
      </div>
      <div class="meta">
        <span class="num">{{ Math.round(store.hud.depth) }} m</span>
        <span class="num" v-if="store.hud.localDepth !== undefined"
          >· 海內 {{ Math.round(store.hud.localDepth) }} m</span
        >
        <span v-if="store.hud.biome">· {{ store.hud.biome }}</span>
        <span class="num" title="水溫">· {{ store.hud.temp }}°C</span>
        <span :title="store.hud.weatherName"
          >· <UiIcon :name="weatherIcon" :size="11" /> {{ store.hud.weatherName }}</span
        >
        <span v-if="isDev" class="num fps">{{ store.hud.fps }}fps</span>
      </div>
      <div
        v-if="
          store.hud.shield ||
          store.hud.mastery ||
          store.hud.poison ||
          store.hud.stun ||
          store.hud.guard ||
          store.hud.haste ||
          store.hud.vigor ||
          store.hud.shelter ||
          store.hud.glow
        "
        class="effects"
      >
        <span v-if="store.hud.shield" class="fx shield"
          ><UiIcon name="shield" :size="11" />保護</span
        >
        <span v-if="store.hud.mastery" class="fx mastery" title="這個生態域的圖鑑已經集滿"
          ><UiIcon name="trophy" :size="11" />專精</span
        >
        <span v-if="store.hud.guard" class="fx guard"
          ><UiIcon name="shield" :size="11" />貝殼
          <span class="num">{{ store.hud.guard }}</span></span
        >
        <span v-if="store.hud.vigor" class="fx vigor"
          ><UiIcon name="heart" :size="11" />體力
          <span class="num">{{ store.hud.vigor }}</span></span
        >
        <span v-if="store.hud.haste" class="fx haste"
          ><UiIcon name="bolt" :size="11" />加速
          <span class="num">{{ store.hud.haste }}</span></span
        >
        <span v-if="store.hud.shelter" class="fx glow">{{ store.hud.shelter }}</span>
        <span v-if="store.hud.glow" class="fx glow"
          ><UiIcon name="sparkle" :size="11" />發光
          <span class="num">{{ store.hud.glow }}</span></span
        >
        <span v-if="store.hud.poison" class="fx poison"
          >中毒 <span class="num">{{ store.hud.poisonTime }}</span></span
        >
        <span v-if="store.hud.stun" class="fx stun">麻痺</span>
      </div>
      <div
        v-if="store.hud.skill && !isTouch"
        class="skill-chip"
        :class="{ ready: store.hud.skillCd === 0 }"
        title="技能（E 或滑鼠右鍵）"
      >
        <kbd>E</kbd>{{ store.hud.skill }}
        <span class="cd"><i :style="{ width: (1 - store.hud.skillCd) * 100 + '%' }" /></span>
      </div>
    </section>

    <!-- 右上：雷達，旁邊是地圖、設定按鈕（兩個可以分開拖） -->
    <div class="radar-tools">
      <canvas ref="sonar" class="sonar" data-part="radar" :style="part('radar')" />
      <div data-part="buttons" :style="part('buttons')"><slot /></div>
    </div>

    <!-- 左側：深度計 -->
    <div class="gauge" aria-hidden="true" data-part="gauge" :style="part('gauge')">
      <div class="rail">
        <i v-for="t in ticks" :key="t" class="tick" :style="{ top: t + '%' }" />
        <div class="marker" :style="{ top: depthPct + '%' }">
          <span>{{ zoneName }}</span>
        </div>
      </div>
    </div>

    <!-- 上方中間：提示 -->
    <div class="center-stack" data-part="notices" :style="part('notices')">
      <div
        v-if="store.hud.size >= 2 && !store.editingLayout"
        class="guide"
        @pointerdown.stop
        @touchstart.stop
      >
        <button
          :aria-expanded="guideOpen"
          aria-label="探索手冊"
          @click.stop="guideOpen = !guideOpen"
        >
          <UiIcon name="compass" :size="18" /><b>{{
            store.hud.route === 'off' ? '探索' : menuRoutes[store.hud.route ?? 'auto']
          }}</b>
          {{ store.hud.guide }}
          <UiIcon name="chevron" :size="18" class="chev" :class="{ up: guideOpen }" />
        </button>
        <div v-if="guideOpen" class="routes">
          <div>
            <button
              v-for="(label, id) in menuRoutes"
              :key="id"
              :aria-pressed="store.hud.route === id"
              @click.stop="chooseRoute(id)"
            >
              {{ label }}
            </button>
          </div>
          <template v-if="store.hud.surveyJournal">
            <strong>{{ store.hud.surveyJournal }}</strong>
            <small
              >選「挑戰」開始當區任務，每區每局獎勵 4 顆珍珠與 1
              公分體長。離區或切換導航會中斷挑戰，已完成的紀錄會保留。</small
            >
            <small
              >寒武紀沿海床往同一方向游 40 m。泥盆紀跟隨遷徙的泰坦魚群 4
              秒。侏羅紀與通過的利茲魚伴游 6 秒。白堊紀依海內深度潛至 500 m 再返回 80 m
              以淺。</small
            >
            <small
              >從海底水道向左游到白堊紀峽谷，向右經過泥盆紀岩棚可到侏羅紀礁海。自由探索，每區首次到訪獲
              1 顆珍珠。返回時潛入海床洞口，游回中央斷層再上浮。</small
            >
            <small
              >跟著金色標記，靠近同一隻生物並停止衝刺 3 秒。每種每局可獲 2 顆珍珠，每區觀察滿 3
              種加贈 4 顆，滿 5 種加贈 2 顆，集齊 7 種再加贈 4 顆。目擊遷徙或單局觀察完 12
              種可獲永久徽章。選「返程」可導航回水道。</small
            >
          </template>
          <template v-else>
            <strong>本局探索</strong><small>{{ store.hud.journal }}</small>
            <small
              >追蹤三處相隔 25 m 的線索，留在棲地等候傳說。伴游可獲珍珠。選「巨獸」後，體長 3 m
              起可衝刺撞擊大型掠食者尾部三次。</small
            >
            <small>{{ store.hud.fossilJournal }}</small>
            <small
              >4 m 起收集化石，6 m 可定位遠古斷層。達到 7 m 並集滿 5 種，沿斷層下潛至 4,100 m
              後，繼續下潛，向左或右穿過岩洞，再上浮進入失落之海。</small
            >
          </template>
        </div>
      </div>
      <!-- 調整介面時，沒有提示也要有東西可以拖 -->
      <div v-if="store.editingLayout" class="pill tip">
        <UiIcon name="compass" :size="16" />提示訊息會出現在這裡
      </div>
      <div
        v-if="banner"
        :key="'b' + banner.id"
        class="biome-banner"
        :class="{ first: banner.first }"
      >
        <small v-if="banner.first">首次抵達・+100 分</small>
        <strong>{{ BIOME_NAMES[banner.biome] }}</strong>
        <span v-if="banner.first">{{ BIOME_INTRO[banner.biome] }}</span>
        <small v-if="store.masteredBiomes.includes(banner.biome)" class="mastered"
          >專精・游速、長大 +10%</small
        >
      </div>
      <div v-if="achievement" :key="'a' + achievement.id" class="pill discover">
        <UiIcon name="trophy" :size="16" />{{ achievement.text }}
      </div>
      <div v-if="store.hud.threat" class="pill danger">
        <UiIcon name="warn" :size="16" />{{
          store.hud.chased ? '掠食者正在追你' : '有大魚在盯著你'
        }}
      </div>
      <div v-if="notice" :key="notice.id" class="pill">{{ notice.text }}</div>
      <div v-if="tip" :key="'tip' + tip.id" class="pill tip">
        <UiIcon name="compass" :size="16" />{{ tip.text }}
      </div>
      <div v-if="toast" :key="'t' + toast.id" class="pill discover">
        <UiIcon name="sparkle" :size="16" fill />
        <span><small>新物種收錄</small>{{ toast.name }}</span>
      </div>
    </div>

    <div v-if="memory" :key="'m' + memory.id" class="memory glass">
      <small
        ><UiIcon name="scroll" :size="13" />遠古記憶・{{ memory.title }}
        <span class="num">{{ memory.no }}/{{ memory.total }}</span></small
      >
      <p>{{ memory.text }}</p>
    </div>

    <div v-if="!isTouch && showHint && !memory" class="hint glass">
      <span>魚會朝滑鼠游過去</span>
      <span><kbd>左鍵</kbd> 或 <kbd>Space</kbd> 衝刺</span>
      <span v-if="store.hud.skill"><kbd>E</kbd> 或 <kbd>右鍵</kbd> {{ store.hud.skill }}</span>
      <span><kbd>M</kbd> 地圖</span>
    </div>
  </div>
</template>

<style scoped>
.hud {
  position: absolute;
  inset: 0;
  pointer-events: none;
  color: var(--md-on-surface);
}

/* 被追時畫面邊緣泛紅；血量低時更明顯 */
.vignette {
  position: absolute;
  inset: 0;
  opacity: 0;
  transition: opacity 0.4s;
  background: radial-gradient(ellipse at center, transparent 55%, rgba(255, 40, 60, 0.38));
}
.poison-veil {
  position: absolute;
  inset: 0;
  pointer-events: none;
  opacity: 0;
  transition: opacity 0.35s linear;
  background: radial-gradient(
    ellipse at center,
    transparent 50%,
    rgba(150, 60, 230, 0.22) 72%,
    rgba(120, 30, 210, 0.55)
  );
}
.vignette.on {
  opacity: 1;
  animation: throb 1.1s ease-in-out infinite;
}
.vignette.low {
  opacity: 0.8;
}
@keyframes throb {
  50% {
    opacity: 0.55;
  }
}
.threat-arrow {
  position: absolute;
  pointer-events: none;
  filter: drop-shadow(0 0 6px rgba(255, 40, 60, 0.9));
  animation: arrow-pulse 0.8s ease-in-out infinite;
}
.threat-arrow path {
  fill: #ff4a5e;
  stroke: #fff;
  stroke-width: 1.5;
  stroke-linejoin: round;
}
@keyframes arrow-pulse {
  50% {
    opacity: 0.55;
  }
}
.hurt-flash {
  position: absolute;
  inset: 0;
  background: radial-gradient(ellipse at center, transparent 40%, rgba(255, 60, 60, 0.35));
  animation: flash 0.5s ease-out forwards;
}
@keyframes flash {
  to {
    opacity: 0;
  }
}

/* 狀態卡 */
.status {
  position: absolute;
  top: calc(12px + var(--safe-t));
  left: calc(14px + var(--safe-l));
  width: 182px;
  display: flex;
  flex-direction: column;
  gap: var(--md-space-2);
  padding: var(--md-space-3);
  border-radius: var(--md-shape-md);
  background: var(--md-glass);
  box-shadow: var(--md-elevation-2);
  backdrop-filter: var(--md-blur);
  -webkit-backdrop-filter: var(--md-blur);
}
.top {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  line-height: 1;
}
.size b {
  font: var(--md-type-headline-s-em);
}
.size small {
  margin-left: 2px;
  font: var(--md-type-label-m);
  color: var(--md-on-surface-variant);
}
.score {
  font: var(--md-type-title-s);
  color: var(--md-primary);
}
.stat {
  display: flex;
  align-items: center;
  gap: 8px;
}
.stat .bar {
  flex: 1;
}
/* 數值：固定寬度、靠右，數字跳動時長條不會跟著伸縮 */
.value {
  min-width: 52px;
  text-align: right;
  font: var(--md-type-label-m);
  line-height: 1;
  font-variant-numeric: tabular-nums;
}
.value small {
  font: var(--md-type-label-s);
  line-height: 1;
  color: var(--md-on-surface-variant);
}
.hp-text {
  color: var(--game-health);
}
.stamina-text {
  color: var(--aqua);
}
.bar {
  height: 6px;
  border-radius: var(--md-shape-full);
  background: rgb(var(--md-on-surface-rgb) / 0.12);
  overflow: hidden;
}
.bar i {
  display: block;
  height: 100%;
  border-radius: inherit;
  transition: width 0.2s ease;
}
.hp i {
  background: var(--game-health);
}
.hp.low i {
  animation: blink 0.6s infinite alternate;
}
@keyframes blink {
  to {
    opacity: 0.4;
  }
}
.stamina {
  height: 4px;
}
.stamina i {
  background: var(--game-stamina);
}
.stamina.low i {
  background: var(--game-warn);
}
/* 累了：回復到能衝刺之前是灰的 */
.stamina.tired i {
  background: rgb(var(--md-on-surface-rgb) / 0.35);
}
.growth-rate {
  color: var(--game-growth);
  font: var(--md-type-label-s);
}
.gain {
  position: absolute;
  top: 40%;
  left: 50%;
  transform: translateX(-50%);
  font-size: var(--md-body-l);
  font-weight: 800;
  color: var(--md-on-primary-container);
  text-shadow: 0 1px 4px rgb(var(--md-scrim-rgb) / 0.8);
  pointer-events: none;
}
.gain-enter-active,
.gain-leave-active {
  transition:
    opacity 0.18s,
    translate 0.18s;
}
.gain-enter-from,
.gain-leave-to {
  opacity: 0;
  translate: 0 6px;
}
.growth {
  height: 4px;
}
.growth i {
  background: var(--game-growth);
}
.growth-text {
  color: var(--game-growth);
}
.oxygen {
  height: 4px;
}
.oxygen i {
  background: var(--game-oxygen);
}
.oxygen.low i {
  background: var(--md-error);
  animation: blink 0.5s infinite alternate;
}
.oxygen-text {
  color: var(--game-oxygen);
}
.meta {
  display: flex;
  align-items: center;
  gap: var(--md-space-1);
  font: var(--md-type-body-s);
  color: var(--md-on-surface-variant);
  white-space: nowrap;
}
.meta span {
  display: inline-flex;
  align-items: center;
  gap: 3px;
}
.fps {
  margin-left: auto;
  color: var(--ink-3);
}
.effects {
  display: flex;
  flex-wrap: wrap;
  gap: var(--md-space-1) var(--md-space-2);
  font: var(--md-type-label-m);
}
.fx {
  white-space: nowrap;
  display: inline-flex;
  align-items: center;
  gap: 3px;
}
.fx.shield {
  color: var(--aqua);
}
.fx.mastery {
  color: var(--gold);
}
.fx.guard {
  color: #ffd9a8;
}
.fx.haste {
  color: #bff4ff;
}
.fx.vigor {
  color: #d8ff6a;
}
.fx.glow {
  color: #5effd0;
}
.fx.poison {
  color: var(--poison);
}
.fx.stun {
  color: var(--gold);
}

/* 雷達 */
.sonar {
  position: absolute;
  top: calc(14px + var(--safe-t));
  right: calc(14px + var(--safe-r));
  width: 164px;
  height: 164px;
  border-radius: 50%;
}

/* 深度計：一條細細的漸層軌道，刻度是各水層的分界，只標出現在的水層 */
.gauge {
  position: absolute;
  left: calc(22px + var(--safe-l));
  top: 50%;
  height: 34vh;
  transform: translateY(-20%);
}
.rail {
  position: relative;
  width: 4px;
  height: 100%;
  border-radius: var(--md-shape-xs);
  background: linear-gradient(#7fe3ff, #2c7fc0 30%, #19306e 60%, #07081c);
  box-shadow: 0 0 0 1px rgb(var(--md-scrim-rgb) / 0.2);
}
.tick {
  position: absolute;
  left: -3px;
  width: 10px;
  height: 1px;
  background: rgb(var(--md-on-surface-rgb) / 0.45);
}
.marker {
  position: absolute;
  left: -4px;
  width: 12px;
  height: 12px;
  margin-top: -6px;
  border-radius: 50%;
  background: var(--ink);
  box-shadow: 0 0 0 3px rgb(var(--md-on-surface-rgb) / 0.2);
  transition: top 0.3s ease;
}
.marker span {
  position: absolute;
  left: 18px;
  top: 50%;
  transform: translateY(-50%);
  font-size: var(--md-body-s);
  font-weight: 600;
  color: var(--ink-2);
  white-space: nowrap;
  text-shadow: 0 1px 4px rgb(var(--md-scrim-rgb) / 0.5);
}

/* 上方中間的提示 */
.guide {
  pointer-events: auto;
  text-align: center;
  position: relative;
  z-index: 3;
}
.guide button,
.routes {
  background: var(--md-glass-high);
  color: var(--md-on-surface);
  border: 0;
  border-radius: var(--md-shape-sm);
  box-shadow: var(--md-elevation-2);
  font: var(--md-type-label-l);
  cursor: pointer;
  padding: 6px var(--md-space-3);
}
.guide > button {
  display: inline-flex;
  align-items: center;
  gap: var(--md-space-2);
  min-height: 32px;
}
.guide .chev {
  transition: rotate var(--md-dur-short) var(--md-ease-standard);
}
.guide .chev.up {
  rotate: 180deg;
}
.guide b,
.routes button[aria-pressed='true'] {
  color: var(--md-tertiary);
}
.routes {
  position: absolute;
  top: calc(100% + 4px);
  left: 50%;
  transform: translateX(-50%);
  width: min(256px, 75vw);
  max-height: 54vh;
  overflow-y: auto;
  padding: var(--md-space-1);
  border-radius: var(--md-shape-lg);
  cursor: auto;
}
.routes small {
  display: block;
  margin: var(--md-space-2);
  font: var(--md-type-body-s);
  color: var(--md-on-surface-variant);
}
.routes button {
  min-width: 28%;
  margin: 2px;
  box-shadow: none;
  background: var(--md-surface-container-highest);
}
.center-stack {
  position: absolute;
  top: calc(18px + var(--safe-t));
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  width: max-content;
  max-width: calc(100vw - 520px);
}
.pill {
  display: inline-flex;
  align-items: center;
  gap: var(--md-space-2);
  min-height: 40px;
  box-sizing: border-box;
  padding: var(--md-space-2) var(--md-space-4);
  border-radius: var(--md-shape-md);
  background: var(--md-glass-high);
  box-shadow: var(--md-elevation-2);
  backdrop-filter: var(--md-blur);
  -webkit-backdrop-filter: var(--md-blur);
  font: var(--md-type-label-l);
  animation: pop-in var(--md-dur-medium) var(--md-ease-spatial-slow);
}
@keyframes pop-in {
  from {
    opacity: 0;
    transform: translateY(-8px) scale(0.96);
  }
}
.pill.danger {
  background: var(--md-error-container);
  color: var(--md-on-error-container);
}
.biome-banner {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  padding: var(--md-space-3) var(--md-space-6);
  border-radius: var(--md-shape-lg);
  background: var(--md-glass-high);
  box-shadow: var(--md-elevation-2);
  backdrop-filter: var(--md-blur);
  -webkit-backdrop-filter: var(--md-blur);
  text-align: center;
  animation: banner-in var(--md-dur-long) var(--md-ease-spatial-slow);
}
.biome-banner strong {
  font: var(--md-type-title-l-em);
  letter-spacing: 0.2em;
  text-indent: 0.2em;
  color: var(--md-on-surface);
}
.biome-banner .mastered {
  margin-top: 2px;
}
.biome-banner small {
  font: var(--md-type-label-s);
  letter-spacing: 0.12em;
  color: var(--md-primary);
}
.biome-banner span {
  font: var(--md-type-body-s);
  color: var(--md-on-surface-variant);
}
.biome-banner.first {
  box-shadow:
    inset 0 0 0 1px rgb(var(--md-primary-rgb) / 0.5),
    var(--md-elevation-2);
}
@keyframes banner-in {
  from {
    opacity: 0;
    transform: translateY(-8px);
  }
}
.pill.tip {
  background: var(--md-tertiary-container);
  color: var(--md-on-tertiary-container);
  white-space: normal;
  text-align: left;
}
.pill.tip :deep(svg) {
  flex: none;
}
.pill.discover {
  background: var(--md-primary-container);
  color: var(--md-on-primary-container);
}
.pill.discover span {
  display: flex;
  flex-direction: column;
  font: var(--md-type-title-m);
  color: var(--md-on-primary-container);
}
.pill.discover small {
  font: var(--md-type-label-s);
  letter-spacing: 0.1em;
  opacity: 0.8;
}

.skill-chip {
  display: flex;
  align-items: center;
  gap: var(--md-space-2);
  font: var(--md-type-label-m);
  color: var(--md-on-surface-variant);
}
.skill-chip.ready {
  color: var(--gold);
}
.skill-chip kbd {
  border-color: currentColor;
  color: inherit;
}
.skill-chip .cd {
  flex: 1;
  height: 4px;
  border-radius: var(--md-shape-full);
  background: rgb(var(--md-on-surface-rgb) / 0.12);
  overflow: hidden;
}
.skill-chip .cd i {
  display: block;
  height: 100%;
  background: currentColor;
}
.memory {
  position: absolute;
  left: 50%;
  bottom: calc(72px + var(--safe-b));
  transform: translateX(-50%);
  width: min(520px, calc(100vw - 32px));
  box-sizing: border-box;
  padding: var(--md-space-4);
  box-shadow:
    inset 0 0 0 1px rgb(var(--md-primary-rgb) / 0.4),
    var(--md-elevation-2);
  animation: rise-in var(--md-dur-long) var(--md-ease-spatial-slow);
}
.memory small {
  display: flex;
  align-items: center;
  gap: var(--md-space-1);
  font: var(--md-type-label-m);
  letter-spacing: 0.1em;
  color: var(--md-primary);
}
.memory p {
  margin: var(--md-space-2) 0 0;
  font: var(--md-type-body-m);
  color: var(--md-on-surface);
}
.hint {
  position: absolute;
  left: 50%;
  bottom: calc(16px + var(--safe-b));
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: var(--md-space-4);
  height: 40px;
  box-sizing: border-box;
  padding: 0 var(--md-space-4);
  border-radius: var(--md-shape-full);
  font: var(--md-type-body-s);
  color: var(--md-on-surface-variant);
  white-space: nowrap;
  animation: rise-in var(--md-dur-medium) var(--md-ease-spatial-slow);
}
.hint span {
  display: inline-flex;
  align-items: center;
  gap: var(--md-space-1);
}

/* 手機：卡片縮小，深度計移到雷達下面，提示排在方向圈的範圍上方 */
@media (max-width: 640px) {
  .status {
    top: calc(10px + var(--safe-t));
    left: calc(10px + var(--safe-l));
    width: 156px;
    padding: 10px;
  }
  .size b {
    font-size: var(--md-title-l);
  }
  .sonar {
    top: calc(10px + var(--safe-t));
    right: calc(10px + var(--safe-r));
    width: 124px;
    height: 124px;
  }
  /* 手機：提示放在上方狀態列和雷達下面，不擋住畫面中間的魚 */
  .center-stack {
    top: calc(148px + var(--safe-t));
    max-width: calc(100vw - 32px);
  }
  .pill {
    padding: 6px 12px;
    font-size: var(--md-body-s);
  }
  .gauge {
    left: auto;
    right: calc(18px + var(--safe-r));
    top: calc(198px + var(--safe-t));
    height: 20vh;
    transform: none;
  }
  .marker span {
    left: auto;
    right: 18px;
  }
}
@media (max-height: 500px) {
  /* 橫放的手機：左下角是搖桿，深度計改放在右邊、地圖和設定按鈕的下面 */
  .gauge {
    left: auto;
    right: calc(28px + var(--safe-r));
    top: calc(172px + var(--safe-t));
    bottom: calc(110px + var(--safe-b));
    height: auto;
    transform: none;
  }
  .marker span {
    left: auto;
    right: 18px;
  }
  .center-stack {
    top: calc(10px + var(--safe-t));
    bottom: auto;
    max-width: calc(100vw - 440px);
  }
}

@media (max-width: 640px), (max-height: 500px) {
  .sonar {
    width: var(--radar-size);
    height: var(--radar-size);
    top: calc(10px + var(--safe-t));
    right: calc(10px + var(--safe-r));
  }
  .status {
    box-sizing: border-box;
    width: 162px;
    padding: 8px;
    gap: 4px;
  }
  .meta {
    flex-wrap: wrap;
  }
  .center-stack {
    top: calc(116px + var(--safe-t));
    left: calc(10px + var(--safe-l));
    transform: none;
    max-width: calc(100vw - 124px - var(--safe-l) - var(--safe-r));
    align-items: flex-start;
  }
  .biome-banner {
    padding: 6px 10px;
  }
  .biome-banner strong {
    font-size: var(--md-body-l);
  }
}
@media (min-width: 560px) and (max-height: 500px) {
  .center-stack {
    left: 50%;
    top: calc(8px + var(--safe-t));
    transform: translateX(-50%);
    max-width: calc(100vw - 380px - var(--safe-l) - var(--safe-r));
  }
}

/* 訊息留在狀態與雷達之間，直向時排到狀態下方。 */
.hud {
  display: grid;
  box-sizing: border-box;
  padding: calc(10px + var(--safe-t)) calc(10px + var(--safe-r)) calc(10px + var(--safe-b))
    calc(10px + var(--safe-l));
  grid-template-columns: 214px minmax(0, 1fr) 280px;
  grid-template-rows: auto minmax(0, 1fr);
  gap: 8px;
  align-items: start;
}
.status,
.center-stack,
.sonar {
  position: static;
  transform: none;
  grid-row: 1;
  margin: 0;
}
.status {
  grid-column: 1;
}
.sonar {
  grid-column: 3;
  justify-self: end;
}
.center-stack {
  grid-column: 2;
  justify-self: center;
  max-width: 100%;
  overflow-wrap: anywhere;
}
.center-stack > * {
  box-sizing: border-box;
  max-width: 100%;
}
@media (max-width: 820px), (max-height: 500px) {
  .hud {
    grid-template-columns: 162px minmax(0, 1fr) 96px;
  }
  .status {
    width: 162px;
    box-sizing: border-box;
    padding: 8px;
    gap: 4px;
  }
  .sonar {
    width: var(--radar-size);
    height: var(--radar-size);
  }
  .hint {
    display: none;
  }
  .center-stack {
    align-items: center;
  }
}
@media (max-width: 559px) {
  .routes {
    left: 0;
    transform: none;
  }
  .hud {
    grid-template-columns: minmax(0, 1fr) var(--radar-size);
  }
  .sonar {
    grid-column: 2;
  }
  .center-stack {
    grid-column: 1;
    grid-row: 2;
    justify-self: start;
    align-items: start;
  }
}

.radar-tools {
  grid-column: 3;
  grid-row: 1;
  justify-self: end;
  display: flex;
  flex-direction: row-reverse;
  gap: 12px;
  align-items: flex-start;
  z-index: 2;
}
@media (max-width: 820px), (max-height: 500px) {
  .radar-tools {
    flex-direction: column;
    align-items: center;
    gap: 10px;
  }
}
@media (max-width: 559px) {
  .radar-tools {
    grid-column: 2;
    grid-row: 1/3;
    align-self: start;
  }
}
</style>
