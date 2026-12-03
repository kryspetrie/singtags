/**
 * How-to copy for Tag Studio harmony tools (Chords panel + chord lanes).
 * Kept as data so UI stays thin and tips stay consistent.
 * Lane “i” tips stay short (overview only) — hover popovers are not manuals.
 */

export type HarmonyHowToSection = {
  title: string
  body: string
  steps?: readonly string[]
}

/** Chords panel: declare vs realize, vs Coach. */
export const HARMONIZE_PANEL_HOWTO: readonly HarmonyHowToSection[] = [
  {
    title: 'What this panel is for',
    body:
      'Chords picks a root and quality for the current Lead note or Sketch/Detected span. Preview by ear, then Apply — Sketch writes the map; Stack also places TTBB under Lead.',
  },
  {
    title: 'Melody handoff',
    body:
      'Lead carries the tune by default. Toolbar → Melody, then M on a note, hands the melody to that part until the next change. The sheet draws a dashed line across the handoff.',
  },
  {
    title: 'Sketch vs Stack',
    body:
      'Same chord list. Sketch updates the harmony map only. Stack also writes a TTBB voicing for this melody note. Detect → Lock All / Lock Chord promotes hole guesses into Sketch without inventing stacks.',
  },
  {
    title: 'Catalog vs Coach',
    body:
      'Catalog lists chords flat. Coach ranks the same list for the moment under focus. Apply always writes the chord you selected — not a different Coach MIDI stack.',
  },
  {
    title: 'Workflow',
    body:
      'Optional: paint or Lock a Sketch map, audition, then Realize (batch) or Stack (one moment) for sung parts. Path Optimize on Coach → Auto can fill/revoice a range. Undo is global (Ctrl+Z).',
  },
]

/** Alias used by TagRollChordsPanel. */
export const HARMONIZE_HOWTO = HARMONIZE_PANEL_HOWTO
export const CHORDS_HOWTO = HARMONIZE_PANEL_HOWTO

/** Toolbar melody handoff (Lead until the tune moves to another part). */
export const ROLES_HOWTO: readonly HarmonyHowToSection[] = [
  {
    title: 'What Melody is for',
    body:
      'Lead carries the tune until you say otherwise. Select the note where the melody moves to another part and press M. That part stays the melody until the next handoff. The sheet draws a dashed line across the change.',
  },
  {
    title: 'Quick keys',
    body: 'M hands the melody to the selected note. Press M on that same note to undo. Arrows move the selection.',
  },
]

/** Sketch lane gutter (empty-state info). */
export const SKETCH_LANE_HOWTO: readonly HarmonyHowToSection[] = [
  {
    title: 'Sketch map',
    body:
      'Optional harmony map on the timeline. Paint spans, or promote Detect guesses with Lock All / Lock Chord. Enter on empty text leaves a blank (—) slot; Tab walks left-to-right. Realize writes TTBB under Lead.',
  },
]

/**
 * Media-bar “i” for Lyrics / Detected / Coach / Sketch / Mods — short overviews only.
 */
export const HARMONY_STRIP_HOWTO: readonly HarmonyHowToSection[] = [
  {
    title: 'Sketch',
    body: 'Optional harmony map you paint or Lock from Detect. Realize turns it into TTBB under Lead. Collapse it anytime — Coach does not force it open.',
  },
  {
    title: 'Detect',
    body: 'Automatic chord guesses in Sketch holes. Lock All promotes every guess in scope; Lock Chord promotes the one open in Chords.',
  },
  {
    title: 'Coach',
    body: 'Guided arranging, ranked alternatives, Check, and Path Optimize. Homes follow Lead + Sketch; diamond confirms a draft home on the Coach lane.',
  },
  {
    title: 'Lyrics',
    body: 'Type syllables on the active part; Space and Dash advance note to note.',
  },
  {
    title: 'Mods',
    body: 'Tempo changes, fermatas, and ramps that shape playback feel.',
  },
]

export function formatHowToPlain(sections: readonly HarmonyHowToSection[]): string {
  return sections
    .map((s) => {
      const steps = s.steps?.map((x, i) => `${i + 1}. ${x}`).join('\n') ?? ''
      return `${s.title}\n${s.body}${steps ? `\n${steps}` : ''}`
    })
    .join('\n\n')
}
