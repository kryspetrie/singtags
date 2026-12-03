/**
 * Vertical/horizontal guide lines for scale notes on FFT / spectrogram.
 */
import type { DigitalTunerScaleMode } from '../../lib/preferences/digitalTuner'
import { noteDisplayPartsFromMidi, preferFlatsForKeyPc } from './noteDisplayParts'

const MAJOR_DEGREES = [0, 2, 4, 5, 7, 9, 11] as const
const MINOR_DEGREES = [0, 2, 3, 5, 7, 8, 10] as const
const CHROMATIC_DEGREES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] as const

export type ScaleGuideLine = {
  hz: number
  midi: number
  pc: number
  /** Full label (e.g. A4) — null for unlabeled ticks (octaves in-between). */
  label: string | null
  /** Letter + accidental only (e.g. A / A♯) for dense axes. */
  shortLabel: string | null
  tonic: boolean
}

/** Pitch classes in the active scale (absolute 0…11). Empty when guides are off / Hz. */
export function scalePitchClasses(
  keyPc: number,
  mode: DigitalTunerScaleMode,
): number[] {
  if (mode === 'off' || mode === 'hz') return []
  const tonic = ((Math.round(keyPc) % 12) + 12) % 12
  // Octaves: root + chromatic ticks between each octave of that root.
  if (mode === 'octaves') return [...CHROMATIC_DEGREES]
  const degrees =
    mode === 'major' ? MAJOR_DEGREES : mode === 'minor' ? MINOR_DEGREES : CHROMATIC_DEGREES
  return degrees.map((d) => (tonic + d) % 12)
}

/** Absolute-frequency axis marks for Guides = Hz (FFT / Spec). */
export function hzGuideMarks(opts: {
  fMinHz: number
  fMaxHz: number
  dense?: boolean
  /** Spec uses log/linear; FFT treats as log-ish spacing. */
  scale?: 'log' | 'linear'
}): number[] {
  const dense = opts.dense === true
  const marks =
    opts.scale === 'linear'
      ? dense
        ? [100, 200, 300, 400, 500, 600, 800, 1000, 1200, 1500, 2000]
        : [100, 200, 400, 800, 1200]
      : dense
        ? [100, 200, 300, 400, 600, 800, 1000, 1500, 2000]
        : [100, 200, 400, 800, 1600]
  const fMin = opts.fMinHz
  const fMax = opts.fMaxHz
  return marks.filter((hz) => hz >= fMin && hz <= fMax)
}

/** MIDI notes in band that fall on scale degrees. */
export function scaleGuideLinesInBand(opts: {
  fMinHz: number
  fMaxHz: number
  a4Hz: number
  keyPc: number
  scaleMode: DigitalTunerScaleMode
}): ScaleGuideLine[] {
  const a4 = opts.a4Hz > 0 ? opts.a4Hz : 440
  const fMin = Math.max(20, opts.fMinHz)
  const fMax = Math.max(fMin + 1, opts.fMaxHz)
  const pcs = new Set(scalePitchClasses(opts.keyPc, opts.scaleMode))
  const tonic = ((Math.round(opts.keyPc) % 12) + 12) % 12
  const preferFlats = preferFlatsForKeyPc(opts.keyPc)
  const midiLo = Math.max(0, Math.ceil(69 + 12 * Math.log2(fMin / a4) - 1e-9))
  const midiHi = Math.min(127, Math.floor(69 + 12 * Math.log2(fMax / a4) + 1e-9))
  const out: ScaleGuideLine[] = []
  const octavesOnlyLabels = opts.scaleMode === 'octaves'
  for (let midi = midiLo; midi <= midiHi; midi++) {
    const pc = ((midi % 12) + 12) % 12
    if (!pcs.has(pc)) continue
    const hz = a4 * 2 ** ((midi - 69) / 12)
    if (hz < fMin || hz > fMax) continue
    const isTonic = pc === tonic
    const parts = noteDisplayPartsFromMidi(midi, preferFlats)
    // Octaves mode: label only the root’s octave lines; ticks stay unlabeled.
    const labeled = parts && (!octavesOnlyLabels || isTonic)
    const label = labeled
      ? `${parts!.letter}${parts!.accidentalGlyph}${parts!.octave}`
      : null
    const shortLabel = labeled
      ? `${parts!.letter}${parts!.accidentalGlyph}`
      : null
    out.push({
      hz,
      midi,
      pc,
      label,
      shortLabel,
      tonic: isTonic,
    })
  }
  return out
}

/**
 * Pack guide axis labels along a 1-D axis, preferring tonics, then filling gaps.
 * Uses full labels when they fit; falls back to short (no octave) labels.
 * `posForHz` / `length` work for horizontal (FFT x) or vertical (Spec y) axes.
 */
export function layoutGuideAxisLabels(
  guides: readonly ScaleGuideLine[],
  opts: {
    /** Map Hz → position along the axis (pixels). */
    xForHz: (hz: number) => number
    /** Axis length in pixels. */
    width: number
    minGapPx?: number
    /**
     * Footprint of a label along the axis.
     * Default ≈ glyph width (horizontal axes). Vertical Spec axes should
     * pass ~font height so packing is by row spacing, not string length.
     */
    measureAlongAxis?: (text: string) => number
  },
): Array<{ x: number; text: string; tonic: boolean }> {
  const minGap = Math.max(10, opts.minGapPx ?? 16)
  const width = Math.max(1, opts.width)
  const measure =
    opts.measureAlongAxis ??
    ((text: string) => Math.max(minGap, text.length * (minGap * 0.4)))
  const candidates = guides
    .filter((g) => g.label || g.shortLabel)
    .map((g) => ({
      g,
      x: Math.max(0, Math.min(width, opts.xForHz(g.hz))),
    }))
    .sort((a, b) => a.x - b.x)

  const placed: Array<{ x: number; text: string; tonic: boolean; left: number; right: number }> =
    []

  const fits = (x: number, text: string) => {
    const w = measure(text)
    const left = x - w / 2
    const right = x + w / 2
    for (const p of placed) {
      if (right > p.left && left < p.right) return null
    }
    if (left < -6 || right > width + 6) return null
    return { left, right }
  }

  const tryPlace = (item: (typeof candidates)[number], preferShort: boolean) => {
    const full = item.g.label
    const short = item.g.shortLabel
    const texts = preferShort
      ? [short, full].filter(Boolean)
      : [full, short].filter(Boolean)
    for (const text of texts as string[]) {
      const box = fits(item.x, text)
      if (!box) continue
      placed.push({
        x: item.x,
        text,
        tonic: item.g.tonic,
        left: box.left,
        right: box.right,
      })
      return true
    }
    return false
  }

  // Pass 1: tonics with full names.
  for (const item of candidates) {
    if (item.g.tonic) tryPlace(item, false)
  }
  // Pass 2: fill remaining with short labels when needed.
  for (const item of candidates) {
    if (item.g.tonic) continue
    tryPlace(item, true)
  }

  return placed.map(({ x, text, tonic }) => ({ x, text, tonic }))
}

/**
 * Place text labels so neighbors don't stack.
 * Keeps higher-salience items; nudges x when needed; drops if still colliding.
 */
export function layoutNonOverlappingLabels<T extends { x: number; text: string; salience: number }>(
  items: readonly T[],
  opts: { minGapPx: number; width: number },
): Array<T & { drawX: number }> {
  const minGap = Math.max(8, opts.minGapPx)
  const width = Math.max(1, opts.width)
  // One label per identical text — strongest wins (kills hysteresis doubles).
  const byText = new Map<string, T>()
  for (const it of [...items].sort((a, b) => b.salience - a.salience)) {
    const key = it.text.trim() || `hz:${Math.round(it.x)}`
    if (!byText.has(key)) byText.set(key, it)
  }
  const sorted = [...byText.values()].sort((a, b) => a.x - b.x)
  const placed: Array<T & { drawX: number }> = []
  for (const it of sorted) {
    let drawX = Math.max(minGap / 2, Math.min(width - minGap / 2, it.x))
    const prev = placed[placed.length - 1]
    if (prev && drawX - prev.drawX < minGap) {
      drawX = prev.drawX + minGap
      if (drawX > width - minGap / 2) continue
    }
    placed.push({ ...it, drawX })
  }
  return placed
}
