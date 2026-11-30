# Google Drive sync — finalize & directed testing

> **Status:** In progress — F0–F1 + F3/F4 done; F2 live matrix open (needs Phase 0 console)  
> **Created:** 2026-11-24  
> **SSOT for architecture:** [google-drive-sync-and-cache.md](google-drive-sync-and-cache.md)  
> **Related:** [labs-wireless-transfer-and-drive-sync.md](labs-wireless-transfer-and-drive-sync.md) Feature 4, [../publish.md](../publish.md)

**Goal:** Close the gap between **what the app already does** and **what we claim**, then prove end-to-end sync with a directed test matrix (automated where possible, live Drive smoke where not).

**North star:** Once Labs Drive sync is on and Google is connected, user data follows the account across devices; song-cache mirror stays opt-in; SingTags origin remains catalog truth; no client secret in the SPA.

---

## How agents should use this document

1. Treat this file as the **finalization backlog**. Architecture details stay in [google-drive-sync-and-cache.md](google-drive-sync-and-cache.md).
2. Execute one phase at a time; check off tasks; append `### Gate — YYYY-MM-DD` notes.
3. **No live Drive calls in CI.** Mock GIS + Drive helpers in Vitest; run the manual matrix on Testing-mode accounts only.
4. Do **not** commit/push unless the human asks.

---

## Current reality (as of 2026-11-24)

The original plan status (“Phases 3+ not started”) is **stale**. On `main` today:

| Area | Shipped? | How |
| --- | --- | --- |
| GIS auth + Labs flag + Connect/Disconnect | Yes | `googleAuth.ts`, Labs card, account chrome |
| App-state hydrate / debounced push / poll | Yes | `driveAppStateSync`, `driveAppStateCloud`, `driveSyncBootstrap`, `driveSyncPoll` |
| Favorites / prefs / recents / Labs flags | Yes | `app-state.json` via `APP_STATE_LOCAL_KEYS` |
| Tag Studio + arranging + My Library + recordings | Yes | Embedded `documents` in app-state + content-addressed `singtags/user-blobs/` |
| Opt-in sheet/track cache mirror | Yes | `driveCacheSync` / `driveCacheTransfer`; Settings prefs (device-local) |
| Conflict chooser | Yes | `DriveSyncConflictDialog` (auto-merge preferred for favorites) |
| “Check for updates” | Yes | `driveUpdateCheck` |
| Google Cloud console Gate (Phase 0) | Open | Human checklist |
| Honest UI copy (no “coming soon”) | Done | Labs + Connect dialog describe real sync; cache opt-in separate |
| ADR / plan status / Labs→Settings promotion | Open | Phase 5 / F3–F4 |
| Live multi-device smoke matrix | Open | Manual (F2) |

**Drive layout actually used:**

```text
appDataFolder/singtags/
  state/app-state.json
  state/app-state.meta.json
  user-blobs/{sha256}
  cache/manifest.json          # opt-in
  cache/objects/{sha256}       # opt-in
```

The original plan’s separate `tag-studio/` and `my-library/` trees were **not** implemented; do not reintroduce them unless a performance ADR requires incremental project JSON.

---

## Finalization phases

### F0 — Truth & docs (half day)

**Goal:** Plans and UI match code.

- [x] Update [google-drive-sync-and-cache.md](google-drive-sync-and-cache.md) status: Phases 1–4 **implemented (as-built)**; Phase 0 console + Phase 5 docs/promotion residual.
- [x] Document as-built layout (`documents` + `user-blobs`) vs original per-folder sketch; mark original sketch historical.
- [x] Update [docs/plans/README.md](README.md) Drive row to point here for residual work.
- [x] Fix honesty copy:
  - [x] `LabsView.vue` — remove “Tag Studio and My Library sync come next.”
  - [x] `GoogleDriveConnectDialog.vue` — remove “coming soon” on Tag Studio / My Library; size rows reflect real sync.
  - [x] Grep for other “coming soon” / Phase 3 comments on Drive surfaces (`driveStorageEstimates.ts`, etc.).
- [x] Confirm Settings Drive section copy: Labs must be on first; cache toggles are device-local and do not sync via app-state.
- [x] Pack download no longer auto-enables Drive mirror prefs (local pack want ≠ Drive opt-in).

#### Acceptance

- A tester reading Labs + Connect dialog can state accurately what syncs and what is opt-in.
- Plan README status is not contradictory.

### Gate — 2026-11-24

Honesty copy + SSOT status aligned. Remaining: F2 live matrix, F3 product decisions, F4 ADR.

---

### F1 — Directed automated tests (gaps only)

**Goal:** Lock merge / gate / format / blob behavior so finalize work does not regress.

Existing coverage (keep green): `googleAuth`, `driveAppStateSync`, `driveAppData`, `driveCacheSync`, `driveSyncPoll`, `downloadBudget`, Connect/CacheOffer/Data dialogs, Labs/More gating.

**Add or extend:**

| ID | Focus | Assert |
| --- | --- | --- |
| T1 | Labs off | Hydrate / push / poll / cache transfer / update-check are no-ops |
| T2 | Labs on, not connected | No Drive network; UI offers Connect |
| T3 | App-state merge | Favorites id union; prefs last-write; clean local + newer cloud → apply |
| T4 | `documents` round-trip | Snapshot → apply restores Tag Studio project ids + library entry ids (mocked IDB) |
| T5 | `user-blobs` | Missing hash downloads; present hash skips upload |
| T6 | Cache format bump | Unsupported `formatId` / `schemaVersion` → purge Drive cache generation path; favorites untouched |
| T7 | Cache incremental | Manifest adds one tag → only that tag’s objects requested |
| T8 | Pack download order | When Labs+connected+cache prefs on → Drive consulted before origin (mocked) |
| T9 | Disconnect | Clears connected marker / stops scheduled push; revoke called when available (mock) |
| T10 | Dirty hooks | Tag Studio / library / recording write schedules push (spy) |

- [x] Implement missing cases above as Vitest (no network) — `web/src/lib/google/driveSyncFinalize.test.ts` (+ existing modules).
- [x] Add a single “matrix doc” section below that maps each **manual** case to the closest automated ID (so humans don’t re-test unit-covered logic).

#### Acceptance

- New tests pass in CI; no live OAuth in the suite.

### Gate — 2026-11-24

T1–T10 covered in Vitest (`driveSyncFinalize.test.ts` + prior suites). Manual F2 still required for real OAuth / multi-device.

#### Automated ↔ manual matrix map

| Manual | Closest automated |
| --- | --- |
| M1.1 stars + theme | T3 merge / `driveAppStateSync` hash + merge |
| M1.3–M1.5 Tag Studio / library / recordings | T4 documents round-trip; T5 blob skip; T10 dirty hooks |
| M1.7 disconnect | T9 signOut |
| M2.1–M2.2 conflicts | T3 decide/merge |
| M3.1–M3.3 cache mirror | T6 format; T7 incremental; T8 prefetch gate |
| M3.4 prefs off | T8 `shouldPrefetchDriveCacheForPack` false |
| M4.1 Labs off | T1 |
| M4.2 Connect scopes | `googleAuth.test.ts` |
| M1.8 / M4.3–M4.4 offline & browsers | **manual only** |

---

### F2 — Live smoke matrix (human + Testing OAuth)

**Goal:** Prove cross-device behavior with real Drive appData.

**Preconditions:** Phase 0 console checklist done; `VITE_GOOGLE_OAUTH_CLIENT_ID` set; account on OAuth Testing allowlist; two profiles/devices (A = source, B = empty).

#### Setup checklist

| Step | A | B |
| --- | --- | --- |
| Fresh profile / cleared site data | optional | **required** |
| Enable Labs → Google Drive sync | ✓ | ✓ |
| Connect Google (same account) | ✓ | after A has pushed |
| Note email shown in chrome | ✓ | ✓ |

#### Matrix M1 — User data (always-on once connected)

| # | Action on A | Expect on B after Connect / “Check for updates” | Pass? |
| --- | --- | --- | --- |
| M1.1 | Star 3 catalog tags; set theme | Stars + theme present | |
| M1.2 | Reorder / hide a nav page in Settings | Nav prefs match | |
| M1.3 | Create Tag Studio project; edit a note; wait debounce | Project appears with same content | |
| M1.4 | Import a small file into My Library | Entry + playable/openable asset | |
| M1.5 | Create a Recorder session with one short take | Session + take audio restore | |
| M1.6 | Change a Tag Roulette pref | Pref restores | |
| M1.7 | Disconnect on B → local data remains; reconnect later | No wipe on disconnect; re-hydrate still works | |
| M1.8 | Offline (flight mode) with shell cached | App usable; sync status shows reconnect / pending — no crash | |

#### Matrix M2 — Conflicts

| # | Setup | Expect | Pass? |
| --- | --- | --- | --- |
| M2.1 | A and B both dirty different favorites; then sync | Union of stars (or conflict chooser → Merge) | |
| M2.2 | B clean; A uploads newer app-state | B auto-applies without prompt | |
| M2.3 | Edit same Tag Studio project on A and B offline, then both sync | Newer stamp wins that id; older kept as “(conflict copy)” project — no silent drop | |

#### Matrix M3 — Opt-in song cache mirror

| # | Action | Expect | Pass? |
| --- | --- | --- | --- |
| M3.1 | A: cache sheets (+ optional audio); enable Drive sheet/track toggles; force sync | Manifest + objects appear; progress UI completes / cancelable | |
| M3.2 | B: Connect; enable same toggles; force hydrate | Packs fill with **near-zero** SingTags media bytes for covered tags (Network panel) | |
| M3.3 | A: add one newly cached tag; sync | Incremental upload only (spot-check transfer details / network) | |
| M3.4 | Cache prefs off on B | No Drive media download; catalog still loads from origin when online | |
| M3.5 | (Dev) unsupported formatId build against old Drive cache | Cache tree invalidated; favorites/projects intact; refill from origin/local | |

#### Matrix M4 — Auth & chrome

| # | Action | Expect | Pass? |
| --- | --- | --- | --- |
| M4.1 | Labs off, not connected | No Log in in More/account; snackbar points to Labs | |
| M4.2 | Labs on → Connect | GIS popup; scopes include `drive.appdata`; Test connection succeeds | |
| M4.3 | Token expiry / long idle | Reconnect UX or silent refresh; no stuck “syncing” forever | |
| M4.4 | Chrome desktop + Safari iOS (+ Android Chrome if available) | Connect + hydrate succeed or documented GIS quirk | |

#### Recording results

Append under each Gate:

```text
### Gate — YYYY-MM-DD
Tester: …
Client ID project: …
Accounts: …
M1: … M2: … M3: … M4: …
Bugs filed: …
```

#### Acceptance

- M1 and M4 green on at least Chrome desktop + one mobile browser.
- M3 green for sheets (audio optional if pack size is painful for Testing).
- M2.1 and M2.2 green; M2.3 green (conflict copy) or file a bug if a side is dropped.

### Gate —

_(fill when done)_

---

### F3 — Residual product decisions

Resolved answers (2026-11-24):

| # | Question | Decision |
| --- | --- | --- |
| Q1 | Labs-only vs Settings Connect | **Labs-only** until OAuth verification |
| Q2 | Soft-cap warning vs hard block | **Warn + confirm** (≥ ~400 MB estimate) before enabling mirror |
| Q3 | Token broker | **Stay v1** access-token-only |
| Q4 | Monolithic app-state | **Accept as-built** until a perf bug forces ADR |
| Q5 | Conflict UX | **Auto-merge**; Tag Studio/arranging conflicts keep “(conflict copy)” — no silent drop |

- [x] Record answers in this plan + a short ADR (F4).
- [x] Implement UX for Q2 (Settings + Connect cache offer confirm).

### Gate — 2026-11-24

Decisions locked in ADR; soft-cap confirm shipped.

---

### F4 — ADR + close original plan

- [x] Write `docs/decisions/google-drive-sync.md` (+ decisions README row).
- [x] Mark [google-drive-sync-and-cache.md](google-drive-sync-and-cache.md) **Implemented (as-built)** with residual → this finalize plan.
- [x] Stub only: [drive-link-sharing.md](drive-link-sharing.md) remains **not started** (appData cannot share; needs `drive.file` later).
- [x] Update Labs wireless plan Feature 4 pointer.

#### Acceptance

- New contributor can find: what syncs, what is opt-in, how to test, what not to build (no secret, no Drive Link in v1).

### Gate — 2026-11-24

ADR published. Residual work is **F2 live smoke** only (Phase 0 console blockers).

---

## Out of scope (still)

- Drive Link / shareable Drive files (`drive.file`)
- Capacitor / native Google Sign-In
- Making cache mirror required
- Replacing SingTags S3 as catalog authority
- CI live OAuth against real Google projects

---

## Suggested order

```text
F0 honesty + plan truth
  → F1 automated gaps
    → F2 live matrix (can start M4.1–M4.2 as soon as Phase 0 console is done)
      → F3 decisions
        → F4 ADR + mark SSOT implemented
```

**Effort ballpark:** F0 ~0.5d · F1 ~1–2d · F2 ~1d calendar (human) · F3–F4 ~0.5–1d.

---

## Open blockers for F2

1. Human completes Google Cloud Phase 0 checklist (Web client origins, Drive API, Testing users).
2. At least one allowlisted Google account for Krys / testers.
3. Build env with `VITE_GOOGLE_OAUTH_CLIENT_ID` (local `.env` / deploy secret — never committed).
