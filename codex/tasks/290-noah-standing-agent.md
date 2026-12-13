# 290 — 続けて任せる Agent（出来事の箱・予定・記憶・聞いて待つ・知らせ）

作成: 2026-12-13（Claude Fable 5.2）。実装する人（Opus）への作業票です。

本人の指示（2026-12-13 20:03）:「もっと全力で考えた上でどう導入できるか設計書作ってそれをopusに実装させて／でgithubにpush merge」。元は、Anthropic の記事「Building always-on agents」です。作業票 92（継続して任せる）の続きです。

読む順: この 1 枚 → [仕様書 290](../../docs/noah/spec-290-standing-agent.md)（0 章と、自分の段の章）→ 仕様書が名前を書いた手本のファイル。なぜこの形かは、[設計の正本](../../docs/noah/standing-agent-20261213.md)にあります（作るだけなら、読まなくても作れます）。探す時は `node scripts/map.mjs noah work` と `node scripts/map.mjs noah cloud`。

## 1. 作る物（2 つの段。段ごとに commit する）

### 段 A — サーバー（仕様書 1〜7 章・9.1・9.2・9.3 の前半）

1. 通信しない関数（`lib/noah-standing-contract.ts`）と、その試験（9.1）。
2. migration と、一緒に直す物（2 章）。
3. D1 の読み書き（`lib/noah-standing-store.ts`）。
4. 本体（`lib/noah-standing-engine.ts`）と、その試験（9.2 の 1〜31）。
5. 今あるコードへの足し方（6.1〜6.3）と、今ある試験への足し（9.3）。
6. 組み立て（`lib/noah-standing-server.ts`）・入口（`lib/noah-standing-api.ts`・`app/api/noah/standing/route.ts`）・合図（6.5）と、その試験（9.3）。

### 段 B — 画面と記録（仕様書 8 章・9.3 の後半・11 章）

1. 部品 3 つと CSS、6 つの言葉の文。
2. 置く所 3 つ（`noah-cloud-agent.tsx`・`noah-work-page.tsx`・開いている間だけ進める部品は `app/noah/layout.tsx` と `os-home-entry.tsx` の殻のすぐ後ろ）。2026-12-13 段 D: 殻 `noah-shell.tsx` には置かない。殻は `scripts/web-security-evidence.mjs` の測定の入力だから。
3. 画面の試験と、390 px・1280 px の確かめ。
4. 記録（11 章）と、地図（6.5）。

## 2. 終わったと言える時

- 仕様書 9.2 の 31 個の試験が、全部通る。
- `tests/noah-cloud-api.test.mjs`・通知の試験・SNS の試験・予定の試験が、前と同じに通る（消していない。ゆるめていない）。
- `npx tsc --noEmit -p .` と `npm run lint:product` が通る。
- `npm run verify` で、自分の変更のせいで落ちる段が無い（前から落ちている段は、PR 本文に分けて書く）。
- 設定が閉じている時、Noah の HTML が、前と 1 字も変わらない。

## 3. する事（この順）

1. `pwd` で場所を確かめる。渡された枝で作業する。`git log -3` を読む。
2. 段の番号の順に作る。番号 1 つが終わるたびに、その範囲の試験を回して、commit する。
3. 段の最後に、2 章の確かめを全部回す。結果（命令と、通った数・落ちた数）を、返事に書く。
4. push と PR は、しない（頼んだ側が行う）。

## 4. 守る事

- commit の author は `noellesugar99 <noellesugar99@users.noreply.github.com>`。
- main へ直接 push しない。force push しない。
- 設定（`NOAH_*`・`EVE_*`）を開けない。本番の D1 に当てない。実行器（`services/noah-cloud-agents/`）を変えない・配備しない。新しい契約・申込をしない。
- 今ある予定・継続運用・SNS の拡張・X いいね係・今ある自分用 Agent の文を、変えない（仕様書 0 章）。
- 試験を消さない。試験に合わせた実装にしない。表の数や migration の一覧を数える試験は、足した分だけ期待を直し、直した行を返事に書く。
- 仕様書に無い機能を足さない。仕様書と今のコードが食い違って作れない時は、止めずに、いちばん近い形で作り、食い違いを返事に書く。
- `archive/` と `docs/evidence/` を触らない。全体の検索（`grep -R`・`find`）をしない。
- `progress.txt`・`tests.json`・`init.sh` を作らない（`CLAUDE.md` 3 章）。試しに作った一時ファイルは、最後に消す。
