/**
 * @vitest-environment happy-dom
 */
import { describe, expect, it } from 'vitest'
import { buildChordStackPreview } from '../chordStackPreview'
import { createEmptyTagRollProject } from '../normalize'
import { TAG_ROLL_PPQ } from '../types'
import { renderChordStackPreview } from './renderChordStackPreview'

describe('renderChordStackPreview', () => {
  it('draws quarter-note heads for a sounding TTBB stack and skips rests', async () => {
    const p = createEmptyTagRollProject()
    const lead = p.parts.find((x) => x.name === 'Lead')!
    const tenor = p.parts.find((x) => x.name === 'Tenor')!
    const bari = p.parts.find((x) => x.name === 'Bari')!
    const bass = p.parts.find((x) => x.name === 'Bass')!
    p.notes = [
      { id: 't', partId: tenor.id, midi: 67, startTick: 0, durationTicks: TAG_ROLL_PPQ * 2 },
      { id: 'l', partId: lead.id, midi: 60, startTick: 0, durationTicks: TAG_ROLL_PPQ * 2 },
      { id: 'r', partId: bari.id, midi: 55, startTick: 0, durationTicks: TAG_ROLL_PPQ },
      { id: 'b', partId: bass.id, midi: 48, startTick: 0, durationTicks: TAG_ROLL_PPQ },
    ]
    const preview = buildChordStackPreview({ project: p, tick: TAG_ROLL_PPQ })
    expect(preview.notes.map((n) => n.partName).sort()).toEqual(['Lead', 'Tenor'])
    const host = document.createElement('div')
    host.id = 'chord-preview-test'
    document.body.appendChild(host)
    await renderChordStackPreview({ host, project: p, preview })
    const svg = host.querySelector('svg')
    expect(svg).toBeTruthy()
    expect(host.querySelectorAll('.vf-stavenote, .vf-notehead, g.vf-stavenote').length).toBeGreaterThan(0)
    expect(host.innerHTML.toLowerCase()).not.toMatch(/rest/)
    host.remove()
  })
})
