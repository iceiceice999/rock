"""ライセンス・秘密情報・品質の検査。"""

from harvest.gate.checks import check_license, check_secrets, check_quality
from harvest.models import Severity
from helpers import make_candidate


def _sev(findings):
    return {f.severity for f in findings}


# --- license ---

def test_permissive_license_is_info():
    c = make_candidate(files={"README.md": "MIT License"}, metadata={"license": "MIT"})
    assert _sev(check_license(c)) == {Severity.INFO}


def test_missing_license_is_warn():
    c = make_candidate(files={"README.md": "no license mentioned here"})
    assert Severity.WARN in _sev(check_license(c))


def test_proprietary_license_is_warn():
    c = make_candidate(files={"LICENSE": "All Rights Reserved"})
    assert Severity.WARN in _sev(check_license(c))


# --- secrets ---

def test_private_key_is_block():
    c = make_candidate(files={"id_rsa": "-----BEGIN RSA " + "PRIVATE KEY-----\nabc\n"})
    assert Severity.BLOCK in _sev(check_secrets(c))


def test_openai_key_is_block():
    c = make_candidate(files={"c.py": "KEY='sk-" + "a" * 40 + "'\n"})
    assert Severity.BLOCK in _sev(check_secrets(c))


def test_placeholder_is_not_flagged():
    c = make_candidate(files={"c.py": "api_key = 'your_api_key_here'\n"})
    assert check_secrets(c) == []


def test_private_key_in_fixtures_is_warn_not_block():
    # テスト用の証明書は使い捨ての例なので WARN 止まり(reject にしない)
    c = make_candidate(files={
        "src/fixtures/certs/ca-key.pem": "-----BEGIN " + "PRIVATE KEY-----\nabc\n"})
    sev = _sev(check_secrets(c))
    assert Severity.WARN in sev
    assert Severity.BLOCK not in sev


def test_private_key_in_src_is_block():
    c = make_candidate(files={"src/config/key.pem": "-----BEGIN " + "PRIVATE KEY-----\nabc\n"})
    assert Severity.BLOCK in _sev(check_secrets(c))


# --- quality ---

def test_empty_candidate_is_block():
    c = make_candidate(files={})
    assert Severity.BLOCK in _sev(check_quality(c))


def test_no_readme_no_desc_is_warn():
    c = make_candidate(files={"agent.py": "def run(): pass\n"})
    assert Severity.WARN in _sev(check_quality(c))


def test_no_entrypoint_is_warn():
    c = make_candidate(files={"README.md": "docs only"}, metadata={"description": "d"})
    assert Severity.WARN in _sev(check_quality(c))


def test_good_quality_no_findings():
    c = make_candidate(
        files={"README.md": "# t\ndocs", "agent.py": "def run(): pass\n"},
        metadata={"description": "d"},
    )
    assert check_quality(c) == []
