/**
 * Apply one Chords-session draft into Sketch / TTBB. Apply-all reuses this
 * so a whole walk pass can land as a single undo step.
 */
import { natureToSketchQuality } from './harmonySketch'
import {
  BARBERSHOP_CHORDS,
  placeVoicingConcert,
  type VoicingRegister,
} from './harmonizer/chords'
import type { ChordsSessionDraft } from './chordsSessionDraft'
import type { TagRollClefFamily, TagRollMidiGroup, TagRollNote } from './types'

export type ChordsSessionApplyStore = {
  commitHarmonizeAtMelody: (opts: {
    melodyNoteId: string
    rootPc: number
    quality: string
    mode: 'chord' | 'chord+stack'
    pitches?: { tenor: number; bari: number; bass: number; lead: number }
    window?: { startTick: number; durationTicks: number }
    spanId?: string
    history?: boolean
  }) => void
  declareHarmonySpan: (opts: {
    startTick: number
    endTick: number
    rootPc: number
    quality: string
    id?: string
    windowKind?: 'melodyNote' | 'detectHole' | 'freeSpan'
    history?: boolean
  }) => string | null
}

export function applyChordsSessionDraft(
  store: ChordsSessionApplyStore,
  draft: ChordsSessionDraft,
  opts: {
    notes: readonly TagRollNote[]
    fallbackMelody: TagRollNote | null
    clefFamily: TagRollClefFamily
    melodyStaff: TagRollMidiGroup
    history: boolean
  },
): void {
  const mel = draft.melodyNoteId
    ? (opts.notes.find((n) => n.id === draft.melodyNoteId) ?? null)
    : opts.fallbackMelody
  const window = {
    startTick: draft.startTick,
    durationTicks: Math.max(1, draft.endTick - draft.startTick),
  }
  if (draft.applyMode === 'stack' && mel && draft.voicing) {
    const chord = BARBERSHOP_CHORDS.find((c) => c.id === draft.natureId)
    const pitches = chord
      ? placeVoicingConcert({
          chord,
          rootPc: draft.rootPc,
          leadMidi: mel.midi,
          voicing: draft.voicing,
          register: draft.register as VoicingRegister,
          clefFamily: opts.clefFamily,
          melodyStaff: opts.melodyStaff,
        })
      : null
    if (pitches) {
      store.commitHarmonizeAtMelody({
        melodyNoteId: mel.id,
        rootPc: draft.rootPc,
        quality: draft.natureId,
        mode: 'chord+stack',
        pitches,
        window,
        spanId: draft.spanId ?? undefined,
        history: opts.history,
      })
      return
    }
  }
  if (mel) {
    store.commitHarmonizeAtMelody({
      melodyNoteId: mel.id,
      rootPc: draft.rootPc,
      quality: draft.natureId,
      mode: 'chord',
      window,
      spanId: draft.spanId ?? undefined,
      history: opts.history,
    })
    return
  }
  store.declareHarmonySpan({
    startTick: draft.startTick,
    endTick: draft.endTick,
    rootPc: draft.rootPc,
    quality: natureToSketchQuality(draft.natureId),
    id: draft.spanId ?? undefined,
    windowKind: 'freeSpan',
    history: opts.history,
  })
}
