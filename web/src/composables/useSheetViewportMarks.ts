/**
 * Sheet viewport mark overlays: expr/chord/lyric/rest boxes + overlap autofix.
 */
import { computed, ref, watch, type ComputedRef, type Ref } from 'vue'
import type { ChordAnalysisSegment } from '../domain/arranging/chordAnalysisBar'
import {
  buildSheetChordMarkBoxes,
  collectSheetChordMarkSpans,
  sheetChordMarkLayoutOpts,
  sheetExprClearanceAboveStaffPx,
  sheetFermataOverlayTop,
} from '../lib/tagRoll/sheetChordMarks'
import { buildSheetLyricMarkBoxes } from '../lib/tagRoll/sheetLyricMarks'
import { buildSheetRestMarkBoxes } from '../lib/tagRoll/sheetRestMarks'
import {
  SHEET_LYRIC_SIZE_DEFAULT,
  sheetLyricSizePtToPx,
} from '../lib/tagRoll/sheetFormat'
import { SHEET_SCREEN_RENDER_RATIO } from '../lib/tagRoll/sheetPage'
import type { TagRollProject } from '../lib/tagRoll/types'
import type { VexScoreLayoutResult } from '../lib/tagRoll/sheetScore/renderVexScore'
import { isRampStickyMarker, measureTicks } from '../lib/tagRoll/tempoMap'
import {
  listOverlappingMarkIds,
  sheetStaffCollisionBandHeight,
  type SheetOverlapBox,
} from '../lib/tagRoll/sheetAutoSpace'

export type SheetExprMark =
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


export function useSheetViewportMarks(opts: {
  project: Ref<TagRollProject> | ComputedRef<TagRollProject>
  detectSegments:
    | Ref<readonly ChordAnalysisSegment[] | undefined>
    | ComputedRef<readonly ChordAnalysisSegment[] | undefined>
  selectedMeasureIndices:
    | Ref<readonly number[] | undefined>
    | ComputedRef<readonly number[] | undefined>
  layout: Ref<VexScoreLayoutResult | null>
  layoutEdit: ComputedRef<boolean>
  autoFixUi: {
    reset: () => void
    schedule: (boxes: SheetOverlapBox[], trouble: number[]) => void
    runManual: (boxes: SheetOverlapBox[], only?: readonly number[]) => boolean
  }
  clearMarkSelection: () => void
  emit: {
    (e: 'update:troubleMeasureIndices', indices: number[]): void
    (e: 'update:selectedMeasureIndices', indices: number[]): void
  }
}) {
  const project = computed(() => opts.project.value)
  const detectSegments = computed(() => opts.detectSegments.value)
  const selectedMeasureIndices = computed(() => opts.selectedMeasureIndices.value)
  const layout = opts.layout
  const layoutEdit = opts.layoutEdit
  const selectedMeasureSet = computed(() => new Set(selectedMeasureIndices.value ?? []))

  const overlapMarkIds = ref<string[]>([])
  const latestOverlapBoxes = ref<SheetOverlapBox[]>([])

function measurePatchAtTick(tick: number) {
  const mLen = measureTicks(project.value.timeSignature, project.value.ppq)
  const mi = Math.max(0, Math.floor(tick / Math.max(1, mLen)))
  return {
    mi,
    patch: project.value.view.sheetMeasureLayout?.[mi],
  }
}

const exprMarks = computed((): SheetExprMark[] => {
  const lay = layout.value
  if (!lay) return []
  const out: SheetExprMark[] = []
  const globalDy = project.value.view.sheetExprOffsetY ?? 0
  // Above lyrics/notes, below chords — clearance includes above-staff lyric ink.
  const exprClear = sheetExprClearanceAboveStaffPx(project.value, {
    paintMul: SHEET_SCREEN_RENDER_RATIO,
  })
  const fermataClear = sheetExprClearanceAboveStaffPx(project.value, {
    paintMul: SHEET_SCREEN_RENDER_RATIO,
    fermataExtra: true,
  })

  for (const m of project.value.tempoMarkers) {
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

  for (const ex of project.value.expressions) {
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
  sheetChordMarkLayoutOpts(project.value, {
    paintMul: SHEET_SCREEN_RENDER_RATIO,
  }),
)

const chordMarkBoxes = computed(() => {
  const lay = layout.value
  if (!lay) return []
  const spans = collectSheetChordMarkSpans(project.value, detectSegments.value)
  const opts = chordMarkPaintOpts.value
  // Apply per-measure chordOffsetY by adjusting global offset per box after build.
  const boxes = buildSheetChordMarkBoxes(lay, spans, opts)
  const mLen = measureTicks(project.value.timeSignature, project.value.ppq)
  return boxes.map((box) => {
    const tick = box.startTick ?? 0
    const mi = Math.max(0, Math.floor(tick / Math.max(1, mLen)))
    const patch = project.value.view.sheetMeasureLayout?.[mi]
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
  if (project.value.view.sheetShowLyrics === false) return []
  if (project.value.view.sheetStraightLyrics === false) return []
  return buildSheetLyricMarkBoxes(lay.lyricLaidOut, {
    sizeScale: lay.sizeScale,
    fontPx: sheetLyricSizePtToPx(
      project.value.view.sheetLyricSize ?? SHEET_LYRIC_SIZE_DEFAULT,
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
  const mLen = measureTicks(project.value.timeSignature, project.value.ppq)
  const paintMul = SHEET_SCREEN_RENDER_RATIO
  const size = (project.value.view.sheetScoreScale ?? 1) * paintMul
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
        ? project.value.tempoMarkers.find((t) => t.id === m.id)
        : project.value.expressions.find((e) => e.id === m.id)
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
    project.value.view.sheetShowLyrics !== false &&
    project.value.view.sheetStraightLyrics !== false
  ) {
    const lyricBoxes = buildSheetLyricMarkBoxes(lay.lyricLaidOut, {
      sizeScale: lay.sizeScale,
      fontPx: sheetLyricSizePtToPx(
        project.value.view.sheetLyricSize ?? SHEET_LYRIC_SIZE_DEFAULT,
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
    opts.emit('update:troubleMeasureIndices', troubleList)
    if (!troubleList.length) opts.autoFixUi.reset()
    opts.autoFixUi.schedule(boxes, troubleList)
  },
  { immediate: true },
)

watch(
  () => project.value.view.sheetAutoFixOverlaps,
  (on) => {
    if (!on) opts.autoFixUi.reset()
  },
)

function runAutoFixOverlaps(onlyMeasures?: readonly number[]): boolean {
  const boxes = latestOverlapBoxes.value.length
    ? latestOverlapBoxes.value
    : collectOverlapBoxes()
  return opts.autoFixUi.runManual(boxes, onlyMeasures)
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
  selOpts?: { toggle?: boolean; extend?: boolean },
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
      const cur = [...(selectedMeasureIndices.value ?? [])]
      if (selOpts?.extend && cur.length) {
        const a = cur[0]!
        const lo = Math.min(a, m.measureIndex)
        const hi = Math.max(a, m.measureIndex)
        const next: number[] = []
        for (let i = lo; i <= hi; i++) next.push(i)
        opts.emit('update:selectedMeasureIndices', next)
      } else if (selOpts?.toggle) {
        const set = new Set(cur)
        if (set.has(m.measureIndex)) set.delete(m.measureIndex)
        else set.add(m.measureIndex)
        opts.emit(
          'update:selectedMeasureIndices',
          [...set].sort((a, b) => a - b),
        )
      } else {
        opts.emit('update:selectedMeasureIndices', [m.measureIndex])
      }
      opts.clearMarkSelection()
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


  return {
    overlapMarkIds,
    latestOverlapBoxes,
    exprMarks,
    chordMarkBoxes,
    lyricMarkBoxes,
    restMarkBoxes,
    selectedMeasureHighlights,
    overlapCount,
    layoutEditEmptyHint,
    collectOverlapBoxes,
    runAutoFixOverlaps,
    selectMeasureAt,
  }
}
