/**
 * VexFlow SMuFL / text font presets for Tag Studio sheet view.
 * Screen overlays, SVG export, and print/PDF raster must all use these helpers
 * so Format → Text font stays consistent.
 */
import type { TagRollSheetMusicFont, TagRollSheetTextFont } from './types'

export const SHEET_MUSIC_FONT_CHOICES: { id: TagRollSheetMusicFont; label: string; vex: string }[] =
  [
    { id: 'bravura', label: 'Bravura', vex: 'Bravura' },
    { id: 'petaluma', label: 'Petaluma', vex: 'Petaluma' },
    { id: 'leland', label: 'Leland', vex: 'Leland' },
    { id: 'finale-maestro', label: 'Finale Maestro', vex: 'Finale Maestro' },
  ]

export const SHEET_TEXT_FONT_CHOICES: { id: TagRollSheetTextFont; label: string; vex: string }[] =
  [
    { id: 'academico', label: 'Academico', vex: 'Academico' },
    { id: 'petaluma-text', label: 'Petaluma Text', vex: 'Petaluma Text' },
    { id: 'leland-text', label: 'Leland Text', vex: 'Leland Text' },
    { id: 'roboto-slab', label: 'Roboto Slab', vex: 'Roboto Slab' },
    { id: 'finale-maestro-text', label: 'Finale Maestro Text', vex: 'Finale Maestro Text' },
  ]

/** Serif fallbacks after the Format text face (system fonts for canvas / HTML). */
const SHEET_TEXT_FALLBACK_STACK = 'Georgia, "Times New Roman", Times, serif'

export function normalizeSheetMusicFont(v: unknown): TagRollSheetMusicFont {
  // Legacy Gonville removed from the picker — map to Bravura.
  if (v === 'gonville') return 'bravura'
  const ids = new Set(SHEET_MUSIC_FONT_CHOICES.map((c) => c.id))
  return typeof v === 'string' && ids.has(v as TagRollSheetMusicFont)
    ? (v as TagRollSheetMusicFont)
    : 'bravura'
}

export function normalizeSheetTextFont(v: unknown): TagRollSheetTextFont {
  const ids = new Set(SHEET_TEXT_FONT_CHOICES.map((c) => c.id))
  return typeof v === 'string' && ids.has(v as TagRollSheetTextFont)
    ? (v as TagRollSheetTextFont)
    : 'academico'
}

export function vexMusicFontName(id: TagRollSheetMusicFont): string {
  return SHEET_MUSIC_FONT_CHOICES.find((c) => c.id === id)?.vex ?? 'Bravura'
}

export function vexTextFontName(id: TagRollSheetTextFont): string {
  return SHEET_TEXT_FONT_CHOICES.find((c) => c.id === id)?.vex ?? 'Academico'
}

/** Reverse of {@link vexTextFontName} (unknown Vex names → academico). */
export function sheetTextFontIdFromVexName(vex: string): TagRollSheetTextFont {
  const hit = SHEET_TEXT_FONT_CHOICES.find((c) => c.vex === vex)
  return hit?.id ?? 'academico'
}

/** CSS-quoted VexFlow family name (`Roboto Slab` → `"Roboto Slab"`). */
export function quoteCssFontFamily(name: string): string {
  const t = name.trim()
  if (!t) return 'serif'
  if (/^[a-zA-Z0-9-]+$/.test(t)) return t
  return `"${t.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`
}

/**
 * CSS `font-family` stack for Format → Text font (chords, title, credits, marks).
 * Prefer the Vex face; fall back to Georgia so canvas/print still render.
 */
export function sheetTextFontCssStack(
  id: TagRollSheetTextFont | unknown,
): string {
  const name = vexTextFontName(normalizeSheetTextFont(id))
  return `${quoteCssFontFamily(name)}, ${SHEET_TEXT_FALLBACK_STACK}`
}

/**
 * Chord / mark label weight matching on-screen `.chord-mark-label`.
 * Detected span marks use a slightly lighter weight; everything else is bold.
 */
export function sheetChordLabelFontWeight(
  variant: 'sketch' | 'detected',
  markStyle: 'off' | 'span' | 'boxed',
): string {
  if (variant === 'detected' && markStyle !== 'boxed') return '650'
  return '700'
}
