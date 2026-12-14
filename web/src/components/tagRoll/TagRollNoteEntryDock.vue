<script setup lang="ts">
/**
 * Docked status + key-hint strip shown while keyboard Note Entry is on.
 * Chips are also buttons (mouse users can drive entry), and the chip for a
 * key you press lights up briefly so the shortcuts teach themselves.
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { keyAtTick } from '../../lib/tagRoll/keyMap'
import { keyChoiceById, vexKeySpec } from '../../lib/tagRoll/keySignature'
import { DURATION_GLYPH_SVG, DURATION_GLYPH_VIEWBOX } from '../../lib/tagRoll/durationGlyphs'
import { formatDurationBeats, formatMeasureBeat } from '../../lib/tagRoll/measureBeat'
import { resolveNoteEntryKey, type NoteEntryAction } from '../../lib/tagRoll/noteEntryKeys'
import type { EntryLetter } from '../../lib/tagRoll/noteEntry'
import { nearestDurationId } from '../../lib/tagRoll/snap'
import { isTypingTarget } from '../../lib/tagRoll/shortcuts'
import { useTagRollStore } from '../../stores/tagRoll'
import { usePreferencesStore } from '../../stores/preferences'

const props = defineProps<{
  /** Chord Walk / a dialog owns the keyboard — entry keys do nothing. */
  suspended?: boolean
}>()

const emit = defineEmits<{
  action: [action: NoteEntryAction]
  shortcuts: []
}>()

const store = useTagRollStore()
const prefs = usePreferencesStore()

const project = computed(() => store.current)
const collapsed = computed(() => prefs.tagRollNoteEntryDockCollapsed)

const activePart = computed(() => {
  const p = project.value
  if (!p) return null
  return p.parts.find((x) => x.id === p.view.activePartId) ?? p.parts[0] ?? null
})

const keyLabel = computed(() => {
  const p = project.value
  if (!p) return ''
  const k = keyAtTick(p.view.playheadTick, p.keyMarkers, {
    tonality: p.tonality,
    tonalityMode: p.tonalityMode,
    preferFlats: p.preferFlats,
  })
  const id = vexKeySpec(k.tonality, k.preferFlats, k.tonalityMode)
  return keyChoiceById(id)?.label ?? id
})

const positionLabel = computed(() => {
  const p = project.value
  return p ? formatMeasureBeat(p.view.playheadTick, p.timeSignature) : ''
})

const durationId = computed(() => nearestDurationId(store.addDurationTicks))
const durationSvg = computed(() => DURATION_GLYPH_SVG[durationId.value] ?? '')
const durationBeats = computed(() => {
  const p = project.value
  return p ? formatDurationBeats(store.addDurationTicks, p.timeSignature) : ''
})

const pending = computed(() => {
  const bits: string[] = []
  if (store.entryAccidental > 0) bits.push('♯ next')
  else if (store.entryAccidental < 0) bits.push('♭ next')
  const o = store.entryOctaveShift
  if (o) bits.push(`${o > 0 ? '+' : '−'}${Math.abs(o)} oct next`)
  return bits.join(' · ')
})

const LETTERS: EntryLetter[] = ['A', 'B', 'C', 'D', 'E', 'F', 'G']

/** Chip id lit by the last key pressed. */
const flash = ref<string | null>(null)
let flashTimer: number | null = null

function chipForAction(a: NoteEntryAction): string | null {
  switch (a.type) {
    case 'letter':
      return `letter-${a.letter}`
    case 'advance':
      return 'advance'
    case 'back':
      return 'back'
    case 'slot':
      return a.dir < 0 ? 'slot-prev' : 'slot-next'
    case 'measure':
      return a.dir < 0 ? 'slot-prev' : 'slot-next'
    case 'scale':
      return a.dir > 0 ? 'scale-up' : 'scale-down'
    case 'octave':
      return a.dir > 0 ? 'oct-up' : 'oct-down'
    case 'accidental':
      return a.delta > 0 ? 'acc-up' : 'acc-down'
    case 'exit':
      return 'exit'
    default:
      return null
  }
}

function onKey(e: KeyboardEvent): void {
  if (collapsed.value || props.suspended || isTypingTarget(e.target)) return
  const a = resolveNoteEntryKey(e, {
    active: true,
    readOnly: false,
    suspended: false,
    hasSelection: true,
    overlayOpen: false,
  })
  const id = a ? chipForAction(a) : null
  if (!id) {
    if (/^[1-6]$/.test(e.key)) light('length')
    return
  }
  light(id)
}

function light(id: string): void {
  flash.value = id
  if (flashTimer != null) window.clearTimeout(flashTimer)
  flashTimer = window.setTimeout(() => {
    flash.value = null
    flashTimer = null
  }, 220)
}

onMounted(() => window.addEventListener('keydown', onKey, true))
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey, true)
  if (flashTimer != null) window.clearTimeout(flashTimer)
})

function run(action: NoteEntryAction): void {
  emit('action', action)
}

function toggleCollapsed(): void {
  prefs.setTagRollNoteEntryDockCollapsed(!collapsed.value)
}
</script>

<template>
  <div
    class="dock"
    :class="{ collapsed }"
    role="region"
    aria-label="Note entry"
    :style="{ '--part-color': activePart?.color ?? 'var(--accent)' }"
  >
    <div class="head">
      <span
        class="badge"
        :class="{ paused: suspended }"
        :title="
          suspended
            ? 'Note entry keys are paused while Chords / Coach or a dialog is open'
            : 'Keyboard note entry is on — press N or Esc to leave'
        "
      >
        <span class="rec" aria-hidden="true" />
        {{ suspended ? 'NOTE ENTRY · PAUSED' : 'NOTE ENTRY' }}
      </span>
      <span v-if="activePart" class="part" :title="`Typing into ${activePart.name}`">
        <span class="chip-dot" aria-hidden="true" />
        {{ activePart.name }}
      </span>
      <template v-if="!collapsed">
        <span class="stat" title="Entering length (keys 1–6, [ ])">
          <svg
            class="glyph"
            :viewBox="DURATION_GLYPH_VIEWBOX"
            width="11"
            height="17"
            aria-hidden="true"
            v-html="durationSvg"
          />
          {{ durationBeats }} beat{{ durationBeats === '1' ? '' : 's' }}
        </span>
        <span class="stat" title="Key signature at the cursor">{{ keyLabel }}</span>
        <span class="stat" title="Cursor position (measure : beat)">m. {{ positionLabel }}</span>
        <span v-if="pending" class="stat pending" aria-live="polite">{{ pending }}</span>
      </template>
      <span class="grow" />
      <button
        type="button"
        class="icon-btn"
        title="Full keyboard shortcut list (?)"
        @mousedown.prevent
        @click="emit('shortcuts')"
      >
        ?
      </button>
      <button
        type="button"
        class="icon-btn"
        :title="collapsed ? 'Show key hints' : 'Hide key hints'"
        :aria-expanded="!collapsed"
        @mousedown.prevent
        @click="toggleCollapsed"
      >
        {{ collapsed ? '▴' : '▾' }}
      </button>
      <button
        type="button"
        class="icon-btn exit"
        :class="{ lit: flash === 'exit' }"
        title="Leave Note Entry (N or Esc)"
        @mousedown.prevent
        @click="run({ type: 'exit' })"
      >
        Done
      </button>
    </div>

    <div v-if="!collapsed" class="hints">
      <span class="hint" aria-label="Notes A to G">
        <span class="keys letters">
          <button
            v-for="l in LETTERS"
            :key="l"
            type="button"
            class="k"
            :class="{ lit: flash === `letter-${l}` }"
            :title="`Place ${l} at the cursor (key ${l})`"
            @mousedown.prevent
            @click="run({ type: 'letter', letter: l })"
          >{{ l }}</button>
        </span>
        note
      </span>
      <span class="hint">
        <button
          type="button"
          class="k wide"
          :class="{ lit: flash === 'advance' }"
          title="Next slot — or enter a rest on an empty slot (Tab)"
          @mousedown.prevent
          @click="run({ type: 'advance' })"
        >Tab</button>
        next / rest
      </span>
      <span class="hint">
        <button
          type="button"
          class="k wide"
          :class="{ lit: flash === 'back' }"
          title="Step back one slot (Shift+Tab)"
          @mousedown.prevent
          @click="run({ type: 'back' })"
        >⇧Tab</button>
        back
      </span>
      <span class="hint">
        <button
          type="button"
          class="k"
          :class="{ lit: flash === 'scale-up' }"
          title="Up a scale tone (↑)"
          @mousedown.prevent
          @click="run({ type: 'scale', dir: 1 })"
        >↑</button>
        <button
          type="button"
          class="k"
          :class="{ lit: flash === 'scale-down' }"
          title="Down a scale tone (↓)"
          @mousedown.prevent
          @click="run({ type: 'scale', dir: -1 })"
        >↓</button>
        scale
      </span>
      <span class="hint">
        <button
          type="button"
          class="k wide"
          :class="{ lit: flash === 'oct-up' }"
          title="Octave up (PgUp / Ctrl+↑)"
          @mousedown.prevent
          @click="run({ type: 'octave', dir: 1 })"
        >PgUp</button>
        <button
          type="button"
          class="k wide"
          :class="{ lit: flash === 'oct-down' }"
          title="Octave down (PgDn / Ctrl+↓)"
          @mousedown.prevent
          @click="run({ type: 'octave', dir: -1 })"
        >PgDn</button>
        octave
      </span>
      <span class="hint">
        <button
          type="button"
          class="k"
          :class="{ lit: flash === 'slot-prev' }"
          title="Previous slot — type a letter to overwrite (←). Shift+← = measure"
          @mousedown.prevent
          @click="run({ type: 'slot', dir: -1 })"
        >←</button>
        <button
          type="button"
          class="k"
          :class="{ lit: flash === 'slot-next' }"
          title="Next slot — type a letter to overwrite (→). Shift+→ = measure"
          @mousedown.prevent
          @click="run({ type: 'slot', dir: 1 })"
        >→</button>
        slot
      </span>
      <span class="hint">
        <button
          type="button"
          class="k"
          :class="{ lit: flash === 'acc-up' }"
          title="Sharp (+): raise the note a semitone, or arm for the next letter"
          @mousedown.prevent
          @click="run({ type: 'accidental', delta: 1 })"
        >♯</button>
        <button
          type="button"
          class="k"
          :class="{ lit: flash === 'acc-down' }"
          title="Flat (−): lower the note a semitone, or arm for the next letter"
          @mousedown.prevent
          @click="run({ type: 'accidental', delta: -1 })"
        >♭</button>
        +/−
      </span>
      <span class="hint">
        <span class="k static" :class="{ lit: flash === 'length' }">1–6</span>
        length
      </span>
      <span class="hint">
        <span class="k static">Alt+T/L/R/B</span>
        part
      </span>
    </div>
  </div>
</template>

<style scoped>
.dock {
  flex: 0 0 auto;
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  padding: 0.35rem 0.6rem;
  border-top: 2px solid var(--part-color);
  background: color-mix(in srgb, var(--surface) 90%, var(--part-color) 10%);
  font-size: 0.78rem;
  color: var(--text);
}
.head,
.hints {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem 0.7rem;
  min-width: 0;
}
.badge {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.12rem 0.5rem;
  border-radius: 999px;
  background: var(--part-color);
  color: #fff;
  font-weight: 800;
  font-size: 0.7rem;
  letter-spacing: 0.06em;
}
.badge.paused {
  opacity: 0.6;
}
.rec {
  width: 0.5rem;
  height: 0.5rem;
  border-radius: 50%;
  background: #fff;
  animation: entry-pulse 1.6s ease-in-out infinite;
}
@keyframes entry-pulse {
  50% {
    opacity: 0.35;
  }
}
@media (prefers-reduced-motion: reduce) {
  .rec {
    animation: none;
  }
}
.part {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  font-weight: 750;
}
.chip-dot {
  width: 0.6rem;
  height: 0.6rem;
  border-radius: 50%;
  background: var(--part-color);
}
.stat {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  color: var(--muted);
  font-weight: 650;
  white-space: nowrap;
}
.stat.pending {
  color: var(--accent);
  font-weight: 800;
}
.glyph {
  color: var(--text);
  overflow: visible;
}
.grow {
  flex: 1;
}
.icon-btn {
  border: 1px solid var(--border);
  border-radius: 6px;
  background: var(--surface);
  color: var(--text);
  font: inherit;
  font-size: 0.72rem;
  font-weight: 700;
  padding: 0.12rem 0.45rem;
  cursor: pointer;
}
.icon-btn.exit {
  border-color: color-mix(in srgb, var(--part-color) 55%, var(--border));
}
.hint {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  color: var(--muted);
  white-space: nowrap;
}
.keys {
  display: inline-flex;
  gap: 0.1rem;
}
.k {
  min-width: 1.35rem;
  padding: 0.1rem 0.3rem;
  border: 1px solid var(--border);
  border-bottom-width: 2px;
  border-radius: 5px;
  background: var(--surface);
  color: var(--text);
  font: inherit;
  font-size: 0.72rem;
  font-weight: 750;
  line-height: 1.2;
  text-align: center;
  cursor: pointer;
}
.k.static {
  cursor: default;
}
.k.wide {
  padding-inline: 0.4rem;
}
.k:hover:not(.static),
.icon-btn:hover {
  border-color: var(--part-color);
}
.k.lit,
.icon-btn.lit {
  background: var(--part-color);
  border-color: var(--part-color);
  color: #fff;
  transform: translateY(1px);
}
</style>
