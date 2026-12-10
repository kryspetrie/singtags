import { describe, expect, it } from 'vitest'
import {
  alignSheetMeasureLayoutField,
  captureSheetMeasureLayoutBlock,
  cloneSheetMeasureLayoutPatch,
  groupSheetMeasureLayoutSections,
  isContiguousMeasureIndices,
  matchSheetMeasureLayoutToFirst,
  measureIndexRange,
  moveSheetMeasureLayoutBlock,
  normalizeSheetMarkLayoutOffset,
  pasteSheetMeasureLayoutBlock,
  SHEET_MARK_LAYOUT_DX_MAX,
  SHEET_MARK_LAYOUT_DY_MAX,
  sheetHasLayoutOverrides,
  sheetMeasureLayoutHasTweaks,
  sheetMeasureLayoutOverrideIndices,
  stretchSheetMeasureLayoutMap,
} from './sheetMarkLayout'

describe('sheet mark layout offsets', () => {
  it('allows wide horizontal travel for page-edge chord nudges', () => {
    expect(normalizeSheetMarkLayoutOffset({ dx: -200 })).toEqual({ dx: -200 })
    expect(normalizeSheetMarkLayoutOffset({ dx: 200 })).toEqual({ dx: 200 })
    expect(normalizeSheetMarkLayoutOffset({ dx: SHEET_MARK_LAYOUT_DX_MAX + 40 })).toEqual({
      dx: SHEET_MARK_LAYOUT_DX_MAX,
    })
    expect(normalizeSheetMarkLayoutOffset({ dy: SHEET_MARK_LAYOUT_DY_MAX + 40 })).toEqual({
      dy: SHEET_MARK_LAYOUT_DY_MAX,
    })
    // Old ±80 clamp used to stop here — still legal after the widen.
    expect(normalizeSheetMarkLayoutOffset({ dx: -120, dy: 90 })).toEqual({
      dx: -120,
      dy: 90,
    })
  })
})

describe('sheet measure layout helpers', () => {
  it('detects patches including explicit zeros', () => {
    expect(sheetMeasureLayoutHasTweaks({ chordOffsetY: 0, exprOffsetY: 0 })).toBe(true)
    expect(sheetMeasureLayoutHasTweaks({})).toBe(false)
    expect(sheetMeasureLayoutHasTweaks(null)).toBe(false)
  })

  it('lists override indices', () => {
    expect(
      sheetMeasureLayoutOverrideIndices({
        2: { chordOffsetY: -4 },
        0: { exprOffsetY: 2 },
      }),
    ).toEqual([0, 2])
  })

  it('detects project layout overrides', () => {
    expect(
      sheetHasLayoutOverrides({
        view: {},
        tempoMarkers: [],
        expressions: [],
      }),
    ).toBe(false)
    expect(
      sheetHasLayoutOverrides({
        view: { sheetChordOffsetY: -4 },
        tempoMarkers: [],
        expressions: [],
      }),
    ).toBe(true)
    expect(
      sheetHasLayoutOverrides({
        view: { sheetMeasureLayout: { 1: { chordOffsetY: -2 } } },
        tempoMarkers: [],
        expressions: [],
      }),
    ).toBe(true)
    expect(
      sheetHasLayoutOverrides({
        view: {},
        tempoMarkers: [{ layout: { dx: 0, dy: -3 } }],
        expressions: [],
      }),
    ).toBe(true)
    expect(
      sheetHasLayoutOverrides({
        view: { sheetLyricMarkLayout: { n1: { dx: 2 } } },
        tempoMarkers: [],
        expressions: [],
      }),
    ).toBe(true)
    expect(
      sheetHasLayoutOverrides({
        view: { sheetRestLayout: { 'rest:lead:0:480': { degree: 36 } } },
        tempoMarkers: [],
        expressions: [],
      }),
    ).toBe(true)
  })

  it('groups contiguous same-patch measures into sections', () => {
    const sections = groupSheetMeasureLayoutSections({
      0: { exprOffsetY: -22 },
      1: { exprOffsetY: -22 },
      2: { exprOffsetY: -22 },
      4: { chordOffsetY: -4 },
      5: { chordOffsetY: -8 },
    })
    expect(sections).toEqual([
      {
        id: 's0-2',
        start: 0,
        end: 2,
        patch: { exprOffsetY: -22 },
      },
      {
        id: 's4-4',
        start: 4,
        end: 4,
        patch: { chordOffsetY: -4 },
      },
      {
        id: 's5-5',
        start: 5,
        end: 5,
        patch: { chordOffsetY: -8 },
      },
    ])
  })

  it('builds inclusive ranges', () => {
    expect(measureIndexRange(5, 3)).toEqual([3, 4, 5])
  })

  it('clones patches for clipboard', () => {
    expect(cloneSheetMeasureLayoutPatch({ chordOffsetY: -6 })).toEqual({
      chordOffsetY: -6,
    })
    expect(cloneSheetMeasureLayoutPatch({})).toBeNull()
  })

  it('detects contiguous selections', () => {
    expect(isContiguousMeasureIndices([2, 3, 4])).toBe(true)
    expect(isContiguousMeasureIndices([2, 4])).toBe(false)
  })

  it('stretches a seed across a new range and clears vacated bars', () => {
    const next = stretchSheetMeasureLayoutMap(
      {
        1: { chordOffsetY: -8 },
        2: { chordOffsetY: -8 },
        5: { exprOffsetY: 2 },
      },
      { chordOffsetY: -8 },
      1,
      2,
      1,
      4,
      8,
    )
    expect(next[1]).toEqual({ chordOffsetY: -8 })
    expect(next[3]).toEqual({ chordOffsetY: -8 })
    expect(next[4]).toEqual({ chordOffsetY: -8 })
    expect(next[5]).toEqual({ exprOffsetY: 2 })
    const shrunk = stretchSheetMeasureLayoutMap(next, { chordOffsetY: -8 }, 1, 4, 2, 3, 8)
    expect(shrunk[1]).toBeUndefined()
    expect(shrunk[4]).toBeUndefined()
    expect(shrunk[2]).toEqual({ chordOffsetY: -8 })
  })

  it('moves a layout block to a new origin', () => {
    const { map, destIndices } = moveSheetMeasureLayoutBlock(
      {
        1: { chordOffsetY: -4 },
        2: { exprOffsetY: -6 },
      },
      [1, 2],
      4,
      10,
    )
    expect(destIndices).toEqual([4, 5])
    expect(map[1]).toBeUndefined()
    expect(map[2]).toBeUndefined()
    expect(map[4]).toEqual({ chordOffsetY: -4 })
    expect(map[5]).toEqual({ exprOffsetY: -6 })
  })

  it('captures and pastes a relative block', () => {
    const entries = captureSheetMeasureLayoutBlock(
      { 2: { chordOffsetY: -3 }, 3: { exprOffsetY: 1 } },
      [2, 3],
    )
    expect(entries).toEqual([
      { offset: 0, patch: { chordOffsetY: -3 } },
      { offset: 1, patch: { exprOffsetY: 1 } },
    ])
    const { map, destIndices } = pasteSheetMeasureLayoutBlock({}, entries, 7, 12)
    expect(destIndices).toEqual([7, 8])
    expect(map[7]).toEqual({ chordOffsetY: -3 })
    expect(map[8]).toEqual({ exprOffsetY: 1 })
  })

  it('aligns and matches measure layout patches', () => {
    const aligned = alignSheetMeasureLayoutField(
      { 1: { chordOffsetY: -10 }, 2: { chordOffsetY: -2 }, 3: {} },
      [1, 2, 3],
      'chordOffsetY',
      'first',
    )
    expect(aligned[1]?.chordOffsetY).toBe(-10)
    expect(aligned[2]?.chordOffsetY).toBe(-10)
    expect(aligned[3]?.chordOffsetY).toBe(-10)

    const matched = matchSheetMeasureLayoutToFirst(
      { 1: { chordOffsetY: -5, exprOffsetY: 2 }, 2: { chordOffsetY: 0 } },
      [1, 2],
    )
    expect(matched[2]).toEqual({ chordOffsetY: -5, exprOffsetY: 2 })
  })
})
