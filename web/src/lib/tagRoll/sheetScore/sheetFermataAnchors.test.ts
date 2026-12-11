import { describe, expect, it } from 'vitest'
import {
  SHEET_FERMATA_INK_EM,
  SHEET_FERMATA_MARK_HEIGHT_PX,
  SHEET_FERMATA_STEM_GAP_PX,
  sheetFermataOverlayTop,
} from '../sheetChordMarks'
import {
  fermataAvoidBoxUnit,
  scaleFermataAnchors,
} from './sheetFermataAnchors'

describe('sheetFermataAnchors', () => {
  it('places ink fully above the free tip (not hanging down the shaft)', () => {
    const stemTip = 200
    const s = 1.9
    const top = sheetFermataOverlayTop(stemTip, s)
    const inkH = SHEET_FERMATA_MARK_HEIGHT_PX * SHEET_FERMATA_INK_EM * s
    const gap = SHEET_FERMATA_STEM_GAP_PX * s
    expect(SHEET_FERMATA_MARK_HEIGHT_PX).toBe(48)
    // Box top is tip − gap − ink (ink bottom clears the tip).
    expect(top).toBeCloseTo(stemTip - gap - inkH, 5)
    // Ink bottom just above tip.
    expect(top + inkH).toBeCloseTo(stemTip - gap, 5)
    // Stay close — only ink + hairline, never a full extra em above the tip.
    expect(stemTip - top).toBeLessThan(SHEET_FERMATA_MARK_HEIGHT_PX * 0.9 * s)
  })

  it('scales unit anchors into paint space', () => {
    const scaled = scaleFermataAnchors([{ tick: 10, x: 40, stemTopY: 80 }], 2)
    expect(scaled).toEqual([{ tick: 10, x: 80, stemTopY: 160 }])
  })

  it('builds lyric avoid box with ink above the tip', () => {
    const box = fermataAvoidBoxUnit({ tick: 0, x: 100, stemTopY: 50 }, 20)
    expect(box.bottom).toBe(50 - SHEET_FERMATA_STEM_GAP_PX)
    expect(box.top).toBe(box.bottom - 20)
    expect(box.left).toBe(76)
    expect(box.right).toBe(124)
  })

})
