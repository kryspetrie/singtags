/**
 * In-memory Chords-session drafts. Picks persist while walking so Play can
 * hear the progression before Apply all / Reset all finalizes the pass.
 */
import {
  previewDraftDirty,
  previewOverlapsRange,
  sketchSpansForAudition,
  type HarmonyPreviewBaseline,
  type HarmonyPreviewDraft,
} from './harmonyPreviewDraft'
import type { HarmonySketchQuality, HarmonySketchSpan, TagRollNote } from './types'

export type ChordsSessionApplyMode = 'sketch' | 'stack'

export type ChordsSessionGhost = {
  midi: number
  startTick: number
  durationTicks: number
  color: string
  role?: string
  overlay?: boolean
}

export type ChordsSessionDraft = HarmonyPreviewDraft & {
  momentId: string
  natureId: string
  applyMode: ChordsSessionApplyMode
  voicing: string | null
  register: string
  spread: boolean
  melodyNoteId: string | null
  spanId: string | null
  ghosts: ChordsSessionGhost[]
  /** User changed inversion/register while the chord still matches the seed. */
  userEdited?: boolean
  /** Temporarily hear the original chord without dropping the draft. */
  auditionOff?: boolean
}

export function chordsSessionDraftAuditioning(draft: ChordsSessionDraft): boolean {
  return chordsSessionDraftDirty(draft) && !draft.auditionOff
}

export function chordsSessionDraftDirty(draft: ChordsSessionDraft): boolean {
  return previewDraftDirty(draft) || !!draft.userEdited
}

export function dirtyChordsSessionDrafts(
  drafts: readonly ChordsSessionDraft[],
): ChordsSessionDraft[] {
  return drafts.filter(chordsSessionDraftDirty)
}

export function draftForMoment(
  drafts: readonly ChordsSessionDraft[],
  momentId: string | null | undefined,
  tick?: number | null,
): ChordsSessionDraft | null {
  if (momentId) {
    const byId = drafts.find((d) => d.momentId === momentId)
    if (byId) return byId
  }
  if (tick == null) return null
  return drafts.find((d) => d.startTick <= tick && tick < d.endTick) ?? null
}

export function upsertChordsSessionDraft(
  drafts: readonly ChordsSessionDraft[],
  next: ChordsSessionDraft,
): ChordsSessionDraft[] {
  const rest = drafts.filter(
    (d) => d.momentId !== next.momentId && !(d.startTick < next.endTick && next.startTick < d.endTick),
  )
  if (!chordsSessionDraftDirty(next)) return rest
  const prev = drafts.find((d) => d.momentId === next.momentId)
  const keepOff =
    !!prev?.auditionOff &&
    prev.rootPc === next.rootPc &&
    prev.quality === next.quality &&
    prev.voicing === next.voicing &&
    prev.register === next.register &&
    prev.spread === next.spread
  const stored = keepOff ? { ...next, auditionOff: true } : next
  return [...rest, stored].sort((a, b) => a.startTick - b.startTick)
}

export function removeChordsSessionDraft(
  drafts: readonly ChordsSessionDraft[],
  momentId: string,
): ChordsSessionDraft[] {
  return drafts.filter((d) => d.momentId !== momentId)
}

/** Session drafts win; otherwise keep the single live Coach/Chords preview. */
export function auditionPreviewDrafts(
  session: readonly ChordsSessionDraft[],
  current: HarmonyPreviewDraft | null,
): HarmonyPreviewDraft[] {
  const dirty = dirtyChordsSessionDrafts(session)
  if (dirty.length) return dirty.filter(chordsSessionDraftAuditioning)
  return current ? [current] : []
}

export function sketchSpansForSessionAudition(
  spans: readonly HarmonySketchSpan[],
  drafts: readonly HarmonyPreviewDraft[],
): HarmonySketchSpan[] {
  return drafts.reduce(
    (acc, draft) => sketchSpansForAudition(acc, draft),
    spans.filter((s) => s.locked),
  )
}

export function sessionPreviewOverlapsRange(
  drafts: readonly HarmonyPreviewDraft[],
  startTick: number,
  endTick: number,
): boolean {
  return drafts.some((d) => previewOverlapsRange(d, startTick, endTick))
}

export function auditionDraftAtTick(
  drafts: readonly HarmonyPreviewDraft[],
  tick: number,
): HarmonyPreviewDraft | null {
  return drafts.find((d) => previewOverlapsRange(d, tick, tick + 1)) ?? null
}

export function notesForSessionPreviewTransport(opts: {
  notes: readonly TagRollNote[]
  drafts: readonly HarmonyPreviewDraft[]
  melodyAt: (tick: number) => string | null
}): TagRollNote[] {
  const dirty = opts.drafts.filter(previewDraftDirty)
  if (!dirty.length) return [...opts.notes]
  return opts.notes.filter((note) => {
    const hit = dirty.some((d) => {
      const end = note.startTick + Math.max(1, note.durationTicks)
      return note.startTick < d.endTick && d.startTick < end
    })
    if (!hit) return true
    return opts.melodyAt(note.startTick) === note.partId
  })
}

export function sessionGhostNotes(
  drafts: readonly ChordsSessionDraft[],
): ChordsSessionGhost[] {
  return drafts
    .filter((d) => chordsSessionDraftAuditioning(d) && d.applyMode === 'stack')
    .flatMap((d) => d.ghosts)
}

export function baselineOf(
  rootPc: number,
  quality: HarmonySketchQuality,
): HarmonyPreviewBaseline {
  return { rootPc, quality }
}
