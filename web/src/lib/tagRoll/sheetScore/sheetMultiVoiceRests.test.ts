import { describe, expect, it, vi } from 'vitest'
import { Stem, StaveNote } from 'vexflow'
import {
  rememberRestKeyLine,
  rememberRestOrientation,
  withMultiVoiceRestsKeptVisible,
} from './sheetMultiVoiceRests'

describe('withMultiVoiceRestsKeptVisible', () => {
  it('re-enables rests that VexFlow format would hide without x-shifting', () => {
    const orig = StaveNote.format
    const setXShift = vi.fn()
    const restA = {
      isRest: () => true,
      renderOptions: { draw: true },
      getKeyLine: () => 4,
      setKeyLine: vi.fn(),
      getStemDirection: () => Stem.UP,
      setXShift,
    }
    const restB = {
      isRest: () => true,
      renderOptions: { draw: true },
      getKeyLine: () => 2,
      setKeyLine: vi.fn(),
      getStemDirection: () => Stem.DOWN,
      setXShift,
    }
    StaveNote.format = vi.fn((_notes: unknown) => {
      restB.renderOptions.draw = false
      return true
    }) as typeof StaveNote.format

    try {
      withMultiVoiceRestsKeptVisible(() => {
        StaveNote.format([restA, restB] as never, {} as never)
      })
      expect(restA.renderOptions.draw).toBe(true)
      expect(restB.renderOptions.draw).toBe(true)
      expect(setXShift).not.toHaveBeenCalled()
    } finally {
      StaveNote.format = orig
    }
  })

  it('restores rest key lines after format nudges them', () => {
    const orig = StaveNote.format
    let line = 4
    const rest = {
      isRest: () => true,
      renderOptions: { draw: true },
      getKeyLine: () => line,
      setKeyLine: (i: number, v: number) => {
        expect(i).toBe(0)
        line = v
      },
      getStemDirection: () => Stem.UP,
      setXShift: vi.fn(),
    }
    rememberRestKeyLine(rest as never)
    StaveNote.format = vi.fn(() => {
      line = 7
      return true
    }) as typeof StaveNote.format

    try {
      withMultiVoiceRestsKeptVisible(() => {
        StaveNote.format([rest] as never, {} as never)
      })
      expect(line).toBe(4)
      expect(rest.renderOptions.draw).toBe(true)
    } finally {
      StaveNote.format = orig
    }
  })

  it('flips lower half rests around the staff line after draw', () => {
    const origFormat = StaveNote.format
    const origDraw = StaveNote.prototype.draw
    const setAttr = vi.fn()
    const getAttr = vi.fn((name: string) =>
      name === 'data-rest-flip' ? null : name === 'transform' ? '' : null,
    )
    const rest = {
      isRest: () => true,
      renderOptions: { draw: true },
      getKeyLine: () => 2,
      setKeyLine: vi.fn(),
      getStave: () => ({ getYForNote: () => 100 }),
      noteHeads: [
        {
          getSVGElement: () => ({
            getAttribute: getAttr,
            setAttribute: setAttr,
          }),
        },
      ],
    }
    rememberRestKeyLine(rest as never)
    rememberRestOrientation(rest as never, false, 'half')
    StaveNote.format = vi.fn(() => true) as typeof StaveNote.format
    StaveNote.prototype.draw = vi.fn(function (this: unknown) {
      return undefined
    }) as typeof StaveNote.prototype.draw

    try {
      withMultiVoiceRestsKeptVisible(() => {
        StaveNote.prototype.draw.call(rest as never)
      })
      expect(setAttr).toHaveBeenCalledWith(
        'transform',
        expect.stringContaining('scale(1 -1)'),
      )
      expect(setAttr).toHaveBeenCalledWith('data-rest-flip', '1')
    } finally {
      StaveNote.format = origFormat
      StaveNote.prototype.draw = origDraw
    }
  })
})
