#!/usr/bin/env bash
# Pull local-dev assets from the production website / library bucket.
#
# Fresh clone (everything):
#   ./deploy/pull.sh
#   ./deploy/pull.sh all
#
# One target:
#   ./deploy/pull.sh soundfonts
#   ./deploy/pull.sh library
#   ./deploy/pull.sh indexes
#
# Env: S3_BUCKET / .env.deploy, DRY_RUN=1, DELETE_LOCAL=1 (library only),
#      INCLUDE_TAGS=0|1 (indexes; default 1 for all, 0 for indexes alone).
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
# Default = full fresh-clone restore.
TARGET="${1:-all}"

usage() {
  cat <<'EOF' >&2
Usage: ./deploy/pull.sh [target]

Targets:
  all          Fresh clone: library + indexes (+ tags) + soundfonts  (default)
  library      Media tree → library/
  indexes      SPA indexes → web/public/indexes/ (set INCLUDE_TAGS=1 for tags/)
  soundfonts   SF2 banks + SpessaSynth worklet → web/public/instruments/soundfonts/

Examples:
  ./deploy/pull.sh                 # everything
  ./deploy/pull.sh all
  ./deploy/pull.sh soundfonts      # banks only
  DRY_RUN=1 ./deploy/pull.sh all
  INCLUDE_TAGS=1 ./deploy/pull.sh indexes
EOF
}

case "$TARGET" in
  all)
    echo "=== pull: library ==="
    "$SCRIPT_DIR/pull_library_s3.sh"
    echo "=== pull: indexes (+ tags) ==="
    INCLUDE_TAGS="${INCLUDE_TAGS:-1}" "$SCRIPT_DIR/pull_website_indexes.sh"
    echo "=== pull: soundfonts ==="
    "$SCRIPT_DIR/pull_soundfonts_s3.sh"
    echo "=== pull: done ==="
    ;;
  library)
    exec "$SCRIPT_DIR/pull_library_s3.sh"
    ;;
  indexes)
    INCLUDE_TAGS="${INCLUDE_TAGS:-0}" exec "$SCRIPT_DIR/pull_website_indexes.sh"
    ;;
  soundfonts)
    exec "$SCRIPT_DIR/pull_soundfonts_s3.sh"
    ;;
  -h | --help | help)
    usage
    exit 0
    ;;
  *)
    echo "Unknown pull target: $TARGET" >&2
    usage
    exit 1
    ;;
esac
