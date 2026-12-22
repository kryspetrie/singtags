/**
 * Document snapshots for Tag Studio undo/redo.
 * Transient view chrome (scroll, zoom, playhead, mode) is excluded so undoing
 * does not jump the viewport. Sheet engraving / mark layout is included.
 *
 * Legacy stacks may omit `sheetEngraving`; apply then keeps the live view
 * engraving (must not wipe modern format tweaks).
 */
import type {
  PianoSoundEngineId,
} from '../../audio/pianoSamples'
import type {
  HarmonySketchSpan,
  TagRollClefFamily,
  TagRollExpression,
  TagRollKeyMarker,
  TagRollMelodyPass,
  TagRollNote,
  TagRollPart,
  TagRollPartMix,
  TagRollProject,
  TagRollSoundEnvelope,
  TagRollSoundEnvelopes,
  TagRollSwing,
  TagRollTempoMarker,
  TagRollTimeSignature,
  TagRollTuplet,
} from './types'
import { TAG_ROLL_DEFAULT_CLEF_FAMILY, TAG_ROLL_DEFAULT_SOUND_ENVELOPE } from './types'
import {
  cloneSoundEnvelopes,
  normalizeSoundEnvelopes,
  soundEnvelopeForEngine,
} from './soundEnvelope'
import { TAG_ROLL_DEFAULT_SWING } from './swingMap'
import { syncProjectMix } from './mix'
import {
  applySheetEngravingToView,
  captureSheetEngraving,
  type SheetEngravingSnapshot,
} from './sheetEngravingHistory'

export const TAG_ROLL_HISTORY_LIMIT = 80

export type TagRollDocumentSnapshot = {
  title: string
  subtitle: string
  composer: string
  arranger: string
  sheetNote: string
  bpm: number
  snapTicks: number
  lengthTicks: number
  timeSignature: TagRollTimeSignature
  tempoMarkers: TagRollTempoMarker[]
  keyMarkers: TagRollKeyMarker[]
  expressions: TagRollExpression[]
  soundEngine: PianoSoundEngineId
  pitchPipeSoundId: string
  soundfontId: TagRollProject['soundfontId']
  soundfontPatch: TagRollProject['soundfontPatch']
  blowPitchEnabled: boolean
  blowPitchMidi: number | null
  leadInMeasureEnabled: boolean
  metronomeEnabled: boolean
  metronomeSwing: boolean
  swing: TagRollSwing
  midiBakeSwing: boolean
  soundEnvelope: TagRollSoundEnvelope
  soundEnvelopes?: TagRollSoundEnvelopes
  tonality: number
  tonalityMode: 'major' | 'minor'
  preferFlats: boolean
  clefFamily: TagRollClefFamily
  parts: TagRollPart[]
  mix: TagRollPartMix[]
  notes: TagRollNote[]
  tuplets: TagRollTuplet[]
  melodyPasses: TagRollMelodyPass[]
  harmonySketch: HarmonySketchSpan[]
  localEntryId: string | null
  /** Sheet engraving + mark/measure layout (optional on legacy stacks). */
  sheetEngraving?: SheetEngravingSnapshot
}

export function captureDocumentSnapshot(p: TagRollProject): TagRollDocumentSnapshot {
  return {
    title: p.title,
    subtitle: p.subtitle ?? '',
    composer: p.composer ?? '',
    arranger: p.arranger ?? '',
    sheetNote: p.sheetNote ?? '',
    bpm: p.bpm,
    snapTicks: p.snapTicks,
    lengthTicks: p.lengthTicks,
    timeSignature: { ...p.timeSignature },
    tempoMarkers: p.tempoMarkers.map((m) => ({ ...m })),
    keyMarkers: (p.keyMarkers ?? []).map((m) => ({ ...m })),
    expressions: p.expressions.map((e) => ({ ...e })),
    soundEngine: p.soundEngine,
    pitchPipeSoundId: p.pitchPipeSoundId,
    soundfontId: p.soundfontId,
    soundfontPatch: { ...(p.soundfontPatch ?? { bankMSB: 0, bankLSB: 0, program: 0 }) },
    blowPitchEnabled: !!p.blowPitchEnabled,
    blowPitchMidi:
      p.blowPitchMidi != null && Number.isFinite(p.blowPitchMidi)
        ? Math.round(p.blowPitchMidi)
        : null,
    leadInMeasureEnabled: !!p.leadInMeasureEnabled,
    metronomeEnabled: !!p.metronomeEnabled,
    metronomeSwing: p.metronomeSwing !== false,
    swing: { ...(p.swing ?? TAG_ROLL_DEFAULT_SWING) },
    midiBakeSwing: p.midiBakeSwing !== false,
    soundEnvelope: { ...p.soundEnvelope },
    soundEnvelopes: cloneSoundEnvelopes(
      p.soundEnvelopes ?? normalizeSoundEnvelopes(undefined, p.soundEnvelope),
    ),
    tonality: p.tonality,
    tonalityMode: p.tonalityMode ?? 'major',
    preferFlats: p.preferFlats,
    clefFamily: p.clefFamily ?? TAG_ROLL_DEFAULT_CLEF_FAMILY,
    parts: p.parts.map((x) => ({ ...x })),
    mix: (p.mix ?? []).map((m) => ({ ...m })),
    notes: p.notes.map((n) => ({ ...n })),
    tuplets: (p.tuplets ?? []).map((t) => ({ ...t })),
    melodyPasses: (p.melodyPasses ?? []).map((l) => ({ ...l })),
    harmonySketch: (p.harmonySketch ?? []).map((s) => ({ ...s })),
    localEntryId: p.localEntryId,
    sheetEngraving: captureSheetEngraving(p.view),
  }
}

export function applyDocumentSnapshot(
  p: TagRollProject,
  snap: TagRollDocumentSnapshot,
): TagRollProject {
  const bpm = snap.bpm
  const timeSignature = snap.timeSignature
    ? { ...snap.timeSignature }
    : { numerator: 4, denominator: 4 }
  const tempoMarkers =
    snap.tempoMarkers?.length
      ? snap.tempoMarkers.map((m) => ({ ...m }))
      : [{ id: 'trt-legacy', tick: 0, bpm }]
  const keyMarkers =
    snap.keyMarkers?.length
      ? snap.keyMarkers.map((m) => ({ ...m }))
      : [
          {
            id: 'trk-legacy',
            tick: 0,
            tonality: snap.tonality,
            tonalityMode: snap.tonalityMode ?? 'major',
            preferFlats: snap.preferFlats,
          },
        ]
  const expressions = snap.expressions?.map((e) => ({ ...e })) ?? []
  const parts = snap.parts.map((x) => ({ ...x }))
  const view = applySheetEngravingToView(p.view, snap.sheetEngraving)
  const soundEnvelopes = normalizeSoundEnvelopes(snap.soundEnvelopes, snap.soundEnvelope)
  return {
    ...p,
    title: snap.title,
    subtitle: snap.subtitle ?? '',
    composer: snap.composer ?? '',
    arranger: snap.arranger ?? '',
    sheetNote: snap.sheetNote ?? '',
    bpm,
    snapTicks: snap.snapTicks,
    lengthTicks: snap.lengthTicks,
    timeSignature,
    tempoMarkers,
    keyMarkers,
    expressions,
    soundEngine: snap.soundEngine,
    pitchPipeSoundId: snap.pitchPipeSoundId || 'mellow',
    soundfontId: snap.soundfontId ?? p.soundfontId,
    soundfontPatch: snap.soundfontPatch
      ? { ...snap.soundfontPatch }
      : { ...(p.soundfontPatch ?? { bankMSB: 0, bankLSB: 0, program: 0 }) },
    blowPitchEnabled: !!snap.blowPitchEnabled,
    blowPitchMidi:
      snap.blowPitchMidi != null && Number.isFinite(snap.blowPitchMidi)
        ? Math.round(snap.blowPitchMidi)
        : null,
    leadInMeasureEnabled: !!snap.leadInMeasureEnabled,
    metronomeEnabled: !!snap.metronomeEnabled,
    metronomeSwing: snap.metronomeSwing !== false,
    swing: snap.swing ? { ...snap.swing } : { ...TAG_ROLL_DEFAULT_SWING },
    midiBakeSwing: snap.midiBakeSwing !== false,
    soundEnvelopes,
    soundEnvelope: {
      ...soundEnvelopeForEngine(
        soundEnvelopes,
        snap.soundEngine,
        snap.soundEnvelope ?? TAG_ROLL_DEFAULT_SOUND_ENVELOPE,
      ),
    },
    tonality: snap.tonality,
    tonalityMode: snap.tonalityMode ?? 'major',
    preferFlats: snap.preferFlats,
    clefFamily: snap.clefFamily ?? TAG_ROLL_DEFAULT_CLEF_FAMILY,
    parts,
    mix: syncProjectMix(parts, snap.mix),
    notes: snap.notes.map((n) => ({ ...n })),
    tuplets: (snap.tuplets ?? []).map((t) => ({ ...t })),
    melodyPasses: (snap.melodyPasses ?? []).map((l) => ({ ...l })),
    harmonySketch: (snap.harmonySketch ?? []).map((s) => ({ ...s })),
    localEntryId: snap.localEntryId,
    view,
    updatedAt: Date.now(),
  }
}

export function snapshotsEqual(
  a: TagRollDocumentSnapshot,
  b: TagRollDocumentSnapshot,
): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

export type TagRollHistoryRecord = {
  projectId: string
  undo: TagRollDocumentSnapshot[]
  redo: TagRollDocumentSnapshot[]
  updatedAt: number
}

export function pushUndoStack(
  undo: TagRollDocumentSnapshot[],
  snap: TagRollDocumentSnapshot,
  limit = TAG_ROLL_HISTORY_LIMIT,
): TagRollDocumentSnapshot[] {
  const last = undo[undo.length - 1]
  if (last && snapshotsEqual(last, snap)) return undo
  const next = [...undo, snap]
  if (next.length > limit) return next.slice(next.length - limit)
  return next
}
