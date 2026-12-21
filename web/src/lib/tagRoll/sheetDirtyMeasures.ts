/**
 * Ephemeral dirty-measure tracking for scoped sheet auto-fix.
 */
import { measureTicks } from './tempoMap'
import type { TagRollProject, TagRollTimeSignature } from './types'
import { TAG_ROLL_PPQ } from './types'

/** Inclusive measure indices covering [startTick, endTick). */
export function measureIndicesForTickRange(
  startTick: number,
  endTick: number,
  ts: TagRollTimeSignature,
  ppq = TAG_ROLL_PPQ,
  opts?: { neighborPad?: number; measureCount?: number },
): number[] {
  const mLen = Math.max(1, measureTicks(ts, ppq))
  const a = Math.max(0, Math.floor(Math.min(startTick, endTick) / mLen))
  const b = Math.max(
    a,
    Math.floor(Math.max(0, Math.max(startTick, endTick) - 1) / mLen),
  )
  const pad = opts?.neighborPad ?? 1
  const lo = Math.max(0, a - pad)
  const hiMax =
    opts?.measureCount != null
      ? Math.max(0, opts.measureCount - 1)
      : b + pad
  const hi = Math.min(hiMax, b + pad)
  const out: number[] = []
  for (let i = lo; i <= hi; i++) out.push(i)
  return out
}

export function measureIndexForTick(
  tick: number,
  ts: TagRollTimeSignature,
  ppq = TAG_ROLL_PPQ,
): number {
  const mLen = Math.max(1, measureTicks(ts, ppq))
  return Math.max(0, Math.floor(Math.max(0, tick) / mLen))
}

/** Merge + sort unique measure indices. */
export function mergeMeasureIndexSets(
  ...sets: readonly (readonly number[] | ReadonlySet<number> | undefined)[]
): number[] {
  const out = new Set<number>()
  for (const s of sets) {
    if (!s) continue
    for (const n of s) {
      if (Number.isInteger(n) && n >= 0) out.add(n)
    }
  }
  return [...out].sort((a, b) => a - b)
}

/**
 * Auto-fix scope: prefer dirty∪trouble; if nothing dirty yet, fall back to trouble
 * (first open / full scan). Manual calls may pass an explicit onlyMeasures list.
 */
export function sheetAutoFixScope(opts: {
  dirty: readonly number[]
  trouble: readonly number[]
  onlyMeasures?: readonly number[]
}): number[] {
  if (opts.onlyMeasures?.length) {
    return mergeMeasureIndexSets(opts.onlyMeasures)
  }
  if (opts.dirty.length) {
    return mergeMeasureIndexSets(opts.dirty, opts.trouble)
  }
  return mergeMeasureIndexSets(opts.trouble)
}

/**
 * Widespread trouble → worth a mild global baseline bump: ≥2 bars or ≥15% of
 * the chart. Single source of truth for the threshold used by
 * `proposeSheetGlobalBaselineFromPressure` (deliberately eased from 25%/3).
 */
export function sheetTroubleIsWidespread(
  troubleCount: number,
  measureCount: number,
): boolean {
  const n = Math.max(1, measureCount)
  return troubleCount >= Math.max(2, Math.ceil(n * 0.15))
}

export function projectMeasureCount(project: TagRollProject): number {
  const mLen = measureTicks(project.timeSignature, project.ppq ?? TAG_ROLL_PPQ)
  return Math.max(1, Math.ceil(Math.max(mLen, project.lengthTicks) / mLen))
}
