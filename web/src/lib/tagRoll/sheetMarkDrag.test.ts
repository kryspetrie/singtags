import { describe, expect, it } from 'vitest'
import { screenDeltaToLayoutDelta } from './sheetMarkDrag'

describe('screenDeltaToLayoutDelta', () => {
  it('divides by scroller zoom', () => {
    expect(screenDeltaToLayoutDelta(10, -4, 0.5)).toEqual({ dx: 20, dy: -8 })
    expect(screenDeltaToLayoutDelta(10, 0, 2)).toEqual({ dx: 5, dy: 0 })
  })

  it('treats non-positive zoom as 1', () => {
    expect(screenDeltaToLayoutDelta(3, 1, 0)).toEqual({ dx: 3, dy: 1 })
  })
})
