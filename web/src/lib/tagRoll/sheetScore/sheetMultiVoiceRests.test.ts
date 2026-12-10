import { describe, expect, it, vi } from 'vitest'
import { StaveNote } from 'vexflow'
import { withMultiVoiceRestsKeptVisible } from './sheetMultiVoiceRests'

describe('withMultiVoiceRestsKeptVisible', () => {
  it('re-enables rests that VexFlow format would hide', () => {
    const orig = StaveNote.format
    const restA = {
      isRest: () => true,
      renderOptions: { draw: true },
    }
    const restB = {
      isRest: () => true,
      renderOptions: { draw: true },
    }
    StaveNote.format = vi.fn((_notes: unknown) => {
      // Mimic VexFlow: hide the lower same-duration rest.
      restB.renderOptions.draw = false
      return true
    }) as typeof StaveNote.format

    try {
      withMultiVoiceRestsKeptVisible(() => {
        StaveNote.format([restA, restB] as never, {} as never)
      })
      expect(restA.renderOptions.draw).toBe(true)
      expect(restB.renderOptions.draw).toBe(true)
    } finally {
      StaveNote.format = orig
    }
  })
})
