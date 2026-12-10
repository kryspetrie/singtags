import { describe, expect, it } from 'vitest'
import {
  clearSheetCustomizationsInMeasures,
  collectSheetCustomizationKindsByMeasure,
  countSheetCustomizationClasses,
  groupSheetCustomizationSections,
  parseRestLayoutKey,
  tickFromChordLayoutKey,
} from './sheetMeasureCustomizations'

describe('sheetMeasureCustomizations', () => {
  it('parses chord and rest layout keys', () => {
    expect(tickFromChordLayoutKey('sketch:480')).toBe(480)
    expect(tickFromChordLayoutKey('detected:0')).toBe(0)
    expect(tickFromChordLayoutKey('uuid-only')).toBeNull()
    expect(parseRestLayoutKey('rest:lead:960:240')).toEqual({
      partId: 'lead',
      startTick: 960,
      durationTicks: 240,
    })
  })

  it('flags measures that host mark / lyric / rest / expr overrides', () => {
    const kinds = collectSheetCustomizationKindsByMeasure({
      measureLen: 480,
      view: {
        sheetMeasureLayout: { 0: { chordOffsetY: -4 } },
        sheetChordMarkLayout: { 'sketch:500': { dy: -2 } },
        sheetLyricMarkLayout: { n1: { dx: 1 } },
        sheetRestLayout: { 'rest:tenor:1000:120': { degree: 40 } },
      },
      notes: [{ id: 'n1', startTick: 100 }],
      tempoMarkers: [{ tick: 1500, layout: { dy: -3 } }],
      expressions: [],
    })
    expect(kinds[0]?.measureLayout).toBe(true)
    expect(kinds[0]?.lyrics).toBe(true)
    expect(kinds[1]?.chords).toBe(true)
    expect(kinds[2]?.rests).toBe(true)
    expect(kinds[3]?.expr).toBe(true)
  })

  it('groups contiguous customized measures for the lane', () => {
    const view = {
      sheetMeasureLayout: {
        0: { chordOffsetY: -2 },
        1: { chordOffsetY: -2 },
      },
      sheetChordMarkLayout: { 'sketch:960': { dy: 1 } },
      sheetLyricMarkLayout: {},
      sheetRestLayout: {},
    }
    const kinds = collectSheetCustomizationKindsByMeasure({
      measureLen: 480,
      view,
    })
    const secs = groupSheetCustomizationSections(view, kinds)
    // Contiguous “has customization” runs (not same-patch-only).
    expect(secs.map((s) => [s.start, s.end])).toEqual([[0, 2]])
  })

  it('clears customizations in selected measures only', () => {
    const cleared = clearSheetCustomizationsInMeasures(
      {
        measureLen: 480,
        view: {
          sheetMeasureLayout: {
            0: { chordOffsetY: -2 },
            1: { exprOffsetY: -4 },
          },
          sheetChordMarkLayout: {
            'sketch:100': { dy: -1 },
            'sketch:600': { dy: -2 },
          },
          sheetLyricMarkLayout: { n0: { dx: 2 }, n1: { dx: 3 } },
          sheetRestLayout: {
            'rest:lead:50:100': { degree: 30 },
            'rest:lead:700:100': { degree: 32 },
          },
        },
        notes: [
          { id: 'n0', startTick: 0 },
          { id: 'n1', startTick: 500 },
        ],
        tempoMarkers: [
          { id: 't0', tick: 10, bpm: 90, layout: { dy: -1 } },
          { id: 't1', tick: 500, bpm: 90, layout: { dy: -2 } },
        ],
        expressions: [
          {
            id: 'e0',
            kind: 'fermata',
            tick: 20,
            holdTicks: 0,
            gapTicks: 0,
            layout: { dy: -1 },
          },
        ],
      },
      [0],
    )
    expect(cleared.sheetMeasureLayout[0]).toBeUndefined()
    expect(cleared.sheetMeasureLayout[1]).toEqual({ exprOffsetY: -4 })
    expect(cleared.sheetChordMarkLayout['sketch:100']).toBeUndefined()
    expect(cleared.sheetChordMarkLayout['sketch:600']).toEqual({ dy: -2 })
    expect(cleared.sheetLyricMarkLayout.n0).toBeUndefined()
    expect(cleared.sheetLyricMarkLayout.n1).toEqual({ dx: 3 })
    expect(cleared.sheetRestLayout['rest:lead:50:100']).toBeUndefined()
    expect(cleared.sheetRestLayout['rest:lead:700:100']).toEqual({ degree: 32 })
    expect(cleared.tempoMarkers[0]!.layout).toBeUndefined()
    expect(cleared.tempoMarkers[1]!.layout).toEqual({ dy: -2 })
    expect(cleared.expressions[0]!.layout).toBeUndefined()
  })

  it('counts customization classes for the dock', () => {
    const counts = countSheetCustomizationClasses({
      measureLen: 480,
      view: {
        sheetMeasureLayout: { 0: { chordOffsetY: 1 } },
        sheetChordMarkLayout: { a: { dx: 1 }, b: { dy: 2 } },
        sheetLyricMarkLayout: {},
        sheetRestLayout: { 'rest:lead:0:1': { degree: 30 } },
      },
      tempoMarkers: [],
      expressions: [],
    })
    expect(counts.measureLayout).toBe(1)
    expect(counts.chords).toBe(2)
    expect(counts.rests).toBe(1)
    expect(counts.total).toBe(true)
  })
})
