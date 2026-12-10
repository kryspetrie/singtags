/**
 * VexFlow’s StaveNote.format hides the lower rest when two voices share the
 * same rest duration (piano “one rest for both hands”). TTBB needs both rests.
 * Re-enable drawing after each format pass during sheet engrave.
 */
import { StaveNote } from 'vexflow'

export function withMultiVoiceRestsKeptVisible<T>(fn: () => T): T {
  const orig = StaveNote.format
  StaveNote.format = function (notes, state) {
    const ok = orig.call(this, notes, state)
    if (notes?.length) {
      for (const n of notes) {
        if (n.isRest() && n.renderOptions) n.renderOptions.draw = true
      }
    }
    return ok
  }
  try {
    return fn()
  } finally {
    StaveNote.format = orig
  }
}
