import { describe, expect, it } from 'vitest'
import {
  hearStackNotesAtTick,
  lastNoteEndTick,
  nearestStackOnsetTick,
  nextStackOnsetTick,
  notesAtTick,
  notesForPartSorted,
  playbackEndTick,
  prevStackOnsetTick,
} from './notesAtTick'
import type { TagRollNote } from './types'
import { TAG_ROLL_PPQ } from './types'

const notes: TagRollNote[] = [
  { id: 'a', partId: 'lead', midi: 60, startTick: 0, durationTicks: 480 },
  { id: 'b', partId: 'bass', midi: 48, startTick: 240, durationTicks: 480 },
  { id: 'c', partId: 'lead', midi: 64, startTick: 480, durationTicks: 240 },
  { id: 'd', partId: 'lead', midi: 62, startTick: 0, durationTicks: 120 },
]

describe('notesAtTick', () => {
  it('returns notes spanning the tick', () => {
    expect(notesAtTick(notes, 0).map((n) => n.id).sort()).toEqual(['a', 'd'])
    expect(notesAtTick(notes, 240).map((n) => n.id).sort()).toEqual(['a', 'b'])
    expect(notesAtTick(notes, 500).map((n) => n.id).sort()).toEqual(['b', 'c'])
    expect(notesAtTick(notes, 900)).toEqual([])
  })

  it('snaps scrub ticks to the nearest stack onset', () => {
    expect(nearestStackOnsetTick(100, { notes })).toBe(0)
    expect(nearestStackOnsetTick(200, { notes })).toBe(240)
    expect(nearestStackOnsetTick(400, { notes })).toBe(480)
    expect(nearestStackOnsetTick(50, { notes, extraOnsets: [480] })).toBe(0)
    // 420 is closer to extra onset 400 than note onset 480.
    expect(nearestStackOnsetTick(420, { notes, extraOnsets: [400] })).toBe(400)
  })

  it('steps to the next / previous stack onset', () => {
    expect(nextStackOnsetTick(0, { notes })).toBe(240)
    expect(nextStackOnsetTick(240, { notes })).toBe(480)
    expect(nextStackOnsetTick(480, { notes })).toBe(480)
    expect(nextStackOnsetTick(100, { notes })).toBe(240)
    expect(prevStackOnsetTick(480, { notes })).toBe(240)
    expect(prevStackOnsetTick(240, { notes })).toBe(0)
    expect(prevStackOnsetTick(0, { notes })).toBe(0)
    expect(prevStackOnsetTick(300, { notes })).toBe(240)
    expect(nextStackOnsetTick(200, { notes, extraOnsets: [400] })).toBe(240)
    expect(nextStackOnsetTick(240, { notes, extraOnsets: [400] })).toBe(400)
  })

  it('hear stack keeps only the rightmost note per part on portamento overlap', () => {
    // a (0–480) and late (200–480) overlap at 300 on lead — hear only late.
    const overlapping: TagRollNote[] = [
      { id: 'early', partId: 'lead', midi: 60, startTick: 0, durationTicks: 480 },
      { id: 'late', partId: 'lead', midi: 64, startTick: 200, durationTicks: 280 },
      { id: 'bass', partId: 'bass', midi: 48, startTick: 0, durationTicks: 480 },
    ]
    expect(hearStackNotesAtTick(overlapping, 300).map((n) => n.id).sort()).toEqual([
      'bass',
      'late',
    ])
  })

  it('sorts part notes by start then midi', () => {
    const lead = notesForPartSorted(notes, 'lead')
    expect(lead.map((n) => n.id)).toEqual(['a', 'd', 'c'])
  })

  it('finds last note end and playback stop tick', () => {
    expect(lastNoteEndTick(notes)).toBe(720)
    expect(playbackEndTick(notes, TAG_ROLL_PPQ * 8)).toBe(720)
    // No notes and no sketch → stop immediately (timeline length is for scrolling).
    expect(playbackEndTick([], TAG_ROLL_PPQ * 8)).toBe(0)
    expect(playbackEndTick(notes, 100)).toBe(100)
    expect(
      playbackEndTick([], TAG_ROLL_PPQ * 8, {
        sketchSpans: [{ endTick: 960, locked: true }],
      }),
    ).toBe(960)
  })
})
