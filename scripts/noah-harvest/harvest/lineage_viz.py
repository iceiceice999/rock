"""系統樹の可視化。

登録済みエージェントの親→子(parent_ids)から、たまごっち的な系統樹を
自己完結のHTML(インラインSVG)で描く。

- 親を持たないものを最上段(第0世代)に置く。
- 子はいちばん深い親の1つ下の段に置く。
- 段ごとに横並びにし、親から子へ線を引く。
- 棚(shelf/domain)ごとに色を付ける(作ったものの傾向で「色」が決まる、の素案)。

render_fragment(): Artifact 用の本文(title+meta+style+SVG)。doctype等は付けない。
render_standalone(): ローカルでブラウザで開ける完全なHTML文書。
"""

from __future__ import annotations

import html
from pathlib import Path

# 棚ごとの色(両テーマで見える固定の色。塗りは薄く、縁は濃く使う)
SHELF_COLORS = {
    "development": "#d9892b",
    "research":    "#8b5cf6",
    "support":     "#14b8a6",
    "health":      "#e0557f",
    "life":        "#22a06b",
    "earning":     "#d4a017",
}
_DEFAULT_COLOR = "#6b7280"

# レイアウト定数(px)
_BOX_W = 168
_BOX_H = 56
_H_GAP = 28
_V_GAP = 74
_PAD = 32


def _depths(nodes: dict, parents: dict) -> dict:
    """各ノードの段(世代)を、根からの最長経路で決める。循環は切る。"""
    depth: dict[str, int] = {}
    visiting: set[str] = set()

    def d(n: str) -> int:
        if n in depth:
            return depth[n]
        ps = [p for p in parents.get(n, []) if p in nodes and p not in visiting]
        if not ps:
            depth[n] = 0
            return 0
        visiting.add(n)
        depth[n] = 1 + max(d(p) for p in ps)
        visiting.discard(n)
        return depth[n]

    for n in nodes:
        d(n)
    return depth


def _layout(entries: list[dict]):
    """ノードの座標と辺を計算する。"""
    nodes = {e["agent_id"]: e for e in entries}
    parents = {e["agent_id"]: list(e.get("parent_ids", [])) for e in entries}
    depth = _depths(nodes, parents)

    # 段ごとにノードを集める(入力順を保つ)
    rows: dict[int, list[str]] = {}
    for e in entries:
        rows.setdefault(depth[e["agent_id"]], []).append(e["agent_id"])

    max_count = max((len(v) for v in rows.values()), default=1)
    inner_w = max_count * _BOX_W + (max_count - 1) * _H_GAP
    width = inner_w + 2 * _PAD
    n_rows = (max(rows) + 1) if rows else 1
    height = n_rows * _BOX_H + (n_rows - 1) * _V_GAP + 2 * _PAD

    pos: dict[str, tuple[float, float]] = {}
    for depth_i, ids in rows.items():
        count = len(ids)
        row_w = count * _BOX_W + (count - 1) * _H_GAP
        start_x = _PAD + (inner_w - row_w) / 2
        y = _PAD + depth_i * (_BOX_H + _V_GAP)
        for i, nid in enumerate(ids):
            x = start_x + i * (_BOX_W + _H_GAP)
            pos[nid] = (x, y)

    edges = []
    for e in entries:
        child = e["agent_id"]
        for p in e.get("parent_ids", []):
            if p in pos:
                edges.append((p, child))
    return nodes, pos, edges, width, height


def _svg(entries: list[dict]) -> str:
    nodes, pos, edges, width, height = _layout(entries)
    parts = [f'<svg viewBox="0 0 {width:.0f} {height:.0f}" '
             f'width="{width:.0f}" height="{height:.0f}" '
             f'role="img" aria-label="エージェント系統樹">']

    # 辺(親の下中央 → 子の上中央。緩い曲線)
    for parent, child in edges:
        px, py = pos[parent]
        cx, cy = pos[child]
        x1, y1 = px + _BOX_W / 2, py + _BOX_H
        x2, y2 = cx + _BOX_W / 2, cy
        my = (y1 + y2) / 2
        parts.append(
            f'<path class="edge" d="M {x1:.0f} {y1:.0f} '
            f'C {x1:.0f} {my:.0f} {x2:.0f} {my:.0f} {x2:.0f} {y2:.0f}" fill="none"/>')

    # ノード
    for e in entries:
        nid = e["agent_id"]
        x, y = pos[nid]
        shelf = e.get("domain", "development")
        color = SHELF_COLORS.get(shelf, _DEFAULT_COLOR)
        name = html.escape((e.get("title") or nid)[:22])
        parts.append(f'<g transform="translate({x:.0f},{y:.0f})">')
        parts.append(f'<rect class="node-box" width="{_BOX_W}" height="{_BOX_H}" rx="10"/>')
        # 左の棚カラーの帯
        parts.append(f'<rect width="6" height="{_BOX_H}" rx="3" fill="{color}"/>')
        parts.append(f'<text class="node-name" x="16" y="24">{name}</text>')
        parts.append(f'<text class="node-shelf" x="16" y="42" fill="{color}">'
                     f'{html.escape(shelf)}</text>')
        parts.append('</g>')

    parts.append('</svg>')
    return "\n".join(parts)


def _legend(entries: list[dict]) -> str:
    shelves = []
    seen = set()
    for e in entries:
        s = e.get("domain", "development")
        if s not in seen:
            seen.add(s)
            shelves.append(s)
    chips = []
    for s in shelves:
        c = SHELF_COLORS.get(s, _DEFAULT_COLOR)
        chips.append(f'<span class="chip"><span class="dot" style="background:{c}"></span>'
                     f'{html.escape(s)}</span>')
    return '<div class="legend">' + "".join(chips) + '</div>'


_STYLE = """
<title>Agent Lineage</title>
<meta name="claude:viewport-fit-sides" content="cover">
<style>
  /* レイアウト: 上に見出し、下に横スクロールできる系統樹のキャンバス */
  :root{
    --bg:#f7f6f3; --fg:#1b1a17; --muted:#6b6a64;
    --card:#ffffff; --line:#c9c6bd; --accent:#d9892b;
  }
  @media (prefers-color-scheme:dark){ :root:not([data-theme="light"]){
    --bg:#16150f; --fg:#efece3; --muted:#9a968b;
    --card:#232017; --line:#403b2e; --accent:#e0a040; color-scheme:dark;
  }}
  :root[data-theme="dark"]{
    --bg:#16150f; --fg:#efece3; --muted:#9a968b;
    --card:#232017; --line:#403b2e; --accent:#e0a040; color-scheme:dark;
  }
  *{box-sizing:border-box}
  body{background:var(--bg); color:var(--fg);
    font-family:'Inter',-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;}
  .wrap{padding-block:28px;
    padding-left:max(16px,env(safe-area-inset-left,0px));
    padding-right:max(16px,env(safe-area-inset-right,0px));
    max-width:1100px; margin:0 auto;}
  h1{font-family:'Space Grotesk','Inter',sans-serif; font-size:1.4rem;
    margin:0 0 .25rem; text-wrap:balance;}
  .sub{color:var(--muted); font-size:.9rem; margin:0 0 1rem;}
  .legend{display:flex; flex-wrap:wrap; gap:.5rem 1rem; margin:0 0 1rem;
    font-size:.8rem; color:var(--muted);}
  .chip{display:inline-flex; align-items:center; gap:.4rem;}
  .dot{width:10px; height:10px; border-radius:50%; display:inline-block;}
  .canvas{overflow-x:auto; border:1px solid var(--line); border-radius:12px;
    background:var(--card); padding:8px;}
  svg{display:block; min-width:100%;}
  .edge{stroke:var(--line); stroke-width:1.5;}
  .node-box{fill:var(--bg); stroke:var(--line); stroke-width:1.2;}
  .node-name{fill:var(--fg); font-size:13px; font-weight:600;
    font-family:'Inter',sans-serif;}
  .node-shelf{font-size:11px; font-family:'Inter',sans-serif;
    text-transform:uppercase; letter-spacing:.04em;}
  .empty{color:var(--muted); padding:2rem; text-align:center;}
</style>
<link rel="stylesheet"
  href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600&family=Space+Grotesk:wght@500;700&display=swap">
"""


def _body_markup(entries: list[dict], title: str) -> str:
    n = len(entries)
    edges = sum(len(e.get("parent_ids", [])) for e in entries)
    body = _svg(entries) if entries else '<div class="empty">まだ登録がありません</div>'
    return (f'<div class="wrap">\n'
            f'  <h1>{html.escape(title)}</h1>\n'
            f'  <p class="sub">エージェント {n} 件 ・ 親子のつながり {edges} 本</p>\n'
            f'  {_legend(entries)}\n'
            f'  <div class="canvas">\n  {body}\n  </div>\n'
            f'</div>\n')


def render_fragment(entries: list[dict], title: str = "エージェント系統樹") -> str:
    """Artifact 用の本文。先頭に title/meta/style、続けて本文の markup。"""
    return _STYLE + "\n" + _body_markup(entries, title)


def render_standalone(entries: list[dict], title: str = "エージェント系統樹") -> str:
    """ローカルでブラウザで開ける完全なHTML文書。"""
    return ("<!doctype html>\n<html lang=\"ja\">\n<head>\n"
            "<meta charset=\"utf-8\">\n"
            "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1,"
            "viewport-fit=cover\">\n"
            "<style>html,body{margin:0}img{max-width:100%}</style>\n"
            f"{_STYLE}\n</head>\n<body>\n{_body_markup(entries, title)}\n</body>\n</html>\n")


def write_standalone(entries: list[dict], out_path: str | Path,
                     title: str = "エージェント系統樹") -> None:
    p = Path(out_path)
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(render_standalone(entries, title), encoding="utf-8")
