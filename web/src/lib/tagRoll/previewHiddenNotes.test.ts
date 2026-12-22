import { describe, expect, it } from 'vitest'
import { createEmptyTagRollProject } from './normalize'
import { noteHiddenByChordPreview } from './previewHiddenNotes'

function projectWithStack() {
  const project = createEmptyTagRollProject({ title: 'Preview hide' })
  const lead = project.parts.find((p) => p.name === 'Lead')!
  const bari = project.parts.find((p) => p.name === 'Bari')!
  const bass = project.parts.find((p) => p.name === 'Bass')!
  const tenor = project.parts.find((p) => p.name === 'Tenor')!
  project.notes = [
    { id: 'l', partId: lead.id, midi: 64, startTick: 0, durationTicks: 480 },
    { id: 't', partId: tenor.id, midi: 67, startTick: 0, durationTicks: 480 },
    { id: 'r', partId: bari.id, midi: 60, startTick: 0, durationTicks: 480 },
    { id: 'b', partId: bass.id, midi: 55, startTick: 0, durationTicks: 480 },
    { id: 'later', partId: bari.id, midi: 59, startTick: 480, durationTicks: 480 },
  ]
  return { project, lead, bari }
}

describe('noteHiddenByChordPreview', () => {
  it('hides written harmony under preview ghosts and keeps the melody', () => {
    const { project } = projectWithStack()
    const ghosts = [
      { startTick: 0, durationTicks: 480 },
      { startTick: 0, durationTicks: 480 },
      { startTick: 0, durationTicks: 480 },
    ]
    const hidden = project.notes
      .filter((n) => noteHiddenByChordPreview(n, ghosts, project))
      .map((n) => n.id)
      .sort()
    expect(hidden).toEqual(['b', 'r', 't'])
  })

  it('leaves notes outside the preview span and overlay ghosts alone', () => {
    const { project, bari } = projectWithStack()
    const later = project.notes.find((n) => n.id === 'later')!
    expect(
      noteHiddenByChordPreview(later, [{ startTick: 0, durationTicks: 480 }], project),
    ).toBe(false)
    expect(
      noteHiddenByChordPreview(
        { partId: bari.id, startTick: 0, durationTicks: 480 },
        [{ startTick: 0, durationTicks: 480, overlay: true }],
        project,
      ),
    ).toBe(false)
  })
})
