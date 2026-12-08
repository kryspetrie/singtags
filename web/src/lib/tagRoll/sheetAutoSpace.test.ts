import { describe, expect, it } from 'vitest'
import {
  autoSpaceSheetMarks,
  listOverlappingMarkIds,
  nudgeSheetMarkSpacingTowardRecommended,
  promoteUniformMeasureLiftsToGlobal,
  proposeSheetGlobalBaselineFromPressure,
  scoreSheetMarkOverlaps,
  sheetStaffCollisionBandHeight,
} from './sheetAutoSpace'
import { TAG_ROLL_DEFAULT_VIEW } from './types'

describe('scoreSheetMarkOverlaps', () => {
  it('scores overlapping boxes', () => {
    const score = scoreSheetMarkOverlaps([
      { id: 'a', left: 0, top: 0, width: 40, height: 20, kind: 'chord' },
      { id: 'b', left: 20, top: 5, width: 40, height: 20, kind: 'expr' },
    ])
    expect(score).toBeGreaterThan(0)
  })

  it('lists overlapping mark ids', () => {
    const ids = listOverlappingMarkIds([
      { id: 'chord:1', left: 0, top: 0, width: 40, height: 20, kind: 'chord' },
      { id: 'expr:2', left: 10, top: 0, width: 40, height: 20, kind: 'expr' },
      { id: 'chord:3', left: 200, top: 0, width: 20, height: 20, kind: 'chord' },
    ])
    expect(ids).toContain('chord:1')
    expect(ids).toContain('expr:2')
    expect(ids).not.toContain('chord:3')
  })
})

describe('autoSpaceSheetMarks', () => {
  it('applies an idempotent recommended baseline', () => {
    const next = autoSpaceSheetMarks({ ...TAG_ROLL_DEFAULT_VIEW })
    expect(next.sheetChordGap!).toBeGreaterThan(TAG_ROLL_DEFAULT_VIEW.sheetChordGap)
    expect(next.sheetChordOffsetY!).toBeLessThan(0)
    expect(next.sheetRampBandScale!).toBeGreaterThan(TAG_ROLL_DEFAULT_VIEW.sheetRampBandScale)
    // Second click must not keep widening.
    const again = autoSpaceSheetMarks({ ...TAG_ROLL_DEFAULT_VIEW, ...next })
    expect(again).toEqual(next)
  })

  it('mild strength is less aggressive than full', () => {
    const mild = autoSpaceSheetMarks({ ...TAG_ROLL_DEFAULT_VIEW }, { strength: 'mild' })
    const full = autoSpaceSheetMarks({ ...TAG_ROLL_DEFAULT_VIEW })
    expect(mild.sheetChordGap!).toBeLessThan(full.sheetChordGap!)
    expect(mild.sheetChordOffsetY!).toBeGreaterThan(full.sheetChordOffsetY!)
  })
})

describe('proposeSheetGlobalBaselineFromPressure', () => {
  it('returns null when trouble is sparse', () => {
    expect(
      proposeSheetGlobalBaselineFromPressure(
        { ...TAG_ROLL_DEFAULT_VIEW },
        { troubleCount: 1, measureCount: 20, averageLiftPx: 12 },
      ),
    ).toBeNull()
  })

  it('nudges mildly when trouble is widespread', () => {
    const next = proposeSheetGlobalBaselineFromPressure(
      { ...TAG_ROLL_DEFAULT_VIEW },
      { troubleCount: 4, measureCount: 16, averageLiftPx: 10 },
    )
    expect(next).not.toBeNull()
    expect(next!.sheetChordOffsetY!).toBeLessThan(0)
  })

  it('stops nudging once recommended mild spacing is reached', () => {
    const atTarget = {
      ...TAG_ROLL_DEFAULT_VIEW,
      ...nudgeSheetMarkSpacingTowardRecommended(
        { ...TAG_ROLL_DEFAULT_VIEW },
        { strength: 'mild' },
      ),
    }
    // Drive to the mild ceiling.
    let view = { ...atTarget }
    for (let i = 0; i < 20; i++) {
      const step = nudgeSheetMarkSpacingTowardRecommended(view, { strength: 'mild' })
      view = { ...view, ...step }
    }
    const again = nudgeSheetMarkSpacingTowardRecommended(view, { strength: 'mild' })
    expect(again.sheetChordGap).toBe(view.sheetChordGap)
    expect(again.sheetChordOffsetY).toBe(view.sheetChordOffsetY)
    expect(again.sheetSystemGap).toBe(view.sheetSystemGap)
  })
})

describe('promoteUniformMeasureLiftsToGlobal', () => {
  it('folds matching expr lifts into sheetExprOffsetY', () => {
    const proposed = {
      0: { exprOffsetY: -22 },
      1: { exprOffsetY: -22 },
      2: { exprOffsetY: -22 },
    }
    const promo = promoteUniformMeasureLiftsToGlobal(
      { ...TAG_ROLL_DEFAULT_VIEW },
      proposed,
      {},
    )
    expect(promo).not.toBeNull()
    expect(promo!.promotedExprPx).toBe(22)
    expect(promo!.global.sheetExprOffsetY).toBe(-22)
    expect(Object.keys(promo!.remaining)).toHaveLength(0)
  })

  it('keeps residual when one bar needs more lift', () => {
    const proposed = {
      0: { exprOffsetY: -22 },
      1: { exprOffsetY: -22 },
      2: { exprOffsetY: -40 },
    }
    const promo = promoteUniformMeasureLiftsToGlobal(
      { ...TAG_ROLL_DEFAULT_VIEW },
      proposed,
      {},
    )
    expect(promo).not.toBeNull()
    expect(promo!.remaining[2]?.exprOffsetY).toBe(-40)
  })
})

describe('sheetStaffCollisionBandHeight', () => {
  it('stays in a tight top-of-staff range', () => {
    expect(sheetStaffCollisionBandHeight(200)).toBeLessThanOrEqual(28)
    expect(sheetStaffCollisionBandHeight(40)).toBeGreaterThanOrEqual(18)
  })
})
