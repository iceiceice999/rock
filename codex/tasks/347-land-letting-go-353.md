# 347 — PR #353（手放す物を見分ける）を main に入れる。#329 はこの中に入っている

作成: 2026-12-24（Claude Opus）。実装する人: Codex。前提: 346。

## わかっている事

- #353 は #329 の全部と、Mac での確かめの記録 1 commit（`280317b02`）を持つ。**入れるのは #353 だけ。** #329 は「#353 に入った」とコメントし、閉じる候補として報告する。
- main より 484 commit 遅れ。ぶつかるのは、年表の作り物・`README.md`・`docs/products/noah.md`・`docs/structure/09-repo-layout.md`・`components/noah-project-detail.module.css`・`public/toolkits/sky-mcp-connector.zip`。

## 手順

1. 枝 `codex/noah-letting-go-mac-278` を checkout し、`git merge origin/main`。
2. 年表は 342 と同じ。README は main の側にし、足した説明があれば `docs/products/noah.md` の「新しい記録」へ移す（`AGENTS.md` §8）。
3. css は両方の規則を残す。同じ名前の規則が 2 つになったら、main の値に、PR の新しい名前の規則だけを足す。
4. zip は手で合わせられない。`toolkits/sky-mcp-connector` を main の側にし、`package.json` の中の、この zip を作る命令で作り直す（`rg -n "sky-mcp-connector" package.json scripts`）。PR がこの道具の中身も変えていれば、その変更を入れてから作る。
5. この機能の試験（`git diff --name-only origin/main... -- tests`）を全部、typecheck、lint、`npm run release:check`。
6. push。緑で merge commit。

## 合格の条件

- 判定した物を消す道 0（候補の folder へ移すだけ）。本人の file の中身を外へ送る道 0。
- 詳細の画面を 390px と 1280px で開き、崩れ 0。Mac の本物の受入で止まっている所は、記録のとおり「未実施」と書く。
