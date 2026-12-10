<script setup lang="ts">
/**
 * Measure-layout overrides as Sketch-like sections on a measure grid.
 * Drag empty track to place; drag edges to stretch; drag body to move.
 * Tweaks (Chord/Expr Y, clear, clipboard) live in the Format dock.
 */
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from 'vue'
import type { TagRollProject } from '../../lib/tagRoll/types'
import { beatTicks, measureTicks } from '../../lib/tagRoll/tempoMap'
import { sheetEngraveLengthTicks } from '../../lib/tagRoll/sheetScore/engraveLength'
import { drawLaneTimeGrid } from '../../lib/tagRoll/laneTimeGrid'
import {
  cloneSheetMeasureLayoutPatch,
  measureIndexRange,
  moveSheetMeasureLayoutBlock,
  stretchSheetMeasureLayoutMap,
  type SheetMeasureLayoutPatch,
  type SheetMeasureLayoutSection,
} from '../../lib/tagRoll/sheetMarkLayout'
import {
  collectSheetCustomizationKindsByMeasure,
  groupSheetCustomizationSections,
  type SheetCustomizationSection,
} from '../../lib/tagRoll/sheetMeasureCustomizations'
import { collectSheetChordMarkSpans } from '../../lib/tagRoll/sheetChordMarks'
import type { SheetChordDetectSegment } from '../../lib/tagRoll/sheetChordMarks'
import {
  copySheetMeasureLayoutClipboard,
  markSheetMeasureLayoutClipboardCut,
  pasteSheetMeasureLayoutClipboard,
} from '../../lib/tagRoll/sheetMeasureLayoutClipboard'
import type { SheetLayoutHotkeyAction } from '../../lib/tagRoll/sheetLayoutHotkeys'
import {
  resolveSheetLayoutHotkey,
  sheetLayoutHotkeyContextFromEvent,
  sheetLayoutHotkeyShouldPrevent,
} from '../../lib/tagRoll/sheetLayoutHotkeys'
import { tagRollTip } from '../../lib/tagRoll/shortcuts'
import { useTagRollStore } from '../../stores/tagRoll'
import TagRollBottomLaneShell from './TagRollBottomLaneShell.vue'

const TRACK_H = 44
const PLACE_SLOP_PX = 4
const EDGE_PX = 8

const props = defineProps<{
  project: TagRollProject
  selectedIndices: number[]
  troubleIndices: number[]
  detectSegments?: readonly SheetChordDetectSegment[]
}>()

const emit = defineEmits<{
  'update:selectedIndices': [indices: number[]]
  autoFix: [indices: number[] | undefined]
}>()

const store = useTagRollStore()
const laneEl = ref<HTMLElement | null>(null)
const trackEl = ref<HTMLElement | null>(null)
const gridCanvasRef = ref<HTMLCanvasElement | null>(null)
const scrollX = ref(0)

function focusLane(): void {
  laneEl.value?.focus({ preventScroll: true })
}

const measureCount = computed(() => {
  const mLen = measureTicks(props.project.timeSignature, props.project.ppq)
  const len = sheetEngraveLengthTicks(props.project, mLen)
  return Math.max(1, Math.ceil(len / Math.max(1, mLen)))
})

const beatsPerMeasure = computed(() => {
  const m = measureTicks(props.project.timeSignature, props.project.ppq)
  const b = beatTicks(props.project.timeSignature, props.project.ppq)
  return Math.max(1, Math.round(m / Math.max(1, b)))
})

/** Equal measure columns — Sketch-like strip, not engraved widths. */
const measureW = computed(() => {
  const zoom = props.project.view.sheetZoom || 40
  return Math.max(32, Math.round(zoom * beatsPerMeasure.value * 0.45))
})

const contentW = computed(() => measureCount.value * measureW.value + 24)

const customizationKinds = computed(() => {
  const mLen = measureTicks(props.project.timeSignature, props.project.ppq)
  const chordSpans = collectSheetChordMarkSpans(
    props.project,
    props.detectSegments,
    { forceInclude: true },
  ).map((s) => ({ id: s.id, startTick: s.startTick, variant: s.variant }))
  return collectSheetCustomizationKindsByMeasure({
    measureLen: mLen,
    view: props.project.view,
    chordSpans,
    notes: props.project.notes,
    tempoMarkers: props.project.tempoMarkers,
    expressions: props.project.expressions,
  })
})

/** Measure-layout patches + mark/lyric/rest/expr overrides in those measures. */
const sections = computed((): SheetCustomizationSection[] =>
  groupSheetCustomizationSections(props.project.view, customizationKinds.value),
)

const troubleSet = computed(() => new Set(props.troubleIndices))

const selectedSorted = computed(() =>
  [...props.selectedIndices].sort((a, b) => a - b),
)

const autoPatchedSet = computed(
  () => new Set(store.lastAutoFixMeasureIndices ?? []),
)

const overrideCount = computed(() => sections.value.length)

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

const liveGesture = ref<PlaceGesture | ResizeGesture | MoveGesture | null>(null)
const hoverEdge = ref<'start' | 'end' | null>(null)

function setSelected(indices: number[]): void {
  emit(
    'update:selectedIndices',
    [...new Set(indices.filter((i) => i >= 0 && i < measureCount.value))].sort(
      (a, b) => a - b,
    ),
  )
}

function sectionStyle(sec: { start: number; end: number }): Record<string, string> {
  const x = sec.start * measureW.value - scrollX.value
  const w = (sec.end - sec.start + 1) * measureW.value
  return {
    transform: `translate3d(${x}px, 0, 0)`,
    width: `${Math.max(8, w)}px`,
  }
}

function measureIndexFromClientX(clientX: number): number {
  const track = trackEl.value
  if (!track) return 0
  const rect = track.getBoundingClientRect()
  const x = clientX - rect.left + scrollX.value
  return Math.max(0, Math.min(measureCount.value - 1, Math.floor(x / measureW.value)))
}

function hitSection(mi: number): SheetMeasureLayoutSection | null {
  return sections.value.find((s) => mi >= s.start && mi <= s.end) ?? null
}

function sectionIsSelected(sec: SheetMeasureLayoutSection): boolean {
  const s = selectedSorted.value
  if (!s.length) return false
  return (
    s[0] === sec.start &&
    s[s.length - 1] === sec.end &&
    s.length === sec.end - sec.start + 1
  )
}

function sectionIsAuto(sec: SheetMeasureLayoutSection): boolean {
  const auto = autoPatchedSet.value
  for (let i = sec.start; i <= sec.end; i++) {
    if (auto.has(i)) return true
  }
  return false
}

function sectionHasTrouble(sec: SheetMeasureLayoutSection): boolean {
  for (let i = sec.start; i <= sec.end; i++) {
    if (troubleSet.value.has(i)) return true
  }
  return false
}

function sectionLabel(sec: { start: number; end: number }): string {
  if (sec.start === sec.end) return `m${sec.start + 1}`
  return `m${sec.start + 1}–${sec.end + 1}`
}

function defaultPlaceSeed(): SheetMeasureLayoutPatch {
  return { chordOffsetY: 0, exprOffsetY: 0 }
}

function selectTrouble(): void {
  setSelected([...props.troubleIndices])
}

function autoFixTrouble(): void {
  const targets = props.selectedIndices.length
    ? props.selectedIndices
    : props.troubleIndices
  emit('autoFix', targets.length ? targets : undefined)
}

function commitPlace(start: number, end: number): void {
  const lo = Math.min(start, end)
  const hi = Math.max(start, end)
  const seed = defaultPlaceSeed()
  const next = stretchSheetMeasureLayoutMap(
    props.project.view.sheetMeasureLayout,
    seed,
    lo,
    hi,
    lo,
    hi,
    measureCount.value,
  )
  store.replaceSheetMeasureLayout(next)
  setSelected(measureIndexRange(lo, hi))
}

function commitResizeFixed(g: ResizeGesture): void {
  const map = stretchSheetMeasureLayoutMap(
    props.project.view.sheetMeasureLayout,
    g.seed,
    g.originStart,
    g.originEnd,
    g.start,
    g.end,
    measureCount.value,
  )
  store.replaceSheetMeasureLayout(map)
  setSelected(measureIndexRange(g.start, g.end))
}

function commitMove(g: MoveGesture): void {
  const { map, destIndices } = moveSheetMeasureLayoutBlock(
    props.project.view.sheetMeasureLayout,
    g.sources,
    g.start,
    measureCount.value,
  )
  store.replaceSheetMeasureLayout(map)
  if (destIndices.length) setSelected(destIndices)
}

function onTrackPointerDown(e: PointerEvent): void {
  if (e.button !== 0) return
  const track = trackEl.value
  if (!track) return
  e.preventDefault()
  track.setPointerCapture?.(e.pointerId)
  focusLane()
  const mi = measureIndexFromClientX(e.clientX)
  const hit = hitSection(mi)

  if (hit && sectionIsSelected(hit)) {
    const x = e.clientX - track.getBoundingClientRect().left + scrollX.value
    const left = hit.start * measureW.value
    const right = (hit.end + 1) * measureW.value
    const edge: 'start' | 'end' | null =
      x - left <= EDGE_PX ? 'start' : right - x <= EDGE_PX ? 'end' : null
    if (edge) {
      store.beginFormatGesture()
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
    store.beginFormatGesture()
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
    setSelected(measureIndexRange(hit.start, hit.end))
    return
  }

  store.beginFormatGesture()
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
    if (hit && sectionIsSelected(hit) && trackEl.value) {
      const x = e.clientX - trackEl.value.getBoundingClientRect().left + scrollX.value
      const left = hit.start * measureW.value
      const right = (hit.end + 1) * measureW.value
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
    setSelected(measureIndexRange(g.start, g.end))
    return
  }
  if (g.kind === 'move') {
    const span = g.sources.length
    const destStart = Math.max(
      0,
      Math.min(measureCount.value - span, mi - g.grabOffset),
    )
    g.start = destStart
    g.end = destStart + span - 1
    liveGesture.value = { ...g }
    setSelected(measureIndexRange(g.start, g.end))
  }
}

function onTrackPointerUp(e: PointerEvent): void {
  const g = liveGesture.value
  if (!g || e.pointerId !== g.pointerId) return
  try {
    if (g.kind === 'place') {
      commitPlace(g.moved || g.start !== g.end ? g.start : g.anchor, g.moved || g.start !== g.end ? g.end : g.anchor)
    } else if (g.kind === 'resize') {
      commitResizeFixed(g)
    } else if (g.kind === 'move') {
      commitMove(g)
    }
  } finally {
    liveGesture.value = null
    hoverEdge.value = null
    store.endFormatGesture()
  }
}

function onTrackPointerCancel(e: PointerEvent): void {
  const g = liveGesture.value
  if (!g || g.pointerId !== e.pointerId) return
  if (g.kind === 'resize') {
    setSelected(measureIndexRange(g.originStart, g.originEnd))
  } else if (g.kind === 'move') {
    const src0 = g.sources[0]
    const srcN = g.sources[g.sources.length - 1]
    if (src0 != null && srcN != null) setSelected(measureIndexRange(src0, srcN))
  } else {
    setSelected([])
  }
  liveGesture.value = null
  hoverEdge.value = null
  store.endFormatGesture()
}

function onTrackScroll(): void {
  scrollX.value = trackEl.value?.scrollLeft ?? 0
  drawGrid()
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

function drawGrid(): void {
  const canvas = gridCanvasRef.value
  const track = trackEl.value
  if (!canvas || !track) return
  const dpr = Math.max(1, window.devicePixelRatio || 1)
  const w = track.clientWidth
  const h = TRACK_H
  canvas.width = Math.max(1, Math.floor(w * dpr))
  canvas.height = Math.max(1, Math.floor(h * dpr))
  canvas.style.width = `${w}px`
  canvas.style.height = `${h}px`
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, w, h)

  const styles = getComputedStyle(laneEl.value ?? document.body)
  const measureColor = styles.getPropertyValue('--text').trim() || '#888'
  const beatColor = styles.getPropertyValue('--muted').trim() || '#666'
  const mTicks = measureTicks(props.project.timeSignature, props.project.ppq)
  const lengthTicks = mTicks * measureCount.value
  const ppq = props.project.ppq
  drawLaneTimeGrid(ctx, {
    scrollX: scrollX.value,
    cellW: (measureW.value * ppq) / mTicks,
    lengthTicks,
    timeSignature: props.project.timeSignature,
    height: h,
    width: w,
    measureColor,
    beatColor,
    measureAlpha: 0.45,
    beatAlpha: 0.2,
  })

  ctx.fillStyle = beatColor
  ctx.globalAlpha = 0.8
  ctx.font = '10px ui-sans-serif, system-ui, sans-serif'
  ctx.textBaseline = 'top'
  for (let i = 0; i < measureCount.value; i++) {
    const x = i * measureW.value - scrollX.value + 4
    if (x < -24 || x > w + 4) continue
    ctx.fillText(String(i + 1), x, 3)
  }
  ctx.globalAlpha = 1
}

let ro: ResizeObserver | null = null
onMounted(() => {
  drawGrid()
  if (trackEl.value) {
    ro = new ResizeObserver(() => drawGrid())
    ro.observe(trackEl.value)
  }
})

onBeforeUnmount(() => {
  ro?.disconnect()
  if (liveGesture.value) store.endFormatGesture()
})

watch(
  [measureCount, measureW, () => props.project.timeSignature, scrollX],
  () => {
    void nextTick(drawGrid)
  },
)

watch(measureCount, (n) => {
  if (props.selectedIndices.some((i) => i >= n)) {
    setSelected(props.selectedIndices.filter((i) => i < n))
  }
})

function inspectPatchForSelection(): SheetMeasureLayoutPatch {
  const s = selectedSorted.value
  if (!s.length) return {}
  return (
    cloneSheetMeasureLayoutPatch(props.project.view.sheetMeasureLayout?.[s[0]!]) ?? {
      chordOffsetY: 0,
      exprOffsetY: 0,
    }
  )
}

function nudgeSelectionY(delta: number, field: 'chordOffsetY' | 'exprOffsetY'): void {
  if (!selectedSorted.value.length) return
  const patch = inspectPatchForSelection()
  store.setSheetMeasureLayoutMany(selectedSorted.value, {
    ...patch,
    [field]: (patch[field] ?? 0) + delta,
  })
}

function clearSelectionTweaks(): void {
  if (!selectedSorted.value.length) return
  store.clearSheetCustomizationsInMeasures(selectedSorted.value, {
    detectSegments: props.detectSegments,
  })
  setSelected([])
}

function copyTweaks(): void {
  copySheetMeasureLayoutClipboard(
    props.project.view.sheetMeasureLayout,
    selectedSorted.value,
    inspectPatchForSelection(),
  )
}

function cutTweaks(): void {
  copyTweaks()
  markSheetMeasureLayoutClipboardCut()
  store.clearSheetCustomizationsInMeasures(selectedSorted.value, {
    detectSegments: props.detectSegments,
  })
  setSelected([])
}

function pasteTweaks(): void {
  if (!selectedSorted.value.length) return
  const result = pasteSheetMeasureLayoutClipboard(
    props.project.view.sheetMeasureLayout,
    selectedSorted.value[0]!,
    measureCount.value,
  )
  if (!result) return
  store.replaceSheetMeasureLayout(result.map)
  if (result.destIndices.length) setSelected(result.destIndices)
}

function handleLayoutHotkeyAction(action: SheetLayoutHotkeyAction): boolean {
  switch (action.type) {
    case 'nudgeMeasureY': {
      if (!selectedSorted.value.length) return false
      nudgeSelectionY(action.delta, action.field)
      return true
    }
    case 'clearMeasureTweaks':
      clearSelectionTweaks()
      return true
    case 'copyMeasureTweaks':
      copyTweaks()
      return true
    case 'cutMeasureTweaks':
      cutTweaks()
      return true
    case 'pasteMeasureTweaks':
      pasteTweaks()
      return true
    default:
      return false
  }
}

function onLaneKey(ev: KeyboardEvent): void {
  const action = resolveSheetLayoutHotkey(
    ev,
    sheetLayoutHotkeyContextFromEvent(ev, {
      markSelected: false,
      measuresSelected: selectedSorted.value.length > 0,
    }),
  )
  if (!sheetLayoutHotkeyShouldPrevent(action)) return
  ev.preventDefault()
  handleLayoutHotkeyAction(action)
}

defineExpose({ focusLane, handleLayoutHotkeyAction })
</script>

<template>
  <div
    ref="laneEl"
    class="measure-lane-host"
    tabindex="0"
    aria-label="Sheet measure layout"
    @keydown="onLaneKey"
  >
    <TagRollBottomLaneShell label="Layout" density="compact" :left-gutter-px="88">
      <template #gutter>
        <button
          type="button"
          class="gutter-btn"
          :disabled="!troubleIndices.length"
          :title="tagRollTip('Select measures that currently have mark overlaps')"
          @click="selectTrouble"
        >
          Trouble
        </button>
        <button
          type="button"
          class="gutter-btn primary"
          :disabled="!troubleIndices.length && !selectedIndices.length"
          :title="tagRollTip('Lift Chord/Expr Y on trouble (or selected) measures')"
          @click="autoFixTrouble"
        >
          Auto-fix
        </button>
        <span class="gutter-meta muted">
          {{ overrideCount }} sec
          <template v-if="troubleIndices.length"> · {{ troubleIndices.length }}!</template>
        </span>
      </template>

      <div class="track-wrap">
        <div class="grid-wrap">
          <canvas ref="gridCanvasRef" class="grid-canvas" aria-hidden="true" />
          <div
            ref="trackEl"
            class="track"
            :class="{
              placing: liveGesture?.kind === 'place',
              resizing: liveGesture?.kind === 'resize',
              moving: liveGesture?.kind === 'move',
              'edge-start': hoverEdge === 'start',
              'edge-end': hoverEdge === 'end',
            }"
            role="listbox"
            aria-label="Layout override sections"
            aria-multiselectable="false"
            :title="tagRollTip('Drag empty to place a section; edges stretch; body moves. Boxes also appear for dragged marks/lyrics/rests — Delete clears that measure’s customizations.')"
            @scroll="onTrackScroll"
            @pointerdown="onTrackPointerDown"
            @pointermove="onTrackPointerMove"
            @pointerup="onTrackPointerUp"
            @pointercancel="onTrackPointerCancel"
          >
            <div class="track-inner" :style="{ width: `${contentW}px`, height: `${TRACK_H}px` }">
              <div
                v-for="sec in sections"
                :key="sec.id"
                class="section"
                role="option"
                :aria-selected="sectionIsSelected(sec)"
                :class="{
                  selected: sectionIsSelected(sec),
                  auto: sectionIsAuto(sec),
                  trouble: sectionHasTrouble(sec),
                  dragging: sectionIsDragging(sec),
                }"
                :style="sectionStyle(sec)"
              >
                <span class="handle start" aria-hidden="true" />
                <span class="lab">{{ sectionLabel(sec) }}</span>
                <span class="handle end" aria-hidden="true" />
              </div>

              <div
                v-if="placePreview"
                class="section ghost"
                :style="sectionStyle(placePreview)"
                aria-hidden="true"
              >
                <span class="lab">{{ sectionLabel(placePreview) }}</span>
              </div>

              <div
                v-if="stretchPreview"
                class="section ghost"
                :class="{ move: liveGesture?.kind === 'move' }"
                :style="sectionStyle(stretchPreview)"
                aria-hidden="true"
              >
                <span class="lab">{{ sectionLabel(stretchPreview) }}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </TagRollBottomLaneShell>
  </div>
</template>

<style scoped>
.measure-lane-host {
  min-width: 0;
  outline: none;
}
.measure-lane-host:focus-visible {
  outline: 2px solid color-mix(in srgb, var(--accent) 45%, transparent);
  outline-offset: -2px;
}
.gutter-btn {
  width: 100%;
  max-width: 100%;
  padding: 0.1rem 0.2rem;
  min-height: 1.35rem;
  border: 1px solid var(--border);
  border-radius: 5px;
  background: color-mix(in srgb, var(--accent) 12%, var(--surface));
  color: var(--text);
  font: inherit;
  font-size: 0.62rem;
  font-weight: 700;
  letter-spacing: 0.01em;
  cursor: pointer;
}
.gutter-btn.primary {
  background: color-mix(in srgb, var(--accent) 22%, var(--surface));
}
.gutter-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.gutter-btn:not(:disabled):hover {
  background: color-mix(in srgb, var(--accent) 28%, var(--surface));
}
.gutter-meta {
  display: block;
  margin-top: 0.15rem;
  font-size: 0.62rem;
  line-height: 1.2;
  text-align: center;
}
.muted {
  color: var(--muted);
}
.track-wrap {
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  min-height: 44px;
  height: 100%;
  margin: 0.12rem 0.12rem 0.12rem 0;
}
.grid-wrap {
  position: relative;
  flex: 1 1 auto;
  min-height: 44px;
  overflow: hidden;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: color-mix(in srgb, var(--surface) 92%, var(--bg, var(--surface)));
}
.grid-canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
  z-index: 0;
}
.track {
  position: absolute;
  inset: 0;
  z-index: 1;
  overflow-x: auto;
  overflow-y: hidden;
  touch-action: none;
  cursor: crosshair;
}
.track.edge-start,
.track.edge-end,
.track.resizing {
  cursor: ew-resize;
}
.track.moving {
  cursor: grabbing;
}
.track-inner {
  position: relative;
  min-height: 100%;
}
.section {
  position: absolute;
  top: 6px;
  bottom: 6px;
  box-sizing: border-box;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.15rem;
  border: 1px solid color-mix(in srgb, var(--accent) 45%, var(--border));
  border-radius: 7px;
  background: color-mix(in srgb, var(--accent) 18%, var(--surface));
  color: var(--text);
  font-size: 0.68rem;
  font-weight: 650;
  font-variant-numeric: tabular-nums;
  pointer-events: none;
  user-select: none;
}
.section.selected {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
  z-index: 2;
  background: color-mix(in srgb, var(--accent) 28%, var(--surface));
}
.section.trouble {
  border-color: color-mix(in srgb, #c45c26 65%, var(--border));
}
.section.auto {
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--accent) 40%, transparent);
}
.section.dragging {
  opacity: 0.28;
}
.section.ghost {
  border-style: dashed;
  background: color-mix(in srgb, var(--accent) 14%, var(--surface));
  opacity: 0.9;
  z-index: 3;
}
.section.ghost.move {
  background: color-mix(in srgb, var(--accent) 22%, var(--surface));
}
.handle {
  position: absolute;
  top: 2px;
  bottom: 2px;
  width: 5px;
  border-radius: 2px;
  background: color-mix(in srgb, var(--accent) 40%, transparent);
}
.handle.start {
  left: 2px;
}
.handle.end {
  right: 2px;
}
.lab {
  padding: 0 0.45rem;
  white-space: nowrap;
}
</style>
