"""Publish slim SPA tag metadata + patch indexes after S3 library uploads."""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path
from typing import Any, Optional
from urllib.parse import quote

from .complete import has_usable_media
from .names import normalize_arranger
from .s3_library import S3Library
from .state import load_json

AUDIO_PARTS = ("lead", "tenor", "bari", "bass", "mix")


def parse_posted_at(raw: Any) -> Optional[str]:
    """Origin Posted → ISO YYYY-MM-DD for SPA New / posted browse."""
    if raw is None or raw == "":
        return None
    if isinstance(raw, bool):
        return None
    s = str(raw).strip()
    if not s:
        return None
    if re.fullmatch(r"\d{4}-\d{2}-\d{2}", s):
        return s
    if re.fullmatch(r"\d{4}", s):
        return None
    from datetime import datetime

    for fmt in (
        "%a, %d %b %Y",
        "%a, %d %B %Y",
        "%d %b %Y",
        "%d %B %Y",
        "%b %d, %Y",
        "%B %d, %Y",
    ):
        try:
            return datetime.strptime(s, fmt).date().isoformat()
        except ValueError:
            continue
    m = re.search(r"\b\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4}\b", s)
    if m:
        frag = m.group(0)
        for fmt in ("%d %b %Y", "%d %B %Y"):
            try:
                return datetime.strptime(frag, fmt).date().isoformat()
            except ValueError:
                continue
    return None


def _lib_url(folder: str, filename: str) -> str:
    return f"{quote(folder, safe='')}/{quote(filename, safe='')}"


def _part_filename(parts: dict, part: str) -> Optional[str]:
    entry = parts.get(part)
    if isinstance(entry, dict):
        name = entry.get("filename")
        return name if isinstance(name, str) and name else None
    if isinstance(entry, str) and entry:
        return entry
    return None


def _tag_id_of(meta: dict, folder: Path) -> Optional[int]:
    for key in ("id", "tag_id"):
        v = meta.get(key)
        if isinstance(v, int):
            return v
        if isinstance(v, str) and v.isdigit():
            return int(v)
    m = re.search(r"-\s*(\d+)\s*$", folder.name)
    return int(m.group(1)) if m else None


def _try_import_spa_metadata():
    """Prefer full build/build_indexes.spa_metadata when present (workstation)."""
    site = Path(__file__).resolve().parents[2]
    build = site / "build"
    if str(build) not in sys.path:
        sys.path.insert(0, str(build))
    try:
        from build_indexes import spa_metadata as _spa  # type: ignore

        return _spa
    except Exception:
        return None


def spa_metadata_light(folder: Path, meta: dict, tid: int) -> dict:
    """Library-relative SPA metadata without build/audio_playable dependency."""
    parts = meta.get("parts") if isinstance(meta.get("parts"), dict) else {}
    audio: dict[str, str] = {}
    audio_tiers: dict[str, dict[str, str]] = {}
    for part in AUDIO_PARTS:
        fname = _part_filename(parts, part)
        if not fname:
            continue
        local = folder / fname
        if not local.is_file():
            continue
        path = _lib_url(folder.name, fname)
        audio[part] = path
        audio_tiers[part] = {"original": path}

    sheets: list[str] = []
    sheet_pages: list[str] = []
    sheet_preview = None
    sheet_og = None
    sheet_name = _part_filename(parts, "sheet")
    if sheet_name and (folder / sheet_name).is_file():
        sheets.append(_lib_url(folder.name, sheet_name))
    for f in folder.iterdir():
        if not f.is_file():
            continue
        low = f.name.lower()
        if "sheet og" in low and f.suffix.lower() == ".webp":
            sheet_og = _lib_url(folder.name, f.name)
        elif "preview" in low and f.suffix.lower() == ".webp" and sheet_preview is None:
            sheet_preview = _lib_url(folder.name, f.name)
            sheet_pages.append(sheet_preview)
            sheets.append(sheet_preview)

    title = meta.get("title")
    if not title and isinstance(meta.get("identity"), dict):
        title = meta["identity"].get("title")
    arranger = meta.get("arranger")
    if arranger:
        try:
            arranger = normalize_arranger(arranger)
        except Exception:
            pass

    return {
        "tag_id": tid,
        "title": title,
        "alt_title": meta.get("alt_title"),
        "arranger": arranger,
        "key": meta.get("key"),
        "writ_key": meta.get("writ_key") or meta.get("written_key"),
        "rating": meta.get("rating"),
        "rating_count": meta.get("rating_count"),
        "download_count": meta.get("download_count"),
        "type": meta.get("type"),
        "collection": meta.get("collection"),
        "classic": meta.get("classic"),
        "year": meta.get("year"),
        "date_posted": meta.get("date_posted"),
        "posted_at": parse_posted_at(meta.get("date_posted")),
        "parts_count": meta.get("parts_count"),
        "lyrics": meta.get("lyrics"),
        "lyrics_source": meta.get("lyrics_source"),
        "lyrics_finalized": meta.get("lyrics_finalized"),
        "audio": audio,
        "audio_tiers": audio_tiers,
        "audio_layout_summary": meta.get("audio_layout_summary") or {},
        "sheet": sheets[0] if sheets else None,
        "sheets": sheets,
        "sheet_pages": sheet_pages,
        "sheet_preview": sheet_preview,
        "sheet_og": sheet_og,
        "source_folder": folder.name,
        "parts_recombinable": meta.get("parts_recombinable"),
        "downloaded_at": meta.get("downloaded_at"),
        "last_updated_remote": meta.get("last_updated_remote") or meta.get("stamp"),
    }


def build_published(folder: Path) -> Optional[dict]:
    meta = load_json(folder / "metadata.json", default={})
    if not isinstance(meta, dict) or not meta:
        return None
    tid = _tag_id_of(meta, folder)
    if tid is None:
        return None
    if not has_usable_media(folder, meta):
        # Marker-only stubs from S3 hydrate are not published.
        if (folder / "_s3_complete_sheet.pdf").exists() and len(list(folder.iterdir())) <= 3:
            return None
    spa = _try_import_spa_metadata()
    if spa is not None:
        try:
            return spa(folder, meta, tid)
        except Exception as exc:
            print(f"spa_metadata fallback for #{tid}: {exc}")
    return spa_metadata_light(folder, meta, tid)


def core_row_from_published(published: dict) -> dict:
    audio = published.get("audio") or {}
    audio_tiers = published.get("audio_tiers") or {}
    tier_kinds: list[str] = []
    if isinstance(audio_tiers, dict):
        tier_kinds = sorted(
            {
                t
                for part_tiers in audio_tiers.values()
                if isinstance(part_tiers, dict)
                for t in part_tiers
                if t != "original"
            }
        )
    layout = published.get("audio_layout_summary") or {}
    lyr = published.get("lyrics")
    return {
        "id": published.get("tag_id"),
        "title": published.get("title"),
        "altTitle": published.get("alt_title"),
        "arranger": published.get("arranger"),
        "key": published.get("key"),
        "writKey": published.get("writ_key"),
        "rating": published.get("rating"),
        "ratingCount": published.get("rating_count"),
        "downloads": published.get("download_count"),
        "type": published.get("type"),
        "collection": published.get("collection"),
        "classic": published.get("classic"),
        "year": published.get("year"),
        "postedAt": published.get("posted_at"),
        "parts": published.get("parts_count"),
        "hasSheet": bool(
            published.get("sheet_pages") or published.get("sheet") or published.get("sheets")
        ),
        "audioParts": sorted(audio.keys()) if isinstance(audio, dict) else [],
        "audioTiers": tier_kinds,
        "ultraLow": layout.get("ultra_low") if isinstance(layout, dict) else None,
        "sheetPages": published.get("sheet_pages") or [],
        "sheetPreview": published.get("sheet_preview"),
        "sheet": published.get("sheet"),
        "partsRecombinable": published.get("parts_recombinable"),
        "hasLyrics": bool(isinstance(lyr, str) and lyr.strip()),
    }


def publish_folders(s3: S3Library, folders: list[Path]) -> list[int]:
    """Upload slim tags/{id}/metadata.json and patch indexes for each folder."""
    touched: list[int] = []
    rows: list[dict] = []
    lyric_docs: list[dict] = []

    for folder in folders:
        if not folder.is_dir():
            continue
        if (folder / "_s3_complete_sheet.pdf").exists():
            # Skip hydrate stubs — not real downloads this run.
            real_files = [
                p
                for p in folder.iterdir()
                if p.is_file() and p.name not in {"metadata.json", "_s3_complete_sheet.pdf"}
            ]
            if not real_files:
                continue
        published = build_published(folder)
        if not published:
            continue
        tid = int(published["tag_id"])
        s3.put_tag_metadata(tid, published)
        row = core_row_from_published(published)
        rows.append(row)
        if row.get("hasLyrics"):
            lyric_docs.append({"id": tid, "lyrics": published.get("lyrics")})
        touched.append(tid)
        print(f"   Published tags/{tid}/metadata.json")

    if not rows:
        return touched

    _patch_index_gz(s3, "core.json.gz", "tags", rows, id_key="id")
    if lyric_docs:
        _patch_index_gz(s3, "lyrics.json.gz", "docs", lyric_docs, id_key="id")
    return touched


def _patch_index_gz(
    s3: S3Library,
    name: str,
    list_key: str,
    rows: list[dict],
    *,
    id_key: str,
) -> None:
    payload = s3.get_index_gz(name)
    if not isinstance(payload, dict):
        payload = {"version": 1, list_key: []}
    items = payload.get(list_key)
    if not isinstance(items, list):
        items = []
    by_id = {
        int(r[id_key]): r
        for r in items
        if isinstance(r, dict) and isinstance(r.get(id_key), int)
    }
    for row in rows:
        rid = row.get(id_key)
        if isinstance(rid, int):
            by_id[rid] = row
    merged = [by_id[k] for k in sorted(by_id.keys())]
    payload[list_key] = merged
    payload["version"] = int(payload.get("version") or 1)
    s3.put_index_gz(name, payload)
    print(f"   Patched indexes/{name} ({len(merged)} entries)")
