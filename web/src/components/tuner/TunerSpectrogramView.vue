<script setup lang="ts">
/**
 * Scrolling spectrogram — grid / guides / window / resolution / colormap + pitch detection.
 */
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import type { SpectrogramRing } from '../../audio/tuner/spectrogramRing'
import {
  fractionAtHz,
  hzAtFraction,
  resampleSpectrogramColumn,
} from '../../audio/tuner/spectrogramRing'
import {
  SPECTROGRAM_COLORMAPS,
  spectrogramColorRgb,
  type SpectrogramColormap,
} from '../../audio/tuner/spectrogramColormap'
import type { SpectrogramTrack } from '../../audio/tuner/spectrogramTracks'
import type { ChordStackScore } from '../../domain/tuner/chordStack'
import {
  prefsForPitchRange,
  type DigitalTunerPrefs,
  type PitchRangeId,
  type SpectrogramResolution,
  type SpectrogramScrollSpeed,
} from '../../lib/preferences/digitalTuner'
import type { SpectrogramFreqScale } from '../../audio/tuner/spectrogramRing'
import {
  customPitchRangeMenuLabel,
  matchPitchRangeId,
  panPitchBand,
  PITCH_RANGE_PRESETS,
  pitchRangeMenuLabel,
  zoomPitchBand,
} from '../../domain/tuner/pitchRange'
import { formatDisplayCents } from '../../domain/tuner/displayCents'
import { formatFundamentalHz } from '../../domain/tuner/noteDisplayParts'
import { noteFromHz } from '../../domain/tuner/noteFromHz'
import {
  layoutGuideAxisLabels,
  scaleGuideLinesInBand,
} from '../../domain/tuner/scaleGuideLines'
import {
  cancelScheduledTunerPaint,
  scheduleTunerPaint,
  sizeTunerCanvas,
} from '../../lib/tuner/canvasPaint'
import { tunerAnalyzeHeading, TUNER_SURFACE_LABELS } from '../../domain/tuner/surfaceLabels'
import TunerChordStatusStrip from './TunerChordStatusStrip.vue'
import UiSwitch from '../UiSwitch.vue'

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

const PC_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const

const canvasRef = ref<HTMLCanvasElement | null>(null)
const paintKey = {}
let ro: ResizeObserver | null = null
/** Low-res heatmap (1 px per bin×column) — scaled up via drawImage. */
let heat: ImageData | null = null
let heatCanvas: OffscreenCanvas | HTMLCanvasElement | null = null
let cachedCtx: CanvasRenderingContext2D | null = null
/** Skip rebuilding heat when only overlay prefs/size changed and columns unchanged. */
let lastHeatGen = -1
let lastHeatCols = -1
let lastHeatBins = -1
let lastHeatMap: SpectrogramColormap | null = null
let lastHeatViewMin = -1
let lastHeatViewMax = -1
let lastHeatViewScale: string | null = null
/** Reused buffer when resampling capture columns into the view window. */
let viewColBuf: Float32Array | null = null
/** Vertical pan — pointer-down origin + band at press (any preset → Custom). */
let panDrag: { startY: number; minHz: number; maxHz: number; pointerId: number } | null = null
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
  return {
    fMinHz: props.prefs.specFMinHz,
    fMaxHz: props.prefs.specFMaxHz,
    scale: props.prefs.specFreqScale === 'linear' ? ('linear' as const) : ('log' as const),
  }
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

/** Footer range — note names when guides are on, else Hz. */
const bandHint = computed(() => {
  const lo = props.prefs.specFMinHz
  const hi = props.prefs.specFMaxHz
  if (props.prefs.scaleMode === 'off') {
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
function setGrid(on: boolean): void {
  emit('patch', { specGridlines: on })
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

function paintReadoutCursor(
  ctx: CanvasRenderingContext2D,
  opts: { cssW: number; cssH: number; fontPx: number },
): void {
  const y = cursorY.value
  if (y == null) return
  const view = viewAxis()
  const t = 1 - Math.max(0, Math.min(1, opts.cssH > 0 ? y / opts.cssH : 0))
  const useHz = hzAtFraction(view, t)
  if (!(useHz > 0)) return

  const nf = noteFromHz(useHz, props.a4Hz)
  const note = nf?.name ?? '—'
  const cents = nf != null ? formatDisplayCents(nf.cents, { clarity: 0.95 }) : '—'
  const hzText = formatFundamentalHz(useHz)
  const line1 = `${note}  ${cents}`
  const line2 = hzText

  ctx.save()
  ctx.strokeStyle = 'rgba(94,234,212,0.9)'
  ctx.globalAlpha = 0.9
  ctx.lineWidth = 1.5
  ctx.setLineDash([5, 4])
  ctx.beginPath()
  ctx.moveTo(0, Math.round(y) + 0.5)
  ctx.lineTo(opts.cssW, Math.round(y) + 0.5)
  ctx.stroke()
  ctx.setLineDash([])
  ctx.globalAlpha = 1
  ctx.fillStyle = 'rgba(94,234,212,0.95)'
  ctx.beginPath()
  ctx.arc(opts.cssW - 10, y, opts.cssH < 160 ? 3 : 4, 0, Math.PI * 2)
  ctx.fill()

  ctx.font = `700 ${opts.fontPx}px system-ui, sans-serif`
  const w1 = ctx.measureText(line1).width
  ctx.font = `600 ${Math.max(9, opts.fontPx - 1)}px system-ui, sans-serif`
  const w2 = ctx.measureText(line2).width
  const boxW = Math.max(w1, w2) + 14
  const boxH = opts.fontPx * 2 + 14
  let boxX = opts.cssW - boxW - 12
  boxX = Math.max(4, boxX)
  let boxY = y - boxH - 8
  if (boxY < 4) boxY = y + 8
  if (boxY + boxH > opts.cssH - 4) boxY = Math.max(4, opts.cssH - boxH - 4)

  ctx.fillStyle = 'rgba(0,0,0,0.72)'
  ctx.strokeStyle = 'rgba(94,234,212,0.85)'
  ctx.lineWidth = 1.25
  ctx.beginPath()
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(boxX, boxY, boxW, boxH, 6)
  } else {
    ctx.rect(boxX, boxY, boxW, boxH)
  }
  ctx.fill()
  ctx.stroke()

  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  ctx.fillStyle = '#fff'
  ctx.font = `700 ${opts.fontPx}px system-ui, sans-serif`
  ctx.fillText(line1, boxX + 7, boxY + 5)
  ctx.font = `600 ${Math.max(9, opts.fontPx - 1)}px system-ui, sans-serif`
  ctx.fillStyle = 'rgba(94,234,212,0.95)'
  ctx.fillText(line2, boxX + 7, boxY + 5 + opts.fontPx + 3)
  ctx.restore()
}

function ensureHeatCanvas(iw: number, ih: number): OffscreenCanvas | HTMLCanvasElement {
  if (!heatCanvas || heatCanvas.width !== iw || heatCanvas.height !== ih) {
    if (typeof OffscreenCanvas !== 'undefined') {
      heatCanvas = new OffscreenCanvas(iw, ih)
    } else {
      const c = document.createElement('canvas')
      c.width = iw
      c.height = ih
      heatCanvas = c
    }
  }
  return heatCanvas
}

function paint(): void {
  const canvas = canvasRef.value
  if (!canvas) return
  if (!cachedCtx) {
    cachedCtx = canvas.getContext('2d', { alpha: false })
  }
  const ctx = cachedCtx
  if (!ctx) return
  // Cap DPR + pixel budget — Spec fillRect/drawImage cost scales with backing size.
  const { cssW, cssH, dpr } = sizeTunerCanvas(canvas, ctx, {
    maxDpr: props.glance ? 1.25 : 1.5,
    maxPixels: props.glance ? 700_000 : 1_000_000,
  })
  const w = Math.max(1, Math.round(cssW * dpr))
  const h = Math.max(1, Math.round(cssH * dpr))
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, w, h)

  const ring = props.ring
  const cols = ring.columns
  const map = props.prefs.specColormap
  const view = viewAxis()
  const visible = Math.min(cols.length, ring.maxColumns)
  const start = Math.max(0, cols.length - visible)
  const paintGen = props.paintGen ?? 0
  const needHeat =
    visible > 0 &&
    (paintGen !== lastHeatGen ||
      visible !== lastHeatCols ||
      ring.binCount !== lastHeatBins ||
      map !== lastHeatMap ||
      view.fMinHz !== lastHeatViewMin ||
      view.fMaxHz !== lastHeatViewMax ||
      view.scale !== lastHeatViewScale ||
      !heat)

  if (visible > 0) {
    const iw = visible
    const ih = ring.binCount
    if (needHeat) {
      if (!heat || heat.width !== iw || heat.height !== ih) {
        heat = new ImageData(iw, ih)
      }
      if (!viewColBuf || viewColBuf.length !== ih) {
        viewColBuf = new Float32Array(ih)
      }
      const data = heat.data
      const capture = {
        binCount: ring.binCount,
        fMinHz: ring.fMinHz,
        fMaxHz: ring.fMaxHz,
        scale: ring.scale,
      }
      for (let i = 0; i < visible; i++) {
        const col = cols[start + i]!
        resampleSpectrogramColumn(col, capture, view, viewColBuf)
        for (let b = 0; b < ih; b++) {
          const [r, g, bl] = spectrogramColorRgb(viewColBuf[b] ?? 0, map)
          // ImageData y=0 is top; spectrogram low freq at bottom.
          const y = ih - 1 - b
          const o = (y * iw + i) * 4
          data[o] = r
          data[o + 1] = g
          data[o + 2] = bl
          data[o + 3] = 255
        }
      }
      const hc = ensureHeatCanvas(iw, ih)
      const hctx = hc.getContext('2d', { alpha: false })!
      hctx.putImageData(heat, 0, 0)
      lastHeatGen = paintGen
      lastHeatCols = visible
      lastHeatBins = ih
      lastHeatMap = map
      lastHeatViewMin = view.fMinHz
      lastHeatViewMax = view.fMaxHz
      lastHeatViewScale = view.scale
    }
    if (heatCanvas) {
      // Always scroll: fixed column pitch; paint from the right (no stretch-at-start).
      ctx.imageSmoothingEnabled = false
      const colW = w / ring.maxColumns
      const heatW = Math.max(1, visible * colW)
      const heatX = w - heatW
      ctx.drawImage(heatCanvas as CanvasImageSource, heatX, 0, heatW, h)
    }
  }

  // Tracks + guides in CSS pixel space (after DPR transform).
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  const cssColW = cssW / ring.maxColumns
  const offsetX = cssW - visible * cssColW
  const fontPx = Math.max(10, Math.min(13, Math.round(cssH * 0.045)))
  const win = Math.max(1, props.windowCents)
  const a4 = props.a4Hz

  // Scale-note bars across the full width (+ note-name axis when guides are on)
  const guidesOn = props.prefs.scaleMode !== 'off'
  const guides = scaleGuideLinesInBand({
    fMinHz: view.fMinHz,
    fMaxHz: view.fMaxHz,
    a4Hz: a4,
    keyPc: props.prefs.keyPc,
    scaleMode: props.prefs.scaleMode,
  })
  if (guidesOn && props.prefs.specGuideLines) {
    for (const g of guides) {
      const y = cssH - fractionAtHz(view, g.hz) * cssH
      ctx.strokeStyle = g.tonic ? 'rgba(94,234,212,0.45)' : 'rgba(255,255,255,0.16)'
      ctx.lineWidth = g.tonic ? 1.4 : 1
      ctx.beginPath()
      ctx.moveTo(0, y)
      ctx.lineTo(cssW, y)
      ctx.stroke()
    }
  }
  if (guidesOn && cssH >= 100 && !(props.glance && cssH < 160)) {
    const axisFont = Math.max(9, fontPx - 1)
    ctx.font = `600 ${axisFont}px system-ui, sans-serif`
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    const placed = layoutGuideAxisLabels(guides, {
      xForHz: (hz) => cssH - fractionAtHz(view, hz) * cssH,
      width: cssH,
      minGapPx: axisFont + 1,
      // Vertical axis — pack by row height, not string width.
      measureAlongAxis: () => axisFont + 2,
    })
    for (const { x: y, text, tonic } of placed) {
      const tw = ctx.measureText(text).width
      ctx.fillStyle = 'rgba(0,0,0,0.45)'
      ctx.fillRect(2, y - axisFont / 2 - 1, tw + 6, axisFont + 2)
      ctx.fillStyle = tonic ? 'rgba(94,234,212,0.95)' : 'rgba(255,255,255,0.72)'
      ctx.font = `${tonic ? 700 : 600} ${axisFont}px system-ui, sans-serif`
      ctx.fillText(text, 5, y)
    }
  }

  if (props.prefs.specShowTracks && props.tracks.length) {
    for (const track of props.tracks) {
      if (track.points.length < 2) continue
      const last = track.points[track.points.length - 1]!
      const nf = noteFromHz(last.hz, a4)
      const inWin = nf != null && Math.abs(nf.cents) <= win
      ctx.strokeStyle = inWin ? '#34d399' : track.held ? '#5eead4' : '#fbbf24'
      ctx.lineWidth = inWin
        ? cssH < 160
          ? 2.4
          : 3.2
        : track.held
          ? cssH < 160
            ? 1.8
            : 2.4
          : cssH < 160
            ? 1.2
            : 1.6
      ctx.beginPath()
      let started = false
      for (const p of track.points) {
        if (p.col < start) continue
        const frac = fractionAtHz(view, p.hz)
        if (frac < 0 || frac > 1) {
          started = false
          continue
        }
        const x = offsetX + (p.col - start) * cssColW + cssColW * 0.5
        const y = cssH - frac * cssH
        if (!started) {
          ctx.moveTo(x, y)
          started = true
        } else ctx.lineTo(x, y)
      }
      if (started) ctx.stroke()

      const label = track.label ?? nf?.name ?? null
      const lastFrac = fractionAtHz(view, last.hz)
      if (
        label &&
        last.col >= start &&
        lastFrac >= 0 &&
        lastFrac <= 1 &&
        !(props.glance && cssH < 200)
      ) {
        const x = offsetX + (last.col - start) * cssColW + 4
        const y = cssH - lastFrac * cssH
        ctx.font = `bold ${fontPx}px system-ui, sans-serif`
        ctx.fillStyle = 'rgba(0,0,0,0.55)'
        const tw = ctx.measureText(label).width
        ctx.fillRect(x - 2, y - fontPx - 3, tw + 8, fontPx + 4)
        ctx.fillStyle = inWin ? '#34d399' : track.held ? '#5eead4' : '#fbbf24'
        ctx.fillText(label, x, y - 4)
        if (inWin) {
          ctx.fillStyle = '#34d399'
          ctx.beginPath()
          ctx.arc(x - 6, y, 3.5, 0, Math.PI * 2)
          ctx.fill()
        }
      }
    }
  }

  // Hz grid only when note guides are off — otherwise the axis is note names.
  if (props.prefs.specGridlines && !guidesOn && cssH >= 100) {
    ctx.strokeStyle = 'rgba(255,255,255,0.12)'
    ctx.fillStyle = 'rgba(255,255,255,0.5)'
    ctx.lineWidth = 1
    ctx.font = `${Math.max(9, fontPx - 2)}px system-ui, sans-serif`
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'
    const dense = cssH >= 220 && cssW >= 420
    const marks =
      view.scale === 'log'
        ? dense
          ? [100, 200, 300, 400, 600, 800, 1000, 1500, 2000]
          : [100, 200, 400, 800, 1600]
        : dense
          ? [100, 200, 300, 400, 500, 600, 800, 1000, 1200, 1500, 2000]
          : [100, 200, 400, 800, 1200]
    for (const hz of marks) {
      if (hz < view.fMinHz || hz > view.fMaxHz) continue
      const y = cssH - fractionAtHz(view, hz) * cssH
      ctx.beginPath()
      ctx.moveTo(0, y)
      ctx.lineTo(cssW, y)
      ctx.stroke()
      const label = hz >= 1000 ? `${(hz / 1000).toFixed(hz % 1000 === 0 ? 0 : 1)}k` : String(hz)
      ctx.fillText(label, 4, y - 2)
    }
  }

  paintReadoutCursor(ctx, { cssW, cssH, fontPx })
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
  cachedCtx = null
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
    <div v-if="!glance" class="head">
      <h2 class="title">{{ tunerAnalyzeHeading('spectrogram') }}</h2>
    </div>

    <div v-if="!glance" class="analyze-options" :class="{ open: prefs.specOptionsOpen }">
      <button
        type="button"
        class="analyze-options-toggle"
        :aria-expanded="prefs.specOptionsOpen"
        aria-controls="spec-options-panel"
        @click="onSpecOptionsToggle"
      >
        <span>Spectrogram options</span>
        <span class="analyze-options-chevron" aria-hidden="true">{{
          prefs.specOptionsOpen ? '▾' : '▸'
        }}</span>
      </button>
      <div
        v-show="prefs.specOptionsOpen"
        id="spec-options-panel"
        class="controls"
        role="group"
        :aria-label="`${TUNER_SURFACE_LABELS.spectrogram} options`"
      >
        <button
          type="button"
          class="btn edit-win"
          :class="{ on: editWindow }"
          :title="
            editWindow
              ? 'Done editing — move to read note + Hz'
              : 'Edit frequency window — drag to pan, scroll to zoom'
          "
          :aria-pressed="editWindow"
          @click="editWindow = !editWindow"
        >
          <span class="edit-win-sizer" aria-hidden="true">Edit window</span>
          <span class="edit-win-label">{{ editWindow ? 'Done' : 'Edit window' }}</span>
        </button>
        <button type="button" class="btn" @click="$emit('clear')">Clear</button>
        <label class="ctrl">
          <span>Freq axis</span>
          <select
            :value="prefs.specFreqScale"
            @change="setScale(($event.target as HTMLSelectElement).value as SpectrogramFreqScale)"
          >
            <option value="log">Log</option>
            <option value="linear">Linear</option>
          </select>
        </label>
        <label class="ctrl">
          <span>Window</span>
          <select :value="freqPreset" @change="setFreqPreset(($event.target as HTMLSelectElement).value)">
            <option v-for="p in PITCH_RANGE_PRESETS" :key="p.id" :value="p.id">
              {{ pitchRangeMenuLabel(p) }}
            </option>
            <option value="custom">
              {{ customPitchRangeMenuLabel(prefs.specFMinHz, prefs.specFMaxHz) }}
            </option>
          </select>
        </label>
        <label class="ctrl">
          <span>Resolution</span>
          <select
            :value="prefs.specResolution"
            @change="setResolution(($event.target as HTMLSelectElement).value as SpectrogramResolution)"
          >
            <option value="coarse">Coarse</option>
            <option value="medium">Medium</option>
            <option value="fine">Fine</option>
            <option value="ultra">Ultra</option>
          </select>
        </label>
        <label class="ctrl">
          <span>Scroll</span>
          <select
            :value="prefs.specScrollSpeed"
            @change="
              setScrollSpeed(($event.target as HTMLSelectElement).value as SpectrogramScrollSpeed)
            "
          >
            <option value="slow">Slow</option>
            <option value="medium">Medium</option>
            <option value="fast">Fast</option>
          </select>
        </label>
        <label class="ctrl">
          <span>Color</span>
          <select
            :value="prefs.specColormap"
            @change="setColormap(($event.target as HTMLSelectElement).value as SpectrogramColormap)"
          >
            <option v-for="m in SPECTROGRAM_COLORMAPS" :key="m.id" :value="m.id">{{ m.label }}</option>
          </select>
        </label>
        <label class="ctrl">
          <span>Guides</span>
          <select
            :value="prefs.scaleMode"
            @change="
              $emit('patch', {
                scaleMode: ($event.target as HTMLSelectElement).value as DigitalTunerPrefs['scaleMode'],
              })
            "
          >
            <option value="off">Off</option>
            <option value="octaves">Octaves</option>
            <option value="chromatic">Chromatic</option>
            <option value="major">Major</option>
            <option value="minor">Minor</option>
          </select>
        </label>
        <label class="ctrl" :class="{ inert: prefs.scaleMode === 'off' }">
          <span>Root</span>
          <select
            :value="prefs.keyPc"
            :disabled="prefs.scaleMode === 'off'"
            @change="$emit('patch', { keyPc: Number(($event.target as HTMLSelectElement).value) })"
          >
            <option v-for="(n, i) in PC_NAMES" :key="`root-${n}`" :value="i">{{ n }}</option>
          </select>
        </label>
        <div
          class="check"
          :class="{ inert: prefs.scaleMode === 'off', on: prefs.specGuideLines }"
          @click="prefs.scaleMode !== 'off' && setGuideLines(!prefs.specGuideLines)"
        >
          <span class="analyze-check-label">Guide lines</span>
          <UiSwitch
            :model-value="prefs.specGuideLines"
            :disabled="prefs.scaleMode === 'off'"
            aria-label="Guide lines"
            @click.stop
            @update:model-value="setGuideLines"
          />
        </div>
        <div
          class="check"
          :class="{ on: prefs.specGridlines }"
          @click="setGrid(!prefs.specGridlines)"
        >
          <span class="analyze-check-label">Grid</span>
          <UiSwitch
            :model-value="prefs.specGridlines"
            aria-label="Grid"
            @click.stop
            @update:model-value="setGrid"
          />
        </div>
        <div
          class="check"
          :class="{ on: prefs.specShowTracks }"
          @click="setTracks(!prefs.specShowTracks)"
        >
          <span class="analyze-check-label">Pitch detection</span>
          <UiSwitch
            :model-value="prefs.specShowTracks"
            aria-label="Pitch detection"
            @click.stop
            @update:model-value="setTracks"
          />
        </div>
      </div>
    </div>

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

<style src="./analyze-options.css"></style>
<style scoped>
.spec {
  display: grid;
  gap: 0.45rem;
}
.head {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  align-items: center;
}
.title {
  margin: 0;
  font-size: 1rem;
  font-weight: 700;
  flex: 1 1 auto;
}
.btn {
  min-height: 40px;
  padding: 0.35rem 0.75rem;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--surface);
  font: inherit;
  cursor: pointer;
}
.btn.on {
  border-color: var(--accent);
  color: var(--accent);
}
.edit-win {
  display: inline-grid;
  place-items: center;
}
.edit-win-sizer,
.edit-win-label {
  grid-area: 1 / 1;
  white-space: nowrap;
}
.edit-win-sizer {
  visibility: hidden;
}
.controls {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem 0.65rem;
  align-items: end;
  padding: 0.45rem 0.55rem;
  border: 0;
  border-radius: 0 0 8px 8px;
  background: transparent;
  /* Keep chrome height steady when selects wrap across breakpoints. */
  min-height: 3.6rem;
}
.track-strip {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-wrap: nowrap;
  gap: 0.35rem;
  /* Fixed one-row height — reserved even when pitch detection is off. */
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
.ctrl {
  display: grid;
  gap: 0.2rem;
  font-size: 0.75rem;
  color: var(--muted);
  font-weight: 600;
}
.ctrl.inert {
  opacity: 0.45;
}
.ctrl select {
  min-height: 36px;
  padding: 0.25rem 0.4rem;
  border-radius: 6px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text);
  font: inherit;
}
.ctrl select:disabled {
  cursor: default;
}
.check {
  display: inline-flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.55rem;
  min-height: 36px;
  min-width: 9.75rem;
  padding: 0.2rem 0.45rem;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: color-mix(in srgb, var(--bg, var(--surface)) 70%, var(--border));
  cursor: pointer;
}
.check.inert {
  opacity: 0.45;
  cursor: default;
}
.check.on {
  border-color: color-mix(in srgb, var(--accent) 40%, var(--border));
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
