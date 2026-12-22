/**
 * @vitest-environment node
 */
import { describe, expect, it } from 'vitest'
import { matchChordWalkKey } from './chordWalkKeys'

const base = {
  chordWalkActive: true,
  typingTarget: false,
  rolesAssignActive: false,
  shiftKey: false,
}

describe('matchChordWalkKey', () => {
  it('maps suggest / voicing / spread / apply / hear / empty / Tab sketch walk', () => {
    expect(matchChordWalkKey({ ...base, key: 'ArrowLeft' })).toBeNull()
    expect(matchChordWalkKey({ ...base, key: 'ArrowRight' })).toBeNull()
    expect(matchChordWalkKey({ ...base, key: 'ArrowUp' })).toBe('prevSuggest')
    expect(matchChordWalkKey({ ...base, key: 'ArrowDown' })).toBe('nextSuggest')
    expect(matchChordWalkKey({ ...base, key: '[' })).toBe('prevVoicing')
    expect(matchChordWalkKey({ ...base, key: ']' })).toBe('nextVoicing')
    expect(matchChordWalkKey({ ...base, key: 'w' })).toBe('toggleSpread')
    expect(matchChordWalkKey({ ...base, key: 'W' })).toBe('toggleSpread')
    expect(matchChordWalkKey({ ...base, key: 'f' })).toBe('apply')
    expect(matchChordWalkKey({ ...base, key: 'F' })).toBe('apply')
    expect(matchChordWalkKey({ ...base, key: 'Enter' })).toBe('apply')
    expect(matchChordWalkKey({ ...base, key: 'Tab' })).toBe('applyNext')
    expect(matchChordWalkKey({ ...base, key: 'Tab', shiftKey: true })).toBe('prevMoment')
    expect(matchChordWalkKey({ ...base, key: 'h' })).toBe('hear')
    expect(matchChordWalkKey({ ...base, key: 'q' })).toBe('nextEmpty')
  })

  it('ignores typing, inactive, shift (except Tab), and roles-assign for letters', () => {
    expect(matchChordWalkKey({ ...base, chordWalkActive: false, key: 'f' })).toBeNull()
    expect(matchChordWalkKey({ ...base, typingTarget: true, key: 'ArrowUp' })).toBeNull()
    expect(matchChordWalkKey({ ...base, typingTarget: true, key: 'Tab' })).toBeNull()
    expect(matchChordWalkKey({ ...base, shiftKey: true, key: 'ArrowUp' })).toBeNull()
    expect(matchChordWalkKey({ ...base, rolesAssignActive: true, key: 'f' })).toBeNull()
    expect(matchChordWalkKey({ ...base, rolesAssignActive: true, key: 'w' })).toBeNull()
    // Non-letter Chord Walk still works during roles assign.
    expect(matchChordWalkKey({ ...base, rolesAssignActive: true, key: 'ArrowDown' })).toBe(
      'nextSuggest',
    )
    expect(matchChordWalkKey({ ...base, rolesAssignActive: true, key: ']' })).toBe('nextVoicing')
    expect(matchChordWalkKey({ ...base, rolesAssignActive: true, key: 'Tab' })).toBe(
      'applyNext',
    )
    expect(
      matchChordWalkKey({ ...base, rolesAssignActive: true, key: 'Tab', shiftKey: true }),
    ).toBe('prevMoment')
  })

  describe('Chords panel keys', () => {
    const panel = { ...base, chordsPanel: true }

    it('plain and Alt arrows step moments; Shift+arrows jump measures', () => {
      expect(matchChordWalkKey({ ...panel, key: 'ArrowLeft' })).toBe('prevMoment')
      expect(matchChordWalkKey({ ...panel, key: 'ArrowRight' })).toBe('nextMoment')
      expect(
        matchChordWalkKey({ ...panel, key: 'Unidentified', code: 'ArrowLeft' }),
      ).toBe('prevMoment')
      expect(matchChordWalkKey({ ...panel, key: 'ArrowLeft', altKey: true })).toBe('prevMoment')
      expect(matchChordWalkKey({ ...panel, key: 'ArrowRight', altKey: true })).toBe('nextMoment')
      expect(
        matchChordWalkKey({ ...panel, key: 'Unidentified', code: 'ArrowRight', altKey: true }),
      ).toBe('nextMoment')
      expect(matchChordWalkKey({ ...panel, key: 'ArrowLeft', shiftKey: true })).toBe('prevMeasure')
      expect(matchChordWalkKey({ ...panel, key: 'ArrowRight', shiftKey: true })).toBe('nextMeasure')
      // Shift+arrows stay measures even when Alt is also held.
      expect(
        matchChordWalkKey({ ...panel, key: 'ArrowRight', altKey: true, shiftKey: true }),
      ).toBeNull()
      // Never steals Shift+Up/Down (note nudge stays with the editor).
      expect(matchChordWalkKey({ ...panel, key: 'ArrowUp', shiftKey: true })).toBeNull()
      // Never steals dotted duration (`>`).
      expect(matchChordWalkKey({ ...panel, key: '>', shiftKey: true })).toBeNull()
      expect(matchChordWalkKey({ ...panel, key: '<', shiftKey: true })).toBeNull()
    })

    it('root, quality, ditto and adopt', () => {
      expect(matchChordWalkKey({ ...panel, key: '=' })).toBe('rootUp')
      expect(matchChordWalkKey({ ...panel, key: '+', shiftKey: true })).toBe('rootUp')
      expect(matchChordWalkKey({ ...panel, key: '-' })).toBe('rootDown')
      expect(matchChordWalkKey({ ...panel, key: ';' })).toBe('prevQuality')
      expect(matchChordWalkKey({ ...panel, key: "'" })).toBe('nextQuality')
      expect(matchChordWalkKey({ ...panel, key: 'd' })).toBe('ditto')
      expect(matchChordWalkKey({ ...panel, key: 'D' })).toBe('ditto')
      expect(matchChordWalkKey({ ...panel, key: 'Enter', ctrlKey: true })).toBe('adoptDetected')
      expect(matchChordWalkKey({ ...panel, key: 'a' })).toBe('adoptDetected')
      expect(matchChordWalkKey({ ...panel, key: 'A' })).toBe('adoptDetected')
    })

    it('is Chords-panel only and respects guards', () => {
      for (const key of ['=', '-', ';', "'", 'd']) {
        expect(matchChordWalkKey({ ...base, key })).toBeNull()
      }
      expect(matchChordWalkKey({ ...base, key: 'ArrowLeft', altKey: true })).toBeNull()
      expect(matchChordWalkKey({ ...base, key: 'Enter', ctrlKey: true })).toBeNull()
      expect(matchChordWalkKey({ ...panel, key: 'ArrowRight', altKey: true, typingTarget: true })).toBeNull()
      expect(matchChordWalkKey({ ...panel, key: 'd', rolesAssignActive: true })).toBeNull()
      expect(matchChordWalkKey({ ...panel, key: 'a', rolesAssignActive: true })).toBeNull()
      expect(matchChordWalkKey({ ...panel, key: 'd', metaKey: true })).toBeNull()
      expect(matchChordWalkKey({ ...panel, key: 'z', ctrlKey: true })).toBeNull()
    })
  })
})
