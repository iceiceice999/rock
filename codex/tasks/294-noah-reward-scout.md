# 294 — 報酬さがし（見つける → 登録 → 働く → 続ける）

作成: 2026-12-14（Claude）。実装する人（Opus）への作業票です。設計の正本は [2026-12-14 の音声メモの設計書](../../docs/noah/memo-20261214-design.md) の 7 章です。先に作業票 293（任せ方）が要ります。

## 目的（本人の言葉）

本人の指示（2026-12-14 03:56）:「これもとに可能性を全て実装するために思考と設計書だけ作って、でopusで実装して」。

音声メモ:「勝手に見つけて、もうずっと登録とかも全部進めてずっとやってくれるっていうエージェント作るけどね」「公式で用意してもいいんじゃない？」「いろいろ見つけた方がおもろいと思う」「遺伝子でさ、いろんなの組み合わせ」「こういう見方あるけど好きに組み合わせてちょっとでも確率上がる」「エージェントを作成するエージェント」。

## 読む物

1. この 1 枚。
2. 設計書の 6 章（任せ方の種類）、7 章（全部）、13 章の問い 9。
3. `lib/noah-business.ts`（稼ぎ方の設計図）、`components/noah-business-entry.tsx`、`/api/noah/automation/tick`、`/api/noah/standing`（先に `node scripts/map.mjs outline <file>` で行の範囲を見る）。

## 範囲

- 通信しない関数 `lib/noah-reward-scout.ts`: 公式の見方 8 つ（`fast_first_yen`・`no_human`・`already_connected`・`registered`・`average_take`・`low_cost`・`steady`・`safe_terms`）。点は 0〜1、測れない時は `null`。総合の点 ＝ Σ（重み × 点）÷ Σ（測れた見方の重み）。乱数・学習なし。
- 公式の種 3 つ（「早く 1 円」「手放しで」「こつこつ」）。本人の組は 5 つまで。2 つの組を合わせて子を作る（重みは平均を四捨五入、半端は 1 つ目の親に寄せる、親 2 つの番号を残す）。組ごとの実績（試した数・入金のあった数。本当の数だけ）。
- `plan(blueprint, owner)`（工程ごとに任せ方の種類と実行する物を付ける）、`advance(owner, planId)`、`tick(scope)`（1 回に 20 人まで。1 位が替わった時と、進められる工程ができた時に知らせを 1 回）。工程の状態は `todo`・`waiting-approval`・`waiting-capability`・`running`・`done`・`failed`・`skipped`。
- 実行の入口へ自動で渡すのは、種類 `work` の工程で、本人がつないでいる Agent でできる物だけ。ほかの種類は、許可の後に今ある画面（登録 Agent の画面・依頼の欄）へ本人を送る。
- 表 3 つ（足すだけ）: `noah_reward_lens_sets`・`noah_reward_plans`・`noah_reward_steps`。
- 入口 `/api/noah/reward-scout`（GET、POST `lens.save`・`lens.combine`・`plan.start`・`plan.advance`・`plan.stop`）。形は `/api/noah/standing` にそろえる。
- 画面: 今ある稼ぎ方の入口の中（見方のつまみ 0〜5・順位と点の内訳・「これで始める」・工程の一覧と状態・「Eve で作る」）。置いた場所と理由を PR 本文に書く。
- サービスの定義 `docs/services/noah-reward-scout.md`。

## やらない事

- 外のサービスへの申込・登録・送信を、この仕組みが自分で送る事（`AGENTS.md` §6。13 章の問い 9 の本人の答えまで）。
- 結果から重みを自動で変える事。見込みの額を「稼げる」と断言する事。数を作る事。
- 実行する物が無い工程を成功にする事。切り替えを開ける事。試験を消す事。

## 完了条件（設計書 7.5 をそのまま移す）

- 同じ入力で、順位が変わった件数 0。
- 実行する物が無い工程を `done` にした件数 0。
- 任せ方が `ask`・`deny` の工程が、許可なしに `running` になった件数 0。
- 外のサービスへ、この仕組みが自分で申込・送信した件数 0。
- 実績の数と、帳面の数の食い違い 0。見込みの額を「稼げる」と断言する文 0（出すのは平均と、0 円・赤字を含む事の注記）。
- 他人の計画・組を読めた件数 0。
- 切り替えが閉じている時、今ある画面の差分 0。
- どの設計図でも `null` になる見方は画面に出さず、PR 本文に「測れない見方」として書く。
- `npm run verify` で、main に比べて新しく落ちた試験が 0。`npm run schema:check`・`npm run database:check` が通る。

## 切り替えと migration

- 切り替え: `NOAH_REWARD_SCOUT=on`（既定は閉）。開けるのは本人。
- migration: 足すだけ 1 本（表 3 つ）。番号は PR を作る時に最新の main で確かめる。

## 記録

- `CHANGELOG.md` の先頭、`docs/products/noah.md` の「新しい記録」、`codex/tasks/00-index.md` のこの行（✅ と PR #）。
- 年表の点「報酬さがし: 見つける → 登録 → 働く → 続ける」（`2026-12-14-earn-c314c5`）の状態を `code` に直し、`npm run timeline:sync`。
