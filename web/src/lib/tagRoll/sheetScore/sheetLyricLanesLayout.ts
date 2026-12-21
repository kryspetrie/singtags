/**
 * Straight lyric lane clearance, stave gaps, and baseline Y helpers.
 */
import type { StaveNote } from 'vexflow'
import {
  SHEET_LYRIC_SIZE_DEFAULT,
  sheetLyricSizePtToPx,
} from '../sheetFormat'
import type { TagRollViewPrefs } from '../types'

/** Push lyric lines below stems / noteheads (VexFlow textLine units). */
const LYRIC_TEXT_LINE_V1 = 2
const LYRIC_TEXT_LINE_V2 = 3

export const DEFAULT_LINE_PX = 10

/** Base lyric textLine for stem-up (v1) / stem-down (v2), plus user nudge. */
export function lyricTextLineForVoice(voice: 1 | 2, offset = 0): number {
  const base = voice === 1 ? LYRIC_TEXT_LINE_V1 : LYRIC_TEXT_LINE_V2
  return Math.max(0, Math.round((base + offset) * 10) / 10)
}

export function lyricLaneClearancePx(
  fontPx: number,
  linePx = DEFAULT_LINE_PX,
  stemLength = 1,
): number {
  const font = Math.max(9, fontPx)
  const stemScale = Math.max(0.4, stemLength)
  // ~2.25 spaces past the staff — enough for typical stems without parking
  // syllables (and thus chords) half a staff away in empty air.
  const stemPastStaff = Math.round(Math.max(8, linePx) * 2.25 * stemScale)
  const pad = Math.round(font * 0.28)
  return stemPastStaff + pad
}

/** Hairline gap between stem tip (or staff fallback) and lyric ink. */
export function lyricStemPadPx(fontPx: number): number {
  return Math.max(3, Math.round(Math.max(9, fontPx) * 0.3))
}

/** Per-part nudge in px (positive = further from the staff). */
export function lyricLaneNudgePx(fontPx: number, offset: number): number {
  return offset * Math.max(3, fontPx * 0.4)
}

export function straightLyricAboveExtentPx(
  fontPx: number,
  offset = 0,
  stemLength = 1,
  linePx = DEFAULT_LINE_PX,
): number {
  const o = Math.max(0, offset)
  return (
    lyricLaneClearancePx(fontPx, linePx, stemLength) +
    lyricLaneNudgePx(fontPx, o) +
    Math.round(Math.max(9, fontPx) * 0.85)
  )
}

/** Global + per-part lyric visibility (missing part key = visible). */
export function isSheetLyricPartVisible(
  view: Pick<TagRollViewPrefs, 'sheetShowLyrics' | 'sheetLyricPartVisible'>,
  partId: string,
): boolean {
  if (view.sheetShowLyrics === false) return false
  return view.sheetLyricPartVisible?.[partId] !== false
}

export function maxStraightLyricAboveExtentPx(
  fontPx: number,
  offsets: Readonly<Record<string, number>>,
  abovePartIds: readonly string[],
  partVisible: (partId: string) => boolean,
  stemLength = 1,
  linePx = DEFAULT_LINE_PX,
): number {
  let max = 0
  let any = false
  for (const id of abovePartIds) {
    if (!partVisible(id)) continue
    any = true
    max = Math.max(
      max,
      straightLyricAboveExtentPx(fontPx, offsets[id] ?? 0, stemLength, linePx),
    )
  }
  return any ? max : 0
}

/**
 * Top-to-top stave spacing in staff-spaces (× stave.space px).
 * No-lyrics floors leave room for opposing stems (~2+ spaces past each
 * staff into the gap); lyric presets open further for lead/bari lanes.
 */
const SPACE_BETWEEN_STAVES_TIGHT = 8
const SPACE_BETWEEN_STAVES = 9.5
const SPACE_BETWEEN_STAVES_WIDE = 12
const SPACE_BETWEEN_STAVES_LYRICS_TIGHT = 10.5
const SPACE_BETWEEN_STAVES_LYRICS = 12.5
const SPACE_BETWEEN_STAVES_LYRICS_WIDE = 16.5

/**
 * Extra staff-spaces so lead (below upper) + bari (above lower) both clear
 * stems in the shared inter-staff white space. Returns the deficit vs
 * `baseTopToTop` (from {@link staveGapSpaces}); callers also add the lyric
 * stave-gap pad in the engraver.
 */
export function straightLyricStaveGapExtra(
  fontPx: number,
  linePx = DEFAULT_LINE_PX,
  stemLength = 1,
  /** Current lyric/no-lyric base top-to-top before this extra (and before pad). */
  baseTopToTop = SPACE_BETWEEN_STAVES_LYRICS,
): number {
  const lp = Math.max(8, linePx)
  const oneLane =
    (lyricLaneClearancePx(fontPx, lp, stemLength) + Math.max(9, fontPx) * 0.85) / lp
  // Staff height (4) + two stem-cleared lyric lanes + air between them.
  const neededTopToTop = 4 + oneLane * 2 + 1.2
  return Math.max(0, Math.round((neededTopToTop - baseTopToTop) * 10) / 10)
}

export function sheetLyricSystemPads(opts: {
  straightLyrics: boolean
  lyricFontPx: number
  lyricOffsets: Readonly<Record<string, number>>
  abovePartIds: readonly string[]
  lyricPartOn: (partId: string) => boolean
  topMargin?: number
  bottomMargin?: number
  stemLength?: number
  linePx?: number
}): { exprHeadroom: number; staffTailPad: number } {
  const font = Math.max(9, opts.lyricFontPx)
  const linePx = opts.linePx ?? DEFAULT_LINE_PX
  const stem = opts.stemLength ?? 1
  const topClear = opts.straightLyrics
    ? maxStraightLyricAboveExtentPx(
        font,
        opts.lyricOffsets,
        opts.abovePartIds,
        opts.lyricPartOn,
        stem,
        linePx,
      )
    : 0
  const belowClear = opts.straightLyrics
    ? lyricLaneClearancePx(font, linePx, stem) + Math.round(font * 0.9)
    : 0
  return {
    exprHeadroom: Math.round(8 * (opts.topMargin ?? 1)) + topClear,
    staffTailPad: Math.round(10 * (opts.bottomMargin ?? 1)) + belowClear,
  }
}

/** Screen/paint-px chord gap above staff, lifted for straight above-staff lyrics. */
export function sheetChordGapAboveStaffPx(
  view: Pick<
    TagRollViewPrefs,
    | 'sheetShowLyrics'
    | 'sheetStraightLyrics'
    | 'sheetLyricSize'
    | 'sheetLyricOffsets'
    | 'sheetLyricPartVisible'
    | 'sheetScoreScale'
    | 'sheetStemLength'
    | 'sheetChordGap'
  >,
  abovePartIds: readonly string[],
  /** Override score scale (e.g. userSize × screen render ratio for HTML overlays). */
  scaleOverride?: number,
): number {
  const s = Math.max(0.55, scaleOverride ?? view.sheetScoreScale ?? 1)
  const gapMul = Math.max(0.5, Math.min(2.5, view.sheetChordGap ?? 1))
  // Comfort gap only — Format "Chord gap" should not invent empty lyric bands.
  let gap = Math.round(6 * s * gapMul)
  const straight =
    view.sheetShowLyrics !== false && view.sheetStraightLyrics !== false
  if (!straight || !abovePartIds.length) return gap
  const extent = maxStraightLyricAboveExtentPx(
    sheetLyricSizePtToPx(view.sheetLyricSize ?? SHEET_LYRIC_SIZE_DEFAULT),
    view.sheetLyricOffsets ?? {},
    abovePartIds,
    (id) => isSheetLyricPartVisible(view, id),
    view.sheetStemLength ?? 0.8,
  )
  if (extent > 0) {
    // Sit just above above-staff lyric ink; keep a hairline of air (not × gapMul).
    gap = Math.max(gap, Math.round(extent * s) + Math.round(3 * s))
  }
  return gap
}

/**
 * Base top-to-top stave gap for VexFlow `spaceBetweenStaves` (with
 * `spaceBelow` left at 0 so this value alone is the true top-to-top).
 */
export function staveGapSpaces(
  pref: 'tight' | 'normal' | 'wide' | string | undefined,
  showLyrics: boolean,
  fine = 1,
): number {
  let base: number
  if (showLyrics) {
    if (pref === 'tight') base = SPACE_BETWEEN_STAVES_LYRICS_TIGHT
    else if (pref === 'wide') base = SPACE_BETWEEN_STAVES_LYRICS_WIDE
    else base = SPACE_BETWEEN_STAVES_LYRICS
  } else if (pref === 'tight') base = SPACE_BETWEEN_STAVES_TIGHT
  else if (pref === 'wide') base = SPACE_BETWEEN_STAVES_WIDE
  else base = SPACE_BETWEEN_STAVES
  // Keep stems from colliding even at the lowest fine multiplier.
  return Math.max(7, Math.round(base * Math.max(0.4, Math.min(2.8, fine)) * 10) / 10)
}

export function staffEdgeYs(note: StaveNote): { top: number; bot: number } | null {
  try {
    const stave = note.getStave()
    if (!stave) return null
    const top = stave.getYForLine(0)
    const bot = stave.getYForLine(4)
    if (!Number.isFinite(top) || !Number.isFinite(bot)) return null
    return { top, bot }
  } catch {
    return null
  }
}

/** Notehead + stem tip bounds (VexFlow: topY = upper tip, baseY = lower tip). */
export function noteStemInkYs(note: StaveNote): { top: number; bot: number } | null {
  try {
    const ys = note.getYs().filter((y) => Number.isFinite(y))
    if (!ys.length) return null
    let top = Math.min(...ys)
    let bot = Math.max(...ys)
    try {
      if (typeof note.hasStem === 'function' && note.hasStem()) {
        const e = note.getStemExtents()
        if (Number.isFinite(e.topY)) top = Math.min(top, e.topY)
        if (Number.isFinite(e.baseY)) bot = Math.max(bot, e.baseY)
      }
    } catch {
      /* whole notes / rests — notehead only */
    }
    return { top, bot }
  } catch {
    return null
  }
}

/**
 * Raise an above-staff alphabetic baseline so its ink clears a mark box top.
 * Above lyrics use dominant-baseline alphabetic (ink above y) — do NOT subtract
 * an extra half-em or the syllable floats far above the mark.
 */
export function liftAboveStaffLyricAboveMark(
  baselineY: number,
  markTop: number,
  gap: number,
): number {
  if (baselineY + gap <= markTop) return baselineY
  return markTop - gap
}

/**
 * Straight-lane baseline Y.
 * Above: alphabetic baseline (glyphs sit above y, toward empty space).
 * Below: hanging top (glyphs hang down from y).
 */
export function straightLyricLaneY(
  side: 'above' | 'below',
  staffEdge: number,
  stemExtreme: number | null,
  fontPx: number,
  linePx = DEFAULT_LINE_PX,
  nudgePx = 0,
  stemLength = 1,
): number {
  const clear = lyricLaneClearancePx(fontPx, linePx, stemLength)
  const pad = lyricStemPadPx(fontPx)
  if (side === 'above') {
    const fromStaff = staffEdge - clear
    const fromStem =
      stemExtreme != null && Number.isFinite(stemExtreme)
        ? stemExtreme - pad
        : fromStaff
    // Alphabetic baseline just above the obstacle.
    return Math.min(fromStaff, fromStem) - nudgePx
  }
  const fromStaff = staffEdge + clear
  const fromStem =
    stemExtreme != null && Number.isFinite(stemExtreme)
      ? stemExtreme + pad
      : fromStaff
  // Hanging: y is the top of the text.
  return Math.max(fromStaff, fromStem) + nudgePx
}
