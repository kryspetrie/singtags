/**
 * Temporal smoothing + morphing average envelope for FFT display bins.
 *
 * Live bars use a fast EMA. The optional “peak” overlay is a slower morphing
 * average of the spectrum — it rises and falls with the averaging window
 * instead of hard peak-hold spikes.
 */

export type FftDisplaySmoothState = {
  smoothed: Float32Array | null
  peakHold: Float32Array | null
  lastTickMs: number
}

export function createFftDisplaySmoothState(): FftDisplaySmoothState {
  return { smoothed: null, peakHold: null, lastTickMs: 0 }
}

export function resetFftDisplaySmooth(state: FftDisplaySmoothState): void {
  state.smoothed = null
  state.peakHold = null
  state.lastTickMs = 0
}

export type ApplyFftDisplaySmoothOpts = {
  /**
   * EMA coefficient for live bars (0…1). Ignored when {@link smoothMs} is set
   * (time-constant wins). Default 0.22.
   */
  alpha?: number
  /**
   * Time-constant for live-bar EMA (ms). When set, overrides {@link alpha}
   * using `1 - exp(-dt / smoothMs)`.
   */
  smoothMs?: number
  /**
   * Time-constant for the morphing average envelope (ms).
   * Defaults to `smoothMs * 1.5` or 1500.
   */
  envelopeMs?: number
  /** @deprecated Prefer envelopeMs — kept for tests that pass a per-frame decay. */
  peakDecay?: number
  smoothing?: boolean
  /** Draw morphing average envelope overlay. */
  peakHold?: boolean
  /** Clock for time-based EMA. Default performance.now(). */
  nowMs?: number
}

function alphaFromMs(dt: number, ms: number): number {
  return 1 - Math.exp(-Math.max(1, dt) / Math.max(1, ms))
}

/**
 * Returns display bins (and optional morphing-average overlay) for painting.
 * Mutates `state` for continuity across frames.
 */
export function applyFftDisplaySmooth(
  state: FftDisplaySmoothState,
  incoming: Float32Array,
  opts: ApplyFftDisplaySmoothOpts = {},
): { bins: Float32Array; peaks: Float32Array | null } {
  const doSmooth = opts.smoothing !== false
  const doPeak = opts.peakHold === true
  const n = incoming.length
  const now = opts.nowMs ?? (typeof performance !== 'undefined' ? performance.now() : Date.now())
  const dt = state.lastTickMs > 0 ? Math.max(1, now - state.lastTickMs) : 32
  state.lastTickMs = now

  const liveMs = opts.smoothMs
  const alpha =
    liveMs != null && liveMs > 0
      ? alphaFromMs(dt, liveMs)
      : (opts.alpha ?? 0.22)

  if (!doSmooth) {
    state.smoothed = null
    if (!doPeak) {
      state.peakHold = null
      return { bins: incoming, peaks: null }
    }
  }

  if (!state.smoothed || state.smoothed.length !== n) {
    state.smoothed = new Float32Array(incoming)
  } else if (doSmooth) {
    for (let i = 0; i < n; i++) {
      state.smoothed[i] = state.smoothed[i]! + alpha * (incoming[i]! - state.smoothed[i]!)
    }
  } else {
    state.smoothed.set(incoming)
  }

  let peaks: Float32Array | null = null
  if (doPeak) {
    if (!state.peakHold || state.peakHold.length !== n) {
      state.peakHold = new Float32Array(state.smoothed)
    } else if (opts.peakDecay != null && liveMs == null) {
      // Legacy per-frame max-hold (unit tests / callers that pass peakDecay).
      const decay = opts.peakDecay
      for (let i = 0; i < n; i++) {
        const v = state.smoothed[i]!
        state.peakHold[i] = Math.max(v, state.peakHold[i]! * decay)
      }
    } else {
      const envMs = opts.envelopeMs ?? (liveMs != null ? liveMs * 1.5 : 1500)
      const envAlpha = alphaFromMs(dt, envMs)
      for (let i = 0; i < n; i++) {
        const target = state.smoothed[i]!
        const prev = state.peakHold[i]!
        // Morph toward the live envelope — rise a bit faster than fall so
        // real peaks still “catch”, but no hard max-hold spikes.
        const rise = Math.min(1, envAlpha * 1.8)
        const fall = envAlpha
        state.peakHold[i] =
          target >= prev ? prev + rise * (target - prev) : prev + fall * (target - prev)
      }
    }
    peaks = state.peakHold
  } else {
    state.peakHold = null
  }

  return { bins: state.smoothed, peaks }
}
