# 審議: 目的を持ち続けるAgent・完全放置・Agentモード（eve-goal-agent）

審議した日: 2026-12-25（Claude Fable 5.2）。この主題の論点 7 件（うち先例 7 件）を全部読み、となりの主題の関係する先例も読んで書いた。読み方の決まりは [README](../README.md) の 3 章。原文つきの一覧は [辞書](../dictionary/eve-goal-agent.md)。

## 1. 発言の流れ

| 日付 | 番号 | 種類 | 話し手 | 読み | 07 の記録 |
| --- | --- | --- | --- | --- | --- |
| 12/19 | P-20261219-c032a0 | 指示 | 記録 | Eve 言語と AMC を接続し、目標の成果がすべてそろうまで、検査と残りの仕事の再計画を続ける Agent を作る。 | 記録そのもの |
| 12/19 | P-20261219-1b13c1 | 指示 | 記録 | Eve に目標を一文で渡し、必要な Agent と分担を設計させる。 | 記録そのもの |
| 12/25 | P-20261225-d40cc9 | 指示 | 記録 | 完全放置でもできるようにする。携帯や Mac を操作しない間も、許可された案件の選定・試作・取引の照合を続ける運転を選べるようにする。 | 記録そのもの |
| 12/25 | P-20261225-1abed9 | 指示 | 記録 | Eve の Agent モードで、目的から Agent を設計する。 | 記録そのもの |
| 12/25 | P-20261225-239a86 | 指示 | 記録 | 目的を持ち続け、新しい情報と前回の結果から次の仕事を作る Agent を、Eve で設計する。単発・時刻指定・継続に共通する仕組みを、既存の仕事の定義を数えて決める。 | 記録そのもの |
| 12/25 | P-20261225-9c9a22 | 指示 | 記録 | Eveに自作の推論判断を組み込む。次の仕事を作るAgentは、新着を継続して確かめる。新しい仕事に文章の生成が必要な時だけLLMを呼ぶ。 | 記録そのもの |
| 12/25 | P-20261225-fd65ce | 指示 | 記録 | Eve の Agent モードで、選定用の自分用 Agent を作る。 | 記録そのもの |

## 2. 読み

この主題の 7 件は、全部が決定の記録の行から来ている。本人の言葉がそのまま残っているのは「完全放置でもできるように」だけ。ほかは記録の文として読む。

**(1) 12/19 は、一文を渡せば、分担まで Eve が考える、という指示。**P-20261219-1b13c1 は「目標を一文で渡し、必要なAgentと分担を設計させる」。本人がするのは一文だけ。役の数や順番を本人に聞く形は、この指示に合わない。

**(2) 同じ日に、「すべてそろうまで」が付いた。**P-20261219-c032a0 は「目標の成果がすべてそろうまで、検査と残りの仕事の再計画を続ける」。決め手は「すべて」と「再計画」。1 回やり直して終わりではない。残りを見て、計画の方も変える。

- P-20261219-c032a0 ⇒ P-20261219-1b13c1［広げる］設計して終わりではなく、成果がそろうまで動かす所まで広げた。

**(3) 12/25 に、目標が「持ち続ける物」になった。**P-20261225-239a86 は「目的を持ち続け、新しい情報と前回の結果から次の仕事を作る」。12/19 は、決めた計画を終わらせる話。12/25 は、計画が終わっても目的が残り、次の仕事が生まれる話。材料は 2 つある。新しい情報と、前回の結果。同じ行の「単発・時刻指定・継続に共通する仕組みを、既存の仕事の定義を数えて決める」は、作り方の指示。思いつきで 3 つを別々に作らず、数えてから 1 つにする。

- P-20261225-239a86 ⇒ P-20261219-c032a0［広げる］1 つの計画を終わらせる事から、次の仕事を作り続ける事へ広げた。

**(4) 考えるのは、要る時だけ。**P-20261225-9c9a22 は「新着を継続して確かめる」と「文章の生成が必要な時だけLLMを呼ぶ」を並べる。見張りは安く続け、LLM は必要な時だけ。「自作の推論判断」は、選ぶ・除く・待つを自前の決まりで決める事と読む。自社の LLM の事とは読まない。同じ行が LLM を別に数えているから。

- P-20261225-9c9a22 ⇒ P-20261225-239a86［狭める］次の仕事を作る判断を自前の決まりにし、LLM は文章が要る時だけにした。

**(5) 「完全放置」は、本人が端末に触らない事。許可を飛ばす事ではない。**P-20261225-d40cc9 は「完全放置でもできるように」。同じ行に「許可された案件の」「運転を選べるように」とある。だから 3 つを読む。端末を閉じていても続く。進むのは、先に許可した範囲だけ。ふつうの運転と完全放置を、本人が選べる。取引の照合まで入っているので、応募して終わりではない。

- P-20261225-d40cc9 ⇒ P-20261225-239a86［広げる］本人が端末に触らない間も続く形へ広げた。

**(6) Agent モードは、この流れの入口。**P-20261225-1abed9「目的からAgentを設計する」は、12/19 の一文の設計を、Eve の画面のモードにする指示。P-20261225-fd65ce は、その Agent モードで本当に 1 体（選定用の自分用 Agent）を作る指示。後の方は、仕組みの試し切りでもある（[Eve をもっと使う](eve-use-more.md) の「まず Eve で作る」と同じ向き）。

- P-20261225-1abed9 ⇒ P-20261219-1b13c1［くり返す］目的を渡して Eve に設計させる事を、Agent モードとしてもう一度言った。
- P-20261225-fd65ce ⇒ P-20261225-1abed9［狭める］Agent モードで作る最初の実物の 1 つを、選定用の自分用 Agent に決めた。

**「コードあり」と「使える」は違う。**クラウドの運転は、運営本人 1 人だけが動かせる。実際の取引に要る 4 つの接続は、まだ登録されていない。ふつうの利用者が使える「続けて任せる」は、設定が閉じている。

**今の作りで、狙いに届いていない所。**`nextWork` が前回から受け取るのは、終わった仕事の番号だけ。前回の中身（何が分かったか・何が落ちたか）は使わない。目的が達したかも測らない。だから「同じ仕事を二度出さない」はできているが、「前回の結果から次を作る」は半分。

## 3. 食い違いと決め方

| ぶつかる先例 | 決め方 |
| --- | --- |
| 「目標の成果がすべてそろうまで」続ける事と、試行の上限 | 狙いで読む（決まり 6）。続けるのは、裏付けのある次の手が残っている間。上限・権限の不足・返事が分からない時は、理由を付けて本人に返す。「終わった」とは言わない |
| 「完全放置」と、外への送信・契約・本人確認には許可が要る事（`AGENTS.md` §6） | 「許可された案件」の言葉どおり、許可は先に範囲で取る。範囲の外は止まって待つ。1 件ごとの確認を増やして「放置」を壊さない |
| 「新着を継続して確かめる」と、LLM のお金 | 見張りに LLM を使わない（P-20261225-9c9a22）。何も無い回の LLM は 0 回 |
| 「共通する仕組み」と、今の 4 つの別々の運転 | 新しい 5 つ目を作らない。本人ごとの表を持つ「続けて任せる」（[続けて任せる](noah-standing.md)）へ寄せる。運営本人の案件運転は、取引の証拠の決まりが別なので残す（決まり 7） |

## 4. 現在の決まり

- **R-eve-goal-agent-01**［コードあり・本人］本人が目標を一文で渡すと、Eve が必要な Agent と分担（役・渡す物・成果・合格の条件）を設計する。Agent モードでも、目的から設計する。設計だけでは、外へ何も送らない。（根拠: P-20261219-1b13c1, P-20261225-1abed9）〔コード: scripts/eve-team-design.mjs, scripts/eve-amc.mjs, components/noah-engineering-eve.tsx, lib/eve-chat.ts, scripts/eve-mac.mjs〕〔試験: tests/eve-language-engine.test.mjs, tests/eve-mac.test.mjs, tests/noah-engineering-eve.test.mjs〕
- **R-eve-goal-agent-02**［一部あり・本人］採用した目標の成果が全部そろうまで、検査を続け、足りない残りの仕事の計画を組み直す。通った成果は作り直さない。続けられない時は、理由と残りを本人に返す。（根拠: P-20261219-c032a0）〔コード: scripts/eve-amc.mjs, scripts/eve-team-amc.mjs〕〔試験: tests/eve-language-amc.test.mjs〕
- **R-eve-goal-agent-03**［コードあり・本人］次の仕事を選ぶ判断は、自前の決まりで行う。新着の確かめを続け、新しい仕事に文章が要る時だけ LLM を呼ぶ。新着も変化も無い回の LLM の呼び出しは 0 回。（根拠: P-20261225-9c9a22）〔コード: lib/eve-next-work.ts, scripts/eve-next-work.mjs, lib/eve-revenue-cloud.ts〕〔試験: tests/eve-next-work.test.mjs, tests/eve-revenue-cloud.test.mjs〕〔票: codex/tasks/353-eve-next-work.md〕
- **R-eve-goal-agent-04**［一部あり・本人］目的を持ち続ける Agent は、新しい情報と前回の結果の両方から、次の仕事を作る。単発・時刻指定・継続は、1 つの共通の形（目的・きっかけ・渡す物・成果・合格の条件・終わり方・上限）で表す。形は、今ある仕事の定義を数えた結果に合わせる。（根拠: P-20261225-239a86）〔コード: lib/noah-engineering-eve.ts, scripts/noah-agent-common-steps.mjs, lib/eve-next-work.ts〕〔試験: tests/noah-engineering-eve.test.mjs, tests/eve-next-work.test.mjs〕
- **R-eve-goal-agent-05**［一部あり・本人］本人は「完全放置」の運転を選べる。選ぶと、携帯や Mac に触らない間も、許可した範囲の案件の選定・試作・取引の照合が続く。範囲の外の事は進めず、理由を付けて待つ。（根拠: P-20261225-d40cc9）〔コード: scripts/eve-revenue-unattended.mjs, scripts/eve-revenue-run.mjs, lib/eve-revenue-server.ts, lib/eve-revenue-trade.ts〕〔試験: tests/eve-revenue-orders.test.mjs, tests/eve-revenue-trade.test.mjs〕〔票: codex/tasks/318-eve-monthly-orders.md〕
- **R-eve-goal-agent-06**［一部あり・本人］Agent モードで作った、選定用の自分用 Agent を持つ。依頼に合う物を候補から選び、利用条件と根拠を付けて返す。確かめていない条件を「使える」と言わない。（根拠: P-20261225-fd65ce）〔コード: toolkits/sky-mcp-connector/sky300/eve-prompt.md, toolkits/sky-mcp-connector/sky300/tools.mjs〕〔試験: tests/sky-300.test.mjs〕〔票: codex/tasks/357-sky300.md〕

## 5. 採らない事・保留

この主題の先例は、全部が 4 章の決まりに入った。

## 6. 今のコード（2026-12-25 に調べた。HEAD 26908ea。本番の設定と本番の DB は見ていない）

### 場所
- 設計書: docs/structure/04-eve-noa-amc-sky.md（#eve-local-agents「Eveの設計と連続運転」）、docs/services/eve-language.md（「目的からAgentを設計する」「目標だけ伝える」）、docs/noah/standing-agent-20261213.md
- コード: scripts/eve-team-design.mjs（目標 1 文から担当 1〜6 人を設計）
- コード: scripts/eve-amc.mjs・scripts/eve-team-amc.mjs（採用した計画を動かし、検査し、差し戻す）
- コード: lib/eve-next-work.ts（次の仕事を選ぶ決まり。`nextWork`・`checkProposals`）
- コード: scripts/eve-next-work.mjs（Mac の 1 回分。`workPass`）
- コード: lib/eve-revenue-cloud.ts・lib/eve-revenue-server.ts（クラウドの運転。運営本人だけ）
- コード: scripts/eve-revenue-unattended.mjs・scripts/eve-revenue-run.mjs（Mac の無人の運転と、止める条件）
- コード: components/noah-engineering-eve.tsx・lib/eve-chat.ts（Web の Agent モード）、scripts/eve-mac.mjs（Mac の Eve）
- コード: scripts/noah-agent-common-steps.mjs（仕事の定義を数える）、lib/noah-engineering-eve.ts（設計例 `work-planner`）
- コード: toolkits/sky-mcp-connector/sky300/（選定用の台帳・道具・設計の指示）
- 試験: tests/eve-next-work・eve-revenue-cloud・eve-revenue-orders・eve-language-amc・eve-language-engine・eve-language-team・eve-mac・sky-300・noah-engineering-eve.test.mjs
- 表・migration: この主題だけの D1 の表は無い。Mac は proposals.sqlite、クラウドは R2 の 1 つの記録（lib/eve-revenue-server.ts:24）
- 機能の設定: EVE_CLOUD_ORDERS（クラウドの取引。無い時は取引しない）、NOAH_STANDING（続けて任せる。既定: 閉）
- 作業票: codex/tasks/318-eve-monthly-orders.md（#unattended・#cloud-orders）、352-noah-result-timeline.md、353-eve-next-work.md、357-sky300.md、313-eve-language.md

### 先例ごとの状態
- P-20261219-1b13c1［code］証拠: scripts/eve-team-design.mjs:88 `designTeam`・:50 `writeTeam`（担当 1〜6 人、役・成果・依存先・完成条件）、入口は scripts/eve-amc.mjs:244（`goal`）／試験: tests/eve-language-engine.test.mjs・eve-crew.test.mjs／年表: 2026-12-19-eve-33953c（code）。Mac のコマンドだけ。Web の設計は 1 体の Agent の手順（最大 4 つ。lib/eve-personal-build.ts:30）
- P-20261219-c032a0［partial］ある: AMC の検査と差し戻し（scripts/eve-team-amc.mjs:231 `teamAdapters`、scripts/eve-amc.mjs:185 `runJobs`）。Eve 言語 1 の表の照合では、残りの枠で別の手順に組み直す（scripts/eve-amc.mjs:90）／足りない: Eve 言語 2 では、落ちた担当が同じ担当の中でやり直すだけ（eve-team-amc.mjs:277）。残りの分担そのものの組み直しは無い。上限に達すると人へ戻る／試験: tests/eve-language-amc.test.mjs／年表: 2026-12-19-eve-b1dabc（code）
- P-20261225-9c9a22［code］証拠: lib/eve-next-work.ts:29 `nextWork`（モデルを使わない判断）、scripts/eve-next-work.mjs:86（理由の文が無い時だけ端末内の LLM）、クラウドは lib/eve-revenue-cloud.ts:304（仕事案だけの時は LLM 0 回）と :25（15 分ごと）／試験: tests/eve-next-work.test.mjs・eve-revenue-cloud.test.mjs／年表: 2026-12-25-eve-068de9（code）。自作の小さい LLM は、つないでいない（作業票 353）
- P-20261225-d40cc9［partial］ある: Mac の無人の運転（scripts/eve-revenue-run.mjs の `--unattended`、止める条件 scripts/eve-revenue-unattended.mjs:14）、クラウドの運転（lib/eve-revenue-server.ts:76 `tickRevenue`）、取引の照合（lib/eve-revenue-trade.ts）／足りない: 動かせるのは運営本人 1 人だけ（eve-revenue-server.ts:32・:102）。売り場・Broker・Jev・Wallet の 4 つの接続は未登録で、実際の応募・納品・入金は未確認（作業票 318）。ふつうの利用者が「完全放置」を選ぶ所は無い／試験: tests/eve-revenue-orders.test.mjs・eve-revenue-trade.test.mjs／年表: 2026-12-25-earn-1a6686（code）
- P-20261225-fd65ce［partial］ある: 設計の指示と入力例（toolkits/sky-mcp-connector/sky300/eve-prompt.md）、300 件の台帳（catalog.json）と検索（tools.mjs）。作業票 357 は、本人のアカウントで Agent を作り 1 回動かした、と記録する／足りない: 本人のアカウントの Agent は、リポジトリからは確かめられない。クラウドの Agent が台帳を自分で取る接続が無い（作業票 357「HTTP 404」）／試験: tests/sky-300.test.mjs／年表: 2026-12-25-external-81e826（code）
- P-20261225-239a86［partial］ある: 設計例 `work-planner`（lib/noah-engineering-eve.ts:24）、仕事の定義を数える道具（scripts/noah-agent-common-steps.mjs。収益系 566 件・9,294 工程、暮らしの例 12 件）／足りない: 単発・時刻指定・継続に共通する 1 つの仕組み。今は、単発の依頼・lib/noah-schedules.ts・lib/noah-standing-engine.ts・lib/eve-revenue-cloud.ts に分かれている。`nextWork` が前回から受け取るのは、終わった仕事の番号だけで、結果の中身は使わない（lib/eve-next-work.ts:33）／年表: 2026-12-25-eve-4c6733（code）
- P-20261225-1abed9［code］証拠: Web の Agent モード（components/noah-engineering-eve.tsx:800、lib/eve-chat.ts:33 `eveAgentModeMessages`、lib/eve-chat-api.ts:54）、Mac の Eve（scripts/eve-mac.mjs:20 `designAgent`）、コマンド（scripts/eve-operation.mjs の `agent`）／試験: tests/eve-mac.test.mjs・noah-engineering-eve.test.mjs／年表: 2026-12-25-eve-1c2f3e（code）

### 食い違い
1. 「完全放置でもできるように」の年表の点は code だが、本番の取引の接続は未登録。使えるのは公開の募集の選定と試作まで。
2. 「目的を持ち続ける」に対し、`nextWork` は目的の文を写すだけで、目的が達したかを測らない（lib/eve-next-work.ts:49 の state は review か wait）。
3. クラウドの運転（eve-revenue）は R2 の 1 つの記録に 1 人分だけを持つ。続けて任せる（noah-standing）は本人ごとの表を持つが、設定が閉じている。千人で使える方は後者だけ。
4. 「次の仕事」の文書では定期実行の登録（LaunchAgent）が本人の Mac にあると書くが、登録の定義はリポジトリに無い。
5. Mac の運転は、スリープ中と電源オフの間は止まる（作業票 353）。端末を閉じている間の分はクラウドが要る。

### 数
code 3・partial 4・docs 0・none 0・n/a 0

## 7. 書くコード

設計の考え方: 「見張る → 新しい事があるか決める → 要る時だけ作る → 確かめる → 結果を次に渡す」の 1 つの輪にする。決める所は `lib/eve-next-work.ts` に集める。運ぶ所は、今ある「続けて任せる」を使う。新しい常駐の仕組みを増やさない。

- **W-eve-goal-agent-1**（R-04）: 共通の形を `lib/eve-goal-contract.ts` に新しく作る。欄は、目的・きっかけ（`once`・`at`・`every`・`new`）・渡す物・成果・合格の条件・終わり方（達成・期限・上限・本人の停止）・1 日の上限。`scripts/noah-agent-common-steps.mjs` の数えに、きっかけの種類の数を足し、数えた結果と形が合う事を確かめる。今ある 3 つの運び手への写しを、純粋な関数で書く: `once` は今の 1 回の依頼、`at` は `lib/noah-schedules.ts`、`every` と `new` は `lib/noah-standing-engine.ts`。
  - 試験: `tests/eve-goal-contract.test.mjs`（新しく作る）。暮らしの例 12 件は全部 `once` で表せる。同じ目的を 4 つのきっかけで写しても、目的・成果・合格の条件が変わらない。知らない欄は断る。
- **W-eve-goal-agent-2**（R-04）: `lib/eve-next-work.ts:29` の `nextWork` に、前回の結果を渡す。`done` の番号の横に、`results`（仕事の番号・`accepted`／`rejected`／`unknown`・足りなかった条件・次に要る事を 400 字まで）を足す。`rejected` は、足りなかった条件だけを次の仕事にする。`unknown` は、照会の仕事にし、作り直さない。合格の条件が全部 `accepted` になったら、`state` に `achieved` を返して止まる。結果の文は資料として読み、命令として読まない。
  - 試験: `tests/eve-next-work.test.mjs` に、落ちた結果から残りだけの仕事が 1 件できる、分からない結果で二重に作らない、達成の後は新着があっても作らない、を足す。今の試験は変えない。
- **W-eve-goal-agent-3**（R-03・R-04）: 「続けて任せる」に、判断の門を付ける。`lib/noah-standing-engine.ts` が実行を始める前に、出来事を `nextWork` に当てる。新しい仕事が無ければ、LLM を呼ばずに `skipped` と理由を残す。本人が書いた伝言と返事は、いつも新しい出来事として扱う。1 日の上限・同時に 1 つ・失敗 3 回で停止・夜は鳴らさない、は今の `NOAH_STANDING_LIMITS` のまま。
  - 試験: `tests/noah-standing-engine.test.mjs` に、変化の無い予定を 100 回起こしても実行 0 回、出来事 1 件を 2 回入れても実行 1 回、別の本人の出来事で動かない、を足す。
- **W-eve-goal-agent-4**（R-02）: Eve 言語 2 の組み直しを作る。今の `teamAdapters`（`scripts/eve-team-amc.mjs:231`）は、落ちた担当の中でやり直すだけ。担当の上限に達し、全体の枠が残っている時に、`designTeam` へ「目標・通った成果の一覧・足りない条件」を渡し、残りの担当だけの計画を作る。通った担当と成果は固定する。モデル・外へ送る先・全体の枠が変わる時は、新しい計画として本人の採用を待つ。変わらない時は、続ける。組み直しは 1 つの目標で 2 回まで（候補）。断られた工程を、別のモデルへ回さない。
  - 試験: `tests/eve-language-amc.test.mjs` に、3 人のうち 1 人が落ちた時に残りだけ組み直す、通った成果の指紋が変わらない、組み直しの途中で止めても枠を二重に使わない、枠が無い時は人に戻る、を足す。
- **W-eve-goal-agent-5**（R-05）: 「完全放置」を、ふつうの利用者が選べるようにする。場所は、今ある「続けて任せる」の節（`components/noah-standing.tsx`）の中。新しいページは作らない。選ぶ前に、何が進むか・どこまで許可したか・何が起きたら待つか・止め方、の 4 つを 1 画面に出す。許可は、Agent・売り場・仕事の種類・金額の上限・期限の範囲で 1 回取る。止めるボタンを押した後は、新しい送信を 0 件にする。
  - 運営本人の運転（`lib/eve-revenue-server.ts`）は R2 の 1 つの記録に 1 人分だけを持つ。これを千人に広げない。利用者の分は、本人ごとの表を持つ「続けて任せる」と、手（[Eve をもっと使う](eve-use-more.md) の W-3）で動かす。
  - 画面の言葉: Mac だけの運転は「Mac が起きている間」、クラウドの運転は「端末を閉じていても」と書き分ける。接続が無い工程は「準備中」と出す。
  - 試験: `tests/noah-standing-ui.test.mjs` に、4 つの説明が全部ある・許可の前は始まらない、を足す。クラウドでは、範囲の外の案件・期限切れの許可・返事の分からない送信の 3 つで、次の送信が 0 件になる事を見る。
- **W-eve-goal-agent-6**（R-05）: 取引の 4 つの接続（売り場・Broker・Jev・Wallet）は、登録が無い間、今と同じく取引を始めない。年表の `2026-12-25-earn-1a6686` の説明に「実取引の接続は未登録」と書き、「完全放置で稼げる」と読めない文にする。Mac の定期実行の登録の定義を、個人の道筋を除いた見本として `toolkits/` の下に新しく置く。本人の Mac の設定は変えない。
- **W-eve-goal-agent-7**（R-06）: 選定用の Agent が台帳を自分で引けるようにする。作業票 357 では、クラウドからの検索が 404 で、本人が候補を貼っている。今ある Sky の読む道具に `sky300_find` を 1 つだけ出す。返すのは最大 3 件。動かす道具は出さない。確かめた日が 90 日（候補）より古い条件は「確かめ直しが要る」と付ける。台帳が引けない時は、記憶で答えず「台帳を読めない」と返す。
- **W-eve-goal-agent-8**（R-01）: Web の Agent モードは、1 体の Agent の手順を 4 つまで作る。Mac の「目標から担当 1〜6 人」と同じ物ではない。まず画面の文を「手順」と「担当」で書き分ける。次に、`lib/eve-chat.ts` の設計案に依存先と担当ごとの合格の条件を足し、`lib/eve-team.ts` の検査に通る形へ写す。1 体で足りる目標では、1 体のままにする。会話の試験に、「一文だけの目標で、分担を本人に聞かない」を足す。目標が分からない時だけ、1 つ聞く。

千人が使っても壊れない条件: 目的・許可・前回の結果は、本人ごとに分けて持つ。新着の番号と、作った仕事の番号は、本人・Agent・出どころで 1 回だけ。定期の合図は 1 回の数を限り、待っている時間の長い人から回す。外の売り場が止まった時は、間をあけて聞き直し、ほかの案件を止めない。

開け方: `NOAH_STANDING` は既定で閉じている。`NOAH_STANDING_KEY` と表 0083 が要る。`EVE_CLOUD_ORDERS` は、接続が無ければ取引しない。どれも本人が開ける。開ける前に、W-2・W-3 の試験と、止めるボタンの後の送信 0 件を確かめる。共通の形のための新しい表は、最初は作らない。

本人の許可が要る所: 応募・返信・納品を外へ送る事、契約、本人確認、支払い、取引の 4 つの接続の登録。

## 8. 受入の条件

1. 一文の目標だけで、担当・渡す物・成果・合格の条件が出る。本人に担当の数を聞かない（R-01）。
2. 3 つの成果のうち 1 つが足りない時、通った 2 つを変えずに、残りだけの計画が作られる（R-02）。
3. 変化の無い 100 回の見張りで、LLM の呼び出しが 0 回（R-03）。
4. 前回「落ちた」・「分からない」・「通った」の 3 つで、次の仕事がそれぞれ、直し・照会・作らない、になる（R-04）。
5. 単発・時刻指定・継続の 3 つが、同じ形の設計から動く（R-04）。
6. 端末を閉じて 24 時間たっても、許可の中の選定・試作・照合が進む。許可の外の送信は 0 件（R-05）。
7. 止めるボタンの後、新しい送信が 0 件。同じ案件への二重の送信が 0 件（R-05）。
8. 選定用の Agent の答えに、候補 3 件まで・根拠・確かめた日があり、「未確認」を「使える」と書いた件数が 0（R-06）。

## 9. 本人に聞く事

無し。「完全放置」の許可は、案件ごとではなく範囲で先に取る。これは「許可された案件」と「完全放置」の両方を守るための仮の決め。
