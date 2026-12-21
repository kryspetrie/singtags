/**
 * Pointer place / resize / move gestures for the sheet measure layout lane.
 */
import { computed, ref, type Ref } from 'vue'
import {
  measureIndexRange,
  moveSheetMeasureLayoutBlock,
  stretchSheetMeasureLayoutMap,
  type SheetMeasureLayoutPatch,
  type SheetMeasureLayoutSection,
} from '../../lib/tagRoll/sheetMarkLayout'

const PLACE_SLOP_PX = 4
const EDGE_PX = 8

type PlaceGesture = {
  kind: 'place'
  anchor: number
  start: number
  end: number
  pointerId: number
  originX: number
  moved: boolean
}
type ResizeGesture = {
  kind: 'resize'
  edge: 'start' | 'end'
  fixed: number
  start: number
  end: number
  originStart: number
  originEnd: number
  seed: SheetMeasureLayoutPatch
  pointerId: number
}
type MoveGesture = {
  kind: 'move'
  grabOffset: number
  start: number
  end: number
  sources: number[]
  pointerId: number
}

export type SheetMeasureLaneGesture = PlaceGesture | ResizeGesture | MoveGesture

type GestureStore = {
  beginFormatGesture: () => void
  endFormatGesture: () => void
  replaceSheetMeasureLayout: (map: Record<number, SheetMeasureLayoutPatch>) => void
}

export function useSheetMeasureLaneGestures(opts: {
  store: GestureStore
  trackEl: Ref<HTMLElement | null>
  scrollX: Ref<number>
  measureW: Ref<number>
  measureCount: Ref<number>
  sheetMeasureLayout: Ref<Record<number, SheetMeasureLayoutPatch> | undefined>
  sections: Ref<readonly SheetMeasureLayoutSection[]>
  selectedSorted: Ref<readonly number[]>
  setSelected: (indices: number[]) => void
  focusLane: () => void
}) {
  const liveGesture = ref<SheetMeasureLaneGesture | null>(null)
  const hoverEdge = ref<'start' | 'end' | null>(null)

  function measureIndexFromClientX(clientX: number): number {
    const track = opts.trackEl.value
    if (!track) return 0
    const rect = track.getBoundingClientRect()
    const x = clientX - rect.left + opts.scrollX.value
    return Math.max(
      0,
      Math.min(opts.measureCount.value - 1, Math.floor(x / opts.measureW.value)),
    )
  }

  function hitSection(mi: number): SheetMeasureLayoutSection | null {
    return opts.sections.value.find((s) => mi >= s.start && mi <= s.end) ?? null
  }

  function sectionIsSelected(sec: SheetMeasureLayoutSection): boolean {
    const s = opts.selectedSorted.value
    if (!s.length) return false
    return (
      s[0] === sec.start &&
      s[s.length - 1] === sec.end &&
      s.length === sec.end - sec.start + 1
    )
  }

  function defaultPlaceSeed(): SheetMeasureLayoutPatch {
    return { chordOffsetY: 0, exprOffsetY: 0 }
  }

  function commitPlace(start: number, end: number): void {
    const lo = Math.min(start, end)
    const hi = Math.max(start, end)
    const seed = defaultPlaceSeed()
    const next = stretchSheetMeasureLayoutMap(
      opts.sheetMeasureLayout.value,
      seed,
      lo,
      hi,
      lo,
      hi,
      opts.measureCount.value,
    )
    opts.store.replaceSheetMeasureLayout(next)
    opts.setSelected(measureIndexRange(lo, hi))
  }

  function commitResizeFixed(g: ResizeGesture): void {
    const map = stretchSheetMeasureLayoutMap(
      opts.sheetMeasureLayout.value,
      g.seed,
      g.originStart,
      g.originEnd,
      g.start,
      g.end,
      opts.measureCount.value,
    )
    opts.store.replaceSheetMeasureLayout(map)
    opts.setSelected(measureIndexRange(g.start, g.end))
  }

  function commitMove(g: MoveGesture): void {
    const { map, destIndices } = moveSheetMeasureLayoutBlock(
      opts.sheetMeasureLayout.value,
      g.sources,
      g.start,
      opts.measureCount.value,
    )
    opts.store.replaceSheetMeasureLayout(map)
    if (destIndices.length) opts.setSelected(destIndices)
  }

  function onTrackPointerDown(e: PointerEvent): void {
    if (e.button !== 0) return
    const track = opts.trackEl.value
    if (!track) return
    e.preventDefault()
    track.setPointerCapture?.(e.pointerId)
    opts.focusLane()
    const mi = measureIndexFromClientX(e.clientX)
    const hit = hitSection(mi)

    if (hit && sectionIsSelected(hit)) {
      const x = e.clientX - track.getBoundingClientRect().left + opts.scrollX.value
      const left = hit.start * opts.measureW.value
      const right = (hit.end + 1) * opts.measureW.value
      const edge: 'start' | 'end' | null =
        x - left <= EDGE_PX ? 'start' : right - x <= EDGE_PX ? 'end' : null
      if (edge) {
        opts.store.beginFormatGesture()
        liveGesture.value = {
          kind: 'resize',
          edge,
          fixed: edge === 'start' ? hit.end : hit.start,
          start: hit.start,
          end: hit.end,
          originStart: hit.start,
          originEnd: hit.end,
          seed: { ...hit.patch },
          pointerId: e.pointerId,
        }
        return
      }
      opts.store.beginFormatGesture()
      liveGesture.value = {
        kind: 'move',
        grabOffset: mi - hit.start,
        start: hit.start,
        end: hit.end,
        sources: measureIndexRange(hit.start, hit.end),
        pointerId: e.pointerId,
      }
      return
    }

    if (hit) {
      opts.setSelected(measureIndexRange(hit.start, hit.end))
      return
    }

    opts.store.beginFormatGesture()
    liveGesture.value = {
      kind: 'place',
      anchor: mi,
      start: mi,
      end: mi,
      pointerId: e.pointerId,
      originX: e.clientX,
      moved: false,
    }
  }

  function onTrackPointerMove(e: PointerEvent): void {
    const g = liveGesture.value
    if (!g || e.pointerId !== g.pointerId) {
      const mi = measureIndexFromClientX(e.clientX)
      const hit = hitSection(mi)
      if (hit && sectionIsSelected(hit) && opts.trackEl.value) {
        const x =
          e.clientX - opts.trackEl.value.getBoundingClientRect().left + opts.scrollX.value
        const left = hit.start * opts.measureW.value
        const right = (hit.end + 1) * opts.measureW.value
        hoverEdge.value =
          x - left <= EDGE_PX ? 'start' : right - x <= EDGE_PX ? 'end' : null
      } else {
        hoverEdge.value = null
      }
      return
    }

    const mi = measureIndexFromClientX(e.clientX)
    if (g.kind === 'place') {
      if (!g.moved && Math.abs(e.clientX - g.originX) >= PLACE_SLOP_PX) {
        g.moved = true
      }
      g.start = Math.min(g.anchor, mi)
      g.end = Math.max(g.anchor, mi)
      liveGesture.value = { ...g }
      return
    }
    if (g.kind === 'resize') {
      if (g.edge === 'start') {
        g.start = Math.min(mi, g.fixed)
        g.end = g.fixed
      } else {
        g.end = Math.max(mi, g.fixed)
        g.start = g.fixed
      }
      liveGesture.value = { ...g }
      opts.setSelected(measureIndexRange(g.start, g.end))
      return
    }
    if (g.kind === 'move') {
      const span = g.sources.length
      const destStart = Math.max(
        0,
        Math.min(opts.measureCount.value - span, mi - g.grabOffset),
      )
      g.start = destStart
      g.end = destStart + span - 1
      liveGesture.value = { ...g }
      opts.setSelected(measureIndexRange(g.start, g.end))
    }
  }

  function onTrackPointerUp(e: PointerEvent): void {
    const g = liveGesture.value
    if (!g || e.pointerId !== g.pointerId) return
    try {
      if (g.kind === 'place') {
        commitPlace(
          g.moved || g.start !== g.end ? g.start : g.anchor,
          g.moved || g.start !== g.end ? g.end : g.anchor,
        )
      } else if (g.kind === 'resize') {
        commitResizeFixed(g)
      } else if (g.kind === 'move') {
        commitMove(g)
      }
    } finally {
      liveGesture.value = null
      hoverEdge.value = null
      opts.store.endFormatGesture()
    }
  }

  function onTrackPointerCancel(e: PointerEvent): void {
    const g = liveGesture.value
    if (!g || g.pointerId !== e.pointerId) return
    if (g.kind === 'resize') {
      opts.setSelected(measureIndexRange(g.originStart, g.originEnd))
    } else if (g.kind === 'move') {
      const src0 = g.sources[0]
      const srcN = g.sources[g.sources.length - 1]
      if (src0 != null && srcN != null) opts.setSelected(measureIndexRange(src0, srcN))
    } else {
      opts.setSelected([])
    }
    liveGesture.value = null
    hoverEdge.value = null
    opts.store.endFormatGesture()
  }

  const placePreview = computed(() => {
    const g = liveGesture.value
    if (!g || g.kind !== 'place') return null
    return { start: g.start, end: g.end }
  })

  const stretchPreview = computed(() => {
    const g = liveGesture.value
    if (!g || (g.kind !== 'resize' && g.kind !== 'move')) return null
    return { start: g.start, end: g.end }
  })

  function sectionIsDragging(sec: SheetMeasureLayoutSection): boolean {
    const g = liveGesture.value
    if (!g) return false
    if (g.kind === 'resize') {
      return sec.start === g.originStart && sec.end === g.originEnd
    }
    if (g.kind === 'move') {
      return sec.start === g.sources[0] && sec.end === g.sources[g.sources.length - 1]
    }
    return false
  }

  return {
    liveGesture,
    hoverEdge,
    placePreview,
    stretchPreview,
    sectionIsSelected,
    sectionIsDragging,
    onTrackPointerDown,
    onTrackPointerMove,
    onTrackPointerUp,
    onTrackPointerCancel,
  }
}
