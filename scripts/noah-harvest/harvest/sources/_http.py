"""HTTP の小さな補助。requests があれば使い、無ければ標準の urllib を使う。

環境のプロキシ設定(HTTPS_PROXY)をそのまま尊重する。読み取り(GET)専用。
失敗は None を返し、呼び出し側で握りつぶせるようにする。
"""

from __future__ import annotations

import json as _json
from typing import Optional

_UA = "noah-harvest/0.1 (+read-only)"
_TIMEOUT = 15


def get_json(url: str, headers: dict | None = None) -> Optional[object]:
    txt = get_text(url, headers=headers)
    if txt is None:
        return None
    try:
        return _json.loads(txt)
    except ValueError:
        return None


def get_text(url: str, headers: dict | None = None) -> Optional[str]:
    h = {"User-Agent": _UA}
    if headers:
        h.update(headers)
    # まず requests を試す
    try:
        import requests  # type: ignore
        r = requests.get(url, headers=h, timeout=_TIMEOUT)
        if r.status_code == 200:
            return r.text
        return None
    except Exception:
        pass
    # 無ければ urllib
    try:
        import urllib.request
        req = urllib.request.Request(url, headers=h)
        with urllib.request.urlopen(req, timeout=_TIMEOUT) as resp:  # noqa: S310
            if resp.status == 200:
                return resp.read().decode("utf-8", "replace")
    except Exception:
        return None
    return None
