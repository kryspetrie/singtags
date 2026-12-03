import { describe, expect, it } from 'vitest'
import { clipOverlappingPrimaryStackDurations } from './stackDurations'
import type { ChordStack } from './types'

function stack(
  id: string,
  startTick: number,
  durationTicks: number,
  layer: ChordStack['layer'] = 'primary',
): ChordStack {
  return {
    id,
    startTick,
    durationTicks,
    rootPc: 0,
    natureId: 'major',
    voicing: 'root',
    spread: false,
    layer,
    scfGroup: null,
    pillarId: null,
    midi: { tenor: 67, lead: 60, bari: 55, bass: 48 },
    ruleTags: [],
  }
}

describe('clipOverlappingPrimaryStackDurations', () => {
  it('shortens a long stack that spills into the next onset', () => {
    const out = clipOverlappingPrimaryStackDurations([
      stack('a', 0, 1920),
      stack('b', 480, 480),
      stack('c', 960, 480),
    ])
    expect(out.map((s) => ({ id: s.id, d: s.durationTicks }))).toEqual([
      { id: 'a', d: 480 },
      { id: 'b', d: 480 },
      { id: 'c', d: 480 },
    ])
  })

  it('leaves already-abutting stacks alone', () => {
    const input = [stack('a', 0, 480), stack('b', 480, 480)]
    expect(clipOverlappingPrimaryStackDurations(input)).toEqual(input)
  })

  it('does not clip embellishment layers against primary onsets', () => {
    const out = clipOverlappingPrimaryStackDurations([
      stack('host', 0, 960),
      stack('swipe', 240, 120, 'embellishment'),
    ])
    expect(out.find((s) => s.id === 'host')?.durationTicks).toBe(960)
    expect(out.find((s) => s.id === 'swipe')?.durationTicks).toBe(120)
  })
})
