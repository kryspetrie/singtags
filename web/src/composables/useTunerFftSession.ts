/**
 * FFT Analyze session — apply worker spectrum + smooth/peak-hold on main.
 *
 * Peak chips and the morphing average envelope both follow
 * {@link DigitalTunerPrefs.pitchSmoothMs} (same averaging window as Tune).
 */
import { shallowRef, watch, type Ref } from 'vue'
import {
  applyFftDisplaySmooth,
  createFftDisplaySmoothState,
  resetFftDisplaySmooth,
} from '../audio/tuner/fftDisplaySmooth'
import {
  createFftPeakSmoothState,
  resetFftPeakSmooth,
  smoothFftPeaks,
} from '../audio/tuner/fftPeakSmooth'
import type { FftSpectrumView } from '../audio/tuner/fftPeaks'
import type { TunerDspFft } from '../audio/tuner/tunerDspProtocol'
import type { DigitalTunerPrefs } from '../lib/preferences/digitalTuner'

export function useTunerFftSession(opts: {
  prefs: Ref<DigitalTunerPrefs>
  enabled: Ref<boolean>
  paused: Ref<boolean>
  /** Resolved concert A (Hz). Defaults to 440 when omitted. */
  a4Hz?: Ref<number>
}) {
  const spectrum = shallowRef<FftSpectrumView | null>(null)
  const smooth = createFftDisplaySmoothState()
  const peakSmooth = createFftPeakSmoothState()

  function reset(): void {
    resetFftDisplaySmooth(smooth)
    resetFftPeakSmooth(peakSmooth)
    spectrum.value = null
  }

  function applyDsp(raw: TunerDspFft, optsExtra?: { forceSmooth?: boolean }): void {
    if (!opts.enabled.value || opts.paused.value) return
    const force = optsExtra?.forceSmooth === true
    const smoothMs = Math.max(100, opts.prefs.value.pitchSmoothMs)
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now()

    const { bins, peaks: hold } = applyFftDisplaySmooth(smooth, raw.bins, {
      smoothing: opts.prefs.value.fftSmoothing,
      peakHold: opts.prefs.value.fftPeakHold,
      // Live bars: faster than the averaging window so the fill still breathes;
      // envelope morphs on the full window (or snap when force-refreshing).
      smoothMs: force ? 1 : opts.prefs.value.fftSmoothing ? Math.max(80, smoothMs * 0.35) : undefined,
      envelopeMs: force ? 1 : smoothMs,
      alpha: force ? 1 : opts.prefs.value.fftSmoothing ? 0.35 : 1,
      nowMs,
    })
    const peaks = smoothFftPeaks(peakSmooth, raw.peaks, {
      // Only label a pitch after it persists for the averaging window.
      appearMs: force ? 0 : smoothMs,
      appearHits: force ? 1 : 2,
      holdMs: force ? 50 : Math.max(2000, smoothMs * 3),
      smoothMs: force ? 1 : smoothMs,
      maxPeaks: 6,
      nowMs,
      a4Hz: opts.a4Hz?.value ?? 440,
      salienceFloor: opts.prefs.value.multiF0SalienceFloor * 0.85,
      fMinHz: opts.prefs.value.pitchFMinHz,
      fMaxHz: opts.prefs.value.pitchFMaxHz,
    })
    spectrum.value = {
      bins,
      fMinHz: raw.fMinHz,
      fMaxHz: raw.fMaxHz,
      peakHold: hold ?? undefined,
      peaks,
    }
  }

  watch(
    () => opts.enabled.value,
    (on) => {
      if (!on) reset()
    },
  )

  watch(
    () => opts.prefs.value.fftSize,
    () => reset(),
  )

  watch(
    () => opts.prefs.value.pitchSmoothMs,
    () => {
      // Window change — drop half-committed peaks so labels don't linger wrongly.
      resetFftPeakSmooth(peakSmooth)
    },
  )

  return { spectrum, applyDsp, reset }
}
