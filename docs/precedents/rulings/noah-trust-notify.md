# 審議: 任せ方と通知の設定（noah-trust-notify）

審議した日: 2026-12-25（Claude Fable 5.2）。この主題の論点 1 件（うち先例 1 件）を全部読み、となりの主題の関係する先例も読んで書いた。読み方の決まりは [README](../README.md) の 3 章。原文つきの一覧は [辞書](../dictionary/noah-trust-notify.md)。

## 1. 発言の流れ

| 日付 | 番号 | 種類 | 話し手 | 読み | 07 の記録 |
| --- | --- | --- | --- | --- | --- |
| 12/14 03:56 | P-20261214-2ee08a | 希望 | 記録 | 種類ごとに、たずねる・知らせる・任せるを本人が決める。銀行口座には絶対に通知がいるという人もいるだろうし、別にいらない、100% そっちでやってくれという人もいる、という話。 | 記録そのもの |

## 2. 読み

**(1) 決めるのは本人で、種類ごとに決める。**先例は 1 つだけ（P-20261214-2ee08a）。「種類ごとに、たずねる・知らせる・任せるを本人が決める」。続くメモの言葉が、両方の端の人を言っている。「銀行口座には絶対通知がいるとかいう人もおるやろうし」と、「別にいらんわ…100% そっちでやってくれ」。ここから 2 つを受け取った。1 つ目は、通知が要る人には、必ず届く事。2 つ目は、要らない人には、銀行口座の事でも、待たせず、鳴らさない事。どちらか一方に決めて全員に当てる形は、この発言に合わない。

**(2) 今のコードは、2 つ目の人に合っていない。**`lib/noah-trust.ts` は、口座・身分証・支払いを「知らせる」より下げられない。これは設計した人の判断で、決定の記録（07）にも「本人の確かめ待ち」とある。本人の言葉ではない。床の狙いは、乗っ取られた時に気づける事。この狙いは、鳴らす事ではなく「記録が必ず残る事」と「設定を下げた時に知らせる事」でも守れる。だから、鳴らさない選び方を足し、記録は消せない形にする（仮の決め）。

**(3) 決めた段が、Agent の動きに効いて初めて、この先例はかなう。**画面と保存はある。しかし、段を読みに来る製品のコードは 1 つも無い。「コードあり」と「使える」は違う。いちばん先に直すのは、ここ。

**(4) となりの主題との線。**完全自動の希望（[仕事を取ってくる Agent](noah-job-fetch.md) の P-20261214-44f4fa）と、「完全放置でもできるように」（P-20261225-d40cc9）は、「100% そっちで」の側の人の言葉と同じ向き。だから既定は、待たずに進める段に寄せたままにする。委任状は「何をしてよいか」、任せ方は「その中で、聞くか・知らせるか・黙って進めるか」。[分身](noah-proxy.md) の OK は、任せ方の許可にならない。

- P-20261225-d40cc9 ⇒ P-20261214-2ee08a［広げる］「任せる」を選ぶ人の形が、完全放置の運転まで広がった。種類ごとに本人が決める事は、そのまま。

## 3. 食い違いと決め方

| ぶつかる先例 | 決め方 |
| --- | --- |
| 先例の「別にいらんわ…100% そっちでやってくれ」と、設計した人の床（口座・身分証・支払いは「知らせる」より下げない） | 本人の言葉が、設計の判断に勝つ（決まり 3）。床の狙い（気づける事）は、消せない記録と、段を下げた時の知らせで守る（決まり 6）。仮の決め |
| 任せ方が閉じている時の答え（送る物は `ask`）と、委任状の範囲は聞かずに進む今の動き | 場面が違う（決まり 7）。任せ方が閉じている間は、手の動きを変えない。つなぐ所で、閉じている時は任せ方を読まない |

## 4. 現在の決まり

- **R-noah-trust-notify-01**［一部あり・本人］本人は、Agent がする事の種類（今は 8 つ。数と分け方は候補）ごとに、「たずねる」「知らせる」「任せる」を選んで保存できる。（根拠: P-20261214-2ee08a）〔コード: lib/noah-trust.ts, lib/noah-trust-api.ts, components/noah-trust-settings.tsx〕〔試験: tests/noah-trust.test.mjs, tests/noah-trust-api.test.mjs, tests/noah-trust-ui.test.mjs〕〔票: codex/tasks/298-noah-trust.md〕
- **R-noah-trust-notify-02**［まだ無い・本人］選んだ段は、Agent が外へ何かをする前に必ず読まれる。「たずねる」は許可まで進まない。「知らせる」は待たずに進み、知らせる。「任せる」は待たずに進み、鳴らさない。（根拠: P-20261214-2ee08a）
- **R-noah-trust-notify-03**［まだ無い・読み］口座・身分証・支払いでも、本人は「待たない・鳴らさない」を選べる。その時も記録の 1 行は必ず残る。支払いは、1 回の上限額を決めた時だけ選べる。（根拠: P-20261214-2ee08a, P-20261225-d40cc9）
- **R-noah-trust-notify-04**［一部あり・本人］「知らせる」を選んだ種類は、1 件ごとに記録の行が残り、本人の画面で「いつ・何の種類・どこへ」を見られる。知らせの合図は、同じ動きで 2 回鳴らさず、途中で止まっても失わない。（根拠: P-20261214-2ee08a）〔コード: lib/noah-trust-api.ts, lib/noah-trust-store.ts〕〔試験: tests/noah-trust-api.test.mjs〕
- **R-noah-trust-notify-05**［一部あり・読み］許可 1 つは、本人が見た動き 1 つにだけ使える。送り先・項目・額のどれかが変わったら、前の許可は使えない。（根拠: P-20261214-2ee08a）〔コード: lib/noah-trust-api.ts, lib/noah-trust-store.ts〕〔試験: tests/noah-trust-api.test.mjs〕

## 5. 採らない事・保留

この主題の先例は、全部が 4 章の決まりに入った。

## 6. 今のコード（2026-12-25 に調べた。HEAD 26908ea。本番の設定と本番の DB は見ていない）

### 場所
- 設計書: docs/services/noah-trust.md（種類と段・入口・自分で決めた事）、docs/noah/memo-20261214-design.md（6 章、2 章の K4・K6・K7）
- コード: lib/noah-trust.ts（種類 8 つの表 `NOAH_TRUST_CATEGORIES` と、決め方の式 `noahTrustDecide`）
- コード: lib/noah-trust-api.ts（入口と、ほかの仕組みが呼ぶ `request`・`consume`・`tick`）
- コード: lib/noah-trust-store.ts（表の出し入れ）、lib/noah-trust-server.ts（設定・D1・知らせのつなぎ `noahTrustService`）
- コード: app/api/noah/trust/route.ts（HTTP の入口）、app/api/noah/automation/tick/route.ts:29（毎分の合図から `tick` を呼ぶ）
- コード: components/noah-trust-settings.tsx（「操作の設定」の節「任せ方」。app/noah/preferences/page.tsx に置いてある）
- 近いコード: lib/noah-push.ts（画面外の知らせ。端末ごとに受け取る・止める。種類ごとの設定は無い）、lib/noah-hand-gate.ts（Agent の手の門）
- 試験: tests/noah-trust.test.mjs、tests/noah-trust-api.test.mjs、tests/noah-trust-ui.test.mjs
- 表・migration: `noah_trust_settings`・`noah_trust_requests`（drizzle/0090_noah_trust.sql。同じ物が drizzle-main にもある）。本番の D1 には「まだ当てていない」（docs/services/noah-trust.md:77）
- 機能の設定: `NOAH_TRUST`（`on` の時だけ開く。既定: 閉。lib/noah-trust-server.ts:17）
- 作業票: codex/tasks/298-noah-trust.md（PR #365）、codex/tasks/301-mii-make-and-approve.md（端末で許可を出す部分。未着手）

### 先例ごとの状態
- P-20261214-2ee08a［partial］ある: 8 つの種類ごとに、本人が「たずねる・知らせる・任せる」を選ぶ画面・保存・決め方の式がある。証拠: lib/noah-trust.ts `NOAH_TRUST_CATEGORIES`・`noahTrustDecide`、lib/noah-trust-api.ts `createNoahTrustService`、components/noah-trust-settings.tsx `NoahTrustSettings`／試験: 上の 3 本／年表: 2026-12-14-safety-7d872e（code）。足りない: ① `noahTrustService().request` を呼ぶ製品のコードが 1 つも無い（探した: rg "noahTrustService|noah-trust" lib components app。使うのは入口・毎分の合図・画面だけ）。だから、段を決めても Agent の動きは変わらない。② 口座・身分証・支払いは「知らせる」より下げられない（lib/noah-trust.ts の `floor: 'tell'` と、表の CHECK）。「別にいらん…100% そっちでやってくれ」の人の選び方が、この 3 つでは無い。③ 設定は閉、表も本番に未適用

### 食い違い
1. 年表の点は code だが、Agent の動きにはつながっていない。設計書も「門へのつなぎ: ここではつないでいない」と書いている。その時は門のコードが無かったが、今は lib/noah-hand-gate.ts と lib/noah-hands-runner.ts:135 にある。つなぐ作業は残ったまま。
2. 先例は「別にいらん」という人も認めている。コードの床（知らせるより下げない）は、設計した人の判断で、07 にも「本人の確かめ待ち」と書いてある。
3. 同じ動きの鍵（`actionKey`）の 2 回目は、種類だけを前の行と比べる（lib/noah-trust-api.ts の `request`）。送り先・項目・額が変わっていても、前の行の許可を返す。
4. 行を書いた後、知らせを出す前に止まると、同じ鍵の 2 回目では知らせが出ない（知らせるのは、新しく行を足した時だけ）。
5. 「ほか n 件」のまとめは、毎分、前の日の分を数え直し、本人の番号の順に 500 人までしか見ない（lib/noah-trust-store.ts `tellOverflow`）。501 人目からは、その日のまとめが届かない。
6. 知らせの合図に中身は無い（docs/services/noah-trust.md「自分で決めた事」）。何の知らせかは、画面を開くまで分からない。画面には、知らせた事の一覧（`recent`）が出ていない（components/noah-trust-settings.tsx は `waiting` と `categories` だけを描く）。

### 数
code 0・partial 1・docs 0・none 0・n/a 0

## 7. 書くコード

順番は W-1 → W-2 → W-3 → W-4 → W-5。W-1 と W-2 が済むまで、`NOAH_TRUST` を開けない。開けても、W-2 が無いと画面だけで何も変わらず、本人には「決めたのに効かない」と見える。

- **W-noah-trust-notify-1**（R-05）: `lib/noah-trust-api.ts` の `request` を直す。今は、同じ `actionKey` の 2 回目に、種類だけを前の行と比べる。送り先（`target`）・項目（`items`）・額（`amountMinor`）・通貨も比べ、1 つでも違えば 409 を返す。行を足す時に同時に来た場合（`inserted` が偽の道）も、同じ比べ方をする。呼ぶ側は、`actionKey` に、手の引数の指紋（`lib/noah-hands.ts` の `handArgsDigest`）を入れる。試験（`tests/noah-trust-api.test.mjs`）: 100 円で許可した行に、同じ鍵で 10,000 円を頼むと 409。同じ中身なら前の答え。
- **W-noah-trust-notify-2**（R-02）: Agent の手から任せ方を読む。場所は `lib/noah-hands-runner.ts` の `act`。`handGate` の答えが `run` で、`store.claim` を呼ぶ前。`NoahHandsRunnerDeps` に `trust` を足し（省ける）、つなぐのは `lib/noah-hands-server.ts`。
  - 手と種類の表（新しく作る定数 `NOAH_HAND_TRUST`。`lib/noah-hands.ts` に置く）: `earn.sources.read` → `work`。`earn.proposal.send`・`earn.reply.send`・`earn.delivery.submit` → `send`。`earn.payment.readback` → `work`。`registration.start` → 段が `contact` なら `signup` と `personal`、`payout` なら `payout_account` も、`document` なら `identity` も。2 つ以上の時は、いちばん厳しい答えを使う。`NOAH_HAND_LEDGER` に手を足して、表に足し忘れた時に落ちる試験を置く。
  - `NOAH_TRUST` が閉じている時は、任せ方を読まない（閉じている時の `request` は、送る物に `ask` を返すので、そのまま使うと、今の委任状の動きが止まる）。
  - `ask` の時は、手の記録に `skipped`・理由 `trust_wait`（`HandGateReason` に足す）を書く。本人が許可したら、`lib/noah-trust-api.ts` の `post` の `decide` の後で、続けて任せる仕組みの `enqueue`（`lib/noah-standing-engine.ts`）へ「許可が出た」の出来事を 1 つ足す。鍵は `trust:<行の id>`。次の回に同じ引数で手が来たら、`consume` が真の時だけ 1 回進む。`skipped` の行は、前に出した物に数えない（今の `handGateFailures` のまま）。
  - `consume` の後、`claim` が負けた時（同時に止められた・上限に当たった）は進めない。許可は使い終わりになる。本人にもう一度聞く。
  - 登録情報の「任せる範囲」（`lib/noah-profile-store.ts`）の「任せない」は、今までどおり任せ方より強い。
  - 試験（`tests/noah-hands-engine.test.mjs`）: `ask` で実行 0、許可の後に 1、同じ許可で 2 回目 0。`tell` で実行 1・行 1。閉じている時、今の試験の結果が変わらない事。
- **W-noah-trust-notify-3**（R-03）: 「待たない・鳴らさない」を、口座・身分証・支払いにも足す。表の CHECK は変えない。足すだけの migration を新しく作り、`noah_trust_settings` と `noah_trust_requests` に `quiet INTEGER NOT NULL DEFAULT 0` を足す。画面の「任せる」は、この 3 つでは「`level = 'tell'`・`quiet = 1`」として保存する。`request` は行を必ず書き、`quiet` の時は `notify` を呼ばない。1 日 20 件（候補）の知らせの数にも入れない。`noahTrustDisabledLevels` は、この 3 つを押せる形に直す。支払いは、上限額が無い時・額が分からない時・上限を超えた時は、今までどおり「たずねる」。
  - 段を軽くした時（たずねる → 知らせる → 任せる）は、口座・身分証・支払いだけ、その変更を 1 回知らせる。この知らせは切れない。乗っ取った人が、静かに段を下げるのを防ぐため。
  - `docs/services/noah-trust.md` の表の「床」の列と、合格条件「床より低い段の保存 0 件」を、「記録の無い動き 0 件」に書き直す。試験 `tests/noah-trust.test.mjs`・`tests/noah-trust-api.test.mjs` の床の期待は、この決まりの意図に合わせて直し、理由を PR 本文に書く。試験は消さない。
  - 本人の許可が要る所: この変更は、口座と身分証の知らせを本人が切れるようにする。設定 `NOAH_TRUST` を開けるのは本人で、それまで何も変わらない。お金を本当に動かす事は、`AGENTS.md` §6 のとおり、別に許可が要る。
- **W-noah-trust-notify-4**（R-04）: 知らせを失わない・見られる形にする。
  - 画面: `components/noah-trust-settings.tsx` に「最近の記録」を足す。サーバーは `recent`（20 件）をもう返している。今は描いていない。出すのは、時刻・種類・送り先・「たずねた／知らせた／鳴らさず記録した」。値そのものは出さない。新しいページは作らない（「操作の設定」の中のまま）。知らせの合図には中身が無いので、押した先がこの節になるようにする。
  - 途中で止まった時: 行を書いた後、知らせの前に止まると、2 回目は鳴らない。行に `notified_at` を足し（W-3 と同じ migration）、`tick` が「`notified_at` が空で、作って 1 分〜24 時間（候補）の行」を、行の id を `source` にして鳴らし直す。同じ `source` は `lib/noah-push.ts` の側で 2 回送らない。
- **W-noah-trust-notify-5**（R-04。千人の時）: 「ほか n 件」のまとめを直す。今の `tellOverflow`（`lib/noah-trust-store.ts`）は、毎分、前の日の分を数え直し、本人の番号の順に 500 人で切る。501 人目からは届かない。送り終えた日と本人を記す新しい表 `noah_trust_digests`（主キー `owner_id`・`day`）を足し、まだ送っていない人だけを、1 回の合図で 50 人（候補）ずつ進める。試験: 1,000 人が 21 件ずつの時、くり返しの合図で 1,000 人全員に 1 回ずつ届く事。

千人が使っても壊れない条件: 同じ動きを 2 回頼んでも行は 1 つ（今の `UNIQUE (owner_id, action_key)`）。許可は 1 回だけ使える（今の `consume` の 1 文の更新）。待っている許可は、1 人 50 件（候補）を上限にし、超えたら新しい動きを止めて知らせる。今の一覧は 100 件で切れるので、上限が無いと、見えない待ちができる。知らせの会社が止まっていても、行は残り、動きの結果は変わらない。表に、名前・口座番号・書類は入れない（今の `noahTrustTarget`・`noahTrustItems` の門のまま）。古い行は、消す migration ではなく、読む範囲を日付で切る。

開け方: ① `drizzle/0090_noah_trust.sql` と、W-3・W-5 の足すだけの migration を、`AGENTS.md` §6 の 4 条件で当てる。② W-1〜W-4 の試験が通っている事を確かめる。③ 本人が `NOAH_TRUST=on` を置く。④ 運営の人の手 1 つで、「たずねる」→ 許可 → 1 回だけ進む、を確かめる。

作らない物: Broker・Wallet の門を任せ方で置き換える事（`AGENTS.md` §7）。端末で段を変える事（作業票 301 のとおり、端末は許可を出すだけ）。

## 8. 受入の条件

1. 8 つの種類の全部で、画面から 3 つの段を選べ、開き直しても残っている（R-01・R-03）。
2. 手の台帳の手は、全部が種類の表に載っている。載っていない手があると試験が落ちる（R-02）。
3. 「たずねる」の種類の手は、許可の前の実行が 0、許可の後の実行が 1、同じ許可の 2 回目が 0（R-02・R-05）。
4. 口座の種類で「任せる」を選ぶと、待ち 0・合図 0・記録の行 1（R-03）。
5. 口座・身分証・支払いの段を軽くすると、知らせが 1 回出る（R-03）。
6. 送り先か額を変えて同じ鍵で頼むと 409 で、進まない（R-05）。
7. 行を書いた直後に止めても、次の合図で知らせが 1 回だけ出る（R-04）。
8. `NOAH_TRUST` が閉じている時、手・登録・自動入力の今の試験が、全部同じ結果で通る（R-02）。

## 9. 本人に聞く事

無し。「口座の知らせを切れるか」は、P-20261214-2ee08a の「別にいらんわ…100% そっちでやってくれ」が答えになる。仮の決めとして進め、設定を開けるのは本人にする。
