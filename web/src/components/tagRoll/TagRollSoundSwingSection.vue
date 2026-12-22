<script setup lang="ts">
/** Swing / shuffle feel for playback. Metronome clicks follow swing when it is on. */
import { computed } from 'vue'
import { TAG_ROLL_SWING_SHUFFLE_AMOUNT } from '../../lib/tagRoll/swingMap'
import { tagRollTip } from '../../lib/tagRoll/shortcuts'
import { useTagRollStore } from '../../stores/tagRoll'
import UiSwitch from '../UiSwitch.vue'

const store = useTagRollStore()
const project = computed(() => store.current)

function onSwingUnit(e: Event): void {
  const v = (e.target as HTMLSelectElement).value
  if (v === 'eighth' || v === 'sixteenth') store.setSwing({ unit: v, style: 'triplet' })
}
function onSwingAmount(e: Event): void {
  const v = Number((e.target as HTMLInputElement).value)
  if (Number.isFinite(v)) store.setSwing({ amount: v, enabled: v > 0, style: 'triplet' })
}
</script>

<template>
  <section v-if="project" class="swing" aria-label="Swing">
    <div class="field" :title="tagRollTip('Swing feel for playback and MP3 (edit grid stays straight)')">
      <span class="lbl">Swing</span>
      <UiSwitch
        :model-value="!!project.swing?.enabled"
        aria-label="Enable swing"
        @update:model-value="store.setSwing({ enabled: $event, style: 'triplet' })"
      />
    </div>
    <label class="field" :title="tagRollTip('Which even subdivision is delayed')">
      <span class="lbl">Unit</span>
      <select
        class="sel"
        :value="project.swing?.unit ?? 'eighth'"
        :disabled="!project.swing?.enabled"
        aria-label="Swing unit"
        @change="onSwingUnit"
      >
        <option value="eighth">8th</option>
        <option value="sixteenth">16th</option>
      </select>
    </label>
    <label
      class="field wide"
      :title="tagRollTip('0 is straight. Classic shuffle is about 67%. 100% is full swing.')"
    >
      <span class="lbl">Amount {{ Math.round((project.swing?.amount ?? 0) * 100) }}%</span>
      <input
        type="range"
        class="range"
        min="0"
        max="1"
        step="0.01"
        list="tag-roll-swing-notches"
        :value="project.swing?.amount ?? 0"
        :disabled="!project.swing?.enabled"
        aria-label="Swing amount"
        @input="onSwingAmount"
      />
      <datalist id="tag-roll-swing-notches">
        <option :value="0" label="Straight"></option>
        <option :value="TAG_ROLL_SWING_SHUFFLE_AMOUNT" label="Shuffle"></option>
        <option :value="1" label="Full"></option>
      </datalist>
    </label>
  </section>
</template>

<style scoped>
.swing {
  display: grid;
  gap: 0.5rem;
  padding: 0.5rem 0.55rem;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: color-mix(in srgb, var(--bg, var(--surface)) 55%, transparent);
}
.field {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  min-width: 0;
}
.field.wide {
  display: grid;
  grid-template-columns: 5.75rem minmax(0, 1fr);
  align-items: center;
  gap: 0.45rem;
}
.lbl {
  flex: 0 0 auto;
  font-size: 0.68rem;
  font-weight: 700;
  color: var(--muted);
  text-transform: uppercase;
  letter-spacing: 0.03em;
  white-space: nowrap;
}
.sel {
  flex: 1 1 auto;
  min-width: 0;
  min-height: 2.7rem;
  padding: 0.7rem 0.85rem;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--bg, var(--surface));
  color: var(--text);
  font: inherit;
}
.range {
  width: 100%;
  accent-color: var(--accent);
}
</style>
