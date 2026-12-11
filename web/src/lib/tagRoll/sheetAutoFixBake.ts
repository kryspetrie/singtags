/**
 * Offline sheet auto-fix bake: render → AABB score → mild global / measure lifts.
 * Used to refresh seed project baselines (not the live UI episode).
 */
import { absoluteChordLabel } from '../../domain/arranging/chordAnalysisBar'
import type { MixedChartGold, MixedOnsetGold } from '../../domain/arranging/mixedChartGold/types'
import {
  buildSheetChordMarkBoxes,
  collectSheetChordMarkSpans,
  sheetChordMarkLayoutOpts,
  sheetExprClearanceAboveStaffPx,
  sheetFermataOverlayTop,
  type SheetChordDetectSegment,
} from './sheetChordMarks'
import {
  averageProposedMeasureLiftPx,
  listOverlappingMarkIds,
  promoteUniformMeasureLiftsToGlobal,
  proposeSheetGlobalBaselineFromPressure,
  proposeSheetMeasureOverlapFixes,
  scoreSheetMarkOverlaps,
  sheetMeasureFixPatchesChanged,
  sheetStaffCollisionBandHeight,
  type SheetOverlapBox,
} from './sheetAutoSpace'
import {
  natureToSketchQuality,
  type HarmonySketchSpan,
} from './harmonySketch'
import { allocatePrefixedId } from './ids'
import { buildSheetLyricMarkBoxes } from './sheetLyricMarks'
import {
  SHEET_LYRIC_SIZE_DEFAULT,
  sheetLyricSizePtToPx,
} from './sheetFormat'
import { projectMeasureCount } from './sheetDirtyMeasures'
import { normalizeTagRollProject } from './normalize'
import {
  ensureVexFonts,
  renderVexSheetScore,
  type VexScoreLayoutResult,
} from './sheetScore/renderVexScore'
import { isRampStickyMarker, measureTicks } from './tempoMap'
import type { TagRollProject, TagRollViewPrefs } from './types'
import { TAG_ROLL_DEFAULT_VIEW } from './types'

export type SheetAutoFixBakeReport = {
  title: string
  scoreBefore: number
  scoreAfter: number
  troubleBefore: number[]
  troubleAfter: number[]
  passes: number
  globalApplied: boolean
  measurePatchCount: number
  changed: boolean
}

export function goldOnsetsToDetectSegments(
  onsets: readonly MixedOnsetGold[],
  project: Pick<TagRollProject, 'preferFlats' | 'tonality' | 'tonalityMode'>,
): SheetChordDetectSegment[] {
  return onsets.map((o, i) => ({
    id: `gold:${o.startTick}:${i}`,
    startTick: o.startTick,
    endTick: o.endTick,
    rootPc: o.rootPc,
    quality: o.natureId,
    displayName: absoluteChordLabel(o.rootPc, o.natureId, project.preferFlats, {
      tonality: project.tonality,
      tonalityMode: project.tonalityMode ?? 'major',
    }),
    displayRoman: o.roman,
    name: absoluteChordLabel(o.rootPc, o.natureId, project.preferFlats),
    roman: o.roman,
  }))
}

export function goldDocToDetectSegments(
  gold: MixedChartGold,
  project: Pick<TagRollProject, 'preferFlats' | 'tonality' | 'tonalityMode'>,
): SheetChordDetectSegment[] {
  return goldOnsetsToDetectSegments(gold.onsets, project)
}

/** Persistable locked sketch spans from gold onsets (durable chord layer on seeds). */
export function goldOnsetsToSketchSpans(
  onsets: readonly MixedOnsetGold[],
): HarmonySketchSpan[] {
  return onsets.map((o) => ({
    id: allocatePrefixedId('sk'),
    startTick: o.startTick,
    endTick: Math.max(o.startTick + 1, o.endTick),
    rootPc: ((o.rootPc % 12) + 12) % 12,
    quality: natureToSketchQuality(o.natureId),
    source: 'user' as const,
    locked: true,
    pillar: o.role === 'pillar',
  }))
}

function measurePatchAtTick(
  project: TagRollProject,
  tick: number,
): TagRollViewPrefs['sheetMeasureLayout'][number] | undefined {
  const mLen = measureTicks(project.timeSignature, project.ppq)
  const mi = Math.max(0, Math.floor(tick / Math.max(1, mLen)))
  return project.view.sheetMeasureLayout?.[mi]
}

/** Mirror TagRollSheetViewport.collectOverlapBoxes for headless bake. */
export function collectSheetOverlapBoxes(
  project: TagRollProject,
  layout: VexScoreLayoutResult,
  detectSegments?: readonly SheetChordDetectSegment[],
): SheetOverlapBox[] {
  const boxes: SheetOverlapBox[] = []
  const mLen = measureTicks(project.timeSignature, project.ppq)
  // Bake/export layouts use user Size (no screen supersample). Live viewport
  // passes paintMul via sheetChordMarkLayoutOpts when collecting HTML overlaps.
  const size = Math.max(0.55, project.view.sheetScoreScale ?? 1)
  const globalExprDy = project.view.sheetExprOffsetY ?? 0

  const spans = collectSheetChordMarkSpans(project, detectSegments)
  const opts = sheetChordMarkLayoutOpts(project)
  const chordBoxes = buildSheetChordMarkBoxes(layout, spans, opts).map((box) => {
    const tick = box.startTick ?? 0
    const mi = Math.max(0, Math.floor(tick / Math.max(1, mLen)))
    const patch = project.view.sheetMeasureLayout?.[mi]
    if (!patch?.chordOffsetY) return box
    return { ...box, top: box.top + patch.chordOffsetY }
  })
  for (const b of chordBoxes) {
    boxes.push({
      id: `chord:${b.spanId ?? b.id}`,
      left: b.left,
      top: b.top,
      width: b.width,
      height: opts.boxHeight,
      kind: 'chord',
      measureIndex: Math.max(0, Math.floor((b.startTick ?? 0) / Math.max(1, mLen))),
    })
  }

  const exprClear = sheetExprClearanceAboveStaffPx(project)
  const fermataClear = sheetExprClearanceAboveStaffPx(project, { fermataExtra: true })

  for (const m of project.tempoMarkers) {
    if (isRampStickyMarker(m.id)) continue
    const pt = layout.tickToPoint(m.tick)
    const patch = measurePatchAtTick(project, m.tick)
    const dy = globalExprDy + (patch?.exprOffsetY ?? 0) + (m.layout?.dy ?? 0)
    const dx = m.layout?.dx ?? 0
    boxes.push({
      id: `tempo:${m.id}`,
      left: pt.x + dx,
      top: pt.y - exprClear + dy,
      width: 48,
      height: 18 * size,
      kind: 'expr',
      measureIndex: Math.max(0, Math.floor(m.tick / Math.max(1, mLen))),
    })
  }

  for (const ex of project.expressions) {
    if (ex.kind === 'fermata') {
      const pt = layout.tickToPoint(ex.tick)
      const anchor =
        layout.fermataAnchors?.find((a) => a.tick === ex.tick) ?? null
      const patch = measurePatchAtTick(project, ex.tick)
      const dy = globalExprDy + (patch?.exprOffsetY ?? 0) + (ex.layout?.dy ?? 0)
      const dx = ex.layout?.dx ?? 0
      const top = anchor
        ? sheetFermataOverlayTop(anchor.stemTopY, layout.sizeScale) + dy
        : pt.y - fermataClear + dy
      boxes.push({
        id: `expr:${ex.id}`,
        left: (anchor?.x ?? pt.x) + dx,
        top,
        width: 48,
        height: 48 * size,
        kind: 'expr',
        measureIndex: Math.max(0, Math.floor(ex.tick / Math.max(1, mLen))),
      })
    } else {
      const a = layout.tickToPoint(ex.startTick)
      const b = layout.tickToPoint(ex.endTick)
      const patch = measurePatchAtTick(project, ex.startTick)
      const dy = globalExprDy + (patch?.exprOffsetY ?? 0) + (ex.layout?.dy ?? 0)
      const dx = ex.layout?.dx ?? 0
      boxes.push({
        id: `expr:${ex.id}`,
        left: Math.min(a.x, b.x) + dx,
        top: a.y - exprClear + dy,
        width: Math.abs(b.x - a.x),
        height: 22 * size,
        kind: 'expr',
        measureIndex: Math.max(0, Math.floor(ex.startTick / Math.max(1, mLen))),
      })
    }
  }

  if (
    layout.lyricLaidOut?.length &&
    project.view.sheetShowLyrics !== false &&
    project.view.sheetStraightLyrics !== false
  ) {
    const lyricBoxes = buildSheetLyricMarkBoxes(layout.lyricLaidOut, {
      sizeScale: layout.sizeScale,
      fontPx: sheetLyricSizePtToPx(
        project.view.sheetLyricSize ?? SHEET_LYRIC_SIZE_DEFAULT,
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

  const staffH = sheetStaffCollisionBandHeight(layout.systemBodyHeight)
  for (const m of layout.measures) {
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
  return boxes
}

export function troubleMeasuresFromBoxes(boxes: readonly SheetOverlapBox[]): number[] {
  const overlapped = new Set(listOverlappingMarkIds(boxes))
  const trouble = new Set<number>()
  for (const b of boxes) {
    if (b.kind === 'staff') continue
    if (!overlapped.has(b.id)) continue
    if (typeof b.measureIndex === 'number') trouble.add(b.measureIndex)
  }
  return [...trouble].sort((a, b) => a - b)
}

function applyViewPatch(project: TagRollProject, patch: Partial<TagRollViewPrefs>): void {
  project.view = { ...project.view, ...patch }
}

async function renderForBake(
  project: TagRollProject,
  host: HTMLElement,
  detectSegments?: readonly SheetChordDetectSegment[],
): Promise<VexScoreLayoutResult> {
  host.replaceChildren()
  const v = project.view
  return renderVexSheetScore({
    host,
    project,
    pxPerBeat: v.sheetZoom || TAG_ROLL_DEFAULT_VIEW.sheetZoom,
    showLyrics: v.sheetShowLyrics !== false,
    straightLyrics: v.sheetStraightLyrics !== false,
    sheetLayout: v.sheetLayout ?? 'continuous',
    measureSizing: v.sheetMeasureSizing,
    fullJustify: v.sheetFullJustify !== false,
    pageWidthIn: v.sheetPageWidthIn ?? 8.5,
    pageHeightIn: v.sheetPageHeightIn ?? 11,
    pageDpi: v.sheetPageDpi ?? 96,
    noteColors: v.sheetNoteColors === true,
    showCrossoverMarks: v.sheetShowCrossoverMarks !== false,
    staveGap: v.sheetStaveGap ?? 'normal',
    measureScale: v.sheetMeasureScale ?? 1,
    noteSpacing: v.sheetNoteSpacing ?? 1,
    beatStretch: v.sheetBeatStretch ?? 1,
    staveGapFine: v.sheetStaveGapFine ?? 1,
    systemGap: v.sheetSystemGap ?? 1,
    topMargin: v.sheetTopMargin ?? 1,
    lyricSize: v.sheetLyricSize ?? 16,
    lyricWeight: v.sheetLyricWeight ?? 'normal',
    lyricDodgeGap: v.sheetLyricDodgeGap ?? 1,
    lyricBackshift: v.sheetLyricBackshift ?? 1,
    lyricOffsets: v.sheetLyricOffsets ?? {},
    lyricPartVisible: v.sheetLyricPartVisible ?? {},
    lyricMarkLayouts: v.sheetLyricMarkLayout ?? {},
    restLayouts: v.sheetRestLayout ?? {},
    paddingScale: v.sheetPadding ?? 1,
    minBarWidth: v.sheetMinBarWidth ?? 1,
    clefGutter: v.sheetClefGutter ?? 1,
    timeFactor: v.sheetTimeFactor ?? 1,
    bottomMargin: v.sheetBottomMargin ?? 1,
    musicFont: v.sheetMusicFont,
    textFont: v.sheetTextFont,
    staffLineWeight: v.sheetStaffLineWeight ?? 1,
    stemLength: v.sheetStemLength ?? 0.8,
    showPartNames: v.sheetPartNames === true,
    partNameSize: v.sheetPartNameSize ?? 11,
    partNameGap: v.sheetPartNameGap ?? 1.25,
    partNameOffsetY: v.sheetPartNameOffsetY ?? 0,
    partNameGutter: v.sheetPartNameGutter ?? 1,
    marginLeftIn: v.sheetMarginLeftIn ?? 0.3,
    marginRightIn: v.sheetMarginRightIn ?? 0.3,
    marginTopIn: v.sheetMarginTopIn ?? 0.3,
    marginBottomIn: v.sheetMarginBottomIn ?? 0.3,
    engravingScale: v.sheetEngravingScale ?? 1,
    scoreScale: v.sheetScoreScale ?? 1,
    chordDetectSegments: detectSegments,
  })
}

/**
 * Apply one geometric autofix pass (optional mild global, else measure lifts).
 * Mutates `project.view`.
 */
export function applySheetAutoFixPass(
  project: TagRollProject,
  boxes: readonly SheetOverlapBox[],
  opts?: { allowGlobalBaseline?: boolean; troubleMeasures?: readonly number[] },
): {
  changed: boolean
  globalApplied: boolean
  measurePatchCount: number
  measureIndices: number[]
} {
  const empty = {
    changed: false,
    globalApplied: false,
    measurePatchCount: 0,
    measureIndices: [] as number[],
  }
  if (!boxes.length) return empty
  const trouble = opts?.troubleMeasures ?? troubleMeasuresFromBoxes(boxes)
  const proposed = proposeSheetMeasureOverlapFixes(
    boxes,
    project.view.sheetMeasureLayout,
    { onlyMeasures: trouble.length ? trouble : undefined },
  )
  const avgLift = averageProposedMeasureLiftPx(
    project.view.sheetMeasureLayout,
    proposed,
  )
  const measureCount = projectMeasureCount(project)

  if (opts?.allowGlobalBaseline !== false) {
    const promoted = promoteUniformMeasureLiftsToGlobal(
      project.view,
      proposed,
      project.view.sheetMeasureLayout,
    )
    if (promoted) {
      const patch: Partial<TagRollViewPrefs> = { ...promoted.global }
      if (Object.keys(promoted.remaining).length) {
        patch.sheetMeasureLayout = {
          ...(project.view.sheetMeasureLayout ?? {}),
          ...promoted.remaining,
        }
      } else {
        const next = { ...(project.view.sheetMeasureLayout ?? {}) }
        for (const mi of promoted.measureIndices) delete next[mi]
        patch.sheetMeasureLayout = next
      }
      applyViewPatch(project, patch)
      return {
        changed: true,
        globalApplied: true,
        measurePatchCount: Object.keys(promoted.remaining).length,
        measureIndices: promoted.measureIndices,
      }
    }

    const mild = proposeSheetGlobalBaselineFromPressure(project.view, {
      troubleCount: trouble.length || Object.keys(proposed).length,
      measureCount,
      averageLiftPx: avgLift,
    })
    if (mild) {
      applyViewPatch(project, mild)
      return {
        changed: true,
        globalApplied: true,
        measurePatchCount: 0,
        measureIndices: [...trouble],
      }
    }
  }

  if (!sheetMeasureFixPatchesChanged(project.view.sheetMeasureLayout, proposed)) {
    return empty
  }
  const next = { ...(project.view.sheetMeasureLayout ?? {}) }
  const indices: number[] = []
  for (const [k, patch] of Object.entries(proposed)) {
    const mi = Number(k)
    next[mi] = patch
    indices.push(mi)
  }
  applyViewPatch(project, { sheetMeasureLayout: next })
  return {
    changed: true,
    globalApplied: false,
    measurePatchCount: indices.length,
    measureIndices: indices,
  }
}

export type BakeSheetAutoFixOpts = {
  detectSegments?: readonly SheetChordDetectSegment[]
  /** Max render→fix passes (default 3). */
  maxPasses?: number
  /** When true, turn on Detected chord marks for the saved baseline. */
  enableDetectedChords?: boolean
  /** Locked sketch spans to persist (durable chord layer). */
  persistSketchSpans?: readonly HarmonySketchSpan[]
}

/**
 * Headless autofix bake. Mutates and returns the project + report.
 */
export async function bakeSheetAutoFixBaseline(
  projectIn: TagRollProject,
  opts?: BakeSheetAutoFixOpts,
): Promise<{ project: TagRollProject; report: SheetAutoFixBakeReport }> {
  const project =
    normalizeTagRollProject({ ...projectIn, localEntryId: null }) ?? projectIn
  if (opts?.persistSketchSpans?.length) {
    project.harmonySketch = [...opts.persistSketchSpans]
    applyViewPatch(project, { sheetShowSketchChords: true })
  }
  if (opts?.enableDetectedChords) {
    applyViewPatch(project, { sheetShowDetectedChords: true })
  }

  await ensureVexFonts()
  const host = document.createElement('div')
  document.body.appendChild(host)

  const maxPasses = opts?.maxPasses ?? 3
  let passes = 0
  let globalApplied = false
  let measurePatchCount = 0
  let scoreBefore = 0
  let troubleBefore: number[] = []
  let scoreAfter = 0
  let troubleAfter: number[] = []
  let changed = false

  try {
    for (let i = 0; i < maxPasses; i++) {
      const layout = await renderForBake(project, host, opts?.detectSegments)
      const boxes = collectSheetOverlapBoxes(project, layout, opts?.detectSegments)
      const trouble = troubleMeasuresFromBoxes(boxes)
      const score = scoreSheetMarkOverlaps(boxes)
      if (i === 0) {
        scoreBefore = score
        troubleBefore = trouble
      }
      scoreAfter = score
      troubleAfter = trouble
      if (!trouble.length && score <= 0) break

      const result = applySheetAutoFixPass(project, boxes, {
        allowGlobalBaseline: !globalApplied,
        troubleMeasures: trouble,
      })
      if (!result.changed) break
      changed = true
      passes += 1
      if (result.globalApplied) globalApplied = true
      measurePatchCount += result.measurePatchCount
    }

    // Final score after last mutation.
    if (changed) {
      const layout = await renderForBake(project, host, opts?.detectSegments)
      const boxes = collectSheetOverlapBoxes(project, layout, opts?.detectSegments)
      scoreAfter = scoreSheetMarkOverlaps(boxes)
      troubleAfter = troubleMeasuresFromBoxes(boxes)
    }
  } finally {
    host.remove()
  }

  // Baked baseline — leave live auto opt-in for editing sessions.
  applyViewPatch(project, { sheetAutoFixOverlaps: false })

  // Persist Detected-on when we baked against detect segments so the saved
  // measure lifts match the chord layer users see on these seeds.
  if (opts?.enableDetectedChords) {
    applyViewPatch(project, { sheetShowDetectedChords: true })
  }

  return {
    project,
    report: {
      title: project.title,
      scoreBefore,
      scoreAfter,
      troubleBefore,
      troubleAfter,
      passes,
      globalApplied,
      measurePatchCount,
      changed,
    },
  }
}
