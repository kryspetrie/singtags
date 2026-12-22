/**
 * @vitest-environment happy-dom
 */
import { describe, expect, it, vi } from 'vitest'
import {
  useChordWalkKeys,
  type ChordWalkCoach,
  type ChordWalkKeysHost,
  type ChordWalkPanel,
} from './useChordWalkKeys'

function setup(state: Partial<{ chords: boolean; coachShell: boolean; coachChord: boolean; roles: boolean }>) {
  const panel: Required<ChordWalkPanel> = {
    stepSuggest: vi.fn(),
    stepVoicing: vi.fn(),
    toggleSpread: vi.fn(),
    applySelectedSuggest: vi.fn(),
    hearSelectedSuggest: vi.fn(),
    runWalk: vi.fn(() => true),
  }
  const coach: ChordWalkCoach = {
    stepSuggest: vi.fn(),
    stepVoicing: vi.fn(),
    toggleSpread: vi.fn(),
    apply: vi.fn(),
    hear: vi.fn(),
    nextEmpty: vi.fn(),
    hearStack: vi.fn(),
  }
  const host: ChordWalkKeysHost = {
    chordsOpen: () => !!state.chords,
    coachShellOpen: () => !!state.coachShell,
    coachChordMode: () => !!state.coachChord,
    rolesAssignActive: () => !!state.roles,
    panel: () => panel,
    coach,
  }
  return { keys: useChordWalkKeys(host), panel, coach }
}

function key(k: string, init: KeyboardEventInit = {}, target?: EventTarget): KeyboardEvent {
  const e = new KeyboardEvent('keydown', { key: k, cancelable: true, ...init })
  if (target) Object.defineProperty(e, 'target', { value: target })
  return e
}

describe('useChordWalkKeys — Chords dock is the walk surface', () => {
  it('routes W to the panel (register cycle), never the Coach', () => {
    const { keys, panel, coach } = setup({ chords: true })
    const e = key('w')
    expect(keys.handle(e)).toBe(true)
    expect(e.defaultPrevented).toBe(true)
    expect(panel.toggleSpread).toHaveBeenCalledTimes(1)
    expect(coach.toggleSpread).not.toHaveBeenCalled()
  })

  it('routes chord / inversion / apply / hear keys to the panel', () => {
    const { keys, panel } = setup({ chords: true })
    keys.handle(key('ArrowUp'))
    keys.handle(key('ArrowDown'))
    keys.handle(key('['))
    keys.handle(key(']'))
    keys.handle(key('Enter'))
    keys.handle(key('h'))
    expect(panel.stepSuggest).toHaveBeenNthCalledWith(1, -1)
    expect(panel.stepSuggest).toHaveBeenNthCalledWith(2, 1)
    expect(panel.stepVoicing).toHaveBeenNthCalledWith(1, -1)
    expect(panel.stepVoicing).toHaveBeenNthCalledWith(2, 1)
    expect(panel.applySelectedSuggest).toHaveBeenCalledTimes(1)
    expect(panel.hearSelectedSuggest).toHaveBeenCalledTimes(1)
  })

  it('sends moment-walk keys through runWalk', () => {
    const { keys, panel } = setup({ chords: true })
    keys.handle(key('Tab'))
    keys.handle(key('Tab', { shiftKey: true }))
    keys.handle(key('q'))
    keys.handle(key('d'))
    keys.handle(key('=', {}))
    expect(panel.runWalk).toHaveBeenCalledWith('applyNext')
    expect(panel.runWalk).toHaveBeenCalledWith('prevMoment')
    expect(panel.runWalk).toHaveBeenCalledWith('nextEmpty')
    expect(panel.runWalk).toHaveBeenCalledWith('ditto')
    expect(panel.runWalk).toHaveBeenCalledWith('rootUp')
  })

  it('passes Ctrl+Enter as adoptDetected only with the mod flag', () => {
    const { keys, panel } = setup({ chords: true })
    expect(keys.handle(key('Enter', { ctrlKey: true }), { mod: true })).toBe(true)
    expect(panel.runWalk).toHaveBeenCalledWith('adoptDetected')
  })

  it('adopts Detected with A while the Chords dock is open', () => {
    const { keys, panel } = setup({ chords: true })
    expect(keys.handle(key('a'))).toBe(true)
    expect(panel.runWalk).toHaveBeenCalledWith('adoptDetected')
  })
})

describe('useChordWalkKeys — Coach Chords is the walk surface', () => {
  it('routes W and friends to the Coach', () => {
    const { keys, panel, coach } = setup({ coachShell: true, coachChord: true })
    keys.handle(key('w'))
    keys.handle(key('ArrowUp'))
    keys.handle(key(']'))
    keys.handle(key('h'))
    keys.handle(key('q'))
    keys.handle(key('Enter'))
    expect(coach.toggleSpread).toHaveBeenCalledTimes(1)
    expect(coach.stepSuggest).toHaveBeenCalledWith(-1)
    expect(coach.stepVoicing).toHaveBeenCalledWith(1)
    expect(coach.hear).toHaveBeenCalledTimes(1)
    expect(coach.nextEmpty).toHaveBeenCalledTimes(1)
    expect(coach.apply).toHaveBeenCalledTimes(1)
    expect(panel.toggleSpread).not.toHaveBeenCalled()
  })

  it('never steals Tab / Shift+Tab (Chords-dock-only walking)', () => {
    const { keys, panel, coach } = setup({ coachShell: true, coachChord: true })
    for (const shiftKey of [false, true]) {
      const e = key('Tab', { shiftKey })
      expect(keys.handle(e)).toBe(false)
      expect(e.defaultPrevented).toBe(false)
    }
    keys.dispatch('applyNext')
    keys.dispatch('prevMoment')
    expect(panel.runWalk).not.toHaveBeenCalled()
    expect(coach.apply).not.toHaveBeenCalled()
  })
})

describe('useChordWalkKeys — inactive / guarded', () => {
  it('ignores keys when no walk surface is open', () => {
    const { keys, panel, coach } = setup({})
    const e = key('w')
    expect(keys.chordWalkActive.value).toBe(false)
    expect(keys.handle(e)).toBe(false)
    expect(e.defaultPrevented).toBe(false)
    expect(panel.toggleSpread).not.toHaveBeenCalled()
    expect(coach.toggleSpread).not.toHaveBeenCalled()
  })

  it('ignores keys typed into inputs', () => {
    const { keys, panel } = setup({ chords: true })
    const input = document.createElement('input')
    expect(keys.handle(key('w', {}, input))).toBe(false)
    expect(panel.toggleSpread).not.toHaveBeenCalled()
  })

  it('leaves letter keys to Roles assign but keeps arrows', () => {
    const { keys, panel } = setup({ chords: true, roles: true })
    expect(keys.handle(key('w'))).toBe(false)
    expect(keys.handle(key('h'))).toBe(false)
    expect(keys.handle(key('ArrowUp'))).toBe(true)
    expect(panel.stepSuggest).toHaveBeenCalledWith(-1)
    expect(panel.toggleSpread).not.toHaveBeenCalled()
  })

  it('hear falls back to a plain stack hear only via dispatch when nothing is open', () => {
    const { keys, coach } = setup({})
    keys.dispatch('hear')
    expect(coach.hearStack).toHaveBeenCalledTimes(1)
  })

  it('Coach shell open takes the hear key even with the Chords dock open', () => {
    const { keys, panel, coach } = setup({ chords: true, coachShell: true, coachChord: true })
    keys.dispatch('hear')
    expect(coach.hear).toHaveBeenCalledTimes(1)
    expect(panel.hearSelectedSuggest).not.toHaveBeenCalled()
    expect(keys.chordsPanel.value).toBe(false)
  })

  it('does not require panel methods to exist', () => {
    const host: ChordWalkKeysHost = {
      chordsOpen: () => true,
      coachShellOpen: () => false,
      coachChordMode: () => false,
      rolesAssignActive: () => false,
      panel: () => null,
      coach: {
        stepSuggest: vi.fn(),
        stepVoicing: vi.fn(),
        toggleSpread: vi.fn(),
        apply: vi.fn(),
        hear: vi.fn(),
        nextEmpty: vi.fn(),
        hearStack: vi.fn(),
      },
    }
    const keys = useChordWalkKeys(host)
    expect(() => keys.handle(key('w'))).not.toThrow()
  })
})
