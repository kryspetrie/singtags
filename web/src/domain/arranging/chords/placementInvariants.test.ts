/**
 * @vitest-environment node
 */
import { describe, expect, it } from 'vitest'
import {
  BARBERSHOP_CHORDS,
  settleDistinctTtbb,
  ttbbPartsDistinct,
  VOICINGS_EXTENDED_BY_CHORD,
  voicingFitsLead,
  type ChordToneRole,
} from './chords'
import {
  placeVoicingConcertRegister,
  REGISTER_BASS_FLOOR,
  REGISTER_TENOR_CEIL,
  VOICING_REGISTERS,
} from './register'

/**
 * Brute-force invariants over every nature x root x lead x shell x register, so a new
 * shell or register can never emit an illegal stack (unisons, crossed voices, off-range).
 */
describe('placement invariants (all natures, roots, leads D3–G4, shells, registers)', () => {
  const leads = Array.from({ length: 68 - 50 }, (_, i) => 50 + i)
  let placed = 0
  const bad: string[] = []

  for (const chord of BARBERSHOP_CHORDS) {
    for (let rootPc = 0; rootPc < 12; rootPc++) {
      for (const lead of leads) {
        const role = (Object.entries(chord.offsets).find(
          ([, off]) => (((rootPc + off! - lead) % 12) + 12) % 12 === 0,
        )?.[0]) as string | undefined
        if (role == null) continue
        for (const v of VOICINGS_EXTENDED_BY_CHORD[chord.id] ?? []) {
          if (!voicingFitsLead(v, Number(role) as ChordToneRole)) continue
          for (const register of VOICING_REGISTERS) {
            const p = placeVoicingConcertRegister({ chord, rootPc, leadMidi: lead, voicing: v, register })
            if (!p) continue
            placed++
            const tag = `${chord.id}/${rootPc}/L${lead}/${v}/${register}`
            if (p.lead !== lead) bad.push(`${tag} lead moved to ${p.lead}`)
            else if (!ttbbPartsDistinct(p)) bad.push(`${tag} unison ${JSON.stringify(p)}`)
            else if (p.tenor <= p.lead) bad.push(`${tag} tenor not above lead`)
            else if (p.bass >= p.bari || p.bass >= p.lead) bad.push(`${tag} bass not lowest ${JSON.stringify(p)}`)
            else if (p.bass < REGISTER_BASS_FLOOR && register !== 'closed' && register !== 'spread')
              bad.push(`${tag} bass below floor ${p.bass}`)
            else if (p.tenor > REGISTER_TENOR_CEIL && register !== 'closed' && register !== 'spread')
              bad.push(`${tag} tenor above ceiling ${p.tenor}`)
          }
        }
      }
    }
  }

  it('exercises a meaningful number of placements', () => {
    expect(placed).toBeGreaterThan(5000)
  })

  it('never emits an illegal stack', () => {
    expect(bad.slice(0, 15)).toEqual([])
  })
})

describe('settleDistinctTtbb edge cases', () => {
  it('leaves an already-legal stack alone', () => {
    const legal = { bass: 48, bari: 55, lead: 60, tenor: 64 }
    expect(settleDistinctTtbb(legal)).toEqual(legal)
  })

  it('gives up (null) rather than force an illegal stack when octave moves cannot split a unison', () => {
    expect(settleDistinctTtbb({ bass: 48, bari: 60, lead: 60, tenor: 64 })).toBeNull()
  })

  it('splits a bari/lead unison by octave without moving the lead when there is room', () => {
    const out = settleDistinctTtbb({ bass: 40, bari: 60, lead: 60, tenor: 64 })
    expect(out).not.toBeNull()
    expect(out!.lead).toBe(60)
    expect(ttbbPartsDistinct(out!)).toBe(true)
  })

  it('lifts a tenor that sits at or below the lead', () => {
    const out = settleDistinctTtbb({ bass: 48, bari: 55, lead: 67, tenor: 62 })
    expect(out!.tenor).toBeGreaterThan(67)
    expect(out!.tenor - 67).toBeLessThanOrEqual(12)
  })

  it('handles extreme low and high leads without throwing', () => {
    for (const lead of [40, 45, 50, 72, 79, 84]) {
      const out = settleDistinctTtbb({ bass: lead - 12, bari: lead - 5, lead, tenor: lead + 4 })
      if (out) {
        expect(out.lead).toBe(lead)
        expect(ttbbPartsDistinct(out)).toBe(true)
      }
    }
  })
})
