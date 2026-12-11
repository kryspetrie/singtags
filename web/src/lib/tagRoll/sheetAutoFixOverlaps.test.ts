import { describe, expect, it } from 'vitest'
import {
  proposeSheetMeasureOverlapFixes,
  sheetMeasureFixPatchesChanged,
} from './sheetAutoSpace'

describe('proposeSheetMeasureOverlapFixes', () => {
  it('lifts chords when chord and expr overlap (expr stays below chords)', () => {
    const patches = proposeSheetMeasureOverlapFixes([
      {
        id: 'chord:1',
        left: 10,
        top: 40,
        width: 40,
        height: 18,
        kind: 'chord',
        measureIndex: 2,
      },
      {
        id: 'expr:1',
        left: 12,
        top: 45,
        width: 50,
        height: 20,
        kind: 'expr',
        measureIndex: 2,
      },
    ])
    expect(patches[2]?.chordOffsetY).toBeLessThan(0)
    expect(patches[2]?.exprOffsetY).toBeUndefined()
  })

  it('does not lift expr when it overlaps lyrics (lyrics dodge above fermatas)', () => {
    const patches = proposeSheetMeasureOverlapFixes([
      {
        id: 'expr:1',
        left: 10,
        top: 80,
        width: 40,
        height: 20,
        kind: 'expr',
        measureIndex: 1,
      },
      {
        id: 'lyric:1',
        left: 12,
        top: 85,
        width: 30,
        height: 14,
        kind: 'lyric',
        measureIndex: 1,
      },
    ])
    expect(patches[1]?.exprOffsetY).toBeUndefined()
  })

  it('lifts chords when they collide with the staff band', () => {
    const patches = proposeSheetMeasureOverlapFixes([
      {
        id: 'chord:1',
        left: 0,
        top: 90,
        width: 30,
        height: 18,
        kind: 'chord',
        measureIndex: 0,
      },
      {
        id: 'staff:0',
        left: 0,
        top: 100,
        width: 200,
        height: 40,
        kind: 'staff',
        measureIndex: 0,
      },
    ])
    expect(patches[0]?.chordOffsetY).toBeLessThan(0)
  })

  it('reports no change when patches match existing', () => {
    const next = { 1: { exprOffsetY: -8 } }
    expect(sheetMeasureFixPatchesChanged({ 1: { exprOffsetY: -8 } }, next)).toBe(
      false,
    )
    expect(sheetMeasureFixPatchesChanged({}, next)).toBe(true)
  })
})
