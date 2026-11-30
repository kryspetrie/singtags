<script setup lang="ts">
/**
 * FFT Analyze — fixed-height filled bezier spectrum; guides / resolution / smooth / peak-hold.
 */
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { formatDisplayCents } from '../../domain/tuner/displayCents'
import {
  layoutNonOverlappingLabels,
  scaleGuideLinesInBand,
} from '../../domain/tuner/scaleGuideLines'
import type { FftPeak, FftSpectrumView } from '../../audio/tuner/fftPeaks'
import type { ChordStackScore } from '../../domain/tuner/chordStack'
import type { DigitalTunerPrefs } from '../../lib/preferences/digitalTuner'
import {
  cancelScheduledTunerPaint,
  readTunerCanvasTheme,
  scheduleTunerPaint,
  sizeTunerCanvas,
  type TunerCanvasTheme,
} from '../../lib/tuner/canvasPaint'
import TunerChordStatusStrip from './TunerChordStatusStrip.vue'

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
  playPeak: [hz: number]
  auditionSelected: [hz: number[]]
  patch: [Partial<DigitalTunerPrefs>]
}>()

const PC_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const

type Pt = { x: number; y: number }

const SLOT_COUNT = 6

const canvasRef = ref<HTMLCanvasElement | null>(null)
/** Selection keyed by stable peak id (not rounded Hz). */
const selectedIds = ref<Set<number>>(new Set())
const paintKey = {}
let ro: ResizeObserver | null = null
let cachedCtx: CanvasRenderingContext2D | null = null
let cachedTheme: TunerCanvasTheme | null = null
/** Reused point buffer — avoids allocating every hop. */
let ptsBuf: Pt[] = []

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

function audition(): void {
  const hz = occupiedPeaks.value
    .filter((p) => selectedIds.value.has(peakId(p)))
    .map((p) => p.hz)
  emit('auditionSelected', hz)
}

function hzToX(hz: number, width: number, fMin: number, fMax: number): number {
  const t = (Math.log(hz) - Math.log(fMin)) / (Math.log(fMax) - Math.log(fMin))
  return Math.max(0, Math.min(width, t * width))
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
  const labelBand = props.glance ? 8 : Math.max(14, Math.min(28, Math.round(cssH * 0.08)))
  const fontPx = Math.max(10, Math.min(14, Math.round(cssH * 0.045)))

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

  // Scale-degree guides (key / mode) + sparse Hz marks
  const guides = scaleGuideLinesInBand({
    fMinHz: spec.fMinHz,
    fMaxHz: spec.fMaxHz,
    a4Hz: props.a4Hz,
    keyPc: props.prefs.keyPc,
    scaleMode: props.prefs.scaleMode,
  })
  const win = Math.max(1, props.windowCents)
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
  ctx.fillStyle = muted
  ctx.font = `600 ${Math.max(9, fontPx - 1)}px system-ui, sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  const marks = cssW < 360 ? [100, 400, 1600] : [100, 200, 400, 800, 1600]
  for (const mark of marks) {
    if (mark < spec.fMinHz || mark > spec.fMaxHz) continue
    const x = Math.round(hzToX(mark, cssW, spec.fMinHz, spec.fMaxHz))
    if (cssH >= 120) {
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
    const sel =
      !props.glance && selectedIds.value.has(item.peak.id ?? Math.round(item.hz))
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
    if (!props.glance && cssH >= 140) {
      ctx.fillStyle = hot ? accent : sel ? accent : text
      ctx.font = `700 ${fontPx}px system-ui, sans-serif`
      ctx.fillText(item.text, Math.round(item.drawX), 4)
    }
  }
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
    [props.spectrum, props.prefs, props.a4Hz, props.windowCents, selectedIds.value] as const,
  () => requestPaint(),
  { deep: true },
)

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

onMounted(() => {
  requestPaint()
  if (canvasRef.value && typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(() => {
      cachedTheme = null
      requestPaint()
    })
    ro.observe(canvasRef.value)
  }
})

onUnmounted(() => {
  cancelScheduledTunerPaint(paintKey)
  ro?.disconnect()
  ro = null
  cachedCtx = null
  cachedTheme = null
})

function onCanvasClick(ev: MouseEvent): void {
  if (props.glance) return
  const spec = props.spectrum
  const canvas = canvasRef.value
  if (!spec || !canvas) return
  const rect = canvas.getBoundingClientRect()
  const x = ev.clientX - rect.left
  const t = x / rect.width
  const hz = Math.exp(
    Math.log(spec.fMinHz) + t * (Math.log(spec.fMaxHz) - Math.log(spec.fMinHz)),
  )
  let best: FftPeak | null = null
  let bestCents = 90
  for (const p of spec.peaks) {
    const c = Math.abs(1200 * Math.log2(hz / p.hz))
    if (c < bestCents) {
      bestCents = c
      best = p
    }
  }
  if (best) {
    emit('playPeak', best.hz)
    toggleSelect(best)
  } else {
    emit('playPeak', hz)
  }
}

</script>

<template>
  <section class="fft" :class="{ glance }" aria-label="FFT analysis">
    <div v-if="!glance" class="head">
      <h2 class="title">Analyze · FFT</h2>
      <button type="button" class="btn" :disabled="!selectedIds.size" @click="audition">
        Audition ({{ selectedIds.size }})
      </button>
    </div>

    <div v-if="!glance" class="controls" role="group" aria-label="FFT options">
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
          <option v-for="(n, i) in PC_NAMES" :key="`fft-root-${n}`" :value="i">{{ n }}</option>
        </select>
      </label>
      <label class="check">
        <input
          type="checkbox"
          :checked="prefs.fftSmoothing"
          @change="
            $emit('patch', {
              fftSmoothing: ($event.target as HTMLInputElement).checked,
            })
          "
        />
        Smooth
      </label>
      <label class="check">
        <input
          type="checkbox"
          :checked="prefs.fftPeakHold"
          @change="
            $emit('patch', {
              fftPeakHold: ($event.target as HTMLInputElement).checked,
            })
          "
        />
        Peak hold
      </label>
    </div>

    <canvas
      ref="canvasRef"
      class="graph"
      role="img"
      aria-label="Frequency spectrum"
      @click="onCanvasClick"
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
          :title="`Intensity ${Math.round(peakIntensity(p) * 100)}%`"
          @click="toggleSelect(p); $emit('playPeak', p.hz)"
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

    <TunerChordStatusStrip
      :score="chordScore"
      :status-label="chordStatusLabel || 'Chord — listening for stack…'"
    />
  </section>
</template>

<style scoped>
.fft {
  display: grid;
  gap: 0.45rem;
}
.head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}
.title {
  margin: 0;
  font-size: 1rem;
  font-weight: 700;
  flex: 1 1 auto;
}
.controls {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem 0.75rem;
  align-items: end;
  padding: 0.35rem 0.55rem;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--surface);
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
  gap: 0.35rem;
  font-size: 0.85rem;
  min-height: 36px;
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
  touch-action: manipulation;
  cursor: crosshair;
}
@supports not (height: 1svh) {
  .graph {
    height: clamp(16rem, 48vh, 28rem);
  }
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
  gap: 0.45rem;
  grid-template-rows: minmax(0, 1fr) auto auto;
}
.fft.glance .graph {
  height: 100%;
  min-height: clamp(14rem, 42svh, 28rem);
  cursor: default;
}
</style>
