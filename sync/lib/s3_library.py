"""S3 library adapter for production-safe weekly Lambda sync.

Reads/writes `s3://{bucket}/{library_prefix}/…` with ephemeral local scratch.
No second bucket; /tmp is never the library of record.
"""

from __future__ import annotations

import json
import os
import shutil
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Iterable, Optional

from .config import SHEET_EXTENSIONS
from .state import extract_id_from_folder_name

try:
    import boto3
    from botocore.exceptions import ClientError
except ImportError:  # pragma: no cover — Lambda image installs boto3
    boto3 = None  # type: ignore
    ClientError = Exception  # type: ignore


@dataclass
class S3LibraryConfig:
    bucket: str
    library_prefix: str = "library"
    state_key: str = "library/_state/sync_state.json"
    dry_run: bool = False

    @classmethod
    def from_env(cls) -> Optional["S3LibraryConfig"]:
        bucket = (os.environ.get("S3_BUCKET") or "").strip()
        if not bucket:
            return None
        prefix = (os.environ.get("S3_LIBRARY_PREFIX") or "library").strip().strip("/")
        state_key = (os.environ.get("S3_STATE_KEY") or f"{prefix}/_state/sync_state.json").strip().lstrip("/")
        dry = (os.environ.get("S3_DRY_RUN") or "").strip() in {"1", "true", "TRUE", "yes"}
        return cls(bucket=bucket, library_prefix=prefix, state_key=state_key, dry_run=dry)


@dataclass
class RemoteFolder:
    """One library folder as listed on S3."""

    name: str
    tag_id: Optional[int]
    keys: list[str] = field(default_factory=list)

    @property
    def has_sheet(self) -> bool:
        for key in self.keys:
            suffix = Path(key).suffix.lower()
            if suffix in SHEET_EXTENSIONS:
                return True
        return False


class S3Library:
    def __init__(self, cfg: S3LibraryConfig, client: Any = None):
        if boto3 is None and client is None:
            raise RuntimeError("boto3 is required for S3 library sync")
        self.cfg = cfg
        self.client = client or boto3.client("s3")

    def _key(self, *parts: str) -> str:
        bits = [self.cfg.library_prefix.strip("/")]
        for p in parts:
            p = str(p).strip("/")
            if p:
                bits.append(p)
        return "/".join(bits)

    def get_json(self, key: str, default: Any = None) -> Any:
        try:
            resp = self.client.get_object(Bucket=self.cfg.bucket, Key=key)
            body = resp["Body"].read()
            return json.loads(body.decode("utf-8"))
        except ClientError as exc:
            code = (exc.response.get("Error") or {}).get("Code")
            if code in {"NoSuchKey", "404", "NotFound"}:
                return default if default is not None else {}
            raise
        except Exception:
            return default if default is not None else {}

    def put_json(self, key: str, data: Any) -> None:
        payload = json.dumps(data, indent=2, ensure_ascii=False) + "\n"
        if self.cfg.dry_run:
            print(f"DRY_RUN put_json s3://{self.cfg.bucket}/{key} ({len(payload)} bytes)")
            return
        self.client.put_object(
            Bucket=self.cfg.bucket,
            Key=key,
            Body=payload.encode("utf-8"),
            ContentType="application/json; charset=utf-8",
        )

    def put_bytes(self, key: str, data: bytes, content_type: str = "application/octet-stream") -> None:
        if self.cfg.dry_run:
            print(f"DRY_RUN put_bytes s3://{self.cfg.bucket}/{key} ({len(data)} bytes)")
            return
        self.client.put_object(
            Bucket=self.cfg.bucket,
            Key=key,
            Body=data,
            ContentType=content_type,
        )

    def download_file(self, key: str, dest: Path) -> bool:
        dest.parent.mkdir(parents=True, exist_ok=True)
        if self.cfg.dry_run:
            print(f"DRY_RUN download s3://{self.cfg.bucket}/{key} → {dest}")
            return False
        try:
            self.client.download_file(self.cfg.bucket, key, str(dest))
            return True
        except ClientError as exc:
            code = (exc.response.get("Error") or {}).get("Code")
            if code in {"NoSuchKey", "404", "NotFound"}:
                return False
            raise

    def upload_file(self, local: Path, key: str, content_type: Optional[str] = None) -> None:
        extra: dict[str, str] = {}
        if content_type:
            extra["ContentType"] = content_type
        if self.cfg.dry_run:
            print(f"DRY_RUN upload {local} → s3://{self.cfg.bucket}/{key}")
            return
        self.client.upload_file(str(local), self.cfg.bucket, key, ExtraArgs=extra or None)

    def load_sync_state(self) -> dict:
        state = self.get_json(
            self.cfg.state_key,
            default={
                "max_confirmed_id": 0,
                "failures": [],
                "last_run": None,
                "frontier_misses": 0,
                "asr_pending": [],
            },
        )
        if not isinstance(state, dict):
            state = {}
        state.setdefault("asr_pending", [])
        state.setdefault("max_confirmed_id", 0)
        state.setdefault("failures", [])
        return state

    def save_sync_state(self, state: dict) -> None:
        self.put_json(self.cfg.state_key, state)

    def list_library_folders(self) -> dict[int, RemoteFolder]:
        """List all library object keys once; group by top-level folder name."""
        prefix = f"{self.cfg.library_prefix.strip('/')}/"
        folders: dict[str, RemoteFolder] = {}
        token: Optional[str] = None
        while True:
            kwargs: dict[str, Any] = {
                "Bucket": self.cfg.bucket,
                "Prefix": prefix,
                "MaxKeys": 1000,
            }
            if token:
                kwargs["ContinuationToken"] = token
            resp = self.client.list_objects_v2(**kwargs)
            for obj in resp.get("Contents") or []:
                key = obj.get("Key") or ""
                if not key.startswith(prefix):
                    continue
                rel = key[len(prefix) :]
                if not rel or rel.startswith("_"):
                    continue
                folder_name = rel.split("/", 1)[0]
                if folder_name.startswith("_") or folder_name in {".venv", "venv"}:
                    continue
                rf = folders.get(folder_name)
                if rf is None:
                    tid = extract_id_from_folder_name(folder_name)
                    rf = RemoteFolder(name=folder_name, tag_id=tid, keys=[])
                    folders[folder_name] = rf
                rf.keys.append(key)
            if not resp.get("IsTruncated"):
                break
            token = resp.get("NextContinuationToken")

        by_id: dict[int, RemoteFolder] = {}
        for rf in folders.values():
            if rf.tag_id is None:
                # Try metadata.json on S3 for id
                meta_key = f"{prefix}{rf.name}/metadata.json"
                if meta_key in rf.keys:
                    meta = self.get_json(meta_key, default={})
                    if isinstance(meta.get("tag_id"), int):
                        rf.tag_id = meta["tag_id"]
            if rf.tag_id is not None:
                by_id[int(rf.tag_id)] = rf
        return by_id

    def download_folder(self, folder_name: str, dest_root: Path) -> Path:
        """Download every object under library/{folder}/ into dest_root/{folder}/."""
        prefix = f"{self.cfg.library_prefix.strip('/')}/{folder_name.strip('/')}/"
        dest = dest_root / folder_name
        if dest.exists():
            shutil.rmtree(dest)
        dest.mkdir(parents=True, exist_ok=True)
        token: Optional[str] = None
        while True:
            kwargs: dict[str, Any] = {
                "Bucket": self.cfg.bucket,
                "Prefix": prefix,
                "MaxKeys": 1000,
            }
            if token:
                kwargs["ContinuationToken"] = token
            resp = self.client.list_objects_v2(**kwargs)
            for obj in resp.get("Contents") or []:
                key = obj.get("Key") or ""
                if key.endswith("/"):
                    continue
                rel = key[len(prefix) :]
                if not rel:
                    continue
                local = dest / rel
                self.download_file(key, local)
            if not resp.get("IsTruncated"):
                break
            token = resp.get("NextContinuationToken")
        return dest

    def upload_folder(self, local_folder: Path) -> int:
        """Upload all files under a local tag folder to library/{folder}/."""
        if not local_folder.is_dir():
            return 0
        folder_name = local_folder.name
        count = 0
        for path in local_folder.rglob("*"):
            if not path.is_file():
                continue
            rel = path.relative_to(local_folder).as_posix()
            key = self._key(folder_name, rel)
            ctype = _guess_content_type(path)
            self.upload_file(path, key, content_type=ctype)
            count += 1
        return count

    def put_tag_metadata(self, tag_id: int, published: dict) -> None:
        key = f"tags/{int(tag_id)}/metadata.json"
        self.put_json(key, published)

    def get_index_gz(self, name: str) -> Optional[dict]:
        key = f"indexes/{name}"
        try:
            resp = self.client.get_object(Bucket=self.cfg.bucket, Key=key)
            import gzip

            raw = gzip.decompress(resp["Body"].read())
            return json.loads(raw.decode("utf-8"))
        except ClientError as exc:
            code = (exc.response.get("Error") or {}).get("Code")
            if code in {"NoSuchKey", "404", "NotFound"}:
                return None
            raise
        except Exception:
            return None

    def put_index_gz(self, name: str, payload: dict) -> None:
        import gzip

        raw = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode()
        blob = gzip.compress(raw, compresslevel=9)
        key = f"indexes/{name}"
        if self.cfg.dry_run:
            print(f"DRY_RUN put_index s3://{self.cfg.bucket}/{key} ({len(blob)} bytes)")
            return
        self.client.put_object(
            Bucket=self.cfg.bucket,
            Key=key,
            Body=blob,
            ContentType="application/gzip",
            ContentEncoding="gzip",
        )


def _guess_content_type(path: Path) -> str:
    suffix = path.suffix.lower()
    return {
        ".json": "application/json; charset=utf-8",
        ".pdf": "application/pdf",
        ".png": "image/png",
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".webp": "image/webp",
        ".gif": "image/gif",
        ".mp3": "audio/mpeg",
        ".opus": "audio/opus",
        ".txt": "text/plain; charset=utf-8",
        ".xml": "application/xml",
    }.get(suffix, "application/octet-stream")


def materialize_complete_stubs(
    root: Path,
    remote: dict[int, RemoteFolder],
    *,
    only_complete: bool = True,
) -> int:
    """Create local stub folders for S3 tags that already have sheets.

    Frontier uses local sheet presence to skip complete tags. Stubs contain a
    tiny placeholder sheet marker file so find_sheet_file succeeds without
    downloading media. Incomplete S3 folders are left absent so frontier
    re-downloads them.
    """
    root.mkdir(parents=True, exist_ok=True)
    n = 0
    for tid, rf in remote.items():
        if only_complete and not rf.has_sheet:
            continue
        folder = root / rf.name
        folder.mkdir(parents=True, exist_ok=True)
        meta_path = folder / "metadata.json"
        if not meta_path.exists():
            meta_path.write_text(
                json.dumps({"tag_id": tid, "source_folder": rf.name}, indent=2) + "\n",
                encoding="utf-8",
            )
        # Zero-byte marker is not enough (find_sheet_file requires size > 0).
        marker = folder / "_s3_complete_sheet.pdf"
        if not marker.exists():
            marker.write_bytes(b"%PDF-s3-complete\n")
        n += 1
    return n


def wipe_tree(path: Path) -> None:
    if path.exists():
        shutil.rmtree(path, ignore_errors=True)
