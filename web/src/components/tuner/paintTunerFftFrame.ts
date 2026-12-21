/**
 * FFT Analyze canvas painting — log-frequency spectrum, guides, peaks, readout.
 */
import { formatDisplayCents } from '../../domain/tuner/displayCents'
import { formatFundamentalHz } from '../../domain/tuner/noteDisplayParts'
import { noteFromHz } from '../../domain/tuner/noteFromHz'
import {
  hzGuideMarks,
  layoutGuideAxisLabels,
  layoutNonOverlappingLabels,
  scaleGuideLinesInBand,
} from '../../domain/tuner/scaleGuideLines'
import type { FftSpectrumView } from '../../audio/tuner/fftPeaks'
import { isMusicalScaleMode, type DigitalTunerPrefs } from '../../lib/preferences/digitalTuner'
import {
  readTunerCanvasTheme,
  sizeTunerCanvas,
  type TunerCanvasTheme,
} from '../../lib/tuner/canvasPaint'
import { harmonicSeriesFromLogBins } from '../../domain/tuner/harmonicSeries'

export type FftPaintPt = { x: number; y: number }

export type FftPaintState = {
  canvas: HTMLCanvasElement | null
  ctx: CanvasRenderingContext2D | null
  theme: TunerCanvasTheme | null
  ptsBuf: FftPaintPt[]
  spectrum: FftSpectrumView | null
  prefs: DigitalTunerPrefs
  a4Hz: number
  windowCents: number
  glance: boolean
  selectedIds: Set<number>
  cursorX: number | null
}

export function hzToX(hz: number, width: number, fMin: number, fMax: number): number {
  const t = (Math.log(hz) - Math.log(fMin)) / (Math.log(fMax) - Math.log(fMin))
  return Math.max(0, Math.min(width, t * width))
}

export function xToHz(x: number, width: number, fMin: number, fMax: number): number {
  const t = Math.max(0, Math.min(1, width > 0 ? x / width : 0))
  return Math.exp(Math.log(fMin) + t * (Math.log(fMax) - Math.log(fMin)))
}

/** Cheap fill/stroke without parsing color-mix every frame. */
export function withAlpha(cssColor: string, alpha: number): string {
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

/** Bin index → log-frequency x (center of display bin). */
function binToX(i: number, n: number, width: number): number {
  if (n <= 1) return width / 2
  return (i / (n - 1)) * width
}

function binsToPoints(
  state: FftPaintState,
  bins: Float32Array,
  width: number,
  baseY: number,
  usable: number,
): FftPaintPt[] {
  const n = bins.length
  if (state.ptsBuf.length !== n) state.ptsBuf = new Array(n)
  for (let i = 0; i < n; i++) {
    const existing = state.ptsBuf[i]
    if (existing) {
      existing.x = binToX(i, n, width)
      existing.y = baseY - bins[i]! * usable
    } else {
      state.ptsBuf[i] = {
        x: binToX(i, n, width),
        y: baseY - bins[i]! * usable,
      }
    }
  }
  return state.ptsBuf
}

/** Midpoint-quadratic path — continuous regardless of bin count. */
function traceBezier(ctx: CanvasRenderingContext2D, pts: FftPaintPt[]): void {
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
  pts: FftPaintPt[],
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
    cursorX: number | null
    a4Hz: number
  },
): void {
  const x = opts.cursorX
  if (x == null) return
  const hz = xToHz(x, opts.cssW, opts.fMin, opts.fMax)
  if (!(hz > 0)) return
  const nf = noteFromHz(hz, opts.a4Hz)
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

export function paintTunerFftFrame(state: FftPaintState): void {
  const canvas = state.canvas
  const spec = state.spectrum
  if (!canvas) return
  if (!state.ctx) {
    state.ctx = canvas.getContext('2d', { alpha: false })
  }
  const ctx = state.ctx
  if (!ctx) return
  // Fullscreen Glance can be huge on phones — budget pixels + slightly lower DPR.
  const { cssW, cssH } = sizeTunerCanvas(canvas, ctx, {
    maxDpr: state.glance ? 1.5 : 2,
    maxPixels: state.glance ? 900_000 : 1_400_000,
  })
  if (!state.theme) state.theme = readTunerCanvasTheme(canvas)
  const { border, accent, muted, text, surface } = state.theme

  ctx.fillStyle = surface
  ctx.fillRect(0, 0, cssW, cssH)

  const axisBand = Math.max(12, Math.min(24, Math.round(cssH * 0.07)))
  const labelBand = Math.max(
    state.glance ? 18 : 14,
    Math.min(state.glance ? 36 : 28, Math.round(cssH * (state.glance ? 0.07 : 0.08))),
  )
  const fontPx = Math.max(
    state.glance ? 12 : 10,
    Math.min(state.glance ? 18 : 14, Math.round(cssH * (state.glance ? 0.055 : 0.045))),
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
  const musicalGuides = isMusicalScaleMode(state.prefs.scaleMode)
  const hzGuides = state.prefs.scaleMode === 'hz'
  const drawGuideLines = musicalGuides && state.prefs.fftGuideLines
  const guides = musicalGuides
    ? scaleGuideLinesInBand({
        fMinHz: spec.fMinHz,
        fMaxHz: spec.fMaxHz,
        a4Hz: state.a4Hz,
        keyPc: state.prefs.keyPc,
        scaleMode: state.prefs.scaleMode,
      })
    : []
  const win = Math.max(1, state.windowCents)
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
      binsToPoints(state, hold, cssW, baseY, usable),
      baseY,
      withAlpha(accent, 0.18),
      withAlpha(accent, 0.45),
      1,
    )
  }

  fillUnderCurve(
    ctx,
    binsToPoints(state, bins, cssW, baseY, usable),
    baseY,
    withAlpha(accent, 0.32),
    accent,
    cssH < 160 ? 1.25 : 1.75,
  )

  // Harmonic teaching overlay — n×f0 of the strongest peak (or first peak).
  if (state.prefs.fftHarmonicsOverlay) {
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
    const sel = state.selectedIds.has(item.peak.id ?? Math.round(item.hz))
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
    cursorX: state.cursorX,
    a4Hz: state.a4Hz,
  })
}
