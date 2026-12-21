/**
 * Straight horizontal lyric lanes for TTBB sheet:
 * voice 1 above its staff, voice 2 below — fixed Y (no pitch jumps).
 * Also hosts legacy Annotation textLine helpers for non-straight mode.
 */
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
import {
  estimateLyricBackdropWidthPx,
  leftBarlineXForNote,
  clampStraightLyricCenterPastLeftBarline,
  resolveStraightLyricLaneOverlaps,
} from './sheetLyricLanesOverlap'
import {
  DEFAULT_LINE_PX,
  lyricLaneNudgePx,
  liftAboveStaffLyricAboveMark,
  noteStemInkYs,
  staffEdgeYs,
  straightLyricLaneY,
} from './sheetLyricLanesLayout'

export type LyricLanePlaced = OverlayPlaced & {
  lyric?: string
  voice?: 1 | 2
  partId?: string
}

/** Engraved lyric fill — match notehead ink (not muted grey). */
export const SHEET_LYRIC_FILL = '#1a1a1a'

/** Hairline between above-staff lyric baseline and a mark’s optical top. */
export const SHEET_ABOVE_MARK_LYRIC_GAP_PX = 1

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


export {
  estimateLyricBackdropWidthPx,
  lyricBackdropBox,
  straightLyricSyllableBox,
  leftBarlineXForNote,
  clampStraightLyricCenterPastLeftBarline,
  resolveStraightLyricLaneOverlaps,
  type StraightLyricOverlapOpts,
} from './sheetLyricLanesOverlap'

export {
  lyricTextLineForVoice,
  lyricLaneClearancePx,
  lyricStemPadPx,
  lyricLaneNudgePx,
  straightLyricAboveExtentPx,
  isSheetLyricPartVisible,
  maxStraightLyricAboveExtentPx,
  straightLyricStaveGapExtra,
  sheetLyricSystemPads,
  sheetChordGapAboveStaffPx,
  staveGapSpaces,
  staffEdgeYs,
  noteStemInkYs,
  liftAboveStaffLyricAboveMark,
  straightLyricLaneY,
} from './sheetLyricLanesLayout'
