"""Noah カタログ形式とエクスポートの検証。"""

from harvest.gate import run_gate
from harvest.registry import Registry
from harvest.catalog import build_catalog, export_catalog, CATALOG_VERSION
from harvest.models import read_json
from helpers import clean_candidate


def _registry_with_two(tmp_path):
    reg = Registry(tmp_path / "cat.json")
    a = clean_candidate("a")
    b = clean_candidate("b-diff")
    b.files[0].text += "\n<!-- b -->"
    ea = reg.register(a, run_gate(a), domain="development")
    eb = reg.register(b, run_gate(b), domain="research", parent_ids=[ea.agent_id])
    return reg, ea, eb


def test_catalog_shape(tmp_path):
    reg, ea, eb = _registry_with_two(tmp_path)
    cat = build_catalog(reg.entries)
    assert cat["catalog_version"] == CATALOG_VERSION
    assert len(cat["agents"]) == 2
    item = cat["agents"][0]
    for key in ("id", "name", "description", "shelf", "license",
                "source", "screening", "tags", "lineage", "created_at"):
        assert key in item


def test_catalog_lineage_edges(tmp_path):
    reg, ea, eb = _registry_with_two(tmp_path)
    cat = build_catalog(reg.entries)
    assert [ea.agent_id, eb.agent_id] in cat["lineage"]["edges"]
    # 子の項目にも親が入る
    child = next(a for a in cat["agents"] if a["id"] == eb.agent_id)
    assert ea.agent_id in child["lineage"]["parents"]


def test_export_writes_file(tmp_path):
    reg, _, _ = _registry_with_two(tmp_path)
    out = tmp_path / "noah_catalog.json"
    export_catalog(reg.entries, out)
    loaded = read_json(out)
    assert loaded["catalog_version"] == CATALOG_VERSION
    assert len(loaded["agents"]) == 2


def test_shelf_comes_from_domain(tmp_path):
    reg, ea, eb = _registry_with_two(tmp_path)
    cat = build_catalog(reg.entries)
    shelves = {a["id"]: a["shelf"] for a in cat["agents"]}
    assert shelves[ea.agent_id] == "development"
    assert shelves[eb.agent_id] == "research"
