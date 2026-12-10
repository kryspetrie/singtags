import { describe, expect, it } from 'vitest'
import { createEmptyTagRollProject } from './normalize'
import { normalizeSheetMeasureLayout } from './sheetMarkLayout'
import {
  resolveSheetPickupStartTick,
  sheetFirstMeasurePickupEnabled,
  sheetMeasureTickRange,
  sheetPickupContentStartTick,
} from './sheetPickup'
import { TAG_ROLL_PPQ } from './types'

describe('sheetPickup', () => {
  it('finds the earliest onset in measure 0', () => {
    const mLen = TAG_ROLL_PPQ * 4
    expect(
      sheetPickupContentStartTick(
        [
          { startTick: TAG_ROLL_PPQ * 2, durationTicks: TAG_ROLL_PPQ },
          { startTick: TAG_ROLL_PPQ * 3, durationTicks: TAG_ROLL_PPQ },
        ],
        mLen,
      ),
    ).toBe(TAG_ROLL_PPQ * 2)
    expect(
      sheetPickupContentStartTick(
        [{ startTick: 0, durationTicks: TAG_ROLL_PPQ }],
        mLen,
      ),
    ).toBe(0)
  })

  it('only resolves a pickup start when the measure-0 override is on', () => {
    const p = createEmptyTagRollProject()
    const mLen = TAG_ROLL_PPQ * 4
    p.notes = [
      {
        id: 'n1',
        partId: p.parts[0]!.id,
        midi: 60,
        startTick: TAG_ROLL_PPQ * 3,
        durationTicks: TAG_ROLL_PPQ,
      },
    ]
    expect(resolveSheetPickupStartTick(p, mLen)).toBe(0)
    p.view.sheetMeasureLayout = { 0: { pickup: true } }
    expect(sheetFirstMeasurePickupEnabled(p.view)).toBe(true)
    expect(resolveSheetPickupStartTick(p, mLen)).toBe(TAG_ROLL_PPQ * 3)
  })

  it('shortens measure 0 tick range when pickup start is set', () => {
    const mLen = TAG_ROLL_PPQ * 4
    expect(sheetMeasureTickRange(0, mLen, mLen * 2, TAG_ROLL_PPQ * 3)).toEqual({
      startTick: TAG_ROLL_PPQ * 3,
      endTick: mLen,
    })
    expect(sheetMeasureTickRange(1, mLen, mLen * 2, TAG_ROLL_PPQ * 3)).toEqual({
      startTick: mLen,
      endTick: mLen * 2,
    })
  })

  it('normalizes pickup only onto measure 0', () => {
    const map = normalizeSheetMeasureLayout({
      0: { pickup: true, chordOffsetY: -2 },
      1: { pickup: true, chordOffsetY: 1 },
    })
    expect(map[0]).toEqual({ pickup: true, chordOffsetY: -2 })
    expect(map[1]).toEqual({ chordOffsetY: 1 })
    expect(map[1]?.pickup).toBeUndefined()
  })
})
