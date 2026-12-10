/**
 * Curated sheet engraving slice for undo/redo.
 * Excludes transient view chrome (scroll, zoom, playhead, mode).
 *
 * Mark layout homes (both covered by undo):
 * - Chord labels → `view.sheetChordMarkLayout` (and globals / per-measure Y).
 * - Lyric syllables → `view.sheetLyricMarkLayout`.
 * - Rests → `view.sheetRestLayout` (staff degree).
 * - Tempo / rit / fermata → `layout` on the musical object (also in the music
 *   snapshot via tempoMarkers / expressions).
 *
 * Legacy undo entries without `sheetEngraving` leave the live engraving alone
 * on apply — they must not wipe modern format tweaks.
 */
import type {
  TagRollSheetLayout,
  TagRollSheetMarkLayout,
  TagRollSheetRestLayout,
  TagRollViewPrefs,
} from './types'
import type { SheetFormatSnapshot } from './sheetFormat'
import { snapshotSheetFormat } from './sheetFormatDefaults'
import {
  normalizeSheetChordMarkLayout,
  normalizeSheetMeasureLayout,
  type SheetMeasureLayoutPatch,
} from './sheetMarkLayout'
import { normalizeSheetRestLayout } from './sheetRestMarks'

export type SheetEngravingSnapshot = SheetFormatSnapshot & {
  sheetLayout: TagRollSheetLayout
  sheetShowLyrics: boolean
  sheetChordMarkLayout: Record<string, TagRollSheetMarkLayout>
  sheetLyricMarkLayout: Record<string, TagRollSheetMarkLayout>
  sheetRestLayout: Record<string, TagRollSheetRestLayout>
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
    sheetLyricMarkLayout: cloneMarkLayoutMap(view.sheetLyricMarkLayout),
    sheetRestLayout: normalizeSheetRestLayout(view.sheetRestLayout),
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
    sheetLyricMarkLayout,
    sheetRestLayout,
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
    sheetLyricMarkLayout: cloneMarkLayoutMap(sheetLyricMarkLayout ?? {}),
    sheetRestLayout: normalizeSheetRestLayout(sheetRestLayout ?? {}),
    sheetMeasureLayout: normalizeSheetMeasureLayout(sheetMeasureLayout),
    sheetAutoFixOverlaps: sheetAutoFixOverlaps === true,
  }
}
