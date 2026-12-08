import { describe, expect, it } from 'vitest'
import {
  autoFixEpisodeDeferHistory,
  closeAutoFixEpisode,
  createSheetAutoFixEpisodeState,
  noteAutoFixPass,
} from './sheetAutoFixEpisode'

describe('sheetAutoFixEpisode', () => {
  it('first pass does not defer; second pass defers', () => {
    let s = createSheetAutoFixEpisodeState()
    expect(autoFixEpisodeDeferHistory(s)).toBe(false)
    const n1 = noteAutoFixPass(s, {
      changed: true,
      globalApplied: true,
      measurePatchCount: 0,
    })
    s = n1.state
    expect(n1.provisionalStatus).toContain('Raised globals')
    expect(autoFixEpisodeDeferHistory(s)).toBe(true)
    const n2 = noteAutoFixPass(s, {
      changed: true,
      globalApplied: false,
      measurePatchCount: 3,
      measureIndices: [0, 2, 5],
    })
    expect(n2.state.measurePatchCount).toBe(3)
    expect(n2.provisionalStatus).toContain('cleared m1,3,6')
    const closed = closeAutoFixEpisode(n2.state)
    expect(closed.state.open).toBe(false)
    expect(closed.finalStatus).toContain('Raised globals')
  })

  it('unchanged pass does not open an episode', () => {
    const s = createSheetAutoFixEpisodeState()
    const n = noteAutoFixPass(s, {
      changed: false,
      globalApplied: false,
      measurePatchCount: 0,
    })
    expect(n.state.open).toBe(false)
    expect(n.provisionalStatus).toBeNull()
  })
})
