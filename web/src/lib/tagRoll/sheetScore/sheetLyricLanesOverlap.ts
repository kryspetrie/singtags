/**
 * Straight lyric syllable boxes and overlap / barline resolution.
 */
import type { StaveNote } from 'vexflow'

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
