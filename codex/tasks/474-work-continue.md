# 474 — 続きから頼める

依頼の版・取消・結果が分からない操作・端末の交代を、どの入口でも同じにする。

作成: 2027-01-01（Claude。2027-01-02 仕上げ）。実装する人: Codex。もとの言葉: 本人の依頼（2026-12-31〜2027-01-01 の Telegram の依頼、2027-01-01 の取消の依頼、2027-01-01 18:55 の指示）。状態: **未着手。コードは無い（証拠の段 0。設計した）。**

設計の正本: [続きから頼める](../../docs/services/work-continue-20270101.md)。1 枚: [work-continue.md](../../docs/services/work-continue.md)。入口: [穴の地図](../../docs/services/eve-design-gaps-20270101.md)の 4 番。下の「○ 章」は、設計書の章の番号である。

**設定は閉じたまま作る。開けるのは本人。** 数字は全部「候補」で、変えるのは本人。

## 0. 何を作るか

頼んだ後の「2 番はやめて」を、コードが必ずその 1 つだけ正しく変える。外へ出たか分からない操作は 1 つの一覧にし、聞かずに確かめられる物は自動で確かめ、残りは本人の 1 回で決める。端末や入口が替わっても、同じ仕事の続きから進む。

減らす手間は、[手間の通帳](../../docs/services/eve-effort-ledger-20270101.md)の「伝える」「直す」「探す」の 3 つである。

## 1. 先に読む物（この順）

1. 設計書の冒頭の 10 項目と、0 章（今の状態。main `fa2cf9b63` で確かめた事）。
2. 10 章（作る順と、決めた事）。
3. 順ごとの章。順 1: 7 章と 6 章。順 2: 2.2・2.3。順 3: 2.1・2.4・2.5。順 4: 1 章・4.3・4.5。順 5: 4.4・4.6。順 6: 5 章。順 7: 6 章の 2〜4 と合図の表。
4. 9 章（試験 C1〜C66）、11 章（設定と数）、12 章（理由の符号と文）。
5. 試験を書く前に [エージェントエンジニアリングのルール](../../docs/services/agent-engineering-rules.md)。画面を作る前に [DESIGN.md](../../DESIGN.md) と [参照ライブラリ](../../design/references/README.md)。

## 2. 先に要る物

- 順 1 は、何も待たない。[PR #626](https://github.com/iceiceice999/rock/pull/626)（Telegram の相談を自分の端末で処理する）と [PR #625](https://github.com/iceiceice999/rock/pull/625) は、main に入っている。順 1 は検算を待たない。
- [穴の地図](../../docs/services/eve-design-gaps-20270101.md)の 5 章の順では、依頼の版（順 2 以後）は、[作業票 472（検算）](472-jev-recompute.md)の後に作る。
- [PR #594](https://github.com/iceiceice999/rock/pull/594)（下書きのまま開いている）の直しは、順 2 へ合流させる。
- [作業票 473（保存した手順）](473-eve-saved-steps.md)が先に `lib/work-change.ts` を作っていた時は、`applyChange` の `EDIT` だけが入っている。同じ名前・同じ型のまま、残りを足す。
- 順の中の前後: 順 3 は順 2 の後。順 5 は順 4 の後。順 6 は順 3 の後。順 7 は順 1・3・4 の後。

## 3. やる事（設計書の 10 章の作る順と同じ番号）

**1 つずつ main に入れる。設定は閉じたまま入れる。** どの PR でも、最後に `npm run typecheck` と `npm run verify` を通す。画面を変えた時は `npm run noah:design:check` と、390px・1280px の確かめも付ける。仕事の台帳に触る変更なので、PR の前に、下の「継続と検収の試験」を回し、結果を PR に付ける（順 3 と順 6 は、台帳に直に触る）。

```bash
node --experimental-strip-types --test --test-concurrency=2 tests/{noah-package-run,jev-noah-package,noah-patrol,eve-language-parallel,eve-language-amc,eve-agent-engineering-order}.test.mjs
```

### 順 1. Telegram の直し（7 章と、6 章の `/cancel`・`/stop`）

- **変えるファイル:** `lib/eve-telegram.ts`・`lib/eve-telegram-dialog.ts`・`lib/eve-telegram-consult.ts`・`lib/eve-telegram-content.ts`・`lib/eve-telegram-server.ts`。新しい `lib/eve-telegram-late.ts` と `app/api/eve/telegram/late/route.ts`。`services/noah-cloud-agents/eve-chat.mjs`・`services/noah-cloud-agents/worker.mjs`。
- **足す型と関数:**
  - `telegramLateApi`（`lib/eve-telegram-late.ts`）。本文は 64 KiB まで。`parseEveChatReply` で形を確かめ、封を開き、同じ `job` の行が `thinking` か `late` の時だけ、1 つの条件つきの UPDATE で `editing` へ進める。進めた方だけが `deliver` で札を書き換え、`drain` で次へ進む。違う時は 409。
  - `telegramLateAnswer(seq, saved, text)`（`lib/eve-telegram-dialog.ts`。手本は `telegramDeviceAnswer`）。
  - `TelegramConsult` の終わりの引数 `late?: { ticket: string; afterMs: number }`。封は `noahCloudReceipt`（`lib/noah-cloud-receipt.ts`）で `processTurn` が作り、`createTelegramConsult` が本文の `late: { ticket, afterMs: 19000 }` にする。封を作る部品（`deps.ticket?`）が無い時は、`late` を送らない。
  - `TelegramConsultError` の `late: true` と `uncertain`。行の新しい段 `late`。定数 `TELEGRAM_LATE_MS`（60 秒。候補）。
  - `giveUp(行)` と `cancelRunning(link)`。
- **直し方（番号は 7 章の 5 つ）:**
  1. クラウドを呼ぶ直前に、`thinking` の行へ `result`・`thread`・`expires_ms` を書く。`result` は `{ text: '', context: { sources, history, pending: { question, until, why: 'uncertain' } } }` を暗号にした物。19 秒で諦めたら、行を `late` にし、`lease_ms` を 60 秒後にして、札を「まだ作っています…」にする（条件は `phase='thinking'`）。質問は消さない。`withEveLease` は、作り終える時間が `afterMs` より 2 秒手前を超えていたら、`https://avoado.si/api/eve/telegram/late` へ `{ ticket, reply }` を送る（鍵は `NOAH_CLOUD_KEY`。中身は保存しない）。60 秒たっても届かない時は `giveUp`。相談の期限を過ぎて行を `lost` にする時は、`result` と `thread` を空に戻す。
  2. `uncertain` は、通信の失敗・500 番台・形の合わない返事に付ける。その時だけ、質問を `context.pending`（印 `why: 'uncertain'`）に残し、7 章の文と押す所（中の印は今ある `retry`・`local`・`cancel`）を出す。`why` が `uncertain` の間の、ふつうの 1 通は断らず、`pending` を外して新しい質問にする。ふつうの `Error` の時は、押す所を出さない。
  3. `giveUp` は、`result` を 2 の文と押す所に書き直し、1 回だけ書き換えを試す。失敗したら新しい 1 通を送り、その番号を `reply_id` に入れて `done`。それも失敗したら `lost` にして次へ進む。`result` が無い行は「処理が途中で止まりました。最新の返事から、もう一度選んでください。」。`drain` の例外は、その行だけで受ける。
  4. 最初の 1 通は、自動で送り直さない。`processTurn` の最初の `bot.send` の失敗と、`drain` の `sending` → `lost` の両方で、`input` を消さない。本人が次に送った時に、`accept` が、同じ連携の、`reply_id` の無い、`input` のある `lost` の行を `queued` に戻す。戻すのは、今の受信の行が新しく入った時だけ（`INSERT OR IGNORE` の変わった行が 1）。今の 1 通が合図（`/new`・`/cloud`・`/local`・`/pool`・`/last`・`/help`・`/usage`）の時は戻さない。`/cancel` の時は、残した `input` を消す。
  5. `NoahCloudBudget` の受付で、件数の上限と、同時に動く数の上限を分ける。本人の件数は `NOAH_CLOUD_OWNER_OUT_TEXT`、全体の件数は `NOAH_CLOUD_ALL_OUT_TEXT`。混雑は今の文のまま。画面の側は変えない。
- **`/cancel`（6 章）:** `webhook` が、列に入れる前に `cancelRunning(link)` を呼ぶ。`phase` が `thinking` か `late` の行を、1 つの UPDATE で `phase='done', input=NULL, result=NULL, thread=NULL, lease_ms=0` にし、取れた時だけ札を「止めました」に書き換えて `drain` を呼ぶ。`editing` の行は止めない。動いている物が無い時は、今のまま列に入れる。
- **`/stop`（6 章）:** 札は書き換えない。`links.remove` の前に `thinking`・`late`・`queued` の行があるかを読み、あった時だけ、解除の 1 通の終わりに「作りかけの返事は、届きません。」を足す。
- **通す試験:** C20〜C23・C45〜C47・C49・C54〜C57（新しい `tests/eve-telegram-late.test.mjs`）。今ある `tests/eve-telegram*.test.mjs` は、1 字も変えずに全部通す。
- **確かめの命令:** `node --experimental-strip-types --test tests/eve-telegram*.test.mjs`、`npm run typecheck`、`npm run verify`。
- **終わりの条件:** 2 つの PR に分ける。先に 2〜5 番と受け口、後に 1 番のクラウドの側。受け口が本番にある事を確かめてから、クラウドを配る。新しい設定は作らない。今ある `EVE_TELEGRAM` が開いている人にだけ効く。

### 順 2. 依頼の版の、純粋な関数の全部（2.1〜2.4）

- **変えるファイル:** 新しい `lib/work-change.ts`（純粋。通信なし）。`lib/workflow.ts`（`WorkError` に、あっても無くてもよい `code` を足すだけ。`nextRequest` が投げる符号のため）。`lib/eve-phone.ts`（`KeptLine` が無ければ足す）。
- **足す型と関数:** 型 `RequestItem`・`ChangeOp`・`WorkRequest`（2.1）・`WorkChange`（`{ baseVersion, ops, from? }`。2.5）。`requestFromJob(job)` → `Promise<WorkRequest>`。`applyChange(items, ops)` → `{ items, changed, empty }`。`nextRequest(request, change, at)` → `Promise<WorkRequest | 'same'>`（上限を超えたら `work_change_bad`・`work_change_full` を投げる）。`impactOf(before, after, steps)` → 工程ごとの `'keep'`・`'recheck'`・`'stop'`。`readChangeWords(text, items)` → `{ ops: ChangeOp[], choose?: number[] }` か `null`。上限 `WORK_CHANGE_LIMITS`（`{ text: 400, items: 30, itemChars: 1000, ops: 10, history: 50, late: 20, lateChars: 2000, tries: 3 }`）。
- **決まり:** 2.2 の操作の表のとおりに計算する。2.3 の言い方の表を、上から順に読む（先に NFKC でそろえ、空白・終わりの句点・頭の「やっぱり」「やっぱ」「では」を取る）。**対象が分からない時は、何も消さない。** 合う項目が 0 個か 2 個以上の時は、行を並べて選んでもらう。今ある `explicitChange`（`toolkits/eve-local-noah/dialogue.mjs`）の決まりを写し、「未定」の型と、つないだ 2〜3 個の型を足す。最初の版の分け方（2.1 の 1〜5）を `requestFromJob` に入れる。`impactOf` は 2.4 の 1〜5 のとおり（組み合わせの仕事は今ある `reviseComposition` が決め、`impactOf` を使わない）。字の上限を見るのは `nextRequest`（`applyChange` は長さを見ない）。
- **通す試験:** C1〜C9・C40〜C42（新しい `tests/work-change.test.mjs`）。
- **確かめの命令:** `node --experimental-strip-types --test tests/work-change.test.mjs`、`npm run typecheck`、`npm run verify`。
- **終わりの条件:** 通信とモデルに頼らない。PR #594 の直しは、ここへ合流させる（条件と禁止を原文のまま別に持つ形。[端末内 Eve の一本化](../../docs/services/eve-on-device-one-20270101.md)の 4 章）。合流の後に、#594 を閉じるかを PR の本文に書く。

### 順 3. 版を仕事に持たせる所と、版の変更を書く入口（2.5）。順 2 の後

純粋な関数は、順 2 の物を使う。

- **変えるファイル:** `lib/workflow.ts`（`WorkJob` に `request?`）。新しい `lib/work-change-server.ts`。`app/api/work-jobs/route.ts`（`PATCH` と `failure`）。`components/noah-task-detail.tsx`（行ごとの［やめる］［待つ］［戻す］）。新しい文の辞書 `lib/noah-i18n-work-continue.ts` と、それを読む `lib/noah-i18n.ts`。`.env.example`（`EVE_WORK_CONTINUE`）。
- **足す型と関数:** `WorkJob.request?: WorkRequest`。`applyWorkChange(owner, jobId, change, deps)` → `{ job }` か `{ code, job }`（`deps` は `{ store: workStore, now, open, from }`）。`failure` は、`WorkError` に `code` があれば返す。
- **`PATCH` の本文は 3 つの形だけ:** `{ jobId, revision, command, requestVersion?, result?, holder? }`／`{ jobId, change }`／`{ jobId, take }`。2 つを混ぜた本文は 400（`work_change_mixed`）。`change`・`requestVersion`・`result` を受けるのは、この順から。`holder` と `take` を受けるのは順 6 からで、順 6 が入るまで、今の `objectInput` が知らない欄として断る。`requestVersion` が今の依頼の版より小さい時だけ、断らずに `request.late` へ入れ、200 と `late: true` を返す。この確かめは `revision` の確かめより先にする。`late` の `sha256` は、`command` から `id` を除いた JSON と `result.text` を改行でつないだ物。同じ物は足さない。`result.text` は 2,000 字まで（超えたら `work_change_bad`）。
- **`applyWorkChange` の手順（2.5 の 1〜7）:** ① 設定が閉なら `work_change_closed`。② 仕事が無ければ 404。専用の画面がある仕事は `work_change_unsupported`、終わった仕事は `work_change_finished`。③ `request` が無ければ `requestFromJob`。④ `baseVersion` が違えば、何も変えず `work_change_stale`（409）と今の仕事。⑤ `nextRequest`。中身が同じなら版を進めず 200。⑥ `impactOf` で工程を直し、`revision` を 1 進めて `store.update(owner, next, job.revision)`。⑦ 0 件なら読み直して 2 から。3 回負けたら `work_change_busy`。
- **版が進んだ時（2.4）:** 組み合わせの仕事は、今ある `reviseComposition` が決める。`recheck` の工程は `steps[].passed` を偽に戻し、`review` は `active` に戻す。やめた行の動いている工程には、止める合図を出す。前の版の許しと予算は広げない。
- **通す試験:** C10・C11・C19・C24〜C27・C30・C43・C62・C63（新しい `tests/work-change-server.test.mjs`。C24 は `tests/work-job-view.test.mjs` に足す）。
- **確かめの命令:** 上の「継続と検収の試験」、`npm run test:api`、`npm run typecheck`、`npm run noah:design:check`、`npm run verify`。390px・1280px を確かめる。
- **終わりの条件:** 順 2 の後。設定 `EVE_WORK_CONTINUE` は閉。本人に開けてもらうのは、順 5 が main に入った後（一覧の答えの先が、そろうため）。表も列も足さない（`request` は `work_jobs` の `payload` の中）。

### 順 4. `continueView`、答えの表、本人の一覧（1 章・4.3・4.5）

- **変えるファイル:** 新しい `lib/work-continue-view.ts`・`lib/work-confirmations.ts`・`lib/work-unsettled.ts`・`app/api/noah/unsettled/route.ts`・`components/noah-unsettled.tsx`。`components/noah-work-page.tsx`。`lib/noah-work-view.ts`・`lib/noah-ask-store.ts`・`lib/noah-ask.ts`（`called`）。`lib/eve-voice-work.ts`（1 語）。`components/eve-browser-work.tsx`・`toolkits/eve-local-noah/site.mjs`（`stateLocal`）。`lib/noah-i18n-work-continue.ts`。migration `<次の番号>_work_owner_confirmations.sql`（`drizzle/` と `drizzle-main/` の両方）と、下の「一緒に直す物」。
- **足す型と関数:** `ContinueRoute`・`ContinueView`・`continueView(経路, 記録)`（純粋）。`addConfirmation(db, { ownerId, route, recordId, answer, again, source, now })`・`latestConfirmations(db, owner, route, ids)`（表が無い時は「無い」）。型 `UnsettledItem`（4.5）。`GET /api/noah/unsettled` → `{ open, ownerScope, items }`、`POST` → `{ route, recordId, answer: 'appeared' | 'absent' | 'absent-again' | 'unsure' }` を受けて新しい一覧。本人の確かめは `/api/noah/hands` と同じ（`origin`・`OWNER_SCOPE_HEADER`・JSON だけ）。`noahAskView(row, open)`。`stateLocal(scope, id)` → `'running' | 'saved' | 'interrupted' | null`（読むだけ）。
- **状態の語（1 章の表）:** `noahWorkState` の中で `continueView('ask', …)` を呼ぶ。語が変わるのは、`unknown` と、相手を呼んだ後の `stopped` の 2 つだけ。相手を呼んだかは、`noahAskView` が返す物に足す `called`（`tool_calls` が 1 以上か）で見る。**`called` を足すのは、`EVE_WORK_CONTINUE` がその人に開いている時だけ**で、呼ぶ側の `lib/noah-ask.ts` が `open` を渡す。`noahWorkState` は、`called` の欄が無ければ、今の語をそのまま返す（3 つの画面の部品は変えない）。
- **設定に関係なく変わる 2 つ:** `lib/eve-voice-work.ts` の `voiceJobLabels` の `unconfirmed` の 1 語を「結果を確認中」に替える（`components/eve-voice-jobs.tsx` は変えない）。端末の中の仕事は、中断した物に「途中で止まりました」を付け、開く押す所を出さない。
- **この順の答え:** ［出ている］［出ていない］［わからない］は、答えを残し、一覧から外すだけである。［出ていない。もう一度出す］は出さず、`absent-again` を送られたら 400 を返す。返信と納品も、答えを残すだけ。出し直しと、「あなたが送る」一覧へ回す事は、順 5 が入ってから動く。
- **一覧の決まり（4.5）:** `/noah/activity` のいちばん上（`NoahWorldImpact` の前。`results` でない時だけ）。0 件と設定が閉の時は、HTML に何も足さない。1 件に押すのは 1 回。Mac を待つのは、箱が `expired` で `taken_at` があり、`unknown` になって 24 時間以内の時だけ。箱が `done` の時と、Mac が「分からない」と言った時は、すぐ聞く。外へ渡していないと記録から分かる応募は、出さない（`NOAH_HAND_REISSUE` が閉でも、`confirmNotBoxed` がまだ無くても、聞かない）。読む所（7 つの経路と条件）は 4.5 の箇条のとおり。どれも `owner` で絞る。表が無い経路は空にする。30 日以内を古い順に 20 件まで。今ある表の語は変えない。お金の予約は離さない。
- **一緒に直す物:** `drizzle/meta/_journal.json` と `drizzle-main/meta/_journal.json`（`when` は、今の最後の値より大きくする）、`db/schema.ts`、`data/database-status.json`、`tests/database-status.test.mjs` と `tests/migration-union.test.mjs` の一覧（今ある行は変えない）。SQL は 4.4 の全文を、1 字も変えずに置く。番号は、PR を出す時の main の最後の次。
- **通す試験:** C13・C33・C35・C36・C38・C39・C59〜C61（新しい `tests/work-continue-view.test.mjs`・`tests/work-confirmations.test.mjs`・`tests/noah-unsettled-ui.test.mjs`）。
- **確かめの命令:** `npm run schema:check`、`npm run database:check`、`npm run test:eve-local-noah`、`npm run noah:design:check`、`npm run typecheck`、`npm run verify`。390px・1280px を確かめる。
- **終わりの条件:** `npm run schema:check`・`npm run database:check` と `npm run test:eve-local-noah` が通る。本番の D1 へは `AGENTS.md` §6 の「足す migration」の 4 つの条件で当てる。その都度の許可は要らない。当てても、設定は閉じたまま。

### 順 5. 応募の出し直しと、「もう一度」の決まり（4.4・4.6）。順 4 の後

- **変えるファイル:** 4.4 の表のファイル（新しい `lib/noah-hand-reissue.ts`。`lib/work-confirmations.ts`・`lib/noah-hands-runner.ts`・`lib/noah-hands-store.ts`・`lib/noah-hands-after-store.ts`・`lib/noah-hands-dispatch.ts`・`lib/noah-hands-api.ts`・`lib/noah-hands-server.ts`・`lib/noah-hands-after.ts`・`lib/noah-hands-after-api.ts`・`components/noah-hands-after.tsx`）。`lib/work-unsettled.ts`・`components/noah-unsettled.tsx`（`absent-again` を受ける・押す所を出す）。`lib/noah-i18n-hands-after.ts`（`owner_absent` の文）。`lib/noah-i18n-work-continue.ts`。`.env.example`（`NOAH_HAND_REISSUE`）。`lib/noah-package-run-api.ts`・`components/noah-package-run.tsx`。`toolkits/noah-coconala/dove.mjs`。
- **足す型と関数:**
  - `lib/noah-hand-reissue.ts`: 定数 `HAND_REISSUE`（`{ mark: '~r', max: 2, hands: ['earn.proposal.send'] }`。**設定 `NOAH_HAND_REISSUE` とは別の物。2 つを混ぜない**）、`handReissueKey(targetKey, n)`、`handTargetBase(targetKey)`（**印を外す関数は、これ 1 つだけ**）、`handIssueTarget(db, owner, hand, target)` → `{ targetKey, previous, reissueOf }`、`confirmNotBoxed(db, owner, now)`、`reissueReady(db, owner, agentId)`。
  - `NoahHandsRunnerDeps` の `reissue?: { confirm, ready, issue }`（型は 4.4 のコードのとおり）。`HandExecutor` の `viaBox?: true`。
  - 理由の印 `owner_absent` を、`AfterWhy` と `AFTER_WHYS`、`WHY_GROUP`（組は `failed`）、`WHY_TEXT` の 4 か所に足す。
  - `take(device, now, registered, { reissue: boolean })`。`job` に `reissueOf?: string`。
- **出し直しの決まり（4.4 の手順 1〜8）:** 出し直せるのは応募（`earn.proposal.send`）だけ。元の行は `unknown` のまま残し、新しい行を足す。`prepare` の順は `staleToUnknown` → `reissue.confirm` → `reissue.ready`。`act` は `handTarget` の後に `reissue.issue` を呼び、返った鍵を使う。`claim` は、守りの trigger の誤り（`reissue needs an unused confirmation`）を受けたら、投げずに `false`（理由は `already`）。**どの門も、出し直しだからといって、ゆるめない。** 返信・納品は、`toOwner(callId, ['unknown'], 'owner_absent')` で「あなたが送る」一覧へ回す。文がもう無い時は、「文は残っていません。相手の画面で、書いて送ってください。」と出す。登録は今のまま。`take` と `ownerWaiting` は、1 つ前の行のいちばん新しい答えが `appeared` なら、渡さず・並べず、`waiting` の行を `close` で `failed` にする。`take` の UPDATE の条件にも同じ物を入れる。本人と Agent に見せる `target` は `handTargetBase` を通し、印を見せない。`proposalSent` は、元の鍵と `~r1`・`~r2` のどれかが `sent` なら真（設定に関係なく）。`report` は、行がもう `unknown` の時、箱が `expired` の行だけに、遅れた答えを `device` で足す。
- **Mac の道具（`dove.mjs`）:** `take` と `report` に見出し `X-Noah-Dove: 2`。受け取ったら、送る前（`dove-pending.json` を書き、STOP を見た後、`store.run` の前）に、`reissueOf` の控えを見る。`unknown` なら `reconcile(reissueOf, 'not-sent')` の後に送る（投げたら送らず `failed`）。`completed`・`owner_confirmed` なら送らず、先に `dove-pending.json` を `{ callId, result: 'sent' }` に書き直してから「送った」と報告。無い・`blocked` はそのまま送る。`preparing`・`sending` は送らず `failed`。`doveOnce` の初めで `result` があれば、`settled` より先にそれを報告する。サーバーは、見出しの無い道具には `source` が `owner` の出し直しを渡さない。
- **「もう一度」（4.6）:** `lib/noah-package-run-api.ts` の `retry` で、最後の回が `unknown` か、相手を呼んだ後の `stopped` の時は、本文に `separate: true` が無ければ 409（`outcome_unsettled`）。画面はその時だけ「別の依頼として送る（前の分が届いていたら、2 回になります）」を出す。答えが `absent` の時は、`separate` が無くても通す。**この決まりが効くのは、`EVE_WORK_CONTINUE` が開いている人だけ。** 閉じている人には、409 も新しい押す所も出さず、今の「もう一度」がそのまま動く。`separate` の欄も、開いている人の本文だけで受ける。
- **通す試験:** C12・C14〜C16・C28・C29・C31・C32・C34・C37・C44・C50〜C53・C58（新しい `tests/noah-hand-reissue.test.mjs` と、`toolkits/noah-coconala/test/` に 1 本）。今ある `tests/noah-hand*.test.mjs` は、変えずに全部通す。
- **確かめの命令:** `node --experimental-strip-types --test tests/noah-hand*.test.mjs`、`npm run test:noah-coconala`、`npm run noah:design:check`、`npm run typecheck`、`npm run verify`。390px・1280px を確かめる。
- **終わりの条件:** 順 4 の後。設定 `NOAH_HAND_REISSUE` は閉。本人の Mac の道具を新しくするのは Codex（本人の操作は要らない）。新しくした後に、設定を開けてよい（開けるのは本人）。

### 順 6. `work_holders` と交代（5 章）。順 3 の後

- **変えるファイル:** 新しい `lib/work-holder.ts`・`lib/work-device.ts`。`app/api/work-jobs/route.ts`、`components/noah-task-detail.tsx`。migration `<次の番号>_work_holders.sql`（`drizzle/` と `drizzle-main/` の両方）と、順 4 と同じ「一緒に直す物」。`lib/noah-i18n-work-continue.ts`。
- **足す型と関数:** `holderOf(db, owner, jobId)` → 担当か `null`。`takeHolder(db, { owner, jobId, holder, kind, expect: { holder, generation } | null, baseVersion, now })` → `'taken'` か `'moved'`。`workDeviceId()`（`localStorage` の `work-device-v1`）。`PATCH` の `holder: { id, generation }` と `take: { id, kind, expect, baseVersion }` を、この順から受ける。
- **決まり（5 章の 1〜6）:** 交代は本人の操作だけ。持ち主・依頼の版・今の担当・世代が全部合う時に、1 回の条件つきの更新で進める。担当の行が無い仕事は、最初に押した端末が世代 1。古い世代の書き込みは上書きしない（`work_holder_stale`）。中身の照合値が同じなら 200。違う時は `request.late` に `old-holder` で残し、「2 つの案」として本人が選ぶ。端末だけの相談の履歴・ファイル・鍵は運ばない。アカウントに預けていない仕事は対象外（［アカウントに預ける］を押す）。画面は `NoahRunLine` のすぐ下。担当が自分の時と行が無い時は出さない。
- **通す試験:** C17・C18・C48・C64（新しい `tests/work-holder.test.mjs`）。
- **確かめの命令:** `npm run schema:check`、`npm run database:check`、上の「継続と検収の試験」、`npm run noah:design:check`、`npm run typecheck`、`npm run verify`。390px・1280px を確かめる。
- **終わりの条件:** 順 3 の後。本番の D1 へは `AGENTS.md` §6 の 4 つの条件で当てる。

### 順 7. Telegram の `/work` の札と、発言の書き直し（6 章の残り）。順 1・3・4 の後

- **変えるファイル:** `lib/eve-telegram.ts`。`lib/eve-telegram-dialog.ts`（`/work`・札・`Context` の `work`。`cloneContext` にも足す）。`lib/eve-telegram-content.ts`（文）。`lib/eve-telegram-server.ts`（仕事の置き場と `applyWorkChange` を渡す）。`lib/eve-telegram-bot.ts`（`parseTelegramEdit`）。`scripts/eve-telegram-webhook.mjs`。
- **`/work` の札（6 章の 3。`EVE_WORK_CONTINUE` が開いている人だけ。閉じている人には、今の知らない合図への案内のまま）:** `/work` で、終わっていない仕事を新しい順に 5 件まで、押す所にして並べる（題は 40 字まで）。0 件なら「進めている仕事はありません。」。1 件を押すと、同じ 1 通が札になる（題、`continueView` の状態、項目と印（動く・待つ・やめた）、［今の様子］）。札への返信は `readChangeWords` で操作にし、`applyWorkChange` を呼んで、新しい版で書き直す（`from` はサーバーが `'telegram'` を入れる。結び付け `eve_telegram_links` が無い時は何も変えない）。読めない文は、モデルに聞かず何も変えず、「どれをやめますか？」と項目ごとの［1 をやめる］を出す（ふつうの相談としても送らない）。書き直すのは、［今の様子］を押した時と変更した時だけ。札と仕事のつながりは `eve_telegram_turns` の暗号の中身 `result.context.work = { jobId, version }`（表は足さない。24 時間で札は消え、仕事は Work に残る）。**Telegram から新しい仕事は作らない。**
- **ほかの合図:** 札の 1 通への返信は、切れた物（`lost`）も探す。動いている相談への返信は、今のとおり列に並ぶ。発言の書き直しは `parseTelegramEdit` が読み、まだ始まっていない時（`queued`）は書き直した文で進め、始まっている時は「書き直しは、次の 1 通で送ってください」と 1 行で知らせる。
- **登録の種類:** `scripts/eve-telegram-webhook.mjs` の初めの値は変えない。`configureEveWebhook` に 4 番目の引数 `{ edits?: boolean }` を足し、真の時だけ `edited_message` を加える。命令は `--apply-dedicated-bot-with-edits`。順 7 が本番に入った後に、Codex が、`--check` の後に 1 回する。
- **通す試験:** C65・C66。C11・C30 を Telegram の入口からも通す（新しい `tests/eve-telegram-work.test.mjs`）。今ある `tests/eve-telegram-bot.test.mjs` の「edited は読まない」と、`tests/eve-telegram-webhook.test.mjs` は変えない。
- **確かめの命令:** `node --experimental-strip-types --test tests/eve-telegram*.test.mjs`、`npm run typecheck`、`npm run verify`。
- **終わりの条件:** 順 1・3・4 の後（札の状態に `continueView` を使うため）。

## 4. 守る名前と形

**12 本で同じにした決まり**（[地図](../../docs/services/eve-design-gaps-20270101.md)の 4 章）:

- 設定は、閉じたまま main に入れる。開けるのは本人。
- migration は、足すだけ。番号は設計書で決めない。PR を出す時の、main の次の番号を付ける。`drizzle/` と `drizzle-main/` の両方に、同じ中身で置く。
- 型 `KeptLine`（依頼の何文目かと、その文の原文）と、関数 `phoneSentences`（依頼を文に分ける）は、今ある `lib/eve-phone.ts` に 1 つだけ置く。先に入る PR が足し、後の PR は足さずに使う。
- [質問の表](../../docs/noah/legal-questions.md)に足す問いは、番号を決めない。足す時の、最後の次の番号を付ける。
- 新しいページは作らない。今ある画面の、使う場所に足す。
- 試験の番号の記号は、設計書ごとに 1 字（E・V・S・C・N・Y・P・T・R・F・M・H）。作る順は、どの設計書も「順 1、順 2…」と呼ぶ。試験は、全部、作る順のどれかに入っている。
- 画面の文は、その画面が今使っている辞書に置く（多くは `lib/noah-i18n-*.ts` で、キーは日本語の文そのもの）。置き場所は、各設計書の「文の一覧」に書いてある。

**型と言葉（この設計）:**

- `WorkJob.status` の 4 つ（`active`・`review`・`completed`・`cancelled`）は**増やさない**。見せる状態は `state`: `waiting-send`・`running`・`your-turn`・`checking`・`ask-owner`・`stopping`・`stopped`・`review`・`done`・`partial`・`failed`。表に無い語は `checking` とし、「状態を読めません」と出す（完了や失敗に倒さない）。経路の語との対応は 1 章の表（C35 で全部固定する）。
- `ContinueView` は `{ state, label, checkedAt, outside: 'no' | 'yes' | 'maybe', stopWanted }`。本人の意思（`stopWanted`）と外で起きた事（`outside`）は別の軸（3 章）。
- 依頼の版は `WorkRequest.version`。今ある `revision`（書き込みの番号）を「版」と呼ばない。版の変更は `request.history` だけに残し、`events` に入れない（古い画面が読めなくなるため）。
- 操作の名前は `KEEP`・`WAIT`・`CLEAR`・`DROP`・`RESTORE`・`ADD`・`EDIT`。やめた番号は二度使わない。条件と禁止は `keep` に原文のまま持つ。
- `from` は `'web' | 'telegram' | 'mac' | 'phone' | 'unknown'`。送る側の申告で、許しや権限の判断には使わない。

**外へ出る操作の守り（設計書の文のまま）:**

- **元の行は、`unknown` のまま残す。** 分からなかったという事実を書き換えない。出し直しは、新しい行を足す。今ある trigger と索引は、1 字も変えない。出し直しの鍵は `<元の鍵>~r1`、次は `~r2`。
- 守りの trigger（4.4 の SQL の全文を置く。説明は SQL のコメントのまま）:
  - `work_owner_confirmations_no_replace`: 「新しい表の守り 1: REPLACE で、前の答えを消させない。」
  - `work_owner_confirmations_no_delete`: 「新しい表の守り 2: 消せない。」
  - `work_owner_confirmations_use_once`: 「新しい表の守り 3: 書き換えてよいのは、使った時刻と、使った行の番号だけ。1 回だけ。」
  - `work_owner_confirmations_record_true`: 「新しい表の守り 4: 『記録から分かる』（record）の答えは、外へ渡していない応募の unknown の行にだけ付けられる。渡していない: 箱に行が無い。または、本人のパソコンへ渡す箱の行が、渡す前（taken_at が空）に閉じた。本人が自分で送る箱（device_id が空）は、入れない。」
  - `noah_hand_calls_reissue_guard`: 「今ある表に足す trigger 1: 出し直しの印（~）が付いた対象の行は、1 つ前の行が unknown で、それを指すいちばん新しい答えが『出ていない・もう一度出す・まだ使っていない』の時だけ入る。動かさなかった行（skipped）と、印の無い行は、今までのまま。」
  - `noah_hand_calls_reissue_used`: 「今ある表に足す trigger 2: 出し直しの行が入った時に、その答えへ、使った時刻と、使った行の番号を書く（同じ 1 つの文の中）。」
- 表 `work_owner_confirmations`（`no`・`id`・`owner_id`・`route`・`record_id`・`answer`: `appeared`/`absent`/`unsure`・`again`・`source`: `owner`/`device`/`record`・`created_at`・`used_at`・`used_by`）と索引 `work_owner_confirmations_record`。表 `work_holders`（5 章）と trigger `work_holders_forward`。
- **印 `viaBox`:** `HandExecutor`（`lib/noah-hands-runner.ts`）に、あっても無くてもよい印 `viaBox?: true` を足す（今ある `bound` と同じ形）。付けるのは、`createProposalDispatchExecutor` が返す役と、それだけを使う採点の役（`proposalExecutor`）である。組み立て（`lib/noah-hands-server.ts`）は、`earn.proposal.send` の役に `viaBox` がある時だけ、`confirmNotBoxed` を動かす。無ければ、足す行は 0 で、一覧で本人の答えをもらう（C52）。
- **出し直しは 2 回まで**（候補。定数 `HAND_REISSUE.max`）。
- `NOAH_HAND_REISSUE` は、Mac の道具を新しくした後に開ける。

**設定（11 章。どちらも既定は閉。開けるのは本人）:**

| 設定 | 開けた時 | 閉じた時 |
| --- | --- | --- |
| `EVE_WORK_CONTINUE`（`readNoahSetting` の形: `on`・`operator`・`owner-v1:…`） | `change` を受ける。状態の語が 1 章の表になる（声の仕事と、端末の中の仕事の 2 つの語は、設定に関係なく替わる）。一覧と、担当の端末が出る。結果が分からない後の「もう一度」を 409 で 1 度止める（4.6）。Telegram の `/work` が効く | 前と同じ画面と入口に戻る。`request` は残るが読まれない |
| `NOAH_HAND_REISSUE`（同じ形。`NOAH_HANDS`・`NOAH_DOVE`・`NOAH_STANDING` が開いている範囲の中だけ） | 「もう一度出す」が出る。応募の出し直しが動く | 出し直しは出ない。元の鍵で見るので `already` で止まる |

**数（全部、候補）:** `WORK_CHANGE_LIMITS`（文 400 字・項目 30 個・1 項目 1,000 字・履歴 50 個）。`WORK_UNSETTLED`（`lib/work-unsettled.ts`。`listDays` 30 日・20 件・`askAfterMs` 24 時間）。`HAND_REISSUE.max` 2。`timeoutMs` 19 秒（`lib/eve-telegram-server.ts`）と `TELEGRAM_LATE_MS` 60 秒。

**理由の符号と、本人に見せる文（12 章。そのまま使う）:**

| 符号（HTTP） | 本人に見せる文 |
| --- | --- |
| `work_change_closed`（409） | 今は、始めた後の変更を受け付けていません。 |
| `work_change_stale`（409） | 依頼が先に変わっています。今の内容を出しました。 |
| `work_change_mixed`（400） | 操作を確認してください。 |
| `work_change_bad`（400） | 変更の内容を確認してください。 |
| `work_change_full`（409） | 項目は 30 個までです。やめる項目を選んでください。 |
| `work_change_unsupported`（409） | この仕事は、専用の画面から変えてください。 |
| `work_change_finished`（409） | この仕事は終わっています。続きは、新しい仕事にできます。 |
| `work_change_busy`（409） | ほかの画面が書いています。もう一度押してください。 |
| `work_holder_stale`（409） | ほかの端末が続きをしています。この内容は、別の案として残しました。 |
| `outcome_unsettled`（409） | 前の結果が、まだ分かりません。 |
| `unsettled_closed`（404） | （何も出さない） |
| `unsettled_gone`（404） | この操作は、もう片付いています。 |
| `reissue_closed`・`reissue_max`・`reissue_key`（一覧の中の印） | 売り場の画面から、あなたが送れます。 |
| `telegram_late`（409） | （クラウドへの返事だけ。本人には出さない） |

**画面の文のキー（12 章）:** 新しい `lib/noah-i18n-work-continue.ts`（`NOAH_WORK_CONTINUE_MESSAGES`）に置き、`lib/noah-i18n.ts` から読む。キーは日本語の文そのもの。英語・中国語・韓国語・スペイン語・アラビア語は、同じキーで足す。「結果が分からない操作が {count} 件あります」「売り場の画面に、応募が出ていますか？」「出ている」「出ていない」「出ていない。もう一度出す」「出ていない。もう出さない」「わからない」「まだ分からない物」「あなたの Mac がつながれば、自動で確かめます。」「今、自分で答える」「売り場の画面を開く」「結果を確かめる」「別の依頼として送る（前の分が届いていたら、2 回になります）」「やめる」「待つ」「戻す」「まだ決めない」「どれをやめますか？」「この携帯で続ける」「この端末で続ける」「見るだけ」「途中で止まりました」「まだ確かめていません」「状態を読めません」「仕事が残っていません。何をしますか？」「文は残っていません。相手の画面で、書いて送ってください。」。Telegram の文は `lib/eve-telegram-content.ts` に置く。`/work` の文は「進めている仕事はありません。」「今の様子」「{no} をやめる」「書き直しは、次の 1 通で送ってください」。`owner_absent` の文「出ていないと、あなたが確かめた物です。相手の画面から送ってください。」は、`WHY_TEXT`（`components/noah-hands-after.tsx`）と、その部品が今使っている辞書に足す。押す所は 44px 以上。赤は使わない（失敗ではないため）。

## 5. 決めた事（10 章の表。2027-01-02、本人の一任で Claude が決めた。本人はいつでも変えられる）

| 番号 | 決め |
| ---: | --- |
| 1 | 相談の履歴は、端末の外へ保存しない。仕事に、本人が確かめた短い依頼の文だけを持たせる |
| 2 | Telegram の相談は、24 時間で消すまま |
| 3 | 結果が分からない操作の一覧は、`/noah/activity` のいちばん上に出す。0 件なら何も出さない |
| 4 | 今ある trigger を置き換えない。元の行は残し、新しい行を足す |
| 5 | 出し直しは 2 回まで |
| 6 | 「出ていない」と「もう一度出す」は、1 回で押せる |
| 7 | 箱に入る前・渡す前に止まった応募は、聞かずに記録で「出ていない」と決め、門を全部通して 1 回だけ出す。本人が自分で送る箱の行は聞く |
| 8 | Mac の答えを待つのは 24 時間まで |
| 9 | 出し直しでも、任せ方の「たずねる」は飛ばさない |
| 10 | 返信と納品は、出し直しの行を作らず、本人が送る一覧へ回す |
| 11 | Telegram の最初の 1 通は、自動で送り直さない。質問を残す |
| 12 | 枠が戻っても、自動で相談を始めない。［もう一度相談］を残す |
| 13 | 「箱に無い」を証拠にするのは、役に `viaBox` がある時だけ |
| 14 | 出し直しが箱で待つ間に元の応募が「出ている」と分かったら、渡さず閉じる |
| 15 | Mac が「分からない」と言った時は、待たずにすぐ聞く |
| 16 | Telegram で返事を受け取れなかった後の次の 1 通は、断らない |
| 17 | `/stop` の時は札を書き換えず、解除の 1 通に 1 文を足す |
| 18 | 結果が分からない後の「もう一度」を止めるのは、`EVE_WORK_CONTINUE` が開いている人だけ |
| 19 | Telegram から新しい仕事は作らない。今ある仕事を札にして、変えるだけ |

**本人にしかできない事は、この設計には無い。** 設定を開ける事は、本人が決める。

## 6. やらない事

- `WorkJob.status` の語、今ある表の語、今ある trigger と索引、今ある API の道を変えない。表・列・行を消す migration、今ある列の意味を変える migration、trigger を置き換える migration を書かない（`AGENTS.md` §6）。
- 結果が分からない操作を、自動で送り直さない（「出ていない」と決まった物だけを、新しい行で出す）。結果が分からない物を「成功」「失敗」と表示しない。「分からなかった」の記録を書き換えない。
- 出し直しを、応募（`earn.proposal.send`）の外に作らない。門をゆるめない。`NOAH_HAND_REISSUE` を開けない（開けるのは本人）。
- 相談の履歴を、端末の外へ出さない。クラウドに、相談の中身を残さない。
- 今ある `tests/eve-telegram*.test.mjs` と `tests/noah-hand*.test.mjs` を、1 字も変えない。通らない時は、直し方を変える。
- テストを消して通さない。

## 7. 終わりの条件

- **試験:** C1〜C66 の全部が、期待どおりになる。順ごとの割り当ては、順 1（C20〜C23・C45〜C47・C49・C54〜C57）、順 2（C1〜C9・C40〜C42）、順 3（C10・C11・C19・C24〜C27・C30・C43・C62・C63）、順 4（C13・C33・C35・C36・C38・C39・C59〜C61）、順 5（C12・C14〜C16・C28・C29・C31・C32・C34・C37・C44・C50〜C53・C58）、順 6（C17・C18・C48・C64）、順 7（C65・C66。C11・C30 は Telegram の入口からも）。
- **Jev の合格条件（冒頭の 10 項目）:** 同じ外部の操作が 2 回起きた数 0。結果が分からない操作を「成功」「失敗」と表示した数 0。「分からなかった」という記録を書き換えた数 0。止めた後に届いた結果を、新しい成果として自動で採った数 0。古い版・古い端末の結果で、今の版を上書きした数 0。採用していない物への取消で、ほかの物が消えた数 0。対象が分からない取消で、何かを消した数 0。本人に同じ文をもう一度打たせた数 0。1 件の失敗で、後ろの依頼が 10 分より長く止まった数 0。
- `npm run verify` が通る。画面を変えた順（3・4・5・6）は、390px と 1280px で確かめる。
- 設定 `EVE_WORK_CONTINUE` と `NOAH_HAND_REISSUE` は閉じたまま。
- この票の終わりは「コードが main にある」まで（証拠の段の名前で書く。`AGENTS.md` §5）。

## 8. 記録（終わった時に足す物）

- `CHANGELOG.md` の先頭の、その日の見出しの下に 1 行（何を・どこを・PR #）。
- `codex/tasks/00-index.md` の 474 の行に ✅ と PR。
- `docs/products/eve.md`（相談と Telegram）と `docs/products/noah.md`（`/noah/activity`・応募の出し直し）の「新しい記録」の先頭に、日付つきで。
- 決定が動いた時は、`docs/structure/07-decisions-from-minutes.md` の 1 行と、年表の 1 点。
- 実装で中身が変わった時は、その PR で [1 枚](../../docs/services/work-continue.md)も直す。
