/**
 * Normalize / create Tag Roll projects.
 */
import { isPianoSoundEngineId } from '../../audio/pianoSamples'
import {
  isTagRollSoundfontId,
  TAG_ROLL_DEFAULT_SOUNDFONT_ID,
} from '../../audio/soundfonts'
import {
  clampSoundfontPatchToBank,
  normalizeSoundfontPatch,
  TAG_ROLL_DEFAULT_SOUNDFONT_PATCH,
} from '../../audio/soundfontPresets'
import { migratePartHotkey, normalizePartHotkey } from './partHotkeys'
import { syncProjectMix } from './mix'
import { allocatePrefixedId, newTagRollProjectId } from './ids'
import {
  defaultSoundEnvelopes,
  normalizeSoundEnvelopes,
  soundEnvelopeForEngine,
  TAG_ROLL_DEFAULT_SOUND_ENVELOPE,
} from './soundEnvelope'
import { TAG_ROLL_DEFAULT_SWING, normalizeSwing } from './swingMap'
import {
  TAG_ROLL_DEFAULT_BPM,
  TAG_ROLL_DEFAULT_CLEF_FAMILY,
  TAG_ROLL_DEFAULT_LENGTH_TICKS,
  TAG_ROLL_DEFAULT_PARTS,
  TAG_ROLL_DEFAULT_SNAP_TICKS,
  TAG_ROLL_DEFAULT_TIME_SIGNATURE,
  TAG_ROLL_DEFAULT_VIEW,
  TAG_ROLL_MIDI_MAX,
  TAG_ROLL_PPQ,
  TAG_ROLL_SCHEMA,
  type TagRollClefFamily,
  type TagRollExpression,
  type TagRollMelodyPass,
  type TagRollMidiGroup,
  type TagRollNote,
  type TagRollPart,
  type TagRollProject,
  type TagRollTempoMarker,
  type TagRollTuplet,
} from './types'
import { normalizeHarmonySketch } from './harmonySketch'
import { sanitizeNoteTies } from './noteTies'
import { createDefaultKeyMarkers, ensureKeyMarkers, normalizeKeyMarker } from './keyMap'
import {
  createTupletContainer,
  migrateTupletsFromNotes,
  repairOverlappingTuplets,
} from './tupletContainers'
import {
  createDefaultTempoMarkers,
  normalizeExpression,
  normalizeTempoMarker,
  normalizeTimeSignature,
} from './tempoMap'
import { clampSheetMeasureScale } from './sheetFormat'
import {
  normalizeScoreSurface,
  normalizeSheetLayout,
  normalizeSheetChordMarkStyle,
  normalizeSheetStaveGap,
  normalizeSheetLyricOffsets,
  normalizeSheetLyricPartVisible,
  normalizeRoleDisplay,
  normalizeTagRollView,
} from './normalizeView'

export {
  normalizeScoreSurface,
  normalizeSheetLayout,
  normalizeSheetChordMarkStyle,
  normalizeSheetStaveGap,
  normalizeSheetLyricOffsets,
  normalizeSheetLyricPartVisible,
  normalizeRoleDisplay,
  normalizeTagRollView,
}

export {
  clampTagRollMidi,
  ticksToPx,
  pxToTicks,
  midiToY,
  yToMidi,
} from './normalizeCoords'

function clamp(n: number, lo: number, hi: number): number {
  if (!Number.isFinite(n)) return lo
  return Math.max(lo, Math.min(hi, n))
}

function isMidiGroup(v: unknown): v is TagRollMidiGroup {
  return v === 'upper' || v === 'lower' || v === 'solo'
}

export function normalizeClefFamily(v: unknown): TagRollClefFamily {
  return v === 'ssaa' ? 'ssaa' : TAG_ROLL_DEFAULT_CLEF_FAMILY
}

export function normalizeSheetScale(v: unknown, fallback = 1): number {
  return clampSheetMeasureScale(v, fallback)
}

/** Trim and cap free-text metadata fields. */
export function normalizeMetaText(v: unknown, maxLen = 200): string {
  if (typeof v !== 'string') return ''
  return v.trim().slice(0, maxLen)
}

export function normalizeTagRollPart(raw: unknown, fallbackIndex = 0): TagRollPart {
  const d = TAG_ROLL_DEFAULT_PARTS[fallbackIndex % TAG_ROLL_DEFAULT_PARTS.length]!
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const id =
    typeof o.id === 'string' && o.id.trim() ? o.id.trim() : allocatePrefixedId('trp')
  const name =
    typeof o.name === 'string' && o.name.trim() ? o.name.trim() : d.name
  const color =
    typeof o.color === 'string' && o.color.trim() ? o.color.trim() : d.color
  const midiGroup = isMidiGroup(o.midiGroup) ? o.midiGroup : d.midiGroup
  const rawHotkey = typeof o.hotkey === 'string' ? o.hotkey.trim().toLowerCase() : undefined
  const hotkey = normalizePartHotkey(migratePartHotkey(name, rawHotkey))
  return { id, name, color, midiGroup, ...(hotkey ? { hotkey } : {}) }
}

export function normalizeTagRollNote(raw: unknown): TagRollNote | null {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null
  if (!o) return null
  const id = typeof o.id === 'string' && o.id.trim() ? o.id.trim() : null
  const partId = typeof o.partId === 'string' && o.partId.trim() ? o.partId.trim() : null
  if (!id || !partId) return null
  const midi = clamp(Math.round(Number(o.midi)), 0, 127)
  const startTick = Math.max(0, Math.round(Number(o.startTick)) || 0)
  const durationTicks = Math.max(1, Math.round(Number(o.durationTicks)) || TAG_ROLL_DEFAULT_SNAP_TICKS)
  const lyric =
    typeof o.lyric === 'string' && o.lyric.length ? o.lyric : undefined
  const tupletRaw = o.tuplet && typeof o.tuplet === 'object' ? (o.tuplet as Record<string, unknown>) : null
  const tuplet =
    tupletRaw &&
    typeof tupletRaw.groupId === 'string' &&
    tupletRaw.groupId.trim() &&
    Number(tupletRaw.actualNotes) >= 2 &&
    Number(tupletRaw.normalNotes) >= 1
      ? {
          groupId: tupletRaw.groupId.trim(),
          actualNotes: Math.round(Number(tupletRaw.actualNotes)),
          normalNotes: Math.round(Number(tupletRaw.normalNotes)),
        }
      : undefined
  const role =
    o.role === 'pmn' || o.role === 'smn' ? o.role : undefined
  const tieRaw = o.tie && typeof o.tie === 'object' ? (o.tie as Record<string, unknown>) : null
  const toNoteId =
    tieRaw && typeof tieRaw.toNoteId === 'string' && tieRaw.toNoteId.trim()
      ? tieRaw.toNoteId.trim()
      : undefined
  return {
    id,
    partId,
    midi,
    startTick,
    durationTicks,
    ...(lyric != null ? { lyric } : {}),
    ...(role ? { role } : {}),
    ...(tuplet ? { tuplet } : {}),
    ...(toNoteId ? { tie: { toNoteId } } : {}),
  }
}

export function createDefaultTagRollParts(): TagRollPart[] {
  return TAG_ROLL_DEFAULT_PARTS.map((p) => ({
    id: allocatePrefixedId('trp'),
    name: p.name,
    color: p.color,
    midiGroup: p.midiGroup,
    ...(p.hotkey ? { hotkey: p.hotkey } : {}),
  }))
}

export function createEmptyTagRollProject(opts?: { title?: string }): TagRollProject {
  const now = Date.now()
  const parts = createDefaultTagRollParts()
  const lead = parts.find((p) => p.name === 'Lead') ?? parts[0]!
  const bpm = TAG_ROLL_DEFAULT_BPM
  return {
    schema: TAG_ROLL_SCHEMA,
    id: newTagRollProjectId(),
    title: (opts?.title?.trim() || 'Untitled tag').trim() || 'Untitled tag',
    subtitle: '',
    composer: '',
    arranger: '',
    sheetNote: '',
    bpm,
    ppq: TAG_ROLL_PPQ,
    snapTicks: TAG_ROLL_DEFAULT_SNAP_TICKS,
    lengthTicks: TAG_ROLL_DEFAULT_LENGTH_TICKS,
    timeSignature: { ...TAG_ROLL_DEFAULT_TIME_SIGNATURE },
    tempoMarkers: createDefaultTempoMarkers(bpm),
    keyMarkers: createDefaultKeyMarkers(0, 'major', false),
    expressions: [],
    soundEngine: 'synth',
    pitchPipeSoundId: 'mellow',
    soundfontId: TAG_ROLL_DEFAULT_SOUNDFONT_ID,
    soundfontPatch: { ...TAG_ROLL_DEFAULT_SOUNDFONT_PATCH },
    blowPitchEnabled: false,
    blowPitchMidi: null,
    leadInMeasureEnabled: false,
    metronomeEnabled: false,
    metronomeSwing: true,
    swing: { ...TAG_ROLL_DEFAULT_SWING },
    midiBakeSwing: true,
    soundEnvelopes: defaultSoundEnvelopes(),
    soundEnvelope: { ...TAG_ROLL_DEFAULT_SOUND_ENVELOPE },
    tonality: 0,
    tonalityMode: 'major',
    preferFlats: false,
    clefFamily: TAG_ROLL_DEFAULT_CLEF_FAMILY,
    parts,
    mix: syncProjectMix(parts, null),
    notes: [],
    tuplets: [],
    melodyPasses: [],
    harmonySketch: [],
    localEntryId: null,
    view: {
      ...TAG_ROLL_DEFAULT_VIEW,
      // Start scrolled so middle C is near the vertical center of a typical viewport later.
      scrollY: (TAG_ROLL_MIDI_MAX - 60) * TAG_ROLL_DEFAULT_VIEW.cellH,
      activePartId: lead.id,
      melodyPartId: lead.id,
    },
    createdAt: now,
    updatedAt: now,
  }
}

export function normalizeTagRollProject(raw: unknown): TagRollProject | null {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null
  if (!o) return null
  const id = typeof o.id === 'string' && o.id.trim() ? o.id.trim() : null
  if (!id) return null

  const partsIn = Array.isArray(o.parts) ? o.parts : []
  let parts = partsIn.map((p, i) => normalizeTagRollPart(p, i))
  if (!parts.length) parts = createDefaultTagRollParts()

  const partIds = new Set(parts.map((p) => p.id))
  const notes = sanitizeNoteTies(
    (Array.isArray(o.notes) ? o.notes : [])
      .map(normalizeTagRollNote)
      .filter((n): n is TagRollNote => !!n && partIds.has(n.partId)),
  )

  const soundEngine = isPianoSoundEngineId(o.soundEngine) ? o.soundEngine : 'synth'
  const soundEnvelopes = normalizeSoundEnvelopes(o.soundEnvelopes, o.soundEnvelope)
  const pitchPipeSoundId =
    typeof o.pitchPipeSoundId === 'string' && o.pitchPipeSoundId.trim()
      ? o.pitchPipeSoundId.trim().slice(0, 64)
      : 'mellow'
  const soundfontId = isTagRollSoundfontId(o.soundfontId)
    ? o.soundfontId
    : TAG_ROLL_DEFAULT_SOUNDFONT_ID
  const soundfontPatch = clampSoundfontPatchToBank(
    soundfontId,
    normalizeSoundfontPatch(o.soundfontPatch),
  )
  const now = Date.now()
  const bpm = clamp(Math.round(Number(o.bpm) || TAG_ROLL_DEFAULT_BPM), 20, 320)
  const timeSignature = normalizeTimeSignature(o.timeSignature)
  let tempoMarkers = (Array.isArray(o.tempoMarkers) ? o.tempoMarkers : [])
    .map(normalizeTempoMarker)
    .filter((m): m is TagRollTempoMarker => !!m)
  if (!tempoMarkers.length) {
    tempoMarkers = createDefaultTempoMarkers(bpm)
  } else if (!tempoMarkers.some((m) => m.tick === 0)) {
    tempoMarkers = [{ id: allocatePrefixedId('trt'), tick: 0, bpm }, ...tempoMarkers]
  }
  tempoMarkers.sort((a, b) => a.tick - b.tick)

  const tonality = clamp(Math.round(Number(o.tonality) || 0), 0, 11)
  const tonalityMode = o.tonalityMode === 'minor' ? 'minor' : 'major'
  const preferFlats = Boolean(o.preferFlats)
  let keyMarkers = (Array.isArray(o.keyMarkers) ? o.keyMarkers : [])
    .map(normalizeKeyMarker)
    .filter((m): m is NonNullable<typeof m> => !!m)
  keyMarkers = ensureKeyMarkers(keyMarkers, tonality, tonalityMode, preferFlats)

  const expressions = (Array.isArray(o.expressions) ? o.expressions : [])
    .map(normalizeExpression)
    .filter((e): e is TagRollExpression => !!e)
  const melodyPasses = normalizeMelodyPasses(o.melodyPasses, notes)
  const harmonySketch = normalizeHarmonySketch(o.harmonySketch)
  const tuplets = normalizeTuplets(o.tuplets, notes, partIds)

  return {
    schema: TAG_ROLL_SCHEMA,
    id,
    title:
      typeof o.title === 'string' && o.title.trim()
        ? o.title.trim()
        : 'Untitled tag',
    subtitle: normalizeMetaText(o.subtitle, 120),
    composer: normalizeMetaText(o.composer, 120),
    arranger: normalizeMetaText(o.arranger, 120),
    sheetNote: normalizeMetaText(o.sheetNote, 400),
    bpm: tempoMarkers.find((m) => m.tick === 0)?.bpm ?? bpm,
    ppq: TAG_ROLL_PPQ,
    snapTicks: Math.max(1, Math.round(Number(o.snapTicks) || TAG_ROLL_DEFAULT_SNAP_TICKS)),
    lengthTicks: Math.max(
      TAG_ROLL_PPQ * 4,
      Math.round(Number(o.lengthTicks) || TAG_ROLL_DEFAULT_LENGTH_TICKS),
    ),
    timeSignature,
    tempoMarkers,
    keyMarkers,
    expressions,
    soundEngine,
    pitchPipeSoundId,
    soundfontId,
    soundfontPatch,
    blowPitchEnabled: Boolean(o.blowPitchEnabled),
    blowPitchMidi: (() => {
      const raw = (o as { blowPitchMidi?: unknown }).blowPitchMidi
      if (typeof raw !== 'number' || !Number.isFinite(raw)) return null
      const midi = Math.round(raw)
      // Pay-the-key range (E3=52 … E4=64); anything else is treated as key tonic.
      return midi >= 52 && midi <= 64 ? midi : null
    })(),
    leadInMeasureEnabled: Boolean(o.leadInMeasureEnabled),
    metronomeEnabled: Boolean(o.metronomeEnabled),
    metronomeSwing: o.metronomeSwing === false ? false : true,
    swing: normalizeSwing(o.swing),
    midiBakeSwing: o.midiBakeSwing === false ? false : true,
    soundEnvelopes,
    soundEnvelope: { ...soundEnvelopeForEngine(soundEnvelopes, soundEngine) },
    tonality,
    tonalityMode,
    preferFlats,
    clefFamily: normalizeClefFamily(o.clefFamily),
    parts,
    mix: syncProjectMix(parts, Array.isArray(o.mix) ? (o.mix as never) : null),
    notes,
    tuplets,
    melodyPasses,
    harmonySketch,
    localEntryId:
      typeof o.localEntryId === 'string' && o.localEntryId.trim()
        ? o.localEntryId.trim()
        : null,
    view: normalizeTagRollView(o.view, parts),
    createdAt: Number.isFinite(Number(o.createdAt)) ? Number(o.createdAt) : now,
    updatedAt: Number.isFinite(Number(o.updatedAt)) ? Number(o.updatedAt) : now,
  }
}

function normalizeTuplet(raw: unknown, partIds: Set<string>): TagRollTuplet | null {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as Record<string, unknown>
  const partId = typeof o.partId === 'string' ? o.partId : ''
  if (!partId || !partIds.has(partId)) return null
  const startTick = Math.round(Number(o.startTick))
  const spanTicks = Math.round(Number(o.spanTicks))
  const actualNotes = Math.round(Number(o.actualNotes))
  const normalNotes = Math.round(Number(o.normalNotes))
  if (!Number.isFinite(startTick) || startTick < 0) return null
  if (!Number.isFinite(spanTicks) || spanTicks < 1) return null
  if (!Number.isFinite(actualNotes) || actualNotes < 2) return null
  if (!Number.isFinite(normalNotes) || normalNotes < 1) return null
  return createTupletContainer({
    id: typeof o.id === 'string' && o.id.trim() ? o.id.trim() : undefined,
    partId,
    startTick,
    spanTicks,
    actualNotes,
    normalNotes,
  })
}

function normalizeTuplets(
  raw: unknown,
  notes: readonly TagRollNote[],
  partIds: Set<string>,
): TagRollTuplet[] {
  const fromRaw = (Array.isArray(raw) ? raw : [])
    .map((item) => normalizeTuplet(item, partIds))
    .filter((t): t is TagRollTuplet => !!t)
  const withMigrated = migrateTupletsFromNotes(notes, fromRaw)
  return repairOverlappingTuplets(withMigrated)
}

function normalizeMelodyPasses(raw: unknown, notes: readonly TagRollNote[]): TagRollMelodyPass[] {
  if (!Array.isArray(raw)) return []
  const ids = new Set(notes.map((n) => n.id))
  const out: TagRollMelodyPass[] = []
  const seen = new Set<string>()
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const o = item as Record<string, unknown>
    const fromNoteId = typeof o.fromNoteId === 'string' ? o.fromNoteId : ''
    const toNoteId = typeof o.toNoteId === 'string' ? o.toNoteId : ''
    if (!fromNoteId || !toNoteId || fromNoteId === toNoteId) continue
    if (!ids.has(fromNoteId) || !ids.has(toNoteId)) continue
    const key = [fromNoteId, toNoteId].sort().join('|')
    if (seen.has(key)) continue
    seen.add(key)
    out.push({
      id: typeof o.id === 'string' && o.id.trim() ? o.id.trim() : allocatePrefixedId('mp'),
      fromNoteId,
      toNoteId,
    })
  }
  return out
}

