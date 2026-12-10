/**
 * @vitest-environment happy-dom
 *
 * Regression: VexFlow rest getBoundingBox() can span the whole score; Edit
 * layout must not paint measure-wide green hit boxes (Sweet Sweet Roses).
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { normalizeTagRollProject } from './normalize'
import { REST_HIT_HALF_H, REST_HIT_HALF_W } from './sheetRestMarks'
import { ensureVexFonts, renderVexSheetScore } from './sheetScore/renderVexScore'

describe('restLaidOut hit geometry (90007)', () => {
  it('keeps rest hit boxes glyph-sized, not measure-wide', async () => {
    const raw = JSON.parse(
      readFileSync(
        resolve(__dirname, '../../../public/tag-studio/polecat-mixed-seeds/90007.json'),
        'utf8',
      ),
    )
    const p = normalizeTagRollProject(raw)
    await ensureVexFonts()
    const host = document.createElement('div')
    document.body.appendChild(host)
    const layout = await renderVexSheetScore({
      host,
      project: p,
      pxPerBeat: p.view.sheetZoom || 40,
      showLyrics: true,
      straightLyrics: true,
      sheetLayout: 'continuous',
    })
    expect(layout.restLaidOut.length).toBeGreaterThan(0)
    for (const r of layout.restLaidOut) {
      expect(r.halfW).toBe(REST_HIT_HALF_W)
      expect(r.halfH).toBe(REST_HIT_HALF_H)
      expect(r.halfW).toBeLessThan(20)
      expect(r.halfH).toBeLessThan(20)
    }
  }, 30_000)
})

describe('collectRestLaidOut bbox guard', () => {
  it('ignores measure-wide VexFlow bboxes and uses head position', async () => {
    const { collectRestLaidOut } = await import('./sheetRestMarks')
    const laid = collectRestLaidOut([
      {
        tick: 0,
        partId: 'lead',
        restKey: 'rest:lead:0:480',
        durationTicks: 480,
        restDegree: 30,
        note: {
          isRest: () => true,
          getAbsoluteX: () => 120,
          getYs: () => [200],
          getBoundingBox: () => ({
            getX: () => 0,
            getY: () => 0,
            getW: () => 2000,
            getH: () => 10,
          }),
        },
      },
      {
        tick: 480,
        partId: 'lead',
        restKey: 'rest:lead:480:480',
        durationTicks: 480,
        restDegree: 30,
        note: {
          isRest: () => true,
          // No head position — only a huge bbox → drop.
          getBoundingBox: () => ({
            getX: () => 0,
            getY: () => 0,
            getW: () => 2000,
            getH: () => 400,
          }),
        },
      },
    ])
    expect(laid).toHaveLength(1)
    expect(laid[0]!.x).toBe(120)
    expect(laid[0]!.y).toBe(200)
    expect(laid[0]!.halfW).toBe(REST_HIT_HALF_W)
  })
})
