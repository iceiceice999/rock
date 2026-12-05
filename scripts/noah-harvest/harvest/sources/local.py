"""ローカルフォルダ源。

1つの親フォルダの下にある各サブフォルダを、それぞれ1エージェント候補として読む。
用途:
  - テスト/デモ
  - Discord・Telegram 等で手に入れて手で置いたもの(コミュニティ配布分)の投入口
読み取り専用。
"""

from __future__ import annotations

from pathlib import Path
from typing import Iterator

from ..models import AgentCandidate
from .base import Source


class LocalFolderSource(Source):
    kind = "local"

    def __init__(self, root: str | Path, metadata_by_dir: dict | None = None):
        self.root = Path(root)
        # {サブフォルダ名: {license, description, ...}} を外から渡せる
        self.metadata_by_dir = metadata_by_dir or {}

    def discover(self) -> Iterator[AgentCandidate]:
        if not self.root.is_dir():
            return
        for sub in sorted(self.root.iterdir()):
            if not sub.is_dir():
                continue
            files = self.collect_files(sub)
            meta = dict(self.metadata_by_dir.get(sub.name, {}))
            meta.setdefault("source_path", str(sub))
            # サブフォルダに meta.json があれば取り込む(description/license 等)
            meta_file = sub / "meta.json"
            if meta_file.is_file():
                try:
                    import json
                    meta.update(json.loads(meta_file.read_text(encoding="utf-8")))
                except Exception:
                    pass
            yield AgentCandidate(
                source_kind=self.kind,
                source_ref=sub.name,
                files=files,
                metadata=meta,
            )
