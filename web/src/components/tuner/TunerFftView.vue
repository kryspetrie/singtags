<script setup lang="ts">
/**
 * FFT Analyze — fixed-height filled bezier spectrum; guides / resolution / smooth / peak-hold.
 */
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { formatDisplayCents } from '../../domain/tuner/displayCents'
import { formatFundamentalHz } from '../../domain/tuner/noteDisplayParts'
import { noteFromHz } from '../../domain/tuner/noteFromHz'
import {
  hzGuideMarks,
  layoutGuideAxisLabels,
  layoutNonOverlappingLabels,
  scaleGuideLinesInBand,
} from '../../domain/tuner/scaleGuideLines'
import type { FftPeak, FftSpectrumView } from '../../audio/tuner/fftPeaks'
import type { ChordStackScore } from '../../domain/tuner/chordStack'
import {
  isMusicalScaleMode,
  prefsForPitchRange,
  type DigitalTunerPrefs,
  type PitchRangeId,
} from '../../lib/preferences/digitalTuner'
import {
  customPitchRangeMenuLabel,
  matchPitchRangeId,
  panPitchBand,
  PITCH_RANGE_PRESETS,
  pitchRangeMenuLabel,
  zoomPitchBand,
} from '../../domain/tuner/pitchRange'
import {
  cancelScheduledTunerPaint,
  readTunerCanvasTheme,
  scheduleTunerPaint,
  sizeTunerCanvas,
  type TunerCanvasTheme,
} from '../../lib/tuner/canvasPaint'
import { TUNER_SURFACE_LABELS } from '../../domain/tuner/surfaceLabels'
import { harmonicSeriesFromLogBins } from '../../domain/tuner/harmonicSeries'
import TunerChordStatusStrip from './TunerChordStatusStrip.vue'
import UiSwitch from '../UiSwitch.vue'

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

const PC_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const

type Pt = { x: number; y: number }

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
let cachedCtx: CanvasRenderingContext2D | null = null
let cachedTheme: TunerCanvasTheme | null = null
/** Reused point buffer — avoids allocating every hop. */
let ptsBuf: Pt[] = []
/** Canvas pointer-down origin — used to distinguish tap-select vs drag. */
let pressOrigin: { x: number; y: number; hz: number } | null = null
/** Horizontal pan — pointer-down origin + band at press. */
let panDrag: { startX: number; minHz: number; maxHz: number; pointerId: number } | null = null
let stackHoldActive = false
/** Chip press start (ms) — short press toggles Hear-stack selection. */
let chipPressAtMs = 0
let chipPressPeak: FftPeak | null = null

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

function hzToX(hz: number, width: number, fMin: number, fMax: number): number {
  const t = (Math.log(hz) - Math.log(fMin)) / (Math.log(fMax) - Math.log(fMin))
  return Math.max(0, Math.min(width, t * width))
}

function xToHz(x: number, width: number, fMin: number, fMax: number): number {
  const t = Math.max(0, Math.min(1, width > 0 ? x / width : 0))
  return Math.exp(Math.log(fMin) + t * (Math.log(fMax) - Math.log(fMin)))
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

function paintReadoutCursor(
  ctx: CanvasRenderingContext2D,
  opts: {
    cssW: number
    cssH: number
    labelBand: number
    baseY: number
    usable: number
    fontPx: number
    fMin: number
    fMax: number
    bins: Float32Array
    accent: string
    text: string
    surface: string
  },
): void {
  const x = cursorX.value
  if (x == null) return
  const hz = xToHz(x, opts.cssW, opts.fMin, opts.fMax)
  if (!(hz > 0)) return
  const nf = noteFromHz(hz, props.a4Hz)
  const note = nf?.name ?? '—'
  const cents =
    nf != null ? formatDisplayCents(nf.cents, { clarity: 0.95 }) : '—'
  const hzText = formatFundamentalHz(hz)

  // Magnitude at this log-x (nearest display bin) — helps confirm you're on a peak.
  const n = opts.bins.length
  let mag = 0
  if (n > 0) {
    const t = Math.max(0, Math.min(1, x / opts.cssW))
    const i = Math.round(t * Math.max(0, n - 1))
    mag = opts.bins[i] ?? 0
  }
  const tipY = Math.max(opts.labelBand + 4, opts.baseY - mag * opts.usable)

  ctx.save()
  ctx.strokeStyle = opts.accent
  ctx.globalAlpha = 0.85
  ctx.lineWidth = 1.5
  ctx.setLineDash([4, 3])
  ctx.beginPath()
  ctx.moveTo(Math.round(x) + 0.5, opts.labelBand)
  ctx.lineTo(Math.round(x) + 0.5, opts.baseY)
  ctx.stroke()
  ctx.setLineDash([])
  ctx.globalAlpha = 1
  ctx.fillStyle = opts.accent
  ctx.beginPath()
  ctx.arc(x, tipY, opts.cssH < 160 ? 3 : 4, 0, Math.PI * 2)
  ctx.fill()

  const line1 = `${note}  ${cents}`
  const line2 = hzText
  ctx.font = `700 ${opts.fontPx}px system-ui, sans-serif`
  const w1 = ctx.measureText(line1).width
  ctx.font = `600 ${Math.max(9, opts.fontPx - 1)}px system-ui, sans-serif`
  const w2 = ctx.measureText(line2).width
  const boxW = Math.max(w1, w2) + 14
  const boxH = opts.fontPx * 2 + 14
  let boxX = x + 10
  if (boxX + boxW > opts.cssW - 4) boxX = x - boxW - 10
  boxX = Math.max(4, Math.min(opts.cssW - boxW - 4, boxX))
  let boxY = opts.labelBand + 6
  if (tipY < opts.labelBand + boxH + 20) boxY = Math.min(opts.baseY - boxH - 6, tipY + 10)

  ctx.fillStyle = withAlpha(opts.surface, 0.92)
  ctx.strokeStyle = opts.accent
  ctx.lineWidth = 1.25
  ctx.beginPath()
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(boxX, boxY, boxW, boxH, 6)
  } else {
    ctx.rect(boxX, boxY, boxW, boxH)
  }
  ctx.fill()
  ctx.stroke()

  ctx.fillStyle = opts.text
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  ctx.font = `700 ${opts.fontPx}px system-ui, sans-serif`
  ctx.fillText(line1, boxX + 7, boxY + 5)
  ctx.font = `600 ${Math.max(9, opts.fontPx - 1)}px system-ui, sans-serif`
  ctx.fillStyle = opts.accent
  ctx.fillText(line2, boxX + 7, boxY + 5 + opts.fontPx + 3)
  ctx.restore()
}

/** Bin index → log-frequency x (center of display bin). */
function binToX(i: number, n: number, width: number): number {
  if (n <= 1) return width / 2
  return (i / (n - 1)) * width
}

function binsToPoints(
  bins: Float32Array,
  width: number,
  baseY: number,
  usable: number,
): Pt[] {
  const n = bins.length
  if (ptsBuf.length !== n) ptsBuf = new Array(n)
  for (let i = 0; i < n; i++) {
    const existing = ptsBuf[i]
    if (existing) {
      existing.x = binToX(i, n, width)
      existing.y = baseY - bins[i]! * usable
    } else {
      ptsBuf[i] = {
        x: binToX(i, n, width),
        y: baseY - bins[i]! * usable,
      }
    }
  }
  return ptsBuf
}

/** Midpoint-quadratic path — continuous regardless of bin count. */
function traceBezier(ctx: CanvasRenderingContext2D, pts: Pt[]): void {
  if (!pts.length) return
  ctx.moveTo(pts[0]!.x, pts[0]!.y)
  if (pts.length === 1) return
  if (pts.length === 2) {
    ctx.lineTo(pts[1]!.x, pts[1]!.y)
    return
  }
  for (let i = 1; i < pts.length - 2; i++) {
    const p = pts[i]!
    const n = pts[i + 1]!
    ctx.quadraticCurveTo(p.x, p.y, (p.x + n.x) / 2, (p.y + n.y) / 2)
  }
  const last = pts[pts.length - 1]!
  const prev = pts[pts.length - 2]!
  ctx.quadraticCurveTo(prev.x, prev.y, last.x, last.y)
}

function fillUnderCurve(
  ctx: CanvasRenderingContext2D,
  pts: Pt[],
  baseY: number,
  fill: string,
  stroke: string,
  lineWidth: number,
): void {
  if (pts.length < 2) return
  ctx.beginPath()
  traceBezier(ctx, pts)
  const last = pts[pts.length - 1]!
  const first = pts[0]!
  ctx.lineTo(last.x, baseY)
  ctx.lineTo(first.x, baseY)
  ctx.closePath()
  ctx.fillStyle = fill
  ctx.fill()
  ctx.beginPath()
  traceBezier(ctx, pts)
  ctx.strokeStyle = stroke
  ctx.lineWidth = lineWidth
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.stroke()
}

function paint(): void {
  const canvas = canvasRef.value
  const spec = props.spectrum
  if (!canvas) return
  if (!cachedCtx) {
    cachedCtx = canvas.getContext('2d', { alpha: false })
  }
  const ctx = cachedCtx
  if (!ctx) return
  // Fullscreen Glance can be huge on phones — budget pixels + slightly lower DPR.
  const { cssW, cssH } = sizeTunerCanvas(canvas, ctx, {
    maxDpr: props.glance ? 1.5 : 2,
    maxPixels: props.glance ? 900_000 : 1_400_000,
  })
  if (!cachedTheme) cachedTheme = readTunerCanvasTheme(canvas)
  const { border, accent, muted, text, surface } = cachedTheme

  ctx.fillStyle = surface
  ctx.fillRect(0, 0, cssW, cssH)

  const axisBand = Math.max(12, Math.min(24, Math.round(cssH * 0.07)))
  const labelBand = Math.max(
    props.glance ? 18 : 14,
    Math.min(props.glance ? 36 : 28, Math.round(cssH * (props.glance ? 0.07 : 0.08))),
  )
  const fontPx = Math.max(
    props.glance ? 12 : 10,
    Math.min(props.glance ? 18 : 14, Math.round(cssH * (props.glance ? 0.055 : 0.045))),
  )

  if (!spec) {
    ctx.fillStyle = muted
    ctx.font = `600 ${fontPx}px system-ui, sans-serif`
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    ctx.fillText('Listening…', 12, Math.round(cssH / 2))
    return
  }

  const bins = spec.bins
  const hold = spec.peakHold
  const baseY = cssH - axisBand
  const usable = Math.max(8, baseY - labelBand)

  // Guides: Hz grid XOR musical note bars / names (never both).
  const musicalGuides = isMusicalScaleMode(props.prefs.scaleMode)
  const hzGuides = props.prefs.scaleMode === 'hz'
  const drawGuideLines = musicalGuides && props.prefs.fftGuideLines
  const guides = musicalGuides
    ? scaleGuideLinesInBand({
        fMinHz: spec.fMinHz,
        fMaxHz: spec.fMaxHz,
        a4Hz: props.a4Hz,
        keyPc: props.prefs.keyPc,
        scaleMode: props.prefs.scaleMode,
      })
    : []
  const win = Math.max(1, props.windowCents)
  if (hzGuides) {
    const dense = cssW >= 520
    const marks = hzGuideMarks({
      fMinHz: spec.fMinHz,
      fMaxHz: spec.fMaxHz,
      dense,
      scale: 'log',
    })
    for (const mark of marks) {
      const x = Math.round(hzToX(mark, cssW, spec.fMinHz, spec.fMaxHz))
      ctx.strokeStyle = border
      ctx.globalAlpha = 0.28
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(x, labelBand)
      ctx.lineTo(x, baseY)
      ctx.stroke()
      ctx.globalAlpha = 1
    }
  }
  if (drawGuideLines) {
    for (const g of guides) {
      const x = Math.round(hzToX(g.hz, cssW, spec.fMinHz, spec.fMaxHz))
      ctx.strokeStyle = g.tonic ? accent : border
      ctx.globalAlpha = g.tonic ? 0.42 : 0.22
      ctx.lineWidth = g.tonic ? 1.5 : 1
      ctx.beginPath()
      ctx.moveTo(x, labelBand)
      ctx.lineTo(x, baseY)
      ctx.stroke()
      ctx.globalAlpha = 1
    }
  }
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  const axisFont = Math.max(9, fontPx - 1)
  ctx.font = `600 ${axisFont}px system-ui, sans-serif`
  if (musicalGuides && cssH >= 100) {
    const placed = layoutGuideAxisLabels(guides, {
      xForHz: (hz) => hzToX(hz, cssW, spec.fMinHz, spec.fMaxHz),
      width: cssW,
      minGapPx: Math.max(14, axisFont * 1.35),
    })
    for (const { x, text, tonic } of placed) {
      ctx.fillStyle = tonic ? accent : muted
      ctx.font = `${tonic ? 700 : 600} ${axisFont}px system-ui, sans-serif`
      ctx.fillText(text, Math.round(x), cssH - 4)
    }
  } else if (hzGuides && cssH >= 120) {
    ctx.fillStyle = muted
    ctx.font = `600 ${axisFont}px system-ui, sans-serif`
    const marks = hzGuideMarks({
      fMinHz: spec.fMinHz,
      fMaxHz: spec.fMaxHz,
      dense: cssW >= 420,
      scale: 'log',
    })
    for (const mark of marks) {
      const x = Math.round(hzToX(mark, cssW, spec.fMinHz, spec.fMaxHz))
      ctx.fillText(mark >= 1000 ? `${mark / 1000}k` : String(mark), x, cssH - 4)
    }
  }

  if (hold && hold.length === bins.length) {
    fillUnderCurve(
      ctx,
      binsToPoints(hold, cssW, baseY, usable),
      baseY,
      withAlpha(accent, 0.18),
      withAlpha(accent, 0.45),
      1,
    )
  }

  fillUnderCurve(
    ctx,
    binsToPoints(bins, cssW, baseY, usable),
    baseY,
    withAlpha(accent, 0.32),
    accent,
    cssH < 160 ? 1.25 : 1.75,
  )

  // Harmonic teaching overlay — n×f0 of the strongest peak (or first peak).
  if (props.prefs.fftHarmonicsOverlay) {
    const seed =
      spec.peaks.slice().sort((a, b) => b.salience - a.salience)[0] ?? spec.peaks[0] ?? null
    if (seed && seed.hz > 0) {
      const series = harmonicSeriesFromLogBins(bins, {
        f0Hz: seed.hz,
        fMinHz: spec.fMinHz,
        fMaxHz: spec.fMaxHz,
        maxPartials: 10,
      })
      ctx.save()
      ctx.setLineDash([4, 4])
      ctx.textAlign = 'center'
      ctx.textBaseline = 'bottom'
      ctx.font = `700 ${Math.max(9, fontPx - 1)}px system-ui, sans-serif`
      for (const partial of series) {
        const x = Math.round(hzToX(partial.hz, cssW, spec.fMinHz, spec.fMaxHz))
        const tipY = baseY - partial.energy * usable
        ctx.strokeStyle = withAlpha(text, partial.n === 1 ? 0.55 : 0.35)
        ctx.lineWidth = partial.n === 1 ? 1.6 : 1
        ctx.beginPath()
        ctx.moveTo(x, labelBand)
        ctx.lineTo(x, baseY)
        ctx.stroke()
        ctx.fillStyle = withAlpha(text, 0.75)
        ctx.fillText(`${partial.n}×`, x, Math.max(labelBand + 12, tipY - 4))
      }
      ctx.restore()
    }
  }

  ctx.strokeStyle = border
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(0, baseY)
  ctx.lineTo(cssW, baseY)
  ctx.stroke()

  // Peak markers — one label per note, spaced so hysteresis doubles don't stack.
  ctx.textAlign = 'center'
  ctx.textBaseline = 'top'
  const labelItems = spec.peaks.map((p) => {
    const x = hzToX(p.hz, cssW, spec.fMinHz, spec.fMaxHz)
    const inWin = p.errorCents != null && Math.abs(p.errorCents) <= win
    return {
      x,
      text: p.note ?? `${p.hz.toFixed(0)}`,
      salience: p.salience,
      hz: p.hz,
      inWin,
      peak: p,
    }
  })
  const placed = layoutNonOverlappingLabels(labelItems, {
    minGapPx: Math.max(28, fontPx * 2.4),
    width: cssW,
  })
  for (const item of placed) {
    const x = Math.round(item.x)
    const sel = selectedIds.value.has(item.peak.id ?? Math.round(item.hz))
    const hot = item.inWin
    ctx.strokeStyle = hot ? accent : sel ? accent : text
    ctx.globalAlpha = hot ? 0.95 : sel ? 0.85 : 0.4
    ctx.lineWidth = hot || sel ? 2.25 : 1.15
    ctx.beginPath()
    ctx.moveTo(x, labelBand)
    ctx.lineTo(x, baseY)
    ctx.stroke()
    // Peak tip glow when in-tune
    if (hot) {
      const yi = Math.max(
        labelBand + 4,
        baseY - (item.peak.salience || 0.5) * usable,
      )
      ctx.globalAlpha = 0.9
      ctx.fillStyle = accent
      ctx.beginPath()
      ctx.arc(x, yi, cssH < 160 ? 3.5 : 5, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalAlpha = 1
    if (cssH >= 120) {
      ctx.fillStyle = hot ? accent : sel ? accent : text
      ctx.font = `700 ${fontPx}px system-ui, sans-serif`
      ctx.fillText(item.text, Math.round(item.drawX), 4)
    }
  }

  paintReadoutCursor(ctx, {
    cssW,
    cssH,
    labelBand,
    baseY,
    usable,
    fontPx,
    fMin: spec.fMinHz,
    fMax: spec.fMaxHz,
    bins,
    accent,
    text,
    surface,
  })
}

/** Cheap fill/stroke without parsing color-mix every frame. */
function withAlpha(cssColor: string, alpha: number): string {
  if (cssColor.startsWith('#') && (cssColor.length === 4 || cssColor.length === 7)) {
    const hex =
      cssColor.length === 4
        ? `#${cssColor[1]}${cssColor[1]}${cssColor[2]}${cssColor[2]}${cssColor[3]}${cssColor[3]}`
        : cssColor
    const r = parseInt(hex.slice(1, 3), 16)
    const g = parseInt(hex.slice(3, 5), 16)
    const b = parseInt(hex.slice(5, 7), 16)
    return `rgba(${r},${g},${b},${alpha})`
  }
  return cssColor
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

const harmonicsTipOpen = ref(false)

function toggleHarmonicsTip(ev?: Event): void {
  ev?.preventDefault()
  ev?.stopPropagation()
  harmonicsTipOpen.value = !harmonicsTipOpen.value
}

function closeHarmonicsTip(): void {
  harmonicsTipOpen.value = false
}

function onHarmonicsTipDocPointer(ev: PointerEvent): void {
  if (!harmonicsTipOpen.value) return
  const t = ev.target
  if (t instanceof Element && t.closest('.analyze-tip')) return
  closeHarmonicsTip()
}

function onHarmonicsTipKeydown(ev: KeyboardEvent): void {
  if (ev.key !== 'Escape' || !harmonicsTipOpen.value) return
  closeHarmonicsTip()
  ev.preventDefault()
}

function onFftOptionsToggle(): void {
  closeHarmonicsTip()
  const next = !props.prefs.fftOptionsOpen
  if (!next) editWindow.value = false
  emit('patch', { fftOptionsOpen: next })
}

onMounted(() => {
  requestPaint()
  if (canvasRef.value && typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(() => {
      cachedTheme = null
      requestPaint()
    })
    ro.observe(canvasRef.value)
  }
  document.addEventListener('pointerdown', onHarmonicsTipDocPointer, true)
  window.addEventListener('keydown', onHarmonicsTipKeydown)
})

onUnmounted(() => {
  document.removeEventListener('pointerdown', onHarmonicsTipDocPointer, true)
  window.removeEventListener('keydown', onHarmonicsTipKeydown)
  if (holdingTone.value || stackHoldActive) {
    holdingTone.value = false
    stackHoldActive = false
    emit('holdPeakEnd')
  }
  cancelScheduledTunerPaint(paintKey)
  ro?.disconnect()
  ro = null
  cachedCtx = null
  cachedTheme = null
})
</script>

<template>
  <section class="fft" :class="{ glance }" :aria-label="TUNER_SURFACE_LABELS.fft">
    <div v-if="!glance" class="analyze-options" :class="{ open: prefs.fftOptionsOpen }">
      <button
        type="button"
        class="analyze-options-toggle"
        :aria-expanded="prefs.fftOptionsOpen"
        aria-controls="fft-options-panel"
        @click="onFftOptionsToggle"
      >
        <span>FFT options</span>
        <span class="analyze-options-chevron" aria-hidden="true">{{
          prefs.fftOptionsOpen ? '▾' : '▸'
        }}</span>
      </button>
      <div
        v-show="prefs.fftOptionsOpen"
        id="fft-options-panel"
        class="controls"
        role="group"
        :aria-label="`${TUNER_SURFACE_LABELS.fft} options`"
      >
        <button
          type="button"
          class="btn edit-win"
          :class="{ on: editWindow }"
          :title="
            editWindow
              ? 'Done editing — press-hold to sound pitch under cursor'
              : 'Edit frequency window — drag to pan, scroll to zoom'
          "
          :aria-pressed="editWindow"
          @click="editWindow = !editWindow"
        >
          <span class="edit-win-sizer" aria-hidden="true">Edit window</span>
          <span class="edit-win-label">{{ editWindow ? 'Done' : 'Edit window' }}</span>
        </button>
        <label class="ctrl">
          <span>Window</span>
          <select :value="freqPreset" @change="setFreqPreset(($event.target as HTMLSelectElement).value)">
            <option v-for="p in PITCH_RANGE_PRESETS" :key="p.id" :value="p.id">
              {{ pitchRangeMenuLabel(p) }}
            </option>
            <option value="custom">
              {{ customPitchRangeMenuLabel(prefs.pitchFMinHz, prefs.pitchFMaxHz) }}
            </option>
          </select>
        </label>
        <label class="ctrl">
          <span>Resolution</span>
          <select
            :value="prefs.fftSize"
            @change="
              $emit('patch', {
                fftSize: Number(($event.target as HTMLSelectElement).value),
              })
            "
          >
            <option :value="2048">2048</option>
            <option :value="4096">4096</option>
            <option :value="8192">8192</option>
            <option :value="16384">16384</option>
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
            <option value="hz">Hz</option>
            <option value="octaves">Octaves</option>
            <option value="chromatic">Chromatic</option>
            <option value="major">Major</option>
            <option value="minor">Minor</option>
          </select>
        </label>
        <label class="ctrl" :class="{ inert: !isMusicalScaleMode(prefs.scaleMode) }">
          <span>Root</span>
          <select
            :value="prefs.keyPc"
            :disabled="!isMusicalScaleMode(prefs.scaleMode)"
            @change="$emit('patch', { keyPc: Number(($event.target as HTMLSelectElement).value) })"
          >
            <option v-for="(n, i) in PC_NAMES" :key="`fft-root-${n}`" :value="i">{{ n }}</option>
          </select>
        </label>
        <div
          class="check"
          :class="{
            inert: !isMusicalScaleMode(prefs.scaleMode),
            on: prefs.fftGuideLines,
          }"
          @click="
            isMusicalScaleMode(prefs.scaleMode) &&
              $emit('patch', { fftGuideLines: !prefs.fftGuideLines })
          "
        >
          <span class="analyze-check-label">Guide lines</span>
          <UiSwitch
            :model-value="prefs.fftGuideLines"
            :disabled="!isMusicalScaleMode(prefs.scaleMode)"
            aria-label="Guide lines"
            @click.stop
            @update:model-value="$emit('patch', { fftGuideLines: $event })"
          />
        </div>
        <div
          class="check"
          :class="{ on: prefs.fftSmoothing }"
          @click="$emit('patch', { fftSmoothing: !prefs.fftSmoothing })"
        >
          <span class="analyze-check-label">Smooth bars</span>
          <UiSwitch
            :model-value="prefs.fftSmoothing"
            aria-label="Smooth bars"
            @click.stop
            @update:model-value="$emit('patch', { fftSmoothing: $event })"
          />
        </div>
        <div
          class="check"
          :class="{ on: prefs.fftPeakHold }"
          @click="$emit('patch', { fftPeakHold: !prefs.fftPeakHold })"
        >
          <span class="analyze-check-label">Peak hold</span>
          <UiSwitch
            :model-value="prefs.fftPeakHold"
            aria-label="Peak hold"
            @click.stop
            @update:model-value="$emit('patch', { fftPeakHold: $event })"
          />
        </div>
        <div
          class="check"
          :class="{ on: prefs.fftHarmonicsOverlay }"
          @click="$emit('patch', { fftHarmonicsOverlay: !prefs.fftHarmonicsOverlay })"
        >
          <span class="analyze-check-label">
            Harmonic markers
            <span class="analyze-tip align-end" :class="{ open: harmonicsTipOpen }">
              <button
                type="button"
                class="analyze-tip-btn"
                aria-label="About harmonic markers"
                :aria-expanded="harmonicsTipOpen"
                @click="toggleHarmonicsTip($event)"
              >
                i
              </button>
              <span class="analyze-tip-pop" role="tooltip">
                Draws 1×, 2×, 3×… markers on integer multiples of the strongest peak’s frequency.
                Use it to check whether energy at higher frequencies is overtones of that note
                versus separate pitches.
              </span>
            </span>
          </span>
          <UiSwitch
            :model-value="prefs.fftHarmonicsOverlay"
            aria-label="Harmonic markers"
            @click.stop
            @update:model-value="$emit('patch', { fftHarmonicsOverlay: $event })"
          />
        </div>
      </div>
    </div>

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
    <ul
      class="peak-strip"
      aria-label="Detected fundamentals"
    >
      <li
        v-for="(p, slot) in peakSlots"
        :key="p?.id ?? `empty-${slot}`"
        class="chip"
        :class="{
          empty: !p,
          on: p != null && selectedIds.has(peakId(p)),
          ok: p != null && p.errorCents != null && Math.abs(p.errorCents) <= windowCents,
        }"
        :aria-hidden="!p"
      >
        <button
          v-if="p"
          type="button"
          class="chip-btn"
          :style="{ '--peak-intensity': String(peakIntensity(p)) }"
          :title="`${p.note ?? 'Peak'} · hold to hear · tap to include/exclude from Hear stack`"
          @pointerdown.stop="onChipHoldStart($event, p)"
          @pointerup.stop="onChipHoldEnd($event)"
          @pointercancel.stop="onChipHoldEnd()"
        >
          <span class="intensity" aria-hidden="true" />
          <span class="note">{{ p.note ?? '—' }}</span>
          <span class="hz">{{ p.hz.toFixed(0) }}</span>
          <span class="cents">
            {{
              p.errorCents == null
                ? '—'
                : formatDisplayCents(p.errorCents, { clarity: p.salience })
            }}
          </span>
          <span class="mark">
            {{
              p.errorCents == null
                ? '·'
                : Math.abs(p.errorCents) <= windowCents
                  ? 'OK'
                  : p.errorCents > 0
                    ? '▲'
                    : '▼'
            }}
          </span>
        </button>
        <span v-else class="chip-btn idle">{{ slot === 0 && !anyPeaks ? 'Listening…' : '' }}</span>
      </li>
    </ul>

    <div class="stack-bar">
      <TunerChordStatusStrip
        class="stack-strip"
        :score="chordScore"
        :status-label="chordStatusLabel || 'Chord — listening for stack…'"
      />
      <button
        type="button"
        class="btn hear-stack"
        :disabled="!auditionPeaks.length"
        :title="auditionTitle"
        :aria-label="auditionTitle"
        @pointerdown.prevent="startStackHold"
        @pointerup="endStackHold"
        @pointerleave="endStackHold"
        @pointercancel="endStackHold"
      >
        {{ auditionLabel }}
      </button>
    </div>
    <p v-if="!glance" class="hint">
      {{ bandHint }}
      <template v-if="editWindow"> · Editing: drag to pan · scroll to zoom</template>
      <template v-else> · Hold canvas to sound pitch · Edit window to pan/zoom</template>
    </p>
  </section>
</template>

<style src="./analyze-options.css"></style>
<style scoped>
.fft {
  display: grid;
  gap: 0.45rem;
}
.controls {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem 0.75rem;
  align-items: end;
  padding: 0.45rem 0.55rem;
  border: 0;
  border-radius: 0 0 8px 8px;
  background: transparent;
  /* Keep chrome height steady when selects wrap across breakpoints. */
  min-height: 3.6rem;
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
.btn {
  min-height: 40px;
  padding: 0.35rem 0.75rem;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--surface);
  font: inherit;
  cursor: pointer;
}
.btn:disabled {
  opacity: 0.45;
  cursor: default;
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
.stack-bar {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 0.45rem;
  align-items: stretch;
}
.stack-strip {
  min-width: 0;
}
.hear-stack {
  align-self: center;
  white-space: nowrap;
  min-height: 2.75rem;
  touch-action: none;
  user-select: none;
}
.peak-strip {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 0.35rem;
  /* Fixed six slots — positions stay put while pitches are held. */
  height: 2.75rem;
  overflow: hidden;
  align-content: start;
}
@media (max-width: 520px) {
  .stack-bar {
    grid-template-columns: 1fr;
  }
  .hear-stack {
    width: 100%;
  }
}
.chip-btn {
  position: relative;
  display: grid;
  grid-template-columns: auto auto auto auto;
  gap: 0.25rem;
  align-items: center;
  justify-content: center;
  width: 100%;
  min-height: 40px;
  padding: 0.3rem 0.35rem;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text);
  font: inherit;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
  overflow: hidden;
  --peak-intensity: 0;
}
.chip-btn > :not(.intensity) {
  position: relative;
  z-index: 1;
}
.chip-btn .intensity {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: calc(var(--peak-intensity) * 100%);
  background: color-mix(in srgb, var(--accent) 34%, transparent);
  pointer-events: none;
  z-index: 0;
  transition: height 120ms linear;
}
.chip.empty .chip-btn.idle {
  display: flex;
  justify-content: flex-start;
  color: var(--muted);
  border-style: dashed;
  cursor: default;
  font-size: 0.85rem;
  font-weight: 600;
  pointer-events: none;
}
.chip.empty:not(:first-child) .chip-btn.idle {
  border-color: transparent;
  background: transparent;
}
.chip.on .chip-btn,
.chip.ok .chip-btn {
  border-color: var(--accent);
  color: var(--accent);
}
.chip.on .chip-btn .intensity,
.chip.ok .chip-btn .intensity {
  background: color-mix(in srgb, var(--accent) 48%, transparent);
}
.note {
  font-weight: 700;
  font-size: 0.85rem;
}
.hz,
.cents,
.mark {
  color: var(--muted);
  font-size: 0.75rem;
}
.chip.ok .mark,
.chip.ok .cents {
  color: inherit;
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
.fft.glance .peak-strip {
  height: 3.25rem;
}
.fft.glance .chip-btn {
  min-height: 48px;
  font-size: 1rem;
}
.fft.glance .note {
  font-size: 1.05rem;
}
.fft.glance .hear-stack {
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
