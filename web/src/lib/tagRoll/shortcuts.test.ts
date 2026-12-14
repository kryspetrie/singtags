import { describe, expect, it } from 'vitest'
import { TAG_ROLL_SHORTCUTS, tagRollTip, tipByShortcutId } from './shortcuts'

describe('tagRollTip', () => {
  it('appends shortcut in parentheses', () => {
    expect(tagRollTip('Undo', 'Ctrl+Z')).toBe('Undo (Ctrl+Z)')
    expect(tagRollTip('Mixer')).toBe('Mixer')
  })

  it('does not double-append', () => {
    expect(tagRollTip('Undo (Ctrl+Z)', 'Ctrl+Z')).toBe('Undo (Ctrl+Z)')
  })

  it('resolves catalog ids', () => {
    expect(tipByShortcutId('hear-stack')).toBe(
      'Play stack at cursor (+ Sketch/Detected chords per mixer) (H)',
    )
    expect(tipByShortcutId('cycle-detected-alt')).toBe(
      'Cycle Detected chord alt at cursor (+ hear) (A)',
    )
    expect(tipByShortcutId('play-pause', 'Pause')).toBe('Pause (Space)')
  })

  it('lists the Note Entry shortcuts in their own group', () => {
    const entry = TAG_ROLL_SHORTCUTS.filter((s) => s.group === 'entry')
    expect(entry.map((s) => s.id)).toEqual(
      expect.arrayContaining(['note-entry', 'entry-letter', 'entry-advance', 'entry-octave']),
    )
    expect(tipByShortcutId('note-entry')).toMatch(/\(N\)$/)
  })
})
