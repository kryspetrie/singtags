import { describe, expect, it } from 'vitest'
import {
  createSpectrogramRing,
  pushSpectrogramColumn,
} from '../../audio/tuner/spectrogramRing'
import {
  buildFftExportGrid,
  buildSpecExportGrid,
  estimateExportCells,
  exportGridToCsv,
  sampleIndices,
} from './exportMatrix'

describe('sampleIndices', () => {
  it('covers endpoints when subsampling', () => {
    expect(sampleIndices(10, 3)).toEqual([0, 5, 9])
    expect(sampleIndices(5, 5)).toEqual([0, 1, 2, 3, 4])
    expect(sampleIndices(8, 1)).toEqual([7])
  })
})

describe('buildSpecExportGrid', () => {
  it('downsamples history into a budgeted grid', () => {
    const ring = createSpectrogramRing(32, 40, { fMinHz: 20, fMaxHz: 2000, scale: 'log' })
    for (let i = 0; i < 20; i++) {
      const col = new Float32Array(32)
      col[i % 32] = 1
      pushSpectrogramColumn(ring, col)
    }
    const grid = buildSpecExportGrid({
      ring,
      viewFMinHz: 100,
      viewFMaxHz: 800,
      viewScale: 'log',
      freqRange: 'window',
      timeRange: 'all',
      timeSteps: 5,
      freqBuckets: 8,
      columnSec: 0.043,
    })
    expect(grid).not.toBeNull()
    expect(grid!.timeSteps).toBe(5)
    expect(grid!.freqBuckets).toBe(8)
    expect(grid!.values).toHaveLength(40)
    expect(grid!.fMinHz).toBeGreaterThanOrEqual(100)
    expect(grid!.fMaxHz).toBeLessThanOrEqual(800)
    const csv = exportGridToCsv(grid!)
    expect(csv).toContain('tIndex,tSec,hz,magnitude')
    expect(csv.split('\n').length).toBeGreaterThan(40)
  })

  it('can export full hearing band', () => {
    const ring = createSpectrogramRing(16, 10, { fMinHz: 20, fMaxHz: 20_000, scale: 'log' })
    pushSpectrogramColumn(ring, new Float32Array(16).fill(0.5))
    const grid = buildSpecExportGrid({
      ring,
      viewFMinHz: 70,
      viewFMaxHz: 700,
      viewScale: 'log',
      freqRange: 'full',
      timeRange: 'recent',
      timeSteps: 4,
      freqBuckets: 16,
    })
    expect(grid!.fMinHz).toBe(20)
    expect(grid!.fMaxHz).toBe(20_000)
    expect(grid!.freqBuckets).toBe(16)
  })
})

describe('buildFftExportGrid', () => {
  it('resamples a single spectrum frame', () => {
    const bins = new Float32Array(40)
    bins[10] = 1
    const grid = buildFftExportGrid({
      spectrum: { bins, fMinHz: 70, fMaxHz: 700, peaks: [] },
      freqBuckets: 16,
    })
    expect(grid!.timeSteps).toBe(1)
    expect(grid!.values).toHaveLength(16)
    expect(estimateExportCells(60, 64)).toBe(3840)
  })
})
