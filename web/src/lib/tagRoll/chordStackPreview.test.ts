/**
 * @vitest-environment node
 */
import { describe, expect, it } from 'vitest'
import { BARBERSHOP_CHORDS, placeVoicingConcert } from './harmonizer/chords'
import { buildChordStackPreview } from './chordStackPreview'
import { createEmptyTagRollProject, normalizeTagRollProject } from './normalize'
import lilly from './defaultProjects/lillyMarleneV2.json'
import type { TagRollNote, TagRollProject } from './types'

function withStack(
  project: TagRollProject,
  opts: { rootPc: number; natureId: string; leadMidi: number; voicing: string; startTick?: number; durationTicks?: number },
): TagRollProject {
  const chord = BARBERSHOP_CHORDS.find((c) => c.id === opts.natureId)!
  const placed = placeVoicingConcert({
    chord,
    rootPc: opts.rootPc,
    leadMidi: opts.leadMidi,
    voicing: opts.voicing,
    clefFamily: 'ttbb',
    melodyStaff: 'upper',
  })!
  const byName: Record<string, number> = {
    Tenor: placed.tenor,
    Lead: placed.lead,
    Bari: placed.bari,
    Bass: placed.bass,
  }
  const startTick = opts.startTick ?? 0
  const durationTicks = opts.durationTicks ?? 480
  const notes: TagRollNote[] = project.parts.map((p) => ({
    id: p.id,
    partId: p.id,
    midi: byName[p.name]!,
    startTick,
    durationTicks,
  }))
  return { ...project, notes }
}

describe('buildChordStackPreview', () => {
  it('names a C major stack and lists concert note names', () => {
    const p = withStack(createEmptyTagRollProject(), {
      rootPc: 0,
      natureId: 'major',
      leadMidi: 64,
      voicing: '1531',
    })
    const preview = buildChordStackPreview({ project: p, tick: 0 })
    expect(preview.chordName).toBe('C')
    expect(preview.notes).toHaveLength(4)
    expect(preview.noteLine).toMatch(/Bass /)
    expect(preview.noteLine).toMatch(/Lead /)
    expect(preview.notes.every((n) => !n.held)).toBe(true)
  })

  it('includes a held Lead under a later harmony onset', () => {
    const p = createEmptyTagRollProject()
    const lead = p.parts.find((x) => x.name === 'Lead')!
    const tenor = p.parts.find((x) => x.name === 'Tenor')!
    const bari = p.parts.find((x) => x.name === 'Bari')!
    const bass = p.parts.find((x) => x.name === 'Bass')!
    p.notes = [
      { id: 'l', partId: lead.id, midi: 60, startTick: 0, durationTicks: 960 },
      { id: 't', partId: tenor.id, midi: 64, startTick: 480, durationTicks: 480 },
      { id: 'r', partId: bari.id, midi: 55, startTick: 480, durationTicks: 480 },
      { id: 'b', partId: bass.id, midi: 48, startTick: 480, durationTicks: 480 },
    ]
    const preview = buildChordStackPreview({ project: p, tick: 480 })
    const leadNote = preview.notes.find((n) => n.partId === lead.id)!
    expect(leadNote.held).toBe(true)
    expect(leadNote.concertMidi).toBe(60)
    expect(preview.notes).toHaveLength(4)
    expect(preview.chordName).toBe('C')
  })

  it('returns an empty stack when the cursor is before any notes', () => {
    const preview = buildChordStackPreview({
      project: createEmptyTagRollProject(),
      tick: 0,
    })
    expect(preview.notes).toEqual([])
    expect(preview.chordName).toBe('—')
    expect(preview.noteLine).toBe('No notes at the cursor')
    expect(preview.staves.length).toBeGreaterThan(0)
  })

  it('keeps the Lilly Marlene held Lead in the first full TTBB stack', () => {
    const p = normalizeTagRollProject(lilly)!
    const early = buildChordStackPreview({ project: p, tick: 1440 })
    expect(early.notes.map((n) => n.partName)).toEqual(['Lead'])
    const full = buildChordStackPreview({ project: p, tick: 2880 })
    expect(full.notes).toHaveLength(4)
    expect(full.notes.find((n) => n.partName === 'Lead')?.held).toBe(true)
    expect(full.chordName).toBe('F')
    expect(full.staves.map((s) => s.kind)).toEqual(['upper', 'lower'])
    const lead = full.notes.find((n) => n.partName === 'Lead')!
    expect(lead.writtenMidi).toBe(lead.concertMidi + 12)
  })
})
