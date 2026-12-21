/**
 * Spectrogram canvas painting — heatmap, guides, tracks, readout cursor.
 */
import type { SpectrogramRing } from '../../audio/tuner/spectrogramRing'
import {
  fractionAtHz,
  hzAtFraction,
  resampleSpectrogramColumn,
} from '../../audio/tuner/spectrogramRing'
import {
  spectrogramColorRgb,
  type SpectrogramColormap,
} from '../../audio/tuner/spectrogramColormap'
import type { SpectrogramTrack } from '../../audio/tuner/spectrogramTracks'
import type { DigitalTunerPrefs } from '../../lib/preferences/digitalTuner'
import { isMusicalScaleMode } from '../../lib/preferences/digitalTuner'
import { formatDisplayCents } from '../../domain/tuner/displayCents'
import { formatFundamentalHz } from '../../domain/tuner/noteDisplayParts'
import { noteFromHz } from '../../domain/tuner/noteFromHz'
import {
  hzGuideMarks,
  layoutGuideAxisLabels,
  scaleGuideLinesInBand,
} from '../../domain/tuner/scaleGuideLines'
import { sizeTunerCanvas } from '../../lib/tuner/canvasPaint'

export type SpecPaintState = {
  canvas: HTMLCanvasElement | null
  ctx: CanvasRenderingContext2D | null
  heat: ImageData | null
  heatCanvas: OffscreenCanvas | HTMLCanvasElement | null
  lastHeatGen: number
  lastHeatCols: number
  lastHeatBins: number
  lastHeatMap: SpectrogramColormap | null
  lastHeatViewMin: number
  lastHeatViewMax: number
  lastHeatViewScale: string | null
  viewColBuf: Float32Array | null
  ring: SpectrogramRing
  tracks: SpectrogramTrack[]
  prefs: DigitalTunerPrefs
  paintGen: number
  a4Hz: number
  windowCents: number
  glance: boolean
  cursorY: number | null
}

export function viewFromPrefs(prefs: DigitalTunerPrefs) {
  return {
    fMinHz: prefs.specFMinHz,
    fMaxHz: prefs.specFMaxHz,
    scale: prefs.specFreqScale === 'linear' ? ('linear' as const) : ('log' as const),
  }
}

function paintReadoutCursor(
  ctx: CanvasRenderingContext2D,
  opts: { cssW: number; cssH: number; fontPx: number; cursorY: number | null; a4Hz: number; view: ReturnType<typeof viewFromPrefs> },
): void {
  const y = opts.cursorY
  if (y == null) return
  const view = opts.view
  const t = 1 - Math.max(0, Math.min(1, opts.cssH > 0 ? y / opts.cssH : 0))
  const useHz = hzAtFraction(view, t)
  if (!(useHz > 0)) return

  const nf = noteFromHz(useHz, opts.a4Hz)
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

function ensureHeatCanvas(
  state: SpecPaintState,
  iw: number,
  ih: number,
): OffscreenCanvas | HTMLCanvasElement {
  if (!state.heatCanvas || state.heatCanvas.width !== iw || state.heatCanvas.height !== ih) {
    if (typeof OffscreenCanvas !== 'undefined') {
      state.heatCanvas = new OffscreenCanvas(iw, ih)
    } else {
      const c = document.createElement('canvas')
      c.width = iw
      c.height = ih
      state.heatCanvas = c
    }
  }
  return state.heatCanvas
}

export function paintTunerSpectrogramFrame(state: SpecPaintState): void {
  const canvas = state.canvas
  if (!canvas) return
  if (!state.ctx) {
    state.ctx = canvas.getContext('2d', { alpha: false })
  }
  const ctx = state.ctx
  if (!ctx) return
  // Cap DPR + pixel budget — Spec fillRect/drawImage cost scales with backing size.
  const { cssW, cssH, dpr } = sizeTunerCanvas(canvas, ctx, {
    maxDpr: state.glance ? 1.25 : 1.5,
    maxPixels: state.glance ? 700_000 : 1_000_000,
  })
  const w = Math.max(1, Math.round(cssW * dpr))
  const h = Math.max(1, Math.round(cssH * dpr))
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, w, h)

  const ring = state.ring
  const cols = ring.columns
  const map = state.prefs.specColormap
  const view = viewFromPrefs(state.prefs)
  const visible = Math.min(cols.length, ring.maxColumns)
  const start = Math.max(0, cols.length - visible)
  const paintGen = state.paintGen ?? 0
  const needHeat =
    visible > 0 &&
    (paintGen !== state.lastHeatGen ||
      visible !== state.lastHeatCols ||
      ring.binCount !== state.lastHeatBins ||
      map !== state.lastHeatMap ||
      view.fMinHz !== state.lastHeatViewMin ||
      view.fMaxHz !== state.lastHeatViewMax ||
      view.scale !== state.lastHeatViewScale ||
      !state.heat)

  if (visible > 0) {
    const iw = visible
    const ih = ring.binCount
    if (needHeat) {
      if (!state.heat || state.heat.width !== iw || state.heat.height !== ih) {
        state.heat = new ImageData(iw, ih)
      }
      if (!state.viewColBuf || state.viewColBuf.length !== ih) {
        state.viewColBuf = new Float32Array(ih)
      }
      const data = state.heat.data
      const capture = {
        binCount: ring.binCount,
        fMinHz: ring.fMinHz,
        fMaxHz: ring.fMaxHz,
        scale: ring.scale,
      }
      for (let i = 0; i < visible; i++) {
        const col = cols[start + i]!
        resampleSpectrogramColumn(col, capture, view, state.viewColBuf)
        for (let b = 0; b < ih; b++) {
          const [r, g, bl] = spectrogramColorRgb(state.viewColBuf![b] ?? 0, map)
          // ImageData y=0 is top; spectrogram low freq at bottom.
          const y = ih - 1 - b
          const o = (y * iw + i) * 4
          data[o] = r
          data[o + 1] = g
          data[o + 2] = bl
          data[o + 3] = 255
        }
      }
      const hc = ensureHeatCanvas(state, iw, ih)
      const hctx = hc.getContext('2d', { alpha: false })!
      hctx.putImageData(state.heat, 0, 0)
      state.lastHeatGen = paintGen
      state.lastHeatCols = visible
      state.lastHeatBins = ih
      state.lastHeatMap = map
      state.lastHeatViewMin = view.fMinHz
      state.lastHeatViewMax = view.fMaxHz
      state.lastHeatViewScale = view.scale
    }
    if (state.heatCanvas) {
      // Always scroll: fixed column pitch; paint from the right (no stretch-at-start).
      ctx.imageSmoothingEnabled = false
      const colW = w / ring.maxColumns
      const heatW = Math.max(1, visible * colW)
      const heatX = w - heatW
      ctx.drawImage(state.heatCanvas as CanvasImageSource, heatX, 0, heatW, h)
    }
  }

  // Tracks + guides in CSS pixel space (after DPR transform).
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  const cssColW = cssW / ring.maxColumns
  const offsetX = cssW - visible * cssColW
  const fontPx = Math.max(10, Math.min(13, Math.round(cssH * 0.045)))
  const win = Math.max(1, state.windowCents)
  const a4 = state.a4Hz

  // Guides: Hz grid XOR musical note bars / names (never both).
  const musicalGuides = isMusicalScaleMode(state.prefs.scaleMode)
  const hzGuides = state.prefs.scaleMode === 'hz'
  const drawGuideLines = musicalGuides && state.prefs.specGuideLines
  const guides = musicalGuides
    ? scaleGuideLinesInBand({
        fMinHz: view.fMinHz,
        fMaxHz: view.fMaxHz,
        a4Hz: a4,
        keyPc: state.prefs.keyPc,
        scaleMode: state.prefs.scaleMode,
      })
    : []

  if (hzGuides && cssH >= 100) {
    ctx.strokeStyle = 'rgba(255,255,255,0.12)'
    ctx.fillStyle = 'rgba(255,255,255,0.5)'
    ctx.lineWidth = 1
    ctx.font = `${Math.max(9, fontPx - 2)}px system-ui, sans-serif`
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'
    const dense = cssH >= 220 && cssW >= 420
    const marks = hzGuideMarks({
      fMinHz: view.fMinHz,
      fMaxHz: view.fMaxHz,
      dense,
      scale: view.scale,
    })
    for (const hz of marks) {
      const y = cssH - fractionAtHz(view, hz) * cssH
      ctx.beginPath()
      ctx.moveTo(0, y)
      ctx.lineTo(cssW, y)
      ctx.stroke()
      const label = hz >= 1000 ? `${(hz / 1000).toFixed(hz % 1000 === 0 ? 0 : 1)}k` : String(hz)
      ctx.fillText(label, 4, y - 2)
    }
  }

  if (drawGuideLines) {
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
  if (musicalGuides && cssH >= 100 && !(state.glance && cssH < 160)) {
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

  if (state.prefs.specShowTracks && state.tracks.length) {
    for (const track of state.tracks) {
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
        !(state.glance && cssH < 200)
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

  paintReadoutCursor(ctx, { cssW, cssH, fontPx, cursorY: state.cursorY, a4Hz: state.a4Hz, view })
}
