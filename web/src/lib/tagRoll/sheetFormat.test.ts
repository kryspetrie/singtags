import { describe, expect, it } from 'vitest'
import {
  clampSheetMeasureScale,
  defaultSheetFormat,
  isSheetLyricSizeOutsideSlider,
  sheetLyricSizePtToPx,
  sheetLyricWeightAnnotation,
  sheetLyricWeightCss,
  sheetLyricWeightStrokePx,
  SHEET_LYRIC_SIZE_MAX,
  SHEET_LYRIC_SIZE_MIN,
  SHEET_LYRIC_SIZE_SLIDER_MAX,
  SHEET_LYRIC_SIZE_SLIDER_MIN,
  SHEET_MEASURE_SCALE_MAX,
  SHEET_MEASURE_SCALE_MIN,
} from './sheetFormat'

describe('sheetFormat', () => {
  it('clamps measure scale to extended range', () => {
    expect(clampSheetMeasureScale(0.1, 1)).toBe(SHEET_MEASURE_SCALE_MIN)
    expect(clampSheetMeasureScale(9, 1)).toBe(SHEET_MEASURE_SCALE_MAX)
    expect(clampSheetMeasureScale(1.55, 1)).toBe(1.55)
  })

  it('maps lyric weights so Bold is heavier than Medium', () => {
    expect(sheetLyricWeightCss('normal')).toBe('400')
    expect(sheetLyricWeightCss('medium')).toBe('700')
    expect(sheetLyricWeightCss('bold')).toBe('700')
    expect(sheetLyricWeightAnnotation('medium')).toBe('bold')
    expect(sheetLyricWeightStrokePx('normal', 12)).toBe(0)
    expect(sheetLyricWeightStrokePx('medium', 12)).toBe(0)
    expect(sheetLyricWeightStrokePx('bold', 12)).toBeGreaterThan(0)
  })

  it('converts lyric points to CSS px at 96dpi', () => {
    expect(sheetLyricSizePtToPx(12)).toBe(16)
    expect(sheetLyricSizePtToPx(15)).toBe(20)
    expect(sheetLyricSizePtToPx(16)).toBeCloseTo(21.3, 5)
  })

  it('marks lyric sizes outside the slider band as custom', () => {
    expect(isSheetLyricSizeOutsideSlider(SHEET_LYRIC_SIZE_SLIDER_MIN)).toBe(false)
    expect(isSheetLyricSizeOutsideSlider(SHEET_LYRIC_SIZE_SLIDER_MAX)).toBe(false)
    expect(isSheetLyricSizeOutsideSlider(SHEET_LYRIC_SIZE_MIN)).toBe(true)
    expect(isSheetLyricSizeOutsideSlider(SHEET_LYRIC_SIZE_MAX)).toBe(true)
  })

  it('defaultSheetFormat matches project defaults', () => {
    const d = defaultSheetFormat()
    expect(d.sheetMeasureScale).toBe(1)
    expect(d.sheetLyricSize).toBe(16)
    expect(d.sheetShowEngravedHeader).toBe(true)
    expect(d.sheetMusicFont).toBe('bravura')
    expect(d.sheetPartNames).toBe(false)
    expect(d.sheetShowSketchChords).toBe(false)
    expect(d.sheetShowDetectedChords).toBe(false)
    expect(d.sheetChordLabelMode).toBe('both')
    expect(d.sheetMarginLeftIn).toBe(0.3)
    expect(d.sheetEngravingScale).toBe(0.95)
    expect(d.sheetScoreScale).toBe(0.95)
    expect(d.sheetMeasureSizing).toBe('dynamic')
    expect(d.sheetNoteColors).toBe(false)
  })
})
