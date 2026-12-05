"""Noah カタログ形式とエクスポート。

内部のレジストリ(登録の作業用)と、Noah 本体が読むカタログ(配信用)を分ける。
Noah 側の形式は後で本体に合わせて調整できるよう、1か所(この関数)にまとめる。

Noah カタログの形:
{
  "catalog_version": "1",
  "generated_at": <unix秒>,
  "agents": [
    {
      "id":          <カタログ内の一意ID>,
      "name":        <表示名>,
      "description": <説明>,
      "shelf":       <棚。development / research / support / health ...>,
      "license":     <ライセンス>,
      "source":      {"kind": .., "ref": .., "url": ..},
      "screening":   "card_only" | "deep",   # どこまで検査したか
      "tags":        [..],
      "lineage":     {"parents": [<親ID>..]}, # たまごっち的な系統
      "created_at":  <unix秒>
    }, ...
  ],
  "lineage": {"edges": [[<親ID>, <子ID>], ...]}  # 系統樹の辺
}
"""

from __future__ import annotations

import time
from pathlib import Path

from .models import write_json

CATALOG_VERSION = "1"

# 棚(Noah の入口の分類)。最初に出す領域。
SHELVES = ["development", "research", "support", "health", "life", "earning"]


def entry_to_catalog_item(e: dict) -> dict:
    """レジストリの1件を Noah カタログの1項目に変換する。"""
    meta = e.get("metadata", {})
    return {
        "id": e["agent_id"],
        "name": e.get("title") or e["source_ref"],
        "description": e.get("description", ""),
        "shelf": e.get("domain", "development"),
        "license": e.get("license", "unknown"),
        "source": {
            "kind": e.get("source_kind"),
            "ref": e.get("source_ref"),
            "url": meta.get("url"),
        },
        "screening": meta.get("screening", "card_only"),
        "tags": meta.get("tags") or meta.get("topics") or [],
        "lineage": {"parents": e.get("parent_ids", [])},
        "created_at": e.get("registered_at"),
    }


def build_catalog(entries: list[dict]) -> dict:
    """レジストリの全件から Noah カタログ(dict)を組み立てる。"""
    items = [entry_to_catalog_item(e) for e in entries]
    edges = []
    for e in entries:
        for parent in e.get("parent_ids", []):
            edges.append([parent, e["agent_id"]])
    return {
        "catalog_version": CATALOG_VERSION,
        "generated_at": int(time.time()),
        "agents": items,
        "lineage": {"edges": edges},
    }


def export_catalog(entries: list[dict], out_path: str | Path) -> dict:
    """Noah カタログを組み立てて JSON に書き出す。書いた dict を返す。"""
    catalog = build_catalog(entries)
    write_json(out_path, catalog)
    return catalog
