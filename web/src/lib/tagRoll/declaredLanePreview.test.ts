/**
 * @vitest-environment node
 */
import { describe, expect, it } from 'vitest'
import {
  lanePreviewDrafts,
  orphanPreviewDrafts,
  previewDraftForSeg,
} from './declaredLanePreview'
import type { HarmonyPreviewDraft } from './harmonyPreviewDraft'

function draft(partial: Partial<HarmonyPreviewDraft> & Pick<HarmonyPreviewDraft, 'id' | 'startTick' | 'endTick' | 'rootPc'>): HarmonyPreviewDraft {
  return {
    quality: 'major',
    baseline: { rootPc: 0, quality: 'major' },
    source: 'harmonize',
    ...partial,
  }
}

describe('declaredLanePreview', () => {
  it('lets session drafts replace the single live preview on the lane', () => {
    const live = draft({ id: 'live', startTick: 0, endTick: 480, rootPc: 5 })
    const session = [
      draft({ id: 'a', startTick: 0, endTick: 480, rootPc: 7, quality: 'seventh' }),
      draft({ id: 'b', startTick: 480, endTick: 960, rootPc: 2 }),
    ]
    expect(lanePreviewDrafts(live, session).map((d) => d.id)).toEqual(['a', 'b'])
    expect(lanePreviewDrafts(live, []).map((d) => d.id)).toEqual(['live'])
  })

  it('hides a session draft that is temporarily hearing the original', () => {
    const live = draft({ id: 'live', startTick: 0, endTick: 480, rootPc: 5 })
    const session = [
      {
        ...draft({ id: 'a', startTick: 0, endTick: 480, rootPc: 7, quality: 'seventh' }),
        momentId: 'm1',
        auditionOff: true,
      },
    ]
    expect(lanePreviewDrafts(live, session).map((d) => d.id)).toEqual([])
  })

  it('finds the dirty draft covering a Sketch cell and lists orphan hole previews', () => {
    const drafts = [
      draft({ id: 'sk', startTick: 0, endTick: 480, rootPc: 7, quality: 'seventh' }),
      draft({ id: 'hole', startTick: 960, endTick: 1440, rootPc: 5, baseline: null }),
    ]
    expect(previewDraftForSeg(drafts, { id: 'sk', startTick: 0, endTick: 480 })?.rootPc).toBe(7)
    expect(orphanPreviewDrafts(drafts, [{ startTick: 0, endTick: 480 }]).map((d) => d.id)).toEqual(['hole'])
  })
})
