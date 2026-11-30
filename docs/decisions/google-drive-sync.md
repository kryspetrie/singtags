# ADR: Google Drive sync (appData, no SPA secret)

**Status:** Accepted — implemented as-built  
**Date:** 2026-11-24  
**Context:** Cross-device continuity for favorites, settings, Tag Studio, My Library, and recordings without a SingTags account server. Optional mirror of offline song packs.

Related: [google-drive-sync-and-cache.md](../plans/google-drive-sync-and-cache.md), [google-drive-sync-finalize.md](../plans/google-drive-sync-finalize.md), [offline-library.md](offline-library.md).

---

## Decision

1. **OAuth in the SPA only** — Google Identity Services access tokens; **no client secret** in the web app. Scope is `drive.appdata` (+ identity). Refresh-token broker is deferred (v1 access-token-only).
2. **Labs gate** until OAuth verification / broader allowlisting — Connect stays behind Labs Drive sync; Settings exposes poll/batch/cache prefs once Labs is on.
3. **Always-on user data** (once Labs + connected): favorites, settings / Labs flags, Tag Studio, arranging, My Library, recordings, Tag Roulette prefs via `appDataFolder/singtags/state/app-state.json` + content-addressed `user-blobs/{sha256}`.
4. **Opt-in song cache only** — device-local prefs; `singtags/cache/manifest.json` + `objects/{sha256}`. SingTags origin remains catalog truth.
5. **Conflicts:** favorites and prefs auto-merge (union / local-over-cloud keys). Same-id Tag Studio / arranging projects with different content keep the newer stamp and preserve the older as a “(conflict copy)” project — no silent drop. Manual conflict dialog remains available; default path auto-merges.
6. **Cache format:** media-format stamp mismatch purges that pack’s objects; schema / metadata drift rewrites manifest and keeps hashed bytes.
7. **Soft-cap:** warn + confirm before enabling a large Drive mirror (≥ ~400 MB estimate). Soft copy still cites ~700 MB full-pack ballpark.
8. **Not in v1:** Drive Link / `drive.file` sharing, Capacitor native Sign-In, required cache mirror.

---

## Drive layout (as-built)

```text
appDataFolder/singtags/
  state/app-state.json
  state/app-state.meta.json
  user-blobs/{sha256}
  cache/manifest.json          # opt-in
  cache/objects/{sha256}       # opt-in (duplicate objects folders consolidated on sync)
```

---

## Consequences

- Testing-mode Google Cloud clients and allowlisted users are required for real Connect until verification.
- Monolithic `app-state.json` is acceptable until a measured perf bug forces per-project Drive JSON.
- Live multi-device proof stays a human matrix ([finalize F2](../plans/google-drive-sync-finalize.md)); CI mocks GIS/Drive only.
