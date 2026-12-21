<script setup lang="ts">
/**
 * Chords dock — "Inversion / register" section: register buttons (Closed, Spread, Low bass,
 * Low pair, High tenor) plus the TTBB role-stack inversion chips. Hold any chip to hear it.
 */
import { computed, ref } from 'vue'
import type { RegisterOption } from '../../composables/useChordsVoicingList'
import type { VoicingRegister } from '../../lib/tagRoll/harmonizer/chords'
import { tagRollTip } from '../../lib/tagRoll/shortcuts'

export type VoicingChip = {
  v: string
  stack: { tenor: string; lead: string; bari: string; bass: string } | null
  title: string
  aria: string
}

const props = defineProps<{
  stackMode: boolean
  register: VoicingRegister
  registerOptions: readonly RegisterOption[]
  chips: readonly VoicingChip[]
  voicing: string | null
  /** Chord picked, Stack mode, but nothing fits. */
  showEmpty: boolean
  rangeFilterOn: boolean
  /** The Tag range preset is active — the octave (tag) registers are always shown. */
  tagPreset: boolean
}>()

const emit = defineEmits<{
  pickRegister: [id: VoicingRegister, e: PointerEvent]
  pickVoicing: [v: string, e: PointerEvent]
  stopHear: []
}>()

/** Octave registers for tags that go way up or down — tucked behind "More" unless needed. */
const TAG_REGISTERS: readonly VoicingRegister[] = ['lowBass', 'lowPair', 'highTenor']
const expanded = ref(false)

const tagShown = (r: RegisterOption): boolean =>
  props.tagPreset || expanded.value || props.register === r.id

/** Only registers that sound different (and fit Ranges) are listed; tag ones start collapsed. */
const visibleRegisters = computed(() =>
  props.registerOptions.filter((r) => {
    if (r.id === 'closed') return true
    if (!r.available) return false
    return TAG_REGISTERS.includes(r.id) ? tagShown(r) : true
  }),
)

const hiddenTagCount = computed(
  () =>
    props.registerOptions.filter(
      (r) => TAG_REGISTERS.includes(r.id) && r.available && !tagShown(r),
    ).length,
)
const canToggleMore = computed(
  () => !props.tagPreset && (expanded.value || hiddenTagCount.value > 0),
)

const holdEvents = {
  pointerup: () => emit('stopHear'),
  pointercancel: () => emit('stopHear'),
  lostpointercapture: () => emit('stopHear'),
  pointerleave: () => emit('stopHear'),
}
</script>

<template>
  <section class="block" :class="{ dimmed: !stackMode }" aria-label="Voicing">
    <h3 class="sec">
      Inversion / register
      <span v-if="!stackMode" class="sec-note">— switch to Stack to place TTBB</span>
      <span v-else class="sec-note">(hold to hear)</span>
    </h3>
    <div class="reg-row">
      <button
        v-for="r in visibleRegisters"
        :key="r.id"
        type="button"
        class="btn sm"
        :class="{ on: register === r.id }"
        :disabled="!stackMode"
        :title="`${r.title} — hold to hear`"
        @pointerdown="emit('pickRegister', r.id, $event)"
        v-on="holdEvents"
      >
        {{ r.label }}
      </button>
      <button
        v-if="canToggleMore"
        type="button"
        class="btn sm ghost"
        :aria-expanded="expanded"
        :disabled="!stackMode"
        title="Tag registers — Low bass, Low pair, High tenor (for tags that go way up or down)"
        @click="expanded = !expanded"
      >
        {{ expanded ? 'Less' : 'More' }}
      </button>
    </div>
    <div class="grid voicing-grid">
      <button
        v-for="chip in chips"
        :key="chip.v"
        type="button"
        class="cell mono inv stack"
        :class="{ on: voicing === chip.v }"
        :disabled="!stackMode"
        :title="tagRollTip(`${chip.title} — hold to hear`)"
        :aria-label="chip.aria"
        @pointerdown="emit('pickVoicing', chip.v, $event)"
        v-on="holdEvents"
      >
        <template v-if="chip.stack">
          <span class="vr">{{ chip.stack.tenor }}</span>
          <span class="vr lead">{{ chip.stack.lead }}</span>
          <span class="vr">{{ chip.stack.bari }}</span>
          <span class="vr">{{ chip.stack.bass }}</span>
        </template>
        <template v-else>{{ chip.aria }}</template>
      </button>
    </div>
    <p v-if="showEmpty" class="empty">
      {{
        rangeFilterOn
          ? 'No inversions fit this melody within Ranges — pick the Tag range preset, widen bands, or turn off Use ranges.'
          : 'No voicings for this melody role.'
      }}
    </p>
  </section>
</template>

<style scoped>
.block {
  display: grid;
  gap: 0.35rem;
}
.block.dimmed {
  opacity: 0.45;
}
.sec {
  margin: 0;
  font-size: 0.72rem;
  font-weight: 650;
  color: var(--muted);
  text-transform: uppercase;
  letter-spacing: 0.03em;
}
.sec-note {
  font-weight: 500;
  text-transform: none;
  letter-spacing: 0;
  color: var(--muted);
  font-size: 0.7rem;
}
.empty {
  margin: 0;
  font-size: 0.82rem;
  color: var(--muted);
}
.reg-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.3rem;
}
.grid {
  display: flex;
  flex-wrap: wrap;
  gap: 0.28rem;
}
.btn {
  min-height: 32px;
  padding: 0.15rem 0.55rem;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text);
  font: inherit;
  font-weight: 650;
  font-size: 0.85rem;
  cursor: pointer;
}
.btn.ghost {
  border-color: transparent;
  background: transparent;
  color: var(--muted);
}
.btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.cell {
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.02rem;
  min-width: 1.85rem;
  min-height: 4.1rem;
  padding: 0.28rem 0.35rem;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--bg, var(--surface));
  color: var(--text);
  font: inherit;
  font-size: 0.78rem;
  font-weight: 650;
  line-height: 1.05;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
}
.cell:disabled {
  cursor: not-allowed;
}
.cell .vr {
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}
.cell .vr.lead {
  color: var(--text);
  font-weight: 800;
  font-size: 0.88rem;
}
.cell.on .vr {
  color: inherit;
  opacity: 0.8;
}
.cell.on .vr.lead {
  opacity: 1;
}
.cell.on,
.btn.on {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 16%, var(--surface));
  color: var(--accent);
}
</style>
