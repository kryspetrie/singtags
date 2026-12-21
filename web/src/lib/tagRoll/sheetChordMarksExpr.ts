/**
 * Fermata / expression clearance and chord mark layout option helpers.
 */
import { assignSheetStaves } from './sheetScore/assignStaves'
import {
  isSheetLyricPartVisible,
  maxStraightLyricAboveExtentPx,
  sheetChordGapAboveStaffPx,
} from './sheetScore/sheetLyricLanes'
import { SHEET_RAMP_BAND } from './sheetScore/types'
import {
  SHEET_LYRIC_SIZE_DEFAULT,
  sheetLyricSizePtToPx,
} from './sheetFormat'
import type { SheetMarkLayoutOffset } from './sheetMarkLayout'
import type { TagRollProject } from './types'
import {
  normalizeSheetChordMarkStyle,
  type SheetChordMarkStyle,
} from './sheetChordMarksStyle'

export function projectHasSheetExprBand(project: TagRollProject): boolean {
  return (project.expressions ?? []).some(
    (ex) => ex.kind === 'rit' || ex.kind === 'accel' || ex.kind === 'fermata',
  )
}

/**
 * Unscaled fermata glyph height — MUST match `.ferm { font-size: 48px * … }`.
 * Never shrink this to “fix” vertical placement; move the box instead.
 * Used for hit-testing / lyric dodge only (not added into placement clearance —
 * 𝄐 ink sits in the top of the em box in music fonts).
 */
export const SHEET_FERMATA_MARK_HEIGHT_PX = 48

/**
 * Gap between stem tip and the BOTTOM of the fermata ink (unit px).
 * Enough to clear the tip when centered on the notehead (up-stem is on the
 * right; arc sides hang lower than the center).
 */
export const SHEET_FERMATA_STEM_GAP_PX = 14

/**
 * Fallback when no stem/notehead anchor exists: short pad above staff top
 * (unit px). Must stay small — never stem-length + full glyph height.
 */
export const SHEET_FERMATA_ABOVE_STAFF_PX = 10

/**
 * Fraction of the 48px em that holds fermata ink (matches `.ferm { height }`).
 * Ink sits in the top of the em — layout box top = tip − gap − inkH so the
 * whole mark clears above the free stem tip (not hanging down the shaft).
 */
export const SHEET_FERMATA_INK_EM = 0.5

/**
 * Optical ink height for lyric dodge (music-font 𝄐 is shorter than the CSS
 * box). Using the full {@link SHEET_FERMATA_INK_EM} floated syllables too high.
 */
export const SHEET_FERMATA_AVOID_INK_EM = 0.34

/** Unscaled tempo / rit mark height for clearance. */
export const SHEET_EXPR_MARK_HEIGHT_PX = 18

/** Gap between mark bottom and above-staff lyric top (unscaled). */
export const SHEET_EXPR_LYRIC_GAP_PX = 6

/**
 * Overlay `top` so 𝄐 ink sits fully above the free stem tip.
 * bottom(ink) = tip − gap; top(box) = bottom − inkHeight.
 */
export function sheetFermataOverlayTop(
  stemTopYPaint: number,
  sizeScale: number,
): number {
  const s = Math.max(0.55, sizeScale)
  const inkH = SHEET_FERMATA_MARK_HEIGHT_PX * SHEET_FERMATA_INK_EM * s
  return stemTopYPaint - SHEET_FERMATA_STEM_GAP_PX * s - inkH
}

/**
 * Distance above staff top for the TOP edge of tempo / fermata / rit marks.
 * Fermata path is a fallback only — prefer {@link sheetFermataOverlayTop} with a
 * stem anchor when available.
 */
export function sheetExprClearanceAboveStaffPx(
  project: TagRollProject,
  opts?: { paintMul?: number; fermataExtra?: boolean },
): number {
  const paintMul = opts?.paintMul && opts.paintMul > 0 ? opts.paintMul : 1
  const s = Math.max(0.55, (project.view.sheetScoreScale ?? 1) * paintMul)
  const assignment = assignSheetStaves(project.parts, project.clefFamily, {
    melodyPartId: project.view.melodyPartId,
    notes: project.notes,
  })
  const aboveIds =
    assignment.staves[0]?.voices.filter((v) => v.voice === 1).map((v) => v.partId) ??
    []
  const straight =
    project.view.sheetShowLyrics !== false &&
    project.view.sheetStraightLyrics !== false
  const lyricExtent = straight
    ? maxStraightLyricAboveExtentPx(
        sheetLyricSizePtToPx(project.view.sheetLyricSize ?? SHEET_LYRIC_SIZE_DEFAULT),
        project.view.sheetLyricOffsets ?? {},
        aboveIds,
        (id) => isSheetLyricPartVisible(project.view, id),
        project.view.sheetStemLength ?? 0.8,
      )
    : 0
  // Fermata fallback only (no stem anchor). Do NOT add mark height.
  if (opts?.fermataExtra) {
    return Math.round(SHEET_FERMATA_ABOVE_STAFF_PX * s)
  }
  const markHPaint = SHEET_EXPR_MARK_HEIGHT_PX * s
  const gapPaint = SHEET_EXPR_LYRIC_GAP_PX * s
  const lyricPadPaint =
    lyricExtent > 0 ? lyricExtent * s + gapPaint : 12 * s
  return Math.round(lyricPadPaint + markHPaint)
}

export function sheetChordMarkLayoutOpts(
  project: TagRollProject,
  opts?: {
    /**
     * Multiply user Size into paint/layout space (e.g. {@link SHEET_SCREEN_RENDER_RATIO}
     * for HTML overlays that sit on a supersampled score).
     */
    paintMul?: number
  },
): {
  boxHeight: number
  gapAboveStaff: number
  markStyle: SheetChordMarkStyle
  fontSize: number
  /** Global chord layer Y nudge (negative = up). */
  offsetY: number
  markLayouts?: Readonly<Record<string, SheetMarkLayoutOffset>>
} {
  const paintMul = opts?.paintMul && opts.paintMul > 0 ? opts.paintMul : 1
  const s = Math.max(0.55, (project.view.sheetScoreScale ?? 1) * paintMul)
  // Match HTML label band (~0.72rem × sheet-size + padding), paint-space.
  const boxHeight = Math.round(20 * s)
  const assignment = assignSheetStaves(project.parts, project.clefFamily, {
    melodyPartId: project.view.melodyPartId,
    notes: project.notes,
  })
  const aboveIds =
    assignment.staves[0]?.voices.filter((v) => v.voice === 1).map((v) => v.partId) ??
    []
  const rampScale = Math.max(
    0.5,
    Math.min(2.5, project.view.sheetRampBandScale ?? 1),
  )
  // Lyric room is already in sheetChordGapAboveStaffPx; add only the expr mark band.
  const exprLane = projectHasSheetExprBand(project)
    ? Math.round(SHEET_RAMP_BAND * rampScale * s)
    : 0
  return {
    boxHeight,
    gapAboveStaff: sheetChordGapAboveStaffPx(project.view, aboveIds, s) + exprLane,
    markStyle: normalizeSheetChordMarkStyle(project.view.sheetChordMarkStyle),
    // ~0.72rem × sheet-size in paint px (16px rem assumption).
    fontSize: Math.max(10, Math.round(11.5 * s)),
    // Global + per-mark nudges are layout/paint px (same space as drag / autofix).
    offsetY: project.view.sheetChordOffsetY ?? 0,
    markLayouts: project.view.sheetChordMarkLayout,
  }
}
