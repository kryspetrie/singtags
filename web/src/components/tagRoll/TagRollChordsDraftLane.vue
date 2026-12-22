<script setup lang="ts">
/**
 * Timeline of unapplied Chords-session drafts. Shown only while Chords is
 * open; closes when no drafts remain. Apply one / all, or hear the original
 * without dropping the draft.
 */
import { computed } from 'vue'
import TagRollBottomLaneShell from './TagRollBottomLaneShell.vue'
import { chordsSessionDrafts } from '../../composables/useChordsSession'
import { dirtyChordsSessionDrafts } from '../../lib/tagRoll/chordsSessionDraft'
import { stripSegW, stripSegX } from '../../lib/tagRoll/harmonyStripGestures'
import { sketchLabel } from '../../lib/tagRoll/harmonySketch'
import { useTagRollStore } from '../../stores/tagRoll'
import type { ChordsSessionDraft } from '../../lib/tagRoll/chordsSessionDraft'
import type { TagRollProject } from '../../lib/tagRoll/types'

const props = defineProps<{
  project: TagRollProject
  leftGutterPx?: number
  blocked?: boolean
}>()

const emit = defineEmits<{
  apply: [momentId: string]
  reset: [momentId: string]
  toggle: [momentId: string]
  applyAll: []
  resetAll: []
}>()

const store = useTagRollStore()
const drafts = computed(() => dirtyChordsSessionDrafts(chordsSessionDrafts.value))

function cellStyle(d: ChordsSessionDraft) {
  const x = stripSegX(d.startTick, props.project.view.scrollX, props.project.view.cellW, props.project.ppq)
  const w = stripSegW(d.startTick, d.endTick, props.project.view.cellW, props.project.ppq)
  return { transform: `translate3d(${x}px, 0, 0)`, width: `${w}px` }
}

function labelOf(d: ChordsSessionDraft): string {
  return sketchLabel(
    d,
    props.project.preferFlats,
    props.project.tonality,
    props.project.tonalityMode ?? 'major',
  )
}

function jump(d: ChordsSessionDraft): void {
  store.setPlayheadTick(d.startTick, { snap: false })
  if (d.melodyNoteId) store.selectNote(d.melodyNoteId)
  store.selectSketchSpans(d.spanId ? [d.spanId] : [])
}
</script>

<template>
  <TagRollBottomLaneShell
    v-if="drafts.length"
    label="Drafts"
    density="compact"
    :left-gutter-px="leftGutterPx"
    :class="{ blocked }"
  >
    <template #gutter>
      <button type="button" class="lane-btn primary" @click="emit('applyAll')">Apply all</button>
      <button type="button" class="lane-btn" @click="emit('resetAll')">Reset all</button>
      <p v-if="blocked" class="need" role="status">Apply or reset to close</p>
    </template>
    <div class="track" aria-label="Unapplied chord drafts">
      <div
        v-for="d in drafts"
        :key="d.momentId"
        class="cell"
        :class="{ off: d.auditionOff }"
        :style="cellStyle(d)"
      >
        <button
          type="button"
          class="lab"
          :title="d.auditionOff ? `Original at this moment — draft ${labelOf(d)} still kept` : `Draft ${labelOf(d)} — jump here`"
          @click="jump(d)"
        >{{ d.auditionOff ? 'Original' : labelOf(d) }}</button>
        <div class="acts">
          <button
            type="button"
            class="mini"
            :title="d.auditionOff ? 'Hear this draft again' : 'Hear the original chord for this moment'"
            @click="emit('toggle', d.momentId)"
          >{{ d.auditionOff ? 'Draft' : 'Original' }}</button>
          <button
            type="button"
            class="mini apply"
            title="Apply this draft"
            @click="emit('apply', d.momentId)"
          >Apply</button>
          <button
            type="button"
            class="mini"
            title="Reset this draft stack to the original chord"
            @click="emit('reset', d.momentId)"
          >Reset</button>
        </div>
      </div>
    </div>
  </TagRollBottomLaneShell>
</template>

<style scoped>
.lane-btn {
  width: 100%;
  max-width: 100%;
  padding: 0.1rem 0.2rem;
  min-height: 1.25rem;
  border: 1px solid var(--border);
  border-radius: 5px;
  background: var(--surface);
  color: var(--text);
  font: inherit;
  font-size: 0.62rem;
  font-weight: 700;
  cursor: pointer;
}
.lane-btn.primary {
  background: color-mix(in srgb, var(--accent) 18%, var(--surface));
  border-color: color-mix(in srgb, var(--accent) 45%, var(--border));
}
.need {
  margin: 0;
  font-size: 0.58rem;
  font-weight: 650;
  color: var(--accent);
  text-align: center;
  line-height: 1.15;
}
.track {
  position: relative;
  flex: 1 1 auto;
  min-height: 52px;
  overflow: hidden;
  margin: 0.12rem 0.12rem 0.12rem 0;
  border-radius: 8px;
  background: color-mix(in srgb, var(--bg, var(--surface)) 55%, var(--surface));
}
.cell {
  position: absolute;
  top: 3px;
  bottom: 3px;
  display: flex;
  flex-direction: column;
  align-items: stretch;
  overflow: hidden;
  border: 1px solid color-mix(in srgb, var(--accent) 45%, var(--border));
  border-radius: 6px;
  background: color-mix(in srgb, var(--accent) 14%, var(--surface));
}
.acts {
  display: flex;
  flex: 0 0 auto;
  min-width: 0;
}
.cell.off {
  border-style: dashed;
  background: color-mix(in srgb, var(--muted) 12%, var(--surface));
}
.lab,
.mini {
  margin: 0;
  border: none;
  background: transparent;
  color: var(--text);
  font: inherit;
  cursor: pointer;
}
.lab {
  flex: 1 1 auto;
  min-width: 0;
  padding: 0.05rem 0.3rem 0;
  font-size: 0.7rem;
  font-weight: 700;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  text-align: left;
}
.mini {
  flex: 1 1 0;
  min-width: 0;
  padding: 0.08rem 0.12rem;
  font-size: 0.55rem;
  font-weight: 700;
  color: var(--muted);
  border-top: 1px solid color-mix(in srgb, var(--border) 80%, transparent);
  border-left: 1px solid color-mix(in srgb, var(--border) 80%, transparent);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.mini:first-child {
  border-left: none;
}
.mini.apply {
  color: var(--accent);
}
</style>
