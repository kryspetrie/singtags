/**
 * Chords-dock Apply / preview window. Walk slices of a held note win over the
 * full melody (or a longer selected Sketch span) so measure / Alt steps do not
 * rewrite neighbouring chords.
 */
import {
  resolveSketchApplyTarget,
  type SketchApplyTarget,
} from './harmonySketch'
import type { WalkMoment } from './chordWalkMoments'

export function chordsWalkApplyTarget(opts: {
  playheadTick: number
  measureTicks: number
  selectedSpans?: readonly { id: string; startTick: number; endTick: number }[] | null
  inspectRange?: { startTick: number; endTick: number } | null
  momentWindow?: { startTick: number; durationTicks: number } | null
  walkMoment?: Pick<WalkMoment, 'startTick' | 'endTick' | 'spanId'> | null
  melodyNote?: { startTick: number; durationTicks: number } | null
}): SketchApplyTarget {
  const selected = (opts.selectedSpans ?? []).filter((s) => s.endTick > s.startTick)
  const walk = opts.walkMoment
  const walkWindow =
    walk && walk.endTick > walk.startTick
      ? { startTick: walk.startTick, durationTicks: walk.endTick - walk.startTick }
      : null
  const selectedLongerThanWalk =
    !!walkWindow &&
    selected.length === 1 &&
    selected[0]!.startTick <= walkWindow.startTick &&
    selected[0]!.endTick >= walkWindow.startTick + walkWindow.durationTicks &&
    selected[0]!.endTick - selected[0]!.startTick > walkWindow.durationTicks

  return resolveSketchApplyTarget({
    playheadTick: opts.playheadTick,
    measureTicks: opts.measureTicks,
    selectedSpans: selectedLongerThanWalk ? [] : selected,
    inspectRange: opts.inspectRange,
    momentWindow: opts.momentWindow ?? walkWindow,
    melodyNote: opts.melodyNote,
  })
}
