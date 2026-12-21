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
import { tagRollTip } from '../../lib/tagRoll/shortcuts'
import { useTagRollStore } from '../../stores/tagRoll'
import TagRollSheetLyricsControls from './TagRollSheetLyricsControls.vue'
import TagRollSheetFormatPageFeature from './TagRollSheetFormatPageFeature.vue'
import TagRollSheetFormatStaffFeature from './TagRollSheetFormatStaffFeature.vue'
import TagRollSheetFormatMeasuresFeature from './TagRollSheetFormatMeasuresFeature.vue'
import TagRollSheetFormatLayoutFeature from './TagRollSheetFormatLayoutFeature.vue'
import TagRollSheetFormatMarksFeature from './TagRollSheetFormatMarksFeature.vue'
import TagRollSheetFormatCustomizationsFeature from './TagRollSheetFormatCustomizationsFeature.vue'
import TagRollSheetFormatEngravingFeature from './TagRollSheetFormatEngravingFeature.vue'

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
const isPage = computed(() => layout.value === 'page')
const layoutLabel = computed(() => (isPage.value ? 'Page' : 'Continuous'))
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
        <TagRollSheetFormatPageFeature :project="project" />
      </div>

      <div v-show="activeFeature === 'staff'" class="feature-panel">
        <TagRollSheetFormatStaffFeature :project="project" />
      </div>

      <div v-show="activeFeature === 'measures'" class="feature-panel">
        <TagRollSheetFormatMeasuresFeature :project="project" />
      </div>

      <div v-show="activeFeature === 'layout'" class="feature-panel">
        <TagRollSheetFormatLayoutFeature
          :project="project"
          :selected-sorted="selectedSorted"
          :selected-section="selectedSection"
          :inspect-patch="inspectPatch"
          :layout-sections="layoutSections"
          :trouble-measure-indices="troubleMeasureIndices"
          :has-layout-clip="hasLayoutClip"
          :reset-menu-open="resetMenuOpen"
          :mark-sel-snapshot="markSelSnapshot"
          :has-layout-overrides="hasLayoutOverrides"
          :auto-fix-status="autoFixStatus"
          :section-label="sectionLabel"
          @select-trouble="selectTroubleMeasures"
          @select-all-sections="selectAllSections"
          @clear-selection="clearMeasureSelection"
          @auto-fix-selection="autoFixSelection"
          @clear-selection-tweaks="clearSelectionTweaks"
          @copy-tweaks="copyTweaks"
          @cut-tweaks="cutTweaks"
          @paste-tweaks="pasteTweaks"
          @toggle-reset-menu="toggleResetMenu"
          @reset-selected-mark="resetSelectedMark"
          @reset-selected-section="resetSelectedSection"
          @reset-all-overrides="resetAllLayoutOverrides"
          @undo-auto-fix="undoAutoFix"
          @section-xy-x="onSectionXyX"
          @section-xy-y="onSectionXyY"
        />
      </div>

      <div v-show="activeFeature === 'lyrics'" class="feature-panel">
        <div class="group-body">
          <TagRollSheetLyricsControls :project="project" />
        </div>
      </div>

      <div v-show="activeFeature === 'customizations'" class="feature-panel">
        <TagRollSheetFormatCustomizationsFeature
          :project="project"
          :customization-counts="customizationCounts"
          :has-layout-overrides="hasLayoutOverrides"
          :selected-sorted="selectedSorted"
          :get-mark-selection="getMarkSelection"
          @reset-all-overrides="resetAllLayoutOverrides"
          @reset-selected-mark-dock="resetSelectedMarkFromDock"
          @reset-selected-section="resetSelectedSection"
        />
      </div>

      <div v-show="activeFeature === 'marks'" class="feature-panel">
        <TagRollSheetFormatMarksFeature
          :project="project"
          :selected-sorted="selectedSorted"
          :reset-menu-open="resetMenuOpen"
          :mark-sel-snapshot="markSelSnapshot"
          :has-layout-overrides="hasLayoutOverrides"
          @auto-fix="emit('autoFix', undefined)"
          @toggle-reset-menu="toggleResetMenu"
          @reset-selected-mark="resetSelectedMark"
          @reset-selected-section="resetSelectedSection"
          @reset-all-overrides="resetAllLayoutOverrides"
        />
      </div>

      <div v-show="activeFeature === 'engraving'" class="feature-panel">
        <TagRollSheetFormatEngravingFeature :project="project" />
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
.group-body {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  padding: 0;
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
.btn {
  border: 1px solid var(--border);
  background: var(--bg);
  color: var(--fg);
  border-radius: 7px;
  padding: 0.35rem 0.6rem;
  font-size: 0.78rem;
  font-weight: 600;
  cursor: pointer;
  align-self: flex-start;
}
.btn-ghost {
  background: transparent;
}
.foot {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  border-top: 1px solid var(--border);
  padding-top: 0.4rem;
}
.foot-hint {
  margin: 0;
  font-size: 0.68rem;
  line-height: 1.35;
  color: var(--muted);
}
.foot-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
}
.foot-actions .btn {
  flex: 1 1 auto;
}
</style>
