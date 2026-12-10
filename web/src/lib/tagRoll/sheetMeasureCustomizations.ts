/**
 * Per-measure “has local customization” detection + clear helpers.
 * Layout lane sections include measure-layout patches and mark/lyric/rest/expr
 * overrides that fall in a measure.
 */
import { chordMarkFallbackKey } from './sheetMarkLayout'
import type { SheetMeasureLayoutPatch } from './sheetMarkLayout'
import {
  groupSheetMeasureLayoutSections,
  sheetMeasureLayoutOverrideIndices,
  type SheetMeasureLayoutSection,
} from './sheetMarkLayout'
import { normalizeSheetRestLayout, restMarkKey } from './sheetRestMarks'
import type {
  TagRollExpression,
  TagRollNote,
  TagRollSheetMarkLayout,
  TagRollSheetRestLayout,
  TagRollTempoMarker,
  TagRollViewPrefs,
} from './types'

export type SheetCustomizationKinds = {
  measureLayout: boolean
  chords: boolean
  lyrics: boolean
  rests: boolean
  expr: boolean
}

export type SheetCustomizationSection = SheetMeasureLayoutSection & {
  kinds: SheetCustomizationKinds
}

export function measureIndexAtTick(tick: number, measureLen: number): number {
  return Math.max(0, Math.floor(tick / Math.max(1, measureLen)))
}

/** Parse `sketch:480` / `detected:120` style chord fallback keys. */
export function tickFromChordLayoutKey(key: string): number | null {
  const m = /^[a-zA-Z]+:(-?\d+)$/.exec(key.trim())
  if (!m) return null
  const t = Number(m[1])
  return Number.isFinite(t) ? t : null
}

/** Parse `rest:partId:startTick:durationTicks`. */
export function parseRestLayoutKey(
  key: string,
): { partId: string; startTick: number; durationTicks: number } | null {
  const m = /^rest:([^:]+):(-?\d+):(-?\d+)$/.exec(key.trim())
  if (!m) return null
  const startTick = Number(m[2])
  const durationTicks = Number(m[3])
  if (!Number.isFinite(startTick) || !Number.isFinite(durationTicks)) return null
  return { partId: m[1]!, startTick, durationTicks }
}

function emptyKinds(): SheetCustomizationKinds {
  return {
    measureLayout: false,
    chords: false,
    lyrics: false,
    rests: false,
    expr: false,
  }
}

function anyKind(k: SheetCustomizationKinds): boolean {
  return k.measureLayout || k.chords || k.lyrics || k.rests || k.expr
}

function mergeKinds(
  a: SheetCustomizationKinds,
  b: Partial<SheetCustomizationKinds>,
): SheetCustomizationKinds {
  return {
    measureLayout: a.measureLayout || !!b.measureLayout,
    chords: a.chords || !!b.chords,
    lyrics: a.lyrics || !!b.lyrics,
    rests: a.rests || !!b.rests,
    expr: a.expr || !!b.expr,
  }
}

export type SheetCustomizationScanInput = {
  measureLen: number
  view: Pick<
    TagRollViewPrefs,
    | 'sheetMeasureLayout'
    | 'sheetChordMarkLayout'
    | 'sheetLyricMarkLayout'
    | 'sheetRestLayout'
  >
  /** Chord spans (id + startTick) for resolving chord mark layout keys. */
  chordSpans?: readonly { id: string; startTick: number; variant?: string }[]
  notes?: readonly Pick<TagRollNote, 'id' | 'startTick'>[]
  tempoMarkers?: readonly Pick<TagRollTempoMarker, 'tick' | 'layout'>[]
  expressions?: readonly {
    id: string
    layout?: TagRollSheetMarkLayout
    tick?: number
    startTick?: number
  }[]
}

/** Per-measure kind flags for local sheet customizations. */
export function collectSheetCustomizationKindsByMeasure(
  input: SheetCustomizationScanInput,
): Record<number, SheetCustomizationKinds> {
  const mLen = Math.max(1, input.measureLen)
  const out: Record<number, SheetCustomizationKinds> = {}
  const touch = (mi: number, kind: keyof SheetCustomizationKinds) => {
    if (mi < 0) return
    out[mi] = mergeKinds(out[mi] ?? emptyKinds(), { [kind]: true })
  }

  for (const mi of sheetMeasureLayoutOverrideIndices(input.view.sheetMeasureLayout)) {
    touch(mi, 'measureLayout')
  }

  const chordMap = input.view.sheetChordMarkLayout ?? {}
  const spanById = new Map(
    (input.chordSpans ?? []).map((s) => [s.id, s] as const),
  )
  for (const key of Object.keys(chordMap)) {
    const span = spanById.get(key)
    if (span) {
      touch(measureIndexAtTick(span.startTick, mLen), 'chords')
      continue
    }
    const tick = tickFromChordLayoutKey(key)
    if (tick != null) touch(measureIndexAtTick(tick, mLen), 'chords')
  }

  const lyricMap = input.view.sheetLyricMarkLayout ?? {}
  if (Object.keys(lyricMap).length) {
    const noteById = new Map((input.notes ?? []).map((n) => [n.id, n] as const))
    for (const key of Object.keys(lyricMap)) {
      const note = noteById.get(key)
      if (note) {
        touch(measureIndexAtTick(note.startTick, mLen), 'lyrics')
        continue
      }
      // lyric:partId:noteId fallback
      const m = /^lyric:[^:]+:(.+)$/.exec(key)
      const viaFb = m ? noteById.get(m[1]!) : undefined
      if (viaFb) touch(measureIndexAtTick(viaFb.startTick, mLen), 'lyrics')
    }
  }

  for (const key of Object.keys(input.view.sheetRestLayout ?? {})) {
    const parsed = parseRestLayoutKey(key)
    if (parsed) touch(measureIndexAtTick(parsed.startTick, mLen), 'rests')
  }

  for (const t of input.tempoMarkers ?? []) {
    if (!t.layout) continue
    if ((t.layout.dx ?? 0) === 0 && (t.layout.dy ?? 0) === 0) continue
    touch(measureIndexAtTick(t.tick, mLen), 'expr')
  }
  for (const e of input.expressions ?? []) {
    if (!e.layout) continue
    if ((e.layout.dx ?? 0) === 0 && (e.layout.dy ?? 0) === 0) continue
    const tick =
      'tick' in e && typeof e.tick === 'number'
        ? e.tick
        : 'startTick' in e && typeof e.startTick === 'number'
          ? e.startTick
          : 0
    touch(measureIndexAtTick(tick, mLen), 'expr')
  }

  return out
}

export function sheetCustomizationMeasureIndices(
  kindsByMeasure: Readonly<Record<number, SheetCustomizationKinds>>,
): number[] {
  return Object.keys(kindsByMeasure)
    .map(Number)
    .filter((n) => Number.isInteger(n) && n >= 0 && anyKind(kindsByMeasure[n]!))
    .sort((a, b) => a - b)
}

/**
 * Contiguous runs of customized measures for the Layout lane.
 * Patch comes from sheetMeasureLayout when present (may be empty for mark-only).
 */
export function groupSheetCustomizationSections(
  view: Pick<TagRollViewPrefs, 'sheetMeasureLayout'>,
  kindsByMeasure: Readonly<Record<number, SheetCustomizationKinds>>,
): SheetCustomizationSection[] {
  const indices = sheetCustomizationMeasureIndices(kindsByMeasure)
  if (!indices.length) return []
  const map = view.sheetMeasureLayout ?? {}
  const out: SheetCustomizationSection[] = []
  let start = indices[0]!
  let end = start
  let kinds = { ...(kindsByMeasure[start] ?? emptyKinds()) }
  for (let i = 1; i < indices.length; i++) {
    const mi = indices[i]!
    if (mi === end + 1) {
      end = mi
      kinds = mergeKinds(kinds, kindsByMeasure[mi] ?? emptyKinds())
      continue
    }
    out.push({
      id: `c${start}-${end}`,
      start,
      end,
      patch: { ...(map[start] ?? {}) },
      kinds,
    })
    start = mi
    end = mi
    kinds = { ...(kindsByMeasure[mi] ?? emptyKinds()) }
  }
  out.push({
    id: `c${start}-${end}`,
    start,
    end,
    patch: { ...(map[start] ?? {}) },
    kinds,
  })
  return out
}

/** Counts for Format → Customizations reset buttons. */
export function countSheetCustomizationClasses(input: SheetCustomizationScanInput): {
  measureLayout: number
  chords: number
  lyrics: number
  rests: number
  expr: number
  measures: number
  total: boolean
} {
  const kinds = collectSheetCustomizationKindsByMeasure(input)
  const measures = sheetCustomizationMeasureIndices(kinds).length
  let measureLayout = 0
  let chords = 0
  let lyrics = 0
  let rests = 0
  let expr = 0
  for (const k of Object.values(kinds)) {
    if (k.measureLayout) measureLayout++
    if (k.chords) chords++
    if (k.lyrics) lyrics++
    if (k.rests) rests++
    if (k.expr) expr++
  }
  // Prefer entry counts for mark maps (clearer than measure counts).
  const chordEntries = Object.keys(input.view.sheetChordMarkLayout ?? {}).length
  const lyricEntries = Object.keys(input.view.sheetLyricMarkLayout ?? {}).length
  const restEntries = Object.keys(input.view.sheetRestLayout ?? {}).length
  let exprEntries = 0
  for (const t of input.tempoMarkers ?? []) {
    if (t.layout && ((t.layout.dx ?? 0) !== 0 || (t.layout.dy ?? 0) !== 0)) {
      exprEntries++
    }
  }
  for (const e of input.expressions ?? []) {
    if (e.layout && ((e.layout.dx ?? 0) !== 0 || (e.layout.dy ?? 0) !== 0)) {
      exprEntries++
    }
  }
  return {
    measureLayout: sheetMeasureLayoutOverrideIndices(input.view.sheetMeasureLayout)
      .length,
    chords: chordEntries || chords,
    lyrics: lyricEntries || lyrics,
    rests: restEntries || rests,
    expr: exprEntries || expr,
    measures,
    total:
      measureLayout > 0 ||
      chordEntries > 0 ||
      lyricEntries > 0 ||
      restEntries > 0 ||
      exprEntries > 0,
  }
}

export type ClearedSheetCustomizations = {
  sheetMeasureLayout: Record<number, SheetMeasureLayoutPatch>
  sheetChordMarkLayout: Record<string, TagRollSheetMarkLayout>
  sheetLyricMarkLayout: Record<string, TagRollSheetMarkLayout>
  sheetRestLayout: Record<string, TagRollSheetRestLayout>
  tempoMarkers: TagRollTempoMarker[]
  expressions: TagRollExpression[]
}

/**
 * Drop all local customizations whose home measure is in `measureIndices`.
 * Returns next view maps + musical objects (tempo/expr layouts cleared in range).
 */
export function clearSheetCustomizationsInMeasures(
  input: Omit<SheetCustomizationScanInput, 'tempoMarkers' | 'expressions'> & {
    tempoMarkers: readonly TagRollTempoMarker[]
    expressions: readonly TagRollExpression[]
  },
  measureIndices: readonly number[],
): ClearedSheetCustomizations {
  const set = new Set(measureIndices)
  const mLen = Math.max(1, input.measureLen)

  const nextMeasure = { ...(input.view.sheetMeasureLayout ?? {}) }
  for (const mi of set) delete nextMeasure[mi]

  const spanById = new Map(
    (input.chordSpans ?? []).map((s) => [s.id, s] as const),
  )
  const nextChords = { ...(input.view.sheetChordMarkLayout ?? {}) }
  for (const key of Object.keys(nextChords)) {
    const span = spanById.get(key)
    const tick = span?.startTick ?? tickFromChordLayoutKey(key)
    if (tick == null) continue
    if (set.has(measureIndexAtTick(tick, mLen))) delete nextChords[key]
  }
  // Also drop fallback twins for cleared span ids.
  for (const span of input.chordSpans ?? []) {
    if (!set.has(measureIndexAtTick(span.startTick, mLen))) continue
    delete nextChords[span.id]
    if (span.variant) {
      delete nextChords[chordMarkFallbackKey(span.variant, span.startTick)]
    }
  }

  const noteById = new Map((input.notes ?? []).map((n) => [n.id, n] as const))
  const nextLyrics = { ...(input.view.sheetLyricMarkLayout ?? {}) }
  for (const key of Object.keys(nextLyrics)) {
    let note = noteById.get(key)
    if (!note) {
      const m = /^lyric:[^:]+:(.+)$/.exec(key)
      if (m) note = noteById.get(m[1]!)
    }
    if (!note) continue
    if (set.has(measureIndexAtTick(note.startTick, mLen))) delete nextLyrics[key]
  }

  const nextRests = { ...(input.view.sheetRestLayout ?? {}) }
  for (const key of Object.keys(nextRests)) {
    const parsed = parseRestLayoutKey(key)
    if (!parsed) continue
    if (set.has(measureIndexAtTick(parsed.startTick, mLen))) delete nextRests[key]
  }

  const tempoMarkers = input.tempoMarkers.map((t): TagRollTempoMarker => {
    if (!t.layout) return t
    if (!set.has(measureIndexAtTick(t.tick, mLen))) return t
    const next = { ...t }
    delete next.layout
    return next
  })
  const expressions = input.expressions.map((e): TagRollExpression => {
    if (!e.layout) return e
    const tick =
      'tick' in e && typeof (e as { tick?: number }).tick === 'number'
        ? (e as { tick: number }).tick
        : 'startTick' in e && typeof (e as { startTick?: number }).startTick === 'number'
          ? (e as { startTick: number }).startTick
          : 0
    if (!set.has(measureIndexAtTick(tick, mLen))) return e
    const next = { ...e }
    delete next.layout
    return next
  })

  return {
    sheetMeasureLayout: nextMeasure,
    sheetChordMarkLayout: nextChords,
    sheetLyricMarkLayout: nextLyrics,
    sheetRestLayout: normalizeSheetRestLayout(nextRests),
    tempoMarkers,
    expressions,
  }
}

/** Keep legacy measure-only grouping available for Format section lists. */
export { groupSheetMeasureLayoutSections, restMarkKey }
