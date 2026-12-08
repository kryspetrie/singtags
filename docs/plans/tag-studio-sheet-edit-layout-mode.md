# Tag Studio — Sheet “Edit layout” mode

> **Status:** Phase 0 in progress  

> **Created:** 2026-04-08  
> **Goal:** Add an explicit **Edit layout** mode for sheet view that makes every movable engraving affordance visible, shows the measure Layout lane + Format dock, and evolves spatial Format sliders into on-canvas drag handles where that is clearer.  
> **Related:** [tag-studio-sheet-view.md](tag-studio-sheet-view.md), [tag-studio-ux-polish.md](tag-studio-ux-polish.md), [tag-roll.md](tag-roll.md)

---

## 1. Product intent

Sheet view started as a **read-only score reader**. It has grown a second job: **visual layout polish** — chord/tempo mark placement, measure-section lifts, lyric lane nudges, stave/system spacing, page margins.

Those tools are currently split across:

| Surface | What it edits | Discoverability |
| --- | --- | --- |
| On-score drag | Per-mark chord / tempo / fermata / rit. `dx`/`dy` | Works, but no “edit mode” chrome; easy to miss |
| Format dock | Globals, spacing, lyrics, fonts, page | Manual **Format** toggle; competes with Coach/Chords docks |
| Layout lane | Per-measure layout **sections** (place / stretch / move) | Always on in sheet view; Y lifts only via Format |
| Auto spacing / auto-fix | Global baseline + per-measure overlap lifts | Easy to misunderstand as “keep widening” |

**Edit layout mode** is the product answer to: *“What can I move, and where are the tools for it?”*

### Non-goals (this plan)

- Note entry, lyric text editing, or pitch drag on the staff (Compose / Lyrics modes remain the content editors).
- Replacing the Format dock entirely — it stays the home for non-spatial prefs (fonts, weights, label modes, toggles).
- Per-syllable lyric free-drag in v1 (called out as a follow-on; see §7).

---

## 2. Current state (as of this plan)

### 2.1 Modes today

- `view.mode === 'view'` + `scoreSurface === 'sheet'` → sheet viewport + **always-visible** Layout lane.
- Format dock opens from toolbar **Format**; closes when leaving sheet or opening Coach/Chords/etc.
- Marks are draggable anytime in sheet view; no dedicated “layout editing” chrome.

### 2.2 Already on-canvas / gesture-driven

| Affordance | Storage | Reset |
| --- | --- | --- |
| Chord mark drag | `view.sheetChordMarkLayout[id]` (`dx`/`dy`) | Double-click mark; **Reset mark offsets** |
| Tempo / fermata / rit. drag | `tempoMarkers[].layout` / `expressions[].layout` | Same |
| Measure Layout lane place/stretch/move | `view.sheetMeasureLayout` sections | Clear section / Delete |
| Pan, playhead scrub, Ctrl+wheel bar density, page display zoom | scroll / playhead / `sheetZoom` / `sheetPageViewZoom` | N/A |

### 2.3 Spatial prefs that are slider-only (or Format-only)

Strong candidates to become **on-canvas handles in Edit layout** (see §6):

| Control | Pref | Semantic |
| --- | --- | --- |
| Global Chord lift | `sheetChordOffsetY` | Whole chord band Y |
| Global Tempo / expr lift | `sheetExprOffsetY` | Tempo/fermata/rit band Y |
| Per-section Chord / Expr lift | `sheetMeasureLayout[*].chordOffsetY` / `exprOffsetY` | Same, scoped to lane selection |
| Chord gap | `sheetChordGap` | Staff → chord band air |
| Expression headroom | `sheetTopMargin` | Top content pad / headroom |
| Ramp band | `sheetRampBandScale` | rit/accel band height |
| Between clefs | `sheetStaveGap` + `sheetStaveGapFine` | Inter-staff gap (lyric room) |
| System rows | `sheetSystemGap` | Between wrapped systems (page) |
| Below staff | `sheetBottomMargin` | Tail under bottom staff |
| Clef area | `sheetClefGutter` | Left system gutter |
| Page margins | `sheetMargin*In` | Paper inset |
| Per-part lyric lane nudge | `sheetLyricOffsets[partId]` | Whole-part vertical lane |
| Score Size | `sheetScoreScale` | Global engraving scale |
| Bar width / note spacing / min bar / density | `sheetMeasureScale`, `sheetNoteSpacing`, `sheetMinBarWidth`, `sheetZoom` | Horizontal packing |

Also in the model but **no Format UI** today: `sheetBeatStretch`, `sheetTimeFactor`, `sheetPadding`; per-measure `topHeadroom` / `noteSpacing` / `barDensity` fields exist on `sheetMeasureLayout` without controls.

### 2.4 Known UX pain this mode addresses

1. Users discover mark drag accidentally; don’t know what else moves.
2. Format XY pad historically mapped **horizontal → Chord Y**, so dragging “felt like” only tempo moved.
3. Auto spacing used to climb forever; now idempotent + overlap pass — still needs clear mode copy.
4. Layout lane is always present even when the user only wants to read the score.
5. Lyric overlaps can only be mitigated by **per-part** sliders, not per-syllable handles.

---

## 3. Proposed product model

### 3.1 Two sheet submodes

| Submode | Feel | Layout chrome | Mark interaction |
| --- | --- | --- | --- |
| **View** (default) | Clean print/read | Layout lane **hidden**; Format closed unless user opens it | Optional: drag still allowed **or** locked until Edit (decision §8.1) |
| **Edit layout** | Score + tools | Lane **shown**; Format **opened** to layout-relevant panel; draggable items **highlighted** | Full drag / nudge / dblclick reset |

Entry points (implemented Phase 0):

- Toolbar **Format** (sheet-only) enters layout editing: opens Format dock, shows measure lane, outlines marks.
- Esc or toggling Format off exits to clean View (does not leave sheet surface).
- No separate “Edit layout” button or status banner — Format is the single entry.

Persistence: prefer **session-only** (`ref` in editor view) for v1 so opening a tag doesn’t surprise users in edit chrome. Optional later: `view.sheetLayoutEditMode`.

### 3.2 What “highlight” means

In Edit layout, every **currently draggable** overlay gets a consistent affordance:

- Subtle outline / halo (reuse / extend `.sheet-mark.selected` language; add `.layout-editable`).
- Cursor `grab` / `grabbing`.
- Tooltip: “Drag to move · double-click to reset · arrows nudge”.
- Overlap banner remains; selected mark keeps nudge pad.

Non-draggable engraved content (notes, staff lines, lyric glyphs in v1) stays unmarked.

### 3.3 Dock + lane coupling

When entering Edit layout:

1. Show `TagRollSheetMeasureLane`.
2. Open Format dock if closed; default feature to **`layout`** if a measure section is selected, else **`marks`** (or last-used among `{ layout, marks, lyrics, staff }`).
3. Do **not** auto-open Coach/Chords; Edit layout owns the right dock slot while active.
4. Leaving Edit layout: hide lane; leave Format as-user-left-it **or** close Format (prefer close for clean View — decision §8.2).

### 3.4 Format feature role under Edit layout

| Feature | Role in Edit layout |
| --- | --- |
| **Layout** | Primary — section Chord/Expr lifts, trouble/auto-fix, clipboard |
| **Marks** | Globals, chord style/labels, auto spacing, reset |
| **Lyrics** | Lane visibility, size/weight, per-part nudge (until on-canvas) |
| **Staff** | Stave/system gaps — promote to handles over time |
| **Page / Measures / Engraving** | Available but secondary; Engraving stays slider/toggle land |

---

## 4. Phased delivery

### Phase 0 — Mode shell (MVP)

**Ship:**

- `sheetLayoutEdit` session flag in `TagRollEditorView`.
- Toolbar **Edit layout** toggle (sheet-only).
- Lane visibility gated on Edit layout (instead of always-on).
- Format auto-open on enter; focus **Marks** or **Layout**.
- Viewport class `layout-edit` → CSS outlines on `.sheet-mark`.
- Status strip or toolbar badge: “Editing layout — Esc to finish”.

**Acceptance:**

- View sheet: no lane, no mark outlines, clean read.
- Edit layout: lane + outlines + Format; drag still works.
- Esc returns to clean View sheet without leaving sheet surface.

### Phase 1 — Discoverability + selection model

- Hover vs always-on outlines (default: light always-on in Edit; stronger on hover/selection).
- Click empty score clears mark selection; Alt-click measure still selects Layout section.
- Hotkey help / tip: document Edit layout in shortcuts overlay.
- Auto spacing / Auto-fix copy updated in-panel (“Apply recommended spacing once…”).

### Phase 2 — On-canvas spatial handles (high value)

Replace or dual-drive the worst slider-only spatial controls with drag affordances **only in Edit layout**:

| Priority | Handle | Maps to | Interaction sketch |
| --- | --- | --- | --- |
| P0 | Chord band lift handle (system 0 or selected system) | `sheetChordOffsetY` | Vertical drag on a labeled “Chords” grip above staff |
| P0 | Expr / tempo band lift handle | `sheetExprOffsetY` | Parallel grip above chords |
| P0 | Selected Layout section Y grips | section `chordOffsetY` / `exprOffsetY` | When lane selection active, grips scoped to those measures |
| P1 | Inter-staff gap handle | `sheetStaveGapFine` (and/or preset) | Drag between upper/lower staves |
| P1 | System gap handle (page) | `sheetSystemGap` | Drag between system rows |
| P1 | Chord gap handle | `sheetChordGap` | Drag space between staff top and chord band |
| P2 | Page margin guides | `sheetMargin*In` | Edge handles on page frame |
| P2 | Lyric lane grips (per part) | `sheetLyricOffsets[partId]` | Drag whole straight lyric lane |

Sliders remain as precise numeric mirrors (linked, not removed).

### Phase 3 — Lyric layout editing (follow-on)

- Per-onset or per-syllable `layout: { dx, dy }` (parallel to chord mark layout).
- In Edit layout, lyric syllables become hit targets with the same highlight language.
- Collision with straight-lane engraving and export (SVG/PDF) must be designed before build.
- Until then: document per-part nudge + hide-part as the supported escape hatch.

### Phase 4 — Polish / power tools

- “Show all handles” vs “selection only”.
- Snap / axis-lock (Shift already on marks).
- Reset menu: this mark / this measure section / all layout overrides.
- Optional persist Edit layout preference.
- Wire or retire unused `TagRollSheetFormatXyPad.vue`.

---

## 5. Technical sketch

### 5.1 State

```ts
// Editor view (session) — Phase 0
const sheetLayoutEdit = ref(false)

// Optional later persistence
view.sheetLayoutEditMode?: boolean
```

### 5.2 Visibility rules

```text
showMeasureLane = sheetViewActive && sheetLayoutEdit
showMarkEditChrome = sheetViewActive && sheetLayoutEdit
autoOpenFormat = entering sheetLayoutEdit
```

### 5.3 Files likely touched

| Area | Paths |
| --- | --- |
| Shell / toggle | `TagRollEditorView.vue`, `TagRollToolbar.vue` |
| Score chrome | `TagRollSheetViewport.vue` |
| Lane gate | `TagRollEditorView.vue` (`TagRollSheetMeasureLane` `v-if`) |
| Format defaults on enter | `TagRollSheetFormatPanel.vue` (expose `openFeature`) |
| Prefs / history | `stores/tagRoll/sheetFormat.ts`, `types.ts` (if persisted) |
| Handles (Phase 2+) | new overlay layer beside `expr-layer` / chord marks |

### 5.4 Undo

Reuse `beginFormatGesture` / `endFormatGesture` for handle drags (same as mark drag and Format range sliders).

### 5.5 Export / print

Edit chrome must **never** appear in print preview or exported SVG/PDF. Handles are viewport-only DOM, not VexFlow.

---

## 6. Gap analysis — plan vs current product

### 6.1 Gaps in the original “highlight + lane + Format” sketch

| Gap | Why it matters | Plan response |
| --- | --- | --- |
| Always-on Layout lane today | View mode is never “clean” | Gate lane on Edit layout |
| Drag allowed without mode | Conflicts with “View = read” story from sheet-view plan | Decide lock-vs-allow (§8.1); chrome only in Edit |
| Global lifts still sliders | Users think “I can drag things” but global Y isn’t on-canvas | Phase 2 P0 handles |
| Section Y only in Format | Lane edits X-range, not height | Phase 2 section grips |
| Lyrics not draggable | Overlaps are a top complaint; only per-part sliders | Phase 3 + interim docs |
| Staff/system spacing only sliders | Visual gaps are natural drag targets | Phase 2 P1 |
| Dock competition | Edit layout must own Format slot vs Coach | Explicit coupling rules |
| Orphan XY pad component | Dead/confusing path | Phase 4 wire or delete |
| Unused measure-layout fields | `topHeadroom`, `noteSpacing`, `barDensity` undocumented | Either expose in Edit layout or remove from schema later |
| Hidden prefs | `sheetBeatStretch`, `sheetTimeFactor`, `sheetPadding` | Inventory in Format or drop from render path |
| Accessibility | Handles need keyboard parity | Arrow nudge already for marks; extend to grips |
| Mobile / coarse pointer | Small grips fail | Larger hit targets in Edit layout; keep sliders |

### 6.2 Slider → drag suitability matrix

| Prefer **keep as slider / control** | Prefer **add on-canvas drag** | Maybe both |
| --- | --- | --- |
| Lyric size, lyric weight | Chord / expr global & section Y | Chord gap, stave gap fine |
| Fonts, stem length, staff line weight | Lyric lane Y (per part) | System gap |
| Chord mark style, label mode | Page margins (page layout) | Measure width / density (Ctrl+wheel exists) |
| Toggles (show chords, autofix, part names) | Future per-syllable lyric offsets | Score Size (pinch/zoom adjacent) |
| Auto spacing (one-shot action) | Inter-staff gap | |

**Rule of thumb:** if the user is adjusting *where ink sits in space*, Edit layout should offer a handle. If adjusting *what the ink looks like* (weight, font, style enum), keep Format controls.

### 6.3 Interaction conflicts to design for

1. **Pan vs handle drag** — same as marks: pointer on handle captures; background pans.
2. **Playhead scrub vs grips** — grips must not sit on the playhead hit strip without `stopPropagation`.
3. **Alt-click measure select vs mark hit** — marks already `stop`; grips must too.
4. **Page vs continuous** — margin handles only in page layout; system-gap handles only when multiple systems.
5. **Supersample / zoom** — convert screen deltas with existing `screenDeltaToLayoutDelta` / `scrollerZoom`.
6. **Auto-fix while dragging** — disable or debounce autofix during active gesture.

### 6.4 Copy / education gaps

Edit layout should teach in UI, not docs alone:

- Empty-state hint when Edit opens with no chord/expr marks: “Turn on Sketch/Detected chords in Format → Marks, or add tempo marks.”
- Legend: outline color = editable; dashed = overlap.
- Distinguish **global** vs **per-mark** vs **per-measure** overrides in the Format readouts.

---

## 7. Follow-ons (explicitly out of Phase 0–1)

1. **Per-syllable lyric layout** — new data model + hit testing + export.
2. **Drag to set measure width / note spacing** on a single bar (today only global sliders + Ctrl+wheel density).
3. **Title / credit block positioning** (currently show/hide + margins only).
4. **Part-name gutter drag** (`sheetClefGutter` / part names).
5. **Collaborative / read-only projects** — force View submode.

---

## 8. Open decisions

| # | Question | Options | Recommendation |
| --- | --- | --- | --- |
| 8.1 | Can users drag marks in View submode? | A) Yes, quiet drag B) No, lock until Edit | **B** for clarity; power-user unlock later |
| 8.2 | Exit Edit: close Format? | A) Always close B) Leave open | **A** for clean read |
| 8.3 | Persist Edit layout across sessions? | A) Session only B) Project pref | **A** for v1 |
| 8.4 | Default Format tab on enter | A) Marks B) Layout C) Last used among layout set | **C** with Marks fallback |
| 8.5 | Lane in View for power users? | A) Never B) Optional “pin lane” | **A** until requested |

---

## 9. Test plan (Phase 0–1)

- [ ] Sheet View: no Layout lane; no `.layout-edit` outlines.
- [ ] Toggle Edit layout: lane appears; Format opens; marks outlined.
- [ ] Drag chord + tempo marks; undo/redo via format gesture.
- [ ] Esc / Done: returns to clean View; still on sheet surface.
- [ ] Opening Coach while in Edit layout: define expected behavior (exit Edit or block Coach) — implement one and cover with UI test note.
- [ ] Print / export: no edit chrome in output.
- [ ] Continuous and Page layouts both supported.
- [ ] Keyboard: existing mark arrows + layout hotkeys still route when Edit active.

---

## 10. Success criteria

1. A new user can answer “what can I move?” by entering **Edit layout** and seeing outlines + lane + Format.
2. Reading the score no longer requires ignoring a permanent Layout lane.
3. Global / section vertical lifts are reachable without hunting unlabeled sliders (Phase 2).
4. Auto spacing is understood as a one-shot recommend + fix, not an unbounded widen.
5. Lyric overlap story is honest: per-part now; per-syllable on the roadmap — not implied by mark drag.

---

## 11. Implementation checklist (Phase 0)

- [x] Add `sheetLayoutEdit` session state + toolbar control
- [x] Gate `TagRollSheetMeasureLane` on Edit layout
- [x] Add viewport `layout-edit` class + mark highlight CSS
- [x] Auto-open Format; expose `openFeature('marks' | 'layout')`
- [x] Esc / Done to exit
- [x] Shortcuts overlay blurb
- [x] Update [tag-studio-sheet-view.md](tag-studio-sheet-view.md) “view-only” language to distinguish **content** view-only vs **layout** edit
- [x] Index this plan in [README.md](README.md)
- [x] Lock mark drag in View submode (decision §8.1 B)
- [x] Close Format on Edit exit (decision §8.2 A); `E` left as Compose (no conflict)

---

## Appendix A — Key code map

| Concern | Path |
| --- | --- |
| Sheet viewport + mark overlays | `web/src/components/tagRoll/TagRollSheetViewport.vue` |
| Mark pointer FSM | `web/src/lib/tagRoll/sheetMarkPointerFsm.ts`, `web/src/composables/useSheetMarkInteraction.ts` |
| Layout lane | `web/src/components/tagRoll/TagRollSheetMeasureLane.vue` |
| Format dock | `web/src/components/tagRoll/TagRollSheetFormatPanel.vue` |
| Lyrics controls | `web/src/components/tagRoll/TagRollSheetLyricsControls.vue` |
| Store / gestures | `web/src/stores/tagRoll/sheetFormat.ts` |
| Pref types | `web/src/lib/tagRoll/types.ts` |
| Editor shell | `web/src/views/TagRollEditorView.vue` |
| Toolbar | `web/src/components/tagRoll/TagRollToolbar.vue` |
