# 審議: 続けて任せる（noah-standing）

審議した日: 2026-12-25（Claude Fable 5.2）。この主題の論点 6 件（うち先例 3 件）を全部読み、となりの主題の関係する先例も読んで書いた。読み方の決まりは [README](../README.md) の 3 章。原文つきの一覧は [辞書](../dictionary/noah-standing.md)。

## 1. 発言の流れ

| 日付 | 番号 | 種類 | 話し手 | 読み | 07 の記録 |
| --- | --- | --- | --- | --- | --- |
| 12/13 19:48 | P-20261213-d40bce | 事実 | 本人が打った | rock のリポジトリと、Anthropic の記事「Building always-on agents」の 2 つのリンクだけを送った。何をしてほしいかは書かれていない。 | あり |
| 12/13 20:03 | P-20261213-d1e965 | 指示 | 本人が打った | もっと全力で考えた上で、（常時稼働の Agent の記事の内容を）どう導入できるか、設計書を作ってほしい。 | なし |
| 12/18 | P-20261218-960ba8 | 指示 | 記録 | AMC が 24 時間常駐し、担当 Agent がページとファイルを継続的に改善する。 | 記録そのもの |
| 12/18 | P-20261218-965532 | 指示 | 記録 | AMC の巡回を、Mac の電源から独立させる。 | 記録そのもの |
| 12/22 | P-20261222-b823e0 | 理由 | 2 人の会話 | GPTになくてClaudeにある機能は、大きい目標に対して、並走してずっと作業する事。GPTは途中で切れる。ただ最近はDotsがあり、「このメールが来ました。調べたら昔のが見つかりました」と追記で来る、という話も出た。 | — |
| 12/22 | P-20261222-7d2d17 | 理由 | 2 人の会話 | Claudeはエージェント社員・AI社員のようになっていて、継続して動いてくれる。エージェント社員はClaude経由でしかなかった、という話。 | — |

## 2. 読み

**(1) 始まりは、記事を「どう導入できるか」。**12/13 19:48 に、リポジトリと記事「Building always-on agents」の 2 つのリンクだけが届いた（P-20261213-d40bce。事実）。次の言葉が「もっと全力で考えた上でどう導入できるか設計書作って」（P-20261213-d1e965）。記事を訳す事でも、別のサービスを作る事でもなく、**今の Noah に、常駐して働く作りを入れる**事だと受け取った。Claude が聞いた 4 つ（読み方・期限・動かす場所と量・覚えてよい範囲）には、個別の答えが無い。だから、今のコードにある数（1 日 4 回・1 人 5 つなど）は、全部 Claude の候補で、本人の数字ではない。

**(2) なぜ常駐か。**12/22 に理由が出ている。「並走してずっと作業すること。大きい目標に対して」（P-20261222-b823e0）。「途中で切れる」のが嫌で、「調べてみたらこれ昔の見つかりました」と、後から追記で来る形を良い例に挙げた。「継続して動いてくれる」「エージェント社員」（P-20261222-7d2d17）も同じ向き。ここから、時刻が来たら同じ事をくり返すだけでは足りず、**大きい目標を持ち続け、前の続きから進み、見つけた事を自分から知らせる**、と受け取った。

- P-20261225-d40cc9 ⇒ P-20261213-d1e965［広げる］「完全放置でもできるようにする」。常駐の形が、仕事の選定・試作・照合まで広がった（主題は [目的を持つ Agent](eve-goal-agent.md)）。
- P-20261214-c79ee1 ⇒ P-20261213-d1e965［広げる］仕事の探索・試作・改善は、Mac を閉じても、停止までクラウドで続ける（主題は [仕事を取ってくる Agent](noah-job-fetch.md)）。

**(3) 主役ではなく、土台。**12/22 の会話は「違うところで勝負」（[Noah の主役](noah-market-position.md) の P-20261222-37a366）と続き、今の主役は「お金が入る成果」。だから、続けて任せる仕組みは、それだけを売り物として見せず、仕事を取る・作る Agent を動かす土台として使う。

**(4) AMC の常駐は、会社の中の話。**12/18 の 2 つは、利用者の Agent ではなく、リポジトリの手入れをする AMC の事（「担当 Agent がページとファイルを継続的に改善する」P-20261218-960ba8）。24 時間続ける事と、Mac の電源に頼らない事（P-20261218-965532）が条件。「改善する」と言っているので、見るだけでは足りない。

- P-20261218-965532 ⇒ P-20261218-960ba8［狭める］24 時間続けるための条件として、Mac の電源から離す。

**(5) 「コードあり」と「使える」は違う。**続けて任せる仕組みは main にあるが、設定が閉じ、表も本番に当たっていない。使っている人はいない。しかも、今のままで千人に開けると、枠と順番の作りが足りずに止まる（7 章）。

## 3. 食い違いと決め方

| ぶつかる先例 | 決め方 |
| --- | --- |
| P-20261213-d1e965 の設計（1 日の回数・知らせの数を絞る）と、「完全放置でもできるように」（P-20261225-d40cc9） | 新しい方が方向を決める。細かい数は、その方向に合うように読み直す（決まり 2）。本人が止めるまで続ける。数は候補として残し、足りなければ本人が上げる |
| 「24 時間常駐」（P-20261218-960ba8）と、今の巡回（30 分に 1 件。遅れ・抜けがありえる） | 狙いは、人が頼まなくても改善が続く事（決まり 6）。1 秒も切れない事ではない。だから 30 分ごとの形でよい。抜けた回が分かり、次の回が続きから進む事を条件にする |

## 4. 現在の決まり

- **R-noah-standing-01**［コードあり・本人］記事の作り（起きる・働く・眠る。出来事の箱・予定・記憶・聞いて待つ・知らせ）を Noah に入れる設計書と、その実装がある。（根拠: P-20261213-d1e965）〔コード: docs/noah/standing-agent-20261213.md, lib/noah-standing-engine.ts, lib/noah-standing-server.ts〕〔試験: tests/noah-standing-engine.test.mjs, tests/noah-standing-api.test.mjs, tests/noah-standing-contract.test.mjs, tests/noah-standing-server.test.mjs, tests/noah-standing-ui.test.mjs〕〔票: codex/tasks/290-noah-standing-agent.md〕
- **R-noah-standing-02**［一部あり・読み］本人が止めるまで、本人が毎回頼まなくても続く。千人が同時に使っても、順番を飛ばされる人・ずっと待つ人が出ない。（根拠: P-20261213-d1e965, P-20261214-c79ee1, P-20261225-d40cc9）〔コード: lib/noah-standing-engine.ts, lib/noah-standing-store.ts, app/api/noah/automation/tick/route.ts〕〔試験: tests/noah-standing-engine.test.mjs〕
- **R-noah-standing-03**［未調査・読み］Agent は、大きい目標を 1 つ持ち続け、前の回の続きから進む。新しく見つけた事があった時だけ、前の話への追記として知らせる。（根拠: P-20261222-b823e0, P-20261222-7d2d17）
- **R-noah-standing-04**［コードあり・本人］AMC の巡回は、Mac の電源が切れていても続く。（根拠: P-20261218-965532）〔コード: .github/workflows/amc-cloud.yml, scripts/amc-cloud.mjs〕〔試験: tests/amc-cloud-inference.test.mjs〕〔票: codex/tasks/309-amc-cloud.md〕
- **R-noah-standing-05**［一部あり・本人］AMC は昼も夜も巡回を続け、担当の Agent がページとファイルを直す。直した物は、別の担当が検収する。本人の判断が要る物だけを選択肢で出す。（根拠: P-20261218-960ba8）〔コード: .github/workflows/amc-cloud.yml, scripts/amc-cloud.mjs, scripts/amc-owners.mjs〕〔試験: tests/amc-owners.test.mjs〕〔票: codex/tasks/309-amc-cloud.md〕

## 5. 採らない事・保留

この主題の先例は、全部が 4 章の決まりに入った。

## 6. 今のコード（2026-12-25 に調べた。HEAD 26908ea。本番の設定と本番の DB は見ていない）

### 場所
- 設計書: docs/noah/standing-agent-20261213.md（設計の正本）、docs/noah/spec-290-standing-agent.md、docs/services/noah-standing.md
- コード: lib/noah-standing-engine.ts（起こす・始める・受ける `createNoahStandingEngine`）
- コード: lib/noah-standing-contract.ts（上限と返事の形 `NOAH_STANDING_LIMITS`）
- コード: lib/noah-standing-store.ts（表の出し入れ）
- コード: lib/noah-standing-server.ts（設定・暗号・実行器のつなぎ `noahStandingService`）
- コード: lib/noah-standing-api.ts・app/api/noah/standing（入口）
- コード: components/noah-standing.tsx・noah-standing-inbox.tsx・noah-standing-pump.tsx（画面と、開いている間の合図）
- コード: app/api/noah/automation/tick/route.ts（定期の合図）
- 試験: tests/noah-standing-api・-contract・-engine・-server・-ui.test.mjs
- 表・migration: `noah_standing_agents`・`_events`・`_timers`・`_memory`・`_messages`（drizzle/0083_noah_standing.sql）。本番の D1 には「まだ当てていない」（docs/services/noah-standing.md）
- 機能の設定: `NOAH_STANDING`（`on` の時だけ。既定: 閉）・`NOAH_STANDING_KEY`
- 作業票: codex/tasks/290-noah-standing-agent.md、92-noah-standing-work.md

### 先例ごとの状態
- P-20261213-d1e965［code］頼まれた物は設計書で、docs/noah/standing-agent-20261213.md がある。実装も main にある。証拠: lib/noah-standing-engine.ts:56 `createNoahStandingEngine`・lib/noah-standing-server.ts:125 `noahStandingService`／試験: tests/noah-standing-engine.test.mjs ほか 4 本／年表: 2026-12-13-external-eaba78（code）。設定は閉。だから使っている人はいない

### 食い違い
1. 年表の点は code だが、本番は設定が閉じ、表も当たっていない。「実装した」と「使える」が年表では分かれない。
2. Dove（主題 noah-job-fetch）と別の道の自動運転（lib/eve-revenue-cloud.ts）は、同じ合図で動く。後の方は、この設定（`NOAH_STANDING`）を見ない。

### 数
code 1・partial 0・docs 0・none 0・n/a 0

## 7. 書くコード

AMC の 2 つ（R-04・R-05）の状態は、[役割](ops-roles.md) の調査に出ている物から書いた。この主題の調査には出ていない。

- **W-noah-standing-1**（R-02）: 閉じても続く人が、順番で飛ばされないようにする。今の全員の合図は、`lib/noah-standing-store.ts` の `candidates` で、古い順に 50 件を読んでから、`lib/noah-standing-engine.ts` の `startRuns` が「閉じても続く人か」を 1 人ずつ見て、違う人を飛ばす。無料の人の待ちが 50 件あると、その後ろの eSIM の人は、待ちが消えるまで（最長 24 時間）始まらない。
  - 足すだけの migration を新しく作り、`noah_standing_agents` に `closed_ok`（0 か 1）と `closed_checked_at` を足す。始める時・画面を開いた時・10 分（候補）ごとに、`closedRuns` の答えで書き直す。全員の合図の `candidates` は `closed_ok = 1` だけを読む。始める直前に、もう一度 `closedRuns` を確かめる（契約が切れた人を動かさない）。
  - 試験（`tests/noah-standing-engine.test.mjs`）: 無料の人の古い待ち 200 件の後ろに、eSIM の人の待ち 1 件。次の合図で、その 1 件が始まる。
- **W-noah-standing-2**（R-02）: 始める数を、人数に合わせる。今は 1 回の合図で 3 件（`startsPerTick`）。毎分でも 1 日 4,320 件。1,000 人が 1 つの Agent を 1 日 4 回動かすと 4,000 件で、ほぼいっぱい。朝 9 時に 1,000 件が重なると、最後の人は 5 時間半待つ。待ちは 24 時間で消える（`pendingTtlMs`）ので、消えた事も知らせる。
  - 待ちの数を見て、1 回に始める数を 3〜30（候補）で変える。1 つの合図の中で、時間の上限（候補 20 秒）を超えたら、次へ回す。
  - 予定の時刻を、本人が決めた時刻から後ろへ 0〜10 分（候補）ずらす。ずらす幅は Agent の id から決め、毎回同じにする。画面に「9:00 ごろ」と出す。
  - `settlesPerTick`（20）も同じ考えで変える。今は始めた順に 20 件だけ見るので、長い仕事が 20 件たまると、後の終わった仕事を受け取れない。`running` に、最後に見た時刻 `polled_at` を足し、見ていない順に回す。
  - 試験: 1,000 人の待ちを作り、くり返しの合図で全員が 1 回ずつ始まる。同じ人が 2 回先に来ない。
- **W-noah-standing-3**（R-02）: 全体の枠を、正直に扱う。無料のクラウドは、全員で 1 日 60 件・8,000 ニューロン、1 人 12 件（`lib/noah-cloud-contract.ts` の `NOAH_FREE_CLOUD_LIMITS`）。千人には足りない。早い人が 4〜5 人いれば、枠は終わる。
  - 1 日の全体の枠を、続けて任せる分で使い切らない。残す割合（候補: 半分）を決め、今その場で頼む人の分を残す。
  - 枠が無い時の文を「今日はみんなの分の枠を使い切りました。次は明日 9 時ごろ」にする。本人の枠を使い切った時と分ける。
  - 開ける人数を、枠から決める。今の枠のままなら、まず運営の 2 人と、招いた 10 人（候補）まで。画面に出す「あと何人」は出さない。
  - 本人の許可が要る所: クラウドの有料の枠への申し込みは、契約とお金なので、本人が行う（`AGENTS.md` §6）。申し込まない間の別の道は、本人の端末で動かす形（設計書 8 章「本人の端末で起こす」）。
- **W-noah-standing-4**（R-02）: 1 つの失敗で全部が止まらないようにする。`app/api/noah/automation/tick/route.ts` は、予定の処理（`noahScheduleService().tick()`）と通知の処理（`noahPushService().tick()`）の 2 つだけ、失敗を受け止めていない。ここが落ちると、後ろの続けて任せる・SNS・任せ方が動かない。ほかの行と同じように受け止め、どの段が落ちたかの名前だけを記録に残す。予定の処理は、今も全員で 1 分 20 行までなので（`lib/noah-schedules.ts`）、W-2 と同じ考えで数を変える。試験: 予定の処理が例外を出しても、`standing` の答えが返る。
- **W-noah-standing-5**（R-02）: 止める所を 1 つにする。運営用の別の自動運転（`lib/eve-revenue-cloud.ts`）は、同じ合図で動くが、`NOAH_STANDING` を見ない。2 つを 1 つの設定にまとめる事はしない（動く人も、触る物も違う）。代わりに、`/eye?for=avokado` の運転の画面（`app/eye/operations/page.tsx`）に、両方の「開いている・閉じている・最後に動いた時刻」を並べる。新しいページは作らない。
- **W-noah-standing-6**（R-03）: まず、今のコードがどこまでできるかを調べ、この記録の 6 章に足す。見る所は、`lib/noah-standing-contract.ts` の記憶の決まり（`progressInInput`・`reportedInInput`・`lastResultChars`）と、`lib/noah-standing-engine.ts` の `buildContext`・`writeResult`。足りなければ、次を足す。
  - 目標: 始める時に、本人が 1 文で書く「大きい目標」を、毎回の入力の先頭に入れる。回ごとの依頼とは別の欄にする。記憶の決まりに `goal` を足し、Agent は書き換えられず、本人だけが変えられる。
  - 追記: 知らせに、どの前の知らせの続きか（`follows`）を持てるようにする。画面（`components/noah-standing-inbox.tsx`）は、続きを同じ話の下に並べる。新しい事が無い回は、今までどおり鳴らさない。
  - 試験: 10 回続けて動かしても、目標の文が変わらない。続きの知らせが、別の本人・別の Agent の話の下に入らない。
- **W-noah-standing-7**（R-05）: AMC の巡回を、「見る」から「直す」へ進める。作業票 309 によると、人がいなくても反映できるのは、要らない型の注釈を 1 つ外す時だけ。
  - 広げてよい種類を、1 つずつ足す。最初は「文書の切れたリンク」と「使っていない import」の 2 つ（Claude の案）。どちらも、試験で正しさを決められる。お金・本人確認・外への送信・migration・設定のファイルは、いつまでも自動で直さない。
  - 直した物は、直接 main へ入れず、PR にする。作った担当と別の担当の検収と、全部の検査が通った時だけ入れる。1 日の PR は 5 つまで（候補）。
  - 抜けた回: 台帳の最後の時刻から 3 時間（候補）動きが無い時、`/eye?for=avokado` の運転の画面に「止まっている」と出す。「24 時間続いた」とは、実際に 24 時間測った後にだけ書く。
  - 試験: `tests/amc-patrol.test.mjs`・`tests/amc-owners.test.mjs` に、触ってはいけないファイルが候補に入らない事を足す。
- **W-noah-standing-8**（R-01）: 年表の点 `2026-12-13-external-eaba78`（状態 code）の説明に、「設定は閉・本番の表は未適用」を足す（`node scripts/spec-timeline.mjs`）。「実装した」と「使える」を、読む人が間違えないため。

千人が使っても壊れない条件: 同じ出来事は 1 行（今の一意の索引）。本人 1 人につき、同時に動く実行は 1 つ（今の `claimRunning`）。結果が分からない実行を送り直さない（今のまま）。外の会社が止まった時は、「始めていない」と分かった時だけ 2 回までやり直し、3 回続けて失敗したら止めて知らせる（今のまま）。記憶・出来事・知らせの文は、本人ごとの鍵で暗号にして D1 に置き、記録には出さない（今のまま）。

開け方: ① `drizzle/0083_noah_standing.sql` と、W-1・W-2 の足すだけの migration を、`AGENTS.md` §6 の 4 条件で当てる。② W-1・W-3・W-4 の試験が通っている事を確かめる。③ 本人が `NOAH_STANDING_KEY` を Git の外で作り、`NOAH_STANDING=on` を置く。④ 運営の 2 人で 7 日動かし、抜けた回・2 回動いた回が 0 と確かめてから、人を増やす。

## 8. 受入の条件

1. 画面を閉じても、eSIM の人の Agent が、決めた時刻から 15 分（候補）以内に始まる。無料の人の待ちが何件あっても同じ（R-02）。
2. 1,000 人の待ちの試験で、始まらない人 0・2 回始まった人 0（R-02）。
3. 予定の処理がわざと落ちても、続けて任せる仕組みの合図が動く（R-02）。
4. 目標の文が、10 回の実行の後も、本人が書いたまま（R-03）。
5. 新しい事が無い回に、鳴った数が 0（R-03）。
6. Mac の電源を切った状態で、AMC の巡回の台帳に新しい行が足される（R-04）。
7. AMC が自動で触ったファイルに、お金・本人確認・外への送信・migration・設定のファイルが 0（R-05）。
8. 直した物の全部に、作った担当と別の、検収した担当の名前がある（R-05）。

## 9. 本人に聞く事

無し。有料の枠への申し込みは、本人が行う事として 7 章に書いた。申し込みが無くても、少ない人数で開ける所まで進められる。
