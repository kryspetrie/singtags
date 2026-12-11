<script setup lang="ts">
/**
 * Sheet engraving format — fields filtered by Continuous vs Page view.
 * Format settings are stashed per layout when switching views.
 */
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import type { TagRollProject } from '../../lib/tagRoll/types'
import { measureTicks } from '../../lib/tagRoll/tempoMap'
import { sheetEngraveLengthTicks } from '../../lib/tagRoll/sheetScore/engraveLength'
import {
  SHEET_BOTTOM_MARGIN_MAX,
  SHEET_BOTTOM_MARGIN_MIN,
  SHEET_CLEF_GUTTER_MAX,
  SHEET_CLEF_GUTTER_MIN,
  SHEET_MARGIN_IN_MAX,
  SHEET_MARGIN_IN_MIN,
  SHEET_MEASURE_SCALE_MAX,
  SHEET_MEASURE_SCALE_MIN,
  SHEET_MIN_BAR_MAX,
  SHEET_MIN_BAR_MIN,
  SHEET_SCORE_SCALE_MAX,
  SHEET_SCORE_SCALE_MIN,
  SHEET_STAFF_LINE_MAX,
  SHEET_STAFF_LINE_MIN,
  SHEET_STEM_LENGTH_MAX,
  SHEET_STEM_LENGTH_MIN,
  SHEET_PART_NAME_GAP_MAX,
  SHEET_PART_NAME_GAP_MIN,
  SHEET_PART_NAME_GUTTER_MAX,
  SHEET_PART_NAME_GUTTER_MIN,
  SHEET_PART_NAME_OFFSET_Y_MAX,
  SHEET_PART_NAME_OFFSET_Y_MIN,
  SHEET_PART_NAME_SIZE_MAX,
  SHEET_PART_NAME_SIZE_MIN,
  SHEET_PAGE_NUMBER_SIZE_MAX,
  SHEET_PAGE_NUMBER_SIZE_MIN,
  SHEET_STAVE_GAP_FINE_MAX,
  SHEET_STAVE_GAP_FINE_MIN,
  SHEET_SYSTEM_GAP_MAX,
  SHEET_SYSTEM_GAP_MIN,
  SHEET_TOP_MARGIN_MAX,
  SHEET_TOP_MARGIN_MIN,
  defaultSheetFormat,
} from '../../lib/tagRoll/sheetFormat'
import {
  SHEET_MUSIC_FONT_CHOICES,
  SHEET_TEXT_FONT_CHOICES,
} from '../../lib/tagRoll/sheetFonts'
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
import {
  SHEET_CHORD_GAP_MAX,
  SHEET_CHORD_GAP_MIN,
  SHEET_CHORD_OFFSET_Y_MAX,
  SHEET_CHORD_OFFSET_Y_MIN,
  SHEET_EXPR_OFFSET_Y_MAX,
  SHEET_EXPR_OFFSET_Y_MIN,
  SHEET_RAMP_BAND_SCALE_MAX,
  SHEET_RAMP_BAND_SCALE_MIN,
  cloneSheetMeasureLayoutPatch,
  measureIndexRange,
  sheetHasLayoutOverrides,
  type SheetMeasureLayoutPatch,
  type SheetMeasureLayoutSection,
} from '../../lib/tagRoll/sheetMarkLayout'
import type { SheetMarkSel } from '../../lib/tagRoll/sheetMarkLayoutApi'
import {
  collectSheetCustomizationKindsByMeasure,
  countSheetCustomizationClasses,
  groupSheetCustomizationSections,
} from '../../lib/tagRoll/sheetMeasureCustomizations'
import { collectSheetChordMarkSpans } from '../../lib/tagRoll/sheetChordMarks'
import type { SheetChordDetectSegment } from '../../lib/tagRoll/sheetChordMarks'
import {
  copySheetMeasureLayoutClipboard,
  markSheetMeasureLayoutClipboardCut,
  pasteSheetMeasureLayoutClipboard,
  sheetMeasureLayoutClipboardHasEntries,
} from '../../lib/tagRoll/sheetMeasureLayoutClipboard'
import type { SheetLayoutHotkeyAction } from '../../lib/tagRoll/sheetLayoutHotkeys'
import {
  TAG_ROLL_DEFAULT_VIEW,
  TAG_ROLL_SHEET_ZOOM_MAX,
  TAG_ROLL_SHEET_ZOOM_MIN,
} from '../../lib/tagRoll/types'
import type {
  TagRollSheetMusicFont,
  TagRollSheetPageNumberAlign,
  TagRollSheetTextFont,
} from '../../lib/tagRoll/types'
import { tagRollTip } from '../../lib/tagRoll/shortcuts'
import { useTagRollStore } from '../../stores/tagRoll'
import TagRollSheetLyricsControls from './TagRollSheetLyricsControls.vue'

type FormatFeature =
  | 'page'
  | 'staff'
  | 'measures'
  | 'layout'
  | 'lyrics'
  | 'marks'
  | 'customizations'
  | 'engraving'

const FORMAT_FEATURES: Array<{
  id: FormatFeature
  title: string
  blurb: string
}> = [
  { id: 'page', title: 'Page & size', blurb: 'Score size, margins, page numbers' },
  { id: 'staff', title: 'Staff spacing', blurb: 'Clefs, system gap, gutters' },
  { id: 'measures', title: 'Measure width', blurb: 'Equal/dynamic bars, density' },
  { id: 'layout', title: 'Measure layout', blurb: 'Per-section Chord / Expr lifts' },
  { id: 'lyrics', title: 'Lyrics', blurb: 'Size, weight, lanes; drag syllables in Edit layout' },
  { id: 'marks', title: 'Marks', blurb: 'Chords, tempo/expr lifts, spacing' },
  {
    id: 'customizations',
    title: 'Customizations',
    blurb: 'Reset dragged marks, lyrics, rests, sections',
  },
  { id: 'engraving', title: 'Engraving', blurb: 'Fonts, stems, playback chrome' },
]

const props = defineProps<{
  project: TagRollProject
  selectedMeasureIndices?: number[]
  troubleMeasureIndices?: number[]
  detectSegments?: readonly SheetChordDetectSegment[]
  /** Current sheet mark selection (from viewport), for Reset → Selected mark. */
  getMarkSelection?: () => SheetMarkSel | null
  clearMarkSelection?: () => void
}>()

const emit = defineEmits<{
  close: []
  'update:selectedMeasureIndices': [indices: number[]]
  autoFix: [indices: number[] | undefined]
}>()

const store = useTagRollStore()
const linkMargins = ref(true)
/** Coalesce continuous range-slider edits into one undo step. */
let formatSliderGesture = false
const resetMenuOpen = ref(false)

const autoFixStatus = ref<string | null>(null)
let autoFixStatusTimer: ReturnType<typeof setTimeout> | null = null

function showAutoFixStatus(message: string): void {
  autoFixStatus.value = message
  if (autoFixStatusTimer) clearTimeout(autoFixStatusTimer)
  autoFixStatusTimer = setTimeout(() => {
    autoFixStatus.value = null
    autoFixStatusTimer = null
  }, 5200)
}

function undoAutoFix(): void {
  store.undo()
  autoFixStatus.value = null
  if (autoFixStatusTimer) {
    clearTimeout(autoFixStatusTimer)
    autoFixStatusTimer = null
  }
}

function isGestureTarget(t: EventTarget | null): boolean {
  if (!t) return false
  const el = t as HTMLElement
  return !!el.closest?.('input[type="range"]')
}

function onFormatPointerDown(e: PointerEvent): void {
  if (e.button !== 0 || !isGestureTarget(e.target)) return
  if (formatSliderGesture) return
  formatSliderGesture = true
  store.beginFormatGesture()
  window.addEventListener('pointerup', onFormatPointerUp, true)
  window.addEventListener('pointercancel', onFormatPointerUp, true)
}

function onFormatPointerUp(): void {
  if (!formatSliderGesture) return
  formatSliderGesture = false
  store.endFormatGesture()
  window.removeEventListener('pointerup', onFormatPointerUp, true)
  window.removeEventListener('pointercancel', onFormatPointerUp, true)
}

function onDocPointerDownCloseReset(ev: Event): void {
  if (!resetMenuOpen.value) return
  const t = ev.target
  if (!(t instanceof Node)) return
  const el = t instanceof Element ? t : t.parentElement
  if (el?.closest?.('.reset-menu')) return
  closeResetMenu()
}

watch(resetMenuOpen, (open) => {
  if (open) {
    window.addEventListener('pointerdown', onDocPointerDownCloseReset, true)
  } else {
    window.removeEventListener('pointerdown', onDocPointerDownCloseReset, true)
  }
})

onBeforeUnmount(() => {
  onFormatPointerUp()
  if (autoFixStatusTimer) clearTimeout(autoFixStatusTimer)
  window.removeEventListener('pointerdown', onDocPointerDownCloseReset, true)
})

const activeFeature = ref<FormatFeature | null>(null)

const activeFeatureMeta = computed(
  () => FORMAT_FEATURES.find((f) => f.id === activeFeature.value) ?? null,
)

function openFeature(id: FormatFeature | null): void {
  activeFeature.value = id
}

function backToFeatures(): void {
  activeFeature.value = null
}

const layout = computed(() => props.project.view.sheetLayout ?? 'continuous')
const sizing = computed(() => props.project.view.sheetMeasureSizing ?? 'dynamic')
const isPage = computed(() => layout.value === 'page')
const isEqual = computed(() => sizing.value === 'equal')
const isDynamic = computed(() => sizing.value === 'dynamic')
const layoutLabel = computed(() => (isPage.value ? 'Page' : 'Continuous'))
/** Unified Size — Score and Notation stay locked in the store. */
const sizeScale = computed(() => props.project.view.sheetScoreScale ?? 1)
/** Bumped when save/clear so the footer re-reads localStorage. */
const defaultTick = ref(0)
const hasCustomDefault = computed(() => {
  defaultTick.value
  return store.hasCustomSheetFormatDefault()
})
function onSaveDefault(): void {
  store.saveSheetFormatAsDefault()
  defaultTick.value++
}

function onClearDefault(): void {
  store.clearSheetFormatDefault()
  defaultTick.value++
}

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
const pagePxLabel = computed(
  () =>
    `${sheetPageWidthPx(pageWIn.value, pageDpi.value)} × ${sheetPageHeightPx(pageHIn.value, pageDpi.value)} px`,
)

const pageNumberAlignOpts: { id: TagRollSheetPageNumberAlign; label: string }[] = [
  { id: 'left', label: 'Left' },
  { id: 'center', label: 'Center' },
  { id: 'right', label: 'Right' },
]

function pct(v: number): string {
  return `${Math.round(v * 100)}%`
}

function inches(v: number): string {
  return `${v.toFixed(2)}″`
}

function toggleChecked(setter: (on: boolean) => void, e: Event): void {
  setter((e.target as HTMLInputElement).checked)
}

function onStaveGap(e: Event): void {
  const v = (e.target as HTMLSelectElement).value
  store.setSheetStaveGap(v === 'tight' || v === 'wide' ? v : 'normal')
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

function numInput(name: keyof ReturnType<typeof defaultSheetFormat>, e: Event): void {
  const v = Number((e.target as HTMLInputElement).value)
  switch (name) {
    case 'sheetMeasureScale':
      store.setSheetMeasureScale(v)
      break
    case 'sheetNoteSpacing':
      store.setSheetNoteSpacing(v)
      break
    case 'sheetStaveGapFine':
      store.setSheetStaveGapFine(v)
      break
    case 'sheetSystemGap':
      store.setSheetSystemGap(v)
      break
    case 'sheetTopMargin':
      store.setSheetTopMargin(v)
      break
    case 'sheetBottomMargin':
      store.setSheetBottomMargin(v)
      break
    case 'sheetLyricSize':
      store.setSheetLyricSize(v)
      break
    case 'sheetMinBarWidth':
      store.setSheetMinBarWidth(v)
      break
    case 'sheetClefGutter':
      store.setSheetClefGutter(v)
      break
    case 'sheetStaffLineWeight':
      store.setSheetStaffLineWeight(v)
      break
    case 'sheetStemLength':
      store.setSheetStemLength(v)
      break
    case 'sheetPartNameSize':
      store.setSheetPartNameSize(v)
      break
    case 'sheetPartNameGap':
      store.setSheetPartNameGap(v)
      break
    case 'sheetPartNameOffsetY':
      store.setSheetPartNameOffsetY(v)
      break
    case 'sheetPartNameGutter':
      store.setSheetPartNameGutter(v)
      break
    case 'sheetPageWidthIn':
      store.setSheetPageWidthIn(v)
      break
    case 'sheetPageHeightIn':
      store.setSheetPageHeightIn(v)
      break
    case 'sheetPageNumberSize':
      store.setSheetPageNumberSize(v)
      break
    case 'sheetScoreScale':
    case 'sheetEngravingScale':
      store.setSheetScoreScale(v)
      break
    case 'sheetChordGap':
      store.setSheetChordGap(v)
      break
    case 'sheetChordOffsetY':
      store.setSheetChordOffsetY(v)
      break
    case 'sheetExprOffsetY':
      store.setSheetExprOffsetY(v)
      break
    case 'sheetRampBandScale':
      store.setSheetRampBandScale(v)
      break
    default:
      break
  }
}

function onMusicFont(e: Event): void {
  store.setSheetMusicFont((e.target as HTMLSelectElement).value as TagRollSheetMusicFont)
}

function onTextFont(e: Event): void {
  store.setSheetTextFont((e.target as HTMLSelectElement).value as TagRollSheetTextFont)
}

function onMarkXyX(v: number): void {
  store.setSheetChordOffsetY(v)
}

function onMarkXyY(v: number): void {
  store.setSheetExprOffsetY(v)
}

/** Recommended global spacing (idempotent), then geometric overlap lifts. */
function applyAutoMarkSpacing(): void {
  store.autoSpaceSheetMarks()
  emit('autoFix', undefined)
}

function onSectionXyX(v: number): void {
  applyToSelection({
    ...inspectPatch.value,
    chordOffsetY: v,
  })
}

function onSectionXyY(v: number): void {
  applyToSelection({
    ...inspectPatch.value,
    exprOffsetY: v,
  })
}

/* ── Selected measure-layout section (bottom lane paints the ranges) ── */

const selectedSorted = computed(() =>
  [...(props.selectedMeasureIndices ?? [])].sort((a, b) => a - b),
)

const customizationScan = computed(() => {
  const mLen = measureTicks(props.project.timeSignature, props.project.ppq)
  const chordSpans = collectSheetChordMarkSpans(
    props.project,
    props.detectSegments,
    { forceInclude: true },
  ).map((s) => ({ id: s.id, startTick: s.startTick, variant: s.variant }))
  return {
    measureLen: mLen,
    view: props.project.view,
    chordSpans,
    notes: props.project.notes,
    tempoMarkers: props.project.tempoMarkers,
    expressions: props.project.expressions,
  }
})

const customizationKinds = computed(() =>
  collectSheetCustomizationKindsByMeasure(customizationScan.value),
)

/** Lane-aligned sections: measure patches + mark/lyric/rest/expr homes. */
const layoutSections = computed(() =>
  groupSheetCustomizationSections(props.project.view, customizationKinds.value),
)

const customizationCounts = computed(() =>
  countSheetCustomizationClasses(customizationScan.value),
)

const selectedSection = computed((): SheetMeasureLayoutSection | null => {
  const s = selectedSorted.value
  if (!s.length) return null
  const start = s[0]!
  const end = s[s.length - 1]!
  if (s.length !== end - start + 1) return null
  const hit = layoutSections.value.find((sec) => sec.start === start && sec.end === end)
  if (hit) return hit
  return {
    id: `sel${start}-${end}`,
    start,
    end,
    patch:
      cloneSheetMeasureLayoutPatch(props.project.view.sheetMeasureLayout?.[start]) ?? {
        chordOffsetY: 0,
        exprOffsetY: 0,
      },
  }
})

const inspectPatch = computed((): SheetMeasureLayoutPatch => ({
  ...(selectedSection.value?.patch ?? {}),
}))

function sectionLabel(sec: { start: number; end: number }): string {
  if (sec.start === sec.end) return `m${sec.start + 1}`
  return `m${sec.start + 1}–${sec.end + 1}`
}

/** Bumped so Paste button reactivity tracks the shared clipboard. */
const clipTick = ref(0)
const hasLayoutClip = computed(() => {
  clipTick.value
  return sheetMeasureLayoutClipboardHasEntries()
})

function applyToSelection(patch: SheetMeasureLayoutPatch): void {
  if (!selectedSorted.value.length) return
  store.setSheetMeasureLayoutMany(selectedSorted.value, patch)
}

function nudgeSelectionY(delta: number, field: 'chordOffsetY' | 'exprOffsetY'): void {
  if (!selectedSorted.value.length) return
  applyToSelection({
    ...inspectPatch.value,
    [field]: (inspectPatch.value[field] ?? 0) + delta,
  })
}

function clearSelectionTweaks(): void {
  if (!selectedSorted.value.length) return
  store.clearSheetCustomizationsInMeasures(selectedSorted.value, {
    detectSegments: props.detectSegments,
  })
  props.clearMarkSelection?.()
  emit('update:selectedMeasureIndices', [])
}

function copyTweaks(): void {
  copySheetMeasureLayoutClipboard(
    props.project.view.sheetMeasureLayout,
    selectedSorted.value,
    inspectPatch.value,
  )
  clipTick.value++
}

function cutTweaks(): void {
  copyTweaks()
  if (!sheetMeasureLayoutClipboardHasEntries()) return
  markSheetMeasureLayoutClipboardCut()
  clipTick.value++
  store.clearSheetCustomizationsInMeasures(selectedSorted.value, {
    detectSegments: props.detectSegments,
  })
  props.clearMarkSelection?.()
  emit('update:selectedMeasureIndices', [])
}

const measureCount = computed(() => {
  const mLen = measureTicks(props.project.timeSignature, props.project.ppq)
  const len = sheetEngraveLengthTicks(props.project, mLen)
  return Math.max(1, Math.ceil(len / Math.max(1, mLen)))
})

function pasteTweaks(): void {
  if (!selectedSorted.value.length) return
  const result = pasteSheetMeasureLayoutClipboard(
    props.project.view.sheetMeasureLayout,
    selectedSorted.value[0]!,
    measureCount.value,
  )
  clipTick.value++
  if (!result) return
  store.replaceSheetMeasureLayout(result.map)
  if (result.destIndices.length) {
    emit('update:selectedMeasureIndices', result.destIndices)
  }
}

function selectTroubleMeasures(): void {
  emit('update:selectedMeasureIndices', [...(props.troubleMeasureIndices ?? [])])
}

function selectAllSections(): void {
  emit(
    'update:selectedMeasureIndices',
    layoutSections.value.flatMap((s) => measureIndexRange(s.start, s.end)),
  )
}

function clearMeasureSelection(): void {
  emit('update:selectedMeasureIndices', [])
}

const hasLayoutOverrides = computed(() => sheetHasLayoutOverrides(props.project))
/** Snapshot when the Reset menu opens (viewport selection is not a prop ref). */
const markSelSnapshot = ref<SheetMarkSel | null>(null)

function toggleResetMenu(): void {
  resetMenuOpen.value = !resetMenuOpen.value
  if (resetMenuOpen.value) {
    markSelSnapshot.value = props.getMarkSelection?.() ?? null
  }
}

function closeResetMenu(): void {
  resetMenuOpen.value = false
  markSelSnapshot.value = null
}

function resetSelectedMark(): void {
  const sel = markSelSnapshot.value ?? props.getMarkSelection?.() ?? null
  if (!sel) return
  store.clearSheetMark(sel)
  props.clearMarkSelection?.()
  closeResetMenu()
}

function resetSelectedMarkFromDock(): void {
  markSelSnapshot.value = props.getMarkSelection?.() ?? null
  resetSelectedMark()
}

function resetSelectedSection(): void {
  clearSelectionTweaks()
  closeResetMenu()
}

function resetAllLayoutOverrides(): void {
  store.resetSheetLayoutOverrides()
  props.clearMarkSelection?.()
  closeResetMenu()
}

function autoFixSelection(): void {
  const targets = selectedSorted.value.length
    ? selectedSorted.value
    : (props.troubleMeasureIndices ?? [])
  emit('autoFix', targets.length ? targets : undefined)
}

function handleLayoutHotkeyAction(action: SheetLayoutHotkeyAction): boolean {
  switch (action.type) {
    case 'nudgeMeasureY': {
      if (!selectedSorted.value.length) return false
      nudgeSelectionY(action.delta, action.field)
      return true
    }
    case 'clearMeasureTweaks':
      clearSelectionTweaks()
      return true
    case 'copyMeasureTweaks':
      copyTweaks()
      return true
    case 'cutMeasureTweaks':
      cutTweaks()
      return true
    case 'pasteMeasureTweaks':
      pasteTweaks()
      return true
    default:
      return false
  }
}

defineExpose({
  showAutoFixStatus,
  handleLayoutHotkeyAction,
  openFeature,
  peekActiveFeature: () => activeFeature.value,
})
</script>

<template>
  <section
    class="format-panel"
    aria-label="Sheet format"
    @pointerdown.capture="onFormatPointerDown"
  >
    <header class="head">
      <div>
        <div class="title-row">
          <button
            v-if="activeFeature"
            type="button"
            class="back"
            title="All format features"
            @click="backToFeatures"
          >
            ←
          </button>
          <h3 class="title">
            {{ activeFeatureMeta ? activeFeatureMeta.title : 'Sheet format' }}
          </h3>
        </div>
        <p class="hint">
          <template v-if="!activeFeature">
            Settings for <strong>{{ layoutLabel }}</strong> only. Pick a feature to adjust.
          </template>
          <template v-else>
            {{ activeFeatureMeta?.blurb }} · <strong>{{ layoutLabel }}</strong> view
          </template>
        </p>
      </div>
      <button type="button" class="close" title="Close" @click="$emit('close')">✕</button>
    </header>

    <div class="scroll">
      <div v-if="!activeFeature" class="feature-grid" role="navigation" aria-label="Format features">
        <button
          v-for="f in FORMAT_FEATURES"
          :key="f.id"
          type="button"
          class="feature-card"
          @click="openFeature(f.id)"
        >
          <span class="feature-title">{{ f.title }}</span>
          <span class="feature-blurb">{{ f.blurb }}</span>
        </button>
      </div>

      <div v-show="activeFeature === 'page'" class="feature-panel">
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
              @input="numInput('sheetScoreScale', $event)"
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
                @input="numInput('sheetPageWidthIn', $event)"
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
                @input="numInput('sheetPageHeightIn', $event)"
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
                @change="toggleChecked(store.setSheetShowPageNumbers, $event)"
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
                  @input="numInput('sheetPageNumberSize', $event)"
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
      </div>

      <div v-show="activeFeature === 'staff'" class="feature-panel">
        <div class="group-body">
          <label class="inline-row">
            <span>Clef preset</span>
            <select
              class="sel"
              :value="project.view.sheetStaveGap ?? 'tight'"
              @change="onStaveGap"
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
              @input="numInput('sheetStaveGapFine', $event)"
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
              @input="numInput('sheetSystemGap', $event)"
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
              @input="numInput('sheetClefGutter', $event)"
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
              @input="numInput('sheetBottomMargin', $event)"
            />
          </label>
        </div>
      </div>

      <div v-show="activeFeature === 'measures'" class="feature-panel">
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
              @input="numInput('sheetMeasureScale', $event)"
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
              @input="numInput('sheetNoteSpacing', $event)"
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
              @input="numInput('sheetMinBarWidth', $event)"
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
      </div>

      <div v-show="activeFeature === 'layout'" class="feature-panel">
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
              @click="selectTroubleMeasures"
            >
              Select trouble
            </button>
            <button
              type="button"
              class="btn btn-ghost"
              :disabled="!layoutSections.length"
              :title="tagRollTip('Select every layout section')"
              @click="selectAllSections"
            >
              Select sections
            </button>
            <button
              type="button"
              class="btn btn-ghost"
              :disabled="!selectedSorted.length"
              @click="clearMeasureSelection"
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
              @click="autoFixSelection"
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
                @input="onSectionXyX(Number(($event.target as HTMLInputElement).value))"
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
                @input="onSectionXyY(Number(($event.target as HTMLInputElement).value))"
              />
            </label>
            <div class="foot-actions">
              <button type="button" class="btn btn-ghost" @click="clearSelectionTweaks">
                Clear section
              </button>
              <button type="button" class="btn btn-ghost" @click="copyTweaks">Copy</button>
              <button type="button" class="btn btn-ghost" @click="cutTweaks">Cut</button>
              <button
                type="button"
                class="btn"
                :disabled="!hasLayoutClip || !selectedSorted.length"
                @click="pasteTweaks"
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
                  @click.stop="toggleResetMenu"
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
                    @click="resetSelectedMark"
                  >
                    Selected mark
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    :disabled="!selectedSorted.length"
                    @click="resetSelectedSection"
                  >
                    Selected section
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    :disabled="!hasLayoutOverrides"
                    @click="resetAllLayoutOverrides"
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
            <button type="button" class="undo-link" @click="undoAutoFix">Undo</button>
          </p>
        </div>
      </div>

      <div v-show="activeFeature === 'lyrics'" class="feature-panel">
        <div class="group-body">
          <TagRollSheetLyricsControls :project="project" />
        </div>
      </div>

      <div v-show="activeFeature === 'customizations'" class="feature-panel">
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
              @click="resetAllLayoutOverrides()"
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
              @click="resetSelectedMarkFromDock"
            >
              Reset selected mark
            </button>
            <button
              type="button"
              class="btn btn-ghost"
              :disabled="!selectedSorted.length"
              :title="tagRollTip('Clear all customizations in the selected Layout measures')"
              @click="resetSelectedSection"
            >
              Reset selected measures
            </button>
          </div>
        </div>
      </div>

      <div v-show="activeFeature === 'marks'" class="feature-panel">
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
              @change="toggleChecked(store.setSheetShowSketchChords, $event)"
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
              @change="toggleChecked(store.setSheetShowDetectedChords, $event)"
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
              @input="numInput('sheetTopMargin', $event)"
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
              @input="numInput('sheetChordGap', $event)"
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
              @input="numInput('sheetRampBandScale', $event)"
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
                @click.stop="toggleResetMenu"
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
                  @click="resetSelectedMark"
                >
                  Selected mark
                </button>
                <button
                  type="button"
                  role="menuitem"
                  :disabled="!selectedSorted.length"
                  @click="resetSelectedSection"
                >
                  Selected section
                </button>
                <button
                  type="button"
                  role="menuitem"
                  :disabled="!hasLayoutOverrides"
                  @click="resetAllLayoutOverrides"
                >
                  All mark &amp; section overrides
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div v-show="activeFeature === 'engraving'" class="feature-panel">
        <div class="group-body">
          <label class="inline-row">
            <span>Music font</span>
            <select
              class="sel"
              :value="project.view.sheetMusicFont ?? 'bravura'"
              @change="onMusicFont"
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
              @change="onTextFont"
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
              @input="numInput('sheetStaffLineWeight', $event)"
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
              @input="numInput('sheetStemLength', $event)"
            />
          </label>
          <label class="toggle-row" :class="{ on: project.view.sheetPartNames === true }">
            <span class="toggle-title">Part names</span>
            <input
              type="checkbox"
              class="setting-switch"
              role="switch"
              :checked="project.view.sheetPartNames === true"
              @change="toggleChecked(store.setSheetPartNames, $event)"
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
                @input="numInput('sheetPartNameSize', $event)"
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
                @input="numInput('sheetPartNameGap', $event)"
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
                @input="numInput('sheetPartNameOffsetY', $event)"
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
                @input="numInput('sheetPartNameGutter', $event)"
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
              @change="toggleChecked(store.setSheetNoteColors, $event)"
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
              @change="toggleChecked(store.setSheetPlaybackHighlight, $event)"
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
              @change="toggleChecked(store.setSheetShowEngravedHeader, $event)"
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
              @change="toggleChecked(store.setSheetShowEngravedFooter, $event)"
            />
          </label>
        </div>
      </div>
    </div>

    <footer class="foot">
      <p class="foot-hint">
        Defaults are saved separately for Continuous and Page. Your custom default overlays the system
        default.
      </p>
      <div class="foot-actions">
        <button
          type="button"
          class="btn btn-ghost"
          :title="tagRollTip(`Save current Format as my default for ${layoutLabel}`)"
          @click="onSaveDefault"
        >
          Save as my default
        </button>
        <button
          type="button"
          class="btn btn-ghost"
          :title="
            tagRollTip(
              hasCustomDefault
                ? `Reset to my ${layoutLabel} default`
                : `Reset to system ${layoutLabel} defaults`,
            )
          "
          @click="store.resetSheetFormat()"
        >
          {{ hasCustomDefault ? 'Reset to my default' : 'Reset to defaults' }}
        </button>
      </div>
      <button
        v-if="hasCustomDefault"
        type="button"
        class="reset-link"
        :title="tagRollTip(`Remove saved ${layoutLabel} default (system defaults remain)`)"
        @click="onClearDefault"
      >
        Clear saved {{ layoutLabel }} default
      </button>
    </footer>
  </section>
</template>

<style scoped>
.format-panel {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  min-height: 0;
  height: 100%;
  padding: 0.35rem 0.45rem 0.55rem;
}
.head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.5rem;
}
.title-row {
  display: flex;
  align-items: center;
  gap: 0.35rem;
}
.back {
  flex: 0 0 auto;
  border: 1px solid var(--border);
  background: transparent;
  color: var(--fg);
  border-radius: 6px;
  width: 1.75rem;
  height: 1.75rem;
  cursor: pointer;
  font-size: 0.85rem;
  line-height: 1;
}
.title {
  margin: 0;
  font-size: 0.95rem;
  font-weight: 750;
}
.feature-grid {
  display: grid;
  grid-template-columns: 1fr;
  gap: 0.4rem;
}
.feature-card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.15rem;
  text-align: left;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: color-mix(in srgb, var(--bg) 92%, var(--fg) 4%);
  color: var(--fg);
  padding: 0.55rem 0.65rem;
  cursor: pointer;
  font: inherit;
}
.feature-card:hover {
  border-color: color-mix(in srgb, var(--accent) 45%, var(--border));
  background: color-mix(in srgb, var(--accent) 10%, var(--bg));
}
.feature-title {
  font-size: 0.82rem;
  font-weight: 700;
}
.feature-blurb {
  font-size: 0.7rem;
  color: var(--muted);
  line-height: 1.3;
}
.feature-panel {
  min-width: 0;
}
.feature-panel .group-body {
  padding: 0;
}
.hint {
  margin: 0.2rem 0 0;
  font-size: 0.72rem;
  line-height: 1.35;
  color: var(--muted);
}
.close {
  flex: 0 0 auto;
  border: 1px solid var(--border);
  background: transparent;
  color: var(--fg);
  border-radius: 6px;
  width: 1.75rem;
  height: 1.75rem;
  cursor: pointer;
}
.scroll {
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  padding-right: 0.15rem;
}
.group {
  border: 1px solid var(--border);
  border-radius: 8px;
  background: color-mix(in srgb, var(--bg) 92%, var(--fg) 4%);
}
.group-title {
  cursor: pointer;
  list-style: none;
  padding: 0.45rem 0.55rem;
  font-size: 0.78rem;
  font-weight: 700;
  letter-spacing: 0.02em;
  text-transform: uppercase;
  color: var(--muted);
  user-select: none;
}
.group-title::-webkit-details-marker {
  display: none;
}
.group-title::before {
  content: '▸';
  display: inline-block;
  width: 0.9em;
  color: var(--fg);
  transition: transform 0.12s ease;
}
.group[open] > .group-title::before {
  transform: rotate(90deg);
}
.group-body {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  padding: 0 0.55rem 0.55rem;
}
.page-hint {
  margin: 0;
  font-size: 0.72rem;
  color: var(--muted);
  line-height: 1.3;
}
.segment {
  display: flex;
  gap: 0;
  border: 1px solid var(--border);
  border-radius: 8px;
  overflow: hidden;
}
.seg-btn {
  flex: 1;
  border: 0;
  background: transparent;
  color: var(--fg);
  padding: 0.35rem 0.5rem;
  font-size: 0.8rem;
  font-weight: 600;
  cursor: pointer;
}
.seg-btn + .seg-btn {
  border-left: 1px solid var(--border);
}
.seg-btn.on {
  background: color-mix(in srgb, var(--accent) 22%, transparent);
}
.slider-row {
  display: grid;
  grid-template-columns: 6.5rem 3.2rem 1fr;
  align-items: center;
  gap: 0.35rem;
  font-size: 0.78rem;
}
.slider-label {
  color: var(--fg);
}
.slider-val {
  text-align: right;
  font-variant-numeric: tabular-nums;
  color: var(--muted);
  font-size: 0.72rem;
}
.slider {
  width: 100%;
  accent-color: var(--accent);
}
.reset-link {
  align-self: flex-start;
  border: 0;
  background: transparent;
  color: var(--accent);
  font-size: 0.72rem;
  font-weight: 600;
  padding: 0.15rem 0;
  cursor: pointer;
  text-decoration: underline;
}
.num-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 0.35rem;
}
.num-field {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  font-size: 0.68rem;
  color: var(--muted);
  font-weight: 700;
}
.num-field input {
  width: 100%;
  box-sizing: border-box;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: var(--bg);
  color: var(--fg);
  padding: 0.25rem 0.3rem;
  font-size: 0.78rem;
  font-variant-numeric: tabular-nums;
}
.num-field input:disabled {
  opacity: 0.55;
}
.inline-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  font-size: 0.78rem;
}
.sel {
  min-width: 8rem;
  max-width: 60%;
  font-size: 0.78rem;
  padding: 0.25rem 0.35rem;
  border-radius: 6px;
  border: 1px solid var(--border);
  background: var(--bg);
  color: var(--fg);
}
.toggle-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  padding: 0.2rem 0;
  font-size: 0.8rem;
}
.toggle-title {
  font-weight: 600;
}
.setting-switch {
  width: 2.2rem;
  height: 1.2rem;
  accent-color: var(--accent);
}
.preset-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
}
.preset {
  border: 1px solid var(--border);
  background: transparent;
  color: var(--fg);
  border-radius: 7px;
  padding: 0.3rem 0.55rem;
  font-size: 0.75rem;
  font-weight: 600;
  cursor: pointer;
}
.preset.on {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 18%, transparent);
}
.btn {
  border: 1px solid var(--border); background: var(--bg); color: var(--fg);
  border-radius: 7px; padding: 0.35rem 0.6rem; font-size: 0.78rem; font-weight: 600;
  cursor: pointer; align-self: flex-start;
}
.btn-ghost { background: transparent; }
.foot {
  display: flex; flex-direction: column; gap: 0.35rem;
  border-top: 1px solid var(--border); padding-top: 0.4rem;
}
.foot-hint { margin: 0; font-size: 0.68rem; line-height: 1.35; color: var(--muted); }
.foot-actions { display: flex; flex-wrap: wrap; gap: 0.35rem; }
.foot-actions .btn { flex: 1 1 auto; }
.custom-reset-list {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}
.custom-reset-btn {
  justify-content: flex-start;
  text-align: left;
}
.custom-reset-btn .muted {
  margin-left: 0.35rem;
  opacity: 0.7;
  font-weight: 500;
}
.reset-menu {
  position: relative;
  flex: 1 1 auto;
}
.reset-menu > .btn {
  width: 100%;
}
.reset-menu-panel {
  position: absolute;
  right: 0;
  bottom: calc(100% + 4px);
  z-index: 8;
  min-width: 12.5rem;
  padding: 0.25rem;
  border-radius: 8px;
  border: 1px solid color-mix(in srgb, var(--border, #ccc) 80%, #999);
  background: var(--panel, #fff);
  box-shadow: 0 6px 18px color-mix(in srgb, #000 16%, transparent);
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
}
.reset-menu-panel button {
  margin: 0;
  padding: 0.4rem 0.55rem;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 0.82rem;
  text-align: left;
  cursor: pointer;
}
.reset-menu-panel button:hover:not(:disabled) {
  background: color-mix(in srgb, var(--accent, #2a6f97) 12%, transparent);
}
.reset-menu-panel button:disabled {
  opacity: 0.45;
  cursor: default;
}
.inspect-label {
  margin: 0.15rem 0 0;
  font-size: 0.78rem;
  font-weight: 700;
  color: var(--fg);
}
.fix-status {
  margin: 0.15rem 0 0;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.35rem 0.55rem;
  font-size: 0.72rem;
  font-weight: 600;
  color: color-mix(in srgb, var(--accent) 80%, var(--fg));
}
.undo-link {
  border: none;
  background: transparent;
  color: inherit;
  font: inherit;
  font-weight: 700;
  text-decoration: underline;
  cursor: pointer;
  padding: 0;
}
</style>
