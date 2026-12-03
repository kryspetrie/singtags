import { describe, expect, it } from 'vitest'
import {
  hzGuideMarks,
  layoutGuideAxisLabels,
  layoutNonOverlappingLabels,
  scaleGuideLinesInBand,
  scalePitchClasses,
} from './scaleGuideLines'

describe('scalePitchClasses', () => {
  it('lists C major degrees', () => {
    expect(scalePitchClasses(0, 'major')).toEqual([0, 2, 4, 5, 7, 9, 11])
  })

  it('lists all pitch classes for octaves mode (root + in-between ticks)', () => {
    expect(scalePitchClasses(9, 'octaves')).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
  })

  it('is empty when guides are off or Hz', () => {
    expect(scalePitchClasses(0, 'off')).toEqual([])
    expect(scalePitchClasses(0, 'hz')).toEqual([])
  })
})

describe('hzGuideMarks', () => {
  it('filters marks to the active band', () => {
    expect(hzGuideMarks({ fMinHz: 150, fMaxHz: 900, scale: 'log' })).toEqual([
      200, 400, 800,
    ])
  })
})

describe('scaleGuideLinesInBand', () => {
  it('includes A4 for A major around singing range', () => {
    const lines = scaleGuideLinesInBand({
      fMinHz: 200,
      fMaxHz: 800,
      a4Hz: 440,
      keyPc: 9,
      scaleMode: 'major',
    })
    expect(lines.some((l) => Math.abs(l.hz - 440) < 0.5 && l.tonic)).toBe(true)
  })

  it('draws A octave lines plus chromatic in-between ticks', () => {
    const lines = scaleGuideLinesInBand({
      fMinHz: 100,
      fMaxHz: 900,
      a4Hz: 440,
      keyPc: 9,
      scaleMode: 'octaves',
    })
    expect(lines.length).toBeGreaterThan(12)
    expect(lines.some((l) => Math.abs(l.hz - 440) < 0.5 && l.tonic)).toBe(true)
    expect(lines.some((l) => l.pc !== 9 && !l.tonic)).toBe(true)
    expect(lines.filter((l) => l.tonic).every((l) => l.label != null)).toBe(true)
    expect(lines.filter((l) => !l.tonic).every((l) => l.label == null)).toBe(true)
  })
})

describe('layoutNonOverlappingLabels', () => {
  it('dedupes same text and spaces neighbors', () => {
    const out = layoutNonOverlappingLabels(
      [
        { x: 100, text: 'A4', salience: 0.5 },
        { x: 102, text: 'A4', salience: 0.9 },
        { x: 110, text: 'B4', salience: 0.8 },
      ],
      { minGapPx: 24, width: 400 },
    )
    expect(out).toHaveLength(2)
    expect(out[0]!.text).toBe('A4')
    expect(out[1]!.drawX - out[0]!.drawX).toBeGreaterThanOrEqual(24)
  })
})

describe('layoutGuideAxisLabels', () => {
  it('prefers tonics and packs short labels into gaps', () => {
    const lines = scaleGuideLinesInBand({
      fMinHz: 100,
      fMaxHz: 900,
      a4Hz: 440,
      keyPc: 0,
      scaleMode: 'chromatic',
    })
    const placed = layoutGuideAxisLabels(lines, {
      xForHz: (hz) => 100 * Math.log2(hz / 100),
      width: 320,
      minGapPx: 16,
    })
    expect(placed.length).toBeGreaterThan(4)
    expect(placed.some((p) => p.tonic)).toBe(true)
  })
})
