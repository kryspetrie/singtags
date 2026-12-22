/**
 * @vitest-environment node
 */
import { describe, expect, it } from 'vitest'
import {
  emptyWalkMoments,
  listWalkMoments,
  nextEmptyWalkMoment,
  stepWalkMoment,
  walkPosition,
} from './chordWalkMoments'

const sk = (id: string, s: number, e: number, quality = 'major') => ({
  id,
  startTick: s,
  endTick: e,
  rootPc: 0,
  quality,
  locked: true,
})
const det = (id: string, s: number, e: number) => ({
  id,
  startTick: s,
  endTick: e,
  rootPc: 7,
  quality: 'dom7',
})
const note = (id: string, s: number, d = 480) => ({ id, startTick: s, durationTicks: d })

describe('listWalkMoments', () => {
  it('orders Sketch, Detected and uncovered melody by time', () => {
    const m = listWalkMoments({
      sketch: [sk('s1', 0, 480)],
      detected: [det('d1', 480, 960)],
      melody: [note('n1', 0), note('n2', 480), note('n3', 960)],
    })
    expect(m.map((x) => [x.id, x.kind])).toEqual([
      ['s1', 'sketch'],
      ['d1', 'detected'],
      ['gap:n3', 'gap'],
    ])
  })

  it('drops Detected that overlaps a locked Sketch chord and ignores unlocked drafts', () => {
    const m = listWalkMoments({
      sketch: [sk('s1', 0, 960), { ...sk('draft', 960, 1440), locked: false }],
      detected: [det('d1', 480, 960)],
      melody: [],
    })
    expect(m.map((x) => x.id)).toEqual(['s1'])
  })

  it('treats a blank Sketch placeholder as a gap that still owns its time', () => {
    const m = listWalkMoments({
      sketch: [sk('b1', 0, 960, 'blank')],
      detected: [det('d1', 0, 960)],
      melody: [note('n1', 0)],
    })
    expect(m).toHaveLength(1)
    expect(m[0]).toMatchObject({ id: 'b1', kind: 'gap', spanId: 'b1' })
  })

  it('keeps one moment per onset (Sketch wins)', () => {
    const m = listWalkMoments({
      sketch: [sk('s1', 0, 480)],
      detected: [det('d1', 0, 480)],
      melody: [note('n1', 0)],
    })
    expect(m.map((x) => x.id)).toEqual(['s1'])
  })

  it('keeps Detected leftovers after a Sketch slice on a held span', () => {
    const m = listWalkMoments({
      sketch: [sk('s1', 0, 1920)],
      detected: [det('d1', 0, 3840)],
      melody: [note('n1', 0, 3840)],
    })
    expect(m.map((x) => [x.id, x.startTick, x.endTick, x.kind])).toEqual([
      ['s1', 0, 1920, 'sketch'],
      ['d1@1920', 1920, 3840, 'detected'],
    ])
  })

  it('keeps a gap on the uncovered tail of a held note after a Sketch slice', () => {
    const m = listWalkMoments({
      sketch: [sk('s1', 0, 1920)],
      detected: [],
      melody: [note('n1', 0, 3840)],
    })
    expect(m.map((x) => [x.id, x.startTick, x.endTick, x.kind])).toEqual([
      ['s1', 0, 1920, 'sketch'],
      ['gap:n1@1920', 1920, 3840, 'gap'],
    ])
  })

  it('splits a held chord at each bar line when measureTicks is set', () => {
    const m = listWalkMoments({
      sketch: [],
      detected: [{ ...det('d1', 0, 3840), rootPc: 0, quality: 'major' }],
      melody: [note('n1', 0, 3840)],
      measureTicks: 1920,
    })
    expect(m.map((x) => [x.id, x.startTick, x.endTick])).toEqual([
      ['d1', 0, 1920],
      ['d1@1920', 1920, 3840],
    ])
  })
})

describe('walking', () => {
  const moments = listWalkMoments({
    sketch: [sk('s1', 0, 480), sk('s2', 960, 1440)],
    detected: [det('d1', 480, 960)],
    melody: [note('n9', 1440)],
  })

  it('reports position with neighbours', () => {
    const p = walkPosition(moments, { tick: 500 })
    expect(p.index).toBe(1)
    expect(p.total).toBe(4)
    expect(p.prev?.id).toBe('s1')
    expect(p.next?.id).toBe('s2')
  })

  it('prefers the id over the tick and stops at both ends (no wrap)', () => {
    expect(stepWalkMoment(moments, { tick: 0, id: 's2' }, -1)?.id).toBe('d1')
    const held = listWalkMoments({
      sketch: [sk('hold', 0, 3840)],
      detected: [],
      melody: [note('n1', 0, 3840)],
      measureTicks: 1920,
    })
    expect(walkPosition(held, { tick: 1920, id: 'hold' }).current?.startTick).toBe(1920)
    expect(stepWalkMoment(moments, { tick: 0 }, -1)).toBeNull()
    expect(stepWalkMoment(moments, { tick: 1440 }, 1)).toBeNull()
  })

  it('steps from a tick that sits between moments', () => {
    const gapped = listWalkMoments({
      sketch: [sk('a', 0, 100), sk('b', 500, 600)],
      detected: [],
      melody: [],
    })
    expect(stepWalkMoment(gapped, { tick: 300 }, 1)?.id).toBe('b')
    expect(stepWalkMoment(gapped, { tick: 300 }, -1)?.id).toBe('a')
  })

  it('finds the next moment without a Sketch chord, wrapping once', () => {
    expect(emptyWalkMoments(moments).map((m) => m.id)).toEqual(['d1', 'gap:n9'])
    expect(nextEmptyWalkMoment(moments, { tick: 0 })?.id).toBe('d1')
    expect(nextEmptyWalkMoment(moments, { tick: 500 })?.id).toBe('gap:n9')
    expect(nextEmptyWalkMoment(moments, { tick: 1500 })?.id).toBe('d1')
    const full = listWalkMoments({ sketch: [sk('a', 0, 100)], detected: [], melody: [] })
    expect(nextEmptyWalkMoment(full, { tick: 0 })).toBeNull()
  })
})
