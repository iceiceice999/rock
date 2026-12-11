# 08 lib/sky-*.ts 104 本を lib/sky/ 配下へ

> 2026-12-11: **この task は、やらないと決めた。**（本人が 04:44 に「全部任せるから最後までやって」と言ったので、Claude が決めた。本人が後から変えてよい。） 目的（Sky を直す時に全部を読まないで済むようにする）は、ファイルを動かさずに、リポジトリの地図（[PR #256](https://github.com/iceiceice999/rock/pull/256)）で達成した。`node scripts/map.mjs sky` が話題 8 つ（tool・agent・linux・mcp・commerce・web・network・launch）を出し、`node scripts/map.mjs sky <話題>` がその話題のファイルだけを行数と 1 行の説明つきで出す。`git mv` は、import と、パスを固定している検査・設計 JSON と、開いている PR・並行の枝を壊すので、Claude は移動しないと決めた（[07 決定表](../../docs/structure/07-decisions-from-minutes.md) の 2026-12-11。本人が後から変えてよい）。

目的: Codex が Sky を直すときに 104 本を全部読まないで済むようにする。

## やること
1. `ls lib/sky-*.ts` を機能で分類し、この md に表を書く。候補のサブフォルダ: `lib/sky/catalog/`（market, listing, pricing）、`lib/sky/runtime/`（agent-runtime, a2a 連携）、`lib/sky/billing/`、`lib/sky/model/`（model-routing, Luna/Sol/Astra）、`lib/sky/web/`（sky-web, domain router）、`lib/sky/handoff/`（zema→work handoff）。
2. 1 サブフォルダ = 1 PR で `git mv`、import 更新、tests/ の対応ファイルも同じ PR。
3. 各サブフォルダに `README.md` 10 行以内（何が入っているか、入口の関数）。
4. `npm run verify` と `npm run sky:check`。

## 合格条件
- `ls lib/sky-*.ts` が 0 本。
- import パスを変えただけで振る舞いは不変（tests が通る）。

## やらないこと
- 関数の分割・統合・リネーム（移動のみ）。
