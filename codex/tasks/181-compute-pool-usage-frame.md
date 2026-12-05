# 181 — 利用状況・クラウドに「みんなの計算」の枠を出す

進め方は [Codex への指示書](../../docs/noah/compute-pool-codex-playbook-20261205.md) の 9 章。止まる条件は 6 章。どこでも進められます（実機は不要）。設計は [第 2 段の設計書](../../docs/noah/compute-pool-always-on-20261205.md) の 9.2〜9.4。

## 目的

利用状況の画面に、節「みんなの計算」を足す。貸した結果（合格したロット・ためた計算枠・残り）を、実数で見せる。

## 本人の言葉（2026-12-05 16:46）

「クラウドユース状況？にも稼げた分をエージェントの枠の他にみんなの計算？だっけ名前、その枠を作って表示して推進したい」。17:38 の「とりあえず計算枠だけでいいよ」により、出す物は計算枠だけです（分配・お金の数は出しません）。

## 今の状態（2026-12-05 に確かめた）

- 利用状況の画面は `/noah/manage/cloud?view=usage#noah-allowances`。部品は `components/noah-allowance-overview.tsx`・`noah-allowance-view.ts`・`noah-usage-ring.tsx`・`use-noah-usage-meter.ts`。数の口は `app/api/noah/usage/allowances/route.ts`。型は `lib/noah-allowance.ts` の `NoahAllowance`（種類は `cloud-day`・`compute-month`・`spend-month`・`agents`）。
- 画面の「neuron」は、今日のクラウドの枠の単位です。計算枠とは別の物です。
- みんなの計算の数は、`GET /api/noah/shared-compute/pool` が返します（`store.status()`）。今返している物: 残り（`points`）、今月ためた分（`earnedThisMonth`。`earn` と `mint` の今月の合計）、端末の一覧（`validTotal` など）、全体の数（`pool`）。**今月合格したロットの数と、先月の数は、返していません。**

## 先に読むファイル（この順）

1. [第 2 段の設計書](../../docs/noah/compute-pool-always-on-20261205.md) の 9.2・9.3・9.4。
2. `design/references/README.md`（AGENTS §9）。
3. `components/noah-allowance-overview.tsx`・`components/noah-allowance-view.ts`（全部）。
4. `lib/noah-allowance.ts` と `app/api/noah/usage/allowances/route.ts`。
5. `lib/noah-compute-pool-store.ts` の `status()`。`lib/noah-compute-points.ts` の `balance()`。
6. `lib/noah-compute-pool-config.ts` の `jstMonthStart`・`jstMonthEnd`・`jstMonthKey`。
7. 利用状況の画面を見ている今のテスト（`tests/` の中で `noah-allowance` を名前に持つ物）。

## 触ってよい所・触らない所

- 触ってよい: `lib/noah-compute-pool-store.ts`（読むだけの関数 `summary` を足す）、`lib/noah-compute-pool-api.ts`（`view=summary` を足す）、`components/noah-pool-summary.tsx`（新しく作る）、利用状況の画面の部品（節を 1 つ足す所だけ）、文言の訳の表、`tests/noah-compute-pool-summary.test.mjs`（新しく作る）、記録の 3 つ。
- 触らない: `NoahAllowance` の型と種類。右上の円（`noah-usage-ring.tsx`）の候補。台帳に書く関数。移行。

## 手順

1. 読むだけの関数 `summary(owner, now)` を足す。返す物は次の 6 つ。数は、台帳と同じ関数・同じ表から出す。作り話の数を足さない。

   | 鍵 | 中身 | 取り方 |
   | --- | --- | --- |
   | `balance` | 残りの計算枠 | `ledger.balance()` の合計 |
   | `expiringThisMonth` | 今月で期限が切れる計算枠 | `ledger.balance()` |
   | `earnedThisMonth` | 今月ためた計算枠 | `status()` と同じ式 |
   | `earnedLastMonth` | 先月ためた計算枠 | 同じ式で、先月の範囲（日本時間） |
   | `passedThisMonth` | 今月、この人の端末で合格したロットの数 | `noah_compute_pool_runs` と `noah_compute_pool_lots` から、この人の端末の、合格したロット。列の名前は、コードを読んで確かめる。数えられない作りの時は `null` にして、報告に書く |
   | `devices` | 登録している端末の数と、5 分以内に仕事を聞いた端末の数 | `status()` の `devices` |

2. `GET /api/noah/shared-compute/pool?view=summary` を足す。サインインした本人の数だけを返す。受付が閉じている時と、試行の対象でない人には `{ open: false }` だけを返す。`view` が無い時の応答は、今のまま変えない。
3. 部品 `components/noah-pool-summary.tsx` を作る。利用状況の画面の「残りの枠」のすぐ下に、節「みんなの計算」（`id="noah-pool"`）として置く。`/noah/usage` にも同じ節を置く。
   - 出す物: 残りの計算枠（今月で切れる分があれば、その数）。今月ためた計算枠。今月合格したロット。先月ためた計算枠。参加している端末の数。`/noah/shared-compute` への入口「参加する・端末を見る」。
   - 1 台も登録していない人には、数の代わりに 1 文「使っていない時間の計算を貸すと、合格した分だけ計算枠がたまります。」と、入口を出す。
   - **出さない物:** 見込みの額。順位。ほかの人の数。「neuron」の言葉。お金の単位。
   - `open: false` の時は、節ごと出さない。読めなかった時は「いまは読み込めません。」を出す。数を作らない。
   - 今ある部品と値を使う。文は `t()` を通す。
4. テスト `tests/noah-compute-pool-summary.test.mjs` を作る。見る事:
   - 見本ロットが合格した後、`earnedThisMonth` と `passedThisMonth` が、台帳と表の数と一致する。
   - 月の境目（日本時間の月末 23:59 と、月初 0:00）で、今月と先月が正しく分かれる。
   - 別の本人の数が混ざらない。
   - 受付が閉じている時、`{ open: false }` だけが返る。
   - `view` が無い時の応答が、今と同じ（今あるテストが通る）。
5. 手元の Worker と Chromium で確かめる。390px と 1280px、明るい表示と暗い表示。横のはみ出し 0、44px より小さい押す所 0、画面のエラー 0。画面の写真を撮り、報告に場所を書く（写真は Git に入れない）。
6. 検査を全部動かす。記録を直す。

## 受け入れ条件

- 手順 4 のテストが通る。利用状況の画面の今のテストが、1 行も変えずに通る。
- 残りの枠のカードと、右上の円の動きが、変わっていない。
- 手順 5 の 4 つの見え方（2 つの幅 × 明暗）で、数えた 3 つが全部 0。
- 移行の本数が増えていない。

## 止まって報告する時

- `passedThisMonth` を出すのに、新しい列か表が要ると分かった時。`null` にして進み、報告に書く（止まらなくてよい）。
- 毎月の明細に、参加した時間と電気代の目安を足したくなった時。記録の表が要るので、作らない（指示書の G5）。報告に書く。

## やらない事

- 見込みの金額・「一晩で〇〇」のような文を出す事。
- 新しい上限・新しい枠の種類を作る事。
- 通知・メールで明細を送る事。
