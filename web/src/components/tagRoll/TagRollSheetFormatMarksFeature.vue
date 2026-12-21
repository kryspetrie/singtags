<script setup lang="ts">
import type { TagRollProject } from '../../lib/tagRoll/types'
import {
  SHEET_TOP_MARGIN_MAX,
  SHEET_TOP_MARGIN_MIN,
} from '../../lib/tagRoll/sheetFormat'
import {
  SHEET_CHORD_GAP_MAX,
  SHEET_CHORD_GAP_MIN,
  SHEET_CHORD_OFFSET_Y_MAX,
  SHEET_CHORD_OFFSET_Y_MIN,
  SHEET_EXPR_OFFSET_Y_MAX,
  SHEET_EXPR_OFFSET_Y_MIN,
  SHEET_RAMP_BAND_SCALE_MAX,
  SHEET_RAMP_BAND_SCALE_MIN,
} from '../../lib/tagRoll/sheetMarkLayout'
import type { SheetMarkSel } from '../../lib/tagRoll/sheetMarkLayoutApi'
import { tagRollTip } from '../../lib/tagRoll/shortcuts'
import { useTagRollStore } from '../../stores/tagRoll'
import {
  numInput,
  pct,
  toggleChecked,
  type SheetFormatNumField,
} from './sheetFormatPanelHelpers'

defineProps<{
  project: TagRollProject
  selectedSorted: number[]
  resetMenuOpen: boolean
  markSelSnapshot: SheetMarkSel | null
  hasLayoutOverrides: boolean
}>()

const emit = defineEmits<{
  autoFix: []
  'toggle-reset-menu': []
  'reset-selected-mark': []
  'reset-selected-section': []
  'reset-all-overrides': []
}>()

const store = useTagRollStore()

function onNumInput(name: SheetFormatNumField, e: Event): void {
  numInput(store, name, e)
}
function onToggle(setter: (on: boolean) => void, e: Event): void {
  toggleChecked(setter, e)
}
function onMarkXyX(v: number): void {
  store.setSheetChordOffsetY(v)
}
function onMarkXyY(v: number): void {
  store.setSheetExprOffsetY(v)
}
function applyAutoMarkSpacing(): void {
  store.autoSpaceSheetMarks()
  emit('autoFix')
}
</script>

<template>
  <div class="group-body">
<label
  class="toggle-row"
  :class="{ on: project.view.sheetShowSketchChords === true }"
  :title="tagRollTip('Chord boxes above the staff for Sketch chords')"
>
  <span class="toggle-title">Sketch chords</span>
  <input
    type="checkbox"
    class="setting-switch"
    role="switch"
    :checked="project.view.sheetShowSketchChords === true"
    @change="onToggle(store.setSheetShowSketchChords, $event)"
  />
</label>
<label
  class="toggle-row"
  :class="{ on: project.view.sheetShowDetectedChords === true }"
  :title="tagRollTip('Chord boxes above the staff for Detected chords')"
>
  <span class="toggle-title">Detected chords</span>
  <input
    type="checkbox"
    class="setting-switch"
    role="switch"
    :checked="project.view.sheetShowDetectedChords === true"
    @change="onToggle(store.setSheetShowDetectedChords, $event)"
  />
</label>
<div
  v-if="project.view.sheetShowSketchChords || project.view.sheetShowDetectedChords"
  class="field"
>
  <span class="field-label">Chord marks</span>
  <div class="segment" role="group" aria-label="Sheet chord mark style">
    <button
      type="button"
      class="seg-btn"
      :class="{ on: (project.view.sheetChordMarkStyle ?? 'boxed') === 'off' }"
      :title="tagRollTip('Chord labels only — no background boxes')"
      @click="store.setSheetChordMarkStyle('off')"
    >
      Off
    </button>
    <button
      type="button"
      class="seg-btn"
      :class="{ on: project.view.sheetChordMarkStyle === 'span' }"
      :title="tagRollTip('Duration span bands between chord changes')"
      @click="store.setSheetChordMarkStyle('span')"
    >
      Span
    </button>
    <button
      type="button"
      class="seg-btn"
      :class="{ on: (project.view.sheetChordMarkStyle ?? 'boxed') === 'boxed' }"
      :title="tagRollTip('Tight box around each label at the onset (lead-sheet style)')"
      @click="store.setSheetChordMarkStyle('boxed')"
    >
      Boxed
    </button>
  </div>
</div>
<div
  v-if="project.view.sheetShowSketchChords || project.view.sheetShowDetectedChords"
  class="field"
>
  <span class="field-label">Chord labels</span>
  <div class="segment" role="group" aria-label="Sheet chord label mode">
    <button
      type="button"
      class="seg-btn"
      :class="{ on: (project.view.sheetChordLabelMode ?? 'both') === 'name' }"
      :title="tagRollTip('Show absolute chord names (C7)')"
      @click="store.setSheetChordLabelMode('name')"
    >
      Name
    </button>
    <button
      type="button"
      class="seg-btn"
      :class="{ on: (project.view.sheetChordLabelMode ?? 'both') === 'roman' }"
      :title="tagRollTip('Show roman numerals (V7)')"
      @click="store.setSheetChordLabelMode('roman')"
    >
      Roman
    </button>
    <button
      type="button"
      class="seg-btn"
      :class="{ on: (project.view.sheetChordLabelMode ?? 'both') === 'both' }"
      :title="tagRollTip('Show name and roman together — C7 (V7)')"
      @click="store.setSheetChordLabelMode('both')"
    >
      Both
    </button>
  </div>
</div>
<p class="page-hint">
  Two separate vertical lifts on the score (negative = higher above the staff). Chord
  lift needs Sketch/Detected chords on; Tempo / expr lift moves ♩=, rit., fermata.
</p>
<label
  class="slider-row"
  :title="tagRollTip('Move all chord labels up/down (negative = higher)')"
>
  <span class="slider-label">Chord lift</span>
  <span class="slider-val">{{ project.view.sheetChordOffsetY ?? 0 }}</span>
  <input
    type="range"
    class="slider"
    :min="SHEET_CHORD_OFFSET_Y_MIN"
    :max="SHEET_CHORD_OFFSET_Y_MAX"
    step="1"
    :value="project.view.sheetChordOffsetY ?? 0"
    @input="onMarkXyX(Number(($event.target as HTMLInputElement).value))"
  />
</label>
<label
  class="slider-row"
  :title="tagRollTip('Move tempo, rit., and fermata marks up/down (negative = higher)')"
>
  <span class="slider-label">Tempo / expr lift</span>
  <span class="slider-val">{{ project.view.sheetExprOffsetY ?? 0 }}</span>
  <input
    type="range"
    class="slider"
    :min="SHEET_EXPR_OFFSET_Y_MIN"
    :max="SHEET_EXPR_OFFSET_Y_MAX"
    step="1"
    :value="project.view.sheetExprOffsetY ?? 0"
    @input="onMarkXyY(Number(($event.target as HTMLInputElement).value))"
  />
</label>
<label class="slider-row">
  <span class="slider-label">Expression headroom</span>
  <span class="slider-val">{{ pct(project.view.sheetTopMargin ?? 1) }}</span>
  <input
    type="range"
    class="slider"
    :min="SHEET_TOP_MARGIN_MIN"
    :max="SHEET_TOP_MARGIN_MAX"
    step="0.05"
    :value="project.view.sheetTopMargin ?? 1"
    @input="onNumInput('sheetTopMargin', $event)"
  />
</label>
<label
  class="slider-row"
  :title="tagRollTip('Vertical gap above chord labels (scale of staff spacing)')"
>
  <span class="slider-label">Chord gap</span>
  <span class="slider-val">{{ pct(project.view.sheetChordGap ?? 1) }}</span>
  <input
    type="range"
    class="slider"
    :min="SHEET_CHORD_GAP_MIN"
    :max="SHEET_CHORD_GAP_MAX"
    step="0.05"
    :value="project.view.sheetChordGap ?? 1"
    @input="onNumInput('sheetChordGap', $event)"
  />
</label>
<label
  class="slider-row"
  :title="tagRollTip('Scale ramp / span band height for chord marks')"
>
  <span class="slider-label">Ramp band</span>
  <span class="slider-val">{{ pct(project.view.sheetRampBandScale ?? 1) }}</span>
  <input
    type="range"
    class="slider"
    :min="SHEET_RAMP_BAND_SCALE_MIN"
    :max="SHEET_RAMP_BAND_SCALE_MAX"
    step="0.05"
    :value="project.view.sheetRampBandScale ?? 1"
    @input="onNumInput('sheetRampBandScale', $event)"
  />
</label>
<label
  class="toggle-row"
  :class="{ on: project.view.sheetAutoFixOverlaps === true }"
  :title="
    tagRollTip(
      'While editing, debounced per-measure lifts for overlapping marks. Turn off for final polish.',
    )
  "
>
  <span class="toggle-title">Keep fixing overlaps while editing</span>
  <input
    type="checkbox"
    class="setting-switch"
    role="switch"
    :checked="project.view.sheetAutoFixOverlaps === true"
    @change="store.setSheetAutoFixOverlaps(($event.target as HTMLInputElement).checked)"
  />
</label>
<p class="page-hint">
  Auto spacing is a one-shot recommend: it sets global chord/tempo spacing once, then
  lifts leftover overlaps. It will not keep climbing each click.
</p>
<div class="foot-actions">
  <button
    type="button"
    class="btn btn-ghost"
    :title="
      tagRollTip(
        'Apply recommended chord/tempo spacing once, then lift leftover overlaps',
      )
    "
    @click="applyAutoMarkSpacing"
  >
    Apply recommended spacing
  </button>
  <div class="reset-menu">
    <button
      type="button"
      class="btn btn-ghost"
      :aria-expanded="resetMenuOpen"
      aria-haspopup="menu"
      :title="tagRollTip('Reset mark or section layout overrides')"
      @click.stop="emit('toggle-reset-menu')"
    >
      Reset…
    </button>
    <div
      v-if="resetMenuOpen"
      class="reset-menu-panel"
      role="menu"
      aria-label="Reset layout overrides"
    >
      <button
        type="button"
        role="menuitem"
        :disabled="!markSelSnapshot"
        @click="emit('reset-selected-mark')"
      >
        Selected mark
      </button>
      <button
        type="button"
        role="menuitem"
        :disabled="!selectedSorted.length"
        @click="emit('reset-selected-section')"
      >
        Selected section
      </button>
      <button
        type="button"
        role="menuitem"
        :disabled="!hasLayoutOverrides"
        @click="emit('reset-all-overrides')"
      >
        All mark &amp; section overrides
      </button>
    </div>
  </div>
</div>
  </div>
</template>

<style scoped src="./sheetFormatFeatureStyles.css"></style>
