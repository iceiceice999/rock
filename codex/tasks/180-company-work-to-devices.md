# 180 — 会社の仕事を、みんなの計算の参加端末へ流す

進め方は [Codex への指示書](../../docs/noah/compute-pool-codex-playbook-20261205.md) の 9 章。止まる条件は 6 章。どこでも進められます（実機は不要）。設計は [第 2 段の設計書](../../docs/noah/compute-pool-always-on-20261205.md) の 4〜5 章・12 章。

## 目的

会社が受けた仕事のうち、公開してよい入力の部分を、参加端末へ流す。利用者の仕事を先に配り、会社の仕事は空いた時に配る。払う計算枠は、会社の口から出す。

## 本人の言葉（2026-12-05）

16:46「結局仕事は会社が取ってきて完了して利益の分配は会社経由だから基本余ってる計算資源はない状態にしたい」。17:38「とりあえず計算枠だけでいいよ」。**だから、現金の作業料と、定期便の分配へのつなぎは、この作業票では作りません**（指示書の D5）。

## 今の状態（2026-12-05 に確かめた）

- 依頼は `submit(owner, requestId, workloadId, rawLots, revision, now)`（`lib/noah-compute-pool-store.ts`）。条件は 2 つ。依頼した人の「任せる範囲」の版（コードの `FENCE`）と、計算枠の残り（`ledger.fundsCond`）。期限は全部 `now + config.jobTtlMs`（30 分）。
- 依頼の表 `noah_compute_pool_jobs` には、期限の列 `deadline` があります。1 つの依頼のロットは 1〜100（制約）。`consent_version` と `profile_revision` は空にできません。
- 配る SQL（`claim`）は、`j.canary=0 AND j.deadline>? AND j.owner_scope<>?`（依頼した人自身の端末には配らない）で選び、`ORDER BY (返ってきた数) DESC, l.seq, l.created_at, l.job_id` で並べます。
- 見本ロットの依頼は、持ち主 `pool:canary`、`canary=1`、費用 0。合格すると `mint` で計算枠を発行します。上限は、直近 24 時間の `kind='mint'` の合計が `mintDailyCap`（20,000）以下。**この合計は、持ち主で分けていません。**
- 操作の表 `noah_compute_point_ops` には、持ち主の列 `owner_scope` があります。運営の口の名前は `POOL_SYSTEM`（`pool:tank`・`pool:escrow`・`pool:treasury`・`pool:canary`）。会社の口は、まだありません。
- 端末へ出してよいかの判定は `lib/sky-company-order.ts` の `decideExecutionPlacement`（`blocked`・`company_only`・`grid_allowed`）。データの範囲は `lib/sky-device-tiers.ts` の `DataScope`（`own`・`public`・`client-consented`・`client-secret`）。

## 先に読むファイル（この順）

1. [第 2 段の設計書](../../docs/noah/compute-pool-always-on-20261205.md) の 4 章・5 章・12 章・16 章。
2. `lib/noah-compute-pool-config.ts`（全部）。
3. `lib/noah-compute-pool-store.ts` の `submit`・`leaseCanary`・`claim`・`judge`・`settle`・`sweep`。
4. `lib/noah-compute-points.ts` の `grant`・`escrowLot`・`earnedLot`・`treasuryLot`・`fundsCond`・`audit`。
5. `drizzle/0067_noah_compute_pool.sql`（表の制約。**読むだけ。変えない**）。
6. `lib/sky-company-order.ts` の `decideExecutionPlacement` と、その引数の型。`lib/sky-device-tiers.ts` の `DataScope`。
7. `tests/noah-compute-pool-sim.test.mjs` と `tests/fixtures/noah/compute-pool.mjs`。

## 触ってよい所・触らない所

- 触ってよい: `lib/noah-compute-pool-config.ts`、`lib/noah-compute-pool-store.ts`、`lib/noah-compute-points.ts`（発行の上限を分ける所だけ）、`lib/noah-company-backlog.ts`（新しく作る）、`tests/noah-compute-pool-company.test.mjs`（新しく作る）、`tests/fixtures/noah/compute-pool.mjs`（足すだけ）、`docs/services/noah-compute-pool.md`、`docs/noah/compute-pool-design.md` の 8.1 の表（設定を足す）、記録の 3 つ。
- 触らない: 移行。利用者の依頼（`submit`）の条件。検収の決まり。`lib/sky-company-order.ts` の判定の中身（呼ぶだけ）。

## 手順

1. **設定を足す。** `readPoolConfig` で読む。形が正しくない時は、閉じた値にする。

   | 設定 | 中身 | 無い時 |
   | --- | --- | --- |
   | `NOAH_COMPUTE_POOL_COMPANY` | `on` で、会社の仕事の受付と配布を開く | 閉 |
   | `NOAH_COMPUTE_POOL_COMPANY_MINT_DAILY` | 会社の口へ 1 日に発行できる計算枠 | 0 |
   | `NOAH_COMPUTE_POOL_COMPANY_BACKLOG_MAX` | 待っている会社のロットの上限 | 0 |

2. **会社の口を足す。** `POOL_SYSTEM` に `company: 'pool:company'` を足す。
3. **発行の上限を分ける。** 見本ロットの発行の条件（直近 24 時間の `mint` の合計）を、持ち主が会社の口**でない**行だけを数える形に直す。会社の口への発行は、新しい関数 `mintCompany(amount, ref, now)` で行う。条件は、直近 24 時間の、持ち主が会社の口の `mint` の合計に、今回の分を足して、`NOAH_COMPUTE_POOL_COMPANY_MINT_DAILY` 以下。口の出どころは、今ある値（`pool`）を使う。**新しい出どころ・新しい操作の種類を足さない**（足すと移行が要る）。
   - 確かめ方: 同時に 12 回の発行を試し、合計が上限を超えないテスト。見本ロットの発行の上限が、会社の発行で減らないテスト。
4. **会社の依頼の関数を足す。** `submitCompany({ requestId, workloadId, lots, placement, dataScope, deadlineClass, now })`。
   - `placement` が `grid_allowed` で、`dataScope` が `public` の時だけ受ける。それ以外は、エラーにして、1 行も書かない。呼ぶ側は、`decideExecutionPlacement` の結果をそのまま渡す。
   - 持ち主は会社の口。`consent_version` は `'company-v1'`、`profile_revision` は 0。`FENCE` は使わない。
   - 計算枠は、会社の口から預かり口へ移す（利用者の依頼と同じ道）。会社の口の残りが足りない時は、受けない。
   - 期限は `deadlineClass` で決める。`now`（すぐ）は `now + jobTtlMs`。`morning`（朝まで）は、次の日本時間 7:00（候補）。`day`（一日）は `now + 24 時間`。
   - 同じ `requestId` は 1 回だけ（表の `UNIQUE(owner_scope, request_id)` が守る）。
   - 待っている会社のロットの数に、今回の分を足して `NOAH_COMPUTE_POOL_COMPANY_BACKLOG_MAX` を超える時は、受けない。
   - `NOAH_COMPUTE_POOL_COMPANY` が `on` でない時は、受けない。
5. **配る順を変える。** `claim` の `ORDER BY` の先頭に、「会社の依頼なら 1、それ以外は 0」の項を足す（利用者のロットが先）。同じ仲間の中では、期限が早い依頼を先にする。その後は、今の順のまま。`NOAH_COMPUTE_POOL_COMPANY` が `on` でない時は、会社の依頼を配らない（`WHERE` に足す）。
   - 見本ロットの配り方（`leaseCanary`）は、変えない。
   - 確かめ方: 利用者のロットと会社のロットが両方待っている時、端末が受け取る最初のロットが利用者の物であるテスト。
6. **仕事の泉を作る。** `lib/noah-company-backlog.ts`。泉は「名前・仕事の種類・ロットを作る関数・値打ちの説明（1 文）」の登録。ロットの入力のハッシュが同じ物は、二度作らない（`requestId` を、入力のハッシュから作る）。最初の 1 本は、棚の説明の署名づくり（今ある仕事の種類 `public-text-signature-v1`）。入力は、公開している棚の説明の文だけ。泉を動かす関数 `pumpCompanyBacklog(now)` は、待ちの上限まで `submitCompany` を呼ぶ。**この作業票では、定期に呼ぶ所を足さない**（関数とテストまで）。
7. **間に合わない会社のロットを、会社のクラウドへ回す。** 期限の半分（候補）を過ぎても合格していない会社のロットを、今ある判定の機械の道（`soloRefereeMs` の所）で計算できるかを、コードを読んで確かめる。できる時は、会社の依頼にだけ効くようにし、回した数を数える。**利用者の依頼には効かせない。** できない時（今の作りを大きく変える必要がある時）は、作らずに、理由を報告に書く。
8. **稼働率と待ちの厚みを数える関数を足す**（[設計書 4.3](../../docs/noah/compute-pool-always-on-20261205.md)）。読むだけ。出す所は [task 188](188-compute-pool-watch.md)。
9. **模擬のテストを足す。** `tests/noah-compute-pool-company.test.mjs`。`tests/noah-compute-pool-sim.test.mjs` の 30 人 40 台の形に、会社の待ち行列を足す。見る事は、下の受け入れ条件の全部。
10. [1 枚の仕様](../../docs/services/noah-compute-pool.md) の「第 2 段」の合格条件を、実装に合わせて直す。分配の寄与の行は「今は作らない（2026-12-05 17:38 の決定）」と書く。設計 8.1 の表に、設定の 3 行を足す。検査を全部動かす。記録を直す。

## 受け入れ条件

- 設定が無い時（`NOAH_COMPUTE_POOL_COMPANY` が未設定）、今ある 4 本のテストが、1 行も変えずに通る。
- 利用者のロットが合格するまでの時間の中央値が、会社の仕事がある時と無い時で、配布 1 回分より大きく変わらない。数を報告に書く。
- 会社の待ちがある間、条件を満たす端末の稼働率が、会社の待ちが無い時より高い。数を報告に書く。
- 会社の発行が、1 日の上限を超えない（同時に 12 回）。見本ロットの発行の上限は、会社の発行と別に数えられている。台帳の監査（`audit()`）のずれ 0。
- `placement` が `company_only`・`blocked` の仕事、`dataScope` が `public` でない仕事が、参加端末へ出た件数 0。
- 同じ入力の会社のロットを 2 回登録しても、作られるロットは 1 つ。
- 移行の本数が増えていない。

## 止まって報告する時

- 会社の口・発行の分け方・会社の依頼のどれかが、表の制約のために、移行なしでは作れないと分かった時（指示書の G5）。どの制約かを書く。
- 手順 5 の後、利用者のロットの配り方のテスト（今ある物）が落ち、順を変えずには直せない時。

## やらない事

- 現金の作業料、単価、定期便の分配へのつなぎ（`Contribution`）。
- 本番の設定の変更、本番の D1 への移行の適用。
- 値打ちの無い仕事を、端末を埋めるためだけに作る事（設計書 4.4）。泉には、値打ちの説明が要る。
- 利用者の仕事を、クラウドが代わりに主計算する事。
- 会社の仕事を 1 人が集めすぎない上限（[task 189](189-compute-pool-open-guard.md) の範囲）。
