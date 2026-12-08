/**
 * @vitest-environment happy-dom
 */
import { describe, expect, it, vi } from 'vitest'
import { Dot, StaveNote, Stem } from 'vexflow'
import {
  attachNoteDots,
  connectSheetTie,
  sheetTieDirection,
} from './sheetRhythmMarks'

describe('sheetRhythmMarks', () => {
  it('attaches Dot modifiers for each augmentation dot', () => {
    const note = new StaveNote({ keys: ['c/5'], duration: 'q', dots: 1 })
    expect(Dot.getDots(note)).toHaveLength(0)
    attachNoteDots(note, 1)
    expect(Dot.getDots(note)).toHaveLength(1)
  })

  it('inverts VexFlow tie direction so higher voice bows up', () => {
    // Stem.UP(+1) bows the curve down in Y-down space — invert for engraving.
    expect(sheetTieDirection(true)).toBe(Stem.DOWN)
    expect(sheetTieDirection(false)).toBe(Stem.UP)
  })

  it('connects open ties then starts the next', () => {
    const factory = {
      StaveTie: vi.fn(),
    }
    const open = new Map()
    const a = new StaveNote({ keys: ['c/5'], duration: 'h' })
    const b = new StaveNote({ keys: ['c/5'], duration: 'q' })
    const c = new StaveNote({ keys: ['c/5'], duration: 'q' })
    // Voice 2 (lower) — stem down → visual tie bows down (Stem.UP in VF).
    connectSheetTie(factory as never, open, 'lead:2', a, 60, true, false, 0, false)
    connectSheetTie(factory as never, open, 'lead:2', b, 60, true, true, 0, false)
    connectSheetTie(factory as never, open, 'lead:2', c, 60, false, true, 0, false)
    expect(factory.StaveTie).toHaveBeenCalledTimes(2)
    const dirDown = { options: { direction: Stem.UP } }
    expect(factory.StaveTie).toHaveBeenNthCalledWith(1, {
      from: a,
      to: b,
      ...dirDown,
    })
    expect(factory.StaveTie).toHaveBeenNthCalledWith(2, {
      from: b,
      to: c,
      ...dirDown,
    })
  })

  it('bows voice-1 ties visually upward', () => {
    const factory = { StaveTie: vi.fn() }
    const open = new Map()
    const a = new StaveNote({ keys: ['g/4'], duration: 'h' })
    const b = new StaveNote({ keys: ['g/4'], duration: 'q' })
    connectSheetTie(factory as never, open, 'tenor:1', a, 67, true, false, 0, true)
    connectSheetTie(factory as never, open, 'tenor:1', b, 67, false, true, 0, true)
    expect(factory.StaveTie).toHaveBeenCalledWith({
      from: a,
      to: b,
      options: { direction: Stem.DOWN },
    })
  })

  it('splits ties that cross systems into two partials', () => {
    const factory = {
      StaveTie: vi.fn(),
    }
    const open = new Map()
    const a = new StaveNote({ keys: ['c/5'], duration: 'h' })
    const b = new StaveNote({ keys: ['c/5'], duration: 'q' })
    connectSheetTie(factory as never, open, 'lead:2', a, 60, true, false, 0, false)
    connectSheetTie(factory as never, open, 'lead:2', b, 60, false, true, 1, false)
    expect(factory.StaveTie).toHaveBeenCalledTimes(2)
    const dir = { options: { direction: Stem.UP } }
    expect(factory.StaveTie).toHaveBeenNthCalledWith(1, {
      from: a,
      to: null,
      ...dir,
    })
    expect(factory.StaveTie).toHaveBeenNthCalledWith(2, {
      from: null,
      to: b,
      ...dir,
    })
  })
})
