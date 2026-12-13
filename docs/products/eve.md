# Eve — くわしい記録

[READMEへ戻る](../../README.md#eve) · [製品ごとの詳細の一覧](README.md)

Eveの相談、Agent Engineering、工程と検収、開発資金の画面の説明と、確認の記録を置く場所です。READMEには、入口の説明と画像だけを置きます。

## 新しい記録（上が新しい）

新しい記録は、この見出しのすぐ下に `- YYYY-MM-DD 内容（task 番号・PR）` の形で足します。

- 2026-12-13 Eveの相談入力欄の左の「＋」からビルド用LLMを選べる。設定は開いている会話の設計案に引き継ぎ、案ごとに変更できる。「モデルを繋ぐ」から利用状況を確認し、Mac版では取得容量を確認して準備し、利用可能になったモデルを選べる。MCPは本人の接続一覧を30秒、操作定義を5分間メモリで再利用し、選んだ文章生成ツールのフォームで送信を確認する。GitHubとHugging FaceのURLは名前の検索にのみ使う。本人の依頼で成功した900文字以内の手順を確認後に保存する。Huihui Qwen3 4Bは同意した版のみMacで試用・手動ビルドできる（task 194・[PR #327](https://github.com/iceiceice999/rock/pull/327)）。
- 2026-12-13 README の Eve の節に「エージェントエンジニアリング」の定義を足した（本人の指示）。定義・公式・3 つの層・他社の同じ言葉との違い。元は `docs/services/eve-si-design.md` 1 章と `docs/services/agent-engineering-rules.md` 0・2・3 章。実装は変えていない。
- 2026-12-12 Eve の端末自己紹介（暗号化 presence）、`run-on-device` 同期、端末予算に基づくモデル選択、依頼元→本人端末→クラウドの配置判断を追加した（task 194・[PR #307](https://github.com/iceiceice999/rock/pull/307)）。旧 Pixel 経路は維持。端末/署名/本番は未受入。
- 2026-12-11 学習の入口の第 2 段を作った。成果データの画面に「専門家の学習に使ってよい」の節（注意の文 `eve-learning-notice/1`・工程・期間・確かめる欄・同意と取り消し・自分の記録の結果）と本人用の API `/api/noah/learning`、判定の保存を足した。設定 `EVE_LEARNING_GATE` は閉のままなので、画面も動きもまだ変わっていない。表の移行 0072 は本番の D1 に当てていない。詳しくは [学習の入口](../services/eve-learning-gate.md)（task 248）。
- 2026-12-10 Eve が作る単位を「役割 × 分野」のマスにする式（負の周期表）と、設計図を本人の過去に当てて合わせる式（過去で試す）を追加（task 177。毎日の作る順へのつなぎはまだ）。

- 2026-12-11 モデルの棚を、Eve の流れにつないだ（設定は全部が既定で閉。画面と動きはまだ変わっていない）。開けると、新しく作る Agent の「つなげる LLM」を、例題に通った物の中から棚が選び、Agent の詳細に選んだ理由を 1 行で出す。まだ 1 つも測っていないので、開けても今のまま動く。設計は[モデルの棚をつなぐ設計書](../noah/model-shelf-wiring-20261211.md)（task 249・PR #286）。
- 2026-12-08 Eveを「作りたい物に最も合うLLMをつないでAgentをビルドするsi」と位置づけ、どんな端末にもつながる設計にした（本人決定）。最終形から逆にたどった6つの段と既定案は[Eveがどんな端末にもつながる](../services/eve-any-device.md)。画面と動きはまだ変わっていない。2〜5段目の実装は task 194。

## 2026-12-08 にREADMEから移した記録

以下は、2026年12月8日までREADMEにあった文章です。文は変えずに、リンクの行き先だけをこのページの場所に合わせて直しています。

<!-- moved-from-readme:start -->

<a name="eve"></a>

### Eveに、やりたいことを伝える

開発資金を集めてAgentを改善する設計では、各人が対象Agentを選び、作者はeve.siでその予算を使う仕事を提案します。確定した開発費と出資者ごとの分配額を手元で試算できます。[開発予算と配当の試作](../noah/agent-fund-trial.md)

運営の画面（`/noah/review/fund`、審査者だけ）では、Agent ごとの「1 人 1 か月あたりの平均の稼ぎ」の見込みと実績を、提供元が署名した入金の記録だけで出します。「次の 30 日でいくら稼ぐか」をお金を賭けない形（PAPER）で記録し、期日の後に実績で答え合わせをします。帳簿の値は確かめた収益と準備金だけで決め、Agent を止めても動きません。お金を集める・配る操作はありません。[設計と実装](../services/eve-noah-agent-fund.md)

もう 1 つの運営の画面（`/noah/review/support`、審査者だけ）では、Agent を作る人（エージェントエンジニア）ごとに、保守と改善の記録・ほかの Agent に受け継がれた数・計算量あたりの稼ぎを並べ、支援の候補を選ぶ材料にします。計算量あたりの稼ぎは、照合済みの入金と同じ仕事の利用量（仕事の件数・道具の呼び出しなど。単位ごとに別）を組にして出します。支援金を払う操作はまだありません。[設計と実装](../services/eve-noah-agent-fund.md)

「今週の学習メモを、次に調べたいことと一緒に整理したい」。Eveでは、まず依頼を自分の言葉で書きます。入力欄の下で実行先・担当・基盤モデルを確認し、その仕事をどこに任せるか選びます。

![Eveに学習メモの整理を入力し、実行先・担当・基盤モデルの確認欄を開いた画面](../assets/readme/eve-request.png)

*Web版の実画面。依頼を書いたところで、実行先はまだ接続していません。* 会話は履歴から、依頼した仕事と成果は「仕事と成果」から開けます。実行には本人確認とToolへの接続・権限が必要です。[Eveを開く](https://avoado.si/os/eve)

<details>
<summary>Eveが依頼を工程に分け、成果を検収する仕組み</summary>

#### 仕事の工程と検収

<img src="../assets/readme/eve-workflow.svg" alt="Eveの仕事環境のコンセプト" width="100%" />

Eveが目的を聞き、必要な道具とAgentを組み合わせます。AMCが工程・担当・合格条件を決め、Jevが結果を独立して検収します。下のデモでAMCの実行、別プロセスでの検収、差し戻しと再計画を試せます。成果の編集・持ち出しは、その仕事の保存方式に従います。

```sh
npm run amc:cycle -- demo
```

工程の組み合わせ、見積り、会社受注の分配を計算するライブラリと、募集文面を判定するCLIがあります。外部への応募・契約・納品・送金までの接続は開発中です。[仕事の計画](../sky-work-loop.md) · [実行・停止・復旧](../amc-goal-orchestrator.md#goalから逆算するローカル実行と再計画)

</details>

<details>
<summary>Eveのコードと担当設定</summary>

| コード | 内容 |
| --- | --- |
| [app/os/eve/](../../app/os/eve/) / [components/sky-chat-workspace.tsx](../../components/sky-chat-workspace.tsx) | 会話・仕事・Toolの画面 |
| [lib/workflow.ts](../../lib/workflow.ts) / [lib/work-store.ts](../../lib/work-store.ts) | 状態遷移・本人別保存・revision競合判定 |
| [docs/structure/04-eve-noa-amc-sky.md](../structure/04-eve-noa-amc-sky.md) | Eveと担当構成・実行・評価の責任 |
| mii本体の組立設計（OS共通・4 Tower＋専用Hub） | [本体HW1: 型番・端子・配線](../mii/design/19-body-hardware.md) / [共通OS](../mii/design/14-common-os.md) / [開発用検証装置](../mii/design/18-parts-wiring.md) |

担当設定は[全社役割台帳](../../data/company-role-map.json)、[営業担当台帳](../../data/revenue-role-map.json)、[担当別の設定](../../.cursor/agents/)にあります。

</details>

### READMEの末尾にあった追記

Eveの開発相談（`/noah/engineering`）は、入力例から会話を続けてAgentの設計案を作り、選んだ案だけをNoahの下書きへ保存できます。新しい会話履歴は使用中のブラウザーのIndexedDBに保存し、返答生成には直近の会話をクラウドへ送ります。Noahサーバーには本文・返答を蓄積しません。書き出し・会話の再開・保存競合の検知に対応します。設計案の接続・動作は未検証で、コードと権限の設定、試運転は既存の手順で行います。

Eve Newsで出典付きの下書きを本人の端末で作るときは、導入済みのローカルモデルを同じ架空原稿で比較して選びます。使いたいモデル名を `EVE_NEWS_MODEL` に指定することもできます。仕事の工程ごとの選び方と、記事・調査・開発・顧客対応・販売・教育・暮らしで作る成果は[モデルとデータの設計](../noah/agent-models-and-data.md)で確認できます。

<!-- moved-from-readme:end -->
