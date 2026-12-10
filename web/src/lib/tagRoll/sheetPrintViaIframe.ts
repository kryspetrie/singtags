/**
 * Print the engraved sheet via an iframe of page bitmaps.
 *
 * Live DOM clones fail for VexFlow SMuFL: noteheads are SVG <text> that need
 * Bravura FontFace in the print document (CSS zoom / 0×0 iframes made this worse).
 * Raster PDF already solves this with injectSheetExportFonts → canvas; Print uses
 * that same pipeline and prints <img> pages (glyphs are pixels, not fonts).
 */
import {
  buildSheetPrintPageImages,
  type SheetExportOptions,
} from './sheetScoreExport'
import type { TagRollProject } from './types'

const FRAME_ID = 'tag-roll-sheet-print-frame'

function printPageCss(pageWidthIn: number, pageHeightIn: number): string {
  return `
html, body {
  margin: 0 !important;
  padding: 0 !important;
  background: #fff !important;
}
body {
  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;
}
@page {
  size: ${pageWidthIn}in ${pageHeightIn}in;
  margin: 0;
}
img.sheet-print-page {
  display: block;
  width: ${pageWidthIn}in;
  height: ${pageHeightIn}in;
  max-width: 100%;
  page-break-after: always;
  break-after: page;
}
img.sheet-print-page:last-child {
  page-break-after: auto;
  break-after: auto;
}
`
}

function waitForImages(doc: Document): Promise<void> {
  const imgs = [...doc.images]
  if (!imgs.length) return Promise.resolve()
  return Promise.all(
    imgs.map(
      (img) =>
        new Promise<void>((resolve) => {
          if (img.complete) {
            resolve()
            return
          }
          // happy-dom / some engines never fire load for data: URLs
          if ((img.getAttribute('src') || img.src).startsWith('data:')) {
            resolve()
            return
          }
          const done = () => resolve()
          img.onload = done
          img.onerror = done
        }),
    ),
  ).then(() => undefined)
}

function waitForPaint(win: Window): Promise<void> {
  return new Promise((resolve) => {
    win.requestAnimationFrame(() => {
      win.requestAnimationFrame(() => resolve())
    })
  })
}

export type PrintDomViaIframeOpts = {
  project: TagRollProject
  pageWidthIn?: number
  pageHeightIn?: number
  detectSegments?: SheetExportOptions['detectSegments']
}

/**
 * Rasterize the sheet (same path as PDF export) into an off-screen iframe and
 * print that document only. `source` is unused (kept for call-site compatibility).
 */
export async function printDomViaIframe(
  _source: HTMLElement | null,
  opts: PrintDomViaIframeOpts,
): Promise<void> {
  const pageWidthIn = opts.pageWidthIn ?? opts.project.view.sheetPageWidthIn ?? 8.5
  const pageHeightIn = opts.pageHeightIn ?? opts.project.view.sheetPageHeightIn ?? 11

  const pages = await buildSheetPrintPageImages(opts.project, {
    detectSegments: opts.detectSegments,
  })

  document.getElementById(FRAME_ID)?.remove()

  const iframe = document.createElement('iframe')
  iframe.id = FRAME_ID
  iframe.setAttribute('title', 'Sheet print')
  iframe.setAttribute(
    'style',
    [
      'position:fixed',
      'left:-10000px',
      'top:0',
      `width:${Math.ceil(pageWidthIn * 96)}px`,
      `height:${Math.ceil(pageHeightIn * 96)}px`,
      'border:0',
      'pointer-events:none',
    ].join(';'),
  )
  document.body.appendChild(iframe)

  const doc = iframe.contentDocument
  const win = iframe.contentWindow
  if (!doc || !win) {
    iframe.remove()
    return
  }

  const imgs = pages
    .map(
      (pg) =>
        `<img class="sheet-print-page" alt="" width="${Math.round(pg.widthIn * 96)}" height="${Math.round(pg.heightIn * 96)}" src="${pg.dataUrl}" />`,
    )
    .join('\n')

  doc.open()
  doc.write(
    `<!DOCTYPE html><html><head><meta charset="utf-8" /><style>${printPageCss(
      pageWidthIn,
      pageHeightIn,
    )}</style></head><body>${imgs}</body></html>`,
  )
  doc.close()

  const cleanup = () => {
    win.removeEventListener('afterprint', cleanup)
    window.setTimeout(() => iframe.remove(), 800)
  }
  win.addEventListener('afterprint', cleanup)

  try {
    await waitForImages(doc)
    await waitForPaint(win)
    win.focus()
    win.print()
  } catch {
    cleanup()
  }
}
