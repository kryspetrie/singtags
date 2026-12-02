# SingTags publish & deploy runbook

**Production:** [https://www.singtags.com](https://www.singtags.com) (Cloudflare → public S3 `singtags-prod`). Prefer www; redirect apex → www if needed.

**First time?** No domain or hosting yet → follow [setup.md](setup.md), then return here.

This is the **deploy SSOT**. Other READMEs point here; do not invent alternate command sequences.

---

## Canonical pipeline

Website deploy **does not** rebuild indexes or offline manifests. After changing `library/`, rebuild artifacts before (or with) website publish.

Website build also prerenders **`/tag/{id}` Open Graph HTML shells** (title, arranger, key, year, image) into `web/dist/tag-previews/` and syncs them to `s3://…/tag/{id}` so Discord/Slack link previews work without running the SPA. Image preference: tiny `sheet_og` (300px 3-bit greyscale) → display `sheet_preview` → lyrics in the description when neither exists.

```
library/  (via sync/ or copy)
    │
    ├─► sync/sheets/build_sheet_previews.py   # display WebP + sheet_og thumbs
    │
    ├─► build/build_indexes.py
    │         → web/public/indexes/{core,lyrics}.json.gz, expansions.json
    │         → web/public/tags/{id}/metadata.json  (includes sheet_og)
    │
    ├─► build/build_offline_manifest.py   # requires tags/ from indexes
    │         → web/public/indexes/offline-{sheets,audio}.json.gz
    │
    ├─► ./deploy/publish.sh library       # media (incl. sheet_og) → s3://…/library/
    └─► ./deploy/publish.sh website       # SPA + indexes/tags + /tag/{id} OG HTML
```

`./deploy/weekly_prod.sh` runs that full sequence after the barbershoptags mirror sync.

| Situation | Run |
| --- | --- |
| App/CSS/PWA only | `./deploy/publish.sh website` |
| New/changed media for tags **already** in the catalog | `./deploy/publish.sh library` (rebuild offline manifests if pack membership changed) |
| New tags, metadata, lyrics, or “has media” changes | indexes → offline manifests → **library** then **website** (or `all`) |
| Local `npm run dev` after library catalog changes | `build_indexes.py` (+ manifests if testing offline packs) |

Typical after a local mirror sync that added tags:

```bash
python3 build/build_indexes.py
python3 build/build_offline_manifest.py
./deploy/publish.sh library
./deploy/publish.sh website
# or: ./deploy/publish.sh all
```

### In-app notifications (changelog)

Ship product notes with the website by editing [`web/public/notifications.json`](../web/public/notifications.json). The header bell loads that file and merges it with “new tags posted since last visit.”

```json
{
  "version": 1,
  "items": [
    {
      "id": "2026-12-02-my-feature",
      "kind": "feature",
      "title": "Short title",
      "body": "One or two sentences users will see in the panel.",
      "publishedAt": "2026-12-02",
      "href": "/?sort=posted"
    }
  ]
}
```

| Field | Notes |
| --- | --- |
| `id` | Stable unique string (keep forever once published; used for “seen”) |
| `kind` | `feature` \| `fix` \| `note` |
| `publishedAt` | `YYYY-MM-DD` |
| `href` | Optional in-app path (`/…`) or `https://…` |

Then `./deploy/publish.sh website`. Newest unread items show first; users can mark read from the panel.

---

## Working library

Media lives in repo-root **`library/`** (gitignored). Populate it with [`../sync/`](../sync/README.md) (preferred for origin refresh), by copying a workstation mirror, or by pulling prod fidelity from S3 on a fresh PC:

```bash
./deploy/pull.sh                 # library + indexes (+ tags) + soundfonts
# or: ./deploy/pull.sh library
```

Pull is **prod fidelity**, not a full origin frontier — use `sync/` when you need new upstream tags. Lyric-review progress is in `library/_state/` — **never delete it**.

```bash
python3 build/build_indexes.py
python3 build/build_offline_manifest.py   # for Settings → Offline packs
cd web && npm install && npm run dev
```

**Git policy:** `web/public/indexes/*` (including offline manifests) is typically committed for cold start. `web/public/tags/` is **gitignored** — run `build_indexes.py` locally for per-tag detail JSON.

---

## Sync / enrich library

Full mirror docs: [`../sync/README.md`](../sync/README.md).

```bash
cd sync
./install.sh
source .venv/bin/activate   # always sync/.venv — there is no repo-root venv
python mirror/sync.py --bulk-meta
python lyrics/review_queue_gui.py   # continues queue in library/_state/
```

---

## S3: one production bucket

| System | Purpose |
| --- | --- |
| **SingTags production** (`singtags-prod` + Cloudflare) | Only bucket that matters for www — SPA at site root, media under `library/` |

**Weekly refresh** (same bucket): S3-native Lambda + EventBridge ([WEEKLY_PROD_SYNC](../sync/docs/WEEKLY_PROD_SYNC.md), configure via [`../sync/infra/scripts/configure_weekly_cron.sh`](../sync/infra/scripts/configure_weekly_cron.sh)); interim workstation bridge = [`../deploy/weekly_prod.sh`](../deploy/weekly_prod.sh).

---

## Deploy commands

Copy `deploy/.env.deploy.example` → `.env.deploy` if you use one. Or export vars inline.

```bash
./deploy/publish.sh website   # SPA + whatever indexes/tags are in web/dist
./deploy/publish.sh library   # library/ → s3://bucket/library/
./deploy/publish.sh all
./deploy/weekly_prod.sh       # weekly: sync → indexes → library + website

DRY_RUN=1 S3_BUCKET=your-bucket ./deploy/library_s3.sh
SKIP_BUILD=1 ./deploy/publish.sh website   # reuse existing web/dist
```

| Script | Uploads |
| --- | --- |
| `deploy/website_s3.sh` | `web/dist` (app, indexes, slim tag JSON) — **never** `library/` |
| `deploy/library_s3.sh` | `library/` |

| Env | Meaning |
| --- | --- |
| `S3_BUCKET` | Required |
| `S3_PREFIX` / `S3_LIBRARY_PREFIX` | Optional path prefixes |
| `VITE_BASE` / `VITE_MEDIA_BASE` | App base + public library URL at **build** time |
| `VITE_GOOGLE_OAUTH_CLIENT_ID` | Optional. Public Google OAuth **Web client ID** for Labs Drive sync; empty hides it. Never a client secret — see [google-drive-sync-and-cache.md](plans/google-drive-sync-and-cache.md) Phase 0 |
| `DEPLOY_ENV` | Alternate env file (default: repo-root `.env.deploy`) |
| `SKIP_BUILD=1` | Skip `npm run build`; require existing `web/dist` |
| `DRY_RUN=1` | `aws s3 sync --dryrun` |

Set `VITE_MEDIA_BASE` when media is not under the same-origin `/library` path.

After deploy, Cloudflare may cache assets; purge if a ship looks stale. Website publish uploads **hashed `/assets` first**, then every other `web/dist/` prefix (`indexes/`, `tags/`, `tag-studio/`, `worklets/`, …), then `index.html`. Forgetting a prefix breaks Workbox precache (SW install fails with `bad-precaching-response`) and 404s sheet fonts / tuner worklets.

---

## Notes

Offline packs: [decisions/offline-library.md](decisions/offline-library.md). Audio tiers: [decisions/audio-storage-cache.md](decisions/audio-storage-cache.md) (client) and [`../sync/docs/AUDIO_STORAGE_AND_CACHE.md`](../sync/docs/AUDIO_STORAGE_AND_CACHE.md) (encoder).
