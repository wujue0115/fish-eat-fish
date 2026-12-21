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
      <h3 class="subhead"><UiIcon name="fish" :size="18" />形態</h3>
      <div class="forms" role="radiogroup" aria-label="形態">
        <button
          v-for="f in forms"
          :key="f.id"
          type="button"
          role="radio"
          :aria-checked="store.loadout.form === f.id"
          class="form card-btn"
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
            <UiIcon v-if="!f.open" name="lock" :size="18" class="lock" />
          </span>
          <span class="name">{{ f.open ? f.name : f.now + ' / ' + f.goal }}</span>
          <span v-if="!f.open" class="progress" :style="{ '--v': f.now / f.goal }" />
        </button>
      </div>
      <p class="about">
        <template v-if="current">
          <b>{{ current.name }}</b> · {{ current.tagline }}
          <span v-if="current.skill" class="skill"
            ><UiIcon name="bolt" :size="14" />{{ SKILL_INFO[current.skill].name }}：{{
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
      <h3 class="subhead"><UiIcon name="compass" :size="18" />出生地</h3>
      <div class="origins" role="radiogroup" aria-label="出生地">
        <button
          v-for="o in origins"
          :key="o.id"
          type="button"
          role="radio"
          :aria-checked="store.loadout.origin === o.id"
          class="chip origin"
          :disabled="!o.open"
          :class="{ selected: store.loadout.origin === o.id }"
          :title="o.open ? o.desc : `去過${BIOME_NAMES[o.biome]}才能從這裡出生`"
          @click="pickOrigin(o.id, o.open)"
        >
          <UiIcon v-if="!o.open" name="lock" :size="18" /><UiIcon
            v-else-if="store.loadout.origin === o.id"
            name="check"
            :size="18"
          />{{ o.name }}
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
  gap: var(--md-space-4);
  text-align: left;
}
.group {
  min-width: 0;
}
.compact .subhead {
  padding-top: var(--md-space-3);
}
.forms {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--md-space-2);
}
/* Selectable filled cards: the chosen one takes the secondary container */
.form {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--md-space-1);
  min-width: 0;
  padding: var(--md-space-2);
  border: 0;
  border-radius: var(--md-shape-md);
  background: var(--md-surface-container-highest);
  color: var(--md-on-surface);
}
.form.on {
  background: var(--md-secondary-container);
  color: var(--md-on-secondary-container);
  box-shadow: inset 0 0 0 2px var(--md-primary);
}
.form:disabled {
  color: var(--md-on-surface-variant);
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
}
.name {
  font: var(--md-type-label-m);
  font-variant-numeric: tabular-nums;
}
.form .progress {
  width: 80%;
  margin-top: var(--md-space-1);
}
.about {
  display: flex;
  flex-wrap: wrap;
  gap: var(--md-space-1) var(--md-space-3);
  margin: var(--md-space-2) 0 0;
  padding: var(--md-space-3) var(--md-space-4);
  border-radius: var(--md-shape-md);
  background: var(--md-surface-container);
  font: var(--md-type-body-m);
  color: var(--md-on-surface-variant);
}
.about b {
  font-weight: 500;
  color: var(--md-on-surface);
}
.skill {
  display: inline-flex;
  align-items: center;
  gap: var(--md-space-1);
  color: var(--md-primary);
}
.perk::before {
  content: '・';
}
.hint {
  margin: var(--md-space-2) 0 0;
  font: var(--md-type-body-s);
  color: var(--md-on-surface-variant);
}
.origins {
  display: flex;
  flex-wrap: wrap;
  gap: var(--md-space-2);
}
.origin:disabled {
  border-color: rgb(var(--md-on-surface-rgb) / 0.12);
  color: rgb(var(--md-on-surface-rgb) / 0.38);
}
@media (min-width: 600px) {
  .loadout-panel:not(.compact) {
    grid-template-columns: 1.2fr 1fr;
    gap: var(--md-space-6);
  }
}
</style>
