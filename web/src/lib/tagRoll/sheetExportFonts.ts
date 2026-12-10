/**
 * Embed VexFlow SMuFL / text fonts into an SVG so offscreen rasterization and
 * PDF export keep noteheads, clefs, lyrics, and chord labels (V5 draws glyphs
 * as <text>).
 */
import { Font } from 'vexflow'
import {
  normalizeSheetMusicFont,
  normalizeSheetTextFont,
  vexMusicFontName,
  vexTextFontName,
} from './sheetFonts'
import {
  configureSheetFontHost,
  sheetTextFontBoldWoffUrl,
} from './sheetFontAssets'
import type { TagRollProject } from './types'

const SVG_NS = 'http://www.w3.org/2000/svg'
const dataUrlCache = new Map<string, Promise<string | null>>()

function arrayBufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf)
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(binary)
}

async function fetchUrlDataUrl(url: string): Promise<string | null> {
  const res = await fetch(url)
  if (!res.ok) {
    throw new Error(`Failed to load sheet font (${res.status})`)
  }
  const buf = await res.arrayBuffer()
  const mime = url.toLowerCase().includes('.otf') ? 'font/otf' : 'font/woff2'
  return `data:${mime};charset=utf-8;base64,${arrayBufferToBase64(buf)}`
}

async function fetchFontDataUrl(fontName: string): Promise<string | null> {
  configureSheetFontHost()
  const url = Font.getURLForFont(fontName)
  if (!url) return null
  return fetchUrlDataUrl(url)
}

function fontDataUrl(cacheKey: string, loader: () => Promise<string | null>): Promise<string | null> {
  let pending = dataUrlCache.get(cacheKey)
  if (!pending) {
    pending = loader().catch((err) => {
      dataUrlCache.delete(cacheKey)
      throw err
    })
    dataUrlCache.set(cacheKey, pending)
  }
  return pending
}

/** Font families used by the engraved sheet for this project. */
export function sheetExportFontNames(project: TagRollProject): string[] {
  const music = vexMusicFontName(normalizeSheetMusicFont(project.view.sheetMusicFont))
  const text = vexTextFontName(normalizeSheetTextFont(project.view.sheetTextFont))
  // Academico is VexFlow’s default lyric/text face even when music font differs.
  return [...new Set([music, text, 'Academico'])]
}

function fontFaceRule(
  family: string,
  src: string,
  weight: string,
): string {
  const safe = family.replace(/'/g, "\\'")
  const format = src.includes('font/otf') ? 'opentype' : 'woff2'
  return `@font-face{font-family:'${safe}';src:url(${JSON.stringify(src)}) format('${format}');font-style:normal;font-weight:${weight};font-display:block;}`
}

/**
 * Inject `@font-face` rules (base64 woff2) into the SVG so a serialized
 * SVG→Image rasterization can resolve SMuFL glyphs and Format text (incl. bold).
 */
export async function injectSheetExportFonts(
  svg: SVGSVGElement,
  project: TagRollProject,
): Promise<void> {
  svg.querySelector('[data-sheet-export-fonts]')?.remove()
  const rules: string[] = []
  for (const name of sheetExportFontNames(project)) {
    const src = await fontDataUrl(`face:${name}:400`, () => fetchFontDataUrl(name))
    if (!src) continue
    rules.push(fontFaceRule(name, src, '400'))
    const boldUrl = sheetTextFontBoldWoffUrl(name)
    if (boldUrl) {
      try {
        const boldSrc = await fontDataUrl(`url:${boldUrl}`, () => fetchUrlDataUrl(boldUrl))
        if (boldSrc) rules.push(fontFaceRule(name, boldSrc, '700'))
      } catch {
        /* regular face still usable */
      }
    }
  }
  if (!rules.length) return
  const defs = document.createElementNS(SVG_NS, 'defs')
  defs.setAttribute('data-sheet-export-fonts', '1')
  const style = document.createElementNS(SVG_NS, 'style')
  style.setAttribute('type', 'text/css')
  style.textContent = rules.join('\n')
  defs.appendChild(style)
  svg.insertBefore(defs, svg.firstChild)
}

/** Test helper — clear cached font data URLs. */
export function clearSheetExportFontCache(): void {
  dataUrlCache.clear()
}
