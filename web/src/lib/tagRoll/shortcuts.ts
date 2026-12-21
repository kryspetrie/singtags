/**
 * Tag Studio keyboard shortcut catalog (display + matching).
 */

export type TagRollShortcut = {
  id: string
  keys: string
  label: string
  group: 'modes' | 'entry' | 'transport' | 'edit' | 'duration' | 'parts' | 'harmonize' | 'nav'
}

export const TAG_ROLL_SHORTCUTS: readonly TagRollShortcut[] = [
  { id: 'mode-view', keys: 'V', label: 'View mode', group: 'modes' },
  { id: 'mode-compose', keys: 'E', label: 'Compose mode', group: 'modes' },
  { id: 'mode-lyrics', keys: 'Y', label: 'Toggle Lyrics lane', group: 'modes' },
  {
    id: 'note-entry',
    keys: 'N',
    label: 'Toggle Note Entry mode (type A–G to place notes at the cursor)',
    group: 'entry',
  },
  {
    id: 'entry-letter',
    keys: 'A–G',
    label: 'Entry: place a note at the cursor (key-signature spelling, nearest octave) and hear it',
    group: 'entry',
  },
  {
    id: 'entry-accidental',
    keys: '+ / −',
    label: 'Entry: raise / lower the note a semitone (or arm a sharp / flat for the next letter)',
    group: 'entry',
  },
  {
    id: 'entry-advance',
    keys: 'Tab',
    label: 'Entry: move to the end of this note · on an empty slot, enter a rest',
    group: 'entry',
  },
  {
    id: 'entry-back',
    keys: 'Shift+Tab',
    label: 'Entry: step back one slot (selects that note)',
    group: 'entry',
  },
  {
    id: 'entry-scale',
    keys: '↑ / ↓',
    label: 'Entry: move the note to the next / previous scale tone (+ hear) · Shift = semitone',
    group: 'entry',
  },
  {
    id: 'entry-octave',
    keys: 'PgUp / PgDn',
    label: 'Entry: note up / down an octave (+ hear) · Ctrl+↑/↓ also works',
    group: 'entry',
  },
  {
    id: 'entry-slots',
    keys: '← / →',
    label: 'Entry: previous / next slot on this part — type a letter to overwrite · Shift = measure',
    group: 'entry',
  },
  {
    id: 'entry-part',
    keys: 'Alt+T/L/R/B',
    label: 'Entry: switch part (plain B is the note B)',
    group: 'entry',
  },
  {
    id: 'entry-exit',
    keys: 'N / Esc',
    label: 'Entry: leave Note Entry mode (Esc clears selection first)',
    group: 'entry',
  },
  {
    id: 'sheet-layout-edit',
    keys: 'Format / Esc',
    label:
      'Sheet layout edit: Format opens marks + measure lane; drag chord / tempo / lyric / rest marks; click empty clears mark; Alt-click measure; arrows nudge; Esc finishes',
    group: 'modes',
  },
  {
    id: 'tuplet-tool',
    keys: 'T',
    label: 'Tuplet tool — choose ratio, drag a written span; Enter edits pitches',
    group: 'modes',
  },
  {
    id: 'tuplet-edit',
    keys: 'Enter',
    label: 'Edit selected tuplet (double-click band also works)',
    group: 'edit',
  },
  {
    id: 'tie-notes',
    keys: 'Shift+T',
    label: 'Tie / untie two selected adjacent same-pitch notes',
    group: 'edit',
  },
  { id: 'play-pause', keys: 'Space', label: 'Play / stop (return to playback start)', group: 'transport' },
  {
    id: 'pause-enter',
    keys: 'Enter',
    label: 'Play / pause in place (cursor stays) — Chord Walk owns Enter for Apply while walk is active',
    group: 'transport',
  },
  { id: 'stop', keys: 'S', label: 'Stop — return to playback start', group: 'transport' },
  { id: 'return-zero', keys: 'Home', label: 'Go to beginning', group: 'transport' },
  {
    id: 'hear-stack',
    keys: 'H',
    label: 'Play stack at cursor (+ Sketch/Detected chords per mixer)',
    group: 'transport',
  },
  { id: 'hear-sketch', keys: 'J', label: 'Hear Chords-lane sketch chord (ignore stacks)', group: 'transport' },
  {
    id: 'cycle-detected-alt',
    keys: 'A',
    label: 'Cycle Detected chord alt at cursor (+ hear)',
    group: 'transport',
  },
  { id: 'playhead-left', keys: ',', label: 'Move playhead left (grid)', group: 'transport' },
  { id: 'playhead-right', keys: '.', label: 'Move playhead right (grid)', group: 'transport' },
  {
    id: 'cursor-left',
    keys: '←',
    label:
      'Sheet: previous stack (+ hear) · else previous note (same part) / playhead left',
    group: 'transport',
  },
  {
    id: 'cursor-right',
    keys: '→',
    label: 'Sheet: next stack (+ hear) · else next note (same part) / playhead right',
    group: 'transport',
  },
  {
    id: 'sheet-measure-left',
    keys: 'Shift+←',
    label: 'Sheet: previous measure start (silent)',
    group: 'transport',
  },
  {
    id: 'sheet-measure-right',
    keys: 'Shift+→',
    label: 'Sheet: next measure start (silent)',
    group: 'transport',
  },
  // Chord Walk mirrors Note Entry: Tab/Shift+Tab step the pass, ↑↓ change the
  // current item, Shift+←→ jump measures. Plain ←→ stay with note/slot nav so
  // moment skip uses Alt+←→ (Chords dock). Shared letters (H, [/], Enter, +/-)
  // are owned by Chord Walk while the Chords dock / walk is active.
  {
    id: 'chord-walk-up',
    keys: '↑',
    label: 'Chord Walk: previous chord in the list / Coach rank (brief hear) — like Entry ↑ for the current item',
    group: 'harmonize',
  },
  {
    id: 'chord-walk-down',
    keys: '↓',
    label: 'Chord Walk: next chord in the list / Coach rank (brief hear)',
    group: 'harmonize',
  },
  {
    id: 'chord-walk-voicing-prev',
    keys: '[',
    label: 'Chord Walk: previous inversion (brief hear) — overrides Shorter while walk is active',
    group: 'harmonize',
  },
  {
    id: 'chord-walk-voicing-next',
    keys: ']',
    label: 'Chord Walk: next inversion (brief hear) — overrides Longer while walk is active',
    group: 'harmonize',
  },
  {
    id: 'chord-walk-spread',
    keys: 'W',
    label: 'Chord Walk: cycle register — Closed / Spread / Low bass / Low pair / High tenor (brief hear)',
    group: 'harmonize',
  },
  {
    id: 'chord-walk-apply',
    keys: 'F / Enter',
    label: 'Chord Walk: Apply here (Enter — overrides Play/pause while walk is active)',
    group: 'harmonize',
  },
  {
    id: 'chord-walk-tab',
    keys: 'Tab',
    label: 'Chord Walk: apply + next moment (like Entry Tab advance; Detected seed → Sketch)',
    group: 'harmonize',
  },
  {
    id: 'chord-walk-shift-tab',
    keys: 'Shift+Tab',
    label: 'Chord Walk: previous moment, no write (like Entry Shift+Tab back)',
    group: 'harmonize',
  },
  {
    id: 'chord-walk-moment-prev',
    keys: 'Alt+←',
    label: 'Chord Walk: previous moment, no write (plain ← still moves notes / Entry slots)',
    group: 'harmonize',
  },
  {
    id: 'chord-walk-moment-next',
    keys: 'Alt+→',
    label: 'Chord Walk: next moment, no write (plain → still moves notes / Entry slots)',
    group: 'harmonize',
  },
  {
    id: 'chord-walk-measure-prev',
    keys: 'Shift+←',
    label: 'Chord Walk: previous measure (silent) — same gesture as Entry / Sheet',
    group: 'harmonize',
  },
  {
    id: 'chord-walk-measure-next',
    keys: 'Shift+→',
    label: 'Chord Walk: next measure (silent) — same gesture as Entry / Sheet',
    group: 'harmonize',
  },
  {
    id: 'chord-walk-root',
    keys: '+ / −',
    label: 'Chord Walk: root up / down a semitone (same keys as Entry accidental)',
    group: 'harmonize',
  },
  {
    id: 'chord-walk-quality',
    keys: "; / '",
    label: 'Chord Walk: previous / next chord quality',
    group: 'harmonize',
  },
  {
    id: 'chord-walk-ditto',
    keys: 'D',
    label: 'Chord Walk: ditto — pick the previous chord again',
    group: 'harmonize',
  },
  {
    id: 'chord-walk-adopt',
    keys: 'Ctrl+Enter',
    label: 'Chord Walk: adopt all Detected in scope',
    group: 'harmonize',
  },
  {
    id: 'chord-walk-hear',
    keys: 'H',
    label: 'Chord Walk: hear selected / stack (same H as Play stack)',
    group: 'harmonize',
  },
  {
    id: 'chord-walk-empty',
    keys: 'Q',
    label: 'Chord Walk: next moment with no Sketch chord',
    group: 'harmonize',
  },
  {
    id: 'note-up',
    keys: '↑',
    label: 'Select note above in stack (Shift+↑ move semitone) — Chord Walk owns ↑ while Chords is open',
    group: 'edit',
  },
  {
    id: 'note-down',
    keys: '↓',
    label: 'Select note below in stack (Shift+↓ move semitone) — Chord Walk owns ↓ while Chords is open',
    group: 'edit',
  },
  {
    id: 'note-left',
    keys: 'Shift+←',
    label: 'Move selected note(s) left (grid) — Chord Walk / Sheet measure jump when those modes own keys',
    group: 'edit',
  },
  {
    id: 'note-right',
    keys: 'Shift+→',
    label: 'Move selected note(s) right (grid) — Chord Walk / Sheet measure jump when those modes own keys',
    group: 'edit',
  },
  { id: 'undo', keys: 'Ctrl+Z', label: 'Undo', group: 'edit' },
  { id: 'redo', keys: 'Ctrl+Shift+Z', label: 'Redo', group: 'edit' },
  {
    id: 'delete',
    keys: 'Del',
    label: 'Delete selected note(s) / tuplet / Sketch·Detected chord (leave empty space)',
    group: 'edit',
  },
  {
    id: 'sketch-split',
    keys: '|',
    label: 'Split selected Sketch chord at playhead (same chord left + right)',
    group: 'edit',
  },
  { id: 'deselect', keys: 'Esc', label: 'Close panel / clear tool / deselect', group: 'edit' },
  { id: 'select-all', keys: 'Ctrl+A', label: 'Select all notes', group: 'edit' },
  { id: 'copy', keys: 'Ctrl+C', label: 'Copy selected notes / tuplet / section', group: 'edit' },
  { id: 'cut', keys: 'Ctrl+X', label: 'Cut selected notes / tuplet / section', group: 'edit' },
  { id: 'paste', keys: 'Ctrl+V', label: 'Paste at playhead (notes or tuplet unit)', group: 'edit' },
  { id: 'marquee', keys: 'Drag empty', label: 'Marquee-select notes', group: 'edit' },
  {
    id: 'shift-range',
    keys: 'Shift+Click',
    label: 'With a note selected: select inclusive range through the clicked note',
    group: 'edit',
  },
  { id: 'multi-add', keys: 'Ctrl+Click', label: 'Toggle note in selection; empty places a note', group: 'edit' },
  {
    id: 'melody-pass',
    keys: 'Roles',
    label: 'Melody part + Strong/Passing (toolbar Roles; sheet outlines the tune)',
    group: 'edit',
  },
  {
    id: 'pan-shift',
    keys: 'Shift+drag',
    label: 'Pan the grid when nothing is selected (or use Hand tool)',
    group: 'nav',
  },
  { id: 'pointer-edit', keys: '', label: 'Edit pointer — place / select notes', group: 'nav' },
  { id: 'pointer-pan', keys: '', label: 'Hand tool — drag to pan the grid', group: 'nav' },
  { id: 'dur-1', keys: '1', label: 'Whole note', group: 'duration' },
  { id: 'dur-2', keys: '2', label: 'Half note', group: 'duration' },
  { id: 'dur-3', keys: '3', label: 'Quarter note', group: 'duration' },
  { id: 'dur-4', keys: '4', label: 'Eighth note', group: 'duration' },
  { id: 'dur-5', keys: '5', label: 'Sixteenth note', group: 'duration' },
  { id: 'dur-6', keys: '6', label: '32nd note', group: 'duration' },
  {
    id: 'dur-shorter',
    keys: '[',
    label: 'Shorter note length (Chord Walk owns [ for inversion while walk is active)',
    group: 'duration',
  },
  {
    id: 'dur-longer',
    keys: ']',
    label: 'Longer note length (Chord Walk owns ] for inversion while walk is active)',
    group: 'duration',
  },
  {
    id: 'dur-dot',
    keys: '.',
    label: 'With notes selected: toggle dotted length · else playhead right',
    group: 'duration',
  },
  {
    id: 'dur-dot-shift',
    keys: 'Shift+.',
    label: 'Toggle dotted length (selected notes / entering duration)',
    group: 'duration',
  },
  { id: 'part-tenor', keys: 'T', label: 'Select Tenor', group: 'parts' },
  { id: 'part-lead', keys: 'L', label: 'Select Lead', group: 'parts' },
  { id: 'part-bari', keys: 'R', label: 'Select Bari', group: 'parts' },
  { id: 'part-bass', keys: 'B', label: 'Select Bass', group: 'parts' },
  { id: 'part-cycle', keys: 'C', label: 'Cycle to next part (Clear role in Roles mode)', group: 'parts' },
  { id: 'part-custom', keys: 'Parts…', label: 'Assign keys for extra parts', group: 'parts' },
  { id: 'harmonize', keys: 'M', label: 'Open Chords (Melody part in Roles mode)', group: 'harmonize' },
  { id: 'roles', keys: 'Melody', label: 'Hand the melody to another part (toolbar)', group: 'harmonize' },
  { id: 'assign-roles-melody', keys: 'M', label: 'Set Melody part (Roles mode)', group: 'harmonize' },
  { id: 'shortcuts', keys: '?', label: 'Show keyboard shortcuts', group: 'nav' },
  { id: 'zoom-time', keys: 'Scroll', label: 'Zoom time', group: 'nav' },
  { id: 'pan-pitch', keys: 'Shift+Scroll', label: 'Pan pitch', group: 'nav' },
  { id: 'pan-drag', keys: 'Drag empty', label: 'Pan the roll', group: 'nav' },
] as const

const BY_ID = new Map(TAG_ROLL_SHORTCUTS.map((s) => [s.id, s]))

export function getTagRollShortcut(id: string): TagRollShortcut | undefined {
  return BY_ID.get(id)
}

/**
 * Native hover tooltip text: “Label (Shortcut)”.
 * Pass keys when the control has a shortcut; omit for unlabeled actions.
 */
export function tagRollTip(label: string, keys?: string | null): string {
  const text = label.trim()
  const k = typeof keys === 'string' ? keys.trim() : ''
  if (!k) return text
  const suffix = `(${k})`
  if (text.endsWith(suffix) || text.includes(` ${suffix}`)) return text
  return `${text} ${suffix}`
}

/** Tooltip from catalog id, with optional label override. */
export function tipByShortcutId(id: string, labelOverride?: string): string {
  const s = getTagRollShortcut(id)
  if (!s) return labelOverride?.trim() || id
  return tagRollTip(labelOverride ?? s.label, s.keys)
}

export function isTypingTarget(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false
  const tag = el.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true
  return el.isContentEditable
}

export function matchModKey(e: KeyboardEvent): boolean {
  return e.ctrlKey || e.metaKey
}
