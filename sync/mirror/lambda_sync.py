#!/usr/bin/env python3
"""Weekly Lambda entrypoint: S3-native frontier sync + OCR + light CPU ASR.

Production path (S3_BUCKET set):
  1. Load sync_state from s3://singtags-prod/library/_state/
  2. List library keys; stub complete tags locally (skip without 11GB download)
  3. Bulk-meta + frontier into /tmp/mirror scratch
  4. Upload touched tag folders; publish tags/{id} + patch indexes/
  5. Save sync_state back to S3; wipe scratch

Fail-fast on origin outages — Step Functions waits/retries (weekly_sync.asl.json).

Env:
  S3_BUCKET, S3_LIBRARY_PREFIX, S3_STATE_KEY, S3_DRY_RUN
  MIRROR_ROOT=/tmp/mirror
  ASR_* / ORIGIN_RETRY_* / FRONTIER_MISS_LIMIT

handler(event, context) is the Lambda target. Local dry-run:
  S3_BUCKET=… python mirror/lambda_sync.py --local [--limit N]
"""

from __future__ import annotations

import sys
from pathlib import Path

_MIRROR_DIR = Path(__file__).resolve().parent
_REPO_ROOT = _MIRROR_DIR.parent
for _p in (_REPO_ROOT, _MIRROR_DIR):
    if str(_p) not in sys.path:
        sys.path.insert(0, str(_p))

import argparse
import os
import shutil
from datetime import datetime, timezone
from typing import Any, Optional

from extract_audio_lyrics import process_folder_asr, whisper_available, ffmpeg_available
from lib.catalog_publish import publish_folders
from lib.config import FRONTIER_MISS_LIMIT, ROOT_DOWNLOAD_DIR
from lib.http import origin_reachable
from lib.lambda_runtime import (
    Deadline,
    clear_origin_retry,
    get_origin_attempt,
    load_asr_config,
    load_origin_retry_config,
    mark_origin_retry,
    normalize_asr_pending,
    retry_response,
    set_asr_pending,
)
from lib.s3_library import (
    S3Library,
    S3LibraryConfig,
    materialize_complete_stubs,
    wipe_tree,
)
from lib.state import find_folder_for_id, load_sync_state, save_sync_state
from sync import _finish_primary_lyrics


def _resolve_root() -> Path:
    raw = os.environ.get("MIRROR_ROOT") or os.environ.get("ROOT_DOWNLOAD_DIR")
    if raw:
        return Path(raw)
    return ROOT_DOWNLOAD_DIR


def _bind_scratch_root(root: Path) -> None:
    """Point config/state module globals at ephemeral scratch for this invocation."""
    import lib.config as cfg
    import lib.state as st

    root = root.resolve()
    root.mkdir(parents=True, exist_ok=True)
    cfg.ROOT_DOWNLOAD_DIR = root
    cfg.STATE_DIR = root / "_state"
    cfg.STATE_DIR.mkdir(parents=True, exist_ok=True)
    # Refresh aliases used by state helpers imported earlier
    st.STATE_DIR = cfg.STATE_DIR
    st.ROOT_DOWNLOAD_DIR = root
    # Modules that did `from lib.config import ROOT_DOWNLOAD_DIR|STATE_DIR` keep a
    # stale binding pointing at SITE_ROOT/library (/var/library in Lambda — RO).
    for mod_name in (
        "lib.lyric_proposals",
        "enrich",
        "sync",
        "assets",
        "normalize",
        "extract_text",
        "extract_audio_lyrics",
        "inventory",
        "build_catalog",
    ):
        mod = sys.modules.get(mod_name)
        if mod is None:
            continue
        if hasattr(mod, "ROOT_DOWNLOAD_DIR"):
            setattr(mod, "ROOT_DOWNLOAD_DIR", root)
        if hasattr(mod, "STATE_DIR"):
            setattr(mod, "STATE_DIR", cfg.STATE_DIR)


def _maybe_run_asr(
    tag_id: int,
    root: Path,
    *,
    asr_cfg,
    deadline: Deadline,
    pending: list[int],
) -> str:
    """Run ASR for tag_id or defer to asr_pending. Returns ok|skipped|deferred|error."""
    if not asr_cfg.enabled:
        return "skipped"
    if not deadline.enough_for_asr(asr_cfg.min_remaining_seconds):
        if tag_id not in pending:
            pending.append(tag_id)
        print(
            f"   Tag #{tag_id}: defer ASR "
            f"(remaining={deadline.remaining_seconds():.0f}s < {asr_cfg.min_remaining_seconds:g}s)"
        )
        return "deferred"
    folder = find_folder_for_id(tag_id, root)
    if folder is None:
        print(f"   Tag #{tag_id}: ASR skip (no folder)")
        return "skipped"
    if not ffmpeg_available() or not whisper_available():
        print(f"   Tag #{tag_id}: ASR unavailable (ffmpeg/whisper); deferring")
        if tag_id not in pending:
            pending.append(tag_id)
        return "deferred"
    print(
        f"   Tag #{tag_id}: ASR model={asr_cfg.model_name} "
        f"device={asr_cfg.device} beam={asr_cfg.beam_size}"
    )
    try:
        stats = process_folder_asr(
            folder,
            model_name=asr_cfg.model_name,
            force=False,
            device=asr_cfg.device,
            compute_type=asr_cfg.compute_type,
            beam_size=asr_cfg.beam_size,
        )
        print(f"   Tag #{tag_id}: ASR stats={stats}")
        return "ok"
    except Exception as exc:
        print(f"   Tag #{tag_id}: ASR error ({exc}); deferring")
        if tag_id not in pending:
            pending.append(tag_id)
        return "error"


def drain_asr_pending(
    root: Path,
    state: dict,
    *,
    asr_cfg,
    deadline: Deadline,
) -> list[int]:
    """ASR-only pass for ids left from prior runs. Returns still-pending ids."""
    pending = normalize_asr_pending(state)
    if not pending:
        return []
    if not asr_cfg.enabled:
        print(f"ASR disabled; leaving asr_pending={pending}")
        return pending
    print(f"Draining asr_pending ({len(pending)} id(s)) before frontier...")
    remaining: list[int] = []
    for tag_id in pending:
        status = _maybe_run_asr(
            tag_id,
            root,
            asr_cfg=asr_cfg,
            deadline=deadline,
            pending=remaining,
        )
        if status == "deferred":
            idx = pending.index(tag_id)
            for rest in pending[idx:]:
                if rest not in remaining:
                    remaining.append(rest)
            break
        if status in {"error"} and tag_id not in remaining:
            remaining.append(tag_id)
        elif status in {"ok", "skipped"}:
            folder = find_folder_for_id(tag_id, root)
            if folder is not None:
                _finish_primary_lyrics(
                    folder,
                    ocr=True,
                    force_ocr=False,
                    asr=False,
                    asr_model=asr_cfg.model_name,
                )
    return remaining


def _asset_signature(folder: Path) -> dict[str, int]:
    """Filenames → size for non-metadata assets (bulk-export shouldn't force re-upload)."""
    skip = {"metadata.json", "_s3_complete_sheet.pdf"}
    out: dict[str, int] = {}
    if not folder.is_dir():
        return out
    for p in folder.iterdir():
        if not p.is_file() or p.name in skip or p.name.startswith("_"):
            continue
        try:
            out[p.name] = p.stat().st_size
        except OSError:
            continue
    return out


def _snapshot_tag_folders(root: Path) -> dict[str, dict[str, int]]:
    """Map folder name → asset signature for change detection after frontier."""
    out: dict[str, dict[str, int]] = {}
    if not root.is_dir():
        return out
    for child in root.iterdir():
        if not child.is_dir() or child.name.startswith("_"):
            continue
        out[child.name] = _asset_signature(child)
    return out


def _touched_folders(root: Path, before: dict[str, dict[str, int]]) -> list[Path]:
    """Folders with new/changed media assets (not mere metadata.json refresh)."""
    touched: list[Path] = []
    if not root.is_dir():
        return touched
    for child in root.iterdir():
        if not child.is_dir() or child.name.startswith("_"):
            continue
        sig = _asset_signature(child)
        if not sig:
            continue
        prev = before.get(child.name)
        if prev is None or sig != prev:
            touched.append(child)
    return touched


def run_frontier_with_asr(
    root: Path,
    state: dict,
    *,
    asr_cfg,
    deadline: Deadline,
    miss_limit: int,
    skip_audio: bool,
    limit: int = 0,
) -> str:
    """Bulk metadata once, then download missing assets. Fail-fast on origin errors."""
    from enrich import apply_bulk_export
    from sync import run_frontier

    pending = normalize_asr_pending(state)
    print(
        f"Weekly: bulk metadata export then frontier assets "
        f"(ASR={asr_cfg.enabled}/{asr_cfg.model_name})"
    )

    stats = apply_bulk_export(root, fetch=True, create_missing=True)
    if not stats.get("ok"):
        set_asr_pending(state, pending)
        state["last_run"] = datetime.now(timezone.utc).isoformat()
        save_sync_state(state)
        print("   Bulk metadata export failed — abort (external retry)")
        return "http_error"

    before_pending = list(pending)
    run_frontier(
        root,
        ocr=True,
        miss_limit=miss_limit,
        skip_complete=True,
        force=False,
        force_ocr=False,
        poll_minutes=0,
        asr=asr_cfg.enabled,
        asr_model=asr_cfg.model_name,
        skip_audio=skip_audio,
        limit=limit,
    )

    set_asr_pending(state, before_pending)
    state["last_run"] = datetime.now(timezone.utc).isoformat()
    save_sync_state(state)
    print(
        f"Frontier complete; max_confirmed_id={state.get('max_confirmed_id')} "
        f"asr_pending={state.get('asr_pending')}"
    )
    return "ok"


def _prepare_s3_scratch(s3: S3Library, root: Path) -> dict[int, Any]:
    """Hydrate state + complete-tag stubs; download incomplete S3 folders."""
    _bind_scratch_root(root)
    wipe_tree(root)
    root.mkdir(parents=True, exist_ok=True)
    (root / "_state").mkdir(parents=True, exist_ok=True)

    remote_state = s3.load_sync_state()
    save_sync_state(remote_state)
    print(
        f"S3 state loaded max_confirmed_id={remote_state.get('max_confirmed_id')} "
        f"from s3://{s3.cfg.bucket}/{s3.cfg.state_key}"
    )

    print("Listing S3 library keys (one pass)…")
    remote = s3.list_library_folders()
    stubs = materialize_complete_stubs(root, remote, only_complete=True)
    print(f"Materialized {stubs} complete-tag stub(s); remote folders={len(remote)}")

    # Incomplete remote folders: pull existing objects so sync can resume.
    incomplete = [rf for rf in remote.values() if not rf.has_sheet]
    for rf in incomplete[:50]:  # safety cap per invocation
        print(f"   Hydrating incomplete S3 folder {rf.name}")
        s3.download_folder(rf.name, root)

    return remote


def _publish_s3_results(s3: S3Library, root: Path, touched: list[Path]) -> list[int]:
    uploaded_ids: list[int] = []
    for folder in touched:
        # Strip hydrate marker before upload if real media exists
        marker = folder / "_s3_complete_sheet.pdf"
        if marker.exists():
            marker.unlink(missing_ok=True)
        n = s3.upload_folder(folder)
        print(f"   Uploaded {folder.name} ({n} object(s))")
    published = publish_folders(s3, touched)
    uploaded_ids.extend(published)
    # Persist local state file to S3
    state = load_sync_state()
    s3.save_sync_state(state)
    print(f"S3 state saved ({len(published)} catalog tag(s) patched)")
    return uploaded_ids


def run_weekly_sync(
    root: Path,
    *,
    context: Any = None,
    event: Optional[dict] = None,
    miss_limit: Optional[int] = None,
    skip_audio: bool = False,
    limit: int = 0,
) -> dict:
    """Drain asr_pending, then frontier+OCR+ASR. Fail-fast if origin is down."""
    event = event or {}
    asr_cfg = load_asr_config()
    retry_cfg = load_origin_retry_config()
    deadline = Deadline.from_lambda_context(context)
    miss = miss_limit
    if miss is None:
        miss = int(os.environ.get("FRONTIER_MISS_LIMIT") or FRONTIER_MISS_LIMIT)

    s3_cfg = S3LibraryConfig.from_env()
    s3: Optional[S3Library] = S3Library(s3_cfg) if s3_cfg else None

    if s3 is not None:
        print(f"S3-native mode bucket={s3.cfg.bucket} prefix={s3.cfg.library_prefix}")
        _prepare_s3_scratch(s3, root)
    else:
        _bind_scratch_root(root)

    state = load_sync_state()
    attempt = get_origin_attempt(event, state)
    print(
        f"Weekly sync root={root} attempt={attempt}/{retry_cfg.max_attempts} "
        f"remaining≈{deadline.remaining_seconds():.0f}s asr={asr_cfg}"
    )

    still_pending = drain_asr_pending(root, state, asr_cfg=asr_cfg, deadline=deadline)
    set_asr_pending(state, still_pending)
    state["last_run"] = datetime.now(timezone.utc).isoformat()
    save_sync_state(state)

    if not origin_reachable():
        print("Origin unreachable — exit immediately (Step Functions will retry hourly)")
        mark_origin_retry(state, attempt=attempt, reason="origin_unreachable", cfg=retry_cfg)
        save_sync_state(state)
        if s3 is not None:
            s3.save_sync_state(state)
        return retry_response(
            attempt=attempt,
            cfg=retry_cfg,
            reason="origin_unreachable",
            extra={"asr_pending": normalize_asr_pending(state)},
        )

    before = _snapshot_tag_folders(root)
    frontier_status = run_frontier_with_asr(
        root,
        state,
        asr_cfg=asr_cfg,
        deadline=deadline,
        miss_limit=miss,
        skip_audio=skip_audio,
        limit=limit,
    )
    if frontier_status == "http_error":
        mark_origin_retry(state, attempt=attempt, reason="http_error", cfg=retry_cfg)
        save_sync_state(state)
        if s3 is not None:
            s3.save_sync_state(state)
        return retry_response(
            attempt=attempt,
            cfg=retry_cfg,
            reason="http_error",
            extra={
                "max_confirmed_id": state.get("max_confirmed_id"),
                "asr_pending": normalize_asr_pending(state),
            },
        )

    clear_origin_retry(state)
    state["last_run"] = datetime.now(timezone.utc).isoformat()
    save_sync_state(state)

    published_ids: list[int] = []
    if s3 is not None:
        touched = _touched_folders(root, before)
        print(f"Uploading {len(touched)} touched folder(s) to S3…")
        published_ids = _publish_s3_results(s3, root, touched)
        # Ephemeral scratch — never leave /tmp as library of record
        if os.environ.get("SCRATCH_ONLY", "1") not in {"0", "false", "FALSE"}:
            wipe_tree(root)

    return {
        "ok": True,
        "retry_origin": False,
        "exhausted": False,
        "attempt": attempt,
        # Always present so Step Functions ResultSelector JSONPath never fails.
        "next_attempt": int(attempt) + 1,
        "max_attempts": retry_cfg.max_attempts,
        "interval_seconds": retry_cfg.interval_seconds,
        "reason": None,
        "max_confirmed_id": state.get("max_confirmed_id"),
        "asr_pending": normalize_asr_pending(state),
        "asr_model": asr_cfg.model_name if asr_cfg.enabled else None,
        "limit": int(event.get("limit") or 0),
        "published_tag_ids": published_ids,
        "s3_bucket": s3.cfg.bucket if s3 else None,
    }


def handler(event: Optional[dict] = None, context: Any = None) -> dict:
    """AWS Lambda handler (invoked by Step Functions weekly sync state machine)."""
    event = event or {}
    root = _resolve_root()
    limit = int(event.get("limit") or 0)
    return run_weekly_sync(
        root,
        context=context,
        event=event,
        limit=limit,
        skip_audio=False,
    )


def main() -> None:
    parser = argparse.ArgumentParser(description="Weekly Lambda sync (local runner)")
    parser.add_argument("--local", action="store_true", help="Run against local library root")
    parser.add_argument("--root", type=Path, default=None)
    parser.add_argument("--limit", type=int, default=0, help="Cap frontier ids this run")
    parser.add_argument(
        "--skip-audio",
        action="store_true",
        help="Do not download MP3s (ASR will only use files already on disk)",
    )
    parser.add_argument(
        "--miss-limit",
        type=int,
        default=None,
        help="Frontier consecutive miss limit",
    )
    parser.add_argument(
        "--attempt",
        type=int,
        default=1,
        help="Simulate Step Functions attempt number (default 1)",
    )
    args = parser.parse_args()
    if not args.local and args.root is None and not os.environ.get("S3_BUCKET"):
        parser.error("Use --local, --root, or set S3_BUCKET for CLI runs")
    root = args.root or _resolve_root()
    os.environ.setdefault("ASR_ENABLED", "1")
    os.environ.setdefault("ASR_MODEL", "small.en")
    os.environ.setdefault("ASR_BEAM_SIZE", "1")
    result = run_weekly_sync(
        root,
        context=None,
        event={"attempt": args.attempt, "limit": args.limit},
        miss_limit=args.miss_limit,
        skip_audio=args.skip_audio,
        limit=args.limit,
    )
    print(result)


if __name__ == "__main__":
    main()
