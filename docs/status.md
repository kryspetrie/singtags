# SingTags — project status

Working media lives in gitignored `library/`. Static Vue 3 + TypeScript SPA; catalog and media are published objects.

**Production:** [https://www.singtags.com](https://www.singtags.com) (Cloudflare → public S3 `singtags-prod`). Prefer **www**; apex should 301 → www if still proxied separately.

## Layout

| Path | Purpose |
| --- | --- |
| `web/` | Vue SPA (Vite + PWA) |
| `library/` | Working media mirror (**gitignored**) |
| `sync/` | Mirror / enrich `library/` |
| `build/` | SPA indexes + offline manifests from `library/` |
| `deploy/` | Independent S3 pushes: website vs library |

Contributing / pipeline: [../CONTRIBUTING.md](../CONTRIBUTING.md), [publish.md](publish.md).

## Shipped

### Browse & discovery

- Search DSL, chip filters, lyrics FTS (index reattaches after catalog refresh)
- Hybrid year bins, density scrub rail, full-list window virtualization
- Favorites, user collections, recent, downloads queue

### Tag experience

- Sheets: published WebP + PDF originals ([sheets-format](decisions/sheets-format.md))
- Learning tracks: bake-first pitch + speed ([pitch-speed-bake](decisions/pitch-speed-bake.md))
- Sing mode fullscreen; share links with session pitch/detune
- Pay-the-key + chromatic **pitch pipe** (grid / list / piano, concert A, fine detune, optional octave labels)
- Labs **pitch pipe sound lab** — schema `singtags.pitchPipeVoice.v1`, local library, user default voice ([pitch-pipe-voice](decisions/pitch-pipe-voice.md))

### Offline & media

- Offline library tiers + tiered Opus ([offline-library](decisions/offline-library.md), [audio-storage-cache](decisions/audio-storage-cache.md))
- Online playback prefers **Opus** everywhere; Safari uses **WASM** + optional session Opus→WAV (`opusPlayable`); Original only if WASM failed to load; offline packs/favorites stay Opus ([audio-storage-cache](decisions/audio-storage-cache.md))
- Favorites/device cache at 64 kbps; backup/restore zip (prefs + packs)
- Non-recombinable / `stereo_fallback` path ([non-recombinable-tracks](plans/non-recombinable-tracks.md) — residual spot-listen)

### Local & transfer

- Local Library (on-device Entry+Assets, part heuristics, Import review, playlists, zip backup/restore; Labs flag — graduation after field soak)
- Optical (Decimen) transfer for local/ad-hoc files; catalog list buttons demoted

### Platform

- PWA install CTAs (welcome / More / About) + silent deferred update when idle
- Website deploy uploads **hashed `/assets` before `index.html`**
- Practice mode disabled (`PRACTICE_MODE_ENABLED`); custom favorites order remains

## Open

| Doc | Topic |
| --- | --- |
| [plans/vibe-search.md](plans/vibe-search.md) | Search by vibe (Workers AI) |
| [plans/tag-roulette.md](plans/tag-roulette.md) | Tag roulette product (Labs) |
| [plans/tag-roulette-impl.md](plans/tag-roulette-impl.md) | Tag roulette Labs phased impl |
| [plans/virtual-piano.md](plans/virtual-piano.md) | Virtual piano (beyond pitch pipe) |
| [plans/digital-tuner.md](plans/digital-tuner.md) | Digital Tuner — Labs `/tuner`; Chord Assisted; session % / beat-scope / harmonics / staff; see [digital-tuner-engine](decisions/digital-tuner-engine.md) |
| [plans/tag-roll.md](plans/tag-roll.md) | Tag Roll — piano-roll tag composer (Labs) |
| [plans/local-library-transfer.md](plans/local-library-transfer.md) | Phase C: curated S3 local docs (deferred) |

## Ops residual

- Spot-listen calibration for non-recombinable demotion rates
- Keep Cloudflare apex → www redirect if apex is still proxied without Cloud Connector coverage
- **Weekly Lambda CRON (S3-native):** EventBridge `singtags-weekly-sync` **ENABLED** — `cron(0 6 ? * SUN *)` → SFN → Lambda → `singtags-prod`. Smoke OK 2026-12-02. Monitor first full Sunday run in SFN/CloudWatch. Disable: [`configure_weekly_cron.sh --disable`](../sync/infra/scripts/configure_weekly_cron.sh). Docs: [WEEKLY_PROD_SYNC](../sync/docs/WEEKLY_PROD_SYNC.md), [WEEKLY_LAMBDA_SYNC](../sync/docs/WEEKLY_LAMBDA_SYNC.md). Workstation fallback until that first full week looks good: [`../deploy/weekly_prod.sh`](../deploy/weekly_prod.sh)

## Runbooks

- [../CONTRIBUTING.md](../CONTRIBUTING.md) — tooling + pipeline
- [setup.md](setup.md) — from zero
- [publish.md](publish.md) — deploy SSOT
- [architecture.md](architecture.md)
- [decisions/](decisions/README.md)
- [../sync/README.md](../sync/README.md) — library mirror
