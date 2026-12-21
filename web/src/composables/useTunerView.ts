/**
 * Digital Tuner shell state — capture, DSP, surfaces, glance, tune options.
 */
import {
  computed,
  defineAsyncComponent,
  nextTick,
  onMounted,
  onUnmounted,
  ref,
  shallowRef,
  watch,
  type Ref,
} from 'vue'
import { usePreferencesStore } from '../stores/preferences'
import { useTunerCapture } from './useTunerCapture'
import { useTunerLayout } from './useTunerLayout'
import { useSpectrumChordScore } from './useSpectrumChordScore'
import { useTunerReferenceTone } from './useTunerReferenceTone'
import { isInTuneCents } from '../domain/tuner/displayCents'
import { tuneReadingFromHz } from '../domain/tuner/tuneTarget'
import { tunerLegendLabel } from '../domain/tuner/legendLabel'
import { displayBinsForFftSize, type TunerDspResult } from '../audio/tuner/tunerDspProtocol'
import {
  SPEC_CAPTURE_FMAX_HZ,
  SPEC_CAPTURE_FMIN_HZ,
} from '../audio/tuner/spectrogramRing'
import { useTunerSpectrogram } from './useTunerSpectrogram'
import { useTunerFftSession } from './useTunerFftSession'
import { useTunerSessionStats } from './useTunerSessionStats'
import {
  analyzeModeForSurface,
  prefetchAnalyzeSurface,
} from './useTunerAnalyzeSurface'
import { toGlanceSurface } from '../domain/tuner/glanceSurface'
import {
  TUNER_SURFACE_LABELS,
  TUNER_SURFACE_TAB_LABELS,
} from '../domain/tuner/surfaceLabels'
import {
  SPEC_ANALYSIS_SAMPLES,
  SPEC_RESOLUTION_BINS,
  SPEC_SCROLL_HOP_EVERY,
  clampPitchSmoothMs,
  prefsForPitchRange,
  type DigitalTunerPrefs,
  type PitchRangeId,
} from '../lib/preferences/digitalTuner'
import { PITCH_RANGE_PRESETS } from '../domain/tuner/pitchRange'

/** Analyze / settings surfaces — separate chunks; Tune stage stays eager. */

export function useTunerView() {
  const TunerFftView = defineAsyncComponent(() => import('../components/tuner/TunerFftView.vue'))
  const TunerSpectrogramView = defineAsyncComponent(
    () => import('../components/tuner/TunerSpectrogramView.vue'),
  )
  const TunerOscilloscopeView = defineAsyncComponent(
    () => import('../components/tuner/TunerOscilloscopeView.vue'),
  )
  const TunerSessionStrip = defineAsyncComponent(
    () => import('../components/tuner/TunerSessionStrip.vue'),
  )
  const TunerSettingsSheet = defineAsyncComponent(
    () => import('../components/tuner/TunerSettingsSheet.vue'),
  )
  const TunerExportSheet = defineAsyncComponent(
    () => import('../components/tuner/TunerExportSheet.vue'),
  )
  const TunerGlanceOverlay = defineAsyncComponent(
    () => import('../components/tuner/TunerGlanceOverlay.vue'),
  )

  const prefs = usePreferencesStore()
  const { mode } = useTunerLayout()
  const capture = useTunerCapture()
  const refTone = useTunerReferenceTone({
    setSuppressDetection: (on) => capture.setSuppressDetection(on),
  })

  const settingsOpen = ref(false)
  const exportOpen = ref(false)
  const glanceOpen = ref(false)
  const reducedMotion = ref(false)
  /** Freeze = pause the live Analyze canvas (FFT / Spec / Oscilloscope). */
  const fftPaused = ref(false)
  const specPaused = ref(false)
  const oscPaused = ref(false)
  /** Latest mic hop for Oscilloscope (copied off the worklet message). */
  const oscHop = shallowRef<Float32Array | null>(null)
  const oscSampleRate = ref(48_000)
  let removeWaveformListener: (() => void) | null = null
  let removeDspListener: (() => void) | null = null
  let forceNextFftSmooth = false

  const a4Hz = computed(() => prefs.resolveTunerA4Hz())
  const tunerPrefs = computed(() => prefs.digitalTunerPrefs)
  const {
    ring: specRing,
    tracks: specTracks,
    paintGen: specPaintGen,
    applyDsp: applySpectrogramDsp,
    clear: clearSpectrogram,
  } = useTunerSpectrogram({ prefs: tunerPrefs, a4Hz })
  const windowCents = computed(() =>
    tunerPrefs.value.chordLockEnabled
      ? tunerPrefs.value.chordLockWindowCents
      : tunerPrefs.value.inTuneWindowCents,
  )

  const MODE_TABS = [
    {
      id: 'hidden' as const,
      label: TUNER_SURFACE_TAB_LABELS.hidden,
      title: TUNER_SURFACE_LABELS.hidden,
    },
    { id: 'fft' as const, label: TUNER_SURFACE_TAB_LABELS.fft, title: TUNER_SURFACE_LABELS.fft },
    {
      id: 'spectrogram' as const,
      label: TUNER_SURFACE_TAB_LABELS.spectrogram,
      title: TUNER_SURFACE_LABELS.spectrogram,
    },
    {
      id: 'oscilloscope' as const,
      label: TUNER_SURFACE_TAB_LABELS.oscilloscope,
      title: TUNER_SURFACE_LABELS.oscilloscope,
    },
  ]

  const live = computed(() => ({
    hz: capture.reading.value.hz,
    clarity: capture.reading.value.clarity,
    displayMidi: capture.reading.value.displayMidi,
  }))

  const reading = computed(() => {
    const hz = live.value.hz
    if (hz == null) return null
    return tuneReadingFromHz(hz, {
      a4Hz: a4Hz.value,
      keyPc: tunerPrefs.value.keyPc,
      temperament: tunerPrefs.value.keyGridTemperament,
      chordLockEnabled: tunerPrefs.value.chordLockEnabled,
      chordNatureId: tunerPrefs.value.chordNatureId,
      chordRootPc: tunerPrefs.value.pinnedRootPc ?? tunerPrefs.value.keyPc,
      chordRole: 'auto',
      displayMidi: live.value.displayMidi,
    })
  })

  /**
   * Target cents for the meter cursor. Visual smoothing (per-frame lerp + jump snap)
   * lives in TunerStageCanvas so motion stays fluid between capture publishes.
   * Capture already holds last Hz while silent; only clear when hold ends.
   */
  const meterCents: Ref<number | null> = ref(null)
  watch(
    () => reading.value?.errorCents ?? null,
    (c) => {
      if (c == null || !Number.isFinite(c)) {
        if (live.value.hz == null) meterCents.value = null
        return
      }
      meterCents.value = c
    },
  )

  const inTune = computed(() => {
    if (meterCents.value == null) return false
    return isInTuneCents(meterCents.value, windowCents.value)
  })

  const tuneStatusWord = computed(() => {
    // No status when idle / no perceptible pitch — avoid a permanent "WAIT".
    if (meterCents.value == null) return ''
    if (inTune.value) return 'IN TUNE'
    return meterCents.value > 0 ? 'SHARP' : 'FLAT'
  })

  const legend = computed(() =>
    tunerLegendLabel({
      a4Hz: a4Hz.value,
      temperament: tunerPrefs.value.keyGridTemperament,
      chordLock: reading.value?.targetKind === 'chordLock',
      chordNatureId: tunerPrefs.value.chordNatureId,
    }),
  )

  const legendShort = computed(() =>
    tunerLegendLabel({
      a4Hz: a4Hz.value,
      temperament: tunerPrefs.value.keyGridTemperament,
      chordLock: reading.value?.targetKind === 'chordLock',
      chordNatureId: tunerPrefs.value.chordNatureId,
      short: true,
    }),
  )

  /** Animated Tune displays collapse to needle under reduced motion. */
  const tuneStageMode = computed((): 'needle' | 'scope' => {
    if (reducedMotion.value) return 'needle'
    return tunerPrefs.value.tuneDisplay === 'scope' ? 'scope' : 'needle'
  })

  const surface = computed(() => tunerPrefs.value.analyzeSurface)
  const fftEnabled = computed(() => surface.value === 'fft' && capture.running.value)
  const specEnabled = computed(() => surface.value === 'spectrogram' && capture.running.value)
  /** Freeze only applies to Analyze canvases. */
  const analyzeCanFreeze = computed(
    () =>
      capture.running.value &&
      (surface.value === 'fft' ||
        surface.value === 'spectrogram' ||
        surface.value === 'oscilloscope'),
  )
  const analyzeFrozen = computed(() => {
    if (surface.value === 'spectrogram') return specPaused.value
    if (surface.value === 'fft') return fftPaused.value
    if (surface.value === 'oscilloscope') return oscPaused.value
    return false
  })
  /** Accumulate whenever mic runs — including 10-ft so the phrase graph stays live. */
  const sessionEnabled = computed(() => capture.running.value)
  const sessionStats = useTunerSessionStats({
    enabled: sessionEnabled,
    windowCents,
    moodMehCents: computed(() => tunerPrefs.value.moodMehCents),
    clarityMin: computed(() => tunerPrefs.value.detectionThreshold),
    smoothMs: computed(() => tunerPrefs.value.pitchSmoothMs),
    /** Longer ribbon so Pause + cursor can cover a full phrase. */
    historyMs: 24_000,
  })

  const { spectrum: fftSpectrum, applyDsp: applyFftDsp } = useTunerFftSession({
    prefs: tunerPrefs,
    enabled: fftEnabled,
    paused: fftPaused,
    a4Hz,
  })

  const fftPeaksForChord = computed(() =>
    (fftSpectrum.value?.peaks ?? []).map((p) => ({ hz: p.hz, salience: p.salience })),
  )
  const specPeaksForChord = computed(() =>
    specTracks.value
      .filter((t) => t.held && t.points.length > 0)
      .map((t) => {
        const last = t.points[t.points.length - 1]!
        return { hz: last.hz, salience: Math.max(0.2, last.salience) }
      }),
  )
  const spectrumChordPeaks = computed(() =>
    surface.value === 'spectrogram' ? specPeaksForChord.value : fftPeaksForChord.value,
  )
  const spectrumChordEnabled = computed(
    () =>
      capture.running.value && (surface.value === 'fft' || surface.value === 'spectrogram'),
  )
  const {
    score: spectrumChordScore,
    statusLabel: spectrumChordStatus,
  } = useSpectrumChordScore({
    prefs: tunerPrefs,
    a4Hz,
    peaks: spectrumChordPeaks,
    enabled: spectrumChordEnabled,
  })

  function syncAnalysisOpts(): void {
    const p = tunerPrefs.value
    capture.setAnalysisOpts({
      noiseGateDb: p.noiseGateDb,
      clarityMin: p.detectionThreshold,
      holdMs: p.pitchHoldMs,
      smoothMs: p.pitchSmoothMs,
      fMinHz: p.pitchFMinHz,
      fMaxHz: p.pitchFMaxHz,
    })
    capture.setSmoothA4Hz(a4Hz.value)
    syncDspConfig()
  }

  function syncDspConfig(): void {
    const p = tunerPrefs.value
    const surf = surface.value
    capture.setDspConfig({
      a4Hz: a4Hz.value,
      analyze: analyzeModeForSurface({
        running: capture.running.value,
        surface: surf,
        fftPaused: fftPaused.value,
        specPaused: specPaused.value,
      }),
      // Mono for Tune + Oscilloscope note readout; skip on FFT/Spec to save budget.
      monoEnabled: surf === 'hidden' || surf === 'oscilloscope',
      salienceFloor: p.multiF0SalienceFloor,
      fftSize: p.fftSize,
      fftDisplayBins: displayBinsForFftSize(p.fftSize),
      keyPc: p.keyPc,
      temperament: p.keyGridTemperament,
      analysisFMinHz: p.pitchFMinHz,
      analysisFMaxHz: p.pitchFMaxHz,
      specAnalysisSamples: SPEC_ANALYSIS_SAMPLES[p.specResolution],
      specBinCount: SPEC_RESOLUTION_BINS[p.specResolution],
      // Capture the full Spec document band on a log axis; UI window/scale are paint-time only.
      specFMinHz: SPEC_CAPTURE_FMIN_HZ,
      specFMaxHz: SPEC_CAPTURE_FMAX_HZ,
      specFreqScale: 'log',
      specShowTracks: p.specShowTracks,
      specScrollHopEvery: SPEC_SCROLL_HOP_EVERY[p.specScrollSpeed],
    })
  }

  function onDspResult(result: TunerDspResult): void {
    if (result.fft && fftEnabled.value) {
      const force = forceNextFftSmooth
      forceNextFftSmooth = false
      applyFftDsp(result.fft, { forceSmooth: force })
    }
    if (result.spec && specEnabled.value && !specPaused.value) {
      applySpectrogramDsp(result.spec)
    }
  }

  function toggleFftPause(): void {
    fftPaused.value = !fftPaused.value
    syncDspConfig()
    if (!fftPaused.value) {
      forceNextFftSmooth = true
      capture.recomputeFft()
    }
  }

  function setSurface(next: DigitalTunerPrefs['analyzeSurface']): void {
    if (tunerPrefs.value.analyzeSurface === next) return
    refTone.stopAll()
    prefetchAnalyzeSurface(next)
    // Mode bodies differ in height; keep the toolbar from jumping via scroll anchoring.
    const y = typeof window !== 'undefined' ? window.scrollY : 0
    prefs.setDigitalTunerPrefs({ analyzeSurface: next })
    void nextTick(() => {
      if (typeof window !== 'undefined' && window.scrollY !== y) {
        window.scrollTo(0, y)
      }
    })
  }

  async function onFftPlayPeak(hz: number): Promise<void> {
    await refTone.playHzChord([hz], 0.9)
  }

  async function onFftHoldStart(hzList: number[]): Promise<void> {
    await refTone.startHzTone(hzList)
  }

  function onFftHoldMove(hz: number): void {
    refTone.setHzTone(hz)
  }

  function onFftHoldEnd(): void {
    refTone.stopHzTone()
  }

  async function onFftAudition(hzList: number[]): Promise<void> {
    const { auditionRegionFromPeaks } = await import('../audio/tuner/regionAudition')
    const region = auditionRegionFromPeaks(hzList)
    if (!region) return
    await refTone.playHzChord(region.hz, region.durationSec)
  }

  async function onExport(opts: {
    format: 'png' | 'csv' | 'json'
    timeSteps: number
    freqBuckets: number
    timeRange: 'all' | 'recent'
    freqRange: 'window' | 'full'
  }): Promise<void> {
    const { downloadTunerExport } = await import('../domain/tuner/downloadExport')
    // Spec publishes every other 1024-sample hop ≈ 2 * 1024 / 48k ≈ 43 ms.
    const specColumnSec = (2 * 1024) / 48_000
    const canvasRoot =
      glanceOpen.value
        ? document.querySelector('.glance')
        : document.querySelector('.tuner')
    try {
      await downloadTunerExport({
        format: opts.format,
        surface: surface.value,
        a4Hz: a4Hz.value,
        prefs: tunerPrefs.value,
        fftPeaks: fftSpectrum.value?.peaks ?? [],
        fftSpectrum: fftSpectrum.value,
        chordScore: spectrumChordScore.value,
        reading: reading.value,
        specRing: specRing.value,
        specColumnSec,
        timeSteps: opts.timeSteps,
        freqBuckets: opts.freqBuckets,
        timeRange: opts.timeRange,
        freqRange: opts.freqRange,
        canvasRoot,
        pngMinWidth: 1200,
      })
    } catch (err) {
      console.warn('Tuner export failed', err)
    }
  }

  /** Pause / resume the current Analyze surface (FFT / Spec / Oscilloscope). */
  function toggleFreeze(): void {
    if (!analyzeCanFreeze.value) return
    if (surface.value === 'fft') toggleFftPause()
    else if (surface.value === 'spectrogram') {
      specPaused.value = !specPaused.value
      syncDspConfig()
    } else if (surface.value === 'oscilloscope') {
      oscPaused.value = !oscPaused.value
    }
  }

  const glanceCloseBtn = ref<HTMLButtonElement | null>(null)

  async function enterGlance(): Promise<void> {
    settingsOpen.value = false
    exportOpen.value = false
    await ensureListening()
    if (!capture.running.value) return
    const next = toGlanceSurface(surface.value)
    if (next !== surface.value) setSurface(next)
    glanceOpen.value = true
    // Session-only flag for analytics/prefs mirror — never auto-restores on reload.
    prefs.setDigitalTunerPrefs({ glanceFullscreen: true })
    await nextTick()
    glanceCloseBtn.value?.focus()
  }

  function exitGlance(): void {
    glanceOpen.value = false
    exportOpen.value = false
    settingsOpen.value = false
    prefs.setDigitalTunerPrefs({ glanceFullscreen: false })
  }

  function onTuneSmoothInput(ev: Event): void {
    const v = Number((ev.target as HTMLInputElement).value)
    if (!Number.isFinite(v)) return
    void onSettingsPatch({ pitchSmoothMs: clampPitchSmoothMs(v) })
  }

  /** One slider: green “in tune” band; yellow/meh tracks at 2× automatically. */
  function onTuneWindowInput(ev: Event): void {
    const v = Number((ev.target as HTMLInputElement).value)
    if (!Number.isFinite(v)) return
    const windowCents = Math.max(1, Math.min(50, Math.round(v)))
    void onSettingsPatch({
      inTuneWindowCents: windowCents,
      moodMehCents: Math.min(50, Math.max(windowCents, windowCents * 2)),
    })
  }

  function onTuneDisplayChange(ev: Event): void {
    const v = (ev.target as HTMLSelectElement).value
    if (v !== 'needle' && v !== 'scope') return
    void onSettingsPatch({ tuneDisplay: v })
  }

  function onTuneRangeChange(ev: Event): void {
    const v = (ev.target as HTMLSelectElement).value as PitchRangeId
    if (!PITCH_RANGE_PRESETS.some((p) => p.id === v)) return
    void onSettingsPatch(prefsForPitchRange(v))
  }

  const justTemperament = computed(() => tunerPrefs.value.keyGridTemperament === 'justTriad')

  function onTuneTemperamentChange(ev: Event): void {
    const v = (ev.target as HTMLSelectElement).value
    if (v !== 'equal' && v !== 'justTriad') return
    // Just chord targets only make sense with Just temperament.
    void onSettingsPatch(
      v === 'equal'
        ? { keyGridTemperament: 'equal', chordLockEnabled: false }
        : { keyGridTemperament: 'justTriad' },
    )
  }

  function onTuneKeyPcChange(ev: Event): void {
    const v = Number((ev.target as HTMLSelectElement).value)
    if (!Number.isFinite(v)) return
    void onSettingsPatch({ keyPc: ((Math.round(v) % 12) + 12) % 12 })
  }

  function onTuneChordLockChange(on: boolean): void {
    if (on && !justTemperament.value) return
    void onSettingsPatch({ chordLockEnabled: on })
  }

  function onTuneOptionsToggle(): void {
    closeTuneTips()
    void onSettingsPatch({
      tuneOptionsOpen: !tunerPrefs.value.tuneOptionsOpen,
    })
  }

  type TuneTipId = 'temperament' | 'key' | 'justChord' | 'smoothing' | 'inTune' | null
  const tuneTipOpen = ref<TuneTipId>(null)

  function toggleTuneTip(id: Exclude<TuneTipId, null>, ev?: Event): void {
    ev?.preventDefault()
    ev?.stopPropagation()
    tuneTipOpen.value = tuneTipOpen.value === id ? null : id
  }

  function closeTuneTips(): void {
    tuneTipOpen.value = null
  }

  function onTuneTipDocPointer(ev: PointerEvent): void {
    if (!tuneTipOpen.value) return
    const t = ev.target
    if (t instanceof Element && t.closest('.tune-tip')) return
    closeTuneTips()
  }

  const tuneRangeId = computed((): PitchRangeId => {
    const id = tunerPrefs.value.pitchRangeId
    return id === 'custom' ? 'voice' : id
  })

  /** Mic is on for the lifetime of this route — no in-app enable/disable. */
  let listeningTask: Promise<void> | null = null
  async function ensureListening(): Promise<void> {
    if (capture.running.value) {
      await capture.resumeIfNeeded()
      return
    }
    if (listeningTask) return listeningTask
    listeningTask = (async () => {
      syncAnalysisOpts()
      await capture.start({ deviceId: tunerPrefs.value.inputDeviceId })
      if (capture.deviceId.value) {
        prefs.setDigitalTunerPrefs({ inputDeviceId: capture.deviceId.value })
      }
    })().finally(() => {
      listeningTask = null
    })
    return listeningTask
  }

  async function onSettingsPatch(patch: Partial<DigitalTunerPrefs>): Promise<void> {
    const prevDevice = tunerPrefs.value.inputDeviceId
    prefs.setDigitalTunerPrefs(patch)
    syncAnalysisOpts()
    if (patch.inputDeviceId !== undefined && patch.inputDeviceId !== prevDevice) {
      // Device change: restart capture on the new input (still no Stop control).
      await capture.start({ deviceId: patch.inputDeviceId })
    }
  }

  function onKeydown(ev: KeyboardEvent): void {
    const tag = (ev.target as HTMLElement | null)?.tagName
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return
    if (ev.key === 'Escape') {
      if (tuneTipOpen.value) {
        closeTuneTips()
        ev.preventDefault()
        return
      }
      if (exportOpen.value) {
        exportOpen.value = false
        ev.preventDefault()
        return
      }
      if (settingsOpen.value) {
        settingsOpen.value = false
        ev.preventDefault()
        return
      }
      if (glanceOpen.value) {
        exitGlance()
        ev.preventDefault()
      }
      return
    }
    if (ev.key === ' ' || ev.code === 'Space') {
      if (analyzeCanFreeze.value) {
        toggleFreeze()
        ev.preventDefault()
        return
      }
      if (!capture.running.value) void ensureListening()
      ev.preventDefault()
    }
  }

  watch(
    () => capture.running.value,
    (on) => {
      if (!on) {
        fftPaused.value = false
        specPaused.value = false
        if (glanceOpen.value) exitGlance()
      }
    },
  )

  watch(
    () =>
      [
        tunerPrefs.value.noiseGateDb,
        tunerPrefs.value.detectionThreshold,
        tunerPrefs.value.pitchHoldMs,
        tunerPrefs.value.pitchSmoothMs,
        tunerPrefs.value.multiF0SalienceFloor,
        tunerPrefs.value.pitchFMinHz,
        tunerPrefs.value.pitchFMaxHz,
      ] as const,
    () => syncAnalysisOpts(),
  )

  watch(a4Hz, (hz) => {
    capture.setSmoothA4Hz(hz)
    syncDspConfig()
  })

  watch(
    () =>
      [
        capture.reading.value.hz,
        capture.reading.value.clarity,
        capture.reading.value.displayMidi,
        // Prefer meter cents (already pitch-smoothed) so the ribbon matches the dial.
        meterCents.value,
      ] as const,
    () => {
      sessionStats.push({
        tMs: performance.now(),
        cents: meterCents.value,
        clarity: live.value.clarity,
        displayMidi: live.value.displayMidi,
      })
    },
  )

  watch(
    () =>
      [
        surface.value,
        capture.running.value,
        fftPaused.value,
        specPaused.value,
        tunerPrefs.value.fftSize,
        tunerPrefs.value.keyPc,
        tunerPrefs.value.keyGridTemperament,
        tunerPrefs.value.specResolution,
        tunerPrefs.value.specScrollSpeed,
        tunerPrefs.value.pitchFMinHz,
        tunerPrefs.value.pitchFMaxHz,
        tunerPrefs.value.pitchRangeId,
        tunerPrefs.value.specShowTracks,
        tunerPrefs.value.multiF0SalienceFloor,
      ] as const,
    () => syncDspConfig(),
  )

  let motionMq: MediaQueryList | null = null
  function onMotionMqChange(): void {
    if (motionMq) reducedMotion.value = motionMq.matches
  }

  onMounted(() => {
    motionMq = window.matchMedia('(prefers-reduced-motion: reduce)')
    reducedMotion.value = motionMq.matches
    motionMq.addEventListener('change', onMotionMqChange)
    window.addEventListener('keydown', onKeydown)
    document.addEventListener('pointerdown', onTuneTipDocPointer, true)
    void capture.refreshDevices()
    syncAnalysisOpts()
    removeDspListener = capture.addDspListener(onDspResult)
    removeWaveformListener = capture.addWaveformListener((samples, sr) => {
      if (surface.value !== 'oscilloscope' || oscPaused.value) return
      oscHop.value = samples.slice()
      oscSampleRate.value = sr
    })
    void ensureListening()
    // Drop sticky 10-ft so a prior session never traps you on reload.
    if (tunerPrefs.value.glanceFullscreen) {
      prefs.setDigitalTunerPrefs({ glanceFullscreen: false })
    }
    // Warm DSP worker after first paint so Analyze tabs are not cold-start.
    const warm = () => capture.warmupDsp()
    if (typeof requestIdleCallback === 'function') {
      requestIdleCallback(warm, { timeout: 2500 })
    } else {
      window.setTimeout(warm, 800)
    }
  })

  onUnmounted(() => {
    motionMq?.removeEventListener('change', onMotionMqChange)
    motionMq = null
    window.removeEventListener('keydown', onKeydown)
    document.removeEventListener('pointerdown', onTuneTipDocPointer, true)
    removeDspListener?.()
    removeWaveformListener?.()
    removeWaveformListener = null
    refTone.stopAll()
    glanceOpen.value = false
  })

  return {
    TunerFftView,
    TunerSpectrogramView,
    TunerOscilloscopeView,
    TunerSessionStrip,
    TunerSettingsSheet,
    TunerExportSheet,
    TunerGlanceOverlay,
    mode,
    settingsOpen,
    exportOpen,
    glanceOpen,
    enterGlance,
    exitGlance,
    analyzeFrozen,
    analyzeCanFreeze,
    toggleFreeze,
    ensureListening,
    capture,
    MODE_TABS,
    surface,
    setSurface,
    tunerPrefs,
    onTuneOptionsToggle,
    tuneTipOpen,
    toggleTuneTip,
    onTuneDisplayChange,
    tuneRangeId,
    onTuneRangeChange,
    onTuneSmoothInput,
    onTuneWindowInput,
    onTuneTemperamentChange,
    justTemperament,
    onTuneKeyPcChange,
    onTuneChordLockChange,
    meterCents,
    inTune,
    live,
    legend,
    legendShort,
    tuneStatusWord,
    tuneStageMode,
    sessionStats,
    windowCents,
    fftSpectrum,
    fftPaused,
    a4Hz,
    spectrumChordScore,
    spectrumChordStatus,
    onFftPlayPeak,
    onFftHoldStart,
    onFftHoldMove,
    onFftHoldEnd,
    onFftAudition,
    onSettingsPatch,
    specRing,
    specTracks,
    specPaintGen,
    specPaused,
    clearSpectrogram,
    oscHop,
    oscSampleRate,
    oscPaused,
    onExport,
    glanceCloseBtn,
  }
}
