# App feature tour (hands-off walkthrough)

> **Status:** Proposed — future work (not started)  
> **Created:** 2026-11-23  
> **Related:** [Help page](../../web/src/views/HelpView.vue) (`/help`), [`moduleHelp.ts`](../../web/src/lib/moduleHelp.ts), [`primaryNav.ts`](../../web/src/lib/primaryNav.ts), Browse welcome overlay

**Goal:** A hands-off, **read-only** guided tour that highlights SingTags modules (and optionally deep features), with **Prev / Next / Close**, so a new user can see what exists without editing data or hunting the nav.

**North star:** Tour the real app chrome and routes — not a separate marketing site — while never mutating projects, prefs (except a “tour seen” flag), queues, or caches.

---

## Product shape

| Mode | What it does | Priority |
| --- | --- | --- |
| **App tour (v1)** | One step per primary module (Browse, Recent, Favorites, Pitch Pipe, Roulette, Help, …). Navigate to the route, spotlight a stable target, show short copy from `moduleHelp`. | P0 |
| **Per-module mini-tours (v2)** | Optional deeper chapters (Tag Studio toolbar, Digital Tuner surfaces, Recorder session). | P1 |
| **Simulated edit demos** | Auto-place notes, record audio, run optical transfer, etc. | **Out of scope** (conflicts with read-only; brittle) |

**Controls (every step):** Prev · Next · Close (Esc). Optional: step counter (“3 / 12”), Skip tour.

**Entry points:**
- Help page (“Take a tour”)
- About dialog
- Optional first-run prompt (after Browse welcome, or instead of a second wall of text) — only once unless restarted from Help

**Persistence:** `singtags.featureTour.seen.v1` (or similar). Restart always available from Help. Do **not** require Labs flags to *start* the tour; skip or gate individual Labs steps when the feature is off.

---

## Design principles

1. **Read-only.** Steps may `router.push` and open read-only panels; they must not create notes, change Settings toggles, enqueue downloads, or enable Labs without an explicit separate CTA outside the tour.
2. **Honest about Labs.** If Tag Studio / Tuner / etc. are off, either skip the step or show a “Enable in Labs” tip without flipping the flag.
3. **Stable anchors.** Prefer `data-tour="…"` on nav pins, Help cards, and key chrome — not fragile CSS selectors on text.
4. **Reuse copy.** Step blurbs should pull from (or stay in sync with) `moduleHelp` / `PRIMARY_NAV_ITEMS.desc` so Help and tour don’t drift.
5. **Mobile-first.** Spotlight must work with bottom nav + More; don’t assume a wide topnav.
6. **Respect reduced motion.** No auto-advance that depends on animation; optional soft highlight only.

---

## Technical approach (suggested)

**Library vs custom:** Driver.js or Shepherd are fine for spotlight + popover; a thin custom overlay matching SingTags dialogs is also acceptable if we want zero dependency. Prefer one small wrapper (`useFeatureTour` / `FeatureTourHost.vue`) so steps are data, not scattered UI.

**Step model (sketch):**

```ts
type TourStep = {
  id: string
  /** Route to visit before highlighting (null = stay). */
  route?: string
  /** `data-tour` value or resolver. */
  target: string
  title: string
  body: string
  /** Skip when Labs gate / hide-list makes the module unavailable. */
  available?: (gates: PrimaryNavGates, hidden: PrimaryNavId[]) => boolean
}
```

**Host:** Mount once in `App.vue` (or a shell layout). Tour owns step index; on Next/Prev it navigates then waits for the target to exist (short timeout → skip or show unanchored tip).

**Non-goals for the engine:** Click-through coaching that requires the user to perform actions; video capture; A/B analytics beyond optional local “completed” flag.

---

## Phase plan

### Phase 0 — Spec lock (half day)

- [ ] Finalize v1 step list (core modules only vs include Labs when on)
- [ ] Choose library vs custom overlay
- [ ] Agree entry points + first-run vs Help-only
- [ ] List `data-tour` ids for chrome (topnav / bottom tabs / More)

### Phase 1 — App tour MVP

**Outcome:** User can run a full module walkthrough with Prev/Next/Close; no data writes except `tour.seen`.

- [ ] Tour step table driven by `moduleHelp` / primary nav order
- [ ] Spotlight host + Prev/Next/Close / Esc
- [ ] Navigate per step; wait for target; degrade gracefully if missing
- [ ] Skip unavailable Labs / hidden pages
- [ ] Entry: Help (+ About link)
- [ ] Persist seen; “Restart tour” on Help
- [ ] Tests: step filtering by gates; seen flag; no prefs mutation beyond seen

**Success:** New user understands what each tab is for without leaving the app or editing anything.

### Phase 2 — Polish

- [ ] First-run opt-in (non-blocking; don’t stack on Browse welcome)
- [ ] Bottom-nav / More awareness when the pin isn’t visible
- [ ] Keyboard: ←/→ for Prev/Next when focus is in the tour popover
- [ ] `prefers-reduced-motion` styling

### Phase 3 — Optional deep chapters (only if v1 is loved)

- [ ] Tag Studio mini-tour (tool modes, tuplets, sheet toggle) — seeded read-only demo project or empty project with no auto-edits
- [ ] Digital Tuner mini-tour (Tune / FFT / Spec) — mic permission step is **opt-in**, not forced
- [ ] Per-chapter entry from Help module cards

---

## Risks & mitigations

| Risk | Mitigation |
| --- | --- |
| Tour breaks when nav order / pins change | Resolve targets by `data-tour` + nav id, not pixel position or label text |
| Labs-off users hit dead ends | Filter steps with existing `isPrimaryNavAvailable` |
| Fight with Browse welcome / About | Single “seen” policy; tour starts only from explicit CTA on first ship |
| Deep Tag Studio steps bit-rot | Keep v1 at module level; deep tours behind explicit Phase 3 |
| Accidental writes | Tour API must not call store mutators; code review checklist |

---

## Effort (ballpark)

| Slice | Effort |
| --- | --- |
| Phase 0 + Phase 1 (module tour) | ~1–2 days |
| Phase 2 polish | ~0.5–1 day |
| Phase 3 one deep chapter | ~1–2 days each |

---

## Open questions

1. Auto-offer on first visit, or Help/About only until we see demand?
2. Include Optical / Wireless / Recorder in v1, or “core singing loop” only (Browse → Favorites → Pitch Pipe → tag page)?
3. When a Labs step is skipped, show a one-line “5 Labs features live under SingTags Labs” interstitial or stay silent?
4. Should the tour open a sample tag in View mode (read-only sheet/player) as one step, or stay on list/hub pages only?

---

## Explicit non-goals

- Auto-playing learning tracks or forcing mic access
- Writing demo notes into Tag Studio or the user’s library
- Replacing the Help page (tour complements Help; Help remains the static reference)
- Localization / multi-language steps in v1
