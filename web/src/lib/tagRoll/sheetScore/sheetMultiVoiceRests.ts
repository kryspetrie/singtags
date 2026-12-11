/**
 * VexFlow’s StaveNote.format:
 * 1) hides the lower rest when two voices share the same duration
 * 2) vertically nudges colliding rests (wrong line / “flipped” half rests)
 *
 * TTBB keeps both rests visible on locked staff lines. Voice orientation
 * (upper sit / lower hang) is a scaleY flip around the line — never a Y
 * translate that pulls the glyph off the line. Same-tick rests stay stacked
 * on one X (no dual-voice xShift).
 */
import { StaveNote, type StaveNote as StaveNoteT } from 'vexflow'

/** Intended VexFlow key-line for rests we placed (survives format nudges). */
const restKeyLineByNote = new WeakMap<object, number>()

/** When true, flip the rest glyph around its staff line (sit ↔ hang). */
const restFlipByNote = new WeakMap<object, boolean>()

export function rememberRestKeyLine(note: StaveNoteT): void {
  try {
    if (!note.isRest()) return
    restKeyLineByNote.set(note, note.getKeyLine(0))
  } catch {
    /* ignore */
  }
}

/**
 * Upper sits (body above line); lower hangs (body below).
 * Half rests sit naturally; whole rests hang naturally — flip the other cases.
 */
export function rememberRestOrientation(
  note: StaveNoteT,
  stemUp: boolean,
  durationKind: 'whole' | 'half' | 'other',
): void {
  try {
    if (!note.isRest()) return
    if (durationKind === 'half') {
      restFlipByNote.set(note, !stemUp) // lower half → hang
    } else if (durationKind === 'whole') {
      restFlipByNote.set(note, stemUp) // upper whole → sit
    } else {
      restFlipByNote.set(note, false)
    }
  } catch {
    /* ignore */
  }
}

function applyRestKeyLine(n: StaveNoteT): void {
  const line = restKeyLineByNote.get(n)
  if (line == null || !Number.isFinite(line)) return
  try {
    if (n.getKeyLine(0) !== line) n.setKeyLine(0, line)
  } catch {
    /* ignore */
  }
}

/** Reflect notehead SVG around the staff-line Y (idempotent per element). */
function applyRestOrientationFlip(n: StaveNoteT): void {
  if (!restFlipByNote.get(n)) return
  const stave = n.getStave()
  if (!stave) return
  let lineY: number
  try {
    lineY = stave.getYForNote(n.getKeyLine(0))
  } catch {
    return
  }
  if (!Number.isFinite(lineY)) return
  for (const h of n.noteHeads ?? []) {
    try {
      const el = h.getSVGElement?.()
      if (!el) continue
      if (el.getAttribute('data-rest-flip') === '1') continue
      const prev = (el.getAttribute('transform') ?? '').trim()
      const flip = `translate(0 ${lineY}) scale(1 -1) translate(0 ${-lineY})`
      el.setAttribute('transform', prev ? `${prev} ${flip}` : flip)
      el.setAttribute('data-rest-flip', '1')
    } catch {
      /* ignore */
    }
  }
}

export function withMultiVoiceRestsKeptVisible<T>(fn: () => T): T {
  const origFormat = StaveNote.format
  const origDraw = StaveNote.prototype.draw
  StaveNote.format = function (notes, state) {
    const ok = origFormat.call(this, notes, state)
    if (notes?.length) {
      for (const n of notes) {
        if (!n.isRest()) continue
        if (n.renderOptions) n.renderOptions.draw = true
        applyRestKeyLine(n)
      }
    }
    return ok
  }
  StaveNote.prototype.draw = function (this: StaveNoteT, ...args: unknown[]) {
    if (this.isRest() && restKeyLineByNote.has(this)) {
      if (this.renderOptions) this.renderOptions.draw = true
      applyRestKeyLine(this)
    }
    const out = origDraw.apply(this, args as [])
    if (this.isRest() && restKeyLineByNote.has(this)) {
      applyRestOrientationFlip(this)
    }
    return out
  }
  try {
    return fn()
  } finally {
    StaveNote.format = origFormat
    StaveNote.prototype.draw = origDraw
  }
}
