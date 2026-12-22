import { describe, expect, it } from 'vitest'
import { createEmptyTagRollProject } from './normalize'
import { metronomePreviewHits, previewScaleMidis } from './soundPreview'

describe('soundPreview', () => {
  it('builds an ascending major scale from the project tonic', () => {
    expect(previewScaleMidis(0, 'major')).toEqual([48, 50, 52, 53, 55, 57, 59, 60])
    expect(previewScaleMidis(9, 'minor')).toEqual([57, 59, 60, 62, 64, 65, 67, 69])
  })

  it('places one measure of quarter-note clicks on the beat grid', () => {
    const p = createEmptyTagRollProject({ title: 'Preview' })
    p.bpm = 60
    p.timeSignature = { numerator: 4, denominator: 4 }
    p.swing = { enabled: false, unit: 'eighth', style: 'triplet', amount: 0 }
    const hits = metronomePreviewHits(p)
    expect(hits).toHaveLength(4)
    expect(hits.map((h) => h.downbeat)).toEqual([true, false, false, false])
    expect(hits.map((h) => h.atSec)).toEqual([0, 1, 2, 3])
  })

  it('uses swung subdivision times when swing is on', () => {
    const p = createEmptyTagRollProject({ title: 'Swing preview' })
    p.bpm = 60
    p.timeSignature = { numerator: 4, denominator: 4 }
    p.swing = { enabled: true, unit: 'eighth', style: 'triplet', amount: 1 }
    const hits = metronomePreviewHits(p)
    expect(hits.length).toBe(8)
    expect(hits[0]).toEqual({ atSec: 0, downbeat: true })
    expect(hits[1]!.atSec).toBeCloseTo(2 / 3, 5)
    expect(hits[1]!.downbeat).toBe(false)
    expect(hits.every((h) => h.atSec < 4)).toBe(true)
  })
})
