import { describe, expect, it } from 'vitest'
import { createFftPeakSmoothState, smoothFftPeaks } from './fftPeakSmooth'
import type { FftPeak } from './fftPeaks'

function peak(hz: number, salience = 0.8, note: string | null = 'A4'): FftPeak {
  return { hz, salience, note, errorCents: 0 }
}

describe('smoothFftPeaks', () => {
  it('requires appearMs of continuous presence before a peak is visible', () => {
    const s = createFftPeakSmoothState()
    const opts = { appearMs: 500, holdMs: 5000, smoothMs: 500 }
    expect(smoothFftPeaks(s, [peak(440)], { ...opts, nowMs: 1000 })).toHaveLength(0)
    expect(smoothFftPeaks(s, [peak(442)], { ...opts, nowMs: 1200 })).toHaveLength(0)
    const ready = smoothFftPeaks(s, [peak(441)], { ...opts, nowMs: 1550 })
    expect(ready).toHaveLength(1)
    expect(ready[0]!.slot).toBe(0)
    expect(ready[0]!.id).toBe(1)
  })

  it('resets appear clock when a not-yet-visible peak drops out', () => {
    const s = createFftPeakSmoothState()
    const opts = { appearMs: 400, holdMs: 5000, smoothMs: 400 }
    smoothFftPeaks(s, [peak(440)], { ...opts, nowMs: 0 })
    smoothFftPeaks(s, [peak(440)], { ...opts, nowMs: 200 })
    // Dropout before appear — presence resets.
    smoothFftPeaks(s, [], { ...opts, nowMs: 220 })
    expect(smoothFftPeaks(s, [peak(440)], { ...opts, nowMs: 420 })).toHaveLength(0)
    expect(smoothFftPeaks(s, [peak(440)], { ...opts, nowMs: 820 })).toHaveLength(1)
  })

  it('holds a visible peak across silence for holdMs', () => {
    const s = createFftPeakSmoothState()
    const opts = { appearMs: 0, appearHits: 1, holdMs: 5000, maxPeaks: 6 }
    expect(smoothFftPeaks(s, [peak(220, 0.9, 'A3')], { ...opts, nowMs: 0 })).toHaveLength(1)
    expect(smoothFftPeaks(s, [], { ...opts, nowMs: 4000 })).toHaveLength(1)
    expect(smoothFftPeaks(s, [], { ...opts, nowMs: 5001 })).toHaveLength(0)
  })

  it('keeps the same slot while a pitch is tracked', () => {
    const s = createFftPeakSmoothState()
    const opts = { appearMs: 0, appearHits: 1, matchCents: 50, holdMs: 5000, maxPeaks: 6 }
    smoothFftPeaks(s, [peak(220, 0.9, 'A3'), peak(440, 0.8, 'A4')], { ...opts, nowMs: 0 })
    const next = smoothFftPeaks(s, [peak(445, 0.85, 'A4'), peak(222, 0.88, 'A3')], {
      ...opts,
      nowMs: 40,
    })
    expect(next).toHaveLength(2)
    const a3 = next.find((p) => p.note === 'A3')!
    const a4 = next.find((p) => p.note === 'A4')!
    expect(a3.slot).toBe(0)
    expect(a4.slot).toBe(1)
    expect(a3.id).toBe(1)
    expect(a4.id).toBe(2)
  })

  it('fills empty slots before evicting', () => {
    const s = createFftPeakSmoothState()
    const opts = { appearMs: 0, appearHits: 1, holdMs: 5000, maxPeaks: 6, nowMs: 0 }
    smoothFftPeaks(s, [peak(220, 0.5)], opts)
    const next = smoothFftPeaks(s, [peak(220, 0.5), peak(330, 0.9)], { ...opts, nowMs: 40 })
    expect(next.map((p) => p.slot)).toEqual([0, 1])
    expect(next[1]!.hz).toBeCloseTo(330, 0)
  })

  it('evicts the quietest slot when a louder peak arrives and slots are full', () => {
    const s = createFftPeakSmoothState(3)
    const opts = { appearMs: 0, appearHits: 1, holdMs: 5000, maxPeaks: 3, matchCents: 40 }
    smoothFftPeaks(
      s,
      [peak(220, 0.4, 'A3'), peak(330, 0.5, 'E4'), peak(440, 0.6, 'A4')],
      { ...opts, nowMs: 0 },
    )
    const next = smoothFftPeaks(s, [peak(550, 0.95, 'C#5')], { ...opts, nowMs: 40 })
    expect(next).toHaveLength(3)
    expect(next.some((p) => p.note === 'A3')).toBe(false)
    expect(next.some((p) => p.note === 'C#5')).toBe(true)
    // Strongest-first fill put quiet A3 in the last empty slot — eviction reuses that slot.
    const newbie = next.find((p) => p.note === 'C#5')!
    expect(newbie.slot).toBe(2)
  })

  it('returns peaks in slot order, not Hz order', () => {
    const s = createFftPeakSmoothState()
    const opts = { appearMs: 0, appearHits: 1, holdMs: 5000, maxPeaks: 6, nowMs: 0 }
    // Stronger high note arrives first → takes slot 0 even though Hz is higher.
    const out = smoothFftPeaks(s, [peak(440, 0.9, 'A4'), peak(220, 0.5, 'A3')], opts)
    expect(out.map((p) => p.slot)).toEqual([0, 1])
    expect(out[0]!.hz).toBeGreaterThan(out[1]!.hz)
  })

  it('keeps sticky note name across small Hz wobble near a boundary', () => {
    const s = createFftPeakSmoothState()
    const opts = {
      appearMs: 0,
      appearHits: 1,
      holdMs: 5000,
      smoothMs: 50,
      a4Hz: 440,
      midiHysteresisCents: 45,
    }
    // A4 = 440. Just sharp of A4 toward A#4 (~466) but within hysteresis.
    smoothFftPeaks(s, [peak(440, 0.9)], { ...opts, nowMs: 0 })
    const next = smoothFftPeaks(s, [peak(452, 0.9)], { ...opts, nowMs: 40 })
    expect(next[0]!.note).toBe('A4')
  })
})
