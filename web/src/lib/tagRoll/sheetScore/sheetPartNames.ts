/**
 * Part-name label sizing / stacking for LEFT StaveText on the first system.
 */
import { estimateLyricBackdropWidthPx } from './sheetLyricLanes'

/** Vertical step between stacked names on one staff (px). */
export function partNameLineStepPx(fontPx: number, gapEm = 1.25): number {
  const fs = Math.max(8, fontPx)
  const gap = Math.max(0.8, Math.min(2.5, gapEm))
  return Math.max(Math.round(fs * 1.05), Math.round(fs * gap))
}

/** Approximate glyph advance for a part label (for left gutter sizing). */
export function estimatePartNameWidthPx(text: string, fontPx: number): number {
  return estimateLyricBackdropWidthPx(text.trim() || 'M', fontPx)
}

/**
 * Extra left pad so LEFT StaveText (staveX − width − 24 + shiftX) stays on-canvas.
 * Scales with the longest label and font size.
 */
export function estimatePartNameGutterPx(
  staffLabels: readonly (readonly string[])[],
  fontPx: number,
  gutterScale = 1,
): number {
  const fs = Math.max(8, fontPx)
  let maxW = estimatePartNameWidthPx('Bass', fs)
  for (const labels of staffLabels) {
    for (const raw of labels) {
      const t = raw.trim()
      if (!t) continue
      maxW = Math.max(maxW, estimatePartNameWidthPx(t, fs))
    }
  }
  // VexFlow LEFT: x = stave.getX() - measuredWidth - 24; we add shiftX ≈ 4.
  const base = Math.ceil(maxW + 24 + 4 + 10)
  const scale = Math.max(0.5, Math.min(2.5, gutterScale))
  return Math.round(Math.max(36, base * scale))
}

/** Centered stack of shiftY values for N labels. */
export function partNameStackShiftYs(
  count: number,
  lineStep: number,
  offsetY = 0,
): number[] {
  if (count <= 0) return []
  if (count === 1) return [offsetY]
  const startY = -((count - 1) * lineStep) / 2 + offsetY
  return Array.from({ length: count }, (_, i) => startY + i * lineStep)
}
