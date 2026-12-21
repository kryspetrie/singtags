/**
 * Chord mark style helpers and label width estimation.
 */
export type { SheetChordMarkStyle } from './sheetChordMarksTypes'
import type { SheetChordMarkStyle } from './sheetChordMarksTypes'

export const MIN_BOX_W = 22
/** Floor for lead-sheet boxed marks (single-char “I” still needs room). */
export const MIN_BOXED_W = 18

export function normalizeSheetChordMarkStyle(v: unknown): SheetChordMarkStyle {
  return v === 'off' || v === 'span' || v === 'boxed' ? v : 'boxed'
}

/**
 * Approximate label advance for boxed / text-only marks (Format text font, bold).
 * Includes horizontal padding + border so glyphs don't collide with the box.
 */
export function estimateChordLabelWidthPx(label: string, fontSize: number): number {
  const s = label.trim() || '?'
  const fs = Math.max(8, fontSize)
  let units = 0
  for (const ch of s) {
    if (ch === ' ') units += 0.3
    else if ('Iil.,;:|'.includes(ch)) units += 0.45
    else if ('1fj()[]'.includes(ch)) units += 0.52
    else if ('trbº♭♯♮#b'.includes(ch)) units += 0.58
    else if ('mwMW@'.includes(ch)) units += 1.05
    else units += 0.74
  }
  // CSS: ~0.4em pad each side + 1.25px border each side (border-box width).
  const pad = Math.max(12, Math.round(fs * 0.85) + 6)
  return Math.max(MIN_BOXED_W, Math.ceil(units * fs) + pad)
}
