<script setup lang="ts">
/**
 * Digital Tuner shell — Tune | FFT | Spectrogram | Oscilloscope.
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
import { useTunerCapture } from '../composables/useTunerCapture'
import { useTunerLayout } from '../composables/useTunerLayout'
import { useSpectrumChordScore } from '../composables/useSpectrumChordScore'
import { useTunerReferenceTone } from '../composables/useTunerReferenceTone'
import { isInTuneCents } from '../domain/tuner/displayCents'
import { tuneReadingFromHz } from '../domain/tuner/tuneTarget'
import { tunerLegendLabel } from '../domain/tuner/legendLabel'
import { displayBinsForFftSize, type TunerDspResult } from '../audio/tuner/tunerDspProtocol'
import {
  SPEC_CAPTURE_FMAX_HZ,
  SPEC_CAPTURE_FMIN_HZ,
} from '../audio/tuner/spectrogramRing'
import { useTunerSpectrogram } from '../composables/useTunerSpectrogram'
import { useTunerFftSession } from '../composables/useTunerFftSession'
import { useTunerSessionStats } from '../composables/useTunerSessionStats'
import {
  analyzeModeForSurface,
  prefetchAnalyzeSurface,
} from '../composables/useTunerAnalyzeSurface'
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
import { PITCH_RANGE_PRESETS, pitchRangeMenuLabel } from '../domain/tuner/pitchRange'
import TunerStageCanvas from '../components/tuner/TunerStageCanvas.vue'
import UiSwitch from '../components/UiSwitch.vue'

/** Analyze / settings surfaces — separate chunks; Tune stage stays eager. */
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
const tuneStageMode = computed((): 'needle' | 'strobe' | 'scope' => {
  if (reducedMotion.value) return 'needle'
  const d = tunerPrefs.value.tuneDisplay
  return d === 'strobe' || d === 'scope' ? d : 'needle'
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
  if (v !== 'needle' && v !== 'strobe' && v !== 'scope') return
  void onSettingsPatch({ tuneDisplay: v })
}

function onTuneStrobeStyleChange(ev: Event): void {
  const v = (ev.target as HTMLSelectElement).value
  if (v !== 'horizontal' && v !== 'radial') return
  void onSettingsPatch({ strobeStyle: v })
}

function onTuneRangeChange(ev: Event): void {
  const v = (ev.target as HTMLSelectElement).value as PitchRangeId
  if (!PITCH_RANGE_PRESETS.some((p) => p.id === v)) return
  void onSettingsPatch(prefsForPitchRange(v))
}

const PC_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const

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
</script>

<template>
  <section class="tuner" :data-layout="mode" @pointerdown="ensureListening">
    <header class="toolbar">
      <div class="title-row">
        <h1 class="title">Digital Tuner</h1>
        <div class="title-actions">
          <button type="button" class="btn icon" title="Settings" @click="settingsOpen = true">
            Settings
          </button>
          <button
            type="button"
            class="btn icon"
            title="10-foot / Rehearsal fullscreen"
            @click="enterGlance"
          >
            10-foot
          </button>
          <button
            type="button"
            class="btn icon freeze-btn"
            :class="{ on: analyzeFrozen }"
            :disabled="!analyzeCanFreeze"
            :title="
              analyzeCanFreeze
                ? analyzeFrozen
                  ? 'Resume Analyze display'
                  : 'Freeze Analyze display'
                : 'Freeze is for FFT, Spectrogram, and Oscilloscope'
            "
            @click="toggleFreeze"
          >
            <span class="freeze-sizer" aria-hidden="true">Frozen</span>
            <span class="freeze-label">{{ analyzeFrozen ? 'Frozen' : 'Freeze' }}</span>
          </button>
          <button
            type="button"
            class="btn icon"
            title="Export PNG, CSV, or JSON"
            @click="exportOpen = true"
          >
            Export
          </button>
        </div>
      </div>
      <p class="privacy">
        On-device only — mic audio never leaves this browser. Analysis clears when you leave.
      </p>
      <div class="mode-tabs" role="tablist" aria-label="Tuner mode">
        <button
          v-for="m in MODE_TABS"
          :id="`tuner-tab-${m.id}`"
          :key="m.id"
          type="button"
          role="tab"
          class="mode-tab"
          :class="{ on: surface === m.id }"
          :title="m.title"
          :aria-label="m.title"
          :aria-selected="surface === m.id"
          @click="setSurface(m.id)"
        >
          {{ m.label }}
        </button>
      </div>
    </header>

    <p v-if="capture.errorMessage.value" class="err" role="alert">
      {{ capture.errorMessage.value }}
      <button type="button" class="btn link" @click="ensureListening">Retry</button>
    </p>

    <div v-if="!glanceOpen" class="tuner-body">
      <template v-if="surface === 'hidden'">
        <div class="tune-options" :class="{ open: tunerPrefs.tuneOptionsOpen }">
          <button
            type="button"
            class="tune-options-toggle"
            :aria-expanded="tunerPrefs.tuneOptionsOpen"
            aria-controls="tune-options-panel"
            @click="onTuneOptionsToggle"
          >
            <span>Tune options</span>
            <span class="tune-options-chevron" aria-hidden="true">{{
              tunerPrefs.tuneOptionsOpen ? '▾' : '▸'
            }}</span>
          </button>
          <div
            v-show="tunerPrefs.tuneOptionsOpen"
            id="tune-options-panel"
            class="tune-chrome"
            role="group"
            aria-label="Tune options"
          >
            <label class="tune-ctrl">
              <span class="tune-ctrl-label">Display</span>
              <select
                class="tune-select"
                :value="tunerPrefs.tuneDisplay"
                @change="onTuneDisplayChange"
              >
                <option value="needle">Meter</option>
                <option value="strobe">Strobe</option>
                <option value="scope">Scope</option>
              </select>
            </label>
            <label class="tune-ctrl" :class="{ inert: tunerPrefs.tuneDisplay !== 'strobe' }">
              <span class="tune-ctrl-label">Strobe style</span>
              <select
                class="tune-select"
                :value="tunerPrefs.strobeStyle"
                :disabled="tunerPrefs.tuneDisplay !== 'strobe'"
                @change="onTuneStrobeStyleChange"
              >
                <option value="horizontal">Horizontal</option>
                <option value="radial">Radial</option>
              </select>
            </label>
            <label class="tune-ctrl">
              <span class="tune-ctrl-label">Range</span>
              <select class="tune-select" :value="tuneRangeId" @change="onTuneRangeChange">
                <option v-for="p in PITCH_RANGE_PRESETS" :key="p.id" :value="p.id">
                  {{ pitchRangeMenuLabel(p) }}
                </option>
              </select>
            </label>
            <label class="tune-ctrl">
              <span class="tune-ctrl-label">
                <span class="tune-ctrl-title">
                  Smoothing
                  <span class="tune-tip" :class="{ open: tuneTipOpen === 'smoothing' }">
                    <button
                      type="button"
                      class="tune-tip-btn"
                      aria-label="About smoothing"
                      :aria-expanded="tuneTipOpen === 'smoothing'"
                      @click="toggleTuneTip('smoothing', $event)"
                    >
                      i
                    </button>
                    <span class="tune-tip-pop" role="tooltip">
                      How long to average pitch for a steady center. Higher values calm vibrato;
                      lower values track faster.
                    </span>
                  </span>
                </span>
                <span class="tune-ctrl-val">{{
                  `${(tunerPrefs.pitchSmoothMs / 1000).toFixed(1)}s`
                }}</span>
              </span>
              <input
                class="tune-range"
                type="range"
                min="100"
                max="3000"
                step="100"
                :value="tunerPrefs.pitchSmoothMs"
                :aria-valuetext="`${(tunerPrefs.pitchSmoothMs / 1000).toFixed(1)} seconds`"
                @input="onTuneSmoothInput"
              />
            </label>
            <label class="tune-ctrl">
              <span class="tune-ctrl-label">
                <span class="tune-ctrl-title">
                  In tune
                  <span class="tune-tip" :class="{ open: tuneTipOpen === 'inTune' }">
                    <button
                      type="button"
                      class="tune-tip-btn"
                      aria-label="About in-tune window"
                      :aria-expanded="tuneTipOpen === 'inTune'"
                      @click="toggleTuneTip('inTune', $event)"
                    >
                      i
                    </button>
                    <span class="tune-tip-pop" role="tooltip">
                      Green band width in cents. Yellow (“close”) automatically sits at twice this
                      window.
                    </span>
                  </span>
                </span>
                <span class="tune-ctrl-val">±{{ tunerPrefs.inTuneWindowCents }}¢</span>
              </span>
              <input
                class="tune-range"
                type="range"
                min="1"
                max="40"
                step="1"
                :value="tunerPrefs.inTuneWindowCents"
                :aria-valuetext="`plus or minus ${tunerPrefs.inTuneWindowCents} cents`"
                @input="onTuneWindowInput"
              />
            </label>
            <label class="tune-ctrl">
              <span class="tune-ctrl-label">
                <span class="tune-ctrl-title">
                  Temperament
                  <span class="tune-tip" :class="{ open: tuneTipOpen === 'temperament' }">
                    <button
                      type="button"
                      class="tune-tip-btn"
                      aria-label="About temperament"
                      :aria-expanded="tuneTipOpen === 'temperament'"
                      @click="toggleTuneTip('temperament', $event)"
                    >
                      i
                    </button>
                    <span class="tune-tip-pop" role="tooltip">
                      Equal: piano-style 12 equal steps. Just: key-centered pure thirds/fifths for
                      ringing — unlocks just chord targets.
                    </span>
                  </span>
                </span>
              </span>
              <select
                class="tune-select"
                :value="tunerPrefs.keyGridTemperament"
                @change="onTuneTemperamentChange"
              >
                <option value="equal">Equal</option>
                <option value="justTriad">Just</option>
              </select>
            </label>
            <label v-if="justTemperament" class="tune-ctrl">
              <span class="tune-ctrl-label">
                <span class="tune-ctrl-title">
                  Key
                  <span class="tune-tip" :class="{ open: tuneTipOpen === 'key' }">
                    <button
                      type="button"
                      class="tune-tip-btn"
                      aria-label="About key center"
                      :aria-expanded="tuneTipOpen === 'key'"
                      @click="toggleTuneTip('key', $event)"
                    >
                      i
                    </button>
                    <span class="tune-tip-pop" role="tooltip">
                      Tonic for Just temperament (and the default root for just chord targets).
                    </span>
                  </span>
                </span>
              </span>
              <select
                class="tune-select"
                :value="tunerPrefs.keyPc"
                @change="onTuneKeyPcChange"
              >
                <option v-for="(n, i) in PC_NAMES" :key="`tune-key-${n}`" :value="i">{{ n }}</option>
              </select>
            </label>
            <div v-if="justTemperament" class="tune-ctrl tune-switch">
              <span class="tune-ctrl-label">
                <span class="tune-ctrl-title">
                  Just chord targets
                  <span class="tune-tip" :class="{ open: tuneTipOpen === 'justChord' }">
                    <button
                      type="button"
                      class="tune-tip-btn"
                      aria-label="About just chord targets"
                      :aria-expanded="tuneTipOpen === 'justChord'"
                      @click="toggleTuneTip('justChord', $event)"
                    >
                      i
                    </button>
                    <span class="tune-tip-pop" role="tooltip">
                      With Just temperament, retargets the Tune meter to barbershop chord-tone
                      intervals (for example a harmonic 7th ~31¢ flat of equal). Pin nature and root
                      in Settings.
                    </span>
                  </span>
                </span>
              </span>
              <div
                class="tune-switch-row"
                @click="onTuneChordLockChange(!tunerPrefs.chordLockEnabled)"
              >
                <span>{{ tunerPrefs.chordLockEnabled ? 'On' : 'Off' }}</span>
                <UiSwitch
                  :model-value="tunerPrefs.chordLockEnabled"
                  aria-label="Just chord targets"
                  @click.stop
                  @update:model-value="onTuneChordLockChange"
                />
              </div>
            </div>
          </div>
        </div>
        <TunerStageCanvas
          :cents="meterCents"
          :in-tune="inTune"
          :clarity="live.clarity"
          :display-midi="live.displayMidi"
          :hz="live.hz"
          :key-pc="tunerPrefs.keyPc"
          :legend="mode === 'narrow-landscape' ? legendShort : legend"
          :status-word="tuneStatusWord"
          :level="capture.reading.value.level"
          :mode="tuneStageMode"
          :strobe-style="tunerPrefs.strobeStyle"
          :hold-progress="sessionStats.holdProgress.value"
          :active="capture.running.value"
          :window-cents="windowCents"
          :mood-meh-cents="tunerPrefs.moodMehCents"
        />
      </template>

      <TunerFftView
        v-else-if="surface === 'fft'"
        :spectrum="fftSpectrum"
        :paused="fftPaused"
        :prefs="tunerPrefs"
        :a4-hz="a4Hz"
        :window-cents="windowCents"
        :chord-score="spectrumChordScore"
        :chord-status-label="spectrumChordStatus"
        @play-peak="onFftPlayPeak"
        @hold-peak-start="onFftHoldStart"
        @hold-peak-move="onFftHoldMove"
        @hold-peak-end="onFftHoldEnd"
        @audition-selected="onFftAudition"
        @patch="onSettingsPatch"
      />

      <TunerSpectrogramView
        v-else-if="surface === 'spectrogram'"
        :ring="specRing"
        :tracks="specTracks"
        :paint-gen="specPaintGen"
        :paused="specPaused"
        :prefs="tunerPrefs"
        :a4-hz="a4Hz"
        :window-cents="windowCents"
        :chord-score="spectrumChordScore"
        :chord-status-label="spectrumChordStatus"
        @clear="clearSpectrogram"
        @patch="onSettingsPatch"
        @hold-peak-start="onFftHoldStart"
        @hold-peak-move="onFftHoldMove"
        @hold-peak-end="onFftHoldEnd"
      />

      <TunerOscilloscopeView
        v-else-if="surface === 'oscilloscope'"
        :hop="oscHop"
        :sample-rate="oscSampleRate"
        :paused="oscPaused"
        :prefs="tunerPrefs"
        :a4-hz="a4Hz"
        :hz="live.hz"
        :clarity="live.clarity"
        :window-cents="windowCents"
        @patch="onSettingsPatch"
      />

      <TunerSessionStrip
        v-if="surface === 'hidden'"
        :history="sessionStats.history.value"
        :has-voice="sessionStats.hasVoice.value"
        :hold-progress="sessionStats.holdProgress.value"
        :window-cents="windowCents"
        :mood-meh-cents="tunerPrefs.moodMehCents"
        @reset="sessionStats.reset()"
      />

      <p
        v-if="surface === 'hidden'"
        class="hint"
        :class="{ ghost: tuneStageMode !== 'scope' }"
        :aria-hidden="tuneStageMode !== 'scope'"
      >
        Scope — wave freezes when you are in tune; scrolls when sharp or flat.
      </p>

      <div v-if="surface !== 'hidden'" class="level" aria-hidden="true">
        <div
          class="level-fill"
          :style="{ width: `${Math.round(capture.reading.value.level * 100)}%` }"
        />
      </div>
    </div>

    <TunerSettingsSheet
      :open="settingsOpen"
      :prefs="tunerPrefs"
      :devices="capture.devices.value"
      :resolved-a4="a4Hz"
      @close="settingsOpen = false"
      @patch="onSettingsPatch"
    />

    <TunerExportSheet
      :open="exportOpen"
      :surface="surface"
      @close="exportOpen = false"
      @export="onExport"
    />

    <Teleport to="body">
      <!--
        Body-level Close: sits above the overlay (and sheets) so every 10-ft
        surface (Tune / FFT / Spec / Osc) can exit with a click, not only Esc.
      -->
      <button
        v-if="glanceOpen"
        ref="glanceCloseBtn"
        type="button"
        class="tuner-glance-close"
        title="Close 10-foot view (Esc)"
        aria-label="Close 10-foot view"
        @click.stop.prevent="exitGlance"
      >
        ✕
      </button>
      <TunerGlanceOverlay
        v-if="glanceOpen"
        :surface="surface"
        :cents="meterCents"
        :in-tune="inTune"
        :clarity="live.clarity"
        :display-midi="live.displayMidi"
        :hz="live.hz"
        :key-pc="tunerPrefs.keyPc"
        :legend="mode === 'narrow-landscape' ? legendShort : legend"
        :status-word="tuneStatusWord"
        :level="capture.reading.value.level"
        :tune-mode="tuneStageMode"
        :strobe-style="tunerPrefs.strobeStyle"
        :hold-progress="sessionStats.holdProgress.value"
        :window-cents="windowCents"
        :mood-meh-cents="tunerPrefs.moodMehCents"
        :history="sessionStats.history.value"
        :has-voice="sessionStats.hasVoice.value"
        :score="spectrumChordScore"
        :chord-status-label="spectrumChordStatus"
        :spectrum="fftSpectrum"
        :fft-paused="fftPaused"
        :prefs="tunerPrefs"
        :a4-hz="a4Hz"
        :spec-ring="specRing"
        :spec-tracks="specTracks"
        :spec-paint-gen="specPaintGen"
        :spec-paused="specPaused"
        :osc-hop="oscHop"
        :osc-sample-rate="oscSampleRate"
        :osc-paused="oscPaused"
        :sheet-open="exportOpen || settingsOpen"
        @exit="exitGlance"
        @set-surface="setSurface"
        @toggle-freeze="toggleFreeze"
        @clear-spec="clearSpectrogram"
        @patch="onSettingsPatch"
        @reset-session="sessionStats.reset()"
        @hold-peak-start="onFftHoldStart"
        @hold-peak-move="onFftHoldMove"
        @hold-peak-end="onFftHoldEnd"
        @open-export="exportOpen = true"
      />
    </Teleport>
  </section>
</template>

<style scoped src="./TunerView.css"></style>
