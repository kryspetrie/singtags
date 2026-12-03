/**
 * Oscilloscope — Physics Toolbox–style mic waveform with level/edge trigger.
 * Note readout uses the same live mono F0 path as Tune (concert A from pitch pipe).
 */
<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { formatDisplayCents } from '../../domain/tuner/displayCents'
import { formatFundamentalHz } from '../../domain/tuner/noteDisplayParts'
import { noteFromHz } from '../../domain/tuner/noteFromHz'
import {
  buildOscilloscopeSweep,
  clampOscTriggerLevel,
  OSC_AMPLITUDE_PRESETS,
  OSC_TIME_WINDOW_PRESETS_MS,
  OSC_TRIGGER_EDGES,
  OSC_TRIGGER_MODES,
  pushOscilloscopeRing,
  type OscTriggerEdge,
  type OscTriggerMode,
} from '../../domain/tuner/oscilloscopeWaveform'
import { tunerAnalyzeHeading, TUNER_SURFACE_LABELS } from '../../domain/tuner/surfaceLabels'
import type { DigitalTunerPrefs } from '../../lib/preferences/digitalTuner'
import {
  cancelScheduledTunerPaint,
  readTunerCanvasTheme,
  scheduleTunerPaint,
  sizeTunerCanvas,
  type TunerCanvasTheme,
} from '../../lib/tuner/canvasPaint'

const props = withDefaults(
  defineProps<{
    /** Newest capture hop — parent pushes via waveform listener. */
    hop: Float32Array | null
    sampleRate: number
    paused: boolean
    prefs: DigitalTunerPrefs
    /** Concert A — follows Pitch Pipe when prefs say so. */
    a4Hz?: number
    /** Live mono F0 (same as Tune). */
    hz: number | null
    clarity: number
    windowCents?: number
    glance?: boolean
  }>(),
  { glance: false, a4Hz: 440, windowCents: 15, clarity: 0 },
)

const emit = defineEmits<{
  patch: [Partial<DigitalTunerPrefs>]
}>()

const canvasRef = ref<HTMLCanvasElement | null>(null)
const paintKey = {}
let ro: ResizeObserver | null = null
let cachedCtx: CanvasRenderingContext2D | null = null
let cachedTheme: TunerCanvasTheme | null = null

/** ~0.5 s of PCM at 48 kHz — enough for trigger + ZC estimate. */
const RING_CAP = 24_000
const ring = new Float32Array(RING_CAP)
const filled = { n: 0 }
let sampleRate = 48_000
let sweepSamples = new Float32Array(0)
let zcHz: number | null = null
let peakAbs = 0
let lastTriggered = false

/** Plot geometry from the last paint — used for threshold drag hit-testing. */
let plot = { padL: 0, padT: 0, plotW: 0, plotH: 0, midY: 0, amp: 0.5, cssW: 0, cssH: 0 }
let draggingLevel = false

const pitchNote = computed(() => {
  const hz = props.hz
  if (hz == null || !(hz > 0)) return null
  return noteFromHz(hz, props.a4Hz)
})

const freqLabel = computed(() => {
  const n = pitchNote.value
  if (n) return `${n.name}  ${formatDisplayCents(n.cents, { clarity: props.clarity })}`
  if (zcHz != null) return `${zcHz.toFixed(1)} Hz (zero-cross)`
  return '—'
})

const hzLabel = computed(() => {
  if (props.hz != null && props.hz > 0) return formatFundamentalHz(props.hz)
  if (zcHz != null) return `${zcHz.toFixed(1)} Hz`
  return '—'
})

const triggerHint = computed(() => {
  const mode = props.prefs.oscTriggerMode
  if (mode === 'off') return 'Free-run (no trigger)'
  const edge = props.prefs.oscTriggerEdge === 'falling' ? 'falling' : 'rising'
  const lvl = props.prefs.oscTriggerLevel
  const lvlTxt = `${lvl >= 0 ? '+' : ''}${lvl.toFixed(2)}`
  if (mode === 'normal') {
    return `Normal · ${edge} @ ${lvlTxt}${lastTriggered ? '' : ' · waiting'}`
  }
  return `Auto · ${edge} @ ${lvlTxt}${lastTriggered ? '' : ' · free-run'}`
})

function requestPaint(): void {
  scheduleTunerPaint(paintKey, paint)
}

function ingestHop(hop: Float32Array, sr: number): void {
  if (props.paused) return
  sampleRate = sr > 0 ? sr : sampleRate
  pushOscilloscopeRing(ring, filled, hop)
  rebuildSweep()
  requestPaint()
}

function rebuildSweep(): void {
  if (filled.n < 16) {
    sweepSamples = new Float32Array(0)
    zcHz = null
    peakAbs = 0
    lastTriggered = false
    return
  }
  const view = ring.subarray(0, filled.n)
  const sweep = buildOscilloscopeSweep(view, sampleRate, {
    timeWindowMs: props.prefs.oscTimeWindowMs,
    mode: props.prefs.oscTriggerMode,
    edge: props.prefs.oscTriggerEdge,
    level: props.prefs.oscTriggerLevel,
  })
  // Normal miss → hold previous waveform; still refresh ZC / peak.
  if (props.prefs.oscTriggerMode === 'normal' && !sweep.triggered && sweepSamples.length >= 2) {
    zcHz = sweep.zcHz
    peakAbs = sweep.peakAbs
    lastTriggered = false
    return
  }
  sweepSamples = new Float32Array(sweep.samples)
  zcHz = sweep.zcHz
  peakAbs = sweep.peakAbs
  lastTriggered = sweep.triggered
}

function levelToY(level: number): number {
  const { midY, plotH, amp } = plot
  if (!(amp > 0) || !(plotH > 0)) return midY
  return midY - (level / amp) * (plotH / 2)
}

function yToLevel(y: number): number {
  const { midY, plotH, amp } = plot
  if (!(amp > 0) || !(plotH > 0)) return 0
  const raw = ((midY - y) / (plotH / 2)) * amp
  return clampOscTriggerLevel(raw)
}

function paint(): void {
  const canvas = canvasRef.value
  if (!canvas) return
  if (!cachedCtx) cachedCtx = canvas.getContext('2d', { alpha: false })
  const ctx = cachedCtx
  if (!ctx) return
  const { cssW, cssH } = sizeTunerCanvas(canvas, ctx, {
    maxDpr: props.glance ? 1.5 : 2,
    maxPixels: props.glance ? 900_000 : 1_400_000,
  })
  if (!cachedTheme) cachedTheme = readTunerCanvasTheme(canvas)
  const { border, accent, muted, text, surface } = cachedTheme

  ctx.fillStyle = surface
  ctx.fillRect(0, 0, cssW, cssH)

  const padL = props.glance ? 12 : 44
  const padR = 12
  const padT = props.glance ? 10 : 28
  const padB = props.glance ? 18 : 28
  const plotW = Math.max(8, cssW - padL - padR)
  const plotH = Math.max(8, cssH - padT - padB)
  const midY = padT + plotH / 2
  const amp = Math.max(0.1, Math.min(1, props.prefs.oscAmplitudeRange))
  const fontPx = Math.max(10, Math.min(14, Math.round(cssH * 0.045)))
  plot = { padL, padT, plotW, plotH, midY, amp, cssW, cssH }

  // Grid / zero line
  ctx.strokeStyle = border
  ctx.globalAlpha = 0.35
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(padL, midY)
  ctx.lineTo(padL + plotW, midY)
  ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(padL, padT)
  ctx.lineTo(padL, padT + plotH)
  ctx.stroke()
  ctx.globalAlpha = 1

  // Amplitude rails at ±amp
  ctx.strokeStyle = muted
  ctx.globalAlpha = 0.25
  ctx.setLineDash([4, 4])
  for (const s of [-1, 1]) {
    const y = midY - s * (plotH / 2)
    ctx.beginPath()
    ctx.moveTo(padL, y)
    ctx.lineTo(padL + plotW, y)
    ctx.stroke()
  }
  ctx.setLineDash([])
  ctx.globalAlpha = 1

  // Threshold cursor (when triggering)
  const showCursor = props.prefs.oscTriggerMode !== 'off'
  if (showCursor) {
    const lvl = clampOscTriggerLevel(props.prefs.oscTriggerLevel)
    const y = levelToY(lvl)
    const inView = y >= padT - 1 && y <= padT + plotH + 1
    if (inView) {
      ctx.strokeStyle = accent
      ctx.globalAlpha = lastTriggered || props.prefs.oscTriggerMode === 'auto' ? 0.85 : 0.45
      ctx.lineWidth = 1.25
      ctx.setLineDash([6, 4])
      ctx.beginPath()
      ctx.moveTo(padL, y)
      ctx.lineTo(padL + plotW, y)
      ctx.stroke()
      ctx.setLineDash([])
      ctx.globalAlpha = 1
      // Handle nub on the right
      ctx.fillStyle = accent
      ctx.beginPath()
      ctx.moveTo(padL + plotW - 1, y)
      ctx.lineTo(padL + plotW + 7, y - 6)
      ctx.lineTo(padL + plotW + 7, y + 6)
      ctx.closePath()
      ctx.fill()
      if (!props.glance || cssH >= 160) {
        ctx.fillStyle = muted
        ctx.font = `600 ${Math.max(9, fontPx - 1)}px system-ui, sans-serif`
        ctx.textAlign = 'left'
        ctx.textBaseline = 'bottom'
        const tag = `Trig ${lvl >= 0 ? '+' : ''}${lvl.toFixed(2)}`
        ctx.fillText(tag, padL + 4, y - 3)
      }
    }
  }

  const n = sweepSamples.length
  if (n >= 2) {
    const scaleY = (plotH / 2) / amp
    ctx.beginPath()
    for (let i = 0; i < n; i++) {
      const x = padL + (i / Math.max(1, n - 1)) * plotW
      const y = midY - sweepSamples[i]! * scaleY
      if (i === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    ctx.strokeStyle = accent
    ctx.lineWidth = cssH < 160 ? 1.4 : 1.85
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    ctx.stroke()
  } else {
    ctx.fillStyle = muted
    ctx.font = `600 ${fontPx}px system-ui, sans-serif`
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    const wait =
      props.prefs.oscTriggerMode === 'normal' ? 'Waiting for trigger…' : 'Listening…'
    ctx.fillText(wait, padL + 8, midY)
  }

  // Axis labels
  if (!props.glance || cssH >= 160) {
    ctx.fillStyle = muted
    ctx.font = `600 ${Math.max(9, fontPx - 1)}px system-ui, sans-serif`
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'
    ctx.fillText(`${props.prefs.oscTimeWindowMs} ms`, padL, cssH - 6)
    ctx.textAlign = 'right'
    ctx.fillText(`±${Math.round(amp * 100)}%`, cssW - padR, cssH - 6)
    if (padL > 30) {
      ctx.textAlign = 'right'
      ctx.textBaseline = 'middle'
      ctx.fillText('+1', padL - 4, padT)
      ctx.fillText('0', padL - 4, midY)
      ctx.fillText('−1', padL - 4, padT + plotH)
    }
  }

  // Readout chip
  if (!props.glance || cssH >= 140) {
    const line1 = freqLabel.value
    const line2 = hzLabel.value
    ctx.font = `700 ${fontPx}px system-ui, sans-serif`
    const w1 = ctx.measureText(line1).width
    ctx.font = `600 ${Math.max(9, fontPx - 1)}px system-ui, sans-serif`
    const w2 = ctx.measureText(line2).width
    const boxW = Math.max(w1, w2) + 14
    const boxH = fontPx * 2 + 12
    const boxX = padL + 6
    const boxY = padT + 4
    ctx.fillStyle = surface
    ctx.globalAlpha = 0.92
    ctx.fillRect(boxX, boxY, boxW, boxH)
    ctx.globalAlpha = 1
    ctx.strokeStyle = accent
    ctx.lineWidth = 1.2
    ctx.strokeRect(boxX, boxY, boxW, boxH)
    ctx.fillStyle = text
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    ctx.font = `700 ${fontPx}px system-ui, sans-serif`
    ctx.fillText(line1, boxX + 7, boxY + 4)
    ctx.fillStyle = accent
    ctx.font = `600 ${Math.max(9, fontPx - 1)}px system-ui, sans-serif`
    ctx.fillText(line2, boxX + 7, boxY + 4 + fontPx + 2)
  }

  void peakAbs
}

function canvasLocalY(ev: PointerEvent): number {
  const canvas = canvasRef.value
  if (!canvas) return 0
  const rect = canvas.getBoundingClientRect()
  if (!(rect.height > 0)) return 0
  return ((ev.clientY - rect.top) / rect.height) * plot.cssH
}

function onPointerDown(ev: PointerEvent): void {
  if (props.glance || props.prefs.oscTriggerMode === 'off' || props.paused) return
  const canvas = canvasRef.value
  if (!canvas) return
  const y = canvasLocalY(ev)
  const lvlY = levelToY(props.prefs.oscTriggerLevel)
  // Grab near the cursor, or anywhere in the plot to place it.
  const near = Math.abs(y - lvlY) <= 14
  const inPlot =
    y >= plot.padT && y <= plot.padT + plot.plotH
  if (!near && !inPlot) return
  draggingLevel = true
  canvas.setPointerCapture(ev.pointerId)
  emit('patch', { oscTriggerLevel: yToLevel(y) })
  ev.preventDefault()
}

function onPointerMove(ev: PointerEvent): void {
  if (!draggingLevel) return
  emit('patch', { oscTriggerLevel: yToLevel(canvasLocalY(ev)) })
  ev.preventDefault()
}

function onPointerUp(ev: PointerEvent): void {
  if (!draggingLevel) return
  draggingLevel = false
  try {
    canvasRef.value?.releasePointerCapture(ev.pointerId)
  } catch {
    /* already released */
  }
}

function setMode(raw: string): void {
  const mode = (OSC_TRIGGER_MODES as readonly string[]).includes(raw)
    ? (raw as OscTriggerMode)
    : 'auto'
  emit('patch', { oscTriggerMode: mode })
}

function setEdge(raw: string): void {
  const edge = (OSC_TRIGGER_EDGES as readonly string[]).includes(raw)
    ? (raw as OscTriggerEdge)
    : 'rising'
  emit('patch', { oscTriggerEdge: edge })
}

function setLevelFromInput(raw: string): void {
  emit('patch', { oscTriggerLevel: clampOscTriggerLevel(Number(raw)) })
}

watch(
  () => props.hop,
  (hop) => {
    if (!hop || props.paused) return
    ingestHop(hop, props.sampleRate)
  },
)

watch(
  () =>
    [
      props.prefs.oscTimeWindowMs,
      props.prefs.oscAmplitudeRange,
      props.prefs.oscTriggerMode,
      props.prefs.oscTriggerEdge,
      props.prefs.oscTriggerLevel,
      props.paused,
      props.hz,
      props.a4Hz,
      props.clarity,
    ] as const,
  () => {
    rebuildSweep()
    requestPaint()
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
</script>

<template>
  <section class="osc" :class="{ glance }" :aria-label="TUNER_SURFACE_LABELS.oscilloscope">
    <div v-if="!glance" class="head">
      <h2 class="title">{{ tunerAnalyzeHeading('oscilloscope') }}</h2>
      <p v-if="paused" class="freeze-hint">Frozen</p>
    </div>

    <div v-if="!glance" class="analyze-options" :class="{ open: prefs.oscOptionsOpen }">
      <button
        type="button"
        class="analyze-options-toggle"
        :aria-expanded="prefs.oscOptionsOpen"
        aria-controls="osc-options-panel"
        @click="$emit('patch', { oscOptionsOpen: !prefs.oscOptionsOpen })"
      >
        <span>Oscilloscope options</span>
        <span class="analyze-options-chevron" aria-hidden="true">{{
          prefs.oscOptionsOpen ? '▾' : '▸'
        }}</span>
      </button>
      <div
        v-show="prefs.oscOptionsOpen"
        id="osc-options-panel"
        class="controls"
        role="group"
        :aria-label="`${TUNER_SURFACE_LABELS.oscilloscope} options`"
      >
        <label class="ctrl">
          <span>Time window</span>
          <select
            :value="prefs.oscTimeWindowMs"
            @change="
              $emit('patch', {
                oscTimeWindowMs: Number(($event.target as HTMLSelectElement).value),
              })
            "
          >
            <option v-for="ms in OSC_TIME_WINDOW_PRESETS_MS" :key="ms" :value="ms">
              {{ ms }} ms
            </option>
          </select>
        </label>
        <label class="ctrl">
          <span>Amplitude</span>
          <select
            :value="prefs.oscAmplitudeRange"
            @change="
              $emit('patch', {
                oscAmplitudeRange: Number(($event.target as HTMLSelectElement).value),
              })
            "
          >
            <option v-for="a in OSC_AMPLITUDE_PRESETS" :key="a" :value="a">
              ±{{ Math.round(a * 100) }}%
            </option>
          </select>
        </label>
        <label class="ctrl">
          <span>Trigger</span>
          <select
            :value="prefs.oscTriggerMode"
            @change="setMode(($event.target as HTMLSelectElement).value)"
          >
            <option value="off">Off</option>
            <option value="auto">Auto</option>
            <option value="normal">Normal</option>
          </select>
        </label>
        <label class="ctrl" :class="{ dim: prefs.oscTriggerMode === 'off' }">
          <span>Edge</span>
          <select
            :value="prefs.oscTriggerEdge"
            :disabled="prefs.oscTriggerMode === 'off'"
            @change="setEdge(($event.target as HTMLSelectElement).value)"
          >
            <option value="rising">Rising</option>
            <option value="falling">Falling</option>
          </select>
        </label>
        <label class="ctrl level" :class="{ dim: prefs.oscTriggerMode === 'off' }">
          <span
            >Level {{ prefs.oscTriggerLevel >= 0 ? '+' : ''
            }}{{ prefs.oscTriggerLevel.toFixed(2) }}</span
          >
          <input
            type="range"
            min="-1"
            max="1"
            step="0.01"
            :value="prefs.oscTriggerLevel"
            :disabled="prefs.oscTriggerMode === 'off'"
            :aria-valuetext="`Trigger level ${prefs.oscTriggerLevel}`"
            @input="setLevelFromInput(($event.target as HTMLInputElement).value)"
          />
        </label>
      </div>
    </div>

    <canvas
      ref="canvasRef"
      class="graph"
      :class="{ frozen: paused, drag: prefs.oscTriggerMode !== 'off' && !glance }"
      role="img"
      :aria-label="
        paused
          ? 'Frozen microphone oscilloscope'
          : 'Microphone oscilloscope — drag the threshold cursor to set trigger level'
      "
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointercancel="onPointerUp"
    />

    <p v-if="!glance" class="hint">
      A={{ Math.round(a4Hz) }} Hz · {{ triggerHint }} · Drag the dashed cursor to set the
      threshold · Note from tuner pitch · Frequency also from zero-crossings
    </p>
  </section>
</template>

<style src="./analyze-options.css"></style>
<style scoped>
.osc {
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
.freeze-hint {
  margin: 0;
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--muted);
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
  min-height: 3.6rem;
}
.ctrl {
  display: grid;
  gap: 0.2rem;
  font-size: 0.75rem;
  color: var(--muted);
  font-weight: 600;
}
.ctrl.dim {
  opacity: 0.55;
}
.ctrl select,
.ctrl input[type='range'] {
  min-height: 36px;
  padding: 0.25rem 0.4rem;
  border-radius: 6px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text);
  font: inherit;
}
.ctrl.level {
  min-width: 9rem;
  flex: 1 1 9rem;
}
.ctrl.level input[type='range'] {
  width: 100%;
  padding: 0.45rem 0;
  accent-color: var(--accent);
}
.graph {
  display: block;
  box-sizing: border-box;
  width: 100%;
  height: clamp(16rem, 48svh, 28rem);
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--surface);
  touch-action: none;
}
.graph.drag {
  cursor: ns-resize;
}
.graph.frozen {
  outline: 1px solid color-mix(in srgb, var(--accent) 35%, var(--border));
}
.hint {
  margin: 0;
  font-size: 0.78rem;
  color: var(--muted);
}
.osc.glance {
  height: 100%;
  grid-template-rows: minmax(0, 1fr);
}
.osc.glance .graph {
  height: 100%;
  min-height: 12rem;
}
@supports not (height: 1svh) {
  .graph {
    height: clamp(16rem, 48vh, 28rem);
  }
}
</style>
