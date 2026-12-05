"""カタログ登録と系統記録。

ゲートを通った(accept)物だけを Noah カタログ(JSON)に登録する。
  - 同一ハッシュの重複は登録しない。
  - 系統(parent_ids)を記録する。ある候補が既存エージェントを親に持つなら、
    その親IDを引き継ぎ、後で系統樹を描けるようにする。

カタログの形式は Noah 本体のエージェント登録に合わせて後で調整する前提。
"""

from __future__ import annotations

from pathlib import Path

from .models import (
    AgentCandidate, GateResult, Verdict, RegistryEntry, read_json, write_json,
)


class Registry:
    def __init__(self, path: str | Path):
        self.path = Path(path)
        raw = read_json(self.path, default={"agents": []}) or {"agents": []}
        self.entries: list[dict] = raw.get("agents", [])
        self._by_hash = {e["content_hash"]: e for e in self.entries}

    # --- 問い合わせ ---
    def has_hash(self, content_hash: str) -> bool:
        return content_hash in self._by_hash

    def get(self, agent_id: str) -> dict | None:
        for e in self.entries:
            if e["agent_id"] == agent_id:
                return e
        return None

    def __len__(self) -> int:
        return len(self.entries)

    # --- 登録 ---
    def register(self, cand: AgentCandidate, result: GateResult,
                 domain: str, parent_ids: list[str] | None = None) -> RegistryEntry | None:
        """accept のみ登録。重複(同一ハッシュ)は登録せず None を返す。"""
        if result.verdict is not Verdict.ACCEPT:
            return None
        if self.has_hash(result.content_hash):
            return None

        agent_id = self._make_id(cand)
        title = str(cand.metadata.get("title")
                    or cand.metadata.get("description")
                    or cand.source_ref)[:120]
        entry = RegistryEntry(
            agent_id=agent_id,
            candidate_id=cand.candidate_id,
            content_hash=result.content_hash,
            source_kind=cand.source_kind,
            source_ref=cand.source_ref,
            title=title,
            description=str(cand.metadata.get("description") or "")[:500],
            license=str(cand.metadata.get("license") or "unknown"),
            domain=domain,
            parent_ids=list(parent_ids or []),
            metadata={k: v for k, v in cand.metadata.items()
                      if k in ("url", "tags", "topics", "gated", "stars",
                               "likes", "downloads", "screening")},
        )
        d = entry.to_dict()
        self.entries.append(d)
        self._by_hash[entry.content_hash] = d
        return entry

    def _make_id(self, cand: AgentCandidate) -> str:
        base = cand.candidate_id.replace("/", "-").replace(":", "--")
        agent_id = base
        n = 2
        existing = {e["agent_id"] for e in self.entries}
        while agent_id in existing:
            agent_id = f"{base}-{n}"
            n += 1
        return agent_id

    def save(self) -> None:
        write_json(self.path, {"agents": self.entries})

    # --- 系統樹(親→子)を辺の一覧で返す ---
    def lineage_edges(self) -> list[tuple[str, str]]:
        edges = []
        for e in self.entries:
            for parent in e.get("parent_ids", []):
                edges.append((parent, e["agent_id"]))
        return edges
