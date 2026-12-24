# 342 — PR #384（年表の 16 点）を main に入れる

作成: 2026-12-24（Claude Opus）。実装する人: Codex。前提: 341 の 1（#390）が main に入っている。

## ぶつかる所

`data/spec-timeline.json`・`README.md` の年表・`docs/assets/spec-timeline.svg`・`docs/timeline/*.md`。JSON のほかは**作り物**なので、手で直さない。

## 手順

1. 枝 `claude/timeline-voice-memos-20261220` を checkout し、`git merge origin/main`。
2. `README.md`・svg・`docs/timeline/*.md` は `git checkout --theirs`（main の側）にする。`merge` の中では `theirs` が main。
3. `data/spec-timeline.json` も main の側にし、#384 が足した点だけを入れ直す。取り出し方: `git show <枝の先>:data/spec-timeline.json` と merge-base の同じ file を、点の `id` で比べ、枝にだけある点を足す。同じ `id` が main にあれば足さない。
4. **2 点は足さない**（仮の答え。本人の返事がまだ無いため）: 12-19 の「無検閲モデル」と「処理を移す」への Claude の反応を書いた点と、07 の同じ行。公開の README に載るので、本人が載せると決めるまで外す。外した事を PR 本文に書く。
5. `docs/structure/07-decisions-from-minutes.md` は `merge=union` が両方を残す。同じ行が 2 つ無いかを見る。
6. `npm run timeline:sync`・`node scripts/spec-timeline.mjs check --strict`・`npm run timeline:check`・`npm run repository:check`。
7. push。緑で merge commit。

## 合格の条件

main にあった点が 1 つも減っていない（`id` の集合で比べる）。足した点は 14。もし数が違えば、理由を PR 本文に書く。
