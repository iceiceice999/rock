# 340 — 自動検査 SPIDER / secrets の誤検知を直す（Chrome 拡張の公開鍵）

作成: 2026-12-24（Claude Opus）。実装する人: Codex。**いちばん先にやる。** これが入るまで、main を取り込んだ PR は全部この検査だけ赤になる。

## わかっている事

- 赤の原因は `toolkits/youtube-mp3/extension/manifest.json` の 7 行目の `key`。commit `5443b79bf` と `e842812e3` で見つかる。#388・#389・#390・#292 の赤で確かめた。
- 値は Chrome 拡張の**公開鍵**（294 バイトの SPKI・rsaEncryption）。拡張の番号 `bclflikkgppciapemfeeopngekflhbga` を固定するための物で、秘密ではない。文字列の SHA-256 は `39cb3da501d1bcccebbf948e98788fc7f6f6995743ab274d53c4a5d1d52bae09`。
- 検査の決まりは main の先頭ではなく、`.github/workflows/spider.yml` に**書いてある commit**（今は `16697750a0711403ce4e7b9945afba6251903b4a`）の物が使われる。だから commit を 2 つに分ける。前例は `16697750a`（決まり）→ `1c50772b6`（留める先）。

## 手順

1. 最新の main から枝 `codex/340-spider-extension-key` を切る。
2. 値を確かめる: `python3 -I -c "import json,hashlib;print(hashlib.sha256(json.load(open('toolkits/youtube-mp3/extension/manifest.json'))['key'].encode()).hexdigest())"`。上の SHA-256 と違えば、止まって報告する。
3. `.github/spider/gitleaks.toml` の最後の `browser-storage-name 8f3eef4f7a6d` の節を手本に、1 節を足す。`description` は `public-extension-key 39cb3da501d1`。`paths` は `'''\A(?:toolkits/youtube\-mp3/extension/manifest\.json)\z'''`。`regexes` は値の完全一致（`re.escape` した値を `\A` と `\z` で挟む）。値を手で打たず、Python で作る。
4. `.github/spider/public-value-provenance.json`: `distinctValues` を +1、`classifications` に `"public-extension-key": 1`、`values` の最後に 1 件（`candidateSha256`・`classification`・`evidence`・`source`〔`commit` は `5443b79bf` の 40 文字、`path`、`line` は 7〕・`exactPathCount` は 1）。`evidence` は英語で「Public half of the Chrome extension identity key; it pins the extension ID and grants no access.」。
5. `tests/test_spider_gitleaks_policy.py` の `expected_allowlist_counts` の `generic-api-key` を 201 → 202 にする。ほかの期待は変えない。
6. `python3 -B -m unittest discover -s tests -p test_spider_gitleaks_policy.py`。本物の gitleaks がある所では `GITLEAKS_BINARY` も渡す（入れ方は `spider.yml` の 50〜60 行）。
7. commit 1（決まり）。author は `noellesugar99 <noellesugar99@users.noreply.github.com>`。
8. `.github/workflows/spider.yml` の `Read pinned scanner and reviewed policy` の `ref:` を、commit 1 の 40 文字の SHA にする。ほかは変えない。commit 2。
9. **push してから** PR を開く。merge は merge commit で行う。squash や rebase をすると commit 1 が main から消え、検査が決まりを読めなくなる。

## 合格の条件

- PR の `SPIDER / secrets` が緑。
- 別の path に同じ値を置いた試し（試験の中だけ）が、今までどおり見つかる。
- 変えた file は 4 つだけ。

## やってはいけない事

検査を消す・弱める。`toolkits/` 全体や `manifest.json` 全体を許す。履歴を書き換える。manifest の鍵を消す（拡張の番号が変わり、Mac の補助プログラムとつながらなくなる）。

## 記録

`CHANGELOG.md` の先頭、索引の ✅ と PR 番号。
