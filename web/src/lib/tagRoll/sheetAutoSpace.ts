/**
 * Sheet mark overlap scoring + auto-fix helpers.
 * Geometry-first (AABB) — no CV / raster loop.
 */
import type { TagRollViewPrefs } from './types'
import { TAG_ROLL_DEFAULT_VIEW } from './types'
import {
  SHEET_CHORD_GAP_MAX,
  SHEET_CHORD_OFFSET_Y_MAX,
  SHEET_CHORD_OFFSET_Y_MIN,
  SHEET_EXPR_OFFSET_Y_MAX,
  SHEET_EXPR_OFFSET_Y_MIN,
  SHEET_RAMP_BAND_SCALE_MAX,
  type SheetMeasureLayoutPatch,
} from './sheetMarkLayout'
import { sheetTroubleIsWidespread } from './sheetDirtyMeasures'
import {
  SHEET_SYSTEM_GAP_MAX,
  SHEET_SYSTEM_GAP_MIN,
  SHEET_TOP_MARGIN_MAX,
  clampSheetFormat,
} from './sheetFormat'

export type SheetOverlapBox = {
  id: string
  left: number
  top: number
  width: number
  height: number
  kind: 'chord' | 'expr' | 'lyric' | 'staff'
  /** Measure index when known (marks / staff bands). */
  measureIndex?: number
}

/** Breathing room added when clearing an overlap (layout px). */
export const SHEET_OVERLAP_FIX_PAD_PX = 4
/** Max upward nudge applied in one auto-fix pass per axis. */
export const SHEET_OVERLAP_FIX_STEP_MAX = 24

/**
 * Top-of-staff collision band for mark↔staff scoring.
 * Matches the engraver’s reserved clearance zone better than a tall system slab.
 */
export function sheetStaffCollisionBandHeight(systemBodyHeight: number): number {
  const body = Math.max(1, systemBodyHeight)
  return Math.max(18, Math.min(28, Math.round(body * 0.14)))
}

/** Pairs the autofix solver / scorer should ignore (owned by other systems). */
function ignoreOverlapPair(a: SheetOverlapBox, b: SheetOverlapBox): boolean {
  if (a.kind === 'staff' && b.kind === 'staff') return true
  // Chord↔chord stacking is handled by resolveChordMarkVerticalOverlaps.
  if (a.kind === 'chord' && b.kind === 'chord') return true
  // Lyric↔lyric lanes are engraved separately.
  if (a.kind === 'lyric' && b.kind === 'lyric') return true
  // The solver can only lift chord/expr marks, never lyrics, so pairs it cannot
  // act on must not count as residual trouble (they made Lilly Marlene's bake
  // unsatisfiable once lyric boxes joined the collector in b2f0940):
  //  - lyric↔staff: above-staff syllables sit inside the reserved clearance band
  //    by design (baseline ≈ staff top − lane clearance, so only the descender
  //    pokes into the band box).
  //  - expr↔lyric: the straight-lyric lane lifts syllables above fermata/tempo
  //    ink (sheetLyricLanes `avoidAboveStaff`); the fermata overlay box is the
  //    full 48px CSS em, larger than the optical ink the lane dodges.
  const kinds = new Set([a.kind, b.kind])
  if (kinds.has('lyric') && (kinds.has('staff') || kinds.has('expr'))) return true
  return false
}

function overlapArea(a: SheetOverlapBox, b: SheetOverlapBox): number {
  const x0 = Math.max(a.left, b.left)
  const x1 = Math.min(a.left + a.width, b.left + b.width)
  const y0 = Math.max(a.top, b.top)
  const y1 = Math.min(a.top + a.height, b.top + b.height)
  const w = x1 - x0
  const h = y1 - y0
  if (w <= 0 || h <= 0) return 0
  return w * h
}

/** Pairwise overlap score (higher = worse). */
export function scoreSheetMarkOverlaps(boxes: readonly SheetOverlapBox[]): number {
  let score = 0
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i]!
      const b = boxes[j]!
      if (ignoreOverlapPair(a, b)) continue
      score += overlapArea(a, b)
    }
  }
  return score
}

export function listOverlappingMarkIds(
  boxes: readonly SheetOverlapBox[],
): string[] {
  const hit = new Set<string>()
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i]!
      const b = boxes[j]!
      if (ignoreOverlapPair(a, b)) continue
      if (overlapArea(a, b) <= 0) continue
      if (a.kind !== 'staff') hit.add(a.id)
      if (b.kind !== 'staff') hit.add(b.id)
    }
  }
  return [...hit]
}

function verticalOverlapDepth(a: SheetOverlapBox, b: SheetOverlapBox): number {
  const y0 = Math.max(a.top, b.top)
  const y1 = Math.min(a.top + a.height, b.top + b.height)
  const x0 = Math.max(a.left, b.left)
  const x1 = Math.min(a.left + a.width, b.left + b.width)
  if (x1 - x0 <= 0) return 0
  return Math.max(0, y1 - y0)
}

function measureOf(box: SheetOverlapBox): number | null {
  return Number.isInteger(box.measureIndex) && (box.measureIndex as number) >= 0
    ? (box.measureIndex as number)
    : null
}

/**
 * Propose per-measure Chord/Expr Y lifts to clear current AABB overlaps.
 * Negative Y = up. One geometric pass — caller re-renders once; optional auto
 * mode may run a second pass after debounce (not a tight loop).
 */
export function proposeSheetMeasureOverlapFixes(
  boxes: readonly SheetOverlapBox[],
  existing?: Readonly<Record<number, SheetMeasureLayoutPatch>>,
  opts?: { padPx?: number; stepMax?: number; onlyMeasures?: readonly number[] },
): Record<number, SheetMeasureLayoutPatch> {
  const pad = opts?.padPx ?? SHEET_OVERLAP_FIX_PAD_PX
  const stepMax = opts?.stepMax ?? SHEET_OVERLAP_FIX_STEP_MAX
  const only = opts?.onlyMeasures ? new Set(opts.onlyMeasures) : null

  const chordLift = new Map<number, number>()
  const exprLift = new Map<number, number>()
  const bump = (map: Map<number, number>, mi: number, need: number) => {
    if (only && !only.has(mi)) return
    map.set(mi, Math.max(map.get(mi) ?? 0, need))
  }

  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i]!
      const b = boxes[j]!
      if (ignoreOverlapPair(a, b)) continue
      const depth = verticalOverlapDepth(a, b)
      if (depth <= 0) continue
      const need = Math.min(stepMax, Math.ceil(depth + pad))
      const miA = measureOf(a)
      const miB = measureOf(b)
      const measures = new Set<number>()
      if (miA != null) measures.add(miA)
      if (miB != null) measures.add(miB)
      if (!measures.size) continue

      const kinds = new Set([a.kind, b.kind])
      for (const mi of measures) {
        if (kinds.has('chord') && kinds.has('expr')) {
          // Keep expr between staff/lyrics and chords — lift chords instead.
          bump(chordLift, mi, need)
        } else if (kinds.has('chord') && (kinds.has('staff') || kinds.has('lyric'))) {
          bump(chordLift, mi, need)
        } else if (kinds.has('expr') && kinds.has('staff')) {
          bump(exprLift, mi, need)
        } else if (kinds.has('expr') && kinds.has('lyric')) {
          // Fermatas sit near the staff; straight-lyric layout lifts syllables
          // above them. Do not push expr into the chord band here.
        } else if (kinds.has('chord')) {
          bump(chordLift, mi, need)
        } else if (kinds.has('expr')) {
          bump(exprLift, mi, need)
        }
      }
    }
  }

  const out: Record<number, SheetMeasureLayoutPatch> = {}
  const indices = new Set([...chordLift.keys(), ...exprLift.keys()])
  for (const mi of indices) {
    const prev = existing?.[mi] ?? {}
    const nextChord = clampSheetFormat(
      (prev.chordOffsetY ?? 0) - (chordLift.get(mi) ?? 0),
      SHEET_CHORD_OFFSET_Y_MIN,
      SHEET_CHORD_OFFSET_Y_MAX,
      0,
    )
    const nextExpr = clampSheetFormat(
      (prev.exprOffsetY ?? 0) - (exprLift.get(mi) ?? 0),
      SHEET_EXPR_OFFSET_Y_MIN,
      SHEET_EXPR_OFFSET_Y_MAX,
      0,
    )
    const patch: SheetMeasureLayoutPatch = { ...prev }
    if (chordLift.has(mi)) patch.chordOffsetY = nextChord
    if (exprLift.has(mi)) patch.exprOffsetY = nextExpr
    if (
      patch.chordOffsetY !== prev.chordOffsetY ||
      patch.exprOffsetY !== prev.exprOffsetY
    ) {
      out[mi] = patch
    }
  }
  return out
}

/** True when proposed patches differ from current measure layout map. */
export function sheetMeasureFixPatchesChanged(
  prev: Readonly<Record<number, SheetMeasureLayoutPatch>> | undefined,
  next: Readonly<Record<number, SheetMeasureLayoutPatch>>,
): boolean {
  const keys = Object.keys(next)
  if (!keys.length) return false
  for (const k of keys) {
    const mi = Number(k)
    const a = prev?.[mi]
    const b = next[mi]!
    if ((a?.chordOffsetY ?? 0) !== (b.chordOffsetY ?? 0)) return true
    if ((a?.exprOffsetY ?? 0) !== (b.exprOffsetY ?? 0)) return true
  }
  return false
}

/** Comfortable global mark spacing targets (negative Y = higher on the score). */
export function recommendedSheetMarkSpacing(strength: 'full' | 'mild' = 'full'): {
  sheetChordGap: number
  sheetChordOffsetY: number
  sheetExprOffsetY: number
  sheetRampBandScale: number
  sheetTopMargin: number
  sheetSystemGap: number
} {
  if (strength === 'mild') {
    return {
      sheetChordGap: 1.15,
      sheetChordOffsetY: -8,
      sheetExprOffsetY: -10,
      sheetRampBandScale: 1.1,
      sheetTopMargin: 1.08,
      sheetSystemGap: 1.1,
    }
  }
  return {
    sheetChordGap: 1.35,
    sheetChordOffsetY: -14,
    sheetExprOffsetY: -18,
    sheetRampBandScale: 1.25,
    sheetTopMargin: 1.15,
    sheetSystemGap: 1.25,
  }
}

/**
 * Apply recommended global mark spacing (idempotent).
 * Clicking again does not keep widening — use per-measure Auto-fix for leftovers.
 */
export function autoSpaceSheetMarks(
  _view: TagRollViewPrefs,
  opts?: { strength?: 'full' | 'mild' },
): Partial<TagRollViewPrefs> {
  const t = recommendedSheetMarkSpacing(opts?.strength === 'mild' ? 'mild' : 'full')
  return {
    sheetChordGap: Math.min(SHEET_CHORD_GAP_MAX, t.sheetChordGap),
    sheetChordOffsetY: clampSheetFormat(
      t.sheetChordOffsetY,
      SHEET_CHORD_OFFSET_Y_MIN,
      SHEET_CHORD_OFFSET_Y_MAX,
      0,
    ),
    sheetExprOffsetY: clampSheetFormat(
      t.sheetExprOffsetY,
      SHEET_EXPR_OFFSET_Y_MIN,
      SHEET_EXPR_OFFSET_Y_MAX,
      0,
    ),
    sheetRampBandScale: Math.min(SHEET_RAMP_BAND_SCALE_MAX, t.sheetRampBandScale),
    sheetTopMargin: Math.min(SHEET_TOP_MARGIN_MAX, t.sheetTopMargin),
    sheetSystemGap: clampSheetFormat(
      t.sheetSystemGap,
      SHEET_SYSTEM_GAP_MIN,
      SHEET_SYSTEM_GAP_MAX,
      TAG_ROLL_DEFAULT_VIEW.sheetSystemGap,
    ),
  }
}

/** Step globals toward a roomier target without passing it (autofix pressure path). */
export function nudgeSheetMarkSpacingTowardRecommended(
  view: TagRollViewPrefs,
  opts?: { strength?: 'full' | 'mild' },
): Partial<TagRollViewPrefs> {
  const mild = opts?.strength === 'mild'
  const t = recommendedSheetMarkSpacing(mild ? 'mild' : 'full')
  const gapStep = mild ? 0.08 : 0.15
  const yStep = mild ? 3 : 6
  const rampStep = mild ? 0.08 : 0.15
  const topStep = mild ? 0.04 : 0.08
  const systemStep = mild ? 0.05 : 0.1

  const chordGap = view.sheetChordGap ?? 1
  const chordOffsetY = view.sheetChordOffsetY ?? 0
  const exprOffsetY = view.sheetExprOffsetY ?? 0
  const rampBand = view.sheetRampBandScale ?? 1
  const topMargin = view.sheetTopMargin ?? TAG_ROLL_DEFAULT_VIEW.sheetTopMargin
  const systemGap = view.sheetSystemGap ?? TAG_ROLL_DEFAULT_VIEW.sheetSystemGap

  return {
    // Never reduce existing room — only climb toward the target, then stop.
    sheetChordGap:
      chordGap >= t.sheetChordGap ? chordGap : Math.min(t.sheetChordGap, chordGap + gapStep),
    sheetChordOffsetY: clampSheetFormat(
      // More negative = more lift.
      chordOffsetY <= t.sheetChordOffsetY
        ? chordOffsetY
        : Math.max(t.sheetChordOffsetY, chordOffsetY - yStep),
      SHEET_CHORD_OFFSET_Y_MIN,
      SHEET_CHORD_OFFSET_Y_MAX,
      0,
    ),
    sheetExprOffsetY: clampSheetFormat(
      exprOffsetY <= t.sheetExprOffsetY
        ? exprOffsetY
        : Math.max(t.sheetExprOffsetY, exprOffsetY - yStep),
      SHEET_EXPR_OFFSET_Y_MIN,
      SHEET_EXPR_OFFSET_Y_MAX,
      0,
    ),
    sheetRampBandScale:
      rampBand >= t.sheetRampBandScale
        ? rampBand
        : Math.min(t.sheetRampBandScale, rampBand + rampStep),
    sheetTopMargin:
      topMargin >= t.sheetTopMargin
        ? topMargin
        : Math.min(t.sheetTopMargin, topMargin + topStep),
    sheetSystemGap: clampSheetFormat(
      systemGap >= t.sheetSystemGap
        ? systemGap
        : Math.min(t.sheetSystemGap, systemGap + systemStep),
      SHEET_SYSTEM_GAP_MIN,
      SHEET_SYSTEM_GAP_MAX,
      TAG_ROLL_DEFAULT_VIEW.sheetSystemGap,
    ),
  }
}

/** Mean upward lift (px) implied by proposed measure patches. */
export function averageProposedMeasureLiftPx(
  prev: Readonly<Record<number, SheetMeasureLayoutPatch>> | undefined,
  next: Readonly<Record<number, SheetMeasureLayoutPatch>>,
): number {
  const keys = Object.keys(next)
  if (!keys.length) return 0
  let sum = 0
  for (const k of keys) {
    const mi = Number(k)
    const a = prev?.[mi]
    const b = next[mi]!
    const chordLift =
      (a?.chordOffsetY ?? 0) - (b.chordOffsetY ?? a?.chordOffsetY ?? 0)
    const exprLift =
      (a?.exprOffsetY ?? 0) - (b.exprOffsetY ?? a?.exprOffsetY ?? 0)
    sum += Math.max(0, chordLift, exprLift)
  }
  return sum / keys.length
}

/**
 * Mild global baseline when many bars share the same pressure.
 * Returns null when trouble is sparse or lift is negligible.
 */
export function proposeSheetGlobalBaselineFromPressure(
  view: TagRollViewPrefs,
  opts: {
    troubleCount: number
    measureCount: number
    averageLiftPx?: number
  },
): Partial<TagRollViewPrefs> | null {
  // Slightly easier trigger than before: ≥2 bars or ≥15% of the chart.
  if (!sheetTroubleIsWidespread(opts.troubleCount, opts.measureCount)) return null
  if ((opts.averageLiftPx ?? 8) < 4) return null
  const next = nudgeSheetMarkSpacingTowardRecommended(view, { strength: 'mild' })
  const changed =
    next.sheetChordGap !== view.sheetChordGap ||
    next.sheetChordOffsetY !== view.sheetChordOffsetY ||
    next.sheetExprOffsetY !== view.sheetExprOffsetY ||
    next.sheetRampBandScale !== view.sheetRampBandScale ||
    next.sheetTopMargin !== view.sheetTopMargin ||
    next.sheetSystemGap !== view.sheetSystemGap
  return changed ? next : null
}

export type UniformLiftPromotion = {
  global: Partial<TagRollViewPrefs>
  remaining: Record<number, SheetMeasureLayoutPatch>
  /** Upward px folded into sheetChordOffsetY. */
  promotedChordPx: number
  /** Upward px folded into sheetExprOffsetY. */
  promotedExprPx: number
  measureIndices: number[]
}

function modeLiftPx(values: number[], tolerancePx: number): number | null {
  if (!values.length) return null
  const sorted = [...values].sort((a, b) => a - b)
  let best = sorted[0]!
  let bestCount = 0
  for (const seed of sorted) {
    let count = 0
    for (const v of sorted) {
      if (Math.abs(v - seed) <= tolerancePx) count += 1
    }
    if (count > bestCount) {
      bestCount = count
      best = seed
    }
  }
  return bestCount >= 2 ? best : null
}

/**
 * When several measures propose the same Chord/Expr lift, fold that common
 * delta into global offsets instead of cloning per-bar patches.
 */
export function promoteUniformMeasureLiftsToGlobal(
  view: TagRollViewPrefs,
  proposed: Readonly<Record<number, SheetMeasureLayoutPatch>>,
  existing?: Readonly<Record<number, SheetMeasureLayoutPatch>>,
  opts?: { minMeasures?: number; tolerancePx?: number },
): UniformLiftPromotion | null {
  const keys = Object.keys(proposed).map(Number)
  const minMeasures = opts?.minMeasures ?? 2
  const tolerancePx = opts?.tolerancePx ?? 2
  if (keys.length < minMeasures) return null

  const chordDeltas: number[] = []
  const exprDeltas: number[] = []
  for (const mi of keys) {
    const prev = existing?.[mi]
    const next = proposed[mi]!
    if (next.chordOffsetY != null) {
      chordDeltas.push((prev?.chordOffsetY ?? 0) - next.chordOffsetY)
    }
    if (next.exprOffsetY != null) {
      exprDeltas.push((prev?.exprOffsetY ?? 0) - next.exprOffsetY)
    }
  }

  const chordMode = modeLiftPx(chordDeltas, tolerancePx)
  const exprMode = modeLiftPx(exprDeltas, tolerancePx)
  const chordSupporters =
    chordMode == null
      ? 0
      : chordDeltas.filter((d) => Math.abs(d - chordMode) <= tolerancePx).length
  const exprSupporters =
    exprMode == null
      ? 0
      : exprDeltas.filter((d) => Math.abs(d - exprMode) <= tolerancePx).length
  const promoteChord =
    chordMode != null && chordMode >= 4 && chordSupporters >= minMeasures
      ? chordMode
      : 0
  const promoteExpr =
    exprMode != null && exprMode >= 4 && exprSupporters >= minMeasures
      ? exprMode
      : 0
  if (promoteChord <= 0 && promoteExpr <= 0) return null

  const global: Partial<TagRollViewPrefs> = {}
  if (promoteChord > 0) {
    global.sheetChordOffsetY = clampSheetFormat(
      (view.sheetChordOffsetY ?? 0) - promoteChord,
      SHEET_CHORD_OFFSET_Y_MIN,
      SHEET_CHORD_OFFSET_Y_MAX,
      0,
    )
  }
  if (promoteExpr > 0) {
    global.sheetExprOffsetY = clampSheetFormat(
      (view.sheetExprOffsetY ?? 0) - promoteExpr,
      SHEET_EXPR_OFFSET_Y_MIN,
      SHEET_EXPR_OFFSET_Y_MAX,
      0,
    )
  }

  const remaining: Record<number, SheetMeasureLayoutPatch> = {}
  for (const mi of keys) {
    const prev = existing?.[mi] ?? {}
    const next = proposed[mi]!
    const patch: SheetMeasureLayoutPatch = { ...prev }
    let keep = false

    if (next.chordOffsetY != null) {
      const lift = (prev.chordOffsetY ?? 0) - next.chordOffsetY
      if (promoteChord > 0 && Math.abs(lift - promoteChord) <= tolerancePx) {
        // Absorbed by global — drop per-measure chord tweak if it only mirrored the promote.
        if (prev.chordOffsetY != null) {
          const { chordOffsetY: _c, ...rest } = patch
          Object.assign(patch, rest)
          delete patch.chordOffsetY
        }
      } else {
        patch.chordOffsetY = next.chordOffsetY
        keep = true
      }
    }

    if (next.exprOffsetY != null) {
      const lift = (prev.exprOffsetY ?? 0) - next.exprOffsetY
      if (promoteExpr > 0 && Math.abs(lift - promoteExpr) <= tolerancePx) {
        if (prev.exprOffsetY != null) {
          delete patch.exprOffsetY
        }
      } else {
        patch.exprOffsetY = next.exprOffsetY
        keep = true
      }
    }

    if (keep) remaining[mi] = patch
  }

  return {
    global,
    remaining,
    promotedChordPx: promoteChord,
    promotedExprPx: promoteExpr,
    measureIndices: keys,
  }
}
