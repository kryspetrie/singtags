/**
 * @vitest-environment node
 */
import { describe, expect, it } from 'vitest'
import { BARBERSHOP_CHORDS, placeVoicingConcert, pcName } from './harmonizer/chords'
import {
  matchConcertStackVoicing,
  recoverChordsSelection,
} from './recoverChordsSelection'
import type { TagRollNote, TagRollPart } from './types'

const parts: TagRollPart[] = [
  { id: 't', name: 'Tenor', color: '#c45c26', midiGroup: 'upper' },
  { id: 'l', name: 'Lead', color: '#2b6cb0', midiGroup: 'upper' },
  { id: 'b', name: 'Bari', color: '#2f7d4a', midiGroup: 'lower' },
  { id: 's', name: 'Bass', color: '#5b3d8f', midiGroup: 'lower' },
]

function note(partId: string, midi: number, id: string): TagRollNote {
  return {
    id,
    partId,
    midi,
    startTick: 0,
    durationTicks: 480,
  }
}

describe('recoverChordsSelection', () => {
  it('recovers voicing (and spread only when MIDI still differs) from a stack', () => {
    const chord = BARBERSHOP_CHORDS.find((c) => c.id === 'major')!
    // 1513: bass=1 bari=5 lead=1 tenor=3 — lead on root
    const voicing = '1513'
    const leadMidi = 60
    const placed = placeVoicingConcert({
      chord,
      rootPc: 0,
      leadMidi,
      voicing,
      spread: true,
      clefFamily: 'ttbb',
      melodyStaff: 'upper',
    })!
    expect(placed).toBeTruthy()
    const closed = placeVoicingConcert({
      chord,
      rootPc: 0,
      leadMidi,
      voicing,
      spread: false,
      clefFamily: 'ttbb',
      melodyStaff: 'upper',
    })
    // Spread often collapses to the same concert MIDI after settle; match closed then.
    const expectSpread = JSON.stringify(placed) !== JSON.stringify(closed)
    const matched = matchConcertStackVoicing({
      midi: placed,
      rootPc: 0,
      natureId: 'major',
    })
    expect(
      matched,
      `no match for placed=${JSON.stringify(placed)} closed=${JSON.stringify(closed)}`,
    ).toBeTruthy()
    expect(matched?.voicing).toBe(voicing)
    expect(matched?.spread).toBe(expectSpread)

    const recovered = recoverChordsSelection({
      notes: [
        note('t', placed.tenor, 'n1'),
        note('l', placed.lead, 'n2'),
        note('b', placed.bari, 'n3'),
        note('s', placed.bass, 'n4'),
      ],
      parts,
      sketch: [
        {
          id: 'sk1',
          startTick: 0,
          endTick: 480,
          rootPc: 0,
          quality: 'major',
          source: 'user',
          locked: true,
        },
      ],
      tick: 0,
      leadMidi,
      preferFlats: false,
      pcName,
    })
    expect(recovered?.natureId).toBe('major')
    expect(recovered?.voicing).toBe(voicing)
    expect(recovered?.spread).toBe(expectSpread)
    expect(recovered?.source).toBe('stack')
  })

  it('starts from the sounding stack when Sketch names a different chord', () => {
    const chord = BARBERSHOP_CHORDS.find((c) => c.id === 'major')!
    const leadMidi = 64
    const placed = placeVoicingConcert({
      chord,
      rootPc: 0,
      leadMidi,
      voicing: '1531',
      clefFamily: 'ttbb',
      melodyStaff: 'upper',
    })!
    const recovered = recoverChordsSelection({
      notes: [
        note('t', placed.tenor, 'n1'),
        note('l', placed.lead, 'n2'),
        note('b', placed.bari, 'n3'),
        note('s', placed.bass, 'n4'),
      ],
      parts,
      sketch: [
        {
          id: 'sk1',
          startTick: 0,
          endTick: 480,
          rootPc: 5,
          quality: 'major',
          source: 'user',
          locked: true,
        },
      ],
      tick: 0,
      leadMidi,
      preferFlats: false,
      pcName,
    })
    expect(recovered?.source).toBe('stack')
    expect(recovered?.rootPc).toBe(0)
    expect(recovered?.natureId).toBe('major')
  })

  it('names a hand-entered stack that is not a catalogue voicing', () => {
    const recovered = recoverChordsSelection({
      notes: [
        note('t', 67, 'n1'),
        note('l', 64, 'n2'),
        note('b', 52, 'n3'),
        note('s', 48, 'n4'),
      ],
      parts,
      sketch: [
        {
          id: 'sk1',
          startTick: 0,
          endTick: 480,
          rootPc: 5,
          quality: 'major',
          source: 'user',
          locked: true,
        },
      ],
      tick: 0,
      leadMidi: 64,
      preferFlats: false,
      pcName,
    })
    expect(recovered?.source).toBe('stack')
    expect(recovered?.rootPc).toBe(0)
    expect(recovered?.natureId).toBe('major')
  })

  it('returns null when neither sketch nor stack is valid', () => {
    const recovered = recoverChordsSelection({
      notes: [note('l', 60, 'n2')],
      parts,
      sketch: [],
      tick: 0,
      leadMidi: 60,
      preferFlats: false,
      pcName,
    })
    expect(recovered).toBeNull()
  })

  it('ignores blank Sketch placeholders (timing-only)', () => {
    const recovered = recoverChordsSelection({
      notes: [note('l', 60, 'n2')],
      parts,
      sketch: [
        {
          id: 'blank1',
          startTick: 0,
          endTick: 480,
          rootPc: 0,
          quality: 'blank',
          source: 'user',
          locked: true,
        },
      ],
      tick: 0,
      leadMidi: 60,
      preferFlats: false,
      pcName,
    })
    expect(recovered).toBeNull()
  })
})

describe('register recovery', () => {
  const REGISTERS = ['closed', 'spread', 'lowBass', 'lowPair', 'highTenor'] as const

  it('recovers a register + shell that reproduces the sounding stack exactly', () => {
    const cases = [
      { natureId: 'major', rootPc: 0, voicing: '1513', lead: 60 },
      { natureId: 'seventh', rootPc: 7, voicing: '5317', lead: 67 },
      { natureId: 'minor', rootPc: 9, voicing: '5135', lead: 60 },
    ]
    for (const c of cases) {
      const chord = BARBERSHOP_CHORDS.find((x) => x.id === c.natureId)!
      for (const register of REGISTERS) {
        const heard = placeVoicingConcert({
          chord,
          rootPc: c.rootPc,
          leadMidi: c.lead,
          voicing: c.voicing,
          register,
        })
        if (!heard) continue
        const m = matchConcertStackVoicing({ midi: heard, rootPc: c.rootPc, natureId: c.natureId })
        expect(m, `${c.natureId}/${register}`).not.toBeNull()
        const again = placeVoicingConcert({
          chord,
          rootPc: c.rootPc,
          leadMidi: c.lead,
          voicing: m!.voicing,
          register: m!.register,
        })
        expect(again, `${c.natureId}/${register}`).toEqual(heard)
        expect(m!.spread).toBe(m!.register === 'spread')
      }
    }
  })

  it('identifies a low-bass stack as an octave register, not closed', () => {
    const chord = BARBERSHOP_CHORDS.find((x) => x.id === 'seventh')!
    const base = { chord, rootPc: 7, leadMidi: 67, voicing: '5317' }
    const closed = placeVoicingConcert({ ...base, register: 'closed' })!
    const low = placeVoicingConcert({ ...base, register: 'lowBass' })!
    expect(low.bass).toBe(closed.bass - 12)
    const m = matchConcertStackVoicing({ midi: low, rootPc: 7, natureId: 'seventh' })
    expect(m!.register).not.toBe('closed')
  })

  it('without a Sketch chord, finds nature + register from the notes alone', () => {
    const chord = BARBERSHOP_CHORDS.find((x) => x.id === 'seventh')!
    const heard = placeVoicingConcert({
      chord,
      rootPc: 7,
      leadMidi: 67,
      voicing: '5317',
      register: 'lowBass',
    })!
    const notes = [
      note('t', heard.tenor, 'n1'),
      note('l', heard.lead, 'n2'),
      note('b', heard.bari, 'n3'),
      note('s', heard.bass, 'n4'),
    ]
    const got = recoverChordsSelection({
      notes,
      parts,
      sketch: [],
      tick: 0,
      leadMidi: heard.lead,
      preferFlats: false,
      pcName,
    })!
    expect(got.source).toBe('stack')
    expect(got.natureId).toBe('seventh')
    expect(got.rootPc).toBe(7)
    expect(got.voicing).not.toBeNull()
    const replay = placeVoicingConcert({
      chord,
      rootPc: got.rootPc,
      leadMidi: heard.lead,
      voicing: got.voicing!,
      register: got.register,
    })
    expect(replay).toEqual(heard)
  })

  it('sketch-only recovery reports the closed register', () => {
    const got = recoverChordsSelection({
      notes: [],
      parts,
      sketch: [
        { id: 's', startTick: 0, endTick: 480, rootPc: 0, quality: 'major', locked: true, kind: 'sketch' },
      ] as never,
      tick: 0,
      leadMidi: 60,
      preferFlats: false,
      pcName,
    })
    expect(got?.register).toBe('closed')
    expect(got?.spread).toBe(false)
  })
})
