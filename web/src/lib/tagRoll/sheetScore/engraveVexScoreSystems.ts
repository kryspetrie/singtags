/**
 * Engrave placed measures into a VexFlow factory and finish overlays.
 */
import {
  BarlineType,
  Factory,
  StaveModifierPosition,
  StaveNote,
  StaveText,
  Voice,
  type Stave,
} from 'vexflow'
import { vexTextFontName } from '../sheetFonts'
import type { TagRollProject, TagRollSheetTextFont } from '../types'
import type { SheetChordDetectSegment } from '../sheetChordMarksTypes'
import {
  SHEET_FERMATA_ABOVE_STAFF_PX,
  SHEET_FERMATA_AVOID_INK_EM,
  SHEET_FERMATA_MARK_HEIGHT_PX,
} from '../sheetChordMarksExpr'
import { resolveMelodyPasses } from '../melodyPass'
import { staffCrossoverNoteIds } from './sheetCrossover'
import {
  partNameLineStepPx,
  partNameStackShiftYs,
} from './sheetPartNames'
import {
  applyAnnotationLyricWeightStyle,
  drawStraightLyricLanes,
  type StraightLyricLaidOut,
} from './sheetLyricLanes'
import {
  collectFermataAnchorsUnit,
  fermataAvoidBoxUnit,
  scaleFermataAnchors,
} from './sheetFermataAnchors'
import type { SheetMarkLayoutOffset } from '../sheetMarkLayout'
import {
  collectRestLaidOut,
  type SheetRestLayout,
} from '../sheetRestMarks'
import { beamNotes, clefSpec, eventsInMeasure } from './vexScoreEngrave'
import { sheetMeasureTickRange } from '../sheetPickup'
import { finishVexScoreGeometry } from './vexScoreGeometry'
import {
  type SheetTieAnchor,
  type SheetTieCreated,
} from './sheetRhythmMarks'
import { withMultiVoiceRestsKeptVisible } from './sheetMultiVoiceRests'
import {
  applySvgSizeScale,
  drawCrossoverMarks,
  drawMelodyHandoffLines,
  stampSheetPartIdsOnNotes,
} from './sheetScoreOverlays'
import {
  buildVoiceNotes,
  fillMeasureIfEmpty,
  vexNoteClef,
  type PlacedTickable,
} from './sheetVoiceNotes'
import {
  applySheetAccidentals,
  preferFlatsAtTick,
  sheetKeySpecAtTick,
} from './sheetAccidentals'
import { applyOpposingVoiceOffsets } from './sheetNoteCollision'
import { spellWrittenMidi } from './sheetPitchSpelling'
import { attachSheetTuplets } from './sheetTuplets'
import { noteOccupantsFromEvents, type RestOccupant } from './restPlacement'
import type { SheetRhythmEvent } from './rhythmLayout'
import type { SheetStaffAssignment } from './types'
import type {
  VexScoreLayoutResult,
  VexScoreMeasureGeom,
  VexScorePageGeom,
} from './vexScoreLayoutTypes'

export type VexScorePlace = {
  mi: number
  x: number
  y: number
  systemIndex: number
  pageIndex: number
  width: number
}

export function engraveVexScoreSystems(opts: {
  host: HTMLElement
  project: TagRollProject
  places: VexScorePlace[]
  pages: VexScorePageGeom[]
  assignment: SheetStaffAssignment
  events: SheetRhythmEvent[]
  mLen: number
  lengthTicks: number
  pickupStartTick: number
  leftPad: number
  rightPad: number
  topPad: number
  bottomPad: number
  staveGap: number
  ppq: number
  linePx: number
  ts: string
  measureCount: number
  totalWidth: number
  totalHeight: number
  sizeScale: number
  pageMode: boolean
  headerBandPx: number
  scoreTopPad: number
  systemBodyHeight: number
  chordClearance: number[]
  systemCount: number
  showPartNames: boolean
  partNameFontPx: number
  partNameGapEm: number
  partNameOffsetY: number
  textId: TagRollSheetTextFont
  staffLineWidth: number
  showLyrics: boolean
  straightLyrics: boolean
  noteColors: boolean
  showCrossoverMarks: boolean
  lyricFontPx: number
  lyricOffsets: Readonly<Record<string, number>>
  lyricPartOn: (partId: string) => boolean
  stemLength: number
  lyricWeightAnn: string
  lyricWeightCss: string
  lyricWeightStroke: number
  lyricDodgeGap?: number
  lyricBackshift?: number
  lyricMarkLayouts?: Readonly<Record<string, SheetMarkLayoutOffset>>
  restLayouts?: Readonly<Record<string, SheetRestLayout>>
  chordDetectSegments?: readonly SheetChordDetectSegment[]
}): VexScoreLayoutResult {
  const {
    host, project, places, pages, assignment, events, mLen, lengthTicks,
    pickupStartTick, leftPad, rightPad, topPad, bottomPad, staveGap, ppq,
    linePx, ts, measureCount, totalWidth, totalHeight, sizeScale, pageMode,
    headerBandPx, scoreTopPad, systemBodyHeight, chordClearance, systemCount,
    showPartNames, partNameFontPx, partNameGapEm, partNameOffsetY, textId,
    staffLineWidth, showLyrics, straightLyrics, noteColors, showCrossoverMarks,
    lyricFontPx, lyricOffsets, lyricPartOn, stemLength, lyricWeightAnn,
    lyricWeightCss, lyricWeightStroke,
  } = opts

  if (!host.id) host.id = `vex-sheet-${Math.random().toString(36).slice(2, 10)}`
  const factory = new Factory({
    renderer: { elementId: host.id, width: totalWidth, height: totalHeight },
    stave: { space: linePx },
  })

  const measures: VexScoreMeasureGeom[] = []
  /** Top stave per measure — used after draw for note-area bounds. */
  const topStaves: Stave[] = []
  /** Engraved tickables with musical start ticks (for playhead anchoring). */
  const placedByMeasure: PlacedTickable[][] = []
  /** Open tie starts awaiting a stop (across measures). */
  const openTies = new Map<string, SheetTieAnchor>()
  /** Lyric melisma "_" across barline-tied continuations (keyed like openTies). */
  const lyricTieMelisma = new Map<string, boolean>()
  /** Drawn ties — stamped with part id after SVG paint for mute greying. */
  const createdTies: SheetTieCreated[] = []
  /** Last key signature drawn on each system (accidentals follow the printed key). */
  const printedKeyBySystem = new Map<number, string>()

  for (const pl of places) {
    const mi = pl.mi
    const { startTick, endTick } = sheetMeasureTickRange(
      mi,
      mLen,
      lengthTicks,
      pickupStartTick,
    )
    const inMeas = eventsInMeasure(events, startTick, endTick)
    const thisWidth = pl.width
    const musicalKey = sheetKeySpecAtTick(project, startTick)
    const prevPrinted = printedKeyBySystem.get(pl.systemIndex)
    const systemStart = pl.x === leftPad
    const keyChangedMidSystem = !systemStart && prevPrinted != null && prevPrinted !== musicalKey
    // Print key at system start, or mid-system when the marker changes.
    if (systemStart || keyChangedMidSystem || prevPrinted == null) {
      printedKeyBySystem.set(pl.systemIndex, musicalKey)
    }
    const printedKey = printedKeyBySystem.get(pl.systemIndex) ?? musicalKey
    const drawKeySig = systemStart || keyChangedMidSystem
    const system = factory.System({
      x: pl.x,
      y: pl.y,
      width: thisWidth,
      spaceBetweenStaves: staveGap,
    })

    const staveRefs: Stave[] = []
    const placedHere: PlacedTickable[] = []
    const measureBeats = Math.max(
      1,
      Math.round(((endTick - startTick) / ppq) * (project.timeSignature.denominator / 4)),
    )
    for (const staff of assignment.staves) {
      const noteClef = vexNoteClef(staff.clef)
      const voices = []
      const staffPartIds = new Set(staff.voices.map((v) => v.partId))
      const staffEvents = inMeas.filter((e) => staffPartIds.has(e.partId))
      /** Rests placed so far on this staff (later voices dodge earlier ones). */
      const placedRests: RestOccupant[] = []
      const flatsAt = (tick: number) => preferFlatsAtTick(project, tick)
      const spellAt = (writtenMidi: number, tick: number) =>
        spellWrittenMidi(writtenMidi, project, tick, opts.chordDetectSegments)
      const voiceBuilt: {
        slotEvents: SheetRhythmEvent[]
        notes: StaveNote[]
        voiceNum: 1 | 2
      }[] = []
      for (const slot of staff.voices) {
        const slotEvents = staffEvents.filter((e) => e.partId === slot.partId)
        const exclude = new Set([slot.partId])
        const noteOcc = noteOccupantsFromEvents(
          staffEvents, exclude, project.clefFamily, staff.kind, flatsAt(startTick),
        )
        const restOccupants = [...noteOcc, ...placedRests]
        let notes = buildVoiceNotes(
          factory,
          slotEvents,
          staff,
          project.clefFamily,
          flatsAt,
          slot.voice === 1,
          showLyrics,
          straightLyrics,
          restOccupants,
          placedRests,
          placedHere,
          noteColors,
          lyricFontPx,
          lyricOffsets,
          lyricPartOn,
          stemLength,
          slot.voice,
          openTies,
          spellAt,
          pl.systemIndex,
          lyricWeightAnn,
          opts.restLayouts,
          createdTies,
          lyricTieMelisma,
        )
        notes = fillMeasureIfEmpty(
          factory,
          notes,
          endTick - startTick,
          startTick,
          ppq,
          noteClef,
          slot.voice === 1,
          [...noteOcc, ...placedRests],
          placedRests,
          placedHere,
          { partId: slot.partId, restLayouts: opts.restLayouts },
        )
        voiceBuilt.push({ slotEvents, notes, voiceNum: slot.voice })
      }
      const v1 = voiceBuilt.find((v) => v.voiceNum === 1)
      const v2 = voiceBuilt.find((v) => v.voiceNum === 2)
      if (v1 && v2 && v1.slotEvents.length && v2.slotEvents.length) {
        applyOpposingVoiceOffsets({
          v1Events: v1.slotEvents,
          v1Notes: v1.notes,
          v2Events: v2.slotEvents,
          v2Notes: v2.notes,
          clefFamily: project.clefFamily,
          staffKind: staff.kind,
          preferFlats: flatsAt(startTick),
        })
      }
      for (const built of voiceBuilt) {
        beamNotes(factory, built.notes, built.slotEvents)
        attachSheetTuplets(factory, built.notes, built.slotEvents)
        const voice = factory
          .Voice({
            time: {
              numBeats: measureBeats,
              beatValue: project.timeSignature.denominator,
            },
          })
          // SOFT only as fallback when tick sum drifts; prefer exact fill from rhythmLayout.
          .setMode(Voice.Mode.SOFT)
          .addTickables(built.notes)
        voices.push(voice)
      }
      if (!voices.length) {
        const notes = fillMeasureIfEmpty(
          factory, [], endTick - startTick, startTick, ppq, noteClef, true, [], placedRests, placedHere,
          { restLayouts: opts.restLayouts },
        )
        voices.push(
          factory
            .Voice({
              time: {
                numBeats: measureBeats,
                beatValue: project.timeSignature.denominator,
              },
            })
            .setMode(Voice.Mode.SOFT)
            .addTickables(notes),
        )
      }
      applySheetAccidentals(voices, printedKey)

      // Lyric / stem room lives in `spaceBetweenStaves` (staveGap). Do not also
      // set spaceBelow — toggling lyrics used to zero it and collapse the grand staff.
      const stave = system.addStave({ voices })
      stave.setStyle({ ...stave.getStyle(), lineWidth: staffLineWidth, strokeStyle: '#000000' })
      // Part names once, on the first system only — one StaveText per voice,
      // stacked with a font-based line step (VexFlow has no newline).
      // LEFT already sits at staveX − width − 24; keep a small positive shiftX
      // so long labels never push past the SVG’s left edge.
      if (showPartNames && pl.systemIndex === 0 && systemStart) {
        const names = staff.labels.map((s) => s.trim()).filter(Boolean)
        if (names.length) {
          const lineStep = partNameLineStepPx(partNameFontPx, partNameGapEm)
          const shifts = partNameStackShiftYs(
            names.length,
            lineStep,
            partNameOffsetY,
          )
          const family = vexTextFontName(textId)
          names.forEach((name, i) => {
            const st = new StaveText(name, StaveModifierPosition.LEFT, {
              shiftX: 4,
              shiftY: shifts[i] ?? 0,
            })
            st.setFont(family, `${Math.max(8, Math.round(partNameFontPx))}px`)
            stave.addModifier(st)
          })
        }
      }
      staveRefs.push(stave)
      if (systemStart) {
        const c = clefSpec(staff.clef)
        if (c.annotation) stave.addClef(c.clef, undefined, c.annotation)
        else stave.addClef(c.clef)
        stave.addKeySignature(printedKey)
        if (mi === 0) stave.addTimeSignature(ts)
      } else if (drawKeySig) {
        stave.addKeySignature(printedKey)
      }
      // Final measure: terminal (thin + thick) barline.
      if (mi === measureCount - 1) {
        stave.setEndBarType(BarlineType.END)
      }
    }

    // System bracket + left bar at each system start.
    if (
      pl.x === leftPad &&
      staveRefs.length >= 2 &&
      assignment.staves[0]?.kind === 'upper'
    ) {
      factory.StaveConnector({
        topStave: staveRefs[0]!,
        bottomStave: staveRefs[1]!,
        type: 'bracket',
      })
      factory.StaveConnector({
        topStave: staveRefs[0]!,
        bottomStave: staveRefs[1]!,
        type: 'singleLeft',
      })
    }

    topStaves.push(staveRefs[0]!)
    placedByMeasure.push(placedHere)
    measures.push({
      measureIndex: mi,
      startTick,
      endTick,
      x: pl.x,
      y: pl.y,
      systemIndex: pl.systemIndex,
      width: thisWidth,
      // Filled after draw() once VexFlow has laid out the note area.
      noteStartX: pl.x,
      noteEndX: pl.x + thisWidth,
    })
  }

  // Keep both same-staff rests visible (VexFlow otherwise hides the lower one).
  withMultiVoiceRestsKeptVisible(() => {
    factory.draw()
  })
  const placedFlat = placedByMeasure.flat()
  // Straight lyric lanes under notes; HTML chord/expr overlays stay on top.
  // Fermatas hug stem tips — lift colliding above-staff syllables over them.
  const fermataTicks = (project.expressions ?? [])
    .filter((ex) => ex.kind === 'fermata')
    .map((ex) => ex.tick)
  const fermataAnchorsUnit = collectFermataAnchorsUnit(placedFlat, fermataTicks)
  const anchoredTicks = new Set(fermataAnchorsUnit.map((a) => a.tick))
  const avoidInkUnit = SHEET_FERMATA_MARK_HEIGHT_PX * SHEET_FERMATA_AVOID_INK_EM
  const fermataAvoid = [
    ...fermataAnchorsUnit.map((a) => fermataAvoidBoxUnit(a, avoidInkUnit)),
    ...fermataTicks
      .filter((tick) => !anchoredTicks.has(tick))
      .map((tick) => {
        const m =
          measures.find((g) => tick >= g.startTick && tick < g.endTick) ??
          measures.find((g) => tick === g.endTick) ??
          measures[measures.length - 1]
        if (!m) return null
        const span = Math.max(1, m.endTick - m.startTick)
        const u = (tick - m.startTick) / span
        const x = m.noteStartX + u * Math.max(1, m.noteEndX - m.noteStartX)
        const top = m.y - SHEET_FERMATA_ABOVE_STAFF_PX
        const halfW = 24
        return {
          left: x - halfW,
          right: x + halfW,
          top,
          bottom: top + avoidInkUnit,
        }
      })
      .filter((b): b is NonNullable<typeof b> => b != null),
  ]
  let lyricLaidOut: StraightLyricLaidOut[] = []
  if (straightLyrics) {
    lyricLaidOut = drawStraightLyricLanes(host, placedFlat, {
      fontPx: lyricFontPx,
      linePx,
      stemLength,
      fontFamily: vexTextFontName(textId),
      fontWeight: lyricWeightCss,
      weightStrokePx: lyricWeightStroke,
      offsets: lyricOffsets,
      partVisible: lyricPartOn,
      dodgeGapEm: opts.lyricDodgeGap ?? 1,
      maxBackshiftEm: opts.lyricBackshift ?? 1,
      markLayouts: opts.lyricMarkLayouts,
      sizeScale,
      avoidAboveStaff: fermataAvoid,
    })
  } else if (showLyrics) {
    applyAnnotationLyricWeightStyle(host, {
      fontPx: lyricFontPx,
      fontWeight: lyricWeightCss,
      weightStrokePx: lyricWeightStroke,
    })
  }
  const restLaidOut = collectRestLaidOut(placedFlat)
  drawMelodyHandoffLines(host, placedFlat, resolveMelodyPasses(project))
  if (showCrossoverMarks) {
    drawCrossoverMarks(host, placedFlat, staffCrossoverNoteIds(project.notes, project.parts))
  }
  stampSheetPartIdsOnNotes(placedFlat, createdTies)
  applySvgSizeScale(host, totalWidth, totalHeight, sizeScale)

  return {
    ...finishVexScoreGeometry({
      measures, pages, topStaves, placedByMeasure, sizeScale, totalWidth, totalHeight,
      pageMode, headerBandPx, scoreTopPad, leftPad, rightPad, topPad, bottomPad,
      systemBodyHeight, chordClearance, lengthTicks, systemCount,
    }),
    lyricLaidOut,
    restLaidOut,
    fermataAnchors: scaleFermataAnchors(fermataAnchorsUnit, sizeScale),
  }


}
