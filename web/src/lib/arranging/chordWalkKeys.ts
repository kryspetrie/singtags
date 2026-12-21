/**
 * Chord Walk keymap — pure matchers for Coach Chords / Harmonize.
 *
 * Precedence (caller enforces): not typing target; Roles-assign may steal
 * letter keys — Chord Walk letters only when assign-roles is off.
 *
 * Keyboard-first chord pass: ↑↓ chords, [/] inversion, W spread, F/Enter apply,
 * Tab apply + next moment / Shift+Tab previous, H hear, Q next empty.
 * Chords panel only (`chordsPanel`): Alt+←→ step moments (plain ←→ keep note
 * stepping), Shift+←→ measures, +/- root, ;/' quality, D ditto, Ctrl+Enter
 * adopt Detected. Plain `<`/`>` stay with the editor (dotted duration).
 */

export type ChordWalkAction =
  | 'prevSuggest'
  | 'nextSuggest'
  | 'prevVoicing'
  | 'nextVoicing'
  | 'toggleSpread'
  | 'apply'
  | 'applyNext'
  | 'prevMoment'
  | 'nextMoment'
  | 'prevMeasure'
  | 'nextMeasure'
  | 'rootUp'
  | 'rootDown'
  | 'prevQuality'
  | 'nextQuality'
  | 'ditto'
  | 'adoptDetected'
  | 'hear'
  | 'nextEmpty'

export type ChordWalkKeyContext = {
  /** Coach Chords (choose) or Harmonize suggest active. */
  chordWalkActive: boolean
  /** The Chords panel itself is open (enables moment / root / quality keys). */
  chordsPanel?: boolean
  /** Focus is an input / textarea / contenteditable. */
  typingTarget: boolean
  /** Toolbar Roles assign mode — letter hotkeys conflict. */
  rolesAssignActive: boolean
  shiftKey: boolean
  ctrlKey?: boolean
  altKey?: boolean
  metaKey?: boolean
  /** Key from KeyboardEvent.key */
  key: string
}

/**
 * Map a keydown to a Chord Walk action, or null if not handled.
 */
export function matchChordWalkKey(ctx: ChordWalkKeyContext): ChordWalkAction | null {
  if (!ctx.chordWalkActive || ctx.typingTarget) return null
  if (ctx.metaKey) return null

  // Alt+←/→: skip chord moments without writing. Plain ←/→ stay with note nav.
  if (ctx.altKey) {
    if (ctx.chordsPanel && !ctx.shiftKey && !ctx.ctrlKey) {
      if (ctx.key === 'ArrowLeft') return 'prevMoment'
      if (ctx.key === 'ArrowRight') return 'nextMoment'
    }
    return null
  }

  // Ctrl+Enter: adopt every Detected chord in scope into Sketch (Chords panel).
  if (ctx.ctrlKey) {
    return ctx.chordsPanel && ctx.key === 'Enter' ? 'adoptDetected' : null
  }

  // Tab walks moments (Shift+Tab always previous). Allowed with Shift.
  if (ctx.key === 'Tab') {
    return ctx.shiftKey ? 'prevMoment' : 'applyNext'
  }

  if (ctx.chordsPanel) {
    // Shift+←→ jump measures (silent) — same idea as Sheet view.
    if (ctx.shiftKey) {
      if (ctx.key === 'ArrowLeft') return 'prevMeasure'
      if (ctx.key === 'ArrowRight') return 'nextMeasure'
      // Shift+= is '+'. Do not bind Shift+, / Shift+. (`<>`) — those toggle dotted.
      if (ctx.key === '+') return 'rootUp'
    } else {
      // Root nudge while the dock owns the keyboard (Note Entry is suspended).
      if (ctx.key === '=') return 'rootUp'
      if (ctx.key === '-') return 'rootDown'
      // Quality cycle — ; / ' do not collide with dotted duration or playhead.
      if (ctx.key === ';') return 'prevQuality'
      if (ctx.key === "'") return 'nextQuality'
    }
  }

  if (ctx.shiftKey) return null

  switch (ctx.key) {
    case 'ArrowUp':
      return 'prevSuggest'
    case 'ArrowDown':
      return 'nextSuggest'
    case '[':
      return 'prevVoicing'
    case ']':
      return 'nextVoicing'
    default:
      break
  }

  if (ctx.rolesAssignActive) return null

  // Enter and F both Apply (sketch vs stacks follows Harmonize/Coach mode).
  if (ctx.key === 'Enter' || ctx.key === 'f' || ctx.key === 'F') return 'apply'

  const k = ctx.key.length === 1 ? ctx.key.toLowerCase() : ctx.key
  if (k === 'w') return 'toggleSpread'
  if (k === 'h') return 'hear'
  if (k === 'q') return 'nextEmpty'
  if (ctx.chordsPanel && k === 'd') return 'ditto'
  return null
}

export function isTypingTarget(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false
  const tag = el.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true
  if (el.isContentEditable) return true
  return !!el.closest('[contenteditable="true"]')
}
