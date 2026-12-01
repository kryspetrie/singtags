/**
 * User-facing Analyze surface names — keep tabs, titles, and export copy aligned.
 */
import type { DigitalTunerAnalyzeSurface } from '../../lib/preferences/digitalTuner'

/** Full labels for headings, aria, and tooltips. */
export const TUNER_SURFACE_LABELS = {
  hidden: 'Tune',
  fft: 'Fast Fourier Transform (FFT)',
  spectrogram: 'Spectrogram',
  oscilloscope: 'Oscilloscope',
} as const satisfies Record<DigitalTunerAnalyzeSurface, string>

/** Compact tab chrome — still expands FFT on first sight via title/aria. */
export const TUNER_SURFACE_TAB_LABELS = {
  hidden: 'Tune',
  fft: 'FFT',
  spectrogram: 'Spectrogram',
  oscilloscope: 'Oscilloscope',
} as const satisfies Record<DigitalTunerAnalyzeSurface, string>

export function tunerSurfaceLabel(surface: DigitalTunerAnalyzeSurface): string {
  return TUNER_SURFACE_LABELS[surface] ?? 'Tune'
}

export function tunerSurfaceTabLabel(surface: DigitalTunerAnalyzeSurface): string {
  return TUNER_SURFACE_TAB_LABELS[surface] ?? 'Tune'
}

export function tunerAnalyzeHeading(
  surface: 'fft' | 'spectrogram' | 'oscilloscope',
): string {
  return `Analyze · ${TUNER_SURFACE_LABELS[surface]}`
}
