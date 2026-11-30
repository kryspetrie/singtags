#!/usr/bin/env bash
# Pull production library/ media from S3 into the local gitignored tree.
# Inverse of library_s3.sh — for fresh workstations (no origin re-mirror).
#
# Required: S3_BUCKET (or .env.deploy)
# Optional: S3_PREFIX, S3_LIBRARY_PREFIX (default: library), DRY_RUN=1,
#           DELETE_LOCAL=1 (exact mirror via --delete), DEPLOY_ENV=.env.deploy
#
# Default sync does NOT --delete (keeps local-only WIP).
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=lib/deploy_common.sh
source "$SCRIPT_DIR/lib/deploy_common.sh"

ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
deploy_load_env "$ROOT"

BUCKET="${S3_BUCKET:?Set S3_BUCKET (or put it in .env.deploy)}"
SITE_PREFIX="$(deploy_normalize_prefix "${S3_PREFIX:-}")"
LIB_PREFIX="$(deploy_normalize_prefix "${S3_LIBRARY_PREFIX:-library}")"

if [[ -n "$SITE_PREFIX" ]]; then
  FULL_PREFIX="${SITE_PREFIX}/${LIB_PREFIX}"
else
  FULL_PREFIX="$LIB_PREFIX"
fi

LIBRARY="$ROOT/library"
mkdir -p "$LIBRARY"

SRC="$(deploy_s3_uri "$BUCKET" "$FULL_PREFIX")"
DRY=()
if [[ "${DRY_RUN:-0}" == "1" ]]; then
  DRY=(--dryrun)
fi

DELETE_ARGS=()
if [[ "${DELETE_LOCAL:-0}" == "1" ]]; then
  DELETE_ARGS=(--delete)
fi

deploy_require_cmd aws

echo "Pulling library ← ${SRC}"
echo "              → ${LIBRARY}"
aws s3 sync "$SRC" "$LIBRARY" \
  "${DRY[@]}" \
  "${DELETE_ARGS[@]}" \
  --exclude ".venv/*" \
  --exclude "**/__pycache__/*" \
  --exclude ".DS_Store"

echo "Library ready under library/"
