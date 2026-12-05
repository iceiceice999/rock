"""深い取り寄せの、ネット不要で確かめられる部分の検証。

クローンの中核(取り寄せたフォルダをテキストとして読み、巨大/バイナリは中身を読まない)。
"""

from pathlib import Path

from harvest.deep import _read_dir_as_files, GitHubDeepFetcher


def test_read_dir_reads_text_skips_binary_and_git(tmp_path):
    (tmp_path / "README.md").write_text("# hi\n", encoding="utf-8")
    (tmp_path / "a.py").write_text("print(1)\n", encoding="utf-8")
    (tmp_path / "pic.png").write_bytes(b"\x89PNG\x00\x00binary")
    gitdir = tmp_path / ".git"
    gitdir.mkdir()
    (gitdir / "config").write_text("secret", encoding="utf-8")

    files = _read_dir_as_files(tmp_path, max_files=100)
    names = {f.relpath for f in files}
    assert "README.md" in names and "a.py" in names
    assert "pic.png" in names  # 列挙はされる
    # .git の中身は読まない
    assert not any(".git" in f.relpath for f in files)
    # バイナリは中身(text)を読まない
    png = next(f for f in files if f.relpath == "pic.png")
    assert png.text is None
    # テキストは読める
    readme = next(f for f in files if f.relpath == "README.md")
    assert readme.text == "# hi\n"


def test_read_dir_respects_max_files(tmp_path):
    for i in range(10):
        (tmp_path / f"f{i}.txt").write_text(str(i), encoding="utf-8")
    files = _read_dir_as_files(tmp_path, max_files=4)
    assert len(files) == 4


def test_fetcher_without_clone_or_network_returns_empty(monkeypatch):
    # クローン不可 + ネット不可 なら空リスト(深い走査側で一次にフォールバック)
    from harvest.sources import _http
    monkeypatch.setattr(_http, "get_json", lambda *a, **k: None)
    monkeypatch.setattr(_http, "get_text", lambda *a, **k: None)

    class Cand:
        source_ref = "owner/repo"
        metadata = {}

    f = GitHubDeepFetcher(allow_clone=False)
    assert f.fetch(Cand()) == []
