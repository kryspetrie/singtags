/**
 * @vitest-environment node
 */
import { describe, expect, it } from 'vitest'
import { chordsWalkApplyTarget } from './chordsWalkApplyTarget'

describe('chordsWalkApplyTarget', () => {
  it('writes the walk slice of a held note, not the whole melody', () => {
    expect(
      chordsWalkApplyTarget({
        playheadTick: 2880,
        measureTicks: 1920,
        walkMoment: { startTick: 2880, endTick: 3840 },
        melodyNote: { startTick: 1920, durationTicks: 1920 },
      }),
    ).toMatchObject({
      startTick: 2880,
      endTick: 3840,
      durationTicks: 960,
      source: 'moment',
    })
  })

  it('does not let a longer selected Sketch span swallow the walk slice', () => {
    expect(
      chordsWalkApplyTarget({
        playheadTick: 1920,
        measureTicks: 1920,
        selectedSpans: [{ id: 'hs1', startTick: 0, endTick: 3840 }],
        walkMoment: { startTick: 1920, endTick: 3840, spanId: 'hs1' },
        melodyNote: { startTick: 0, durationTicks: 3840 },
      }),
    ).toMatchObject({
      startTick: 1920,
      endTick: 3840,
      source: 'moment',
    })
  })

  it('keeps a selected Sketch span that matches the walk moment', () => {
    expect(
      chordsWalkApplyTarget({
        playheadTick: 0,
        measureTicks: 1920,
        selectedSpans: [{ id: 'hs1', startTick: 0, endTick: 480 }],
        walkMoment: { startTick: 0, endTick: 480, spanId: 'hs1' },
        melodyNote: { startTick: 0, durationTicks: 480 },
      }),
    ).toMatchObject({
      startTick: 0,
      endTick: 480,
      spanId: 'hs1',
      source: 'selectedSketch',
    })
  })
})
