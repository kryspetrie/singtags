# Tag Studio — Sheet “Edit layout” mode

> **Status:** Phase 0–1 shipped; Phase 2 grips retired; Phase 3 lyric drag done; Phase 5 rest vertical drag; Phase 4 reset menu + XY pad retirement done  
> **Updated:** 2026-12-09  
> **Created:** 2026-04-08  
> **Goal:** An explicit **Edit layout** mode for sheet view: discoverable mark editing, measure Layout lane + Format dock, clean View when reading.  
> **Related:** [tag-studio-sheet-view.md](tag-studio-sheet-view.md), [tag-studio-ux-polish.md](tag-studio-ux-polish.md), [tag-roll.md](tag-roll.md)

---

## 1. Product intent

Sheet view started as a **read-only score reader**. It has grown a second job: **visual layout polish** — chord/tempo mark placement, measure-section lifts, lyric lane nudges, stave/system spacing, page margins.

Those tools are split across:

| Surface | What it edits | Role |
| --- | --- | --- |
| On-score mark drag | Per-mark chord / tempo / fermata / rit. `dx`/`dy` | Primary spatial edit for individual marks |
| Format dock | Globals, spacing, lyrics, fonts, page, band lifts | Primary for multipliers / band Y / gaps |
| Layout lane | Per-measure layout **sections** (place / stretch / move) | Shown only in Edit layout |
| Auto spacing / auto-fix | Global baseline + per-measure overlap lifts | One-shot recommend in Format |

**Edit layout mode** answers: *“What can I move, and where are the tools for it?”*

### Non-goals

- Note entry, lyric text editing, or pitch drag on the staff (Compose / Lyrics remain content editors).
- Replacing the Format dock — it stays home for spatial prefs and non-spatial prefs (fonts, weights, label modes, toggles).
- Always-on labeled grip chrome over the engraving (tried in Phase 2; **retired** — see §4 / §6).
- Annotation-mode (non-straight) lyric free-drag — v1 is straight lanes only.

---

## 2. Current state

### 2.1 Modes

- `view.mode === 'view'` + `scoreSurface === 'sheet'` → sheet viewport.
- **View** submode: Layout lane hidden; mark drag locked; Format closed unless user opens it.
- **Edit layout** (Format toolbar toggle): lane shown; Format opened; marks outlined and draggable; Esc / Format off exits.

### 2.2 On-canvas / gesture-driven (kept)

| Affordance | Storage | Reset |
| --- | --- | --- |
| Chord mark drag | `view.sheetChordMarkLayout[id]` (`dx`/`dy`) | Double-click mark; **Reset…** |
| Straight lyric syllable drag | `view.sheetLyricMarkLayout[noteId]` (`dx`/`dy`) | Double-click syllable; **Reset…** |
| Rest vertical drag (staff degree) | `view.sheetRestLayout[restKey].degree` | Double-click rest; **Reset…** |
| Tempo / fermata / rit. drag | `tempoMarkers[].layout` / `expressions[].layout` | Same |
| Measure Layout lane place/stretch/move | `view.sheetMeasureLayout` sections | Clear section / Delete |
| Pan, playhead scrub, Ctrl+wheel bar density, page display zoom | scroll / playhead / `sheetZoom` / `sheetPageViewZoom` | N/A |

### 2.3 Spatial prefs — Format sliders (source of truth)

| Control | Pref |
| --- | --- |
| Global Chord / Tempo band lift | `sheetChordOffsetY` / `sheetExprOffsetY` |
| Per-section Chord / Expr lift | `sheetMeasureLayout[*].chordOffsetY` / `exprOffsetY` |
| Chord gap | `sheetChordGap` |
| Between clefs | `sheetStaveGap` + `sheetStaveGapFine` |
| System rows | `sheetSystemGap` |
| Page margins, lyric lane nudges, score size, packing | `sheetMargin*In`, `sheetLyricOffsets`, `sheetScoreScale`, measure packing prefs |

---

## 3. Product model (shipped)

### 3.1 Two sheet submodes

| Submode | Feel | Layout chrome | Mark interaction |
| --- | --- | --- | --- |
| **View** (default) | Clean print/read | Lane hidden; Format closed on exit | Locked until Edit |
| **Edit layout** | Score + tools | Lane shown; Format open; marks highlighted | Full drag / nudge / dblclick reset |

Entry: toolbar **Format** (sheet-only). Exit: Esc or Format off.

### 3.2 Highlight language

- Always-on light outline on `.layout-editable` marks in Edit; stronger on hover/selection.
- Overlap: dashed outline + banner copy.
- Empty click clears mark selection; Alt-click still selects Layout section.

### 3.3 Dock + lane coupling

1. Show `TagRollSheetMeasureLane` only in Edit layout.
2. Open Format on enter (Marks / Layout as appropriate).
3. Close Format on exit for a clean View.

---

## 4. Phased delivery (re-evaluated 2026-12-09)

### Phase 0 — Mode shell — **done**

Session `sheetLayoutEdit`, Format entry/exit, lane gate, `layout-edit` chrome, mark lock in View, shortcuts blurb.

### Phase 1 — Discoverability — **done**

Outlines, empty-click clear, Alt-click measure, shortcuts overlay, Auto spacing / Auto-fix one-shot copy, empty-state hint.

### Phase 2 — On-canvas spatial grips — **retired**

**Attempted:** labeled band lifts (Chords / Tempo / section) and gap grips (Chord gap / Clefs / Systems) as always-on viewport chrome.

**Outcome:** Not worth keeping. Labeled grips need readable size; the score needs the same pixels. Gap grips sit *in* the strip they adjust, so overlap is structural. Band grips without page reflow land on the music. Iteration on size/margin/order did not produce a usable density.

**Decision:** Remove the grip layer. Keep **Format sliders** as the control surface for band Y and gaps; keep **direct mark drag** for per-mark placement. Do **not** reintroduce always-on labeled grip pills without a new design that stays outside the engraving (e.g. external chrome rail, or hover-only thin hit targets with no permanent labels).

**Removed from codebase:** `sheetLayoutHandles.ts` (+ tests), viewport grip template/CSS/wiring.

### Phase 3 — Lyric layout — **done (straight lanes)**

- Per-onset `view.sheetLyricMarkLayout[noteId|fallback]` `{ dx, dy }` (layout px; same clamp as chords).
- Edit layout: transparent HTML hit boxes over SVG straight lyrics; drag / arrow nudge / dblclick reset via `SheetMarkSel` lyric + store facade.
- Export / print / autofix bake pass `lyricMarkLayouts` on the same `drawStraightLyricLanes` path.
- Format → Lyrics per-part lane nudge + hide-part remain for global lane control.
- Out of scope v1: annotation-mode lyric drag; lyric boxes in autofix overlap scoring.

### Phase 4 — Polish / power tools — **done (core)**

- **Reset…** menu in Format → Marks and Layout: selected mark, selected section, all mark & section overrides (`resetSheetLayoutOverrides`).
- Retired unused `TagRollSheetFormatXyPad.vue` (sliders remain the Chord×Expr UI).
- Edit layout stays **session-only** (§8.3) — no persist preference.
- Optional later: **non-overlapping** spatial affordances only if designed off the score (not a return to Phase 2 pills).

---

## 5. Technical notes

| Concern | Path |
| --- | --- |
| Sheet viewport + mark overlays | `web/src/components/tagRoll/TagRollSheetViewport.vue` |
| Mark pointer FSM | `web/src/lib/tagRoll/sheetMarkPointerFsm.ts`, `web/src/composables/useSheetMarkInteraction.ts` |
| Lyric hit boxes | `web/src/lib/tagRoll/sheetLyricMarks.ts` + `sheetScore/sheetLyricLanes.ts` |
| Rest vertical drag | `web/src/lib/tagRoll/sheetRestMarks.ts` + `sheetScore/restPlacement.ts` |
| Layout lane | `web/src/components/tagRoll/TagRollSheetMeasureLane.vue` |
| Format dock (spatial sliders) | `web/src/components/tagRoll/TagRollSheetFormatPanel.vue` |
| Store / gestures | `web/src/stores/tagRoll/sheetFormat.ts` |
| Editor shell / toolbar | `TagRollEditorView.vue`, `TagRollToolbar.vue` |

Edit chrome is viewport-only DOM — never print/export.

---

## 6. Lessons — why grips failed

| Pressure | Effect |
| --- | --- |
| Paint-space supersample (2×) + CSS zoom | Easy to make chrome 2× too large or unreadably small |
| Dense engraving | No free gutter for permanent labeled controls |
| Gap handles in the gap | Cover the visual feedback the user needs while dragging |
| Parallel “grip mirrors slider” UX | Weaker than dragging the mark itself or using a labeled Format slider |

**Rule going forward:** if adjusting *where a specific mark sits*, drag the mark. If adjusting a *global/section multiplier or gap*, use Format. On-canvas chrome must not compete with ink unless it lives outside the page.

---

## 7. Follow-ons / drag backlog

| Priority | Element | Notes |
| --- | --- | --- |
| High | Title / credit block | Next polish candidate; overlay / band offset |
| Medium | Annotation-mode lyrics | Only if straight lanes stay optional |
| Low | Part names | Format `sheetPartNameOffsetY` / gutter first |
| Low | Crossover / melody handoff | Skip unless complaints |
| Skip | Sounding noteheads / stems / beams | Compose content edit, not layout |

**Done here:** rest vertical drag (staff-degree snap; Y-only); Layout lane boxes for mark/lyric/rest/expr homes; Format → Customizations class resets.

---

## 8. Decisions (resolved)

| # | Decision |
| --- | --- |
| 8.1 | Mark drag locked in View until Edit (**B**) |
| 8.2 | Exit Edit closes Format (**A**) |
| 8.3 | Edit layout is session-only for v1 (**A**) |
| 8.4 | Format tab: last-used among layout set, Marks fallback (**C**) |
| 8.5 | No lane in View (**A**) |
| 8.6 | **No always-on on-canvas grip pills** — Format + mark drag instead |

---

## 9. Test plan (Phase 0–1 — still green)

- [x] Sheet View: no Layout lane; no `.layout-edit` outlines; marks not draggable.
- [x] Edit layout: lane + Format + outlines; mark drag / undo works.
- [x] Esc / Format off: clean View; still on sheet.
- [x] Print / export: no edit chrome.
- [x] Empty click clears selection; Alt-click measure selects section.
- [x] No on-canvas band/gap grip layer in Edit layout.

---

## 10. Success criteria

1. A new user can answer “what can I move?” by entering **Edit layout** and seeing mark outlines + lane + Format.
2. Reading the score does not require ignoring a permanent Layout lane or grip chrome.
3. Band lifts and spacing gaps are reachable via **Format** without hunting unlabeled chrome on the score.
4. Auto spacing reads as a one-shot recommend + fix.
5. Lyric placement: per-part lane nudge in Format + per-syllable drag in Edit layout (straight lanes).
6. Multi-voice rest collisions can be fixed by dragging rests to staff degrees in Edit layout.

---

## 11. Implementation checklist

### Phase 0 — done

- [x] `sheetLayoutEdit` + Format toolbar entry/exit
- [x] Gate measure lane; viewport `layout-edit` outlines
- [x] Lock mark drag in View; close Format on exit
- [x] Shortcuts + sheet-view docs language

### Phase 1 — done

- [x] Outline / overlap / empty-click / Alt-click / empty hint / Auto-fix copy

### Phase 2 — retired

- [x] Remove band + gap grip module, viewport wiring, and grip CSS
- [x] Document retirement and new spatial rule (§4, §6, §8.6)
- [ ] Do not re-add labeled grip pills without an off-score design review

### Phase 3 — done (straight lanes)

- [x] `sheetLyricMarkLayout` model + normalize + engraving history
- [x] Apply offsets in `drawStraightLyricLanes`; return `lyricLaidOut`
- [x] Edit-layout hit boxes + drag / nudge / dblclick reset
- [x] Export / print / bake pass `lyricMarkLayouts`
- [x] Tests for hit-box builder + layout-override detection

### Phase 4 — done (core)

- [x] Reset menu for mark / section / all layout overrides (`resetSheetLayoutOverrides`)
- [x] Retire `TagRollSheetFormatXyPad.vue`
- [x] Keep Edit layout session-only (no persist; §8.3)

### Phase 5 — rest vertical drag

- [x] `sheetRestLayout` keyed by `rest:partId:startTick:durationTicks` → absolute staff `degree`
- [x] Forced degree into `pickRestPlacement` (user override wins; X nudge still auto)
- [x] Edit-layout hit boxes; Y-only drag / arrow nudge (±1 degree); dblclick reset
- [x] Export / print / bake + tests
