/**
 * Fixed-slot FFT peak chips — stable positions, time-gated appear, hold, EMA.
 *
 * Up to 6 slots. A heard pitch keeps its slot; empty slots fill first;
 * a louder unmatched peak replaces the quietest occupied slot.
 * Peaks only become visible after {@link SmoothFftPeaksOpts.appearMs} of
 * continuous presence (same idea as Tune’s averaging window).
 */

import type { FftPeak } from './fftPeaks'

export type FftPeakSlot = {
  /** Stable identity for Vue keys / selection (survives Hz drift). */
  id: number
  /** Fixed chip index 0…maxPeaks-1. */
  slot: number
  hz: number
  salience: number
  note: string | null
  errorCents: number | null
  /** Sticky MIDI for note naming (hysteresis vs Hz wobble). */
  stickyMidi: number | null
  /** First time this slot was created / rematched after empty. */
  firstSeenMs: number
  /** Last time this slot matched an incoming peak. */
  lastSeenMs: number
  /** Accumulated presence while continuously matched (ms). */
  seenMs: number
  hits: number
  visible: boolean
}

export type FftPeakSmoothState = {
  slots: (FftPeakSlot | null)[]
  nextId: number
  lastTickMs: number
}

export type SmoothFftPeaksOpts = {
  /** Match window in cents. Default 45. */
  matchCents?: number
  /**
   * Continuous presence required before a slot appears (ms).
   * Default 1000 — matches Tune averaging window default.
   * Set 0 with appearHits≤1 for instant (tests / force-smooth).
   */
  appearMs?: number
  /** Hits before a new slot appears when appearMs is 0. Default 2. */
  appearHits?: number
  /** Keep an unmatched slot this long (ms). Default max(appearMs×3, 2000). */
  holdMs?: number
  /** EMA time-constant for Hz / salience / cents (ms). Default appearMs or 1000. */
  smoothMs?: number
  /** Fixed slot count. Default 6. */
  maxPeaks?: number
  /** Clock for hold / EMA. Default performance.now(). */
  nowMs?: number
  /** Reject new slots below this salience. Default 0. */
  salienceFloor?: number
  fMinHz?: number
  fMaxHz?: number
  /** Concert A for sticky MIDI / note names. Default 440. */
  a4Hz?: number
  /** Extra cents past ±50¢ before sticky MIDI flips. Default 45. */
  midiHysteresisCents?: number
}

const DEFAULT_SLOTS = 6
const DEFAULT_APPEAR_MS = 1000
const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const

export function createFftPeakSmoothState(maxPeaks = DEFAULT_SLOTS): FftPeakSmoothState {
  return {
    slots: Array.from({ length: maxPeaks }, () => null),
    nextId: 1,
    lastTickMs: 0,
  }
}

export function resetFftPeakSmooth(state: FftPeakSmoothState): void {
  for (let i = 0; i < state.slots.length; i++) state.slots[i] = null
  state.lastTickMs = 0
}

function inBand(hz: number, fMin?: number, fMax?: number): boolean {
  if (fMin != null && hz < fMin) return false
  if (fMax != null && hz > fMax) return false
  return true
}

function ema(prev: number, next: number, alpha: number): number {
  return prev + alpha * (next - prev)
}

function midiFromHz(hz: number, a4Hz: number): number {
  return 69 + 12 * Math.log2(hz / a4Hz)
}

function noteNameFromMidi(midi: number): string {
  const m = Math.round(midi)
  const pc = ((m % 12) + 12) % 12
  const oct = Math.floor(m / 12) - 1
  return `${NOTE_NAMES[pc]!}${oct}`
}

function updateStickyMidi(
  sticky: number | null,
  midiFloat: number,
  hysteresisCents: number,
): number {
  const rounded = Math.round(midiFloat)
  if (sticky == null || !Number.isFinite(sticky)) return rounded
  const hyst = Math.max(0, hysteresisCents) / 100
  const delta = midiFloat - sticky
  if (delta > 0.5 + hyst) return Math.floor(midiFloat + 0.5)
  if (delta < -0.5 - hyst) return Math.floor(midiFloat + 0.5)
  return sticky
}

/**
 * Merge raw detector peaks into fixed labeled slots.
 * Returns visible peaks in slot order (not Hz order).
 */
export function smoothFftPeaks(
  state: FftPeakSmoothState,
  incoming: readonly FftPeak[],
  opts: SmoothFftPeaksOpts = {},
): FftPeak[] {
  const matchCents = opts.matchCents ?? 45
  const appearMs = opts.appearMs ?? DEFAULT_APPEAR_MS
  const appearHits = opts.appearHits ?? 2
  const smoothMs = Math.max(1, opts.smoothMs ?? appearMs ?? DEFAULT_APPEAR_MS)
  const holdMs = opts.holdMs ?? Math.max(2000, appearMs * 3)
  const maxPeaks = opts.maxPeaks ?? DEFAULT_SLOTS
  const floor = opts.salienceFloor ?? 0
  const a4Hz = opts.a4Hz ?? 440
  const hystCents = opts.midiHysteresisCents ?? 45
  const now = opts.nowMs ?? (typeof performance !== 'undefined' ? performance.now() : Date.now())

  if (state.slots.length !== maxPeaks) {
    const next: (FftPeakSlot | null)[] = Array.from({ length: maxPeaks }, () => null)
    for (let i = 0; i < Math.min(state.slots.length, maxPeaks); i++) next[i] = state.slots[i]!
    state.slots = next
  }

  const dt = state.lastTickMs > 0 ? Math.max(1, now - state.lastTickMs) : Math.min(smoothMs, 50)
  state.lastTickMs = now
  const alpha = 1 - Math.exp(-dt / smoothMs)

  // Expire stale holds — free the slot, keep index for survivors.
  for (let i = 0; i < state.slots.length; i++) {
    const s = state.slots[i]
    if (s && now - s.lastSeenMs > holdMs) state.slots[i] = null
  }

  const assigned = new Set<number>()
  const sorted = [...incoming]
    .filter((p) => inBand(p.hz, opts.fMinHz, opts.fMaxHz))
    .sort((a, b) => b.salience - a.salience)

  for (const peak of sorted) {
    let bestIdx = -1
    let bestDist = matchCents
    for (let i = 0; i < state.slots.length; i++) {
      if (assigned.has(i)) continue
      const s = state.slots[i]
      if (!s) continue
      const dist = Math.abs(1200 * Math.log2(peak.hz / s.hz))
      if (dist < bestDist) {
        bestDist = dist
        bestIdx = i
      }
    }

    if (bestIdx >= 0) {
      const s = state.slots[bestIdx]!
      assigned.add(bestIdx)
      s.hz = ema(s.hz, peak.hz, alpha)
      s.salience = ema(s.salience, peak.salience, alpha)
      if (peak.errorCents != null) {
        s.errorCents =
          s.errorCents == null ? peak.errorCents : ema(s.errorCents, peak.errorCents, alpha)
      }
      const midiFloat = midiFromHz(s.hz, a4Hz)
      s.stickyMidi = updateStickyMidi(s.stickyMidi, midiFloat, hystCents)
      s.note = noteNameFromMidi(s.stickyMidi)
      s.lastSeenMs = now
      s.seenMs += dt
      s.hits += 1
      if (!s.visible) {
        const timeOk = appearMs <= 0 || s.seenMs >= appearMs
        const hitsOk = appearMs > 0 || s.hits >= appearHits
        if (timeOk && hitsOk) s.visible = true
      }
      continue
    }

    // New pitch — fill an empty slot, else evict the quietest if we're louder.
    if (peak.salience < floor) continue

    let emptyIdx = -1
    for (let i = 0; i < state.slots.length; i++) {
      if (state.slots[i] == null) {
        emptyIdx = i
        break
      }
    }

    let targetIdx = emptyIdx
    if (targetIdx < 0) {
      let weakIdx = -1
      let weakSal = Infinity
      for (let i = 0; i < state.slots.length; i++) {
        const s = state.slots[i]
        if (!s || assigned.has(i)) continue
        if (s.salience < weakSal) {
          weakSal = s.salience
          weakIdx = i
        }
      }
      if (weakIdx >= 0 && peak.salience > weakSal) targetIdx = weakIdx
    }

    if (targetIdx < 0) continue

    const midiFloat = midiFromHz(peak.hz, a4Hz)
    const sticky = Math.round(midiFloat)
    const instant = appearMs <= 0 && appearHits <= 1
    const id = state.nextId++
    state.slots[targetIdx] = {
      id,
      slot: targetIdx,
      hz: peak.hz,
      salience: peak.salience,
      note: noteNameFromMidi(sticky),
      errorCents: peak.errorCents ?? (midiFloat - sticky) * 100,
      stickyMidi: sticky,
      firstSeenMs: now,
      lastSeenMs: now,
      seenMs: 0,
      hits: 1,
      visible: instant,
    }
    assigned.add(targetIdx)
  }

  // Unmatched occupied slots — decay presence clock so a brief dropout
  // doesn't keep counting toward appear, but holdMs still keeps the chip.
  for (let i = 0; i < state.slots.length; i++) {
    if (assigned.has(i)) continue
    const s = state.slots[i]
    if (!s || s.visible) continue
    // Not yet visible and missed this frame — reset presence so flicker can't sneak in.
    s.seenMs = 0
    s.hits = 0
  }

  const out: FftPeak[] = []
  for (const s of state.slots) {
    if (!s || !s.visible) continue
    out.push({
      hz: s.hz,
      salience: s.salience,
      note: s.note,
      errorCents: s.errorCents,
      id: s.id,
      slot: s.slot,
    })
  }
  return out
}
