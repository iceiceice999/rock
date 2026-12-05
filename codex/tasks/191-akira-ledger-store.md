# 191 — アキラ決済: 帳簿の保存・入口・監査（試験用の決済会社で一周）

進め方は [Codex への指示書](../../docs/noah/akira-payment-codex-playbook-20261205.md) の 9 章。止まる条件は 6 章。先に [task 190](190-akira-ledger-core.md)。決済会社のテスト環境は要りません。

## 目的

帳簿を D1 に保存する所と、入口 `/api/noah/akira` を作る。試験用の決済会社（`akira_test`。作り物）で、「請求の行 → 明細 → 集金 → 動き → 受け取り残高 → 監査」が一周する事を、テストで確かめる。設定が無い時は閉じていて、今までと何も変わらない。

## 今の状態（2026-12-05 に確かめた）

- 表の下書きは `docs/contracts/noah-akira-v1.sql`。9 つの表と、7 つの trigger。メモリの SQLite で、許す行と断る行の 68 通りを確かめてあります。**移行（`drizzle/`・`drizzle-main/`）には、入れません**（指示書の G5）。
- 同じ型の手本: 定期便の保存 `lib/noah-teikibin-store.ts`、入口 `lib/noah-teikibin-api.ts`、依存の組み立て `lib/noah-teikibin-server.ts`、道 `app/api/noah/teikibin/route.ts`、試験の台 `tests/fixtures/noah/teikibin.mjs`。
- 審査者の判定は `lib/noah-reviewer.ts` の `noahReviewerAccess`。

## 先に読むファイル（この順）

1. [設計書](../../docs/noah/akira-payment-design.md) の 4.2・4.3・5 章（全部）・7 章・10 章・12 章・13 章。
2. `docs/contracts/noah-akira-v1.sql`（全部。注釈も読む）。
3. `lib/noah-teikibin-store.ts` の、締めの所（`closing` → `closed`。途中で止まった時に、保存した結果から続ける書き方）。
4. `lib/noah-teikibin-api.ts`（全部。入力の検査、閉の時の答え、審査者だけの操作、頁の分け方）。
5. `lib/noah-teikibin-server.ts`・`app/api/noah/teikibin/route.ts`（全部）。
6. `tests/fixtures/noah/teikibin.mjs`（全部。D1 の形の包み方、batch の上限、途中で失敗させる仕掛け）。
7. `lib/owner-intent.ts` の `ownerScopeFor`・`OWNER_SCOPE_HEADER`。

## 触ってよい所・触らない所

- 触ってよい: `lib/noah-akira-store.ts`・`lib/noah-akira-api.ts`・`lib/noah-akira-server.ts`・`app/api/noah/akira/route.ts`・`tests/fixtures/noah/akira.mjs`・`tests/noah-akira-store.test.mjs`・`tests/noah-akira-api.test.mjs`（全部、新しく作る）。`lib/noah-akira.ts`（足りない関数を足す時だけ）。記録の 3 つ。
- 触らない: 移行、`db/schema.ts`、今ある 8 本の道、`lib/noah-teikibin*.ts`。

## 手順

1. 試験の台 `tests/fixtures/noah/akira.mjs` を作る。`teikibin.mjs` と同じ作りで、`docs/contracts/noah-akira-v1.sql` を流す。`options.tables = false` で、表の無い DB も作れるようにする（閉の試験のため）。`hooks.failBatch` で、batch を途中で失敗させられるようにする。
2. `lib/noah-akira-store.ts` に `createNoahAkiraStore({ db, now, rules, realm })` を作る。下の関数を、この順に作る。1 つ作るたびに、テストを足す。

   | 関数 | する事 | 決まり |
   | --- | --- | --- |
   | `ready()` | 9 つの表が全部あるかを返す | 無ければ `false`（R27） |
   | `person(ownerId)` | 人の設定を読む。行が無ければ、既定（相殺は `rules.offsetDefault`、**月の上限は 0**）を返す。書かない | 月の上限は、利用者が自分で保存した値だけを使う（R34）。`rules.capDefaultMinor`（3,000 円）は、画面に最初に入れておく値で、ここでは使わない |
   | `saveSettings(ownerId, { offset?, capMinor?, payoutMinMinor? })` | 人の設定を書く（無ければ作る） | `capMinor` は 0〜`rules.capMaxMinor`。`payoutMinMinor` は `rules.payoutMinMinor` 以上 |
   | `balance(account, before?)` | [設計書の 5.7](../../docs/noah/akira-payment-design.md#57-残高の読み方問い合わせ) の問い合わせ | `posted` の取引だけ |
   | `unpaid(ownerId)` | その人の、まだ入金になっていない額（`open`・`billed` の行の合計。月と種類を問わない） | — |
   | `usageOf(ownerId, month)` | その月の、使った分の合計（`cloud_usage`・`agent_usage` の行。`open`・`billed`・`paid`。`void` と `refunded` は数えない） | 月の上限と比べる数（[設計書の 6.6](../../docs/noah/akira-payment-design.md#66-後払いの行を足してよいか)） |
   | `post({ kind, reference, moves, totalMinor, note, actor })` | 取引を 2 段で書く（[設計書の 5.6](../../docs/noah/akira-payment-design.md#56-大きい取引の書き方途中で止まっても壊れない)） | 同じ realm・種類・reference の取引があり、`plan` が同じなら、続きを書くか、今の物を返す。`plan` が違えば 409（R3） |
   | `addLine(input)` | 請求の行を足す。入力は `{ ownerId, kind, amountMinor, reference, label, month, creatorOwnerId?, agentRef?, titleTradeId?, detail?, instant? }`。`take_bps` と `psp_bearer` は、作者がいる行なら `rules.takeBps`・`rules.pspBearer`、いない行なら 10000・`'company'` | 同じ reference の行があり、中身が同じなら、今の行を返す。違えば 409（R3）。`instant` でない行は、先に `akiraCanCharge` を見る（R11）。足せない時は `{ ok: false, reason }` を返し、書かない |
   | `formStatement({ ownerId, cause, month?, lineIds? })` | 明細を作る。`due_at`（支払いの期限）は、作った時刻に `rules.graceDays` × 24 時間を足した値（決めた値は 14 日）。`akiraPlanStatement` で、相殺と集金の額を決める。繰り越しなら `{ carried: true }` を返し、書かない。作る時は、1 回の batch で、明細の行・行の `billed`・（相殺が 1 以上なら）預かりの取引を書く | 1 人に進行中は 1 つ（R8）。もう進行中の明細がある時は、それを返す。行は 1,000 まで（R32）。預かりの動きは、「今の残高が相殺の額以上」の時だけ入る書き方にする。入らなかった時は、その明細を `void` にして、残高を読み直し、もう 1 回だけ作る |
   | `payByBalance(statementId)` | 集金が 0 円の明細を、入金にする | `collect_minor = 0` の時だけ |
   | `startCollection(statementId, { rail, presence })` | 集金の行を `requested` で作り、明細を `collecting` にし、`attempts` を 1 増やす | 進行中の集金は 1 つ（一意の決まり） |
   | `settleCollection(collectionId, { outcome, feeMinor?, providerRef?, failure? })` | `succeeded` の時: 集金を `succeeded` にし、`akiraSplit` と `akiraPaidMoves` で入金の取引を書き、行を `paid`、明細を `paid` にする。`failed`・`canceled` の時: 集金を閉じ、明細を `past_due` にする。`unknown` の時: 集金を `unknown` にするだけ | `feeMinor` は、`succeeded` の時に必ず要る（R14）。額が明細の `collect_minor` と違う時は、何も書かずに 409（R13） |
   | `voidStatement(statementId, { reason, actor })` | 明細を `void` にし、行を `open` に戻し、預かりがあれば戻す取引を書く | `open` か `past_due` の明細だけ。進行中の集金がある時は 409 |
   | `closeMonth(month, { actor })` | 終わった月について、`open` の行がある人ごとに `formStatement({ cause: 'month' })` を呼ぶ。1 回に 200 人まで。続きは、もう一度呼ぶ | 今の月と、先の月は締めない（409「月が終わってから締めてください。」） |
   | `audit()` | [設計書の 12 章](../../docs/noah/akira-payment-design.md#12-jev-の合格条件) の J1〜J11 を、今の数で返す（J12〜J17 は、後の作業票で足す。それまで `null`） | 読むだけ |
   | `list…` | 利用者と運営の一覧（明細・行・取引・動き）。頁に分ける（1 頁 200） | — |

3. しきい値の明細を作る所を足す。`addLine` が行を足した後、その人の `open` の行（`instant` でない物）の合計が `rules.thresholdMinor` 以上なら、`formStatement({ cause: 'threshold' })` を呼ぶ。作った明細を、`addLine` の答えに付けて返す。集金は、この関数の中では始めない。
4. 試験用の決済会社の集金を作る。`simulateCollection(statementId, { outcome })` は、`startCollection`（`rail: 'akira_test'`）と `settleCollection` を続けて呼ぶ。実費は `akiraTestFee(collect_minor, rules.testFeeBps)`。**realm が `'test'` の時だけ動く。`'live'` では 409。**
5. `lib/noah-akira-api.ts` に `createNoahAkiraApi(dependencies)` を作る。[設計書の 10 章](../../docs/noah/akira-payment-design.md#10-入口api) の表のうち、この作業票で作るのは次の物。
   - 利用者 GET（引数なし）: `{ open, realm, me, openLines, statements }`。`me` は `{ balanceMinor, offset, capMinor, method: null, restricted }`。
   - 利用者 GET `?statement=<番号>`: 自分の明細だけ。他人の番号は 404。行ごとに、`akiraReceipt` の `'payer'` の行を付ける（入金の後だけ）。
   - 利用者 GET `?sales=<月>`: 自分が作者の、入金になった行。`akiraReceipt` の `'creator'` の行を付ける。買った人の ID は返さない。
   - 利用者 POST `settings`。
   - 運営 GET `?audit=1`・`?ledger=<口>`・`?statements=<月>`。
   - 運営 POST `line.add`・`close`・`collect`（この作業票では、`rail` が `akira_test` の時だけ。`simulateCollection` を呼ぶ）・`statement.void`・`adjust`。
   - 閉の時（`flags.open` が偽か、`ready()` が偽）: 利用者の GET は `{ open: false }`。POST は 404「見つかりません。」。審査者は、閉でも GET を使える（定期便と同じ）。
   - 書き込みの検査は、定期便の入口と同じ（同じ Origin・本人の印・JSON・本文 4 KiB まで。R31）。運営の操作は、審査者だけ（R28）。審査者でない人には 404。
   - `adjust` は、`from`・`to`・`amountMinor`・`reference`・`note`（必ず 10 字以上）を受ける。口の名前は `akiraAccounts` で作れる形だけ。
6. `lib/noah-akira-server.ts`（環境変数を読むのは、この file だけ）と、`app/api/noah/akira/route.ts`（GET と POST）を作る。形は、定期便の 2 つの file と同じ。
7. テストを作る。`tests/noah-akira-store.test.mjs` と `tests/noah-akira-api.test.mjs`。見る事:
   - **一周（見本 P4）。** 月の上限を 5,000 円にした利用者に、月額 800・従量 123・作者 A の 500・作者 B の 70 の行を足す。しきい値 1,000 円で明細ができる。`simulateCollection` の後、作者 A の残高が 482、作者 B が 67、`company` が 890、`psp:akira_test` が −1,439、全部の合計が 0。値は、試験の設定で `takeBps: 0`・`pspBearer: 'creator'` にした時の数。
   - **相殺（見本 P5）。** 先に、運営の直し（`adjust`。`company` → 払う人）で、払う人の口に 600 円の残高を作る。同じ 4 行の明細で、相殺 600・集金 893。入金の後、払う人の残高が 0。作者 A が 489、作者 B が 69。預かり口の残りが 0。全部の口の合計が 0。
   - **残高だけで払う。** 残高 5,000 円の人の 1,000 円の明細は、`payByBalance` で入金になり、集金の行が無く、`psp` の口が動かない。
   - **繰り越し。** 合計 30 円で残高が無い時、明細ができず、行が `open` のまま。
   - **同じ出来事は 1 回。** 同じ reference の `addLine` を 2 回 → 行は 1 つ。額を変えて送ると 409。同じ明細の `settleCollection` を 2 回 → 取引は 1 つ、残高は変わらない。
   - **途中で止まる。** 入金の取引の、動きの batch を途中で失敗させる。残高は変わらない（`posting` は数えない）。もう一度呼ぶと、続きが入り、`posted` になり、残高が合う。
   - **1 人に進行中は 1 つ。** 同じ人に `formStatement` を 2 回 → 2 回目は、1 回目の明細を返す。
   - **足せない時。** 月の上限が 0 → `cap_required`。上限を超える → `cap_exceeded`。止められている（`restricted_at` がある）→ `payment_required`。支払い方法も残高も無い → `method_required`。どれも、行が増えていない。
   - **失敗と取り消し。** `simulateCollection({ outcome: 'failed' })` → 明細が `past_due`、行は `billed` のまま、残高は変わらない。`voidStatement` → 行が `open` に戻り、預かりが戻る。
   - **変えられない。** 動きの UPDATE・DELETE、`posted` の取引の UPDATE が、DB のエラーになる。
   - **閉。** `NOAH_AKIRA` が無い時、利用者の GET が `{ open: false }`、POST が 404。表の無い DB でも同じ。審査者でない人の運営の操作が 404。
   - **realm。** `'live'` の store で `simulateCollection` が 409。`'test'` の行は、`'live'` の一覧に出ない。
   - **監査。** どのテストの最後でも、`audit()` の J1〜J11 が合格の値。動きを 1 行、テストの中だけで直接入れて壊した DB では、J1 か J2 がずれを返す。
   - **月の締め。** 終わった月の `open` の行が、人ごとに 1 つの明細になる。今の月は 409。同じ月をもう一度締めても、明細は増えない。
   - **本人の決定（[決定の記録](../../docs/noah/akira-payment-decisions-20261206.md) の 3 章）。** 設定を渡さない store（決めた値で動く）で、次を見る。行の無い人の相殺はオン、月の上限は 0（`capDefaultMinor` が 3000 でも、使った分の行は `cap_required`）。`saveSettings` で上限を 30,000 まで保存でき、30,001 は 400。明細の `due_at` が、作った時刻＋14 日。買い切りの行（`instant: true`）は、月の締めで月の明細に入らず、月の上限にも数えない。
8. 検査を全部動かす。記録を直す。

## 受け入れ条件

- 手順 7 のテストが全部通る。task 190 のテストと、今ある買い切りのテスト 3 本が、変わらず通る。
- `git diff origin/main -- drizzle drizzle-main db` が空。
- `NOAH_AKIRA` が無い時、新しい入口は、何も書かず、`{ open: false }` か 404 だけを返す。
- `lib/noah-akira-store.ts` の中に、率・額・日数の数字が無い（全部 `rules` から読む。1 頁の数と、1 回の人数は、file の先頭の `AKIRA_LIMITS` に置く）。

## やらない事

- 本物の決済会社への通信（[task 193](193-akira-stripe-collection.md)）。
- 払い出し（[task 194](194-akira-payout.md)）。画面（[task 195](195-akira-money-screens.md)）。
- 定期の呼び出し（cron）を足す事。月の締めと、しきい値の後の集金は、この作業票では、運営の操作で動かす。
- `db/schema.ts` に表を足す事（本番の表を足す時に、[task 198](198-akira-go-live.md) で行う）。
