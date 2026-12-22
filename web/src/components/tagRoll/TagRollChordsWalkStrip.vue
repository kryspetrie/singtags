<script setup lang="ts">
/**
 * Chords dock walk strip: where you are among chord moments, neighbouring
 * chords to jump to, empty count, and walk prefs. Keyboard hints live in the
 * Chord Walk overlay bar (TagRollChordsWalkDock), like Note Entry.
 */
import { computed } from 'vue'
import UiSwitch from '../UiSwitch.vue'
import { walkMomentLabel } from '../../composables/useChordsWalk'
import type { WalkMoment } from '../../lib/tagRoll/chordWalkMoments'
import { tipByShortcutId, tagRollTip } from '../../lib/tagRoll/shortcuts'

const props = defineProps<{
  index: number
  total: number
  current: WalkMoment | null
  prev: WalkMoment | null
  next: WalkMoment | null
  /** Moments with no Sketch chord yet (Detected guesses + bare melody). */
  empty: number
  preferFlats: boolean
  /** Ticks per measure — turns a moment start into "m.7". */
  measureTicks: number
  /** Brief hear when the walk lands on a moment. */
  hear: boolean
  /** Realized stack label at the current moment, when notes already name a chord. */
  soundingLabel?: string | null
  /** Unapplied picks still waiting for Apply all / Reset all. */
  draftCount?: number
}>()

const emit = defineEmits<{
  step: [dir: -1 | 1]
  jump: [moment: WalkMoment]
  nextEmpty: []
  'update:hear': [on: boolean]
}>()

function measureOf(m: WalkMoment): number {
  return Math.floor(m.startTick / Math.max(1, props.measureTicks)) + 1
}

function chipLabel(m: WalkMoment | null): string {
  if (!m) return '—'
  return `m.${measureOf(m)} ${walkMomentLabel(m, props.preferFlats)}`
}

const kindLabel = computed(() => {
  if (props.soundingLabel) return 'Stack'
  const m = props.current
  if (!m) return ''
  if (m.kind === 'sketch') return 'Sketch'
  if (m.kind === 'detected') return 'Detected'
  return 'No chord'
})

const currentChordLabel = computed(() => {
  if (props.soundingLabel) return props.soundingLabel
  return props.current ? walkMomentLabel(props.current, props.preferFlats) : ''
})

const positionText = computed(() => {
  if (!props.total) return 'No chord moments yet'
  if (!props.current) return `${props.total} moments`
  return `${props.index + 1} / ${props.total}`
})

</script>

<template>
  <section class="walk" aria-label="Chord walk">
    <button
      type="button"
      class="nav-btn prev"
      :disabled="!prev"
      :title="
        prev
          ? tagRollTip(
              `Previous moment — ${chipLabel(prev)}`,
              '← / Shift+Tab',
            )
          : 'Start of the piece'
      "
      @click="prev ? emit('jump', prev) : emit('step', -1)"
    >
      <span aria-hidden="true">‹</span>
    </button>

    <div class="body">
      <div class="here" aria-live="polite">
        <strong class="pos">{{ positionText }}</strong>
        <span v-if="current" class="now" :class="soundingLabel ? 'stack' : current.kind">
          m.{{ measureOf(current) }} {{ currentChordLabel }}
          <span class="kind">· {{ kindLabel }}</span>
        </span>
      </div>

      <div class="footer">
        <button
          type="button"
          class="empty"
          :disabled="!empty"
          :title="tipByShortcutId('chord-walk-empty')"
          @click="emit('nextEmpty')"
        >{{ empty ? `${empty} empty` : 'Filled' }}</button>
        <span v-if="draftCount" class="drafts">{{ draftCount }} draft{{ draftCount === 1 ? '' : 's' }}</span>
        <div class="opts" role="group" aria-label="Walk options">
          <div
            class="opt"
            :class="{ on: hear }"
            title="Briefly sound the chord when you step onto a moment"
          >
            <span>Hear</span>
            <UiSwitch
              :model-value="hear"
              aria-label="Hear as I walk"
              @update:model-value="emit('update:hear', $event)"
            />
          </div>
        </div>
      </div>
    </div>

    <button
      type="button"
      class="nav-btn next"
      :disabled="!next"
      :title="
        next
          ? tipByShortcutId(
              'chord-walk-moment-next',
              `Next moment — ${chipLabel(next)} (no write)`,
            )
          : 'End of the piece'
      "
      @click="next ? emit('jump', next) : emit('step', 1)"
    >
      <span aria-hidden="true">›</span>
    </button>
  </section>
</template>

<style scoped>
.walk {
  display: grid;
  grid-template-columns: 2.1rem minmax(0, 1fr) 2.1rem;
  align-items: stretch;
  min-height: 4.25rem;
  border: 1px solid color-mix(in srgb, var(--border) 80%, transparent);
  border-radius: 10px;
  background: color-mix(in srgb, var(--bg) 55%, var(--surface));
  overflow: hidden;
}
.nav-btn {
  margin: 0;
  padding: 0;
  border: none;
  background: color-mix(in srgb, var(--surface) 80%, var(--bg));
  color: var(--text);
  font: inherit;
  font-size: 1.15rem;
  font-weight: 700;
  line-height: 1;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  align-self: stretch;
  min-height: 100%;
}
.nav-btn.prev {
  border-right: 1px solid color-mix(in srgb, var(--border) 80%, transparent);
}
.nav-btn.next {
  border-left: 1px solid color-mix(in srgb, var(--border) 80%, transparent);
}
.nav-btn:hover:not(:disabled) {
  background: color-mix(in srgb, var(--accent) 12%, var(--surface));
}
.nav-btn:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}
.body {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 0.3rem;
  min-width: 0;
  padding: 0.4rem 0.5rem;
}
.here {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.05rem;
  text-align: center;
  min-width: 0;
}
.pos {
  font-size: 0.78rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}
.now {
  font-size: 0.72rem;
  color: var(--muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 100%;
}
.now.sketch,
.now.stack {
  color: var(--accent);
}
.kind {
  font-weight: 500;
}
.footer {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.45rem 0.65rem;
  flex-wrap: wrap;
}
.empty {
  min-height: 1.45rem;
  padding: 0.05rem 0.4rem;
  border-radius: 6px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--muted);
  font: inherit;
  font-size: 0.7rem;
  font-weight: 650;
  cursor: pointer;
  white-space: nowrap;
}
.drafts {
  font-size: 0.7rem;
  font-weight: 650;
  color: var(--accent);
}
.empty:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.opts {
  display: inline-flex;
  align-items: center;
  gap: 0.55rem;
  flex-wrap: wrap;
}
.opt {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  font-size: 0.7rem;
  font-weight: 650;
  color: var(--muted);
  white-space: nowrap;
}
.opt.on {
  color: var(--text);
}
.opt :deep(.ui-switch) {
  width: 2.1rem;
  height: 1.2rem;
}
.opt :deep(.ui-switch::after) {
  width: calc(1.2rem - 5px);
  height: calc(1.2rem - 5px);
}
.opt :deep(.ui-switch.on::after) {
  transform: translateX(0.9rem);
}
</style>
