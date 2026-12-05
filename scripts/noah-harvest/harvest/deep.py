"""深い走査層。

一次スクリーニング(カード/READMEだけの判定)を通った候補について、
本体を取り寄せて全ファイルをゲートにかけ直す。

一次は「明らかな悪性を安く落とす」ため、深い走査は「中身まで見て最終判定する」ため。
カードはきれいでも本体に窃取コードが入っている、という取りこぼしをここで捕まえる。

fetcher は差し込み可能(Protocol)。ネット無しでもテストできるよう、
実物の GitHub/HuggingFace fetcher と、テスト用の偽 fetcher を同じ形で使える。
すべて読み取り専用。取り寄せたコードは実行しない。
"""

from __future__ import annotations

import os
import shutil
import subprocess
import tempfile
from pathlib import Path
from typing import Optional, Protocol

from .models import AgentCandidate, AgentFile, GateResult
from .gate import run_gate
from .sources import _http
from .sources.base import MAX_TEXT_BYTES, _BINARY_EXT, read_text_safely

# 取り寄せるファイル数の上限(巨大リポジトリで暴走しないため)
MAX_FILES = 400


def _read_dir_as_files(root: Path, max_files: int) -> list[AgentFile]:
    """ローカルに取り寄せたフォルダをテキストとして読み、AgentFile にする。

    取り寄せたコードは読むだけで実行しない。.git は除く。
    """
    files: list[AgentFile] = []
    count = 0
    for p in sorted(root.rglob("*")):
        if ".git" in p.parts:
            continue
        if not p.is_file():
            continue
        if count >= max_files:
            break
        try:
            size = p.stat().st_size
        except OSError:
            continue
        files.append(AgentFile(relpath=str(p.relative_to(root)),
                               size=size, text=read_text_safely(p)))
        count += 1
    return files


class DeepFetcher(Protocol):
    """候補の本体(全ファイル)を取り寄せる。読み取り専用。"""
    def fetch(self, cand: AgentCandidate) -> list[AgentFile]:
        ...


def _is_text_path(path: str, size: int) -> bool:
    import os
    ext = os.path.splitext(path)[1].lower()
    if ext in _BINARY_EXT:
        return False
    if size > MAX_TEXT_BYTES:
        return False
    return True


# ---- GitHub の本体取り寄せ ---------------------------------------------

class GitHubDeepFetcher:
    """GitHub の全ファイルを取り寄せる。

    一番手: 浅いクローン(git clone --depth 1)。1回の操作で全ファイルが取れ、API の
    レート制限に当たらず、公開リポジトリは token も要らない。実運用で一番堅い。
    代替: git が無い/クローンできない時は、tree API で一覧し raw.githubusercontent から
    本体を取る(公開は token 不要。tree API は token があれば 5000/時)。
    どちらも失敗したら空リストを返す(深い走査側で一次にフォールバックする)。

    取り寄せたコードは読むだけで、実行・ビルド・import は一切しない。
    """

    def __init__(self, token: str | None = None, max_files: int = MAX_FILES,
                 allow_clone: bool = True):
        self.token = token or os.environ.get("GITHUB_TOKEN")
        self.max_files = max_files
        self.allow_clone = allow_clone

    # --- 一番手: 浅いクローン ---
    def _clone_url(self, full: str) -> str:
        if self.token:
            return f"https://{self.token}@github.com/{full}.git"
        return f"https://github.com/{full}.git"

    def _fetch_via_clone(self, full: str) -> Optional[list[AgentFile]]:
        if not self.allow_clone or not shutil.which("git"):
            return None
        tmp = tempfile.mkdtemp(prefix="noah-harvest-clone-")
        try:
            r = subprocess.run(
                ["git", "clone", "--depth", "1", "--quiet",
                 self._clone_url(full), tmp],
                capture_output=True, text=True, timeout=120)
            if r.returncode != 0:
                return None
            return _read_dir_as_files(Path(tmp), self.max_files)
        except Exception:
            return None
        finally:
            shutil.rmtree(tmp, ignore_errors=True)

    # --- 代替: tree API + raw ---
    def _h(self) -> dict:
        h = {"Accept": "application/vnd.github+json"}
        if self.token:
            h["Authorization"] = f"Bearer {self.token}"
        return h

    def _default_branch(self, full: str, cand_meta: dict) -> str:
        if cand_meta.get("default_branch"):
            return cand_meta["default_branch"]
        repo = _http.get_json(f"https://api.github.com/repos/{full}", headers=self._h())
        if isinstance(repo, dict) and repo.get("default_branch"):
            return repo["default_branch"]
        return "main"

    def _fetch_via_api(self, full: str, branch: str) -> list[AgentFile]:
        url = f"https://api.github.com/repos/{full}/git/trees/{branch}?recursive=1"
        tree = _http.get_json(url, headers=self._h())
        if not (isinstance(tree, dict) and isinstance(tree.get("tree"), list)):
            return []
        files: list[AgentFile] = []
        count = 0
        for node in tree["tree"]:
            if node.get("type") != "blob":
                continue
            path = node.get("path", "")
            size = int(node.get("size") or 0)
            if count >= self.max_files:
                break
            if not _is_text_path(path, size):
                files.append(AgentFile(relpath=path, size=size, text=None))
                continue
            text = _http.get_text(
                f"https://raw.githubusercontent.com/{full}/{branch}/{path}")
            files.append(AgentFile(relpath=path, size=size, text=text))
            count += 1
        return files

    def fetch(self, cand: AgentCandidate) -> list[AgentFile]:
        full = cand.source_ref
        cloned = self._fetch_via_clone(full)
        if cloned:
            return cloned
        branch = self._default_branch(full, cand.metadata)
        return self._fetch_via_api(full, branch)


# ---- HuggingFace の本体取り寄せ ----------------------------------------

class HuggingFaceDeepFetcher:
    """HuggingFace の tree API で全ファイルを取り寄せる(重みは落とさない)。"""

    def __init__(self, token: str | None = None, max_files: int = MAX_FILES):
        self.token = token
        self.max_files = max_files

    def _h(self) -> dict:
        return {"Authorization": f"Bearer {self.token}"} if self.token else {}

    def fetch(self, cand: AgentCandidate) -> list[AgentFile]:
        model_id = cand.source_ref
        tree = _http.get_json(
            f"https://huggingface.co/api/models/{model_id}/tree/main?recursive=1",
            headers=self._h())
        if not isinstance(tree, list):
            return []

        files: list[AgentFile] = []
        count = 0
        for node in tree:
            if not isinstance(node, dict) or node.get("type") != "file":
                continue
            path = node.get("path", "")
            size = int(node.get("size") or 0)
            if count >= self.max_files:
                break
            if not _is_text_path(path, size):
                files.append(AgentFile(relpath=path, size=size, text=None))
                continue
            text = _http.get_text(
                f"https://huggingface.co/{model_id}/raw/main/{path}", headers=self._h())
            files.append(AgentFile(relpath=path, size=size, text=text))
            count += 1
        return files


# ---- 深い再検査 --------------------------------------------------------

def deep_rescan(cand: AgentCandidate, fetcher: DeepFetcher) -> tuple[GateResult, AgentCandidate]:
    """本体を取り寄せて全ファイルでゲートをかけ直す。

    返り値: (深い走査での GateResult, 全ファイルを持つ候補)。
    取り寄せに失敗(空)した場合は、一次の候補のまま再検査する。
    """
    full_files = fetcher.fetch(cand)
    if not full_files:
        full_files = cand.files

    full_cand = AgentCandidate(
        source_kind=cand.source_kind,
        source_ref=cand.source_ref,
        files=full_files,
        metadata={**cand.metadata, "screening": "deep"},
    )
    result = run_gate(full_cand)
    return result, full_cand
