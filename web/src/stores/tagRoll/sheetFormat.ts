/** Sheet layout, engraving, and page-format actions for Tag Studio. */

import { lazyFn, type StoreDeps } from './deps'

import type {
  TagRollSheetLayout,
  TagRollSheetLyricWeight,
  TagRollSheetMeasureSizing,
  TagRollSheetMusicFont,
  TagRollSheetPageNumberAlign,
  TagRollSheetStaveGap,
  TagRollSheetTextFont,
  TagRollViewPrefs,
} from '../../lib/tagRoll/types'

import {
  TAG_ROLL_DEFAULT_VIEW,
  TAG_ROLL_PPQ,
  TAG_ROLL_SHEET_PAGE_VIEW_ZOOM_MAX,
  TAG_ROLL_SHEET_PAGE_VIEW_ZOOM_MIN,
  TAG_ROLL_SHEET_ZOOM_MAX,
  TAG_ROLL_SHEET_ZOOM_MIN,
} from '../../lib/tagRoll/types'

import {
  clampSheetFormat,
  clampSheetMeasureScale,
  clampSheetNoteSpacing,
  defaultSheetFormat,
  SHEET_BEAT_STRETCH_MAX,
  SHEET_BEAT_STRETCH_MIN,
  SHEET_LYRIC_BACKSHIFT_MAX,
  SHEET_LYRIC_BACKSHIFT_MIN,
  SHEET_LYRIC_DODGE_GAP_MAX,
  SHEET_LYRIC_DODGE_GAP_MIN,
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
  normalizeSheetPageNumberAlign,
  SHEET_LYRIC_SIZE_MAX,
  SHEET_LYRIC_SIZE_MIN,
  SHEET_LYRIC_LINE_OFFSET_MAX,
  SHEET_LYRIC_LINE_OFFSET_MIN,
  SHEET_STAVE_GAP_FINE_MAX,
  SHEET_STAVE_GAP_FINE_MIN,
  SHEET_SYSTEM_GAP_MAX,
  SHEET_SYSTEM_GAP_MIN,
  SHEET_TOP_MARGIN_MAX,
  SHEET_TOP_MARGIN_MIN,
  SHEET_BOTTOM_MARGIN_MAX,
  SHEET_BOTTOM_MARGIN_MIN,
  SHEET_CLEF_GUTTER_MAX,
  SHEET_CLEF_GUTTER_MIN,
  SHEET_MIN_BAR_MAX,
  SHEET_MIN_BAR_MIN,
  SHEET_PADDING_MAX,
  SHEET_PADDING_MIN,
  SHEET_TIME_FACTOR_MAX,
  SHEET_TIME_FACTOR_MIN,
  SHEET_STAFF_LINE_MAX,
  SHEET_STAFF_LINE_MIN,
  SHEET_STEM_LENGTH_MAX,
  SHEET_STEM_LENGTH_MIN,
  SHEET_MARGIN_IN_MIN,
  SHEET_MARGIN_IN_MAX,
  SHEET_ENGRAVING_SCALE_MIN,
  SHEET_ENGRAVING_SCALE_MAX,
  SHEET_SCORE_SCALE_MIN,
  SHEET_SCORE_SCALE_MAX,
  normalizeSheetLyricWeight,
} from '../../lib/tagRoll/sheetFormat'

import {
  normalizeSheetMarkLayoutOffset,
  patchChordMarkLayoutMap,
  patchLyricMarkLayoutMap,
  SHEET_CHORD_GAP_MAX,
  SHEET_CHORD_GAP_MIN,
  SHEET_CHORD_OFFSET_Y_MAX,
  SHEET_CHORD_OFFSET_Y_MIN,
  SHEET_EXPR_OFFSET_Y_MAX,
  SHEET_EXPR_OFFSET_Y_MIN,
  SHEET_RAMP_BAND_SCALE_MAX,
  SHEET_RAMP_BAND_SCALE_MIN,
  type SheetMarkLayoutOffset,
  type SheetMeasureLayoutPatch,
  normalizeSheetMeasureLayout,
  alignSheetMeasureLayoutField,
  matchSheetMeasureLayoutToFirst,
} from '../../lib/tagRoll/sheetMarkLayout'

import type { SheetMarkSel } from '../../lib/tagRoll/sheetMarkLayoutApi'
import {
  nudgeRestLayoutDegree,
  patchRestLayoutDegree,
} from '../../lib/tagRoll/sheetRestMarks'
import { clearSheetCustomizationsInMeasures as clearCustomizationsInMeasures } from '../../lib/tagRoll/sheetMeasureCustomizations'
import { collectSheetChordMarkSpans } from '../../lib/tagRoll/sheetChordMarks'
import type { SheetChordDetectSegment } from '../../lib/tagRoll/sheetChordMarks'
import { measureTicks } from '../../lib/tagRoll/tempoMap'

import {
  autoSpaceSheetMarks as runAutoSpaceSheetMarks,
  averageProposedMeasureLiftPx,
  promoteUniformMeasureLiftsToGlobal,
  proposeSheetGlobalBaselineFromPressure,
  proposeSheetMeasureOverlapFixes,
  sheetMeasureFixPatchesChanged,
  type SheetOverlapBox,
} from '../../lib/tagRoll/sheetAutoSpace'

import {
  measureIndicesForTickRange,
  mergeMeasureIndexSets,
  projectMeasureCount,
  sheetAutoFixScope,
} from '../../lib/tagRoll/sheetDirtyMeasures'

import { ref, type Ref } from 'vue'

import {
  clearSheetFormatCustomDefault,
  effectiveSheetFormatDefault,
  hasSheetFormatCustomDefault,
  saveSheetFormatCustomDefault,
  sheetFormatViewKey,
  snapshotSheetFormat,
} from '../../lib/tagRoll/sheetFormatDefaults'

import { normalizeSheetMusicFont, normalizeSheetTextFont } from '../../lib/tagRoll/sheetFonts'

import {
  clampSheetPageDpi,
  clampSheetPageInches,
  SHEET_PAGE_HEIGHT_IN_MAX,
  SHEET_PAGE_HEIGHT_IN_MIN,
  SHEET_PAGE_WIDTH_IN_MAX,
  SHEET_PAGE_WIDTH_IN_MIN,
} from '../../lib/tagRoll/sheetPage'

export function createTagRollSheetFormatActions(deps: StoreDeps) {

  const current = deps.current
  const patchViewRaw = lazyFn(() => deps.patchView)
  const pushFormatHistory = lazyFn(() => deps.pushFormatHistory)
  const beginFormatGesture = lazyFn(() => deps.beginFormatGesture)
  const endFormatGesture = lazyFn(() => deps.endFormatGesture)
  const withoutHistory = lazyFn(() => deps.withoutHistory)

  /** Engraving mutations — one undo step (coalesced during format gestures). */
  function patchEngraving(patch: Partial<TagRollViewPrefs>): void {
    pushFormatHistory()
    patchViewRaw(patch)
  }

  /** Ephemeral: measures touched by note/lyric/chord/mark edits since last autofix. */
  const sheetDirtyMeasureIndices: Ref<number[]> =
    (deps.sheetDirtyMeasureIndices as Ref<number[]> | undefined) ??
    ref<number[]>([])
  deps.sheetDirtyMeasureIndices = sheetDirtyMeasureIndices

  /** Ephemeral: measures last written by autofix (NLE “auto” badge). */
  const lastAutoFixMeasureIndices: Ref<number[]> =
    (deps.lastAutoFixMeasureIndices as Ref<number[]> | undefined) ??
    ref<number[]>([])
  deps.lastAutoFixMeasureIndices = lastAutoFixMeasureIndices

  function peekSheetDirtyMeasures(): number[] {
    return [...sheetDirtyMeasureIndices.value]
  }

  function peekLastAutoFixMeasures(): number[] {
    return [...lastAutoFixMeasureIndices.value]
  }

  function clearSheetDirtyMeasures(): void {
    sheetDirtyMeasureIndices.value = []
  }

  function markSheetMeasuresDirty(indices: readonly number[]): void {
    if (!indices.length) return
    sheetDirtyMeasureIndices.value = mergeMeasureIndexSets(
      sheetDirtyMeasureIndices.value,
      indices,
    )
  }

  function markSheetMeasuresDirtyFromTickRange(
    startTick: number,
    endTick: number,
  ): void {
    const p = current.value
    if (!p) return
    markSheetMeasuresDirty(
      measureIndicesForTickRange(
        startTick,
        endTick,
        p.timeSignature,
        p.ppq ?? TAG_ROLL_PPQ,
        {
          neighborPad: 1,
          measureCount: projectMeasureCount(p),
        },
      ),
    )
  }

  function setSheetZoom(sheetZoom: number): void {
    const z = Math.max(
      TAG_ROLL_SHEET_ZOOM_MIN,
      Math.min(TAG_ROLL_SHEET_ZOOM_MAX, Math.round(sheetZoom)),
    )
    patchViewRaw({ sheetZoom: z })
  }

  function setSheetPageViewZoom(sheetPageViewZoom: number): void {
    const raw = Number(sheetPageViewZoom)
    const z = Math.max(
      TAG_ROLL_SHEET_PAGE_VIEW_ZOOM_MIN,
      Math.min(
        TAG_ROLL_SHEET_PAGE_VIEW_ZOOM_MAX,
        Number.isFinite(raw) ? raw : 1,
      ),
    )
    patchViewRaw({ sheetPageViewZoom: Math.round(z * 100) / 100 })
  }

  function nudgeSheetPageViewZoom(delta: number): void {
    const cur = Number(current.value?.view.sheetPageViewZoom)
    setSheetPageViewZoom((Number.isFinite(cur) ? cur : 1) + Number(delta))
  }

  function setSheetShowLyrics(on: boolean): void {
    patchEngraving({ sheetShowLyrics: on })
  }

  function setSheetLayout(sheetLayout: TagRollSheetLayout): void {
    const p = current.value
    if (!p) return
    const next = sheetLayout === 'page' ? 'page' : 'continuous'
    const from = sheetFormatViewKey(p.view.sheetLayout)
    const to = sheetFormatViewKey(next)
    if (from === to) {
      patchEngraving({ sheetLayout: next })
      return
    }
    // Keep Continuous and Page Format settings independent — one undo step.
    // Chord visibility is document-level (same marks in Continuous, Page, Print).
    const chordVisibility = {
      sheetShowSketchChords: p.view.sheetShowSketchChords === true,
      sheetShowDetectedChords: p.view.sheetShowDetectedChords === true,
      sheetChordMarkStyle: p.view.sheetChordMarkStyle,
      sheetChordLabelMode: p.view.sheetChordLabelMode,
    }
    beginFormatGesture()
    try {
      const byLayout = {
        continuous: p.view.sheetFormatByLayout?.continuous,
        page: p.view.sheetFormatByLayout?.page,
        [from]: { ...snapshotSheetFormat(p.view) },
      }
      const stashed = byLayout[to]
      const incoming = stashed
        ? snapshotSheetFormat({
            ...defaultSheetFormat(),
            ...stashed,
          } as typeof p.view)
        : effectiveSheetFormatDefault(to)
      // Already checkpointed by beginFormatGesture; apply without a second push.
      withoutHistory(() => {
        patchViewRaw({
          sheetLayout: next,
          sheetFormatByLayout: byLayout,
          ...incoming,
          ...chordVisibility,
        })
      })
      // New layout → re-scope autofix over the whole chart when auto is on.
      if (p.view.sheetAutoFixOverlaps) {
        const n = projectMeasureCount(current.value ?? p)
        markSheetMeasuresDirty(
          Array.from({ length: n }, (_, i) => i),
        )
      }
    } finally {
      endFormatGesture()
    }
  }

  function setSheetMeasureSizing(sheetMeasureSizing: TagRollSheetMeasureSizing): void {
    patchEngraving({
      sheetMeasureSizing: sheetMeasureSizing === 'dynamic' ? 'dynamic' : 'equal',
    })
  }

  function setSheetNoteColors(on: boolean): void {
    patchEngraving({ sheetNoteColors: on })
  }

  function setSheetStaveGap(sheetStaveGap: TagRollSheetStaveGap): void {
    patchEngraving({
      sheetStaveGap:
        sheetStaveGap === 'tight' || sheetStaveGap === 'wide' ? sheetStaveGap : 'normal',
    })
  }

  function setSheetMeasureScale(sheetMeasureScale: number): void {
    patchEngraving({
      sheetMeasureScale: clampSheetMeasureScale(
        sheetMeasureScale,
        TAG_ROLL_DEFAULT_VIEW.sheetMeasureScale,
      ),
    })
  }

  function setSheetNoteSpacing(sheetNoteSpacing: number): void {
    patchEngraving({
      sheetNoteSpacing: clampSheetNoteSpacing(
        sheetNoteSpacing,
        TAG_ROLL_DEFAULT_VIEW.sheetNoteSpacing,
      ),
    })
  }

  function setSheetBeatStretch(sheetBeatStretch: number): void {
    patchEngraving({
      sheetBeatStretch: clampSheetFormat(
        sheetBeatStretch,
        SHEET_BEAT_STRETCH_MIN,
        SHEET_BEAT_STRETCH_MAX,
        TAG_ROLL_DEFAULT_VIEW.sheetBeatStretch,
      ),
    })
  }

  function setSheetStaveGapFine(sheetStaveGapFine: number): void {
    patchEngraving({
      sheetStaveGapFine: clampSheetFormat(
        sheetStaveGapFine,
        SHEET_STAVE_GAP_FINE_MIN,
        SHEET_STAVE_GAP_FINE_MAX,
        TAG_ROLL_DEFAULT_VIEW.sheetStaveGapFine,
      ),
    })
  }

  function setSheetSystemGap(sheetSystemGap: number): void {
    patchEngraving({
      sheetSystemGap: clampSheetFormat(
        sheetSystemGap,
        SHEET_SYSTEM_GAP_MIN,
        SHEET_SYSTEM_GAP_MAX,
        TAG_ROLL_DEFAULT_VIEW.sheetSystemGap,
      ),
    })
  }

  function setSheetTopMargin(sheetTopMargin: number): void {
    patchEngraving({
      sheetTopMargin: clampSheetFormat(
        sheetTopMargin,
        SHEET_TOP_MARGIN_MIN,
        SHEET_TOP_MARGIN_MAX,
        TAG_ROLL_DEFAULT_VIEW.sheetTopMargin,
      ),
    })
  }

  function setSheetLyricSize(sheetLyricSize: number): void {
    patchEngraving({
      sheetLyricSize: Math.round(
        clampSheetFormat(
          sheetLyricSize,
          SHEET_LYRIC_SIZE_MIN,
          SHEET_LYRIC_SIZE_MAX,
          TAG_ROLL_DEFAULT_VIEW.sheetLyricSize,
        ),
      ),
    })
  }

  function setSheetLyricWeight(sheetLyricWeight: TagRollSheetLyricWeight): void {
    patchEngraving({ sheetLyricWeight: normalizeSheetLyricWeight(sheetLyricWeight) })
  }

  function setSheetLyricDodgeGap(sheetLyricDodgeGap: number): void {
    patchEngraving({
      sheetLyricDodgeGap: clampSheetFormat(
        sheetLyricDodgeGap,
        SHEET_LYRIC_DODGE_GAP_MIN,
        SHEET_LYRIC_DODGE_GAP_MAX,
        TAG_ROLL_DEFAULT_VIEW.sheetLyricDodgeGap,
      ),
    })
  }

  function setSheetLyricBackshift(sheetLyricBackshift: number): void {
    patchEngraving({
      sheetLyricBackshift: clampSheetFormat(
        sheetLyricBackshift,
        SHEET_LYRIC_BACKSHIFT_MIN,
        SHEET_LYRIC_BACKSHIFT_MAX,
        TAG_ROLL_DEFAULT_VIEW.sheetLyricBackshift,
      ),
    })
  }

  function setSheetLyricOffset(partId: string, offset: number): void {
    const p = current.value
    if (!p?.parts.some((part: any) => part.id === partId)) return
    const next = { ...(p.view.sheetLyricOffsets ?? {}) }
    const n = clampSheetFormat(offset, SHEET_LYRIC_LINE_OFFSET_MIN, SHEET_LYRIC_LINE_OFFSET_MAX, 0)
    if (n === 0) delete next[partId]
    else next[partId] = n
    patchEngraving({ sheetLyricOffsets: next })
  }

  function resetSheetLyricOffsets(): void {
    patchEngraving({ sheetLyricOffsets: {}, sheetLyricPartVisible: {} })
  }

  function setSheetPlaybackHighlight(on: boolean): void {
    patchEngraving({ sheetPlaybackHighlight: on })
  }
  function setSheetShowSketchChords(on: boolean): void {
    patchEngraving({ sheetShowSketchChords: on })
  }
  function setSheetShowDetectedChords(on: boolean): void {
    patchEngraving({ sheetShowDetectedChords: on })
  }

  function setSheetChordMarkStyle(style: 'off' | 'span' | 'boxed'): void {
    const sheetChordMarkStyle =
      style === 'off' || style === 'span' || style === 'boxed' ? style : 'boxed'
    patchEngraving({ sheetChordMarkStyle })
  }

  function setSheetChordLabelMode(mode: 'name' | 'roman' | 'both'): void {
    patchEngraving({ sheetChordLabelMode: mode })
  }

  function setSheetChordGap(sheetChordGap: number): void {
    patchEngraving({
      sheetChordGap: clampSheetFormat(
        sheetChordGap,
        SHEET_CHORD_GAP_MIN,
        SHEET_CHORD_GAP_MAX,
        TAG_ROLL_DEFAULT_VIEW.sheetChordGap,
      ),
    })
  }

  function setSheetChordOffsetY(sheetChordOffsetY: number): void {
    patchEngraving({
      sheetChordOffsetY: clampSheetFormat(
        sheetChordOffsetY,
        SHEET_CHORD_OFFSET_Y_MIN,
        SHEET_CHORD_OFFSET_Y_MAX,
        TAG_ROLL_DEFAULT_VIEW.sheetChordOffsetY,
      ),
    })
  }

  function setSheetExprOffsetY(sheetExprOffsetY: number): void {
    patchEngraving({
      sheetExprOffsetY: clampSheetFormat(
        sheetExprOffsetY,
        SHEET_EXPR_OFFSET_Y_MIN,
        SHEET_EXPR_OFFSET_Y_MAX,
        TAG_ROLL_DEFAULT_VIEW.sheetExprOffsetY,
      ),
    })
  }

  function setSheetRampBandScale(sheetRampBandScale: number): void {
    patchEngraving({
      sheetRampBandScale: clampSheetFormat(
        sheetRampBandScale,
        SHEET_RAMP_BAND_SCALE_MIN,
        SHEET_RAMP_BAND_SCALE_MAX,
        TAG_ROLL_DEFAULT_VIEW.sheetRampBandScale,
      ),
    })
  }

  function nudgeSheetChordMarkLayout(
    id: string,
    fallbackKey: string,
    delta: SheetMarkLayoutOffset,
  ): void {
    const p = current.value
    if (!p) return
    patchEngraving({
      sheetChordMarkLayout: patchChordMarkLayoutMap(
        p.view.sheetChordMarkLayout,
        id,
        fallbackKey,
        delta,
      ),
    })
  }

  function nudgeSheetLyricMarkLayout(
    noteId: string,
    fallbackKey: string,
    delta: SheetMarkLayoutOffset,
  ): void {
    const p = current.value
    if (!p) return
    patchEngraving({
      sheetLyricMarkLayout: patchLyricMarkLayoutMap(
        p.view.sheetLyricMarkLayout,
        noteId,
        fallbackKey,
        delta,
      ),
    })
  }

  function clearSheetLyricMarkLayout(noteId: string, fallbackKey: string): void {
    const p = current.value
    if (!p) return
    const next = { ...(p.view.sheetLyricMarkLayout ?? {}) }
    delete next[noteId]
    if (fallbackKey !== noteId) delete next[fallbackKey]
    patchEngraving({ sheetLyricMarkLayout: next })
  }

  function nudgeSheetRestLayout(
    restKey: string,
    baseDegree: number,
    degreeDelta: number,
  ): void {
    const p = current.value
    if (!p || !degreeDelta) return
    patchEngraving({
      sheetRestLayout: nudgeRestLayoutDegree(
        p.view.sheetRestLayout,
        restKey,
        baseDegree,
        degreeDelta,
      ),
    })
  }

  function clearSheetRestLayout(restKey: string): void {
    const p = current.value
    if (!p) return
    patchEngraving({
      sheetRestLayout: patchRestLayoutDegree(p.view.sheetRestLayout, restKey, null),
    })
  }

  function nudgeSheetExprMarkLayout(
    kind: 'expr' | 'tempo',
    id: string,
    delta: SheetMarkLayoutOffset,
  ): void {
    const p = current.value
    if (!p) return
    pushFormatHistory()
    if (kind === 'tempo') {
      const m = p.tempoMarkers.find((x: { id: string }) => x.id === id)
      if (!m) return
      const layout = normalizeSheetMarkLayoutOffset({
        dx: (m.layout?.dx ?? 0) + (delta.dx ?? 0),
        dy: (m.layout?.dy ?? 0) + (delta.dy ?? 0),
      })
      withoutHistory(() => {
        deps.updateTempoMarker?.(id, { layout }, { history: false })
      })
      return
    }
    const ex = p.expressions.find((x: { id: string }) => x.id === id)
    if (!ex) return
    const layout = normalizeSheetMarkLayoutOffset({
      dx: (ex.layout?.dx ?? 0) + (delta.dx ?? 0),
      dy: (ex.layout?.dy ?? 0) + (delta.dy ?? 0),
    })
    withoutHistory(() => {
      deps.updateExpression?.(id, { layout }, { history: false })
    })
  }

  function clearTempoAndExprLayouts(): void {
    const p = current.value
    if (!p || !deps.patchProject) return
    deps.patchProject({
      tempoMarkers: p.tempoMarkers.map((m: { layout?: unknown }) => {
        const { layout: _l, ...rest } = m as { layout?: unknown }
        return rest
      }),
      expressions: p.expressions.map((e: { layout?: unknown }) => {
        const { layout: _l, ...rest } = e as { layout?: unknown }
        return rest
      }),
    })
  }

  function resetSheetMarkOffsets(): void {
    const p = current.value
    if (!p) return
    pushFormatHistory()
    withoutHistory(() => {
      patchViewRaw({
        sheetChordOffsetY: 0,
        sheetExprOffsetY: 0,
        sheetChordGap: 1,
        sheetRampBandScale: 1,
        sheetChordMarkLayout: {},
        sheetLyricMarkLayout: {},
        sheetRestLayout: {},
      })
      clearTempoAndExprLayouts()
    })
  }

  /**
   * Clear all mark + measure-section layout overrides (global band lifts,
   * per-mark dx/dy, lyric syllable nudges, rest degrees, and sheetMeasureLayout).
   * Does not touch per-part lyric lane offsets or Format engraving defaults.
   */
  function resetSheetLayoutOverrides(): void {
    const p = current.value
    if (!p) return
    pushFormatHistory()
    withoutHistory(() => {
      patchViewRaw({
        sheetChordOffsetY: 0,
        sheetExprOffsetY: 0,
        sheetChordGap: 1,
        sheetRampBandScale: 1,
        sheetChordMarkLayout: {},
        sheetLyricMarkLayout: {},
        sheetRestLayout: {},
        sheetMeasureLayout: {},
      })
      clearTempoAndExprLayouts()
    })
  }

  function autoSpaceSheetMarks(): void {
    const p = current.value
    if (!p) return
    const next = runAutoSpaceSheetMarks(p.view)
    patchEngraving(next)
  }

  function forgetAutoFixBadge(indices: readonly number[]): void {
    if (!indices.length || !lastAutoFixMeasureIndices.value.length) return
    const drop = new Set(indices)
    lastAutoFixMeasureIndices.value = lastAutoFixMeasureIndices.value.filter(
      (i) => !drop.has(i),
    )
  }

  function setSheetMeasureLayout(
    measureIndex: number,
    patch: SheetMeasureLayoutPatch | null,
  ): void {
    const p = current.value
    if (!p) return
    const next = { ...(p.view.sheetMeasureLayout ?? {}) }
    if (!patch || !Object.keys(patch).length) {
      delete next[measureIndex]
    } else {
      next[measureIndex] = {
        ...(next[measureIndex] ?? {}),
        ...patch,
      }
      const cleaned = normalizeSheetMeasureLayout({ [measureIndex]: next[measureIndex] })
      if (cleaned[measureIndex]) next[measureIndex] = cleaned[measureIndex]!
      else delete next[measureIndex]
    }
    forgetAutoFixBadge([measureIndex])
    patchEngraving({ sheetMeasureLayout: next })
  }

  function clearSheetMeasureLayout(measureIndex: number): void {
    setSheetMeasureLayout(measureIndex, null)
  }

  /** Measure 0 only — pickup / anacrusis (start engraving at first sounding note). */
  function setSheetFirstMeasurePickup(on: boolean): void {
    const p = current.value
    if (!p) return
    const next = { ...(p.view.sheetMeasureLayout ?? {}) }
    const prev = { ...(next[0] ?? {}) }
    if (on) prev.pickup = true
    else delete prev.pickup
    const cleaned = normalizeSheetMeasureLayout({ 0: prev })
    if (cleaned[0]) next[0] = cleaned[0]!
    else delete next[0]
    forgetAutoFixBadge([0])
    patchEngraving({ sheetMeasureLayout: next })
  }

  function setSheetMeasureLayoutMany(
    indices: readonly number[],
    patch: SheetMeasureLayoutPatch,
  ): void {
    const p = current.value
    if (!p || !indices.length) return
    const next = { ...(p.view.sheetMeasureLayout ?? {}) }
    for (const measureIndex of indices) {
      if (!Number.isInteger(measureIndex) || measureIndex < 0) continue
      next[measureIndex] = {
        ...(next[measureIndex] ?? {}),
        ...patch,
      }
      const cleaned = normalizeSheetMeasureLayout({
        [measureIndex]: next[measureIndex],
      })
      if (cleaned[measureIndex]) next[measureIndex] = cleaned[measureIndex]!
      else delete next[measureIndex]
    }
    forgetAutoFixBadge(indices)
    patchEngraving({ sheetMeasureLayout: next })
  }

  function clearSheetMeasureLayoutMany(indices: readonly number[]): void {
    const p = current.value
    if (!p || !indices.length) return
    const next = { ...(p.view.sheetMeasureLayout ?? {}) }
    for (const measureIndex of indices) {
      delete next[measureIndex]
    }
    forgetAutoFixBadge(indices)
    patchEngraving({ sheetMeasureLayout: next })
  }

  /**
   * Clear measure-layout patches and mark/lyric/rest/expr overrides whose
   * home measure is in `indices` (Layout lane delete / Clear section).
   */
  function clearSheetCustomizationsInMeasures(
    indices: readonly number[],
    opts?: { detectSegments?: readonly SheetChordDetectSegment[] },
  ): void {
    const p = current.value
    if (!p || !indices.length) return
    const mLen = measureTicks(p.timeSignature, p.ppq)
    const chordSpans = collectSheetChordMarkSpans(p, opts?.detectSegments, {
      forceInclude: true,
    }).map((s) => ({ id: s.id, startTick: s.startTick, variant: s.variant }))
    const cleared = clearCustomizationsInMeasures(
      {
        measureLen: mLen,
        view: p.view,
        chordSpans,
        notes: p.notes,
        tempoMarkers: p.tempoMarkers,
        expressions: p.expressions,
      },
      indices,
    )
    forgetAutoFixBadge(indices)
    pushFormatHistory()
    withoutHistory(() => {
      patchViewRaw({
        sheetMeasureLayout: cleared.sheetMeasureLayout,
        sheetChordMarkLayout: cleared.sheetChordMarkLayout,
        sheetLyricMarkLayout: cleared.sheetLyricMarkLayout,
        sheetRestLayout: cleared.sheetRestLayout,
      })
      deps.patchProject?.({
        tempoMarkers: cleared.tempoMarkers,
        expressions: cleared.expressions,
      })
    })
  }

  function resetSheetChordMarkOffsets(): void {
    const p = current.value
    if (!p) return
    patchEngraving({ sheetChordMarkLayout: {} })
  }

  function resetSheetLyricMarkOffsets(): void {
    const p = current.value
    if (!p) return
    patchEngraving({ sheetLyricMarkLayout: {} })
  }

  function resetSheetRestLayouts(): void {
    const p = current.value
    if (!p) return
    patchEngraving({ sheetRestLayout: {} })
  }

  function resetSheetExprMarkLayouts(): void {
    const p = current.value
    if (!p) return
    pushFormatHistory()
    withoutHistory(() => clearTempoAndExprLayouts())
  }

  function resetSheetMeasureLayoutAll(): void {
    const p = current.value
    if (!p) return
    lastAutoFixMeasureIndices.value = []
    patchEngraving({ sheetMeasureLayout: {} })
  }

  /** Replace the full per-measure layout map (stretch / move / block paste). */
  function replaceSheetMeasureLayout(
    map: Record<number, SheetMeasureLayoutPatch>,
  ): void {
    const p = current.value
    if (!p) return
    lastAutoFixMeasureIndices.value = []
    patchEngraving({ sheetMeasureLayout: normalizeSheetMeasureLayout(map) })
  }

  function alignSheetMeasureLayoutY(
    indices: readonly number[],
    field: 'chordOffsetY' | 'exprOffsetY',
    mode: 'first' | 'median' = 'first',
  ): void {
    const p = current.value
    if (!p || !indices.length) return
    patchEngraving({
      sheetMeasureLayout: alignSheetMeasureLayoutField(
        p.view.sheetMeasureLayout,
        indices,
        field,
        mode,
      ),
    })
  }

  function matchSheetMeasureLayoutSelection(indices: readonly number[]): void {
    const p = current.value
    if (!p || indices.length < 2) return
    patchEngraving({
      sheetMeasureLayout: matchSheetMeasureLayoutToFirst(
        p.view.sheetMeasureLayout,
        indices,
      ),
    })
  }

  function setSheetAutoFixOverlaps(on: boolean): void {
    if (!on) clearSheetDirtyMeasures()
    patchEngraving({ sheetAutoFixOverlaps: !!on })
  }

  /**
   * One geometric pass: optional mild global baseline, then Chord/Expr Y lifts
   * scoped to dirty ∪ trouble (or explicit onlyMeasures).
   */
  function autoFixSheetMeasureOverlaps(
    boxes: readonly SheetOverlapBox[],
    opts?: {
      onlyMeasures?: readonly number[]
      troubleMeasures?: readonly number[]
      /** Default true. Applies mild nudge toward recommended spacing under pressure. */
      allowGlobalBaseline?: boolean
      /**
       * When true (auto episode), skip per-call history pushes — caller wraps
       * beginFormatGesture / endFormatGesture once for the whole episode.
       */
      deferHistory?: boolean
    },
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
    const p = current.value
    if (!p || !boxes.length) {
      clearSheetDirtyMeasures()
      return empty
    }

    const dirty = peekSheetDirtyMeasures()
    const trouble = opts?.troubleMeasures ?? []
    const scope = sheetAutoFixScope({
      dirty,
      trouble,
      onlyMeasures: opts?.onlyMeasures,
    })

    const proposed = proposeSheetMeasureOverlapFixes(
      boxes,
      p.view.sheetMeasureLayout,
      { onlyMeasures: scope.length ? scope : undefined },
    )
    const avgLift = averageProposedMeasureLiftPx(
      p.view.sheetMeasureLayout,
      proposed,
    )
    const measureCount = projectMeasureCount(p)
    const apply = (patch: Partial<TagRollViewPrefs>) => {
      if (opts?.deferHistory) {
        withoutHistory(() => patchViewRaw(patch))
      } else {
        patchEngraving(patch)
      }
    }

    // Prefer folding repeated per-bar lifts into globals before mild climb.
    if (opts?.allowGlobalBaseline !== false) {
      const promoted = promoteUniformMeasureLiftsToGlobal(
        p.view,
        proposed,
        p.view.sheetMeasureLayout,
      )
      if (promoted) {
        const patch: Partial<TagRollViewPrefs> = { ...promoted.global }
        if (Object.keys(promoted.remaining).length) {
          patch.sheetMeasureLayout = {
            ...(p.view.sheetMeasureLayout ?? {}),
            ...promoted.remaining,
          }
        } else if (Object.keys(proposed).length) {
          // Drop absorbed measure keys from the map.
          const next = { ...(p.view.sheetMeasureLayout ?? {}) }
          for (const mi of promoted.measureIndices) {
            if (!promoted.remaining[mi]) delete next[mi]
          }
          patch.sheetMeasureLayout = next
        }
        const indices = promoted.measureIndices
        lastAutoFixMeasureIndices.value = indices
        markSheetMeasuresDirty(scope.length ? scope : indices)
        apply(patch)
        return {
          changed: true,
          globalApplied: true,
          measurePatchCount: Object.keys(promoted.remaining).length,
          measureIndices: indices,
        }
      }

      const mild = proposeSheetGlobalBaselineFromPressure(p.view, {
        troubleCount: trouble.length || Object.keys(proposed).length,
        measureCount,
        averageLiftPx: avgLift,
      })
      if (mild) {
        // Keep scope dirty so a second pass can apply measure patches on fresh boxes.
        markSheetMeasuresDirty(scope.length ? scope : Object.keys(proposed).map(Number))
        apply(mild)
        return {
          changed: true,
          globalApplied: true,
          measurePatchCount: 0,
          measureIndices: scope.length ? scope : Object.keys(proposed).map(Number),
        }
      }
    }

    if (!sheetMeasureFixPatchesChanged(p.view.sheetMeasureLayout, proposed)) {
      clearSheetDirtyMeasures()
      return empty
    }
    const next = { ...(p.view.sheetMeasureLayout ?? {}) }
    const indices: number[] = []
    for (const [k, patch] of Object.entries(proposed)) {
      const mi = Number(k)
      next[mi] = patch
      indices.push(mi)
    }
    lastAutoFixMeasureIndices.value = indices
    apply({ sheetMeasureLayout: next })
    clearSheetDirtyMeasures()
    return {
      changed: true,
      globalApplied: false,
      measurePatchCount: indices.length,
      measureIndices: indices,
    }
  }

  /** Clear one chord mark’s dx/dy overrides (span id + fallback key). */
  function clearSheetChordMarkLayout(id: string, fallbackKey: string): void {
    const p = current.value
    if (!p) return
    const next = { ...(p.view.sheetChordMarkLayout ?? {}) }
    delete next[id]
    if (fallbackKey !== id) delete next[fallbackKey]
    patchEngraving({ sheetChordMarkLayout: next })
  }

  /** Clear tempo/expression overlay layout. */
  function clearSheetExprMarkLayout(kind: 'expr' | 'tempo', id: string): void {
    const p = current.value
    if (!p) return
    pushFormatHistory()
    withoutHistory(() => {
      if (kind === 'tempo') {
        const markers = p.tempoMarkers.map((m: { id: string; layout?: unknown }) => {
          if (m.id !== id) return m
          const { layout: _l, ...rest } = m
          return rest
        })
        deps.patchProject?.({ tempoMarkers: markers })
        return
      }
      const expressions = p.expressions.map((e: { id: string; layout?: unknown }) => {
        if (e.id !== id) return e
        const { layout: _l, ...rest } = e
        return rest
      })
      deps.patchProject?.({ expressions })
    })
  }

  /** Facade: nudge any selected sheet mark (chord, lyric, rest, or expr/tempo). */
  function nudgeSheetMark(
    sel: SheetMarkSel,
    delta: SheetMarkLayoutOffset & { degreeDelta?: number },
  ): void {
    if (sel.kind === 'chord') {
      nudgeSheetChordMarkLayout(sel.spanId, sel.fallbackKey, delta)
      return
    }
    if (sel.kind === 'lyric') {
      nudgeSheetLyricMarkLayout(sel.noteId, sel.fallbackKey, delta)
      return
    }
    if (sel.kind === 'rest') {
      const steps =
        delta.degreeDelta ??
        (delta.dy !== undefined && delta.dy !== 0
          ? delta.dy < 0
            ? 1
            : -1
          : 0)
      if (!steps) return
      nudgeSheetRestLayout(sel.restKey, sel.degree, steps)
      return
    }
    nudgeSheetExprMarkLayout(sel.kind, sel.id, delta)
  }

  /** Facade: clear any selected sheet mark offset. */
  function clearSheetMark(sel: SheetMarkSel): void {
    if (sel.kind === 'chord') {
      clearSheetChordMarkLayout(sel.spanId, sel.fallbackKey)
      return
    }
    if (sel.kind === 'lyric') {
      clearSheetLyricMarkLayout(sel.noteId, sel.fallbackKey)
      return
    }
    if (sel.kind === 'rest') {
      clearSheetRestLayout(sel.restKey)
      return
    }
    clearSheetExprMarkLayout(sel.kind, sel.id)
  }

  function setSheetShowEngravedHeader(on: boolean): void {
    patchEngraving({ sheetShowEngravedHeader: on })
  }

  function resetSheetFormat(): void {
    const layout = sheetFormatViewKey(current.value?.view.sheetLayout)
    patchEngraving(effectiveSheetFormatDefault(layout))
  }

  /** Persist current Format settings as the custom default for Continuous or Page. */
  function saveSheetFormatAsDefault(): void {
    const p = current.value
    if (!p) return
    const viewKey = sheetFormatViewKey(p.view.sheetLayout)
    saveSheetFormatCustomDefault(viewKey, snapshotSheetFormat(p.view))
  }

  /** Drop the custom overlay for the active layout; next reset uses system defaults. */
  function clearSheetFormatDefault(): void {
    const layout = sheetFormatViewKey(current.value?.view.sheetLayout)
    clearSheetFormatCustomDefault(layout)
  }

  function hasCustomSheetFormatDefault(): boolean {
    return hasSheetFormatCustomDefault(
      sheetFormatViewKey(current.value?.view.sheetLayout),
    )
  }

  /** Apply system defaults only (ignores any saved custom overlay). */
  function resetSheetFormatToSystem(): void {
    patchEngraving(defaultSheetFormat())
  }

  function setSheetShowEngravedFooter(on: boolean): void {
    patchEngraving({ sheetShowEngravedFooter: on })
  }

  function setSheetPadding(sheetPadding: number): void {
    patchEngraving({
      sheetPadding: clampSheetFormat(
        sheetPadding,
        SHEET_PADDING_MIN,
        SHEET_PADDING_MAX,
        TAG_ROLL_DEFAULT_VIEW.sheetPadding,
      ),
    })
  }

  function setSheetMinBarWidth(sheetMinBarWidth: number): void {
    patchEngraving({
      sheetMinBarWidth: clampSheetFormat(
        sheetMinBarWidth,
        SHEET_MIN_BAR_MIN,
        SHEET_MIN_BAR_MAX,
        TAG_ROLL_DEFAULT_VIEW.sheetMinBarWidth,
      ),
    })
  }

  function setSheetClefGutter(sheetClefGutter: number): void {
    patchEngraving({
      sheetClefGutter: clampSheetFormat(
        sheetClefGutter,
        SHEET_CLEF_GUTTER_MIN,
        SHEET_CLEF_GUTTER_MAX,
        TAG_ROLL_DEFAULT_VIEW.sheetClefGutter,
      ),
    })
  }

  function setSheetTimeFactor(sheetTimeFactor: number): void {
    patchEngraving({
      sheetTimeFactor: clampSheetFormat(
        sheetTimeFactor,
        SHEET_TIME_FACTOR_MIN,
        SHEET_TIME_FACTOR_MAX,
        TAG_ROLL_DEFAULT_VIEW.sheetTimeFactor,
      ),
    })
  }

  function setSheetBottomMargin(sheetBottomMargin: number): void {
    patchEngraving({
      sheetBottomMargin: clampSheetFormat(
        sheetBottomMargin,
        SHEET_BOTTOM_MARGIN_MIN,
        SHEET_BOTTOM_MARGIN_MAX,
        TAG_ROLL_DEFAULT_VIEW.sheetBottomMargin,
      ),
    })
  }

  function setSheetMarginLeftIn(sheetMarginLeftIn: number): void {
    patchEngraving({
      sheetMarginLeftIn: clampSheetPageInches(
        sheetMarginLeftIn,
        SHEET_MARGIN_IN_MIN,
        SHEET_MARGIN_IN_MAX,
        TAG_ROLL_DEFAULT_VIEW.sheetMarginLeftIn,
      ),
    })
  }

  function setSheetMarginRightIn(sheetMarginRightIn: number): void {
    patchEngraving({
      sheetMarginRightIn: clampSheetPageInches(
        sheetMarginRightIn,
        SHEET_MARGIN_IN_MIN,
        SHEET_MARGIN_IN_MAX,
        TAG_ROLL_DEFAULT_VIEW.sheetMarginRightIn,
      ),
    })
  }

  function setSheetMarginTopIn(sheetMarginTopIn: number): void {
    patchEngraving({
      sheetMarginTopIn: clampSheetPageInches(
        sheetMarginTopIn,
        SHEET_MARGIN_IN_MIN,
        SHEET_MARGIN_IN_MAX,
        TAG_ROLL_DEFAULT_VIEW.sheetMarginTopIn,
      ),
    })
  }

  function setSheetMarginBottomIn(sheetMarginBottomIn: number): void {
    patchEngraving({
      sheetMarginBottomIn: clampSheetPageInches(
        sheetMarginBottomIn,
        SHEET_MARGIN_IN_MIN,
        SHEET_MARGIN_IN_MAX,
        TAG_ROLL_DEFAULT_VIEW.sheetMarginBottomIn,
      ),
    })
  }

  /** Set all four page/strip margins to the same inch value. */
  function setSheetMarginsUniformIn(inches: number): void {
    const v = clampSheetPageInches(
      inches,
      SHEET_MARGIN_IN_MIN,
      SHEET_MARGIN_IN_MAX,
      TAG_ROLL_DEFAULT_VIEW.sheetMarginLeftIn,
    )
    patchEngraving({
      sheetMarginLeftIn: v,
      sheetMarginRightIn: v,
      sheetMarginTopIn: v,
      sheetMarginBottomIn: v,
    })
  }

  function setSheetEngravingScale(sheetEngravingScale: number): void {
    // Size is proportional: keep Score + Notation scales locked together.
    const v = clampSheetFormat(
      sheetEngravingScale,
      SHEET_ENGRAVING_SCALE_MIN,
      SHEET_ENGRAVING_SCALE_MAX,
      TAG_ROLL_DEFAULT_VIEW.sheetEngravingScale,
    )
    patchEngraving({ sheetEngravingScale: v, sheetScoreScale: v })
  }

  function setSheetScoreScale(sheetScoreScale: number): void {
    const v = clampSheetFormat(
      sheetScoreScale,
      SHEET_SCORE_SCALE_MIN,
      SHEET_SCORE_SCALE_MAX,
      TAG_ROLL_DEFAULT_VIEW.sheetScoreScale,
    )
    patchEngraving({ sheetScoreScale: v, sheetEngravingScale: v })
  }

  function setSheetMusicFont(sheetMusicFont: TagRollSheetMusicFont | string): void {
    patchEngraving({ sheetMusicFont: normalizeSheetMusicFont(sheetMusicFont) })
  }

  function setSheetTextFont(sheetTextFont: TagRollSheetTextFont | string): void {
    patchEngraving({ sheetTextFont: normalizeSheetTextFont(sheetTextFont) })
  }

  function setSheetStaffLineWeight(sheetStaffLineWeight: number): void {
    patchEngraving({
      sheetStaffLineWeight: clampSheetFormat(
        sheetStaffLineWeight,
        SHEET_STAFF_LINE_MIN,
        SHEET_STAFF_LINE_MAX,
        TAG_ROLL_DEFAULT_VIEW.sheetStaffLineWeight,
      ),
    })
  }

  function setSheetStemLength(sheetStemLength: number): void {
    patchEngraving({
      sheetStemLength: clampSheetFormat(
        sheetStemLength, SHEET_STEM_LENGTH_MIN, SHEET_STEM_LENGTH_MAX,
        TAG_ROLL_DEFAULT_VIEW.sheetStemLength,
      ),
    })
  }
  function setSheetPartNames(on: boolean): void {
    patchEngraving({ sheetPartNames: on })
  }
  function setSheetPartNameSize(sheetPartNameSize: number): void {
    patchEngraving({
      sheetPartNameSize: clampSheetFormat(
        sheetPartNameSize,
        SHEET_PART_NAME_SIZE_MIN,
        SHEET_PART_NAME_SIZE_MAX,
        TAG_ROLL_DEFAULT_VIEW.sheetPartNameSize,
      ),
    })
  }
  function setSheetPartNameGap(sheetPartNameGap: number): void {
    patchEngraving({
      sheetPartNameGap: clampSheetFormat(
        sheetPartNameGap,
        SHEET_PART_NAME_GAP_MIN,
        SHEET_PART_NAME_GAP_MAX,
        TAG_ROLL_DEFAULT_VIEW.sheetPartNameGap,
      ),
    })
  }
  function setSheetPartNameOffsetY(sheetPartNameOffsetY: number): void {
    patchEngraving({
      sheetPartNameOffsetY: clampSheetFormat(
        sheetPartNameOffsetY,
        SHEET_PART_NAME_OFFSET_Y_MIN,
        SHEET_PART_NAME_OFFSET_Y_MAX,
        TAG_ROLL_DEFAULT_VIEW.sheetPartNameOffsetY,
      ),
    })
  }
  function setSheetPartNameGutter(sheetPartNameGutter: number): void {
    patchEngraving({
      sheetPartNameGutter: clampSheetFormat(
        sheetPartNameGutter,
        SHEET_PART_NAME_GUTTER_MIN,
        SHEET_PART_NAME_GUTTER_MAX,
        TAG_ROLL_DEFAULT_VIEW.sheetPartNameGutter,
      ),
    })
  }

  function setSheetShowPageNumbers(on: boolean): void {
    patchEngraving({ sheetShowPageNumbers: on })
  }

  function setSheetPageNumberSize(sheetPageNumberSize: number): void {
    patchEngraving({
      sheetPageNumberSize: clampSheetFormat(
        sheetPageNumberSize,
        SHEET_PAGE_NUMBER_SIZE_MIN,
        SHEET_PAGE_NUMBER_SIZE_MAX,
        TAG_ROLL_DEFAULT_VIEW.sheetPageNumberSize,
      ),
    })
  }

  function setSheetPageNumberAlign(align: TagRollSheetPageNumberAlign): void {
    patchEngraving({ sheetPageNumberAlign: normalizeSheetPageNumberAlign(align) })
  }

  function setSheetPageWidthIn(sheetPageWidthIn: number): void {
    patchEngraving({
      sheetPageWidthIn: clampSheetPageInches(
        sheetPageWidthIn,
        SHEET_PAGE_WIDTH_IN_MIN,
        SHEET_PAGE_WIDTH_IN_MAX,
        TAG_ROLL_DEFAULT_VIEW.sheetPageWidthIn,
      ),
    })
  }

  function setSheetPageHeightIn(sheetPageHeightIn: number): void {
    patchEngraving({
      sheetPageHeightIn: clampSheetPageInches(
        sheetPageHeightIn,
        SHEET_PAGE_HEIGHT_IN_MIN,
        SHEET_PAGE_HEIGHT_IN_MAX,
        TAG_ROLL_DEFAULT_VIEW.sheetPageHeightIn,
      ),
    })
  }

  function setSheetPageDpi(sheetPageDpi: number): void {
    patchEngraving({
      sheetPageDpi: clampSheetPageDpi(sheetPageDpi, TAG_ROLL_DEFAULT_VIEW.sheetPageDpi),
    })
  }

  function setSheetPagePreset(preset: 'letter' | 'a4'): void {
    if (preset === 'a4') {
      patchEngraving({ sheetPageWidthIn: 8.27, sheetPageHeightIn: 11.69 })
    } else {
      patchEngraving({ sheetPageWidthIn: 8.5, sheetPageHeightIn: 11 })
    }
  }

  const actions = {
    setSheetZoom,
    setSheetPageViewZoom,
    nudgeSheetPageViewZoom,
    setSheetShowLyrics,
    setSheetLayout,
    setSheetMeasureSizing,
    setSheetNoteColors,
    setSheetStaveGap,
    setSheetMeasureScale,
    setSheetNoteSpacing,
    setSheetBeatStretch,
    setSheetStaveGapFine,
    setSheetSystemGap,
    setSheetTopMargin,
    setSheetLyricSize,
    setSheetLyricWeight,
    setSheetLyricDodgeGap,
    setSheetLyricBackshift,
    setSheetLyricOffset,
    resetSheetLyricOffsets,
    setSheetPlaybackHighlight,
    setSheetShowSketchChords,
    setSheetShowDetectedChords,
    setSheetChordMarkStyle,
    setSheetChordLabelMode,
    setSheetChordGap,
    setSheetChordOffsetY,
    setSheetExprOffsetY,
    setSheetRampBandScale,
    nudgeSheetChordMarkLayout,
    nudgeSheetLyricMarkLayout,
    clearSheetLyricMarkLayout,
    nudgeSheetRestLayout,
    clearSheetRestLayout,
    nudgeSheetExprMarkLayout,
    resetSheetMarkOffsets,
    resetSheetLayoutOverrides,
    autoSpaceSheetMarks,
    setSheetMeasureLayout,
    clearSheetMeasureLayout,
    setSheetFirstMeasurePickup,
    setSheetMeasureLayoutMany,
    clearSheetMeasureLayoutMany,
    clearSheetCustomizationsInMeasures,
    resetSheetChordMarkOffsets,
    resetSheetLyricMarkOffsets,
    resetSheetRestLayouts,
    resetSheetExprMarkLayouts,
    resetSheetMeasureLayoutAll,
    replaceSheetMeasureLayout,
    alignSheetMeasureLayoutY,
    matchSheetMeasureLayoutSelection,
    setSheetAutoFixOverlaps,
    autoFixSheetMeasureOverlaps,
    clearSheetChordMarkLayout,
    clearSheetExprMarkLayout,
    nudgeSheetMark,
    clearSheetMark,
    markSheetMeasuresDirty,
    markSheetMeasuresDirtyFromTickRange,
    peekSheetDirtyMeasures,
    peekLastAutoFixMeasures,
    lastAutoFixMeasureIndices,
    clearSheetDirtyMeasures,
    setSheetShowEngravedHeader,
    resetSheetFormat,
    saveSheetFormatAsDefault,
    clearSheetFormatDefault,
    hasCustomSheetFormatDefault,
    resetSheetFormatToSystem,
    setSheetShowEngravedFooter,
    setSheetPadding,
    setSheetMinBarWidth,
    setSheetClefGutter,
    setSheetTimeFactor,
    setSheetBottomMargin,
    setSheetMarginLeftIn,
    setSheetMarginRightIn,
    setSheetMarginTopIn,
    setSheetMarginBottomIn,
    setSheetMarginsUniformIn,
    setSheetEngravingScale,
    setSheetScoreScale,
    setSheetMusicFont,
    setSheetTextFont,
    setSheetStaffLineWeight,
    setSheetStemLength,
    setSheetPartNames,
    setSheetPartNameSize,
    setSheetPartNameGap,
    setSheetPartNameOffsetY,
    setSheetPartNameGutter,
    setSheetShowPageNumbers,
    setSheetPageNumberSize,
    setSheetPageNumberAlign,
    setSheetPageWidthIn,
    setSheetPageHeightIn,
    setSheetPageDpi,
    setSheetPagePreset,
  }
  Object.assign(deps, actions)

  function bindWatches(): void {}

  return { actions, bindWatches }

}
