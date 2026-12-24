# 審議: eSIMの設計（esim-design）

審議した日: 2026-12-25（Claude Fable 5.2）。この主題の論点 9 件（うち先例 4 件）を全部読み、となりの主題の関係する先例も読んで書いた。読み方の決まりは [README](../README.md) の 3 章。原文つきの一覧は [辞書](../dictionary/esim-design.md)。

## 1. 発言の流れ

| 日付 | 番号 | 種類 | 話し手 | 読み | 07 の記録 |
| --- | --- | --- | --- | --- | --- |
| 12/12 23:25 | P-20261212-469227 | 希望 | 2 人の会話 | スターリンクみたいな物を作りたい。Wi-Fi を供給したい。そうしたら、ずっと Agent をつなげておける。 | なし |
| 12/12 23:25 | P-20261212-e0dbca | 理由 | 2 人の会話 | Wi-Fi を供給したいのは位置を把握するためか、という問いに、「そうではなく、それを使うという事は、ずっと Agent を使っている事とイコールだから」と答えた。 | — |
| 12/12 23:25 | P-20261212-602f94 | 理由 | 2 人の会話 | Wi-Fi を供給したら、ずっと Agent とつなげていられると思う、という話。 | — |
| 12/14 03:56 | P-20261214-980f81 | 案 | 2 人の会話 | 端末はパソコンにつなぐとネットにもつながるのか、という話。eSIM をつないで電波が通るようにしようと思っている。パソコンで開くようなアプリは開かなくてよく、Agent だけで、それはこれで作業する。iPhone は… | なし |
| 12/14 | P-20261214-80f95c | 指示 | 記録 | eSIM の利用開始時に、会員登録も済ませる。 | 記録そのもの |
| 12/14 | P-20261214-d3858e | 問い | 本人が打った | eSIM の回線の設計がどうなっているかを、クラウド導入の動線まで含めて聞いた。 | — |
| 12/18 | P-20261218-6a3dd2 | 希望 | 記録 | eSIM を参加の入口に、日々の便利さと自動の仕事で使い続けたくなることを目指す。 | 記録そのもの |
| 12/22 | P-20261222-dadea4 | 問い | 2 人の会話 | eSIMを普通に買ったらクラウドにつなげられるか、実験できるかという問い。クラウドにつなげるシステムがそもそもあって、つなげられるらしい、とも言っている。 | あり |
| 12/22 | P-20261222-34e468 | 理由 | 2 人の会話 | eSIMにつなげたい理由は、もう多分分かっているはず、という話（書き起こしが乱れていて、理由の中身は言われていない）。 | — |

## 2. 読み

**(1) 欲しいのは電波ではなく、「ずっと Agent とつながっている事」。** 12/12 の「スターリンクみたいなの作りたい」「Wi-Fi 供給したい」（P-20261212-469227）は、それだけを読むと回線の会社を作る話に見える。すぐ後に、本人たちが理由を言っている。位置を知るためかと聞かれて「いや違う」と答え、「ずっとエージェントを使いようっていうこととイコール」（P-20261212-e0dbca）、「ずっとエージェントとつなげていられる」（P-20261212-602f94）と続けた。狙いは 2 つに分けて守る。1 つ目は、Agent とのつながりが切れない事。2 つ目は、位置を調べるために使わない事。

**(2) 12/14 に、回線で通す物が「Agent だけ」に絞られた。** P-20261214-980f81 は「eSIMつないで、電波が通るようにしよう」「パソコンで開くようなアプリを…開かんで言える」「だけエージェントだけ」。何でも見られる Wi-Fi を配る話から、Agent の仕事だけが通る回線の話になった。回線の設計書（`docs/structure/03-esim.md` の 0.4）の「通信先を絞る」と、同じ向きになる。

- P-20261214-980f81 ⇒ P-20261212-469227［狭める］配る電波で通す物を、Agent の仕事だけに絞った。

**「Agent だけ」の範囲（仮の決め）。** 今の設計書（`docs/noah/memo-20261214-design.md` の 11.2）は、行き先を「Eve と Noah の受け口だけ」と読んでいる。本人の言葉は「パソコンで開くようなアプリは開かなくてよい」「それはこれで作業する」で、止めたいのは人が使う普通のアプリの方。Agent が仕事のために募集の一覧を見に行く事は、「作業する」の側に入る。12/17 の「Mac なしで募集の検索」（[mii とハードウェア](mii-hardware.md) の P-20261217-c34486）とも、こう読めば両立する。だから、行き先は「Agent の仕事に要る行き先の表」にある物だけ、と決める。

**(3) eSIM は、会員登録と参加の入口。** 12/14 の指示（P-20261214-80f95c）は「利用開始時に会員登録も済ませる」。同じ日に本人は「クラウド導入の動線まで」（P-20261214-d3858e）と聞いた。気にしているのは回線の部品ではなく、入れてから使えるまでの道。12/18（P-20261218-6a3dd2）は、入口の先を「日々の便利さと自動の仕事で使い続けたくなること」と言った。続けてもらう力は、便利さと仕事に置く。解約しにくさには置かない（[無料と有料](noah-free-paid.md) の P-20261222-e724d3）。

- P-20261218-6a3dd2 ⇒ P-20261214-80f95c［広げる］登録の入口だけでなく、使い続けたくなる参加の入口にした。

`docs/structure/03-esim.md` の 0.3 には、11/22 の「会員登録は廃止」が残っている。12/14 の指示が新しい。2 つの狙い（別の登録やパスワードで止めない）は同じなので、「eSIM の利用開始の操作そのものが、会員登録になる。別の登録画面は出さない」と読む。

**(4) 12/22 は「普通に買った eSIM でつながるか、実験できるか」。** P-20261222-dadea4 は「クラウドにつなげるシステムがそもそもある」と聞いた話を、試したいという問い。理由は「もう多分分かっとう」（P-20261222-34e468）とだけ言い、中身は言っていない。(1) の「ずっとつなげておく」と、12/18 の「登録エージェントをずっとつなげておく」（[登録エージェント](noah-registration-agent.md) の P-20261218-4764cf）を、その理由と読む。普通の旅行用の eSIM はインターネットに出るだけで、どの SIM から来たかは分からない。SIM の印を網の側が出す回線なら分かる。だから実験は、後者の 1 回線で行う（作業票 327）。

今の状態は「印を確かめる部品はある。実回線では 1 回も確かめていない」。コードがある事と、つながる事は違う。

## 3. 食い違いと決め方

| ぶつかる先例 | 決め方 |
| --- | --- |
| 12/12「Wi-Fi を供給したい」と、設計書の「データ残量の販売を主商品にしない・行き先を絞る」 | 狙いで読む（決まり 6）。狙いは Agent とつながり続ける事。Agent の仕事だけを通す Wi-Fi なら、両方が立つ。何でも見られる Wi-Fi は配らない |
| 12/12「Wi-Fi」と 12/14「Agent だけ」 | 新しい方が、通す物を絞った（決まり 2） |
| 12/14「Agent だけ」と、12/17「Mac なしで募集の検索を続ける」 | 場面が違う（決まり 7）。前者が止めるのは人が使う普通のアプリ。後者は Agent の仕事。行き先の表に、仕事に要る行き先を載せる |
| 11/22「会員登録は廃止」（設計書）と 12/14「利用開始時に会員登録も済ませる」 | 新しい指示が勝つ（決まり 2）。別の登録画面を出さない、という狙いは残す |

## 4. 現在の決まり

- **R-esim-design-01**［作業票あり・読み］SIM の印を網の側が出す eSIM を 1 回線だけ使い、(a) ログインなしで同じ SIM と分かる、(b) 回線を止めると印が取れず、戻すと取れる、(c) 生の番号がサーバーに残らない、の 3 つを実物で確かめる。確かめるまで「つながる」と書かない。（根拠: P-20261222-dadea4, P-20261222-34e468）〔票: codex/tasks/327-esim-endorse-live.md〕
- **R-esim-design-02**［未調査・本人］eSIM の利用開始を終えた時点で、会員登録も終わっている。別の登録画面・別のパスワードを出さない。（根拠: P-20261214-80f95c, P-20261214-d3858e）
- **R-esim-design-03**［未調査・読み］eSIM の利用開始の次の画面は、日々の便利さか自動の仕事の、最初の 1 件である。続けてもらう理由は便利さと仕事に置き、やめにくくする仕掛けを作らない。（根拠: P-20261218-6a3dd2）
- **R-esim-design-04**［一部あり・読み］自社の端末が配る Wi-Fi は、Agent とつながり続けるために使う。Agent の仕事の行き先だけを通し、何でも見られる Wi-Fi として配らない・売らない。位置を調べるために使わない。（根拠: P-20261212-469227, P-20261212-e0dbca, P-20261212-602f94）〔コード: systems/rock-star-os/targets/avocado-mini/tethering/controller.py, systems/rock-star-os/targets/avocado-mini/tethering/ap_control.py〕〔試験: tests/avocado-mini-tethering.test.mjs〕
- **R-esim-design-05**［設計書だけ・本人］自社の端末は、人が使う普通のアプリ（ブラウザなど）を動かさない。端末から出る通信は、Agent の仕事に要る行き先の表にある物だけにする。表に無い行き先へは出ない。（根拠: P-20261214-980f81）〔票: codex/tasks/302-mii-box-and-agent-only-network.md〕

## 5. 採らない事・保留

この主題の先例は、全部が 4 章の決まりに入った。

## 6. 今のコード（2026-12-25 に調べた。HEAD 26908ea。本番の設定と本番の DB は見ていない）

### 場所
- 設計書: docs/structure/03-esim.md（「eSIMから最初の仕事まで」「0. 載せる先と回線の型」「8. eSIMで開く本人専用クラウド」）
- 設計書: docs/noah/memo-20261214-design.md（11.2 端末の通信は Agent だけ）、docs/noah/memo-20261222-design.md（11. eSIM の実回線 1 本の実験）
- 設計書: docs/service-design/08-mini-connectivity-and-billing.md（衛星 → Wi-Fi 共有。eSIM の定義は 03 で上書き済み）
- コード: lib/sim-proof.ts:27 `verifySimProof`（通信網が出す印で SIM を確かめる）
- コード: lib/sim-proof-http.ts:56 `handleSimProof`（/api/devices/sim-proof）
- コード: lib/sim-proof-store.ts（sim_bindings の保存）
- コード: lib/esimgo-provider.ts（eSIM Go の発行。実発行は閉）
- コード: lib/esim-cloud-grant.ts:125 `parseEsimCloudPolicies`（注文からクラウドの利用権）
- コード: lib/noah-esim-access.ts:2 `noahEsimRequestScope`（eSIM の利用権で開ける Noah の入口の表）
- コード: services/noah-test-runtime/src/cloud-entry.mjs:48（回線の照合器 LINE が無ければ通さない。実際の通信網とはつながっていない）
- コード: app/api/esim/orders/[orderId]/issue/route.ts:77（発行の門）
- コード: lib/esim-device-entitlement-store.ts（端末の利用権の保存）
- コード: systems/rock-star-os/targets/avocado-mini/tethering/controller.py:59 `Controller`（Mini の Wi-Fi 共有の試作）
- 試験: tests/esim-sim-proof.test.mjs、tests/noah-esim-access.test.mjs、tests/noah-cloud-work.test.mjs、tests/esim-cloud-access.test.mjs、tests/avocado-mini-tethering.test.mjs
- 表・migration: sim_bindings（drizzle/0056）、esim_cloud_access_keys・esim_device_entitlements・esim_provider_orders ほか（drizzle/0021）、esim_ios_install_declarations（drizzle/0057）
- 機能の設定: ESIMGO_PROVIDER_DEBIT_ENABLED（'true' の時だけ発行。既定: 閉）、ESIM_CLOUD_ACCESS_POLICIES_JSON、ESIM_PUBLIC_CATALOG_JSON、SIM_PROOF_PUBLIC_KEYS_JSON、SIM_PROOF_HASH_SECRET、LINE（本番の値は不明）
- 作業票: codex/tasks/327（未着手）、102、10、11、135、302（未着手）

### 先例ごとの状態
- P-20261212-469227［partial］ある: Mini が衛星回線を受けて Wi-Fi で配る、手元で動かす試作（tethering/controller.py:59、AP の管理 ap_control.py:219 `ManagedAP`、試験 tests/avocado-mini-tethering.test.mjs）。足りない: 実物のモデム・Wi-Fi の無線・衛星や回線の契約、本人の画面、「配った Wi-Fi で Agent がつながり続ける」所。README に「実衛星通信は未完成」とある。年表: 2026-10-10-device-273635（unchecked）
- P-20261214-980f81［docs］docs/noah/memo-20261214-design.md 11.2「端末の回線は eSIM のデータ回線。行き先は Eve と Noah の受け口だけ」。年表: 2026-12-14-device-31b36d（docs）。作業票 302 は未着手で、端末の profile の README に通信の節は無い。eSIM を積んだ端末も無い。近いコードは lib/noah-esim-access.ts（サーバー側の入口の表だけ。端末の通信は絞らない）

### 参考（問い。先例ではない）
- P-20261222-dadea4・b3230f・2fc995: SIM の印を確かめる部品はある（lib/sim-proof.ts:27、POST /api/devices/sim-proof）。実回線の実験の道具と手順書（scripts/esim-endorse-live-check.mjs、scripts/esim-soracom-line.mjs、docs/esim/endorse-live-runbook.md）は無い。作業票 327 の 2 章には「SIM 0 件・支払方法なし・受付は回答待ち」とある。年表: 2026-12-22-esim-737dea（docs）

### 食い違い
1. 12-12 の「Wi-Fi を供給したい」と、03-esim の 0.4（回線の行き先は自社クラウドだけに絞る。映像は Wi-Fi）・5 章（データ残量の販売を主商品にしない）が合わない。eSIM の設計の正本に「回線で Wi-Fi を配る」形は無い。衛星 → Wi-Fi の試作は別の文書（08）にだけ残っている。
2. 「行き先は Eve と Noah だけ」（memo-20261214 の 11.2）に対し、今の Cardputer の本体は Wi-Fi でココナラ（noah-lite/src/work_runtime.h:55）と GitHub API（src/inbox.h:67）へ直接つなぐ。

### 数
code 0・partial 1・docs 1・none 0・n/a 0

## 7. 書くコード

- **W-esim-design-1**（R-01）: 作業票 327 をそのまま行う。新しく作る物は `scripts/esim-endorse-live-check.mjs`（印を確かめる）・`scripts/esim-soracom-line.mjs`（回線を見る・止める・戻す。既定は試し実行）・`docs/esim/endorse-live-runbook.md`・`docs/esim/endorse-live-record.md`・`tests/esim-endorse-live.test.mjs`。印の確かめは `lib/sim-proof.ts:27` の `verifySimProof` を呼ぶだけにし、作り直さない。**本人の許可が要る所: 回線の購入・発行・支払方法の登録・事業者への問い合わせの送信。**
- **W-esim-design-2**（R-01）: `services/noah-test-runtime/src/cloud-entry.mjs:48` の回線の照合器（`LINE`）は、実際の網につながっていない。W-1 の (a)〜(c) が合格した後に、`lib/sim-proof-store.ts` の束ねの記録を読む照合器をつなぐ。合格の前は、今のまま「照合器が無ければ通さない」。試験は `tests/noah-cloud-work.test.mjs` に、期限切れ・別の SIM・束ねが無い、の 3 つで通さない事を足す。網の会社が止まった時は「回線を確かめられません」と出し、通した事にしない。公開の Noah は、その間も Wi-Fi と普段の SIM で使える。
- **W-esim-design-3**（R-02・R-03）: まず、eSIM の利用開始から最初の仕事までを画面で 1 周し、登録画面が何回出るかを数える（調査に無いので、ここから始める）。別の登録が出たら、`lib/esim-device-entitlement-store.ts` の利用権を保存する処理と同じ取引の中で、会員の行を 1 つ作る。同じ注文を 2 回送っても会員は 1 人。利用権の保存が失敗したら、会員の行も残さない。終わった後の画面は、今ある Noah のホームの「最初の 1 件」に送る。新しいページは足さない。試験は `tests/noah-esim-access.test.mjs` に足す。
- **W-esim-design-4**（R-02）: `docs/structure/03-esim.md` の 0.3 の「会員登録は廃止」の所に、「2026-12-14 の指示で、利用開始の操作が会員登録を兼ねる」と日付つきで足す。
- **W-esim-design-5**（R-04・R-05）: 「Agent の仕事の行き先の表」を 1 か所に新しく作る（`systems/rock-star-os/targets/avocado-mini/noah-lite/src/destinations.h`）。1 行は、ホスト名・使う仕事・読むだけか。最初の行は、今ある 2 つ（`src/work_runtime.h:55` の募集の一覧と、`src/inbox.h:67` の GitHub の API）と、Eve・Noah の受け口。2 つの通信は、この表を通してだけ出る形に替える。回線が eSIM の時は、Eve・Noah の受け口だけを使い、ほかの行き先はサーバー側が代わりに読む（仮の決め。通信の量と届出の条件を守るため）。試験は `tests/noah-cardputer.test.mjs` に、表に無いホストへ出る所が 0 か所である事を足す。
- **W-esim-design-6**（R-05）: 作業票 302 の「行き先は Eve と Noah の受け口だけ」を、W-5 の読みに直してから行う。`docs/noah/memo-20261214-design.md` の 11.2 にも、同じ読みを日付つきで足す。
- **W-esim-design-7**（R-04）: `docs/structure/03-esim.md` に「端末が配る Wi-Fi」の節を 1 つ足し、`docs/service-design/08-mini-connectivity-and-billing.md` の試作へつなぐ。通す物は W-5 の表と同じ。tethering の `Controller` には、量・お金・期限・つなぐ台数の上限が既にあるので、その上限を外さない。衛星の部品・回線の契約・電波の部品は作らない。**本人の許可が要る所: 衛星や回線の会社との契約と、部品の購入。**

千人が使っても壊れない条件: 1 つの SIM は同時に 1 人にだけ束ねる。印は期限つきで、同じ印を 2 回使えない。番号は生のまま保存せず、ハッシュだけを置く。発行の結果が分からない時は、もう 1 回発行せず、同じ注文で照会する。

開け方: `ESIMGO_PROVIDER_DEBIT_ENABLED` は既定で閉じている。開けるのは本人。開ける前に、R-01 の 3 つの合格と、1 回線あたりの費用の上限を確かめる。

## 8. 受入の条件

1. `docs/esim/endorse-live-record.md` の 3 行に、実回線での結果が入っている。入る前は、どの画面にも「つながる」と書いていない（R-01）。
2. eSIM の利用開始を 1 周した時、別の登録画面とパスワードの入力が 0 回。同じ注文を 2 回送っても会員は 1 人（R-02）。
3. 利用開始の次に出る画面が、最初の 1 件の仕事か便利さである。「解約しにくい」という文が 0 件（R-03）。
4. 行き先の表に無いホストへの通信が、端末のコードに 0 か所（R-04・R-05）。
5. 回線とWi-Fiのために位置の情報を保存する列が 0 個（R-04）。

## 9. 本人に聞く事

無し。回線の購入と発行は作業票 327 の中で本人がする操作で、その時に費用を見せて確かめる。
