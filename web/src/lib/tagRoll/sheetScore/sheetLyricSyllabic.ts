/**
 * Lyric syllabic roles and melisma extenders from Tag Studio syllable text.
 *
 * Conventions (common in the roll editor):
 * - trailing `-` → syllable continues (begin / middle); dash drawn between syllables
 * - `_` / `—` / `~` alone → extender only (no new text; melisma line)
 * - otherwise → single or end (end if previous was open)
 */

export type LyricSyllabic = 'single' | 'begin' | 'middle' | 'end' | 'extend'

export type ParsedLyricSyllable = {
  /** Display text (hyphen stripped; empty for pure extenders). */
  text: string
  syllabic: LyricSyllabic
  /** Draw a melisma / extender line after this syllable. */
  extendAfter: boolean
  /**
   * Trailing `-` word continuation: place a dash midway to the next lyric
   * element, or keep `-` on this syllable when there is no next.
   */
  hyphenAfter: boolean
}

/** True when the raw lyric is only an extender token. */
export function isLyricExtenderToken(raw: string): boolean {
  const t = raw.trim()
  return t === '_' || t === '__' || t === '—' || t === '–' || t === '~' || t === '~~'
}

/**
 * Parse one onset's lyric in sequence context.
 * @param prevOpen - previous syllable left a hyphenated word open
 */
export function parseLyricSyllable(
  raw: string | undefined | null,
  prevOpen: boolean,
): ParsedLyricSyllable | null {
  if (raw == null) return null
  const trimmed = raw.trim()
  if (!trimmed) return null
  if (isLyricExtenderToken(trimmed)) {
    return {
      text: '',
      syllabic: 'extend',
      extendAfter: true,
      hyphenAfter: false,
    }
  }
  const continues = /[-–—]$/.test(trimmed)
  const text = continues ? trimmed.replace(/[-–—]+$/, '').trim() : trimmed
  if (!text && continues) {
    // Bare "-" — treat as hyphen continuation with no syllable text.
    return {
      text: '',
      syllabic: prevOpen ? 'middle' : 'begin',
      extendAfter: false,
      hyphenAfter: true,
    }
  }
  if (continues) {
    return {
      text,
      syllabic: prevOpen ? 'middle' : 'begin',
      extendAfter: false,
      hyphenAfter: true,
    }
  }
  if (prevOpen) {
    return {
      text,
      syllabic: 'end',
      extendAfter: false,
      hyphenAfter: false,
    }
  }
  return {
    text,
    syllabic: 'single',
    extendAfter: false,
    hyphenAfter: false,
  }
}

/** MusicXML `<syllabic>` value; omit for pure extend. */
export function musicXmlSyllabicName(s: LyricSyllabic): string | null {
  if (s === 'extend') return null
  return s
}

/**
 * Center X for a hyphen between two centered syllables’ ink edges.
 * Returns null when the gap is too tight to place a mid-dash.
 */
export function lyricHyphenCenterX(
  fromCenterX: number,
  fromText: string,
  toCenterX: number,
  toText: string,
  fontPx: number,
  estimateWidthPx: (text: string, fontPx: number) => number,
): number | null {
  const fromRight =
    fromText.length > 0
      ? fromCenterX + estimateWidthPx(fromText, fontPx) / 2
      : fromCenterX
  const toLeft =
    toText.length > 0
      ? toCenterX - estimateWidthPx(toText, fontPx) / 2
      : toCenterX
  if (!(toLeft > fromRight + 1)) return null
  return (fromRight + toLeft) / 2
}
