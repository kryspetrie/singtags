/**
 * Normalize Tag Roll view preferences.
 */
import {
  TAG_ROLL_CELL_H_MAX,
  TAG_ROLL_CELL_H_MIN,
  TAG_ROLL_CELL_W_MAX,
  TAG_ROLL_CELL_W_MIN,
  TAG_ROLL_DEFAULT_VIEW,
  TAG_ROLL_SHEET_PAGE_VIEW_ZOOM_MAX,
  TAG_ROLL_SHEET_PAGE_VIEW_ZOOM_MIN,
  TAG_ROLL_SHEET_ZOOM_MAX,
  TAG_ROLL_SHEET_ZOOM_MIN,
  type TagRollEditorMode,
  type TagRollPart,
  type TagRollRoleDisplay,
  type TagRollScoreSurface,
  type TagRollSheetChordMarkStyle,
  type TagRollSheetLayout,
  type TagRollSheetMeasureSizing,
  type TagRollSheetStaveGap,
  type TagRollViewPrefs,
} from './types'
import {
  clampSheetFormat,
  clampSheetMeasureScale,
  clampSheetNoteSpacing,
  normalizeSheetLyricWeight,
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
  SHEET_SCORE_SCALE_MIN,
  SHEET_SCORE_SCALE_MAX,
} from './sheetFormat'
import { normalizeSheetRestLayout } from './sheetRestMarks'
import {
  normalizeSheetChordMarkLayout,
  normalizeSheetMeasureLayout,
  SHEET_CHORD_GAP_MAX,
  SHEET_CHORD_GAP_MIN,
  SHEET_CHORD_OFFSET_Y_MAX,
  SHEET_CHORD_OFFSET_Y_MIN,
  SHEET_EXPR_OFFSET_Y_MAX,
  SHEET_EXPR_OFFSET_Y_MIN,
  SHEET_RAMP_BAND_SCALE_MAX,
  SHEET_RAMP_BAND_SCALE_MIN,
} from './sheetMarkLayout'
import {
  clampSheetPageDpi,
  clampSheetPageInches,
  SHEET_PAGE_HEIGHT_IN_MAX,
  SHEET_PAGE_HEIGHT_IN_MIN,
  SHEET_PAGE_WIDTH_IN_MAX,
  SHEET_PAGE_WIDTH_IN_MIN,
} from './sheetPage'
import { normalizeSheetMusicFont, normalizeSheetTextFont } from './sheetFonts'

function clamp(n: number, lo: number, hi: number): number {
  if (!Number.isFinite(n)) return lo
  return Math.max(lo, Math.min(hi, n))
}

function normalizeEditorMode(v: unknown): TagRollEditorMode {
  if (v === 'view' || v === 'compose' || v === 'lyrics') return v
  // Legacy add/edit modes → unified compose.
  if (v === 'add' || v === 'edit') return 'compose'
  return 'compose'
}

export function normalizeScoreSurface(v: unknown): TagRollScoreSurface {
  return v === 'sheet' ? 'sheet' : 'roll'
}

export function normalizeSheetLayout(v: unknown): TagRollSheetLayout {
  if (v === 'page') return 'page'
  if (v === 'continuous') return 'continuous'
  // Legacy: equal / compressed were continuous strip modes.
  if (v === 'equal' || v === 'compressed') return 'continuous'
  return TAG_ROLL_DEFAULT_VIEW.sheetLayout
}

export function normalizeSheetChordMarkStyle(v: unknown): TagRollSheetChordMarkStyle {
  if (v === 'off' || v === 'span' || v === 'boxed') return v
  return TAG_ROLL_DEFAULT_VIEW.sheetChordMarkStyle
}

function normalizeSheetMeasureSizing(
  v: unknown,
  legacyLayout?: unknown,
): TagRollSheetMeasureSizing {
  if (v === 'equal' || v === 'dynamic') return v
  // Legacy layout field encoded sizing.
  if (legacyLayout === 'compressed' || legacyLayout === 'page') return 'dynamic'
  if (legacyLayout === 'equal') return 'equal'
  return TAG_ROLL_DEFAULT_VIEW.sheetMeasureSizing
}

export function normalizeSheetStaveGap(v: unknown): TagRollSheetStaveGap {
  if (v === 'tight' || v === 'normal' || v === 'wide') return v
  return 'normal'
}

/** Keep only known part ids with non-zero lyric line nudges. */
export function normalizeSheetLyricOffsets(
  raw: unknown,
  parts: readonly TagRollPart[],
): Record<string, number> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const ids = new Set(parts.map((p) => p.id))
  const out: Record<string, number> = {}
  for (const [partId, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!ids.has(partId)) continue
    const n = clampSheetFormat(
      val,
      SHEET_LYRIC_LINE_OFFSET_MIN,
      SHEET_LYRIC_LINE_OFFSET_MAX,
      0,
    )
    if (n !== 0) out[partId] = n
  }
  return out
}

/** Keep only known part ids explicitly set to hidden (`false`). */
export function normalizeSheetLyricPartVisible(
  raw: unknown,
  parts: readonly TagRollPart[],
): Record<string, boolean> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const ids = new Set(parts.map((p) => p.id))
  const out: Record<string, boolean> = {}
  for (const [partId, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!ids.has(partId)) continue
    if (val === false) out[partId] = false
  }
  return out
}

export function normalizeRoleDisplay(v: unknown): TagRollRoleDisplay {
  if (v === 'off' || v === 'melody' || v === 'roles' || v === 'both') return v
  return TAG_ROLL_DEFAULT_VIEW.roleDisplay
}

export function normalizeTagRollView(raw: unknown, parts: TagRollPart[]): TagRollViewPrefs {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const activeRaw = typeof o.activePartId === 'string' ? o.activePartId : null
  const activePartId =
    activeRaw && parts.some((p) => p.id === activeRaw)
      ? activeRaw
      : (parts[1]?.id ?? parts[0]?.id ?? null)
  const melodyRaw = typeof o.melodyPartId === 'string' ? o.melodyPartId : null
  const lead = parts.find((p) => p.name === 'Lead')
  const melodyPartId =
    melodyRaw && parts.some((p) => p.id === melodyRaw)
      ? melodyRaw
      : (lead?.id ?? activePartId)
  return {
    cellW: clamp(Math.round(Number(o.cellW) || TAG_ROLL_DEFAULT_VIEW.cellW), TAG_ROLL_CELL_W_MIN, TAG_ROLL_CELL_W_MAX),
    cellH: clamp(Math.round(Number(o.cellH) || TAG_ROLL_DEFAULT_VIEW.cellH), TAG_ROLL_CELL_H_MIN, TAG_ROLL_CELL_H_MAX),
    scrollX: Math.max(0, Number(o.scrollX) || 0),
    scrollY: Math.max(0, Number(o.scrollY) || 0),
    lockPiano: Boolean(o.lockPiano),
    mode: normalizeEditorMode(o.mode),
    activePartId,
    melodyPartId,
    playheadTick: Math.max(0, Math.round(Number(o.playheadTick)) || 0),
    focusActivePart: Boolean(o.focusActivePart),
    scaleHighlight: o.scaleHighlight === undefined ? true : Boolean(o.scaleHighlight),
    roleDisplay: normalizeRoleDisplay(o.roleDisplay),
    showNoteNames: o.showNoteNames === undefined ? true : Boolean(o.showNoteNames),
    showNoteLyrics: o.showNoteLyrics === undefined ? true : Boolean(o.showNoteLyrics),
    scoreSurface: normalizeScoreSurface(o.scoreSurface),
    sheetZoom: clamp(
      Math.round(Number(o.sheetZoom) || TAG_ROLL_DEFAULT_VIEW.sheetZoom),
      TAG_ROLL_SHEET_ZOOM_MIN,
      TAG_ROLL_SHEET_ZOOM_MAX,
    ),
    sheetShowLyrics: o.sheetShowLyrics === undefined ? true : Boolean(o.sheetShowLyrics),
    sheetStraightLyrics:
      o.sheetStraightLyrics === undefined ? true : Boolean(o.sheetStraightLyrics),
    sheetLayout: normalizeSheetLayout(o.sheetLayout),
    sheetMeasureSizing: normalizeSheetMeasureSizing(o.sheetMeasureSizing, o.sheetLayout),
    sheetFullJustify: o.sheetFullJustify === undefined ? true : Boolean(o.sheetFullJustify),
    sheetNoteColors:
      o.sheetNoteColors === undefined
        ? TAG_ROLL_DEFAULT_VIEW.sheetNoteColors
        : Boolean(o.sheetNoteColors),
    sheetShowCrossoverMarks:
      o.sheetShowCrossoverMarks === undefined
        ? true
        : Boolean(o.sheetShowCrossoverMarks),
    sheetStaveGap: normalizeSheetStaveGap(o.sheetStaveGap),
    sheetMeasureScale: clampSheetMeasureScale(
      o.sheetMeasureScale,
      TAG_ROLL_DEFAULT_VIEW.sheetMeasureScale,
    ),
    sheetNoteSpacing: clampSheetNoteSpacing(
      o.sheetNoteSpacing,
      TAG_ROLL_DEFAULT_VIEW.sheetNoteSpacing,
    ),
    sheetBeatStretch: clampSheetFormat(
      o.sheetBeatStretch,
      SHEET_BEAT_STRETCH_MIN,
      SHEET_BEAT_STRETCH_MAX,
      TAG_ROLL_DEFAULT_VIEW.sheetBeatStretch,
    ),
    sheetStaveGapFine: clampSheetFormat(
      o.sheetStaveGapFine,
      SHEET_STAVE_GAP_FINE_MIN,
      SHEET_STAVE_GAP_FINE_MAX,
      TAG_ROLL_DEFAULT_VIEW.sheetStaveGapFine,
    ),
    sheetSystemGap: clampSheetFormat(
      o.sheetSystemGap,
      SHEET_SYSTEM_GAP_MIN,
      SHEET_SYSTEM_GAP_MAX,
      TAG_ROLL_DEFAULT_VIEW.sheetSystemGap,
    ),
    sheetTopMargin: clampSheetFormat(
      o.sheetTopMargin,
      SHEET_TOP_MARGIN_MIN,
      SHEET_TOP_MARGIN_MAX,
      TAG_ROLL_DEFAULT_VIEW.sheetTopMargin,
    ),
    sheetLyricSize: Math.round(
      clampSheetFormat(
        o.sheetLyricSize,
        SHEET_LYRIC_SIZE_MIN,
        SHEET_LYRIC_SIZE_MAX,
        TAG_ROLL_DEFAULT_VIEW.sheetLyricSize,
      ),
    ),
    sheetLyricWeight: normalizeSheetLyricWeight(o.sheetLyricWeight),
    sheetLyricDodgeGap: clampSheetFormat(
      o.sheetLyricDodgeGap,
      SHEET_LYRIC_DODGE_GAP_MIN,
      SHEET_LYRIC_DODGE_GAP_MAX,
      TAG_ROLL_DEFAULT_VIEW.sheetLyricDodgeGap,
    ),
    sheetLyricBackshift: clampSheetFormat(
      o.sheetLyricBackshift,
      SHEET_LYRIC_BACKSHIFT_MIN,
      SHEET_LYRIC_BACKSHIFT_MAX,
      TAG_ROLL_DEFAULT_VIEW.sheetLyricBackshift,
    ),
    sheetLyricOffsets: normalizeSheetLyricOffsets(o.sheetLyricOffsets, parts),
    sheetLyricPartVisible: normalizeSheetLyricPartVisible(
      o.sheetLyricPartVisible,
      parts,
    ),
    sheetPlaybackHighlight:
      o.sheetPlaybackHighlight === undefined
        ? TAG_ROLL_DEFAULT_VIEW.sheetPlaybackHighlight
        : Boolean(o.sheetPlaybackHighlight),
    sheetShowSketchChords:
      o.sheetShowSketchChords === undefined
        ? TAG_ROLL_DEFAULT_VIEW.sheetShowSketchChords
        : Boolean(o.sheetShowSketchChords),
    sheetShowDetectedChords:
      o.sheetShowDetectedChords === undefined
        ? TAG_ROLL_DEFAULT_VIEW.sheetShowDetectedChords
        : Boolean(o.sheetShowDetectedChords),
    sheetChordLabelMode:
      o.sheetChordLabelMode === 'name' ||
      o.sheetChordLabelMode === 'roman' ||
      o.sheetChordLabelMode === 'both'
        ? o.sheetChordLabelMode
        : TAG_ROLL_DEFAULT_VIEW.sheetChordLabelMode,
    sheetChordMarkStyle: normalizeSheetChordMarkStyle(o.sheetChordMarkStyle),
    sheetChordGap: clampSheetFormat(
      o.sheetChordGap,
      SHEET_CHORD_GAP_MIN,
      SHEET_CHORD_GAP_MAX,
      TAG_ROLL_DEFAULT_VIEW.sheetChordGap,
    ),
    sheetChordOffsetY: clampSheetFormat(
      o.sheetChordOffsetY,
      SHEET_CHORD_OFFSET_Y_MIN,
      SHEET_CHORD_OFFSET_Y_MAX,
      TAG_ROLL_DEFAULT_VIEW.sheetChordOffsetY,
    ),
    sheetExprOffsetY: clampSheetFormat(
      o.sheetExprOffsetY,
      SHEET_EXPR_OFFSET_Y_MIN,
      SHEET_EXPR_OFFSET_Y_MAX,
      TAG_ROLL_DEFAULT_VIEW.sheetExprOffsetY,
    ),
    sheetRampBandScale: clampSheetFormat(
      o.sheetRampBandScale,
      SHEET_RAMP_BAND_SCALE_MIN,
      SHEET_RAMP_BAND_SCALE_MAX,
      TAG_ROLL_DEFAULT_VIEW.sheetRampBandScale,
    ),
    sheetChordMarkLayout: normalizeSheetChordMarkLayout(o.sheetChordMarkLayout),
    sheetLyricMarkLayout: normalizeSheetChordMarkLayout(o.sheetLyricMarkLayout),
    sheetRestLayout: normalizeSheetRestLayout(o.sheetRestLayout),
    sheetMeasureLayout: normalizeSheetMeasureLayout(o.sheetMeasureLayout),
    sheetAutoFixOverlaps: o.sheetAutoFixOverlaps === true,
    sheetShowEngravedHeader:
      o.sheetShowEngravedHeader === undefined
        ? TAG_ROLL_DEFAULT_VIEW.sheetShowEngravedHeader
        : Boolean(o.sheetShowEngravedHeader),
    sheetShowEngravedFooter:
      o.sheetShowEngravedFooter === undefined
        ? TAG_ROLL_DEFAULT_VIEW.sheetShowEngravedFooter
        : Boolean(o.sheetShowEngravedFooter),
    sheetPadding: clampSheetFormat(
      o.sheetPadding,
      SHEET_PADDING_MIN,
      SHEET_PADDING_MAX,
      TAG_ROLL_DEFAULT_VIEW.sheetPadding,
    ),
    sheetMinBarWidth: clampSheetFormat(
      o.sheetMinBarWidth,
      SHEET_MIN_BAR_MIN,
      SHEET_MIN_BAR_MAX,
      TAG_ROLL_DEFAULT_VIEW.sheetMinBarWidth,
    ),
    sheetClefGutter: clampSheetFormat(
      o.sheetClefGutter,
      SHEET_CLEF_GUTTER_MIN,
      SHEET_CLEF_GUTTER_MAX,
      TAG_ROLL_DEFAULT_VIEW.sheetClefGutter,
    ),
    sheetTimeFactor: clampSheetFormat(
      o.sheetTimeFactor,
      SHEET_TIME_FACTOR_MIN,
      SHEET_TIME_FACTOR_MAX,
      TAG_ROLL_DEFAULT_VIEW.sheetTimeFactor,
    ),
    sheetBottomMargin: clampSheetFormat(
      o.sheetBottomMargin,
      SHEET_BOTTOM_MARGIN_MIN,
      SHEET_BOTTOM_MARGIN_MAX,
      TAG_ROLL_DEFAULT_VIEW.sheetBottomMargin,
    ),
    sheetMarginLeftIn: clampSheetPageInches(
      o.sheetMarginLeftIn,
      SHEET_MARGIN_IN_MIN,
      SHEET_MARGIN_IN_MAX,
      TAG_ROLL_DEFAULT_VIEW.sheetMarginLeftIn,
    ),
    sheetMarginRightIn: clampSheetPageInches(
      o.sheetMarginRightIn,
      SHEET_MARGIN_IN_MIN,
      SHEET_MARGIN_IN_MAX,
      TAG_ROLL_DEFAULT_VIEW.sheetMarginRightIn,
    ),
    sheetMarginTopIn: clampSheetPageInches(
      o.sheetMarginTopIn,
      SHEET_MARGIN_IN_MIN,
      SHEET_MARGIN_IN_MAX,
      TAG_ROLL_DEFAULT_VIEW.sheetMarginTopIn,
    ),
    sheetMarginBottomIn: clampSheetPageInches(
      o.sheetMarginBottomIn,
      SHEET_MARGIN_IN_MIN,
      SHEET_MARGIN_IN_MAX,
      TAG_ROLL_DEFAULT_VIEW.sheetMarginBottomIn,
    ),
    // Size is one control — keep Score + Notation locked (prefer score when both differ).
    ...(() => {
      const raw =
        o.sheetScoreScale !== undefined && o.sheetScoreScale !== null
          ? o.sheetScoreScale
          : o.sheetEngravingScale
      const size = clampSheetFormat(
        raw,
        SHEET_SCORE_SCALE_MIN,
        SHEET_SCORE_SCALE_MAX,
        TAG_ROLL_DEFAULT_VIEW.sheetScoreScale,
      )
      return { sheetScoreScale: size, sheetEngravingScale: size }
    })(),
    sheetPageWidthIn: clampSheetPageInches(
      o.sheetPageWidthIn,
      SHEET_PAGE_WIDTH_IN_MIN,
      SHEET_PAGE_WIDTH_IN_MAX,
      TAG_ROLL_DEFAULT_VIEW.sheetPageWidthIn,
    ),
    sheetPageHeightIn: clampSheetPageInches(
      o.sheetPageHeightIn,
      SHEET_PAGE_HEIGHT_IN_MIN,
      SHEET_PAGE_HEIGHT_IN_MAX,
      TAG_ROLL_DEFAULT_VIEW.sheetPageHeightIn,
    ),
    sheetPageDpi: clampSheetPageDpi(o.sheetPageDpi, TAG_ROLL_DEFAULT_VIEW.sheetPageDpi),
    sheetShowPageNumbers:
      o.sheetShowPageNumbers === undefined
        ? TAG_ROLL_DEFAULT_VIEW.sheetShowPageNumbers
        : Boolean(o.sheetShowPageNumbers),
    sheetPageNumberSize: clampSheetFormat(
      o.sheetPageNumberSize,
      SHEET_PAGE_NUMBER_SIZE_MIN,
      SHEET_PAGE_NUMBER_SIZE_MAX,
      TAG_ROLL_DEFAULT_VIEW.sheetPageNumberSize,
    ),
    sheetPageNumberAlign: normalizeSheetPageNumberAlign(o.sheetPageNumberAlign),
    sheetPageViewZoom: clamp(
      Number(o.sheetPageViewZoom) || TAG_ROLL_DEFAULT_VIEW.sheetPageViewZoom,
      TAG_ROLL_SHEET_PAGE_VIEW_ZOOM_MIN,
      TAG_ROLL_SHEET_PAGE_VIEW_ZOOM_MAX,
    ),
    sheetMusicFont: normalizeSheetMusicFont(o.sheetMusicFont),
    sheetTextFont: normalizeSheetTextFont(o.sheetTextFont),
    sheetStaffLineWeight: clampSheetFormat(
      o.sheetStaffLineWeight,
      SHEET_STAFF_LINE_MIN,
      SHEET_STAFF_LINE_MAX,
      TAG_ROLL_DEFAULT_VIEW.sheetStaffLineWeight,
    ),
    sheetStemLength: clampSheetFormat(
      o.sheetStemLength,
      SHEET_STEM_LENGTH_MIN,
      SHEET_STEM_LENGTH_MAX,
      TAG_ROLL_DEFAULT_VIEW.sheetStemLength,
    ),
    sheetPartNames:
      o.sheetPartNames === undefined
        ? TAG_ROLL_DEFAULT_VIEW.sheetPartNames
        : Boolean(o.sheetPartNames),
    sheetPartNameSize: clampSheetFormat(
      o.sheetPartNameSize,
      SHEET_PART_NAME_SIZE_MIN,
      SHEET_PART_NAME_SIZE_MAX,
      TAG_ROLL_DEFAULT_VIEW.sheetPartNameSize,
    ),
    sheetPartNameGap: clampSheetFormat(
      o.sheetPartNameGap,
      SHEET_PART_NAME_GAP_MIN,
      SHEET_PART_NAME_GAP_MAX,
      TAG_ROLL_DEFAULT_VIEW.sheetPartNameGap,
    ),
    sheetPartNameOffsetY: clampSheetFormat(
      o.sheetPartNameOffsetY,
      SHEET_PART_NAME_OFFSET_Y_MIN,
      SHEET_PART_NAME_OFFSET_Y_MAX,
      TAG_ROLL_DEFAULT_VIEW.sheetPartNameOffsetY,
    ),
    sheetPartNameGutter: clampSheetFormat(
      o.sheetPartNameGutter,
      SHEET_PART_NAME_GUTTER_MIN,
      SHEET_PART_NAME_GUTTER_MAX,
      TAG_ROLL_DEFAULT_VIEW.sheetPartNameGutter,
    ),
    sheetFormatByLayout: normalizeSheetFormatByLayout(o.sheetFormatByLayout),
    sheetScrollX: Math.max(0, Number(o.sheetScrollX) || 0),
    sheetScrollY: Math.max(0, Number(o.sheetScrollY) || 0),
  }
}

function normalizeSheetFormatByLayout(
  raw: unknown,
): TagRollViewPrefs['sheetFormatByLayout'] {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const o = raw as Record<string, unknown>
  const out: TagRollViewPrefs['sheetFormatByLayout'] = {}
  for (const key of ['continuous', 'page'] as const) {
    const slot = o[key]
    if (slot && typeof slot === 'object' && !Array.isArray(slot)) {
      out[key] = { ...(slot as Record<string, unknown>) }
    }
  }
  return out
}
