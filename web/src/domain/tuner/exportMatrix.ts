/**
 * Downsample FFT / Spec magnitude grids for CSV/JSON exports.
 * Keeps row counts manageable via explicit time-step + freq-bucket budgets.
 */
import {
  hzAtFraction,
  resampleSpectrogramColumn,
  type SpectrogramRing,
} from '../../audio/tuner/spectrogramRing'
import type { FftSpectrumView } from '../../audio/tuner/fftPeaks'

export type TunerExportFreqRange = 'window' | 'full'
export type TunerExportTimeRange = 'all' | 'recent'

export type TunerExportGrid = {
  fMinHz: number
  fMaxHz: number
  scale: 'log' | 'linear'
  timeSteps: number
  freqBuckets: number
  /** Approx seconds between successive exported time columns (Spec). */
  columnSec: number | null
  /** Row-major magnitudes 0…1 — length = timeSteps * freqBuckets (FFT: timeSteps=1). */
  values: Float32Array
  hzAxis: number[]
  /** Time axis seconds (0 = oldest exported column). */
  timeSec: number[]
}

export type BuildSpecExportGridOpts = {
  ring: SpectrogramRing
  viewFMinHz: number
  viewFMaxHz: number
  viewScale: 'log' | 'linear'
  freqRange: TunerExportFreqRange
  timeRange: TunerExportTimeRange
  timeSteps: number
  freqBuckets: number
  /** Approx seconds per capture column (hop). */
  columnSec?: number
}

export type BuildFftExportGridOpts = {
  spectrum: FftSpectrumView
  freqBuckets: number
}

function clampInt(n: number, lo: number, hi: number): number {
  if (!Number.isFinite(n)) return lo
  return Math.max(lo, Math.min(hi, Math.round(n)))
}

/** Evenly pick `count` indices from `[0, length)`. */
export function sampleIndices(length: number, count: number): number[] {
  const n = Math.max(0, length | 0)
  const k = clampInt(count, 0, Math.max(0, n))
  if (k <= 0 || n <= 0) return []
  if (k >= n) return Array.from({ length: n }, (_, i) => i)
  if (k === 1) return [n - 1]
  const out: number[] = []
  for (let i = 0; i < k; i++) {
    out.push(Math.round((i * (n - 1)) / (k - 1)))
  }
  return out
}

function hzAxisForBand(
  fMinHz: number,
  fMaxHz: number,
  scale: 'log' | 'linear',
  buckets: number,
): number[] {
  const n = Math.max(1, buckets)
  const axis: number[] = []
  const view = { fMinHz, fMaxHz, scale }
  for (let i = 0; i < n; i++) {
    axis.push(hzAtFraction(view, (i + 0.5) / n))
  }
  return axis
}

/** Max-pool a log/linear display bin row into `buckets` samples across the same band. */
function resampleBinRow(
  bins: ArrayLike<number>,
  srcFMin: number,
  srcFMax: number,
  srcScale: 'log' | 'linear',
  dstFMin: number,
  dstFMax: number,
  dstScale: 'log' | 'linear',
  buckets: number,
): Float32Array {
  const out = new Float32Array(Math.max(1, buckets))
  const src = { fMinHz: srcFMin, fMaxHz: srcFMax, scale: srcScale, binCount: bins.length }
  const dst = { fMinHz: dstFMin, fMaxHz: dstFMax, scale: dstScale }
  // Fake a one-column ring so we can reuse Spec resampling.
  const col = bins instanceof Float32Array ? bins : Float32Array.from(bins as ArrayLike<number>)
  resampleSpectrogramColumn(col, src, dst, out)
  return out
}

export function buildSpecExportGrid(opts: BuildSpecExportGridOpts): TunerExportGrid | null {
  const ring = opts.ring
  const cols = ring.columns
  if (!cols.length) return null

  const freqBuckets = clampInt(opts.freqBuckets, 8, 512)
  const timeSteps = clampInt(opts.timeSteps, 1, 600)
  const fMin =
    opts.freqRange === 'full' ? ring.fMinHz : Math.max(ring.fMinHz, opts.viewFMinHz)
  const fMax =
    opts.freqRange === 'full' ? ring.fMaxHz : Math.min(ring.fMaxHz, opts.viewFMaxHz)
  if (!(fMax > fMin)) return null

  const scale = opts.freqRange === 'full' ? ring.scale : opts.viewScale
  const columnSec = opts.columnSec != null && opts.columnSec > 0 ? opts.columnSec : null

  let sourceCols = cols
  if (opts.timeRange === 'recent') {
    const take = Math.min(cols.length, timeSteps)
    sourceCols = cols.slice(cols.length - take)
  }
  const idx = sampleIndices(sourceCols.length, Math.min(timeSteps, sourceCols.length))
  const values = new Float32Array(idx.length * freqBuckets)
  const viewCol = new Float32Array(freqBuckets)
  const capture = {
    binCount: ring.binCount,
    fMinHz: ring.fMinHz,
    fMaxHz: ring.fMaxHz,
    scale: ring.scale,
  }
  const view = { fMinHz: fMin, fMaxHz: fMax, scale }
  for (let t = 0; t < idx.length; t++) {
    const col = sourceCols[idx[t]!]!
    resampleSpectrogramColumn(col, capture, view, viewCol)
    values.set(viewCol, t * freqBuckets)
  }

  const timeSec = idx.map((i, t) =>
    columnSec != null ? t * columnSec : i / Math.max(1, sourceCols.length - 1),
  )

  return {
    fMinHz: fMin,
    fMaxHz: fMax,
    scale,
    timeSteps: idx.length,
    freqBuckets,
    columnSec,
    values,
    hzAxis: hzAxisForBand(fMin, fMax, scale, freqBuckets),
    timeSec,
  }
}

export function buildFftExportGrid(opts: BuildFftExportGridOpts): TunerExportGrid | null {
  const spec = opts.spectrum
  if (!spec.bins.length) return null
  const freqBuckets = clampInt(opts.freqBuckets, 8, 512)
  const row = resampleBinRow(
    spec.bins,
    spec.fMinHz,
    spec.fMaxHz,
    'log',
    spec.fMinHz,
    spec.fMaxHz,
    'log',
    freqBuckets,
  )
  return {
    fMinHz: spec.fMinHz,
    fMaxHz: spec.fMaxHz,
    scale: 'log',
    timeSteps: 1,
    freqBuckets,
    columnSec: null,
    values: row,
    hzAxis: hzAxisForBand(spec.fMinHz, spec.fMaxHz, 'log', freqBuckets),
    timeSec: [0],
  }
}

/** Long-form CSV: one magnitude cell per row (keeps columns few). */
export function exportGridToCsv(grid: TunerExportGrid): string {
  const lines = [
    '# singtags.tuner.grid.v1',
    `# fMinHz=${grid.fMinHz}`,
    `# fMaxHz=${grid.fMaxHz}`,
    `# scale=${grid.scale}`,
    `# timeSteps=${grid.timeSteps}`,
    `# freqBuckets=${grid.freqBuckets}`,
    grid.columnSec != null ? `# columnSec=${grid.columnSec}` : '# columnSec=',
    'tIndex,tSec,hz,magnitude',
  ]
  for (let t = 0; t < grid.timeSteps; t++) {
    const tSec = grid.timeSec[t] ?? t
    for (let b = 0; b < grid.freqBuckets; b++) {
      const hz = grid.hzAxis[b] ?? 0
      const mag = grid.values[t * grid.freqBuckets + b] ?? 0
      lines.push(`${t},${tSec.toFixed(4)},${hz.toFixed(3)},${mag.toFixed(5)}`)
    }
  }
  return lines.join('\n')
}

/** Rough export size preview for the UI. */
export function estimateExportCells(timeSteps: number, freqBuckets: number): number {
  return clampInt(timeSteps, 1, 600) * clampInt(freqBuckets, 8, 512)
}
