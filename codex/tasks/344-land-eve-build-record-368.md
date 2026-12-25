# 344 — PR #368（Eve の精度の記録。作業票 295）を main に入れる

作成: 2026-12-24（Claude Opus）。実装する人: Codex。前提: 343 が main に入った（または「止まった」と報告した）後。

## わかっている事

- main より 317 commit 遅れ。ぶつかるのは 11 file: 343 の表まわりの 7 つと、`app/api/noah/personal-agents/route.ts`・`data/repo-areas.json`・`lib/noah-i18n.ts`・`lib/noah-personal-agents.ts`。
- 落ちている検査は `verify`。古い main の上の結果なので、取り込んだ後に見直す。
- migration は `0091_eve_build_events.sql`。#366 も 0091 を使う。両方とも付け直す。

## 手順

1. 枝 `claude/eve-build-record-20261214` を checkout し、`git merge origin/main`。
2. migration・journal・schema・database-status・2 つの試験は、343 の 2・3・4・6 と同じやり方。番号は main の次の空き。
3. `lib/noah-personal-agents.ts` と `route.ts`: main の版を土台にする。main には手（`hands`・`handsOpen`）が入っている。PR の足し物は `eveBuildTracked` で新しい設計のビルドと保存の行を包む 1 か所と、deps の `buildRecord?`。main の中で、その行が動いていれば、同じ意味の所に掛ける。2 か所に掛けない。
4. `data/repo-areas.json`: 両方の語と文書を残し、`npm run map:sync`。
5. `AGENTS.md` と `CLAUDE.md` に 1 行ずつ足している。`AGENTS.md` が 120 行を超えないか見る。超える時は、足す 1 行を §3 の近い行にまとめる。
6. 343 の 8 の表の検査と、`node --experimental-strip-types --test tests/eve-build-record.test.mjs tests/noah-hands*.test.mjs tests/noah-standing*.test.mjs`、typecheck、lint。
7. push。`verify` が落ちたら、同じ試験を main で動かし、main でも落ちるかを名前で分ける。

## 合格の条件

設計の文・Agent の名前・本人の ID が、`eve_build_events` に入る道 0。設定が閉じている時の D1 への書き込み 0。
