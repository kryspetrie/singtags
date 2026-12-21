/**
 * @vitest-environment node
 */
import { describe, expect, it } from 'vitest'
import { createEmptyTagRollProject } from './normalize'
import { resolveChordsMelodyNote } from './chordsMelodyNote'

describe('resolveChordsMelodyNote', () => {
  it('prefers the selected melody note', () => {
    const p = createEmptyTagRollProject({ title: 't' })
    const lead = p.parts.find((x) => x.name === 'Lead')!
    const n1 = {
      id: 'a',
      partId: lead.id,
      midi: 60,
      startTick: 0,
      durationTicks: 480,
    }
    const n2 = { ...n1, id: 'b', startTick: 480, midi: 62 }
    p.notes = [n1, n2]
    expect(
      resolveChordsMelodyNote({
        project: p,
        melodyNotes: [n1, n2],
        selectedNote: n2,
        selectedSketch: null,
        inspectRange: null,
      })?.id,
    ).toBe('b')
  })

  it('uses a melody note under the selected Sketch span', () => {
    const p = createEmptyTagRollProject({ title: 't' })
    const lead = p.parts.find((x) => x.name === 'Lead')!
    const n1 = {
      id: 'a',
      partId: lead.id,
      midi: 60,
      startTick: 480,
      durationTicks: 480,
    }
    p.notes = [n1]
    p.view.playheadTick = 0
    expect(
      resolveChordsMelodyNote({
        project: p,
        melodyNotes: [n1],
        selectedNote: null,
        selectedSketch: { startTick: 480, endTick: 960 },
        inspectRange: null,
      })?.id,
    ).toBe('a')
  })
})
