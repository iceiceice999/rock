# 476 — 最初の 1 円

散らばった稼ぐ候補を 1 本の台帳にまとめ、相手に出す最後の一押しを、本人の押すだけの 1 回にする。

作成: 2027-01-01（Claude。2027-01-02 仕上げ）。実装する人: Codex。もとの言葉: 本人（「まず実際に稼げるやつを一個作りたい」、2027-01-01 18:55 の指示）。状態: **未着手。コードは無い（証拠の段 0。設計した）。**

設計の正本: [最初の 1 円](../../docs/services/noah-first-yen-20270101.md)。1 枚: [noah-first-yen.md](../../docs/services/noah-first-yen.md)。入口: [穴の地図](../../docs/services/eve-design-gaps-20270101.md)の 6 番。下の「○ 章」は、設計書の章の番号である。

**設定は閉じたまま作る。開けるのは本人。** 数字は全部「候補」で、変えるのは本人。**収入は約束しない。**

## 0. 何を作るか

別々の会話や係に散らばった「稼ぐ候補」を、本人だけが見られる 1 本の台帳にまとめる。用意ができた物を、本人が押すだけの「今日の 1 回」に並べる。入ったお金は、証拠で確かめた物だけを合計し、まだの物は「確かめ中」と件数で見せる。

減らす手間は、[手間の通帳](../../docs/services/eve-effort-ledger-20270101.md)の「手続き」と「探す」である。

## 1. 先に読む物（この順）

1. 設計書の冒頭の 10 項目と、0 章（今の状態。main `fa2cf9b63`）と、1 章（考え方）と、3 章（だれが最後に決めるか）。
2. 11 章（作る順、決めた事、本人にしかできない事）。
3. 順ごとの章。順 1: 2 章・4.2・4.4。順 2: 6 章。順 3: 5 章・4.3。順 4: 2.5・4.5・4.6・7 章・12.2 の表。順 5: 9 章。順 6: 2.2・2.5。
4. 10 章（試験 Y1〜Y40）、12 章（口・関数・文・設定）、13 章（やらない事と戻し方）。
5. 関わる正本: [Agent の手](../../docs/services/noah-hands.md)、[Dove](../../docs/services/noah-dove.md)、[稼ぐ売り場](../../docs/services/noah-earn-venues.md)、[任せ方](../../docs/services/noah-trust.md)。画面を作る前に [DESIGN.md](../../DESIGN.md) と [参照ライブラリ](../../design/references/README.md)、[画面構成の正本](../../docs/structure/04-eve-noa-amc-sky.md#frontend-page-composition)。

## 2. 先に要る物

- 順 1〜3 は、ほかの設計書を待たない。
- 順 4 の出し直しは、[続きから頼める](../../docs/services/work-continue-20270101.md)の 4.4・4.5（[作業票 474](474-work-continue.md)の順 4・5）を使う。[穴の地図](../../docs/services/eve-design-gaps-20270101.md)の 5 章の順では、「手とつなぐ所」は、474 の依頼の版と操作の状態の後に置く。
- 順 3 の Y18（本人の手間の数）は、[作業票 471（手間の通帳）](471-eve-effort-ledger.md)の `eve-effort-v1` を使う。無い間は、働かないだけである。
- **実際に応募を送る事、売り場に登録する事、本番の決済の鍵を使う事は、本人の明示の許しが要る（`AGENTS.md` §6）。この作業票は、そこまでを含まない。** 本番の D1 へ migration を当てる事は、§6 の 4 つの条件で、その都度の許可なしに行える。

## 3. やる事（設計書の 11.1 の作る順と同じ番号）

**1 つずつ main に入れる。** どの順も、PR の前に `npm run typecheck`・`npm run lint:product`・`npm run noah:design:check`・`npm run map:check` を通し、最後に `npm run verify` を通す。下の試験は `node --experimental-strip-types --test <ファイル>` で動かす。設定 `NOAH_EARN_CANDIDATES` は閉じたまま入れる。

### 順 1. 候補の台帳と、並べ方・止まる理由の語（2 章・4.2・4.4）

- **変えるファイル:** 新しい `lib/noah-earn-candidates.ts`・`lib/noah-earn-candidates-store.ts`・`lib/noah-earn-candidates-api.ts`・`lib/noah-earn-candidates-server.ts`・`app/api/noah/earn-candidates/route.ts`・migration `<次の番号>_noah_earn_candidates.sql`（`drizzle/` と `drizzle-main/` の両方）と一緒に直す物・`scripts/noah-earn-candidates.mjs`。`.env.example`・`data/repo-areas.json`（`npm run map:sync`）。
- **一緒に直す物:** `drizzle/meta/_journal.json` と `drizzle-main/meta/_journal.json`（`when` は今の最後の値より大きく）、`db/schema.ts`、`data/database-status.json`、`tests/database-status.test.mjs` と `tests/migration-union.test.mjs` の一覧（今ある行は変えない）。SQL は 2.4 の全文をそのまま置く。
- **足す型と関数:** `EarnCandidate`・`OwnerStep`・`EarnCandidateView`・`EarnStage`・`CandidateRef`（2.1）。`parseEarnFound(value)`（`applicationKey` を引数で受ける）・`earnSelfId(kind, words)`・`rankEarnCandidates(list, now)`・`earnPayable(candidate)`・`earnCanSend(candidate, { mode, mandate, sentToday, now })` → `{ way: 'auto' | 'owner' | 'no', reason }`・`earnReasonOf(gateReason)`・`earnToday(list, { now, ownerSeconds })`・`ownerSecondsToday(events, now)`。`NOAH_EARN_LIMITS`・`EARN_STOP_REASONS`・`EARN_DECIDER_ORDER`・`NOAH_EARN_PAYOUTS`。`createEarnStore({ db })`（`found`・`list`・`get`・`update`・`due`・`payWhy`・`addEvidence`・`sweep`）。
- **口（12.1）:** `/api/noah/earn-candidates`。`GET`・`found`・`ready`・`step`・`report`・`balance`・`decline`・`resume`。本人確認は `requestUser`。守りは今ある「初回の売上」の口と同じ（同じ所からの操作・`OWNER_SCOPE_HEADER`・JSON・4 KB まで）。設定が閉の時は、どれも 404。表がまだ無い時は 503。他人の `id` は 404、古い `revision` は 409。`textAt: 'hands'` の `report` の `sent`・`unsent` は 409・`use-hands`。
  - `GET` → `{ open, ownerScope, today, blocked, moving, more, firstTime, money, unsettled }`。
  - `found` の本文は `ref`・`kind`・`label`・`decider`・`net`・`deadline`・`ai`・`foundBy`（`listing`・`proposal`・`order` で今ある id が無い時は、`ref` の代わりに `selfKey`）。
  - `ready` は `id`・`revision`・`ready`・`textAt: 'device'`。`step` は `id`・`revision`・`what`。`report` は `id`・`revision`・`answer`。`balance` は `id`・`revision`・`yen`（0〜10 億の整数。証拠にしない）。`decline`・`resume` は `id`・`revision`（見送りは 30 日）。
- **決まり:** 同じ物を 2 回入れない鍵は `owner` と `ref` の組。足す文は `earnStore.found` の 1 つだけ（2.4 の INSERT 文）。生きた行は 500 まで（超えたら `full`。`foundBy` は足せる）。`postingId` は返ってきた `posting`（ID の最初の `_` より後ろ）。表に無い相手は候補を足さず `bad-input`。`listing`・`proposal`・`order` で今ある id が無い時は `selfKey` から番号を作り、言葉そのものは台帳に残さない。`deadline-passed` は先の締切で `found` に戻し、`owner-declined` は `quiet_until` を過ぎた時だけ戻す。180 日たって証拠の無い止まった行は消す。並べ方は 2.3 の 1〜6。
- **通す試験:** Y1〜Y4・Y6・Y16・Y22・Y23・Y28〜Y30・Y33・Y39（`tests/noah-earn-candidates.test.mjs`・`tests/noah-earn-candidates-store.test.mjs`・`tests/noah-earn-candidates-api.test.mjs`。Y29・Y33 は今ある `tests/noah-first-earning*.test.mjs`・`tests/noah-hands*.test.mjs`・`tests/noah-outbox.test.mjs` も）。
- **確かめの命令:** `node --experimental-strip-types --test tests/noah-earn-*.test.mjs tests/noah-first-earning*.test.mjs tests/noah-hands*.test.mjs tests/noah-outbox.test.mjs`、`npm run schema:check`、`npm run database:check` と、上の 4 つと `npm run verify`。
- **終わりの条件:** 閉じた設定で、今ある試験が全部通る。

### 順 2. 入金を「確かめ済み」と「確かめ中」に分け、照らせない入金を出す（6 章）

- **変えるファイル:** 新しい `lib/noah-earn-money.ts`。`lib/noah-hands-after-store.ts`（`paymentTotal(ownerId)` を足す）、`lib/noah-hands-after-server.ts`（`pay_why` を書く後ろの 1 つ）、`lib/noah-first-earning-api.ts`（`receipt` の本文に、省ける `candidateId`）。
- **足す関数:** `earnMoney({ db, owner, ownerScope })` → `{ confirmedYen, confirmedCount, checking, marks: { sold, payable, paid }, unmatched: { why, count }[] }`。`earnChecking`（「確かめ中」の数え方）。口の `GET` の `money` に入れる。
- **決まり:** 合計は `noah_hand_payments` の `bank_yen` だけ（手を通った受注で、払い出しと銀行の両方の記録がある円の入金）。ほかの台帳の数は足さない。「確かめ中」は件数だけで、1（`payout`・`bank` の証拠があり `noah_hand_payments` の行が無い候補）→ 2（最初の入金の証拠＝取り消していない `payout`・`bank` があり、1 に数えた候補も、その人の手の行も無い時 1 件。担当者が着金を照らす時に候補の `id` を一緒に渡し、`recordReceipt` の後で候補に証拠を足して、なるべく 1 で数える）→ 3（Noah の中の `live`・`paid` の自分の品の注文。`test`・`akira_test` は数えない）の順に引き、同じ物を 2 回数えない。比べ方は、`noah_hand_payments` の `source` と `order_key` を `applicationKey` に通して `ref` と比べる。印 1（`contracted`・`delivered`）は注文の証拠、印 2（`payout_pending`）は確かめた最低の額以上の残高（最低の額を確かめていない売り場では付けない）、印 3（`bank_confirmed`）は払い出しの記録か銀行の記録。「最初の 1 円」は印 3 で、「500 円」は手数料を引いて口座で受け取れた額。**本人の答えと残高は、入金の証拠にしない。** 照らせない時は、`PaymentOpenWhy` を候補の `pay_why` に書き、照合が済んだら `null`。
- **通す試験:** Y11〜Y14・Y19〜Y21・Y31・Y40（`tests/noah-earn-money.test.mjs`）。
- **確かめの命令:** `node --experimental-strip-types --test tests/noah-earn-money.test.mjs tests/noah-first-earning*.test.mjs tests/noah-hands-after*.test.mjs` と、上の 4 つと `npm run verify`。
- **終わりの条件:** 合計が `noah_hand_payments` だけから出る。

### 順 3. 「最初にまとめて 1 回」と「今日の 1 回」の画面（5 章・4.3）

- **変えるファイル:** 新しい `components/noah-earn-today.tsx`・`components/noah-earn-today.module.css`。`components/noah-first-earning.tsx`（いちばん上に置く）、`components/noah-work-page.tsx`（1 行とリンク）、`lib/noah-i18n-first-earning.ts`。
- **画面の決まり:** 「初回の売上」（`/noah/first-earning` と `/noah/manage/cloud?view=sales`）のいちばん上に「最初にまとめて 1 回」→「今日の 1 回」→「最初の入金まで」。今ある進み具合・届ける注文・入金の照合は下に残す。`/noah/activity` は 1 行だけ（4 番の「結果が分からない操作」の一覧より下。0 件と設定が閉の時は何も足さない）。「最初にまとめて 1 回」は、初めて「本人の番」ができた時に 1 回出し、全部済むまで残す。最初の候補に要る分だけを出し（応募が無ければ 4 は出さない）、済んだ行は消える。預かるのは番号などの文字だけで、身分証や顔の画像・カードの番号・暗証番号は預からない。
- **済んだ事の見方（5 章の表）:** 1 は `noahProposalRegistration` の `attached` と足りない項目（売り場の本人確認の中身は、本人の［済んだ］で閉じる）。2 は本人の［済んだ］（口座の番号は聞かない・預からない）。3 は紹介文 `bio` があり、`reuseEnabled` と `hasCurrentProfileConsent` が真（`lib/noah-profile-contract.ts`）。4 は生きている委任状がある事（`components/noah-hands.tsx`。応募の手を持つ Agent が無い時は飛ばす）。
- **「最初の入金まで」（6 章の見本）:** 出した → 返事 → 受けた → 納めた → 売り場の残高 → 口座 と、「入金（確かめ済み）{amount}」「確かめ中 {count} 件」を出す。残高は本人が入れた数で、「{date} に、あなたが入れた数」と日付を付ける。最低の額を確かめていない売り場では「払い出しの最低の額は、まだ確かめていません」と出し、「あと {amount} で、払い出せます。」は出さない。
- **境界（12.4）:** 候補が 0 件なら「今日の 1 回」を出さない（「初回の売上」は今のまま）。手の設定が閉なら、応募の候補は `not-ready`。同じ候補を 2 つの画面で押すと、`revision` が合う方だけが進み、もう 1 つは 409 で読み直す。通信が切れたら「送っています」のままにし、送れなければ元へ戻して「もう一度」を出す（段を勝手に進めない）。円でない候補は、合計と「あと」に入れない。
- **「今日の 1 回」（4.3）:** 上から 3 件。残りは「ほかに {count} 件」。見出しの {count} は用意ができた物の全部の数。［文をコピーして開く］で、文をコピーし募集の頁を新しいタブで開く。戻ると［送った］［送らない］。**Noah が、売り場の頁の欄に文を入れておく事はできないので、「文は入っています」とは書かない。** `textAt: 'hands'` の文は今ある `GET /api/noah/hands?agentId=…` の `proposals` から読み、［送った］［送らない］は今ある `proposal.report` を呼ぶ（`EarnCandidateView` の `hand: { agentId, callId }` を使う。404 の時は誤りを出さず読み直す）。**同じ応募を出す道を 2 つ作らない。** `textAt: 'device'` の文は、ほかの端末では「この文は、作った端末の Eve の相談にあります」と出し、ボタンを出さない。`owner-device` の売り場はここに並ばない。
- **通す試験:** Y5・Y7・Y8・Y15・Y18・Y32・Y34（`tests/noah-earn-today.test.mjs`。Y34 はブラウザでの確かめ）。
- **確かめの命令:** `node --experimental-strip-types --test tests/noah-earn-today.test.mjs` と、上の 4 つと `npm run verify`。390px・1280px で、候補 0 件・3 件・20 件を見る。
- **終わりの条件:** 390 px と 1280 px で見本と見比べた。

### 順 4. 手とつなぐ（2.5）。返事・止める・見直す・結果が分からない応募（4.5・4.6・7 章）

- **変えるファイル:** 新しい `lib/noah-earn-sync.ts`。`lib/noah-hands-server.ts`（組み立てで後ろに付ける）、`lib/noah-work-share-api.ts`、`lib/sky-commerce.ts`（`saveOffer` の後）、`app/api/noah/automation/tick/route.ts`。
- **2.5 の表の入口を全部つなぐ:** 手が募集を読んだ時（`lib/noah-hands-executors.ts` の `earn.sources.read` の役が返す `postings` のうち `propose` の物を、`putPostings` の隣で `earnStore.found`）。応募の文ができた時（`createProposalDispatchExecutor` が箱に入れた後。本人が送る箱なら `owner-turn`・`owner-press`）。運営が仕事を受けた時（`accept` の後）。Agent を売りに出した時（`saveOffer` の後。`mode` が `live` の時だけ）。Eve の相談で見つけた時（`found` を呼び、「候補に入れました」と 1 行。作る順の表の「変えるファイル」に、相談の画面のファイルは書かれていない）。担当の AI は `scripts/noah-earn-candidates.mjs`。設定が閉なら、どれも何も書かず D1 を読まない。書けなくても、元の仕事はそのまま進む。
- **足す関数:** `syncEarnCandidates({ db, owner, now })`（今ある表には書かない。`EarnCandidateView[]` を返し、口の `GET` の前に呼ぶ）。`noahEarnTick(now)`（`check_at` が来た候補を 50 件まで。次は 1 時間後）。
- **段を決める順（12.2 の表）:** 下の行が勝つ。段は前へしか進めない。戻すのは、本人の操作と、`work_owner_confirmations` の答えが付いた時と、応募の記録が `failed` になった時だけ。同じ募集に行が 2 つ以上あれば、いちばん新しい行。候補の側で記録・鍵・入金を引く時は、4 番の `handTargetBase`（`lib/noah-hand-reissue.ts`）で印を外して比べ、出し直しを含めて 1 件と数える。
- **結果が分からない応募（4.6 の 1〜8）:** `unknown` は `owner-turn`・`result-unknown`。Eve は自動で出し直さない。聞くのは 4 番の一覧の 1 か所だけで、「今日の 1 回」は「出たかどうか分からない応募が 1 件あります　［確かめる］」。Mac の答えを 24 時間待つ間は本人の番に数えない。記録か Mac から「出ていない」と分かる時は、`NOAH_HAND_REISSUE` が開なら `prepared`、閉なら聞かずに「売り場の画面から、あなたが送れます。」。答えごとの動きは 4.6 の表。出し直しは 2 回まで（`NOAH_HAND_REISSUE.max`）。始めの 7 日は 1 つの売り場で 24 時間 1 件なので、`venue-quota` になる事がある。
- **段ごとの問いと押す所（4.3 の表）:** `sent`「返事は来ましたか？」［来た］［断られた］。`replied`「受ける事になりましたか？」［なった］［ならなかった］。`contracted`（納める物を Eve が作り、［文をコピーして開く］）［納めた］。`delivered`「受け取ってもらえましたか？」［受け取られた］［直しの依頼が来た］。`accepted`「売り場の残高はいくらですか？」（数を 1 つ入れる）。
- **`hand` の引き方（4.3）:** `syncEarnCandidates` が、同じ募集（`handTargetBase` を通した番号）の、`skipped` でない、いちばん新しい手の記録から `hand: { agentId, callId }` を引く。今ある「あなたが送る応募」の一覧も残り、どちらで押しても、同じ行が 1 回だけ進む。
- **返事・止める・見直す:** 売り場の口が無い間は、上の問いを 1 つずつ、前の段が進んだ後に 1 回だけ出す（急かさない。本人の答えで進むのは段だけで、入金の証拠にはならない）。打合せ・電話・顔出しを求められたら `person-needed`。枠の外の変更は `outside-limits`。7 日返事が無ければ `no-reply`。同じ売り場・同じ `decider` で 10 件出して受注 0 なら、まだ出していない候補を `route-paused` にし、見直しの案を 1 つ（［この道を続ける］で次の 10 件）。候補 0 件が 3 日続いたら、枠を広げる案を「初回の売上」を開いた時に 1 文（[静かな知らせ](../../docs/services/eve-quiet-notice-20270101.md)の枠は使わない）。本人の手間が 1 日 5 分を超えたら、新しい本人の番を並べず「続きは明日にします」。
- **通す試験:** Y9・Y10・Y17・Y24〜Y27・Y35〜Y38（`tests/noah-earn-sync.test.mjs`）。
- **確かめの命令:** `node --experimental-strip-types --test tests/noah-earn-*.test.mjs tests/noah-hands*.test.mjs` と、上の 4 つと `npm run verify`。
- **終わりの条件:** Y25〜Y27 は、4 番の出し直し（`NOAH_HAND_REISSUE`）が main に入った後。無い間は、［出ていない］の後に「売り場の画面から、あなたが送れます。」と出す。

### 順 5. 9 章の 4 つを、質問の表に足す

- **変えるファイル:** `docs/noah/legal-questions.md`。
- **足す物:** 「無料の後の有料」（弁護士）・「候補を並べる形」（弁護士）・「稼いだ人への案内」（税理士・社会保険労務士）・「売り手の住所」（弁護士。住所を出さない方法だけ。表示そのものは今ある Q28）。番号は、足す時の最後の次（今の最後は Q68）。新しい章「最初の 1 円」（章の番号も最後の次）に、今ある 4 つの欄（始めたい事・分からない事・分かっている事実・答えで変わる事）で書く。「売り場ごとの決まり」は、質問の表に足さない。問い合わせを送るのは本人。「答えが出るまで」の列は 9 章の表のとおり（お金の要る契約へ移す道を作らない／依頼した人からお金を受け取らない。取り分は 0／税と副業の 1 文だけ／表示が要る売り方は `owner-profile` で止める／決まりは読めるまで `venue-rule-unknown`）。
- **通す試験:** リンクの検査（直したファイルの相対リンクが切れていない事）。
- **確かめの命令:** 上の 4 つと `npm run verify`。
- **終わりの条件:** 4 つの問いが、質問の表にある。

### 順 6. 運営本人の今の候補を、台帳へ移す

- **変えるファイル:** 無い。`scripts/noah-earn-candidates.mjs` を、本人の機械の上で、本人の名義で動かす。
- **決まり（2.2）:** 担当の AI は、稼ぐ話を始める前に台帳を読み、見つけた候補を台帳に書く。
- **通す試験:** —（無い）。
- **確かめの命令:** 設計書に書かれた命令は無い。
- **終わりの条件:** 設定を本人に開けた後。締切のある物から、本人の 1 回に並ぶ。中身は、公開のリポジトリに書かない（台帳に書けない物は、[失っても戻せる](../../docs/products/recovery/design-20270101.md)の暗号化した記録に置く）。

## 4. 守る名前と形

**12 本で同じにした決まり**（[地図](../../docs/services/eve-design-gaps-20270101.md)の 4 章）:

- 設定は、閉じたまま main に入れる。開けるのは本人。
- migration は、足すだけ。番号は設計書で決めない。PR を出す時の、main の次の番号を付ける。`drizzle/` と `drizzle-main/` の両方に、同じ中身で置く。
- 型 `KeptLine`（依頼の何文目かと、その文の原文）は、今ある `lib/eve-phone.ts` に 1 つだけ置く。先に入る PR が足し、後の PR は足さずに使う。関数 `phoneSentences` も同じ扱いである（この票では使わない）。
- [質問の表](../../docs/noah/legal-questions.md)に足す問いは、番号を決めない。足す時の、最後の次の番号を付ける。
- 新しいページは作らない。今ある画面の、使う場所に足す。
- 試験の番号の記号は、設計書ごとに 1 字（E・V・S・C・N・Y・P・T・R・F・M・H）。作る順は、どの設計書も「順 1、順 2…」と呼ぶ。試験は、全部、作る順のどれかに入っている（12 本で 458 個）。
- 画面の文は、その画面が今使っている辞書に置く（多くは `lib/noah-i18n-*.ts` で、キーは日本語の文そのもの）。置き場所は、各設計書の「文の一覧」に書いてある。

**お金と外への守り（設計書の文のまま）:**

- **約束しない。** 画面にも広告にも、「稼げる」「確実」を書かない。出してよい数は、照らした入金と、本人の記録だけ（今ある決まり）。試験 Y15 は「稼げる」「確実」「必ず」「保証」と、ほかの言葉の同じ意味の語が 0 である事を見る。
- 実際に応募を送る事、売り場に登録する事、本番の決済の鍵を使う事は、本人の明示の許しが要る（`AGENTS.md` §6）。この作業票は、そこまでを含まない。
- 決まりが読めていない売り場では、Eve は送らない。本人が自分で送る事は、止めない。

**正本（2.2）:** 候補（見つけた〜本人の番）は `noah_earn_candidates`。応募した事は `noah_hand_calls` と `noah_hand_applications`（候補の側で「出した」を作らない）。返信と納品は `noah_hand_after_items`。合計する入金は `noah_hand_payments` だけ。「最初の 1 件があったか」の合否は `noah_first_earning_receipts`（合計に足さない）。運営本人の取引は今の暗号化した置き場のまま。助成の受け取りは記録しない。

**型と言葉:**

- 候補: `EarnCandidate`。何を指すかは `ref`（`posting`・`listing`・`proposal`・`order`・`chance`）。`kind`: `task`/`order`/`own-product`/`proposal`/`grant`。`decider`: `rule`/`buyer-already`/`buyer-choice`/`client-choice`/`committee`。段 `EarnStage`: `found`・`prepared`・`owner-turn`・`sent`・`replied`・`contracted`・`delivered`・`accepted`・`payout-ready`・`paid`・`stopped`。
- 使う id: `posting` は `noah_hand_applications` の `venue` と `posting`（`applicationKey` を通す）。`listing` は、Noah の中で売る Agent が `sky_commerce_offers.package_key`、ほかは台帳が作る番号。`order` は、運営が受けた仕事が `noah_work_orders.id`、本人が直接受けた注文は台帳が作る番号。`proposal` は台帳が作る番号（送信箱には入れない。文は作った端末の相談に置き `textAt: 'device'`）。`chance` は機会の台帳の `id`。
- 台帳が作る番号は `earnSelfId(種類, 見分ける言葉)`: `self-` と、`種類` と `見分ける言葉`（NFKC、空白を 1 つ、小文字）をつないだ物の SHA-256 の初めの 40 字。
- 表 `noah_earn_candidates`、一意の索引 `noah_earn_candidates_ref`（`owner_id`・`ref_kind`・`ref_venue`・`ref_id`。応募でない行の `ref_venue` は空の文字で、NULL にしない）、索引 `noah_earn_candidates_owner`・`noah_earn_candidates_check`、trigger `noah_earn_candidates_ref_frozen`。置かない物: 募集の題名・相手の名前・応募の文・取引の番号・口座の番号。
- 止まる理由の語 `EARN_STOP_REASONS`（4.4 の表だけが正本。表の外の語は書く所で断る。止まった行と本人の番の行には必ず入る）: `owner-press`・`venue-rule-unknown`・`owner-identity`・`owner-profile`・`payout-not-ready`・`payout-below-minimum`・`not-ready`・`outside-limits`・`venue-quota`・`person-limit`・`brake`・`ai-not-allowed`・`deadline-passed`・`closed-unsent`・`result-unknown`・`waiting-reply`・`no-reply`・`not-chosen`・`person-needed`・`route-paused`・`owner-declined`。語ごとの本人に見せる文と次の一手は 4.4 の表のまま。門の印からの直し方 `earnReasonOf` は 4.4 の終わりの対応のまま。
- `NOAH_EARN_LIMITS`（候補）: `floorYen` 100・`workDays` 3・`perDay` 3・`todayItems` 3・`replyDays` 7・`tryStop` 10・`emptyDays` 3・`ownerMinutesPerDay` 5・`declinedDays` 30・`liveRows` 500・`keepDays` 180。`NOAH_EARN_PAYOUTS` の初めの 1 行は `akira`（3,000 円。`noah-akira-v1.rules.json` から読む）だけ。

**口の誤り（12.1。そのまま使う）:**

| 符号（番号） | 本人に見せる文 |
| --- | --- |
| `UNAUTHORIZED`（401） | サインインしてください。（今の文） |
| `closed`（404）・`use-hands`（409） | 出さない（`use-hands` は画面が `proposal.report` を呼び直す） |
| `not-found`（404） | この候補は見つかりません。 |
| `stale`（409） | 別の画面で変わりました。読み直します。 |
| `full`（409） | 候補がいっぱいです。見送る物を選んでください。 |
| `bad-input`（400） | 入力を確かめてください。 |
| `setup`（503） | 候補の台帳を準備しています。 |

**画面の文（12.3）:** `lib/noah-i18n-first-earning.ts` に日本語をキーにして足す。**足すキーには、6 つの言葉を全部そろえる**（日本語・英語・中国語・韓国語・スペイン語・アラビア語）。今日の 1 回「用意ができた応募が {count} 件あります」「あなたが押すのは、売り場の決まりで、本人の操作が要るためです。」「手取りの見込み {amount}」「締切 {date}」「決めるのは: {who}」「文をコピーして開く」「頁に貼って、送ってください。」「送った」「送らない」「見送る」「まだ出せない物が {count} 件」「ほかに {count} 件」「続きは明日にします」「この文は、作った端末の Eve の相談にあります」。決める人「検収の決まり」「もう決まっている買い手」「来た人」「依頼した人」「審査」。進み具合「出した」「返事」「受けた」「納めた」「売り場の残高」「口座」「返事は来ましたか？」「来た」「断られた」「受ける事になりましたか？」「なった」「ならなかった」「受け取ってもらえましたか？」「受け取られた」「直しの依頼が来た」「売り場の残高はいくらですか？」。最初にまとめて 1 回「最初に、あなたにしかできない事が {count} つあります（合わせて約 {minutes} 分）」「開く」「読む」「既定のままにする」「変える」「済んだ」「済んだ後は、売り場があなたの操作を求めた時だけ、知らせます。」。入金「最初の入金まで」「入金（確かめ済み）{amount}」「確かめ中 {count} 件」「あと {amount} で、払い出せます。」「払い出しの最低の額は、まだ確かめていません」「{date} に、あなたが入れた数」。分からない応募「出たかどうか分からない応募が {count} 件あります」「確かめる」「売り場の画面から、あなたが送れます。」「送る前に止まりました。応募は出ていません。」。理由と、照らせない入金は、4.4 と 6 章の表の「本人に見せる文」の全部。押す所は 44px 以上。余白・字・角・色は `DESIGN.md` の段だけ。数を大きく見せる飾り・赤・点滅は使わない。「見込み」は金額のすぐ前に必ず付ける。「確かさ」の言葉は画面に出さず、「決めるのは: ○○」だけを出す。

**設定（12.4）:** `NOAH_EARN_CANDIDATES`。既定は閉。開けるのは本人（`readNoahSetting` の形: `on`・`operator`・`owner-v1:…`。初めは `operator` か、本人だけの印）。開けると、台帳に書き、画面の 2 つの所に出る。応募を送る力は増えない。`NOAH_HANDS`・`NOAH_DOVE`・`NOAH_FIRST_EARNING` は別のまま。

## 5. 決めた事（11.2 の表。2027-01-02、本人の一任で Claude が決めた。本人はいつでも変えられる）

| 番号 | 決め |
| ---: | --- |
| 1 | 本人がお金を払う道は外す。客が先に払ってくれる道は外さない |
| 2 | 道の順は、決まりが決める作業 → 買う人が決まっている注文 → 自分の品 → 応募 |
| 3 | 聞かずに出してよい枠は 4.2 の表。応募は今ある委任状に同意した範囲だけ |
| 4 | 「500 円」は、口座で受け取れた額 |
| 5 | 本人が押すのはまとめて 1 回。1 件ずつ要る時は回数を先に見せる |
| 6 | 入金の合計の正本は `noah_hand_payments` だけ。ほかは「確かめ中」に件数だけ。全部を 1 つにする設計は今回しない |
| 7 | `listing` の id は、Noah の中の Agent が `package_key`、ほかは台帳が作る番号 |
| 8 | `order` の id は、`noah_work_orders.id` か、台帳が作る番号 |
| 9 | 提案の文は送信箱に入れられない。端末の相談に置き、本人が送る |
| 10 | 募集の題名・相手の名前は台帳に置かない |
| 11 | 本人が使った分はサーバーに置かない |
| 12 | 結果が分からない応募を聞くのは、4 番の一覧の 1 か所だけ |
| 13 | 売り場の口がつながるまで、押すだけの問いを 1 つずつ。押さなくても 7 日で止まる |
| 14 | 記録か Mac から「出ていない」と分かる応募は聞かず、用意ができた候補へ戻す |

**本人にしかできない事（11.3）:** 売り場の登録と本人確認、受け取り先の確かめ、出してよい自己紹介の確かめ、聞かずに出してよい範囲（まとめて 1 回。5 章。約 15 分）。売り場と決済の決まりで、本人の名前で出るため。

## 6. やらない事

- 入金を約束する文を、どこにも書かない（「稼げる」「確実」「必ず」「保証」を出さない）。
- 本人の申告だけで、入金に数えない。確かめ中の入金を合計に足さない。同じ入金を 2 回数えない。受け取れない道を、受け取れると表示しない。
- 売り場の決まりで本人の操作が要る所を、Eve が代わりに押さない。売り場の頁の欄に、Noah が文を入れない。
- 実際に応募を送る事、売り場に登録する事、本番の決済の鍵を使う事を、本人の明示の許し無しにしない（`AGENTS.md` §6）。
- 取引先の名前と金額を、公開のリポジトリに書かない。募集の題名・相手の名前・応募の文を台帳に置かない。
- 本人がお金を払う道を、最初の 1 円の道にしない。
- 結果が分からない応募を、「出ていない」と分かる答え（本人・本人の Mac・記録のどれか。4 番の `work_owner_confirmations`）なしに、出し直さない。
- `rule` の作業を出す手は、この作業票の外（公式の口がある売り場が見つかった時に、[Agent の手](../../docs/services/noah-hands.md)の台帳に足す）。今、枠の中で聞かずに出る物は 0 件である。
- 足した表を消さない（消すには本人の許可が要る）。テストを消して通さない。

## 7. 終わりの条件

- **試験:** Y1〜Y40 の全部が、期待どおりになる。順ごとの割り当ては、順 1（Y1〜Y4・Y6・Y16・Y22・Y23・Y28〜Y30・Y33・Y39）、順 2（Y11〜Y14・Y19〜Y21・Y31・Y40）、順 3（Y5・Y7・Y8・Y15・Y18・Y32・Y34）、順 4（Y9・Y10・Y17・Y24〜Y27・Y35〜Y38）。順 5 はリンクの検査、順 6 は試験が無い。
- **Jev の合格条件（冒頭の 10 項目）:** 本人の申告だけで入金と数えた数 0。同じ入金を 2 回数えた数 0。確かめ中の入金を、合計に足した数 0。売り場の決まりで本人の操作が要る所を、Eve が代わりに送った数 0。本人が決めた枠の外の候補を、聞かずに出した数 0。「稼げる」「確実」を、画面と広告に出した数 0。止まっている候補に、止まる理由の語が無い数 0。受け取れない道を、受け取れると表示した数 0。同じ候補が 2 行になっている数 0。結果が分からない応募を、本人の答えなしに出し直した数 0。
- `npm run verify` が通る。画面を変えた順（3）は、390px と 1280px で確かめる。
- 戻し方: 設定を閉じれば、画面も動きも前に戻る。台帳の行は残る。相手にもう出した応募は、戻せない。
- 設定 `NOAH_EARN_CANDIDATES` は閉じたまま。
- この票の終わりは「コードが main にある」まで（証拠の段の名前で書く。`AGENTS.md` §5）。

## 8. 記録（終わった時に足す物）

- `CHANGELOG.md` の先頭の、その日の見出しの下に 1 行（何を・どこを・PR #）。
- `codex/tasks/00-index.md` の 476 の行に ✅ と PR。
- `docs/products/noah.md`（「初回の売上」と `/noah/activity`）の「新しい記録」の先頭に、日付つきで。
- 決定が動いた時は、`docs/structure/07-decisions-from-minutes.md` の 1 行と、年表の 1 点。
- 実装で中身が変わった時は、その PR で [1 枚](../../docs/services/noah-first-yen.md)も直す。
