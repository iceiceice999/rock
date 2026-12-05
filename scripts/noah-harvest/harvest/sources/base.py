"""仕入れ口の基底。

Source は「候補(AgentCandidate)を列挙する」だけの責務を持つ。読み取り専用。
テキストはここで安全に読み込む(バイナリ/巨大ファイルは中身を読まず size のみ)。
"""

from __future__ import annotations

import abc
from pathlib import Path
from typing import Iterator

from ..models import AgentCandidate, AgentFile


# 中身をテキストとして読むファイルの上限。これを超えるものは走査対象外(size のみ)。
MAX_TEXT_BYTES = 1 * 1024 * 1024  # 1MB

# 明らかにバイナリの拡張子は中身を読まない。
_BINARY_EXT = {
    ".safetensors", ".bin", ".pt", ".pth", ".onnx", ".gguf", ".ckpt",
    ".png", ".jpg", ".jpeg", ".gif", ".webp", ".ico", ".pdf",
    ".zip", ".tar", ".gz", ".bz2", ".xz", ".7z", ".whl",
    ".mp3", ".mp4", ".wav", ".mov", ".so", ".dylib", ".dll", ".exe",
}


def read_text_safely(path: Path) -> str | None:
    """テキストとして読める範囲で読む。バイナリ/巨大/復号不能なら None。"""
    if path.suffix.lower() in _BINARY_EXT:
        return None
    try:
        size = path.stat().st_size
    except OSError:
        return None
    if size > MAX_TEXT_BYTES:
        return None
    try:
        data = path.read_bytes()
    except OSError:
        return None
    if b"\x00" in data[:4096]:  # NUL を含めばバイナリ扱い
        return None
    try:
        return data.decode("utf-8")
    except UnicodeDecodeError:
        try:
            return data.decode("latin-1")
        except UnicodeDecodeError:
            return None


class Source(abc.ABC):
    """候補を列挙する仕入れ口の共通インターフェース。"""

    kind: str = "base"

    @abc.abstractmethod
    def discover(self) -> Iterator[AgentCandidate]:
        """候補を1つずつ返す。読み取り専用。"""
        raise NotImplementedError

    # 配下のファイル群を AgentFile にする補助(ローカルに展開済みの候補向け)
    @staticmethod
    def collect_files(root: Path, skip_names: set[str] | None = None) -> list[AgentFile]:
        skip = skip_names or {".git"}
        files: list[AgentFile] = []
        for p in sorted(root.rglob("*")):
            if any(part in skip for part in p.parts):
                continue
            if not p.is_file():
                continue
            try:
                size = p.stat().st_size
            except OSError:
                continue
            files.append(AgentFile(
                relpath=str(p.relative_to(root)),
                size=size,
                text=read_text_safely(p),
            ))
        return files
