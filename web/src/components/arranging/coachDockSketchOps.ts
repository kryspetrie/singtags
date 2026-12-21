/**
 * Coach dock Sketch carve / fill-empty / issue-fix helpers.
 */
import type { Ref } from 'vue'
import type { HarmonicMoment } from '../../domain/arranging/harmonicMoments'
import type { ArrangementLint } from '../../domain/arranging/qa'
import type { SoftSuggestContext } from '../../application/arranging/suggestHomeRoot'
import { planFillEmptyWithBest } from '../../application/arranging/CoachFillEmpty'
import { planResolvePassingUnderSketch } from '../../application/arranging/CoachResolvePassing'
import { canApplyFix } from '../../application/arranging/ApplyFix'
import { explanationForLint } from '../../application/arranging/ExplainCoach'
import { lintStartTick } from '../../lib/arranging/lintsInRange'
import { setCoachHighlight } from '../../lib/arranging/coachHighlight'
import type { useArrangementStore } from '../../stores/arrangement'
import type { useTagRollStore } from '../../stores/tagRoll'
import type { usePreferencesStore } from '../../stores/preferences'
import type { ArrangingServices } from '../../composition/arranging'
import type { CoachFocusTab } from '../../domain/arranging/nextCoachAction'

type ArrStore = ReturnType<typeof useArrangementStore>
type TagStore = ReturnType<typeof useTagRollStore>
type PrefsStore = ReturnType<typeof usePreferencesStore>

export function createCoachDockSketchOps(opts: {
  arrStore: ArrStore
  tagStore: TagStore
  prefs: PrefsStore
  services: ArrangingServices
  moments: Ref<readonly HarmonicMoment[]>
  selectedMoment: Ref<HarmonicMoment | null>
  selectedMel: Ref<{ startTick: number } | null | undefined>
  phase: Ref<'pillars' | 'walk'>
  focusTab: Ref<CoachFocusTab>
  expandedLintId: Ref<string | null>
  lintDetail: Ref<ReturnType<typeof explanationForLint> | null>
  learnHint: Ref<string | null>
  pendingKeySuggestionLint: Ref<ArrangementLint | null>
  buildSoftSuggestContext: () => SoftSuggestContext
  pushToRoll: () => void
  selectMoment: (m: HarmonicMoment, opts?: { syncRoll?: boolean }) => void
  emitReleaseInspect: () => void
}) {
  function fillEmptyWithBest(): void {
    const soft = opts.buildSoftSuggestContext()
    opts.arrStore.setSoftSuggestContext(soft)
    const cur = opts.arrStore.current
    if (!cur) return
    const pathPrefs = opts.prefs.tagRollPathOptimizePrefs
    const ops = planFillEmptyWithBest({
      project: cur,
      moments: opts.moments.value,
      soft,
      rankerDeps: opts.services.rankerDeps,
      idGen: opts.services.idGen,
      pathWeights: {
        risk: pathPrefs.risk,
        cadenceBias: pathPrefs.cadenceBias,
        taste: pathPrefs.taste ?? 'classic',
      },
    })
    for (const op of ops) {
      opts.arrStore.setCandidateTarget(op.note)
      opts.arrStore.applyCandidate(op.candidate)
    }
    opts.arrStore.runQa()
    opts.pushToRoll()
    if (opts.selectedMoment.value) opts.selectMoment(opts.selectedMoment.value)
  }

  /** Carve Sketch + realize stacks for Lead that doesn’t fit covering Sketch. */
  function resolvePassingUnderSketch(): void {
    const soft = opts.buildSoftSuggestContext()
    opts.arrStore.setSoftSuggestContext(soft)
    const cur = opts.arrStore.current
    if (!cur) return
    const ops = planResolvePassingUnderSketch({
      project: cur,
      soft,
      rankerDeps: opts.services.rankerDeps,
      idGen: opts.services.idGen,
    })
    for (const op of ops) {
      opts.arrStore.setCandidateTarget(op.note)
      opts.arrStore.applyCandidate(op.candidate)
    }
    // Carve Tag Studio Sketch (stacks sync via pushToRoll).
    if (ops.length && opts.tagStore.current) {
      opts.tagStore.carvePassingSketchSpans(
        ops.map((op) => ({
          startTick: op.note.startTick,
          endTick: op.note.startTick + Math.max(1, op.note.durationTicks),
          rootPc: op.candidate.rootPc,
          natureId: op.candidate.natureId,
        })),
      )
    }
    opts.arrStore.runQa()
    opts.pushToRoll()
    if (opts.selectedMoment.value) opts.selectMoment(opts.selectedMoment.value)
  }

  function fixAllSafe(): void {
    opts.arrStore.fixAllSafe()
    opts.pushToRoll()
  }

  function fixItem(lint: ArrangementLint): void {
    if (!opts.arrStore.current) return
    if (lint.ruleId === 'key-suggestion') {
      opts.pendingKeySuggestionLint.value = lint
      return
    }
    opts.arrStore.fixLint(lint)
    opts.pushToRoll()
  }

  function cancelPendingKeySuggestion(): void {
    opts.pendingKeySuggestionLint.value = null
  }

  function confirmPendingKeySuggestion(): void {
    const lint = opts.pendingKeySuggestionLint.value
    opts.pendingKeySuggestionLint.value = null
    if (!lint || !opts.arrStore.current) return
    opts.arrStore.fixLint(lint, { confirmDestructive: true })
    opts.pushToRoll()
  }

  function canFix(lint: ArrangementLint): boolean {
    const p = opts.arrStore.current
    if (!p) return false
    return canApplyFix(p, lint, opts.services.fixRegistry)
  }

  function jumpToLint(lint: ArrangementLint): void {
    const p = opts.arrStore.current
    if (!p) return
    opts.arrStore.selectLintTarget(lint)
    opts.phase.value = 'walk'
    // Stay on Chords so the moment + ranked suggestions are visible.
    opts.focusTab.value = 'choose'
    opts.expandedLintId.value = lint.id
    opts.lintDetail.value = explanationForLint(lint)
    opts.learnHint.value = null

    const tick =
      opts.selectedMel.value?.startTick ??
      (lint.stackId ? p.stacks.find((s) => s.id === lint.stackId)?.startTick : undefined) ??
      lintStartTick(lint, p)
    if (tick == null || !Number.isFinite(tick)) return

    const moment = opts.moments.value.find((m) => m.startTick === tick)
    if (moment) opts.selectMoment(moment, { syncRoll: false })
    else opts.emitReleaseInspect()
    setCoachHighlight({
      tick,
      kind: 'issue',
      projectId: opts.tagStore.current?.id,
      lintId: lint.id,
    })
  }

  function learnLint(lint: ArrangementLint): void {
    jumpToLint(lint)
  }

  function clearLintDetail(): void {
    opts.expandedLintId.value = null
    opts.lintDetail.value = null
  }

  return {
    fillEmptyWithBest,
    resolvePassingUnderSketch,
    fixAllSafe,
    fixItem,
    cancelPendingKeySuggestion,
    confirmPendingKeySuggestion,
    canFix,
    jumpToLint,
    learnLint,
    clearLintDetail,
  }
}
