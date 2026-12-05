"""取り込み口(zip 展開)の検証。zip slip を弾くことを含む。"""

import io
import zipfile
from pathlib import Path

from harvest.intake import unpack_bundle
from harvest.sources import LocalFolderSource


def _make_zip(path: Path, entries: dict):
    with zipfile.ZipFile(path, "w") as zf:
        for name, content in entries.items():
            zf.writestr(name, content)


def test_unpack_lays_out_subfolders(tmp_path):
    z = tmp_path / "bundle.zip"
    _make_zip(z, {
        "agent-a/README.md": "# A\nMIT License.\n",
        "agent-a/main.py": "def run(): pass\n",
        "agent-b/README.md": "# B\n",
    })
    dest = unpack_bundle(z, tmp_path / "staged")
    cands = {c.source_ref for c in LocalFolderSource(dest).discover()}
    assert cands == {"agent-a", "agent-b"}


def test_as_single_wraps_in_one_folder(tmp_path):
    z = tmp_path / "myagent.zip"
    _make_zip(z, {"README.md": "# single\n", "main.py": "def run(): pass\n"})
    dest = unpack_bundle(z, tmp_path / "staged", as_single=True)
    refs = {c.source_ref for c in LocalFolderSource(dest).discover()}
    assert refs == {"myagent"}


def test_zip_slip_is_blocked(tmp_path):
    z = tmp_path / "evil.zip"
    # dest の外(../) へ書き出そうとするメンバー
    _make_zip(z, {"../escape.txt": "pwned", "ok/README.md": "# ok\n"})
    dest = unpack_bundle(z, tmp_path / "staged")
    # 外には書かれていない
    assert not (tmp_path / "escape.txt").exists()
    # 正常なメンバーは展開される
    assert (Path(dest) / "ok" / "README.md").exists()
