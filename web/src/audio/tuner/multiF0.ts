/**
 * Classical spectral multi-F0 — prefers fundamentals over strong harmonics.
 * Ranks local peaks by area-under-curve × windowed-derivative (peak lobe mass),
 * not tip height alone (which favors the loudest upper harmonic).
 */

import { createFftScratch, fftRealMagnitudes, nextPow2, type FftScratch } from './fftReal'

export type MultiF0Peak = {
  hz: number
  salience: number
}

export type MultiF0Result = {
  peaks: MultiF0Peak[]
  /** Distinct pitch classes 0…11 within ±50¢ of a 12-TET bin at a4Hz. */
  pitchClasses: number[]
  /** Raw DFT magnitudes for bins kMin…kMax (same indexing as computeMagnitudeSpectrum). */
  spectrum?: MagnitudeSpectrum
}

export type MagnitudeSpectrum = {
  mag: Float64Array
  kMin: number
  kMax: number
  n: number
  sampleRate: number
}

export type MultiF0Opts = {
  a4Hz?: number
  fMinHz?: number
  fMaxHz?: number
  maxPeaks?: number
  /** Minimum relative magnitude vs strongest peak (0…1). */
  salienceFloor?: number
  /** Include spectrum on the result (FFT graph). Default false. */
  includeSpectrum?: boolean
}

const fftScratchByN = new Map<number, FftScratch>()

/** Half-lobe width in Hz for AUC / windowed-derivative windows. */
const PEAK_HALF_HZ = 48

function scratchFor(frameLen: number): FftScratch {
  const n = nextPow2(frameLen)
  let s = fftScratchByN.get(n)
  if (!s) {
    // Rectangular window — sharper peaks for multi-F0 / sine stacks than Hann.
    s = createFftScratch(n, 'rect')
    fftScratchByN.set(n, s)
  }
  return s
}

/** Radix-2 FFT magnitude spectrum over [fMin, fMax] (Hann windowed). */
export function computeMagnitudeSpectrum(
  frame: Float32Array,
  sampleRate: number,
  fMinHz: number,
  fMaxHz: number,
): MagnitudeSpectrum | null {
  if (!(sampleRate > 0) || frame.length < 64) return null
  const scratch = scratchFor(frame.length)
  const n = scratch.n
  const full = fftRealMagnitudes(frame, scratch)
  const kMin = Math.max(1, Math.floor((fMinHz * n) / sampleRate))
  const kMax = Math.min(Math.floor(n / 2) - 1, Math.ceil((fMaxHz * n) / sampleRate))
  if (kMax <= kMin) return null
  // Copy the used band so callers can mutate (harmonic suppression) safely.
  const mag = new Float64Array(kMax + 1)
  for (let k = kMin; k <= kMax; k++) mag[k] = full[k] ?? 0
  return { mag, kMin, kMax, n, sampleRate }
}

/**
 * Find up to `maxPeaks` spectral fundamentals via DFT + lobe-mass scoring.
 */
export function multiF0(
  frame: Float32Array,
  sampleRate: number,
  opts: MultiF0Opts = {},
): MultiF0Result {
  const a4 = opts.a4Hz ?? 440
  const fMin = opts.fMinHz ?? 70
  const fMax = opts.fMaxHz ?? 900
  const maxPeaks = opts.maxPeaks ?? 4
  const floor = opts.salienceFloor ?? 0.2

  const spec = computeMagnitudeSpectrum(frame, sampleRate, fMin, fMax)
  if (!spec) return { peaks: [], pitchClasses: [] }
  const { mag, kMin, kMax, n } = spec
  const halfWin = halfWindowBins(n, sampleRate)

  type Cand = { k: number; raw: number; score: number }
  const cands: Cand[] = []
  for (let k = kMin + 1; k < kMax; k++) {
    const v = mag[k]!
    if (!(v > mag[k - 1]!) || !(v >= mag[k + 1]!) || !(v > 1e-6)) continue
    // Skip obvious harmonics when a competitive subharmonic lobe exists.
    if (isLikelyHarmonicOfStrongerFundamental(mag, k, kMin, kMax, halfWin)) continue
    const score = fundamentalScore(mag, k, kMin, kMax, halfWin)
    cands.push({ k, raw: v, score })
  }
  // Among near-ties, prefer lower Hz so a weak F0 beats a slightly louder H2 tip.
  demoteIntegerHarmonics(cands)
  cands.sort((a, b) => b.score - a.score || a.k - b.k)
  if (!cands.length) {
    return emptyResult(opts.includeSpectrum ? spec : undefined)
  }

  const topScore = cands[0]!.score
  const peaks: MultiF0Peak[] = []
  const acceptedHz: number[] = []
  const work = mag.slice()

  for (const c of cands) {
    if (c.score < topScore * floor && peaks.length > 0) break
    // Re-check residual tip after harmonic suppression.
    const residual = work[c.k] ?? 0
    if (residual < 1e-6) continue
    if (usedNearBin(c.k, peaks, n, sampleRate)) continue
    if (isHarmonicOfAccepted(c.k, acceptedHz, n, sampleRate)) continue

    let k = c.k
    const s0 = work[k - 1] ?? mag[k - 1]!
    const s1 = work[k] ?? mag[k]!
    const s2 = work[k + 1] ?? mag[k + 1]!
    const denom = 2 * (s0 - 2 * s1 + s2)
    if (Math.abs(denom) > 1e-12) k = k + (s0 - s2) / denom
    const hz = (k * sampleRate) / n
    if (hz < fMin || hz > fMax) continue

    peaks.push({ hz, salience: c.score / topScore })
    acceptedHz.push(hz)
    suppressHarmonics(work, hz, n, sampleRate, kMin, kMax)
    if (peaks.length >= maxPeaks) break
  }

  peaks.sort((a, b) => a.hz - b.hz)

  const pitchClasses = [
    ...new Set(
      peaks.map((p) => {
        const midi = 69 + 12 * Math.log2(p.hz / a4)
        return ((Math.round(midi) % 12) + 12) % 12
      }),
    ),
  ].sort((a, b) => a - b)

  return {
    peaks,
    pitchClasses,
    ...(opts.includeSpectrum ? { spectrum: spec } : {}),
  }
}

export { synthStackFrame } from './synthAudioFrame'

function emptyResult(spectrum?: MagnitudeSpectrum): MultiF0Result {
  return spectrum ? { peaks: [], pitchClasses: [], spectrum } : { peaks: [], pitchClasses: [] }
}

function halfWindowBins(n: number, sampleRate: number, halfHz = PEAK_HALF_HZ): number {
  return Math.max(2, Math.round((halfHz * n) / sampleRate))
}

/**
 * Peak lobe strength = triangular AUC × windowed rise/fall derivative energy.
 * Tip-loud narrow harmonics lose to broader / more energetic fundamentals.
 */
export function peakAucWindowedDeriv(
  mag: Float64Array,
  k: number,
  kMin: number,
  kMax: number,
  halfWin: number,
): number {
  let auc = 0
  for (let d = -halfWin; d <= halfWin; d++) {
    const kk = k + d
    if (kk < kMin || kk > kMax) continue
    const w = 1 - Math.abs(d) / (halfWin + 1)
    auc += mag[kk]! * w
  }

  let deriv = 0
  for (let d = -halfWin; d < 0; d++) {
    const a = mag[k + d] ?? 0
    const b = mag[k + d + 1] ?? 0
    deriv += Math.max(0, b - a)
  }
  for (let d = 0; d < halfWin; d++) {
    const a = mag[k + d] ?? 0
    const b = mag[k + d + 1] ?? 0
    deriv += Math.max(0, a - b)
  }

  return auc * (1e-12 + deriv)
}

/** Shape score + light harmonic-support bonus (support must not drown lobe mass). */
function fundamentalScore(
  mag: Float64Array,
  k: number,
  kMin: number,
  kMax: number,
  halfWin: number,
): number {
  const shape = peakAucWindowedDeriv(mag, k, kMin, kMax, halfWin)
  const m1 = Math.max(1e-12, mag[k]!)
  const m2 = binNear(mag, k * 2, kMin, kMax)
  const m3 = binNear(mag, k * 3, kMin, kMax)
  const m4 = binNear(mag, k * 4, kMin, kMax)
  const support = Math.min(1.35, 1 + (0.12 * m2 + 0.08 * m3 + 0.05 * m4) / m1)
  return shape * support
}

/**
 * If k looks like 2×/3×/4× of a competitive lower lobe, treat it as a harmonic.
 * Uses AUC×deriv (not tip height) so a quieter F0 still claims a loud H2.
 * Ratio must actually match — a nearby unrelated lower peak does not count.
 */
function isLikelyHarmonicOfStrongerFundamental(
  mag: Float64Array,
  k: number,
  kMin: number,
  kMax: number,
  halfWin: number,
): boolean {
  const self = peakAucWindowedDeriv(mag, k, kMin, kMax, halfWin)
  for (const div of [2, 3, 4]) {
    const kFund = localPeakNear(mag, Math.round(k / div), kMin, kMax, 2)
    if (kFund == null || kFund >= k) continue
    if (!isNearIntegerRatio(k / kFund, div, 45)) continue
    const fund = peakAucWindowedDeriv(mag, kFund, kMin, kMax, halfWin)
    // Quiet F0 lobes still claim loud H2 tips (~3% shape ratio in stress tests).
    if (fund > self * 0.025) return true
  }
  return false
}

/** Crush scores of candidates that are integer multiples of a lower candidate. */
function demoteIntegerHarmonics(cands: CandLike[]): void {
  for (const c of cands) {
    for (const o of cands) {
      if (o.k >= c.k) continue
      const ratio = c.k / o.k
      const nearest = Math.round(ratio)
      if (nearest < 2 || nearest > 4) continue
      if (!isNearIntegerRatio(ratio, nearest, 45)) continue
      // Any real lower lobe demotes this harmonic hard.
      if (o.score > c.score * 0.025) c.score *= 0.04
    }
  }
}

function isNearIntegerRatio(ratio: number, integer: number, centsTol: number): boolean {
  if (!(ratio > 0) || !(integer > 0)) return false
  return Math.abs(1200 * Math.log2(ratio / integer)) <= centsTol
}

type CandLike = { k: number; score: number }

function localPeakNear(
  mag: Float64Array,
  kTarget: number,
  kMin: number,
  kMax: number,
  radius: number,
): number | null {
  let bestK = -1
  let best = 0
  const lo = Math.max(kMin + 1, kTarget - radius)
  const hi = Math.min(kMax - 1, kTarget + radius)
  for (let k = lo; k <= hi; k++) {
    const v = mag[k]!
    if (v > mag[k - 1]! && v >= mag[k + 1]! && v > best) {
      best = v
      bestK = k
    }
  }
  return bestK >= 0 ? bestK : null
}

function binNear(mag: Float64Array, kFloat: number, kMin: number, kMax: number): number {
  const k = Math.round(kFloat)
  if (k < kMin || k > kMax) return 0
  let best = mag[k] ?? 0
  if (k - 1 >= kMin) best = Math.max(best, mag[k - 1]!)
  if (k + 1 <= kMax) best = Math.max(best, mag[k + 1]!)
  return best
}

function usedNearBin(
  k: number,
  peaks: MultiF0Peak[],
  n: number,
  sampleRate: number,
): boolean {
  const hz = (k * sampleRate) / n
  return peaks.some((p) => Math.abs(1200 * Math.log2(hz / p.hz)) < 40)
}

function isHarmonicOfAccepted(
  k: number,
  acceptedHz: readonly number[],
  n: number,
  sampleRate: number,
): boolean {
  const hz = (k * sampleRate) / n
  for (const f0 of acceptedHz) {
    for (const h of [2, 3, 4, 5]) {
      const target = f0 * h
      if (Math.abs(1200 * Math.log2(hz / target)) < 45) return true
    }
  }
  return false
}

/** Attenuate harmonic bins of an accepted F0 so the next pick prefers another voice. */
function suppressHarmonics(
  work: Float64Array,
  f0: number,
  n: number,
  sampleRate: number,
  kMin: number,
  kMax: number,
): void {
  for (const h of [1, 2, 3, 4, 5, 6]) {
    const k = Math.round((f0 * h * n) / sampleRate)
    for (let d = -2; d <= 2; d++) {
      const kk = k + d
      if (kk < kMin || kk > kMax) continue
      work[kk] = (work[kk] ?? 0) * (h === 1 ? 0.15 : 0.08)
    }
  }
}
