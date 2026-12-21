# Tag Studio guided tours (first-time, Detected workflow, Chords workflow)

> **Status:** Proposed — future work (not started)
> **Created:** 2026-12-15
> **Related:** [app-feature-tour.md](app-feature-tour.md) (app-wide read-only tour; shares the overlay engine), [coach-path-optimize-and-chord-walk.md](coach-path-optimize-and-chord-walk.md), [../../web/src/lib/tagRoll/harmonyHowTo.ts](../../web/src/lib/tagRoll/harmonyHowTo.ts), [../../web/src/lib/tagRoll/shortcuts.ts](../../web/src/lib/tagRoll/shortcuts.ts)

**Goal:** Tutorial overlays that teach Tag Studio by pointing at the real UI: a first-time orientation, a Detected → alts → Lock to Sketch → Realize workflow, and a Chords dock workflow for realizing, fixing, and choosing next chords.

**Constraint (from product owner):** none of the tour content or logic lives inside feature components. Copy and steps are data; app-state access goes through one host composable. Components get at most a one-line "Tours" launch button.

## Decisions already made

- Tours 2 and 3 run on a **bundled sample project**, so a user's own work is never touched.
- Entry is **manual launch plus a one-time dismissible offer** on first Tag Studio open. Nothing auto-starts.

## Relationship to `app-feature-tour.md`

That doc proposes a read-only, app-wide module tour (`data-tour` anchors, Driver.js or custom overlay). This feature needs a different shape:

| Concern | `app-feature-tour.md` | This doc |
| --- | --- | --- |
| Scope | One step per module | Deep Tag Studio workflows |
| Interaction | Read-only, Prev/Next/Close | Adds optional "Try it" steps that complete when the user acts |
| Data | Never mutates | Runs on a sample project clone (writes there only) |
| Anchors | `data-tour` attributes | Existing aria-labels/classes; no component edits |

**Recommendation:** build one overlay engine and let both tours consume it. Open question: whether the app-wide tour adopts selector anchors or this one adopts `data-tour`. The "nothing in components" constraint favors selectors.

## Architecture

```mermaid
flowchart LR
  Content["tours/*.ts (steps, copy)"] --> Engine["tourEngine (state machine)"]
  Engine --> Overlay["TourOverlay.vue (spotlight + card)"]
  Engine --> Host["useTagStudioTourHost (store/prefs actions)"]
  Host --> Stores["tagRoll store / preferences"]
  Overlay --> Anchors["DOM anchors via selectors"]
  Prefs["tour prefs (offered, completed)"] --> Engine
```

No tour library exists in the repo today. A small custom engine lets steps run store actions, such as opening a lane or selecting a Detected chord. (Driver.js or Shepherd remain an option if `app-feature-tour.md` picks one first.)

### New files

- `web/src/lib/tour/types.ts` — `TourDef`, `TourStep`: `id`, `anchor` (selector or ordered list), `placement`, `title`, `body`, `before?(host)`, `await?(host)` (optional "Try it" completion), `allowNext`.
  - `body` is plain text with `{key:chord-walk-tab}` tokens resolved from `TAG_ROLL_SHORTCUTS`, so tours cannot drift from the shortcut catalog.
- `web/src/lib/tour/tourEngine.ts` — pure state machine: start, next, back, skip, finish, run `before`, observe `await`. A missing anchor degrades to a centered card with no spotlight.
- `web/src/lib/tour/anchor.ts` — selector → rect with `MutationObserver` plus timeout, scroll into view, UI-scale aware (`visualPxToLayoutPx` in `web/src/lib/uiScale`).
- `web/src/lib/tour/tours/firstTime.ts`, `detectedToSketch.ts`, `chordsWorkflow.ts` — content only.
- `web/src/components/tour/TourOverlay.vue` — teleported; SVG-mask spotlight with a pass-through hole so "Try it" clicks reach the real UI; card with title, body, step dots, Back/Next/Skip/Done; `role=dialog`; reduced motion; stacks above the Mixer (z-index 220).
  - Esc always exits. Card Back/Next keys act only when focus is in the card, so editor keys stay live during "Try it" steps.
  - No checkboxes (banned); use buttons and `UiSwitch` only.
- `web/src/components/tour/TourOffer.vue` — one-time "Take the 2-minute tour?" card: Start, Later, Don't offer again.
- `web/src/composables/useTagStudioTourHost.ts` — the only code that touches app state:
  - `setLaneOpen`, `openChords` / `closeChords`, `selectFirstMelodyNote`, `selectFirstDetected({ withAlts })`, `expandMediaBar`
  - `state()` → `hasMelody`, `detectedCount`, `sketchCount`, `chordsOpen`
  - `ensureSample()` / `restoreMyProject()` — clone the sample, open it, remember the prior project, and on exit offer keep or delete.
- Prefs: new key (for example `singtags.labs.tagRoll.tour.v1`) in `web/src/stores/preferences/storage.ts` holding `{ offerDismissed, completed }`. Actions follow `dismissBrowseWelcome` in `mixAndUi.ts`; add to the backup list in `web/src/lib/appStateBackup.ts`.
- Sample project: reuse `createTagRollDefaultProjects()` in `web/src/lib/tagRoll/seedDefaultProjects.ts`, named "Tour sample". **Verify first** that the bundled Lilly Marlene seed shows Detected chords with alts (holes in Sketch). If it doesn't, author a small `tourSample.json`.

### Minimal wiring into existing files (not content)

- `web/src/views/TagRollEditorView.vue` is a god file with a size budget. Add about 6 lines: mount `TourOverlay` and `TourOffer`, and add `tourActive` to the existing `noteEntrySuspended` guard so Note Entry keys step aside.
- Entry points: a "Tours" row in `TagRollShortcutsOverlay.vue`, an item in the toolbar "More" menu, and an entry on the Help page.

## Tour content (selectors are existing aria-labels/classes)

### 1. First time (about 10 steps, no writes, runs on the open project)

1. Welcome: what Tag Studio is (centered).
2. Modes: `[aria-label="Editor mode"]` — View vs Compose, `{key:mode-compose}`.
3. The roll and parts: notes per part, scale tint, click to place, drag to pan or zoom.
4. Note length and snap: `[aria-label="Note length"]`, `[aria-label="Grid snap"]`.
5. Note Entry: type A–G with `{key:note-entry}`, Tab / Shift+Tab; point at the toggle.
6. Transport and sound: `[aria-label="Transport"]`, `{key:play-pause}`, `{key:hear-stack}`.
7. Mixer: `[aria-label="Mixer and sound"]` — mute/solo/volume per part, overdrive past 100%.
8. Bottom lanes: `[aria-label="Bottom lanes"]` — Lyrics, Sketch, Detected, Mods, Coach, one line each.
9. Chords: `{key:harmonize}` — "your chord workbench" (hands off to tours 2 and 3).
10. Shortcuts `?` and Undo; finish with links to tours 2 and 3.

### 2. Detected chords → Sketch → Realize (sample project)

1. Detected lane (`before`: open it): automatic guesses in the holes of your Sketch; Chord/Number toggle `[aria-label="Detected label view"]`.
2. Reading a cell: label, alt badge, hover reason.
3. Alts (`before`: select a cell with `altCount > 1`): `.alt-badge`, `{key:cycle-detected-alt}`; "Try it" completes when `altIndex` changes (Next always allowed).
4. Interest: `[aria-label="Detected interest"]` — how adventurous the guesses are (V7/V, dominant ninth).
5. Lock: `.lock-btn` — Lock Chord (one cell open) vs Lock All (scoped to a selection range); completes when `sketchCount` increases.
6. Sketch lane: locked chords become your map. Click opens Chords, drag to paint, double-click to type, `{key:delete}` leaves empty space, `{key:sketch-split}` splits.
7. Realize, three ways:
   - Sketch **Realize** — write TTBB under Lead for selected or all locked chords.
   - Detected **Fill parts** — fill empty parts, keep sung notes.
   - **Stack** from the Chords dock, one moment at a time (points to tour 3).
8. Polish: Detected Options → Smooth jumps (revoice; lock melody or whole parts); `{key:undo}`.
9. Listen: `{key:hear-stack}`; Sketch and Detected strips in the Mixer.
10. Finish: return to my project; keep or delete the sample.

### 3. Chords dock: realize, fix, decide the next chord (sample project)

1. Open Chords (`before`: select a melody note, open the dock): `[aria-label="Chords"]`.
2. Write depth: `[aria-label="Write depth"]` — Sketch writes the map only; Stack also places TTBB under this note.
3. The list: Melody switch (only chords containing the note), Ranges switch, hold a chord to hear it.
4. Fix: select an existing Sketch chord; Reset / Delete / Split / Alternates.
5. Walk strip: `section[aria-label="Chord walk"]` — position, prev/next, "N empty", Hear, Auto-advance.
6. Keyboard pass: `[role="region"][aria-label="Chord walk"]` bar — Tab (apply + next), Shift+Tab, Alt+←/→ (step), Shift+←/→ (measure), ↑/↓, Q, D, F/Enter, H, adopt. All keys come from tokens.
7. Next chord: Catalog / Coach tabs `[aria-label="Harmonize workspace"]` — Coach ranks the same list for this moment; ↑/↓ walks ranks; "Open Coach" goes deeper.
8. Cleanup: adopt all Detected (`{key:chord-walk-adopt}`), Undo, Done.

Note: `section[aria-label="Chord walk"]` (strip) and `[role="region"][aria-label="Chord walk"]` (dock bar) share a label, so selectors must be qualified.

## Interaction details

- **Missing anchor or mobile:** `before` expands the media bar when collapsed. If an anchor is still absent after a timeout, show a centered card and keep going.
- **Resume:** closing mid-tour does not mark it complete; completion is set only on Done.
- **Sample failure:** if the sample cannot be created, show a one-line explanation instead of failing silently.

## Tests

- `tourEngine.test.ts` — next/back/skip, `before` ordering, `await` completion, missing-anchor fallback, completion persisted only on Done.
- `anchor.test.ts` — resolution order and timeout fallback.
- `tours.content.test.ts` — unique ids; every `{key:id}` resolves in `TAG_ROLL_SHORTCUTS`; every selector parses; titles and bodies non-empty.
- `TourOverlay.test.ts` (happy-dom) — card renders, Esc exits, Back/Next work, spotlight hole passes clicks through.
- Prefs test — key round-trips and is in the backup list.
- Stories for `TourOverlay` and `TourOffer` via the repo story generator.
- Extend `views.smoke.test.ts` so each tour's anchors resolve once its `before` preconditions apply. Re-check `godFiles.test.ts` budgets after touching `TagRollEditorView.vue`.

## Risks and open items

- **Selector drift:** content depends on existing aria-labels and classes; the content and smoke tests are the guard.
- **Sample seed:** may lack alts or holes; validate before writing tour 2 copy.
- **Overlap with `app-feature-tour.md`:** decide on one engine and one anchor strategy before building either.
- **Unrelated cleanup:** the Detected lane options panel still uses raw checkboxes and radios (`TagRollDetectedLane.vue`), which conflicts with the checkbox ban. Track separately.

## Suggested implementation order

1. Verify (or author) the sample project.
2. Engine + anchor resolver + prefs (with tests).
3. Host composable.
4. Overlay + offer components (with stories and tests).
5. Content for the three tours + content-contract test.
6. Minimal wiring + entry points.
7. Full test run, `vue-tsc`, and a manual pass on desktop and mobile widths.
