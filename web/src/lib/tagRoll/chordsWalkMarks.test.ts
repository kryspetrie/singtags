/**
 * @vitest-environment node
 */
import { describe, expect, it } from 'vitest'
import { BARBERSHOP_CHORDS, placeVoicingConcert } from './harmonizer/chords'
import { chordsWalkMarkTick, chordsWalkMarks, identifySoundingStack } from './chordsWalkMarks'
import { normalizeTagRollProject } from './normalize'
import lilly from './defaultProjects/lillyMarleneV2.json'
import type { HarmonySketchSpan, TagRollNote, TagRollPart } from './types'

const parts: TagRollPart[] = [
  { id: 't', name: 'Tenor', color: '#c45c26', midiGroup: 'upper' },
  { id: 'l', name: 'Lead', color: '#2b6cb0', midiGroup: 'upper' },
  { id: 'b', name: 'Bari', color: '#2f7d4a', midiGroup: 'lower' },
  { id: 's', name: 'Bass', color: '#5b3d8f', midiGroup: 'lower' },
]

function stackNotes(opts: {
  rootPc: number
  natureId: string
  leadMidi: number
  voicing: string
}): TagRollNote[] {
  const chord = BARBERSHOP_CHORDS.find((c) => c.id === opts.natureId)!
  const placed = placeVoicingConcert({
    chord,
    rootPc: opts.rootPc,
    leadMidi: opts.leadMidi,
    voicing: opts.voicing,
    clefFamily: 'ttbb',
    melodyStaff: 'upper',
  })!
  const byName: Record<string, number> = {
    Tenor: placed.tenor,
    Lead: placed.lead,
    Bari: placed.bari,
    Bass: placed.bass,
  }
  return parts.map((p) => ({
    id: p.id,
    partId: p.id,
    midi: byName[p.name]!,
    startTick: 0,
    durationTicks: 480,
  }))
}

const sketch = (over: Partial<HarmonySketchSpan> = {}): HarmonySketchSpan => ({
  id: 'sk1',
  startTick: 0,
  endTick: 480,
  rootPc: 0,
  quality: 'seventh',
  source: 'user',
  locked: true,
  ...over,
})

describe('chordsWalkMarks', () => {
  it('marks the sounding stack independently of a different Sketch chord', () => {
    const leadMidi = 64 // E4 = 3rd of C, 7th of F#
    const notes = stackNotes({ rootPc: 0, natureId: 'major', leadMidi, voicing: '1531' })
    expect(
      identifySoundingStack({
        notes,
        parts,
        tick: 0,
        leadMidi,
        preferFlats: false,
      }),
    ).toEqual({ rootPc: 0, natureId: 'major' })

    const marks = chordsWalkMarks({
      notes,
      parts,
      sketch: [sketch({ rootPc: 7, quality: 'seventh' })],
      detectSegments: [],
      tick: 0,
      leadMidi,
      preferFlats: false,
    })
    expect(marks.find((m) => m.kind === 'stack')).toMatchObject({
      rootPc: 0,
      natureId: 'major',
      label: 'C',
    })
    expect(marks.find((m) => m.kind === 'sketch')).toMatchObject({
      rootPc: 7,
      natureId: 'seventh',
      label: 'G7',
    })
  })

  it('marks the current Detected guess, including a cycled alt quality', () => {
    const marks = chordsWalkMarks({
      notes: [],
      parts,
      sketch: [],
      detectSegments: [
        {
          id: 'd1',
          startTick: 0,
          endTick: 480,
          locked: false,
          implied: true,
          rootPc: 7,
          quality: 'ninth',
          name: 'G9',
          roman: 'V9',
          displayName: 'G9',
          displayRoman: 'V9',
          nameOptions: [],
          romanOptions: [],
        },
      ],
      tick: 120,
      leadMidi: 67,
      preferFlats: false,
    })
    expect(marks).toEqual([
      expect.objectContaining({ kind: 'detected', rootPc: 7, natureId: 'ninth', label: 'G7(9)' }),
    ])
  })

  it('highlights the tritone counterpart when Lead is the shared 3rd/7th', () => {
    // G4 is the 3rd of Eb7 and the 7th of A7.
    const marks = chordsWalkMarks({
      notes: [],
      parts,
      sketch: [sketch({ rootPc: 3, quality: 'seventh' })],
      detectSegments: [],
      tick: 0,
      leadMidi: 67,
      preferFlats: true,
    })
    expect(marks.find((m) => m.kind === 'tritone')).toMatchObject({
      rootPc: 9,
      natureId: 'seventh',
      label: 'A7',
    })
  })

  it('does not invent a counterpart when Lead cannot swap', () => {
    const marks = chordsWalkMarks({
      notes: [],
      parts,
      sketch: [sketch({ rootPc: 0, quality: 'seventh' })],
      detectSegments: [],
      tick: 0,
      leadMidi: 60, // C = root of C7, not a counterpart gate
      preferFlats: false,
    })
    expect(marks.some((m) => m.kind === 'tritone')).toBe(false)
  })

  it('uses the melody onset when the playhead is still before the first note', () => {
    expect(
      chordsWalkMarkTick({
        playheadTick: 0,
        melodyStartTick: 1440,
        melodyDurationTicks: 480,
      }),
    ).toBe(1440)
  })

  it('follows the playhead under a held Lead so a later stack onset still marks', () => {
    expect(
      chordsWalkMarkTick({
        playheadTick: 2880,
        melodyStartTick: 1680,
        melodyDurationTicks: 2160,
      }),
    ).toBe(2880)
  })

  it('marks the Lilly Marlene TTBB stack once harmony parts enter', () => {
    const p = normalizeTagRollProject(lilly)!
    const lead = p.parts.find((part) => part.name === 'Lead')!
    const leadNote = p.notes.find((n) => n.partId === lead.id && n.startTick === 1680)!
    expect(
      identifySoundingStack({
        notes: p.notes,
        parts: p.parts,
        tick: 1440,
        leadMidi: 55,
        preferFlats: false,
        clefFamily: p.clefFamily,
      }),
    ).toBeNull()
    expect(
      identifySoundingStack({
        notes: p.notes,
        parts: p.parts,
        tick: 2880,
        leadMidi: leadNote.midi,
        preferFlats: false,
        clefFamily: p.clefFamily,
      }),
    ).toEqual({ rootPc: 5, natureId: 'major' })
  })
})
