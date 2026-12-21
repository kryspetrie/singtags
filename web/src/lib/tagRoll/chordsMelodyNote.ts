/**
 * Which melody note the Chords dock filters / seeds from.
 * Prefers selection, then a note under the selected Sketch span, then playhead,
 * then an inspect range — never a note from outside a selected range.
 */
import { notesAtTick } from './notesAtTick'
import { melodyPartAtTick } from './melodyPass'
import type { TagRollNote, TagRollProject } from './types'

export function resolveChordsMelodyNote(opts: {
  project: TagRollProject
  melodyNotes: readonly TagRollNote[]
  selectedNote: TagRollNote | null | undefined
  selectedSketch: { startTick: number; endTick: number } | null | undefined
  inspectRange: { startTick: number; endTick: number } | null | undefined
}): TagRollNote | null {
  const { project: p, melodyNotes: sorted } = opts
  const underRange = (startTick: number, endTick: number): TagRollNote | null =>
    sorted.find(
      (n) => n.startTick < endTick && n.startTick + n.durationTicks > startTick,
    ) ?? null

  const sel = opts.selectedNote
  if (sel && sel.partId === melodyPartAtTick(p, sel.startTick)) return sel

  const sketch = opts.selectedSketch
  if (sketch) {
    const under = underRange(sketch.startTick, sketch.endTick)
    if (under) return under
  }

  const atPlay = melodyPartAtTick(p, p.view.playheadTick)
  const at = notesAtTick(p.notes, p.view.playheadTick).filter((n) => n.partId === atPlay)
  if (at.length) return at.slice().sort((a, b) => a.midi - b.midi)[0] ?? null

  const range = opts.inspectRange
  if (range && range.endTick > range.startTick) {
    return underRange(range.startTick, range.endTick)
  }

  if (!sorted.length) return null
  const tick = p.view.playheadTick
  return sorted.find((n) => n.startTick >= tick) ?? sorted[sorted.length - 1] ?? null
}
