<script setup lang="ts">
/**
 * FFT Analyze — fixed-height filled bezier spectrum; guides / resolution / smooth / peak-hold.
 */
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { noteFromHz } from '../../domain/tuner/noteFromHz'
import type { FftPeak, FftSpectrumView } from '../../audio/tuner/fftPeaks'
import type { ChordStackScore } from '../../domain/tuner/chordStack'
import {
  isMusicalScaleMode,
  prefsForPitchRange,
  type DigitalTunerPrefs,
  type PitchRangeId,
} from '../../lib/preferences/digitalTuner'
import {
  matchPitchRangeId,
  panPitchBand,
  zoomPitchBand,
} from '../../domain/tuner/pitchRange'
import {
  cancelScheduledTunerPaint,
  scheduleTunerPaint,
} from '../../lib/tuner/canvasPaint'
import { TUNER_SURFACE_LABELS } from '../../domain/tuner/surfaceLabels'
import {
  paintTunerFftFrame,
  xToHz,
  type FftPaintPt,
  type FftPaintState,
} from './paintTunerFftFrame'
import TunerFftOptionsPanel from './TunerFftOptionsPanel.vue'
import TunerFftPeakStrip from './TunerFftPeakStrip.vue'

const props = withDefaults(
  defineProps<{
    spectrum: FftSpectrumView | null
    paused: boolean
    prefs: DigitalTunerPrefs
    /** Resolved concert A for scale guides + in-tune coloring. */
    a4Hz?: number
    /** |¢| window for “in tune” peak highlight (default prefs / 15). */
    windowCents?: number
    /** Chord intonation scored from spectral fundamentals. */
    chordScore?: ChordStackScore | null
    chordStatusLabel?: string | null
    /** 10-foot mode — canvas only, no options / audition chrome. */
    glance?: boolean
  }>(),
  { glance: false, a4Hz: 440, windowCents: 15, chordScore: null, chordStatusLabel: null },
)

const emit = defineEmits<{
  /** @deprecated Prefer holdPeakStart — kept for chip one-shots if needed. */
  playPeak: [hz: number]
  /** Sustain reference tone(s) while the pointer is down. */
  holdPeakStart: [hz: number[]]
  /** Retune a single-partial hold as the pointer moves. */
  holdPeakMove: [hz: number]
  holdPeakEnd: []
  auditionSelected: [hz: number[]]
  patch: [Partial<DigitalTunerPrefs>]
}>()

const SLOT_COUNT = 6

const canvasRef = ref<HTMLCanvasElement | null>(null)
/** Selection keyed by stable peak id (not rounded Hz). */
const selectedIds = ref<Set<number>>(new Set())
/** Readout cursor — CSS x in the canvas (null when pointer left). */
const cursorX = ref<number | null>(null)
/**
 * Edit Window mode — drag/scroll pans & zooms the analysis band.
 * When off, press-hold sounds the pitch under the cursor.
 */
const editWindow = ref(false)
/** True while a canvas / Hear-stack press is sustaining a tone. */
const holdingTone = ref(false)
const paintKey = {}
let ro: ResizeObserver | null = null
/** Canvas pointer-down origin — used to distinguish tap-select vs drag. */
let pressOrigin: { x: number; y: number; hz: number } | null = null
/** Horizontal pan — pointer-down origin + band at press. */
let panDrag: { startX: number; minHz: number; maxHz: number; pointerId: number } | null = null
let stackHoldActive = false
/** Chip press start (ms) — short press toggles Hear-stack selection. */
let chipPressAtMs = 0
let chipPressPeak: FftPeak | null = null

const paintState: FftPaintState = {
  canvas: null,
  ctx: null,
  theme: null,
  ptsBuf: [] as FftPaintPt[],
  spectrum: null,
  prefs: props.prefs,
  a4Hz: props.a4Hz,
  windowCents: props.windowCents,
  glance: props.glance,
  selectedIds: selectedIds.value,
  cursorX: null,
}

const freqPreset = computed(() =>
  props.prefs.pitchRangeId === 'custom'
    ? 'custom'
    : matchPitchRangeId(props.prefs.pitchFMinHz, props.prefs.pitchFMaxHz),
)

const bandHint = computed(() => {
  const lo = props.prefs.pitchFMinHz
  const hi = props.prefs.pitchFMaxHz
  if (!isMusicalScaleMode(props.prefs.scaleMode)) {
    return `${Math.round(lo)}–${Math.round(hi)} Hz`
  }
  const a4 = props.a4Hz ?? 440
  const nLo = noteFromHz(lo, a4)?.name
  const nHi = noteFromHz(hi, a4)?.name
  if (nLo && nHi) return `${nLo}–${nHi}`
  return `${Math.round(lo)}–${Math.round(hi)} Hz`
})

function applyCustomBand(minHz: number, maxHz: number): void {
  emit('patch', prefsForPitchRange('custom', minHz, maxHz))
}

function setFreqPreset(id: string): void {
  if (id === 'custom') {
    emit(
      'patch',
      prefsForPitchRange('custom', props.prefs.pitchFMinHz, props.prefs.pitchFMaxHz),
    )
    return
  }
  emit('patch', prefsForPitchRange(id as PitchRangeId))
}

/** Fixed 6 chip slots — empty cells keep layout from jumping. */
const peakSlots = computed((): (FftPeak | null)[] => {
  const bySlot = new Map<number, FftPeak>()
  for (const p of props.spectrum?.peaks ?? []) {
    const slot = p.slot
    if (slot == null || slot < 0 || slot >= SLOT_COUNT) continue
    bySlot.set(slot, p)
  }
  return Array.from({ length: SLOT_COUNT }, (_, i) => bySlot.get(i) ?? null)
})

const occupiedPeaks = computed(() => peakSlots.value.filter((p): p is FftPeak => p != null))

const anyPeaks = computed(() => occupiedPeaks.value.length > 0)

/** Strongest chip salience — intensity bars are relative to this. */
const peakIntensityScale = computed(() => {
  let max = 0
  for (const p of occupiedPeaks.value) max = Math.max(max, p.salience)
  return max > 1e-6 ? max : 1
})

function peakIntensity(p: FftPeak): number {
  return Math.max(0.1, Math.min(1, p.salience / peakIntensityScale.value))
}

function requestPaint(): void {
  scheduleTunerPaint(paintKey, paint)
}

function peakId(p: FftPeak): number {
  return p.id ?? Math.round(p.hz)
}

function toggleSelect(p: FftPeak): void {
  const id = peakId(p)
  const next = new Set(selectedIds.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  selectedIds.value = next
}

/** Peaks the Hear-stack button will resynth — selection if any, else all visible. */
const auditionPeaks = computed(() => {
  const occupied = occupiedPeaks.value
  if (!occupied.length) return [] as FftPeak[]
  if (!selectedIds.value.size) return occupied
  const picked = occupied.filter((p) => selectedIds.value.has(peakId(p)))
  return picked.length ? picked : occupied
})

const auditionLabel = computed(() => {
  const n = auditionPeaks.value.length
  if (!n) return 'Hear stack'
  if (selectedIds.value.size) return `Hear selected (${n})`
  return n === 1 ? 'Hear peak' : `Hear stack (${n})`
})

const auditionTitle = computed(() => {
  if (!anyPeaks.value) {
    return 'Hold to sound the detected stack once peaks appear'
  }
  if (selectedIds.value.size) {
    return 'Hold to sound the selected peak chips together'
  }
  return 'Hold to sound all detected peaks together — tap chips to limit which ones'
})

function startStackHold(): void {
  const hz = auditionPeaks.value.map((p) => p.hz)
  if (!hz.length) return
  stackHoldActive = true
  holdingTone.value = true
  emit('holdPeakStart', hz)
}

function endStackHold(): void {
  if (!stackHoldActive) return
  stackHoldActive = false
  holdingTone.value = false
  emit('holdPeakEnd')
}

function hzAtClientX(clientX: number): number | null {
  const spec = props.spectrum
  const canvas = canvasRef.value
  if (!spec || !canvas) return null
  const rect = canvas.getBoundingClientRect()
  if (!(rect.width > 0)) return null
  const x = Math.max(0, Math.min(rect.width, clientX - rect.left))
  return xToHz(x, rect.width, spec.fMinHz, spec.fMaxHz)
}

function nearestPeak(hz: number, maxCents = 90): FftPeak | null {
  const spec = props.spectrum
  if (!spec) return null
  let best: FftPeak | null = null
  let bestCents = maxCents
  for (const p of spec.peaks) {
    const c = Math.abs(1200 * Math.log2(hz / p.hz))
    if (c < bestCents) {
      bestCents = c
      best = p
    }
  }
  return best
}

function endCanvasHold(ev?: PointerEvent): void {
  if (!holdingTone.value && !pressOrigin) return
  const origin = pressOrigin
  pressOrigin = null
  if (holdingTone.value) {
    holdingTone.value = false
    emit('holdPeakEnd')
  }
  // Tap (little movement) near a labeled peak → toggle selection.
  if (ev && origin && props.spectrum && canvasRef.value) {
    const rect = canvasRef.value.getBoundingClientRect()
    const x = ev.clientX - rect.left
    const y = ev.clientY - rect.top
    const moved = Math.hypot(x - origin.x, y - origin.y)
    if (moved < 10) {
      const peak = nearestPeak(origin.hz, 90)
      if (peak) toggleSelect(peak)
    }
  }
}

function onChipHoldStart(ev: PointerEvent, peak: FftPeak): void {
  if (ev.button !== 0) return
  chipPressAtMs = typeof performance !== 'undefined' ? performance.now() : Date.now()
  chipPressPeak = peak
  holdingTone.value = true
  emit('holdPeakStart', [peak.hz])
  try {
    ;(ev.currentTarget as HTMLElement).setPointerCapture?.(ev.pointerId)
  } catch {
    /* ignore */
  }
}

function onChipHoldEnd(ev?: PointerEvent): void {
  const peak = chipPressPeak
  const started = chipPressAtMs
  chipPressPeak = null
  chipPressAtMs = 0
  if (holdingTone.value && !stackHoldActive) {
    holdingTone.value = false
    emit('holdPeakEnd')
  }
  if (ev) {
    try {
      ;(ev.currentTarget as HTMLElement).releasePointerCapture?.(ev.pointerId)
    } catch {
      /* ignore */
    }
  }
  // Short tap selects for Hear stack; longer press is hear-only.
  if (peak && started > 0) {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now()
    if (now - started < 280) toggleSelect(peak)
  }
}

function clearReadoutCursor(): void {
  if (cursorX.value == null) return
  cursorX.value = null
  requestPaint()
}

function setReadoutCursorFromClientX(clientX: number): void {
  const canvas = canvasRef.value
  if (!canvas) return
  const rect = canvas.getBoundingClientRect()
  if (!(rect.width > 0)) return
  cursorX.value = Math.max(0, Math.min(rect.width, clientX - rect.left))
  requestPaint()
}

function onCanvasWheel(ev: WheelEvent): void {
  if (!editWindow.value) return
  ev.preventDefault()
  const anchor = hzAtClientX(ev.clientX) ?? undefined
  const factor = Math.exp(ev.deltaY * 0.0018)
  const next = zoomPitchBand(props.prefs.pitchFMinHz, props.prefs.pitchFMaxHz, {
    factor,
    anchorHz: anchor,
    scale: 'log',
  })
  applyCustomBand(next.minHz, next.maxHz)
}

function onCanvasPointerMove(ev: PointerEvent): void {
  setReadoutCursorFromClientX(ev.clientX)
  if (editWindow.value) {
    if (!panDrag || panDrag.pointerId !== ev.pointerId) return
    const canvas = canvasRef.value
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    if (!(rect.width > 0)) return
    // Drag right → window moves toward lower frequencies (left of plot).
    const deltaFraction = (panDrag.startX - ev.clientX) / rect.width
    const next = panPitchBand(panDrag.minHz, panDrag.maxHz, {
      deltaFraction,
      scale: 'log',
    })
    applyCustomBand(next.minHz, next.maxHz)
    return
  }
  if (!holdingTone.value || stackHoldActive || !(ev.buttons & 1)) return
  const hz = hzAtClientX(ev.clientX)
  if (hz != null) emit('holdPeakMove', hz)
}

function onCanvasPointerLeave(ev: PointerEvent): void {
  if (editWindow.value) {
    if (panDrag) return
    clearReadoutCursor()
    return
  }
  if (holdingTone.value && pressOrigin) {
    // Keep sounding if pointer is captured; otherwise release.
    if (canvasRef.value?.hasPointerCapture?.(ev.pointerId)) return
    endCanvasHold()
  }
  if (!holdingTone.value) clearReadoutCursor()
}

function onCanvasPointerDown(ev: PointerEvent): void {
  if (ev.button !== 0) return
  const canvas = canvasRef.value
  const hz = hzAtClientX(ev.clientX)
  if (!canvas || hz == null) return
  const rect = canvas.getBoundingClientRect()
  const x = Math.max(0, Math.min(rect.width, ev.clientX - rect.left))
  cursorX.value = x

  if (editWindow.value) {
    panDrag = {
      startX: ev.clientX,
      minHz: props.prefs.pitchFMinHz,
      maxHz: props.prefs.pitchFMaxHz,
      pointerId: ev.pointerId,
    }
    try {
      canvas.setPointerCapture(ev.pointerId)
    } catch {
      /* ignore */
    }
    requestPaint()
    ev.preventDefault()
    return
  }

  pressOrigin = { x, y: ev.clientY - rect.top, hz }
  holdingTone.value = true
  try {
    canvas.setPointerCapture(ev.pointerId)
  } catch {
    /* ignore */
  }
  emit('holdPeakStart', [hz])
  requestPaint()
  ev.preventDefault()
}

function onCanvasPointerUp(ev: PointerEvent): void {
  if (editWindow.value) {
    if (panDrag && panDrag.pointerId === ev.pointerId) panDrag = null
    try {
      canvasRef.value?.releasePointerCapture?.(ev.pointerId)
    } catch {
      /* ignore */
    }
    return
  }
  endCanvasHold(ev)
  try {
    canvasRef.value?.releasePointerCapture?.(ev.pointerId)
  } catch {
    /* ignore */
  }
}

function paint(): void {
  paintState.canvas = canvasRef.value
  paintState.spectrum = props.spectrum
  paintState.prefs = props.prefs
  paintState.a4Hz = props.a4Hz
  paintState.windowCents = props.windowCents
  paintState.glance = props.glance
  paintState.selectedIds = selectedIds.value
  paintState.cursorX = cursorX.value
  paintTunerFftFrame(paintState)
}

watch(
  () =>
    [
      props.spectrum,
      props.prefs,
      props.a4Hz,
      props.windowCents,
      props.paused,
      selectedIds.value,
      cursorX.value,
      editWindow.value,
    ] as const,
  () => requestPaint(),
  { deep: true },
)

watch(editWindow, (on) => {
  if (on) {
    panDrag = null
    if (holdingTone.value) {
      holdingTone.value = false
      emit('holdPeakEnd')
    }
    pressOrigin = null
  } else {
    panDrag = null
  }
})

watch(
  occupiedPeaks,
  (peaks) => {
    if (!selectedIds.value.size) return
    const live = new Set(peaks.map(peakId))
    let changed = false
    const next = new Set<number>()
    for (const id of selectedIds.value) {
      if (live.has(id)) next.add(id)
      else changed = true
    }
    if (changed) selectedIds.value = next
  },
)

function onFftOptionsToggle(): void {
  const next = !props.prefs.fftOptionsOpen
  if (!next) editWindow.value = false
  emit('patch', { fftOptionsOpen: next })
}

onMounted(() => {
  requestPaint()
  if (canvasRef.value && typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(() => {
      paintState.theme = null
      requestPaint()
    })
    ro.observe(canvasRef.value)
  }
})

onUnmounted(() => {
  if (holdingTone.value || stackHoldActive) {
    holdingTone.value = false
    stackHoldActive = false
    emit('holdPeakEnd')
  }
  cancelScheduledTunerPaint(paintKey)
  ro?.disconnect()
  ro = null
  paintState.ctx = null
  paintState.theme = null
})
</script>

<template>
  <section class="fft" :class="{ glance }" :aria-label="TUNER_SURFACE_LABELS.fft">
    <TunerFftOptionsPanel
      v-if="!glance"
      :prefs="prefs"
      :freq-preset="freqPreset"
      :edit-window="editWindow"
      @update:edit-window="editWindow = $event"
      @patch="emit('patch', $event)"
      @set-freq-preset="setFreqPreset"
      @toggle-open="onFftOptionsToggle"
    />

    <canvas
      ref="canvasRef"
      class="graph"
      :class="{ frozen: paused, editing: editWindow }"
      role="img"
      :title="
        editWindow
          ? 'Drag to pan · scroll to zoom (switches Window to Custom)'
          : 'Press and hold to sound the pitch under the cursor'
      "
      :aria-label="
        editWindow
          ? 'Frequency spectrum — editing frequency window'
          : paused
            ? 'Frozen frequency spectrum — press and hold to sound the pitch under the cursor'
            : 'Frequency spectrum — press and hold to sound the pitch under the cursor'
      "
      @wheel="onCanvasWheel"
      @pointerdown="onCanvasPointerDown"
      @pointermove="onCanvasPointerMove"
      @pointerup="onCanvasPointerUp"
      @pointercancel="onCanvasPointerUp"
      @pointerleave="onCanvasPointerLeave"
    />
    <TunerFftPeakStrip
      :peak-slots="peakSlots"
      :selected-ids="selectedIds"
      :window-cents="windowCents"
      :any-peaks="anyPeaks"
      :audition-peaks="auditionPeaks"
      :audition-label="auditionLabel"
      :audition-title="auditionTitle"
      :chord-score="chordScore ?? null"
      :chord-status-label="chordStatusLabel ?? null"
      :peak-id="peakId"
      :peak-intensity="peakIntensity"
      @chip-hold-start="onChipHoldStart"
      @chip-hold-end="onChipHoldEnd"
      @stack-hold-start="startStackHold"
      @stack-hold-end="endStackHold"
    />
    <p v-if="!glance" class="hint">
      {{ bandHint }}
      <template v-if="editWindow"> · Editing: drag to pan · scroll to zoom</template>
      <template v-else> · Hold canvas to sound pitch · Edit window to pan/zoom</template>
    </p>
  </section>
</template>

<style scoped>
.fft {
  display: grid;
  gap: 0.45rem;
}
.graph {
  display: block;
  box-sizing: border-box;
  width: 100%;
  /* Explicit CSS height — avoids attribute/CSS aspect mismatch that squishes glyphs.
     svh stays stable when mobile browser chrome toggles while singing. */
  height: clamp(16rem, 48svh, 28rem);
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--surface);
  touch-action: none;
  cursor: crosshair;
}
.graph.editing {
  cursor: ew-resize;
  outline: 1px solid color-mix(in srgb, var(--accent) 45%, var(--border));
}
.graph.frozen {
  cursor: crosshair;
  outline: 1px solid color-mix(in srgb, var(--accent) 35%, var(--border));
}
.graph.frozen.editing {
  cursor: ew-resize;
}
.hint {
  margin: 0;
  font-size: 0.78rem;
  color: var(--muted);
}
@supports not (height: 1svh) {
  .graph {
    height: clamp(16rem, 48vh, 28rem);
  }
}
.fft.glance {
  height: 100%;
  min-height: 0;
  gap: 0.55rem;
  grid-template-rows: minmax(0, 1fr) auto auto;
}
.fft.glance .graph {
  height: 100%;
  min-height: clamp(14rem, 42svh, 28rem);
  cursor: crosshair;
}
.fft.glance :deep(.peak-strip) {
  height: 3.25rem;
}
.fft.glance :deep(.chip-btn) {
  min-height: 48px;
  font-size: 1rem;
}
.fft.glance :deep(.note) {
  font-size: 1.05rem;
}
.fft.glance :deep(.hear-stack) {
  min-height: 3.25rem;
  font-size: 1.05rem;
  font-weight: 750;
  padding: 0.45rem 1rem;
}
.fft.glance :deep(.chord-strip) {
  height: auto;
  min-height: 4.8rem;
  font-size: 1.05rem;
}
.fft.glance :deep(.badge) {
  font-size: 1rem;
}
.fft.glance :deep(.tone) {
  font-size: 0.95rem;
  min-height: 2.1rem;
}
</style>
