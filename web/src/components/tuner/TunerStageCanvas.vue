<script setup lang="ts">
/**
 * Tune Detail stage — one canvas: needle / strobe / locking scope + note/¢/legend/level.
 */
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { advanceScopePhase, scopeWavePoints } from '../../audio/tuner/lockingScope'
import { advanceStrobePhase } from '../../audio/tuner/strobe'
import { formatDisplayCents } from '../../domain/tuner/displayCents'
import {
  noteDisplayPartsFromMidi,
  preferFlatsForKeyPc,
} from '../../domain/tuner/noteDisplayParts'
import { normalizeMoodMehCents } from '../../domain/tuner/tuneMood'
import {
  cancelScheduledTunerPaint,
  readTunerCanvasTheme,
  scheduleTunerPaint,
  sizeTunerCanvas,
} from '../../lib/tuner/canvasPaint'

const props = withDefaults(
  defineProps<{
    cents: number | null
    inTune: boolean
    clarity: number
    displayMidi: number | null
    hz: number | null
    keyPc: number
    legend: string
    /** Room-scale status: WAIT / IN TUNE / SHARP / FLAT */
    statusWord?: string
    level: number
    /** needle (= horizontal meter) | strobe | scope (phase-locked sine) */
    mode: 'needle' | 'strobe' | 'scope'
    /** horizontal bands (default) or radial spokes */
    strobeStyle?: 'horizontal' | 'radial'
    /** 0…1 continuous in-window hold (Detail only). */
    holdProgress?: number
    active: boolean
    windowCents?: number
    /** |¢| ceiling for yellow meter band (defaults to 2× window). */
    moodMehCents?: number
    scaleCents?: number
    /** 10-foot — taller stage, same paint. */
    glance?: boolean
  }>(),
  {
    windowCents: 10,
    scaleCents: 50,
    strobeStyle: 'horizontal',
    holdProgress: 0,
    statusWord: '',
    glance: false,
  },
)

const moodMeh = computed(() =>
  normalizeMoodMehCents(props.moodMehCents, props.windowCents),
)

/** Snap the cursor when the target leaps (note change); else ease toward it. */
const CURSOR_JUMP_CENTS = 50
/** Visual follow time-constant — small moves glide instead of stepping. */
const CURSOR_SMOOTH_TAU_SEC = 0.12

const canvasRef = ref<HTMLCanvasElement | null>(null)
const paintKey = {}
let raf = 0
let phase = 0
let lastTs = 0
let ro: ResizeObserver | null = null
/** Per-frame smoothed cents for the meter cursor (and related chrome). */
let displayCents: number | null = null
const trail: number[] = []
const TRAIL_MAX = 48

function animates(): boolean {
  if (!props.active) return false
  if (props.mode === 'strobe' || props.mode === 'scope') return true
  // Keep easing the needle until it catches the target.
  if (props.mode === 'needle' && props.cents != null) {
    if (displayCents == null) return true
    return Math.abs(props.cents - displayCents) > 0.04
  }
  return false
}

function advanceDisplayCents(dtSec: number): number | null {
  const target = props.cents
  if (target == null || !Number.isFinite(target)) {
    displayCents = null
    return null
  }
  if (displayCents == null || !Number.isFinite(displayCents)) {
    displayCents = target
    return displayCents
  }
  const jump = Math.abs(target - displayCents)
  if (jump >= CURSOR_JUMP_CENTS) {
    displayCents = target
    return displayCents
  }
  const alpha = 1 - Math.exp(-Math.max(0, dtSec) / CURSOR_SMOOTH_TAU_SEC)
  displayCents = displayCents + alpha * (target - displayCents)
  return displayCents
}

function requestPaint(ts?: number): void {
  scheduleTunerPaint(paintKey, () => paint(ts ?? performance.now()))
}

function pushTrail(c: number | null): void {
  if (c == null || !Number.isFinite(c)) return
  trail.push(c)
  while (trail.length > TRAIL_MAX) trail.shift()
}

function paint(ts: number): void {
  const canvas = canvasRef.value
  if (!canvas) return
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const { cssW: w, cssH: h } = sizeTunerCanvas(canvas, ctx, {
    maxDpr: 2,
    maxPixels: 1_200_000,
  })
  const theme = readTunerCanvasTheme(canvas)
  const dt = lastTs ? (ts - lastTs) / 1000 : 0
  lastTs = ts

  const centsNow = advanceDisplayCents(dt)
  if (props.active && centsNow != null) pushTrail(centsNow)

  ctx.fillStyle = theme.surface
  ctx.fillRect(0, 0, w, h)

  const levelH = Math.max(10, Math.min(16, h * 0.045))
  const pad = 12
  // Fixed slots from canvas height only — content may be blank, but Y never jumps.
  const noteSize = Math.round(Math.min(64, Math.max(26, h * 0.13)))
  const hzSize = Math.round(noteSize * 0.3)
  const centsSize = Math.round(Math.min(32, noteSize * 0.48))
  // IN TUNE / SHARP / FLAT — ~3× the old ~22px cap (slot always reserved).
  const statusSize = Math.round(Math.min(64, Math.max(40, noteSize * 0.95)))
  const legendSize = Math.round(Math.min(14, h * 0.035))
  const gap = Math.max(4, Math.round(noteSize * 0.08))

  let cursor = pad
  const yNote = cursor + noteSize
  cursor = yNote + gap

  const yHz = cursor + hzSize
  cursor = yHz + Math.round(hzSize * 0.25) + gap

  const yCents = cursor + centsSize
  cursor = yCents + Math.round(centsSize * 0.3) + gap

  const yStatus = cursor + statusSize
  cursor = yStatus + Math.round(statusSize * 0.18) + gap

  const yLegend = cursor + legendSize
  // Meter band starts at a fixed fraction of canvas height (independent of copy).
  const textBottom = yLegend + 10
  const visualTop = Math.max(textBottom, Math.round(h * 0.48))
  const visualBottom = h - levelH - 10
  const visualH = Math.max(40, visualBottom - visualTop)

  // Cents trail behind strobe only (meter / scope paint their own guides)
  if (props.mode === 'strobe' && trail.length > 1) {
    const midY = visualTop + visualH * 0.55
    const amp = visualH * 0.35
    const scale = Math.max(10, props.scaleCents)
    ctx.strokeStyle = `color-mix(in srgb, ${theme.accent} 45%, ${theme.border})`
    ctx.lineWidth = 1.5
    ctx.beginPath()
    for (let i = 0; i < trail.length; i++) {
      const x = pad + (i / (TRAIL_MAX - 1)) * (w - pad * 2)
      const c = Math.max(-scale, Math.min(scale, trail[i]!))
      const y = midY - (c / scale) * amp
      if (i === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    ctx.stroke()
  }

  if (props.mode === 'strobe' && props.active) {
    if (centsNow != null) {
      const sample = advanceStrobePhase(phase, centsNow, dt)
      phase = sample.phase01
    }
    if (props.strobeStyle === 'radial') {
      paintRadialStrobe(ctx, w, visualTop, visualH, phase, theme)
    } else {
      paintStrobe(ctx, w, visualTop, visualH, phase, theme)
    }
  } else if (props.mode === 'scope') {
    if (props.active && centsNow != null) {
      const sample = advanceScopePhase(phase, centsNow, dt)
      phase = sample.phase01
    }
    paintScope(ctx, w, visualTop, visualH, phase, theme)
  } else {
    paintMeter(ctx, w, visualTop, visualH, theme, centsNow)
  }

  const parts =
    props.displayMidi == null
      ? null
      : noteDisplayPartsFromMidi(props.displayMidi, preferFlatsForKeyPc(props.keyPc))
  const noteLabel = parts
    ? `${parts.letter}${parts.accidentalGlyph}${parts.octave}`
    : '—'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = theme.text
  ctx.font = `700 ${noteSize}px ui-sans-serif, system-ui, sans-serif`
  ctx.fillText(noteLabel, w / 2, yNote)

  ctx.font = `600 ${hzSize}px ui-sans-serif, system-ui, sans-serif`
  ctx.fillStyle = theme.muted
  ctx.fillText(
    props.hz != null && Number.isFinite(props.hz) ? `${props.hz.toFixed(1)} Hz` : '— Hz',
    w / 2,
    yHz,
  )

  const centsText =
    centsNow == null
      ? '—'
      : formatDisplayCents(centsNow, { clarity: props.clarity })
  ctx.font = `700 ${centsSize}px ui-sans-serif, system-ui, sans-serif`
  ctx.fillStyle = props.inTune ? theme.accent : theme.text
  ctx.fillText(centsText, w / 2, yCents)

  // Always paint the status slot (transparent when idle) so metrics stay put.
  ctx.font = `800 ${statusSize}px ui-sans-serif, system-ui, sans-serif`
  ctx.fillStyle = props.statusWord
    ? props.inTune
      ? theme.accent
      : theme.text
    : 'transparent'
  ctx.fillText(props.statusWord || 'IN TUNE', w / 2, yStatus)

  ctx.font = `600 ${legendSize}px ui-sans-serif, system-ui, sans-serif`
  ctx.fillStyle = theme.muted
  ctx.fillText(props.legend, w / 2, yLegend)

  // Level strip
  ctx.fillStyle = `color-mix(in srgb, ${theme.border} 70%, ${theme.surface})`
  ctx.fillRect(pad, h - levelH - 4, w - pad * 2, levelH)
  const lw = Math.max(0, Math.min(1, props.level)) * (w - pad * 2)
  ctx.fillStyle = theme.accent
  ctx.fillRect(pad, h - levelH - 4, lw, levelH)
}

function paintStrobe(
  ctx: CanvasRenderingContext2D,
  w: number,
  top: number,
  height: number,
  phase01: number,
  theme: ReturnType<typeof readTunerCanvasTheme>,
): void {
  const stripeH = Math.max(6, height / 8)
  const band = w
  const shift = phase01 * band
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, top, w, height)
  ctx.clip()
  ctx.globalAlpha = 0.5
  ctx.fillStyle = props.inTune ? theme.accent : theme.text
  for (let y = top; y < top + height + stripeH; y += stripeH * 2) {
    ctx.fillRect(-shift, y, band, stripeH)
    ctx.fillRect(band - shift, y, band, stripeH)
  }
  ctx.globalAlpha = 1
  ctx.strokeStyle = theme.border
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(w / 2, top)
  ctx.lineTo(w / 2, top + height)
  ctx.stroke()
  ctx.restore()
}

/** Same strobe phase model; spokes rotate around center. */
function paintRadialStrobe(
  ctx: CanvasRenderingContext2D,
  w: number,
  top: number,
  height: number,
  phase01: number,
  theme: ReturnType<typeof readTunerCanvasTheme>,
): void {
  const cx = w / 2
  const cy = top + height / 2
  const r = Math.min(w * 0.48, height * 0.48)
  const spokes = 16
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, top, w, height)
  ctx.clip()
  ctx.translate(cx, cy)
  ctx.rotate(phase01 * Math.PI * 2)
  ctx.fillStyle = props.inTune ? theme.accent : theme.text
  ctx.globalAlpha = 0.42
  for (let i = 0; i < spokes; i++) {
    if (i % 2 !== 0) continue
    const a0 = (i / spokes) * Math.PI * 2
    const a1 = ((i + 1) / spokes) * Math.PI * 2
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.arc(0, 0, r, a0, a1)
    ctx.closePath()
    ctx.fill()
  }
  ctx.globalAlpha = 1
  ctx.strokeStyle = theme.border
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.arc(0, 0, 4, 0, Math.PI * 2)
  ctx.stroke()
  ctx.restore()
}

/**
 * Horizontal cents meter: flat ← | red | yellow | green deadband | yellow | red | → sharp.
 * Deadband half-width = windowCents; yellow extends to 2× window (same as session zones).
 */
function paintMeter(
  ctx: CanvasRenderingContext2D,
  w: number,
  top: number,
  height: number,
  theme: ReturnType<typeof readTunerCanvasTheme>,
  cents: number | null,
): void {
  const padX = Math.max(14, Math.round(w * 0.04))
  const trackW = Math.max(40, w - padX * 2)
  const left = padX
  const midX = left + trackW / 2
  const trackH = Math.max(28, Math.min(56, height * 0.42))
  const cy = top + height * 0.52
  const trackTop = cy - trackH / 2
  const scale = Math.max(10, props.scaleCents)
  const win = Math.max(1, Math.min(scale, props.windowCents))
  const near = Math.min(scale, Math.max(win, moodMeh.value))
  const yellow = '#c9a227'
  const red = theme.danger || '#b33'
  const green = theme.accent

  const xAt = (cents: number): number => midX + (cents / scale) * (trackW / 2)

  // Track outline / fill base
  ctx.fillStyle = `color-mix(in srgb, ${theme.muted} 18%, ${theme.surface})`
  roundRect(ctx, left, trackTop, trackW, trackH, 8)
  ctx.fill()

  // Red outer bands (±near … ±scale)
  ctx.fillStyle = `color-mix(in srgb, ${red} 38%, ${theme.surface})`
  if (near < scale) {
    roundRectLeft(ctx, left, trackTop, xAt(-near) - left, trackH, 8)
    ctx.fill()
    roundRectRight(ctx, xAt(near), trackTop, left + trackW - xAt(near), trackH, 8)
    ctx.fill()
  }

  // Yellow bands (±win … ±near)
  if (near > win) {
    ctx.fillStyle = `color-mix(in srgb, ${yellow} 42%, ${theme.surface})`
    ctx.fillRect(xAt(-near), trackTop, xAt(-win) - xAt(-near), trackH)
    ctx.fillRect(xAt(win), trackTop, xAt(near) - xAt(win), trackH)
  }

  // Green deadband (±win)
  ctx.fillStyle = `color-mix(in srgb, ${green} ${props.inTune ? 48 : 32}%, ${theme.surface})`
  ctx.fillRect(xAt(-win), trackTop, xAt(win) - xAt(-win), trackH)

  // Center zero line
  ctx.strokeStyle = `color-mix(in srgb, ${theme.text} 55%, ${theme.border})`
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(midX, trackTop + 2)
  ctx.lineTo(midX, trackTop + trackH - 2)
  ctx.stroke()

  // Track border
  ctx.strokeStyle = theme.border
  ctx.lineWidth = 1.5
  roundRect(ctx, left, trackTop, trackW, trackH, 8)
  ctx.stroke()

  // Edge labels
  ctx.font = `600 ${Math.max(11, Math.min(14, Math.round(height * 0.08)))}px ui-sans-serif, system-ui, sans-serif`
  ctx.fillStyle = theme.muted
  ctx.textBaseline = 'top'
  ctx.textAlign = 'left'
  ctx.fillText('Flat', left, trackTop + trackH + 6)
  ctx.textAlign = 'right'
  ctx.fillText('Sharp', left + trackW, trackTop + trackH + 6)
  ctx.textAlign = 'center'
  ctx.fillText('0', midX, trackTop + trackH + 6)

  // Moving indicator bar (uses per-frame smoothed cents)
  if (cents != null && Number.isFinite(cents)) {
    const clamped = Math.max(-scale, Math.min(scale, cents))
    const x = xAt(clamped)
    const barW = Math.max(5, Math.min(10, trackH * 0.18))
    const barTop = trackTop - 6
    const barH = trackH + 12
    const abs = Math.abs(clamped)
    const color = abs <= win ? green : abs <= near ? yellow : red

    // Soft ghost trail (recent cents)
    if (trail.length > 2) {
      ctx.globalAlpha = 0.2
      for (let i = Math.max(0, trail.length - 12); i < trail.length - 1; i++) {
        const tc = Math.max(-scale, Math.min(scale, trail[i]!))
        const tx = xAt(tc)
        ctx.fillStyle = color
        ctx.fillRect(tx - barW * 0.35, trackTop + 4, barW * 0.7, trackH - 8)
      }
      ctx.globalAlpha = 1
    }

    ctx.fillStyle = color
    roundRect(ctx, x - barW / 2, barTop, barW, barH, 3)
    ctx.fill()
    ctx.strokeStyle = theme.surface
    ctx.lineWidth = 1.5
    roundRect(ctx, x - barW / 2, barTop, barW, barH, 3)
    ctx.stroke()

    // Cap marker
    ctx.beginPath()
    ctx.moveTo(x, barTop - 2)
    ctx.lineTo(x - 6, barTop - 10)
    ctx.lineTo(x + 6, barTop - 10)
    ctx.closePath()
    ctx.fillStyle = color
    ctx.fill()
  }

  // Hold progress under the track
  const hold = Math.max(0, Math.min(1, props.holdProgress ?? 0))
  if (hold > 0.02) {
    const hy = trackTop + trackH + 22
    const hw = trackW * 0.35
    const hx = midX - hw / 2
    ctx.fillStyle = `color-mix(in srgb, ${theme.muted} 22%, ${theme.surface})`
    roundRect(ctx, hx, hy, hw, 4, 2)
    ctx.fill()
    ctx.fillStyle = `color-mix(in srgb, ${green} 75%, ${theme.text})`
    roundRect(ctx, hx, hy, hw * hold, 4, 2)
    ctx.fill()
  }
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rr = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + rr, y)
  ctx.arcTo(x + w, y, x + w, y + h, rr)
  ctx.arcTo(x + w, y + h, x, y + h, rr)
  ctx.arcTo(x, y + h, x, y, rr)
  ctx.arcTo(x, y, x + w, y, rr)
  ctx.closePath()
}

function roundRectLeft(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rr = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + rr, y)
  ctx.lineTo(x + w, y)
  ctx.lineTo(x + w, y + h)
  ctx.lineTo(x + rr, y + h)
  ctx.arcTo(x, y + h, x, y, rr)
  ctx.arcTo(x, y, x + w, y, rr)
  ctx.closePath()
}

function roundRectRight(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rr = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x, y)
  ctx.lineTo(x + w - rr, y)
  ctx.arcTo(x + w, y, x + w, y + h, rr)
  ctx.arcTo(x + w, y + h, x, y + h, rr)
  ctx.lineTo(x, y + h)
  ctx.closePath()
}

function paintScope(
  ctx: CanvasRenderingContext2D,
  w: number,
  top: number,
  height: number,
  phase01: number,
  theme: ReturnType<typeof readTunerCanvasTheme>,
): void {
  const padX = 16
  const midY = top + height * 0.55
  const amp = height * 0.34
  const left = padX
  const right = w - padX

  // Corridor band (±window); grows gently while held in tune
  const win = Math.max(1, props.windowCents)
  const scale = Math.max(10, props.scaleCents)
  const hold = Math.max(0, Math.min(1, props.holdProgress ?? 0))
  const band = Math.min(amp, (win / scale) * amp) * (1 + hold * 0.35)
  const fillMix = props.inTune ? 22 + hold * 28 : 10
  ctx.fillStyle = props.inTune
    ? `color-mix(in srgb, ${theme.accent} ${fillMix}%, ${theme.surface})`
    : `color-mix(in srgb, ${theme.muted} 10%, ${theme.surface})`
  ctx.fillRect(left, midY - band, right - left, band * 2)

  // Zero line
  ctx.strokeStyle = theme.border
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(left, midY)
  ctx.lineTo(right, midY)
  ctx.stroke()

  // Locking sine — freezes when on pitch
  const pts = scopeWavePoints(phase01, Math.max(48, Math.round((right - left) / 3)))
  ctx.strokeStyle = props.inTune ? theme.accent : theme.text
  ctx.lineWidth = props.inTune ? 2.6 : 2
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.beginPath()
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]!
    const x = left + p.x01 * (right - left)
    const y = midY - p.y * amp
    if (i === 0) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
  }
  ctx.stroke()

  // Pitch-accuracy ribbon (recent cents) along the center — green when in window
  if (trail.length > 1) {
    ctx.strokeStyle = props.inTune
      ? theme.accent
      : `color-mix(in srgb, ${theme.danger} 70%, ${theme.text})`
    ctx.globalAlpha = 0.55
    ctx.lineWidth = 1.5
    ctx.beginPath()
    for (let i = 0; i < trail.length; i++) {
      const x = left + (i / (TRAIL_MAX - 1)) * (right - left)
      const c = Math.max(-scale, Math.min(scale, trail[i]!))
      const y = midY - (c / scale) * amp * 0.85
      if (i === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    ctx.stroke()
    ctx.globalAlpha = 1
  }
}

function stopLoop(): void {
  if (raf) cancelAnimationFrame(raf)
  raf = 0
}

function ensureLoop(): void {
  if (raf) return
  const tick = (ts: number) => {
    raf = 0
    paint(ts)
    if (animates()) {
      raf = requestAnimationFrame(tick)
    }
  }
  raf = requestAnimationFrame(tick)
}

watch(
  () => props.mode,
  () => {
    trail.length = 0
    phase = 0
    displayCents = null
  },
)

watch(
  () =>
    [
      props.cents,
      props.inTune,
      props.clarity,
      props.displayMidi,
      props.hz,
      props.legend,
      props.statusWord,
      props.level,
      props.mode,
      props.strobeStyle,
      props.holdProgress,
      props.active,
      props.windowCents,
      moodMeh.value,
    ] as const,
  () => {
    if (animates()) ensureLoop()
    else {
      stopLoop()
      requestPaint()
    }
  },
)

onMounted(() => {
  if (animates()) ensureLoop()
  else requestPaint()
  if (canvasRef.value && typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(() => {
      if (animates()) ensureLoop()
      else requestPaint()
    })
    ro.observe(canvasRef.value)
  }
})
onUnmounted(() => {
  stopLoop()
  cancelScheduledTunerPaint(paintKey)
  ro?.disconnect()
  ro = null
})
</script>

<template>
  <div class="stage-wrap" :class="{ glance }">
    <canvas
      ref="canvasRef"
      class="stage"
      role="img"
      aria-hidden="true"
    />
    <div class="sr" aria-live="polite">
      <span v-if="displayMidi != null">{{ legend }}; {{ cents == null ? 'no cents' : formatDisplayCents(cents, { clarity }) }}</span>
      <span v-else>No pitch</span>
    </div>
  </div>
</template>

<style scoped>
.stage-wrap {
  position: relative;
  width: 100%;
  min-height: 14rem;
}
.stage-wrap.glance {
  min-height: 0;
  height: 100%;
}
.stage {
  width: 100%;
  /* svh stays stable when mobile browser chrome shows/hides while singing. */
  height: clamp(14rem, 48svh, 22rem);
  border-radius: 12px;
  border: 1px solid var(--border);
  background: var(--surface);
  display: block;
}
.stage-wrap.glance .stage {
  height: 100%;
  min-height: clamp(18rem, 58svh, 36rem);
}
@supports not (height: 1svh) {
  .stage {
    height: clamp(14rem, 48vh, 22rem);
  }
  .stage-wrap.glance .stage {
    min-height: clamp(18rem, 58vh, 36rem);
  }
}
.sr {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
}
</style>
