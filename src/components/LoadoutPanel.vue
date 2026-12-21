<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, shallowRef } from 'vue'
import { FORMS, formSpecies, SKILL_INFO, type FormId } from '@/game/sim/forms'
import { ORIGINS, type OriginId } from '@/game/sim/origins'
import { BIOME_NAMES } from '@/game/sim/terrain'
import { FORM_UNLOCK } from '@/game/meta'
import { cachedPortraits, onPortraits, requestPortraits } from '@/game/render/portraits'
import { useGameStore } from '@/stores/game'
import UiIcon from './UiIcon.vue'

/** 出發前的準備：選這一局的形態與出生地。compact：死亡畫面裡用的精簡版。 */
defineProps<{ compact?: boolean }>()
const store = useGameStore()

const forms = computed(() =>
  FORMS.map((f) => {
    const [now, goal] = FORM_UNLOCK[f.id].goal(store.unlockCtx)
    return {
      ...f,
      index: formSpecies(f.id),
      open: store.unlockedForms.includes(f.id),
      now: Math.min(now, goal),
      goal,
    }
  }),
)
const origins = computed(() =>
  ORIGINS.map((o) => ({ ...o, open: store.unlockedOrigins.includes(o.id) })),
)
const current = computed(() => forms.value.find((f) => f.id === store.loadout.form)!)

function pickForm(id: FormId, open: boolean): void {
  if (open) store.setLoadout({ form: id })
}
function pickOrigin(id: OriginId, open: boolean): void {
  if (open) store.setLoadout({ origin: id })
}

const portraits = shallowRef<ReadonlyMap<number, string>>(new Map(cachedPortraits()))
let stop: (() => void) | null = null
onMounted(() => {
  stop = onPortraits((urls) => (portraits.value = new Map(urls)))
  try {
    requestPortraits(forms.value.map((f) => f.index))
  } catch {
    // 無法建立額外的 WebGL context 時就不顯示肖像
  }
})
onBeforeUnmount(() => stop?.())
</script>

<template>
  <section class="loadout-panel" :class="{ compact }">
    <div class="group">
      <h3><UiIcon name="fish" :size="15" />形態</h3>
      <div class="forms" role="radiogroup" aria-label="形態">
        <button
          v-for="f in forms"
          :key="f.id"
          type="button"
          role="radio"
          :aria-checked="store.loadout.form === f.id"
          class="form"
          :disabled="!f.open"
          :class="{ on: store.loadout.form === f.id, locked: !f.open }"
          :title="f.open ? f.tagline : `未解鎖：${FORM_UNLOCK[f.id].text}`"
          @click="pickForm(f.id, f.open)"
        >
          <span class="pic">
            <img
              v-if="portraits.get(f.index)"
              :src="portraits.get(f.index)"
              alt=""
              :class="{ shadow: !f.open }"
            />
            <UiIcon v-if="!f.open" name="lock" :size="14" class="lock" />
          </span>
          <span class="name">{{ f.open ? f.name : f.now + ' / ' + f.goal }}</span>
          <span v-if="!f.open" class="bar"
            ><i :style="{ width: (f.now / f.goal) * 100 + '%' }"
          /></span>
        </button>
      </div>
      <p class="about">
        <template v-if="current">
          <b>{{ current.name }}</b> · {{ current.tagline }}
          <span v-if="current.skill" class="skill"
            ><UiIcon name="bolt" :size="12" />{{ SKILL_INFO[current.skill].name }}：{{
              SKILL_INFO[current.skill].desc
            }}</span
          >
          <span v-for="p in current.perks" :key="p" class="perk">{{ p }}</span>
        </template>
      </p>
      <p v-if="!compact" class="hint">
        鎖著的形態：{{
          forms
            .filter((f) => !f.open)
            .map((f) => FORM_UNLOCK[f.id].text)
            .slice(0, 3)
            .join('、') || '全部解鎖了！'
        }}
      </p>
    </div>
    <div class="group">
      <h3><UiIcon name="compass" :size="15" />出生地</h3>
      <div class="origins" role="radiogroup" aria-label="出生地">
        <button
          v-for="o in origins"
          :key="o.id"
          type="button"
          role="radio"
          :aria-checked="store.loadout.origin === o.id"
          class="origin"
          :disabled="!o.open"
          :class="{ on: store.loadout.origin === o.id, locked: !o.open }"
          :title="o.open ? o.desc : `去過${BIOME_NAMES[o.biome]}才能從這裡出生`"
          @click="pickOrigin(o.id, o.open)"
        >
          <UiIcon v-if="!o.open" name="lock" :size="12" />{{ o.name }}
        </button>
      </div>
      <p class="about">{{ origins.find((o) => o.id === store.loadout.origin)?.desc }}</p>
      <p v-if="!compact" class="hint">探索新海域，即可解鎖更多出生地。</p>
    </div>
  </section>
</template>

<style scoped>
.loadout-panel {
  display: grid;
  gap: 16px;
  text-align: left;
}
h3 {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0 0 8px;
  font-size: var(--md-body-m);
  font-weight: 700;
  letter-spacing: 0.1em;
  color: var(--aqua);
}
.compact h3 {
  margin: 10px 0 6px;
}
.forms {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;
}
.form {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  padding: 6px 4px 6px;
  border: 1px solid var(--line);
  border-radius: var(--md-shape-md);
  background: rgb(var(--md-on-surface-rgb) / 0.05);
  cursor: pointer;
  transition:
    background 0.15s,
    border-color 0.15s;
}
.form:hover {
  background: rgb(var(--md-on-surface-rgb) / 0.1);
}
.form.on {
  border-color: var(--accent);
  background: rgb(var(--md-secondary-rgb) / 0.16);
  box-shadow: 0 0 0 1px var(--accent) inset;
}
.form.locked {
  cursor: default;
  opacity: 0.75;
}
.pic {
  position: relative;
  display: grid;
  place-items: center;
  width: 48px;
  height: 32px;
}
.pic img {
  width: 48px;
  height: 32px;
  object-fit: contain;
}
.pic img.shadow {
  filter: brightness(0) opacity(0.55);
}
.lock {
  position: absolute;
  color: var(--ink-2);
}
.name {
  font-size: var(--md-body-s);
  font-weight: 600;
}
.bar {
  width: 80%;
  height: 3px;
  border-radius: var(--md-shape-xs);
  background: rgb(var(--md-on-surface-rgb) / 0.14);
  overflow: hidden;
}
.bar i {
  display: block;
  height: 100%;
  background: var(--gold);
}
.about {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 10px;
  margin: 8px 0 0;
  font-size: var(--md-body-s);
  line-height: 1.5;
  color: var(--ink-2);
}
.about b {
  color: var(--ink);
}
.skill {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  color: var(--gold);
}
.perk::before {
  content: '・';
}
.hint {
  margin: 6px 0 0;
  font-size: var(--md-body-s);
  color: var(--ink-3);
}
.origins {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;
}
.origin {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  justify-content: center;
  min-height: 44px;
  padding: 4px;
  border: 1px solid var(--line);
  border-radius: var(--md-shape-md);
  background: rgb(var(--md-on-surface-rgb) / 0.05);
  font-size: var(--md-body-m);
  cursor: pointer;
}
.origin.on {
  border-color: var(--accent);
  background: rgb(var(--md-primary-rgb) / 0.16);
  color: var(--ink);
}
.origin.locked {
  color: var(--ink-3);
  cursor: default;
}

.group {
  min-width: 0;
}
.about {
  padding: 9px 10px;
  background: rgb(var(--md-surface-rgb) / 0.27);
  border-radius: var(--md-shape-sm);
}
.hint {
  line-height: 1.6;
}
.form {
  min-width: 0;
}
.name {
  font-variant-numeric: tabular-nums;
}
@media (min-width: 600px) {
  .loadout-panel:not(.compact) {
    grid-template-columns: 1.15fr 1fr;
    gap: 22px;
  }
  .loadout-panel:not(.compact) .origins {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
