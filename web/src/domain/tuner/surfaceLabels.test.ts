import { describe, expect, it } from 'vitest'
import {
  tunerAnalyzeHeading,
  tunerSurfaceLabel,
  tunerSurfaceTabLabel,
} from './surfaceLabels'

describe('surfaceLabels', () => {
  it('uses full surface names', () => {
    expect(tunerSurfaceLabel('fft')).toBe('Fast Fourier Transform (FFT)')
    expect(tunerSurfaceLabel('spectrogram')).toBe('Spectrogram')
    expect(tunerAnalyzeHeading('fft')).toBe('Fast Fourier Transform (FFT)')
    expect(tunerAnalyzeHeading('spectrogram')).toBe('Spectrogram')
  })

  it('keeps compact tab chrome for FFT', () => {
    expect(tunerSurfaceTabLabel('fft')).toBe('FFT')
    expect(tunerSurfaceTabLabel('spectrogram')).toBe('Spectrogram')
    expect(tunerSurfaceTabLabel('oscilloscope')).toBe('Oscilloscope')
  })
})
