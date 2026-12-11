/**
 * Shared clamps and defaults for Tag Studio sheet engraving prefs.
 */
import type {
  TagRollSheetLyricWeight,
  TagRollSheetPageNumberAlign,
  TagRollViewPrefs,
} from './types'
import { TAG_ROLL_DEFAULT_VIEW } from './types'

export function normalizeSheetLyricWeight(v: unknown): TagRollSheetLyricWeight {
  return v === 'medium' || v === 'bold' ? v : 'normal'
}

export function normalizeSheetPageNumberAlign(
  v: unknown,
): TagRollSheetPageNumberAlign {
  return v === 'left' || v === 'center' ? v : 'right'
}

/**
 * CSS / SVG numeric weight for a lyric weight pref.
 * Academico only ships Regular + Bold, so Medium and Bold both use 700;
 * Bold adds a stroke via {@link sheetLyricWeightStrokePx}.
 */
export function sheetLyricWeightCss(w: TagRollSheetLyricWeight): string {
  if (w === 'bold' || w === 'medium') return '700'
  return '400'
}

/** VexFlow Annotation fontWeight string. */
export function sheetLyricWeightAnnotation(w: TagRollSheetLyricWeight): string {
  if (w === 'bold' || w === 'medium') return 'bold'
  return 'normal'
}

/**
 * Extra SVG stroke to distinguish Bold from Medium (same Academico Bold face).
 * Medium = bold face only; Bold = bold face + hairline stroke.
 */
export function sheetLyricWeightStrokePx(
  w: TagRollSheetLyricWeight,
  fontPx: number,
): number {
  if (w !== 'bold') return 0
  return Math.max(0.45, Math.round(Math.max(9, fontPx) * 0.055 * 10) / 10)
}

/** Global measure / note-density multipliers. */
export const SHEET_MEASURE_SCALE_MIN = 0.35
export const SHEET_MEASURE_SCALE_MAX = 2.5

/** Equal-layout beat proportion (time → horizontal space). */
export const SHEET_BEAT_STRETCH_MIN = 0.65
export const SHEET_BEAT_STRETCH_MAX = 2.2

/** Fine-tune / primary control for space between grand-staff clefs. */
export const SHEET_STAVE_GAP_FINE_MIN = 0.4
export const SHEET_STAVE_GAP_FINE_MAX = 2.8

/** Vertical gap between wrapped systems (page layout). 0 = flush (chord clearance may still add room). */
export const SHEET_SYSTEM_GAP_MIN = 0
export const SHEET_SYSTEM_GAP_MAX = 3

/** Page / strip margins in inches. */
export const SHEET_MARGIN_IN_MIN = 0.1
export const SHEET_MARGIN_IN_MAX = 2.5

/** Music notation scale (staff line spacing / glyphs). */
export const SHEET_ENGRAVING_SCALE_MIN = 0.55
export const SHEET_ENGRAVING_SCALE_MAX = 1.85

/** Overall score content scale (inside margins). */
export const SHEET_SCORE_SCALE_MIN = 0.55
export const SHEET_SCORE_SCALE_MAX = 1.85

/** Room above staves for tempo / fermata overlay. */
export const SHEET_TOP_MARGIN_MIN = 0.45
export const SHEET_TOP_MARGIN_MAX = 1.75

/**
 * Lyric size in typographic points.
 * Slider uses the comfortable band; Custom… may go to the absolute bounds.
 */
export const SHEET_LYRIC_SIZE_SLIDER_MIN = 10
export const SHEET_LYRIC_SIZE_SLIDER_MAX = 28
/** Absolute validated floor/ceiling (Custom… and normalize). */
export const SHEET_LYRIC_SIZE_MIN = 4
export const SHEET_LYRIC_SIZE_MAX = 72
/** Default lyric size (pt) — readable under TTBB staves. */
export const SHEET_LYRIC_SIZE_DEFAULT = 16

export function isSheetLyricSizeOutsideSlider(pt: number): boolean {
  const n = Number(pt)
  if (!Number.isFinite(n)) return false
  return n < SHEET_LYRIC_SIZE_SLIDER_MIN || n > SHEET_LYRIC_SIZE_SLIDER_MAX
}
/** CSS px per inch at screen/print 96dpi; points are 72/inch. */
export const SHEET_CSS_PX_PER_INCH = 96
export const SHEET_PT_PER_INCH = 72

/** Convert lyric size points → paint/geometry pixels (96dpi). */
export function sheetLyricSizePtToPx(pt: number): number {
  const n = Number(pt)
  const safe = Number.isFinite(n) ? n : SHEET_LYRIC_SIZE_DEFAULT
  return Math.round(safe * (SHEET_CSS_PX_PER_INCH / SHEET_PT_PER_INCH) * 10) / 10
}

/** Per-part lyric line nudge (VexFlow textLine units). */
export const SHEET_LYRIC_LINE_OFFSET_MIN = -3
export const SHEET_LYRIC_LINE_OFFSET_MAX = 8

/**
 * Straight-lane collision dodge: vertical step as a multiple of lyric em
 * (font px). 1 = ~one line of type between stacked syllables.
 */
export const SHEET_LYRIC_DODGE_GAP_MIN = 0.4
export const SHEET_LYRIC_DODGE_GAP_MAX = 2.2
export const SHEET_LYRIC_DODGE_GAP_DEFAULT = 1

/**
 * Max left slide (em) applied to an earlier syllable so both stay on the base
 * lane before stacking. Mild barline overlap after a nudge is fine.
 */
export const SHEET_LYRIC_BACKSHIFT_MIN = 0
export const SHEET_LYRIC_BACKSHIFT_MAX = 2.5
export const SHEET_LYRIC_BACKSHIFT_DEFAULT = 1

/** Part-name label size in typographic points (96dpi → CSS px). */
export const SHEET_PART_NAME_SIZE_MIN = 8
export const SHEET_PART_NAME_SIZE_MAX = 22
export const SHEET_PART_NAME_SIZE_DEFAULT = 11

/** Page-frame number size in typographic points (96dpi → CSS px). */
export const SHEET_PAGE_NUMBER_SIZE_MIN = 8
export const SHEET_PAGE_NUMBER_SIZE_MAX = 28
export const SHEET_PAGE_NUMBER_SIZE_DEFAULT = 14

/** Stack gap between two names on one staff (× part-name em). */
export const SHEET_PART_NAME_GAP_MIN = 0.9
export const SHEET_PART_NAME_GAP_MAX = 2.2
export const SHEET_PART_NAME_GAP_DEFAULT = 1.25

/** Vertical nudge for the whole part-name stack (px; up is negative). */
export const SHEET_PART_NAME_OFFSET_Y_MIN = -24
export const SHEET_PART_NAME_OFFSET_Y_MAX = 24
export const SHEET_PART_NAME_OFFSET_Y_DEFAULT = 0

/** Multiplier on the auto-measured left gutter for part names. */
export const SHEET_PART_NAME_GUTTER_MIN = 0.6
export const SHEET_PART_NAME_GUTTER_MAX = 2
export const SHEET_PART_NAME_GUTTER_DEFAULT = 1

/** Same 96dpi pt→px mapping as lyric size. */
export function sheetPageNumberSizePtToPx(pt: number): number {
  const n = Number(pt)
  const safe = Number.isFinite(n) ? n : SHEET_PAGE_NUMBER_SIZE_DEFAULT
  return Math.round(safe * (SHEET_CSS_PX_PER_INCH / SHEET_PT_PER_INCH) * 10) / 10
}

/** Same 96dpi pt→px mapping as lyric size. */
export function sheetPartNameSizePtToPx(pt: number): number {
  return sheetLyricSizePtToPx(pt)
}

/** Horizontal page margins (left + right pad). */
export const SHEET_PADDING_MIN = 0.35
export const SHEET_PADDING_MAX = 2

/** Minimum measure body width floor. */
export const SHEET_MIN_BAR_MIN = 0.45
export const SHEET_MIN_BAR_MAX = 1.85

/** Clef / key / time gutter on system starts. */
export const SHEET_CLEF_GUTTER_MIN = 0.55
export const SHEET_CLEF_GUTTER_MAX = 1.65

/** Equal layout: time → width curve (× SHEET_MEASURE_WIDTH_FACTOR). */
export const SHEET_TIME_FACTOR_MIN = 0.55
export const SHEET_TIME_FACTOR_MAX = 2.25

/** Space below the bottom staff in each system. */
export const SHEET_BOTTOM_MARGIN_MIN = 0.45
export const SHEET_BOTTOM_MARGIN_MAX = 1.85

/** Staff line thickness (× default 1px). */
export const SHEET_STAFF_LINE_MIN = 0.55
export const SHEET_STAFF_LINE_MAX = 2.6

/** Note stem length multiplier (1 = VexFlow default). */
export const SHEET_STEM_LENGTH_MIN = 0.55
export const SHEET_STEM_LENGTH_MAX = 1.85

export function clampSheetFormat(
  n: unknown,
  min: number,
  max: number,
  fallback: number,
): number {
  const v = typeof n === 'number' ? n : Number(n)
  if (!Number.isFinite(v)) return fallback
  return Math.round(Math.max(min, Math.min(max, v)) * 100) / 100
}

export function clampSheetMeasureScale(n: unknown, fallback = 1): number {
  return clampSheetFormat(n, SHEET_MEASURE_SCALE_MIN, SHEET_MEASURE_SCALE_MAX, fallback)
}

export function clampSheetNoteSpacing(n: unknown, fallback = 1): number {
  return clampSheetFormat(n, SHEET_MEASURE_SCALE_MIN, SHEET_MEASURE_SCALE_MAX, fallback)
}

export type SheetFormatSnapshot = Pick<
  TagRollViewPrefs,
  | 'sheetNoteColors'
  | 'sheetShowCrossoverMarks'
  | 'sheetStaveGap'
  | 'sheetMeasureScale'
  | 'sheetNoteSpacing'
  | 'sheetBeatStretch'
  | 'sheetStaveGapFine'
  | 'sheetSystemGap'
  | 'sheetTopMargin'
  | 'sheetLyricSize'
  | 'sheetLyricWeight'
  | 'sheetLyricDodgeGap'
  | 'sheetLyricBackshift'
  | 'sheetStraightLyrics'
  | 'sheetLyricOffsets'
  | 'sheetLyricPartVisible'
  | 'sheetPlaybackHighlight'
  | 'sheetShowSketchChords'
  | 'sheetShowDetectedChords'
  | 'sheetChordLabelMode'
  | 'sheetChordMarkStyle'
  | 'sheetChordGap'
  | 'sheetChordOffsetY'
  | 'sheetExprOffsetY'
  | 'sheetRampBandScale'
  | 'sheetShowEngravedHeader'
  | 'sheetShowEngravedFooter'
  | 'sheetPadding'
  | 'sheetMinBarWidth'
  | 'sheetClefGutter'
  | 'sheetTimeFactor'
  | 'sheetBottomMargin'
  | 'sheetMusicFont'
  | 'sheetTextFont'
  | 'sheetStaffLineWeight'
  | 'sheetStemLength'
  | 'sheetPartNames'
  | 'sheetPartNameSize'
  | 'sheetPartNameGap'
  | 'sheetPartNameOffsetY'
  | 'sheetPartNameGutter'
  | 'sheetMeasureSizing'
  | 'sheetFullJustify'
  | 'sheetPageWidthIn'
  | 'sheetPageHeightIn'
  | 'sheetPageDpi'
  | 'sheetShowPageNumbers'
  | 'sheetPageNumberSize'
  | 'sheetPageNumberAlign'
  | 'sheetMarginLeftIn'
  | 'sheetMarginRightIn'
  | 'sheetMarginTopIn'
  | 'sheetMarginBottomIn'
  | 'sheetEngravingScale'
  | 'sheetScoreScale'
>

export function defaultSheetFormat(): SheetFormatSnapshot {
  const v = TAG_ROLL_DEFAULT_VIEW
  return {
    sheetNoteColors: v.sheetNoteColors,
    sheetShowCrossoverMarks: v.sheetShowCrossoverMarks !== false,
    sheetStaveGap: v.sheetStaveGap,
    sheetMeasureScale: v.sheetMeasureScale,
    sheetNoteSpacing: v.sheetNoteSpacing,
    sheetBeatStretch: v.sheetBeatStretch,
    sheetStaveGapFine: v.sheetStaveGapFine,
    sheetSystemGap: v.sheetSystemGap,
    sheetTopMargin: v.sheetTopMargin,
    sheetLyricSize: v.sheetLyricSize,
    sheetLyricWeight: v.sheetLyricWeight,
    sheetLyricDodgeGap: v.sheetLyricDodgeGap,
    sheetLyricBackshift: v.sheetLyricBackshift,
    sheetStraightLyrics: v.sheetStraightLyrics !== false,
    sheetLyricOffsets: { ...v.sheetLyricOffsets },
    sheetLyricPartVisible: { ...v.sheetLyricPartVisible },
    sheetPlaybackHighlight: v.sheetPlaybackHighlight,
    sheetShowSketchChords: v.sheetShowSketchChords,
    sheetShowDetectedChords: v.sheetShowDetectedChords,
    sheetChordLabelMode: v.sheetChordLabelMode,
    sheetChordMarkStyle: v.sheetChordMarkStyle,
    sheetChordGap: v.sheetChordGap,
    sheetChordOffsetY: v.sheetChordOffsetY,
    sheetExprOffsetY: v.sheetExprOffsetY,
    sheetRampBandScale: v.sheetRampBandScale,
    sheetShowEngravedHeader: v.sheetShowEngravedHeader,
    sheetShowEngravedFooter: v.sheetShowEngravedFooter,
    sheetPadding: v.sheetPadding,
    sheetMinBarWidth: v.sheetMinBarWidth,
    sheetClefGutter: v.sheetClefGutter,
    sheetTimeFactor: v.sheetTimeFactor,
    sheetBottomMargin: v.sheetBottomMargin,
    sheetMusicFont: v.sheetMusicFont,
    sheetTextFont: v.sheetTextFont,
    sheetStaffLineWeight: v.sheetStaffLineWeight,
    sheetStemLength: v.sheetStemLength,
    sheetPartNames: v.sheetPartNames,
    sheetPartNameSize: v.sheetPartNameSize,
    sheetPartNameGap: v.sheetPartNameGap,
    sheetPartNameOffsetY: v.sheetPartNameOffsetY,
    sheetPartNameGutter: v.sheetPartNameGutter,
    sheetMeasureSizing: v.sheetMeasureSizing,
    sheetFullJustify: v.sheetFullJustify !== false,
    sheetPageWidthIn: v.sheetPageWidthIn,
    sheetPageHeightIn: v.sheetPageHeightIn,
    sheetPageDpi: v.sheetPageDpi,
    sheetShowPageNumbers: v.sheetShowPageNumbers !== false,
    sheetPageNumberSize: v.sheetPageNumberSize,
    sheetPageNumberAlign: normalizeSheetPageNumberAlign(v.sheetPageNumberAlign),
    sheetMarginLeftIn: v.sheetMarginLeftIn,
    sheetMarginRightIn: v.sheetMarginRightIn,
    sheetMarginBottomIn: v.sheetMarginBottomIn,
    sheetMarginTopIn: v.sheetMarginTopIn,
    sheetEngravingScale: v.sheetEngravingScale,
    sheetScoreScale: v.sheetScoreScale,
  }
}

/** Min reserved band for engraved title / credits on page 1. */
export const SHEET_TITLE_BAND_MIN_PX = 92

/** Title / subtitle / credits band height (0 when header off or empty). */
export function estimateSheetTitleBandPx(
  project: {
    title?: string
    subtitle?: string
    composer?: string
    arranger?: string
  },
  show: boolean,
  sizeScale = 1,
): number {
  if (!show) return 0
  const hasTitle = !!project.title?.trim()
  const hasSub = !!project.subtitle?.trim()
  const hasCredits = !!(project.composer?.trim() || project.arranger?.trim())
  if (!hasTitle && !hasSub && !hasCredits) return 0
  const s = Math.max(0.4, sizeScale)
  let h = 28
  if (hasTitle) h += 28
  if (hasSub) h += 20
  if (hasCredits) h += 22
  return Math.round(Math.max(SHEET_TITLE_BAND_MIN_PX, h) * s)
}

/** Page-edge margins in CSS px (excludes part-name gutter). */
export function sheetPageEdgeMarginsPx(
  view: Pick<
    TagRollViewPrefs,
    | 'sheetPageDpi'
    | 'sheetMarginLeftIn'
    | 'sheetMarginRightIn'
    | 'sheetMarginTopIn'
    | 'sheetMarginBottomIn'
  >,
): { left: number; right: number; top: number; bottom: number } {
  const dpi = view.sheetPageDpi ?? 96
  const inch = (v: number | undefined, d: number) => Math.round((v ?? d) * dpi)
  return {
    left: inch(view.sheetMarginLeftIn, 0.3),
    right: inch(view.sheetMarginRightIn, 0.3),
    top: inch(view.sheetMarginTopIn, 0.3),
    bottom: inch(view.sheetMarginBottomIn, 0.3),
  }
}
