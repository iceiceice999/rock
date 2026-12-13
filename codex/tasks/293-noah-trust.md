# 293 — 任せ方（種類ごとに、たずねる・知らせる・任せる）

作成: 2026-12-14（Claude）。実装する人（Opus）への作業票です。設計の正本は [2026-12-14 の音声メモの設計書](../../docs/noah/memo-20261214-design.md) の 6 章です。

## 目的（本人の言葉）

本人の指示（2026-12-14 03:56）:「これもとに可能性を全て実装するために思考と設計書だけ作って、でopusで実装して」。

音声メモ:「これに許可を」「銀行口座には絶対通知がいるとかいう人もおるやろうし、別にいらんわ…100% そっちでやってくれ、みたいな。…こっちパソコンでオンにするかオフにするか」。

## 読む物

1. この 1 枚。
2. 設計書の 2 章（K4）、6 章（全部）、13 章の問い 5。
3. `/api/noah/standing` の入口（形をそろえる手本）、`lib/noah-push.ts`、`app/noah/preferences/page.tsx`、今ある「接続ごとの任せる範囲」の決め方（`node scripts/map.mjs noah` で場所を見る）。

## 範囲

- 通信しない関数 `lib/noah-trust.ts` の `noahTrustDecide`（本人の段・床・接続ごとの任せる範囲・上限額のうち、いちばん厳しい物。返す値は `'deny' | 'ask' | 'tell' | 'trust'`）。種類 8 つ（`money_out`・`payout_account`・`identity`・`personal`・`signup`・`send`・`publish`・`work`）の既定と床は設計書 6.1 の表のとおり（全部、候補）。
- 表 2 つ（足すだけの migration 1 本。`drizzle/` と `drizzle-main/`）: `noah_trust_settings`・`noah_trust_requests`。許可 1 つは動き 1 つにだけ使う（`approved` → `used`）。待ちの期限は 24 時間（候補）。値そのものは入れない。
- 入口 `/api/noah/trust`（GET・POST `set`・POST `decide`）と、仕組みの側が呼ぶ関数 `request`・`consume`。形は `/api/noah/standing` と同じ。
- 知らせ（`ask`・`tell` の行を作った時に 1 回。文は「種類: 送り先」だけ。`tell` は 1 日 20 件まで、超えた分は「ほか n 件」を 1 回）。
- 画面: 操作の設定の中の節「任せ方」（部品 `components/noah-trust-settings.tsx`）。許可を待っている事の一覧と、8 行の段の切り替え。床より下の段は押せない。`money_out` に上限額の欄。新しい頁は足さない。
- サービスの定義 `docs/services/noah-trust.md`（`04 §3` の書式。6 章の中身を移す）。

## やらない事

- 登録 Agent と、どこでも自動入力の「重要な項目」につなぐ事（今ある合格条件「毎回、本人に確かめる」を変える話なので、13 章の問い 5 の本人の答えの後。次の作業票）。
- 切り替えを開ける事。本番の D1 に当てる事は、`AGENTS.md` §6 の 4 つの条件を満たした後だけ。
- 値そのもの（名前・口座番号・書類）を表や知らせに入れる事。試験を消す事。

## 完了条件（設計書 6.7 をそのまま移す）

- 床より低い段の保存 0 件。
- `ask` の動きが、許可の前に実行へ進んだ件数 0。やめた後・期限切れの後に進んだ件数 0。
- 同じ許可を 2 回使えた件数 0。
- `tell` の動きが、行を書かずに進んだ件数 0。
- 上限額を超えた支払いが、たずねずに進んだ件数 0。
- 接続ごとの「任せない」を、種類の「任せる」が上書きした件数 0。
- 他人の待ちを読めた・答えられた件数 0（無い物と同じ 404）。
- 表と知らせに、値そのものが入った件数 0。
- 切り替えが閉じている時、今ある登録・自動入力・続けて任せるの動きの差分 0。
- `npm run verify` で、main に比べて新しく落ちた試験が 0。`npm run schema:check`・`npm run database:check` が通る。

## 切り替えと migration

- 切り替え: `NOAH_TRUST=on`。閉じている時、`request` は種類 `work` に `trust`、ほかに `ask`（`via: 'screen-only'`）を返し、行を書かない。呼んだ側は、画面の「進める」を本人が押した事を許可として扱う。
- migration: 足すだけ 1 本（表 2 つ）。番号は PR を作る時に最新の main で空いているかを確かめる。`db/schema.ts`・journal・`data/database-status.json` も今の足し方で直す。

## 記録

- `CHANGELOG.md` の先頭、`docs/products/noah.md` の「新しい記録」、`codex/tasks/00-index.md` のこの行（✅ と PR #）。
- 年表の点「任せ方: 種類ごとに、たずねる・知らせる・任せる」（`2026-12-14-safety-7d872e`）の状態を `code` に直し、`npm run timeline:sync`。
- 作業票 294・296・297 は、この作業票の後に始める。
