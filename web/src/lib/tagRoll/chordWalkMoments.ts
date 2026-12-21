/**
 * Chord Walk moments — the unit the Chords dock steps through with the keyboard.
 *
 * A moment is a stretch of the piece that wants one chord: an existing locked
 * Sketch chord, a Detected guess that is not in Sketch yet, or a melody note
 * with nothing under it at all. Listed in time order so Tab / ←→ can walk a
 * whole arrangement even when Sketch is empty.
 */
import { isBlankSketchQuality } from './harmonySketch'

export type WalkMomentKind = 'sketch' | 'detected' | 'gap'

export type WalkMoment = {
  /** Stable key: the span / segment id, or `gap:<noteId>` for an uncovered note. */
  id: string
  startTick: number
  endTick: number
  kind: WalkMomentKind
  rootPc?: number
  quality?: string
  /** Sketch span id (also set for blank placeholders, which count as gaps). */
  spanId?: string
  /** Lead note this moment starts on, when known. */
  noteId?: string
}

export type WalkSketchSpan = {
  id: string
  startTick: number
  endTick: number
  rootPc: number
  quality: string
  locked: boolean
}

export type WalkDetectedSpan = {
  id: string
  startTick: number
  endTick: number
  rootPc?: number | null
  quality?: string
}

export type WalkMelodyNote = {
  id: string
  startTick: number
  durationTicks: number
}

const KIND_RANK: Record<WalkMomentKind, number> = { sketch: 0, detected: 1, gap: 2 }

function overlaps(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd
}

export function listWalkMoments(opts: {
  sketch: readonly WalkSketchSpan[]
  detected: readonly WalkDetectedSpan[]
  melody: readonly WalkMelodyNote[]
}): WalkMoment[] {
  const out: WalkMoment[] = []
  const locked = opts.sketch.filter((s) => s.locked && s.endTick > s.startTick)

  for (const s of locked) {
    const blank = isBlankSketchQuality(s.quality)
    out.push({
      id: s.id,
      startTick: s.startTick,
      endTick: s.endTick,
      kind: blank ? 'gap' : 'sketch',
      rootPc: blank ? undefined : s.rootPc,
      quality: blank ? undefined : s.quality,
      spanId: s.id,
    })
  }

  for (const d of opts.detected) {
    if (d.rootPc == null || d.endTick <= d.startTick) continue
    // Anything already written to Sketch (even a blank slot) owns that time.
    if (locked.some((s) => overlaps(d.startTick, d.endTick, s.startTick, s.endTick))) continue
    out.push({
      id: d.id,
      startTick: d.startTick,
      endTick: d.endTick,
      kind: 'detected',
      rootPc: d.rootPc,
      quality: d.quality,
    })
  }

  // Melody notes that no moment covers yet each want a chord of their own.
  // Sweep both lists in time order (O(n log n)) instead of testing every pair.
  const base = [...out].sort((a, b) => a.startTick - b.startTick)
  let j = 0
  let gapEnd = -Infinity
  for (const n of [...opts.melody].sort((a, b) => a.startTick - b.startTick)) {
    while (j < base.length && base[j]!.endTick <= n.startTick) j++
    const inBase = j < base.length && base[j]!.startTick <= n.startTick
    if (inBase || n.startTick < gapEnd) continue
    gapEnd = n.startTick + Math.max(1, n.durationTicks)
    out.push({
      id: `gap:${n.id}`,
      startTick: n.startTick,
      endTick: gapEnd,
      kind: 'gap',
      noteId: n.id,
    })
  }

  out.sort(
    (a, b) =>
      a.startTick - b.startTick ||
      KIND_RANK[a.kind] - KIND_RANK[b.kind] ||
      a.endTick - b.endTick,
  )
  // One moment per onset (Sketch beats Detected beats a bare gap).
  const seen = new Set<number>()
  return out.filter((m) => {
    if (seen.has(m.startTick)) return false
    seen.add(m.startTick)
    return true
  })
}

export type WalkPosition = {
  /** 0-based index of the current moment, or -1 when the tick is before / between moments. */
  index: number
  total: number
  current: WalkMoment | null
  prev: WalkMoment | null
  next: WalkMoment | null
}

/** Index of the moment under `from` (id first, then the last one starting at or before the tick). */
export function walkIndex(
  moments: readonly WalkMoment[],
  from: { tick: number; id?: string | null },
): number {
  if (from.id) {
    const byId = moments.findIndex((m) => m.id === from.id || m.spanId === from.id)
    if (byId >= 0) return byId
  }
  for (let i = 0; i < moments.length; i++) {
    const m = moments[i]!
    if (m.startTick <= from.tick && from.tick < m.endTick) return i
  }
  return -1
}

export function walkPosition(
  moments: readonly WalkMoment[],
  from: { tick: number; id?: string | null },
): WalkPosition {
  const index = walkIndex(moments, from)
  if (index >= 0) {
    return {
      index,
      total: moments.length,
      current: moments[index] ?? null,
      prev: moments[index - 1] ?? null,
      next: moments[index + 1] ?? null,
    }
  }
  const next = moments.find((m) => m.startTick >= from.tick) ?? null
  const prev = [...moments].reverse().find((m) => m.endTick <= from.tick) ?? null
  return { index: -1, total: moments.length, current: null, prev, next }
}

/** Neighbour moment in `dir`; null at either end (no wrapping). */
export function stepWalkMoment(
  moments: readonly WalkMoment[],
  from: { tick: number; id?: string | null },
  dir: -1 | 1,
): WalkMoment | null {
  const pos = walkPosition(moments, from)
  return dir > 0 ? pos.next : pos.prev
}

/** Moments that still have no Sketch chord (Detected guesses and bare melody). */
export function emptyWalkMoments(moments: readonly WalkMoment[]): WalkMoment[] {
  return moments.filter((m) => m.kind !== 'sketch')
}

/** Next moment after `from` without a Sketch chord; wraps once to the start. */
export function nextEmptyWalkMoment(
  moments: readonly WalkMoment[],
  from: { tick: number; id?: string | null },
): WalkMoment | null {
  const idx = walkIndex(moments, from)
  const start = idx >= 0 ? idx + 1 : moments.findIndex((m) => m.startTick >= from.tick)
  const begin = start < 0 ? moments.length : start
  for (let k = 0; k < moments.length; k++) {
    const m = moments[(begin + k) % moments.length]!
    if (m.kind === 'sketch') continue
    if (idx >= 0 && m === moments[idx]) continue
    return m
  }
  return null
}
