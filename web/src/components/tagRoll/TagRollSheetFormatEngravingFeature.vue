<script setup lang="ts">
import { computed } from 'vue'
import type { TagRollProject } from '../../lib/tagRoll/types'
import {
  SHEET_PART_NAME_GAP_MAX,
  SHEET_PART_NAME_GAP_MIN,
  SHEET_PART_NAME_GUTTER_MAX,
  SHEET_PART_NAME_GUTTER_MIN,
  SHEET_PART_NAME_OFFSET_Y_MAX,
  SHEET_PART_NAME_OFFSET_Y_MIN,
  SHEET_PART_NAME_SIZE_MAX,
  SHEET_PART_NAME_SIZE_MIN,
  SHEET_STAFF_LINE_MAX,
  SHEET_STAFF_LINE_MIN,
  SHEET_STEM_LENGTH_MAX,
  SHEET_STEM_LENGTH_MIN,
} from '../../lib/tagRoll/sheetFormat'
import {
  SHEET_MUSIC_FONT_CHOICES,
  SHEET_TEXT_FONT_CHOICES,
} from '../../lib/tagRoll/sheetFonts'
import { tagRollTip } from '../../lib/tagRoll/shortcuts'
import { useTagRollStore } from '../../stores/tagRoll'
import {
  numInput,
  onMusicFont,
  onTextFont,
  pct,
  toggleChecked,
  type SheetFormatNumField,
} from './sheetFormatPanelHelpers'

const props = defineProps<{ project: TagRollProject }>()
const store = useTagRollStore()
const isPage = computed(() => (props.project.view.sheetLayout ?? 'continuous') === 'page')

function onNumInput(name: SheetFormatNumField, e: Event): void {
  numInput(store, name, e)
}
function onToggle(setter: (on: boolean) => void, e: Event): void {
  toggleChecked(setter, e)
}
function onMusicFontEv(e: Event): void {
  onMusicFont(store, e)
}
function onTextFontEv(e: Event): void {
  onTextFont(store, e)
}
</script>

<template>
  <div class="group-body">
<label class="inline-row">
  <span>Music font</span>
  <select
    class="sel"
    :value="project.view.sheetMusicFont ?? 'bravura'"
    @change="onMusicFontEv"
  >
    <option v-for="f in SHEET_MUSIC_FONT_CHOICES" :key="f.id" :value="f.id">
      {{ f.label }}
    </option>
  </select>
</label>
<label class="inline-row">
  <span>Text font</span>
  <select
    class="sel"
    :value="project.view.sheetTextFont ?? 'academico'"
    @change="onTextFontEv"
  >
    <option v-for="f in SHEET_TEXT_FONT_CHOICES" :key="f.id" :value="f.id">
      {{ f.label }}
    </option>
  </select>
</label>
<label class="slider-row">
  <span class="slider-label">Staff line weight</span>
  <span class="slider-val">{{ pct(project.view.sheetStaffLineWeight ?? 1) }}</span>
  <input
    type="range"
    class="slider"
    :min="SHEET_STAFF_LINE_MIN"
    :max="SHEET_STAFF_LINE_MAX"
    step="0.05"
    :value="project.view.sheetStaffLineWeight ?? 1"
    @input="onNumInput('sheetStaffLineWeight', $event)"
  />
</label>
<label
  class="slider-row"
  :title="tagRollTip('Lengthen or shorten note stems (beams follow)')"
>
  <span class="slider-label">Stem length</span>
  <span class="slider-val">{{ pct(project.view.sheetStemLength ?? 0.8) }}</span>
  <input
    type="range"
    class="slider"
    :min="SHEET_STEM_LENGTH_MIN"
    :max="SHEET_STEM_LENGTH_MAX"
    step="0.05"
    :value="project.view.sheetStemLength ?? 0.8"
    @input="onNumInput('sheetStemLength', $event)"
  />
</label>
<label class="toggle-row" :class="{ on: project.view.sheetPartNames === true }">
  <span class="toggle-title">Part names</span>
  <input
    type="checkbox"
    class="setting-switch"
    role="switch"
    :checked="project.view.sheetPartNames === true"
    @change="onToggle(store.setSheetPartNames, $event)"
  />
</label>
<template v-if="project.view.sheetPartNames === true">
  <label
    class="slider-row"
    :title="tagRollTip('Part-name font size (points)')"
  >
    <span class="slider-label">Name size</span>
    <span class="slider-val"
      >{{ Math.round(project.view.sheetPartNameSize ?? 11) }} pt</span
    >
    <input
      type="range"
      class="slider"
      :min="SHEET_PART_NAME_SIZE_MIN"
      :max="SHEET_PART_NAME_SIZE_MAX"
      step="1"
      :value="project.view.sheetPartNameSize ?? 11"
      @input="onNumInput('sheetPartNameSize', $event)"
    />
  </label>
  <label
    class="slider-row"
    :title="tagRollTip('Vertical gap between stacked names on one staff')"
  >
    <span class="slider-label">Name gap</span>
    <span class="slider-val"
      >{{ (project.view.sheetPartNameGap ?? 1.25).toFixed(2) }}×</span
    >
    <input
      type="range"
      class="slider"
      :min="SHEET_PART_NAME_GAP_MIN"
      :max="SHEET_PART_NAME_GAP_MAX"
      step="0.05"
      :value="project.view.sheetPartNameGap ?? 1.25"
      @input="onNumInput('sheetPartNameGap', $event)"
    />
  </label>
  <label
    class="slider-row"
    :title="tagRollTip('Nudge the part-name stack up or down')"
  >
    <span class="slider-label">Name offset</span>
    <span class="slider-val"
      >{{ Math.round(project.view.sheetPartNameOffsetY ?? 0) }}</span
    >
    <input
      type="range"
      class="slider"
      :min="SHEET_PART_NAME_OFFSET_Y_MIN"
      :max="SHEET_PART_NAME_OFFSET_Y_MAX"
      step="1"
      :value="project.view.sheetPartNameOffsetY ?? 0"
      @input="onNumInput('sheetPartNameOffsetY', $event)"
    />
  </label>
  <label
    class="slider-row"
    :title="tagRollTip('Widen or tighten the left gutter reserved for part names')"
  >
    <span class="slider-label">Name gutter</span>
    <span class="slider-val"
      >{{ (project.view.sheetPartNameGutter ?? 1).toFixed(2) }}×</span
    >
    <input
      type="range"
      class="slider"
      :min="SHEET_PART_NAME_GUTTER_MIN"
      :max="SHEET_PART_NAME_GUTTER_MAX"
      step="0.05"
      :value="project.view.sheetPartNameGutter ?? 1"
      @input="onNumInput('sheetPartNameGutter', $event)"
    />
  </label>
</template>
<label class="toggle-row" :class="{ on: project.view.sheetNoteColors === true }">
  <span class="toggle-title">Note role colors</span>
  <input
    type="checkbox"
    class="setting-switch"
    role="switch"
    :checked="project.view.sheetNoteColors === true"
    @change="onToggle(store.setSheetNoteColors, $event)"
  />
</label>
<label
  class="toggle-row"
  :class="{ on: project.view.sheetShowCrossoverMarks !== false }"
  :title="tagRollTip('× above the staff when lead is above tenor, or bass above bari')"
>
  <span class="toggle-title">Crossover marks</span>
  <input type="checkbox" class="setting-switch" role="switch"
    :checked="project.view.sheetShowCrossoverMarks !== false"
    @change="store.patchView({ sheetShowCrossoverMarks: ($event.target as HTMLInputElement).checked })" />
</label>
<label
  class="toggle-row"
  :class="{ on: project.view.sheetPlaybackHighlight !== false }"
  :title="tagRollTip('Highlight the current measure while playing')"
>
  <span class="toggle-title">Playback highlight</span>
  <input
    type="checkbox"
    class="setting-switch"
    role="switch"
    :checked="project.view.sheetPlaybackHighlight !== false"
    @change="onToggle(store.setSheetPlaybackHighlight, $event)"
  />
</label>
<label
  class="toggle-row"
  :class="{ on: project.view.sheetShowEngravedHeader !== false }"
>
  <span class="toggle-title">{{ isPage ? 'Title on page 1' : 'Title block' }}</span>
  <input
    type="checkbox"
    class="setting-switch"
    role="switch"
    :checked="project.view.sheetShowEngravedHeader !== false"
    @change="onToggle(store.setSheetShowEngravedHeader, $event)"
  />
</label>
<label
  class="toggle-row"
  :class="{ on: project.view.sheetShowEngravedFooter !== false }"
>
  <span class="toggle-title">Footer note</span>
  <input
    type="checkbox"
    class="setting-switch"
    role="switch"
    :checked="project.view.sheetShowEngravedFooter !== false"
    @change="onToggle(store.setSheetShowEngravedFooter, $event)"
  />
</label>
  </div>
</template>

<style scoped src="./sheetFormatFeatureStyles.css"></style>
