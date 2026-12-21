/** Engraving / page / spacing setters for sheet format store. */

import type {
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
  SHEET_CHORD_GAP_MAX,
  SHEET_CHORD_GAP_MIN,
  SHEET_CHORD_OFFSET_Y_MAX,
  SHEET_CHORD_OFFSET_Y_MIN,
  SHEET_EXPR_OFFSET_Y_MAX,
  SHEET_EXPR_OFFSET_Y_MIN,
  SHEET_RAMP_BAND_SCALE_MAX,
  SHEET_RAMP_BAND_SCALE_MIN,
} from '../../lib/tagRoll/sheetMarkLayout'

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

import type { StoreDeps } from './deps'

export type SheetFormatEngravingCtx = {
  current: StoreDeps['current']
  patchEngraving: (patch: Partial<TagRollViewPrefs>) => void
  patchViewRaw: (patch: Partial<TagRollViewPrefs>) => void
}

export function createSheetFormatEngravingActions(ctx: SheetFormatEngravingCtx) {
  const { current, patchEngraving, patchViewRaw } = ctx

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

  return {
    setSheetZoom,
    setSheetPageViewZoom,
    nudgeSheetPageViewZoom,
    setSheetShowLyrics,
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
}
