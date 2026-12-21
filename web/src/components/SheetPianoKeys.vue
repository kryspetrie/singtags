<script setup lang="ts">
/**
 * Horizontal stubby piano key strip (whites + blacks) for SheetPianoDock.
 */
import { computed } from 'vue'
import {
  pitchPipeAriaLabel,
  pitchPipeDisplay,
  pitchPipePianoSlots,
  sheetPianoWhiteKeyPx,
} from '../audio/pitchPlayer'

const props = defineProps<{
  notes: readonly string[]
  keyScale: number
  showOctave: boolean
  sounding: ReadonlySet<string>
  outOfPcWindow: (note: string) => boolean
}>()

const byNote = computed(() => {
  const map = new Map<
    string,
    { note: string; display: ReturnType<typeof pitchPipeDisplay>; aria: string }
  >()
  for (const note of props.notes) {
    const display = pitchPipeDisplay(note)
    map.set(note, {
      note,
      display,
      aria: pitchPipeAriaLabel(note),
    })
  }
  return map
})

const pianoSlots = computed(() => pitchPipePianoSlots([...props.notes]))
const displayWhites = computed(() => pianoSlots.value.whites)
const whiteKeyPx = computed(() => sheetPianoWhiteKeyPx(props.keyScale))
const whiteKeyPct = computed(() => {
  const n = displayWhites.value.length
  return n > 0 ? 100 / n : 100
})

/** Which sides of each white key sit under a black key (for press-fill clip). */
const whiteKeyCuts = computed(() => {
  const whites = displayWhites.value
  const afterSet = new Set(pianoSlots.value.blacks.map((b) => b.after))
  const map = new Map<string, { left: boolean; right: boolean }>()
  for (let i = 0; i < whites.length; i++) {
    const note = whites[i]!
    map.set(note, {
      left: i > 0 && afterSet.has(whites[i - 1]!),
      right: afterSet.has(note),
    })
  }
  return map
})

function blackLeftPct(after: string): number {
  const idx = displayWhites.value.indexOf(after)
  if (idx < 0) return 0
  return (idx + 1) * whiteKeyPct.value
}

function octaveLabel(octave: string): string {
  return props.showOctave ? octave : ''
}

function isSounding(note: string): boolean {
  return props.sounding.has(note)
}
</script>

<template>
  <div
    class="piano piano-h piano-stubby"
    :style="{
      '--white-count': displayWhites.length,
      '--white-w': `${whiteKeyPx}px`,
    }"
  >
    <div class="piano-whites">
      <button
        v-for="note in displayWhites"
        :key="note"
        type="button"
        class="note natural"
        :data-note="note"
        :class="{
          active: isSounding(note),
          'out-of-range': outOfPcWindow(note),
          'cut-left': whiteKeyCuts.get(note)?.left,
          'cut-right': whiteKeyCuts.get(note)?.right,
        }"
        :aria-pressed="isSounding(note)"
        :aria-label="byNote.get(note)?.aria"
      >
        <span class="note-single"
          >{{ byNote.get(note)?.display.sharp
          }}{{ octaveLabel(byNote.get(note)?.display.octave ?? '') }}</span
        >
      </button>
    </div>
    <div class="piano-blacks">
      <button
        v-for="b in pianoSlots.blacks"
        :key="b.note"
        type="button"
        class="note black"
        :data-note="b.note"
        :class="{
          active: isSounding(b.note),
          'out-of-range': outOfPcWindow(b.note),
        }"
        :style="{ left: `${blackLeftPct(b.after)}%` }"
        :aria-pressed="isSounding(b.note)"
        :aria-label="byNote.get(b.note)?.aria"
      >
        <span class="note-dual">
          <span class="note-sharp"
            >{{ byNote.get(b.note)?.display.sharp
            }}{{ octaveLabel(byNote.get(b.note)?.display.octave ?? '') }}</span
          >
          <span class="note-flat"
            >{{ byNote.get(b.note)?.display.flat
            }}{{ octaveLabel(byNote.get(b.note)?.display.octave ?? '') }}</span
          >
        </span>
      </button>
    </div>
  </div>
</template>

<style scoped>
.piano {
  --white-count: 8;
  --white-w: 51px;
  /* Black key geometry relative to one white key (must match .piano-blacks .note). */
  --black-w-frac: 0.62;
  --black-h-frac: 58%;
  --black-half: 31%;
  position: relative;
  isolation: isolate;
  width: max-content;
  border: 0;
  background: color-mix(in srgb, #000 40%, #333);
}
.piano-stubby {
  height: var(--piano-h, 280px);
  min-height: 280px;
  max-height: min(560px, 70vh);
}
.piano-whites {
  display: flex;
  flex-direction: row;
  height: 100%;
  width: calc(var(--white-count) * var(--white-w));
  position: relative;
  z-index: 0;
}
.piano-whites .note {
  flex: 0 0 var(--white-w);
  width: var(--white-w);
  min-width: var(--white-w);
  height: 100%;
  min-height: 0;
  border-radius: 0;
  border-width: 0 1px 0 0;
  border-style: solid;
  border-color: color-mix(in srgb, #000 35%, transparent);
  justify-content: flex-end;
  align-items: flex-end;
  padding: 0.28rem 0.15rem;
  font: inherit;
  font-weight: 700;
  cursor: pointer;
  touch-action: none;
  display: flex;
  text-align: center;
  color: #1a1a1a;
  background: color-mix(in srgb, #fff 92%, #ddd);
  position: relative;
  z-index: 0;
}
/* Notch white keys where black keys sit so press fill matches the visible key. */
.piano-whites .note.cut-right:not(.cut-left) {
  clip-path: polygon(
    0 0,
    calc(100% - var(--black-half)) 0,
    calc(100% - var(--black-half)) var(--black-h-frac),
    100% var(--black-h-frac),
    100% 100%,
    0 100%
  );
}
.piano-whites .note.cut-left:not(.cut-right) {
  clip-path: polygon(
    var(--black-half) 0,
    100% 0,
    100% 100%,
    0 100%,
    0 var(--black-h-frac),
    var(--black-half) var(--black-h-frac)
  );
}
.piano-whites .note.cut-left.cut-right {
  clip-path: polygon(
    var(--black-half) 0,
    calc(100% - var(--black-half)) 0,
    calc(100% - var(--black-half)) var(--black-h-frac),
    100% var(--black-h-frac),
    100% 100%,
    0 100%,
    0 var(--black-h-frac),
    var(--black-half) var(--black-h-frac)
  );
}
.piano-whites .note:last-child {
  border-right: 0;
}
.piano-blacks {
  position: absolute;
  inset: 0;
  pointer-events: none;
  z-index: 2;
}
.piano-blacks .note {
  pointer-events: auto;
  position: absolute;
  top: 0;
  width: calc(var(--white-w) * var(--black-w-frac));
  height: var(--black-h-frac);
  min-height: 0;
  transform: translateX(-50%);
  border-radius: 0 0 6px 6px;
  border: 1px solid #000;
  /* Fully opaque — white-key accent must never wash through. */
  background: #1c1c1c;
  color: #f2f2f2;
  z-index: 2;
  padding: 0.18rem 0.1rem;
  font: inherit;
  font-weight: 700;
  cursor: pointer;
  touch-action: none;
  display: flex;
  align-items: flex-start;
  justify-content: center;
  box-shadow: 0 1px 3px rgb(0 0 0 / 35%);
  overflow: hidden;
}
.note-single {
  /* Prefer stubby-dock size at 100%; shrink with key width below that. */
  font-size: min(0.85rem, calc(var(--white-w) * 0.34));
  line-height: 1.05;
  max-width: 100%;
  overflow: hidden;
}
.note-dual {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-start;
  gap: 0.02rem;
  width: 100%;
  font-size: min(0.72rem, calc(var(--white-w) * 0.26));
  line-height: 1.05;
  max-width: 100%;
  overflow: hidden;
}
.note.active {
  outline: none;
  background: var(--accent, #0f6b5c) !important;
  color: var(--on-accent, #fff) !important;
  border-color: var(--accent, #0f6b5c);
}
.piano-whites .note.active {
  /* Keep greens under the black layer; clip-path shapes the fill. */
  z-index: 0;
  box-shadow: inset 0 0 0 2px color-mix(in srgb, #fff 40%, var(--accent, #0f6b5c));
}
.piano-blacks .note.active {
  z-index: 3;
  background: var(--accent, #0f6b5c) !important;
  border-color: color-mix(in srgb, #000 55%, var(--accent, #0f6b5c));
  /* Inset ring follows border-radius; keep drop shadow neutral (not green). */
  box-shadow:
    inset 0 0 0 2px color-mix(in srgb, #fff 28%, var(--accent, #0f6b5c)),
    0 1px 3px rgb(0 0 0 / 35%);
}
.note:focus,
.note:focus-visible {
  outline: none;
}
.note:focus-visible:not(.active) {
  box-shadow: inset 0 0 0 2px color-mix(in srgb, var(--accent, #0f6b5c) 70%, #fff);
}
.piano-blacks .note:focus-visible:not(.active) {
  box-shadow:
    inset 0 0 0 2px color-mix(in srgb, var(--accent, #0f6b5c) 70%, #fff),
    0 1px 3px rgb(0 0 0 / 35%);
}
/* Opaque muted fills — opacity would show accent through overlapping black keys. */
.piano-whites .note.out-of-range {
  background: color-mix(in srgb, #fff 55%, #9a9a9a);
  color: color-mix(in srgb, #1a1a1a 40%, #888);
}
.piano-blacks .note.out-of-range {
  background: color-mix(in srgb, #1c1c1c 55%, #6a6a6a);
  color: color-mix(in srgb, #f2f2f2 35%, #888);
  border-color: color-mix(in srgb, #000 50%, #666);
  box-shadow: none;
}
.note.out-of-range.active {
  background: var(--accent, #0f6b5c) !important;
  color: var(--on-accent, #fff) !important;
  border-color: var(--accent, #0f6b5c);
}
</style>
