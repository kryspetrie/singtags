/**
 * Chord-stack snapshot at the piano-roll cursor: sounding notes (including
 * held tones), spelled names, and a chord label for the floating preview.
 */
import {
  absoluteChordLabel,
  type ChordAnalysisSegment,
} from '../../domain/arranging/chordAnalysisBar'
import { identifyNatureFromMidi } from '../../domain/arranging/chordNatureIdentify'
import { romanForChordDetailed } from '../../domain/arranging/secondaryDominant'
import { DEFAULT_CONTEST_PROFILE } from '../../domain/arranging/types'
import { identifySoundingStack } from './chordsWalkMarks'
import { isBlankSketchQuality, sketchSpanAtTick } from './harmonySketch'
import { melodyPartAtTick } from './melodyPass'
import { midiToMusicXmlPitch } from './midiPitch'
import { hearStackNotesAtTick } from './notesAtTick'
import { assignSheetStaves } from './sheetScore/assignStaves'
import { preferFlatsAtTick, sheetKeyAtTick } from './sheetScore/sheetAccidentals'
import {
  chordSpellContextAtTick,
  spellMidiFromChord,
  type SpelledPitch,
} from './sheetScore/sheetPitchSpelling'
import { concertToWrittenMidi } from './sheetScore/writtenPitch'
import type { SheetStaffSpec } from './sheetScore/types'
import type { TagRollMidiGroup, TagRollNote, TagRollProject } from './types'

export type ChordStackPreviewNote = {
  partId: string
  partName: string
  concertMidi: number
  writtenMidi: number
  /** Concert spelling with octave, e.g. G3 or Bb3. */
  name: string
  staffId: string
  voice: 1 | 2
  color: string
  held: boolean
}

export type ChordStackPreview = {
  tick: number
  chordName: string
  roman: string | null
  notes: ChordStackPreviewNote[]
  noteLine: string
  staves: SheetStaffSpec[]
  detectSegments: readonly ChordAnalysisSegment[]
}

function spelledLabel(p: SpelledPitch): string {
  const acc = p.alter > 0 ? '#'.repeat(p.alter) : p.alter < 0 ? 'b'.repeat(-p.alter) : ''
  return `${p.step}${acc}${p.octave}`
}

function concertSpelling(
  concertMidi: number,
  project: TagRollProject,
  tick: number,
  detectSegments?: readonly ChordAnalysisSegment[] | null,
): SpelledPitch {
  const flats = preferFlatsAtTick(project, tick)
  const key = sheetKeyAtTick(project, tick)
  const chord = chordSpellContextAtTick(project, tick, detectSegments)
  if (chord) {
    return spellMidiFromChord(concertMidi, chord, flats, {
      tonality: key.tonality,
      tonalityMode: key.tonalityMode,
    })
  }
  return midiToMusicXmlPitch(concertMidi, flats)
}

function roleMidi(
  notes: readonly ChordStackPreviewNote[],
  parts: TagRollProject['parts'],
): Partial<{ tenor: number; lead: number; bari: number; bass: number }> {
  const byName = new Map(parts.map((p) => [p.name.trim().toLowerCase(), p.id]))
  const midiOf = (name: string): number | undefined => {
    const id = byName.get(name)
    return id ? notes.find((n) => n.partId === id)?.concertMidi : undefined
  }
  return {
    tenor: midiOf('tenor'),
    lead: midiOf('lead'),
    bari: midiOf('bari') ?? midiOf('baritone'),
    bass: midiOf('bass'),
  }
}

function detectAtTick(
  segs: readonly ChordAnalysisSegment[] | null | undefined,
  tick: number,
): ChordAnalysisSegment | null {
  return (
    (segs ?? []).find((s) => s.rootPc != null && s.startTick <= tick && tick < s.endTick) ??
    null
  )
}

function melodyStaffOf(project: TagRollProject): TagRollMidiGroup {
  const melodyId = project.view.melodyPartId
  const part = project.parts.find((p) => p.id === melodyId)
  if (part?.midiGroup === 'lower' || part?.midiGroup === 'solo') return 'lower'
  if ((project.clefFamily ?? 'ttbb') === 'ssaa') return 'lower'
  return 'upper'
}

function labelFromRoot(
  rootPc: number,
  natureId: string,
  project: TagRollProject,
  tick: number,
): { name: string; roman: string } {
  const flats = preferFlatsAtTick(project, tick)
  const key = sheetKeyAtTick(project, tick)
  return {
    name: absoluteChordLabel(rootPc, natureId, flats, {
      tonality: key.tonality,
      tonalityMode: key.tonalityMode,
    }),
    roman: romanForChordDetailed({
      rootPc,
      natureId,
      tonality: key.tonality,
      mode: key.tonalityMode,
    }).roman,
  }
}

function leadMidiAtTick(project: TagRollProject, tick: number): number | null {
  const heard = hearStackNotesAtTick(project.notes, tick)
  const lead = project.parts.find((p) => p.name.trim().toLowerCase() === 'lead')
  const leadHit = lead ? heard.find((n) => n.partId === lead.id) : undefined
  if (leadHit) return leadHit.midi
  const melodyId = melodyPartAtTick(project, tick)
  const melodyHit = melodyId ? heard.find((n) => n.partId === melodyId) : undefined
  return melodyHit?.midi ?? heard[0]?.midi ?? null
}

/**
 * Build the preview for the stack sounding at `tick`.
 * Held notes count: any part whose note covers the cursor is included.
 */
export function buildChordStackPreview(opts: {
  project: TagRollProject
  tick: number
  detectSegments?: readonly ChordAnalysisSegment[] | null
}): ChordStackPreview {
  const tick = Math.max(0, Math.round(opts.tick))
  const project = opts.project
  const detectSegments = opts.detectSegments ?? []
  const assignment = assignSheetStaves(project.parts, project.clefFamily ?? 'ttbb', {
    melodyPartId: project.view.melodyPartId,
    notes: project.notes,
  })
  const slotByPart = new Map<string, { staff: SheetStaffSpec; voice: 1 | 2 }>()
  for (const staff of assignment.staves) {
    for (const slot of staff.voices) {
      slotByPart.set(slot.partId, { staff, voice: slot.voice })
    }
  }

  const heard = hearStackNotesAtTick(project.notes, tick)
  const notes: ChordStackPreviewNote[] = []
  for (const part of project.parts) {
    const hit = heard.find((n: TagRollNote) => n.partId === part.id)
    const slot = slotByPart.get(part.id)
    if (!hit || !slot) continue
    const writtenMidi = concertToWrittenMidi(
      hit.midi,
      project.clefFamily ?? 'ttbb',
      slot.staff.kind,
    )
    notes.push({
      partId: part.id,
      partName: part.name,
      concertMidi: hit.midi,
      writtenMidi,
      name: spelledLabel(concertSpelling(hit.midi, project, tick, detectSegments)),
      staffId: slot.staff.id,
      voice: slot.voice,
      color: part.color,
      held: hit.startTick < tick,
    })
  }
  notes.sort((a, b) => a.concertMidi - b.concertMidi || a.partName.localeCompare(b.partName))

  const leadMidi = leadMidiAtTick(project, tick)
  const flats = preferFlatsAtTick(project, tick)
  const stack =
    leadMidi != null
      ? identifySoundingStack({
          notes: project.notes,
          parts: project.parts,
          tick,
          leadMidi,
          preferFlats: flats,
          clefFamily: project.clefFamily,
          melodyStaff: melodyStaffOf(project),
        })
      : null

  const roles = roleMidi(notes, project.parts)
  const melodyId = melodyPartAtTick(project, tick)
  const melodyMidi =
    roles.lead ?? notes.find((n) => n.partId === melodyId)?.concertMidi ?? notes[0]?.concertMidi
  const identified =
    !stack && notes.length >= 2 && melodyMidi != null
      ? identifyNatureFromMidi({
          midi: { ...roles, lead: melodyMidi },
          profile: DEFAULT_CONTEST_PROFILE,
          tonality: sheetKeyAtTick(project, tick).tonality,
          mode: sheetKeyAtTick(project, tick).tonalityMode,
        })
      : null

  const sketch = sketchSpanAtTick(project.harmonySketch ?? [], tick)
  const lockedSketch =
    sketch?.locked && !isBlankSketchQuality(sketch.quality) ? sketch : null
  const detected = detectAtTick(detectSegments, tick)

  let chordName = '—'
  let roman: string | null = null
  if (stack) {
    const labeled = labelFromRoot(stack.rootPc, stack.natureId, project, tick)
    chordName = labeled.name
    roman = labeled.roman
  } else if (identified) {
    const labeled = labelFromRoot(identified.rootPc, identified.natureId, project, tick)
    chordName = labeled.name
    roman = labeled.roman
  } else if (lockedSketch) {
    const labeled = labelFromRoot(lockedSketch.rootPc, lockedSketch.quality, project, tick)
    chordName = labeled.name
    roman = labeled.roman
  } else if (detected?.rootPc != null) {
    chordName =
      detected.displayName ||
      detected.name ||
      absoluteChordLabel(detected.rootPc, detected.quality ?? 'major', flats, {
        tonality: sheetKeyAtTick(project, tick).tonality,
        tonalityMode: sheetKeyAtTick(project, tick).tonalityMode,
      })
    roman = detected.displayRoman || detected.roman || null
  }

  const noteLine = notes.length
    ? notes.map((n) => `${n.partName} ${n.name}`).join(' · ')
    : 'No notes at the cursor'

  return {
    tick,
    chordName,
    roman,
    notes,
    noteLine,
    staves: assignment.staves,
    detectSegments,
  }
}
