/**
 * Curated sheet engraving slice for undo/redo.
 * Excludes transient view chrome (scroll, zoom, playhead, mode).
 *
 * Mark layout homes (both covered by undo):
 * - Chord labels → `view.sheetChordMarkLayout` (and globals / per-measure Y).
 * - Tempo / rit / fermata → `layout` on the musical object (also in the music
 *   snapshot via tempoMarkers / expressions).
 *
 * Legacy undo entries without `sheetEngraving` leave the live engraving alone
 * on apply — they must not wipe modern format tweaks.
 */
import type {
  TagRollSheetLayout,
  TagRollSheetMarkLayout,
  TagRollViewPrefs,
} from './types'
import type { SheetFormatSnapshot } from './sheetFormat'
import { snapshotSheetFormat } from './sheetFormatDefaults'
import {
  normalizeSheetChordMarkLayout,
  normalizeSheetMeasureLayout,
  type SheetMeasureLayoutPatch,
} from './sheetMarkLayout'

export type SheetEngravingSnapshot = SheetFormatSnapshot & {
  sheetLayout: TagRollSheetLayout
  sheetShowLyrics: boolean
  sheetChordMarkLayout: Record<string, TagRollSheetMarkLayout>
  sheetMeasureLayout: Record<number, SheetMeasureLayoutPatch>
  sheetAutoFixOverlaps: boolean
}

function cloneMarkLayoutMap(
  map: TagRollViewPrefs['sheetChordMarkLayout'] | undefined,
): Record<string, TagRollSheetMarkLayout> {
  // Drop empty / zero-only entries so history snapshots stay small.
  return normalizeSheetChordMarkLayout(map) as Record<string, TagRollSheetMarkLayout>
}

export function captureSheetEngraving(view: TagRollViewPrefs): SheetEngravingSnapshot {
  const format = snapshotSheetFormat(view)
  return {
    ...format,
    // snapshotSheetFormat blanks lyric maps (part-id specific for defaults);
    // history needs the live values.
    sheetLyricOffsets: { ...(view.sheetLyricOffsets ?? {}) },
    sheetLyricPartVisible: { ...(view.sheetLyricPartVisible ?? {}) },
    sheetLayout: view.sheetLayout === 'page' ? 'page' : 'continuous',
    sheetShowLyrics: view.sheetShowLyrics !== false,
    sheetChordMarkLayout: cloneMarkLayoutMap(view.sheetChordMarkLayout),
    sheetMeasureLayout: normalizeSheetMeasureLayout(view.sheetMeasureLayout),
    sheetAutoFixOverlaps: view.sheetAutoFixOverlaps === true,
  }
}

/** Merge engraving into view; keep scroll/zoom/playhead/mode untouched. */
export function applySheetEngravingToView(
  view: TagRollViewPrefs,
  snap: SheetEngravingSnapshot | null | undefined,
): TagRollViewPrefs {
  if (!snap) return view
  const {
    sheetLayout,
    sheetShowLyrics,
    sheetChordMarkLayout,
    sheetMeasureLayout,
    sheetAutoFixOverlaps,
    ...format
  } = snap
  return {
    ...view,
    ...format,
    sheetLayout: sheetLayout === 'page' ? 'page' : 'continuous',
    sheetShowLyrics: sheetShowLyrics !== false,
    sheetChordMarkLayout: cloneMarkLayoutMap(sheetChordMarkLayout),
    sheetMeasureLayout: normalizeSheetMeasureLayout(sheetMeasureLayout),
    sheetAutoFixOverlaps: sheetAutoFixOverlaps === true,
  }
}
