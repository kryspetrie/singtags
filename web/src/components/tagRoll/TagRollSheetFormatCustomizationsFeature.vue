<script setup lang="ts">
import type { TagRollProject } from '../../lib/tagRoll/types'
import { tagRollTip } from '../../lib/tagRoll/shortcuts'
import { useTagRollStore } from '../../stores/tagRoll'

defineProps<{
  project: TagRollProject
  customizationCounts: {
    chords: number
    lyrics: number
    rests: number
    expr: number
    measureLayout: number
    measures: number
    total: boolean
  }
  hasLayoutOverrides: boolean
  selectedSorted: number[]
  getMarkSelection?: () => unknown
}>()

const emit = defineEmits<{
  'reset-all-overrides': []
  'reset-selected-mark-dock': []
  'reset-selected-section': []
}>()

const store = useTagRollStore()
</script>

<template>
  <div class="group-body">
<p class="page-hint">
  Dragging marks, lyrics, or rests in Edit layout customizes their home measure
  (shown on the Layout lane). Reset a class below, or delete a lane box to clear
  that measure’s overrides.
</p>
<div class="custom-reset-list">
  <button
    type="button"
    class="btn btn-ghost custom-reset-btn"
    :disabled="!customizationCounts.chords"
    :title="tagRollTip('Clear all per-chord mark dx/dy overrides')"
    @click="store.resetSheetChordMarkOffsets()"
  >
    Reset chord marks
    <span v-if="customizationCounts.chords" class="muted">
      ({{ customizationCounts.chords }})
    </span>
  </button>
  <button
    type="button"
    class="btn btn-ghost custom-reset-btn"
    :disabled="!customizationCounts.lyrics"
    :title="tagRollTip('Clear all per-syllable lyric dx/dy overrides')"
    @click="store.resetSheetLyricMarkOffsets()"
  >
    Reset lyric syllables
    <span v-if="customizationCounts.lyrics" class="muted">
      ({{ customizationCounts.lyrics }})
    </span>
  </button>
  <button
    type="button"
    class="btn btn-ghost custom-reset-btn"
    :disabled="!customizationCounts.rests"
    :title="tagRollTip('Clear all rest staff-degree overrides')"
    @click="store.resetSheetRestLayouts()"
  >
    Reset rest positions
    <span v-if="customizationCounts.rests" class="muted">
      ({{ customizationCounts.rests }})
    </span>
  </button>
  <button
    type="button"
    class="btn btn-ghost custom-reset-btn"
    :disabled="!customizationCounts.expr"
    :title="tagRollTip('Clear tempo / fermata / rit layout nudges')"
    @click="store.resetSheetExprMarkLayouts()"
  >
    Reset tempo &amp; expression marks
    <span v-if="customizationCounts.expr" class="muted">
      ({{ customizationCounts.expr }})
    </span>
  </button>
  <button
    type="button"
    class="btn btn-ghost custom-reset-btn"
    :disabled="!customizationCounts.measureLayout"
    :title="tagRollTip('Clear per-measure Chord/Expr Y and packing patches')"
    @click="store.resetSheetMeasureLayoutAll()"
  >
    Reset measure sections
    <span v-if="customizationCounts.measureLayout" class="muted">
      ({{ customizationCounts.measureLayout }})
    </span>
  </button>
  <button
    type="button"
    class="btn custom-reset-btn"
    :disabled="!customizationCounts.total && !hasLayoutOverrides"
    :title="tagRollTip('Clear every mark, lyric, rest, and measure-section override')"
    @click="emit('reset-all-overrides')"
  >
    Reset all layout overrides
  </button>
</div>
<div class="foot-actions" style="margin-top: 0.75rem">
  <button
    type="button"
    class="btn btn-ghost"
    :disabled="!(getMarkSelection?.() ?? null)"
    :title="tagRollTip('Clear the currently selected mark only')"
    @click="emit('reset-selected-mark-dock')"
  >
    Reset selected mark
  </button>
  <button
    type="button"
    class="btn btn-ghost"
    :disabled="!selectedSorted.length"
    :title="tagRollTip('Clear all customizations in the selected Layout measures')"
    @click="emit('reset-selected-section')"
  >
    Reset selected measures
  </button>
</div>
  </div>
</template>

<style scoped src="./sheetFormatFeatureStyles.css"></style>
