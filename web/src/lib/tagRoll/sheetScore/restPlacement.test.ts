import { describe, expect, it } from 'vitest'
import {
  isDegreeOnStaffLine,
  isKeyOnStaff,
  pickRestKey,
  pickRestPlacement,
  restKeyCandidates,
  vexKeyToDegree,
} from './restPlacement'

describe('restPlacement', () => {
  it('parses vex keys to diatonic degrees', () => {
    expect(vexKeyToDegree('c/4')).toBe(vexKeyToDegree('C/4'))
    expect(vexKeyToDegree('e/5')).toBeGreaterThan(vexKeyToDegree('g/4'))
  })

  it('prefers high vs low defaults by voice on staff lines', () => {
    expect(restKeyCandidates('treble', true, 'other')[0]).toBe('f/5')
    expect(restKeyCandidates('treble', false, 'other')[0]).toBe('e/4')
    expect(restKeyCandidates('treble', true, 'whole')[0]).toBe('d/5')
    expect(restKeyCandidates('treble', false, 'whole')[0]).toBe('g/4')
    expect(restKeyCandidates('treble', true, 'half')[0]).toBe('d/5')
    expect(restKeyCandidates('treble', false, 'half')[0]).toBe('g/4')
  })

  it('keeps half/whole defaults on staff lines (not spaces)', () => {
    for (const stemUp of [true, false]) {
      for (const kind of ['whole', 'half'] as const) {
        const key = pickRestKey({
          clef: 'treble',
          stemUp,
          startTick: 0,
          durationTicks: 1920,
          occupants: [],
          durationKind: kind,
        })
        expect(isKeyOnStaff('treble', key), `${stemUp}/${kind}`).toBe(true)
        expect(
          isDegreeOnStaffLine('treble', vexKeyToDegree(key)),
          `${stemUp}/${kind} line`,
        ).toBe(true)
      }
    }
  })

  it('separates opposing-voice rests on fixed lanes with zero xShift', () => {
    for (const kind of ['whole', 'half', 'other'] as const) {
      const upper = pickRestPlacement({
        clef: 'treble',
        stemUp: true,
        startTick: 0,
        durationTicks: 480,
        occupants: [],
        durationKind: kind,
      })
      const lower = pickRestPlacement({
        clef: 'treble',
        stemUp: false,
        startTick: 0,
        durationTicks: 480,
        occupants: [
          {
            startTick: 0,
            durationTicks: 480,
            degree: vexKeyToDegree(upper.key),
          },
        ],
        durationKind: kind,
      })
      expect(vexKeyToDegree(lower.key), kind).toBeLessThan(
        vexKeyToDegree(upper.key) - 1,
      )
      expect(upper.xShift, kind).toBe(0)
      expect(lower.xShift, kind).toBe(0)
    }
  })

  it('does not horizontally nudge when another rest shares the column', () => {
    const place = pickRestPlacement({
      clef: 'treble',
      stemUp: true,
      startTick: 0,
      durationTicks: 480,
      occupants: [{ startTick: 0, durationTicks: 480, degree: vexKeyToDegree('e/4') }],
      durationKind: 'other',
    })
    expect(place.xShift).toBe(0)
  })

  it('escapes upper half rest to a higher staff line when a lead note crowds d/5', () => {
    // Lilly m2: tenor half rest vs lead written C5 under the 4th line.
    const place = pickRestPlacement({
      clef: 'treble',
      stemUp: true,
      startTick: 1920,
      durationTicks: 960,
      occupants: [
        { startTick: 1680, durationTicks: 2160, degree: vexKeyToDegree('c/5') },
      ],
      durationKind: 'half',
    })
    expect(place.key).toBe('f/5')
    expect(isDegreeOnStaffLine('treble', vexKeyToDegree(place.key))).toBe(true)
    expect(place.xShift).toBe(0)
  })
})
