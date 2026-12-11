/**
 * Notes intersecting a timeline tick (for stack audition / playhead).
 */
import type { TagRollNote } from './types'

export function notesAtTick(
  notes: readonly TagRollNote[],
  tick: number,
): TagRollNote[] {
  const t = Math.max(0, tick)
  return notes.filter((n) => n.startTick <= t && t < n.startTick + n.durationTicks)
}

export type StackOnsetOpts = {
  notes?: readonly { startTick: number }[]
  extraOnsets?: readonly number[]
  maxTick?: number
}

/** Sorted unique note / chord / sketch onsets for stack navigation. */
export function stackOnsetTicks(opts: StackOnsetOpts = {}): number[] {
  const starts = new Set<number>()
  for (const n of opts.notes ?? []) {
    if (Number.isFinite(n.startTick) && n.startTick >= 0) starts.add(n.startTick)
  }
  for (const s of opts.extraOnsets ?? []) {
    if (Number.isFinite(s) && s >= 0) starts.add(s)
  }
  return [...starts].sort((a, b) => a - b)
}

function clampOnset(tick: number, maxTick?: number): number {
  const t = Math.max(0, Math.round(tick))
  return maxTick != null ? Math.min(maxTick, t) : t
}

/**
 * Snap a scrub/click tick to the nearest chord-stack onset (note starts and
 * optional chord/sketch onsets). Used so sheet clicks land on a real stack
 * instead of mid-hold between columns.
 */
export function nearestStackOnsetTick(tick: number, opts: StackOnsetOpts = {}): number {
  const t = Math.max(0, tick)
  const starts = stackOnsetTicks(opts)
  if (!starts.length) return clampOnset(t, opts.maxTick)
  let best = starts[0]!
  let bestD = Infinity
  for (const s of starts) {
    const d = Math.abs(s - t)
    if (d < bestD || (d === bestD && s < best)) {
      best = s
      bestD = d
    }
  }
  return clampOnset(best, opts.maxTick)
}

/** Next stack onset strictly after `tick` (stays on last when already there). */
export function nextStackOnsetTick(tick: number, opts: StackOnsetOpts = {}): number {
  const t = Math.max(0, tick)
  const starts = stackOnsetTicks(opts)
  if (!starts.length) return clampOnset(t, opts.maxTick)
  for (const s of starts) {
    if (s > t) return clampOnset(s, opts.maxTick)
  }
  return clampOnset(starts[starts.length - 1]!, opts.maxTick)
}

/** Previous stack onset strictly before `tick` (stays on first when already there). */
export function prevStackOnsetTick(tick: number, opts: StackOnsetOpts = {}): number {
  const t = Math.max(0, tick)
  const starts = stackOnsetTicks(opts)
  if (!starts.length) return clampOnset(t, opts.maxTick)
  for (let i = starts.length - 1; i >= 0; i--) {
    const s = starts[i]!
    if (s < t) return clampOnset(s, opts.maxTick)
  }
  return clampOnset(starts[0]!, opts.maxTick)
}

/**
 * Stack audition at a tick: one note per part — the latest-starting (rightmost)
 * when portamento overlaps leave multiple notes spanning the cursor.
 */
export function hearStackNotesAtTick(
  notes: readonly TagRollNote[],
  tick: number,
): TagRollNote[] {
  const at = notesAtTick(notes, tick)
  const bestByPart = new Map<string, TagRollNote>()
  const withoutPart: TagRollNote[] = []
  for (const n of at) {
    if (!n.partId) {
      withoutPart.push(n)
      continue
    }
    const prev = bestByPart.get(n.partId)
    if (
      !prev ||
      n.startTick > prev.startTick ||
      (n.startTick === prev.startTick && n.id.localeCompare(prev.id) > 0)
    ) {
      bestByPart.set(n.partId, n)
    }
  }
  return [...bestByPart.values(), ...withoutPart]
}

/** Chronological notes for one part (lyrics walk). */
export function notesForPartSorted(
  notes: readonly TagRollNote[],
  partId: string,
): TagRollNote[] {
  return notes
    .filter((n) => n.partId === partId)
    .slice()
    .sort((a, b) => a.startTick - b.startTick || a.midi - b.midi)
}

/** Exclusive end tick of the latest note (0 when there are no notes). */
export function lastNoteEndTick(notes: readonly TagRollNote[]): number {
  let end = 0
  for (const n of notes) {
    end = Math.max(end, n.startTick + n.durationTicks)
  }
  return end
}

/** Exclusive end tick of the latest locked (or any) sketch span. */
export function lastSketchEndTick(
  spans: readonly { endTick: number; locked?: boolean }[] | null | undefined,
): number {
  let end = 0
  for (const s of spans ?? []) {
    if (s.locked === false) continue
    end = Math.max(end, s.endTick)
  }
  return end
}

/**
 * Where transport should stop: end of last note or sketch definition.
 * Empty projects stop immediately (scroll length can still grow for editing).
 * Always clamped to `lengthTicks`.
 */
export function playbackEndTick(
  notes: readonly TagRollNote[],
  lengthTicks: number,
  opts?: { sketchSpans?: readonly { endTick: number; locked?: boolean }[] | null },
): number {
  const content = Math.max(lastNoteEndTick(notes), lastSketchEndTick(opts?.sketchSpans))
  const length = Math.max(0, lengthTicks)
  if (content <= 0) return 0
  return Math.min(length, content)
}
