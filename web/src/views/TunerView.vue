<script setup lang="ts">
/**
 * Digital Tuner shell (Labs) — Tune | Analyze + canvas stages.
 */
import { computed, defineAsyncComponent, onMounted, onUnmounted, ref, watch, type Ref } from 'vue'
import { usePreferencesStore } from '../stores/preferences'
import { useTunerCapture } from '../composables/useTunerCapture'
import { useTunerLayout } from '../composables/useTunerLayout'
import { useSpectrumChordScore } from '../composables/useSpectrumChordScore'
import { useTunerReferenceTone } from '../composables/useTunerReferenceTone'
import { isInTuneCents } from '../domain/tuner/displayCents'
import { tuneReadingFromHz } from '../domain/tuner/tuneTarget'
import { tunerLegendLabel } from '../domain/tuner/legendLabel'
import { displayBinsForFftSize, type TunerDspResult } from '../audio/tuner/tunerDspProtocol'
import { useTunerSpectrogram } from '../composables/useTunerSpectrogram'
import { useTunerFftSession } from '../composables/useTunerFftSession'
import { useTunerSessionStats } from '../composables/useTunerSessionStats'
import {
  analyzeModeForSurface,
  prefetchAnalyzeSurface,
} from '../composables/useTunerAnalyzeSurface'
import { toGlanceSurface } from '../domain/tuner/glanceSurface'
import {
  SPEC_ANALYSIS_SAMPLES,
  SPEC_RESOLUTION_BINS,
  clampPitchSmoothMs,
  type DigitalTunerPrefs,
} from '../lib/preferences/digitalTuner'
import TunerStageCanvas from '../components/tuner/TunerStageCanvas.vue'

/** Analyze / settings surfaces — separate chunks; Tune stage stays eager. */
const TunerFftView = defineAsyncComponent(() => import('../components/tuner/TunerFftView.vue'))
const TunerSpectrogramView = defineAsyncComponent(
  () => import('../components/tuner/TunerSpectrogramView.vue'),
)
const TunerSessionStrip = defineAsyncComponent(
  () => import('../components/tuner/TunerSessionStrip.vue'),
)
const TunerSettingsSheet = defineAsyncComponent(
  () => import('../components/tuner/TunerSettingsSheet.vue'),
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
const glanceOpen = ref(false)
const reducedMotion = ref(false)
/** Freeze = pause the live Analyze canvas (FFT / Spec only). */
const fftPaused = ref(false)
const specPaused = ref(false)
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

const PRIMARY_TABS = [
  { id: 'tune' as const, label: 'Tune' },
  { id: 'analyze' as const, label: 'Analyze' },
]
const ANALYZE_TABS = [
  { id: 'fft' as const, label: 'FFT' },
  { id: 'spectrogram' as const, label: 'Spec' },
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
    customOffsetsCents: tunerPrefs.value.customOffsetsCents,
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
const primaryMode = computed(() => (surface.value === 'hidden' ? 'tune' : 'analyze'))
const fftEnabled = computed(() => surface.value === 'fft' && capture.running.value)
const specEnabled = computed(() => surface.value === 'spectrogram' && capture.running.value)
/** Freeze only applies to Analyze canvases. */
const analyzeCanFreeze = computed(
  () => capture.running.value && (surface.value === 'fft' || surface.value === 'spectrogram'),
)
const analyzeFrozen = computed(() =>
  surface.value === 'spectrogram' ? specPaused.value : surface.value === 'fft' ? fftPaused.value : false,
)
/** Accumulate whenever mic runs — including 10-ft so the phrase graph stays live. */
const sessionEnabled = computed(() => capture.running.value)
const sessionStats = useTunerSessionStats({
  enabled: sessionEnabled,
  windowCents,
  moodMehCents: computed(() => tunerPrefs.value.moodMehCents),
  clarityMin: computed(() => tunerPrefs.value.detectionThreshold),
  smoothMs: computed(() => tunerPrefs.value.pitchSmoothMs),
})

const { spectrum: fftSpectrum, applyDsp: applyFftDsp } = useTunerFftSession({
  prefs: tunerPrefs,
  enabled: fftEnabled,
  paused: fftPaused,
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
    // Mono for Tune + session strip; skip on FFT/Spec to save worker budget.
    monoEnabled: surf === 'hidden',
    salienceFloor: p.multiF0SalienceFloor,
    fftSize: p.fftSize,
    fftDisplayBins: displayBinsForFftSize(p.fftSize),
    keyPc: p.keyPc,
    temperament: p.keyGridTemperament,
    customOffsetsCents: [...p.customOffsetsCents],
    analysisFMinHz: p.pitchFMinHz,
    analysisFMaxHz: p.pitchFMaxHz,
    specAnalysisSamples: SPEC_ANALYSIS_SAMPLES[p.specResolution],
    specBinCount: SPEC_RESOLUTION_BINS[p.specResolution],
    specFMinHz: p.specFMinHz,
    specFMaxHz: p.specFMaxHz,
    specFreqScale: p.specFreqScale,
    specShowTracks: p.specShowTracks,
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
  refTone.stopAll()
  prefetchAnalyzeSurface(next)
  prefs.setDigitalTunerPrefs({ analyzeSurface: next })
}

function setPrimary(next: 'tune' | 'analyze'): void {
  if (next === 'tune') setSurface('hidden')
  else if (surface.value === 'hidden') setSurface('fft')
  else prefetchAnalyzeSurface(surface.value)
}

async function onFftPlayPeak(hz: number): Promise<void> {
  await refTone.playHzChord([hz], 0.9)
}

async function onFftAudition(hzList: number[]): Promise<void> {
  const { auditionRegionFromPeaks } = await import('../audio/tuner/regionAudition')
  const region = auditionRegionFromPeaks(hzList)
  if (!region) return
  await refTone.playHzChord(region.hz, region.durationSec)
}

async function downloadExport(): Promise<void> {
  const { downloadTunerExport } = await import('../domain/tuner/downloadExport')
  downloadTunerExport({
    surface: surface.value,
    a4Hz: a4Hz.value,
    prefs: tunerPrefs.value,
    fftPeaks: fftSpectrum.value?.peaks ?? [],
    chordScore: spectrumChordScore.value,
    reading: reading.value,
  })
}

/** Pause / resume the current Analyze surface (FFT or Spec). */
function toggleFreeze(): void {
  if (!analyzeCanFreeze.value) return
  if (surface.value === 'fft') toggleFftPause()
  else if (surface.value === 'spectrogram') {
    specPaused.value = !specPaused.value
    syncDspConfig()
  }
}

async function enterGlance(): Promise<void> {
  settingsOpen.value = false
  await ensureListening()
  if (!capture.running.value) return
  const next = toGlanceSurface(surface.value)
  if (next !== surface.value) setSurface(next)
  glanceOpen.value = true
  // Session-only flag for analytics/prefs mirror — never auto-restores on reload.
  prefs.setDigitalTunerPrefs({ glanceFullscreen: true })
}

function exitGlance(): void {
  glanceOpen.value = false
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
    if (glanceOpen.value) {
      exitGlance()
      ev.preventDefault()
      return
    }
    if (settingsOpen.value) {
      settingsOpen.value = false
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
      tunerPrefs.value.customOffsetsCents,
      tunerPrefs.value.specResolution,
      tunerPrefs.value.specFMinHz,
      tunerPrefs.value.specFMaxHz,
      tunerPrefs.value.pitchFMinHz,
      tunerPrefs.value.pitchFMaxHz,
      tunerPrefs.value.pitchRangeId,
      tunerPrefs.value.specFreqScale,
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
  void capture.refreshDevices()
  syncAnalysisOpts()
  removeDspListener = capture.addDspListener(onDspResult)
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
  removeDspListener?.()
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
            10-ft
          </button>
          <button
            v-if="analyzeCanFreeze"
            type="button"
            class="btn icon"
            :class="{ on: analyzeFrozen }"
            :title="analyzeFrozen ? 'Resume Analyze display' : 'Freeze Analyze display'"
            @click="toggleFreeze"
          >
            {{ analyzeFrozen ? 'Frozen' : 'Freeze' }}
          </button>
          <button type="button" class="btn icon" title="Export snapshot" @click="downloadExport">
            Export
          </button>
        </div>
      </div>
      <p class="privacy">
        On-device only — mic audio never leaves this browser. Analysis clears when you leave.
      </p>
      <p v-if="refTone.headphoneHint.value" class="banner" role="status">
        Headphones recommended while reference tones play — detection pauses to avoid feedback.
        <button type="button" class="btn link" @click="refTone.dismissHeadphoneHint()">Dismiss</button>
      </p>
      <div class="mode-tabs" role="tablist" aria-label="Tuner mode">
        <button
          v-for="m in PRIMARY_TABS"
          :id="`tuner-tab-${m.id}`"
          :key="m.id"
          type="button"
          role="tab"
          class="mode-tab"
          :class="{ on: primaryMode === m.id }"
          :aria-selected="primaryMode === m.id"
          @click="setPrimary(m.id)"
        >
          {{ m.label }}
        </button>
      </div>
      <div
        class="mode-tabs analyze-tabs"
        :class="{ ghost: primaryMode !== 'analyze' }"
        role="tablist"
        aria-label="Analyze surface"
        :aria-hidden="primaryMode !== 'analyze'"
      >
        <button
          v-for="m in ANALYZE_TABS"
          :id="`tuner-analyze-${m.id}`"
          :key="m.id"
          type="button"
          role="tab"
          class="mode-tab"
          :class="{ on: surface === m.id }"
          :aria-selected="primaryMode === 'analyze' && surface === m.id"
          :tabindex="primaryMode === 'analyze' ? undefined : -1"
          :disabled="primaryMode !== 'analyze'"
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

    <template v-if="!glanceOpen">
      <template v-if="surface === 'hidden'">
        <div class="tune-chrome" role="group" aria-label="Tune options">
          <label class="tune-ctrl">
            <span class="tune-ctrl-label">
              Smoothing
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
              In tune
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
      />

      <TunerSessionStrip
        v-if="tunerPrefs.sessionStripEnabled && surface === 'hidden'"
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
    </template>

    <TunerSettingsSheet
      :open="settingsOpen"
      :prefs="tunerPrefs"
      :devices="capture.devices.value"
      :resolved-a4="a4Hz"
      @close="settingsOpen = false"
      @patch="onSettingsPatch"
    />

    <Teleport to="body">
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
        :session-strip-enabled="tunerPrefs.sessionStripEnabled"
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
        @exit="exitGlance"
        @set-surface="setSurface"
        @toggle-freeze="toggleFreeze"
        @clear-spec="clearSpectrogram"
        @patch="onSettingsPatch"
        @reset-session="sessionStats.reset()"
      />
    </Teleport>
  </section>
</template>

<style scoped src="./TunerView.css"></style>
