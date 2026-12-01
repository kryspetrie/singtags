/**
 * Spectrogram ring + pitch-track session for Digital Tuner Analyze.
 * FFT / multi-F0 columns come from the DSP worker; ring + track state stay on main.
 *
 * History is captured on a fixed wide frequency band. The prefs window
 * (specFMin/Max / scale) is only a view — zoom/pan must not clear columns.
 */
import { shallowRef, watch, type Ref } from 'vue'
import {
  clearSpectrogramRing,
  createSpectrogramRing,
  pushSpectrogramColumn,
  SPEC_CAPTURE_FMAX_HZ,
  SPEC_CAPTURE_FMIN_HZ,
  type SpectrogramRing,
} from '../audio/tuner/spectrogramRing'
import {
  advanceSpectrogramTracks,
  clearSpectrogramTracks,
  createSpectrogramTrackState,
  shiftSpectrogramTracks,
  type SpectrogramTrack,
} from '../audio/tuner/spectrogramTracks'
import type { TunerDspSpec } from '../audio/tuner/tunerDspProtocol'
import {
  SPEC_RESOLUTION_BINS,
  type DigitalTunerPrefs,
} from '../lib/preferences/digitalTuner'

export function useTunerSpectrogram(opts: {
  prefs: Ref<DigitalTunerPrefs>
  a4Hz: Ref<number>
}) {
  const tracks = shallowRef<SpectrogramTrack[]>([])
  /** Bumps when a new column is ready — view paints on this, not a busy rAF loop. */
  const paintGen = shallowRef(0)
  let trackState = createSpectrogramTrackState()

  function buildRing(): SpectrogramRing {
    const p = opts.prefs.value
    // Always capture the full hearing band on a log axis — view window/scale
    // are applied at paint time so zoom/pan never wipe history.
    return createSpectrogramRing(SPEC_RESOLUTION_BINS[p.specResolution], 240, {
      fMinHz: SPEC_CAPTURE_FMIN_HZ,
      fMaxHz: SPEC_CAPTURE_FMAX_HZ,
      scale: 'log',
    })
  }

  const ring = shallowRef<SpectrogramRing>(buildRing())

  function reset(): void {
    ring.value = buildRing()
    clearSpectrogramTracks(trackState)
    tracks.value = []
    paintGen.value++
  }

  function clear(): void {
    clearSpectrogramRing(ring.value)
    clearSpectrogramTracks(trackState)
    tracks.value = []
    paintGen.value++
  }

  function applyDsp(spec: TunerDspSpec): void {
    const dropped = pushSpectrogramColumn(ring.value, spec.bins)
    if (dropped) shiftSpectrogramTracks(trackState, dropped)

    if (opts.prefs.value.specShowTracks && spec.trackPeaks) {
      advanceSpectrogramTracks(
        trackState,
        ring.value.columns.length - 1,
        spec.trackPeaks.map((pk) => ({ hz: pk.hz, salience: pk.salience })),
        {
          a4Hz: opts.a4Hz.value,
          maxTracks: 2,
          matchCents: 40,
          holdFrames: 8,
          holdCents: 30,
        },
      )
      tracks.value = [...trackState.tracks]
    }

    paintGen.value++
  }

  // Only rebuild when bin count changes. Window/scale are paint-time views.
  watch(
    () => opts.prefs.value.specResolution,
    () => reset(),
  )

  return { ring, tracks, paintGen, applyDsp, clear, reset }
}
