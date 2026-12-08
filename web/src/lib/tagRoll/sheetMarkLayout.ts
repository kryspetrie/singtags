/**
 * Sheet overlay mark positioning — globals, per-mark offsets, measure patches.
 *
 * Storage homes (both undoable via document history + engraving slice):
 * - Chord labels: `view.sheetChordMarkLayout` (+ globals / `sheetMeasureLayout` Y)
 * - Tempo / rit / fermata: `layout` on the musical object itself
 */
import { clampSheetFormat } from './sheetFormat'
import type { TagRollViewPrefs } from './types'

export type SheetMarkLayoutOffset = {
  dx?: number
  dy?: number
}

export type SheetMeasureLayoutPatch = {
  chordOffsetY?: number
  exprOffsetY?: number
  topHeadroom?: number
  noteSpacing?: number
  barDensity?: number
}

/** Per-mark dx/dy clamp (layout px before display zoom). */
export const SHEET_MARK_LAYOUT_OFFSET_MIN = -80
export const SHEET_MARK_LAYOUT_OFFSET_MAX = 80

export const SHEET_CHORD_GAP_MIN = 0.5
export const SHEET_CHORD_GAP_MAX = 2.5
export const SHEET_CHORD_OFFSET_Y_MIN = -40
export const SHEET_CHORD_OFFSET_Y_MAX = 60
export const SHEET_EXPR_OFFSET_Y_MIN = -40
export const SHEET_EXPR_OFFSET_Y_MAX = 60
export const SHEET_RAMP_BAND_SCALE_MIN = 0.5
export const SHEET_RAMP_BAND_SCALE_MAX = 2.5

export function clampSheetMarkLayoutOffset(n: unknown, fallback = 0): number {
  return clampSheetFormat(
    n,
    SHEET_MARK_LAYOUT_OFFSET_MIN,
    SHEET_MARK_LAYOUT_OFFSET_MAX,
    fallback,
  )
}

export function normalizeSheetMarkLayoutOffset(
  raw: unknown,
): SheetMarkLayoutOffset | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const o = raw as Record<string, unknown>
  const dx = o.dx !== undefined ? clampSheetMarkLayoutOffset(o.dx) : undefined
  const dy = o.dy !== undefined ? clampSheetMarkLayoutOffset(o.dy) : undefined
  if ((dx === undefined || dx === 0) && (dy === undefined || dy === 0)) {
    return undefined
  }
  const out: SheetMarkLayoutOffset = {}
  if (dx !== undefined && dx !== 0) out.dx = dx
  if (dy !== undefined && dy !== 0) out.dy = dy
  return Object.keys(out).length ? out : undefined
}

export function chordMarkFallbackKey(
  variant: string,
  startTick: number,
): string {
  return `${variant}:${Math.round(startTick)}`
}

/** Resolve per-chord layout: prefer mark id, else stable fallback key. */
export function resolveChordMarkLayout(
  map: Readonly<Record<string, SheetMarkLayoutOffset>> | undefined,
  id: string,
  fallbackKey?: string,
): SheetMarkLayoutOffset {
  if (!map) return {}
  return map[id] ?? (fallbackKey ? map[fallbackKey] : undefined) ?? {}
}

/**
 * Prefer writing both id and fallback so re-detect / re-sketch keeps the nudge.
 */
export function patchChordMarkLayoutMap(
  prev: Readonly<Record<string, SheetMarkLayoutOffset>> | undefined,
  id: string,
  fallbackKey: string,
  delta: SheetMarkLayoutOffset,
): Record<string, SheetMarkLayoutOffset> {
  const next = { ...(prev ?? {}) }
  const apply = (key: string) => {
    const cur = next[key] ?? {}
    const merged = normalizeSheetMarkLayoutOffset({
      dx: (cur.dx ?? 0) + (delta.dx ?? 0),
      dy: (cur.dy ?? 0) + (delta.dy ?? 0),
    })
    if (!merged) delete next[key]
    else next[key] = merged
  }
  apply(id)
  if (fallbackKey !== id) apply(fallbackKey)
  return next
}

export function normalizeSheetChordMarkLayout(
  raw: unknown,
): Record<string, SheetMarkLayoutOffset> {
  if (!raw || typeof raw !== 'object') return {}
  const out: Record<string, SheetMarkLayoutOffset> = {}
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!k) continue
    const n = normalizeSheetMarkLayoutOffset(v)
    if (n) out[k] = n
  }
  return out
}

export function normalizeSheetMeasureLayout(
  raw: unknown,
): Record<number, SheetMeasureLayoutPatch> {
  if (!raw || typeof raw !== 'object') return {}
  const out: Record<number, SheetMeasureLayoutPatch> = {}
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const mi = Number(k)
    if (!Number.isInteger(mi) || mi < 0 || !v || typeof v !== 'object') continue
    const o = v as Record<string, unknown>
    const patch: SheetMeasureLayoutPatch = {}
    if (o.chordOffsetY !== undefined) {
      patch.chordOffsetY = clampSheetFormat(
        o.chordOffsetY,
        SHEET_CHORD_OFFSET_Y_MIN,
        SHEET_CHORD_OFFSET_Y_MAX,
        0,
      )
    }
    if (o.exprOffsetY !== undefined) {
      patch.exprOffsetY = clampSheetFormat(
        o.exprOffsetY,
        SHEET_EXPR_OFFSET_Y_MIN,
        SHEET_EXPR_OFFSET_Y_MAX,
        0,
      )
    }
    if (o.topHeadroom !== undefined) {
      patch.topHeadroom = clampSheetFormat(o.topHeadroom, 0.45, 1.75, 1)
    }
    if (o.noteSpacing !== undefined) {
      patch.noteSpacing = clampSheetFormat(o.noteSpacing, 0.35, 2.5, 1)
    }
    if (o.barDensity !== undefined) {
      patch.barDensity = clampSheetFormat(o.barDensity, 16, 160, 40)
    }
    if (Object.keys(patch).length) out[mi] = patch
  }
  return out
}

export function sheetMarkGlobalsFromView(view: Pick<
  TagRollViewPrefs,
  | 'sheetChordGap'
  | 'sheetChordOffsetY'
  | 'sheetExprOffsetY'
  | 'sheetRampBandScale'
>): {
  chordGap: number
  chordOffsetY: number
  exprOffsetY: number
  rampBandScale: number
} {
  return {
    chordGap: clampSheetFormat(
      view.sheetChordGap,
      SHEET_CHORD_GAP_MIN,
      SHEET_CHORD_GAP_MAX,
      1,
    ),
    chordOffsetY: clampSheetFormat(
      view.sheetChordOffsetY,
      SHEET_CHORD_OFFSET_Y_MIN,
      SHEET_CHORD_OFFSET_Y_MAX,
      0,
    ),
    exprOffsetY: clampSheetFormat(
      view.sheetExprOffsetY,
      SHEET_EXPR_OFFSET_Y_MIN,
      SHEET_EXPR_OFFSET_Y_MAX,
      0,
    ),
    rampBandScale: clampSheetFormat(
      view.sheetRampBandScale,
      SHEET_RAMP_BAND_SCALE_MIN,
      SHEET_RAMP_BAND_SCALE_MAX,
      1,
    ),
  }
}

/** True when a measure has a layout patch entry (including explicit zeros). */
export function sheetMeasureLayoutHasTweaks(
  patch: SheetMeasureLayoutPatch | undefined | null,
): boolean {
  if (!patch) return false
  return Object.keys(patch).length > 0
}

/** Clone a patch for clipboard (drop empty). */
export function cloneSheetMeasureLayoutPatch(
  patch: SheetMeasureLayoutPatch | undefined | null,
): SheetMeasureLayoutPatch | null {
  if (!patch) return null
  const cleaned = normalizeSheetMeasureLayout({ 0: patch })[0]
  return cleaned ?? null
}

/** Indices that currently have layout overrides. */
export function sheetMeasureLayoutOverrideIndices(
  map: Readonly<Record<number, SheetMeasureLayoutPatch>> | undefined,
): number[] {
  if (!map) return []
  return Object.keys(map)
    .map((k) => Number(k))
    .filter((n) => Number.isInteger(n) && n >= 0 && sheetMeasureLayoutHasTweaks(map[n]))
    .sort((a, b) => a - b)
}

/** True when two patches are the same override (key + value). */
export function sheetMeasureLayoutPatchesEqual(
  a: SheetMeasureLayoutPatch | undefined | null,
  b: SheetMeasureLayoutPatch | undefined | null,
): boolean {
  const aa = a ?? {}
  const bb = b ?? {}
  const keys = new Set([...Object.keys(aa), ...Object.keys(bb)])
  for (const k of keys) {
    const key = k as keyof SheetMeasureLayoutPatch
    if ((aa[key] ?? null) !== (bb[key] ?? null)) return false
  }
  return true
}

export type SheetMeasureLayoutSection = {
  /** Stable-enough id for the run (`s{start}-{end}`). */
  id: string
  /** Inclusive start measure index. */
  start: number
  /** Inclusive end measure index. */
  end: number
  patch: SheetMeasureLayoutPatch
}

/**
 * Collapse per-measure patches into contiguous same-patch sections
 * (Sketch-lane style blocks on the measure strip).
 */
export function groupSheetMeasureLayoutSections(
  map: Readonly<Record<number, SheetMeasureLayoutPatch>> | undefined,
): SheetMeasureLayoutSection[] {
  const indices = sheetMeasureLayoutOverrideIndices(map)
  if (!indices.length) return []
  const out: SheetMeasureLayoutSection[] = []
  let start = indices[0]!
  let end = start
  let patch = cloneSheetMeasureLayoutPatch(map?.[start]) ?? {}
  for (let i = 1; i < indices.length; i++) {
    const mi = indices[i]!
    const p = cloneSheetMeasureLayoutPatch(map?.[mi]) ?? {}
    if (mi === end + 1 && sheetMeasureLayoutPatchesEqual(patch, p)) {
      end = mi
      continue
    }
    out.push({ id: `s${start}-${end}`, start, end, patch })
    start = mi
    end = mi
    patch = p
  }
  out.push({ id: `s${start}-${end}`, start, end, patch })
  return out
}

/** Inclusive range of measure indices. */
export function measureIndexRange(a: number, b: number): number[] {
  const lo = Math.min(a, b)
  const hi = Math.max(a, b)
  const out: number[] = []
  for (let i = lo; i <= hi; i++) out.push(i)
  return out
}

/** True when sorted unique indices form a single contiguous run. */
export function isContiguousMeasureIndices(indices: readonly number[]): boolean {
  if (indices.length <= 1) return true
  const s = [...new Set(indices)].sort((a, b) => a - b)
  for (let i = 1; i < s.length; i++) {
    if (s[i]! !== s[i - 1]! + 1) return false
  }
  return true
}

export type SheetMeasureLayoutClipboardEntry = {
  offset: number
  patch: SheetMeasureLayoutPatch
}

/** Snapshot selection as a relative clipboard block (skips empty cells). */
export function captureSheetMeasureLayoutBlock(
  map: Readonly<Record<number, SheetMeasureLayoutPatch>> | undefined,
  indices: readonly number[],
): SheetMeasureLayoutClipboardEntry[] {
  const sorted = [...new Set(indices)]
    .filter((n) => Number.isInteger(n) && n >= 0)
    .sort((a, b) => a - b)
  if (!sorted.length) return []
  const origin = sorted[0]!
  const out: SheetMeasureLayoutClipboardEntry[] = []
  for (const i of sorted) {
    const patch = cloneSheetMeasureLayoutPatch(map?.[i])
    if (!patch) continue
    out.push({ offset: i - origin, patch })
  }
  return out
}

/**
 * Paint `seed` across [newStart, newEnd], clearing vacated bars from the old
 * inclusive range. Used by NLE edge-stretch.
 */
export function stretchSheetMeasureLayoutMap(
  map: Readonly<Record<number, SheetMeasureLayoutPatch>> | undefined,
  seed: SheetMeasureLayoutPatch,
  oldStart: number,
  oldEnd: number,
  newStart: number,
  newEnd: number,
  measureCount: number,
): Record<number, SheetMeasureLayoutPatch> {
  const max = Math.max(0, measureCount - 1)
  const clampI = (n: number) => Math.max(0, Math.min(max, n))
  const oLo = Math.min(oldStart, oldEnd)
  const oHi = Math.max(oldStart, oldEnd)
  const nLo = Math.min(clampI(newStart), clampI(newEnd))
  const nHi = Math.max(clampI(newStart), clampI(newEnd))
  const next: Record<number, SheetMeasureLayoutPatch> = { ...(map ?? {}) }
  for (let i = oLo; i <= oHi; i++) {
    if (i < nLo || i > nHi) delete next[i]
  }
  const patch = cloneSheetMeasureLayoutPatch(seed)
  if (patch) {
    for (let i = nLo; i <= nHi; i++) next[i] = { ...patch }
  }
  return next
}

/**
 * Relocate patches from `sourceIndices` so the block origin lands on `destStart`.
 * Sources are cleared first; overlapping dest cells are overwritten.
 */
export function moveSheetMeasureLayoutBlock(
  map: Readonly<Record<number, SheetMeasureLayoutPatch>> | undefined,
  sourceIndices: readonly number[],
  destStart: number,
  measureCount: number,
): { map: Record<number, SheetMeasureLayoutPatch>; destIndices: number[] } {
  const sorted = [...new Set(sourceIndices)]
    .filter((n) => Number.isInteger(n) && n >= 0)
    .sort((a, b) => a - b)
  const next: Record<number, SheetMeasureLayoutPatch> = { ...(map ?? {}) }
  if (!sorted.length || measureCount <= 0) {
    return { map: next, destIndices: [] }
  }
  const origin = sorted[0]!
  const payloads = sorted.map((i) => ({
    i,
    patch: cloneSheetMeasureLayoutPatch(next[i]),
  }))
  for (const { i } of payloads) delete next[i]
  const destIndices: number[] = []
  for (const { i, patch } of payloads) {
    const dest = destStart + (i - origin)
    if (dest < 0 || dest >= measureCount) continue
    destIndices.push(dest)
    if (patch) next[dest] = patch
    else delete next[dest]
  }
  return { map: next, destIndices: [...new Set(destIndices)].sort((a, b) => a - b) }
}

/**
 * Align a Y field across measures: copy first selected value, or median.
 * Missing patches are treated as 0.
 */
export function alignSheetMeasureLayoutField(
  map: Readonly<Record<number, SheetMeasureLayoutPatch>> | undefined,
  indices: readonly number[],
  field: 'chordOffsetY' | 'exprOffsetY',
  mode: 'first' | 'median' = 'first',
): Record<number, SheetMeasureLayoutPatch> {
  const sorted = [...new Set(indices)]
    .filter((n) => Number.isInteger(n) && n >= 0)
    .sort((a, b) => a - b)
  const next: Record<number, SheetMeasureLayoutPatch> = { ...(map ?? {}) }
  if (!sorted.length) return next
  const values = sorted.map((i) => next[i]?.[field] ?? 0)
  let target = values[0]!
  if (mode === 'median') {
    const mid = [...values].sort((a, b) => a - b)
    target = mid[Math.floor((mid.length - 1) / 2)]!
  }
  for (const i of sorted) {
    next[i] = { ...(next[i] ?? {}), [field]: target }
  }
  return normalizeSheetMeasureLayout(next)
}

/** Copy the first measure's full patch onto all other indices. */
export function matchSheetMeasureLayoutToFirst(
  map: Readonly<Record<number, SheetMeasureLayoutPatch>> | undefined,
  indices: readonly number[],
): Record<number, SheetMeasureLayoutPatch> {
  const sorted = [...new Set(indices)]
    .filter((n) => Number.isInteger(n) && n >= 0)
    .sort((a, b) => a - b)
  const next: Record<number, SheetMeasureLayoutPatch> = { ...(map ?? {}) }
  if (sorted.length < 2) return next
  const seed = cloneSheetMeasureLayoutPatch(next[sorted[0]!])
  if (!seed) {
    for (const i of sorted.slice(1)) delete next[i]
    return next
  }
  for (const i of sorted.slice(1)) next[i] = { ...seed }
  return normalizeSheetMeasureLayout(next)
}

/** Paste a relative clipboard block starting at `destStart`. */
export function pasteSheetMeasureLayoutBlock(
  map: Readonly<Record<number, SheetMeasureLayoutPatch>> | undefined,
  entries: readonly SheetMeasureLayoutClipboardEntry[],
  destStart: number,
  measureCount: number,
): { map: Record<number, SheetMeasureLayoutPatch>; destIndices: number[] } {
  const next: Record<number, SheetMeasureLayoutPatch> = { ...(map ?? {}) }
  const destIndices: number[] = []
  for (const e of entries) {
    const dest = destStart + e.offset
    if (dest < 0 || dest >= measureCount) continue
    const patch = cloneSheetMeasureLayoutPatch(e.patch)
    if (!patch) continue
    next[dest] = patch
    destIndices.push(dest)
  }
  return { map: next, destIndices: [...new Set(destIndices)].sort((a, b) => a - b) }
}
