/**
 * Render Tag Studio sheet via VexFlow (Bravura) — continuous horizontal systems.
 */
import {
  BarlineType,
  Factory,
  StaveModifierPosition,
  StaveNote,
  StaveText,
  Voice,
  VexFlow,
  type Stave,
} from 'vexflow'
import {
  normalizeSheetMusicFont,
  normalizeSheetTextFont,
  vexMusicFontName,
  vexTextFontName,
} from '../sheetFonts'
import {
  SHEET_LYRIC_SIZE_DEFAULT,
  SHEET_PART_NAME_GAP_DEFAULT,
  SHEET_PART_NAME_GUTTER_DEFAULT,
  SHEET_PART_NAME_OFFSET_Y_DEFAULT,
  SHEET_PART_NAME_SIZE_DEFAULT,
  SHEET_STAFF_LINE_MAX,
  SHEET_STAFF_LINE_MIN,
  clampSheetFormat,
  normalizeSheetLyricWeight,
  sheetLyricSizePtToPx,
  sheetLyricWeightAnnotation,
  sheetLyricWeightCss,
  sheetLyricWeightStrokePx,
  sheetPartNameSizePtToPx,
} from '../sheetFormat'
import {
  SHEET_PAGE_GAP_PX,
  sheetPageHeightPx,
  sheetPageWidthPx,
} from '../sheetPage'
import { isRampStickyMarker, measureTicks } from '../tempoMap'
import { melodyPartAtTick, resolveMelodyPasses } from '../melodyPass'
import type {
  TagRollProject,
  TagRollSheetLayout,
  TagRollSheetMeasureSizing,
  TagRollSheetLyricWeight,
  TagRollSheetMusicFont,
  TagRollSheetStaveGap,
  TagRollSheetTextFont,
} from '../types'
import { TAG_ROLL_PPQ } from '../types'
import {
  SHEET_FIRST_MEASURE_CLEF_EXTRA_PX,
  SHEET_MEASURE_WIDTH_MIN,
  sheetMeasureWidthPx,
} from '../zoomFill'
import {
  estimateUnitChordClearancesForPlaces,
  type SheetChordDetectSegment,
} from '../sheetChordMarks'
import { stackSheetSystems } from '../sheetSystemStack'
import { assignSheetStaves } from './assignStaves'
import { sheetEngraveLengthTicks } from './engraveLength'
import { justifySheetSystems } from './justifySheetSystems'
import {
  contentSizedMeasureBodyPx,
  scaledEqualMeasureBodyPx,
} from './measureWidth'
import {
  noteOccupantsFromEvents,
  type RestOccupant,
} from './restPlacement'
import { buildSheetRhythm, type SheetRhythmEvent } from './rhythmLayout'
import { staffCrossoverNoteIds } from './sheetCrossover'
import {
  estimatePartNameGutterPx,
  partNameLineStepPx,
  partNameStackShiftYs,
} from './sheetPartNames'
import {
  applyAnnotationLyricWeightStyle,
  drawStraightLyricLanes,
  sheetLyricSystemPads,
  staveGapSpaces,
  straightLyricStaveGapExtra,
  type StraightLyricLaidOut,
} from './sheetLyricLanes'
import {
  SHEET_FERMATA_ABOVE_STAFF_PX,
  SHEET_FERMATA_AVOID_INK_EM,
  SHEET_FERMATA_MARK_HEIGHT_PX,
  type SheetFermataAnchor,
} from '../sheetChordMarks'
import {
  collectFermataAnchorsUnit,
  fermataAvoidBoxUnit,
  scaleFermataAnchors,
} from './sheetFermataAnchors'
import type { SheetMarkLayoutOffset } from '../sheetMarkLayout'
import {
  collectRestLaidOut,
  type RestLaidOut,
  type SheetRestLayout,
} from '../sheetRestMarks'
import { beamNotes, clefSpec, eventsInMeasure } from './vexScoreEngrave'
import {
  resolveSheetPickupStartTick,
  sheetMeasureTickRange,
} from '../sheetPickup'
import { finishVexScoreGeometry } from './vexScoreGeometry'
import {
  type SheetTieAnchor,
  type SheetTieCreated,
} from './sheetRhythmMarks'
import { withMultiVoiceRestsKeptVisible } from './sheetMultiVoiceRests'
import { clampSheetStemLength } from './sheetStemLength'
import {
  applySvgSizeScale,
  drawCrossoverMarks,
  drawMelodyHandoffLines,
  stampSheetPartIdsOnNotes,
} from './sheetScoreOverlays'
import { SHEET_RAMP_BAND } from './types'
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

export type VexScoreMeasureGeom = {
  measureIndex: number
  startTick: number
  endTick: number
  /** Left edge of the measure system (includes clef gutter on m0). */
  x: number
  /** Top of this measure's system (0 for single-system layouts). */
  y: number
  width: number
  systemIndex: number
  /** Left edge of the engraved note area (after clef / time / key). */
  noteStartX: number
  /** Right edge of the engraved note area (before barline padding). */
  noteEndX: number
}

export type VexScorePageGeom = {
  /** 0-based page index. */
  index: number
  /** Top Y of this page frame in the canvas. */
  y: number
  /** Page frame width (px). */
  width: number
  /** Page frame height (px). */
  height: number
}

export type VexScoreLayoutResult = {
  width: number
  height: number
  /** Y offset where the top staff begins (below expression band). */
  contentOriginY: number
  /** Content x of tick 0 (after left padding). */
  contentOriginX: number
  /** Approximate height of one system row (for page playhead). */
  systemBodyHeight: number
  /**
   * Unified Size factor applied as true SVG scale (notes, stems, barlines, clefs…).
   * HTML overlays (title, expressions) should use the same factor.
   */
  sizeScale: number
  /** Applied page/strip margins in px (authoritative inch→dpi conversion). */
  marginsPx: {
    left: number
    right: number
    top: number
    bottom: number
  }
  measures: VexScoreMeasureGeom[]
  /** Screen px above each system's staff top used by chord marks (rit. / accel. stack above). */
  chordClearanceBySystem: number[]
  /** Page frames (empty when continuous). */
  pages: VexScorePageGeom[]
  /** Map musical tick → x in the rendered SVG content. */
  tickToX: (tick: number) => number
  /** Map musical tick → content point (page layout uses y). */
  tickToPoint: (tick: number) => { x: number; y: number }
  /**
   * Straight-lane syllables in unit space (pre–size scale), for Edit-layout
   * hit targets. Empty when lyrics off or annotation mode.
   */
  lyricLaidOut: StraightLyricLaidOut[]
  /** Rests in unit space (pre–SVG size scale) for Edit-layout hit targets. */
  restLaidOut: RestLaidOut[]
  /**
   * Fermata stem tip anchors in paint space (matches tickToPoint scale).
   * Overlay top = stemTopY − hairline; x centers on the note.
   */
  fermataAnchors: SheetFermataAnchor[]
  /** Inverse hit-test for playhead scrub. */
  pointToTick: (x: number, y: number) => number
}

let fontsKey: string | null = null
let fontsReady: Promise<void> | null = null

export function ensureVexFonts(music = 'Bravura', text = 'Academico'): Promise<void> {
  const key = `${music}|${text}`
  if (fontsReady && fontsKey === key) return fontsReady
  fontsKey = key
  fontsReady = (async () => {
    const { configureSheetFontHost, ensureSheetTextCssFontFaces } = await import(
      '../sheetFontAssets'
    )
    const { sheetTextFontIdFromVexName } = await import('../sheetFonts')
    configureSheetFontHost()
    // happy-dom / some test envs lack FontFace — still set module fonts.
    if (typeof FontFace !== 'undefined') {
      await VexFlow.loadFonts(music, text)
      // HTML overlays + lyric weight need Format text faces as CSS FontFaces.
      await ensureSheetTextCssFontFaces(sheetTextFontIdFromVexName(text))
    }
    VexFlow.setFonts(music, text)
  })()
  return fontsReady
}

/**
 * Extra air between packed systems at System rows = 100%.
 * Slider maps 0% → near-flush, 100% → this pack, 300% → much wider.
 */
const SYSTEM_GAP_PX = 10
/** Comfortable stem/ledger room under the bottom staff at 100% (staff-spaces). */
const SYSTEM_BELOW_STEM_SPACES = 5
/** Near-overlap stem room at System rows = 0% (staff-spaces). */
const SYSTEM_BELOW_STEM_SPACES_MIN = 1.25
const LYRIC_OFFSET_GAP_SPACES = 0.45
/**
 * Extra top-to-top staff-spaces when lyrics are on. Formerly VexFlow
 * `spaceBelow` (4, or 5 with straight lanes). Kept in `spaceBetweenStaves`
 * so toggling lyrics off cannot collapse the grand staff by zeroing
 * spaceBelow while also switching to a smaller preset.
 */
const LYRIC_STAVE_GAP_PAD = 4
const LYRIC_STAVE_GAP_PAD_STRAIGHT = 5

/**
 * Render the project as a VexFlow score into `host`.
 * Clears previous children of `host`.
 */
export async function renderVexSheetScore(opts: {
  host: HTMLElement
  project: TagRollProject
  /** Approximate pixels per quarter — scales measure widths. */
  pxPerBeat: number
  showLyrics?: boolean
  /** Straight per-part lyric lanes (default on when lyrics shown). */
  straightLyrics?: boolean
  /** continuous | page (default continuous). */
  sheetLayout?: TagRollSheetLayout
  /** equal | dynamic measure widths (default equal). */
  measureSizing?: TagRollSheetMeasureSizing
  /** Page layout: stretch each system to the margins (default on). */
  fullJustify?: boolean
  /** Page width in inches (page layout). */
  pageWidthIn?: number
  /** Page height in inches (page layout). */
  pageHeightIn?: number
  /** CSS px per inch for page frames (default 96). */
  pageDpi?: number
  /** @deprecated Prefer pageWidthIn — kept for tests that pass viewportWidth. */
  viewportWidth?: number
  /** Outline melody / roles (default true). */
  noteColors?: boolean
  /** Mark same-staff crossings (lead>tenor, bass>bari) with × (default on). */
  showCrossoverMarks?: boolean
  /** Grand-staff spacing (default normal). */
  staveGap?: TagRollSheetStaveGap
  /** Global measure-width multiplier (default 1). */
  measureScale?: number
  /** Per-onset spacing for dynamic sizing (default 1). */
  noteSpacing?: number
  /** Equal sizing: beat-proportional width stretch. */
  beatStretch?: number
  /** Fine multiplier on stave gap preset. */
  staveGapFine?: number
  /** Page layout: system gap multiplier. */
  systemGap?: number
  /** Expression band above staves (legacy multiplier; prefer marginTopIn). */
  topMargin?: number
  /** Lyric font size in typographic points. */
  lyricSize?: number
  /** Lyric font weight. */
  lyricWeight?: TagRollSheetLyricWeight
  /** Straight-lane overlap dodge gap (em multiple). */
  lyricDodgeGap?: number
  /** Max left syllable nudge before stacking (em). */
  lyricBackshift?: number
  /** Per-part lyric nudges (textLine units). Missing part visibility = shown. */
  lyricOffsets?: Readonly<Record<string, number>>
  lyricPartVisible?: Readonly<Record<string, boolean>>
  /** Per-onset lyric dx/dy (layout px). */
  lyricMarkLayouts?: Readonly<Record<string, SheetMarkLayoutOffset>>
  /** Per-rest absolute staff degree overrides. */
  restLayouts?: Readonly<Record<string, SheetRestLayout>>
  /** @deprecated Prefer marginLeftIn / marginRightIn. */
  paddingScale?: number
  /** Minimum measure width floor multiplier. */
  minBarWidth?: number
  /** Clef / key / time gutter multiplier. */
  clefGutter?: number
  /** Equal sizing time→width multiplier. */
  timeFactor?: number
  /** @deprecated Prefer marginBottomIn. */
  bottomMargin?: number
  musicFont?: TagRollSheetMusicFont
  textFont?: TagRollSheetTextFont
  /** Staff line thickness multiplier (default 1). */
  staffLineWeight?: number
  /** Stem length multiplier (default 1). */
  stemLength?: number
  /** Part names (default false). */
  showPartNames?: boolean
  /** Part-name font size in points. */
  partNameSize?: number
  /** Stack gap between names on one staff (× em). */
  partNameGap?: number
  /** Vertical nudge for the part-name stack (px). */
  partNameOffsetY?: number
  /** Scale of auto left gutter for part names. */
  partNameGutter?: number
  /**
   * Extra top band on page 1 for title / credits HTML.
   * Systems begin below this so metadata sits on the page, not above it.
   */
  headerBandPx?: number
  /** Margins in inches (inside page / around continuous strip). */
  marginLeftIn?: number
  marginRightIn?: number
  marginTopIn?: number
  marginBottomIn?: number
  /** Music notation scale (staff line spacing / glyphs). */
  engravingScale?: number
  /** Overall score content scale inside margins. */
  scoreScale?: number
  /** Detected chord segments for sheet chord clearance (viewport / export). */
  chordDetectSegments?: readonly SheetChordDetectSegment[]
  /** Include Sketch+Detected whenever data exists (tests only; print honors toggles). */
  chordForceInclude?: boolean
}): Promise<VexScoreLayoutResult> {
  const musicId = normalizeSheetMusicFont(opts.musicFont)
  const textId = normalizeSheetTextFont(opts.textFont)
  await ensureVexFonts(vexMusicFontName(musicId), vexTextFontName(textId))
  const { host, project, pxPerBeat } = opts
  const showLyrics = opts.showLyrics !== false
  const straightLyrics = showLyrics && opts.straightLyrics !== false
  const noteColors = opts.noteColors === true
  const showCrossoverMarks = opts.showCrossoverMarks !== false
  const staveGapPref: TagRollSheetStaveGap =
    opts.staveGap === 'tight' || opts.staveGap === 'wide' ? opts.staveGap : 'normal'
  const measureScale = opts.measureScale ?? 1
  const noteSpacing = opts.noteSpacing ?? 1
  const beatStretch = opts.beatStretch ?? 1
  const staveGapFine = opts.staveGapFine ?? 1
  const systemGapScale = opts.systemGap ?? 1
  // One proportional Size — store keeps Score + Notation locked.
  // Layout + VexFlow draw in unit engraving space; SVG viewBox applies true scale
  // so noteheads/clefs/barlines/stems grow with staves (not just line spacing).
  const sizeScale = Math.max(
    0.4,
    opts.scoreScale ?? opts.engravingScale ?? 1,
  )
  const lyricFontPx = sheetLyricSizePtToPx(opts.lyricSize ?? SHEET_LYRIC_SIZE_DEFAULT)
  const lyricWeight = normalizeSheetLyricWeight(opts.lyricWeight)
  const lyricWeightCss = sheetLyricWeightCss(lyricWeight)
  const lyricWeightAnn = sheetLyricWeightAnnotation(lyricWeight)
  const lyricWeightStroke = sheetLyricWeightStrokePx(lyricWeight, lyricFontPx)
  const lyricOffsets = opts.lyricOffsets ?? {}
  const lyricPartVisible = opts.lyricPartVisible ?? {}
  const lyricPartOn = (partId: string) => lyricPartVisible[partId] !== false
  const maxLyricOffset = Object.entries(lyricOffsets).reduce((m, [id, v]) => {
    if (!lyricPartOn(id) || typeof v !== 'number') return m
    return Math.max(m, v)
  }, 0)
  const minBarPx = Math.round(SHEET_MEASURE_WIDTH_MIN * (opts.minBarWidth ?? 1))
  const timeFactor = opts.timeFactor ?? 1
  const staffLineWidth = clampSheetFormat(
    opts.staffLineWeight,
    SHEET_STAFF_LINE_MIN,
    SHEET_STAFF_LINE_MAX,
    1,
  )
  const stemLength = clampSheetStemLength(opts.stemLength, 1)
  const showPartNames = opts.showPartNames === true
  const partNameFontPx = sheetPartNameSizePtToPx(
    opts.partNameSize ?? SHEET_PART_NAME_SIZE_DEFAULT,
  )
  const partNameGapEm = opts.partNameGap ?? SHEET_PART_NAME_GAP_DEFAULT
  const partNameOffsetY =
    opts.partNameOffsetY ?? SHEET_PART_NAME_OFFSET_Y_DEFAULT
  const partNameGutterScale =
    opts.partNameGutter ?? SHEET_PART_NAME_GUTTER_DEFAULT
  const headerBandScreen = Math.max(0, Math.round(opts.headerBandPx ?? 0))
  const sheetLayout: TagRollSheetLayout =
    opts.sheetLayout === 'page' ? 'page' : 'continuous'
  const measureSizing: TagRollSheetMeasureSizing =
    opts.measureSizing === 'dynamic' ? 'dynamic' : 'equal'
  const fullJustify = opts.fullJustify !== false
  const pageDpi = opts.pageDpi ?? 96
  const pageWScreen = sheetPageWidthPx(opts.pageWidthIn ?? 8.5, pageDpi)
  const pageHScreen = sheetPageHeightPx(opts.pageHeightIn ?? 11, pageDpi)
  // Unit-space page / margins: inch margins stay fixed on screen after viewBox scale.
  const pageW = pageWScreen / sizeScale
  const pageH = pageHScreen / sizeScale
  const headerBandPx = headerBandScreen / sizeScale
  /** Staff-line distance in unit px — VexFlow default; display scale via viewBox. */
  const linePx = 10
  const inchesToPxScreen = (inches: number) => Math.max(0, Math.round(inches * pageDpi))
  const inchesToPx = (inches: number) => inchesToPxScreen(inches) / sizeScale
  const rightPad = inchesToPx(opts.marginRightIn ?? 0.3)
  const topPad = inchesToPx(opts.marginTopIn ?? 0.3)
  const bottomPad = inchesToPx(opts.marginBottomIn ?? 0.3)
  const clefExtraPx = Math.round(
    SHEET_FIRST_MEASURE_CLEF_EXTRA_PX * (opts.clefGutter ?? 1),
  )
  // Keep inter-page gap constant in screen px.
  const pageGapPx = SHEET_PAGE_GAP_PX / sizeScale
  // Tests may pass viewportWidth as an override for the line budget (screen px).
  const lineBudgetOverride =
    typeof opts.viewportWidth === 'number' && opts.viewportWidth > 0
      ? opts.viewportWidth / sizeScale
      : null
  host.replaceChildren()

  const ppq = project.ppq || TAG_ROLL_PPQ
  const mLen = measureTicks(project.timeSignature, ppq)
  // Drop trailing empty measures past the last note / mark (keep ≥1 measure).
  const lengthTicks = sheetEngraveLengthTicks(project, mLen)
  const measureCount = Math.max(1, Math.ceil(lengthTicks / mLen))

  const assignment = assignSheetStaves(project.parts, project.clefFamily, {
    melodyPartId: project.view.melodyPartId,
    notes: project.notes,
  })
  // Extra gutter sized from label width + font so LEFT StaveText isn't clipped.
  const partNameGutter = showPartNames
    ? estimatePartNameGutterPx(
        assignment.staves.map((s) => s.labels),
        partNameFontPx,
        partNameGutterScale,
      )
    : 0
  const leftPad = inchesToPx(opts.marginLeftIn ?? 0.3) + partNameGutter
  const abovePartIds =
    assignment.staves[0]?.voices.filter((v) => v.voice === 1).map((v) => v.partId) ?? []
  const { exprHeadroom, staffTailPad } = sheetLyricSystemPads({
    straightLyrics, lyricFontPx, lyricOffsets, abovePartIds, lyricPartOn,
    topMargin: opts.topMargin, bottomMargin: opts.bottomMargin, stemLength, linePx,
  })
  const scoreTopPad = topPad + exprHeadroom
  const events = buildSheetRhythm({
    assignment,
    notes: project.notes,
    lengthTicks,
    timeSignature: project.timeSignature,
    ppq,
    tuplets: project.tuplets,
    melodyPartAt: (tick) => melodyPartAtTick(project, tick),
  })
  const ts = `${project.timeSignature.numerator}/${project.timeSignature.denominator}`
  const beatsPerMeasure = mLen / ppq

  const staveCount = Math.max(1, assignment.staves.length)
  const baseStaveGap = staveGapSpaces(staveGapPref, showLyrics, staveGapFine)
  const staveGap =
    baseStaveGap +
    (showLyrics ? maxLyricOffset * LYRIC_OFFSET_GAP_SPACES : 0) +
    (straightLyrics
      ? straightLyricStaveGapExtra(lyricFontPx, linePx, stemLength, baseStaveGap)
      : 0) +
    (showLyrics
      ? straightLyrics
        ? LYRIC_STAVE_GAP_PAD_STRAIGHT
        : LYRIC_STAVE_GAP_PAD
      : 0)
  // VexFlow System.format advances `spaceBelow` then `spaceBetweenStaves` after
  // each stave (including the last). We keep spaceBelow at 0 so staveGap alone
  // is the true top-to-top. Stems/ledgers still hang below the bottom staff.
  // System rows: 100% = comfortable body + SYSTEM_GAP_PX; 0% ≈ flush; >100% widens hard.
  const staffStackHeight =
    Math.max(0, staveCount - 1) * staveGap * linePx + 4 * linePx
  const vexTrailingGapPx = staveGap * linePx
  const belowStaffPx = Math.max(
    staffTailPad,
    Math.round(SYSTEM_BELOW_STEM_SPACES * linePx * stemLength),
  )
  const body100 = staffStackHeight + belowStaffPx + vexTrailingGapPx
  const contentFloor =
    staffStackHeight +
    Math.max(
      // Lyrics still need their tail when packing toward 0%.
      showLyrics ? staffTailPad : 0,
      Math.round(SYSTEM_BELOW_STEM_SPACES_MIN * linePx * stemLength),
    )
  const gapScale = Math.max(0, systemGapScale)
  const bodyComfort = Math.max(0, body100 - contentFloor)
  const systemBodyHeight = Math.round(
    contentFloor + bodyComfort * Math.min(1, gapScale),
  )
  // Below 100%: shrink the small base gap. Above 100%: also expand the comfort pad
  // that 100% reserved inside the body, so 300% is clearly much wider.
  const systemGapPx = Math.round(
    gapScale <= 1
      ? SYSTEM_GAP_PX * gapScale
      : SYSTEM_GAP_PX * gapScale + (gapScale - 1) * bodyComfort,
  )
  const equalBody = scaledEqualMeasureBodyPx(
    sheetMeasureWidthPx(pxPerBeat, project.timeSignature, ppq) * timeFactor * beatStretch,
    measureScale,
    minBarPx,
  )
  const pickupStartTick = resolveSheetPickupStartTick(project, mLen)

  /** Base body widths (no clef gutter) — clef extra applied at system starts. */
  const measureBodies: number[] = []
  for (let mi = 0; mi < measureCount; mi++) {
    const { startTick, endTick } = sheetMeasureTickRange(
      mi,
      mLen,
      lengthTicks,
      pickupStartTick,
    )
    const inMeas = eventsInMeasure(events, startTick, endTick)
    const beatsHere =
      Math.max(1e-6, endTick - startTick) / ppq || beatsPerMeasure
    // Scale equal-body bars by pickup length so anacrusis isn't full-width.
    // Floor must scale too — a full-bar minBarPx would cancel the pickup shrink.
    const beatFrac = beatsHere / Math.max(1e-6, beatsPerMeasure)
    let body = equalBody
    let minBody = minBarPx
    if (mi === 0 && pickupStartTick > 0) {
      minBody = Math.max(12, Math.round(minBarPx * beatFrac))
      body = Math.max(minBody, Math.round(equalBody * beatFrac))
    }
    if (measureSizing === 'dynamic') {
      const onsetCount = new Set(
        inMeas.filter((e) => e.concertMidi != null).map((e) => e.startTick),
      ).size
      body = contentSizedMeasureBodyPx({
        onsetCount,
        beatsInMeasure: beatsHere,
        pxPerBeat,
        equalReferencePx: equalBody,
        measureScale,
        noteSpacing,
        minMeasureWidth: minBody,
      })
    }
    measureBodies.push(body)
  }

  type Place = {
    mi: number
    x: number
    y: number
    systemIndex: number
    pageIndex: number
    width: number
  }
  const places: Place[] = []
  const pageMode = sheetLayout === 'page'
  const contentWidth = pageMode
    ? Math.max(
        measureBodies[0]! + clefExtraPx + leftPad + rightPad,
        lineBudgetOverride ?? pageW,
      )
    : Number.POSITIVE_INFINITY
  /** Usable height for systems on a page (after title band + top/bottom margins). */
  const pageSystemBudget = (pi: number) => {
    if (!pageMode) return Number.POSITIVE_INFINITY
    const header = pi === 0 ? headerBandPx : 0
    return Math.max(
      systemBodyHeight,
      pageH - header - scoreTopPad - bottomPad,
    )
  }

  // Width-wrap into systems first; page breaks come after chord clearance.
  let curX = leftPad
  let systemIndex = 0
  let maxRight = leftPad
  for (let mi = 0; mi < measureCount; mi++) {
    let w = measureBodies[mi]!
    const atSystemStart = curX === leftPad
    if (
      pageMode &&
      !atSystemStart &&
      curX + w + rightPad > contentWidth
    ) {
      systemIndex += 1
      curX = leftPad
      w += clefExtraPx
    } else if (atSystemStart) {
      w += clefExtraPx
    }
    places.push({ mi, x: curX, y: 0, systemIndex, pageIndex: 0, width: w })
    curX += w
    maxRight = Math.max(maxRight, curX)
  }

  if (pageMode) {
    justifySheetSystems(places, {
      enabled: fullJustify,
      leftPad,
      targetInnerWidth: Math.max(1, contentWidth - leftPad - rightPad),
    })
    maxRight = places.reduce((m, p) => Math.max(m, p.x + p.width), leftPad)
  }

  const pageTopPad = (pi: number) =>
    (pi === 0 ? headerBandPx : 0) + scoreTopPad
  const chordClearance = estimateUnitChordClearancesForPlaces(project, places, {
    measureTicks: mLen,
    lengthTicks,
    sizeScale,
    detectSegments: opts.chordDetectSegments,
    forceInclude: opts.chordForceInclude,
  })
  // Expr / rit / tempo sit between staff (and lyrics) and chords. Chord clearance
  // already includes that lane when chords are present; still reserve a floor when
  // a system has marks but little/no chord headroom.
  const systemOfTick = (tick: number): number => {
    const mi = Math.min(measureCount - 1, Math.max(0, Math.floor(tick / mLen)))
    return places.find((p) => p.mi === mi)?.systemIndex ?? 0
  }
  const exprSystems = new Set<number>()
  for (const ex of project.expressions ?? []) {
    if (ex.kind === 'rit' || ex.kind === 'accel') {
      exprSystems.add(systemOfTick(ex.startTick))
    } else if (ex.kind === 'fermata') {
      exprSystems.add(systemOfTick(ex.tick))
    }
  }
  for (const m of project.tempoMarkers ?? []) {
    if (isRampStickyMarker(m.id)) continue
    exprSystems.add(systemOfTick(m.tick))
  }
  const systemCountForClearance = Math.max(
    chordClearance.length,
    ...[...exprSystems].map((si) => si + 1),
    1,
  )
  const rampBandScale = Math.max(
    0.5,
    Math.min(2.5, project.view.sheetRampBandScale ?? 1),
  )
  const exprLift = Math.max(0, -(project.view.sheetExprOffsetY ?? 0)) / Math.max(1e-6, sizeScale)
  const exprBandFloor = SHEET_RAMP_BAND * rampBandScale
  const systemClearance = Array.from({ length: systemCountForClearance }, (_, si) =>
    Math.max(chordClearance[si] ?? 0, exprSystems.has(si) ? exprBandFloor : 0) +
      exprLift,
  )
  stackSheetSystems(places, {
    systemBodyHeight,
    baseSystemGap: systemGapPx,
    chordClearanceBySystem: systemClearance,
    existingTopHeadroom: exprHeadroom,
    pageMode,
    pageSystemBudget,
    pageContentTopY: (pi) => pi * (pageH + pageGapPx) + pageTopPad(pi),
    continuousOriginY: headerBandPx + scoreTopPad,
  })

  const pageCount = (places[places.length - 1]?.pageIndex ?? 0) + 1
  const pages: VexScorePageGeom[] = []
  if (pageMode) {
    for (let pi = 0; pi < pageCount; pi++) {
      pages.push({
        index: pi,
        y: pi * (pageH + pageGapPx),
        width: pageW,
        height: pageH,
      })
    }
  }

  const systemCount = (places[places.length - 1]?.systemIndex ?? 0) + 1
  const yCursor = places.reduce((max, pl) => Math.max(max, pl.y), 0)
  const totalWidth = pageMode ? pageW : Math.ceil(maxRight + rightPad)
  const totalHeight = pageMode
    ? Math.ceil(pages[pageCount - 1]!.y + pageH)
    : Math.ceil(yCursor + systemBodyHeight + bottomPad)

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
