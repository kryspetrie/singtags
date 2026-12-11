/**
 * Build VexFlow StaveNotes for one staff voice (dots, ties, rests, lyrics).
 */
import { Stem, type Factory, type StaveNote } from 'vexflow'
import { MELODY_PART_BORDER_COLOR } from '../../../domain/arranging/melodyRoleLabels'
import { midiToMusicXmlPitch } from '../midiPitch'
import type { TagRollProject } from '../types'
import { mapTicksToDuration, type NoteDurationType } from './durationMap'
import {
  resolveRestLayoutDegree,
  restMarkKey,
  type SheetRestLayout,
} from '../sheetRestMarks'
import {
  nearbySameVoiceDegree,
  pickRestPlacement,
  restDurationKind,
  type RestOccupant,
  vexKeyToDegree,
} from './restPlacement'
import type { SheetRhythmEvent } from './rhythmLayout'
import { lyricTextLineForVoice } from './sheetLyricLanes'
import { parseLyricSyllable, type ParsedLyricSyllable } from './sheetLyricSyllabic'
import {
  spelledPitchToVexKey,
  type SpelledPitch,
} from './sheetPitchSpelling'
import {
  attachNoteDots,
  connectSheetTie,
  type SheetTieAnchor,
  type SheetTieCreated,
} from './sheetRhythmMarks'
import {
  rememberRestKeyLine,
  rememberRestOrientation,
} from './sheetMultiVoiceRests'
import { applySheetStemLength } from './sheetStemLength'
import type { SheetClefKind, SheetStaffSpec } from './types'
import { concertToWrittenMidi } from './writtenPitch'

const MELODY_NOTE_STROKE = MELODY_PART_BORDER_COLOR

export type PlacedTickable = {
  tick: number
  note: StaveNote
  /** Sounding notes — use for cursor anchors (whole rests are center-shifted). */
  preferAnchor: boolean
  sourceNoteId?: string
  lyric?: string
  voice?: 1 | 2
  partId?: string
  /** Set when this tickable is a rest (for Edit-layout hit boxes). */
  restKey?: string
  durationTicks?: number
  restDegree?: number
}

export function vexDuration(type: NoteDurationType, isRest: boolean): string {
  const base: Record<NoteDurationType, string> = {
    whole: 'w',
    half: 'h',
    quarter: 'q',
    eighth: '8',
    sixteenth: '16',
    'thirty-second': '32',
  }
  // Dots via StaveNoteStruct.dots + attachNoteDots — appending 'd' breaks rests.
  return base[type] + (isRest ? 'r' : '')
}

export function midiToVexKey(
  writtenMidi: number,
  preferFlats: boolean,
  spelled?: SpelledPitch | null,
): string {
  if (spelled) return spelledPitchToVexKey(spelled)
  const { step, alter, octave } = midiToMusicXmlPitch(writtenMidi, preferFlats)
  let acc = ''
  if (alter === 1) acc = '#'
  else if (alter === 2) acc = '##'
  else if (alter === -1) acc = 'b'
  else if (alter === -2) acc = 'bb'
  return `${step.toLowerCase()}${acc}/${octave}`
}

/** StaveNote staff-line math uses the note's clef, not the stave glyph. */
export function vexNoteClef(kind: SheetClefKind): string {
  return kind.startsWith('bass') ? 'bass' : 'treble'
}

export function buildVoiceNotes(
  factory: Factory,
  events: readonly SheetRhythmEvent[],
  staff: SheetStaffSpec,
  clefFamily: TagRollProject['clefFamily'],
  flatsFor: (tick: number) => boolean,
  stemUp: boolean,
  showLyrics: boolean,
  straightLyrics: boolean,
  restOccupants: readonly RestOccupant[],
  placedRestsOut: RestOccupant[],
  placedOut: PlacedTickable[],
  noteColors: boolean,
  lyricFontPx: number,
  lyricOffsets: Readonly<Record<string, number>>,
  lyricPartOn: (partId: string) => boolean,
  stemLength: number,
  voice: 1 | 2,
  openTies: Map<string, SheetTieAnchor>,
  spellFor?: (writtenMidi: number, tick: number) => SpelledPitch,
  systemIndex = 0,
  lyricFontWeight = 'normal',
  restLayouts?: Readonly<Record<string, SheetRestLayout>>,
  createdTies?: SheetTieCreated[],
  /**
   * Cross-measure melisma flags (partId:voice → still extending via ties).
   * Shared like {@link openTies} so "_" continues across barlines.
   */
  lyricTieMelisma?: Map<string, boolean>,
): StaveNote[] {
  const clef = vexNoteClef(staff.clef)
  const notes: StaveNote[] = []
  let lyricOpen = false
  const melismaKey = (partId: string) => `${partId}:${voice}`
  for (const e of events) {
    const isRest = e.concertMidi == null
    let keys: string[]
    let restXShift = 0
    let restKey: string | undefined
    let restDegree: number | undefined
    if (isRest) {
      restKey = restMarkKey(e.partId, e.startTick, e.durationTicks)
      const forcedDegree = resolveRestLayoutDegree(restLayouts, restKey)
      const durationKind = restDurationKind(e.duration.type)
      // Half/whole use fixed voice lanes inside pickRestPlacement — skip note chase.
      const preferDegree =
        durationKind === 'other'
          ? nearbySameVoiceDegree(
              events,
              e.startTick,
              e.durationTicks,
              clefFamily,
              staff.kind,
              flatsFor(e.startTick),
            )
          : undefined
      const place = pickRestPlacement({
        clef: clef as 'treble' | 'bass', stemUp,
        startTick: e.startTick, durationTicks: e.durationTicks,
        occupants: restOccupants, durationKind,
        ...(preferDegree != null ? { preferDegree } : {}),
        ...(forcedDegree != null ? { forcedDegree } : {}),
      })
      keys = [place.key]
      restXShift = place.xShift
      restDegree = vexKeyToDegree(place.key)
      placedRestsOut.push({
        startTick: e.startTick, durationTicks: e.durationTicks, degree: restDegree,
      })
      lyricTieMelisma?.delete(melismaKey(e.partId))
    } else {
      const written = concertToWrittenMidi(e.concertMidi!, clefFamily, staff.kind)
      const spelled = spellFor?.(written, e.startTick) ?? null
      keys = [midiToVexKey(written, flatsFor(e.startTick), spelled)]
    }
    const note = factory.StaveNote({
      keys,
      duration: vexDuration(e.duration.type, isRest),
      dots: e.duration.dots || undefined,
      clef,
      // Rests need voice stem direction so VexFlow format classifies upper/lower.
      stemDirection: stemUp ? Stem.UP : Stem.DOWN,
      autoStem: false,
    })
    if (e.duration.dots > 0) attachNoteDots(note, e.duration.dots)
    if (restXShift) note.setXShift(restXShift)
    if (isRest) {
      const dk = restDurationKind(e.duration.type)
      rememberRestKeyLine(note)
      rememberRestOrientation(note, stemUp, dk)
    }
    if (!isRest) applySheetStemLength(note, stemLength)
    if (noteColors && !isRest && e.isMelody) {
      note.setStyle({ strokeStyle: MELODY_NOTE_STROKE })
    }
    connectSheetTie(
      factory,
      openTies,
      `${e.partId}:${voice}`,
      note,
      e.concertMidi,
      e.tieStart,
      e.tieStop,
      systemIndex,
      stemUp,
      createdTies,
    )
    const showPartLyric = showLyrics && lyricPartOn(e.partId)
    // Authored lyric on first piece; "_" on each tied continuation of that syllable.
    let placedLyric: string | undefined
    if (showPartLyric && !isRest) {
      const mKey = melismaKey(e.partId)
      if (e.lyric && !e.tieStop) {
        placedLyric = e.lyric
        if (e.tieStart) lyricTieMelisma?.set(mKey, true)
        else lyricTieMelisma?.delete(mKey)
      } else if (e.tieStop && lyricTieMelisma?.get(mKey)) {
        placedLyric = '_'
        if (!e.tieStart) lyricTieMelisma.delete(mKey)
      }
    }
    const parsed: ParsedLyricSyllable | null = placedLyric
      ? parseLyricSyllable(placedLyric, lyricOpen)
      : null
    if (parsed) {
      if (placedLyric === '_') {
        // Melisma underscore: stay open only while the tie chain continues.
        lyricOpen = !!e.tieStart
      } else {
        lyricOpen =
          parsed.syllabic === 'begin' ||
          parsed.syllabic === 'middle' ||
          parsed.hyphenAfter ||
          parsed.extendAfter ||
          !!e.tieStart
        if (parsed.syllabic === 'end' || parsed.syllabic === 'single') {
          lyricOpen = parsed.hyphenAfter || parsed.extendAfter || !!e.tieStart
        }
      }
    }
    // Annotation mode can't place a mid-gap dash — keep "-" on the syllable.
    // Tied melisma is a straight-lane line only (no "_" annotation glyphs).
    const lyricText = parsed
      ? parsed.syllabic === 'extend'
        ? undefined
        : parsed.hyphenAfter && parsed.text
          ? `${parsed.text}-`
          : parsed.text || undefined
      : undefined
    if (lyricText && !straightLyrics) {
      const ann = factory.Annotation({ text: lyricText, vJustify: 'bottom' })
      // VexFlow treats bare numbers as pt (×4/3 vs SVG px). Match straight lanes.
      ann.setFontSize(`${Math.max(9, lyricFontPx)}px`)
      ann.fontWeight = lyricFontWeight
      ann.setTextLine(lyricTextLineForVoice(e.voice, lyricOffsets[e.partId] ?? 0))
      note.addModifier(ann, 0)
    }
    notes.push(note)
    placedOut.push({
      tick: e.startTick,
      note,
      preferAnchor: !isRest,
      voice,
      partId: e.partId,
      ...(e.sourceNoteId ? { sourceNoteId: e.sourceNoteId } : {}),
      ...(isRest && restKey
        ? {
            restKey,
            durationTicks: e.durationTicks,
            restDegree,
          }
        : {}),
      // Straight lanes re-parse from raw lyric (keep hyphen / extender tokens).
      ...(showPartLyric && placedLyric && straightLyrics
        ? { lyric: placedLyric }
        : {}),
    })
  }
  return notes
}

export function fillMeasureIfEmpty(
  factory: Factory,
  notes: StaveNote[],
  measureTicksCount: number,
  measureStartTick: number,
  ppq: number,
  clef: string,
  stemUp: boolean,
  restOccupants: readonly RestOccupant[],
  placedRestsOut: RestOccupant[],
  placedOut: PlacedTickable[],
  opts?: {
    partId?: string
    restLayouts?: Readonly<Record<string, SheetRestLayout>>
  },
): StaveNote[] {
  if (notes.length) return notes
  const mapped = mapTicksToDuration(measureTicksCount, ppq)
  const partId = opts?.partId ?? ''
  const restKey = partId
    ? restMarkKey(partId, measureStartTick, measureTicksCount)
    : undefined
  const forcedDegree = restKey
    ? resolveRestLayoutDegree(opts?.restLayouts, restKey)
    : undefined
  const place = pickRestPlacement({
    clef: clef as 'treble' | 'bass',
    stemUp,
    startTick: measureStartTick,
    durationTicks: measureTicksCount,
    occupants: restOccupants,
    durationKind: restDurationKind(mapped.type),
    ...(forcedDegree != null ? { forcedDegree } : {}),
  })
  const degree = vexKeyToDegree(place.key)
  placedRestsOut.push({
    startTick: measureStartTick,
    durationTicks: measureTicksCount,
    degree,
  })
  const note = factory.StaveNote({
    keys: [place.key],
    duration: vexDuration(mapped.type, true),
    dots: mapped.dots || undefined,
    clef,
    stemDirection: stemUp ? Stem.UP : Stem.DOWN,
    autoStem: false,
  })
  if (mapped.dots > 0) attachNoteDots(note, mapped.dots)
  if (place.xShift) note.setXShift(place.xShift)
  {
    const dk = restDurationKind(mapped.type)
    rememberRestKeyLine(note)
    rememberRestOrientation(note, stemUp, dk)
  }
  placedOut.push({
    tick: measureStartTick,
    note,
    preferAnchor: false,
    ...(partId ? { partId } : {}),
    ...(restKey
      ? { restKey, durationTicks: measureTicksCount, restDegree: degree }
      : {}),
  })
  return [note]
}
