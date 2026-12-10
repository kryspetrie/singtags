import { describe, expect, it } from 'vitest'
import { ref } from 'vue'
import { createEmptyTagRollProject } from '../../lib/tagRoll/normalize'
import { createTagRollSheetFormatActions } from './sheetFormat'

describe('resetSheetLayoutOverrides', () => {
  it('clears mark offsets and measure-section layout in one step', () => {
    const project = createEmptyTagRollProject({ title: 'Reset' })
    project.view.sheetChordOffsetY = -10
    project.view.sheetExprOffsetY = -4
    project.view.sheetChordGap = 1.5
    project.view.sheetChordMarkLayout = { 'span:0': { dx: 2, dy: -1 } }
    project.view.sheetMeasureLayout = { 0: { chordOffsetY: -8 } }
    project.tempoMarkers = [
      {
        id: 't1',
        tick: 0,
        bpm: 100,
        layout: { dx: 0, dy: -5 },
      } as (typeof project.tempoMarkers)[number],
    ]
    const current = ref(project)
    const { actions } = createTagRollSheetFormatActions({
      current,
      pushFormatHistory: () => {},
      withoutHistory: (fn: () => void) => fn(),
      patchView: (patch: Record<string, unknown>) => {
        Object.assign(current.value!.view, patch)
      },
      patchProject: (patch: Record<string, unknown>) => {
        Object.assign(current.value!, patch)
      },
    })

    actions.resetSheetLayoutOverrides()

    expect(current.value!.view.sheetChordOffsetY).toBe(0)
    expect(current.value!.view.sheetExprOffsetY).toBe(0)
    expect(current.value!.view.sheetChordGap).toBe(1)
    expect(current.value!.view.sheetChordMarkLayout).toEqual({})
    expect(current.value!.view.sheetMeasureLayout).toEqual({})
    expect(current.value!.tempoMarkers[0]?.layout).toBeUndefined()
  })
})
