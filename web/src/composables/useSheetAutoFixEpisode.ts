/**
 * Debounced autofix episode controller for the sheet viewport.
 */
import { onUnmounted } from 'vue'
import {
  autoFixEpisodeBudgetExhausted,
  autoFixEpisodeDeferHistory,
  closeAutoFixEpisode,
  createSheetAutoFixEpisodeState,
  formatAutoFixStatus,
  noteAutoFixPass,
  resetAutoFixPassBudgetIfDirty,
  type AutoFixPassResult,
} from '../lib/tagRoll/sheetAutoFixEpisode'
import type { SheetOverlapBox } from '../lib/tagRoll/sheetAutoSpace'

type AutoFixStore = {
  peekSheetDirtyMeasures?: () => number[]
  autoFixSheetMeasureOverlaps: (
    boxes: readonly SheetOverlapBox[],
    opts?: {
      onlyMeasures?: readonly number[]
      troubleMeasures?: readonly number[]
      allowGlobalBaseline?: boolean
      deferHistory?: boolean
    },
  ) => AutoFixPassResult
}

export function useSheetAutoFixEpisode(opts: {
  store: AutoFixStore
  isAutoOn: () => boolean
  onStatus: (message: string) => void
  debounceMs?: number
  closeMs?: number
}) {
  const debounceMs = opts.debounceMs ?? 420
  const closeMs = opts.closeMs ?? 500
  let episode = createSheetAutoFixEpisodeState(2)
  let debounceTimer: ReturnType<typeof setTimeout> | null = null
  let closeTimer: ReturnType<typeof setTimeout> | null = null

  function clearTimers(): void {
    if (debounceTimer) clearTimeout(debounceTimer)
    if (closeTimer) clearTimeout(closeTimer)
    debounceTimer = null
    closeTimer = null
  }

  function settleEpisode(): void {
    if (closeTimer) {
      clearTimeout(closeTimer)
      closeTimer = null
    }
    const { state } = closeAutoFixEpisode(episode)
    episode = state
  }

  function scheduleClose(): void {
    if (closeTimer) clearTimeout(closeTimer)
    closeTimer = setTimeout(() => {
      closeTimer = null
      settleEpisode()
    }, closeMs)
  }

  function schedule(boxes: SheetOverlapBox[], trouble: number[]): void {
    if (!opts.isAutoOn()) {
      episode = createSheetAutoFixEpisodeState(2)
      clearTimers()
      return
    }
    const dirty = opts.store.peekSheetDirtyMeasures?.() ?? []
    episode = resetAutoFixPassBudgetIfDirty(episode, dirty.length)
    if ((!trouble.length && !dirty.length) || autoFixEpisodeBudgetExhausted(episode)) {
      return
    }
    if (debounceTimer) clearTimeout(debounceTimer)
    debounceTimer = setTimeout(() => {
      debounceTimer = null
      if (!opts.isAutoOn()) return
      const deferHistory = autoFixEpisodeDeferHistory(episode)
      const result = opts.store.autoFixSheetMeasureOverlaps(boxes, {
        troubleMeasures: trouble,
        allowGlobalBaseline: true,
        deferHistory,
      })
      const note = noteAutoFixPass(episode, result)
      episode = note.state
      // Provisional status immediately on first (and subsequent) successful passes.
      if (note.provisionalStatus) opts.onStatus(note.provisionalStatus)
      if (note.shouldScheduleClose) scheduleClose()
    }, debounceMs)
  }

  function runManual(
    boxes: readonly SheetOverlapBox[],
    onlyMeasures?: readonly number[],
  ): boolean {
    clearTimers()
    episode = createSheetAutoFixEpisodeState(2)
    const result = opts.store.autoFixSheetMeasureOverlaps(boxes, {
      onlyMeasures,
      allowGlobalBaseline: false,
    })
    const status = formatAutoFixStatus({
      globalApplied: result.globalApplied,
      measurePatchCount: result.measurePatchCount,
      measureIndices: result.measureIndices,
    })
    if (status) opts.onStatus(status)
    return result.changed
  }

  function reset(): void {
    clearTimers()
    episode = createSheetAutoFixEpisodeState(2)
  }

  onUnmounted(() => {
    clearTimers()
  })

  return { schedule, runManual, reset, settleEpisode, clearTimers }
}
