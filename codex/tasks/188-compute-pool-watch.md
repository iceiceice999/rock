# 188 — みんなの計算の、運営の見張りと止め方の手順書

進め方は [Codex への指示書](../../docs/noah/compute-pool-codex-playbook-20261205.md) の 9 章。止まる条件は 6 章。どこでも進められます（実機は不要）。**2026-12-06 に変えた事:** [task 180](180-company-work-to-devices.md) を待たずに始めます。会社の発行の数（`mint24h` の会社の分）は `null` にして、180 の後に足します。本番の台帳を読む 3 行（下の表の最後）を足しました。理由は [続きの設計書](../../docs/noah/compute-pool-next-20261206.md) の 2.7（[task 185](185-compute-pool-go-live.md) が、台帳を読めずに止まっているため）。

## 目的

運営の人（審査者）だけが読める口を 1 つ作り、毎日見る数と、台帳の監査の結果を出す。おかしい時の止め方を、1 枚の手順書にする。

## 今の状態（2026-12-05 に確かめた）

- 毎日見る数は、[設計 11.2](../../docs/noah/compute-pool-design.md) の表に決めてあります。読む口は、ありません（D1 を手で読むしかない）。
- 台帳の監査は `lib/noah-compute-points.ts` の `audit()`。本番で呼ぶ口は、ありません。
- 片付け（`store.sweep`）は、画面が状態を読んだ時（GET）と、端末が仕事を聞いた時の 1 割で動きます。設計 11.3 は「定期の片付け（毎時 17 分）」と書いていますが、定期に呼ぶ所は、`lib/` と `app/api/noah/` の中に見つかりませんでした。
- 審査者の判定は `lib/noah-reviewer.ts` の `noahReviewerAccess`（使い方の例は `lib/noah-intake-server.ts` と `lib/noah-intake-api.ts` の `state=1`）。

## 先に読むファイル（この順）

1. `docs/noah/compute-pool-design.md` の 4.3（いつでも成り立つ 3 つの式）・11 章（運用）。
2. `lib/noah-compute-points.ts` の `audit()`（775 行の辺り）。
3. `lib/noah-compute-pool-store.ts` の `status()` と `sweep()`。
4. `lib/noah-reviewer.ts`（全部）と、`lib/noah-intake-api.ts` の 40〜55 行（審査者だけに返す形）。
5. `app/api/noah/shared-compute/pool/route.ts`。
6. [第 2 段の設計書](../../docs/noah/compute-pool-always-on-20261205.md) の 4.3（稼働率と待ちの厚み）。

## 触ってよい所・触らない所

- 触ってよい: `lib/noah-compute-pool-ops.ts`（新しく作る）、`app/api/noah/shared-compute/pool/ops/route.ts`（新しく作る）、`lib/noah-compute-pool-store.ts`（読むだけの関数を足す時だけ）、`tests/noah-compute-pool-ops.test.mjs`（新しく作る）、`docs/noah/compute-pool-runbook.md`（新しく作る）、記録の 3 つ。
- 触らない: 台帳に書く関数、配り方、検収。移行。

## 手順

1. 読むだけの関数 `poolOpsReport(now)` を作る。返す物は次の表。数えられない物は `null` にする（0 と書かない）。

   | 鍵 | 中身 | 取り方 |
   | --- | --- | --- |
   | `audit` | `audit()` の結果そのまま | `ledger.audit()` |
   | `devicesActive` | 5 分以内に仕事を聞いた端末の数。種類ごと | `noah_compute_pool_hosts.last_claim_at` |
   | `peopleActive` | 同じ端末の、持ち主の数 | 同上 |
   | `waitingLots` | 待っているロットの数。利用者の分と、会社の分を分ける | `noah_compute_pool_lots` と `jobs.owner_scope` |
   | `oldestWaitingMs` | 一番古い待ちロットの、待った時間 | 同上 |
   | `jobs24h` | 直近 24 時間の依頼の数。`done`・`failed`・`cancelled`・`expired` ごと | `noah_compute_pool_jobs` |
   | `refereeShare24h` | 直近 24 時間の合格ロットのうち、判定の機械が決めた割合 | `noah_compute_pool_lots.verified_by` |
   | `invalid24h` | 直近 24 時間に不合格を出した端末の数と、不合格の合計 | `noah_compute_pool_runs` |
   | `quarantined` | 今、休みの端末の数 | `hosts.quarantined_until` |
   | `mint24h` | 直近 24 時間の発行。見本ロットの分と、会社の口の分を分ける。それぞれの上限も出す | `noah_compute_point_ops`（`kind='mint'`、`owner_scope`） |
   | `mode` | 受付の状態（`on`・`drain`・閉） | 設定 |
   | `migrations.applied` | 台帳の新しい 5 行（`hash`・`created_at`） | `SELECT hash, created_at FROM __drizzle_migrations ORDER BY created_at DESC LIMIT 5` |
   | `migrations.pending` | まだ当たっていない移行の名前 | `drizzle-main/meta/_journal.json` を読み込み、`when` が、台帳の一番新しい `created_at` より大きい物の `tag` |
   | `tables` | みんなの計算の表と索引の数 | `SELECT type, count(*) FROM sqlite_master WHERE name LIKE 'noah_compute_p%' GROUP BY type` |

   台帳の表が無い・読めない時は、`migrations` を `{ error: '<理由>' }` にする（数を作らない）。受付が閉じていても、この 3 つは返す。みんなの計算の表が無い時は、ほかの鍵を `null` にして、`tables` と `migrations` だけを返す。

2. 口 `GET /api/noah/shared-compute/pool/ops` を作る。**審査者だけ**に返す。審査者でない人・サインインしていない人には 404（「見つかりません。」）。応答は `Cache-Control: private, no-store`。
3. 片付けの定期の呼び出しがあるかを確かめる（Worker の `scheduled`、cron の設定）。あれば、その場所を手順書に書く。無ければ、報告の「本人に聞く事」に「定期の片付けを足すか」を書く。**この作業票では、定期の呼び出しを足さない**（公開の設定が変わるため）。
4. テスト `tests/noah-compute-pool-ops.test.mjs` を作る。模擬は `tests/fixtures/noah/compute-pool.mjs`。見る事:
   - 審査者でない本人で 404。審査者で 200。
   - 30 人 40 台の模擬の後、`audit` のずれが 0。`devicesActive`・`waitingLots`・`jobs24h` が、模擬の数と一致する。
   - 台帳を 1 行わざと壊した DB（テストの中だけ）で、`audit` がずれを返す。
   - 読むだけである事（呼ぶ前と後で、全部の表の行数が同じ）。
   - 台帳に 3 行ある試験の DB で、`migrations.applied` がその 3 行、`migrations.pending` が、それより新しい `when` の名前だけになる。台帳の表が無い DB で、`migrations.error` が返り、ほかは落ちない。
5. 手順書 `docs/noah/compute-pool-runbook.md` を作る。中身は次の 6 つ。1 手順に 1 つの動作で書く。設定を変える操作は「本人がする」と書く。
   1. 毎日見る所（この口の読み方と、気にする値。設計 11.2 の表の値）。
   2. 新しい受付だけ止める（`NOAH_COMPUTE_POOL=drain`。設計 11.3）。
   3. 全部止める（`NOAH_COMPUTE_POOL` を外す。先に `drain`）。
   4. 会社の仕事だけ止める（`NOAH_COMPUTE_POOL_COMPANY` を外す。task 180）。
   5. 台帳の監査がずれた時（`drain` にする → `audit` の結果と、その時刻の操作の行を控える → 直すまで `on` に戻さない）。
   6. 古い版のアプリを止める（`sharing-rules.json` の `apps.<種類>.min` を上げる。[task 187](187-compute-sharing-embed-and-rules.md)）。
6. 検査を全部動かす。記録を直す。`docs/noah/README.md` に、手順書を 1 行足す。

## 受け入れ条件

- 手順 4 のテストが通る。今ある 4 本も通る。
- 口が、台帳にも、仕事の表にも、1 行も書かない。
- 手順書の 6 つの節が全部ある。設定の値そのもの（本人 ID・鍵）が書かれていない。

## やらない事

- 自動で止める仕組み（数が悪い時に、設定を自動で変える事）。
- 通知・メールを足す事（足したい時は、報告に書く）。
- 利用者に見える画面を足す事（利用者の枠は [task 181](181-compute-pool-usage-frame.md)）。
