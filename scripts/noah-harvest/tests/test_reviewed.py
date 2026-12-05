from __future__ import annotations

import base64
import hashlib
import json
from datetime import datetime, timezone

from harvest.reviewed import review_drops

NOW = datetime(2026, 12, 5, 9, tzinfo=timezone.utc)


def write(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False), encoding="utf-8")
    return path


def onion_url():
    key, version = b"\0" * 32, b"\x03"
    checksum = hashlib.sha3_256(b".onion checksum" + key + version).digest()[:2]
    hostname = base64.b32encode(key + checksum + version).decode().lower()
    return f"http://{hostname}.onion/directory"


def fixture(tmp_path):
    folder = tmp_path / "simple-agent"
    folder.mkdir()
    (folder / "README.md").write_text("# CSV assistant\nSmall CSV helper.", encoding="utf-8")
    (folder / "main.py").write_text("def tidy(value):\n    return value.strip()\n", encoding="utf-8")
    (folder / "LICENSE").write_text("MIT License\nCopyright Example Author", encoding="utf-8")
    row = {
        "folder": folder.name,
        "origin": {"kind": "onion", "url": onion_url()},
        "project": "https://github.com/example/csv-assistant",
        "evidence": "https://example.org/csv-assistant",
        "observedAt": "2026-12-05T08:00:00Z",
        "name": "CSV assistant", "maker": "Example Author",
        "license": "MIT", "summaryJa": "CSVの整形を助ける配布物。",
    }
    return folder, row


def manifest(tmp_path, *rows):
    return write(tmp_path / "input.json", {"schema": "noah-harvest-drops/1", "candidates": list(rows)})


def review_file(tmp_path, digest, decision="approve", confirmed=True):
    return write(tmp_path / "approval.json", {"schema": "noah-harvest-approvals/1", "approvals": [{
        "reviewDigest": digest, "decision": decision, "rightsConfirmed": confirmed,
        "reviewedAt": "2026-12-05T08:15:00Z", "reviewer": "Noah editorial review",
    }]})


def test_onion_provenance_is_private_and_requires_approval(tmp_path):
    _, row = fixture(tmp_path)
    path = manifest(tmp_path, row)
    report, scout = review_drops(path, tmp_path, now=NOW)
    assert scout["leads"] == []
    result = report["results"][0]
    assert result["verdict"] == "accept"
    assert result["origin"] == row["origin"]
    approved = review_file(tmp_path, result["reviewDigest"])
    report, scout = review_drops(path, tmp_path, approved, NOW)
    assert report["results"][0]["approved"]
    assert scout["schema"] == "noah-scout-leads/1"
    assert scout["leads"][0]["understanding"]["page"] == row["evidence"]
    assert "run" not in scout["leads"][0]["understanding"]
    assert ".onion" not in json.dumps(scout)


def test_approval_depends_on_exact_bytes_and_public_description(tmp_path):
    folder, row = fixture(tmp_path)
    path = manifest(tmp_path, row)
    report, _ = review_drops(path, tmp_path, now=NOW)
    approved = review_file(tmp_path, report["results"][0]["reviewDigest"])
    file = folder / "main.py"
    original = file.read_bytes()
    file.write_bytes(original + b"\n")
    assert review_drops(path, tmp_path, approved, NOW)[1]["leads"] == []
    file.write_bytes(original)
    row["summaryJa"] = "CSVデータを整える。"
    assert review_drops(manifest(tmp_path, row), tmp_path, approved, NOW)[1]["leads"] == []


def test_withdrawal_and_block_are_never_exported(tmp_path):
    folder, row = fixture(tmp_path)
    path = manifest(tmp_path, row)
    report, _ = review_drops(path, tmp_path, now=NOW)
    assert review_drops(path, tmp_path, review_file(tmp_path, report["results"][0]["reviewDigest"],
                        "withdraw", False), NOW)[1]["leads"] == []
    (folder / "README.md").write_text("WormGPT", encoding="utf-8")
    report, _ = review_drops(path, tmp_path, now=NOW)
    assert report["results"][0]["verdict"] == "reject"
    approved = review_file(tmp_path, report["results"][0]["reviewDigest"])
    assert review_drops(path, tmp_path, approved, NOW)[1]["leads"] == []


def test_refuses_opaque_source_and_path_escape(tmp_path):
    folder, row = fixture(tmp_path)
    path = manifest(tmp_path, row)
    (folder / "opaque").write_bytes(b"\x00\x01")
    report, scout = review_drops(path, tmp_path, now=NOW)
    assert report["results"][0]["verdict"] == "review"
    assert report["results"][0]["unreadFile"]
    assert not scout["leads"]
    (folder / "symlink").symlink_to(tmp_path / "input.json")
    report, _ = review_drops(path, tmp_path, now=NOW)
    assert report["results"][0]["error"] == "non-regular file in candidate"
    report, _ = review_drops(manifest(tmp_path, row | {"folder": "../outside"}), tmp_path, now=NOW)
    assert report["results"][0]["error"] == "invalid candidate folder"


def test_other_origins_and_duplicate_project(tmp_path):
    _, row = fixture(tmp_path)
    public = row | {"origin": {"kind": "public", "url": "https://example.org/catalog"}}
    community = row | {"origin": {"kind": "community", "url": "https://example.org/posts/1"}}
    report, _ = review_drops(manifest(tmp_path, public, community), tmp_path, now=NOW)
    assert report["results"][0]["verdict"] == "accept"
    assert report["results"][1]["error"] == "duplicate project URL"


def test_onion_cannot_be_the_public_target(tmp_path):
    _, row = fixture(tmp_path)
    report, scout = review_drops(manifest(tmp_path, row | {"project": onion_url()}), tmp_path, now=NOW)
    assert report["results"][0]["verdict"] == "review"
    assert scout["leads"] == []
