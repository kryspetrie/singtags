<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { TagRollProject, TagRollSheetPageNumberAlign } from '../../lib/tagRoll/types'
import { TAG_ROLL_DEFAULT_VIEW } from '../../lib/tagRoll/types'
import {
  SHEET_MARGIN_IN_MAX,
  SHEET_MARGIN_IN_MIN,
  SHEET_PAGE_NUMBER_SIZE_MAX,
  SHEET_PAGE_NUMBER_SIZE_MIN,
  SHEET_SCORE_SCALE_MAX,
  SHEET_SCORE_SCALE_MIN,
} from '../../lib/tagRoll/sheetFormat'
import {
  isA4Page,
  isLetterPage,
  SHEET_PAGE_HEIGHT_IN_MAX,
  SHEET_PAGE_HEIGHT_IN_MIN,
  SHEET_PAGE_WIDTH_IN_MAX,
  SHEET_PAGE_WIDTH_IN_MIN,
  sheetPageHeightPx,
  sheetPageWidthPx,
} from '../../lib/tagRoll/sheetPage'
import { tagRollTip } from '../../lib/tagRoll/shortcuts'
import { useTagRollStore } from '../../stores/tagRoll'
import {
  inches,
  numInput,
  pct,
  toggleChecked,
  type SheetFormatNumField,
} from './sheetFormatPanelHelpers'

const props = defineProps<{ project: TagRollProject }>()
const store = useTagRollStore()
const linkMargins = ref(true)

const isPage = computed(() => (props.project.view.sheetLayout ?? 'continuous') === 'page')
const sizeScale = computed(() => props.project.view.sheetScoreScale ?? 1)
const mL = computed(() => props.project.view.sheetMarginLeftIn ?? TAG_ROLL_DEFAULT_VIEW.sheetMarginLeftIn)
const mR = computed(() => props.project.view.sheetMarginRightIn ?? TAG_ROLL_DEFAULT_VIEW.sheetMarginRightIn)
const mT = computed(() => props.project.view.sheetMarginTopIn ?? TAG_ROLL_DEFAULT_VIEW.sheetMarginTopIn)
const mB = computed(() => props.project.view.sheetMarginBottomIn ?? TAG_ROLL_DEFAULT_VIEW.sheetMarginBottomIn)

watch(
  () => [mL.value, mR.value, mT.value, mB.value] as const,
  ([l, r, t, b]) => {
    const equal =
      Math.abs(l - r) < 0.001 &&
      Math.abs(l - t) < 0.001 &&
      Math.abs(l - b) < 0.001
    if (!equal) linkMargins.value = false
  },
)

const pageWIn = computed(() => props.project.view.sheetPageWidthIn ?? 8.5)
const pageHIn = computed(() => props.project.view.sheetPageHeightIn ?? 11)
const pageDpi = computed(() => props.project.view.sheetPageDpi ?? 96)
const pagePxLabel = computed(() => {
  const w = sheetPageWidthPx(pageWIn.value, pageDpi.value)
  const h = sheetPageHeightPx(pageHIn.value, pageDpi.value)
  return w + ' × ' + h + ' px'
})

const pageNumberAlignOpts: { id: TagRollSheetPageNumberAlign; label: string }[] = [
  { id: 'left', label: 'Left' },
  { id: 'center', label: 'Center' },
  { id: 'right', label: 'Right' },
]

function onNumInput(name: SheetFormatNumField, e: Event): void {
  numInput(store, name, e)
}
function onToggle(setter: (on: boolean) => void, e: Event): void {
  toggleChecked(setter, e)
}

function onMargin(side: 'all' | 'left' | 'right' | 'top' | 'bottom', e: Event): void {
  const v = Number((e.target as HTMLInputElement).value)
  if (!Number.isFinite(v)) return
  if (side === 'all' || linkMargins.value) {
    store.setSheetMarginsUniformIn(v)
    linkMargins.value = true
    return
  }
  switch (side) {
    case 'left':
      store.setSheetMarginLeftIn(v)
      break
    case 'right':
      store.setSheetMarginRightIn(v)
      break
    case 'top':
      store.setSheetMarginTopIn(v)
      break
    case 'bottom':
      store.setSheetMarginBottomIn(v)
      break
  }
}

function onLinkMargins(e: Event): void {
  const on = (e.target as HTMLInputElement).checked
  linkMargins.value = on
  if (on) store.setSheetMarginsUniformIn(mL.value)
}
</script>

<template>
  <div class="group-body">
<label
  class="slider-row"
  :title="tagRollTip('True scale: notes, staves, barlines, lyrics, and ornaments')"
>
  <span class="slider-label">Size</span>
  <span class="slider-val">{{ pct(sizeScale) }}</span>
  <input
    type="range"
    class="slider"
    :min="SHEET_SCORE_SCALE_MIN"
    :max="SHEET_SCORE_SCALE_MAX"
    step="0.05"
    :value="sizeScale"
    @input="onNumInput('sheetScoreScale', $event)"
  />
</label>
<p class="page-hint">
  Inches from the {{ isPage ? 'page' : 'strip' }} edge. Linked keeps all four equal.
</p>
<label class="toggle-row" :class="{ on: linkMargins }">
  <span class="toggle-title">Link all sides</span>
  <input
    type="checkbox"
    class="setting-switch"
    role="switch"
    :checked="linkMargins"
    @change="onLinkMargins"
  />
</label>
<label
  v-if="linkMargins"
  class="slider-row"
  :title="tagRollTip('Same margin on all sides')"
>
  <span class="slider-label">All</span>
  <span class="slider-val">{{ inches(mL) }}</span>
  <input
    type="range"
    class="slider"
    :min="SHEET_MARGIN_IN_MIN"
    :max="SHEET_MARGIN_IN_MAX"
    step="0.05"
    :value="mL"
    @input="onMargin('all', $event)"
  />
</label>
<template v-else>
  <label class="slider-row">
    <span class="slider-label">Left</span>
    <span class="slider-val">{{ inches(mL) }}</span>
    <input
      type="range"
      class="slider"
      :min="SHEET_MARGIN_IN_MIN"
      :max="SHEET_MARGIN_IN_MAX"
      step="0.05"
      :value="mL"
      @input="onMargin('left', $event)"
    />
  </label>
  <label class="slider-row">
    <span class="slider-label">Right</span>
    <span class="slider-val">{{ inches(mR) }}</span>
    <input
      type="range"
      class="slider"
      :min="SHEET_MARGIN_IN_MIN"
      :max="SHEET_MARGIN_IN_MAX"
      step="0.05"
      :value="mR"
      @input="onMargin('right', $event)"
    />
  </label>
  <label class="slider-row">
    <span class="slider-label">Top</span>
    <span class="slider-val">{{ inches(mT) }}</span>
    <input
      type="range"
      class="slider"
      :min="SHEET_MARGIN_IN_MIN"
      :max="SHEET_MARGIN_IN_MAX"
      step="0.05"
      :value="mT"
      @input="onMargin('top', $event)"
    />
  </label>
  <label class="slider-row">
    <span class="slider-label">Bottom</span>
    <span class="slider-val">{{ inches(mB) }}</span>
    <input
      type="range"
      class="slider"
      :min="SHEET_MARGIN_IN_MIN"
      :max="SHEET_MARGIN_IN_MAX"
      step="0.05"
      :value="mB"
      @input="onMargin('bottom', $event)"
    />
  </label>
</template>
<div class="num-grid" aria-label="Margin inches">
  <label class="num-field">
    <span>L</span>
    <input
      type="number"
      :min="SHEET_MARGIN_IN_MIN"
      :max="SHEET_MARGIN_IN_MAX"
      step="0.05"
      :value="mL"
      @change="onMargin(linkMargins ? 'all' : 'left', $event)"
    />
  </label>
  <label class="num-field">
    <span>R</span>
    <input
      type="number"
      :min="SHEET_MARGIN_IN_MIN"
      :max="SHEET_MARGIN_IN_MAX"
      step="0.05"
      :value="mR"
      :disabled="linkMargins"
      @change="onMargin('right', $event)"
    />
  </label>
  <label class="num-field">
    <span>T</span>
    <input
      type="number"
      :min="SHEET_MARGIN_IN_MIN"
      :max="SHEET_MARGIN_IN_MAX"
      step="0.05"
      :value="mT"
      :disabled="linkMargins"
      @change="onMargin('top', $event)"
    />
  </label>
  <label class="num-field">
    <span>B</span>
    <input
      type="number"
      :min="SHEET_MARGIN_IN_MIN"
      :max="SHEET_MARGIN_IN_MAX"
      step="0.05"
      :value="mB"
      :disabled="linkMargins"
      @change="onMargin('bottom', $event)"
    />
  </label>
</div>
<template v-if="isPage">
  <div class="preset-row">
    <button
      type="button"
      class="preset"
      :class="{ on: isLetterPage(pageWIn, pageHIn) }"
      @click="store.setSheetPagePreset('letter')"
    >
      Letter 8.5×11
    </button>
    <button
      type="button"
      class="preset"
      :class="{ on: isA4Page(pageWIn, pageHIn) }"
      @click="store.setSheetPagePreset('a4')"
    >
      A4
    </button>
  </div>
  <p class="page-hint">{{ pagePxLabel }}</p>
  <label class="slider-row">
    <span class="slider-label">Page width</span>
    <span class="slider-val">{{ inches(pageWIn) }}</span>
    <input
      type="range"
      class="slider"
      :min="SHEET_PAGE_WIDTH_IN_MIN"
      :max="SHEET_PAGE_WIDTH_IN_MAX"
      step="0.05"
      :value="pageWIn"
      @input="onNumInput('sheetPageWidthIn', $event)"
    />
  </label>
  <label class="slider-row">
    <span class="slider-label">Page height</span>
    <span class="slider-val">{{ inches(pageHIn) }}</span>
    <input
      type="range"
      class="slider"
      :min="SHEET_PAGE_HEIGHT_IN_MIN"
      :max="SHEET_PAGE_HEIGHT_IN_MAX"
      step="0.05"
      :value="pageHIn"
      @input="onNumInput('sheetPageHeightIn', $event)"
    />
  </label>
  <label
    class="toggle-row"
    :class="{ on: project.view.sheetShowPageNumbers !== false }"
    :title="tagRollTip('Show page numbers (1, 2, …) on each page frame')"
  >
    <span class="toggle-title">Page numbers</span>
    <input
      type="checkbox"
      class="setting-switch"
      role="switch"
      :checked="project.view.sheetShowPageNumbers !== false"
      @change="onToggle(store.setSheetShowPageNumbers, $event)"
    />
  </label>
  <template v-if="project.view.sheetShowPageNumbers !== false">
    <label
      class="slider-row"
      :title="tagRollTip('Page number font size (points)')"
    >
      <span class="slider-label">Number size</span>
      <span class="slider-val"
        >{{ Math.round(project.view.sheetPageNumberSize ?? 14) }} pt</span
      >
      <input
        type="range"
        class="slider"
        :min="SHEET_PAGE_NUMBER_SIZE_MIN"
        :max="SHEET_PAGE_NUMBER_SIZE_MAX"
        step="1"
        :value="project.view.sheetPageNumberSize ?? 14"
        @input="onNumInput('sheetPageNumberSize', $event)"
      />
    </label>
    <div class="preset-row" role="group" aria-label="Page number align">
      <button
        v-for="opt in pageNumberAlignOpts"
        :key="opt.id"
        type="button"
        class="preset"
        :class="{ on: (project.view.sheetPageNumberAlign ?? 'right') === opt.id }"
        @click="store.setSheetPageNumberAlign(opt.id)"
      >
        {{ opt.label }}
      </button>
    </div>
  </template>
</template>
  </div>
</template>

<style scoped src="./sheetFormatFeatureStyles.css"></style>
