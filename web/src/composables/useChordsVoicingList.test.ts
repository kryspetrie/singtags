/**
 * @vitest-environment node
 */
import { computed, ref } from 'vue'
import { describe, expect, it } from 'vitest'
import { voicingProfileTag, voicingProfileTtbb } from '../domain/arranging/voicingProfile'
import {
  BARBERSHOP_CHORDS,
  leadRoleInChord,
  type VoicingRegister,
} from '../lib/tagRoll/harmonizer/chords'
import type { TagRollNote } from '../lib/tagRoll/types'
import { useChordsVoicingList } from './useChordsVoicingList'

function setup(opts: {
  chordId: string
  rootPc: number
  leadMidi: number
  profile?: ReturnType<typeof voicingProfileTtbb> | null
  register?: VoicingRegister
}) {
  const chord = BARBERSHOP_CHORDS.find((c) => c.id === opts.chordId)!
  const register = ref<VoicingRegister>(opts.register ?? 'closed')
  const voicing = ref<string | null>(null)
  const melodyNote = computed(() => ({ id: 'm', midi: opts.leadMidi }) as TagRollNote)
  const rootPc = computed(() => opts.rootPc)
  const list = useChordsVoicingList({
    selectedChord: computed(() => chord),
    rootPc,
    melodyNote,
    leadRole: computed(() => leadRoleInChord(chord, opts.rootPc, opts.leadMidi)),
    clefFamily: () => 'ttbb',
    melodyStaff: () => 'upper',
    register,
    voicing,
    rangeProfile: () => opts.profile ?? null,
  })
  return { ...list, register, voicing }
}

describe('useChordsVoicingList', () => {
  it('lists inversions for a lead that the original table never covered (C+ over its 3rd)', () => {
    const { availableVoicings } = setup({ chordId: 'aug', rootPc: 0, leadMidi: 64 })
    expect(availableVoicings.value.length).toBeGreaterThan(0)
  })

  it('offers register options only when they sound different from Closed', () => {
    const { registerOptions } = setup({ chordId: 'major', rootPc: 0, leadMidi: 60 })
    const byId = Object.fromEntries(registerOptions.value.map((o) => [o.id, o.available]))
    expect(byId.closed).toBe(true)
    expect(byId.lowBass).toBe(true)
    expect(byId.highTenor).toBe(true)
  })

  it('Tag preset keeps a high tag note in range where the TTBB bands do not', () => {
    // G4 lead over a C major shell: default bands (tenor ≤ 77, span ≤ 21) shut most inversions out.
    const base = { chordId: 'major', rootPc: 0, leadMidi: 67 }
    const ttbb = setup({ ...base, profile: voicingProfileTtbb() }).availableVoicings.value
    const tag = setup({ ...base, profile: voicingProfileTag() }).availableVoicings.value
    expect(tag.length).toBeGreaterThanOrEqual(ttbb.length)
    expect(tag.length).toBeGreaterThan(0)
  })

  it('nextRegister cycles to the next different-sounding register', () => {
    const s = setup({ chordId: 'major', rootPc: 0, leadMidi: 60 })
    const next = s.nextRegister()
    expect(next).not.toBeNull()
    expect(next).not.toBe('closed')
  })

  it('alternates queue has no repeated sound and includes an octave register', () => {
    const { alternatesQueue, placeFor } = setup({ chordId: 'seventh', rootPc: 7, leadMidi: 62 })
    const q = alternatesQueue()
    expect(q.length).toBeGreaterThan(1)
    const sigs = q.map((c) => JSON.stringify(placeFor(c.voicing, c.register)))
    expect(new Set(sigs).size).toBe(sigs.length)
    expect(q.some((c) => ['lowBass', 'lowPair', 'highTenor'].includes(c.register))).toBe(true)
  })
})
