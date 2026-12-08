/**
 * Straight horizontal lyric lanes for TTBB sheet:
 * voice 1 above its staff, voice 2 below — fixed Y (no pitch jumps).
 * Also hosts legacy Annotation textLine helpers for non-straight mode.
 */
import type { StaveNote } from 'vexflow'
import type { TagRollViewPrefs } from '../types'
import { noteheadPoint, type OverlayPlaced } from './sheetScoreOverlays'
import {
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
 * Extra staff-spaces so lead (below upper) + bari (above lower) both clear
 * stems in the shared inter-staff white space. Lyric presets already open the
 * gap; this only adds what stem-cleared lanes still need.
 */
export function straightLyricStaveGapExtra(
  fontPx: number,
  linePx = DEFAULT_LINE_PX,
  stemLength = 1,
): number {
  const lp = Math.max(8, linePx)
  const oneLane =
    (lyricLaneClearancePx(fontPx, lp, stemLength) + Math.max(9, fontPx) * 0.85) / lp
  return Math.max(1.5, Math.round((oneLane * 2 + 0.6 - 9) * 10) / 10)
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
    view.sheetLyricSize ?? 11,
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

/** Top-to-top stave spacing in staff-spaces (× stave.space px). */
const SPACE_BETWEEN_STAVES_TIGHT = 5
const SPACE_BETWEEN_STAVES = 6.5
const SPACE_BETWEEN_STAVES_WIDE = 9
/** Room for stem-cleared lyric lanes in the white space between staves. */
const SPACE_BETWEEN_STAVES_LYRICS_TIGHT = 10.5
const SPACE_BETWEEN_STAVES_LYRICS = 12.5
const SPACE_BETWEEN_STAVES_LYRICS_WIDE = 16.5

/**
 * Base top-to-top stave gap. With lyrics on, use the wider lyric presets so
 * below-upper + above-lower syllables fit without eating noteheads/stems.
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
  return Math.max(3.5, Math.round(base * Math.max(0.4, Math.min(2.8, fine)) * 10) / 10)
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

/**
 * Draw one straight lyric line per voice: above (v1) / below (v2) its staff.
 * Call after VexFlow draw(), before SVG size scale.
 *
 * Simple text only — no backdrop pills. Notes are re-parented above lyrics.
 */
export function drawStraightLyricLanes(
  host: HTMLElement,
  placed: readonly LyricLanePlaced[],
  opts: {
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
  },
): void {
  const svg = host.querySelector('svg')
  if (!svg) return
  const fontPx = Math.max(9, Math.round(opts.fontPx))
  const linePx = opts.linePx ?? DEFAULT_LINE_PX
  const stemLength = opts.stemLength ?? 1
  const offsets = opts.offsets ?? {}
  const family = opts.fontFamily?.trim() || 'Academico'
  const fontWeight = opts.fontWeight?.trim() || '400'
  const weightStroke = Math.max(0, opts.weightStrokePx ?? 0)
  const visible = opts.partVisible ?? (() => true)
  const ns = 'http://www.w3.org/2000/svg'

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
    const key = `${edges.top}|${p.voice}|${p.partId ?? ''}`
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
          hit.parsed.extendAfter
        if (hit.parsed.syllabic === 'end' || hit.parsed.syllabic === 'single') {
          open = hit.parsed.extendAfter
        }
      }
    }

    for (let i = 0; i < hits.length; i++) {
      const hit = hits[i]!
      const parsed = hit.parsed
      if (!parsed) continue
      const text = parsed.text
      if (text) {
        const el = document.createElementNS(ns, 'text')
        el.setAttribute('class', 'sheet-lyric-lane')
        el.setAttribute('data-sheet-lyric-lane', hit.side)
        el.setAttribute('data-sheet-lyric-syllabic', parsed.syllabic)
        el.setAttribute('x', String(hit.x))
        el.setAttribute('y', String(hit.y))
        el.setAttribute('text-anchor', 'middle')
        // Above: alphabetic (baseline near staff). Below: hanging (top near staff).
        el.setAttribute(
          'dominant-baseline',
          hit.side === 'above' ? 'alphabetic' : 'hanging',
        )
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
        el.textContent = text
        layer.appendChild(el)
      }

      if (parsed.extendAfter && i + 1 < hits.length) {
        const next = hits[i + 1]!
        const fromX =
          text.length > 0
            ? hit.x + estimateLyricBackdropWidthPx(text, fontPx) / 2 + 1
            : hit.x
        const toX = next.x - (next.parsed?.text
          ? estimateLyricBackdropWidthPx(next.parsed.text, fontPx) / 2 + 1
          : 0)
        if (toX > fromX + 4) {
          const lineY =
            hit.side === 'above'
              ? hit.y - Math.round(fontPx * 0.15)
              : hit.y + Math.round(fontPx * 0.55)
          const line = document.createElementNS(ns, 'line')
          line.setAttribute('class', 'sheet-lyric-extender')
          line.setAttribute('data-sheet-lyric-extender', hit.side)
          line.setAttribute('x1', String(fromX))
          line.setAttribute('x2', String(toX))
          line.setAttribute('y1', String(lineY))
          line.setAttribute('y2', String(lineY))
          line.setAttribute('stroke', SHEET_LYRIC_FILL)
          line.setAttribute('stroke-width', String(Math.max(1, fontPx * 0.08)))
          line.setAttribute('fill', 'none')
          layer.appendChild(line)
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
}
