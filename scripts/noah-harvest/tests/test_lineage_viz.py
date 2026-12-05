"""系統樹の可視化の検証(描画の中身を文字列で確認)。"""

from harvest.lineage_viz import render_fragment, render_standalone, _layout


def _entries():
    return [
        {"agent_id": "a", "title": "Alpha", "domain": "development", "parent_ids": []},
        {"agent_id": "b", "title": "Beta", "domain": "research", "parent_ids": []},
        {"agent_id": "c", "title": "Child", "domain": "development", "parent_ids": ["a", "b"]},
    ]


def test_layout_depths_and_edges():
    nodes, pos, edges, w, h = _layout(_entries())
    # a,b は第0世代(y が同じ)、c はその下
    assert pos["a"][1] == pos["b"][1]
    assert pos["c"][1] > pos["a"][1]
    assert ("a", "c") in edges and ("b", "c") in edges


def test_fragment_contains_nodes_and_title():
    html = render_fragment(_entries(), title="系統テスト")
    assert "<title>" in html
    assert "Alpha" in html and "Beta" in html and "Child" in html
    assert "系統テスト" in html
    # テーマ対応の必須要素
    assert "prefers-color-scheme:dark" in html
    assert "background:var(--bg)" in html


def test_standalone_is_full_document():
    html = render_standalone(_entries())
    assert html.lstrip().startswith("<!doctype html>")
    assert "<body>" in html and "</body>" in html
    assert "<svg" in html


def test_empty_registry_renders_placeholder():
    html = render_fragment([], title="空")
    assert "まだ登録がありません" in html
    assert "<svg" not in html
