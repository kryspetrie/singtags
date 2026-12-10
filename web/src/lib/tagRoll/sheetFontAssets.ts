/**
 * Local Tag Studio sheet fonts under public/tag-studio/sheet-fonts/
 * (mirrors VexFlow Font.FILES paths so Font.HOST_URL can point here).
 */
import { Font as VexFont } from 'vexflow'
import {
  normalizeSheetTextFont,
  vexTextFontName,
} from './sheetFonts'
import type { TagRollSheetTextFont } from './types'

const CDN_HOST = 'https://cdn.jsdelivr.net/npm/@vexflow-fonts/'

/** Absolute or root-relative URL for a file under Vite `public/`. */
export function publicAssetUrl(relPath: string): string {
  const base = import.meta.env.BASE_URL || '/'
  const prefix = base.endsWith('/') ? base : `${base}/`
  return `${prefix}${relPath.replace(/^\//, '')}`
}

/** Local HOST_URL equivalent of VexFlow’s CDN font root (trailing slash). */
export function sheetFontHostUrl(): string {
  return publicAssetUrl('tag-studio/sheet-fonts/')
}

/**
 * Point VexFlow at bundled fonts so screen engraving does not hit the CDN.
 * Safe to call multiple times.
 */
export function configureSheetFontHost(): void {
  const local = sheetFontHostUrl()
  if (VexFont.HOST_URL === local) return
  VexFont.HOST_URL = local
}

const textFacesReady = new Map<string, Promise<void>>()

async function loadCssFace(
  family: string,
  src: string,
  weight: string,
): Promise<void> {
  if (typeof FontFace === 'undefined' || typeof document === 'undefined') return
  try {
    const face = new FontFace(family, `url("${src}")`, {
      style: 'normal',
      weight,
      display: 'block',
    })
    await face.load()
    document.fonts.add(face)
  } catch {
    /* missing asset / happy-dom */
  }
}

/**
 * Register Format text-font faces as document FontFaces so HTML overlays
 * (chords, title, expr) and SVG lyric weight resolve the same face as VexFlow.
 * Academico also loads Bold (700) — the only text face we ship with a bold file.
 */
export function ensureSheetTextCssFontFaces(
  textFont: TagRollSheetTextFont | unknown = 'academico',
): Promise<void> {
  const id = normalizeSheetTextFont(textFont)
  let pending = textFacesReady.get(id)
  if (!pending) {
    pending = (async () => {
      configureSheetFontHost()
      const family = vexTextFontName(id)
      const regularUrl = VexFont.getURLForFont(family)
      if (regularUrl) await loadCssFace(family, regularUrl, '400')
      // Always ensure Academico regular+bold for lyric fallbacks / default.
      if (family !== 'Academico') {
        const academicoUrl = VexFont.getURLForFont('Academico')
        if (academicoUrl) await loadCssFace('Academico', academicoUrl, '400')
      }
      await loadCssFace(
        'Academico',
        sheetFontFileUrl('academico/academico-bold.woff2'),
        '700',
      )
    })()
    textFacesReady.set(id, pending)
  }
  return pending
}

/**
 * Register Academico regular + bold as document FontFaces so SVG lyric
 * `font-weight: 500/700` resolves (VexFlow only loads the regular face for engraving).
 */
export function ensureAcademicoCssFontFaces(): Promise<void> {
  return ensureSheetTextCssFontFaces('academico')
}

/** @internal test helper */
export function resetAcademicoCssFontFacesForTests(): void {
  textFacesReady.clear()
}

/** Resolve a VexFlow Font.FILES-relative path (e.g. bravura/bravura.woff2). */
export function sheetFontFileUrl(relPath: string): string {
  return `${sheetFontHostUrl()}${relPath.replace(/^\//, '')}`
}

/**
 * OTF siblings of Font.FILES woff2 entries (for opentype.js vector outlining).
 * Returns null when we have no local OTF for that family.
 */
export function sheetFontOtfRelPath(family: string): string | null {
  const woff = VexFont.FILES[family as keyof typeof VexFont.FILES]
  if (typeof woff !== 'string') return null
  if (woff.endsWith('.woff2')) return woff.replace(/\.woff2$/i, '.otf')
  if (woff.endsWith('.otf')) return woff
  return null
}

export function sheetFontOtfUrl(family: string): string | null {
  const rel = sheetFontOtfRelPath(family)
  return rel ? sheetFontFileUrl(rel) : null
}

/** Local woff2 for Academico Bold (not in VexFlow Font.FILES). */
export function sheetTextFontBoldWoffUrl(family: string): string | null {
  if (family === 'Academico') {
    return sheetFontFileUrl('academico/academico-bold.woff2')
  }
  return null
}

/** @internal test helper — restore CDN host. */
export function resetSheetFontHostForTests(): void {
  VexFont.HOST_URL = CDN_HOST
}
