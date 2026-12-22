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

describe('Chord Walk shortcuts', () => {
  it('lists the Chords-dock moment keys', () => {
    const ids = TAG_ROLL_SHORTCUTS.filter((s) => s.group === 'harmonize').map((s) => s.id)
    expect(ids).toEqual(
      expect.arrayContaining([
        'chord-walk-tab',
        'chord-walk-shift-tab',
        'chord-walk-moment-prev',
        'chord-walk-moment-next',
        'chord-walk-measure-prev',
        'chord-walk-root',
        'chord-walk-quality',
        'chord-walk-ditto',
        'chord-walk-adopt',
      ]),
    )
  })

  it('keeps shortcut ids unique', () => {
    const ids = TAG_ROLL_SHORTCUTS.map((s) => s.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('parallels Note Entry for advance / back / measure / item change', () => {
    expect(tipByShortcutId('entry-advance')).toMatch(/Tab/)
    expect(tipByShortcutId('chord-walk-tab')).toMatch(/Tab/)
    expect(tipByShortcutId('entry-back')).toMatch(/Shift\+Tab/)
    expect(tipByShortcutId('chord-walk-shift-tab')).toMatch(/Shift\+Tab/)
    expect(tipByShortcutId('chord-walk-moment-prev')).toMatch(/←/)
    expect(tipByShortcutId('chord-walk-moment-next')).toMatch(/→/)
    expect(tipByShortcutId('chord-walk-quality')).toMatch(/;/)
    expect(tipByShortcutId('chord-walk-root')).toMatch(/visible root/)
    expect(tipByShortcutId('chord-walk-adopt')).toMatch(/\(A\)$/)
    expect(TAG_ROLL_SHORTCUTS.some((s) => s.id === 'harm-prev' || s.id === 'harm-next')).toBe(
      false,
    )
  })
})

describe('Chord Walk vs default part hotkeys', () => {
  it('does not use the default part letters (T L R B)', () => {
    const letters = TAG_ROLL_SHORTCUTS.filter((s) => s.id.startsWith('chord-walk'))
      .map((s) => s.keys)
      .filter((k) => /^[A-Za-z]$/.test(k))
    expect(letters.length).toBeGreaterThan(0)
    for (const k of letters) expect(['T', 'L', 'R', 'B']).not.toContain(k.toUpperCase())
  })
})
