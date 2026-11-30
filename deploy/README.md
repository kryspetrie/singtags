# Deploy

Independent S3 pushes for **SingTags production** (one public bucket + Cloudflare). Do not deploy `sync/infra/`’s separate mirror bucket for www — see [`../sync/docs/WEEKLY_PROD_SYNC.md`](../sync/docs/WEEKLY_PROD_SYNC.md).

**SSOT runbook:** [../docs/publish.md](../docs/publish.md) (pipeline, when to rebuild indexes). First-time hosting: [../docs/setup.md](../docs/setup.md).

Website deploy **does not** rebuild indexes. After catalog changes:

```bash
python3 build/build_indexes.py
python3 build/build_offline_manifest.py
./deploy/publish.sh library
./deploy/publish.sh website
```

| Command | What it uploads |
| --- | --- |
| `./deploy/website_s3.sh` | SPA + indexes + slim `/tags/{id}/metadata.json` + `/tag/{id}` link-preview HTML — **never** `library/` |
| `./deploy/library_s3.sh` | `library/` → `s3://$S3_BUCKET/$S3_LIBRARY_PREFIX/` |
| `./deploy/publish.sh website\|library\|all` | Dispatcher |
| `./deploy/weekly_prod.sh` | Weekly: sync → indexes → library + website (same bucket) |

| Command | What it downloads (local dev) |
| --- | --- |
| `./deploy/pull.sh` / `./deploy/pull.sh all` | Fresh clone: `library/` + indexes (+ `tags/`) + soundfonts |
| `./deploy/pull.sh soundfonts` | SF2 banks + worklet only → `web/public/instruments/soundfonts/` |
| `./deploy/pull.sh library` | Media tree → `library/` |
| `./deploy/pull.sh indexes` | SPA indexes → `web/public/indexes/` (`INCLUDE_TAGS=1` also pulls `tags/`) |

Website sync uploads **hashed `/assets` first**, then every other top-level `web/dist/*/`
prefix (indexes, tags, tag-studio, worklets, education, …), then root `index.html`.
`tag-previews/` maps to `/tag/{id}` OG shells. It never syncs the bucket root as a
whole (avoids LISTing `library/`) and uses `--size-only` on bulk trees so rebuild
mtimes do not re-PUT unchanged `tags/*.json`.

Weekly single-bucket flow: [`../sync/docs/WEEKLY_PROD_SYNC.md`](../sync/docs/WEEKLY_PROD_SYNC.md).

```bash
S3_BUCKET=my-bucket ./deploy/website_s3.sh
S3_BUCKET=my-bucket ./deploy/library_s3.sh
DRY_RUN=1 S3_BUCKET=my-bucket ./deploy/library_s3.sh
SKIP_BUILD=1 ./deploy/publish.sh website

# Fresh workstation — restore library, indexes, and SoundFonts from prod
./deploy/pull.sh
./deploy/pull.sh soundfonts          # banks only
DRY_RUN=1 ./deploy/pull.sh all
```

| Env | Meaning |
| --- | --- |
| `S3_BUCKET` | Required |
| `S3_PREFIX` / `S3_LIBRARY_PREFIX` | Optional prefixes |
| `VITE_BASE` / `VITE_MEDIA_BASE` | Baked into the SPA at build time |
| `VITE_GOOGLE_OAUTH_CLIENT_ID` | Optional public Google OAuth Web client ID (Labs Drive sync). Build-time only; never put a client secret here |
| `DEPLOY_ENV` | Env file path (default: repo-root `.env.deploy`) |
| `SKIP_BUILD=1` | Reuse existing `web/dist` |
| `DRY_RUN=1` | Dry-run S3 sync |
| `SIZE_ONLY=0` | Disable `--size-only` on prefix syncs (mtime-based) |

Env template: [`./.env.deploy.example`](.env.deploy.example).

Canonical production host: **https://www.singtags.com**.
