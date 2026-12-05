# 191 — みんなの計算のブラウザーの確かめを、リポジトリの道具にする

進め方は [Codex への指示書](../../docs/noah/compute-pool-codex-playbook-20261205.md) の 9 章。設計は [続きの設計書](../../docs/noah/compute-pool-next-20261206.md) の 4.5。どこでも進められます（実機は不要）。

## 目的

規約のページ・よくある質問・埋め込みページ・参加の画面を、手元の本番ビルドで確かめる台本を、1 つのコマンドで動く道具にする。これからの検証は、Codex がこの道具でする。

## 今の状態（2026-12-06 に確かめた）

- 下書きが [assets/191-browser-check-draft.mjs](assets/191-browser-check-draft.mjs) にある。Fable の検証で、50 項目が全部通った。
- 下書きは、そのままでは動かない。先頭のコメントに、直す 3 つが書いてある（絶対パス、状態の応答の作り方、引数）。
- 画面の幅・はみ出し・44px の確かめは、別の道具（`scripts/noah-prod-check.mjs pages`）がもうある。

## 先に読むファイル（この順）

1. [assets/191-browser-check-draft.mjs](assets/191-browser-check-draft.mjs)（全部）。
2. `scripts/noah-prod-check.mjs` の 1〜60 行（引数の受け方、Playwright の読み込み方、結果の出し方）。
3. `tests/fixtures/noah/compute-pool.mjs` の `poolApp` と `board`（本物の形の状態の応答の作り方）。
4. `tests/noah-prod-check.test.mjs`（道具の試験の書き方）。

## 触ってよい所・触らない所

- 触ってよい: `scripts/noah-compute-sharing-check.mjs`（新しく作る）、`tests/noah-compute-sharing-check.test.mjs`（新しく作る）、`package.json`（`scripts` に 1 行足すだけ）、`codex/tasks/assets/191-browser-check-draft.mjs`（道具ができたら消す。**消す前に、本人に聞かなくてよい。** この作業票が、消してよいと決めている）、記録の 3 つ。
- 触らない: `scripts/noah-prod-check.mjs`（読むだけ）。画面のコード。

## 手順

1. 下書きを `scripts/noah-compute-sharing-check.mjs` に移す。絶対パスを、リポジトリの中の場所（`import.meta.url` から）に直す。Playwright は、`scripts/noah-prod-check.mjs` と同じ読み込み方にする。
2. 状態の応答（下書きの `board.json`）を、道具の中で作る。形は、`tests/fixtures/noah/compute-pool.mjs` の `poolApp(t).board('host')` が返す物と同じ鍵を持つ、開いていて端末の無い状態。鍵が足りないと画面が落ちるので、fixture の応答を 1 回 JSON にして、道具の中の定数にする。**その定数が、今の応答の形とずれていないかを見る試験を足す**（手順 4）。
3. 引数を `noah-prod-check.mjs` に合わせる: `node scripts/noah-compute-sharing-check.mjs [origin] [--out=<写真の置き場>]`。origin を省いた時は `http://127.0.0.1:8791`。結果は、1 項目 1 行（`PASS`・`FAIL` と名前）と、最後に数。落ちた項目があれば、終わりの値を 1 にする。本番（`https://avoado.si`）に向けた時は、API の応答の差し替えをする項目だけを動かす（本番に書かない）。
4. 試験 `tests/noah-compute-sharing-check.test.mjs` を足す。見る事: 道具の中の状態の定数の鍵が、fixture の `board('host')` の鍵と同じ。引数の読み方（origin の省略、`--out`）。Chromium は起動しない（試験を軽く保つ）。
5. `package.json` の `scripts` に `"noah:compute:check": "node scripts/noah-compute-sharing-check.mjs"` を足す。
6. 手元の本番ビルドで動かす（[続きの設計書](../../docs/noah/compute-pool-next-20261206.md) の 4.1 の Worker の起こし方）。50 項目が通る事を確かめる。[task 190](190-compute-sharing-device-token.md) を先に終えた時は、変わった決まり（本人の口の読み込みの回数、`device` を渡した時）に合わせて、項目を直す・足す。
7. 下書き（`codex/tasks/assets/191-browser-check-draft.mjs`）を消す。`codex/tasks/assets/` が空になったら、フォルダーも消す。
8. 指示書の 7 章の「よく使うコマンド」に、`npm run noah:compute:check -- http://127.0.0.1:8791` を 1 行足す。記録を直す。

## 受け入れ条件

- `npm run noah:compute:check -- http://127.0.0.1:8791` が、手元の本番ビルドで全部通る。出力の数を報告に書く。
- 手順 4 の試験が通る。`npm run -s lint:product` が通る（`scripts/*.mjs` は lint の対象）。
- 下書きが消えている。

## やらない事

- 項目を減らす事。通らない項目は、画面か道具のどちらが違うかを調べ、報告に書く。
- 本番に、登録や依頼を送る事。
