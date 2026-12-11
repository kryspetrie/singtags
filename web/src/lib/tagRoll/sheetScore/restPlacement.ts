/**
 * Choose VexFlow rest keys so multi-voice rests clear the other voice.
 * Prefer the same-voice “lane” (nearby notes); when crowded, escape above
 * (stem-up) or below (stem-down) the other voice — never through it.
 */
import { midiToMusicXmlPitch } from '../midiPitch'
import type { TagRollClefFamily } from '../types'
import { diatonicIndex } from './staffPitch'
import type { SheetStaffKind } from './types'
import { concertToWrittenMidi } from './writtenPitch'

export type RestOccupant = {
  startTick: number
  durationTicks: number
  /** Diatonic staff index of a sounding note, or of another rest’s placement. */
  degree: number
}

export type RestDurationKind = 'whole' | 'half' | 'other'

function spansOverlap(
  a0: number,
  a1: number,
  b0: number,
  b1: number,
): boolean {
  return a0 < b1 && b0 < a1
}

/** Parse Vex key like `e/5` or `bb/4` → diatonic index. */
export function vexKeyToDegree(key: string): number {
  const m = key.trim().match(/^([a-g])(#{1,2}|b{1,2})?\/(-?\d+)$/i)
  if (!m) return 0
  const step = m[1]!.toUpperCase()
  const octave = Number(m[3])
  return diatonicIndex(step, octave)
}

const DEGREE_STEPS = ['c', 'd', 'e', 'f', 'g', 'a', 'b'] as const

/** Vex key for a diatonic degree (natural spelling). */
export function degreeToVexKey(degree: number): string {
  const octave = Math.floor(degree / 7)
  const step = DEGREE_STEPS[((degree % 7) + 7) % 7]!
  return `${step}/${octave}`
}

/** Inclusive staff-line degree range (bottom line … top line). */
export function staffDegreeRange(clef: 'treble' | 'bass'): { lo: number; hi: number } {
  if (clef === 'bass') {
    return { lo: diatonicIndex('G', 2), hi: diatonicIndex('A', 3) }
  }
  return { lo: diatonicIndex('E', 4), hi: diatonicIndex('F', 5) }
}

export function isKeyOnStaff(clef: 'treble' | 'bass', key: string): boolean {
  const { lo, hi } = staffDegreeRange(clef)
  const d = vexKeyToDegree(key)
  return d >= lo && d <= hi
}

/** True when degree is a staff line (not a space), within the five-line staff. */
export function isDegreeOnStaffLine(
  clef: 'treble' | 'bass',
  degree: number,
): boolean {
  const { lo, hi } = staffDegreeRange(clef)
  if (degree < lo || degree > hi) return false
  return (degree - lo) % 2 === 0
}

export function noteDegreeFromConcert(
  concertMidi: number,
  clefFamily: TagRollClefFamily,
  staffKind: SheetStaffKind,
  preferFlats: boolean,
): number {
  const written = concertToWrittenMidi(concertMidi, clefFamily, staffKind)
  const { step, octave } = midiToMusicXmlPitch(written, preferFlats)
  return diatonicIndex(step, octave)
}

/**
 * Fixed dual-voice rest lanes — half/whole/quarters on staff lines.
 * Orientation (upper sit / lower hang) is a scaleY flip in
 * {@link rememberRestOrientation} — lanes stay on the line.
 * Same-tick dual-voice rests share one X (no rest–rest xShift).
 */
export function defaultRestDegree(
  clef: 'treble' | 'bass',
  stemUp: boolean,
  kind: RestDurationKind,
): number {
  if (clef === 'bass') {
    // Staff lines G2 B2 D3 F3 A3.
    if (kind === 'whole') {
      // Hang from 4th / 2nd line.
      return stemUp ? diatonicIndex('F', 3) : diatonicIndex('B', 2)
    }
    if (kind === 'half') {
      // Sit on 4th / 2nd line.
      return stemUp ? diatonicIndex('F', 3) : diatonicIndex('B', 2)
    }
    // Quarters: top vs bottom line.
    return stemUp ? diatonicIndex('A', 3) : diatonicIndex('G', 2)
  }
  // Treble staff lines E4 G4 B4 D5 F5.
  if (kind === 'whole') {
    // Hang from 4th / 2nd line.
    return stemUp ? diatonicIndex('D', 5) : diatonicIndex('G', 4)
  }
  if (kind === 'half') {
    // Sit on 4th / 2nd line.
    return stemUp ? diatonicIndex('D', 5) : diatonicIndex('G', 4)
  }
  // Quarters: top vs bottom line.
  return stemUp ? diatonicIndex('F', 5) : diatonicIndex('E', 4)
}

/**
 * Candidate rest keys around a preferred degree (same-voice lane / escape).
 * Includes on-staff slots plus ledger overflow in the voice’s direction.
 */
export function restKeyCandidates(
  clef: 'treble' | 'bass',
  stemUp: boolean,
  kind: RestDurationKind = 'other',
  preferDegree?: number,
): string[] {
  const { lo, hi } = staffDegreeRange(clef)
  const def =
    preferDegree != null && Number.isFinite(preferDegree)
      ? Math.round(preferDegree)
      : defaultRestDegree(clef, stemUp, kind)
  const onStaff: number[] = []
  for (let d = lo; d <= hi; d++) onStaff.push(d)
  onStaff.sort((a, b) => {
    const da = Math.abs(a - def)
    const db = Math.abs(b - def)
    if (da !== db) return da - db
    return stemUp ? b - a : a - b
  })

  // Enough ledger room to clear a high/low other-voice note.
  const overflowSteps = kind === 'other' ? 6 : 5
  const above: number[] = []
  const below: number[] = []
  for (let i = 1; i <= overflowSteps; i++) {
    above.push(hi + i)
    below.push(lo - i)
  }
  const overflow = stemUp ? [...above, ...below] : [...below, ...above]
  // Prefer near `def` first (may be off-staff for high tenor lanes).
  const all = [...onStaff, ...overflow]
  all.sort((a, b) => {
    const da = Math.abs(a - def)
    const db = Math.abs(b - def)
    if (da !== db) return da - db
    return stemUp ? b - a : a - b
  })
  return all.map(degreeToVexKey)
}

/** Keep half/whole (and mild short-rest escapes) from flying onto ledgers. */
function clampRestDegreeToStaff(
  clef: 'treble' | 'bass',
  degree: number,
  kind: RestDurationKind,
): number {
  const { lo, hi } = staffDegreeRange(clef)
  // Short rests may use one ledger; half/whole stay on the staff.
  const pad = kind === 'other' ? 1 : 0
  return Math.max(lo - pad, Math.min(hi + pad, Math.round(degree)))
}

/** Five staff-line degrees (never spaces). */
export function staffLineDegrees(clef: 'treble' | 'bass'): number[] {
  const { lo, hi } = staffDegreeRange(clef)
  const out: number[] = []
  for (let d = lo; d <= hi; d += 2) out.push(d)
  return out
}

function restClearance(kind: RestDurationKind): number {
  // Half/whole glyphs sit on/from a line — clear adjacent spaces/notes.
  if (kind === 'whole' || kind === 'half') return 2
  return 2
}

function restCollides(
  degree: number,
  occupied: ReadonlySet<number>,
  clearance: number,
): boolean {
  for (const o of occupied) {
    if (Math.abs(o - degree) <= clearance) return true
  }
  return false
}

/**
 * Time window for rest↔note collision. Whole rests are mid-bar visually.
 */
function restCollisionWindow(
  startTick: number,
  durationTicks: number,
  kind: RestDurationKind,
): { start: number; end: number } {
  const dur = Math.max(1, durationTicks)
  const end = startTick + dur
  if (kind !== 'whole') return { start: startTick, end }
  const mid = startTick + dur / 2
  const half = Math.max(1, dur * 0.25)
  return { start: mid - half, end: mid + half }
}

export function restDurationKind(type: string): RestDurationKind {
  if (type === 'whole') return 'whole'
  if (type === 'half') return 'half'
  return 'other'
}

export type RestPlacement = {
  key: string
  /** Always 0 — dual-voice rests stack on one X. */
  xShift: number
}

type RestPickOpts = {
  clef: 'treble' | 'bass'
  stemUp: boolean
  startTick: number
  durationTicks: number
  occupants: readonly RestOccupant[]
  durationKind?: RestDurationKind
  /**
   * Preferred staff degree from nearby same-voice notes (tenor lane, etc.).
   * Ignored for fixed lanes (kept for API compatibility).
   */
  preferDegree?: number
  /** User Edit-layout override — wins over auto lane for the key. */
  forcedDegree?: number
}

/**
 * Nearest sounding same-voice degree before/after a rest (for lane alignment).
 */
export function nearbySameVoiceDegree(
  events: readonly {
    startTick: number
    durationTicks: number
    concertMidi: number | null
  }[],
  restStart: number,
  restDuration: number,
  clefFamily: TagRollClefFamily,
  staffKind: SheetStaffKind,
  preferFlats: boolean,
): number | undefined {
  const restEnd = restStart + Math.max(1, restDuration)
  let best: { dist: number; degree: number } | null = null
  for (const e of events) {
    if (e.concertMidi == null) continue
    const eEnd = e.startTick + Math.max(1, e.durationTicks)
    // Skip notes that overlap the rest span (shouldn't happen in mono voice).
    if (spansOverlap(restStart, restEnd, e.startTick, eEnd)) continue
    const dist =
      eEnd <= restStart
        ? restStart - eEnd
        : e.startTick >= restEnd
          ? e.startTick - restEnd
          : 0
    const degree = noteDegreeFromConcert(
      e.concertMidi,
      clefFamily,
      staffKind,
      preferFlats,
    )
    if (!best || dist < best.dist) best = { dist, degree }
  }
  return best?.degree
}

/**
 * Pick rest staff position. Default voice lanes; escape vertically when a
 * sounding note (or other rest) crowds the lane. Half/whole stay on staff
 * lines. No horizontal nudge — dual-voice rests stack on one X.
 */
export function pickRestPlacement(opts: RestPickOpts): RestPlacement {
  const kind = opts.durationKind ?? 'other'
  if (opts.forcedDegree != null && Number.isFinite(opts.forcedDegree)) {
    return { key: degreeToVexKey(Math.round(opts.forcedDegree)), xShift: 0 }
  }

  const window = restCollisionWindow(opts.startTick, opts.durationTicks, kind)
  const occupied = new Set<number>()
  for (const o of opts.occupants) {
    const oEnd = o.startTick + Math.max(1, o.durationTicks)
    if (!spansOverlap(window.start, window.end, o.startTick, oEnd)) continue
    occupied.add(o.degree)
  }

  const clearance = restClearance(kind)
  const def = defaultRestDegree(opts.clef, opts.stemUp, kind)

  if (kind === 'half' || kind === 'whole') {
    const lines = staffLineDegrees(opts.clef)
    const ranked = [...lines].sort((a, b) => {
      const da = Math.abs(a - def)
      const db = Math.abs(b - def)
      if (da !== db) return da - db
      // Prefer further in the voice’s direction when distances tie.
      return opts.stemUp ? b - a : a - b
    })
    for (const d of ranked) {
      if (!restCollides(d, occupied, clearance)) {
        return { key: degreeToVexKey(d), xShift: 0 }
      }
    }
    return { key: degreeToVexKey(def), xShift: 0 }
  }

  // Quarters: on-staff degrees from the default lane, escape in voice direction.
  const { lo, hi } = staffDegreeRange(opts.clef)
  const candidates: number[] = []
  for (let d = lo; d <= hi; d++) candidates.push(d)
  candidates.sort((a, b) => {
    const da = Math.abs(a - def)
    const db = Math.abs(b - def)
    if (da !== db) return da - db
    return opts.stemUp ? b - a : a - b
  })
  for (const d of candidates) {
    if (!restCollides(d, occupied, clearance)) {
      return {
        key: degreeToVexKey(clampRestDegreeToStaff(opts.clef, d, kind)),
        xShift: 0,
      }
    }
  }
  return {
    key: degreeToVexKey(clampRestDegreeToStaff(opts.clef, def, kind)),
    xShift: 0,
  }
}

/** Staff-key only (tests / callers that ignore horizontal nudge). */
export function pickRestKey(opts: RestPickOpts): string {
  return pickRestPlacement(opts).key
}

/** Sounding-note occupants for rest collision (same staff, other voices). */
export function noteOccupantsFromEvents(
  events: readonly {
    startTick: number
    durationTicks: number
    concertMidi: number | null
    partId: string
  }[],
  excludePartIds: ReadonlySet<string>,
  clefFamily: TagRollClefFamily,
  staffKind: SheetStaffKind,
  preferFlats: boolean,
): RestOccupant[] {
  const out: RestOccupant[] = []
  for (const e of events) {
    if (e.concertMidi == null) continue
    if (excludePartIds.has(e.partId)) continue
    out.push({
      startTick: e.startTick,
      durationTicks: e.durationTicks,
      degree: noteDegreeFromConcert(e.concertMidi, clefFamily, staffKind, preferFlats),
    })
  }
  return out
}
