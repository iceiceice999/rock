# 216 — アキラ決済: 月額と従量の行を受け取る口。定期便の現金と作った人の分の取り込み

進め方は [Codex への指示書](../../docs/noah/akira-payment-codex-playbook-20261205.md) の 9 章。止まる条件は 6 章。先に [task 211](211-akira-ledger-store.md)・[214](214-akira-payout.md)。決済会社のテスト環境は要りません。

## 目的

1. 月額と、使った分（従量）の請求の行を、決まった形で受け取る口を作る。ほかのサービス（eSIM・クラウド・Agent の実行）は、この口を呼ぶだけで、明細と集金に乗る。
2. 同じ月額を 2 回取らないように守る（定期便の差し引きで払った人には、月額の行を作らない。R30）。
3. 定期便の「現金で渡す額」と「作った人の分」を、受け取り残高に入れられるようにする。本人が、2026-12-06 に「入れる」と決めました（[決定の記録の 3.8](../../docs/noah/akira-payment-decisions-20261206.md#38-問-9-定期便の現金と作った人の分を受け取り残高に入れる)）。だから、この作業票は、必ず作ります。**ただし、開ける設定（`creditOpen`）の決めた値は、偽のままです。** 開けるのは本人で、本番の前の紙の 4 段目です。

この作業票は、口と守りを作る所までです。月額の申し込みの画面と、使った量から額を数える所は、作りません（下の「やらない事」）。

## 今の状態（2026-12-05 に確かめた）

- 有料（月額）の今の払い方は、定期便の差し引きだけです。月 M の締めで差し引いた人（`noah_teikibin_lines.paid_plan = 1`）が、月 M+1 に有料になります（`lib/noah-teikibin-store.ts` の `paidPlan`。504 行の辺り）。
- 本人の決定（2026-11-28）で、月額は「還元から引く方法」と「カードで別払いする方法」の両方を残します（[spec-124 の 13 章](../../docs/noah/spec-124-teikibin-ledger.md)。「支払元と月次債務は一意に照合する」）。実課金の開始は、まだ決まっていません。
- 定期便の現金は、今は、運営が銀行で振り込んで、`markPaid(owner, month, code, payoutRef)` で記録します（同じ file の 1041 行の辺り。同じ番号でもう一度呼ぶと、今の行を返す。`pending` でない行は 409）。
- 作った人の分は、定期便の入金と費用の記録（`noah_teikibin_entries` の `kind = 'creator_share'`）に、費用として入っています。誰に払うかは、この記録には入っていません。
- 利用者ごとに、使った量を円で数える記録は、まだありません。

## 先に読むファイル（この順）

1. [設計書](../../docs/noah/akira-payment-design.md) の 4.2・4.8・5.3（`credit` の行）・6.6・7 章の R6・R11・R30・9 章（`creditOpen`）・12 章の J17。
2. [spec-124](../../docs/noah/spec-124-teikibin-ledger.md) の 4.1・4.2・4.5・4.6・7.3・8.4。
3. `lib/noah-teikibin-store.ts` の `paidPlan`・`markPaid`・`requireLine`・`lineView`・`userView`、同じ file の最初の型（`TeikibinDependencies`）。
4. `lib/noah-teikibin-api.ts` の、`paid` の操作と、利用者の答えを作る所。
5. `components/noah-teikibin.tsx` の `PAYOUT_LABELS`・`statusLabels`（44〜55 行の辺り）。
6. [task 211](211-akira-ledger-store.md) で作った `addLine`・`post`・`audit`。

## 触ってよい所・触らない所

- 触ってよい: `lib/noah-akira-lines.ts`（新しく作る）、`lib/noah-akira-store.ts`・`lib/noah-akira-api.ts`・`lib/noah-akira-config.ts`（足す）、`lib/noah-teikibin-store.ts`（手順 3 の読むだけの関数 1 つと、手順 7 の利用者の答えの 1 項目だけ）、`lib/noah-teikibin-api.ts`（手順 6 の 7 の 1 行だけ）、`components/noah-teikibin.tsx`・`lib/noah-i18n-teikibin.ts`（手順 7 の言葉 1 つ）、`components/noah-akira-operator.tsx`（手順 8 の押す所）、`tests/noah-akira-lines.test.mjs`（新しく作る）、`tests/noah-teikibin.test.mjs`（足すだけ。今ある期待値は変えない）、記録の 3 つ。
- 触らない: 定期便の締めの計算（`lib/noah-teikibin.ts`）、`markPaid` の中身、移行、今ある 8 本の道。

## 手順

1. `lib/noah-akira-lines.ts` に、行の番号（reference）を作る関数を書く。番号の形は、ここだけで決める。

   | 行の種類 | 番号の形 | 1 つになる単位 |
   | --- | --- | --- |
   | `plan` | `plan:<月額の鍵>:<本人の ID>:<YYYY-MM>` | 人・月額・月 |
   | `cloud_usage` | `cloud:<本人の ID>:<YYYY-MM-DD>` | 人・日 |
   | `agent_usage` | `usage:<Agent の鍵>:<本人の ID>:<YYYY-MM-DD>` | 人・Agent・日 |

   - 月額の鍵は `^[a-z0-9-]{2,24}$`。日は、日本時間の暦の日。
   - 番号が 200 字を超える時は、400「番号が長すぎます。」（DB の CHECK と同じ長さ）。
2. `lib/noah-akira-store.ts` に `accruePlan(input)` を足す。入力は `{ ownerId, planKey, month, amountMinor, label, consent: { terms, agreedAt } }`。
   1. `month` は、今の月か、前の月だけ（先の月は 409「先の月の月額は、まだ足せません。」）。
   2. `consent` が無い時は、足さずに `{ ok: false, reason: 'consent_required' }`。同意の版と時刻は、行の `detail` に入れる（`{ planKey, terms, agreedAt }`）。
   3. 手順 3 の守りを見る。`'deducted'` なら `{ ok: false, reason: 'paid_by_teikibin' }`。`'wait'` なら `{ ok: false, reason: 'teikibin_not_closed' }`。どちらも、行を足さない。
   4. `addLine({ kind: 'plan', … })` を呼ぶ（作者は無し）。`addLine` の中の [6.6 の表](../../docs/noah/akira-payment-design.md#66-後払いの行を足してよいか) が、止められている人・支払い方法の無い人を断る。月の上限は、月額の行には当てない（上限は、使った分のための物）。
   5. 同じ番号でもう一度呼ばれたら、今の行を返す（R3）。額が違う時は 409。
3. 月額を 2 回取らない守りを作る。`lib/noah-teikibin-store.ts` に、読むだけの関数 `planDeductionFor(owner, month)` を 1 つ足す。`month` は、月額の行の月（N）。見るのは、前の月（N−1）の締め。返す物は、次の 4 つのどれか。

   | 返す物 | 条件 |
   | --- | --- |
   | `'none'` | その人が定期便の受け取る人でない、取り消されている、または、撤回していない有料の同意が無い |
   | `'wait'` | 有料の同意があり、月 N−1 が、まだ締めていない（`noah_teikibin_months` に `closed` の行が無い） |
   | `'deducted'` | 月 N−1 が締めてあり、その人の行が `paid_plan = 1` |
   | `'not_deducted'` | 月 N−1 が締めてあり、その人の行が無いか、`paid_plan` が 1 でない |

   - アキラ決済の側は、定期便が開いていて表がある時だけ、この関数を呼ぶ。開いていない・表が無い時は、`'none'` として扱う（定期便の `teikibinPlanSource` と同じ判定を使う）。
   - `'wait'` を作る理由: 月 N−1 の締めは、月 N に入ってから行う。締めの前に月額の行を作ると、後から差し引きが入って、同じ月額を 2 回取る。
   - 月額の種類が 2 つ以上になった時に、どの月額に守りを当てるかは、本人に聞く（今は、月額は 1 つだけ。全部の月額の行に当てる）。
4. `accrueUsage(input)` を足す。入力は `{ ownerId, kind, day, usedMinor, label, agentRef?, creatorOwnerId?, detail? }`。`kind` は `'cloud_usage'` か `'agent_usage'`。
   1. `day` は、終わった日だけ（今日と先の日は 409「その日が終わってから足してください。」）。1 日分をまとめて、1 回だけ足す。足した後は、額を変えられない（R2・R3）。
   2. `agent_usage` は、`agentRef` と `creatorOwnerId` が要る。`cloud_usage` は、どちらも受けない。
   3. 月の上限の残りを数える。`room = その人の月の上限 − その月の、使った分の行の合計`（`usageOf(ownerId, month)`。`open`・`billed`・`paid` の `cloud_usage` と `agent_usage`）。
   4. `charge = min(usedMinor, max(0, room))`。**上限を超えた分は、請求しない。** 本人が決めた上限は、約束だからです（[設計書の 4.2](../../docs/noah/akira-payment-design.md#42-使った分と月額後払い)）。超えた分は、会社が持ちます。
   5. `charge` が 0 の時は、行を足さずに `{ ok: false, reason: 'cap_reached', overCapMinor: usedMinor }`。
   6. `charge` が 1 以上の時は、`addLine` を呼ぶ（額は `charge`）。行の `detail` に `{ usedMinor, overCapMinor: usedMinor − charge }` を入れる。
   7. `addLine` が断った時（止められている・支払い方法が無い）は、その理由を返す。行は足さない。断られた件数だけを `console.error('[noah-akira] usage_not_billed', { reason })` に出す（本人の ID と額は出さない）。
5. 使う前の確かめを足す。`mayUse(ownerId, { kind, amountMinor })` は、読むだけで、[6.6 の表](../../docs/noah/akira-payment-design.md#66-後払いの行を足してよいか) の答え（`{ ok }` か `{ ok: false, reason }`）を返す。有料の実行を始める側が、始める前に呼ぶための口です。この作業票では、口を作って試験する所まで。呼ぶ側のつなぎ込みは、しません。
6. 定期便の現金の取り込みを作る。運営の POST `credit.teikibin`（入力は月。審査者だけ）。
   1. `rules.creditOpen` が偽なら 409「受け取り残高への取り込みは、まだ開いていません。」。
   2. その月が、定期便で締めてある事。
   3. 対象は、その月の定期便の行のうち、`cash_minor` が 1 以上で、次のどちらかの物。1 回に 100 件まで。
      - (a) `payout_state` が `pending`。
      - (b) `payout_state` が `paid` で、`payout_ref` が `akira:<月>:<受け取り番号>` で、帳簿に `credit` の取引（reference が `teikibin:<月>:<受け取り番号>`）がまだ無い（前の回が、途中で止まった物）。
   4. 1 件ごとに、**この順**で書く。
      1. 定期便の `markPaid(actor, month, code, 'akira:' + month + ':' + code)` を呼ぶ（(a) の時だけ）。
      2. 帳簿に `post({ kind: 'credit', reference: 'teikibin:' + month + ':' + code, moves: [credit company → person:<その人の owner_id> : cash_minor], note: '定期便の現金' })`。
   5. 順番の理由: 先に定期便の行を「払い済み」にすると、運営の銀行振込と重なりません。帳簿への記入が途中で止まっても、(b) の決まりで、次の回が続きを書きます。
   6. `held` の行は、取り込まない。
   7. 運営が手で入れる振込の番号（定期便の `paid` の操作）は、`akira:` で始まる物を断る（400「この番号は使えません。」）。`lib/noah-teikibin-api.ts` の、`paid` の入力を確かめる所に 1 行足す。理由: `akira:` の番号は、(b) の決まりで「帳簿に入れる物」として読まれるため。
   8. （2026-12-27 に足した）銀行で「送る予定」がある人は、飛ばして続ける（[spec-124 の R28](../../docs/noah/spec-124-teikibin-ledger.md)）。飛ばした数は `claimed` で返す。試験用の帳簿（realm が `test`）の取り込みは、定期便の行を読むだけで、払い済みにしない。
7. 定期便の利用者の画面で、取り込んだ月の言葉を変える。
   1. `lib/noah-teikibin-store.ts` の利用者の答え（月ごとの行）に、`payoutVia` を足す。`payout_ref` が `akira:` で始まる時は `'balance'`、ほかの払い済みは `'bank'`、払っていない時は `null`。**番号そのものは、利用者に返さない。**
   2. `components/noah-teikibin.tsx` で、`payoutState` が `'paid'` で `payoutVia` が `'balance'` の時の言葉を「受け取り残高に入れました」にする（`t()` を通す）。ほかは、今のまま。
8. 作った人の分の取り込みを作る。運営の POST `credit`（審査者だけ）。入力は `{ ownerId, entryId, note }`。
   1. `rules.creditOpen` が偽なら 409。
   2. `entryId` は、定期便の入金と費用の記録の番号。その記録が、`kind = 'creator_share'` で、取り消されていない事を確かめる。額は、その記録の額を使う（入力で額を受けない）。
   3. 帳簿に `post({ kind: 'credit', reference: 'creator-share:' + entryId, moves: [credit company → person:<ownerId> : 額], note })`。`note` は 10 字以上。
   4. 同じ `entryId` は、1 回だけ（reference の一意の決まり）。
   5. 運営の画面（[task 215](215-akira-money-screens.md)）の「払い出し」の箱の下に、「定期便の現金を取り込む」（月を選ぶ）と「作った人の分を入れる」（受け取る人・記録の番号・理由）を足す。下書き → 実行の 2 段。
9. 入口に足す（[設計書の 10 章](../../docs/noah/akira-payment-design.md#10-入口api)）。運営 POST `plan.accrue`・`usage.add`・`credit.teikibin`・`credit`。全部、審査者だけ。
10. 設定 `creditOpen` は、もう決めた値の file にあります（偽）。この作業票では、値を変えません。試験の中でだけ、上書きで真にします。
11. 監査に `J17` を足す（定期便の行が `akira:` の番号で払い済みなのに、帳簿に `credit` の取引が無い数。合格の値は 0。定期便の表が無い時は `null`）。
12. テスト `tests/noah-akira-lines.test.mjs` を作る。定期便の台（`tests/fixtures/noah/teikibin.mjs`）と、アキラ決済の台を、同じ DB に流す。見る事:
    - **番号の形。** 3 つの種類の番号が、表の形になる。同じ入力で、同じ番号。200 字を超えると 400。
    - **月額。** 同意が無いと `consent_required`。同じ月に 2 回呼んでも、行は 1 つ。額が違う 2 回目は 409。月の上限が 0 の人にも、月額の行は足せる。
    - **2 回取らない（R30）。** 定期便で月 N−1 に差し引いた人（`paid_plan = 1`）には、月 N の月額の行ができない（`paid_by_teikibin`）。同意があり、月 N−1 がまだ締めていない人は `teikibin_not_closed`。締めた後に差し引かれなかった人には、行ができる。定期便が閉・表が無い時は、行ができる。
    - **使った分。** 終わっていない日は 409。同じ人・同じ日・同じ Agent は 1 行。`agent_usage` に作者が無いと 400。
    - **上限を超えた分は請求しない。** 月の上限 1,000 円、その月の使った分が 900 円の人に、300 円の日を足すと、行の額は 100、`detail.overCapMinor` は 200。次の日の 50 円は `cap_reached` で、行ができない。月が変わると、また足せる。
    - **使う前の確かめ。** `mayUse` が、6.6 の表の 6 行と同じ答えを返す。何も書かない。
    - **現金の取り込み。** 締めた月の、現金 1,200 円の行を取り込むと、定期便の行が `paid`（番号は `akira:<月>:<受け取り番号>`）、その人の受け取り残高が 1,200、`company` が −1,200、全部の合計が 0。もう一度呼んでも、変わらない。
    - **途中で止まった時。** `markPaid` の後で、帳簿の batch を失敗させる。`J17` が 1。もう一度呼ぶと、帳簿に取引が入り、`J17` が 0。残高は 1,200（2 倍にならない）。
    - **銀行振込と重ならない。** 先に運営が銀行振込で `paid` にした行は、取り込まない（残高が増えない）。`held` の行も取り込まない。運営の手入力で `akira:` で始まる番号を入れると 400。
    - **作った人の分。** `creator_share` の記録の額だけ、残高が増える。同じ記録は 1 回だけ。ほかの種類の記録・取り消した記録は 409。額を入力で変えられない。
    - **閉。** `creditOpen` が偽の時、2 つの取り込みが 409 で、何も書かない。
    - **取り込んだお金で払える。** 取り込んだ 1,200 円の残高がある人の、800 円の月額の明細が、相殺だけで入金になる（決済会社の口が動かない）。
    - **定期便の画面。** 取り込んだ月の `payoutVia` が `'balance'`。番号が、利用者の答えに無い。
    - **監査。** 最後に、J1〜J11 と J17 が合格の値。
13. `tests/noah-teikibin.test.mjs` を動かし、今ある試験が、変わらず通る事を見る。`planDeductionFor` の試験を、同じ file に足す（4 つの答えを 1 つずつ）。
14. 検査を全部動かす。記録を直す。

## 受け入れ条件

- 手順 12・13 のテストが全部通る。定期便の今ある試験の期待値を、1 つも変えていない。
- `git diff origin/main -- lib/noah-teikibin.ts` が空。`lib/noah-teikibin-store.ts` の差分が、読むだけの関数 1 つと、利用者の答えの 1 項目だけ。
- `creditOpen` の既定が偽。設定が無い時、定期便の振込の流れ（CSV → 振込 → `paid`）が、今と同じ。
- 月額の行と、定期便の差し引きが、同じ人・同じ月に、両方できる道が無い（手順 12 の「2 回取らない」）。

## やらない事

- 月額の申し込みの画面と、申し込みの記録（誰が、どの月額を、いくらで、カードで払うと決めたか）。月額を持つサービス（eSIM）の側の仕事です。本人が、始める月を決めた後に、別の作業票にします（[設計書の 16 章](../../docs/noah/akira-payment-design.md#16-本人が決めた事とまだ待っている事) の問 13。まだ待っています）。月の始めに `accruePlan` を呼ぶ所も、どこからもつなぎません。
- 使った量から、円の額を数える所（計量）。今は、利用者ごとの円の従量の記録が無いためです（指示書の B6）。
- 定期便の物（箱）を、この帳簿に入れる事。
- 定期便の締めの計算を変える事。
- 定期の呼び出し。
