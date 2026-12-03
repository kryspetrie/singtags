/**
 * Digital Tuner settings blob (`singtags.digitalTuner.v1`).
 * Settings only — never persist f0 history.
 */

import { DIGITAL_TUNER_PREFS_KEY } from './keys'
import type { KeyGridTemperament } from '../../domain/tuner/keyGridTemperament'
import {
  clampPitchHz,
  matchPitchRangeId,
  migratePitchRangeId,
  normalizePitchBand,
  resolvePitchRange,
  type PitchRangeId,
} from '../../domain/tuner/pitchRange'
import type { SpectrogramColormap } from '../../audio/tuner/spectrogramColormap'
import type { SpectrogramFreqScale } from '../../audio/tuner/spectrogramRing'
import { normalizeMoodMehCents } from '../../domain/tuner/tuneMood'
import {
  clampOscTriggerLevel,
  isOscTriggerEdge,
  isOscTriggerMode,
  type OscTriggerEdge,
  type OscTriggerMode,
} from '../../domain/tuner/oscilloscopeWaveform'

export type { PitchRangeId } from '../../domain/tuner/pitchRange'
export type { OscTriggerEdge, OscTriggerMode }

export type DigitalTunerA4 = number | 'followPitchPipe'
export type DigitalTunerTuneDisplay = 'needle' | 'strobe' | 'scope'
/** Strobe paint family when tuneDisplay is strobe. */
export type DigitalTunerStrobeStyle = 'horizontal' | 'radial'
/** Live Analyze surfaces — Tune is `hidden`. Legacy chord/harmonics/staff remap in normalize. */
export type DigitalTunerAnalyzeSurface = 'hidden' | 'fft' | 'spectrogram' | 'oscilloscope'
/**
 * Guide overlay on FFT / Spec (not the Spec log/linear freq axis).
 * `hz` = absolute frequency grid; musical modes use Root + optional note lines.
 */
export type DigitalTunerScaleMode =
  | 'off'
  | 'hz'
  | 'octaves'
  | 'major'
  | 'minor'
  | 'chromatic'

/** Note-name / scale guides (Root applies). */
export function isMusicalScaleMode(mode: DigitalTunerScaleMode): boolean {
  return mode === 'octaves' || mode === 'major' || mode === 'minor' || mode === 'chromatic'
}
export type SpectrogramResolution = 'coarse' | 'medium' | 'fine' | 'ultra'
export type SpectrogramScrollSpeed = 'slow' | 'medium' | 'fast'

export type DigitalTunerPrefs = {
  schema: 'singtags.digitalTuner.v1'
  analyzeSurface: DigitalTunerAnalyzeSurface
  /** Sticky 10-foot / Rehearsal fullscreen preference. */
  glanceFullscreen: boolean
  tuneDisplay: DigitalTunerTuneDisplay
  strobeStyle: DigitalTunerStrobeStyle
  /** Tune panel options row expanded (persisted). */
  tuneOptionsOpen: boolean
  /** FFT Analyze options row expanded (persisted). */
  fftOptionsOpen: boolean
  /** Spectrogram Analyze options row expanded (persisted). */
  specOptionsOpen: boolean
  /** Oscilloscope Analyze options row expanded (persisted). */
  oscOptionsOpen: boolean
  /** Root pitch class for scale / octave guide lines (0=C … 11=B). */
  keyPc: number
  /** Guides on FFT / Spec: off, Hz grid, root octaves, or scale degrees. */
  scaleMode: DigitalTunerScaleMode
  keyGridTemperament: KeyGridTemperament
  chordLockEnabled: boolean
  chordNatureId: string | null
  pinnedRootPc: number | null
  a4Hz: DigitalTunerA4
  inTuneWindowCents: number
  /**
   * |¢| ceiling for the yellow “meh” face (must be ≥ inTuneWindowCents).
   * Beyond this → red frown. Smile uses inTuneWindowCents.
   */
  moodMehCents: number
  chordLockWindowCents: number
  inputDeviceId: string | null
  noiseGateDb: number | null
  /**
   * Minimum live mono F0 clarity to accept a pitch (0…1).
   * Independent of multi-F0 / FFT salience.
   */
  detectionThreshold: number
  /**
   * Keep last good Tune pitch on screen this long after clarity drops / lost frames (ms).
   * Avoids flickering to "—" between phrases.
   */
  pitchHoldMs: number
  /**
   * Pitch-center smoothing window (ms) — median of recent F0 samples + slow EMA.
   * Higher = less vibrato flicker when you care about intonation center.
   */
  pitchSmoothMs: number
  /**
   * Multi-F0 / FFT / Spec track salience floor (0…1).
   * Higher = fewer false extra notes on Analyze surfaces.
   */
  multiF0SalienceFloor: number
  /**
   * Named analysis pitch band (Tune / FFT / Spec reaction).
   * `custom` when Hz were edited outside a preset.
   */
  pitchRangeId: PitchRangeId
  /** Inclusive analysis band low (Hz). */
  pitchFMinHz: number
  /** Inclusive analysis band high (Hz). */
  pitchFMaxHz: number
  fftSize: number
  /** Temporal EMA on FFT display bars. */
  fftSmoothing: boolean
  /** Peak-hold trail on FFT display bars. */
  fftPeakHold: boolean
  /** Draw vertical frequency guide lines on FFT. */
  fftGuideLines: boolean
  /** Overlay n×f0 partial markers for the strongest FFT peak. */
  fftHarmonicsOverlay: boolean
  /** Spectrogram Analyze controls (legacy; Hz grid is scaleMode === 'hz'). */
  specGridlines: boolean
  /** Draw note guide lines when Guides is a musical mode. */
  specGuideLines: boolean
  /**
   * How often Spec pushes a new column (scroll speed).
   * slow ≈ every 4 hops, medium ≈ 2, fast ≈ every hop.
   */
  specScrollSpeed: SpectrogramScrollSpeed
  specFreqScale: SpectrogramFreqScale
  /** Spec display band — kept in sync with pitchF* when choosing a preset. */
  specFMinHz: number
  specFMaxHz: number
  specResolution: SpectrogramResolution
  specColormap: SpectrogramColormap
  specShowTracks: boolean
  /** Oscilloscope Analyze — time axis width (ms). */
  oscTimeWindowMs: number
  /** Vertical full-scale fraction shown (0.1…1). Physics Toolbox default 0.5. */
  oscAmplitudeRange: number
  /**
   * Oscilloscope trigger mode:
   * - off: free-run
   * - auto: edge trigger when found, else free-run
   * - normal: edge trigger only (hold last sweep on miss)
   */
  oscTriggerMode: OscTriggerMode
  /** Rising or falling edge through the threshold cursor. */
  oscTriggerEdge: OscTriggerEdge
  /** Threshold cursor level (−1…1 full-scale). */
  oscTriggerLevel: number
}

/** DSP hop modulus for Spec column publish rate. */
export const SPEC_SCROLL_HOP_EVERY: Record<SpectrogramScrollSpeed, number> = {
  slow: 4,
  medium: 2,
  fast: 1,
}

/** Sliding FFT window length (samples, power-of-two) per resolution. */
export const SPEC_ANALYSIS_SAMPLES: Record<SpectrogramResolution, number> = {
  coarse: 2048,
  medium: 4096,
  fine: 4096,
  ultra: 8192,
}

/** Display rows for the spectrogram canvas (capped for paint cost). */
export const SPEC_RESOLUTION_BINS: Record<SpectrogramResolution, number> = {
  coarse: 96,
  medium: 160,
  fine: 224,
  ultra: 320,
}

const FFT_SIZES = new Set([2048, 4096, 8192, 16384])
const SPEC_RES = new Set<SpectrogramResolution>(['coarse', 'medium', 'fine', 'ultra'])
const SPEC_MAPS = new Set<SpectrogramColormap>(['viridis', 'inferno', 'magma', 'gray', 'classic'])

export function defaultDigitalTunerPrefs(): DigitalTunerPrefs {
  return {
    schema: 'singtags.digitalTuner.v1',
    analyzeSurface: 'hidden',
    glanceFullscreen: false,
    tuneDisplay: 'needle',
    strobeStyle: 'horizontal',
    tuneOptionsOpen: false,
    fftOptionsOpen: false,
    specOptionsOpen: false,
    oscOptionsOpen: false,
    keyPc: 0,
    scaleMode: 'chromatic',
    keyGridTemperament: 'equal',
    chordLockEnabled: false,
    chordNatureId: null,
    pinnedRootPc: null,
    a4Hz: 'followPitchPipe',
    inTuneWindowCents: 15,
    moodMehCents: 30,
    chordLockWindowCents: 5,
    inputDeviceId: null,
    // −40 dBFS-ish — quiet laptop fan stays below; singing still opens.
    noiseGateDb: -40,
    detectionThreshold: 0.65,
    pitchHoldMs: 2000,
    // Pitch-center bias for wobbly voices (0.1s–3s range).
    pitchSmoothMs: 1000,
    multiF0SalienceFloor: 0.4,
    // Voice band — singer fundamentals (see PITCH_RANGE_PRESETS.voice).
    pitchRangeId: 'voice',
    pitchFMinHz: 65,
    pitchFMaxHz: 800,
    fftSize: 4096,
    fftSmoothing: true,
    fftPeakHold: true,
    fftGuideLines: true,
    fftHarmonicsOverlay: false,
    specGridlines: true,
    specGuideLines: true,
    specScrollSpeed: 'medium',
    specFreqScale: 'log',
    // Mirrors pitch band (singer-centric default).
    specFMinHz: 65,
    specFMaxHz: 800,
    specResolution: 'fine',
    specColormap: 'viridis',
    specShowTracks: true,
    oscTimeWindowMs: 20,
    oscAmplitudeRange: 0.5,
    oscTriggerMode: 'auto',
    oscTriggerEdge: 'rising',
    oscTriggerLevel: 0,
  }
}

function normalizeOscTriggerMode(raw: unknown, legacyEnabled: unknown): OscTriggerMode {
  if (isOscTriggerMode(raw)) return raw
  // Legacy checkbox: false → off, otherwise auto (PT-like “trigger on”).
  if (legacyEnabled === false) return 'off'
  return 'auto'
}

function clampOscTimeWindowMs(n: unknown, fallback: number): number {
  const v = typeof n === 'number' ? n : Number(n)
  if (!Number.isFinite(v)) return fallback
  return Math.max(5, Math.min(200, Math.round(v)))
}

function clampOscAmplitudeRange(n: unknown, fallback: number): number {
  const v = typeof n === 'number' ? n : Number(n)
  if (!Number.isFinite(v)) return fallback
  return Math.max(0.1, Math.min(1, Math.round(v * 100) / 100))
}

function isSpectrogramScrollSpeed(raw: unknown): raw is SpectrogramScrollSpeed {
  return raw === 'slow' || raw === 'medium' || raw === 'fast'
}

/** Apply a named pitch preset (or keep custom Hz) and sync Spec display band. */
export function prefsForPitchRange(
  id: PitchRangeId,
  minHz?: number,
  maxHz?: number,
): Pick<DigitalTunerPrefs, 'pitchRangeId' | 'pitchFMinHz' | 'pitchFMaxHz' | 'specFMinHz' | 'specFMaxHz'> {
  const r = resolvePitchRange(id, minHz, maxHz)
  return {
    pitchRangeId: r.id,
    pitchFMinHz: r.minHz,
    pitchFMaxHz: r.maxHz,
    specFMinHz: r.minHz,
    specFMaxHz: r.maxHz,
  }
}

function clampPc(n: unknown, fallback: number): number {
  const v = typeof n === 'number' ? n : Number(n)
  if (!Number.isFinite(v)) return fallback
  return ((Math.round(v) % 12) + 12) % 12
}

function clampWindow(n: unknown, fallback: number): number {
  const v = typeof n === 'number' ? n : Number(n)
  if (!Number.isFinite(v)) return fallback
  return Math.max(1, Math.min(50, Math.round(v)))
}

/** Clamp detection threshold to a usable 0.15…0.9 band. */
export function clampDetectionThreshold(n: unknown, fallback = 0.55): number {
  const v = typeof n === 'number' ? n : Number(n)
  if (!Number.isFinite(v)) return fallback
  return Math.max(0.15, Math.min(0.9, Math.round(v * 100) / 100))
}

/** Clamp pitch hold duration (ms). */
export function clampPitchHoldMs(n: unknown, fallback = 2000): number {
  const v = typeof n === 'number' ? n : Number(n)
  if (!Number.isFinite(v)) return fallback
  return Math.max(200, Math.min(5000, Math.round(v)))
}

/** Clamp pitch-center smoothing window (ms). Floor 100 — never fully off. */
export function clampPitchSmoothMs(n: unknown, fallback = 1000): number {
  const v = typeof n === 'number' ? n : Number(n)
  if (!Number.isFinite(v)) return fallback
  return Math.max(100, Math.min(3000, Math.round(v)))
}

/** Normalize corrupt / partial prefs into a safe blob. */
export function normalizeDigitalTunerPrefs(raw: unknown): DigitalTunerPrefs {
  const d = defaultDigitalTunerPrefs()
  if (!raw || typeof raw !== 'object') return d
  const o = raw as Record<string, unknown>

  // Legacy Analyze tabs / surfaces — see docs/plans/digital-tuner-dropped.md
  const analyzeSurface: DigitalTunerAnalyzeSurface =
    o.analyzeSurface === 'chord' || o.analyzeSurface === 'harmonics'
      ? 'fft'
      : o.analyzeSurface === 'staff'
        ? 'hidden'
        : o.analyzeSurface === 'fft' ||
            o.analyzeSurface === 'spectrogram' ||
            o.analyzeSurface === 'oscilloscope' ||
            o.analyzeSurface === 'hidden'
          ? o.analyzeSurface
          : d.analyzeSurface
  const tuneDisplay =
    o.tuneDisplay === 'strobe' || o.tuneDisplay === 'scope' ? o.tuneDisplay : 'needle'
  const strobeStyle = o.strobeStyle === 'radial' ? 'radial' : 'horizontal'
  const keyGridTemperament = o.keyGridTemperament === 'justTriad' ? 'justTriad' : 'equal'
  const scaleMode: DigitalTunerScaleMode =
    o.scaleMode === 'off' ||
    o.scaleMode === 'hz' ||
    o.scaleMode === 'octaves' ||
    o.scaleMode === 'major' ||
    o.scaleMode === 'minor' ||
    o.scaleMode === 'chromatic'
      ? o.scaleMode
      : d.scaleMode

  let a4Hz: DigitalTunerA4 = d.a4Hz
  if (o.a4Hz === 'followPitchPipe') a4Hz = 'followPitchPipe'
  else if (typeof o.a4Hz === 'number' && o.a4Hz > 400 && o.a4Hz < 480) a4Hz = o.a4Hz

  const fftSize = typeof o.fftSize === 'number' && FFT_SIZES.has(o.fftSize) ? o.fftSize : d.fftSize

  let specResolution =
    typeof o.specResolution === 'string' && SPEC_RES.has(o.specResolution as SpectrogramResolution)
      ? (o.specResolution as SpectrogramResolution)
      : d.specResolution
  const specColormap =
    typeof o.specColormap === 'string' && SPEC_MAPS.has(o.specColormap as SpectrogramColormap)
      ? (o.specColormap as SpectrogramColormap)
      : d.specColormap
  // Pitch / Spec band — prefer explicit pitchF*; else legacy specF*; else default voice.
  let pitchFMinHz = clampPitchHz(o.pitchFMinHz, Number.NaN)
  let pitchFMaxHz = clampPitchHz(o.pitchFMaxHz, Number.NaN)
  if (!Number.isFinite(pitchFMinHz) || !Number.isFinite(pitchFMaxHz)) {
    pitchFMinHz = clampPitchHz(o.specFMinHz, d.pitchFMinHz)
    pitchFMaxHz = clampPitchHz(o.specFMaxHz, d.pitchFMaxHz)
  }
  let band = normalizePitchBand(pitchFMinHz, pitchFMaxHz)
  // Migrate prior cramped Spec default (80–1000) → current default band.
  if (
    (band.minHz === 80 && band.maxHz === 1000) ||
    (band.minHz === 65 && band.maxHz === 1200)
  ) {
    band = { minHz: d.pitchFMinHz, maxHz: d.pitchFMaxHz }
    if (specResolution === 'medium' || specResolution === 'coarse') {
      specResolution = 'fine'
    }
  }
  // Dropped preset ids / older Voice Hz → current Voice fundamentals.
  if (
    (band.minHz === 70 && band.maxHz === 700) ||
    (band.minHz === 55 && band.maxHz === 1200) ||
    (band.minHz === 55 && band.maxHz === 450) ||
    (band.minHz === 180 && band.maxHz === 1600) ||
    (band.minHz === 40 && band.maxHz === 5000) ||
    (band.minHz === 30 && band.maxHz === 5000)
  ) {
    const migrated = migratePitchRangeId(o.pitchRangeId) ?? 'voice'
    const resolved = resolvePitchRange(migrated === 'custom' ? 'voice' : migrated)
    band = { minHz: resolved.minHz, maxHz: resolved.maxHz }
  }
  const rawRangeId = migratePitchRangeId(o.pitchRangeId)
  let pitchRangeId: PitchRangeId = rawRangeId
    ? rawRangeId
    : matchPitchRangeId(band.minHz, band.maxHz)
  if (pitchRangeId !== 'custom') {
    const resolved = resolvePitchRange(pitchRangeId)
    // If stored id disagrees with Hz, trust Hz as custom unless Hz match the preset.
    if (
      Math.abs(resolved.minHz - band.minHz) > 0.6 ||
      Math.abs(resolved.maxHz - band.maxHz) > 0.6
    ) {
      pitchRangeId = matchPitchRangeId(band.minHz, band.maxHz)
    } else {
      band = { minHz: resolved.minHz, maxHz: resolved.maxHz }
    }
  }

  return {
    schema: 'singtags.digitalTuner.v1',
    analyzeSurface,
    glanceFullscreen: o.glanceFullscreen === true,
    tuneDisplay,
    strobeStyle,
    tuneOptionsOpen: o.tuneOptionsOpen === true,
    fftOptionsOpen: o.fftOptionsOpen === true,
    specOptionsOpen: o.specOptionsOpen === true,
    oscOptionsOpen: o.oscOptionsOpen === true,
    keyPc: clampPc(o.keyPc, d.keyPc),
    scaleMode,
    keyGridTemperament,
    // Chord-tone JI targets require Just temperament.
    chordLockEnabled: o.chordLockEnabled === true && keyGridTemperament === 'justTriad',
    chordNatureId: typeof o.chordNatureId === 'string' ? o.chordNatureId : null,
    pinnedRootPc: o.pinnedRootPc == null ? null : clampPc(o.pinnedRootPc, 0),
    a4Hz,
    inTuneWindowCents: clampWindow(o.inTuneWindowCents, d.inTuneWindowCents),
    moodMehCents: normalizeMoodMehCents(
      o.moodMehCents,
      clampWindow(o.inTuneWindowCents, d.inTuneWindowCents),
      d.moodMehCents,
    ),
    chordLockWindowCents: clampWindow(o.chordLockWindowCents, d.chordLockWindowCents),
    inputDeviceId: typeof o.inputDeviceId === 'string' ? o.inputDeviceId : null,
    noiseGateDb:
      typeof o.noiseGateDb === 'number' && Number.isFinite(o.noiseGateDb)
        ? Math.max(-80, Math.min(-10, o.noiseGateDb))
        : d.noiseGateDb,
    detectionThreshold: clampDetectionThreshold(o.detectionThreshold, d.detectionThreshold),
    pitchHoldMs: clampPitchHoldMs(o.pitchHoldMs, d.pitchHoldMs),
    pitchSmoothMs: clampPitchSmoothMs(o.pitchSmoothMs, d.pitchSmoothMs),
    multiF0SalienceFloor: clampDetectionThreshold(
      o.multiF0SalienceFloor,
      d.multiF0SalienceFloor,
    ),
    pitchRangeId,
    pitchFMinHz: band.minHz,
    pitchFMaxHz: band.maxHz,
    fftSize,
    fftSmoothing: o.fftSmoothing !== false,
    fftPeakHold: o.fftPeakHold !== false,
    fftGuideLines: o.fftGuideLines !== false,
    fftHarmonicsOverlay: o.fftHarmonicsOverlay === true,
    specGridlines: o.specGridlines !== false,
    specGuideLines: o.specGuideLines !== false,
    specScrollSpeed: isSpectrogramScrollSpeed(o.specScrollSpeed) ? o.specScrollSpeed : 'medium',
    specFreqScale: o.specFreqScale === 'linear' ? 'linear' : 'log',
    specFMinHz: band.minHz,
    specFMaxHz: band.maxHz,
    specResolution,
    specColormap,
    specShowTracks: o.specShowTracks !== false,
    oscTimeWindowMs: clampOscTimeWindowMs(o.oscTimeWindowMs, d.oscTimeWindowMs),
    oscAmplitudeRange: clampOscAmplitudeRange(o.oscAmplitudeRange, d.oscAmplitudeRange),
    oscTriggerMode: normalizeOscTriggerMode(o.oscTriggerMode, o.oscTriggerEnabled),
    oscTriggerEdge: isOscTriggerEdge(o.oscTriggerEdge) ? o.oscTriggerEdge : d.oscTriggerEdge,
    oscTriggerLevel: clampOscTriggerLevel(o.oscTriggerLevel, d.oscTriggerLevel),
  }
}

export function parseDigitalTunerPrefs(raw: unknown): DigitalTunerPrefs | null {
  if (!raw || typeof raw !== 'object') return null
  return normalizeDigitalTunerPrefs(raw)
}

export function loadDigitalTunerPrefs(): DigitalTunerPrefs {
  if (typeof localStorage === 'undefined') return defaultDigitalTunerPrefs()
  try {
    const raw = localStorage.getItem(DIGITAL_TUNER_PREFS_KEY)
    if (!raw) return defaultDigitalTunerPrefs()
    return normalizeDigitalTunerPrefs(JSON.parse(raw) as unknown)
  } catch {
    return defaultDigitalTunerPrefs()
  }
}

export function saveDigitalTunerPrefs(prefs: DigitalTunerPrefs): void {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(DIGITAL_TUNER_PREFS_KEY, JSON.stringify(normalizeDigitalTunerPrefs(prefs)))
  } catch {
    /* ignore quota */
  }
}
