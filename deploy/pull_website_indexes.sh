#!/usr/bin/env bash
# Pull published SPA indexes (and optionally tag metadata) from the website bucket.
# Useful on a fresh clone so Browse works without rebuilding from library/.
#
# Required: S3_BUCKET (or .env.deploy)
# Optional: S3_PREFIX, DRY_RUN=1, INCLUDE_TAGS=1 (also sync web/public/tags/),
#           DEPLOY_ENV=.env.deploy
#
# Does not use --delete. Rebuilding from library/ remains the edit path.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=lib/deploy_common.sh
source "$SCRIPT_DIR/lib/deploy_common.sh"

ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
deploy_load_env "$ROOT"

BUCKET="${S3_BUCKET:?Set S3_BUCKET (or put it in .env.deploy)}"
SITE_PREFIX="$(deploy_normalize_prefix "${S3_PREFIX:-}")"

if [[ -n "$SITE_PREFIX" ]]; then
  INDEXES_PREFIX="${SITE_PREFIX}/indexes"
  TAGS_PREFIX="${SITE_PREFIX}/tags"
else
  INDEXES_PREFIX="indexes"
  TAGS_PREFIX="tags"
fi

INDEXES_DIR="$ROOT/web/public/indexes"
TAGS_DIR="$ROOT/web/public/tags"
mkdir -p "$INDEXES_DIR"

SRC_INDEXES="$(deploy_s3_uri "$BUCKET" "$INDEXES_PREFIX")"
DRY=()
if [[ "${DRY_RUN:-0}" == "1" ]]; then
  DRY=(--dryrun)
fi

deploy_require_cmd aws

echo "Pulling indexes ← ${SRC_INDEXES}"
echo "              → ${INDEXES_DIR}"
aws s3 sync "$SRC_INDEXES" "$INDEXES_DIR" \
  "${DRY[@]}" \
  --exclude ".DS_Store"

if [[ "${INCLUDE_TAGS:-0}" == "1" ]]; then
  mkdir -p "$TAGS_DIR"
  SRC_TAGS="$(deploy_s3_uri "$BUCKET" "$TAGS_PREFIX")"
  echo "Pulling tags    ← ${SRC_TAGS}"
  echo "              → ${TAGS_DIR}"
  aws s3 sync "$SRC_TAGS" "$TAGS_DIR" \
    "${DRY[@]}" \
    --exclude ".DS_Store"
fi

echo "Website indexes ready under web/public/indexes/"
