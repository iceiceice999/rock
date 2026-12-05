"""HuggingFace Hub 源(読み取り専用)。

公開APIでモデル/Space を列挙し、「索引はされているが埋もれている」もの
──とりわけ gated(申請して入る)もの──を候補にする。
重みファイルは落とさず、モデルカード(README)とメタ情報だけを読む。
これは軽量な一次スクリーニング。登録前に本体を取り寄せて深い走査をかける前提。

注意:
  - gated/private のカード本文は 401 になることがある。その場合はメタ情報だけで候補化する。
  - ネットが無い/失敗した時は何も返さない(例外で全体を止めない)。
"""

from __future__ import annotations

from typing import Iterator

from ..models import AgentCandidate, AgentFile
from .base import Source
from . import _http

_API = "https://huggingface.co/api/models"
_CARD = "https://huggingface.co/{id}/raw/main/README.md"


class HuggingFaceSource(Source):
    kind = "huggingface"

    def __init__(self, search: str = "agent", limit: int = 20,
                 gated_only: bool = False, token: str | None = None):
        self.search = search
        self.limit = limit
        self.gated_only = gated_only
        self.token = token

    def _auth(self) -> dict:
        return {"Authorization": f"Bearer {self.token}"} if self.token else {}

    def discover(self) -> Iterator[AgentCandidate]:
        url = (f"{_API}?search={self.search}&limit={self.limit}"
               f"&full=true&config=false")
        data = _http.get_json(url, headers=self._auth())
        if not isinstance(data, list):
            return
        for item in data:
            if not isinstance(item, dict):
                continue
            gated = bool(item.get("gated"))
            if self.gated_only and not gated:
                continue
            model_id = item.get("id") or item.get("modelId") or ""
            if not model_id:
                continue
            card = item.get("cardData") or {}
            license_ = card.get("license") or item.get("license") or ""
            tags = item.get("tags") or []
            desc = card.get("summary") or card.get("description") or ""

            # カード本文(公開なら取得)。取れない(gated等)時は説明文からカードを作る。
            card_text = _http.get_text(_CARD.format(id=model_id), headers=self._auth()) or ""
            if not card_text:
                card_text = (f"# {model_id}\n\n{desc}\n\n"
                             f"tags: {', '.join(str(t) for t in tags)}\n"
                             f"gated: {gated}\n")
            files = [AgentFile(relpath="README.md",
                               size=len(card_text.encode("utf-8")), text=card_text)]
            yield AgentCandidate(
                source_kind=self.kind,
                source_ref=model_id,
                files=files,
                metadata={
                    "url": f"https://huggingface.co/{model_id}",
                    "license": license_,
                    "tags": tags,
                    "description": desc,
                    "gated": gated,
                    "downloads": item.get("downloads"),
                    "likes": item.get("likes"),
                    "screening": "card_only",  # 本体未取得の一次スクリーニング
                },
            )
