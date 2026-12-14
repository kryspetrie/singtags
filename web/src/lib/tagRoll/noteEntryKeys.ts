/**
 * Key → action resolver for Tag Studio keyboard note entry mode.
 * Pure so the (very large) editor view only has to execute the result.
 */
import { entryLetterFromKey, type EntryLetter } from './noteEntry'

export type NoteEntryKeyEvent = {
  key: string
  code?: string
  shiftKey: boolean
  altKey: boolean
  ctrlKey: boolean
  metaKey: boolean
  repeat?: boolean
}

export type NoteEntryKeyContext = {
  /** Entry mode is on. */
  active: boolean
  /** Project is in read-only View mode. */
  readOnly: boolean
  /** Chord Walk / modal owns the keyboard — entry keys step aside. */
  suspended: boolean
  /** At least one note is selected. */
  hasSelection: boolean
  /** A panel / tool that Esc should close first is open. */
  overlayOpen: boolean
}

export type NoteEntryAction =
  | { type: 'letter'; letter: EntryLetter }
  | { type: 'advance' }
  | { type: 'back' }
  | { type: 'slot'; dir: -1 | 1 }
  | { type: 'measure'; dir: -1 | 1 }
  | { type: 'scale'; dir: -1 | 1 }
  | { type: 'octave'; dir: -1 | 1 }
  | { type: 'accidental'; delta: -1 | 1 }
  | { type: 'part'; letter: string }
  | { type: 'exit' }
  /** Handled (preventDefault) but nothing to do. */
  | { type: 'swallow' }

/** Letter from `KeyboardEvent.code` (Alt+letter often changes `key` on macOS). */
function codeLetter(e: NoteEntryKeyEvent): string | null {
  const m = /^Key([A-Z])$/.exec(e.code ?? '')
  if (m) return m[1]!.toLowerCase()
  return e.key.length === 1 && /[a-z]/i.test(e.key) ? e.key.toLowerCase() : null
}

/**
 * Resolve a key press while entry mode is on. Returns null to fall through to
 * the normal editor shortcuts (durations, transport, Delete, Ctrl+Z, …).
 */
export function resolveNoteEntryKey(
  e: NoteEntryKeyEvent,
  ctx: NoteEntryKeyContext,
): NoteEntryAction | null {
  if (!ctx.active || ctx.readOnly || ctx.suspended) return null
  const mod = e.ctrlKey || e.metaKey
  const key = e.key

  // Ctrl+↑/↓ = octave; every other Ctrl/Meta combo is a normal shortcut.
  if (mod) {
    if (!e.altKey && !e.shiftKey) {
      if (key === 'ArrowUp') return { type: 'octave', dir: 1 }
      if (key === 'ArrowDown') return { type: 'octave', dir: -1 }
    }
    return null
  }

  // Alt+T/L/R/B… selects a part without stealing the plain letters.
  if (e.altKey) {
    if (e.shiftKey) return null
    const letter = codeLetter(e)
    return letter ? { type: 'part', letter } : null
  }

  if (key === 'Tab') {
    if (e.ctrlKey || e.metaKey) return null
    return e.shiftKey ? { type: 'back' } : { type: 'advance' }
  }

  if (key === 'Escape') {
    if (ctx.hasSelection || ctx.overlayOpen) return null
    return { type: 'exit' }
  }

  if (key === 'PageUp') return { type: 'octave', dir: 1 }
  if (key === 'PageDown') return { type: 'octave', dir: -1 }

  if (key === '+' || key === '=') return { type: 'accidental', delta: 1 }
  if (key === '-' || key === '_') return { type: 'accidental', delta: -1 }

  if (key === 'ArrowLeft' || key === 'ArrowRight') {
    const dir = key === 'ArrowLeft' ? -1 : 1
    return e.shiftKey ? { type: 'measure', dir } : { type: 'slot', dir }
  }
  if (key === 'ArrowUp' || key === 'ArrowDown') {
    // Shift+↑/↓ keeps the chromatic semitone nudge.
    if (e.shiftKey) return null
    if (!ctx.hasSelection) return { type: 'swallow' }
    return { type: 'scale', dir: key === 'ArrowUp' ? 1 : -1 }
  }

  if (!e.shiftKey) {
    if (key === 'n' || key === 'N') return { type: 'exit' }
    const letter = entryLetterFromKey(key)
    if (letter) return e.repeat ? { type: 'swallow' } : { type: 'letter', letter }
  }
  return null
}
