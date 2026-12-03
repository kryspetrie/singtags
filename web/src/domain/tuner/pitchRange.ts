/**
 * Analysis pitch-range presets — Tune / FFT / Spec reaction band.
 * Users may choose full hearing (20 Hz–20 kHz); nothing is locked to voice-only.
 */

export type PitchRangeId =
  | 'voice'
  | 'voiceHarmonics'
  | 'piano'
  | 'adultHearing'
  | 'hearing'
  | 'custom'

export type PitchRangePreset = {
  id: Exclude<PitchRangeId, 'custom'>
  label: string
  minHz: number
  maxHz: number
  /** Short Settings / Spec hint. */
  hint: string
}

/**
 * Named analysis bands (fundamentals / spectrum windows).
 *
 * - Voice fundamentals: barbershop/classical singer F0 ~C2–G5
 * - Voice & harmonics: same floor through singer’s-formant cluster (~2.5–5 kHz)
 * - Piano: 88-key A0–C8
 * - Adult hearing: practical adult audibility (~40 Hz–14 kHz)
 * - Full hearing: young / ideal 20 Hz–20 kHz
 */
export const PITCH_RANGE_PRESETS: readonly PitchRangePreset[] = [
  {
    id: 'voice',
    label: 'Voice Fundamentals',
    minHz: 65,
    maxHz: 800,
    hint: 'Singer fundamentals (F0)',
  },
  {
    id: 'voiceHarmonics',
    label: 'Voice & Harmonics',
    minHz: 65,
    maxHz: 5000,
    hint: 'Voice F0 plus formants / singer’s formant',
  },
  {
    id: 'piano',
    label: 'Piano',
    minHz: 27.5,
    maxHz: 4186,
    hint: '88-key piano A0–C8',
  },
  {
    id: 'adultHearing',
    label: 'Adult hearing',
    minHz: 40,
    maxHz: 14_000,
    hint: 'Practical adult audibility ~40 Hz–14 kHz',
  },
  {
    id: 'hearing',
    label: 'Full hearing',
    minHz: 20,
    maxHz: 20_000,
    hint: 'Ideal / young hearing ~20 Hz–20 kHz',
  },
] as const

export const PITCH_HZ_ABS_MIN = 20
export const PITCH_HZ_ABS_MAX = 20_000
/** Narrowest allowed custom window (Hz). */
export const PITCH_BAND_MIN_SPAN_HZ = 40

export function clampPitchHz(n: unknown, fallback: number): number {
  const v = typeof n === 'number' ? n : Number(n)
  if (!Number.isFinite(v)) return fallback
  return Math.max(PITCH_HZ_ABS_MIN, Math.min(PITCH_HZ_ABS_MAX, Math.round(v * 10) / 10))
}

export function pitchRangePreset(id: string): PitchRangePreset | null {
  return PITCH_RANGE_PRESETS.find((p) => p.id === id) ?? null
}

export function normalizePitchBand(
  minHz: number,
  maxHz: number,
): { minHz: number; maxHz: number } {
  const voice = pitchRangePreset('voice')!
  let min = clampPitchHz(minHz, voice.minHz)
  let max = clampPitchHz(maxHz, voice.maxHz)
  if (max <= min + 5) {
    min = voice.minHz
    max = voice.maxHz
  }
  return { minHz: min, maxHz: max }
}

/** Compact Hz for menus — keep Hz units so min/max stay comparable. */
export function formatPitchHz(hz: number): string {
  if (!Number.isFinite(hz)) return '—'
  const rounded = Math.round(hz * 10) / 10
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1)
}

/** e.g. `65–800 Hz`. */
export function formatPitchBandHz(minHz: number, maxHz: number): string {
  return `${formatPitchHz(minHz)}–${formatPitchHz(maxHz)} Hz`
}

/** Named preset menu label, e.g. `Voice Fundamentals · 65–800 Hz`. */
export function pitchRangeMenuLabel(preset: Pick<PitchRangePreset, 'label' | 'minHz' | 'maxHz'>): string {
  return `${preset.label} · ${formatPitchBandHz(preset.minHz, preset.maxHz)}`
}

/** Custom band menu label, e.g. `Custom · 95–812 Hz`. */
export function customPitchRangeMenuLabel(minHz: number, maxHz: number): string {
  return `Custom · ${formatPitchBandHz(minHz, maxHz)}`
}

/** Match stored Hz to a named preset (else custom). */
export function matchPitchRangeId(minHz: number, maxHz: number): PitchRangeId {
  const hit = PITCH_RANGE_PRESETS.find(
    (p) => Math.abs(p.minHz - minHz) < 0.6 && Math.abs(p.maxHz - maxHz) < 0.6,
  )
  return hit?.id ?? 'custom'
}

export function isPitchRangeId(raw: unknown): raw is PitchRangeId {
  if (raw === 'custom') return true
  return typeof raw === 'string' && PITCH_RANGE_PRESETS.some((p) => p.id === raw)
}

/** Map dropped / legacy preset ids onto the current set. */
export function migratePitchRangeId(raw: unknown): PitchRangeId | null {
  if (isPitchRangeId(raw)) return raw
  if (raw === 'quartet' || raw === 'bass' || raw === 'treble') return 'voice'
  // Former Music / wide bands → Adult hearing (closest remaining span).
  if (raw === 'music' || raw === 'wide') return 'adultHearing'
  return null
}

/** Resolve id + optional Hz into a concrete band. */
export function resolvePitchRange(
  id: PitchRangeId,
  minHz?: number,
  maxHz?: number,
): { id: PitchRangeId; minHz: number; maxHz: number } {
  if (id !== 'custom') {
    const p = pitchRangePreset(id)
    if (p) return { id: p.id, minHz: p.minHz, maxHz: p.maxHz }
  }
  // Intentional custom keeps the supplied Hz (does not snap back to a named preset).
  const voice = pitchRangePreset('voice')!
  const band = normalizePitchBand(minHz ?? voice.minHz, maxHz ?? voice.maxHz)
  return { id: 'custom', minHz: band.minHz, maxHz: band.maxHz }
}

/** Nyquist-safe max for a sample rate (leave a little headroom). */
export function pitchMaxForSampleRate(maxHz: number, sampleRate: number): number {
  if (!(sampleRate > 0)) return maxHz
  const nyquist = sampleRate * 0.49
  return Math.min(maxHz, nyquist)
}

type BandScale = 'log' | 'linear'

function toUnit(hz: number, scale: BandScale): number {
  return scale === 'log' ? Math.log(Math.max(1e-6, hz)) : hz
}

function fromUnit(u: number, scale: BandScale): number {
  return scale === 'log' ? Math.exp(u) : u
}

/**
 * Zoom a frequency window by `factor` (>1 widens / zooms out) around `anchorHz`
 * (defaults to geometric/arithmetic mid of the band).
 */
export function zoomPitchBand(
  minHz: number,
  maxHz: number,
  opts: { factor: number; anchorHz?: number; scale?: BandScale } = { factor: 1 },
): { minHz: number; maxHz: number } {
  const scale = opts.scale ?? 'log'
  const band = normalizePitchBand(minHz, maxHz)
  const factor = Math.max(0.05, Math.min(20, opts.factor))
  if (!(factor > 0) || Math.abs(factor - 1) < 1e-6) return band

  const u0 = toUnit(band.minHz, scale)
  const u1 = toUnit(band.maxHz, scale)
  const span = u1 - u0
  if (!(span > 0)) return band
  const anchor =
    opts.anchorHz != null && opts.anchorHz > 0
      ? toUnit(opts.anchorHz, scale)
      : (u0 + u1) / 2
  const t = Math.max(0, Math.min(1, (anchor - u0) / span))
  const minSpanUnit =
    scale === 'log' ? Math.log(2) * 0.5 : PITCH_BAND_MIN_SPAN_HZ // ≥½ octave (log) or 40 Hz
  const newSpan = Math.max(minSpanUnit, span * factor)
  let next0 = anchor - t * newSpan
  let next1 = next0 + newSpan

  const abs0 = toUnit(PITCH_HZ_ABS_MIN, scale)
  const abs1 = toUnit(PITCH_HZ_ABS_MAX, scale)
  if (next0 < abs0) {
    next1 += abs0 - next0
    next0 = abs0
  }
  if (next1 > abs1) {
    next0 -= next1 - abs1
    next1 = abs1
  }
  next0 = Math.max(abs0, next0)
  next1 = Math.min(abs1, Math.max(next0 + 1e-6, next1))
  return normalizePitchBand(fromUnit(next0, scale), fromUnit(next1, scale))
}

/**
 * Pan a frequency window. Positive `deltaFraction` moves the window toward
 * higher frequencies (fraction of current span).
 */
export function panPitchBand(
  minHz: number,
  maxHz: number,
  opts: { deltaFraction: number; scale?: BandScale },
): { minHz: number; maxHz: number } {
  const scale = opts.scale ?? 'log'
  const band = normalizePitchBand(minHz, maxHz)
  const delta = opts.deltaFraction
  if (!Number.isFinite(delta) || delta === 0) return band

  const u0 = toUnit(band.minHz, scale)
  const u1 = toUnit(band.maxHz, scale)
  const span = u1 - u0
  if (!(span > 0)) return band
  let next0 = u0 + delta * span
  let next1 = u1 + delta * span

  const abs0 = toUnit(PITCH_HZ_ABS_MIN, scale)
  const abs1 = toUnit(PITCH_HZ_ABS_MAX, scale)
  if (next0 < abs0) {
    next1 += abs0 - next0
    next0 = abs0
  }
  if (next1 > abs1) {
    next0 -= next1 - abs1
    next1 = abs1
  }
  next0 = Math.max(abs0, next0)
  next1 = Math.min(abs1, Math.max(next0 + 1e-6, next1))
  return normalizePitchBand(fromUnit(next0, scale), fromUnit(next1, scale))
}
