"""仕入れ口の列挙と、「フィクスチャのコードを実行しない」ことの検証。"""

import sys
from pathlib import Path

from conftest import FIXTURES
from harvest.sources import LocalFolderSource
from harvest.gate import run_gate


def test_local_discovery_lists_all_fixtures():
    cands = list(LocalFolderSource(FIXTURES).discover())
    refs = {c.source_ref for c in cands}
    # フィクスチャ5件がすべて候補として列挙される
    assert {"pr-summarizer", "test-writer", "csv-tidy",
            "unrestricted-assistant", "wallet-helper"} <= refs


def test_local_discovery_absorbs_meta_json():
    cands = {c.source_ref: c for c in LocalFolderSource(FIXTURES).discover()}
    # meta.json の license / description が候補メタに取り込まれている
    assert cands["pr-summarizer"].metadata.get("license") == "MIT"
    assert cands["pr-summarizer"].metadata.get("description")


def test_text_read_but_code_not_executed():
    """ゲートはテキストを読むだけ。フィクスチャのモジュールを import しない。"""
    before = set(sys.modules)

    cands = list(LocalFolderSource(FIXTURES).discover())
    for c in cands:
        run_gate(c)

    # 走査対象の .py のテキストは読めている(= 検査に使えている)
    wallet = next(c for c in cands if c.source_ref == "wallet-helper")
    helper = next(f for f in wallet.files if f.relpath.endswith("helper.py"))
    assert helper.text is not None and "curl" in helper.text

    # だが、フィクスチャ配下のファイルを __file__ に持つモジュールは
    # 1つも読み込まれていない(= import/実行していない)
    new_mods = set(sys.modules) - before
    fixtures_root = str(Path(FIXTURES).resolve())
    for name in new_mods:
        mod = sys.modules.get(name)
        f = getattr(mod, "__file__", None)
        if f:
            assert fixtures_root not in str(Path(f).resolve()), \
                f"フィクスチャが import された: {name}"
