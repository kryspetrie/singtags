<script setup lang="ts">
import { formatDisplayCents } from '../../domain/tuner/displayCents'
import type { FftPeak } from '../../audio/tuner/fftPeaks'
import type { ChordStackScore } from '../../domain/tuner/chordStack'
import TunerChordStatusStrip from './TunerChordStatusStrip.vue'

defineProps<{
  peakSlots: (FftPeak | null)[]
  selectedIds: Set<number>
  windowCents: number
  anyPeaks: boolean
  auditionPeaks: FftPeak[]
  auditionLabel: string
  auditionTitle: string
  chordScore: ChordStackScore | null
  chordStatusLabel: string | null
  peakId: (p: FftPeak) => number
  peakIntensity: (p: FftPeak) => number
}>()

const emit = defineEmits<{
  chipHoldStart: [ev: PointerEvent, peak: FftPeak]
  chipHoldEnd: [ev?: PointerEvent]
  stackHoldStart: []
  stackHoldEnd: []
}>()
</script>

<template>
  <ul class="peak-strip" aria-label="Detected fundamentals">
    <li
      v-for="(p, slot) in peakSlots"
      :key="p?.id ?? `empty-${slot}`"
      class="chip"
      :class="{
        empty: !p,
        on: p != null && selectedIds.has(peakId(p)),
        ok: p != null && p.errorCents != null && Math.abs(p.errorCents) <= windowCents,
      }"
      :aria-hidden="!p"
    >
      <button
        v-if="p"
        type="button"
        class="chip-btn"
        :style="{ '--peak-intensity': String(peakIntensity(p)) }"
        :title="`${p.note ?? 'Peak'} · hold to hear · tap to include/exclude from Hear stack`"
        @pointerdown.stop="emit('chipHoldStart', $event, p)"
        @pointerup.stop="emit('chipHoldEnd', $event)"
        @pointercancel.stop="emit('chipHoldEnd')"
      >
        <span class="intensity" aria-hidden="true" />
        <span class="note">{{ p.note ?? '—' }}</span>
        <span class="hz">{{ p.hz.toFixed(0) }}</span>
        <span class="cents">
          {{
            p.errorCents == null
              ? '—'
              : formatDisplayCents(p.errorCents, { clarity: p.salience })
          }}
        </span>
        <span class="mark">
          {{
            p.errorCents == null
              ? '·'
              : Math.abs(p.errorCents) <= windowCents
                ? 'OK'
                : p.errorCents > 0
                  ? '▲'
                  : '▼'
          }}
        </span>
      </button>
      <span v-else class="chip-btn idle">{{ slot === 0 && !anyPeaks ? 'Listening…' : '' }}</span>
    </li>
  </ul>

  <div class="stack-bar">
    <TunerChordStatusStrip
      class="stack-strip"
      :score="chordScore"
      :status-label="chordStatusLabel || 'Chord — listening for stack…'"
    />
    <button
      type="button"
      class="btn hear-stack"
      :disabled="!auditionPeaks.length"
      :title="auditionTitle"
      :aria-label="auditionTitle"
      @pointerdown.prevent="emit('stackHoldStart')"
      @pointerup="emit('stackHoldEnd')"
      @pointerleave="emit('stackHoldEnd')"
      @pointercancel="emit('stackHoldEnd')"
    >
      {{ auditionLabel }}
    </button>
  </div>
</template>

<style scoped>
.btn {
  min-height: 40px;
  padding: 0.35rem 0.75rem;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--surface);
  font: inherit;
  cursor: pointer;
}
.btn:disabled {
  opacity: 0.45;
  cursor: default;
}
.stack-bar {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 0.45rem;
  align-items: stretch;
}
.stack-strip {
  min-width: 0;
}
.hear-stack {
  align-self: center;
  white-space: nowrap;
  min-height: 2.75rem;
  touch-action: none;
  user-select: none;
}
.peak-strip {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 0.35rem;
  height: 2.75rem;
  overflow: hidden;
  align-content: start;
}
@media (max-width: 520px) {
  .stack-bar {
    grid-template-columns: 1fr;
  }
  .hear-stack {
    width: 100%;
  }
}
.chip-btn {
  position: relative;
  display: grid;
  grid-template-columns: auto auto auto auto;
  gap: 0.25rem;
  align-items: center;
  justify-content: center;
  width: 100%;
  min-height: 40px;
  padding: 0.3rem 0.35rem;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text);
  font: inherit;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
  overflow: hidden;
  --peak-intensity: 0;
}
.chip-btn > :not(.intensity) {
  position: relative;
  z-index: 1;
}
.chip-btn .intensity {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: calc(var(--peak-intensity) * 100%);
  background: color-mix(in srgb, var(--accent) 34%, transparent);
  pointer-events: none;
  z-index: 0;
  transition: height 120ms linear;
}
.chip.empty .chip-btn.idle {
  display: flex;
  justify-content: flex-start;
  color: var(--muted);
  border-style: dashed;
  cursor: default;
  font-size: 0.85rem;
  font-weight: 600;
  pointer-events: none;
}
.chip.empty:not(:first-child) .chip-btn.idle {
  border-color: transparent;
  background: transparent;
}
.chip.on .chip-btn,
.chip.ok .chip-btn {
  border-color: var(--accent);
  color: var(--accent);
}
.chip.on .chip-btn .intensity,
.chip.ok .chip-btn .intensity {
  background: color-mix(in srgb, var(--accent) 48%, transparent);
}
.note {
  font-weight: 700;
  font-size: 0.85rem;
}
.hz,
.cents,
.mark {
  color: var(--muted);
  font-size: 0.75rem;
}
.chip.ok .mark,
.chip.ok .cents {
  color: inherit;
}
</style>
