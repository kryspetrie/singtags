/**
 * Piano-roll canvas paint — grid, notes, ties, playhead, ruler chrome.
 */
import { drawNoteEntrySlot } from './noteEntryOverlay'
import {
  TAG_ROLL_MIDI_MAX,
  TAG_ROLL_MIDI_MIN,
  type TagRollNote,
  type TagRollProject,
} from './types'
import { midiToY, ticksToPx } from './normalize'
import { TAG_ROLL_HANDLE_CELL_W } from './snap'
import { beatTicks, measureTicks } from './tempoMap'
import { pianoRollLaneColor } from './pianoRollLanes'
import { midiInScale } from './scaleHighlight'
import { keyAtTick } from './keyMap'
import { paintNoteBoxLabel, darkenCssColor } from './noteBoxLabel'
import {
  bandColorsForNote,
  fillNoteColorBands,
  notesSharingPitch,
  sortNotesForOverlapPaint,
} from './overlapNotePaint'
import { paintMelodyRoleBorders } from '../../domain/arranging/melodyRoleLabels'
import { focusPartGhosts } from './partGhosts'
import { listAuthoredTieLinks } from './noteTies'
import { easeInOutCosine, listPortamentoLinks } from './portamento'
import { melodyPartAtTick, strokeMelodyPassLinks } from './melodyPass'
import { noteHiddenByChordPreview } from './previewHiddenNotes'
import { isTupletMemberNote } from './tupletContainers'
import { paintTupletBands } from './tupletChrome'

const RESIZE_EDGE = 8

export type PianoRollGhostNote = {
  midi: number
  startTick: number
  durationTicks: number
  color: string
  overlay?: boolean
}

export type PianoRollChordCursor = {
  startTick: number
  endTick: number
}

export type PaintPianoRollArgs = {
  canvas: HTMLCanvasElement
  cssW: number
  cssH: number
  scrollX: number
  scrollY: number
  cellW: number
  cellH: number
  project: TagRollProject
  headerBandH: number
  rulerH: number
  selectedIds: ReadonlySet<string>
  primarySelectedId: string | null
  ghostNotes?: readonly PianoRollGhostNote[]
  chordCursor?: PianoRollChordCursor | null
  noteRoles?: ReadonlyMap<string, 'pmn' | 'smn'> | null
  marqueePreview: { x: number; y: number; w: number; h: number } | null
  tupletCreatePreview: { startTick: number; spanTicks: number } | null
  tupletCreateRatio: { actualNotes: number; normalNotes: number }
  selectedTupletId: string | null
  noteEntryActive: boolean
  addDurationTicks: number
  mode: string
  playheadScreenX: number
  pitchOriginY: number
  noteRect: (
    n: Pick<TagRollNote, 'midi' | 'startTick' | 'durationTicks'>,
  ) => { x: number; y: number; w: number; h: number }
}

export function paintPianoRoll(args: PaintPianoRollArgs): void {
  const {
    canvas,
    cssW,
    cssH,
    scrollX,
    scrollY,
    cellW,
    cellH,
    project,
    headerBandH,
    rulerH,
    selectedIds,
    primarySelectedId,
    ghostNotes,
    chordCursor,
    noteRoles,
    marqueePreview,
    tupletCreatePreview,
    tupletCreateRatio,
    selectedTupletId,
    noteEntryActive,
    addDurationTicks,
    mode,
    playheadScreenX,
    pitchOriginY,
    noteRect,
  } = args

  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1
  canvas.width = Math.floor(cssW * dpr)
  canvas.height = Math.floor(cssH * dpr)
  canvas.style.width = `${cssW}px`
  canvas.style.height = `${cssH}px`
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

  const styles = getComputedStyle(canvas)
  const bg = styles.getPropertyValue('--bg').trim() || '#f6f4ef'
  const border = styles.getPropertyValue('--border').trim() || '#d0cbc2'
  const muted = styles.getPropertyValue('--muted').trim() || '#887f72'
  const text = styles.getPropertyValue('--text').trim() || '#2a241c'
  const accent = styles.getPropertyValue('--accent').trim() || '#1d6a9f'
  const surface = styles.getPropertyValue('--surface').trim() || '#fff'

  ctx.fillStyle = bg
  ctx.fillRect(0, 0, cssW, cssH)

  const ox = -scrollX
  const oy = pitchOriginY
  const cw = cellW
  const ch = cellH
  const ts = project.timeSignature
  const mTicks = measureTicks(ts)
  const bTicks = beatTicks(ts)
  const snap = Math.max(1, project.snapTicks)

  const keyFallback = {
    tonality: project.tonality,
    tonalityMode: (project.tonalityMode ?? 'major') as 'major' | 'minor',
    preferFlats: project.preferFlats,
  }
  const scaleKey = keyAtTick(project.view.playheadTick, project.keyMarkers, keyFallback)
  const scaleOn = project.view.scaleHighlight !== false

  for (let m = TAG_ROLL_MIDI_MIN; m <= TAG_ROLL_MIDI_MAX; m++) {
    const y = oy + midiToY(m, ch)
    if (y + ch < 0 || y > cssH) continue
    const pc = ((m % 12) + 12) % 12
    const isBlack = pc === 1 || pc === 3 || pc === 6 || pc === 8 || pc === 10
    const lane = pianoRollLaneColor({
      background: bg,
      accent,
      isBlack,
      inScale: scaleOn && midiInScale(m, scaleKey.tonality, scaleKey.tonalityMode),
    })
    if (lane) {
      ctx.fillStyle = lane
      ctx.fillRect(0, y, cssW, ch)
    }
  }

  // Snap subdivision lines (subtle)
  for (let t = 0; t <= project.lengthTicks; t += snap) {
    if (t % bTicks === 0) continue
    const x = ox + ticksToPx(t, cw)
    if (x < -1 || x > cssW + 1) continue
    ctx.strokeStyle = muted
    ctx.globalAlpha = 0.18
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(x + 0.5, 0)
    ctx.lineTo(x + 0.5, cssH)
    ctx.stroke()
    ctx.globalAlpha = 1
  }

  // Beat lines (light)
  for (let t = 0; t <= project.lengthTicks; t += bTicks) {
    if (t % mTicks === 0) continue
    const x = ox + ticksToPx(t, cw)
    if (x < -1 || x > cssW + 1) continue
    ctx.strokeStyle = muted
    ctx.globalAlpha = 0.4
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(x + 0.5, 0)
    ctx.lineTo(x + 0.5, cssH)
    ctx.stroke()
    ctx.globalAlpha = 1
  }

  // Measure barlines (strong)
  for (let t = 0; t <= project.lengthTicks; t += mTicks) {
    const x = ox + ticksToPx(t, cw)
    if (x < -2 || x > cssW + 2) continue
    ctx.strokeStyle = text
    ctx.globalAlpha = 0.55
    ctx.lineWidth = 2.5
    ctx.beginPath()
    ctx.moveTo(x + 0.5, 0)
    ctx.lineTo(x + 0.5, cssH)
    ctx.stroke()
    ctx.globalAlpha = 1
  }

  // Tuplet containers — dashed bands behind notes (binary grid unchanged).
  {
    const tuplets = project.tuplets ?? []
    const createRatio = tupletCreateRatio
    const preview = tupletCreatePreview
      ? [
          {
            id: '__preview__',
            partId: project.view.activePartId ?? '',
            startTick: tupletCreatePreview.startTick,
            spanTicks: tupletCreatePreview.spanTicks,
            actualNotes: createRatio.actualNotes,
            normalNotes: createRatio.normalNotes,
          },
        ]
      : []
    const selectedId = selectedTupletId
    const selectedEmpty =
      selectedId &&
      !project.notes.some((n) => n.tuplet?.groupId === selectedId)
        ? selectedId
        : null
    paintTupletBands(ctx, [...tuplets, ...preview], {
      scrollX: scrollX,
      bandY: headerBandH,
      bandH: Math.max(0, cssH - headerBandH),
      ticksToPx,
      cellW: cw,
      selectedId,
      emptySelectedId: selectedEmpty,
      focusPartId: project.view.focusActivePart
        ? project.view.activePartId
        : null,
      partColor: (partId) =>
        project.parts.find((p) => p.id === partId)?.color || accent,
    })
  }

  for (let m = TAG_ROLL_MIDI_MIN; m <= TAG_ROLL_MIDI_MAX; m++) {
    const y = oy + midiToY(m, ch)
    if (y + ch < 0 || y > cssH) continue
    ctx.strokeStyle = border
    ctx.globalAlpha = 0.55
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(0, y + ch + 0.5)
    ctx.lineTo(cssW, y + ch + 0.5)
    ctx.stroke()
    ctx.globalAlpha = 1
  }

  // Inspect range: full-height band from ruler drag-select (not coach nav).
  const cursor = chordCursor
  if (cursor && cursor.endTick > cursor.startTick) {
    const x0 = -scrollX + ticksToPx(cursor.startTick, cellW)
    const x1 = -scrollX + ticksToPx(cursor.endTick, cellW)
    const x = Math.max(0, x0)
    const w = Math.max(2, Math.min(cssW, x1) - x)
    if (w > 0 && x < cssW) {
      const bandTop = headerBandH
      const bandH = Math.max(0, cssH - bandTop)
      ctx.fillStyle = accent
      ctx.globalAlpha = 0.1
      ctx.fillRect(x, bandTop, w, bandH)
      ctx.globalAlpha = 0.45
      ctx.strokeStyle = accent
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.moveTo(x + 0.5, bandTop)
      ctx.lineTo(x + 0.5, cssH)
      ctx.moveTo(x + w - 0.5, bandTop)
      ctx.lineTo(x + w - 0.5, cssH)
      ctx.stroke()
      ctx.globalAlpha = 0.7
      ctx.fillStyle = accent
      const hw = 2
      ctx.fillRect(x - hw, bandTop, hw * 2, bandH)
      ctx.fillRect(x + w - hw, bandTop, hw * 2, bandH)
      ctx.globalAlpha = 1
    }
  }

  // Other-part reference ghosts when "Current only" is on (dashed).
  for (const g of focusPartGhosts(project)) {
    if (noteHiddenByChordPreview(g, ghostNotes, project)) continue
    const r = noteRect(g)
    if (r.x + r.w < 0 || r.x > cssW || r.y + r.h < 0 || r.y > cssH) continue
    ctx.globalAlpha = 0.2
    ctx.fillStyle = g.color || muted
    ctx.fillRect(r.x + 1, r.y + 1, r.w - 2, r.h - 2)
    ctx.globalAlpha = 0.65
    ctx.strokeStyle = g.color || muted
    ctx.lineWidth = 1
    ctx.setLineDash([3, 3])
    ctx.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1)
    ctx.setLineDash([])
    ctx.globalAlpha = 1
  }

  const focusActive = project.view.focusActivePart
  const activePartId = project.view.activePartId
  const roleDisp = project.view.roleDisplay ?? 'off'
  const wantMelodyChrome = roleDisp === 'melody' || roleDisp === 'both'
  const wantRoleChrome = false
  type DrawnNote = {
    n: (typeof project.notes)[number]
    r: { x: number; y: number; w: number; h: number }
    partColor: string
    bandColors: string[]
    selected: boolean
    showHandles: boolean
    showMelody: boolean
    role: 'pmn' | 'smn' | null
  }
  const drawn: DrawnNote[] = []
  const visibleNotes = project.notes.filter((n) => {
    if (focusActive && !!activePartId && n.partId !== activePartId) return false
    if (noteHiddenByChordPreview(n, ghostNotes, project)) return false
    return true
  })
  for (const n of sortNotesForOverlapPaint(visibleNotes, {
    activePartId,
    selectedIds,
  })) {
    const part = project.parts.find((p) => p.id === n.partId)
    const r = noteRect(n)
    if (r.x + r.w < 0 || r.x > cssW || r.y + r.h < 0 || r.y > cssH) continue
    const selected = selectedIds.has(n.id)
    const showHandles =
      selected &&
      n.id === primarySelectedId &&
      selectedIds.size === 1 &&
      cw >= TAG_ROLL_HANDLE_CELL_W
    const roleRaw = noteRoles?.get(n.id)
    const showRole = wantRoleChrome && (roleRaw === 'pmn' || roleRaw === 'smn')
    const sharing = notesSharingPitch(project.notes, n)
    const bandColors = bandColorsForNote(n, sharing, project.parts, {
      activePartId,
    })
    drawn.push({
      n,
      r,
      partColor: part?.color || accent,
      bandColors: bandColors.length ? bandColors : [part?.color || accent],
      selected,
      showHandles,
      showMelody: wantMelodyChrome && n.partId === melodyPartAtTick(project, n.startTick),
      role: showRole ? (roleRaw as 'pmn' | 'smn') : null,
    })
  }

  // 1) Fills — horizontal bands when multiple parts share the pitch.
  // Tuplet members are slightly dimmed (band chrome owns the span story).
  for (const d of drawn) {
    ctx.globalAlpha = isTupletMemberNote(d.n) ? 0.72 : 1
    fillNoteColorBands(ctx, {
      x: d.r.x + 1,
      y: d.r.y + 1,
      w: d.r.w - 2,
      h: d.r.h - 2,
      colors: d.bandColors,
    })
    ctx.strokeStyle = surface
    ctx.lineWidth = 1
    ctx.strokeRect(d.r.x + 1.5, d.r.y + 1.5, d.r.w - 3, d.r.h - 3)
    ctx.globalAlpha = 1
  }

  for (const g of ghostNotes ?? []) {
    const r = noteRect(g)
    if (r.x + r.w < 0 || r.x > cssW || r.y + r.h < 0 || r.y > cssH) continue
    ctx.globalAlpha = g.overlay ? 0.82 : 0.88
    ctx.fillStyle = ctx.strokeStyle = g.color || accent
    ctx.lineWidth = 1.5
    ctx.fillRect(r.x + 2, r.y + 2, Math.max(1, r.w - 4), Math.max(1, r.h - 4))
    ctx.globalAlpha = 1
    ctx.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1)
  }

  // 2) Role / melody chrome — left-edge stripes on every note.
  for (const d of drawn) {
    if (!d.showMelody && !d.role) continue
    paintMelodyRoleBorders(ctx, {
      x: d.r.x,
      y: d.r.y,
      w: d.r.w,
      h: d.r.h,
      role: d.role,
      showMelody: d.showMelody,
    })
  }

  // 3) Labels + selection on top of borders so names stay readable.
  for (const d of drawn) {
    paintNoteBoxLabel(ctx, {
      midi: d.n.midi,
      startTick: d.n.startTick,
      lyric: d.n.lyric,
      x: d.r.x,
      y: d.r.y,
      w: d.r.w,
      h: d.r.h,
      fillStyle: surface,
      keyMarkers: project.keyMarkers,
      keyFallback,
      padX: d.showHandles ? RESIZE_EDGE + 2 : 4,
      showNoteName: project.view.showNoteNames !== false,
      showNoteLyric: project.view.showNoteLyrics !== false,
    })
    if (d.selected) {
      ctx.strokeStyle = accent
      ctx.lineWidth = d.n.id === primarySelectedId ? 2 : 1.5
      ctx.strokeRect(d.r.x + 0.5, d.r.y + 0.5, d.r.w - 1, d.r.h - 1)
    }
  }

  // Authored ties — soft bridge under the abutting note pair.
  for (const link of listAuthoredTieLinks(project.notes)) {
    if (
      noteHiddenByChordPreview(link.from, ghostNotes, project) ||
      noteHiddenByChordPreview(link.to, ghostNotes, project)
    ) {
      continue
    }
    const faded =
      focusActive && !!activePartId && link.from.partId !== activePartId
    const part = project.parts.find((p) => p.id === link.from.partId)
    const color = part?.color || accent
    const r0 = noteRect(link.from)
    const r1 = noteRect(link.to)
    const x0 = r0.x + Math.max(4, r0.w - 2)
    const x1 = r1.x + 2
    if (x1 < -2 || x0 > cssW + 2) continue
    const y = Math.max(r0.y + r0.h, r1.y + r1.h) - 2
    const midX = (x0 + x1) / 2
    const dip = Math.min(10, Math.max(5, (x1 - x0) * 0.35 + 4))
    ctx.save()
    ctx.globalAlpha = faded ? 0.25 : 0.85
    ctx.strokeStyle = color
    ctx.lineWidth = faded ? 1.25 : 1.75
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(x0, y)
    ctx.quadraticCurveTo(midX, y + dip, x1, y)
    ctx.stroke()
    ctx.restore()
  }

  // Portamento overlays — ease-in-out curves across each same-part overlap.
  for (const link of listPortamentoLinks(project.notes)) {
    if (
      noteHiddenByChordPreview(link.from, ghostNotes, project) ||
      noteHiddenByChordPreview(link.to, ghostNotes, project)
    ) {
      continue
    }
    const faded =
      focusActive && !!activePartId && link.to.partId !== activePartId
    const part = project.parts.find((p) => p.id === link.to.partId)
    const color = part?.color || accent
    const x0 = -scrollX + ticksToPx(link.startTick, cw)
    const x1 = -scrollX + ticksToPx(link.endTick, cw)
    if (x1 < -2 || x0 > cssW + 2) continue
    const yFrom = pitchOriginY + midiToY(link.from.midi, ch) + ch / 2
    const yTo = pitchOriginY + midiToY(link.to.midi, ch) + ch / 2
    const span = Math.max(1, x1 - x0)
    const steps = Math.max(8, Math.min(48, Math.round(span / 3)))
    ctx.save()
    ctx.globalAlpha = faded ? 0.28 : 0.9
    ctx.strokeStyle = color
    ctx.lineWidth = faded ? 1.5 : 2.25
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.beginPath()
    for (let i = 0; i <= steps; i++) {
      const t = i / steps
      const e = easeInOutCosine(t)
      const x = x0 + span * t
      const y = yFrom + (yTo - yFrom) * e
      if (i === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    ctx.stroke()
    // Soft under-glow so curves read over dense notes.
    if (!faded) {
      ctx.globalAlpha = 0.22
      ctx.lineWidth = 5
      ctx.stroke()
    }
    ctx.restore()
  }

  strokeMelodyPassLinks(ctx, project, {
    scrollX: scrollX,
    scrollY: scrollY - headerBandH,
    cellW: cw,
    cellH: ch,
    cssW: cssW,
    cssH: cssH,
    accent,
    ticksToPx,
    midiToY,
  })

  const primaryId = primarySelectedId
  if (primaryId && selectedIds.size === 1) {
    const selectedNote = project.notes.find((n) => n.id === primaryId)
    if (selectedNote) {
      const r = noteRect(selectedNote)
      if (cw >= TAG_ROLL_HANDLE_CELL_W) {
        const part = project.parts.find((p) => p.id === selectedNote.partId)
        ctx.fillStyle = darkenCssColor(part?.color || accent, 0.55)
        ctx.fillRect(r.x + 1, r.y + 2, RESIZE_EDGE - 1, Math.max(2, r.h - 4))
        ctx.fillRect(r.x + r.w - RESIZE_EDGE, r.y + 2, RESIZE_EDGE - 1, Math.max(2, r.h - 4))
      }
    }
  }

  if (marqueePreview && marqueePreview.w > 0 && marqueePreview.h > 0) {
    ctx.fillStyle = accent
    ctx.globalAlpha = 0.12
    ctx.fillRect(marqueePreview.x, marqueePreview.y, marqueePreview.w, marqueePreview.h)
    ctx.globalAlpha = 1
    ctx.strokeStyle = accent
    ctx.lineWidth = 1
    ctx.setLineDash([4, 3])
    ctx.strokeRect(
      marqueePreview.x + 0.5,
      marqueePreview.y + 0.5,
      marqueePreview.w - 1,
      marqueePreview.h - 1,
    )
    ctx.setLineDash([])
  }

  // Header band (ruler + reserved Harmony strip) — covers scrolled pitch under chrome.
  ctx.fillStyle = surface
  ctx.globalAlpha = 0.96
  ctx.fillRect(0, 0, cssW, headerBandH)
  ctx.globalAlpha = 1
  // Ruler strip
  ctx.fillStyle = surface
  ctx.globalAlpha = 0.92
  ctx.fillRect(0, 0, cssW, rulerH)
  ctx.globalAlpha = 1
  ctx.strokeStyle = border
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(0, rulerH + 0.5)
  ctx.lineTo(cssW, rulerH + 0.5)
  ctx.stroke()
  if (headerBandH > rulerH) {
    ctx.beginPath()
    ctx.moveTo(0, headerBandH + 0.5)
    ctx.lineTo(cssW, headerBandH + 0.5)
    ctx.stroke()
  }
  ctx.fillStyle = muted
  ctx.font = '600 11px sans-serif'
  ctx.textBaseline = 'middle'
  for (let t = 0; t <= project.lengthTicks; t += mTicks) {
    const x = ox + ticksToPx(t, cw)
    if (x < -20 || x > cssW + 20) continue
    // Short bar tick in the ruler
    ctx.strokeStyle = text
    ctx.globalAlpha = 0.7
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(x + 0.5, 2)
    ctx.lineTo(x + 0.5, rulerH - 1)
    ctx.stroke()
    ctx.globalAlpha = 1
    const measureNum = Math.floor(t / mTicks) + 1
    ctx.fillStyle = text
    ctx.globalAlpha = 0.85
    ctx.fillText(String(measureNum), x + 4, rulerH / 2)
    ctx.globalAlpha = 1
  }

  // Note entry: shade the slot the next typed note will fill.
  if (noteEntryActive && mode === 'compose') {
    const entryPart = project.parts.find((x) => x.id === project.view.activePartId)
    drawNoteEntrySlot(ctx, {
      x0: playheadScreenX,
      x1:
        -scrollX +
        ticksToPx(
          project.view.playheadTick + Math.max(1, addDurationTicks),
          cellW,
        ),
      top: rulerH,
      bottom: cssH,
      viewWidth: cssW,
      color: entryPart?.color ?? accent,
    })
  }

  // Playhead
  const phX = playheadScreenX
  if (phX >= -2 && phX <= cssW + 2) {
    ctx.strokeStyle = accent
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(phX + 0.5, rulerH)
    ctx.lineTo(phX + 0.5, cssH)
    ctx.stroke()
    ctx.fillStyle = accent
    ctx.beginPath()
    ctx.moveTo(phX, 2)
    ctx.lineTo(phX + 5, rulerH - 2)
    ctx.lineTo(phX - 5, rulerH - 2)
    ctx.closePath()
    ctx.fill()
  }
}
