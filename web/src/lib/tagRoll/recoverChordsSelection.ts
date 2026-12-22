/**
 * Recover Harmonize panel selection from the Sketch map and/or sounding TTBB.
 */
import {
  BARBERSHOP_CHORDS,
  leadRoleInChord,
  placeVoicingConcert,
  VOICINGS_BY_CHORD,
  voicingFitsLead,
  type VoicingPitches,
  type VoicingRegister,
} from './harmonizer/chords'
import { VOICING_REGISTERS } from '../../domain/arranging/chords/register'
import { identifyNatureFromMidi } from '../../domain/arranging/chordNatureIdentify'
import { DEFAULT_CONTEST_PROFILE, type TonalityMode } from '../../domain/arranging/types'
import { isBlankSketchQuality, natureToSketchQuality, sketchSpanAtTick } from './harmonySketch'
import { hearStackNotesAtTick } from './notesAtTick'
import type { HarmonySketchQuality, HarmonySketchSpan, TagRollClefFamily, TagRollMidiGroup, TagRollNote, TagRollPart } from './types'

export type RecoveredChordsSelection = {
  rootPc: number
  natureId: string
  quality: HarmonySketchQuality
  /** Catalogue voicing string when a full stack was matched; null for sketch-only. */
  voicing: string | null
  spread: boolean
  /** Register variant that reproduces the sounding stack (spread ⇒ 'spread'). */
  register: VoicingRegister
  /** Human label for the Sketch chip. */
  label: string
  source: 'stack' | 'sketch'
}

function midiMatchScore(
  placed: VoicingPitches,
  heard: Partial<VoicingPitches> & { lead: number },
): number {
  let score = 0
  for (const part of ['bass', 'bari', 'tenor'] as const) {
    const want = heard[part]
    if (want == null) continue
    const got = placed[part]
    if (got === want) score += 1.2
    else if (((got % 12) + 12) % 12 === ((want % 12) + 12) % 12) score += 0.45
  }
  if (placed.lead === heard.lead) score += 0.5
  return score
}

function stackMidiAtTick(opts: {
  notes: readonly TagRollNote[]
  parts: readonly TagRollPart[]
  tick: number
  leadMidi: number
}): (Partial<VoicingPitches> & { lead: number }) | null {
  const byName = new Map(opts.parts.map((p) => [p.name, p.id]))
  const at = hearStackNotesAtTick(opts.notes, opts.tick)
  const midiOf = (name: string): number | undefined => {
    const id = byName.get(name)
    if (!id) return undefined
    return at.find((n) => n.partId === id)?.midi
  }
  const tenor = midiOf('Tenor')
  const bari = midiOf('Bari')
  const bass = midiOf('Bass')
  if (tenor == null || bari == null || bass == null) return null
  return { tenor, bari, bass, lead: opts.leadMidi }
}

/**
 * Match sounding concert MIDI to catalogue voicing + spread (TTBB-aware).
 */
export function matchConcertStackVoicing(opts: {
  midi: Partial<VoicingPitches> & { lead: number }
  rootPc: number
  natureId: string
  clefFamily?: TagRollClefFamily
  melodyStaff?: TagRollMidiGroup
}): { voicing: string; spread: boolean; register: VoicingRegister; score: number } | null {
  const chord = BARBERSHOP_CHORDS.find((c) => c.id === opts.natureId)
  if (!chord) return null
  const role = leadRoleInChord(chord, opts.rootPc, opts.midi.lead)
  if (role == null) return null
  let best: { voicing: string; spread: boolean; register: VoicingRegister; score: number } | null =
    null
  for (const voicing of VOICINGS_BY_CHORD[opts.natureId] ?? []) {
    if (!voicingFitsLead(voicing, role)) continue
    for (const register of VOICING_REGISTERS) {
      const spread = register === 'spread'
      const placed = placeVoicingConcert({
        chord,
        rootPc: opts.rootPc,
        leadMidi: opts.midi.lead,
        voicing,
        register,
        clefFamily: opts.clefFamily ?? 'ttbb',
        melodyStaff: opts.melodyStaff ?? 'upper',
      })
      if (!placed) continue
      const score = midiMatchScore(placed, opts.midi)
      // Prefer closed (earlier register) when settle collapses to the same concert MIDI.
      if (!best || score > best.score) {
        best = { voicing, spread, register, score }
      }
    }
  }
  return best && best.score >= 2.5 ? best : null
}

/**
 * Prefer a realized TTBB stack; else a locked Sketch span; else null.
 * Sounding notes win when they disagree with Sketch.
 */
export function recoverChordsSelection(opts: {
  notes: readonly TagRollNote[]
  parts: readonly TagRollPart[]
  sketch: readonly HarmonySketchSpan[]
  tick: number
  leadMidi: number
  preferFlats: boolean
  clefFamily?: TagRollClefFamily
  melodyStaff?: TagRollMidiGroup
  pcName: (pc: number, flats: boolean) => string
  tonality?: number
  mode?: TonalityMode
}): RecoveredChordsSelection | null {
  const stackMidi = stackMidiAtTick(opts)
  const span = sketchSpanAtTick(opts.sketch, opts.tick)
  // Blank placeholders are timing-only — treat as empty for Harmonize recover.
  const locked =
    span?.locked && !isBlankSketchQuality(span.quality) ? span : null

  if (stackMidi) {
    // Identify from the sounding notes first. Sketch is only a fallback when
    // the stack does not match a catalogue chord.
    let best: {
      natureId: string
      rootPc: number
      voicing: string
      spread: boolean
      register: VoicingRegister
      score: number
    } | null = null
    for (const chord of BARBERSHOP_CHORDS) {
      for (let rootPc = 0; rootPc < 12; rootPc++) {
        const matched = matchConcertStackVoicing({
          midi: stackMidi,
          rootPc,
          natureId: chord.id,
          clefFamily: opts.clefFamily,
          melodyStaff: opts.melodyStaff,
        })
        if (!matched) continue
        if (!best || matched.score > best.score) {
          best = {
            natureId: chord.id,
            rootPc,
            voicing: matched.voicing,
            spread: matched.spread,
            register: matched.register,
            score: matched.score,
          }
        }
      }
    }
    if (best && best.score >= 3.2) {
      const chord = BARBERSHOP_CHORDS.find((c) => c.id === best!.natureId)
      return {
        rootPc: best.rootPc,
        natureId: best.natureId,
        quality: natureToSketchQuality(best.natureId),
        voicing: best.voicing,
        spread: best.spread,
        register: best.register,
        label: `${opts.pcName(best.rootPc, opts.preferFlats)}${chord?.notation || ''}`,
        source: 'stack',
      }
    }

    // Catalogue placement missed (hand-entered / imported MIDI). Still name the
    // sounding stack so the dock starts from the notes, not a disagreeing Sketch.
    const identified = identifyNatureFromMidi({
      midi: stackMidi,
      profile: DEFAULT_CONTEST_PROFILE,
      tonality: opts.tonality ?? 0,
      mode: opts.mode ?? 'major',
    })
    if (identified) {
      const natureId = identified.natureId
      const chord = BARBERSHOP_CHORDS.find((c) => c.id === natureId)
      const matched = matchConcertStackVoicing({
        midi: stackMidi,
        rootPc: identified.rootPc,
        natureId,
        clefFamily: opts.clefFamily,
        melodyStaff: opts.melodyStaff,
      })
      return {
        rootPc: identified.rootPc,
        natureId,
        quality: natureToSketchQuality(natureId),
        voicing: matched?.voicing ?? identified.voicing ?? null,
        spread: matched?.spread ?? false,
        register: matched?.register ?? 'closed',
        label: `${opts.pcName(identified.rootPc, opts.preferFlats)}${chord?.notation || ''}`,
        source: 'stack',
      }
    }
  }

  if (locked) {
    const natureId = BARBERSHOP_CHORDS.some((c) => c.id === locked.quality)
      ? locked.quality
      : 'major'
    const chord = BARBERSHOP_CHORDS.find((c) => c.id === natureId)
    return {
      rootPc: locked.rootPc,
      natureId,
      quality: natureToSketchQuality(natureId),
      voicing: null,
      spread: false,
      register: 'closed',
      label: `${opts.pcName(locked.rootPc, opts.preferFlats)}${chord?.notation || ''}`,
      source: 'sketch',
    }
  }

  return null
}
