# 346 — PR #383（話した人を声で見分ける）を main に入れる

作成: 2026-12-24（Claude Opus）。実装する人: Codex。前提: 342（年表の後にやると、ぶつかりが 1 回で済む）。

## わかっている事

- ぶつかるのは年表と README の作り物だけ。コードはぶつからない。
- `verify` は緑。`source-tests`・`partitions (main-2)`・`partitions (support)` が赤。前の記録では、main でも同じ名前（`OWNER_TLS_UNAVAILABLE`・`test_wallet_replay`）で落ちる。

## 手順

1. 枝 `claude/eve-who-spoke-20261219` を checkout し、`git merge origin/main`。年表は 342 の 2・3 と同じやり方（この枝が足した点だけ入れ直す）。
2. `docs/services/eve-who-spoke.md` の「使ってよい所」に、次の 4 つが書いてあるか見る。無い物は足す: 本人の Mac の中だけで照合する。声の特徴を外へ送らない。登録は本人が同意した人だけで、いつでも消せる。声の見分けだけで、支払い・送信・承認をしない。
3. この file のある所（`rg -l "eve_household" systems/rock-star-os/targets/avocado-mini`）で、`python3 -B -m unittest tests.test_household` か、PR 本文にある命令を動かす。`pyserial` が要る。
4. push。赤が上の 3 つだけなら、同じ job を main の最新の結果と名前で比べる。**同じ名前だけ**なら、比べた表を PR 本文に書いて入れてよい。1 つでも違えば直す。

## 合格の条件

新しく落ちた試験 0。声の特徴の数値が、Git・ログ・通信に出る道 0。実機の 2 人の試験は「未確認」と書く。
