/**
 * @vitest-environment node
 */
import { describe, expect, it } from 'vitest'
import {
  auditionPreviewDrafts,
  dirtyChordsSessionDrafts,
  draftForMoment,
  notesForSessionPreviewTransport,
  sketchSpansForSessionAudition,
  upsertChordsSessionDraft,
  type ChordsSessionDraft,
} from './chordsSessionDraft'
import type { HarmonySketchSpan, TagRollNote } from './types'

function draft(
  partial: Partial<ChordsSessionDraft> & Pick<ChordsSessionDraft, 'momentId' | 'startTick' | 'endTick' | 'rootPc'>,
): ChordsSessionDraft {
  return {
    id: partial.momentId,
    quality: 'major',
    baseline: null,
    source: 'harmonize',
    natureId: 'major',
    applyMode: 'sketch',
    voicing: null,
    register: 'closed',
    spread: false,
    melodyNoteId: null,
    spanId: null,
    ghosts: [],
    ...partial,
  }
}

describe('chordsSessionDraft', () => {
  it('keeps dirty drafts and drops a same-as-baseline rewrite', () => {
    const a = draft({ momentId: 'm1', startTick: 0, endTick: 480, rootPc: 0 })
    let list = upsertChordsSessionDraft([], a)
    expect(list).toHaveLength(1)
    list = upsertChordsSessionDraft(list, {
      ...a,
      rootPc: 0,
      baseline: { rootPc: 0, quality: 'major' },
    })
    expect(list).toHaveLength(0)
  })

  it('finds a draft by moment id or tick', () => {
    const list = [
      draft({ momentId: 'm1', startTick: 0, endTick: 480, rootPc: 0 }),
      draft({ momentId: 'm2', startTick: 480, endTick: 960, rootPc: 7, quality: 'seventh' }),
    ]
    expect(draftForMoment(list, 'm2')?.rootPc).toBe(7)
    expect(draftForMoment(list, null, 100)?.momentId).toBe('m1')
  })

  it('overlays every dirty draft onto locked Sketch for Play', () => {
    const spans: HarmonySketchSpan[] = [
      { id: 'c', startTick: 0, endTick: 480, rootPc: 0, quality: 'major', source: 'user', locked: true },
      { id: 'g', startTick: 480, endTick: 960, rootPc: 7, quality: 'seventh', source: 'user', locked: true },
    ]
    const drafts = [
      draft({
        momentId: 'c',
        startTick: 0,
        endTick: 480,
        rootPc: 5,
        quality: 'major',
        baseline: { rootPc: 0, quality: 'major' },
      }),
      draft({
        momentId: 'g',
        startTick: 480,
        endTick: 960,
        rootPc: 2,
        quality: 'minor',
        baseline: { rootPc: 7, quality: 'seventh' },
      }),
    ]
    const out = sketchSpansForSessionAudition(spans, drafts)
    expect(out.map((s) => s.rootPc).sort((a, b) => a - b)).toEqual([2, 5])
  })

  it('prefers session drafts over the single live preview', () => {
    const session = [draft({ momentId: 'm1', startTick: 0, endTick: 480, rootPc: 5 })]
    const current = draft({ momentId: 'live', startTick: 480, endTick: 960, rootPc: 7 })
    expect(auditionPreviewDrafts(session, current).map((d) => d.rootPc)).toEqual([5])
    expect(auditionPreviewDrafts([], current).map((d) => d.rootPc)).toEqual([7])
    expect(
      auditionPreviewDrafts([{ ...session[0]!, auditionOff: true }], current).map((d) => d.rootPc),
    ).toEqual([])
  })

  it('mutes written harmony under every dirty draft and keeps melody', () => {
    const notes: TagRollNote[] = [
      { id: 'l1', partId: 'lead', midi: 60, startTick: 0, durationTicks: 480 },
      { id: 'b1', partId: 'bass', midi: 48, startTick: 0, durationTicks: 480 },
      { id: 'l2', partId: 'lead', midi: 62, startTick: 480, durationTicks: 480 },
      { id: 'b2', partId: 'bass', midi: 43, startTick: 480, durationTicks: 480 },
    ]
    const drafts = [
      draft({ momentId: 'm1', startTick: 0, endTick: 480, rootPc: 5 }),
      draft({ momentId: 'm2', startTick: 480, endTick: 960, rootPc: 7 }),
    ]
    const out = notesForSessionPreviewTransport({
      notes,
      drafts,
      melodyAt: () => 'lead',
    })
    expect(out.map((n) => n.id)).toEqual(['l1', 'l2'])
    expect(dirtyChordsSessionDrafts(drafts)).toHaveLength(2)
  })

  it('keeps a temporary original-hear toggle until the draft chord changes', () => {
    const a = draft({ momentId: 'm1', startTick: 0, endTick: 480, rootPc: 5, auditionOff: true })
    const same = upsertChordsSessionDraft([a], draft({ momentId: 'm1', startTick: 0, endTick: 480, rootPc: 5 }))
    expect(same[0]?.auditionOff).toBe(true)
    const changed = upsertChordsSessionDraft(same, draft({ momentId: 'm1', startTick: 0, endTick: 480, rootPc: 7 }))
    expect(changed[0]?.auditionOff).toBeFalsy()
  })

  it('treats a same-chord voicing edit as a dirty session draft', () => {
    const a = draft({
      momentId: 'm1',
      startTick: 0,
      endTick: 480,
      rootPc: 0,
      baseline: { rootPc: 0, quality: 'major' },
      userEdited: true,
    })
    expect(upsertChordsSessionDraft([], a)).toHaveLength(1)
  })
})
