"""取り込み口の補助。

Discord・Telegram 等で手に入れたエージェントは、zip か フォルダで手元に来る。
これを local 源が読める形(親フォルダの下に、1エージェント=1サブフォルダ)に展開する。

安全のため:
  - zip slip(.. や絶対パスで外へ書き出す攻撃)を弾く。
  - 展開するだけで、中のコードは実行しない。
  - 展開先は呼び出し側が指定した新しいフォルダに限る。
"""

from __future__ import annotations

import zipfile
from pathlib import Path


def _safe_members(zf: zipfile.ZipFile, dest: Path):
    """dest の外に出るメンバーを除いて返す(zip slip 対策)。"""
    dest_res = dest.resolve()
    safe = []
    for info in zf.infolist():
        name = info.filename
        if name.endswith("/"):
            continue
        target = (dest / name).resolve()
        try:
            target.relative_to(dest_res)
        except ValueError:
            # dest の外を指す → 捨てる
            continue
        safe.append(info)
    return safe


def unpack_bundle(zip_path: str | Path, dest_dir: str | Path,
                  as_single: bool = False) -> Path:
    """zip を dest_dir に安全に展開する。

    as_single=True の場合、zip 全体を dest_dir/<zip名> の1エージェントとして展開する。
    そうでなければ zip の中身をそのまま dest_dir に展開する(zip のトップ階層が
    各エージェントのサブフォルダになっている前提)。
    返り値: local 源に渡すべきフォルダ(dest_dir)。
    """
    zip_path = Path(zip_path)
    dest = Path(dest_dir)
    if as_single:
        dest = dest / zip_path.stem
    dest.mkdir(parents=True, exist_ok=True)

    with zipfile.ZipFile(zip_path) as zf:
        for info in _safe_members(zf, dest):
            target = dest / info.filename
            target.parent.mkdir(parents=True, exist_ok=True)
            with zf.open(info) as src, open(target, "wb") as out:
                out.write(src.read())
    return Path(dest_dir)
