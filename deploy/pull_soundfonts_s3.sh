#!/usr/bin/env bash
# Pull Tag Studio SoundFont banks (+ worklet) from the public website bucket.
# Inverse of the instruments/soundfonts/ tree that website_s3.sh publishes from web/dist.
#
# Required: S3_BUCKET (or .env.deploy)
# Optional: S3_PREFIX, DRY_RUN=1, DEPLOY_ENV=.env.deploy
#
# Does not use --delete — keeps any local extras. SF2s are gitignored; run after clone.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=lib/deploy_common.sh
source "$SCRIPT_DIR/lib/deploy_common.sh"

ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
deploy_load_env "$ROOT"

BUCKET="${S3_BUCKET:?Set S3_BUCKET (or put it in .env.deploy)}"
SITE_PREFIX="$(deploy_normalize_prefix "${S3_PREFIX:-}")"

if [[ -n "$SITE_PREFIX" ]]; then
  FULL_PREFIX="${SITE_PREFIX}/instruments/soundfonts"
else
  FULL_PREFIX="instruments/soundfonts"
fi

DEST_DIR="$ROOT/web/public/instruments/soundfonts"
mkdir -p "$DEST_DIR"

SRC="$(deploy_s3_uri "$BUCKET" "$FULL_PREFIX")"
DRY=()
if [[ "${DRY_RUN:-0}" == "1" ]]; then
  DRY=(--dryrun)
fi

deploy_require_cmd aws

echo "Pulling soundfonts ← ${SRC}"
echo "                 → ${DEST_DIR}"
aws s3 sync "$SRC" "$DEST_DIR" \
  "${DRY[@]}" \
  --exclude "*.tmp" \
  --exclude ".DS_Store"

echo "Soundfonts ready under web/public/instruments/soundfonts/"
ls -lh "$DEST_DIR" | sed -n '1,20p'
