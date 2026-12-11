# 247 — Eve のモデルの棚の次の段: 掲載料が効く幅と、影の計算の記録（請求は 1 円も変えない）

2026-12-11。設計と実装は Claude（Opus。本人が 2026-12-11 04:31 に「任せる」「全部 opus でやって」と言った）。設計書は [モデルの棚の設計書](../../docs/noah/model-shelf-design-20261211.md) の 1.8（切り替えの順）・2.2（選ぶ順）・2.6（棚の台帳）・8 章。前の段は [task 245](245-eve-step-price-shelf.md)（通信も保存もしない計算）。

## 0. この task で出来上がる物

| 物 | 完了の確かめ方 |
| --- | --- |
| 掲載料が効く幅（`EVE_STEP_PRICE_RULES.sponsorCostToleranceBps`・`sponsorCostCeiling`・`sponsoredStepMargin`） | `tests/eve-model-shelf.test.mjs`・`tests/eve-step-price.test.mjs` が通る |
| 移行 `drizzle/0073_eve_model_shelf.sql`（`drizzle-main/` にも同じ物）と `db/schema.ts` | `npm run schema:check`・`npm run database:check`・`tests/migration-union.test.mjs`・`tests/database-status.test.mjs` が通る。何も入っていない DB に 2 回流しても定義が変わらない（`tests/eve-step-shadow.test.mjs`） |
| 影の計算の記録 `lib/eve-step-shadow.ts` と、クラウドの実行の後に呼ぶ口 | `tests/eve-step-shadow.test.mjs`。閉の時に保存の関数が 1 回も呼ばれない。保存が投げても、仕事の記録が 1 バイトも変わらない |
| 審査者だけが読める口 `GET /api/noah/step-shadow`（`lib/eve-step-shadow-api.ts`） | 同じ試験。審査者でない人には 404。表が無い時は `preparing` |

**本番の D1 には何も当てない。** 移行の file を足すだけです。表が無い D1 では、コードは「準備中」として何も読まず・書かず、仕事を止めません。

## 1. 決まっている事（変えない）

| 事柄 | 決まり | 出典 |
| --- | --- | --- |
| 掲載料が効く幅 | 掲載の段を見る時（`sponsorOpen` が true で、実費の柵が立った時）だけ、実費の上限を「基準の実費 ×（1 ＋ 10%）」の切り捨てにする。見ない時は基準以下のまま | 2026-12-11 04:31 に本人が「任せる」と言い、Claude が 10% に決めた。数は候補 |
| 幅の変え方 | 定数だけ。引数からも設定からも変えられない。柵そのもの（例題・品質の幅・実費の上限）を切る道も作らない | 設計書 2.4・task 245 |
| 利用者の値段 | 変わらない。基準を超えた分は会社が持つ（`sponsoredStepMargin` で、会社に残る額が減る事を示す） | 本人から任された決め |
| 影の計算 | 請求を変えずに、裏で工程 1 件の値段を計算して残す | 本人、2026-12-11「うん」 |
| 今ある仕事の記録 | `work_jobs` の JSON は変えない。影の計算は別の表 `eve_step_shadow` に書く | この task の指示 |
| 影の記録の失敗 | 仕事を失敗させない。握りつぶさず、警告（`console.warn` に 1 行）として残す | この task の指示 |
| 合格を決める人 | Jev。Eve は検収に通ったかを書かない。取れない間は「通った」と数えない | AGENTS.md §7 |
| 変えない物 | 利用者への請求の額・計算枠の引き方・Wallet・Broker・アキラ決済・`lib/noah-cloud-contract.ts` の数え方・Eve の出し方の文 | この task の指示 |

## 2. 調べて分かった今の作り（2026-12-11、main `a37e1ce3`）

**1 件の実行の利用量を記録している所。** クラウドの実行が終わる道は 1 つで、`lib/noah-cloud-api.ts` の `receive`（main の L47-106）です。実行器から届いた `usage`（入力・出力のトークンと neuron）を `noahCloudUsageOf` で確かめ、仕事の記録の `noahRemote.cloud.usage` に入れます（main の L95-101）。`receive` を呼ぶのは、ブラウザーを閉じていても結果を保存する口 `createNoahCloudResultApi`（main の L107-120、`app/api/noah/cloud-agents/result/route.ts`）と、利用者の画面からの口 `createNoahCloudApi` の 3 か所（始める・期限後に読み直す・状態を読む）です。neuron の数え方は `lib/noah-cloud-contract.ts` の `noahCloudNeurons`（L73-78）、表示用の円は `noahCloudListYen`（L125、1 ドル 157 円。決済には使わない）です。仕事の請求は `NoahRemoteExecution.chargeMinor` で、型が `0` に固定されています（`lib/noah-remote-work.ts` L38）。今のクラウドには上乗せがありません。

**工程の名前に使える物。** 2 つありますが、クラウドの実行で使えるのは 1 つだけです。

- `eve-agent-rules/1` の `workload`（`lib/eve-agent-engineering.ts` L6-11・L33-49）は、端末のモデル（Ollama）で Agent を作る道の設計票で、クラウドの実行には付きません。
- Eve の相談が返す設計（`lib/eve-chat.ts` L5-6 の `EveChatPlan.workload`、L46 の指示で Eve が extract・classify・synthesize・plan から 1 つ選ぶ）は、自分の Agent として保存されます（`lib/noah-personal-agents.ts` L11-15 の `SavedPersonalPlan`）。その Agent をクラウドで動かすと、仕事の記録に `cloud.personalAgentId` と `runtimePurpose: 'personal-text'` が付きます（`lib/noah-cloud-api.ts` main の L261）。**これを使います。** `workload` が書かれていない設計は、`eveChatWorkload`（`lib/eve-chat.ts` L8-14）が本文から推し量れますが、推し量った値は使わず `no-step` にします。

公開の Agent（Hermes・Memory など）と Eve の相談そのものの実行には、工程の名前がありません（`no-step`）。

**検収の結果。** クラウドの仕事の工程は「Agentの結果を本人が確認」の 1 つで、`passed: false` のまま作られます（`lib/noah-remote-work.ts` L62）。Jev の検収の結果は、クラウドの実行にまだ結び付いていません。だから影の表の `accepted` は NULL のままで、基準の実費は出ません（`no-acceptance`）。

**表が無い時の扱いの手本。** `lib/eve-fund-store.ts` L35 の `missingTable`（`no such table` を見て、読む時は「準備中」、書く時は `'missing'`）。

**移行の置き方。** `drizzle/` と `drizzle-main/` に同じ SQL を置き、両方の `meta/_journal.json` に同じ行（idx と、前より大きい `when`）を足します（`drizzle/README.md`）。表は `db/schema.ts` にも書きます（`npm run schema:check` が名前を照らす）。`node scripts/database-status.mjs` で `data/database-status.json` と `docs/database-status.md` を作り直します。

## 3. 掲載料が効く幅（作業 A）

- `lib/eve-step-price.ts`: `sponsorCostToleranceBps: 1000` を `EVE_STEP_PRICE_RULES` に足す。`sponsorCostCeiling(B)` = `B × 11000 ÷ 10000` の切り捨て。`sponsoredStepMargin({ price, baselineMilliYen, chosenCostMilliYen })` = `{ margin: P − C, absorbed: max(0, C − B) }`。`C` が上限を超えたら `NoahAgentError`。
- `lib/eve-model-shelf.ts`: 3 段目の上限を、`sponsorOpen && 柵が立った` 時だけ `sponsorCostCeiling(基準)` にする。`plain`（掲載の段を見ない並び）の先頭は、広げても基準以下の一番安い物と同じ（基準そのものが残るため）。

## 4. 表（作業 B。移行 0073。2026-12-11 に 0072 から付け替えた。0072 は PR #283 が先に使った）

| 表 | 1 行 | 主な列 |
| --- | --- | --- |
| `eve_model_shelf` | モデル × 工程 | 設計書 2.6 のとおり（`docs/contracts/eve-model-shelf-v1.sql` の下書きと同じ定義） |
| `eve_step_prices` | 工程 × 段 × 月 | 同上 |
| `eve_step_shadow` | クラウドの実行 1 件 | `work_id`・`step_ref`・`bucket`・`run_state`・`model_ref`・`owner_kind`・`input_tokens`・`output_tokens`・`neurons`・`cost_milli_yen`（neuron を有料プランの値段で数えた物）・`charged_milli_yen`（今の請求。今は 0）・`markup_bps`・`baseline_milli_yen`・`step_price_milli_yen`（出せない時は NULL）・`reason`・`accepted`（Jev の結果の写し。今は NULL）・`created_at` |

本文と人の ID の列は無い。`step_price_milli_yen` が NULL なら `reason` がある（CHECK）。

## 5. 影の計算の記録（作業 B）

- `eveStepShadowRecorder({ open, db, now })`: `open`（`EVE_STEP_PRICE_SHADOW === 'true'`）が false なら `undefined` を返す。呼ぶ側（`receive`）は口が無ければ何もしない。
- 口は、その呼び出しで仕事が終わった時だけ 1 回呼ばれる（`active(work) && !active(saved)`）。同じ仕事の 2 行目は書かない（`ON CONFLICT(work_id) DO NOTHING`）。
- 理由の順: `model-named-by-user`（保存した設計に `model` がある）→ `no-step` → `no-usage` → `too-large`（32,000 トークン超）→ `no-acceptance`（同じ工程・同じ段・他社のモデルの直近 30 日の記録に、検収の結果が無い物が 1 件でもある）→ `too-few-samples`（どのモデルも、検収に通った件が 20 件に足りない）。
- 基準: モデルごとに `stepBaseline` を出し、一番安い物。値段は `stepShadowQuote`（前の月の値段が `eve_step_prices` にあれば ±20% の中に収める）。上乗せの率は `EVE_STEP_SHADOW_MARKUP_BPS = 0`（今のクラウドに上乗せが無いので「今の値をそのまま」で 0。決めるのは本人）。
- 表が無い時: 読むのも書くのも `'missing'` で止め、警告も出さない（準備中）。
- 配線: `lib/eve-step-shadow-server.ts` の `eveStepShadowHook` を、`lib/noah-cloud-server.ts`（利用者の口と予定実行）と `app/api/noah/cloud-agents/result/route.ts`（結果を保存する口）に渡す。

## 6. 審査者だけが読める口

`GET /api/noah/step-shadow?days=30`（1〜90）。審査者は `NOAH_REVIEWER_USER_IDS`・`NOAH_REVIEWER_OWNER_SCOPES`（`lib/eve-fund-server.ts` と同じ `noahReviewerAccess`）。工程・段ごとに、全部の実行の今の請求の合計と、値段を出せた実行だけの「今の請求の合計」と「工程 1 件の値段だった時の合計」を並べ、出せなかった実行は理由ごとの件数で返す（出せなかった分を 0 円として足さない）。工程の名前が無い実行は `noStep` に分ける。画面は作らない。

## 7. 試験（`tests/eve-step-shadow.test.mjs` と、作業 A の 2 つ）

- 工程の名前: 設計の `workload` だけ。本文に「分類」とあっても推し量らない。
- 実費: 30 neuron → 52 milliYen、1,000 neuron → 1,727。前の月は日本時間で数える。
- 理由の順。検収の結果が無い試行が 1 件でもあれば `no-acceptance`。モデルごとの基準の一番安い物。前の月の ±20%。
- 閉: 口が `undefined`。保存の関数（spy）が 1 回も呼ばれない。`eve_step_shadow` と `eve_step_prices` へのクエリが 0。
- 仕事の記録: 口が無い時と、開いて表がある時・保存が投げる時・口そのものが投げる時・表が無い時で、`work_jobs` の payload が 1 バイトも同じ。保存が投げた時は警告が 1 行。
- 開いて表がある: 実行 1 件に 1 行。同じ結果を 2 回受け取っても 1 行。1 件目は `too-few-samples`、2 件目は `no-acceptance`。本文が表に無い。`workload` の無い設計は `no-step`、`model` のある設計は `model-named-by-user`。
- 審査者の口: 審査者でない人・サインインしていない人は 404。表が無い時は `preparing`。30 日の窓。`days` の検査。POST は 405。
- 移行: 2 回流しても `sqlite_master` が同じ。値段があるのに基準が無い行・値段も理由も無い行・0.1 円の単位でない値段を CHECK が断る。

検証: `node --experimental-strip-types --test tests/eve-step-shadow.test.mjs tests/eve-step-price.test.mjs tests/eve-model-shelf.test.mjs tests/database-status.test.mjs tests/migration-union.test.mjs`

## 8. やらない事

- 本番の D1 に移行を当てない。`EVE_STEP_PRICE_SHADOW` を開かない（開くのは本人）。
- 請求・計算枠・Wallet・Broker・アキラ決済・`lib/noah-cloud-contract.ts` の数え方を変えない。仕事の記録（JSON）を変えない。
- 検収の結果を自分で書かない。Jev の結果を `eve_step_shadow.accepted` に写す道は、Jev がクラウドの実行を検収するようになってから作る。
- 画面を作らない。Eve の出し方の文と「広告枠の優先を使わない」切り替えを作らない。
- `CHANGELOG.md`・`codex/tasks/00-index.md`・`README.md`・`docs/structure/07-decisions-from-minutes.md` を変えない（Claude が後でまとめて書く）。

## 9. 残る事

- Jev の検収の結果をクラウドの実行に結び付け、`eve_step_shadow.accepted` へ写す（これが無い間、値段は出ない）。
- 棚の台帳（`eve_model_shelf`）と月ごとの値段（`eve_step_prices`）を埋める仕事（月の 1 日に 1 回）。今は表だけ。
- 期限を過ぎて `unknown` にした実行（`lib/noah-cloud-api.ts` の、`receive` を通らない道）と、Noah の中で動く Sequential Thinking の直の実行は、影の記録に入らない。どちらも使った量の記録が無い。
