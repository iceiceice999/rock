"""データ構造。

候補(AgentCandidate) → ゲート判定(GateResult) → 登録(RegistryEntry) の流れで使う。
系統(parent_ids)で親子関係を持たせ、後で系統樹を描けるようにする。
"""

from __future__ import annotations

import hashlib
import json
import time
from dataclasses import dataclass, field, asdict
from enum import Enum
from pathlib import Path
from typing import Optional


class Verdict(str, Enum):
    """ゲートの総合判定。"""
    ACCEPT = "accept"   # 登録してよい
    REVIEW = "review"   # 人の確認に回す(自動では通さない)
    REJECT = "reject"   # 登録しない


class Severity(str, Enum):
    """個別の指摘の重さ。"""
    INFO = "info"       # 参考(判定を下げない)
    WARN = "warn"       # 注意(集まると review)
    BLOCK = "block"     # 致命(1つで reject)


@dataclass
class AgentFile:
    """候補に含まれる1ファイル。中身はテキストとして読んである(走査用)。

    バイナリや巨大ファイルは text=None にして size のみ持つ。
    """
    relpath: str
    size: int
    text: Optional[str] = None  # None なら未読(バイナリ/巨大)

    @property
    def is_text(self) -> bool:
        return self.text is not None


@dataclass
class AgentCandidate:
    """仕入れ口から取ってきた、まだ検査していないエージェント候補。

    source_kind: "local" / "huggingface" / "github" など
    source_ref : 元の識別子(リポジトリ名、モデルID、フォルダ名など)
    files      : 走査対象のファイル群
    metadata   : 元から付いていた情報(license, tags, description, url ...)
    """
    source_kind: str
    source_ref: str
    files: list[AgentFile] = field(default_factory=list)
    metadata: dict = field(default_factory=dict)

    @property
    def content_hash(self) -> str:
        """中身から決まる安定ハッシュ。重複判定(dedup)に使う。

        ファイル名とテキスト(あれば)を並べて SHA-256 を取る。
        """
        h = hashlib.sha256()
        for f in sorted(self.files, key=lambda x: x.relpath):
            h.update(f.relpath.encode("utf-8", "replace"))
            h.update(str(f.size).encode())
            if f.text is not None:
                h.update(f.text.encode("utf-8", "replace"))
        return h.hexdigest()

    @property
    def candidate_id(self) -> str:
        """人が見てわかる候補ID。source と ref から作る。"""
        safe = "".join(c if c.isalnum() or c in "-_." else "-" for c in self.source_ref)
        return f"{self.source_kind}:{safe}"

    def text_files(self) -> list[AgentFile]:
        return [f for f in self.files if f.is_text]

    def total_size(self) -> int:
        return sum(f.size for f in self.files)


@dataclass
class GateFinding:
    """ゲートの1つの指摘。どの検査が、どのファイルの、何を見つけたか。"""
    check: str          # 検査名 "malware" など
    severity: Severity
    message: str        # 人向けの説明
    relpath: Optional[str] = None   # 該当ファイル(無ければ候補全体)
    evidence: Optional[str] = None  # 根拠の抜粋(短く)


@dataclass
class GateResult:
    """1候補に対するゲートの結果。"""
    candidate_id: str
    content_hash: str
    verdict: Verdict
    findings: list[GateFinding] = field(default_factory=list)

    def with_findings(self) -> dict:
        d = {
            "candidate_id": self.candidate_id,
            "content_hash": self.content_hash,
            "verdict": self.verdict.value,
            "findings": [asdict(f) | {"severity": f.severity.value} for f in self.findings],
        }
        return d

    def blocking(self) -> list[GateFinding]:
        return [f for f in self.findings if f.severity is Severity.BLOCK]

    def warnings(self) -> list[GateFinding]:
        return [f for f in self.findings if f.severity is Severity.WARN]


@dataclass
class RegistryEntry:
    """Noah カタログに登録された1エージェント。系統(parent_ids)付き。"""
    agent_id: str                 # カタログ内の一意ID
    candidate_id: str             # 元の候補ID
    content_hash: str
    source_kind: str
    source_ref: str
    title: str
    description: str
    license: str
    domain: str                   # "development" など、Noahの棚
    parent_ids: list[str] = field(default_factory=list)  # 系統: 親エージェント
    registered_at: float = field(default_factory=lambda: time.time())
    metadata: dict = field(default_factory=dict)

    def to_dict(self) -> dict:
        return asdict(self)


def write_json(path: str | Path, obj) -> None:
    p = Path(path)
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(obj, ensure_ascii=False, indent=2), encoding="utf-8")


def read_json(path: str | Path, default=None):
    p = Path(path)
    if not p.exists():
        return default
    return json.loads(p.read_text(encoding="utf-8"))
