import { computed, nextTick, watch } from 'vue'
import {
  BARBERSHOP_CHORDS,
  leadRoleInChord,
  pcName,
} from '../lib/tagRoll/harmonizer/chords'
import {
  optionKey,
  type HarmonizeChordOption,
} from '../lib/tagRoll/harmonizer/chordPickOptions'
import {
  emptyWalkMoments,
  listWalkMoments,
  nextEmptyWalkMoment,
  stepWalkMoment,
  walkIndex,
  walkPosition,
  type WalkMoment,
} from '../lib/tagRoll/chordWalkMoments'
import { authoritativeSketch } from '../lib/tagRoll/harmonySketch'
import { measureTicks } from '../lib/tagRoll/tempoMap'
import { TAG_ROLL_PPQ, type TagRollNote, type TagRollProject } from '../lib/tagRoll/types'
import type { ChordAnalysisSegment } from '../domain/arranging/chordAnalysisBar'
import type { ChordWalkAction } from '../lib/arranging/chordWalkKeys'

/** The slice of the tag-roll store the walk touches (keeps tests light). */
export interface ChordsWalkStore {
  current: TagRollProject | null | undefined
  selectedSketchSpanIds: readonly string[]
  selectSketchSpans(ids: string[]): void
  selectNote(id: string | null): void
  setPlayheadTick(tick: number): void
}

/** Dock-owned state and actions the keyboard walk drives. */
export interface ChordsWalkHost {
  store: ChordsWalkStore
  /** Hear on arrival (pref) — read each step so toggles apply immediately. */
  hearOnArrival: () => boolean
  detected: () => readonly ChordAnalysisSegment[]
  /** Where the dock is editing now (inspect start, selected note, playhead…). */
  editTick: () => number
  melodyNotes: () => readonly TagRollNote[]
  leadMidi: () => number | null
  melodyFilter: () => boolean
  /** Chord shown in the dock (Sketch / Detected seed / pick), or null. */
  picked: () => { rootPc: number; rootOffset: number; chordId: string | null }
  tonality: () => number
  hasApplyTarget: () => boolean
  /** Write the picked chord (no auto-advance — the walk moves itself). */
  commit: () => void
  select: (opt: HarmonizeChordOption) => void
  primaryOptions: () => readonly HarmonizeChordOption[]
  selectedKey: () => string | null
  clearPick: () => void
  /** Brief hear of the picked chord. */
  hear: () => void
  busy: () => boolean
  /** Drop the L/R inspect range so the walk cursor does not force Sketch write mode. */
  releaseInspect: () => void
  adoptDetected: () => void
}


export function formatWalkDockStatus(
  pos: { index: number; total: number; current: WalkMoment | null; empty: number },
  opts: { measureTicks: number; preferFlats: boolean },
): { status: string; chordLabel: string; empty: number } {
  const cur = pos.current
  const measure =
    cur && opts.measureTicks > 0
      ? Math.floor(cur.startTick / opts.measureTicks) + 1
      : null
  const status =
    !pos.total
      ? 'No chord moments yet'
      : cur
        ? `Chord ${pos.index + 1} / ${pos.total}${measure != null ? ` · m.${measure}` : ''}`
        : `${pos.total} chord moments`
  const kind =
    !cur ? '' : cur.kind === 'sketch' ? 'Sketch' : cur.kind === 'detected' ? 'Detected' : 'No chord'
  const chordLabel = cur ? `${walkMomentLabel(cur, opts.preferFlats)} · ${kind}` : ''
  return { status, chordLabel, empty: pos.empty }
}

export function walkMomentLabel(m: WalkMoment, preferFlats: boolean): string {
  if (m.kind === 'gap' || m.rootPc == null) return '—'
  const notation = BARBERSHOP_CHORDS.find((c) => c.id === m.quality)?.notation ?? ''
  return `${pcName(m.rootPc, preferFlats)}${notation}`
}

function optionFor(rootPc: number, chordId: string, tonality: number): HarmonizeChordOption {
  const rootOffset = (((rootPc - tonality) % 12) + 12) % 12
  return {
    rootOffset,
    rootPc: ((rootPc % 12) + 12) % 12,
    chordId,
    name: '',
    roman: '',
    romanPrimary: '',
    validForLead: true,
    diatonicRoot: true,
  }
}

/**
 * Chords dock keyboard walk: step chord moments (Sketch / Detected / bare melody),
 * apply + advance, and tweak the pick (list, root, quality, ditto) without the mouse.
 */
export function useChordsWalk(host: ChordsWalkHost) {
  const { store } = host
  let arrivalSession = 0

  const moments = computed((): WalkMoment[] => {
    const p = store.current
    if (!p) return []
    return listWalkMoments({
      sketch: authoritativeSketch(p.harmonySketch ?? []),
      detected: host.detected(),
      melody: host.melodyNotes(),
    })
  })

  /** Changes whenever a locked Sketch chord is added, removed or edited (undo/redo too). */
  const sketchFingerprint = computed((): string =>
    authoritativeSketch(store.current?.harmonySketch ?? [])
      .map((s) => `${s.id}:${s.startTick}-${s.endTick}:${s.rootPc}:${s.quality}`)
      .join('|'),
  )

  function origin(): { tick: number; id: string | null } {
    return { tick: host.editTick(), id: store.selectedSketchSpanIds[0] ?? null }
  }

  const position = computed(() => {
    // Re-evaluates with selection / inspect changes via editTick + selected ids.
    const list = moments.value
    return { ...walkPosition(list, origin()), empty: emptyWalkMoments(list).length }
  })

  function noteFor(m: WalkMoment): TagRollNote | null {
    const notes = host.melodyNotes()
    return (
      notes.find((n) => n.startTick < m.endTick && n.startTick + n.durationTicks > m.startTick) ??
      notes.find((n) => n.startTick >= m.startTick) ??
      null
    )
  }

  async function hearArrival(session: number): Promise<void> {
    // goTo clears the pick; wait for the panel to reseed from Sketch / Detected.
    await nextTick()
    if (!host.picked().chordId) {
      await new Promise<void>((resolve) => {
        const timer = setTimeout(() => {
          stop()
          resolve()
        }, 200)
        const stop = watch(
          () => host.picked().chordId,
          (id) => {
            if (!id) return
            clearTimeout(timer)
            stop()
            resolve()
          },
        )
      })
    }
    await nextTick()
    if (host.busy()) {
      await new Promise<void>((resolve) => {
        const timer = setTimeout(() => {
          stop()
          resolve()
        }, 1500)
        const stop = watch(
          () => host.busy(),
          (b) => {
            if (b) return
            clearTimeout(timer)
            stop()
            resolve()
          },
        )
      })
    }
    if (session !== arrivalSession) return
    if (!host.picked().chordId) return
    host.hear()
  }

  function goTo(m: WalkMoment, opts?: { hear?: boolean }): void {
    // Sketch spans keep Sketch write depth; Detected / gaps clear the span selection
    // so Stack stays available. Never set an inspect range — that alone forced Sketch.
    store.selectSketchSpans(m.spanId ? [m.spanId] : [])
    store.setPlayheadTick(m.startTick)
    const note = m.noteId ? (host.melodyNotes().find((n) => n.id === m.noteId) ?? null) : noteFor(m)
    store.selectNote(note ? note.id : null)
    host.clearPick()
    host.releaseInspect()
    arrivalSession += 1
    if (opts?.hear !== false && host.hearOnArrival()) void hearArrival(arrivalSession)
  }

  /** Alt+←/→ / Shift+Tab: neighbouring moment, never writes. */
  function stepMoment(dir: -1 | 1): boolean {
    const next = stepWalkMoment(moments.value, origin(), dir)
    if (!next) return false
    goTo(next)
    return true
  }

  /** Tab: write the picked chord (promoting a Detected seed), then go to the next moment. */
  function applyAndNext(): void {
    const cur = position.value.current
    const from = { tick: cur?.startTick ?? host.editTick(), id: cur?.id ?? origin().id }
    if (host.picked().chordId && host.hasApplyTarget()) host.commit()
    const next = stepWalkMoment(moments.value, from, 1)
    if (next) goTo(next)
  }

  /** Auto-advance after Apply: move on from wherever the write landed. */
  function advanceAfterApply(from: { tick: number; id: string | null }): void {
    const next = stepWalkMoment(moments.value, from, 1)
    if (next) goTo(next)
  }

  /** Shift+←/→: jump to the first moment of the previous / next measure. */
  function stepMeasure(dir: -1 | 1): boolean {
    const p = store.current
    if (!p) return false
    const mt = measureTicks(p.timeSignature, p.ppq || TAG_ROLL_PPQ)
    const list = moments.value
    if (!list.length || mt <= 0) return false
    const cur = position.value.current
    const tick = cur?.startTick ?? host.editTick()
    const measureStart = Math.floor(tick / mt) * mt
    let target: WalkMoment | undefined
    if (dir > 0) {
      target = list.find((m) => m.startTick >= measureStart + mt)
    } else {
      const bound = tick > measureStart ? measureStart : measureStart - mt
      target = list.find((m) => m.startTick >= bound && m.startTick < bound + mt)
      if (!target && bound > 0) {
        target = [...list].reverse().find((m) => m.startTick < bound)
      }
    }
    if (!target || target === cur) return false
    goTo(target, { hear: false })
    return true
  }

  /** Q: next moment that still has no Sketch chord. */
  function nextGap(): boolean {
    const next = nextEmptyWalkMoment(moments.value, origin())
    if (!next) return false
    goTo(next)
    return true
  }

  /** ↑ / ↓ without Coach: cycle the dock's (melody-filtered) chord list. */
  function cycleChord(dir: -1 | 1): boolean {
    const list = host.primaryOptions()
    if (!list.length) return false
    const key = host.selectedKey()
    let idx = key ? list.findIndex((o) => optionKey(o) === key) : -1
    if (idx < 0) idx = dir > 0 ? -1 : 0
    host.select(list[(idx + dir + list.length) % list.length]!)
    host.hear()
    return true
  }

  /** + / -: transpose the picked chord a semitone, keeping its quality. */
  function nudgeRoot(dir: -1 | 1): boolean {
    const cur = host.picked()
    if (!cur.chordId) return false
    host.select(optionFor(cur.rootPc + dir, cur.chordId, host.tonality()))
    host.hear()
    return true
  }

  /** ; / ': previous / next quality on the same root (lead-compatible when the filter is on). */
  function cycleQuality(dir: -1 | 1): boolean {
    const cur = host.picked()
    if (!cur.chordId) return false
    const lead = host.leadMidi()
    const ids = BARBERSHOP_CHORDS.filter(
      (c) =>
        c.id === cur.chordId ||
        !host.melodyFilter() ||
        lead == null ||
        leadRoleInChord(c, cur.rootPc, lead) != null,
    ).map((c) => c.id)
    const idx = ids.indexOf(cur.chordId)
    if (ids.length < 2 || idx < 0) return false
    host.select(optionFor(cur.rootPc, ids[(idx + dir + ids.length) % ids.length]!, host.tonality()))
    host.hear()
    return true
  }

  /** D: pick the previous Sketch chord again for this moment. */
  function ditto(): boolean {
    const list = moments.value
    const idx = walkIndex(list, origin())
    const before = idx >= 0 ? list.slice(0, idx) : list.filter((m) => m.startTick < host.editTick())
    const prev = [...before].reverse().find((m) => m.kind === 'sketch' && m.rootPc != null)
    if (!prev || prev.rootPc == null) return false
    const chordId = BARBERSHOP_CHORDS.some((c) => c.id === prev.quality) ? prev.quality! : 'major'
    host.select(optionFor(prev.rootPc, chordId, host.tonality()))
    host.hear()
    return true
  }

  /** Route a Chords-dock keymap action; false when it is not a moment-walk action. */
  function run(action: ChordWalkAction): boolean {
    switch (action) {
      case 'applyNext':
        applyAndNext()
        return true
      case 'prevMoment':
      case 'nextMoment':
        stepMoment(action === 'prevMoment' ? -1 : 1)
        return true
      case 'prevMeasure':
      case 'nextMeasure':
        stepMeasure(action === 'prevMeasure' ? -1 : 1)
        return true
      case 'rootUp':
      case 'rootDown':
        nudgeRoot(action === 'rootUp' ? 1 : -1)
        return true
      case 'prevQuality':
      case 'nextQuality':
        cycleQuality(action === 'prevQuality' ? -1 : 1)
        return true
      case 'ditto':
        ditto()
        return true
      case 'adoptDetected':
        host.adoptDetected()
        return true
      case 'nextEmpty':
        nextGap()
        return true
      default:
        return false
    }
  }

  return {
    run,
    moments,
    position,
    sketchFingerprint,
    stepMoment,
    applyAndNext,
    advanceAfterApply,
    stepMeasure,
    nextGap,
    cycleChord,
    nudgeRoot,
    cycleQuality,
    ditto,
    adoptDetected: () => host.adoptDetected(),
    /** Jump straight to a moment (strip chips). */
    goTo,
  }
}
