/**
 * @vitest-environment happy-dom
 */
import { describe, expect, it } from 'vitest'
import {
  applySheetPartMuteStyles,
  stampSheetPartIdsOnNotes,
} from './sheetScoreOverlays'
import type { TagRollPartMix } from '../types'

function mixRow(
  partId: string,
  patch: Partial<Omit<TagRollPartMix, 'partId'>> = {},
): TagRollPartMix {
  return {
    partId,
    volume: 1,
    pan: 0,
    mute: false,
    solo: false,
    ...patch,
  }
}

describe('applySheetPartMuteStyles', () => {
  it('toggles sheet-part-muted from mix mute/solo', () => {
    const host = document.createElement('div')
    const a = document.createElementNS('http://www.w3.org/2000/svg', 'g')
    a.setAttribute('data-part-id', 'tenor')
    const b = document.createElementNS('http://www.w3.org/2000/svg', 'text')
    b.setAttribute('data-part-id', 'lead')
    host.append(a, b)

    applySheetPartMuteStyles(host, [
      mixRow('tenor', { mute: true }),
      mixRow('lead'),
    ])
    expect(a.classList.contains('sheet-part-muted')).toBe(true)
    expect(b.classList.contains('sheet-part-muted')).toBe(false)

    applySheetPartMuteStyles(host, [
      mixRow('tenor'),
      mixRow('lead', { solo: true }),
    ])
    expect(a.classList.contains('sheet-part-muted')).toBe(true)
    expect(b.classList.contains('sheet-part-muted')).toBe(false)
  })

  it('stamps beams and ties with the note’s part id', () => {
    const noteEl = document.createElementNS('http://www.w3.org/2000/svg', 'g')
    const beamEl = document.createElementNS('http://www.w3.org/2000/svg', 'g')
    const tieEl = document.createElementNS('http://www.w3.org/2000/svg', 'path')
    document.body.append(noteEl, beamEl, tieEl)
    noteEl.id = 'note-a'
    beamEl.id = 'beam-a'
    tieEl.id = 'tie-a'

    const note = {
      getSVGElement: () => document.getElementById('note-a')!,
      getBeam: () => ({
        getSVGElement: () => document.getElementById('beam-a')!,
      }),
    }
    stampSheetPartIdsOnNotes(
      [{ tick: 0, note: note as never, preferAnchor: true, partId: 'tenor' }],
      [{ tie: { getSVGElement: () => document.getElementById('tie-a')! }, partId: 'tenor' }],
    )
    expect(noteEl.getAttribute('data-part-id')).toBe('tenor')
    expect(beamEl.getAttribute('data-part-id')).toBe('tenor')
    expect(tieEl.getAttribute('data-part-id')).toBe('tenor')
    noteEl.remove()
    beamEl.remove()
    tieEl.remove()
  })
})
