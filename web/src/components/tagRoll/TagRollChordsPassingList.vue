<script setup lang="ts">
/**
 * Chords dock — "Melody mismatches": Lead tones outside the Sketch chord, with
 * proposed color / home+melody / passing fixes (Apply carves Sketch + stacks).
 */
import type { TagRollPassingApply } from '../../application/arranging/CoachResolvePassing'
import { midiToNote } from '../../audio/pianoSamples'
import { pcName } from '../../lib/tagRoll/harmonizer/chords'
import { natureToSketchQuality, qualityChipLabel } from '../../lib/tagRoll/harmonySketch'

const props = defineProps<{
  ops: readonly TagRollPassingApply[]
  /** Melody note id of the focused row. */
  focusId: string | null
  preferFlats: boolean
}>()

const emit = defineEmits<{
  select: [op: TagRollPassingApply]
  applyAll: []
  /** Pointer-down on Apply all — release any held Hear first. */
  stopHear: []
}>()

function chordLabel(op: TagRollPassingApply): string {
  const chip = qualityChipLabel(natureToSketchQuality(op.natureId))
  const suf = chip === 'maj' ? '' : chip
  const base = `${pcName(op.rootPc, props.preferFlats)}${suf}`
  if (op.kind === 'melodyLockedVariant') return `${base} · home+melody`
  if (op.kind === 'sameRootColor') return `${base} · color`
  return base
}

function rowTitle(op: TagRollPassingApply): string {
  if (op.kind === 'sameRootColor') return 'Same-root color that contains the Lead'
  if (op.kind === 'melodyLockedVariant') return 'Keep home chord tones; force Lead to the melody note'
  return 'Passing / SCF chord that contains the Lead'
}
</script>

<template>
  <details v-if="ops.length" class="passing-details" aria-label="Lead notes that don’t fit Sketch">
    <summary class="passing-summary">
      Melody mismatches
      <span class="sec-note">· {{ ops.length }}</span>
    </summary>
    <div class="passing-block">
      <div class="sec-row">
        <p class="passing-hint">
          Lead tones outside the Sketch chord — Apply carves short non-pillar chords + stacks
          (color, home+melody, or passing).
        </p>
        <button
          type="button"
          class="btn sm"
          title="Carve Sketch chords and realize TTBB for all proposed color / home+melody / passing fixes"
          @pointerdown="emit('stopHear')"
          @click="emit('applyAll')"
        >Apply all</button>
      </div>
      <ul class="passing-list">
        <li v-for="op in ops" :key="op.melodyNoteId + '-' + op.mismatch.startTick">
          <button
            type="button"
            class="passing-row"
            :class="{ on: focusId === op.melodyNoteId }"
            :title="rowTitle(op)"
            @click="emit('select', op)"
          >
            <span class="passing-note">{{ midiToNote(op.pitches.lead) }}</span>
            <span class="passing-arrow">→</span>
            <span class="passing-chord">{{ chordLabel(op) }}</span>
            <span class="passing-kind">{{ op.kind === 'sameRootColor' ? 'color' : 'passing' }}</span>
          </button>
        </li>
      </ul>
    </div>
  </details>
</template>

<style scoped>
.sec-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.35rem 0.55rem;
}
.sec-note {
  font-weight: 500;
  text-transform: none;
  letter-spacing: 0;
  color: var(--muted);
  font-size: 0.7rem;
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
.passing-details {
  margin-top: 0.25rem;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: color-mix(in srgb, var(--surface) 88%, var(--bg));
}
.passing-summary {
  cursor: pointer;
  list-style: none;
  padding: 0.35rem 0.5rem;
  font-size: 0.78rem;
  font-weight: 650;
  color: var(--muted);
  user-select: none;
}
.passing-summary::-webkit-details-marker { display: none; }
.passing-summary::before {
  content: '▸ ';
  color: var(--muted);
}
.passing-details[open] > .passing-summary {
  color: var(--text);
  border-bottom: 1px solid var(--border);
}
.passing-details[open] > .passing-summary::before {
  content: '▾ ';
}
.passing-block {
  padding: 0.4rem 0.5rem 0.5rem;
  display: grid;
  gap: 0.35rem;
}
.passing-hint {
  margin: 0;
  flex: 1 1 auto;
  font-size: 0.72rem;
  color: var(--muted);
  line-height: 1.35;
}
.passing-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 0.2rem;
  max-height: 7.5rem;
  overflow: auto;
}
.passing-row {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  width: 100%;
  min-height: 1.75rem;
  padding: 0.2rem 0.4rem;
  border: 1px solid transparent;
  border-radius: 6px;
  background: transparent;
  color: var(--text);
  font: inherit;
  font-size: 0.78rem;
  font-weight: 650;
  cursor: pointer;
  text-align: left;
}
.passing-row:hover {
  background: color-mix(in srgb, var(--surface) 70%, var(--bg));
}
.passing-row.on {
  border-color: color-mix(in srgb, var(--accent, #1d6a9f) 55%, var(--border));
  background: color-mix(in srgb, var(--accent, #1d6a9f) 14%, var(--surface));
}
.passing-note {
  min-width: 1.6rem;
  font-variant-numeric: tabular-nums;
}
.passing-arrow {
  color: var(--muted);
}
.passing-chord {
  flex: 1 1 auto;
}
.passing-kind {
  font-size: 0.68rem;
  font-weight: 600;
  color: var(--muted);
  text-transform: uppercase;
  letter-spacing: 0.03em;
}
</style>
