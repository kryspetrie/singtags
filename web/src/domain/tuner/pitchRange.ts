/**
 * Analysis pitch-range presets — Tune / Chord / FFT / Spec reaction band.
 * Users may choose full hearing (20 Hz–20 kHz); nothing is locked to voice-only.
 */

export type PitchRangeId =
  | 'bass'
  | 'voice'
  | 'treble'
  | 'piano'
  | 'wide'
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

/** Named defaults — order is Settings / Spec UI order. */
export const PITCH_RANGE_PRESETS: readonly PitchRangePreset[] = [
  {
    id: 'bass',
    label: 'Bass',
    minHz: 55,
    maxHz: 450,
    hint: 'Low voices / bass instruments',
  },
  {
    id: 'voice',
    label: 'Voice',
    minHz: 70,
    maxHz: 700,
    hint: 'Singer fundamentals (default)',
  },
  {
    id: 'treble',
    label: 'Treble',
    minHz: 180,
    maxHz: 1600,
    hint: 'Higher voices / lead–tenor focus',
  },
  {
    id: 'piano',
    label: 'Piano',
    minHz: 27.5,
    maxHz: 4186,
    hint: 'Approx. 88-key piano',
  },
  {
    id: 'wide',
    label: 'Wide',
    minHz: 40,
    maxHz: 5000,
    hint: 'Broad analysis without ultrasonic',
  },
  {
    id: 'hearing',
    label: 'Full hearing',
    minHz: 20,
    maxHz: 20_000,
    hint: 'Human hearing ~20 Hz–20 kHz',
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

export function normalizePitchBand(
  minHz: number,
  maxHz: number,
): { minHz: number; maxHz: number } {
  let min = clampPitchHz(minHz, 70)
  let max = clampPitchHz(maxHz, 700)
  if (max <= min + 5) {
    min = 70
    max = 700
  }
  return { minHz: min, maxHz: max }
}

export function pitchRangePreset(id: string): PitchRangePreset | null {
  return PITCH_RANGE_PRESETS.find((p) => p.id === id) ?? null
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
  // Legacy "quartet" id → voice (same singer band).
  if (raw === 'quartet') return false
  return typeof raw === 'string' && PITCH_RANGE_PRESETS.some((p) => p.id === raw)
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
  const band = normalizePitchBand(minHz ?? 70, maxHz ?? 700)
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
