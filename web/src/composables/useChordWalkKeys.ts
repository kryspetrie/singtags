import { computed } from 'vue'
import { matchChordWalkKey, type ChordWalkAction } from '../lib/arranging/chordWalkKeys'
import { isTypingTarget } from '../lib/tagRoll/shortcuts'

/** The Chords dock methods Chord Walk keys call (see TagRollChordsPanel `defineExpose`). */
export interface ChordWalkPanel {
  stepSuggest?: (dir: -1 | 1) => void
  stepVoicing?: (dir: -1 | 1) => void
  toggleSpread?: () => void
  applySelectedSuggest?: () => void
  hearSelectedSuggest?: () => void
  runWalk?: (action: ChordWalkAction) => boolean
}

/** Coach-dock equivalents, used when the Chords dock is not the one open. */
export interface ChordWalkCoach {
  stepSuggest: (dir: -1 | 1) => void
  stepVoicing: (dir: -1 | 1) => void
  toggleSpread: () => void
  apply: () => void
  hear: () => void
  nextEmpty: () => void
  /** Plain stack hear when neither dock is open. */
  hearStack: () => void
}

export interface ChordWalkKeysHost {
  chordsOpen: () => boolean
  coachShellOpen: () => boolean
  coachChordMode: () => boolean
  rolesAssignActive: () => boolean
  panel: () => ChordWalkPanel | null | undefined
  coach: ChordWalkCoach
}

/**
 * Editor keydown glue for Chord Walk: owns "is a walk active?" and routes keymap
 * actions (lib/arranging/chordWalkKeys) to the Chords dock or the Coach dock.
 */
export function useChordWalkKeys(host: ChordWalkKeysHost) {
  /** Chords dock is the walk surface (Coach, when open, takes precedence). */
  const chordsPanel = computed(() => host.chordsOpen() && !host.coachShellOpen())
  const chordWalkActive = computed(
    () => (host.coachShellOpen() && host.coachChordMode()) || host.chordsOpen(),
  )

  /** Run a Chord Walk action (from a key or a dock chip). */
  function dispatch(walk: ChordWalkAction): void {
    const chords = host.chordsOpen()
    // Tab walking is Chords-dock-only — never steal Tab from Coach / browser focus.
    if ((walk === 'applyNext' || walk === 'prevMoment') && !chords) return
    const panel = host.panel()
    const coach = host.coach
    switch (walk) {
      case 'prevSuggest':
      case 'nextSuggest': {
        const dir = walk === 'prevSuggest' ? -1 : 1
        if (chords) panel?.stepSuggest?.(dir)
        else coach.stepSuggest(dir)
        break
      }
      case 'prevVoicing':
      case 'nextVoicing': {
        const dir = walk === 'prevVoicing' ? -1 : 1
        if (chords) panel?.stepVoicing?.(dir)
        else coach.stepVoicing(dir)
        break
      }
      case 'toggleSpread':
        if (chords) panel?.toggleSpread?.()
        else coach.toggleSpread()
        break
      case 'apply':
        if (chords) panel?.applySelectedSuggest?.()
        else coach.apply()
        break
      case 'hear':
        if (host.coachShellOpen()) coach.hear()
        else if (chords) panel?.hearSelectedSuggest?.()
        else coach.hearStack()
        break
      case 'nextEmpty':
        if (chords) panel?.runWalk?.(walk)
        else coach.nextEmpty()
        break
      default:
        // Moment walk: applyNext, Alt+←→, measures, root, quality, ditto, adopt Detected.
        panel?.runWalk?.(walk)
    }
  }

  /** Returns true when the key was a Chord Walk key and has been handled. */
  function handle(e: KeyboardEvent, opts?: { mod?: boolean }): boolean {
    const walk = matchChordWalkKey({
      chordWalkActive: chordWalkActive.value,
      chordsPanel: chordsPanel.value,
      typingTarget: isTypingTarget(e.target),
      rolesAssignActive: host.rolesAssignActive(),
      shiftKey: e.shiftKey,
      altKey: e.altKey,
      ctrlKey: !!opts?.mod,
      key: e.key,
      code: e.code,
    })
    if (!walk) return false
    const chords = host.chordsOpen()
    if ((walk === 'applyNext' || walk === 'prevMoment') && !chords) return false
    e.preventDefault()
    dispatch(walk)
    return true
  }

  return { chordsPanel, chordWalkActive, handle, dispatch }
}
