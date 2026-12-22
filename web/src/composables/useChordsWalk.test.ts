/**
 * @vitest-environment node
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { nextTick, reactive } from 'vue'
import { useChordsWalk, type ChordsWalkHost } from './useChordsWalk'

type Span = {
  id: string
  startTick: number
  endTick: number
  rootPc: number
  quality: string
  locked: boolean
}

function setup(opts: {
  sketch?: Span[]
  detected?: { id: string; startTick: number; endTick: number; rootPc: number; quality: string }[]
  starts?: number[]
  picked?: { rootPc: number; rootOffset: number; chordId: string | null }
  hearOnArrival?: boolean
  /** Make `busy()` report true until `state.busy` is cleared. */
  busy?: boolean
  /** Reseed the pick after goTo clears it (what the panel's watcher does). */
  reseedPickOnClear?: boolean
  melodyFilter?: boolean
  leadMidi?: number
  primaryOptions?: { rootPc: number; rootOffset: number; chordId: string }[]
}) {
  const notes = (opts.starts ?? [0, 480, 960, 1920, 2400]).map((s, i) => ({
    id: `n${i + 1}`,
    startTick: s,
    durationTicks: 480,
    midi: 60,
    partId: 'lead',
  }))
  const state = reactive({
    current: {
      ppq: 480,
      timeSignature: { numerator: 4, denominator: 4 },
      harmonySketch: opts.sketch ?? [],
    },
    selectedSketchSpanIds: [] as string[],
    selectedNoteId: null as string | null,
    playhead: 0,
    inspect: null as { startTick: number; endTick: number } | null,
    picked: opts.picked ?? { rootPc: 0, rootOffset: 0, chordId: null },
    busy: opts.busy ?? false,
    selectedKey: null as string | null,
  })
  const store = {
    get current() {
      return state.current as never
    },
    get selectedSketchSpanIds() {
      return state.selectedSketchSpanIds
    },
    selectSketchSpans(ids: string[]) {
      state.selectedSketchSpanIds = ids
    },
    selectNote(id: string | null) {
      state.selectedNoteId = id
    },
    setPlayheadTick(t: number) {
      state.playhead = t
    },
  }
  const commit = vi.fn(() => {
    const t = { startTick: state.playhead, endTick: state.playhead + 480 }
    const det = (opts.detected ?? []).find((d) => d.startTick === t.startTick)
    state.current.harmonySketch.push({
      id: det?.id ?? `new-${t.startTick}`,
      startTick: t.startTick,
      endTick: t.endTick,
      rootPc: state.picked.rootPc,
      quality: state.picked.chordId ?? 'major',
      locked: true,
    })
  })
  const select = vi.fn((o: { rootPc: number; rootOffset: number; chordId: string }) => {
    state.picked = { rootPc: o.rootPc, rootOffset: o.rootOffset, chordId: o.chordId }
  })
  const hear = vi.fn()
  const host: ChordsWalkHost = {
    store,
    hearOnArrival: () => opts.hearOnArrival ?? false,
    detected: () => (opts.detected ?? []) as never,
    editTick: () => state.inspect?.startTick ?? state.playhead,
    melodyNotes: () => notes as never,
    leadMidi: () => opts.leadMidi ?? 60,
    melodyFilter: () => opts.melodyFilter ?? false,
    picked: () => state.picked,
    tonality: () => 0,
    hasApplyTarget: () => true,
    commit,
    select: select as never,
    primaryOptions: () => (opts.primaryOptions ?? []) as never,
    selectedKey: () => state.selectedKey,
    clearPick: () => {
      const keep = opts.reseedPickOnClear ? state.picked.chordId : null
      state.picked = { ...state.picked, chordId: keep }
    },
    hear,
    busy: () => state.busy,
    releaseInspect: () => {
      state.inspect = null
    },
    adoptDetected: vi.fn(),
  }
  return { walk: useChordsWalk(host), state, commit, select, hear }
}

describe('useChordsWalk', () => {
  it('releases inspect on arrival so Stack is not forced by a walk cursor', () => {
    const { walk, state } = setup({})
    state.inspect = { startTick: 0, endTick: 480 }
    walk.goTo(walk.moments.value[0]!)
    expect(state.inspect).toBeNull()
    expect(state.selectedSketchSpanIds).toEqual([])
  })

  it('Tab on a fresh piece advances one melody moment at a time, even with nothing picked', () => {
    const { walk, state, commit } = setup({})
    walk.goTo(walk.moments.value[0]!)
    expect(state.playhead).toBe(0)
    walk.applyAndNext()
    expect(commit).not.toHaveBeenCalled()
    expect(state.playhead).toBe(480)
    expect(state.selectedNoteId).toBe('n2')
  })

  it('Tab applies the picked chord and then moves on', () => {
    const { walk, state, commit } = setup({})
    walk.goTo(walk.moments.value[0]!)
    state.picked = { rootPc: 7, rootOffset: 7, chordId: 'seventh' }
    walk.applyAndNext()
    expect(commit).toHaveBeenCalledTimes(1)
    expect(state.current.harmonySketch).toHaveLength(1)
    expect(state.playhead).toBe(480)
  })

  it('promotes a Detected seed on Tab (keeps its id) and continues past it', () => {
    const { walk, state, commit } = setup({
      starts: [0, 960],
      detected: [{ id: 'd1', startTick: 0, endTick: 960, rootPc: 7, quality: 'seventh' }],
    })
    const first = walk.moments.value[0]!
    expect(first).toMatchObject({ id: 'd1', kind: 'detected' })
    walk.goTo(first)
    state.picked = { rootPc: 7, rootOffset: 7, chordId: 'seventh' }
    walk.applyAndNext()
    expect(commit).toHaveBeenCalled()
    expect(state.current.harmonySketch[0]!.id).toBe('d1')
    expect(walk.moments.value[0]).toMatchObject({ id: 'd1', kind: 'sketch' })
    // Unwritten Detected remainder on the same hold stays the next moment.
    expect(state.playhead).toBe(480)
  })

  it('Shift+Tab / ← (stepMoment back) never writes', () => {
    const { walk, state, commit } = setup({})
    walk.goTo(walk.moments.value[2]!)
    state.picked = { rootPc: 7, rootOffset: 7, chordId: 'seventh' }
    expect(walk.stepMoment(-1)).toBe(true)
    expect(commit).not.toHaveBeenCalled()
    expect(state.playhead).toBe(480)
    expect(state.current.harmonySketch).toHaveLength(0)
  })

  it('stops at both ends instead of wrapping', () => {
    const { walk } = setup({ starts: [0, 480] })
    walk.goTo(walk.moments.value[0]!)
    expect(walk.stepMoment(-1)).toBe(false)
    walk.goTo(walk.moments.value[1]!)
    expect(walk.stepMoment(1)).toBe(false)
  })

  it('ditto picks the previous Sketch chord', () => {
    const { walk, select } = setup({
      starts: [0, 480],
      sketch: [{ id: 's1', startTick: 0, endTick: 480, rootPc: 7, quality: 'seventh', locked: true }],
    })
    walk.goTo(walk.moments.value[1]!)
    expect(walk.ditto()).toBe(true)
    expect(select).toHaveBeenCalledWith(expect.objectContaining({ rootPc: 7, chordId: 'seventh' }))
  })

  it('root nudge needs a picked chord', () => {
    const { walk, select } = setup({})
    walk.goTo(walk.moments.value[0]!)
    expect(walk.nudgeRoot(1)).toBe(false)
    expect(select).not.toHaveBeenCalled()
  })

  it('nudges root +1 (wrapping) and cycles quality when a chord is picked', () => {
    const { walk, state, select } = setup({})
    state.picked = { rootPc: 11, rootOffset: 11, chordId: 'major' }
    expect(walk.nudgeRoot(1)).toBe(true)
    expect(select).toHaveBeenLastCalledWith(expect.objectContaining({ rootPc: 0, chordId: 'major' }))
    state.picked = { rootPc: 0, rootOffset: 0, chordId: 'major' }
    expect(walk.cycleQuality(1)).toBe(true)
    expect(select).toHaveBeenLastCalledWith(expect.objectContaining({ rootPc: 0, chordId: 'seventh' }))
  })

  it('skips roots with no melody-valid chord when the melody filter is on', () => {
    const { walk, state, select } = setup({ melodyFilter: true, leadMidi: 60 })
    // F# dim contains Lead C; G has no catalogue chord that does.
    state.picked = { rootPc: 6, rootOffset: 6, chordId: 'dim' }
    expect(walk.nudgeRoot(1)).toBe(true)
    const next = select.mock.calls.at(-1)![0] as { rootPc: number; chordId: string }
    expect(next.rootPc).toBe(8)
    expect(next.rootPc).not.toBe(7)
  })

  it('keeps the quality only when the new root still contains the melody', () => {
    const { walk, state, select } = setup({ melodyFilter: true, leadMidi: 60 })
    state.picked = { rootPc: 0, rootOffset: 0, chordId: 'major' }
    expect(walk.nudgeRoot(1)).toBe(true)
    // C# major does not contain C; C#maj7 does.
    expect(select).toHaveBeenLastCalledWith(expect.objectContaining({ rootPc: 1, chordId: 'maj7' }))
  })

  it('does not cycle onto chromatic roots while More is collapsed', () => {
    const visible = [
      { rootPc: 0, rootOffset: 0, chordId: 'major' },
      { rootPc: 2, rootOffset: 2, chordId: 'minor' },
      { rootPc: 7, rootOffset: 7, chordId: 'seventh' },
    ]
    const { walk, state, select } = setup({
      melodyFilter: true,
      leadMidi: 60,
      primaryOptions: visible,
    })
    state.picked = { rootPc: 0, rootOffset: 0, chordId: 'major' }
    expect(walk.nudgeRoot(1)).toBe(true)
    expect(select).toHaveBeenLastCalledWith(visible[1])
    expect((select.mock.calls.at(-1)![0] as { rootPc: number }).rootPc).not.toBe(1)
  })

  it('from a hidden chromatic root, + steps onto the next visible root', () => {
    const visible = [
      { rootPc: 0, rootOffset: 0, chordId: 'major' },
      { rootPc: 5, rootOffset: 5, chordId: 'major' },
      { rootPc: 7, rootOffset: 7, chordId: 'seventh' },
    ]
    const { walk, state, select } = setup({
      melodyFilter: true,
      leadMidi: 60,
      primaryOptions: visible,
    })
    state.picked = { rootPc: 6, rootOffset: 6, chordId: 'half-dim' }
    expect(walk.nudgeRoot(1)).toBe(true)
    expect(select).toHaveBeenLastCalledWith(visible[2])
  })

  it('Shift+arrow measures jump silently to the next / previous measure', () => {
    const { walk, state, hear } = setup({})
    walk.goTo(walk.moments.value[0]!)
    expect(walk.stepMeasure(1)).toBe(true)
    expect(state.playhead).toBe(1920)
    expect(walk.stepMeasure(-1)).toBe(true)
    expect(state.playhead).toBe(0)
    expect(hear).not.toHaveBeenCalled()
  })

  it('Shift+arrow and Alt steps land on the next bar of a held Detected chord', () => {
    const held = setup({
      starts: [0],
      detected: [{ id: 'd1', startTick: 0, endTick: 3840, rootPc: 0, quality: 'major' }],
    })
    expect(held.walk.moments.value.map((m) => m.startTick)).toEqual([0, 1920])
    held.walk.goTo(held.walk.moments.value[0]!)
    expect(held.walk.stepMeasure(1)).toBe(true)
    expect(held.state.playhead).toBe(1920)
    expect(held.walk.stepMoment(1)).toBe(false)
    expect(held.walk.stepMoment(-1)).toBe(true)
    expect(held.state.playhead).toBe(0)
  })

  it('Q jumps to the next moment without a Sketch chord', () => {
    const { walk, state } = setup({
      starts: [0, 480, 960],
      sketch: [
        { id: 's1', startTick: 0, endTick: 480, rootPc: 0, quality: 'major', locked: true },
        { id: 's2', startTick: 480, endTick: 960, rootPc: 7, quality: 'seventh', locked: true },
      ],
    })
    walk.goTo(walk.moments.value[0]!)
    expect(walk.nextGap()).toBe(true)
    expect(state.playhead).toBe(960)
  })
})

const PICKED = { rootPc: 0, rootOffset: 0, chordId: 'major' }

describe('useChordsWalk — hear on arrival', () => {
  afterEach(() => vi.useRealTimers())

  it('hears the landed chord once the dock has seeded its pick', async () => {
    const { walk, hear } = setup({ hearOnArrival: true, reseedPickOnClear: true, picked: PICKED })
    walk.goTo(walk.moments.value[1]!)
    expect(hear).not.toHaveBeenCalled() // never synchronously
    await vi.waitFor(() => expect(hear).toHaveBeenCalledTimes(1))
  })

  it('stays silent when the preference is off or goTo opts out', async () => {
    const off = setup({ hearOnArrival: false, reseedPickOnClear: true })
    off.walk.goTo(off.walk.moments.value[1]!)
    const quiet = setup({ hearOnArrival: true, reseedPickOnClear: true, picked: PICKED })
    quiet.walk.goTo(quiet.walk.moments.value[1]!, { hear: false })
    await nextTick()
    await nextTick()
    expect(off.hear).not.toHaveBeenCalled()
    expect(quiet.hear).not.toHaveBeenCalled()
  })

  it('does not hear when there is no chord to play (bare melody moment)', async () => {
    vi.useFakeTimers()
    const { walk, hear } = setup({ hearOnArrival: true }) // pick stays cleared
    walk.goTo(walk.moments.value[1]!)
    await vi.advanceTimersByTimeAsync(400)
    expect(hear).not.toHaveBeenCalled()
  })

  it('waits for a busy dock, then hears', async () => {
    vi.useFakeTimers()
    const { walk, hear, state } = setup({
      hearOnArrival: true,
      reseedPickOnClear: true,
      picked: PICKED,
      busy: true,
    })
    walk.goTo(walk.moments.value[1]!)
    await vi.advanceTimersByTimeAsync(300)
    expect(hear).not.toHaveBeenCalled()
    state.busy = false
    await vi.advanceTimersByTimeAsync(10)
    expect(hear).toHaveBeenCalledTimes(1)
  })

  it('gives up waiting on a dock that stays busy (1.5 s) and still hears', async () => {
    vi.useFakeTimers()
    const { walk, hear } = setup({ hearOnArrival: true, reseedPickOnClear: true, picked: PICKED, busy: true })
    walk.goTo(walk.moments.value[1]!)
    await vi.advanceTimersByTimeAsync(1400)
    expect(hear).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(200)
    expect(hear).toHaveBeenCalledTimes(1)
  })

  it('a newer step cancels the older pending hear (rapid walking plays only the last)', async () => {
    vi.useFakeTimers()
    const { walk, hear, state } = setup({ hearOnArrival: true, reseedPickOnClear: true, picked: PICKED, busy: true })
    walk.goTo(walk.moments.value[1]!)
    walk.goTo(walk.moments.value[2]!)
    state.busy = false
    await vi.advanceTimersByTimeAsync(50)
    expect(hear).toHaveBeenCalledTimes(1)
  })
})

describe('useChordsWalk — cycling and routing', () => {
  const opts = [
    { rootPc: 0, rootOffset: 0, chordId: 'major' },
    { rootPc: 7, rootOffset: 7, chordId: 'seventh' },
    { rootPc: 9, rootOffset: 9, chordId: 'minor' },
  ]

  it('↑/↓ cycle the chord list with wraparound and hear each', () => {
    const { walk, select, hear } = setup({ primaryOptions: opts })
    expect(walk.cycleChord(1)).toBe(true)
    expect(select).toHaveBeenLastCalledWith(opts[0]) // nothing selected: down starts at the top
    expect(walk.cycleChord(-1)).toBe(true)
    expect(select).toHaveBeenLastCalledWith(opts[2]) // wraps backwards from index 0
    expect(hear).toHaveBeenCalledTimes(2)
  })

  it('does nothing when the list is empty', () => {
    const { walk, select, hear } = setup({ primaryOptions: [] })
    expect(walk.cycleChord(1)).toBe(false)
    expect(select).not.toHaveBeenCalled()
    expect(hear).not.toHaveBeenCalled()
  })

  it('quality cycling wraps and keeps the root', () => {
    const { walk, select } = setup({ picked: { rootPc: 7, rootOffset: 7, chordId: 'seventh' } })
    expect(walk.cycleQuality(1)).toBe(true)
    const next = select.mock.calls[0]![0] as { rootPc: number; chordId: string }
    expect(next.rootPc).toBe(7)
    expect(next.chordId).not.toBe('seventh')
    expect(walk.cycleQuality(-1)).toBe(true) // and back again
    expect((select.mock.calls[1]![0] as { chordId: string }).chordId).toBe('seventh')
  })

  it('run() routes each keymap action and reports whether it handled it', () => {
    const { walk, state, select } = setup({
      picked: { rootPc: 0, rootOffset: 0, chordId: 'major' },
    })
    walk.goTo(walk.moments.value[0]!)
    expect(walk.run('nextMoment')).toBe(true)
    expect(state.playhead).toBe(480)
    expect(walk.run('prevMoment')).toBe(true)
    expect(state.playhead).toBe(0)
    expect(walk.run('nextMeasure')).toBe(true)
    expect(state.playhead).toBe(1920)
    state.picked = { rootPc: 0, rootOffset: 0, chordId: 'major' }
    expect(walk.run('rootUp')).toBe(true)
    expect((select.mock.calls.at(-1)![0] as { rootPc: number }).rootPc).toBe(1)
    expect(walk.run('rootDown')).toBe(true)
    expect((select.mock.calls.at(-1)![0] as { rootPc: number }).rootPc).toBe(0)
  })
})
