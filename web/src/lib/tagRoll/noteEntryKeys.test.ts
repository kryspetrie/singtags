import { describe, expect, it } from 'vitest'
import {
  resolveNoteEntryKey,
  type NoteEntryKeyContext,
  type NoteEntryKeyEvent,
} from './noteEntryKeys'

const ON: NoteEntryKeyContext = {
  active: true,
  readOnly: false,
  suspended: false,
  hasSelection: false,
  overlayOpen: false,
}

function ev(key: string, extra: Partial<NoteEntryKeyEvent> = {}): NoteEntryKeyEvent {
  return {
    key,
    shiftKey: false,
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    ...extra,
  }
}

describe('resolveNoteEntryKey', () => {
  it('does nothing when the mode is off, read-only, or suspended', () => {
    expect(resolveNoteEntryKey(ev('a'), { ...ON, active: false })).toBeNull()
    expect(resolveNoteEntryKey(ev('a'), { ...ON, readOnly: true })).toBeNull()
    expect(resolveNoteEntryKey(ev('Tab'), { ...ON, suspended: true })).toBeNull()
  })

  it('maps letters A-G to notes (case-insensitive) and leaves others alone', () => {
    expect(resolveNoteEntryKey(ev('a'), ON)).toEqual({ type: 'letter', letter: 'A' })
    expect(resolveNoteEntryKey(ev('G', { shiftKey: true }), ON)).toBeNull() // Shift+G is not a note
    expect(resolveNoteEntryKey(ev('G'), ON)).toEqual({ type: 'letter', letter: 'G' }) // caps lock
    expect(resolveNoteEntryKey(ev('g'), ON)).toEqual({ type: 'letter', letter: 'G' })
    for (const k of ['h', 'j', 's', 'm', 't', 'l', 'r', 'v', 'y', '1', ' ']) {
      expect(resolveNoteEntryKey(ev(k), ON)).toBeNull()
    }
  })

  it('swallows key repeat on letters', () => {
    expect(resolveNoteEntryKey(ev('c', { repeat: true }), ON)).toEqual({ type: 'swallow' })
  })

  it('maps Tab / Shift+Tab', () => {
    expect(resolveNoteEntryKey(ev('Tab'), ON)).toEqual({ type: 'advance' })
    expect(resolveNoteEntryKey(ev('Tab', { shiftKey: true }), ON)).toEqual({ type: 'back' })
  })

  it('maps arrows: slots, measures, scale tones, chromatic fallthrough', () => {
    expect(resolveNoteEntryKey(ev('ArrowLeft'), ON)).toEqual({ type: 'slot', dir: -1 })
    expect(resolveNoteEntryKey(ev('ArrowRight', { shiftKey: true }), ON)).toEqual({
      type: 'measure',
      dir: 1,
    })
    expect(resolveNoteEntryKey(ev('ArrowUp'), ON)).toEqual({ type: 'swallow' })
    expect(resolveNoteEntryKey(ev('ArrowUp'), { ...ON, hasSelection: true })).toEqual({
      type: 'scale',
      dir: 1,
    })
    expect(
      resolveNoteEntryKey(ev('ArrowDown'), { ...ON, hasSelection: true }),
    ).toEqual({ type: 'scale', dir: -1 })
    expect(
      resolveNoteEntryKey(ev('ArrowUp', { shiftKey: true }), { ...ON, hasSelection: true }),
    ).toBeNull()
  })

  it('maps octave keys and accidentals', () => {
    expect(resolveNoteEntryKey(ev('PageUp'), ON)).toEqual({ type: 'octave', dir: 1 })
    expect(resolveNoteEntryKey(ev('PageDown'), ON)).toEqual({ type: 'octave', dir: -1 })
    expect(resolveNoteEntryKey(ev('ArrowUp', { ctrlKey: true }), ON)).toEqual({
      type: 'octave',
      dir: 1,
    })
    expect(resolveNoteEntryKey(ev('+', { shiftKey: true }), ON)).toEqual({
      type: 'accidental',
      delta: 1,
    })
    expect(resolveNoteEntryKey(ev('-'), ON)).toEqual({ type: 'accidental', delta: -1 })
  })

  it('leaves Ctrl shortcuts alone', () => {
    expect(resolveNoteEntryKey(ev('z', { ctrlKey: true }), ON)).toBeNull()
    expect(resolveNoteEntryKey(ev('c', { ctrlKey: true }), ON)).toBeNull()
  })

  it('Alt+letter picks a part (via code)', () => {
    expect(resolveNoteEntryKey(ev('ß', { altKey: true, code: 'KeyB' }), ON)).toEqual({
      type: 'part',
      letter: 'b',
    })
    expect(resolveNoteEntryKey(ev('t', { altKey: true, code: 'KeyT' }), ON)).toEqual({
      type: 'part',
      letter: 't',
    })
  })

  it('N and Esc exit; Esc defers to selection / open panels first', () => {
    expect(resolveNoteEntryKey(ev('n'), ON)).toEqual({ type: 'exit' })
    expect(resolveNoteEntryKey(ev('Escape'), ON)).toEqual({ type: 'exit' })
    expect(resolveNoteEntryKey(ev('Escape'), { ...ON, hasSelection: true })).toBeNull()
    expect(resolveNoteEntryKey(ev('Escape'), { ...ON, overlayOpen: true })).toBeNull()
  })
})
