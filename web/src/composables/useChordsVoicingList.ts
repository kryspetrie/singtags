/**
 * Inversion / register candidates for the Chords dock — which catalog shells fit the
 * melody (and the Ranges bands), what each register sounds like, and the Hear-alternates queue.
 * Pure derivations over the panel's refs; the panel keeps ownership of selection state.
 */
import { computed, type ComputedRef, type Ref } from 'vue'
import { midiFitsPartBands, type VoicingProfile } from '../domain/arranging/voicingProfile'
import {
  VOICING_REGISTERS,
  VOICING_REGISTER_LABEL,
  VOICING_REGISTER_TITLE,
} from '../domain/arranging/chords/register'
import {
  orderVoicingsClosedHighRing,
  placeVoicingConcert,
  VOICINGS_BY_CHORD,
  voicingFitsLead,
  type BarbershopChordNature,
  type ChordToneRole,
  type VoicingPitches,
  type VoicingRegister,
} from '../lib/tagRoll/harmonizer/chords'
import {
  voicingDisplayLabel,
  voicingRoleStack,
  voicingRoleStackTitle,
} from '../lib/tagRoll/harmonizer/inversionLabel'
import type { TagRollClefFamily, TagRollMidiGroup, TagRollNote } from '../lib/tagRoll/types'

export type RegisterOption = {
  id: VoicingRegister
  label: string
  title: string
  /** Sounds different from Closed and (with Ranges on) fits the bands. */
  available: boolean
}

export type AlternateItem = { voicing: string; register: VoicingRegister }

export function pitchSignature(p: VoicingPitches | null): string | null {
  return p ? `${p.bass}.${p.bari}.${p.lead}.${p.tenor}` : null
}

export function useChordsVoicingList(deps: {
  selectedChord: ComputedRef<BarbershopChordNature | null>
  rootPc: ComputedRef<number>
  melodyNote: ComputedRef<TagRollNote | null>
  leadRole: ComputedRef<ChordToneRole | null>
  clefFamily: () => TagRollClefFamily
  melodyStaff: () => TagRollMidiGroup
  register: Ref<VoicingRegister>
  voicing: Ref<string | null>
  /** Ranges switch on and a profile exists → shells must fit the part bands. */
  rangeProfile: () => VoicingProfile | null
}) {
  /** Concert pitches for a catalog voicing + register under the current chord / lead. */
  function placeFor(v: string, register: VoicingRegister): VoicingPitches | null {
    const chord = deps.selectedChord.value
    const mel = deps.melodyNote.value
    if (!chord || !mel) return null
    return placeVoicingConcert({
      chord,
      rootPc: deps.rootPc.value,
      leadMidi: mel.midi,
      voicing: v,
      register,
      clefFamily: deps.clefFamily(),
      melodyStaff: deps.melodyStaff(),
    })
  }

  function fitsProfile(p: VoicingPitches | null): boolean {
    const profile = deps.rangeProfile()
    if (!profile) return p != null
    return p != null && midiFitsPartBands(p, profile)
  }

  const availableVoicings = computed((): string[] => {
    const chord = deps.selectedChord.value
    const role = deps.leadRole.value
    const mel = deps.melodyNote.value
    if (!chord || role == null || !mel) return []
    const reg = deps.register.value
    let out = (VOICINGS_BY_CHORD[chord.id] ?? []).filter((v) => voicingFitsLead(v, role))
    if (deps.rangeProfile()) out = out.filter((v) => fitsProfile(placeFor(v, reg)))
    // Prefer closed / high-ring shells in the inversion strip and as the default.
    const ordered = orderVoicingsClosedHighRing({
      chord,
      rootPc: deps.rootPc.value,
      leadMidi: mel.midi,
      voicings: out,
      spread: reg === 'spread',
      clefFamily: deps.clefFamily(),
      melodyStaff: deps.melodyStaff(),
    })
    // Different catalog strings can land on the same four notes — list each sound once.
    const seen = new Set<string>()
    return ordered.filter((v) => {
      const sig = pitchSignature(placeFor(v, reg))
      if (sig == null) return true
      if (seen.has(sig)) return false
      seen.add(sig)
      return true
    })
  })

  /**
   * A register is offered when it sounds different from Closed for the selected inversion
   * (or any fitting inversion) and — with Ranges on — fits the bands.
   */
  const registerOptions = computed((): RegisterOption[] => {
    const fitting = (): string[] => {
      const chord = deps.selectedChord.value
      const role = deps.leadRole.value
      if (!chord || role == null) return []
      return (VOICINGS_BY_CHORD[chord.id] ?? []).filter((v) => voicingFitsLead(v, role))
    }
    const list = deps.voicing.value ? [deps.voicing.value] : fitting()
    return VOICING_REGISTERS.map((id) => {
      const current = deps.register.value === id
      const available =
        id === 'closed' ||
        current ||
        list.some((v) => {
          const placed = placeFor(v, id)
          if (!placed) return false
          if (pitchSignature(placed) === pitchSignature(placeFor(v, 'closed'))) return false
          return fitsProfile(placed)
        })
      return { id, label: VOICING_REGISTER_LABEL[id], title: VOICING_REGISTER_TITLE[id], available }
    })
  })

  /** Next register (wrapping) that sounds different — for the W key; null when none. */
  function nextRegister(): VoicingRegister | null {
    const opts = registerOptions.value
    const at = opts.findIndex((o) => o.id === deps.register.value)
    for (let step = 1; step <= opts.length; step++) {
      const o = opts[(at + step) % opts.length]!
      if (o.available && o.id !== deps.register.value) return o.id
    }
    return null
  }

  /** Harmonize voicing chips — MuseScore-style TTBB role stack (T / L / Br / Bs). */
  const voicingChips = computed(() =>
    availableVoicings.value.map((v) => ({
      v,
      stack: voicingRoleStack(v),
      title: voicingRoleStackTitle(v),
      aria: voicingDisplayLabel(v),
    })),
  )

  /**
   * Hear-alternates queue: best closed shells, a couple spread, then the first
   * shell in each octave register — repeats (same four notes) skipped.
   */
  function alternatesQueue(): AlternateItem[] {
    const chord = deps.selectedChord.value
    const mel = deps.melodyNote.value
    const role = deps.leadRole.value
    if (!chord || !mel || role == null) return []
    const fitting = (VOICINGS_BY_CHORD[chord.id] ?? []).filter((v) => voicingFitsLead(v, role))
    if (!fitting.length) return []
    const order = (spread: boolean): string[] =>
      orderVoicingsClosedHighRing({
        chord,
        rootPc: deps.rootPc.value,
        leadMidi: mel.midi,
        voicings: fitting,
        spread,
        clefFamily: deps.clefFamily(),
        melodyStaff: deps.melodyStaff(),
      })
    const closed = order(false)
    const candidates: AlternateItem[] = [
      ...closed.slice(0, 4).map((voicing) => ({ voicing, register: 'closed' as const })),
      ...order(true)
        .slice(0, 2)
        .map((voicing) => ({ voicing, register: 'spread' as const })),
    ]
    for (const register of VOICING_REGISTERS) {
      if (register === 'closed' || register === 'spread') continue
      const voicing = closed.find((v) => placeFor(v, register) != null)
      if (voicing) candidates.push({ voicing, register })
    }
    const heard = new Set<string>()
    return candidates.filter((c) => {
      const placed = placeFor(c.voicing, c.register)
      const sig = pitchSignature(placed)
      if (sig == null) return true
      if (heard.has(sig)) return false
      heard.add(sig)
      return true
    })
  }

  return {
    availableVoicings,
    registerOptions,
    nextRegister,
    voicingChips,
    alternatesQueue,
    placeFor,
  }
}
