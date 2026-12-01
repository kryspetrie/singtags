/**
 * Digital Tuner export — PNG snapshot (default) or CSV/JSON data grids.
 */
import type { ChordStackScore } from './chordStack'
import type { TuneReading } from './tuneTarget'
import { buildTunerExportSnapshot, tunerExportToCsv } from './exportSchema'
import {
  buildFftExportGrid,
  buildSpecExportGrid,
  exportGridToCsv,
  type TunerExportFreqRange,
  type TunerExportGrid,
  type TunerExportTimeRange,
} from './exportMatrix'
import type { FftPeak, FftSpectrumView } from '../../audio/tuner/fftPeaks'
import type { SpectrogramRing } from '../../audio/tuner/spectrogramRing'
import type { DigitalTunerPrefs } from '../../lib/preferences/digitalTuner'

export type TunerExportFormat = 'png' | 'csv' | 'json'

export type TunerExportRequest = {
  format: TunerExportFormat
  surface: DigitalTunerPrefs['analyzeSurface']
  a4Hz: number
  prefs: DigitalTunerPrefs
  fftPeaks: readonly FftPeak[]
  fftSpectrum: FftSpectrumView | null
  chordScore: ChordStackScore | null
  reading: TuneReading | null
  specRing: SpectrogramRing | null
  /** Approx seconds per Spec capture column. */
  specColumnSec?: number
  /** PNG / data grid options */
  timeSteps: number
  freqBuckets: number
  timeRange: TunerExportTimeRange
  freqRange: TunerExportFreqRange
  /** Root used to locate the live canvas (tuner page or glance overlay). */
  canvasRoot?: ParentNode | null
  /** Minimum PNG width in CSS/backing pixels. */
  pngMinWidth?: number
}

const PNG_MIN_WIDTH = 1200

function stamp(): string {
  return new Date().toISOString().slice(0, 19).replace(/:/g, '-')
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

function peakRows(opts: TunerExportRequest) {
  const chordRows =
    opts.chordScore?.tones.map((t) => ({
      hz: t.hz,
      note: t.note,
      cents: t.errorCentsVsJi,
      role: t.role,
    })) ?? []
  if ((opts.surface === 'fft' || opts.surface === 'spectrogram') && chordRows.length > 0) {
    return chordRows
  }
  if (opts.surface === 'fft') {
    return opts.fftPeaks.map((p) => ({
      hz: p.hz,
      note: p.note ?? undefined,
      cents: p.errorCents ?? undefined,
      salience: p.salience,
    }))
  }
  if (opts.reading) {
    return [
      {
        hz: opts.reading.targetHz * 2 ** (opts.reading.errorCents / 1200),
        note: opts.reading.name,
        cents: opts.reading.errorCents,
      },
    ]
  }
  return []
}

function surfaceLabel(
  surface: DigitalTunerPrefs['analyzeSurface'],
): 'tune' | 'fft' | 'spectrogram' | 'oscilloscope' {
  if (surface === 'fft') return 'fft'
  if (surface === 'spectrogram') return 'spectrogram'
  if (surface === 'oscilloscope') return 'oscilloscope'
  return 'tune'
}

function buildGrid(opts: TunerExportRequest): TunerExportGrid | null {
  if (opts.surface === 'spectrogram' && opts.specRing) {
    return buildSpecExportGrid({
      ring: opts.specRing,
      viewFMinHz: opts.prefs.specFMinHz,
      viewFMaxHz: opts.prefs.specFMaxHz,
      viewScale: opts.prefs.specFreqScale === 'linear' ? 'linear' : 'log',
      freqRange: opts.freqRange,
      timeRange: opts.timeRange,
      timeSteps: opts.timeSteps,
      freqBuckets: opts.freqBuckets,
      columnSec: opts.specColumnSec,
    })
  }
  if (opts.surface === 'fft' && opts.fftSpectrum) {
    return buildFftExportGrid({
      spectrum: opts.fftSpectrum,
      freqBuckets: opts.freqBuckets,
    })
  }
  return null
}

/** Prefer the main Analyze/Tune canvas over session-strip ribbons. */
export function findTunerExportCanvas(root: ParentNode | null | undefined): HTMLCanvasElement | null {
  if (!root || typeof (root as ParentNode).querySelector !== 'function') return null
  const preferred = root.querySelector(
    'canvas.graph, canvas.canvas, canvas.stage',
  ) as HTMLCanvasElement | null
  if (preferred) return preferred
  return root.querySelector('canvas') as HTMLCanvasElement | null
}

/**
 * Upscale (or pass through) a canvas so the PNG is at least `minWidth` px wide.
 */
export async function canvasToPngBlob(
  source: HTMLCanvasElement,
  minWidth = PNG_MIN_WIDTH,
): Promise<Blob> {
  const sw = Math.max(1, source.width)
  const sh = Math.max(1, source.height)
  const scale = Math.max(1, minWidth / sw)
  const dw = Math.round(sw * scale)
  const dh = Math.round(sh * scale)

  let canvas: HTMLCanvasElement = source
  if (scale > 1) {
    const c = document.createElement('canvas')
    c.width = dw
    c.height = dh
    const ctx = c.getContext('2d')
    if (ctx) {
      ctx.imageSmoothingEnabled = true
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(source, 0, 0, dw, dh)
      canvas = c
    }
  }

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob)
      else reject(new Error('PNG encode failed'))
    }, 'image/png')
  })
}

async function downloadPng(opts: TunerExportRequest): Promise<void> {
  const canvas = findTunerExportCanvas(opts.canvasRoot ?? document)
  if (!canvas) throw new Error('No tuner canvas to export')
  const blob = await canvasToPngBlob(canvas, opts.pngMinWidth ?? PNG_MIN_WIDTH)
  triggerDownload(blob, `singtags-tuner-${surfaceLabel(opts.surface)}-${stamp()}.png`)
}

function downloadData(opts: TunerExportRequest): void {
  const label = surfaceLabel(opts.surface)
  const grid = buildGrid(opts)
  const rows = peakRows(opts)
  const snap = buildTunerExportSnapshot({
    a4Hz: opts.a4Hz,
    keyPc: opts.prefs.keyPc,
    keyGridTemperament: opts.prefs.keyGridTemperament,
    chordLockEnabled: opts.prefs.chordLockEnabled,
    chordNatureId: opts.prefs.chordNatureId,
    surface: label,
    rows,
    killGate: 'conditional',
  })

  if (opts.format === 'csv') {
    const parts = [tunerExportToCsv(snap)]
    if (grid) {
      parts.push('', exportGridToCsv(grid))
    }
    const blob = new Blob([parts.join('\n') + '\n'], { type: 'text/csv;charset=utf-8' })
    triggerDownload(blob, `singtags-tuner-${label}-${stamp()}.csv`)
    return
  }

  const payload = {
    ...snap,
    exportOptions: {
      timeSteps: opts.timeSteps,
      freqBuckets: opts.freqBuckets,
      timeRange: opts.timeRange,
      freqRange: opts.freqRange,
    },
    grid: grid
      ? {
          fMinHz: grid.fMinHz,
          fMaxHz: grid.fMaxHz,
          scale: grid.scale,
          timeSteps: grid.timeSteps,
          freqBuckets: grid.freqBuckets,
          columnSec: grid.columnSec,
          hzAxis: grid.hzAxis,
          timeSec: grid.timeSec,
          values: Array.from(grid.values),
        }
      : null,
  }
  const blob = new Blob([JSON.stringify(payload, null, 2) + '\n'], {
    type: 'application/json',
  })
  triggerDownload(blob, `singtags-tuner-${label}-${stamp()}.json`)
}

/** Run a tuner export (PNG / CSV / JSON). */
export async function downloadTunerExport(opts: TunerExportRequest): Promise<void> {
  if (opts.format === 'png') {
    await downloadPng(opts)
    return
  }
  downloadData(opts)
}
