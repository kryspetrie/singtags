import { describe, expect, it } from 'vitest'
import { buildSheetLyricMarkBoxes } from './sheetLyricMarks'
import type { StraightLyricLaidOut } from './sheetScore/sheetLyricLanes'

function hit(
  partial: Partial<StraightLyricLaidOut> &
    Pick<StraightLyricLaidOut, 'sourceNoteId' | 'text' | 'x' | 'y' | 'side'>,
): StraightLyricLaidOut {
  const text = partial.text
  return {
    partId: 'lead',
    fallbackKey: `lyric:lead:${partial.sourceNoteId}`,
    tick: 0,
    parsed: {
      text,
      syllabic: 'single',
      extendAfter: false,
      hyphenAfter: false,
    },
    ...partial,
  }
}

describe('buildSheetLyricMarkBoxes', () => {
  it('scales unit-space hits into paint-space boxes', () => {
    const boxes = buildSheetLyricMarkBoxes(
      [hit({ sourceNoteId: 'n1', text: 'Love', x: 100, y: 50, side: 'below' })],
      { sizeScale: 2, fontPx: 16 },
    )
    expect(boxes).toHaveLength(1)
    const b = boxes[0]!
    expect(b.noteId).toBe('n1')
    expect(b.fallbackKey).toBe('lyric:lead:n1')
    expect(b.left).toBeLessThan(200)
    expect(b.top).toBe(100) // hanging baseline at paintY
    expect(b.width).toBeGreaterThan(0)
    expect(b.height).toBeGreaterThan(0)
  })

  it('skips empty syllables', () => {
    expect(
      buildSheetLyricMarkBoxes(
        [hit({ sourceNoteId: 'n1', text: '', x: 0, y: 0, side: 'above' })],
        { sizeScale: 1, fontPx: 16 },
      ),
    ).toEqual([])
  })

  it('uses alphabetic baseline for above-staff side', () => {
    const boxes = buildSheetLyricMarkBoxes(
      [hit({ sourceNoteId: 'n2', text: 'Hi', x: 40, y: 80, side: 'above' })],
      { sizeScale: 1, fontPx: 20 },
    )
    expect(boxes[0]!.top).toBeLessThan(80)
    expect(boxes[0]!.top + boxes[0]!.height).toBeGreaterThan(80)
  })
})
