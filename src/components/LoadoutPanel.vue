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
  <section class="loadout" :class="{ compact }">
    <h3><UiIcon name="fish" :size="15" />形態</h3>
    <div class="forms" role="radiogroup" aria-label="形態">
      <button
        v-for="f in forms"
        :key="f.id"
        type="button"
        role="radio"
        :aria-checked="store.loadout.form === f.id"
        class="form"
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
        <span class="name">{{ f.open ? f.name : '？？？' }}</span>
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

    <h3><UiIcon name="compass" :size="15" />出生地</h3>
    <div class="origins" role="radiogroup" aria-label="出生地">
      <button
        v-for="o in origins"
        :key="o.id"
        type="button"
        role="radio"
        :aria-checked="store.loadout.origin === o.id"
        class="origin"
        :class="{ on: store.loadout.origin === o.id, locked: !o.open }"
        :title="o.open ? o.desc : `去過${BIOME_NAMES[o.biome]}才能從這裡出生`"
        @click="pickOrigin(o.id, o.open)"
      >
        <UiIcon v-if="!o.open" name="lock" :size="12" />{{ o.name }}
      </button>
    </div>
    <p v-if="!compact" class="hint">去過的生態域就能當出生地，每個起點的節奏都不一樣。</p>
  </section>
</template>

<style scoped>
.loadout {
  width: min(560px, 100%);
  text-align: left;
}
h3 {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 14px 0 8px;
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.1em;
  color: var(--aqua);
}
.compact h3 {
  margin: 10px 0 6px;
}
.forms {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(64px, 1fr));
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
  border-radius: var(--radius-sm);
  background: rgba(255, 255, 255, 0.05);
  cursor: pointer;
  transition:
    background 0.15s,
    border-color 0.15s;
}
.form:hover {
  background: rgba(255, 255, 255, 0.1);
}
.form.on {
  border-color: var(--accent);
  background: rgba(255, 179, 92, 0.16);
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
  max-width: 100%;
  max-height: 100%;
}
.pic img.shadow {
  filter: brightness(0) opacity(0.5);
}
.lock {
  position: absolute;
  color: var(--ink-2);
}
.name {
  font-size: 12px;
  font-weight: 600;
}
.bar {
  width: 80%;
  height: 3px;
  border-radius: 2px;
  background: rgba(255, 255, 255, 0.14);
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
  font-size: 12.5px;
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
  font-size: 11.5px;
  color: var(--ink-3);
}
.origins {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.origin {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 6px 12px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.05);
  font-size: 13px;
  cursor: pointer;
}
.origin.on {
  border-color: var(--aqua);
  background: rgba(94, 230, 216, 0.16);
  color: var(--ink);
}
.origin.locked {
  opacity: 0.5;
  cursor: default;
}
</style>
