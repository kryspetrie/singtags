<script setup lang="ts">
/**
 * View-mode sheet surface — VexFlow continuous / page score.
 */
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import type { ChordAnalysisSegment } from '../../domain/arranging/chordAnalysisBar'
import {
  buildSheetChordMarkBoxes,
  collectSheetChordMarkSpans,
  sheetChordMarkLayoutOpts,
  sheetExprClearanceAboveStaffPx,
  sheetFermataOverlayTop,
} from '../../lib/tagRoll/sheetChordMarks'
import { buildSheetLyricMarkBoxes } from '../../lib/tagRoll/sheetLyricMarks'
import { buildSheetRestMarkBoxes } from '../../lib/tagRoll/sheetRestMarks'
import {
  estimateSheetTitleBandPx,
  normalizeSheetPageNumberAlign,
  SHEET_LYRIC_SIZE_DEFAULT,
  SHEET_PAGE_NUMBER_SIZE_DEFAULT,
  sheetLyricSizePtToPx,
  sheetPageEdgeMarginsPx,
  sheetPageNumberSizePtToPx,
} from '../../lib/tagRoll/sheetFormat'
import { sheetTextFontCssStack } from '../../lib/tagRoll/sheetFonts'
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
import { isRampStickyMarker } from '../../lib/tagRoll/tempoMap'
import { clampSheetZoom, minPxPerBeatToFillSheet } from '../../lib/tagRoll/zoomFill'
import { pointerDistance } from '../../lib/tagRoll/zoomPan'
import { layoutLocalFromClient, visualPxToLayoutPx } from '../../lib/uiScale'
import { followPlayheadContentScrollX } from '../../lib/tagRoll/followPlayheadScroll'
import {
  listOverlappingMarkIds,
  sheetStaffCollisionBandHeight,
  type SheetOverlapBox,
} from '../../lib/tagRoll/sheetAutoSpace'
import { tagRollTip } from '../../lib/tagRoll/shortcuts'
import { nearestStackOnsetTick } from '../../lib/tagRoll/notesAtTick'
import { measureTicks } from '../../lib/tagRoll/tempoMap'
import { useTagRollStore } from '../../stores/tagRoll'
import { useSheetMarkInteraction } from '../../composables/useSheetMarkInteraction'
import { useSheetAutoFixEpisode } from '../../composables/useSheetAutoFixEpisode'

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

const overlapMarkIds = ref<string[]>([])
/** Latest overlap boxes for Auto-fix (geometry pass). */
const latestOverlapBoxes = ref<SheetOverlapBox[]>([])
const selectedMeasureSet = computed(
  () => new Set(props.selectedMeasureIndices ?? []),
)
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

/** Title band reserved in the score (page 1 / strip). 0 when header off. */
const titleBandPx = computed(() =>
  estimateSheetTitleBandPx(props.project, hasMetaHeader.value, sheetSizeScale.value),
)

/** Format Size in paint space (supersampled; CSS zoom brings it back to screen). */
const sheetSizeStyle = computed(
  () =>
    ({
      '--sheet-size': String(sheetSizeScale.value * SHEET_SCREEN_RENDER_RATIO),
    }) as Record<string, string>,
)

/**
 * Extra scroll chrome above the SVG host (paint-space px before scrollerZoom).
 * Page mode: title sits inside page 1 (already in layout height) — don't double-count.
 * Continuous: title sits above the SVG strip.
 */
const metaHeaderH = computed(() =>
  isPageLayout.value ? 0 : titleBandPx.value * SHEET_SCREEN_RENDER_RATIO,
)
const metaFooterH = computed(() =>
  hasMetaFooter.value && !isPageLayout.value
    ? Math.round(36 * sheetSizeScale.value * SHEET_SCREEN_RENDER_RATIO)
    : 0,
)

/** Screen-space score height (paint layout × scroller zoom). */
const scoreContentH = computed(() => {
  const h = layout.value?.height ?? 0
  return (h + metaHeaderH.value + metaFooterH.value) * scrollerZoom.value
})

/** Screen-space score width. */
const scoreContentW = computed(
  () => (layout.value?.width ?? 0) * scrollerZoom.value,
)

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

/** If the viewport grew, bump zoom so measures still fill the width (equal continuous only). */
function ensureFillWidth(): void {
  if (sheetLayout.value === 'page') return
  // Dynamic sizing: don't force equal-based fill — that crushed Equal vs Dynamic contrast.
  if (measureSizing.value === 'dynamic') return
  const min = minZoom()
  if (sheetZoom.value < min) emitZoom(min)
}

/** Drop scroll that would leave empty space past the score after zoom/resize. */
function ensureScrollInBounds(): void {
  const next = clampScroll(scrollX.value, scrollY.value)
  if (next.x !== scrollX.value || next.y !== scrollY.value) {
    emit('scroll', next.x, next.y)
  }
}

/**
 * Media-bar ± time zoom → sheet display % (both layouts).
 * Ctrl/Meta+wheel adjusts measure density (`sheetZoom`) instead.
 */
function nudgeTimeZoom(delta: number): void {
  const step = delta > 0 ? 0.1 : -0.1
  emitPageViewZoom(pageViewZoom.value + step * Math.max(1, Math.round(Math.abs(delta) / 2)))
}

/**
 * Page-edge margins in paint-space px (inside the supersampled scroller).
 * Score engraving uses dpi×SHEET_SCREEN_RENDER_RATIO; overlay HTML must match.
 */
const pageEdgeMarginsPx = computed(() => {
  const baseDpi = props.project.view.sheetPageDpi ?? 144
  return sheetPageEdgeMarginsPx({
    ...props.project.view,
    sheetPageDpi: baseDpi * SHEET_SCREEN_RENDER_RATIO,
  })
})

function edgeBox(w: number, extra: Record<string, string> = {}) {
  const m = pageEdgeMarginsPx.value
  return {
    left: `${m.left}px`,
    width: `${Math.max(0, w - m.left - m.right)}px`,
    boxSizing: 'border-box' as const,
    ...extra,
  }
}
const pageTitleStyle = computed(() =>
  edgeBox(layout.value?.pages[0]?.width ?? 816 * SHEET_SCREEN_RENDER_RATIO, {
    top: `${pageEdgeMarginsPx.value.top}px`,
    // Match headerBandPx reserved in renderVexSheetScore (paint space).
    height: `${titleBandPx.value * SHEET_SCREEN_RENDER_RATIO}px`,
  }),
)
const pageFooterStyle = computed(() => {
  const pages = layout.value?.pages
  if (!pages?.length) return {}
  const last = pages[pages.length - 1]!
  const bottom = Math.max(
    28 * SHEET_SCREEN_RENDER_RATIO,
    pageEdgeMarginsPx.value.bottom,
  )
  return edgeBox(last.width, {
    transform: `translate(0, ${last.y + last.height - bottom}px)`,
  })
})
const continuousMetaPadStyle = computed(() => {
  const m = pageEdgeMarginsPx.value
  return {
    paddingLeft: `${m.left}px`,
    paddingRight: `${m.right}px`,
    paddingTop: `${m.top}px`,
    boxSizing: 'border-box' as const,
  }
})

const showPageNumbers = computed(
  () => isPageLayout.value && props.project.view.sheetShowPageNumbers !== false,
)

const pageNumberAlign = computed(() =>
  normalizeSheetPageNumberAlign(props.project.view.sheetPageNumberAlign),
)

/** Paint-space font size so CSS zoom lands at the configured point size on screen. */
const pageNumberStyle = computed(() => {
  const pt =
    props.project.view.sheetPageNumberSize ?? SHEET_PAGE_NUMBER_SIZE_DEFAULT
  const screenPx = sheetPageNumberSizePtToPx(pt)
  const inset = 10 * SHEET_SCREEN_RENDER_RATIO
  const bottom = 8 * SHEET_SCREEN_RENDER_RATIO
  const align = pageNumberAlign.value
  const pos: Record<string, string> = {
    fontSize: `${screenPx * SHEET_SCREEN_RENDER_RATIO}px`,
    bottom: `${bottom}px`,
  }
  if (align === 'left') {
    pos.left = `${inset}px`
    pos.right = 'auto'
    pos.textAlign = 'left'
    pos.transform = 'none'
  } else if (align === 'center') {
    pos.left = '50%'
    pos.right = 'auto'
    pos.textAlign = 'center'
    pos.transform = 'translateX(-50%)'
  } else {
    pos.right = `${inset}px`
    pos.left = 'auto'
    pos.textAlign = 'right'
    pos.transform = 'none'
  }
  return pos
})

/** Horizontal offset so a narrow page sits centered (page layout only). */
const centerPadX = computed(() => {
  if (!isPageLayout.value) return 0
  const w = scoreContentW.value
  if (w <= 0 || w >= cssW.value) return 0
  return Math.floor((cssW.value - w) / 2)
})

/** Vertical offset so a short score sits centered in the viewport. */
const centerPadY = computed(() => {
  if (previewMode.value) return 0
  const h = scoreContentH.value
  const avail = Math.max(0, cssH.value - RULER_H)
  if (h <= 0 || h >= avail) return 0
  return Math.floor((avail - h) / 2)
})

/** Ruler strip height — hidden in print preview. */
const rulerH = computed(() => (previewMode.value ? 0 : RULER_H))

/** Content-sized wrap for overlay preview (parent scrolls the full score). */
const previewWrapStyle = computed(() => {
  if (!previewMode.value) return undefined
  const h = Math.max(1, Math.ceil(scoreContentH.value))
  // At least as wide as the parent so centerPadX can center the Letter page.
  const w = Math.max(1, Math.ceil(scoreContentW.value), cssW.value)
  return {
    height: `${h}px`,
    width: `${w}px`,
    maxWidth: '100%',
  } as Record<string, string>
})

/** Format → Text font for HTML title / chords / expr (matches SVG + print). */
const wrapStyle = computed(() => {
  const font = {
    '--sheet-text-font': sheetTextFontCssStack(props.project.view.sheetTextFont),
  } as Record<string, string>
  return previewWrapStyle.value
    ? { ...previewWrapStyle.value, ...font }
    : font
})

/**
 * Pan/center are screen px; CSS `zoom` means `translate` is pre-zoom (paint)
 * space — convert so the page actually centers instead of sitting left.
 */
const scrollerStyle = computed(() => {
  const z = scrollerZoom.value || 1
  const tx = (centerPadX.value - scrollX.value) / z
  const ty = (centerPadY.value - scrollY.value) / z
  return {
    transform: `translate(${tx}px, ${ty}px)`,
    transformOrigin: '0 0',
    zoom: String(z),
    // Preview hides the ruler; don't leave a 28px gap that clips the title band.
    ...(previewMode.value ? { top: '0px' } : {}),
  } as Record<string, string>
})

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

type SheetExprMark =
  | { id: string; source: 'tempo' | 'expr'; kind: 'fermata'; left: number; top: number }
  | {
      id: string
      source: 'tempo'
      kind: 'tempo'
      left: number
      top: number
      bpm: number
    }
  | {
      id: string
      source: 'expr'
      kind: 'rit' | 'accel'
      left: number
      top: number
      width: number
      label: string
      startBpm: number
      endBpm: number
    }

function measurePatchAtTick(tick: number) {
  const mLen = measureTicks(props.project.timeSignature, props.project.ppq)
  const mi = Math.max(0, Math.floor(tick / Math.max(1, mLen)))
  return {
    mi,
    patch: props.project.view.sheetMeasureLayout?.[mi],
  }
}

const exprMarks = computed((): SheetExprMark[] => {
  const lay = layout.value
  if (!lay) return []
  const out: SheetExprMark[] = []
  const globalDy = props.project.view.sheetExprOffsetY ?? 0
  // Above lyrics/notes, below chords — clearance includes above-staff lyric ink.
  const exprClear = sheetExprClearanceAboveStaffPx(props.project, {
    paintMul: SHEET_SCREEN_RENDER_RATIO,
  })
  const fermataClear = sheetExprClearanceAboveStaffPx(props.project, {
    paintMul: SHEET_SCREEN_RENDER_RATIO,
    fermataExtra: true,
  })

  for (const m of props.project.tempoMarkers) {
    if (isRampStickyMarker(m.id)) continue
    const pt = lay.tickToPoint(m.tick)
    const { patch } = measurePatchAtTick(m.tick)
    const dy = globalDy + (patch?.exprOffsetY ?? 0) + (m.layout?.dy ?? 0)
    const dx = m.layout?.dx ?? 0
    out.push({
      id: m.id,
      source: 'tempo',
      kind: 'tempo',
      left: pt.x + dx,
      top: pt.y - exprClear + dy,
      bpm: m.bpm,
    })
  }

  for (const ex of props.project.expressions) {
    if (ex.kind === 'fermata') {
      const pt = lay.tickToPoint(ex.tick)
      const anchor =
        lay.fermataAnchors?.find((a) => a.tick === ex.tick) ?? null
      const { patch } = measurePatchAtTick(ex.tick)
      const dy = globalDy + (patch?.exprOffsetY ?? 0) + (ex.layout?.dy ?? 0)
      const dx = ex.layout?.dx ?? 0
      // Prefer stem tip of the note; fallback is a short staff pad only.
      const top = anchor
        ? sheetFermataOverlayTop(anchor.stemTopY, lay.sizeScale) + dy
        : pt.y - fermataClear + dy
      out.push({
        id: ex.id,
        source: 'expr',
        kind: 'fermata',
        left: (anchor?.x ?? pt.x) + dx,
        top,
      })
    } else {
      const a = lay.tickToPoint(ex.startTick)
      const b = lay.tickToPoint(ex.endTick)
      const { patch } = measurePatchAtTick(ex.startTick)
      const dy =
        globalDy +
        (patch?.exprOffsetY ?? 0) +
        (ex.layout?.dy ?? 0)
      const dx = ex.layout?.dx ?? 0
      out.push({
        id: ex.id,
        source: 'expr',
        kind: ex.kind,
        left: Math.min(a.x, b.x) + dx,
        top: a.y - exprClear + dy,
        width: Math.abs(b.x - a.x),
        label: ex.kind === 'rit' ? 'rit.' : 'accel.',
        startBpm: ex.startBpm,
        endBpm: ex.endBpm,
      })
    }
  }
  return out
})

/** Chord mark geometry in paint space (matches supersampled layout). */
const chordMarkPaintOpts = computed(() =>
  sheetChordMarkLayoutOpts(props.project, {
    paintMul: SHEET_SCREEN_RENDER_RATIO,
  }),
)

const chordMarkBoxes = computed(() => {
  const lay = layout.value
  if (!lay) return []
  const spans = collectSheetChordMarkSpans(props.project, props.detectSegments)
  const opts = chordMarkPaintOpts.value
  // Apply per-measure chordOffsetY by adjusting global offset per box after build.
  const boxes = buildSheetChordMarkBoxes(lay, spans, opts)
  const mLen = measureTicks(props.project.timeSignature, props.project.ppq)
  return boxes.map((box) => {
    const tick = box.startTick ?? 0
    const mi = Math.max(0, Math.floor(tick / Math.max(1, mLen)))
    const patch = props.project.view.sheetMeasureLayout?.[mi]
    if (!patch?.chordOffsetY) return box
    // Same paint/layout px as mark drag + autofix lifts.
    return { ...box, top: box.top + patch.chordOffsetY }
  })
})

/** Straight-lane lyric hit targets (Edit layout only). */
const lyricMarkBoxes = computed(() => {
  if (!layoutEdit.value) return []
  const lay = layout.value
  if (!lay?.lyricLaidOut?.length) return []
  if (props.project.view.sheetShowLyrics === false) return []
  if (props.project.view.sheetStraightLyrics === false) return []
  return buildSheetLyricMarkBoxes(lay.lyricLaidOut, {
    sizeScale: lay.sizeScale,
    fontPx: sheetLyricSizePtToPx(
      props.project.view.sheetLyricSize ?? SHEET_LYRIC_SIZE_DEFAULT,
    ),
  })
})

/** Rest hit targets (Edit layout only) — Y-only staff-degree drag. */
const restMarkBoxes = computed(() => {
  if (!layoutEdit.value) return []
  const lay = layout.value
  if (!lay?.restLaidOut?.length) return []
  return buildSheetRestMarkBoxes(lay.restLaidOut, { sizeScale: lay.sizeScale })
})

function collectOverlapBoxes(): SheetOverlapBox[] {
  const boxes: SheetOverlapBox[] = []
  const mLen = measureTicks(props.project.timeSignature, props.project.ppq)
  const paintMul = SHEET_SCREEN_RENDER_RATIO
  const size = (props.project.view.sheetScoreScale ?? 1) * paintMul
  const chordH = chordMarkPaintOpts.value.boxHeight
  const lay = layout.value
  for (const b of chordMarkBoxes.value) {
    boxes.push({
      id: `chord:${b.spanId ?? b.id}`,
      left: b.left,
      top: b.top,
      width: b.width,
      height: chordH,
      kind: 'chord',
      measureIndex: Math.max(0, Math.floor((b.startTick ?? 0) / Math.max(1, mLen))),
    })
  }
  for (const m of exprMarks.value) {
    const h = (m.kind === 'fermata' ? 48 : m.kind === 'tempo' ? 18 : 22) * size
    const w = m.kind === 'rit' || m.kind === 'accel' ? m.width : 48 * size
    const src =
      m.source === 'tempo'
        ? props.project.tempoMarkers.find((t) => t.id === m.id)
        : props.project.expressions.find((e) => e.id === m.id)
    const tick =
      src && 'tick' in src
        ? src.tick
        : src && 'startTick' in src
          ? src.startTick
          : 0
    boxes.push({
      id: `${m.source}:${m.id}`,
      left: m.left,
      top: m.top,
      width: w,
      height: h,
      kind: 'expr',
      measureIndex: Math.max(0, Math.floor(tick / Math.max(1, mLen))),
    })
  }
  // Lyric syllables (above-staff especially) so expr/chords clear them.
  if (
    lay?.lyricLaidOut?.length &&
    props.project.view.sheetShowLyrics !== false &&
    props.project.view.sheetStraightLyrics !== false
  ) {
    const lyricBoxes = buildSheetLyricMarkBoxes(lay.lyricLaidOut, {
      sizeScale: lay.sizeScale,
      fontPx: sheetLyricSizePtToPx(
        props.project.view.sheetLyricSize ?? SHEET_LYRIC_SIZE_DEFAULT,
      ),
    })
    for (const b of lyricBoxes) {
      boxes.push({
        id: `lyric:${b.noteId}`,
        left: b.left,
        top: b.top,
        width: b.width,
        height: b.height,
        kind: 'lyric',
        measureIndex: Math.max(0, Math.floor(b.tick / Math.max(1, mLen))),
      })
    }
  }
  // Top-of-staff collision band (matches engraver clearance better than a tall slab).
  if (lay) {
    const staffH = sheetStaffCollisionBandHeight(lay.systemBodyHeight)
    for (const m of lay.measures) {
      boxes.push({
        id: `staff:${m.measureIndex}`,
        left: m.x,
        top: m.y,
        width: m.width,
        height: staffH,
        kind: 'staff',
        measureIndex: m.measureIndex,
      })
    }
  }
  return boxes
}

watch(
  [chordMarkBoxes, exprMarks, layout],
  () => {
    const boxes = collectOverlapBoxes()
    latestOverlapBoxes.value = boxes
    const overlapped = listOverlappingMarkIds(boxes)
    overlapMarkIds.value = overlapped
    const overlappedSet = new Set(overlapped)
    const trouble = new Set<number>()
    for (const b of boxes) {
      if (b.kind === 'staff') continue
      if (!overlappedSet.has(b.id)) continue
      if (typeof b.measureIndex === 'number') trouble.add(b.measureIndex)
    }
    const troubleList = [...trouble].sort((a, b) => a - b)
    emit('update:troubleMeasureIndices', troubleList)
    if (!troubleList.length) autoFixUi.reset()
    autoFixUi.schedule(boxes, troubleList)
  },
  { immediate: true },
)

watch(
  () => props.project.view.sheetAutoFixOverlaps,
  (on) => {
    if (!on) autoFixUi.reset()
  },
)

function runAutoFixOverlaps(onlyMeasures?: readonly number[]): boolean {
  const boxes = latestOverlapBoxes.value.length
    ? latestOverlapBoxes.value
    : collectOverlapBoxes()
  return autoFixUi.runManual(boxes, onlyMeasures)
}

const selectedMeasureHighlights = computed(() => {
  const lay = layout.value
  if (!lay || !selectedMeasureSet.value.size) return []
  return lay.measures
    .filter((m) => selectedMeasureSet.value.has(m.measureIndex))
    .map((m) => ({
      id: `sel-${m.measureIndex}`,
      x: m.x,
      y: m.y,
      w: m.width,
      h: lay.systemBodyHeight,
    }))
})

function selectMeasureAt(
  localX: number,
  localY: number,
  opts?: { toggle?: boolean; extend?: boolean },
): boolean {
  const lay = layout.value
  if (!lay) return false
  for (const m of lay.measures) {
    if (
      localX >= m.x &&
      localX <= m.x + m.width &&
      localY >= m.y &&
      localY <= m.y + lay.systemBodyHeight
    ) {
      const cur = [...(props.selectedMeasureIndices ?? [])]
      if (opts?.extend && cur.length) {
        const a = cur[0]!
        const lo = Math.min(a, m.measureIndex)
        const hi = Math.max(a, m.measureIndex)
        const next: number[] = []
        for (let i = lo; i <= hi; i++) next.push(i)
        emit('update:selectedMeasureIndices', next)
      } else if (opts?.toggle) {
        const set = new Set(cur)
        if (set.has(m.measureIndex)) set.delete(m.measureIndex)
        else set.add(m.measureIndex)
        emit(
          'update:selectedMeasureIndices',
          [...set].sort((a, b) => a - b),
        )
      } else {
        emit('update:selectedMeasureIndices', [m.measureIndex])
      }
      markSelection.value = null
      return true
    }
  }
  return false
}

const overlapCount = computed(() => overlapMarkIds.value.length)

/** Edit layout empty state — no chord/expr/lyric marks to drag yet. */
const layoutEditEmptyHint = computed(() => {
  if (!layoutEdit.value) return null
  if (
    chordMarkBoxes.value.length ||
    exprMarks.value.length ||
    lyricMarkBoxes.value.length ||
    restMarkBoxes.value.length
  ) {
    return null
  }
  return 'No movable marks yet — turn on Sketch/Detected chords in Format → Marks, show straight lyrics, or add tempo / fermata.'
})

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
      <header
        v-if="hasMetaHeader && !isPageLayout"
        class="sheet-meta-header"
        :style="{ ...continuousMetaPadStyle, ...sheetSizeStyle }"
      >
        <p v-if="project.title?.trim()" class="meta-title">{{ project.title }}</p>
        <p v-if="project.subtitle?.trim()" class="meta-subtitle">{{ project.subtitle }}</p>
        <div
          v-if="project.composer?.trim() || project.arranger?.trim()"
          class="meta-credits"
        >
          <span class="meta-composer">{{ project.composer }}</span>
          <span class="meta-arranger">{{ project.arranger }}</span>
        </div>
      </header>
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
        <header
          v-if="hasMetaHeader && isPageLayout"
          class="sheet-meta-header on-page"
          :style="{ ...pageTitleStyle, ...sheetSizeStyle }"
        >
          <p v-if="project.title?.trim()" class="meta-title">{{ project.title }}</p>
          <p v-if="project.subtitle?.trim()" class="meta-subtitle">{{ project.subtitle }}</p>
          <div
            v-if="project.composer?.trim() || project.arranger?.trim()"
            class="meta-credits"
          >
            <span class="meta-composer">{{ project.composer }}</span>
            <span class="meta-arranger">{{ project.arranger }}</span>
          </div>
        </header>
        <div ref="scoreHostRef" class="score-host" />
        <div class="expr-layer" aria-hidden="true">
          <div
            v-for="m in exprMarks"
            :key="`ex-${m.id}`"
            class="expr-mark sheet-mark layout-editable"
            :class="[
              m.kind,
              {
                selected:
                  markSelection?.kind === (m.source === 'tempo' ? 'tempo' : 'expr') &&
                  markSelection.id === m.id,
                overlap: overlapMarkIds.includes(`${m.source}:${m.id}`),
              },
            ]"
            :style="{
              left: `${m.left}px`,
              top: `${m.top}px`,
              width: m.kind === 'rit' || m.kind === 'accel' ? `${m.width}px` : undefined,
            }"
            :title="
              layoutEdit
                ? tagRollTip('Drag to move · double-click to reset · arrows nudge')
                : undefined
            "
            @pointerdown.stop="onExprMarkPointerDownGuarded(m, $event)"
            @dblclick.stop="onExprMarkDblClickGuarded(m, $event)"
          >
            <span v-if="m.kind === 'fermata'" class="ferm">𝄐</span>
            <span v-else-if="m.kind === 'tempo'" class="tempo-mark">♩={{ m.bpm }}</span>
            <template v-else>
              <span class="ramp-label">{{ m.label }}</span>
              <span class="ramp-bpm start">♩={{ m.startBpm }}</span>
              <span class="ramp-bpm end">♩={{ m.endBpm }}</span>
            </template>
          </div>
          <!-- Span backgrounds first; boxed draws its own tight border on the label. -->
          <div
            v-for="box in chordMarkBoxes"
            v-show="box.markStyle === 'span'"
            :key="`bg-${box.id}`"
            class="chord-mark-bg span"
            :class="box.variant"
            :style="{
              left: `${box.left}px`,
              top: `${box.top}px`,
              width: `${box.width}px`,
            }"
            aria-hidden="true"
          />
          <div
            v-for="box in chordMarkBoxes"
            :key="`tx-${box.id}`"
            class="chord-mark-label sheet-mark layout-editable"
            :class="[
              box.variant,
              box.markStyle,
              {
                selected:
                  markSelection?.kind === 'chord' && markSelection.spanId === box.spanId,
                overlap: overlapMarkIds.includes(`chord:${box.spanId}`),
              },
            ]"
            :style="{
              left: `${box.left}px`,
              top: `${box.top}px`,
              width: `${box.width}px`,
            }"
            :title="
              layoutEdit
                ? tagRollTip(
                    `${box.label} · drag freely (or Shift+drag for one axis) · arrows nudge · double-click to reset`,
                  )
                : box.label
            "
            @pointerdown.stop="onChordMarkPointerDownGuarded(box, $event)"
            @dblclick.stop="onChordMarkDblClickGuarded(box, $event)"
          >
            {{ box.label }}
          </div>
          <!-- Transparent hit targets over SVG straight lyrics (Edit layout). -->
          <div
            v-for="box in lyricMarkBoxes"
            :key="box.id"
            class="lyric-mark sheet-mark layout-editable"
            :class="{
              selected:
                markSelection?.kind === 'lyric' && markSelection.noteId === box.noteId,
            }"
            :style="{
              left: `${box.left}px`,
              top: `${box.top}px`,
              width: `${box.width}px`,
              height: `${box.height}px`,
            }"
            :title="
              layoutEdit
                ? tagRollTip(`${box.label} · drag to move · double-click to reset`)
                : undefined
            "
            @pointerdown.stop="onLyricMarkPointerDownGuarded(box, $event)"
            @dblclick.stop="onLyricMarkDblClickGuarded(box, $event)"
          />
          <div
            v-for="box in restMarkBoxes"
            :key="box.id"
            class="rest-mark sheet-mark layout-editable"
            :class="{
              selected:
                markSelection?.kind === 'rest' && markSelection.restKey === box.restKey,
            }"
            :style="{
              left: `${box.left}px`,
              top: `${box.top}px`,
              width: `${box.width}px`,
              height: `${box.height}px`,
            }"
            :title="
              layoutEdit
                ? tagRollTip('Rest · drag up/down · double-click to reset')
                : undefined
            "
            @pointerdown.stop="onRestMarkPointerDownGuarded(box, $event)"
            @dblclick.stop="onRestMarkDblClickGuarded(box, $event)"
          />
        </div>
        <div
          v-for="h in selectedMeasureHighlights"
          v-show="!previewMode"
          :key="h.id"
          class="measure-select"
          :style="{
            width: `${h.w}px`,
            height: `${h.h}px`,
            transform: `translate(${h.x}px, ${h.y}px)`,
          }"
        />
        <div
          v-for="h in playbackHighlights"
          v-show="!previewMode"
          :key="h.id"
          class="playback-measure"
          :style="{
            width: `${h.w}px`,
            height: `${h.h}px`,
            transform: `translate(${h.x}px, ${h.y}px)`,
          }"
        />
        <div
          v-if="layout && !previewMode"
          class="playhead"
          :style="{
            height: `${layout.systemBodyHeight}px`,
            left: `${playheadPoint.x}px`,
            top: `${playheadPoint.y}px`,
          }"
        />
        <footer
          v-if="hasMetaFooter && isPageLayout && layout?.pages?.length"
          class="sheet-meta-footer on-page"
          :style="pageFooterStyle"
        >
          <p class="meta-note">{{ project.sheetNote }}</p>
        </footer>
      </div>
      <footer
        v-if="hasMetaFooter && !isPageLayout"
        class="sheet-meta-footer"
        :style="{ ...continuousMetaPadStyle, ...sheetSizeStyle }"
      >
        <p class="meta-note">{{ project.sheetNote }}</p>
      </footer>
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
.sheet-meta-header {
  box-sizing: border-box;
  min-width: 100%;
  padding: 10px 28px 6px;
  text-align: center;
  color: #1a1a1a;
}
.sheet-meta-header.on-page {
  position: absolute;
  /* left / top / width from pageEdgeMarginsPx inline styles */
  z-index: 2;
  min-width: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  justify-content: center;
  pointer-events: none;
}
/* Lyric ink matches noteheads; weight from Format (Academico Bold + Bold stroke). */
.score-host :deep(.sheet-lyric-lane),
.score-host :deep(.sheet-lyric-annotation),
.score-host :deep(svg g[class*='annotation'] text) {
  font-style: normal !important;
  fill: #1a1a1a !important;
}
.meta-title {
  margin: 0;
  font-family: var(--sheet-text-font, serif);
  font-size: calc(1.35rem * var(--sheet-size, 1));
  font-weight: 700;
  letter-spacing: 0.01em;
  line-height: 1.2;
}
.meta-subtitle {
  margin: calc(4px * var(--sheet-size, 1)) 0 0;
  font-family: var(--sheet-text-font, serif);
  font-size: calc(0.95rem * var(--sheet-size, 1));
  font-style: italic;
  color: #3d3a34;
}
.meta-credits {
  display: flex;
  justify-content: space-between;
  gap: 1rem;
  margin-top: calc(10px * var(--sheet-size, 1));
  font-family: var(--sheet-text-font, serif);
  font-size: calc(0.82rem * var(--sheet-size, 1));
  color: #3d3a34;
}
.meta-composer {
  text-align: left;
}
.meta-arranger {
  text-align: right;
  margin-left: auto;
}
.sheet-meta-footer {
  box-sizing: border-box;
  min-width: 100%;
  padding: 8px 28px 12px;
  text-align: center;
}
.sheet-meta-footer.on-page {
  position: absolute;
  top: 0;
  z-index: 2;
  min-width: 0;
  padding: 0;
  pointer-events: none;
}
.meta-note {
  margin: 0;
  font-family: var(--sheet-text-font, serif);
  font-size: calc(0.78rem * var(--sheet-size, 1));
  color: #5a564e;
  font-style: italic;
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
.expr-layer {
  position: absolute;
  inset: 0;
  pointer-events: none;
  z-index: 1;
}
.expr-mark {
  position: absolute;
  pointer-events: auto;
  cursor: pointer;
  z-index: 3;
}
.chord-mark-bg {
  position: absolute;
  box-sizing: border-box;
  z-index: 1;
  min-height: calc(16px * var(--sheet-size, 1));
  height: calc(18px * var(--sheet-size, 1));
  border-radius: 4px;
  border: 1px solid color-mix(in srgb, #1a1a1a 35%, transparent);
  background: color-mix(in srgb, #fff 92%, #e8e4dc);
  pointer-events: none;
}
.chord-mark-bg.sketch {
  border-color: color-mix(in srgb, #1d6a9f 55%, transparent);
  background: color-mix(in srgb, #dceaf5 70%, #fff);
}
.chord-mark-bg.detected {
  border-color: color-mix(in srgb, #6a5a3a 45%, transparent);
  background: color-mix(in srgb, #f5efe3 85%, #fff);
  border-style: dashed;
}
.chord-mark-label {
  position: absolute;
  box-sizing: border-box;
  z-index: 2;
  display: flex;
  align-items: center;
  min-height: calc(16px * var(--sheet-size, 1));
  height: calc(18px * var(--sheet-size, 1));
  padding: 0.1em 0.35em;
  color: #1a1a1a;
  font-family: var(--sheet-text-font, serif);
  font-size: calc(0.72rem * var(--sheet-size, 1));
  font-weight: 700;
  letter-spacing: 0.01em;
  line-height: 1.15;
  white-space: nowrap;
  pointer-events: auto;
  cursor: pointer;
}
.sheet-mark {
  touch-action: none;
  cursor: default;
}
.sheet-wrap:not(.layout-edit) .sheet-mark {
  pointer-events: none;
}
/* Phase 1: light always-on outlines in Edit layout; stronger on hover / selection. */
.sheet-wrap.layout-edit .sheet-mark.layout-editable {
  pointer-events: auto;
  cursor: grab;
  outline: 1px solid color-mix(in srgb, var(--accent, #2a6f97) 28%, transparent);
  outline-offset: 2px;
  transition: outline-color 0.12s ease, outline-width 0.12s ease, box-shadow 0.12s ease;
}
.sheet-wrap.layout-edit .sheet-mark.layout-editable:hover {
  outline: 1.5px solid color-mix(in srgb, var(--accent, #2a6f97) 72%, transparent);
  outline-offset: 2px;
  z-index: 4;
}
.sheet-wrap.layout-edit .sheet-mark.layout-editable:active {
  cursor: grabbing;
}
.sheet-wrap.layout-edit .sheet-mark.layout-editable.selected,
.sheet-wrap.layout-edit .chord-mark-label.layout-editable.selected,
.sheet-wrap.layout-edit .expr-mark.layout-editable.selected,
.sheet-wrap.layout-edit .lyric-mark.layout-editable.selected,
.sheet-wrap.layout-edit .rest-mark.layout-editable.selected {
  outline: 2px solid var(--accent, #2a6f97);
  outline-offset: 1px;
  z-index: 5;
}
.sheet-wrap.layout-edit .sheet-mark.layout-editable.overlap,
.sheet-wrap.layout-edit .chord-mark-label.layout-editable.overlap,
.sheet-wrap.layout-edit .expr-mark.layout-editable.overlap {
  outline-style: dashed;
  box-shadow: 0 0 0 2px color-mix(in srgb, #c45c26 70%, transparent);
}
.lyric-mark,
.rest-mark {
  position: absolute;
  box-sizing: border-box;
  z-index: 2;
  pointer-events: auto;
  cursor: pointer;
  background: transparent;
}
.chord-mark-label.span {
  justify-content: center;
}
.chord-mark-label.boxed,
.chord-mark-label.off {
  justify-content: flex-start;
  height: auto;
  min-height: calc(1.2em + 4px);
  padding: 0.18em 0.42em;
  line-height: 1.2;
}
.chord-mark-label.boxed {
  border: 1.25px solid #000;
  border-radius: 2px;
  background: transparent;
}
.chord-mark-label.sketch {
  color: #143d5c;
}
.chord-mark-label.detected {
  color: #4a4030;
  font-weight: 650;
}
.chord-mark-label.boxed.sketch,
.chord-mark-label.boxed.detected {
  color: #000;
}
.expr-mark.fermata {
  transform: translateX(-50%);
  line-height: 1;
}
.ferm {
  display: block;
  /* Keep at 48 — never shrink to chase vertical placement. */
  font-size: calc(48px * var(--sheet-size, 1));
  line-height: 1;
  /* Music fonts put 𝄐 ink in the top of the em; crop empty bottom so the
     layout box matches the ink and doesn’t inflate collision height. */
  height: 0.5em;
  overflow: visible;
  color: #1a1a1a;
}
.expr-mark.tempo {
  transform: translateX(-2px);
  margin-top: calc(4px * var(--sheet-size, 1));
}
.tempo-mark {
  display: inline-block;
  font-family: var(--sheet-text-font, serif);
  font-size: calc(14px * var(--sheet-size, 1));
  font-weight: 700;
  letter-spacing: 0.01em;
  color: #1a1a1a;
  background: color-mix(in srgb, #fff 88%, transparent);
  padding: 0 3px;
  border-radius: 3px;
  white-space: nowrap;
}
.expr-mark.rit,
.expr-mark.accel {
  margin-top: calc(2px * var(--sheet-size, 1));
  height: calc(22px * var(--sheet-size, 1));
  min-width: 4.5em;
}
.expr-mark.rit::after,
.expr-mark.accel::after {
  content: '';
  position: absolute;
  left: 2.5em;
  right: 0;
  top: calc(8px * var(--sheet-size, 1));
  border-top: calc(2px * var(--sheet-size, 1)) dashed #3d3a34;
}
.ramp-label {
  position: absolute;
  top: calc(-2px * var(--sheet-size, 1));
  left: 0;
  font-family: var(--sheet-text-font, serif);
  font-size: calc(14px * var(--sheet-size, 1));
  font-weight: 700;
  font-style: italic;
  letter-spacing: 0.02em;
  color: #3d3a34;
  background: color-mix(in srgb, #fff 85%, transparent);
  padding: 0 3px;
  border-radius: 3px;
  white-space: nowrap;
}
.ramp-bpm {
  position: absolute;
  top: calc(10px * var(--sheet-size, 1));
  font-size: calc(11px * var(--sheet-size, 1));
  font-weight: 650;
  color: #3d3a34;
  background: color-mix(in srgb, #fff 88%, transparent);
  padding: 0 2px;
  border-radius: 2px;
  white-space: nowrap;
}
.ramp-bpm.start {
  left: 2.5em;
}
.ramp-bpm.end {
  right: 0;
  transform: translateX(40%);
}
.measure-select {
  position: absolute;
  top: 0;
  left: 0;
  border-radius: 4px;
  pointer-events: none;
  z-index: 1;
  background: color-mix(in srgb, var(--accent, #2a6f97) 12%, transparent);
  box-shadow: inset 0 0 0 2px color-mix(in srgb, var(--accent, #2a6f97) 55%, transparent);
}
.playback-measure {
  position: absolute;
  top: 0;
  left: 0;
  border-radius: 4px;
  pointer-events: none;
  z-index: 1;
  background: color-mix(in srgb, #c45c26 16%, transparent);
  box-shadow: inset 0 0 0 2px color-mix(in srgb, #c45c26 45%, transparent);
}
.playhead {
  position: absolute;
  width: 2px;
  margin-left: -1px;
  background: #c45c26;
  pointer-events: none;
  z-index: 2;
  /* No transform transition — system wraps must teleport (not CR then LF). */
  transition: none;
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
