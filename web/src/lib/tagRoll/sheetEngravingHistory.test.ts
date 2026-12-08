import { describe, expect, it } from 'vitest'
import {
  applyDocumentSnapshot,
  captureDocumentSnapshot,
} from './history'
import { createEmptyTagRollProject } from './normalize'
import {
  applySheetEngravingToView,
  captureSheetEngraving,
} from './sheetEngravingHistory'

describe('sheet engraving history', () => {
  it('captures measure and chord mark layouts', () => {
    const p = createEmptyTagRollProject()
    p.view.sheetChordOffsetY = -12
    p.view.sheetMeasureLayout = { 2: { chordOffsetY: -8 } }
    p.view.sheetChordMarkLayout = { 'span:1': { dx: 4, dy: -2 } }
    p.view.sheetScrollX = 400
    const eng = captureSheetEngraving(p.view)
    expect(eng.sheetChordOffsetY).toBe(-12)
    expect(eng.sheetMeasureLayout[2]?.chordOffsetY).toBe(-8)
    expect(eng.sheetChordMarkLayout['span:1']).toEqual({ dx: 4, dy: -2 })

    const other = createEmptyTagRollProject()
    other.view.sheetScrollX = 0
    other.view.sheetChordOffsetY = 0
    const nextView = applySheetEngravingToView(other.view, eng)
    expect(nextView.sheetChordOffsetY).toBe(-12)
    expect(nextView.sheetScrollX).toBe(0)
  })

  it('round-trips engraving through document snapshot without moving scroll', () => {
    const p = createEmptyTagRollProject({ title: 'Fmt' })
    p.view.sheetScrollX = 120
    p.view.sheetExprOffsetY = -6
    p.view.sheetMeasureLayout = { 0: { exprOffsetY: -4 } }
    const snap = captureDocumentSnapshot(p)
    expect(snap.sheetEngraving?.sheetExprOffsetY).toBe(-6)

    const target = createEmptyTagRollProject({ title: 'Other' })
    target.view.sheetScrollX = 5
    target.view.sheetExprOffsetY = 0
    const restored = applyDocumentSnapshot(target, snap)
    expect(restored.title).toBe('Fmt')
    expect(restored.view.sheetExprOffsetY).toBe(-6)
    expect(restored.view.sheetMeasureLayout[0]?.exprOffsetY).toBe(-4)
    expect(restored.view.sheetScrollX).toBe(5)
  })

  it('legacy snapshots without sheetEngraving leave view engraving alone', () => {
    const p = createEmptyTagRollProject()
    p.view.sheetChordOffsetY = -9
    const snap = captureDocumentSnapshot(p)
    delete snap.sheetEngraving
    const other = createEmptyTagRollProject()
    other.view.sheetChordOffsetY = -9
    other.view.sheetScrollX = 3
    const restored = applyDocumentSnapshot(other, snap)
    expect(restored.view.sheetChordOffsetY).toBe(-9)
    expect(restored.view.sheetScrollX).toBe(3)
  })
})
