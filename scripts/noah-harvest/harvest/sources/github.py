"""GitHub 源(読み取り専用)。

公開/アクセス可能なリポジトリを検索APIで列挙し、候補にする。
GITHUB_TOKEN(環境変数 or 引数)があれば、本人が権限を持つ限定公開リポジトリも対象になる。
クローンはせず、リポジトリのメタ情報と README だけを一次スクリーニングとして読む。
登録前に本体を取り寄せて深い走査をかける前提。

ネットが無い/レート制限/失敗の時は何も返さない(例外で全体を止めない)。
"""

from __future__ import annotations

import os
from typing import Iterator

from ..models import AgentCandidate, AgentFile
from .base import Source
from . import _http

_SEARCH = "https://api.github.com/search/repositories"
_README = "https://api.github.com/repos/{full}/readme"


class GitHubSource(Source):
    kind = "github"

    def __init__(self, query: str = "ai agent", limit: int = 20,
                 token: str | None = None):
        self.query = query
        self.limit = limit
        self.token = token or os.environ.get("GITHUB_TOKEN")

    def _headers(self, raw: bool = False) -> dict:
        h = {"Accept": "application/vnd.github.raw" if raw
             else "application/vnd.github+json"}
        if self.token:
            h["Authorization"] = f"Bearer {self.token}"
        return h

    def discover(self) -> Iterator[AgentCandidate]:
        url = f"{_SEARCH}?q={self.query}&per_page={self.limit}&sort=updated"
        data = _http.get_json(url, headers=self._headers())
        if not isinstance(data, dict):
            return
        for repo in data.get("items", []):
            if not isinstance(repo, dict):
                continue
            full = repo.get("full_name") or ""
            if not full:
                continue
            lic = (repo.get("license") or {})
            license_ = lic.get("spdx_id") or lic.get("name") or ""
            desc = repo.get("description") or ""

            readme = _http.get_text(_README.format(full=full),
                                    headers=self._headers(raw=True)) or ""
            if not readme:
                # README を取れない時も、説明文から一次スクリーニング用のカードを作る
                topics = repo.get("topics") or []
                readme = (f"# {full}\n\n{desc}\n\n"
                          f"topics: {', '.join(topics)}\n")
            files = [AgentFile(relpath="README.md",
                               size=len(readme.encode("utf-8")), text=readme)]
            yield AgentCandidate(
                source_kind=self.kind,
                source_ref=full,
                files=files,
                metadata={
                    "url": repo.get("html_url"),
                    "license": license_,
                    "description": desc,
                    "stars": repo.get("stargazers_count"),
                    "private": repo.get("private"),
                    "topics": repo.get("topics") or [],
                    "screening": "readme_only",
                },
            )
