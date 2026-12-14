import { describe, expect, it } from 'vitest'
import {
  entryLetterFromKey,
  keySignatureOffsets,
  letterPitchClass,
  letterToMidi,
  neighborSlot,
  nextScaleTone,
  noteStartingAt,
  placePitchClass,
  planOverwrite,
  shiftOctave,
  slotsForPart,
} from './noteEntry'
import type { TagRollNote } from './types'

const C_MAJOR = { tonality: 0, tonalityMode: 'major' as const, preferFlats: false }
const BB_MAJOR = { tonality: 10, tonalityMode: 'major' as const, preferFlats: true }
const G_MAJOR = { tonality: 7, tonalityMode: 'major' as const, preferFlats: false }
const D_MINOR = { tonality: 2, tonalityMode: 'minor' as const, preferFlats: true }

function note(id: string, partId: string, start: number, dur: number, midi = 60): TagRollNote {
  return { id, partId, midi, startTick: start, durationTicks: dur }
}

describe('noteEntry letters', () => {
  it('parses letter keys', () => {
    expect(entryLetterFromKey('a')).toBe('A')
    expect(entryLetterFromKey('G')).toBe('G')
    expect(entryLetterFromKey('h')).toBeNull()
    expect(entryLetterFromKey('Tab')).toBeNull()
  })

  it('applies the key signature to letters', () => {
    expect(letterPitchClass('B', C_MAJOR)).toBe(11)
    expect(letterPitchClass('B', BB_MAJOR)).toBe(10)
    expect(letterPitchClass('E', BB_MAJOR)).toBe(3)
    expect(letterPitchClass('F', G_MAJOR)).toBe(6)
    expect(letterPitchClass('B', D_MINOR)).toBe(10)
    expect(keySignatureOffsets(C_MAJOR).F).toBe(0)
  })

  it('nudges by a pending accidental relative to the default', () => {
    expect(letterPitchClass('B', BB_MAJOR, 1)).toBe(11)
    expect(letterPitchClass('C', C_MAJOR, -1)).toBe(11)
  })
})

describe('noteEntry octave placement', () => {
  it('chooses the octave nearest the reference note', () => {
    expect(placePitchClass(0, { refMidi: 59 })).toBe(60)
    expect(placePitchClass(11, { refMidi: 62 })).toBe(59)
    expect(placePitchClass(7, { refMidi: 60 })).toBe(55)
  })

  it('breaks ties upward and uses fallback center', () => {
    expect(placePitchClass(6, { refMidi: 60 })).toBe(66)
    expect(placePitchClass(9, { fallbackCenter: 60 })).toBe(57)
  })

  it('applies octave shift and clamps to the roll', () => {
    expect(placePitchClass(0, { refMidi: 60, octaveShift: 1 })).toBe(72)
    expect(placePitchClass(0, { refMidi: 80, octaveShift: 3 })).toBeLessThanOrEqual(83)
  })

  it('letterToMidi combines key, accidental, and reference', () => {
    expect(letterToMidi('B', BB_MAJOR, { refMidi: 70 })).toBe(70)
    expect(letterToMidi('B', BB_MAJOR, { refMidi: 70, accidental: 1 })).toBe(71)
  })
})

describe('noteEntry scale stepping', () => {
  it('steps by scale tones across accidentals', () => {
    expect(nextScaleTone(64, C_MAJOR, 1)).toBe(65)
    expect(nextScaleTone(65, C_MAJOR, 1)).toBe(67)
    expect(nextScaleTone(60, C_MAJOR, -1)).toBe(59)
    expect(nextScaleTone(60, BB_MAJOR, 1)).toBe(62)
    expect(nextScaleTone(64, BB_MAJOR, 1)).toBe(65)
  })

  it('starts from out-of-scale pitches and stops at the edge', () => {
    expect(nextScaleTone(61, C_MAJOR, 1)).toBe(62)
    expect(nextScaleTone(83, C_MAJOR, 1)).toBeNull()
  })

  it('shifts octaves within range', () => {
    expect(shiftOctave(60, 1)).toBe(72)
    expect(shiftOctave(80, 1)).toBeNull()
  })
})

describe('noteEntry slots', () => {
  const notes = [note('a', 'p1', 0, 480), note('b', 'p1', 960, 480), note('x', 'p2', 240, 240)]

  it('lists note starts and ends (gap starts) for one part', () => {
    expect(slotsForPart(notes, 'p1', 3840)).toEqual([0, 480, 960, 1440])
  })

  it('finds neighboring slots', () => {
    const slots = [0, 480, 960, 1440]
    expect(neighborSlot(slots, 480, 1)).toBe(960)
    expect(neighborSlot(slots, 480, -1)).toBe(0)
    expect(neighborSlot(slots, 700, -1)).toBe(480)
    expect(neighborSlot(slots, 0, -1)).toBeNull()
    expect(neighborSlot(slots, 1440, 1)).toBeNull()
  })

  it('finds a note starting at a tick', () => {
    expect(noteStartingAt(notes, 'p1', 960)?.id).toBe('b')
    expect(noteStartingAt(notes, 'p1', 480)).toBeNull()
  })
})

describe('noteEntry overwrite plan', () => {
  it('ignores other parts and non-overlapping notes', () => {
    const plan = planOverwrite([note('o', 'p2', 0, 480), note('n', 'p1', 960, 480)], 'p1', 0, 480)
    expect(plan).toEqual({ remove: [], patch: [], tails: [] })
  })

  it('removes fully covered notes', () => {
    expect(planOverwrite([note('a', 'p1', 0, 240)], 'p1', 0, 480).remove).toEqual(['a'])
  })

  it('trims the tail of an earlier note', () => {
    const plan = planOverwrite([note('a', 'p1', 0, 960)], 'p1', 480, 960)
    expect(plan.patch).toEqual([{ id: 'a', durationTicks: 480 }])
  })

  it('trims the head of a later note', () => {
    const plan = planOverwrite([note('a', 'p1', 480, 960)], 'p1', 0, 960)
    expect(plan.patch).toEqual([{ id: 'a', startTick: 960, durationTicks: 480 }])
  })

  it('splits a straddling note', () => {
    const n = note('a', 'p1', 0, 1920)
    const plan = planOverwrite([n], 'p1', 480, 480)
    expect(plan.patch).toEqual([{ id: 'a', durationTicks: 480 }])
    expect(plan.tails).toEqual([{ source: n, startTick: 960, durationTicks: 960 }])
  })
})
