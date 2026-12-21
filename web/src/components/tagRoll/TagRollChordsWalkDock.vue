<script setup lang="ts">
/**
 * Overlay key-hint bar while the Chords dock is open — same role as
 * TagRollNoteEntryDock for Note Entry. Chips are buttons (mouse) and light up
 * briefly when you press the matching key.
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import {
  matchChordWalkKey,
  type ChordWalkAction,
} from '../../lib/arranging/chordWalkKeys'
import { isTypingTarget } from '../../lib/tagRoll/shortcuts'
import { usePreferencesStore } from '../../stores/preferences'

const props = defineProps<{
  /** e.g. "Chord 12 / 48 · m.7" */
  status?: string
  /** e.g. "Gm7 · Sketch" */
  chordLabel?: string
  /** Moments still without a Sketch chord. */
  empty?: number
}>()

const emit = defineEmits<{
  action: [action: ChordWalkAction]
  shortcuts: []
  close: []
}>()

const prefs = usePreferencesStore()
const collapsed = computed(() => prefs.tagRollChordWalkDockCollapsed)

/** Chip id lit by the last key pressed. */
const flash = ref<string | null>(null)
let flashTimer: number | null = null

type Hint = {
  id: string
  keys: string
  what: string
  action: ChordWalkAction
  wide?: boolean
}

/** Parallel to Note Entry dock: Tab/⇧Tab advance the pass; ←→ family steps. */
const HINTS: Hint[] = [
  { id: 'applyNext', keys: 'Tab', what: 'next', action: 'applyNext', wide: true },
  { id: 'prevMoment', keys: '⇧Tab', what: 'back', action: 'prevMoment', wide: true },
  { id: 'skipPrev', keys: 'Alt+←', what: 'step', action: 'prevMoment', wide: true },
  { id: 'skipNext', keys: 'Alt+→', what: '', action: 'nextMoment', wide: true },
  { id: 'measurePrev', keys: '⇧←', what: 'measure', action: 'prevMeasure', wide: true },
  { id: 'measureNext', keys: '⇧→', what: '', action: 'nextMeasure', wide: true },
  { id: 'prevSuggest', keys: '↑', what: 'chord', action: 'prevSuggest' },
  { id: 'nextSuggest', keys: '↓', what: '', action: 'nextSuggest' },
  { id: 'prevVoicing', keys: '[', what: 'inv', action: 'prevVoicing' },
  { id: 'nextVoicing', keys: ']', what: '', action: 'nextVoicing' },
  { id: 'rootUp', keys: '+', what: 'root', action: 'rootUp' },
  { id: 'rootDown', keys: '−', what: '', action: 'rootDown' },
  { id: 'prevQuality', keys: ';', what: 'quality', action: 'prevQuality' },
  { id: 'nextQuality', keys: "'", what: '', action: 'nextQuality' },
  { id: 'ditto', keys: 'D', what: 'ditto', action: 'ditto' },
  { id: 'nextEmpty', keys: 'Q', what: 'empty', action: 'nextEmpty' },
  { id: 'apply', keys: 'F', what: 'apply', action: 'apply' },
  { id: 'hear', keys: 'H', what: 'hear', action: 'hear' },
  { id: 'adoptDetected', keys: '⌃↵', what: 'adopt', action: 'adoptDetected', wide: true },
]

function chipForAction(a: ChordWalkAction, e?: KeyboardEvent): string | null {
  switch (a) {
    case 'applyNext':
      return 'applyNext'
    case 'prevMoment':
      return e?.altKey ? 'skipPrev' : 'prevMoment'
    case 'nextMoment':
      return 'skipNext'
    case 'prevSuggest':
      return 'prevSuggest'
    case 'nextSuggest':
      return 'nextSuggest'
    case 'prevVoicing':
      return 'prevVoicing'
    case 'nextVoicing':
      return 'nextVoicing'
    case 'rootUp':
      return 'rootUp'
    case 'rootDown':
      return 'rootDown'
    case 'prevQuality':
      return 'prevQuality'
    case 'nextQuality':
      return 'nextQuality'
    case 'ditto':
      return 'ditto'
    case 'nextEmpty':
      return 'nextEmpty'
    case 'apply':
      return 'apply'
    case 'hear':
      return 'hear'
    case 'adoptDetected':
      return 'adoptDetected'
    case 'prevMeasure':
      return 'measurePrev'
    case 'nextMeasure':
      return 'measureNext'
    default:
      return null
  }
}

function light(id: string): void {
  flash.value = id
  if (flashTimer != null) window.clearTimeout(flashTimer)
  flashTimer = window.setTimeout(() => {
    flash.value = null
    flashTimer = null
  }, 220)
}

function onKey(e: KeyboardEvent): void {
  if (collapsed.value || isTypingTarget(e.target)) return
  const walk = matchChordWalkKey({
    chordWalkActive: true,
    chordsPanel: true,
    typingTarget: false,
    rolesAssignActive: false,
    shiftKey: e.shiftKey,
    altKey: e.altKey,
    ctrlKey: e.ctrlKey || e.metaKey,
    key: e.key,
  })
  if (!walk) return
  const id = chipForAction(walk, e)
  if (id) light(id)
}

onMounted(() => window.addEventListener('keydown', onKey, true))
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey, true)
  if (flashTimer != null) window.clearTimeout(flashTimer)
})

function run(action: ChordWalkAction, chipId: string): void {
  light(chipId)
  emit('action', action)
}

function toggleCollapsed(): void {
  prefs.setTagRollChordWalkDockCollapsed(!collapsed.value)
}

/** Group consecutive hints that share a trailing label (↑↓ chord, etc.). */
const hintGroups = computed(() => {
  const groups: { label: string; chips: Hint[] }[] = []
  let cur: { label: string; chips: Hint[] } | null = null
  for (const h of HINTS) {
    if (h.what) {
      cur = { label: h.what, chips: [h] }
      groups.push(cur)
    } else if (cur) {
      cur.chips.push(h)
    } else {
      groups.push({ label: '', chips: [h] })
      cur = null
    }
  }
  return groups
})
</script>

<template>
  <div
    class="dock"
    :class="{ collapsed }"
    role="region"
    aria-label="Chord walk"
  >
    <div class="head">
      <span
        class="badge"
        title="Keyboard chord pass — Tab advances (apply + next), like Note Entry; plain ←/→ still move notes"
      >
        <span class="rec" aria-hidden="true" />
        CHORD WALK
      </span>
      <template v-if="!collapsed">
        <span v-if="status" class="stat" title="Current chord moment">{{ status }}</span>
        <span v-if="chordLabel" class="stat chord" title="Chord under the cursor">{{ chordLabel }}</span>
        <span
          v-if="empty != null"
          class="stat"
          :class="{ pending: empty > 0 }"
          :title="empty ? `${empty} moments still need a Sketch chord` : 'Every moment has a Sketch chord'"
        >{{ empty ? `${empty} empty` : 'All set' }}</span>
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
        title="Close Chords"
        @mousedown.prevent
        @click="emit('close')"
      >
        Done
      </button>
    </div>

    <div v-if="!collapsed" class="hints">
      <span v-for="(g, i) in hintGroups" :key="i" class="hint">
        <span class="keys">
          <button
            v-for="h in g.chips"
            :key="h.id"
            type="button"
            class="k"
            :class="{ lit: flash === h.id, wide: h.wide }"
            :title="`${h.what || g.label} (${h.keys})`"
            @mousedown.prevent
            @click="run(h.action, h.id)"
          >{{ h.keys }}</button>
        </span>
        <template v-if="g.label">{{ g.label }}</template>
      </span>
      <span class="hint">
        <span class="k static" :class="{ lit: flash === 'measurePrev' || flash === 'measureNext' }">⇧←→</span>
        measure
      </span>
      <span class="hint">
        <span class="k static">←→</span>
        notes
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
  border-top: 2px solid var(--accent);
  background: color-mix(in srgb, var(--surface) 90%, var(--accent) 10%);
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
  background: var(--accent);
  color: #fff;
  font-weight: 800;
  font-size: 0.7rem;
  letter-spacing: 0.06em;
}
.rec {
  width: 0.5rem;
  height: 0.5rem;
  border-radius: 50%;
  background: #fff;
  animation: walk-pulse 1.6s ease-in-out infinite;
}
@keyframes walk-pulse {
  50% {
    opacity: 0.35;
  }
}
@media (prefers-reduced-motion: reduce) {
  .rec {
    animation: none;
  }
}
.stat {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  color: var(--muted);
  font-weight: 650;
  white-space: nowrap;
}
.stat.chord {
  color: var(--text);
  font-weight: 750;
}
.stat.pending {
  color: var(--accent);
  font-weight: 800;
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
  border-color: color-mix(in srgb, var(--accent) 55%, var(--border));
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
  border-color: var(--accent);
}
.k.lit,
.icon-btn.lit {
  background: var(--accent);
  border-color: var(--accent);
  color: #fff;
  transform: translateY(1px);
}
</style>
