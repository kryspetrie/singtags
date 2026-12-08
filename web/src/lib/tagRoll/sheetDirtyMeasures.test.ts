import { describe, expect, it } from 'vitest'
import {
  measureIndicesForTickRange,
  mergeMeasureIndexSets,
  sheetAutoFixScope,
  sheetTroubleIsWidespread,
} from './sheetDirtyMeasures'

const ts = { numerator: 4, denominator: 4 }

describe('measureIndicesForTickRange', () => {
  it('covers a note span and neighbor pad', () => {
    // 4/4 @ 960ppq → 3840 ticks/measure
    expect(measureIndicesForTickRange(100, 200, ts, 960, { neighborPad: 1 })).toEqual([
      0, 1,
    ])
    expect(
      measureIndicesForTickRange(3840, 4000, ts, 960, {
        neighborPad: 1,
        measureCount: 4,
      }),
    ).toEqual([0, 1, 2])
  })
})

describe('sheetAutoFixScope', () => {
  it('unions dirty and trouble when dirty is set', () => {
    expect(
      sheetAutoFixScope({ dirty: [1, 3], trouble: [3, 5], onlyMeasures: undefined }),
    ).toEqual([1, 3, 5])
  })

  it('falls back to trouble when nothing is dirty', () => {
    expect(sheetAutoFixScope({ dirty: [], trouble: [2, 4] })).toEqual([2, 4])
  })

  it('honors explicit onlyMeasures', () => {
    expect(
      sheetAutoFixScope({ dirty: [1], trouble: [2], onlyMeasures: [9] }),
    ).toEqual([9])
  })
})

describe('sheetTroubleIsWidespread', () => {
  it('requires max(3, 25% of measures)', () => {
    expect(sheetTroubleIsWidespread(2, 20)).toBe(false)
    expect(sheetTroubleIsWidespread(4, 20)).toBe(false) // need 5
    expect(sheetTroubleIsWidespread(5, 20)).toBe(true)
    expect(sheetTroubleIsWidespread(2, 4)).toBe(false) // need 3
    expect(sheetTroubleIsWidespread(3, 4)).toBe(true)
    expect(sheetTroubleIsWidespread(3, 8)).toBe(true)
  })
})

describe('mergeMeasureIndexSets', () => {
  it('dedupes and sorts', () => {
    expect(mergeMeasureIndexSets([3, 1], new Set([1, 2]), undefined)).toEqual([
      1, 2, 3,
    ])
  })
})
