import { describe, expect, it } from 'vitest'
import {
  estimatePartNameGutterPx,
  partNameLineStepPx,
  partNameStackShiftYs,
} from './sheetPartNames'

describe('sheetPartNames', () => {
  it('sizes line step from font so stacked names do not overlap', () => {
    const step = partNameLineStepPx(11, 1.25)
    expect(step).toBeGreaterThanOrEqual(Math.round(11 * 1.05))
    expect(partNameLineStepPx(16, 1.25)).toBeGreaterThan(partNameLineStepPx(11, 1.25))
    expect(partNameLineStepPx(11, 2)).toBeGreaterThan(partNameLineStepPx(11, 1))
  })

  it('grows the left gutter with longer labels and larger type', () => {
    const short = estimatePartNameGutterPx([['T', 'L']], 11, 1)
    const long = estimatePartNameGutterPx([['Tenor', 'Lead']], 11, 1)
    const big = estimatePartNameGutterPx([['Tenor', 'Lead']], 18, 1)
    expect(long).toBeGreaterThan(short)
    expect(big).toBeGreaterThan(long)
    expect(estimatePartNameGutterPx([['Bass']], 11, 1.5)).toBeGreaterThan(
      estimatePartNameGutterPx([['Bass']], 11, 1),
    )
  })

  it('centers a two-name stack around offset Y', () => {
    expect(partNameStackShiftYs(2, 14, 0)).toEqual([-7, 7])
    expect(partNameStackShiftYs(1, 14, -4)).toEqual([-4])
  })
})
