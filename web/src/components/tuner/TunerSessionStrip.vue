/**
 * Phrase pitch history — cents ribbon with Pause + canvas cursor (like FFT/Spec readout).
 */
<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import type { PitchHistoryPoint } from '../../composables/useTunerSessionStats'
import { scheduleTunerPaint, cancelScheduledTunerPaint, sizeTunerCanvas } from '../../lib/tuner/canvasPaint'
import {
  normalizeMoodMehCents,
  tuneMoodFromCents,
  type TuneMood,
} from '../../domain/tuner/tuneMood'
import { phrasePathRuns, strokeSmoothRun } from '../../domain/tuner/smoothPhrasePath'
import { formatDisplayCents } from '../../domain/tuner/displayCents'

const props = defineProps<{
  history: PitchHistoryPoint[]
  hasVoice: boolean
  holdProgress: number
  windowCents?: number
  /** |¢| ceiling for yellow / meh face (defaults to 2× window). */
  moodMehCents?: number
  scaleCents?: number
}>()

const emit = defineEmits<{ reset: [] }>()

const canvasRef = ref<HTMLCanvasElement | null>(null)
const paintKey = {}
let ro: ResizeObserver | null = null

/** Frozen snapshot while paused — null while live. */
const frozenHistory = ref<PitchHistoryPoint[] | null>(null)
/** CSS x of the readout cursor on the plot (paused only). */
const cursorX = ref<number | null>(null)
let dragging = false

/** Last paint geometry for hit-testing. */
let plotL = 0
let plotW = 1

const paused = computed(() => frozenHistory.value != null)

const displayHistory = computed(() => frozenHistory.value ?? props.history)

const cursorPoint = computed((): PitchHistoryPoint | null => {
  const pts = displayHistory.value
  if (!pts.length) return null
  if (!paused.value || cursorX.value == null) return pts[pts.length - 1] ?? null
  return pointAtX(pts, cursorX.value)
})

const moodMeh = computed(() =>
  normalizeMoodMehCents(props.moodMehCents, props.windowCents ?? 15),
)

const status = computed(() => {
  if (paused.value) {
    const p = cursorPoint.value
    if (!p) return 'Paused — empty phrase'
    const cents = formatDisplayCents(p.cents, { clarity: 0.9 })
    if (p.zone === 'in') return `Paused · in tune ${cents}`
    if (p.cents > 0) return `Paused · sharp ${cents}`
    return `Paused · flat ${cents}`
  }
  if (!props.hasVoice) return 'Sing to track phrase pitch'
  const last = props.history[props.history.length - 1]
  if (!last) return 'Listening…'
  if (last.zone === 'in') return 'In tune'
  if (last.cents > 0) return 'Sharp'
  return 'Flat'
})

const mood = computed((): TuneMood => {
  const p = cursorPoint.value
  if (paused.value) {
    if (!p) return 'wait'
    return tuneMoodFromCents(p.cents, props.windowCents ?? 15, moodMeh.value)
  }
  if (!props.hasVoice || !p) return 'wait'
  return tuneMoodFromCents(p.cents, props.windowCents ?? 15, moodMeh.value)
})

const moodIcon = computed(() => {
  if (mood.value === 'smile') return ['fas', 'face-smile'] as const
  if (mood.value === 'frown') return ['fas', 'face-frown'] as const
  return ['fas', 'face-meh'] as const
})

const moodLabel = computed(() => {
  if (mood.value === 'smile') return 'In tune'
  if (mood.value === 'meh') return 'Close'
  if (mood.value === 'frown') return 'Out of tune'
  return 'Listening for pitch'
})

function pointAtX(pts: PitchHistoryPoint[], xCss: number): PitchHistoryPoint {
  if (pts.length === 1) return pts[0]!
  const t0 = pts[0]!.tMs
  const t1 = pts[pts.length - 1]!.tMs
  const span = Math.max(1, t1 - t0)
  const frac = Math.max(0, Math.min(1, (xCss - plotL) / plotW))
  const targetT = t0 + frac * span
  let best = pts[0]!
  let bestDist = Math.abs(best.tMs - targetT)
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i]!
    const d = Math.abs(p.tMs - targetT)
    if (d < bestDist) {
      best = p
      bestDist = d
    }
  }
  return best
}

function xForPoint(pts: PitchHistoryPoint[], p: PitchHistoryPoint): number {
  if (pts.length < 2) return plotL + plotW
  const t0 = pts[0]!.tMs
  const t1 = pts[pts.length - 1]!.tMs
  const span = Math.max(1, t1 - t0)
  return plotL + ((p.tMs - t0) / span) * plotW
}

function pause(): void {
  if (!props.history.length) return
  frozenHistory.value = props.history.slice()
  const pts = frozenHistory.value
  const last = pts[pts.length - 1]
  cursorX.value = last ? xForPoint(pts, last) : plotL + plotW
  requestPaint()
}

function resume(): void {
  frozenHistory.value = null
  cursorX.value = null
  dragging = false
  requestPaint()
}

function togglePause(): void {
  if (paused.value) resume()
  else pause()
}

function setCursorFromClientX(clientX: number): void {
  const canvas = canvasRef.value
  if (!canvas || !paused.value) return
  const rect = canvas.getBoundingClientRect()
  const x = Math.max(plotL, Math.min(plotL + plotW, clientX - rect.left))
  cursorX.value = x
  requestPaint()
}

function onPointerDown(ev: PointerEvent): void {
  if (!paused.value || ev.button !== 0) return
  const canvas = canvasRef.value
  if (!canvas) return
  dragging = true
  canvas.setPointerCapture(ev.pointerId)
  setCursorFromClientX(ev.clientX)
}

function onPointerMove(ev: PointerEvent): void {
  if (!dragging || !paused.value) return
  setCursorFromClientX(ev.clientX)
}

function onPointerUp(ev: PointerEvent): void {
  if (!dragging) return
  dragging = false
  const canvas = canvasRef.value
  if (canvas?.hasPointerCapture(ev.pointerId)) {
    canvas.releasePointerCapture(ev.pointerId)
  }
}

function paint(): void {
  const canvas = canvasRef.value
  if (!canvas) return
  const ctx = canvas.getContext('2d', { alpha: false })
  if (!ctx) return
  const { cssW: w, cssH: h } = sizeTunerCanvas(canvas, ctx, { maxDpr: 1.5, maxPixels: 600_000 })
  const s = getComputedStyle(canvas)
  const surface = s.getPropertyValue('--surface').trim() || '#f4f4f4'
  const border = s.getPropertyValue('--border').trim() || '#888'
  const accent = s.getPropertyValue('--accent').trim() || '#2a7'
  const danger = s.getPropertyValue('--danger').trim() || '#b33'
  const muted = s.getPropertyValue('--muted').trim() || '#888'
  const text = s.getPropertyValue('--text').trim() || '#222'

  ctx.fillStyle = surface
  ctx.fillRect(0, 0, w, h)

  const mid = h / 2
  const scale = Math.max(10, props.scaleCents ?? 40)
  const win = Math.max(1, Math.min(scale, props.windowCents ?? 15))
  const meh = Math.min(scale, Math.max(win, moodMeh.value))
  const amp = h * 0.42
  const labelW = Math.min(44, Math.max(32, Math.round(w * 0.09)))
  plotL = labelW
  plotW = Math.max(8, w - labelW - 4)

  const band = (win / scale) * amp
  const mehBand = (meh / scale) * amp
  ctx.fillStyle = `color-mix(in srgb, #c9a227 10%, ${surface})`
  ctx.fillRect(plotL, mid - mehBand, plotW, mehBand * 2)
  ctx.fillStyle = `color-mix(in srgb, ${accent} 16%, ${surface})`
  ctx.fillRect(plotL, mid - band, plotW, band * 2)

  ctx.strokeStyle = border
  ctx.globalAlpha = 0.4
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(plotL, mid)
  ctx.lineTo(plotL + plotW, mid)
  ctx.stroke()
  ctx.globalAlpha = 1

  const yAtCents = (c: number) => mid - (Math.max(-scale, Math.min(scale, c)) / scale) * amp
  const axisMarks: Array<{ c: number; strong?: boolean }> = [
    { c: scale, strong: true },
    { c: win },
    { c: 0, strong: true },
    { c: -win },
    { c: -scale, strong: true },
  ]
  const drawn = new Set<number>()
  ctx.textAlign = 'right'
  ctx.textBaseline = 'middle'
  for (const m of axisMarks) {
    const key = Math.round(m.c)
    if (drawn.has(key)) continue
    drawn.add(key)
    const y = yAtCents(m.c)
    ctx.fillStyle = muted
    ctx.font = `${m.strong ? 600 : 500} 10px system-ui, sans-serif`
    const label = m.c === 0 ? '0¢' : `${m.c > 0 ? '+' : ''}${Math.round(m.c)}¢`
    ctx.fillText(label, labelW - 4, y)
    ctx.strokeStyle = border
    ctx.globalAlpha = m.c === 0 ? 0.45 : 0.22
    ctx.beginPath()
    ctx.moveTo(plotL, y)
    ctx.lineTo(plotL + plotW, y)
    ctx.stroke()
    ctx.globalAlpha = 1
  }

  const pts = displayHistory.value
  if (pts.length < 2) {
    ctx.fillStyle = muted
    ctx.font = '600 11px system-ui, sans-serif'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'
    ctx.fillText('—', plotL + 8, mid + 4)
    return
  }
  const t0 = pts[0]!.tMs
  const t1 = pts[pts.length - 1]!.tMs
  const span = Math.max(1, t1 - t0)

  const zoneColor = (zone: PitchHistoryPoint['zone']): string =>
    zone === 'in' ? accent : zone === 'near' ? '#c9a227' : danger

  const pathPts = pts.map((p) => ({
    x: plotL + ((p.tMs - t0) / span) * plotW,
    y: yAtCents(p.cents),
    zone: p.zone,
  }))

  ctx.lineWidth = 2.25
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  for (const run of phrasePathRuns(pathPts)) {
    ctx.strokeStyle = zoneColor(run.zone)
    strokeSmoothRun(ctx, run.points)
  }

  const focus = cursorPoint.value
  const tip = focus
    ? {
        x: xForPoint(pts, focus),
        y: yAtCents(focus.cents),
        zone: focus.zone,
      }
    : pathPts[pathPts.length - 1]!

  if (paused.value) {
    const cx = cursorX.value ?? tip.x
    ctx.strokeStyle = withAlpha(text, 0.45)
    ctx.lineWidth = 1
    ctx.setLineDash([3, 3])
    ctx.beginPath()
    ctx.moveTo(cx, 4)
    ctx.lineTo(cx, h - 4)
    ctx.stroke()
    ctx.setLineDash([])
  }

  ctx.fillStyle = tip.zone === 'in' ? accent : tip.zone === 'near' ? '#c9a227' : text
  ctx.beginPath()
  ctx.arc(Math.min(plotL + plotW - 2, tip.x), tip.y, paused.value ? 4.5 : 3.5, 0, Math.PI * 2)
  ctx.fill()
}

function withAlpha(color: string, a: number): string {
  if (color.startsWith('#') && (color.length === 7 || color.length === 4)) {
    return `color-mix(in srgb, ${color} ${Math.round(a * 100)}%, transparent)`
  }
  return color
}

function requestPaint(): void {
  scheduleTunerPaint(paintKey, paint)
}

watch(
  () =>
    [
      props.history,
      props.windowCents,
      props.moodMehCents,
      props.hasVoice,
      cursorX.value,
      paused.value,
    ] as const,
  () => requestPaint(),
  { deep: true },
)

onMounted(() => {
  requestPaint()
  if (canvasRef.value && typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(() => requestPaint())
    ro.observe(canvasRef.value)
  }
})
onUnmounted(() => {
  cancelScheduledTunerPaint(paintKey)
  ro?.disconnect()
})
</script>

<template>
  <section class="session" aria-label="Phrase pitch">
    <div class="head">
      <p class="label" aria-live="polite">{{ status }}</p>
      <button
        type="button"
        class="btn"
        :class="{ on: paused }"
        :disabled="!paused && history.length < 2"
        :aria-pressed="paused"
        :title="
          paused
            ? 'Resume live phrase tracking'
            : 'Pause the phrase graph — click or drag to check tuning'
        "
        @click="togglePause"
      >
        {{ paused ? 'Paused' : 'Pause' }}
      </button>
      <button type="button" class="btn" @click="emit('reset'); resume()">Reset</button>
    </div>
    <div class="hold" aria-hidden="true" title="Continuous in-tune hold">
      <div class="hold-fill" :style="{ width: `${Math.round(holdProgress * 100)}%` }" />
    </div>
    <div class="chart-row">
      <canvas
        ref="canvasRef"
        class="ribbon"
        :class="{ paused }"
        role="img"
        :aria-label="
          paused
            ? 'Paused phrase history — click or drag to move the cursor'
            : 'Recent cents history'
        "
        @pointerdown="onPointerDown"
        @pointermove="onPointerMove"
        @pointerup="onPointerUp"
        @pointercancel="onPointerUp"
      />
      <div
        class="mood"
        :class="mood"
        :title="moodLabel"
        :aria-label="moodLabel"
        role="img"
      >
        <font-awesome-icon
          :icon="moodIcon"
          class="mood-face"
          aria-hidden="true"
        />
      </div>
    </div>
  </section>
</template>

<style scoped>
.session {
  display: grid;
  gap: 0.35rem;
}
.head {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}
.label {
  margin: 0;
  flex: 1 1 auto;
  font-size: 0.85rem;
  font-weight: 650;
  color: var(--text);
  min-height: 1.25em;
  line-height: 1.25;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.btn {
  min-height: 36px;
  padding: 0.25rem 0.65rem;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text);
  font: inherit;
  cursor: pointer;
}
.btn.on {
  border-color: var(--accent);
  color: var(--accent);
}
.btn:disabled {
  opacity: 0.45;
  cursor: default;
}
.hold {
  height: 0.28rem;
  border-radius: 999px;
  background: color-mix(in srgb, var(--text) 12%, transparent);
  overflow: hidden;
}
.hold-fill {
  height: 100%;
  background: color-mix(in srgb, var(--accent) 70%, var(--text));
  transition: width 0.12s linear;
}
@media (prefers-reduced-motion: reduce) {
  .hold-fill {
    transition: none;
  }
}
.chart-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 0.55rem;
  align-items: stretch;
}
.ribbon {
  display: block;
  width: 100%;
  height: 10.5rem;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--surface);
  touch-action: none;
}
.ribbon.paused {
  cursor: ew-resize;
  outline: 1px solid color-mix(in srgb, var(--accent) 35%, var(--border));
}
.mood {
  display: grid;
  place-content: center;
  min-width: 3.25rem;
  align-self: center;
  color: var(--muted);
}
.mood-face {
  font-size: clamp(2.4rem, 8vmin, 4rem);
  line-height: 1;
}
.mood.wait {
  color: var(--muted);
  opacity: 0.55;
}
.mood.smile {
  color: var(--accent);
}
.mood.meh {
  color: #c9a227;
}
.mood.frown {
  color: var(--danger);
}
</style>
