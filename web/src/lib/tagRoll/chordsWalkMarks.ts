/**
 * Chord-walk list marks: sounding stack, locked Sketch, Detected guess,
 * and a tritone counterpart when the melody allows the swap.
 */
import {
  counterpartRoot,
  leadAllowsCounterpartSwap,
} from '../../domain/arranging/counterpart'
import {
  BARBERSHOP_CHORDS,
  chordContainsLead,
  pcName,
} from './harmonizer/chords'
import { isBlankSketchQuality, sketchSpanAtTick } from './harmonySketch'
import { recoverChordsSelection } from './recoverChordsSelection'
import type { ChordAnalysisSegment } from '../../domain/arranging/chordAnalysisBar'
import type { HarmonySketchSpan, TagRollClefFamily, TagRollMidiGroup, TagRollNote, TagRollPart } from './types'

export type ChordWalkMarkKind = 'stack' | 'sketch' | 'detected' | 'tritone'

export type ChordWalkMark = {
  rootPc: number
  natureId: string
  kind: ChordWalkMarkKind
  label: string
}

export const CHORD_WALK_MARK_ORDER: readonly ChordWalkMarkKind[] = [
  'stack',
  'sketch',
  'detected',
  'tritone',
]

export const CHORD_WALK_MARK_SHORT: Record<ChordWalkMarkKind, string> = {
  stack: 'St',
  sketch: 'Sk',
  detected: 'Det',
  tritone: 'Tri',
}

export const CHORD_WALK_MARK_TITLE: Record<ChordWalkMarkKind, string> = {
  stack: 'Sounding stack',
  sketch: 'Sketch chord',
  detected: 'Detected chord',
  tritone: 'Tritone substitute',
}

function natureIdFromQuality(quality: string): string | null {
  if (isBlankSketchQuality(quality)) return null
  if (BARBERSHOP_CHORDS.some((c) => c.id === quality)) return quality
  if (quality === 'dim') return 'dim'
  if (quality === 'ninth') return 'ninth'
  return 'major'
}

function chordLabel(rootPc: number, natureId: string, preferFlats: boolean): string {
  const chord = BARBERSHOP_CHORDS.find((c) => c.id === natureId)
  return `${pcName(rootPc, preferFlats)}${chord?.notation || ''}`
}

function pushMark(
  out: ChordWalkMark[],
  kind: ChordWalkMarkKind,
  rootPc: number,
  natureId: string,
  preferFlats: boolean,
): void {
  out.push({
    rootPc: ((rootPc % 12) + 12) % 12,
    natureId,
    kind,
    label: chordLabel(rootPc, natureId, preferFlats),
  })
}

function detectAtTick(
  segs: readonly ChordAnalysisSegment[],
  tick: number,
): ChordAnalysisSegment | null {
  const overlapping = segs.filter(
    (s) => s.rootPc != null && s.startTick <= tick && tick < s.endTick,
  )
  return overlapping[0] ?? null
}

/**
 * Tick the Chords list is marking. Prefer inspect / Sketch, then the playhead
 * when it sits on the focused melody (walk arrival under a held Lead), else
 * the melody onset so first open still marks Detected before the playhead moves.
 */
export function chordsWalkMarkTick(opts: {
  playheadTick: number
  melodyStartTick: number
  melodyDurationTicks: number
  inspectRange?: { startTick: number; endTick: number } | null
  sketchSpan?: { startTick: number; endTick: number } | null
}): number {
  const inspect = opts.inspectRange
  if (inspect && inspect.endTick > inspect.startTick) {
    return Math.max(0, Math.round(inspect.startTick))
  }
  const play = Math.max(0, Math.round(opts.playheadTick))
  const span = opts.sketchSpan
  if (span && span.endTick > span.startTick) {
    if (play >= span.startTick && play < span.endTick) return play
    return span.startTick
  }
  const start = Math.max(0, opts.melodyStartTick)
  const end = start + Math.max(1, opts.melodyDurationTicks)
  if (play >= start && play < end) return play
  return start
}

function seventhNature(natureId: string): 'seventh' | 'ninth' | null {
  if (natureId === 'seventh' || natureId === 'ninth') return natureId
  return null
}

/** Sounding TTBB identity, ignoring Sketch so a disagreement still shows. */
export function identifySoundingStack(opts: {
  notes: readonly TagRollNote[]
  parts: readonly TagRollPart[]
  tick: number
  leadMidi: number
  preferFlats: boolean
  clefFamily?: TagRollClefFamily
  melodyStaff?: TagRollMidiGroup
  tonality?: number
}): { rootPc: number; natureId: string } | null {
  const recovered = recoverChordsSelection({
    notes: opts.notes,
    parts: opts.parts,
    sketch: [],
    tick: opts.tick,
    leadMidi: opts.leadMidi,
    preferFlats: opts.preferFlats,
    clefFamily: opts.clefFamily,
    melodyStaff: opts.melodyStaff,
    pcName,
    tonality: opts.tonality,
  })
  if (!recovered || recovered.source !== 'stack') return null
  return { rootPc: recovered.rootPc, natureId: recovered.natureId }
}

export function chordsWalkMarks(opts: {
  notes: readonly TagRollNote[]
  parts: readonly TagRollPart[]
  sketch: readonly HarmonySketchSpan[]
  detectSegments: readonly ChordAnalysisSegment[]
  tick: number
  leadMidi: number
  preferFlats: boolean
  clefFamily?: TagRollClefFamily
  melodyStaff?: TagRollMidiGroup
  /** Currently selected Chords-panel chord, used when no 7/9 home is on the timeline. */
  selected?: { rootPc: number; natureId: string } | null
}): ChordWalkMark[] {
  const marks: ChordWalkMark[] = []
  const stack = identifySoundingStack(opts)
  if (stack) pushMark(marks, 'stack', stack.rootPc, stack.natureId, opts.preferFlats)

  const span = sketchSpanAtTick(opts.sketch, opts.tick)
  if (span?.locked && !isBlankSketchQuality(span.quality)) {
    const natureId = natureIdFromQuality(span.quality)
    if (natureId) pushMark(marks, 'sketch', span.rootPc, natureId, opts.preferFlats)
  }

  const det = detectAtTick(opts.detectSegments, opts.tick)
  if (det?.rootPc != null) {
    const natureId = natureIdFromQuality(det.quality ?? 'major')
    if (natureId) pushMark(marks, 'detected', det.rootPc, natureId, opts.preferFlats)
  }

  const home =
    (stack && seventhNature(stack.natureId) ? stack : null) ??
    marks.find((m) => m.kind === 'sketch' && seventhNature(m.natureId)) ??
    marks.find((m) => m.kind === 'detected' && seventhNature(m.natureId)) ??
    (opts.selected && seventhNature(opts.selected.natureId) ? opts.selected : null)

  if (home) {
    const natureId = seventhNature(home.natureId)!
    if (
      leadAllowsCounterpartSwap({
        originalRoot: home.rootPc,
        leadMidi: opts.leadMidi,
      })
    ) {
      const toRoot = counterpartRoot(home.rootPc)
      const chord = BARBERSHOP_CHORDS.find((c) => c.id === natureId)
      if (chord && chordContainsLead(chord, toRoot, opts.leadMidi)) {
        pushMark(marks, 'tritone', toRoot, natureId, opts.preferFlats)
      }
    }
  }

  return marks
}

export function marksForOption(
  marks: readonly ChordWalkMark[],
  rootPc: number,
  natureId: string,
): ChordWalkMark[] {
  return marks.filter((m) => m.rootPc === rootPc && m.natureId === natureId)
}
