# 276 — Agent の詳細を、予測市場の詳細ページと同じ仕様にする

作成: 2026-12-13（Claude Fable 5.2）。実装する人（Opus）への作業票です。

本人の指示（2026-12-13 02:27）:「フロントのエージェントディティールをpolymarketの仕様と全く同じにしたい、そのためのページ分析をまずよろしく、でOpusに実装 push merge させて」。

読む順: この 1 枚 → [設計書](../../docs/noah/spec-276-detail-as-prediction-market.md)（全部読む。ページ分析・対応表・作る物・確かめ方が入っている）→ 設計書が指すファイル。探す時は `node scripts/map.mjs noah detail` と `node scripts/map.mjs noah market`。

## 1. する事（この順）

1. 最新の `origin/main` から枝 `claude/noah-detail-as-prediction-market-20261213` を切る（設計書とこの作業票が入った枝が既にあれば、その枝で続ける）。
2. 設計書の 5.1（入口に読むだけの項目を足す）と、その試験。
3. 設計書の 5.2〜5.4（式・チャート・カード・左の列の部品）と、その試験。
4. 設計書の 5.5（`components/noah-ready-detail.tsx` の並びを変える。掲載中の Agent だけ）と 5.6（動き）。
5. 設計書の 7（試験と、390 px・1280 px の画面の確かめ）。
6. 設計書の 8（記録）。
7. PR を開く。自動検査が全部通ったら、merge で main に入れる（`AGENTS.md` §8。force push はしない。squash でなく merge）。
8. main に入った後、`AGENTS.md` §8 の公開の手順（Sites への保存・公開と本番の確かめ）ができる所なら行う。できない所なら、PR 本文と `CHANGELOG.md` に「公開はまだ」と書く。

## 2. 守る事

- commit の author は `noellesugar99 <noellesugar99@users.noreply.github.com>`。committer はそのまま。
- 試験を消さない。並びが変わって落ちた試験は、期待を直し、直した行と理由を PR 本文に書く。
- 設計書の 6 章の物を作らない。設定（`NOAH_*`）を開けない。D1 の migration を足さない。
- 手本の会社の名前・ロゴ・透かし・書体・スクリーンショットを、コードにもリポジトリにも入れない。
- 設計書の中で「読んで確かめてから」と書いた所（名前の列、殻の上の帯の高さ、締め切りの文、辞書の決まり）は、必ずファイルを開いて確かめる。推測で書かない。
- 迷った所は、止まらずに、設計書の考え方に近い方で進め、PR 本文の「自分で決めた事」に書く。

## 3. 終わったと言える条件

- `npm run verify` が通る。新しく落ちた試験が 0。消した試験が 0。
- 設計書の 7.2 の表を、390 px と 1280 px で測った結果が、PR 本文にある。
- 掲載していない Agent の詳細の HTML が、作業の前と同じ（試験で確かめる）。
- PR が main に merge されている。`CHANGELOG.md` の先頭に 1 行。`codex/tasks/00-index.md` の 276 の行に ✅ と PR 番号。
