/**
 * Autofix pass episode: first successful pass owns history; later passes defer.
 * Status text is available immediately after the first change.
 */
export type AutoFixPassResult = {
  changed: boolean
  globalApplied: boolean
  measurePatchCount: number
  /** 0-based measure indices touched this pass (for status / NLE badges). */
  measureIndices?: number[]
}

export type SheetAutoFixEpisodeState = {
  open: boolean
  passes: number
  globalApplied: boolean
  measurePatchCount: number
  /** Union of measure indices touched during the episode. */
  measureIndices: number[]
  /** Max geometry passes in one episode. */
  maxPasses: number
}

export type SheetAutoFixEpisodeNote = {
  state: SheetAutoFixEpisodeState
  /** Use deferHistory on the store call. */
  deferHistory: boolean
  /** Fire as soon as the first pass changes something. */
  provisionalStatus: string | null
  /** Fire when the episode settles. */
  shouldScheduleClose: boolean
}

export function createSheetAutoFixEpisodeState(
  maxPasses = 2,
): SheetAutoFixEpisodeState {
  return {
    open: false,
    passes: 0,
    globalApplied: false,
    measurePatchCount: 0,
    measureIndices: [],
    maxPasses,
  }
}

/** Human-readable autofix chip (includes bar numbers when known). */
export function formatAutoFixStatus(opts: {
  globalApplied: boolean
  measurePatchCount: number
  measureIndices?: readonly number[]
}): string | null {
  const parts: string[] = []
  if (opts.globalApplied) parts.push('Raised globals')
  const idxs = [...(opts.measureIndices ?? [])].sort((a, b) => a - b)
  if (idxs.length === 1) {
    parts.push(`cleared m${idxs[0]! + 1}`)
  } else if (idxs.length > 1 && idxs.length <= 6) {
    parts.push(`cleared m${idxs.map((i) => i + 1).join(',')}`)
  } else if (opts.measurePatchCount > 0) {
    parts.push(
      `patched ${opts.measurePatchCount} bar${opts.measurePatchCount === 1 ? '' : 's'}`,
    )
  } else if (idxs.length > 6) {
    parts.push(`cleared ${idxs.length} bars`)
  }
  return parts.length ? parts.join(' · ') : null
}

/** Before calling the store: whether this pass should defer history. */
export function autoFixEpisodeDeferHistory(
  state: SheetAutoFixEpisodeState,
): boolean {
  return state.open
}

export function noteAutoFixPass(
  state: SheetAutoFixEpisodeState,
  result: AutoFixPassResult,
): SheetAutoFixEpisodeNote {
  if (!result.changed) {
    return {
      state,
      deferHistory: state.open,
      provisionalStatus: null,
      shouldScheduleClose: false,
    }
  }
  const wasOpen = state.open
  const mergedIdx = [
    ...new Set([
      ...state.measureIndices,
      ...(result.measureIndices ?? []),
    ]),
  ].sort((a, b) => a - b)
  const next: SheetAutoFixEpisodeState = {
    ...state,
    open: true,
    passes: state.passes + 1,
    globalApplied: state.globalApplied || result.globalApplied,
    measurePatchCount: state.measurePatchCount + result.measurePatchCount,
    measureIndices: mergedIdx,
  }
  return {
    state: next,
    deferHistory: wasOpen,
    provisionalStatus: formatAutoFixStatus({
      globalApplied: next.globalApplied,
      measurePatchCount: next.measurePatchCount,
      measureIndices: next.measureIndices,
    }),
    shouldScheduleClose: true,
  }
}

export function closeAutoFixEpisode(
  state: SheetAutoFixEpisodeState,
): { state: SheetAutoFixEpisodeState; finalStatus: string | null } {
  const finalStatus = state.open
    ? formatAutoFixStatus({
        globalApplied: state.globalApplied,
        measurePatchCount: state.measurePatchCount,
        measureIndices: state.measureIndices,
      })
    : null
  return {
    state: createSheetAutoFixEpisodeState(state.maxPasses),
    finalStatus,
  }
}

export function autoFixEpisodeBudgetExhausted(
  state: SheetAutoFixEpisodeState,
): boolean {
  return state.passes >= state.maxPasses
}

/** New dirty edits unlock another budget. */
export function resetAutoFixPassBudgetIfDirty(
  state: SheetAutoFixEpisodeState,
  dirtyCount: number,
): SheetAutoFixEpisodeState {
  if (dirtyCount > 0 && state.passes >= state.maxPasses) {
    return { ...state, passes: 0 }
  }
  return state
}
