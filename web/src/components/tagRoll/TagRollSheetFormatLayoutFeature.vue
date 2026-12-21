<script setup lang="ts">
import type { TagRollProject } from '../../lib/tagRoll/types'
import {
  SHEET_CHORD_OFFSET_Y_MAX,
  SHEET_CHORD_OFFSET_Y_MIN,
  SHEET_EXPR_OFFSET_Y_MAX,
  SHEET_EXPR_OFFSET_Y_MIN,
  type SheetMeasureLayoutPatch,
  type SheetMeasureLayoutSection,
} from '../../lib/tagRoll/sheetMarkLayout'
import type { SheetMarkSel } from '../../lib/tagRoll/sheetMarkLayoutApi'
import { tagRollTip } from '../../lib/tagRoll/shortcuts'
import { useTagRollStore } from '../../stores/tagRoll'

defineProps<{
  project: TagRollProject
  selectedSorted: number[]
  selectedSection: SheetMeasureLayoutSection | null
  inspectPatch: SheetMeasureLayoutPatch
  layoutSections: SheetMeasureLayoutSection[]
  troubleMeasureIndices?: number[]
  hasLayoutClip: boolean
  resetMenuOpen: boolean
  markSelSnapshot: SheetMarkSel | null
  hasLayoutOverrides: boolean
  autoFixStatus: string | null
  sectionLabel: (sec: { start: number; end: number }) => string
}>()

const emit = defineEmits<{
  'select-trouble': []
  'select-all-sections': []
  'clear-selection': []
  'auto-fix-selection': []
  'clear-selection-tweaks': []
  'copy-tweaks': []
  'cut-tweaks': []
  'paste-tweaks': []
  'toggle-reset-menu': []
  'reset-selected-mark': []
  'reset-selected-section': []
  'reset-all-overrides': []
  'undo-auto-fix': []
  'section-xy-x': [v: number]
  'section-xy-y': [v: number]
}>()

const store = useTagRollStore()
</script>

<template>
  <div class="group-body">
<p class="page-hint">
  Place / stretch sections on the bottom Layout lane. With a section selected, set Chord
  lift and Tempo / expr lift separately (negative = higher on the score). Auto-fix
  applies recommended per-measure lifts once for trouble (or selected) bars — it does
  not keep widening forever.
</p>
<div class="foot-actions">
  <button
    type="button"
    class="btn btn-ghost"
    :disabled="!(troubleMeasureIndices?.length)"
    :title="tagRollTip('Select measures that currently have mark overlaps')"
    @click="emit('select-trouble')"
  >
    Select trouble
  </button>
  <button
    type="button"
    class="btn btn-ghost"
    :disabled="!layoutSections.length"
    :title="tagRollTip('Select every layout section')"
    @click="emit('select-all-sections')"
  >
    Select sections
  </button>
  <button
    type="button"
    class="btn btn-ghost"
    :disabled="!selectedSorted.length"
    @click="emit('clear-selection')"
  >
    Clear sel
  </button>
  <button
    type="button"
    class="btn"
    :disabled="!(troubleMeasureIndices?.length) && !selectedSorted.length"
    :title="
      tagRollTip(
        'Apply recommended Chord/Expr lifts once on trouble (or selected) measures',
      )
    "
    @click="emit('auto-fix-selection')"
  >
    Apply recommended lifts
  </button>
</div>

<template v-if="selectedSorted.length">
  <p class="inspect-label">
    {{
      selectedSection
        ? `Section ${sectionLabel(selectedSection)}`
        : `${selectedSorted.length} measures`
    }}
  </p>
  <label
    v-if="selectedSorted.length === 1 && selectedSorted[0] === 0"
    class="toggle-row"
    :class="{ on: inspectPatch.pickup === true }"
    :title="
      tagRollTip(
        'Pickup (anacrusis): engrave measure 1 starting at the first sounding note — drop leading empty beats',
      )
    "
  >
    <span class="toggle-title">Pickup (start at first note)</span>
    <input
      type="checkbox"
      :checked="inspectPatch.pickup === true"
      @change="
        store.setSheetFirstMeasurePickup(
          ($event.target as HTMLInputElement).checked,
        )
      "
    />
  </label>
  <label
    class="slider-row"
    :title="tagRollTip('Vertical lift for chords in this section (negative = higher)')"
  >
    <span class="slider-label">Chord lift</span>
    <span class="slider-val">{{ inspectPatch.chordOffsetY ?? 0 }}</span>
    <input
      type="range"
      class="slider"
      :min="SHEET_CHORD_OFFSET_Y_MIN"
      :max="SHEET_CHORD_OFFSET_Y_MAX"
      step="1"
      :value="inspectPatch.chordOffsetY ?? 0"
      @input="emit('section-xy-x', Number(($event.target as HTMLInputElement).value))"
    />
  </label>
  <label
    class="slider-row"
    :title="tagRollTip('Vertical lift for tempo / rit. / fermata in this section (negative = higher)')"
  >
    <span class="slider-label">Tempo / expr lift</span>
    <span class="slider-val">{{ inspectPatch.exprOffsetY ?? 0 }}</span>
    <input
      type="range"
      class="slider"
      :min="SHEET_EXPR_OFFSET_Y_MIN"
      :max="SHEET_EXPR_OFFSET_Y_MAX"
      step="1"
      :value="inspectPatch.exprOffsetY ?? 0"
      @input="emit('section-xy-y', Number(($event.target as HTMLInputElement).value))"
    />
  </label>
  <div class="foot-actions">
    <button type="button" class="btn btn-ghost" @click="emit('clear-selection-tweaks')">
      Clear section
    </button>
    <button type="button" class="btn btn-ghost" @click="emit('copy-tweaks')">Copy</button>
    <button type="button" class="btn btn-ghost" @click="emit('cut-tweaks')">Cut</button>
    <button
      type="button"
      class="btn"
      :disabled="!hasLayoutClip || !selectedSorted.length"
      @click="emit('paste-tweaks')"
    >
      Paste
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
</template>
<p v-else class="page-hint">
  No section selected — drag on the Layout lane, or use Select trouble / sections.
</p>
<p v-if="autoFixStatus" class="fix-status" role="status">
  {{ autoFixStatus }}
  <button type="button" class="undo-link" @click="emit('undo-auto-fix')">Undo</button>
</p>
  </div>
</template>

<style scoped src="./sheetFormatFeatureStyles.css"></style>
