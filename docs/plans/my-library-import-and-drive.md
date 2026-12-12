# My Library — bulk import, Drive linking, and tiered device cache

> **Status:** Proposed
> **Created:** 2026-12-11
> **Goal:** Make My Library practical for a real, large (multi-GB) personal collection: easy bulk import, no forced duplication into SingTags app data, and per-device control over how much is cached offline. Gate for graduating My Library out of Labs.
> **Related:** [local-library-hardening.md](local-library-hardening.md), [local-library-transfer.md](local-library-transfer.md), [local-library-ux.md](local-library-ux.md), [google-drive-sync-and-cache.md](google-drive-sync-and-cache.md), [google-drive-sync-finalize.md](google-drive-sync-finalize.md), [../decisions/google-drive-sync.md](../decisions/google-drive-sync.md), [`web/src/lib/localLibraryBackup.ts`](../../web/src/lib/localLibraryBackup.ts), [`web/src/lib/google/driveUserBlobs.ts`](../../web/src/lib/google/driveUserBlobs.ts)

## How AI agents should use this document

1. **Execute one phase at a time.** Do not start phase *N+1* until phase *N* acceptance is met and checkboxes are updated.
2. Check off tasks (`- [ ]` → `- [x]`) and append a short `### Gate — YYYY-MM-DD` under the phase.
3. **Never put a Google client secret in the SPA, git, or `web/public/`.**
4. Do **not** commit or push unless the human asks.
5. Focused Vitest per phase; no live Drive calls in CI (mock GIS/Drive).

---

## Problem

Today (as of 2026-12-11):

- **Import** is individual file picks only (`LocalImportModal`: PDF / image / audio). No folder import, no zip of ordinary files. The only zip path is **restore of the app's own backup format** (`importLocalLibraryZip`).
- **Storage** is a full copy of every asset in IndexedDB (`localLibraryDb`).
- **Drive** scope is `drive.appdata` only. Library blobs sync to `appDataFolder/singtags/user-blobs/{sha256}` **unconditionally** once Drive sync is on. A multi-GB library therefore duplicates entirely into app data, with no per-device or per-asset-kind control.
- Users who already keep their charts and tracks in Drive cannot **reference** them; they would have to download and re-import.

## North-star

| # | Goal | Meaning |
| --- | --- | --- |
| G1 | **Easy bulk import** | Drop a folder or a zip of PDFs/audio → songs are grouped automatically, with a review step |
| G2 | **No forced duplication** | Files already in the user's Drive are **linked**, not copied, unless they choose to |
| G3 | **App-data sync as an option** | Files that are *not* in Drive elsewhere can be synced to the hidden app-data folder so they follow the user across devices without using main Drive storage |
| G4 | **Cache policy per device** | Each device chooses how much to hold offline: nothing, sheets only, sheets + selected tracks, everything |
| G5 | **Honest storage UX** | Always show what is local, what is in Drive (linked / app data), and how much space it uses |
| G6 | **Graduate from Labs** | My Library moves to More once G1 lands; G2–G4 can remain Labs sub-options until proven |

## Non-goals

- Making My Library a public/shared catalog.
- Server-side storage (no SingTags account server).
- Streaming-only playback with no cache path (offline use stays a goal).
- Replacing Optical / Wireless transfer (they remain peer-to-peer options).

---

## Concepts

### Asset source (where the bytes originate)

Each `LocalAsset` gains a **source** descriptor in addition to today's implicit "bytes in IDB":

| Source | Meaning | Bytes live |
| --- | --- | --- |
| `local` | Imported from device (today's behavior) | IDB; optionally mirrored to app data |
| `drive-link` | User's own Drive file, picked/linked; not part of app data | Drive (fetched on demand, cached per policy) |
| `appdata` | Uploaded by SingTags into the app-data folder | App data (fetched/cached per policy) |

Entry metadata (title, key, pitch, parts, groups, notes, etc.) always syncs via the existing `app-state.json` document path. Only the **bytes** differ by source.

### Cache tier (what a device keeps offline)

Per-device, optionally overridable per entry or per group:

| Tier | Keeps offline |
| --- | --- |
| `none` | Metadata only; fetch on open |
| `sheet` | Sheet PDFs / images |
| `sheet+mix` | Sheet + mix / full-ensemble track |
| `sheet+tracks` | Sheet + all learning tracks |
| `all` | Everything (current behavior) |

Eviction: LRU within a user-set device budget (default e.g. 2 GB, adjustable), never evicting entries explicitly pinned ("Keep offline"). Show per-entry state: Offline / Online only / Downloading / Needs Drive sign-in.

### Offline honesty

Linked or app-data assets that are not cached require connectivity **and** a signed-in Drive session. The UI must say so plainly rather than failing silently (see [product-honesty.md](product-honesty.md)).

---

## Phase A — Bulk import (no new permissions)

**Why first:** unblocks real use on every device (including phones) with no OAuth changes.

- [ ] **A1 Folder import** — `<input webkitdirectory>` (works on desktop browsers; Android Chrome fallbacks to multi-file) in `LocalImportModal`: "Import a folder".
- [ ] **A2 Zip of arbitrary files** — extend `localLibraryBackup` (or a new `localLibraryZipImport`) to accept a **plain zip** (not the app's backup format): unzip in a worker, stream entries, skip junk (`__MACOSX`, `.DS_Store`, thumbs).
- [ ] **A3 Auto-grouping** — heuristics to group files into songs and infer parts/roles. Reuse `localAssetHeuristics.ts`. Targets, e.g. `Title (Key) - Arranger - Part - Playback.opus`, `… - Sheet.pdf`, `… - Mix.mp3`; fall back to per-folder grouping when names are unstructured.
- [ ] **A4 Review staging** — reuse `LocalLibraryCombineStaging` for a multi-song review (accept all / edit one / skip), with dedupe against existing entries (`findSoftDuplicate`).
- [ ] **A5 Progress, cancel, and resume** — large imports chunked; cancel leaves no partial entries; show bytes and counts; request `navigator.storage.persist()` and show quota before starting.
- [ ] **A6 Tests** — filename heuristics table tests, zip junk filtering, dedupe, cancel mid-import.

**Acceptance:** importing a folder or zip of ~100 songs produces correctly grouped entries after one review pass, on desktop and on a phone (zip).

**Graduation checkpoint:** after Phase A, move My Library out of Labs (same pattern as Tuner / Tag Studio).

## Phase B — Desktop folder reference (optional, local-only)

- [ ] **B1** File System Access API (`showDirectoryPicker`) on Chromium desktop: **link** a local folder by persisted handle instead of copying bytes into IDB; re-verify permission on launch.
- [ ] **B2** Feature-detect and hide on unsupported browsers (phones/Firefox/Safari).
- [ ] **B3** Clear UI that linked local folders are **device-only** and do not sync to other devices (metadata syncs; bytes do not).

Optional: can ship after C if desktop-folder demand is low.

## Phase C — Link files already in the user's Drive (`drive-link`)

**Permission options (decide in C0):**

| Option | Scope | Notes |
| --- | --- | --- |
| **C-pick** (preferred start) | `drive.file` + Google Picker | Non-sensitive; user picks files/folders; app can read only those. **Verify** whether picking a folder grants read access to its children; if not, require multi-select of files or a "pick files in this folder" flow. Shared-folder links work only for picked items. |
| **C-browse** | `drive.readonly` | App can browse folders and resolve shared links. **Restricted scope** — fine for allow-listed testers; requires Google security assessment for general release. |

- [ ] **C0 Spike** — prove `drive.file` + Picker behavior on folders and on files shared with the user; record findings in an ADR. Pick scope strategy.
- [ ] **C1 Incremental consent** — request the extra scope only when the user chooses "Link from Drive" (do not widen the default Drive sync consent). Handle token refresh and revocation.
- [ ] **C2 Picker integration** — pick files/folders; map into entries using the same grouping heuristics as Phase A (name-based), with the same review staging.
- [ ] **C3 Store references** — `source: 'drive-link'` with `driveFileId`, `md5Checksum`/`modifiedTime`, `size`, `mimeType`. **No bytes copied** unless cached per tier.
- [ ] **C4 Fetch + cache** — on-demand range/streaming where possible; cache per tier; revalidate by `modifiedTime`/checksum; handle moved/deleted/permission-lost files ("Drive file unavailable — relink").
- [ ] **C5 Sync** — link references sync across devices via `app-state.json`; each device fetches from Drive using its own session. A shared-with-me file needs the same account to still have access.
- [ ] **C6 Tests** — mock Drive; reference lifecycle (relink, deleted, permission lost, modified upstream).

**Acceptance:** a user links a multi-GB set of Drive files; app data usage on Drive does not grow; on a second device the entries appear and play after on-demand fetch.

## Phase D — App-data sync with cache tiers (`appdata`)

For files **not** already in Drive elsewhere (and so avoiding main-Drive quota usage).

- [ ] **D1 Opt-in per asset class** — replace today's unconditional user-blob upload with a policy: sync **none / sheets only / sheets + mix / sheets + all tracks / everything**. Default for new installs: sheets only (or off until the user opts in); **existing users keep today's behavior** until they choose (migration flag).
- [ ] **D2 Per-entry / per-group override** — "Sync this song/group to Drive" toggle.
- [ ] **D3 Size honesty** — show estimated upload size before enabling; reuse the existing ≥ ~400 MB soft-cap confirm; surface app-data quota usage.
- [ ] **D4 Device cache tier setting** — Settings → My Library → "On this device keep: none / sheets / sheet + mix / sheet + all tracks / everything", plus a device budget (LRU eviction) and per-entry "Keep offline" pin.
- [ ] **D5 Lazy hydrate** — on a new device, hydrate metadata first; fetch assets by tier in the background (rate-limited, pausable), and on demand when opened.
- [ ] **D6 Dedupe** — content-hash (`sha256`) so identical files across entries upload once; reuse the `user-blobs/{sha256}` layout.
- [ ] **D7 Tests** — tier selection tables, LRU/pin eviction, migration of existing sync users, hydrate resume.

**Acceptance:** with "sheets only" tier, a second device downloads only PDFs/images in the background and streams audio on demand; switching to "all" downloads the remainder.

## Phase E — Storage UX

- [ ] **E1 Per-entry badges** — Local only / Linked in Drive / In app data; Offline / Online only.
- [ ] **E2 Library storage panel** — breakdown by source and tier; device usage vs quota; Drive app-data usage; "Free up space" (evict cache only, never delete originals).
- [ ] **E3 Relink / repair** — find broken Drive links; bulk relink.
- [ ] **E4 Help + What's New** — document the three sources and the cache tiers.

---

## Order and dependencies

```text
A (bulk import) ──► graduate My Library from Labs
        │
        ├──► D (app-data sync + tiers)   [highest user value for non-Drive files]
        ├──► C (Drive link)              [best for existing Drive libraries; needs C0 spike]
        └──► B (desktop folder ref)      [optional]
E spans C/D and ships alongside them.
```

Recommended sequence: **A → graduate → D → C0 spike → C → E**; B optional.

## Risks and open questions

- **Folder picks under `drive.file`** may not expose children — decided by C0. Fallback: multi-select files, or `drive.readonly` for testers.
- **`drive.readonly` is restricted** — plan for the security assessment before any general release, or keep Drive linking as a Labs option for allow-listed users.
- **Shared files** may be revoked or removed by the owner; links must degrade gracefully.
- **Mobile browser quotas / eviction** — IndexedDB can be evicted under storage pressure; request persistence and treat cached blobs as recoverable when a Drive source exists.
- **Large downloads** — respect `downloadBudget.ts` patterns for rate limits and bandwidth; allow Wi-Fi-only preference.
- **Existing sync users** — Phase D changes default blob behavior; needs a migration that does not silently stop syncing data they expect to be backed up.
- **Naming conventions vary** — grouping heuristics must be forgiving and always reviewable; confirm what real user libraries look like (the polecats folders use `Title (Key) - Part - Kind.ext`).

## Definition of done (plan)

- Phase A shipped and My Library graduated from Labs.
- At least one of C or D shipped with tests and a live smoke on two devices ([google-drive-sync-finalize.md](google-drive-sync-finalize.md) F2 style).
- Help, What's New, and `docs/status.md` updated; this plan marked **Implemented** or residuals split out.
