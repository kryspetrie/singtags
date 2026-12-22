/**
 * Sketch-lane preview chrome for one live draft or a whole Chords session.
 */
import {
  previewDraftDirty,
  type HarmonyPreviewDraft,
} from './harmonyPreviewDraft'
import {
  chordsSessionDraftAuditioning,
  chordsSessionDraftDirty,
  type ChordsSessionDraft,
} from './chordsSessionDraft'
import {
  sketchLabel,
  sketchRomanDisplay,
} from './harmonySketch'
import type { ChordAnalysisMode, ChordAnalysisSegment } from '../../domain/arranging/chordAnalysisBar'
import type { TagRollProject } from './types'

export function lanePreviewDrafts(
  previewDraft: HarmonyPreviewDraft | null | undefined,
  sessionDrafts: readonly (HarmonyPreviewDraft | ChordsSessionDraft)[],
): HarmonyPreviewDraft[] {
  const dirtySession = sessionDrafts.filter((d) =>
    'momentId' in d ? chordsSessionDraftAuditioning(d) : previewDraftDirty(d),
  )
  if (sessionDrafts.some((d) => 'momentId' in d && chordsSessionDraftDirty(d))) {
    return dirtySession
  }
  if (dirtySession.length) return dirtySession
  return previewDraft ? [previewDraft] : []
}

export function previewDraftForSeg(
  drafts: readonly HarmonyPreviewDraft[],
  seg: Pick<ChordAnalysisSegment, 'id' | 'startTick' | 'endTick'>,
): HarmonyPreviewDraft | null {
  return (
    drafts.find((d) => {
      if (!previewDraftDirty(d)) return false
      if (d.id === seg.id) return true
      return d.startTick < seg.endTick && seg.startTick < d.endTick
    }) ?? null
  )
}

export function orphanPreviewDrafts(
  drafts: readonly HarmonyPreviewDraft[],
  segments: readonly Pick<ChordAnalysisSegment, 'startTick' | 'endTick'>[],
): HarmonyPreviewDraft[] {
  return drafts.filter((d) => {
    if (!previewDraftDirty(d) && d.baseline) return false
    return !segments.some((s) => s.startTick < d.endTick && d.startTick < s.endTick)
  })
}

export function previewLabelOfDraft(
  d: HarmonyPreviewDraft,
  project: TagRollProject,
  mode: ChordAnalysisMode,
): string {
  if (mode === 'roman') {
    const nextRoot =
      (project.harmonySketch ?? [])
        .filter((s) => s.locked && s.startTick >= d.endTick)
        .sort((a, b) => a.startTick - b.startTick)[0]?.rootPc ?? null
    return sketchRomanDisplay(
      d,
      project.tonality,
      project.tonalityMode ?? 'major',
      nextRoot,
    )
  }
  return sketchLabel(
    d,
    project.preferFlats,
    project.tonality,
    project.tonalityMode ?? 'major',
  )
}
