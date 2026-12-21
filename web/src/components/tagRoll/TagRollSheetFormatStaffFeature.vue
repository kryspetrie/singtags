<script setup lang="ts">
import { computed } from 'vue'
import type { TagRollProject } from '../../lib/tagRoll/types'
import {
  SHEET_BOTTOM_MARGIN_MAX,
  SHEET_BOTTOM_MARGIN_MIN,
  SHEET_CLEF_GUTTER_MAX,
  SHEET_CLEF_GUTTER_MIN,
  SHEET_STAVE_GAP_FINE_MAX,
  SHEET_STAVE_GAP_FINE_MIN,
  SHEET_SYSTEM_GAP_MAX,
  SHEET_SYSTEM_GAP_MIN,
} from '../../lib/tagRoll/sheetFormat'
import { tagRollTip } from '../../lib/tagRoll/shortcuts'
import { useTagRollStore } from '../../stores/tagRoll'
import {
  numInput,
  onStaveGap,
  pct,
  type SheetFormatNumField,
} from './sheetFormatPanelHelpers'

const props = defineProps<{ project: TagRollProject }>()
const store = useTagRollStore()
const isPage = computed(() => (props.project.view.sheetLayout ?? 'continuous') === 'page')

function onNumInput(name: SheetFormatNumField, e: Event): void {
  numInput(store, name, e)
}
function onStaveGapEv(e: Event): void {
  onStaveGap(store, e)
}
</script>

<template>
  <div class="group-body">
<label class="inline-row">
  <span>Clef preset</span>
  <select
    class="sel"
    :value="project.view.sheetStaveGap ?? 'tight'"
    @change="onStaveGapEv"
  >
    <option value="tight">Tight</option>
    <option value="normal">Normal</option>
    <option value="wide">Wide</option>
  </select>
</label>
<label
  class="slider-row"
  :title="tagRollTip('Space between treble and bass clefs on the grand staff')"
>
  <span class="slider-label">Between clefs</span>
  <span class="slider-val">{{ pct(project.view.sheetStaveGapFine ?? 1) }}</span>
  <input
    type="range"
    class="slider"
    :min="SHEET_STAVE_GAP_FINE_MIN"
    :max="SHEET_STAVE_GAP_FINE_MAX"
    step="0.05"
    :value="project.view.sheetStaveGapFine ?? 1"
    @input="onNumInput('sheetStaveGapFine', $event)"
  />
</label>
<label
  v-if="isPage"
  class="slider-row"
  :title="tagRollTip('Vertical gap between wrapped grand-staff rows (systems)')"
>
  <span class="slider-label">System rows</span>
  <span class="slider-val">{{ pct(project.view.sheetSystemGap ?? 1) }}</span>
  <input
    type="range"
    class="slider"
    :min="SHEET_SYSTEM_GAP_MIN"
    :max="SHEET_SYSTEM_GAP_MAX"
    step="0.05"
    :value="project.view.sheetSystemGap ?? 1"
    @input="onNumInput('sheetSystemGap', $event)"
  />
</label>
<label class="slider-row">
  <span class="slider-label">Clef area</span>
  <span class="slider-val">{{ pct(project.view.sheetClefGutter ?? 1) }}</span>
  <input
    type="range"
    class="slider"
    :min="SHEET_CLEF_GUTTER_MIN"
    :max="SHEET_CLEF_GUTTER_MAX"
    step="0.05"
    :value="project.view.sheetClefGutter ?? 1"
    @input="onNumInput('sheetClefGutter', $event)"
  />
</label>
<label class="slider-row">
  <span class="slider-label">Below staff</span>
  <span class="slider-val">{{ pct(project.view.sheetBottomMargin ?? 1) }}</span>
  <input
    type="range"
    class="slider"
    :min="SHEET_BOTTOM_MARGIN_MIN"
    :max="SHEET_BOTTOM_MARGIN_MAX"
    step="0.05"
    :value="project.view.sheetBottomMargin ?? 1"
    @input="onNumInput('sheetBottomMargin', $event)"
  />
</label>
  </div>
</template>

<style scoped src="./sheetFormatFeatureStyles.css"></style>
