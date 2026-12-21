<script setup lang="ts">
/**
 * Scrolling spectrogram — guides / window / resolution / colormap + pitch detection.
 */
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import type { SpectrogramRing } from '../../audio/tuner/spectrogramRing'
import { hzAtFraction } from '../../audio/tuner/spectrogramRing'
import type { SpectrogramColormap } from '../../audio/tuner/spectrogramColormap'
import type { SpectrogramTrack } from '../../audio/tuner/spectrogramTracks'
import type { ChordStackScore } from '../../domain/tuner/chordStack'
import {
  isMusicalScaleMode,
  prefsForPitchRange,
  type DigitalTunerPrefs,
  type PitchRangeId,
  type SpectrogramResolution,
  type SpectrogramScrollSpeed,
} from '../../lib/preferences/digitalTuner'
import type { SpectrogramFreqScale } from '../../audio/tuner/spectrogramRing'
import {
  matchPitchRangeId,
  panPitchBand,
  zoomPitchBand,
} from '../../domain/tuner/pitchRange'
import { formatDisplayCents } from '../../domain/tuner/displayCents'
import { noteFromHz } from '../../domain/tuner/noteFromHz'
import {
  cancelScheduledTunerPaint,
  scheduleTunerPaint,
} from '../../lib/tuner/canvasPaint'
import { TUNER_SURFACE_LABELS } from '../../domain/tuner/surfaceLabels'
import TunerChordStatusStrip from './TunerChordStatusStrip.vue'
import TunerSpectrogramOptionsPanel from './TunerSpectrogramOptionsPanel.vue'
import {
  paintTunerSpectrogramFrame,
  viewFromPrefs,
  type SpecPaintState,
} from './paintTunerSpectrogramFrame'

const props = withDefaults(
  defineProps<{
    ring: SpectrogramRing
    tracks: SpectrogramTrack[]
    paused: boolean
    prefs: DigitalTunerPrefs
    /** Increments when a new column is ready. */
    paintGen?: number
    /** Resolved concert A. */
    a4Hz?: number
    /** |¢| window for in-tune track/line highlight. */
    windowCents?: number
    /** Chord intonation scored from held tracks. */
    chordScore?: ChordStackScore | null
    chordStatusLabel?: string | null
    /** 10-foot mode — canvas only. */
    glance?: boolean
  }>(),
  { glance: false, a4Hz: 440, windowCents: 15, chordScore: null, chordStatusLabel: null },
)

const emit = defineEmits<{
  clear: []
  patch: [Partial<DigitalTunerPrefs>]
  /** Sustain reference tone while the pointer is down (readout mode). */
  holdPeakStart: [hz: number[]]
  holdPeakMove: [hz: number]
  holdPeakEnd: []
}>()

const canvasRef = ref<HTMLCanvasElement | null>(null)
const paintKey = {}
let ro: ResizeObserver | null = null
/** Vertical pan — pointer-down origin + band at press (any preset → Custom). */
let panDrag: { startY: number; minHz: number; maxHz: number; pointerId: number } | null = null

const paintState: SpecPaintState = {
  canvas: null,
  ctx: null,
  heat: null,
  heatCanvas: null,
  lastHeatGen: -1,
  lastHeatCols: -1,
  lastHeatBins: -1,
  lastHeatMap: null,
  lastHeatViewMin: -1,
  lastHeatViewMax: -1,
  lastHeatViewScale: null,
  viewColBuf: null,
  ring: props.ring,
  tracks: props.tracks,
  prefs: props.prefs,
  paintGen: 0,
  a4Hz: props.a4Hz,
  windowCents: props.windowCents,
  glance: props.glance,
  cursorY: null,
}
/**
 * Edit Window mode — drag/scroll pans & zooms the frequency band.
 * When off, press-hold sounds the pitch under the cursor (FFT parity).
 */
const editWindow = ref(false)
/** True while press-hold is sustaining a reference tone. */
const holdingTone = ref(false)
/** Readout cursor — CSS y in the canvas (null when pointer left). */
const cursorY = ref<number | null>(null)

function viewAxis() {
  return viewFromPrefs(props.prefs)
}

function requestPaint(): void {
  scheduleTunerPaint(paintKey, paint)
}

function clearReadoutCursor(): void {
  if (cursorY.value == null) return
  cursorY.value = null
  requestPaint()
}

function setReadoutCursorFromClientY(clientY: number): void {
  const canvas = canvasRef.value
  if (!canvas) return
  const rect = canvas.getBoundingClientRect()
  if (!(rect.height > 0)) return
  cursorY.value = Math.max(0, Math.min(rect.height, clientY - rect.top))
  requestPaint()
}

const freqPreset = computed(() =>
  props.prefs.pitchRangeId === 'custom'
    ? 'custom'
    : matchPitchRangeId(props.prefs.specFMinHz, props.prefs.specFMaxHz),
)

/** Footer range — note names in musical guide modes, else Hz. */
const bandHint = computed(() => {
  const lo = props.prefs.specFMinHz
  const hi = props.prefs.specFMaxHz
  if (!isMusicalScaleMode(props.prefs.scaleMode)) {
    return `${Math.round(lo)}–${Math.round(hi)} Hz`
  }
  const a4 = props.a4Hz ?? 440
  const nLo = noteFromHz(lo, a4)?.name
  const nHi = noteFromHz(hi, a4)?.name
  if (nLo && nHi) return `${nLo}–${nHi}`
  return `${Math.round(lo)}–${Math.round(hi)} Hz`
})

const trackChips = computed(() => {
  const win = props.windowCents
  const a4 = props.a4Hz
  return props.tracks
    .filter((t) => t.points.length > 0)
    .slice(0, 4)
    .map((t) => {
      const last = t.points[t.points.length - 1]!
      const nf = noteFromHz(last.hz, a4)
      const cents = nf?.cents ?? null
      const inTune = cents != null && Math.abs(cents) <= win
      return {
        id: t.id,
        held: t.held,
        note: t.label ?? nf?.name ?? `${last.hz.toFixed(0)}`,
        centsText:
          cents == null ? '' : formatDisplayCents(cents, { clarity: last.salience }),
        mark: inTune ? 'OK' : cents == null ? (t.held ? 'HELD' : '·') : cents > 0 ? '▲' : '▼',
        inTune,
      }
    })
})

function setScale(scale: SpectrogramFreqScale): void {
  emit('patch', { specFreqScale: scale })
}
function setGuideLines(on: boolean): void {
  emit('patch', { specGuideLines: on })
}
function setTracks(on: boolean): void {
  emit('patch', { specShowTracks: on })
}
function setScrollSpeed(speed: SpectrogramScrollSpeed): void {
  emit('patch', { specScrollSpeed: speed })
}

function endHoldTone(): void {
  if (!holdingTone.value) return
  holdingTone.value = false
  emit('holdPeakEnd')
}
function setColormap(map: SpectrogramColormap): void {
  emit('patch', { specColormap: map })
}
function setResolution(res: SpectrogramResolution): void {
  emit('patch', { specResolution: res })
}
function setFreqPreset(id: string): void {
  if (id === 'custom') {
    emit(
      'patch',
      prefsForPitchRange('custom', props.prefs.specFMinHz, props.prefs.specFMaxHz),
    )
    return
  }
  emit('patch', prefsForPitchRange(id as PitchRangeId))
}

function applyCustomBand(minHz: number, maxHz: number): void {
  emit('patch', prefsForPitchRange('custom', minHz, maxHz))
}

function bandScale(): SpectrogramFreqScale {
  return props.prefs.specFreqScale === 'linear' ? 'linear' : 'log'
}

function hzAtClientY(clientY: number): number | null {
  const canvas = canvasRef.value
  if (!canvas) return null
  const rect = canvas.getBoundingClientRect()
  if (!(rect.height > 0)) return null
  const t = 1 - Math.max(0, Math.min(1, (clientY - rect.top) / rect.height))
  return hzAtFraction(viewAxis(), t)
}

function onCanvasWheel(ev: WheelEvent): void {
  if (!editWindow.value) return
  ev.preventDefault()
  const anchor = hzAtClientY(ev.clientY) ?? undefined
  // Wheel up → zoom in (narrower band); wheel down → widen toward full hearing.
  const factor = Math.exp(ev.deltaY * 0.0018)
  const next = zoomPitchBand(props.prefs.specFMinHz, props.prefs.specFMaxHz, {
    factor,
    anchorHz: anchor,
    scale: bandScale(),
  })
  applyCustomBand(next.minHz, next.maxHz)
}

function onCanvasPointerDown(ev: PointerEvent): void {
  if (ev.button !== 0) return
  setReadoutCursorFromClientY(ev.clientY)
  const canvas = canvasRef.value
  if (!canvas) return

  if (editWindow.value) {
    panDrag = {
      startY: ev.clientY,
      minHz: props.prefs.specFMinHz,
      maxHz: props.prefs.specFMaxHz,
      pointerId: ev.pointerId,
    }
    try {
      canvas.setPointerCapture(ev.pointerId)
    } catch {
      /* ignore */
    }
    return
  }

  const hz = hzAtClientY(ev.clientY)
  if (hz == null) return
  holdingTone.value = true
  try {
    canvas.setPointerCapture(ev.pointerId)
  } catch {
    /* ignore */
  }
  emit('holdPeakStart', [hz])
  ev.preventDefault()
}

function onCanvasPointerMove(ev: PointerEvent): void {
  setReadoutCursorFromClientY(ev.clientY)
  if (editWindow.value) {
    if (!panDrag || panDrag.pointerId !== ev.pointerId) return
    const canvas = canvasRef.value
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    if (!(rect.height > 0)) return
    // Drag down → window moves toward higher frequencies (top of plot).
    const deltaFraction = (ev.clientY - panDrag.startY) / rect.height
    const next = panPitchBand(panDrag.minHz, panDrag.maxHz, {
      deltaFraction,
      scale: bandScale(),
    })
    applyCustomBand(next.minHz, next.maxHz)
    return
  }
  if (!holdingTone.value || !(ev.buttons & 1)) return
  const hz = hzAtClientY(ev.clientY)
  if (hz != null) emit('holdPeakMove', hz)
}

function onCanvasPointerUp(ev: PointerEvent): void {
  if (editWindow.value) {
    if (panDrag && panDrag.pointerId === ev.pointerId) panDrag = null
  } else {
    endHoldTone()
  }
  try {
    canvasRef.value?.releasePointerCapture?.(ev.pointerId)
  } catch {
    /* ignore */
  }
}

function onCanvasPointerLeave(ev: PointerEvent): void {
  if (editWindow.value) {
    if (panDrag) return
    clearReadoutCursor()
    return
  }
  if (holdingTone.value) {
    if (canvasRef.value?.hasPointerCapture?.(ev.pointerId)) return
    endHoldTone()
  }
  if (!holdingTone.value) clearReadoutCursor()
}


function paint(): void {
  paintState.canvas = canvasRef.value
  paintState.ring = props.ring
  paintState.tracks = props.tracks
  paintState.prefs = props.prefs
  paintState.paintGen = props.paintGen ?? 0
  paintState.a4Hz = props.a4Hz
  paintState.windowCents = props.windowCents
  paintState.glance = props.glance
  paintState.cursorY = cursorY.value
  paintTunerSpectrogramFrame(paintState)
}

function onSpecOptionsToggle(): void {
  const next = !props.prefs.specOptionsOpen
  if (!next) editWindow.value = false
  emit('patch', { specOptionsOpen: next })
}

onMounted(() => {
  requestPaint()
  if (canvasRef.value && typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(() => requestPaint())
    ro.observe(canvasRef.value)
  }
})
onUnmounted(() => {
  panDrag = null
  endHoldTone()
  cancelScheduledTunerPaint(paintKey)
  ro?.disconnect()
  ro = null
  paintState.ctx = null
})
watch(
  () =>
    [
      props.paintGen,
      props.ring.columns.length,
      props.tracks,
      props.prefs,
      props.paused,
      cursorY.value,
      editWindow.value,
    ] as const,
  () => requestPaint(),
  { deep: true },
)

watch(editWindow, (on) => {
  panDrag = null
  if (on) endHoldTone()
})
</script>

<template>
  <section class="spec" :class="{ glance }" :aria-label="TUNER_SURFACE_LABELS.spectrogram">
    <TunerSpectrogramOptionsPanel
      v-if="!glance"
      :prefs="prefs"
      :freq-preset="freqPreset"
      :edit-window="editWindow"
      @update:edit-window="editWindow = $event"
      @patch="emit('patch', $event)"
      @clear="emit('clear')"
      @set-freq-preset="setFreqPreset"
      @set-scale="setScale"
      @set-resolution="setResolution"
      @set-scroll-speed="setScrollSpeed"
      @set-colormap="setColormap"
      @set-guide-lines="setGuideLines"
      @set-tracks="setTracks"
      @toggle-open="onSpecOptionsToggle"
    />

    <canvas
      ref="canvasRef"
      class="canvas"
      :class="{ editing: editWindow }"
      :title="
        editWindow
          ? 'Drag to pan · scroll to zoom (switches Window to Custom)'
          : 'Press and hold to sound the pitch under the cursor'
      "
      :aria-label="
        editWindow
          ? 'Spectrogram — editing frequency window'
          : 'Spectrogram — press and hold to sound pitch under the cursor'
      "
      @wheel="onCanvasWheel"
      @pointerdown="onCanvasPointerDown"
      @pointermove="onCanvasPointerMove"
      @pointerup="onCanvasPointerUp"
      @pointercancel="onCanvasPointerUp"
      @pointerleave="onCanvasPointerLeave"
    />

    <ul
      class="track-strip"
      :class="{ off: !prefs.specShowTracks }"
      :aria-hidden="!prefs.specShowTracks"
      :aria-label="prefs.specShowTracks ? 'Pitch detection' : undefined"
    >
      <template v-if="prefs.specShowTracks">
        <li
          v-for="t in trackChips"
          :key="t.id"
          class="chip"
          :class="{ ok: t.inTune, held: t.held && !t.inTune }"
        >
          <span class="note">{{ t.note }}</span>
          <span class="cents">{{ t.centsText }}</span>
          <span class="mark">{{ t.mark }}</span>
        </li>
        <li v-if="!trackChips.length" class="chip placeholder" aria-hidden="true">
          Listening for pitch…
        </li>
      </template>
    </ul>

    <TunerChordStatusStrip
      :score="chordScore"
      :status-label="chordStatusLabel || 'Chord — listening for stack…'"
    />
    <p v-if="!glance" class="hint">
      Green = in tune · Teal = held · Amber = tracking ·
      {{ bandHint }}
      <template v-if="editWindow"> · Editing: drag to pan · scroll to zoom</template>
      <template v-else>
        · Hold canvas to sound pitch · Edit window to pan/zoom
      </template>
    </p>
  </section>
</template>

<style scoped>
.spec {
  display: grid;
  gap: 0.45rem;
}
.track-strip {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-wrap: nowrap;
  gap: 0.35rem;
  height: 2.4rem;
  overflow-x: auto;
  overflow-y: hidden;
  align-items: stretch;
}
.track-strip.off {
  visibility: hidden;
  pointer-events: none;
}
.chip {
  display: inline-flex;
  align-items: baseline;
  gap: 0.3rem;
  min-height: 2.1rem;
  padding: 0.3rem 0.55rem;
  border-radius: 8px;
  border: 1px solid var(--border);
  font-variant-numeric: tabular-nums;
  font-size: 0.85rem;
  background: var(--surface);
  box-sizing: border-box;
}
.chip.placeholder {
  color: var(--muted);
  border-style: dashed;
  font-weight: 600;
}
.chip.ok {
  border-color: color-mix(in srgb, var(--accent) 55%, var(--border));
  color: var(--accent);
}
.chip.held {
  border-color: color-mix(in srgb, #5eead4 50%, var(--border));
}
.chip .note {
  font-weight: 700;
}
.chip .cents,
.chip .mark {
  color: var(--muted);
  font-size: 0.8rem;
}
.chip.ok .cents,
.chip.ok .mark {
  color: inherit;
}
.canvas {
  display: block;
  box-sizing: border-box;
  width: 100%;
  height: clamp(16rem, 48svh, 28rem);
  border-radius: 8px;
  border: 1px solid var(--border);
  background: color-mix(in srgb, #0b0b0c 82%, var(--surface));
  touch-action: none;
  cursor: crosshair;
}
.canvas.editing {
  cursor: ns-resize;
  outline: 1px solid color-mix(in srgb, var(--accent) 40%, var(--border));
}
@supports not (height: 1svh) {
  .canvas {
    height: clamp(16rem, 48vh, 28rem);
  }
}
.hint {
  margin: 0;
  font-size: 0.8rem;
  color: var(--muted);
  min-height: 1.3em;
  line-height: 1.3;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.spec.glance {
  height: 100%;
  min-height: 0;
  gap: 0.45rem;
  grid-template-rows: minmax(0, 1fr) auto auto;
}
.spec.glance .canvas {
  height: 100%;
  min-height: clamp(14rem, 42svh, 28rem);
}
</style>
