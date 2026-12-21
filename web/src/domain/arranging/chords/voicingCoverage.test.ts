/**
 * @vitest-environment node
 */
import { describe, expect, it } from 'vitest'
import {
  BARBERSHOP_CHORDS,
  VOICINGS_BY_CHORD as VOICINGS_CORE,
  VOICINGS_EXTENDED_BY_CHORD as VOICINGS_BY_CHORD,
  placeVoicingConcert,
  ttbbPartsDistinct,
  voicingFitsLead,
  type ChordToneRole,
} from './chords'
import {
  VOICING_REGISTERS,
  placeVoicingConcertRegister,
  shiftRegister,
  type VoicingRegister,
} from './register'
import { midiFitsPartBands, voicingProfileTag, voicingProfileTtbb } from '../voicingProfile'

/** Melody pitches a barbershop lead realistically sings (concert MIDI, D3–G4). */
const LEAD_RANGE = Array.from({ length: 68 - 50 }, (_, i) => 50 + i)
/** Leads from G3 up — below that the bari/bass floors (D3 lead) are a different problem. */
const FIT_LEADS = LEAD_RANGE.filter((m) => m >= 55)
const ROOTS = Array.from({ length: 12 }, (_, i) => i)

describe('voicing table coverage', () => {
  it('every chord tone of every nature has at least one voicing shell with the lead on it', () => {
    const gaps: string[] = []
    for (const chord of BARBERSHOP_CHORDS) {
      const shells = VOICINGS_BY_CHORD[chord.id] ?? []
      for (const role of Object.keys(chord.offsets).map(Number) as ChordToneRole[]) {
        if (!shells.some((v) => voicingFitsLead(v, role))) gaps.push(`${chord.id} lead-on-${role}`)
      }
    }
    expect(gaps).toEqual([])
  })

  it('extended table keeps every core shell first, in order', () => {
    for (const [id, core] of Object.entries(VOICINGS_CORE)) {
      expect(VOICINGS_BY_CHORD[id]!.slice(0, core.length), id).toEqual(core)
    }
  })

  it('shells only use roles the chord has, with no repeated shell', () => {
    for (const chord of BARBERSHOP_CHORDS) {
      const shells = VOICINGS_BY_CHORD[chord.id] ?? []
      expect(new Set(shells).size, chord.id).toBe(shells.length)
      for (const v of shells) {
        for (const ch of v) {
          expect(chord.offsets[Number(ch) as ChordToneRole], `${chord.id} ${v}`).toBeDefined()
        }
      }
    }
  })

  it('every shell places legally for every lead tone in the singable lead range', () => {
    const bad: string[] = []
    for (const chord of BARBERSHOP_CHORDS) {
      for (const rootPc of ROOTS) {
        for (const lead of LEAD_RANGE) {
          for (const v of VOICINGS_BY_CHORD[chord.id] ?? []) {
            const role = Number(v[2]) as ChordToneRole
            const off = chord.offsets[role]!
            if ((((rootPc + off - lead) % 12) + 12) % 12 !== 0) continue
            const p = placeVoicingConcert({ chord, rootPc, leadMidi: lead, voicing: v })
            if (p && !ttbbPartsDistinct(p)) bad.push(`${chord.id}/${rootPc}/${v}/L${lead}`)
          }
        }
      }
    }
    expect(bad).toEqual([])
  })
})

describe('register variants', () => {
  const chord = BARBERSHOP_CHORDS.find((c) => c.id === 'seventh')!
  const base = { chord, rootPc: 7, leadMidi: 62, voicing: '5713' }

  it('closed matches placeVoicingConcert; spread matches spread: true', () => {
    expect(placeVoicingConcertRegister({ ...base, register: 'closed' })).toEqual(
      placeVoicingConcert(base),
    )
    expect(placeVoicingConcertRegister({ ...base, register: 'spread' })).toEqual(
      placeVoicingConcert({ ...base, spread: true }),
    )
  })

  it('octave registers move only the intended voices and keep lead locked', () => {
    const closed = placeVoicingConcertRegister({ ...base, register: 'closed' })!
    const lowBass = placeVoicingConcertRegister({ ...base, register: 'lowBass' })!
    const lowPair = placeVoicingConcertRegister({ ...base, register: 'lowPair' })!
    const highTenor = placeVoicingConcertRegister({ ...base, register: 'highTenor' })!
    expect(lowBass).toEqual({ ...closed, bass: closed.bass - 12 })
    expect(lowPair).toEqual({ ...closed, bass: closed.bass - 12, bari: closed.bari - 12 })
    expect(highTenor).toEqual({ ...closed, tenor: closed.tenor + 12 })
    for (const p of [lowBass, lowPair, highTenor]) {
      expect(p.lead).toBe(closed.lead)
      expect(ttbbPartsDistinct(p)).toBe(true)
    }
  })

  it('refuses shifts past the absolute bass floor / tenor ceiling', () => {
    expect(shiftRegister({ bass: 40, bari: 50, lead: 55, tenor: 62 }, 'lowBass')).toBeNull()
    expect(shiftRegister({ bass: 48, bari: 55, lead: 60, tenor: 80 }, 'highTenor')).toBeNull()
  })
})

describe('Tag range preset', () => {
  /** Chords that actually appear under melody tones (not the exotic ones). */
  const COMMON = ['major', 'minor', 'seventh', 'm7', 'sixth', 'dim7'] as const

  function fitCount(profile: ReturnType<typeof voicingProfileTtbb>): {
    total: number
    fit: number
    misses: string[]
  } {
    let total = 0
    let fit = 0
    const misses: string[] = []
    for (const id of COMMON) {
      const chord = BARBERSHOP_CHORDS.find((c) => c.id === id)!
      for (const rootPc of ROOTS) {
        for (const lead of FIT_LEADS) {
          const role = (Object.entries(chord.offsets).find(
            ([, off]) => (((rootPc + off! - lead) % 12) + 12) % 12 === 0,
          )?.[0]) as string | undefined
          if (role == null) continue
          total++
          const shells = (VOICINGS_BY_CHORD[id] ?? []).filter((v) => voicingFitsLead(v, Number(role) as ChordToneRole))
          const ok = shells.some((v) =>
            VOICING_REGISTERS.some((register: VoicingRegister) => {
              const p = placeVoicingConcertRegister({ chord, rootPc, leadMidi: lead, voicing: v, register })
              return p != null && midiFitsPartBands(p, profile)
            }),
          )
          if (ok) fit++
          else misses.push(`${id}/root${rootPc}/L${lead}`)
        }
      }
    }
    return { total, fit, misses }
  }

  it('fits strictly more melody situations than the default TTBB bands', () => {
    const ttbb = fitCount(voicingProfileTtbb())
    const tag = fitCount(voicingProfileTag())
    expect(tag.fit).toBeGreaterThan(ttbb.fit)
  })

  it('leaves no common lead tone in the singable range without an inversion', () => {
    const { total, fit, misses } = fitCount(voicingProfileTag())
    expect(fit, `${total - fit} of ${total} combos have nothing in range: ${misses.join(', ')}`).toBe(total)
  })
})
