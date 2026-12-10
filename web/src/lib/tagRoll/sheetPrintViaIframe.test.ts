/**
 * @vitest-environment happy-dom
 */
import { describe, expect, it, vi } from 'vitest'
import { createEmptyTagRollProject } from './normalize'

vi.mock('./sheetScoreExport', () => ({
  buildSheetPrintPageImages: vi.fn(async () => [
    {
      dataUrl:
        'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      widthIn: 8.5,
      heightIn: 11,
    },
  ]),
}))

describe('printDomViaIframe', () => {
  it('prints raster page images in a full-size iframe (not a live SVG clone)', async () => {
    const { buildSheetPrintPageImages } = await import('./sheetScoreExport')
    const { printDomViaIframe } = await import('./sheetPrintViaIframe')

    const project = createEmptyTagRollProject()
    await printDomViaIframe(null, {
      project,
      pageWidthIn: 8.5,
      pageHeightIn: 11,
    })

    expect(buildSheetPrintPageImages).toHaveBeenCalledWith(
      project,
      expect.objectContaining({}),
    )

    const frame = document.getElementById(
      'tag-roll-sheet-print-frame',
    ) as HTMLIFrameElement
    expect(frame).toBeTruthy()
    expect(Number.parseInt(frame.style.width, 10)).toBeGreaterThan(100)
    expect(frame.style.left).toBe('-10000px')

    const img = frame.contentDocument?.querySelector(
      'img.sheet-print-page',
    ) as HTMLImageElement | null
    expect(img?.getAttribute('src') || img?.src).toMatch(/^data:image\/png/)
  })
})
