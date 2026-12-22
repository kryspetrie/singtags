/**
 * While a chord preview paints ghosts on the piano roll, hide the written
 * harmony those ghosts replace. Melody stays so the tune does not drop out.
 */
import { melodyPartAtTick } from './melodyPass'
import type { TagRollNote, TagRollProject } from './types'

export type PreviewGhostSpan = {
  startTick: number
  durationTicks: number
  overlay?: boolean
}

function spansOverlap(
  a: { startTick: number; durationTicks: number },
  b: { startTick: number; durationTicks: number },
): boolean {
  const aEnd = a.startTick + Math.max(1, a.durationTicks)
  const bEnd = b.startTick + Math.max(1, b.durationTicks)
  return a.startTick < bEnd && b.startTick < aEnd
}

/** True when a non-melody note sits under an active (non-overlay) chord preview. */
export function noteHiddenByChordPreview(
  note: Pick<TagRollNote, 'partId' | 'startTick' | 'durationTicks'>,
  ghosts: readonly PreviewGhostSpan[] | null | undefined,
  project: Pick<TagRollProject, 'notes' | 'parts' | 'view'> & {
    melodyPasses?: TagRollProject['melodyPasses']
  },
): boolean {
  const preview = (ghosts ?? []).filter((g) => !g.overlay)
  if (!preview.length) return false
  if (!preview.some((g) => spansOverlap(note, g))) return false
  return note.partId !== melodyPartAtTick(project, note.startTick)
}
