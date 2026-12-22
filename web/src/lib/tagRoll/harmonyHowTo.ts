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
      'Chords picks a root and quality for the current Lead note or Sketch/Detected span. Picks stay as drafts while you walk, so Play can hear the progression. Apply or Apply all writes Sketch; Stack also places TTBB under Lead. Reset all drops the drafts.',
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
    title: 'Keyboard pass',
    body:
      'Walk the whole piece without the mouse. The overlay bar shows keys and where you are among chord moments (Sketch chords, Detected guesses and bare melody notes). Changed chords appear on the Drafts lane until you Apply or Reset one, Apply all, or Reset all. The chord list marks the sounding stack (St), Sketch (Sk), Detected (Det), and a tritone substitute (Tri) when Lead allows the swap.',
    steps: [
      'Same bones as Note Entry: Tab keeps the auditioned chord and advances, Shift+Tab goes back, ←/→ (or Alt+←/→) step moments, Shift+←/→ jump a measure. Play hears every draft. On the Drafts lane, Original hears the previous chord for a moment without dropping the draft. Finish with Apply all or Reset all before closing.',
      "↑/↓ cycle the chord list (like Entry ↑/↓ for the current item), ; / ' change quality, [ / ] change inversion, + / − move among roots that contain the melody, D repeats the previous chord.",
      'Q finds the next empty Sketch moment, F/Enter applies here, H hears, A is Lock All (every Detected chord in scope into Sketch). On Sketch chords write depth stays Sketch; on Detected or empty spots Stack stays available.',
    ],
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
    title: 'Detected',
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

/** Chords panel how-to; Coach copy only when Coach is available (beta). */
export function chordsHowTo(coach: boolean): readonly HarmonyHowToSection[] {
  if (coach) return HARMONIZE_PANEL_HOWTO
  return HARMONIZE_PANEL_HOWTO.filter((s) => s.title !== 'Catalog vs Coach').map((s) =>
    s.title === 'Workflow'
      ? {
          ...s,
          body: 'Optional: paint or Lock a Sketch map, audition, then Realize (batch) or Stack (one moment) for sung parts. Undo is global (Ctrl+Z).',
        }
      : s,
  )
}

/** Bottom-lane overview; Coach copy only when Coach is available (beta). */
export function harmonyStripHowTo(coach: boolean): readonly HarmonyHowToSection[] {
  if (coach) return HARMONY_STRIP_HOWTO
  return HARMONY_STRIP_HOWTO.filter((s) => s.title !== 'Coach').map((s) =>
    s.title === 'Sketch'
      ? {
          ...s,
          body: 'Optional harmony map you paint or Lock from Detected. Realize turns it into TTBB under Lead. Collapse it anytime.',
        }
      : s,
  )
}

export function formatHowToPlain(sections: readonly HarmonyHowToSection[]): string {
  return sections
    .map((s) => {
      const steps = s.steps?.map((x, i) => `${i + 1}. ${x}`).join('\n') ?? ''
      return `${s.title}\n${s.body}${steps ? `\n${steps}` : ''}`
    })
    .join('\n\n')
}
