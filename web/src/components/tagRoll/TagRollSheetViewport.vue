<script setup lang="ts">
/**
 * View-mode sheet surface — VexFlow continuous / page score.
 */
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import type { ChordAnalysisSegment } from '../../domain/arranging/chordAnalysisBar'
import {
  TAG_ROLL_SHEET_PAGE_VIEW_ZOOM_MAX,
  TAG_ROLL_SHEET_PAGE_VIEW_ZOOM_MIN,
  TAG_ROLL_SHEET_ZOOM_MIN,
  type TagRollProject,
} from '../../lib/tagRoll/types'
import { SHEET_SCREEN_RENDER_RATIO } from '../../lib/tagRoll/sheetPage'
import {
  renderVexSheetScore,
  type VexScoreLayoutResult,
} from '../../lib/tagRoll/sheetScore/renderVexScore'
import { applySheetPartMuteStyles } from '../../lib/tagRoll/sheetScore/sheetScoreOverlays'
import { clampSheetZoom, minPxPerBeatToFillSheet } from '../../lib/tagRoll/zoomFill'
import { pointerDistance } from '../../lib/tagRoll/zoomPan'
import { layoutLocalFromClient, visualPxToLayoutPx } from '../../lib/uiScale'
import { followPlayheadContentScrollX } from '../../lib/tagRoll/followPlayheadScroll'
import { nearestStackOnsetTick } from '../../lib/tagRoll/notesAtTick'
import { useTagRollStore } from '../../stores/tagRoll'
import { useSheetMarkInteraction } from '../../composables/useSheetMarkInteraction'
import { useSheetAutoFixEpisode } from '../../composables/useSheetAutoFixEpisode'
import { useSheetViewportMarks } from '../../composables/useSheetViewportMarks'
import { useSheetViewportChrome } from '../../composables/useSheetViewportChrome'
import TagRollSheetMarksLayer from './TagRollSheetMarksLayer.vue'
import TagRollSheetMetaChrome from './TagRollSheetMetaChrome.vue'

const PLAYHEAD_HIT = 10
const DRAG_SLOP = 6
const RULER_H = 28

const props = defineProps<{
  project: TagRollProject
  /** Tag Roll transport is running — drives in-measure playback highlights. */
  playing?: boolean
  /** Live Detected lane segments (for optional sheet chord boxes). */
  detectSegments?: readonly ChordAnalysisSegment[]
  /** Measures selected in the NLE layout strip (highlighted on the score). */
  selectedMeasureIndices?: readonly number[]
  /** Edit layout mode — mark outlines, drag, Alt-click measure select. */
  layoutEdit?: boolean
  /**
   * Print / overlay preview: same engrave + meta/chords as page view, no
   * transport chrome, content-sized (parent scrolls), scroll pinned at origin.
   */
  preview?: boolean
}>()

const emit = defineEmits<{
  scroll: [scrollX: number, scrollY: number]
  playhead: [tick: number]
  sheetZoom: [zoom: number]
  sheetPageViewZoom: [zoom: number]
  /** Click a stack column: seek + optional Hear-stack audition. */
  auditionColumn: [payload: { tick: number; movePlayhead: boolean }]
  /** Measure selection from Alt-click / score interaction. */
  'update:selectedMeasureIndices': [indices: number[]]
  /** Measures that currently host overlapping marks. */
  'update:troubleMeasureIndices': [indices: number[]]
  /** Brief autofix outcome for the NLE status chip. */
  autoFixStatus: [message: string]
}>()

const store = useTagRollStore()
const projectRef = computed(() => props.project)
const detectSegmentsRef = computed(() => props.detectSegments)
const selectedMeasureIndicesRef = computed(() => props.selectedMeasureIndices)

const layoutEdit = computed(() => !!props.layoutEdit && !props.preview)
const previewMode = computed(() => !!props.preview)

const wrapRef = ref<HTMLElement | null>(null)
const scoreHostRef = ref<HTMLElement | null>(null)
const cssW = ref(640)
const cssH = ref(360)
const layout = ref<VexScoreLayoutResult | null>(null)
const renderError = ref<string | null>(null)
let renderGen = 0

const sheetZoom = computed(() => props.project.view.sheetZoom)
const sheetLayout = computed(() =>
  previewMode.value ? 'page' : (props.project.view.sheetLayout ?? 'continuous'),
)
const measureSizing = computed(() => props.project.view.sheetMeasureSizing ?? 'dynamic')
const showLyrics = computed(() => props.project.view.sheetShowLyrics !== false)
const scrollX = computed(() =>
  previewMode.value ? 0 : props.project.view.sheetScrollX,
)
const scrollY = computed(() =>
  previewMode.value ? 0 : props.project.view.sheetScrollY,
)

const showEngravedHeader = computed(
  () => props.project.view.sheetShowEngravedHeader !== false,
)

const hasMetaHeader = computed(
  () =>
    showEngravedHeader.value &&
    !!(
      props.project.title?.trim() ||
      props.project.subtitle?.trim() ||
      props.project.composer?.trim() ||
      props.project.arranger?.trim()
    ),
)
const showEngravedFooter = computed(
  () => props.project.view.sheetShowEngravedFooter !== false,
)

const hasMetaFooter = computed(
  () => showEngravedFooter.value && !!props.project.sheetNote?.trim(),
)

const isPageLayout = computed(() => sheetLayout.value === 'page')

/** Sheet display magnification (1 = 100%) — continuous and page. */
const pageViewZoom = computed(() => {
  const z = props.project.view.sheetPageViewZoom ?? 1
  return Math.max(
    TAG_ROLL_SHEET_PAGE_VIEW_ZOOM_MIN,
    Math.min(TAG_ROLL_SHEET_PAGE_VIEW_ZOOM_MAX, z),
  )
})

const sheetSizeScale = computed(() => props.project.view.sheetScoreScale ?? 1)

/**
 * Display magnification. Engraving stays at base geometry — zoom only
 * makes the score look bigger/smaller, never reflows measures.
 * Measure density is `sheetZoom` (Format → Measure sizing).
 */
const displayZoom = computed(() => pageViewZoom.value)

/**
 * Paint zoom after supersampling: engrave at {@link SHEET_SCREEN_RENDER_RATIO}×,
 * then CSS-zoom back so staff/lyric edges stay sharp (avoids blurry transform:scale).
 */
const scrollerZoom = computed(
  () => displayZoom.value / SHEET_SCREEN_RENDER_RATIO,
)

const markSizeScale = computed(
  () =>
    layout.value?.sizeScale ??
    sheetSizeScale.value * SHEET_SCREEN_RENDER_RATIO,
)
const markUi = useSheetMarkInteraction({
  store,
  scrollerZoom,
  sizeScale: markSizeScale,
  onCancelPan: () => {
    gesture = null
  },
})
const markSelection = markUi.markSelection
const clearMarkSelection = markUi.clearMarkSelection
const nudgeSelected = markUi.nudgeSelected
const onChordMarkPointerDown = markUi.onChordPointerDown
const onExprMarkPointerDown = markUi.onExprPointerDown
const onLyricMarkPointerDown = markUi.onLyricPointerDown
const onRestMarkPointerDown = markUi.onRestPointerDown
const onChordMarkDblClick = markUi.onChordDblClick
const onExprMarkDblClick = markUi.onExprDblClick
const onLyricMarkDblClick = markUi.onLyricDblClick
const onRestMarkDblClick = markUi.onRestDblClick

const autoFixUi = useSheetAutoFixEpisode({
  store,
  isAutoOn: () => props.project.view.sheetAutoFixOverlaps === true,
  onStatus: (message) => emit('autoFixStatus', message),
})

const marks = useSheetViewportMarks({
  project: projectRef,
  detectSegments: detectSegmentsRef,
  selectedMeasureIndices: selectedMeasureIndicesRef,
  layout,
  layoutEdit,
  autoFixUi,
  clearMarkSelection,
  emit,
})
const {
  overlapMarkIds,
  exprMarks,
  chordMarkBoxes,
  lyricMarkBoxes,
  restMarkBoxes,
  selectedMeasureHighlights,
  overlapCount,
  layoutEditEmptyHint,
  runAutoFixOverlaps,
  selectMeasureAt,
} = marks

const chrome = useSheetViewportChrome({
  project: projectRef,
  layout,
  hasMetaHeader,
  hasMetaFooter,
  isPageLayout,
  previewMode,
  sheetSizeScale,
  scrollerZoom,
  scrollX,
  scrollY,
  cssW,
  cssH,
})
const {
  titleBandPx,
  sheetSizeStyle,
  metaHeaderH,
  scoreContentH,
  scoreContentW,
  pageTitleStyle,
  pageFooterStyle,
  continuousMetaPadStyle,
  showPageNumbers,
  pageNumberStyle,
  centerPadX,
  centerPadY,
  rulerH,
  wrapStyle,
  scrollerStyle,
} = chrome

function minZoom(): number {
  if (sheetLayout.value === 'page') return TAG_ROLL_SHEET_ZOOM_MIN
  return minPxPerBeatToFillSheet(
    cssW.value,
    props.project.lengthTicks,
    props.project.timeSignature,
    props.project.ppq,
  )
}

function clampZoom(z: number): number {
  return clampSheetZoom(z, Math.max(TAG_ROLL_SHEET_ZOOM_MIN, minZoom()))
}

function emitZoom(z: number): void {
  const next = clampZoom(z)
  if (next === sheetZoom.value) return
  emit('sheetZoom', next)
}

function clampPageViewZoom(z: number): number {
  return Math.max(
    TAG_ROLL_SHEET_PAGE_VIEW_ZOOM_MIN,
    Math.min(TAG_ROLL_SHEET_PAGE_VIEW_ZOOM_MAX, Math.round(z * 100) / 100),
  )
}

function emitPageViewZoom(z: number): void {
  const next = clampPageViewZoom(z)
  if (next === pageViewZoom.value) return
  emit('sheetPageViewZoom', next)
}

function ensureFillWidth(): void {
  if (sheetLayout.value === 'page') return
  if (measureSizing.value === 'dynamic') return
  const min = minZoom()
  if (sheetZoom.value < min) emitZoom(min)
}

function ensureScrollInBounds(): void {
  const next = clampScroll(scrollX.value, scrollY.value)
  if (next.x !== scrollX.value || next.y !== scrollY.value) {
    emit('scroll', next.x, next.y)
  }
}

function nudgeTimeZoom(delta: number): void {
  const step = delta > 0 ? 0.1 : -0.1
  emitPageViewZoom(pageViewZoom.value + step * Math.max(1, Math.round(Math.abs(delta) / 2)))
}

type Ptr = { id: number; x: number; y: number }
const pointers = new Map<number, Ptr>()

type Gesture =
  | {
      kind: 'pan'
      originX: number
      originY: number
      startClientX: number
      startClientY: number
      moved: boolean
    }
  | { kind: 'playhead'; grabOffsetTicks: number; moved: boolean; startClientX: number; startClientY: number }
  | { kind: 'pinch'; startDist: number; startZoom: number }

let gesture: Gesture | null = null

function clampTick(tick: number): number {
  return Math.max(0, Math.min(props.project.lengthTicks, tick))
}

function localPoint(e: PointerEvent): { x: number; y: number } | null {
  const wrap = wrapRef.value
  if (!wrap) return null
  const r = wrap.getBoundingClientRect()
  return layoutLocalFromClient(e.clientX, e.clientY, r)
}

/** Content coords inside the VexFlow host (below meta header; paint / layout space). */
function contentPointFromLocal(local: { x: number; y: number }): { x: number; y: number } {
  const z = scrollerZoom.value
  return {
    x: (local.x - centerPadX.value + scrollX.value) / z,
    y:
      (local.y - rulerH.value - centerPadY.value + scrollY.value - metaHeaderH.value * z) /
      z,
  }
}

const playheadTick = computed(() => props.project.view.playheadTick)

const playheadPoint = computed((): { x: number; y: number } => {
  const lay = layout.value
  if (!lay) return { x: 0, y: 0 }
  return lay.tickToPoint(playheadTick.value)
})

type PlaybackHighlight = {
  id: string
  x: number
  y: number
  w: number
  h: number
}

/** Highlight the engraved measure that currently contains the playhead. */
const playbackHighlights = computed((): PlaybackHighlight[] => {
  if (
    !props.playing ||
    props.project.view.sheetPlaybackHighlight === false ||
    !layout.value
  ) {
    return []
  }
  const lay = layout.value
  const t = playheadTick.value
  let m =
    lay.measures.find((row) => t >= row.startTick && t < row.endTick) ?? null
  if (!m && lay.measures.length) {
    m = lay.measures[lay.measures.length - 1]!
  }
  if (!m) return []
  return [
    {
      id: `meas-${m.measureIndex}`,
      x: m.x,
      y: m.y,
      w: Math.max(8, m.width),
      h: lay.systemBodyHeight,
    },
  ]
})

function playheadScreenX(): number {
  return playheadPoint.value.x * scrollerZoom.value - scrollX.value + centerPadX.value
}

function playheadHit(local: { x: number; y: number }): boolean {
  const lay = layout.value
  if (!lay) return false
  if (local.y <= RULER_H) return Math.abs(local.x - playheadScreenX()) <= PLAYHEAD_HIT
  const pt = playheadPoint.value
  const content = contentPointFromLocal(local)
  const rowH = lay.systemBodyHeight
  const hit = PLAYHEAD_HIT / scrollerZoom.value
  return (
    Math.abs(content.x - pt.x) <= hit &&
    content.y >= pt.y - 4 / scrollerZoom.value &&
    content.y <= pt.y + rowH + 4 / scrollerZoom.value
  )
}

function tickFromLocal(local: { x: number; y: number }): number {
  const lay = layout.value
  if (!lay) return 0
  const c = contentPointFromLocal(local)
  return lay.pointToTick(c.x, c.y)
}

/** Chord / sketch onsets so clicks can land on a stack without a note attack. */
function stackExtraOnsets(): number[] {
  const out: number[] = []
  for (const s of props.project.harmonySketch ?? []) {
    if (s.startTick >= 0) out.push(s.startTick)
  }
  for (const s of props.detectSegments ?? []) {
    if (s.startTick >= 0 && s.rootPc != null) out.push(s.startTick)
  }
  return out
}

/** Snap a raw sheet hit to the nearest note/chord stack onset. */
function stackTickFromLocal(local: { x: number; y: number }): number {
  const raw = tickFromLocal(local)
  return nearestStackOnsetTick(raw, {
    notes: props.project.notes,
    extraOnsets: stackExtraOnsets(),
    maxTick: props.project.lengthTicks,
  })
}

function emitSeekAudition(tick: number): void {
  const t = clampTick(tick)
  emit('auditionColumn', { tick: t, movePlayhead: true })
}

function maxScrollX(): number {
  const w = scoreContentW.value || cssW.value
  return Math.max(0, w - cssW.value)
}

function maxScrollY(): number {
  const h = scoreContentH.value + RULER_H
  // When centered, no vertical scroll needed.
  if (centerPadY.value > 0) return 0
  return Math.max(0, h - cssH.value)
}

function clampScroll(x: number, y: number): { x: number; y: number } {
  return {
    x: Math.max(0, Math.min(maxScrollX(), x)),
    y: Math.max(0, Math.min(maxScrollY(), y)),
  }
}

async function rerender(): Promise<void> {
  const host = scoreHostRef.value
  if (!host) return
  const gen = ++renderGen
  renderError.value = null
  try {
    const baseDpi = props.project.view.sheetPageDpi ?? 144
    const userSize = props.project.view.sheetScoreScale ?? 1
    // Supersample: paint at ratio× DPI/Size, CSS-zoom back with scrollerZoom.
    const paintDpi = baseDpi * SHEET_SCREEN_RENDER_RATIO
    const paintSize = userSize * SHEET_SCREEN_RENDER_RATIO
    const next = await renderVexSheetScore({
      host,
      project: props.project,
      pxPerBeat: sheetZoom.value,
      showLyrics: showLyrics.value,
      straightLyrics: props.project.view.sheetStraightLyrics !== false,
      sheetLayout: sheetLayout.value,
      measureSizing: measureSizing.value,
      fullJustify: props.project.view.sheetFullJustify !== false,
      pageWidthIn: props.project.view.sheetPageWidthIn ?? 8.5,
      pageHeightIn: props.project.view.sheetPageHeightIn ?? 11,
      pageDpi: paintDpi,
      headerBandPx: isPageLayout.value
        ? titleBandPx.value * SHEET_SCREEN_RENDER_RATIO
        : 0,
      noteColors: props.project.view.sheetNoteColors === true,
      showCrossoverMarks: props.project.view.sheetShowCrossoverMarks !== false,
      staveGap: props.project.view.sheetStaveGap ?? 'normal',
      measureScale: props.project.view.sheetMeasureScale ?? 1,
      noteSpacing: props.project.view.sheetNoteSpacing ?? 1,
      beatStretch: props.project.view.sheetBeatStretch ?? 1,
      staveGapFine: props.project.view.sheetStaveGapFine ?? 1,
      systemGap: props.project.view.sheetSystemGap ?? 1,
      topMargin: props.project.view.sheetTopMargin ?? 1,
      lyricSize: props.project.view.sheetLyricSize ?? 16,
      lyricWeight: props.project.view.sheetLyricWeight ?? 'normal',
      lyricDodgeGap: props.project.view.sheetLyricDodgeGap ?? 1,
      lyricBackshift: props.project.view.sheetLyricBackshift ?? 1,
      lyricOffsets: props.project.view.sheetLyricOffsets ?? {},
      lyricPartVisible: props.project.view.sheetLyricPartVisible ?? {},
      lyricMarkLayouts: props.project.view.sheetLyricMarkLayout ?? {},
      restLayouts: props.project.view.sheetRestLayout ?? {},
      paddingScale: props.project.view.sheetPadding ?? 1,
      minBarWidth: props.project.view.sheetMinBarWidth ?? 1,
      clefGutter: props.project.view.sheetClefGutter ?? 1,
      timeFactor: props.project.view.sheetTimeFactor ?? 1,
      bottomMargin: props.project.view.sheetBottomMargin ?? 1,
      musicFont: props.project.view.sheetMusicFont,
      textFont: props.project.view.sheetTextFont,
      staffLineWeight: props.project.view.sheetStaffLineWeight ?? 1,
      stemLength: props.project.view.sheetStemLength ?? 0.8,
      showPartNames: props.project.view.sheetPartNames === true,
      partNameSize: props.project.view.sheetPartNameSize ?? 11,
      partNameGap: props.project.view.sheetPartNameGap ?? 1.25,
      partNameOffsetY: props.project.view.sheetPartNameOffsetY ?? 0,
      partNameGutter: props.project.view.sheetPartNameGutter ?? 1,
      marginLeftIn: props.project.view.sheetMarginLeftIn ?? 0.3,
      marginRightIn: props.project.view.sheetMarginRightIn ?? 0.3,
      marginTopIn: props.project.view.sheetMarginTopIn ?? 0.3,
      marginBottomIn: props.project.view.sheetMarginBottomIn ?? 0.3,
      engravingScale: paintSize,
      scoreScale: paintSize,
      chordDetectSegments: props.detectSegments,
    })
    if (gen !== renderGen) return
    layout.value = next
    // Print preview always shows full ink (ignore mixer mute focus).
    if (!previewMode.value) applySheetPartMuteStyles(host, props.project.mix)
    // Drop stale vertical scroll when content now fits centered.
    if (centerPadY.value > 0 && scrollY.value !== 0) {
      emit('scroll', scrollX.value, 0)
    }
    ensureScrollInBounds()
  } catch (e) {
    if (gen !== renderGen) return
    renderError.value = e instanceof Error ? e.message : 'Sheet render failed'
    layout.value = null
  }
}

function measure(): void {
  const wrap = wrapRef.value
  if (!wrap) return
  if (previewMode.value) {
    const parent = wrap.parentElement
    cssW.value = Math.max(
      1,
      Math.floor(parent?.clientWidth ?? wrap.clientWidth),
    )
    cssH.value = Math.max(1, Math.ceil(scoreContentH.value) || 1)
  } else {
    cssW.value = Math.max(1, Math.floor(wrap.clientWidth))
    cssH.value = Math.max(1, Math.floor(wrap.clientHeight))
  }
  ensureFillWidth()
  ensureScrollInBounds()
}

function onPointerDown(e: PointerEvent): void {
  if (e.button !== 0) return
  // Print preview is read-only — parent scrolls the full score.
  if (previewMode.value) return
  // Marks own their pointer session — don't start a sheet pan.
  if (
    markUi.isMarkDragging() ||
    (e.target as HTMLElement | null)?.closest?.('.sheet-mark')
  ) {
    return
  }
  const wrap = wrapRef.value
  if (!wrap) return
  wrap.setPointerCapture(e.pointerId)
  const local = localPoint(e)
  if (!local) return
  pointers.set(e.pointerId, { id: e.pointerId, x: e.clientX, y: e.clientY })

  if (pointers.size === 2) {
    const pts = [...pointers.values()]
    gesture = {
      kind: 'pinch',
      startDist: pointerDistance(pts[0]!, pts[1]!),
      startZoom: pageViewZoom.value,
    }
    return
  }

  if (local.y <= rulerH.value || playheadHit(local)) {
    const tickAt = stackTickFromLocal(local)
    gesture = {
      kind: 'playhead',
      grabOffsetTicks: tickAt - props.project.view.playheadTick,
      moved: false,
      startClientX: e.clientX,
      startClientY: e.clientY,
    }
    emit('playhead', tickAt)
    return
  }

  gesture = {
    kind: 'pan',
    originX: scrollX.value,
    originY: scrollY.value,
    startClientX: e.clientX,
    startClientY: e.clientY,
    moved: false,
  }
}

function onPointerMove(e: PointerEvent): void {
  const p = pointers.get(e.pointerId)
  if (p) {
    p.x = e.clientX
    p.y = e.clientY
  }

  if (gesture?.kind === 'pinch' && pointers.size >= 2) {
    const pts = [...pointers.values()]
    const dist = pointerDistance(pts[0]!, pts[1]!)
    if (gesture.startDist > 0) {
      const factor = dist / gesture.startDist
      emitPageViewZoom(gesture.startZoom * factor)
    }
    return
  }

  if (!gesture) return

  if (gesture.kind === 'playhead') {
    const dx = visualPxToLayoutPx(e.clientX - gesture.startClientX)
    const dy = visualPxToLayoutPx(e.clientY - gesture.startClientY)
    if (!gesture.moved && Math.hypot(dx, dy) > DRAG_SLOP) gesture.moved = true
    const local = localPoint(e)
    if (!local) return
    // Drag scrub stays continuous; click (no drag) snapped on pointer-down / pointer-up.
    emit(
      'playhead',
      gesture.moved ? clampTick(tickFromLocal(local)) : stackTickFromLocal(local),
    )
    return
  }

  if (gesture.kind === 'pan') {
    if (markUi.isMarkDragging()) return
    const dx = visualPxToLayoutPx(e.clientX - gesture.startClientX)
    const dy = visualPxToLayoutPx(e.clientY - gesture.startClientY)
    if (!gesture.moved && Math.hypot(dx, dy) > DRAG_SLOP) gesture.moved = true
    if (!gesture.moved) return
    const next = clampScroll(gesture.originX - dx, gesture.originY - dy)
    emit('scroll', next.x, next.y)
  }
}

function onPointerUp(e: PointerEvent): void {
  const wasPan = gesture?.kind === 'pan' ? gesture : null
  const wasPlayhead = gesture?.kind === 'playhead' ? gesture : null
  pointers.delete(e.pointerId)
  if (pointers.size < 2 && gesture?.kind === 'pinch') gesture = null
  if (pointers.size === 0) gesture = null
  try {
    ;(e.currentTarget as HTMLElement).releasePointerCapture?.(e.pointerId)
  } catch {
    /* ignore */
  }
  // Click (no drag): seek playhead to nearest chord stack + hear-stack audition.
  if (wasPlayhead && !wasPlayhead.moved && e.button === 0) {
    const local = localPoint(e)
    if (local) emitSeekAudition(stackTickFromLocal(local))
    return
  }
  // Click (no drag): Alt-click selects a measure into the NLE strip (Edit layout only).
  // Otherwise seek to the nearest chord stack under the pointer (Hear stack / playback start).
  if (wasPan && !wasPan.moved && e.button === 0) {
    const local = localPoint(e)
    if (local && e.altKey && layoutEdit.value) {
      const c = contentPointFromLocal(local)
      selectMeasureAt(c.x, c.y, {
        toggle: e.metaKey || e.ctrlKey,
        extend: e.shiftKey,
      })
    } else if (
      !(e.target as HTMLElement | null)?.closest?.(
        '.sheet-mark',
      )
    ) {
      clearMarkSelection()
      if (local) emitSeekAudition(stackTickFromLocal(local))
    }
  }
}

function onExprMarkPointerDownGuarded(
  m: { id: string; source: string },
  e: PointerEvent,
): void {
  if (!layoutEdit.value) return
  onExprMarkPointerDown(m, e)
}

function onChordMarkPointerDownGuarded(
  box: { id: string; spanId?: string; fallbackKey?: string },
  e: PointerEvent,
): void {
  if (!layoutEdit.value) return
  onChordMarkPointerDown(box, e)
}

function onExprMarkDblClickGuarded(
  m: { id: string; source: string },
  e: MouseEvent,
): void {
  if (!layoutEdit.value) return
  onExprMarkDblClick(m, e)
}

function onChordMarkDblClickGuarded(
  box: { id: string; spanId?: string; fallbackKey?: string },
  e: MouseEvent,
): void {
  if (!layoutEdit.value) return
  onChordMarkDblClick(box, e)
}

function onLyricMarkPointerDownGuarded(
  box: { id: string; noteId: string; fallbackKey: string },
  e: PointerEvent,
): void {
  if (!layoutEdit.value) return
  onLyricMarkPointerDown(box, e)
}

function onLyricMarkDblClickGuarded(
  box: { id: string; noteId: string; fallbackKey: string },
  e: MouseEvent,
): void {
  if (!layoutEdit.value) return
  onLyricMarkDblClick(box, e)
}

function onRestMarkPointerDownGuarded(
  box: { id: string; restKey: string; degree: number },
  e: PointerEvent,
): void {
  if (!layoutEdit.value) return
  onRestMarkPointerDown(box, e)
}

function onRestMarkDblClickGuarded(
  box: { id: string; restKey: string; degree: number },
  e: MouseEvent,
): void {
  if (!layoutEdit.value) return
  onRestMarkDblClick(box, e)
}

function onWheel(e: WheelEvent): void {
  // Preview overlay scrolls its own canvas — don't steal the wheel.
  if (previewMode.value) return
  e.preventDefault()
  // Ctrl/Meta+wheel: measure density (px/beat). Plain wheel: display %.
  if (e.ctrlKey || e.metaKey) {
    emitZoom(sheetZoom.value + (e.deltaY > 0 ? -4 : 4))
    return
  }
  if (e.shiftKey) {
    emit('scroll', clampScroll(scrollX.value + e.deltaY, scrollY.value).x, scrollY.value)
    return
  }
  if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
    emit('scroll', clampScroll(scrollX.value + e.deltaX, scrollY.value).x, scrollY.value)
    return
  }
  // Tall score: vertical pan. Short/centered score: display zoom.
  if (maxScrollY() > 0) {
    emit('scroll', scrollX.value, clampScroll(scrollX.value, scrollY.value + e.deltaY).y)
    return
  }
  emitPageViewZoom(pageViewZoom.value + (e.deltaY > 0 ? -0.08 : 0.08))
}

let ro: ResizeObserver | null = null

onMounted(() => {
  measure()
  ro = new ResizeObserver(() => {
    measure()
  })
  if (wrapRef.value) ro.observe(wrapRef.value)
  window.addEventListener('resize', measure)
  void nextTick(() => void rerender())
})

onUnmounted(() => {
  ro?.disconnect()
  window.removeEventListener('resize', measure)
  markUi.dispose()
  autoFixUi.reset()
  renderGen++
})

watch(
  () => [
    props.project.notes,
    props.project.parts,
    props.project.lengthTicks,
    props.project.clefFamily,
    props.project.preferFlats,
    props.project.tonality,
    props.project.timeSignature.numerator,
    props.project.timeSignature.denominator,
    props.project.view.sheetZoom,
    props.project.view.sheetLayout,
    props.project.view.sheetMeasureSizing,
    props.project.view.sheetFullJustify,
    props.project.view.sheetPageWidthIn,
    props.project.view.sheetPageHeightIn,
    props.project.view.sheetPageDpi,
    props.project.view.sheetShowLyrics,
    props.project.view.sheetStraightLyrics,
    props.project.view.sheetNoteColors,
    props.project.view.sheetShowCrossoverMarks,
    props.project.view.sheetStaveGap,
    props.project.view.sheetMeasureScale,
    props.project.view.sheetNoteSpacing,
    props.project.view.sheetBeatStretch,
    props.project.view.sheetStaveGapFine,
    props.project.view.sheetSystemGap,
    props.project.view.sheetTopMargin,
    props.project.view.sheetLyricSize,
    props.project.view.sheetLyricWeight,
    props.project.view.sheetLyricDodgeGap,
    props.project.view.sheetLyricBackshift,
    props.project.view.sheetLyricOffsets,
    props.project.view.sheetLyricPartVisible,
    props.project.view.sheetShowEngravedHeader,
    props.project.view.sheetShowEngravedFooter,
    props.project.view.sheetPadding,
    props.project.view.sheetMinBarWidth,
    props.project.view.sheetClefGutter,
    props.project.view.sheetTimeFactor,
    props.project.view.sheetBottomMargin,
    props.project.view.sheetMusicFont,
    props.project.view.sheetTextFont,
    props.project.view.sheetStaffLineWeight,
    props.project.view.sheetStemLength,
    props.project.view.sheetPartNames,
    props.project.view.sheetPartNameSize,
    props.project.view.sheetPartNameGap,
    props.project.view.sheetPartNameOffsetY,
    props.project.view.sheetPartNameGutter,
    props.project.view.sheetMarginLeftIn,
    props.project.view.sheetMarginRightIn,
    props.project.view.sheetMarginTopIn,
    props.project.view.sheetMarginBottomIn,
    props.project.view.sheetEngravingScale,
    props.project.view.sheetScoreScale,
    props.project.view.sheetShowSketchChords,
    props.project.view.sheetShowDetectedChords,
    props.project.view.sheetChordMarkStyle,
    props.project.view.sheetChordLabelMode,
    props.project.view.sheetChordGap,
    props.project.view.sheetChordOffsetY,
    props.project.view.sheetExprOffsetY,
    props.project.view.sheetRampBandScale,
    props.project.view.sheetChordMarkLayout,
    props.project.view.sheetLyricMarkLayout,
    props.project.view.sheetRestLayout,
    props.project.view.sheetMeasureLayout,
    props.project.harmonySketch,
    props.detectSegments,
    props.project.expressions,
    props.project.tempoMarkers,
    props.project.title,
    props.project.subtitle,
    props.project.composer,
    props.project.arranger,
    props.project.sheetNote,
  ],
  () => {
    ensureFillWidth()
    void rerender()
  },
  { deep: true },
)

// Display zoom is CSS-only — keep scroll in bounds when magnification changes.
watch(
  () => props.project.view.sheetPageViewZoom,
  () => {
    if (centerPadY.value > 0 && scrollY.value !== 0) {
      emit('scroll', scrollX.value, 0)
    }
    ensureScrollInBounds()
  },
)

/** Mute/solo changes grey ink without a full re-engrave. */
watch(
  () => props.project.mix,
  () => {
    if (previewMode.value) return
    const host = scoreHostRef.value
    if (!host || !layout.value) return
    applySheetPartMuteStyles(host, props.project.mix)
  },
  { deep: true },
)

/**
 * Jump-scroll so the given measure indices are on-screen (Layout lane / Format).
 * Uses the first measure for focus; expands Y for page systems when needed.
 */
function ensureMeasuresIntoView(
  indices: readonly number[],
  opts?: { focusRatio?: number },
): void {
  const lay = layout.value
  if (!lay?.measures.length || !indices.length) return
  const sorted = [...new Set(indices.filter((i) => Number.isInteger(i) && i >= 0))].sort(
    (a, b) => a - b,
  )
  if (!sorted.length) return
  const focusMi = sorted[0]!
  const focus = lay.measures.find((m) => m.measureIndex === focusMi)
  if (!focus) return
  const z = scrollerZoom.value
  const contentX = (focus.x + focus.width * 0.15) * z
  const nextX = followPlayheadContentScrollX({
    playheadContentX: contentX,
    scrollX: scrollX.value,
    viewportW: cssW.value,
    contentW: lay.width * z,
    focusRatio: opts?.focusRatio ?? 0.28,
  })
  let nextY = scrollY.value
  if (centerPadY.value <= 0) {
    const margin = 24
    const viewTop = scrollY.value
    const viewBot = scrollY.value + Math.max(1, cssH.value - RULER_H)
    let y0 = Infinity
    let y1 = -Infinity
    for (const mi of sorted) {
      const m = lay.measures.find((x) => x.measureIndex === mi)
      if (!m) continue
      const top = (m.y + metaHeaderH.value) * z
      const bot = top + lay.systemBodyHeight * z
      y0 = Math.min(y0, top)
      y1 = Math.max(y1, bot)
    }
    if (Number.isFinite(y0) && Number.isFinite(y1)) {
      if (y0 < viewTop + margin) nextY = Math.max(0, y0 - margin)
      else if (y1 > viewBot - margin) {
        nextY = y1 - (cssH.value - RULER_H) + margin
      }
    }
  }
  const clamped = clampScroll(nextX ?? scrollX.value, nextY)
  if (clamped.x !== scrollX.value || clamped.y !== scrollY.value) {
    emit('scroll', clamped.x, clamped.y)
  }
}

defineExpose({
  cssH,
  cssW,
  nudgeTimeZoom,
  runAutoFixOverlaps,
  getMarkSelection: () => markSelection.value,
  clearMarkSelection,
  nudgeSelected,
  ensureMeasuresIntoView,
  getLayout: () => layout.value,
  getPageCount: () => Math.max(1, layout.value?.pages.length ?? 1),
  /** Keep the playhead on-screen (same jump-scroll policy as the piano roll). */
  followPlayheadIntoView(tick: number, opts?: { focusRatio?: number }): void {
    const lay = layout.value
    if (!lay) return
    const z = scrollerZoom.value
    const pt = lay.tickToPoint(Math.max(0, tick))
    const nextX = followPlayheadContentScrollX({
      playheadContentX: pt.x * z,
      scrollX: scrollX.value,
      viewportW: cssW.value,
      contentW: lay.width * z,
      focusRatio: opts?.focusRatio,
    })
    let nextY = scrollY.value
    if (sheetLayout.value === 'page' && centerPadY.value <= 0) {
      const contentY = (pt.y + metaHeaderH.value) * z
      const viewTop = scrollY.value
      const viewBot = scrollY.value + Math.max(1, cssH.value - RULER_H)
      const margin = 24
      const rowH = lay.systemBodyHeight * z
      if (contentY < viewTop + margin) {
        nextY = Math.max(0, contentY - margin)
      } else if (contentY + rowH > viewBot - margin) {
        nextY = contentY + rowH - (cssH.value - RULER_H) + margin
      }
    }
    const clamped = clampScroll(nextX ?? scrollX.value, nextY)
    if (clamped.x !== scrollX.value || clamped.y !== scrollY.value) {
      emit('scroll', clamped.x, clamped.y)
    }
  },
})
</script>

<template>
  <div
    ref="wrapRef"
    class="sheet-wrap"
    :class="{
      'page-layout': isPageLayout,
      'layout-edit': layoutEdit,
      preview: previewMode,
    }"
    :style="wrapStyle"
    aria-label="Sheet music view"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerUp"
    @pointercancel="onPointerUp"
    @wheel="onWheel"
  >
    <div v-if="!previewMode" class="ruler" aria-hidden="true">
      <div
        v-if="layout"
        class="ph-tri"
        :style="{ transform: `translateX(${playheadScreenX()}px)` }"
      />
    </div>
    <div class="score-scroller" :style="scrollerStyle">
      <!-- Continuous: title above the strip. Page: title is inside page 1 (below). -->
      <TagRollSheetMetaChrome
        variant="continuous-header"
        :project="project"
        :has-meta-header="hasMetaHeader"
        :has-meta-footer="hasMetaFooter"
        :is-page-layout="isPageLayout"
        :sheet-size-style="sheetSizeStyle"
        :continuous-meta-pad-style="continuousMetaPadStyle"
        :page-title-style="pageTitleStyle"
        :page-footer-style="pageFooterStyle"
      />
      <div class="score-body" :style="sheetSizeStyle">
        <div
          v-for="pg in layout?.pages ?? []"
          :key="`page-${pg.index}`"
          class="page-frame"
          :style="{
            width: `${pg.width}px`,
            height: `${pg.height}px`,
            transform: `translate(0, ${pg.y}px)`,
          }"
          aria-hidden="true"
        >
          <span
            v-if="showPageNumbers"
            class="page-label"
            :style="pageNumberStyle"
          >{{ pg.index + 1 }}</span>
        </div>
        <TagRollSheetMetaChrome
          variant="page-header"
          :project="project"
          :has-meta-header="hasMetaHeader"
          :has-meta-footer="hasMetaFooter"
          :is-page-layout="isPageLayout"
          :sheet-size-style="sheetSizeStyle"
          :continuous-meta-pad-style="continuousMetaPadStyle"
          :page-title-style="pageTitleStyle"
          :page-footer-style="pageFooterStyle"
        />
        <div ref="scoreHostRef" class="score-host" />
        <TagRollSheetMarksLayer
          :layout-edit="layoutEdit"
          :preview-mode="previewMode"
          :mark-selection="markSelection"
          :overlap-mark-ids="overlapMarkIds"
          :expr-marks="exprMarks"
          :chord-mark-boxes="chordMarkBoxes"
          :lyric-mark-boxes="lyricMarkBoxes"
          :rest-mark-boxes="restMarkBoxes"
          :selected-measure-highlights="selectedMeasureHighlights"
          :playback-highlights="playbackHighlights"
          :playhead="
            layout && !previewMode
              ? {
                  x: playheadPoint.x,
                  y: playheadPoint.y,
                  height: layout.systemBodyHeight,
                }
              : null
          "
          @expr-pointer-down="onExprMarkPointerDownGuarded"
          @expr-dbl-click="onExprMarkDblClickGuarded"
          @chord-pointer-down="onChordMarkPointerDownGuarded"
          @chord-dbl-click="onChordMarkDblClickGuarded"
          @lyric-pointer-down="onLyricMarkPointerDownGuarded"
          @lyric-dbl-click="onLyricMarkDblClickGuarded"
          @rest-pointer-down="onRestMarkPointerDownGuarded"
          @rest-dbl-click="onRestMarkDblClickGuarded"
        />
        <TagRollSheetMetaChrome
          v-if="layout?.pages?.length"
          variant="page-footer"
          :project="project"
          :has-meta-header="hasMetaHeader"
          :has-meta-footer="hasMetaFooter"
          :is-page-layout="isPageLayout"
          :sheet-size-style="sheetSizeStyle"
          :continuous-meta-pad-style="continuousMetaPadStyle"
          :page-title-style="pageTitleStyle"
          :page-footer-style="pageFooterStyle"
        />
      </div>
      <TagRollSheetMetaChrome
        variant="continuous-footer"
        :project="project"
        :has-meta-header="hasMetaHeader"
        :has-meta-footer="hasMetaFooter"
        :is-page-layout="isPageLayout"
        :sheet-size-style="sheetSizeStyle"
        :continuous-meta-pad-style="continuousMetaPadStyle"
        :page-title-style="pageTitleStyle"
        :page-footer-style="pageFooterStyle"
      />
    </div>
    <p v-if="renderError" class="err" role="alert">{{ renderError }}</p>
    <div v-if="!previewMode && layoutEditEmptyHint" class="layout-empty-hint" role="status">
      {{ layoutEditEmptyHint }}
    </div>
    <div
      v-else-if="!previewMode && layoutEdit && overlapCount > 0"
      class="overlap-banner"
      role="status"
    >
      {{ overlapCount }} overlap{{ overlapCount === 1 ? '' : 's' }} — click a mark to nudge
    </div>
  </div>
</template>

<style scoped>
.sheet-wrap {
  position: relative;
  flex: 1 1 auto;
  min-height: 0;
  min-width: 0;
  overflow: hidden;
  /* Match page paper — Continuous strip should read as white score paper. */
  background: #fff;
  border: 1px solid var(--border);
  border-radius: 8px;
  touch-action: none;
  cursor: grab;
}
.sheet-wrap.page-layout {
  /* Desk behind centered Letter pages */
  background: #e4e1da;
}
.sheet-wrap:active {
  cursor: grabbing;
}
.sheet-wrap.preview {
  flex: none;
  overflow: visible;
  border: none;
  border-radius: 0;
  cursor: default;
  touch-action: auto;
  /* Desk matches page view so Letter frames read the same. */
  background: #e4e1da;
}
.sheet-wrap.preview:active {
  cursor: default;
}
.ruler {
  position: absolute;
  inset: 0 0 auto 0;
  height: 28px;
  z-index: 3;
  background: #f3f3f3;
  border-bottom: 1px solid #e0e0e0;
  pointer-events: none;
}
.ph-tri {
  position: absolute;
  top: 4px;
  left: 0;
  width: 0;
  height: 0;
  border-left: 6px solid transparent;
  border-right: 6px solid transparent;
  border-top: 10px solid #c45c26;
  margin-left: -6px;
}
.score-scroller {
  position: absolute;
  top: 28px;
  left: 0;
  transform-origin: 0 0;
}
.score-body {
  position: relative;
  min-width: 100%;
}
.page-frame {
  position: absolute;
  left: 0;
  top: 0;
  z-index: 0;
  box-sizing: border-box;
  background: #fff;
  border: 1px solid color-mix(in srgb, var(--border) 70%, #bbb);
  box-shadow: 0 2px 10px color-mix(in srgb, #000 12%, transparent);
  pointer-events: none;
}
.page-label {
  position: absolute;
  font-family: var(--sheet-text-font, serif);
  font-weight: 600;
  letter-spacing: 0.02em;
  line-height: 1;
  color: #6a655c;
  pointer-events: none;
  user-select: none;
}
.score-host {
  position: relative;
  z-index: 1;
  min-width: 100%;
  background: transparent;
}
.score-host :deep(svg) {
  display: block;
  font-synthesis: none;
  text-rendering: geometricPrecision;
  shape-rendering: geometricPrecision;
}
/* Keep notation text crisp; lyric Bold stroke is applied inline (sheet-lyric-weighted). */
.score-host :deep(svg text:not(.sheet-lyric-lane):not(.sheet-lyric-annotation):not(.sheet-lyric-weighted)) {
  -webkit-text-stroke: 0 !important;
  font-synthesis: none !important;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
}
.score-host :deep(svg text.sheet-lyric-lane),
.score-host :deep(svg text.sheet-lyric-annotation) {
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
}
/* Part chips / mixer mute — keep geometry, fade ink for focus. */
.score-host :deep(.sheet-part-muted) {
  opacity: 0.22;
}
.err {
  position: absolute;
  left: 12px;
  bottom: 12px;
  margin: 0;
  color: #a33;
  font-size: 0.85rem;
  z-index: 4;
}
.layout-empty-hint,
.overlap-banner {
  position: absolute;
  left: 12px;
  bottom: 12px;
  z-index: 6;
  max-width: min(28rem, calc(100% - 24px));
  padding: 0.35rem 0.55rem;
  border-radius: 6px;
  font-size: 0.75rem;
  line-height: 1.35;
  pointer-events: none;
}
.layout-empty-hint {
  background: color-mix(in srgb, var(--accent, #2a6f97) 12%, #fff);
  border: 1px solid color-mix(in srgb, var(--accent, #2a6f97) 35%, transparent);
  color: color-mix(in srgb, var(--accent, #2a6f97) 70%, #1a1a1a);
}
.overlap-banner {
  background: color-mix(in srgb, #c45c26 18%, #fff);
  border: 1px solid color-mix(in srgb, #c45c26 45%, transparent);
  color: #5a2e12;
}

</style>
