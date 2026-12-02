"""Unit tests for S3 library helpers (no AWS — pure helpers)."""

from __future__ import annotations

import json
from pathlib import Path

from lib.s3_library import RemoteFolder, materialize_complete_stubs


def test_materialize_complete_stubs(tmp_path: Path) -> None:
    remote = {
        1: RemoteFolder(name="Alpha - 1", tag_id=1, keys=["library/Alpha - 1/sheet.pdf"]),
        2: RemoteFolder(name="Beta - 2", tag_id=2, keys=["library/Beta - 2/metadata.json"]),
    }
    n = materialize_complete_stubs(tmp_path, remote, only_complete=True)
    assert n == 1
    assert (tmp_path / "Alpha - 1" / "metadata.json").is_file()
    assert (tmp_path / "Alpha - 1" / "_s3_complete_sheet.pdf").stat().st_size > 0
    assert not (tmp_path / "Beta - 2").exists()
    meta = json.loads((tmp_path / "Alpha - 1" / "metadata.json").read_text(encoding="utf-8"))
    assert meta["tag_id"] == 1
