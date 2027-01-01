# 06 名前の正本（2026-11-02）

リポ内の名前はこの表に揃える。表にない呼び方を見つけたら、本文を直すのではなく、まずこの表に「旧名」として追記してから直す。

## 外から見える名前（ユーザー・サイト・CM・PDF）

| 正式名 | 何か | ドメイン | 旧名・揺れ（本文からは消す） |
| --- | --- | --- | --- |
| **avokado** | 会社・ブランド | — | avocado, AVOKADO（大文字はロゴ表記のみ可） |
| **mii** | 建築・暮らしに埋め込む物理端末 | avocadomini.si（将来 mii.si を検討） | avocadoMini, avocado mini, Mini, R5（R5は設計世代の番号として内部で残す） |
| **マイコン**（仮） | 手に持つ小さい端末の、売る時の名前（R-mii-hardware-05）。部屋に置く Tower と Hub の名前は mii のまま（仮の決め。R-mii-hardware-13） | — | 試作機の呼び名は Cardputer ADV。売り始めるまで、README と公開の文には使わない |
| **Eve**（読みは「エヴァ」、ロゴは「ėṿė」。2026-12-29） | avoado.si 全体の総称。メインは相談画面。依頼→仕事→成果の窓口。作者向け機能 **Agent Engineering** で既存LLMから担当をビルドし、複数のAgentを組み合わせる（2026-12-03） | avoado.si/noah/engineering。eve.si は Eve の名前（2026-11-24 本人決定。ドメインの所有は未確認） | Zema（旧名。仕事の実行層の意味で内部名に残す）, イブ |
| **Noah** | Eve の副画面。Agentを集める・つなげる・載せる場所。情報・Tool・コミュニティとEveへの導線も持つ | avoado.si/noah | Jennifer, Smith, Sky, smis（公開画面の旧名） |
| **RockstarOS** | どのハードでも同じ内部実行基盤。avoado.siの公開サービス・接続画面の総称にはEveを使い、RockstarOS／Rockstar IDをサービス名として出さない | — | Rockstar OS, Rock, rock, rocketstar（別物: docs/rocketstar-design は旧設計資料）, dev.rock（内部識別子として残す） |
| **Pro** | AI専用PC（今は構造整理の対象外） | avocadopro.si | avocado Pro, avokadoPro |
| **アキラ決済** | Noahで公開Agent・Toolの買い切り利用権を購入する決済 | avoado.si/noah | Sky決済、Sky Market決済 |

## 内側の名前（コード・設計書・会話で使う。ユーザーには見せない）

| 名前 | 役割1行 | 主なコード | 旧名・統合先 |
| --- | --- | --- | --- |
| **Eve** | 会話を Goal（目的・入力・期待成果・予算）に変え、Tool・Agent・実行先をつないで「担当」と組み合わせを形にする（2026-11-24 に Noa を統合） | lib/eve-*.ts, lib/eve-agent-*.ts, components/sky-chat-workspace.tsx, components/eve-object-agent-creator.tsx, app/api/llm/local-agent | Zema chat（lib/zema-chat-session.ts は Eve 配下へ）、**Noa**（2026-11-24 に Eve へ統合） |
| ~~Noa~~ | 2026-11-24 の本人決定で Eve へ統合。つなぐ役は Eve が持つ | （Eve の行へ） | **Smith**（旧名）→ Noa → Eve。コード内の `smith`・`noa` の識別子と API は変えない |
| **AMC** | avokado Mission Control。Goalを工程に分解し、担当・順序・合格条件を持つ | lib/amc-*.ts, lib/jennifer-amc-*.ts, data/amc/, app/amc | **Jennifer**（project chief of staff。役割がAMCと重複するためAMCへ統合。lib/jennifer-*.ts は amc/ 配下へ） |
| **Jev** | 成果を独立に評価する remote evaluator。権限は持たない | lib/jev-*.ts, app/api/jev-evaluation | — |
| **Spider** | コードと接続先を巡回して不具合・権限逸脱を探す検査役（雲が歩く軌跡のアニメーション） | lib/spider-*.ts, components/spider-workspace.tsx, toolkits/spider-guard, .github/workflows/spider-codeql.yml | — |
| **Sky** | Noah の中でカタログ・Tool・MCP/A2A・SDK を担当。Eve の候補選択にも使う | lib/sky-*.ts, components/sky-workspace.tsx, app/api/sky, services/sky-web | [旧公開画面は Noah に統合](04-eve-noa-amc-sky.md#integrated-roles)。API・保存識別子は維持 |
| **Work / Job / Receipt** | 仕事の状態遷移・保存・署名済み領収 | lib/workflow.ts, lib/work-*.ts, lib/receipt-signature.ts | Zema（実行層の旧名） |
| **Broker** | 本人の承認・予算・端末の権限を実行に渡す門番 | lib/a2a-broker-*.ts, lib/agent-control-plane.ts | — |
| **Wallet** | 残高・予約・台帳・精算（天引きの実装場所） | lib/wallet*.ts, lib/settlement.ts, services/sky-billing | Fund（旧名の一部） |
| **Game** | mii・ブラウザ向けの遊びの実行枠と作者SDK | lib/game-*.ts, sites/avocado-mini/creator-kit | — |
| **Luna / Sol / Astra** | モデルの役割名（調査・実装 / 監視・実行 / 設計レビュー）。製品名ではない | lib/sky-model-routing.ts | — |
| **Mr / DORA OS** | 2026-09のTelegram bot時代の名前。歴史 | toolkits/mr, vendor/mr | archive扱い（削除はしない） |

## 2027-01-01 設計の言葉（設計の段。コードはまだ無い）

[穴の地図](../services/eve-design-gaps-20270101.md)の 12 本の設計書で使う言葉。2027-01-02 に、本人の一任で、設計書の中の問いを決めた（本人は、いつでも変えられる）。全部が「設計した」の段で、コードはまだ無い。画面に出す製品の名前ではない。

| 言葉 | 意味 | 設計書 |
| --- | --- | --- |
| 手間の通帳 | 本人が使った時間と手数を、端末の中で、聞かずに測る記録。種類は 6 つ（伝える・待つ・確かめる・直す・探す・手続き）。自分でやりたい分は、手間に入れない | [理念の物差し](../services/eve-effort-ledger-20270101.md) |
| 段（証拠の段） | 「できた」と言う前の、証拠の段。0（設計した）から 8（入金があった）まで。今ある 4 つの段は 3〜6 に当たる。製品や機能は、「使える」を 5 から、「できた」を 6 から言う。仕事 1 件の状態の「完了」とは別の物 | [理念の物差し](../services/eve-effort-ledger-20270101.md) |
| 到達の印 | 初めて開いた人が、どこまで進んだかの印。印 1（開いた）から印 8（30 日後も）まで。端末の中に残す。証拠の段とは別 | [初めての 1 回と、次の朝](../services/eve-first-morning-20270101.md) |
| 検算 | Jev が、元の資料から計算し直して、成果と比べる事 | [検算](../services/jev-recompute-20270101.md) |
| 指示の文 | 依頼の原文から、書き込まれた表の行を除いた部分。本人が画面で条件を押して足した 1 文も、終わりに入る | [検算](../services/jev-recompute-20270101.md) |
| 条件の型 | 合格条件を、決まった部品で書いた物。答えを書く欄が無い | [検算](../services/jev-recompute-20270101.md) |
| つなぎの語 | 条件にも形にもならない語（「の」「を」「だけ」など）。決めた一覧にある語だけ | [検算](../services/jev-recompute-20270101.md) |
| 保存した手順 | 一度うまくいった仕事の、条件・計算・出す形・確かめ方。答え・合格・許可・受領は入れない | [保存した手順](../services/eve-saved-steps-20270101.md) |
| 依頼の版 | 本人が依頼の中身を変えるたびに、1 進む番号。書き込みの番号（`revision`）とは別 | [続きから頼める](../services/work-continue-20270101.md) |
| 本人の 1 回 | 本人にしかできない事を、まとめて 1 度、押すだけにした形 | [理念の物差し](../services/eve-effort-ledger-20270101.md) |
| 名札 | 端末の中の Eve の重みの、1 枚の表（名前・大きさ・照合値・受け取り先・公開してよいと決めた記録） | [端末の中の Eve を 1 本にする](../services/eve-on-device-one-20270101.md) |
| 動く場所 | 依頼を動かす 4 つの所。1 携帯（モデルなし）、2 携帯（土台と部品）、3 本人の PC、4 クラウド（本人がスイッチを切った時だけ） | [端末の中の Eve を 1 本にする](../services/eve-on-device-one-20270101.md) |
| 記録票 | 学習 1 回ごとに 1 枚書く記録。何ができるようになったか・いくらかかったか・採るか捨てるかを残す | [学習と試験の台帳](../services/eve-training-ledger-20270101.md) |
| 試験の台帳 | 試験ごとに、まだ見ていない試験か、もう見た試験かを管理する 1 つの台帳 | [学習と試験の台帳](../services/eve-training-ledger-20270101.md) |
| 本人の台帳 | 本人の作品・仕事・予定を、端末の中に覚える表 | [勝手に気づく](../services/eve-quiet-notice-20270101.md) |
| 機会の台帳 | 募集の情報の表。行ごとに、出どころと確かめ日を持つ | [勝手に気づく](../services/eve-quiet-notice-20270101.md) |
| 3 つの深さ | 「勝手に」を分けた物。深さ 1 気づく、深さ 2 準備する、深さ 3 出す。出すのは本人の 1 回で、Eve は送らない | [勝手に気づく](../services/eve-quiet-notice-20270101.md) |
| 差し出し | Eve が見つけた物を、本人に先に知らせる事。全部の仕組みで、1 日 1 件までの 1 つの枠（候補） | [勝手に気づく](../services/eve-quiet-notice-20270101.md) |
| 候補の台帳 | 稼ぐ候補を、1 行ずつ持つ表。同じ物かは、本人と、何を指すか（`ref`）の組で見分ける | [最初の 1 円](../services/noah-first-yen-20270101.md) |
| 今日の 1 回 | 用意ができた稼ぐ候補を、本人が押すだけの形で並べる所（3 つ。候補） | [最初の 1 円](../services/noah-first-yen-20270101.md) |
| 確かめ中 | 入金の見せ方の 1 つ。「入金（確かめ済み）」の合計に入らない入金を、件数だけで出す | [最初の 1 円](../services/noah-first-yen-20270101.md) |
| 控えの目録 | 暗号の控えの、機械が読める 1 枚の表。控え 1 つに 1 行。非公開の置き場に置く | [失っても戻せる](../products/recovery/design-20270101.md) |
| 非公開の置き場 | 本人の GitHub の非公開のリポジトリ。原文と未公開の成果物を、暗号にして置く | [失っても戻せる](../products/recovery/design-20270101.md) |
| 再開の記録 | 会話ごとに 1 つ書く、平文の記録。見出しは決まった 8 つ。公開の側に置くのは、これだけ | [失っても戻せる](../products/recovery/design-20270101.md) |
| 本の目録 | みんなのメモリで、どの本にどの版があり、片の照合値が何かを書いた表。中身と、だれが預かっているかは書かない | [みんなのメモリ（仮称）](../services/noah-shared-memory-20270101.md) |
| みんなのメモリ（仮称） | 端末の中で暗号にして片に分け、端末に少しずつ預ける記憶。預かった 1 人では読めない（読める条件と、守れない事は、11 番の 3.10）。AI が付けた仮の名前で、本人が決めた名前ではない | [みんなのメモリ（仮称）](../services/noah-shared-memory-20270101.md) |
| 第 1 歩〜第 3 歩 | みんなのメモリを作る順。第 1 歩は自分の端末の輪、第 2 歩は招いた人の書庫、第 3 歩はみんなの書庫。第 2 歩のコードは、別の目の点検・悪い案内役の試験・法務の答えがそろうまで main に入れない | [みんなのメモリ（仮称）](../services/noah-shared-memory-20270101.md) |
| 案内役 | 片の行き先を決め、端末どうしをつなぐサーバー。中身と鍵は読めない。第 2 歩からいる | [みんなのメモリ（仮称）](../services/noah-shared-memory-20270101.md) |
| 読む許し | 本を読み戻す時に、本人の端末が、片を持つ人と鍵の持ち手へ出す、期限つきの許し | [みんなのメモリ（仮称）](../services/noah-shared-memory-20270101.md) |

## 使ってはいけない言い換え

- 「Smith」「Noa」→ Eve（2026-11-24 に統合。コード識別子と API は変えない）。「Zema」→ 文脈で Eve（会話）か Work（実行）。「Jennifer」→ AMC。
- 「avocadoMini」→ mii。「Mini」単独は mii の意味でなら可、ただし新規本文では mii。
- 「si」= AI の表記（2026-10-13の決定）。本文の AI 表記は si のまま。API/enum/パスは変えない。
- 製品が何個あるかを数えるときは外側の表だけを数える（会社1、物理端末1、入口1、場所1、基盤1、PC1）。

## 名称変更の実施ルール

1. 表示文字列と設計書 → 先に直す（Codex task 03）。
2. コード識別子（`smith`, `jennifer`, `avocado-mini`）→ 別タスクで、import全置換＋テスト通過を条件に直す（Codex task 04）。旧名は型エイリアスで1世代残す。
3. 外部ID（API path、D1 table、enum、環境変数）→ 変えない。変える場合は互換レイヤーと移行手順を同じPRに入れる。

公開UIはEveとNoah。内部Noaと公開Noahを同一の識別子変更として扱わず、API・保存契約は維持する。

## 「マイコン」を外に出す前の調べ（2026-12-25）

| 調べる事 | 結果 |
| --- | --- |
| 同じ名前の登録があるか | **未確認。** [J-PlatPat](https://www.j-platpat.inpit.go.jp/) の商標検索（称呼「マイコン」、電子計算機・玩具・通信の区分）は、まだ行っていない |
| 名前として守れるか | **未確認。難しい見込み。** 「マイコン」は小さい計算機の一般の呼び名でもあるので、登録の有無と一緒に、名前として守れるかも見る。商品の普通の呼び名だけの商標と、品質などを普通に表すだけの商標は、登録が難しいとされる（商標法 3 条 1 項 1 号・3 号。特許庁の「[登録できない商標](https://www.jpo.go.jp/system/trademark/shutugan/tetuzuki/mitoroku.html)」で確かめる）。ほかの語や図形との組み合わせを、一緒に調べる |

外の情報は、この作業では確かめていない（上の表の 2 つのリンクも開いていない）。専門家の判断ではない。商標の出願と販売の開始は、本人の許可が要る。
