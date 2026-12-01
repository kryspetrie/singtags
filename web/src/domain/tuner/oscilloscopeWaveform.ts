/**
 * Physics Toolbox–style mic oscilloscope helpers.
 *
 * Evidence (Physics Toolbox Suite APK strings + OscilloscopeViewModel defaults):
 * - Rising zero-crossing trigger holds a steady tone still on screen.
 * - Frequency from counting rising zero-crossings in the window (overtones can read high).
 * - Amplitude shown as a share of full-scale mic level (not pascals).
 * - Defaults: timeWindowMs=20, amplitudeRange=0.5, sampleRate preference 22050.
 *
 * We extend PT’s on/off rising-ZC with scope-style modes + a level cursor:
 * - off: free-run
 * - auto: edge trigger when found, else free-run (display never blanks)
 * - normal: edge trigger only; caller holds the last sweep when not found
 * Edge uses a Schmitt threshold (level ± hysteresis) so noise near the cursor
 * does not chatter — the main reason a bare “a≤0 & b>0” lock feels worse than PT.
 */

export const OSC_DEFAULT_TIME_WINDOW_MS = 20
export const OSC_DEFAULT_AMPLITUDE_RANGE = 0.5
/** Common free-tier style presets (ms). */
export const OSC_TIME_WINDOW_PRESETS_MS = [5, 10, 20, 50, 100, 200] as const
export const OSC_AMPLITUDE_PRESETS = [0.1, 0.25, 0.5, 1] as const

export type OscTriggerMode = 'off' | 'auto' | 'normal'
export type OscTriggerEdge = 'rising' | 'falling'

export const OSC_TRIGGER_MODES: readonly OscTriggerMode[] = ['off', 'auto', 'normal']
export const OSC_TRIGGER_EDGES: readonly OscTriggerEdge[] = ['rising', 'falling']

export type OscilloscopeSweep = {
  /** Display samples after trigger (length ≈ window). Empty when Normal missed. */
  samples: Float32Array
  /** Rising-zero-cross frequency estimate (Hz), or null if unstable. */
  zcHz: number | null
  /** Peak absolute amplitude in the raw analysis buffer (0…1-ish). */
  peakAbs: number
  /** Index in the source buffer where the sweep started. */
  triggerIndex: number
  /** True when an edge trigger was found (false for free-run / Normal miss). */
  triggered: boolean
}

export function isOscTriggerMode(raw: unknown): raw is OscTriggerMode {
  return raw === 'off' || raw === 'auto' || raw === 'normal'
}

export function isOscTriggerEdge(raw: unknown): raw is OscTriggerEdge {
  return raw === 'rising' || raw === 'falling'
}

/** Clamp trigger level to full-scale PCM (−1…1). */
export function clampOscTriggerLevel(n: unknown, fallback = 0): number {
  const v = typeof n === 'number' ? n : Number(n)
  if (!Number.isFinite(v)) return fallback
  return Math.max(-1, Math.min(1, Math.round(v * 1000) / 1000))
}

/** Adaptive hysteresis from recent peak so quiet and loud tones both arm cleanly. */
export function schmittHysteresis(peakAbsValue: number, explicit?: number): number {
  if (explicit != null && Number.isFinite(explicit) && explicit >= 0) {
    return Math.min(0.25, explicit)
  }
  const p = Math.max(0, peakAbsValue)
  return Math.max(0.012, Math.min(0.08, p * 0.1))
}

/**
 * Find the latest Schmitt edge that still leaves `need` samples after it.
 * Returns `found: false` (with free-run index) when no armed crossing exists.
 */
export function findLevelEdgeTrigger(
  buf: ArrayLike<number>,
  need: number,
  opts?: {
    level?: number
    edge?: OscTriggerEdge
    hysteresis?: number
  },
): { index: number; found: boolean } {
  const n = buf.length
  const freeRun = Math.max(0, n - need)
  if (n < need + 2) return { index: freeRun, found: false }

  const level = clampOscTriggerLevel(opts?.level ?? 0)
  const edge: OscTriggerEdge = opts?.edge === 'falling' ? 'falling' : 'rising'
  const peak = peakAbs(buf)
  const h = schmittHysteresis(peak, opts?.hysteresis)
  const lastStart = n - need

  let armed =
    edge === 'rising' ? buf[0]! <= level - h : buf[0]! >= level + h
  let lastFound = -1

  for (let i = 1; i <= lastStart; i++) {
    const a = buf[i - 1]!
    const b = buf[i]!
    if (edge === 'rising') {
      if (b <= level - h) armed = true
      if (armed && a < level && b >= level) {
        lastFound = i
        armed = false
      }
    } else {
      if (b >= level + h) armed = true
      if (armed && a > level && b <= level) {
        lastFound = i
        armed = false
      }
    }
  }

  if (lastFound >= 0) return { index: lastFound, found: true }
  return { index: freeRun, found: false }
}

/** @deprecated Prefer findLevelEdgeTrigger — kept for call-site clarity in older tests. */
export function findRisingZeroCrossTrigger(
  buf: ArrayLike<number>,
  need: number,
  opts?: { hysteresis?: number },
): number {
  return findLevelEdgeTrigger(buf, need, {
    level: 0,
    edge: 'rising',
    hysteresis: opts?.hysteresis,
  }).index
}

/** Count rising zero-crossings and convert to Hz. */
export function zeroCrossFrequencyHz(
  samples: ArrayLike<number>,
  sampleRate: number,
  opts?: { hysteresis?: number },
): number | null {
  if (!(sampleRate > 0) || samples.length < 4) return null
  const h = Math.max(0, opts?.hysteresis ?? 0.002)
  let crosses = 0
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1]!
    const b = samples[i]!
    if (a <= h && b > h) crosses++
  }
  if (crosses < 2) return null
  const durationSec = (samples.length - 1) / sampleRate
  if (!(durationSec > 0)) return null
  const hz = crosses / durationSec
  if (!(hz > 20) || !(hz < sampleRate * 0.45)) return null
  return hz
}

export function peakAbs(samples: ArrayLike<number>): number {
  let p = 0
  for (let i = 0; i < samples.length; i++) p = Math.max(p, Math.abs(samples[i]!))
  return p
}

/**
 * Build one oscilloscope sweep from a PCM ring.
 *
 * - mode `off`: newest `need` samples (free-run).
 * - mode `auto`: edge trigger when found, else free-run.
 * - mode `normal`: edge trigger only; `samples` empty when not found (UI holds).
 */
export function buildOscilloscopeSweep(
  buf: ArrayLike<number>,
  sampleRate: number,
  opts: {
    timeWindowMs: number
    /** @deprecated Use `mode`. false → off, true → auto. */
    trigger?: boolean
    mode?: OscTriggerMode
    edge?: OscTriggerEdge
    level?: number
    hysteresis?: number
  },
): OscilloscopeSweep {
  const sr = sampleRate > 0 ? sampleRate : 48_000
  const ms = Math.max(2, Math.min(500, opts.timeWindowMs))
  const need = Math.max(8, Math.round((ms / 1000) * sr))
  const n = buf.length
  if (n < 8) {
    return {
      samples: new Float32Array(0),
      zcHz: null,
      peakAbs: 0,
      triggerIndex: 0,
      triggered: false,
    }
  }

  const mode: OscTriggerMode =
    opts.mode ?? (opts.trigger === false ? 'off' : 'auto')
  const edge: OscTriggerEdge = opts.edge === 'falling' ? 'falling' : 'rising'
  const level = clampOscTriggerLevel(opts.level ?? 0)

  let triggerIndex = Math.max(0, n - need)
  let triggered = false

  if (mode !== 'off') {
    const hit = findLevelEdgeTrigger(buf, Math.min(need, n), {
      level,
      edge,
      hysteresis: opts.hysteresis,
    })
    if (hit.found) {
      triggerIndex = hit.index
      triggered = true
    } else if (mode === 'normal') {
      // Hold: caller keeps the previous sweep.
      const analyzeLen = Math.min(n, Math.max(need * 2, Math.round(0.05 * sr)))
      const analyzeStart = Math.max(0, n - analyzeLen)
      const slice: number[] = []
      for (let i = analyzeStart; i < n; i++) slice.push(buf[i]!)
      return {
        samples: new Float32Array(0),
        zcHz: zeroCrossFrequencyHz(slice, sr, { hysteresis: opts.hysteresis }),
        peakAbs: peakAbs(buf),
        triggerIndex: hit.index,
        triggered: false,
      }
    }
    // auto miss → free-run at triggerIndex already set
  }

  const len = Math.min(need, n - triggerIndex)
  const samples = new Float32Array(len)
  for (let i = 0; i < len; i++) samples[i] = buf[triggerIndex + i]!

  const analyzeLen = Math.min(n, Math.max(need * 2, Math.round(0.05 * sr)))
  const analyzeStart = Math.max(0, n - analyzeLen)
  const slice: number[] = []
  for (let i = analyzeStart; i < n; i++) slice.push(buf[i]!)
  const zcHz = zeroCrossFrequencyHz(slice, sr, { hysteresis: opts.hysteresis })
  return {
    samples,
    zcHz,
    peakAbs: peakAbs(samples.length ? samples : buf),
    triggerIndex,
    triggered,
  }
}

/** Push hop samples into a fixed-capacity Float32 ring (oldest dropped). */
export function pushOscilloscopeRing(
  ring: Float32Array,
  filled: { n: number },
  hop: ArrayLike<number>,
): void {
  const cap = ring.length
  const hopN = hop.length
  if (hopN <= 0 || cap <= 0) return
  if (hopN >= cap) {
    const srcStart = hopN - cap
    for (let i = 0; i < cap; i++) ring[i] = hop[srcStart + i]!
    filled.n = cap
    return
  }
  const space = cap - filled.n
  if (hopN > space) {
    const drop = hopN - space
    ring.copyWithin(0, drop, filled.n)
    filled.n -= drop
  }
  for (let i = 0; i < hopN; i++) ring[filled.n + i] = hop[i]!
  filled.n += hopN
}
