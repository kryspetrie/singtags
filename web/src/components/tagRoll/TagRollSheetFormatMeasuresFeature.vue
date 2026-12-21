<script setup lang="ts">
import { computed } from 'vue'
import type { TagRollProject } from '../../lib/tagRoll/types'
import {
  TAG_ROLL_SHEET_ZOOM_MAX,
  TAG_ROLL_SHEET_ZOOM_MIN,
} from '../../lib/tagRoll/types'
import {
  SHEET_MEASURE_SCALE_MAX,
  SHEET_MEASURE_SCALE_MIN,
  SHEET_MIN_BAR_MAX,
  SHEET_MIN_BAR_MIN,
} from '../../lib/tagRoll/sheetFormat'
import { tagRollTip } from '../../lib/tagRoll/shortcuts'
import { useTagRollStore } from '../../stores/tagRoll'
import {
  numInput,
  pct,
  type SheetFormatNumField,
} from './sheetFormatPanelHelpers'

const props = defineProps<{ project: TagRollProject }>()
const store = useTagRollStore()
const sizing = computed(() => props.project.view.sheetMeasureSizing ?? 'dynamic')
const isEqual = computed(() => sizing.value === 'equal')
const isDynamic = computed(() => sizing.value === 'dynamic')

function onNumInput(name: SheetFormatNumField, e: Event): void {
  numInput(store, name, e)
}
</script>

<template>
  <div class="group-body">
<div class="segment" role="group" aria-label="Measure sizing">
  <button
    type="button"
    class="seg-btn"
    :class="{ on: isEqual }"
    :aria-pressed="isEqual"
    @click="store.setSheetMeasureSizing('equal')"
  >
    Equal
  </button>
  <button
    type="button"
    class="seg-btn"
    :class="{ on: isDynamic }"
    :aria-pressed="isDynamic"
    @click="store.setSheetMeasureSizing('dynamic')"
  >
    Dynamic
  </button>
</div>
<p class="page-hint">
  {{ isDynamic ? 'Sparse bars shrink; busy bars grow.' : 'Every bar the same beat-proportional width.' }}
</p>
<label
  class="toggle-row"
  :class="{ on: project.view.sheetFullJustify !== false }"
  :title="tagRollTip('Page layout: stretch each system to the left/right margins')"
>
  <span class="toggle-title">Full justify</span>
  <input
    type="checkbox"
    :checked="project.view.sheetFullJustify !== false"
    @change="store.patchView({ sheetFullJustify: ($event.target as HTMLInputElement).checked })"
  />
</label>
<label
  class="slider-row"
  :title="tagRollTip('Scale all measure widths (complements Size)')"
>
  <span class="slider-label">Bar width</span>
  <span class="slider-val">{{ pct(project.view.sheetMeasureScale ?? 1) }}</span>
  <input
    type="range"
    class="slider"
    :min="SHEET_MEASURE_SCALE_MIN"
    :max="SHEET_MEASURE_SCALE_MAX"
    step="0.05"
    :value="project.view.sheetMeasureScale ?? 1"
    @input="onNumInput('sheetMeasureScale', $event)"
  />
</label>
<label
  v-if="isDynamic"
  class="slider-row"
  :title="tagRollTip('Extra room per rhythmic column')"
>
  <span class="slider-label">Note spacing</span>
  <span class="slider-val">{{ pct(project.view.sheetNoteSpacing ?? 1) }}</span>
  <input
    type="range"
    class="slider"
    :min="SHEET_MEASURE_SCALE_MIN"
    :max="SHEET_MEASURE_SCALE_MAX"
    step="0.05"
    :value="project.view.sheetNoteSpacing ?? 1"
    @input="onNumInput('sheetNoteSpacing', $event)"
  />
</label>
<label
  class="slider-row"
  :title="tagRollTip('Floor width so short bars stay readable')"
>
  <span class="slider-label">Min bar width</span>
  <span class="slider-val">{{ pct(project.view.sheetMinBarWidth ?? 1) }}</span>
  <input
    type="range"
    class="slider"
    :min="SHEET_MIN_BAR_MIN"
    :max="SHEET_MIN_BAR_MAX"
    step="0.05"
    :value="project.view.sheetMinBarWidth ?? 1"
    @input="onNumInput('sheetMinBarWidth', $event)"
  />
</label>
<label
  class="slider-row"
  :title="tagRollTip('Horizontal density (px per beat). Display % zoom is separate (toolbar / W). Ctrl+wheel also adjusts this.')"
>
  <span class="slider-label">Bar density</span>
  <span class="slider-val">{{ Math.round(project.view.sheetZoom ?? 40) }}</span>
  <input
    type="range"
    class="slider"
    :min="TAG_ROLL_SHEET_ZOOM_MIN"
    :max="TAG_ROLL_SHEET_ZOOM_MAX"
    step="1"
    :value="project.view.sheetZoom ?? 40"
    @input="store.setSheetZoom(Number(($event.target as HTMLInputElement).value))"
  />
</label>
  </div>
</template>

<style scoped src="./sheetFormatFeatureStyles.css"></style>
