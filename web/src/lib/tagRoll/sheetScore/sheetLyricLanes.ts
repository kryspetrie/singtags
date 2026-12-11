/**
 * Straight horizontal lyric lanes for TTBB sheet:
 * voice 1 above its staff, voice 2 below — fixed Y (no pitch jumps).
 * Also hosts legacy Annotation textLine helpers for non-straight mode.
 */
import type { StaveNote } from 'vexflow'
import {
  SHEET_LYRIC_SIZE_DEFAULT,
  sheetLyricSizePtToPx,
} from '../sheetFormat'
import type { TagRollViewPrefs } from '../types'
import {
  lyricMarkFallbackKey,
  resolveLyricMarkLayout,
  type SheetMarkLayoutOffset,
} from '../sheetMarkLayout'
import { noteheadPoint, type OverlayPlaced } from './sheetScoreOverlays'
import {
  lyricHyphenCenterX,
  parseLyricSyllable,
  type ParsedLyricSyllable,
} from './sheetLyricSyllabic'

export type LyricLanePlaced = OverlayPlaced & {
  lyric?: string
  voice?: 1 | 2
  partId?: string
}

/** Push lyric lines below stems / noteheads (VexFlow textLine units). */
const LYRIC_TEXT_LINE_V1 = 2
const LYRIC_TEXT_LINE_V2 = 3

/** Engraved lyric fill — match notehead ink (not muted grey). */
export const SHEET_LYRIC_FILL = '#1a1a1a'

/** Hairline between above-staff lyric baseline and a mark’s optical top. */
export const SHEET_ABOVE_MARK_LYRIC_GAP_PX = 1

const DEFAULT_LINE_PX = 10

/** Approximate advance for a lyric syllable (melisma / spacing helpers). */
export function estimateLyricBackdropWidthPx(text: string, fontPx: number): number {
  const fs = Math.max(8, fontPx)
  let units = 0
  for (const ch of text) {
    if (ch === ' ' || ch === '-' || ch === '–') units += 0.35
    else if ("'’il.,;:".includes(ch)) units += 0.4
    else if (ch === 'm' || ch === 'w' || ch === 'M' || ch === 'W') units += 0.95
    else units += 0.62
  }
  return Math.max(fs * 0.75, Math.round(units * fs + fs * 0.45))
}

/** @deprecated Kept for tests; lyrics no longer draw opaque backdrops. */
export function lyricBackdropBox(
  x: number,
  y: number,
  text: string,
  fontPx: number,
  side: 'above' | 'below',
): { x: number; y: number; width: number; height: number } {
  const fs = Math.max(8, fontPx)
  const width = estimateLyricBackdropWidthPx(text, fs)
  const height = Math.round(fs * 1.15)
  const top =
    side === 'above'
      ? y - height
      : y
  return { x: x - width / 2, y: top, width, height }
}

type LyricSyllableBox = {
  left: number
  right: number
  top: number
  bottom: number
}

/** Axis-aligned ink box for a centered straight-lane syllable. */
export function straightLyricSyllableBox(
  x: number,
  y: number,
  text: string,
  fontPx: number,
  side: 'above' | 'below',
): LyricSyllableBox {
  const fs = Math.max(8, fontPx)
  const half = estimateLyricBackdropWidthPx(text, fs) / 2
  const ascent = Math.round(fs * 0.85)
  const descent = Math.round(fs * 0.2)
  if (side === 'above') {
    // Alphabetic baseline at y.
    return {
      left: x - half,
      right: x + half,
      top: y - ascent,
      bottom: y + descent,
    }
  }
  // Hanging baseline at y.
  return {
    left: x - half,
    right: x + half,
    top: y,
    bottom: y + ascent + descent,
  }
}

/** Left barline X for the measure that owns this note (VexFlow stave origin). */
export function leftBarlineXForNote(note: StaveNote): number | null {
  try {
    const stave = note.getStave()
    const x = stave?.getX()
    return stave && Number.isFinite(x) ? (x as number) : null
  } catch {
    return null
  }
}

/**
 * Keep a centered syllable’s left ink edge at or just past the measure’s left
 * barline (beat-1 lyrics that would spill into the previous bar).
 * Only shifts right; never left.
 */
export function clampStraightLyricCenterPastLeftBarline(
  centerX: number,
  text: string,
  fontPx: number,
  barlineX: number,
  gapPx = 1,
): number {
  if (!text.trim() || !Number.isFinite(centerX) || !Number.isFinite(barlineX)) {
    return centerX
  }
  const half = estimateLyricBackdropWidthPx(text, fontPx) / 2
  const minCenter = barlineX + Math.max(0, gapPx) + half
  return Math.max(centerX, minCenter)
}

function lyricBoxesOverlap(
  a: LyricSyllableBox,
  b: LyricSyllableBox,
  /** Positive = require air; negative = allow this much ink/barline intrusion. */
  padPx: number,
): boolean {
  const p = Number.isFinite(padPx) ? padPx : 0
  return (
    a.left < b.right + p &&
    a.right + p > b.left &&
    a.top < b.bottom + p &&
    a.bottom + p > b.top
  )
}

/** Default allowed horizontal/vertical ink overlap before a dodge fires (em). */
const DEFAULT_OVERLAP_SLACK_EM = 0.28

export type StraightLyricOverlapOpts = {
  fontPx: number
  /**
   * Vertical dodge step as a multiple of lyric em (font px). Default 1 ≈ one
   * line of type between stacked syllables.
   */
  dodgeGapEm?: number
  /**
   * Max left shift (em) applied to an earlier syllable to keep both on the
   * base lane. Default 1. Mild barline intrusion after a backshift is fine.
   */
  maxBackshiftEm?: number
  /**
   * How much boxes may overlap (em) before counting as a collision.
   * Covers light barline / glyph intrusion. Default ~0.28.
   */
  overlapSlackEm?: number
}

/**
 * When consecutive straight-lane syllables collide, first try sliding the
 * earlier word left a little; if that is not enough, stack the later one
 * vertically (further from the staff, then toward, then extra rows).
 * Mutates `x` / `y` on items; returns the same array for chaining.
 */
export function resolveStraightLyricLaneOverlaps<
  T extends { x: number; y: number; text: string; side: 'above' | 'below' },
>(items: T[], fontPxOrOpts: number | StraightLyricOverlapOpts): T[] {
  const opts: StraightLyricOverlapOpts =
    typeof fontPxOrOpts === 'number' ? { fontPx: fontPxOrOpts } : fontPxOrOpts
  const fs = Math.max(8, opts.fontPx)
  const dodgeEm = Math.max(0.35, Math.min(2.5, opts.dodgeGapEm ?? 1))
  const step = Math.max(6, Math.round(fs * 0.95 * dodgeEm))
  // Negative pad = allow a little ink/barline overlap before dodging.
  const slackEm = Math.max(
    0,
    Math.min(0.75, opts.overlapSlackEm ?? DEFAULT_OVERLAP_SLACK_EM),
  )
  const pad = -Math.round(fs * slackEm)
  const maxBackshift = Math.max(0, Math.round(fs * (opts.maxBackshiftEm ?? 1)))
  const placed: { box: LyricSyllableBox; item: T }[] = []

  const boxAt = (item: T, x: number, y: number, text: string) =>
    straightLyricSyllableBox(x, y, text, fs, item.side)

  const collidesWith = (
    box: LyricSyllableBox,
    except?: T,
  ): { box: LyricSyllableBox; item: T } | null => {
    for (let i = placed.length - 1; i >= 0; i--) {
      const p = placed[i]!
      if (except && p.item === except) continue
      if (lyricBoxesOverlap(box, p.box, pad)) return p
    }
    return null
  }

  const tryBackshiftEarlier = (item: T, text: string, baseY: number): boolean => {
    if (maxBackshift < 1) return false
    const itemBox = boxAt(item, item.x, baseY, text)
    const hit = collidesWith(itemBox)
    if (!hit) return true
    // Only cheat when the conflict is the immediate earlier neighbor on the
    // same baseline (horizontal squeeze), not an already-stacked row.
    if (Math.abs(hit.item.y - baseY) > 1) return false

    const half = estimateLyricBackdropWidthPx(text, fs) / 2
    const itemLeft = item.x - half
    const needed = hit.box.right + pad - itemLeft
    if (needed <= 0) return !collidesWith(itemBox)
    const shift = Math.min(maxBackshift, Math.ceil(needed))
    const newX = hit.item.x - shift
    const hitText = hit.item.text.trim()
    if (!hitText) return false
    const shiftedBox = boxAt(hit.item, newX, hit.item.y, hitText)
    // Don't shove the earlier word into something before it.
    if (collidesWith(shiftedBox, hit.item)) return false
    const prevX = hit.item.x
    const prevBox = hit.box
    hit.item.x = newX
    hit.box = shiftedBox
    if (!collidesWith(boxAt(item, item.x, baseY, text))) return true
    // Both don't fit after the cheat — leave the earlier word where it was
    // and fall through to a vertical dodge.
    hit.item.x = prevX
    hit.box = prevBox
    return false
  }

  for (const item of items) {
    const text = item.text.trim()
    if (!text) continue

    const baseY = item.y
    let x = item.x
    let y = baseY
    let box = boxAt(item, x, y, text)

    if (collidesWith(box)) {
      if (tryBackshiftEarlier(item, text, baseY)) {
        box = boxAt(item, item.x, baseY, text)
        x = item.x
        y = baseY
      } else {
        // Prefer further from the staff (above → up; below → down).
        const away = item.side === 'above' ? baseY - step : baseY + step
        const toward = item.side === 'above' ? baseY + step : baseY - step
        const awayBox = boxAt(item, item.x, away, text)
        if (!collidesWith(awayBox)) {
          y = away
          box = awayBox
        } else {
          const towardBox = boxAt(item, item.x, toward, text)
          if (!collidesWith(towardBox)) {
            y = toward
            box = towardBox
          } else {
            let cleared = false
            for (let n = 2; n <= 3; n++) {
              const yy =
                item.side === 'above' ? baseY - step * n : baseY + step * n
              const b = boxAt(item, item.x, yy, text)
              if (!collidesWith(b)) {
                y = yy
                box = b
                cleared = true
                break
              }
            }
            if (!cleared) {
              y = item.side === 'above' ? baseY - step * 3 : baseY + step * 3
              box = boxAt(item, item.x, y, text)
            }
          }
        }
      }
    }

    item.x = x
    item.y = y
    placed.push({ box, item })
  }
  return items
}

/**
 * Apply Bold stroke to VexFlow Annotation lyric texts (non-straight mode).
 * Call after factory.draw() so Annotation SVG nodes exist.
 */
export function applyAnnotationLyricWeightStyle(
  host: HTMLElement,
  opts: { fontPx: number; fontWeight: string; weightStrokePx?: number },
): void {
  const svg = host.querySelector('svg')
  if (!svg) return
  const stroke = Math.max(0, opts.weightStrokePx ?? 0)
  const weight = opts.fontWeight?.trim() || '400'
  const nodes = svg.querySelectorAll(
    'g.vf-annotation text, g[class*="annotation"] text, text.vf-annotation',
  )
  for (const node of nodes) {
    const el = node as SVGTextElement
    el.classList.add('sheet-lyric-annotation')
    el.setAttribute('font-weight', weight)
    el.style.fontWeight = weight
    el.style.fontSynthesis = 'none'
    if (stroke > 0) {
      el.classList.add('sheet-lyric-weighted')
      const fill = el.getAttribute('fill') || SHEET_LYRIC_FILL
      el.style.stroke = fill
      el.style.strokeWidth = String(stroke)
      el.style.setProperty('paint-order', 'stroke fill')
      el.style.setProperty('-webkit-text-stroke', '0')
    }
  }
}

/** Paint notes/beams above lyric text (nested VexFlow groups OK). */
export function raiseSheetNoteLayers(svg: SVGSVGElement): void {
  const nodes = svg.querySelectorAll(
    [
      'g.vf-stavenote',
      'g.vf-beam',
      'g.vf-stavetie',
      'g[class*="stavenote"]',
      'g[class*="beam"]',
      'g[class*="stavetie"]',
    ].join(', '),
  )
  for (const n of nodes) svg.appendChild(n)
}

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

type LaneAgg = {
  staffTop: number
  staffBot: number
  voice: 1 | 2
  stemExtreme: number
}

/** One laid-out syllable after dodge + optional per-onset mark offset (unit space). */
export type StraightLyricLaidOut = {
  sourceNoteId?: string
  partId: string
  fallbackKey: string
  tick: number
  side: 'above' | 'below'
  text: string
  /** Unit-space center X (pre–SVG size scale). */
  x: number
  /** Unit-space baseline Y. */
  y: number
  parsed: ParsedLyricSyllable
}

export type StraightLyricLaneDrawOpts = {
  fontPx: number
  linePx?: number
  stemLength?: number
  /** Match sheet text font (e.g. Academico) — same as VexFlow annotations. */
  fontFamily?: string
  /** CSS numeric weight (400 / 700). */
  fontWeight?: string
  /** Extra stroke width for Bold (Academico has no separate Black face). */
  weightStrokePx?: number
  /** Per-part nudge in lyric-line units; positive moves further from the staff. */
  offsets?: Readonly<Record<string, number>>
  /** Return false to skip a part’s lyrics. */
  partVisible?: (partId: string) => boolean
  /** Vertical dodge step as a multiple of lyric em (default 1). */
  dodgeGapEm?: number
  /** Max left nudge (em) for earlier syllable before stacking (default 1). */
  maxBackshiftEm?: number
  /**
   * Per-onset lyric dx/dy in layout/paint px (same as chord marks).
   * Converted to unit space via {@link sizeScale}.
   */
  markLayouts?: Readonly<Record<string, SheetMarkLayoutOffset>>
  /** Engraving sizeScale — layout px → unit space = layout / sizeScale. */
  sizeScale?: number
  /**
   * Unit-space boxes (e.g. fermatas) that above-staff lyrics must clear by
   * moving further up. Bottom edge is toward the staff (larger Y).
   */
  avoidAboveStaff?: readonly {
    left: number
    right: number
    top: number
    bottom: number
  }[]
}

/**
 * Draw one straight lyric line per voice: above (v1) / below (v2) its staff.
 * Call after VexFlow draw(), before SVG size scale.
 *
 * Simple text only — no backdrop pills. Notes are re-parented above lyrics.
 * Returns laid-out syllables (unit space) for Edit-layout hit targets.
 */
export function drawStraightLyricLanes(
  host: HTMLElement,
  placed: readonly LyricLanePlaced[],
  opts: StraightLyricLaneDrawOpts,
): StraightLyricLaidOut[] {
  const svg = host.querySelector('svg')
  if (!svg) return []
  const fontPx = Math.max(9, Math.round(opts.fontPx))
  const linePx = opts.linePx ?? DEFAULT_LINE_PX
  const stemLength = opts.stemLength ?? 1
  const offsets = opts.offsets ?? {}
  const family = opts.fontFamily?.trim() || 'Academico'
  const fontWeight = opts.fontWeight?.trim() || '400'
  const weightStroke = Math.max(0, opts.weightStrokePx ?? 0)
  const visible = opts.partVisible ?? (() => true)
  const markLayouts = opts.markLayouts
  const sizeScale = Math.max(1e-6, opts.sizeScale ?? 1)
  const ns = 'http://www.w3.org/2000/svg'
  const laidOut: StraightLyricLaidOut[] = []

  const lanes = new Map<string, LaneAgg>()
  for (const p of placed) {
    if (p.voice !== 1 && p.voice !== 2) continue
    const edges = staffEdgeYs(p.note)
    const ink = noteStemInkYs(p.note)
    if (!edges) continue
    const key = `${edges.top}|${p.voice}`
    const cur = lanes.get(key)
    const extreme =
      p.voice === 1 ? (ink?.top ?? edges.top) : (ink?.bot ?? edges.bot)
    if (!cur) {
      lanes.set(key, {
        staffTop: edges.top,
        staffBot: edges.bot,
        voice: p.voice,
        stemExtreme: extreme,
      })
    } else if (p.voice === 1) {
      cur.stemExtreme = Math.min(cur.stemExtreme, extreme)
    } else {
      cur.stemExtreme = Math.max(cur.stemExtreme, extreme)
    }
  }

  const layer = document.createElementNS(ns, 'g')
  layer.setAttribute('class', 'sheet-lyric-layer')
  layer.setAttribute('data-sheet-lyric-layer', '1')

  type LyricHit = {
    placed: LyricLanePlaced
    x: number
    y: number
    side: 'above' | 'below'
    parsed: ParsedLyricSyllable | null
  }
  const sequences = new Map<string, LyricHit[]>()

  for (const p of placed) {
    if (p.voice !== 1 && p.voice !== 2) continue
    if (p.partId && !visible(p.partId)) continue
    const head = noteheadPoint(p.note)
    const edges = staffEdgeYs(p.note)
    if (!head || !edges) continue
    const lane = lanes.get(`${edges.top}|${p.voice}`)
    const side = p.voice === 1 ? 'above' : 'below'
    const nudge = lyricLaneNudgePx(fontPx, offsets[p.partId ?? ''] ?? 0)
    const y = straightLyricLaneY(
      side,
      side === 'above' ? edges.top : edges.bot,
      lane?.stemExtreme ?? null,
      fontPx,
      linePx,
      nudge,
      stemLength,
    )
    // Key by voice+part only — ties/melisma must continue across systems.
    const key = `${p.voice}|${p.partId ?? ''}`
    const list = sequences.get(key) ?? []
    list.push({ placed: p, x: head.x, y, side, parsed: null })
    sequences.set(key, list)
  }

  for (const hits of sequences.values()) {
    hits.sort((a, b) => a.placed.tick - b.placed.tick || a.x - b.x)
    let open = false
    for (const hit of hits) {
      hit.parsed = parseLyricSyllable(hit.placed.lyric, open)
      if (hit.parsed) {
        open =
          hit.parsed.syllabic === 'begin' ||
          hit.parsed.syllabic === 'middle' ||
          hit.parsed.hyphenAfter ||
          hit.parsed.extendAfter
        if (hit.parsed.syllabic === 'end' || hit.parsed.syllabic === 'single') {
          open = hit.parsed.hyphenAfter || hit.parsed.extendAfter
        }
      }
    }

    // Beat-1 syllables: don't spill left of this measure’s barline.
    for (const hit of hits) {
      const text = hit.parsed?.text
      if (!text) continue
      const barX = leftBarlineXForNote(hit.placed.note)
      if (barX == null) continue
      hit.x = clampStraightLyricCenterPastLeftBarline(hit.x, text, fontPx, barX)
    }

    // Dodge horizontal collisions within this part’s straight lane.
    const overlapRows = hits
      .filter((h) => !!h.parsed?.text)
      .map((h) => ({
        x: h.x,
        y: h.y,
        text: h.parsed!.text,
        side: h.side,
        hit: h,
      }))
    resolveStraightLyricLaneOverlaps(overlapRows, {
      fontPx,
      dodgeGapEm: opts.dodgeGapEm,
      maxBackshiftEm: opts.maxBackshiftEm,
    })
    for (const row of overlapRows) {
      // Left-nudge must not push a syllable back over its measure barline.
      const barX = leftBarlineXForNote(row.hit.placed.note)
      const x =
        barX == null
          ? row.x
          : clampStraightLyricCenterPastLeftBarline(
              row.x,
              row.text,
              fontPx,
              barX,
            )
      row.hit.x = x
      row.hit.y = row.y
    }

    // Lift above-staff syllables that collide with near-staff marks (fermata).
    const avoid = opts.avoidAboveStaff
    if (avoid?.length) {
      // Tight hairline — alphabetic baseline is already the ink bottom.
      const gap = SHEET_ABOVE_MARK_LYRIC_GAP_PX
      for (const hit of hits) {
        if (hit.side !== 'above' || !hit.parsed?.text) continue
        const halfW = estimateLyricBackdropWidthPx(hit.parsed.text, fontPx) / 2
        for (const box of avoid) {
          if (hit.x + halfW < box.left || hit.x - halfW > box.right) continue
          // Alphabetic baseline: ink sits *above* y, so y is the lyric bottom.
          hit.y = liftAboveStaffLyricAboveMark(hit.y, box.top, gap)
        }
      }
    }

    // Per-onset user offsets (layout px → unit space). After dodge so moves stick.
    for (const hit of hits) {
      const noteId = hit.placed.sourceNoteId
      if (!noteId || !hit.parsed?.text) continue
      const partId = hit.placed.partId ?? ''
      const fb = lyricMarkFallbackKey(partId, noteId)
      const local = resolveLyricMarkLayout(markLayouts, noteId, fb)
      const dx = (local.dx ?? 0) / sizeScale
      const dy = (local.dy ?? 0) / sizeScale
      if (!dx && !dy) continue
      hit.x += dx
      hit.y += dy
      const barX = leftBarlineXForNote(hit.placed.note)
      if (barX != null) {
        hit.x = clampStraightLyricCenterPastLeftBarline(
          hit.x,
          hit.parsed.text,
          fontPx,
          barX,
        )
      }
    }

    const styleLyricText = (el: SVGTextElement): void => {
      el.setAttribute('text-anchor', 'middle')
      el.setAttribute('fill', SHEET_LYRIC_FILL)
      el.setAttribute('font-size', String(fontPx))
      el.setAttribute('font-weight', fontWeight)
      el.setAttribute('font-style', 'normal')
      el.setAttribute('font-family', `"${family}", Academico, serif`)
      el.style.fontFamily = `"${family}", Academico, serif`
      el.style.fontWeight = fontWeight
      el.style.fontStyle = 'normal'
      el.style.fontStretch = 'normal'
      el.style.fontSynthesis = 'none'
      if (weightStroke > 0) {
        el.classList.add('sheet-lyric-weighted')
        el.style.stroke = SHEET_LYRIC_FILL
        el.style.strokeWidth = String(weightStroke)
        el.style.setProperty('paint-order', 'stroke fill')
        el.style.setProperty('-webkit-text-stroke', '0')
      } else {
        el.style.stroke = 'none'
        el.style.strokeWidth = '0'
        el.style.setProperty('-webkit-text-stroke', '0')
        el.style.setProperty('paint-order', 'normal')
      }
      el.style.setProperty('-webkit-font-smoothing', 'antialiased')
      el.style.setProperty('-moz-osx-font-smoothing', 'grayscale')
    }

    for (let i = 0; i < hits.length; i++) {
      const hit = hits[i]!
      const parsed = hit.parsed
      if (!parsed) continue
      // Pure melisma placeholders (tied continuations) — no glyph; line only.
      if (parsed.syllabic === 'extend') continue

      let nextLyric: LyricHit | null = null
      for (let j = i + 1; j < hits.length; j++) {
        if (hits[j]!.parsed) {
          nextLyric = hits[j]!
          break
        }
      }
      const text = parsed.text
      const extendAfter =
        parsed.extendAfter || nextLyric?.parsed?.syllabic === 'extend'
      // No next syllable → keep the continuation dash on this element.
      const displayText =
        parsed.hyphenAfter && !nextLyric
          ? text
            ? `${text}-`
            : '-'
          : text
      let textEl: SVGTextElement | null = null
      if (displayText) {
        textEl = document.createElementNS(ns, 'text')
        textEl.setAttribute('class', 'sheet-lyric-lane')
        textEl.setAttribute('data-sheet-lyric-lane', hit.side)
        textEl.setAttribute('data-sheet-lyric-syllabic', parsed.syllabic)
        if (hit.placed.sourceNoteId) {
          textEl.setAttribute('data-source-note-id', hit.placed.sourceNoteId)
        }
        if (hit.placed.partId) {
          textEl.setAttribute('data-part-id', hit.placed.partId)
        }
        textEl.setAttribute('x', String(hit.x))
        textEl.setAttribute('y', String(hit.y))
        textEl.setAttribute(
          'dominant-baseline',
          hit.side === 'above' ? 'alphabetic' : 'hanging',
        )
        styleLyricText(textEl)
        textEl.textContent = displayText
        layer.appendChild(textEl)
      }
      if (parsed.text && hit.placed.sourceNoteId) {
        const partId = hit.placed.partId ?? ''
        laidOut.push({
          sourceNoteId: hit.placed.sourceNoteId,
          partId,
          fallbackKey: lyricMarkFallbackKey(partId, hit.placed.sourceNoteId),
          tick: hit.placed.tick,
          side: hit.side,
          text: parsed.text,
          x: hit.x,
          y: hit.y,
          parsed: extendAfter && !parsed.extendAfter
            ? { ...parsed, extendAfter: true }
            : parsed,
        })
      }

      if (parsed.hyphenAfter && nextLyric && nextLyric.parsed?.syllabic !== 'extend') {
        const dashX = lyricHyphenCenterX(
          hit.x,
          text,
          nextLyric.x,
          nextLyric.parsed?.text ?? '',
          fontPx,
          estimateLyricBackdropWidthPx,
        )
        if (dashX != null) {
          const dash = document.createElementNS(ns, 'text')
          dash.setAttribute('class', 'sheet-lyric-hyphen')
          dash.setAttribute('data-sheet-lyric-hyphen', hit.side)
          dash.setAttribute('x', String(dashX))
          dash.setAttribute('y', String(hit.y))
          dash.setAttribute(
            'dominant-baseline',
            hit.side === 'above' ? 'alphabetic' : 'hanging',
          )
          styleLyricText(dash)
          dash.textContent = '-'
          layer.appendChild(dash)
        } else if (textEl && text && textEl.textContent === text) {
          // Gap too tight — fall back to dash on the first syllable.
          textEl.textContent = `${text}-`
        }
      }

      // Melisma line through all tied notes (never "_" glyphs). Span each
      // notehead (not just the tie gap), and continue across systems.
      if (extendAfter) {
        const chain: LyricHit[] = []
        for (let j = i + 1; j < hits.length; j++) {
          const n = hits[j]!
          if (!n.parsed) continue
          if (n.parsed.syllabic === 'extend') {
            chain.push(n)
            continue
          }
          break
        }
        if (!chain.length && nextLyric) chain.push(nextLyric)
        if (chain.length) {
          const noteRightX = (h: LyricHit): number => {
            try {
              const bb = h.placed.note.getBoundingBox?.()
              if (bb && Number.isFinite(bb.getW()) && bb.getW() > 0) {
                return bb.getX() + bb.getW()
              }
            } catch {
              /* fall through */
            }
            return h.x + Math.max(5, fontPx * 0.45)
          }
          const staffTopOf = (h: LyricHit): number =>
            staffEdgeYs(h.placed.note)?.top ?? h.y
          const lineYFor = (h: LyricHit): number =>
            h.side === 'above'
              ? h.y - Math.round(fontPx * 0.15)
              : h.y + Math.round(fontPx * 0.55)
          const appendLine = (x1: number, x2: number, y: number, side: 'above' | 'below') => {
            if (!(x2 > x1 + 4)) return
            const line = document.createElementNS(ns, 'line')
            line.setAttribute('class', 'sheet-lyric-extender')
            line.setAttribute('data-sheet-lyric-extender', side)
            line.setAttribute('x1', String(x1))
            line.setAttribute('x2', String(x2))
            line.setAttribute('y1', String(y))
            line.setAttribute('y2', String(y))
            line.setAttribute('stroke', SHEET_LYRIC_FILL)
            line.setAttribute('stroke-width', String(Math.max(1, fontPx * 0.08)))
            line.setAttribute('fill', 'none')
            layer.appendChild(line)
          }

          // Segment 1: syllable → through last tied note on this system.
          const startTop = staffTopOf(hit)
          let seg = chain.filter((h) => Math.abs(staffTopOf(h) - startTop) < 1)
          if (!seg.length) seg = [chain[0]!]
          const fromX =
            text.length > 0
              ? hit.x + estimateLyricBackdropWidthPx(text, fontPx) / 2 + 1
              : hit.x
          appendLine(fromX, noteRightX(seg[seg.length - 1]!), lineYFor(hit), hit.side)

          // Later systems: left of first tied note → through last on that staff.
          const seen = new Set<number>([startTop])
          for (const h of chain) {
            const top = staffTopOf(h)
            if (seen.has(top)) continue
            seen.add(top)
            const onStaff = chain.filter((c) => Math.abs(staffTopOf(c) - top) < 1)
            if (!onStaff.length) continue
            const first = onStaff[0]!
            const last = onStaff[onStaff.length - 1]!
            const left = first.x - Math.max(4, fontPx * 0.35)
            appendLine(left, noteRightX(last), lineYFor(first), first.side)
          }
        }
      }
    }
  }

  if (layer.childNodes.length) {
    // Lyrics under notes: insert before first note group when possible.
    const firstNote = svg.querySelector(
      'g.vf-stavenote, g[class*="stavenote"]',
    )
    if (firstNote?.parentNode === svg) {
      svg.insertBefore(layer, firstNote)
    } else {
      svg.appendChild(layer)
      raiseSheetNoteLayers(svg)
    }
  }
  return laidOut
}
