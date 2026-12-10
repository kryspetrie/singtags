/**
 * Rhythm marks VexFlow does not infer from StaveNoteStruct alone (dots, ties).
 */
import { Dot, Stem, type Factory, type StaveNote, type StaveTie } from 'vexflow'

export function attachNoteDots(note: StaveNote, dots: number): void {
  const n = Math.max(0, Math.floor(dots))
  for (let i = 0; i < n; i++) Dot.buildAndAttach([note], { all: true })
}

export type SheetTieAnchor = {
  note: StaveNote
  midi: number
  /** Page/system row — ties that cross systems must be split. */
  systemIndex: number
}

/** Created StaveTie + owning part — for mute/grey styling after draw. */
export type SheetTieCreated = {
  tie: StaveTie
  partId: string
}

/**
 * VexFlow StaveTie uses stem direction in a Y-down canvas: Stem.UP(+1) bows the
 * curve *down*. Invert so the higher staff voice (stem up) bows visually up and
 * the lower voice bows down — matching TTBB / 2-voice engraving.
 */
export function sheetTieDirection(stemUp: boolean): number {
  return stemUp ? Stem.DOWN : Stem.UP
}

/**
 * Wire consecutive tied heads. Call stop before start so a middle note that
 * both ends and begins a tie closes the previous curve then opens the next.
 *
 * When start and stop fall on different systems, emit two partial ties
 * (outward from the start, inward to the stop) instead of one curve that
 * would slash across the page gap.
 */
export function connectSheetTie(
  factory: Factory,
  openTies: Map<string, SheetTieAnchor>,
  key: string,
  note: StaveNote,
  midi: number | null,
  tieStart: boolean,
  tieStop: boolean,
  systemIndex = 0,
  /** True for voice 1 (higher); false for voice 2 (lower). */
  stemUp = true,
  /** Collect drawn ties so sheet mute styles can grey them with the part. */
  createdOut?: SheetTieCreated[],
): void {
  if (midi == null || note.isRest()) return
  const direction = sheetTieDirection(stemUp)
  const tieOpts = { options: { direction } }
  const partId = key.includes(':') ? key.slice(0, key.indexOf(':')) : key
  const track = (tie: StaveTie | undefined | null) => {
    if (tie && createdOut && partId) createdOut.push({ tie, partId })
  }
  if (tieStop) {
    const open = openTies.get(key)
    if (open && open.midi === midi) {
      if (open.systemIndex !== systemIndex) {
        track(factory.StaveTie({ from: open.note, to: null, ...tieOpts }))
        track(factory.StaveTie({ from: null, to: note, ...tieOpts }))
      } else {
        track(factory.StaveTie({ from: open.note, to: note, ...tieOpts }))
      }
    }
    openTies.delete(key)
  }
  if (tieStart) openTies.set(key, { note, midi, systemIndex })
}
