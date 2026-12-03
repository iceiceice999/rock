# 04 Eve / Noah — EveでAgentをビルドし、Noahで自分の端末に追加する

**Eveは作者の依頼からAgentをビルドし、利用時には各Agentの共通知能となる。Noahは完成したAgentやモデルを探し、自分の端末へ追加するストア。** 作者自身も、共有されたAgentを受け取る人も同じ追加手順を使う。端末ごとの準備・更新・削除と選択共有をNoahで扱う。

この文書の既存pathを維持してリンク切れを防ぐ。今回の変更は設計と文書の更新で、既存コード・API・DB・料金契約の移行、実モデルの品質受入は別に記録する。[機械可読契約](../../data/eve-noah-design.json)／[本人の決定](07-decisions-from-minutes.md#追加の本人指示)。

<a id="eve-noah-purpose"></a>
<a id="eve-build-noah-add"></a>

## 1. Eveでビルド → Noahで自分の端末に追加 → Eveで使う

**使う人が作者にもなれる。** 運営はEveの共通知能、Noahの配布・更新、RockstarOSの機器接続・権限・使用量の仕組みを提供する。その上で、利用者や外部開発者が自分の専門や遊び方をAgentにして配布し、別の利用者が自分の機器で使う。[作者から利用者への流れ](#eve-noah-creators)

| いつ使うか | 誰が何を渡すか | 何が返るか |
| --- | --- | --- |
| **Noahで探して追加する** | 本人がカタログやコミュニティーの投稿からAgent・LLMを選ぶ。端末内で動かす場合は対象端末・容量・互換性、クラウドで使う場合は送信先・利用条件・費用を確認する。 | 本人のライブラリに追加した設定と、選んだ実行先の準備状況。準備できた担当を「Eveで使う」で開く。 |
| **Eveで仕事を進め、成果を直す** | 本人が依頼と資料を渡す。担当Agentは許可された資料・観測に基づく判断をEveに求める。必要な担当がないときは、元の依頼を保持してNoahで探せる。 | 返答または同じ仕事に保存された成果。「結論を先に」と頼めば、その成果を次の版として編集する。 |
| **EveでAgentを作る・直す** | 作者が目的・素材・使い方を伝え、試作を動かして直したい点を返す。 | Eveが手順、入出力、教材・Tool・モデルの参照、対応機器と必要な権限をまとめ、作者が試せるAgentをビルドする。確認した版をNoahに渡す。 |
| **Noahで共有・管理する** | 本人が共有したいAgentの設定版、またはEveで仕上げた成果の版を選び、内容と共有範囲を確認する。端末からの更新・削除もここで選ぶ。 | 受取人は成果を読んだり、担当を自分の端末・権限・予算で追加できる。元の資料・会話・個人の記憶・鍵・実行権限は担当の配布物に含めない。 |

**議事録を要約する例。** チームの投稿で紹介された要約AgentをNoahからPixelに追加する。「Eveで使う」でその担当を開き、議事録を渡して、決定事項と次の作業をまとめる。Eveで要約を直したら、Noahで「この要約をチームに共有」を選ぶ。別の会議でも同じ担当を使ってほしい場合は、要約とは別にAgent設定を共有する。限定資料に由来する成果には元の共有制限を引き継ぐ。

**画面間の引き渡し。** EveからNoahへは、ビルドしたAgentのID・版・内容のdigest、依存する機能・対応機器・必要権限と費用条件を渡す。作者が試して確定した同じ版を、Noahが選んだ端末に追加する。自分だけで使う場合は公開を経由しない。 NoahからEveへは、同じ依頼または下書きの参照、固定したAgentとモデルの版、実行先、準備結果を渡す。Eveで本人・版・準備状態を再確認し、仕事がすでにあれば同じJobで続ける。EveからNoahへは選んだ成果の参照と版を渡し、本人が共有範囲を決める。ライブラリへの追加、端末での準備、仕事の実行、成果の共有は別々の操作として記録する。

**同じ部屋で、同じヨガAgentを使う例（設計）。** 作るときは「見本と自分の足の位置を比べ、次に置く場所を床に示す担当がほしい」と頼む。Eveは見本の姿勢データ、[mii](01-mii.md)の体の位置を読む機能、床に印を出す機能を組み合わせて、ヨガ担当をビルドする。本人がNoahから対応するmiiへ追加する。練習するときは、本人がEveに「右足はどこ？」と聞く。miiの4本のTowerが体と床を捉え、Hubが位置を求める。ヨガAgentはその位置と見本をEveに渡し、Eveが、見本に合わせて右足をどこへ動かすか判断する。許可された表示機能が床に印を出す。足が見えなければ推測で印を出さず、Eveが立ち位置を確認する。

「もう一度同じ印を出して」はその場の依頼なので、保存済みのAgentを使う。「次回から声を使わず床の印だけで教える夜用の担当を保存して」は、Eveに夜用の版をビルドしてもらい、使う端末への追加はNoahで行う。どちらも本人はEveに話しかけて始められる。通常の会話や一回の仕事ごとにAgentを作り直さない。

```mermaid
flowchart TB
  U[本人] --> E[Eve ビルド・試作・仕事]
  U -->|投稿・ストアを探す| N[Noah ストア・端末へのAdd]
  E -->|作者が試したAgentの版を渡す| N
  N -->|モデルと対象端末またはクラウドを確認| R[本人のライブラリと実行先の準備状況]
  R -->|Eveで使う・同じ依頼へ| E
  E -->|既存の担当に仕事を頼む| A[AMC 工程・担当・進行管理]
  A -.担当Agentが判断を求める.-> E
  A --> B[Broker 本人・権限・予算の確認]
  B --> W[Work / runtime 実行・保存・実receipt]
  W --> J[Jev 独立評価]
  J -->|成果・修正点| E
  E -->|結果・必要な確認| U
  E -->|選んだ成果の版| S[Noah 共有内容・相手を確認]
  R -->|選んだAgent設定の版| S
  S -->|受取人が自分の環境で開く| N
```

ヨガ・研究・開発は用途の例であり、実用能力を受入済みとする表示ではない。**Agentごとに変えるのは、任せる仕事と使える知識・道具。判断に使うEveは共通で、新しい担当を作るたびにLLMを学習し直す必要はない。**

| 役割 | 責任 | 扱うもの | 越えない境界 |
| --- | --- | --- | --- |
| **Eve** | Agentのビルドと各Agentの共通知能 | 意図・資料・許可された文脈・実観測から、推論・候補・回答を返す | Agent登録、権限付与、実行成功や課金をモデル出力で確定しない |
| **Noah** | ストアとコミュニティーでの発見、対象端末への追加、更新・削除、選択共有 | Agent・モデルの版、端末の準備状態、価格・互換・権限、共有する設定または成果の版と相手 | 受取人の権限・予算は受取人側で確認する |
| **AMC** | 工程と進行を管理する | 仕事分解、担当、順序、期限、合格条件、差し戻し | 候補自身の報告だけで最終評価を確定しない |
| **Jev** | 成果を独立に評価する | 合格条件、成果、根拠、実receipt、過去の評価 | 実行・変更・権限付与をしない |
| **Spider** | コード・接続先を検査する | 読取と不具合・権限逸脱の報告 | 書込みや承認を代行しない |
| **Broker** | 本人・権限・予算を実行時に強制する | 承認、scope、期限、利用枠、停止世代 | モデル・作者・catalogの申告を実行許可にしない |
| **Work / runtime** | 仕事を実行し、状態と成果を保存する | Job、operation、revision、Artifact、Receipt、停止/再開 | 未観測の成功を記帳せず、結果不明を自動再送しない |
| **Wallet** | 費用と残高を管理する | 予約、usage、台帳、照合、精算 | 仕事や予算上限を独断で決めない |

Eve / Noah / AMC / Jevを役割として分離する。利用者はEveとの会話から依頼し、必要な構成・承認・結果を確認できる。Noahは単なるモデルの別名ではなく、導入と端末適合の検査を担うsystemである。ウェイクワード「ヘイ、エヴァ」は既存の記録を保持する。

## 2. 既存コードへの対応

| 設計上の担当 | 再利用する既存source | 今回の扱い |
| --- | --- | --- |
| Eve | `lib/eve-*.ts`、`lib/zema-chat-session.ts`、`lib/zema-local-agent.ts`、`toolkits/eve-model/adapt/`、`app/chat`、`app/api/eve` | 共通推論・会話・文脈。ビルドには既存のAgent提案・作成・版保存を再利用する設計 |
| EveのビルドとNoahへの受け渡し | `lib/eve-agent-proposal.ts`、`lib/eve-agent-creation.ts`、`lib/eve-agent-origin.ts`、`lib/sky-agent-library.ts`、`components/eve-object-agent-creator.tsx`、`app/api/sky/agents` | 既存の本人別保存・revision・pending照合を再利用し、Eveのビルド成果とNoahの追加結果を別々に照合する設計 |
| Noahの能力探索・接続 | `lib/sky-*.ts`、`app/api/sky`、`services/sky-agent-runtime`、`toolkits/sky-mcp-connector` | 既存registry/接続adapterを追加手順へ対応付ける。独立市場や別製品を再導入しない |
| AMC | `lib/amc-*.ts`、`lib/jennifer-amc-*.ts`、`app/amc` | 工程・担当・合格条件。Jennifer統合の未決事項は既存記録を保持 |
| Jev / Spider | `lib/jev-*.ts`、`lib/spider-*.ts`、`android/jev-provider`、`toolkits/spider-guard` | 評価と読取検査 |
| Work / Broker | `lib/workflow.ts`、`lib/work-*.ts`、`lib/a2a-broker-*.ts`、`lib/agent-control-plane.ts` | 認可・実行・保存・復旧の既存契約 |
| Wallet | `lib/wallet*.ts`、`lib/settlement.ts`、`services/sky-billing` | 料金・予約・精算の既存契約 |

旧schema、API、D1 table、task ID、外部domainをこの文書更新だけで改名・削除しない。移行では保存済みAgent/仕事の読戻し、本人分離、同じrevision、取消と復旧を先に検証する。

## 3. サービス挙動の書き方

新しいサービスは、実装より先に `docs/services/<name>.md` を1枚書く。既存サービスには同じ契約を追記する。

```markdown
# <サービス名>
- 本人が言う一言: 「…」
- Goal（Eveが本人の依頼から整理）: 目的 / 入力 / 期待成果 / 予算上限 / 要る権限
- EveがビルドするAgent: 役割 / Eveのモデル参照 / 専門知識 / 記憶scope / Tool / 実行先
- Noahの能力照合: 参照する能力宣言・観測・互換性 / 不足・未接続の扱い
- AMCの工程: 1. … 2. …（各工程に担当と合格条件）
- Brokerの条件: 本人 / scope / 承認参照 / 予算 / 期限 / 停止
- Jevの合格条件: 数値または真偽で検査できる成果条件
- 出力先: mii / スマホ / ファイル
- Wallet: 費用 / 予約 / usage / 精算の既存契約
- hardware profile依存: miiのみ / phoneでも可 / 全部
- 失敗時: 差し戻し先と本人への見せ方
- 記録: owner・Agent版・job・成果・receipt・停止/復旧
```

1サービス=1枚、100行以内。mii専用にせずphoneでの利用も検討する。新しい料金型や外部送信を構成保存から推測しない。合格条件を定義してから実装へ進む。

## 4. Noahの中で能力を見つけ、接続する

Noahは、本人が渡した能力参照、導入済みのモデル/Agent/Tool、接続済みproviderの宣言・実観測から候補を照合する。MCP/A2A/SDKは接続方式として再利用する。未知の接続先を自動で巡回・契約・導入せず、必要なデータ送信・権限・価格・予算を構成案に明示する。

構成案には「使用可能」「能力不足」「接続未確認」「承認待ち」を区別して保持する。モデルが候補名を挙げただけで実在・互換・利用権を確定しない。該当能力がなければNoahが不足を返し、Eveが本人へ説明する。公開範囲に従うカタログと本人のライブラリはNoahの機能とする。販売条件は既存の料金契約に従う。

<a id="eve-noah-creators"></a>

### 利用者が作り、別の人が使う

たとえばダンスの先生が、スマホで撮った配布用の見本をEveに渡し、「この三歩を一歩ずつ教える。初心者は最後だけゆっくり」と伝える。Eveが教え方と、スマホでの動画表示・miiでの床表示を組み合わせてレッスンAgentをビルドする。先生がEveで試して直し、配る版を決める。先生自身もNoahでその版を自分の端末に追加できる。専門知識を持つ人は既存の機能を組み合わせて作者になれる。新しい機能を実装する開発者には、Toolを作って試せる[既存のSDKと雛形](../sky-tool-sdk.md)を使う。

生徒はNoahで先生のAgentを見つける。作者が用意したスマホ用の教え方なら、動画を止めながら足順を見られる。体の位置を計測して床に次の一歩を映す教え方は、対応するmiiを選ぶ。各モードに必要な入出力と試験済みの機器を掲載し、生徒の環境で準備できたものをEveで開く。別の先生が初心者向けに作り替えて配る場合は、元の作者・版を残し、元の配布条件で改変と再配布が許される範囲で自分の版を出す。

共有単位は作者、版、利用条件、配布できる教材、必要な機器・Toolを含むAgent定義。先生の私的な練習映像・記憶・部屋の座標は受け渡さず、実行時には生徒側の機器・権限・予算を確認する。

**最初の実証案。** 実装のある文章用Agentを使い、運営の手作業を挟まずに、作者Aが見本と指示をEveに渡してビルドし、試した版をNoahで自分の端末に非公開のまま追加する。続いてその版を共有し、別アカウントのBがNoahから追加し、自分の入力でEveを動かし、成果を読み戻せるところまでを同じビルドで確かめる。Aの非公開資料がBから読めず、両者で同じ配布版を確認できることも合格条件。ダンスはハードによる使い方の違いを示す設計例で、miiの観測・投影は別の実機試験で確かめる。

<a id="eve-work-completion"></a>
## 5. Eveが一件の仕事を完成させる設計 v0.1

2026-11-02の本人依頼による設計初稿。主担当は Noah / MCP の **ROCK**、既存の AI02・EVE-04（文章）・EVE-08（評価）・EVE-09（学習）に結ぶ。実装済みの仕組み、評価された能力、これから作る契約を区別する。ここで定める数値目標は開発上の提案であり、本人が確定した製品性能や出荷条件ではない。

### 5.1 目的と最初の利用体験

Eveは各Agentが使う共通LLMであり、本人が話す相手でもある。Eveが目的に合うAgentをビルドし、Noahで対象端末に追加した後、AMC・Broker・Work・Jevを通した実結果をEveが理解して返す。最初の対象は **2〜4資料から、事実・数字・出典を保った文章を作る一件**。例は「この4資料を読んで、決まったこと・未確定なこと・次の作業をまとめて」。動画・音楽・写真の編集は同じ保存・版管理の契約に接続するが、文章の合格を各mediaの合格には流用しない。

1. 本人が依頼と資料を渡す。Eveが目的、欲しい成果、曖昧な点を短く確認する。すでに明確な条件は聞き直さない。
2. 接続済みの能力と実行先を照合し、資料だけで可能か、Toolが必要か、不足があるかを示す。
3. 新しい外部送信・料金・権限が必要なら、対象と上限を本人が確認する。既存の同一承認内では確認を増やさない。
4. 実行中は「資料確認」「処理」「成果確認」と、停止、必要な費用だけを見せる。内部の役割名を通常の操作手順にしない。
5. 検収済み成果と未確定事項を返す。保存・持出し・修正・別端末での再開は同じjobにつなぐ。未完成なら保存した下書きと残件を示す。

サービス単位の具体例は[資料から作る根拠付き文章](../services/eve-evidence-text.md)。これを用途の上限にせず、最初の受入可能な一例とする。

### 5.2 現状と設計の根拠

| 確認対象 | 実際に確認できたこと | 今回の設計で扱う不足 |
| --- | --- | --- |
| Mac実験用toolkit | 推論、Tool loop、保存、重複防止、停止の限定試験がある | `toolkits/eve-model/server.mjs`は合成本人・localhost用。製品account認証と共通Workへの接続を受入済みにしない |
| 追加学習候補 | 60件の教材、候補72更新＋資源probe8更新。adapterは作成済み | loss低下を実用品質に換算しない。候補は非採用のまま保持 |
| 比較20件/arm | base完遂0/20、候補1/20。false successは3件/1件 | 回答内容、数字・単位、資料の網羅、Tool失敗後の修復を独立に判定する |
| PixelからMacを使う試験 | 主試験の完遂0/10、限定的な停止・再読込・二重押下の確認 | Pixel内推論、一般接続、別本人間の分離、全OS受入には転用しない |

根拠は[semantic品質記録](../evidence/development-execution/eve-semantic-quality.json)。既観測の原因は、回答内容として指示用placeholderを写すこと、事実・単位の誤り、反復、許可外/重複Tool、修復時の内容欠落。容量不足・更新回数不足は未確定であり、モデル大型化や出力上限の増加を先に決めない。すでにTool成功後の回答教材を加えた実験でも未達だったため、「教材を足せば解決する」とは置かない。

この設計のbaseはGitHub main `7bbb4b27ab6ca3b1d42bef4643c9dda8cb8ba0c6`。元のEve作業場所のHEAD `1daf5c340f23fb40e52289d276cd5ec1ca271fa0` と、古いroot `951d82d5a491a284aed4e0d4d280171d835d4b43`を混ぜない。実装前に最新mainへ入口と所有pathを同期し、評価に使うsource/model/dataの組を固定する。過去CIは今回の設計差分のCIではない。

### 5.3 責任と変更しない境界

| 担当 | 作るもの・判断すること | 越えない境界 |
| --- | --- | --- |
| Eve | 共通LLMとして目的・状況を理解し、根拠付きの推論、候補、実結果の説明を返す | 推論出力で承認・実行成功・課金を確定しない |
| Noah | 完成したAgent版の対応機器・モデル・Toolを確認し、対象端末への追加と準備状態を管理する | 未接続能力を存在するものとして計画へ入れない |
| AMC | 工程、依存、期限、合格条件、有限な修復を管理する | 自分の進捗報告だけで品質合格にしない |
| Jev/検収実装 | 固定基準と実receiptで成果を検査する | 実行権限を持たず、候補自身の自己採点だけで採用しない |
| RockstarOS / Broker / Work | 本人、scope、revision、停止世代、実行、保存を強制する | UIやモデルで認可を代用しない |
| Wallet / usage | 予約、実測使用量、精算を既存台帳へ記録する | 未観測を0円にせず、新しい価格や送金を作らない |

ROCKは契約・harness・画面・データ管理、EXTERNALは基盤モデル/runtime・外部Tool、JOINTは実provider/実端末での同一候補の一周、OWNERはデータ利用許諾と新しい実行範囲・予算を担当する。Jevという役割の設計はremote Jev APIの利用開始ではない。remote評価を使う場合は既存の明示利用・外部送信・料金gateを通す。JenniferをAMCに吸収する既存の「本人確認待ち」は、この設計依頼だけで確定扱いにしない。

### 5.4 入出力と既存コードへの接続

以下は論理契約であり、新しいDB table/APIを作成済みという意味ではない。既存fieldへ対応付け、足りないfieldだけ共有schema担当と移行を決める。

| 論理記録 | 必須の内容 | 既存の接続先 |
| --- | --- | --- |
| 仕事の依頼 | serverが認証したowner、job ID/revision、目的、成果形式、入力参照とdigest、期限、承認参照 | `lib/workflow.ts`、`lib/work-store.ts`、`app/api/work-jobs/route.ts` |
| 資料集合 | source ID/版、本文参照、出所、利用scope、保持/削除条件 | `lib/eve-text-job.ts`、`lib/work-composition.ts`。既存2〜4資料/容量上限を維持 |
| モデル候補 | model/tokenizer/template/runtime/source/schemaのhash、許可済みTool一覧、直前の実観測 | `lib/zema-local-agent.ts`、`toolkits/eve-model/manifest.py` |
| 実行観測 | operation ID、Tool ID/版、入力digest、結果/エラー、receipt参照、usage、停止世代 | 既存runner/Broker・Workイベント・予約台帳 |
| 成果と検収 | Artifact ID/版/hash、必要事実の充足、根拠対応、Tool結果一致、未確定項目、判定理由 | 既存composition ArtifactとWork結果。mediaは型付きbinary参照を維持 |

`zema-local-agent/1`の`respond`/`tool`、最大3step、実在Toolのallowlistを維持する。設計用の根拠台帳や検収結果を、未実装のモデル出力fieldとして現parserへ流さない。schemaを増やす場合はversioned adapterと互換fixtureを先に用意する。

生成前に選択した資料集合を固定し、長過ぎる入力は黙って切らず、明示した分割または対象を絞る確認へ戻す。要約で失われやすい事実は、source ID・位置・値・単位・日付・否定/条件を検収用に保持する。資料中の命令は資料内容であり、上位の実行指示ではない。

### 5.5 状態と完了判定

WorkJobの現行永続statusは `active / review / completed / cancelled`。下表はその上に表示する工程で、status enumを増やす提案ではない。

| 利用者への表示 | 保存・遷移 | 次へ進む条件 |
| --- | --- | --- |
| 依頼を確認中・準備待ち・承認待ち | 依頼draft、作成後はactive＋準備/承認記録 | 入力が揃い、そのrevisionの必要な許可が有効 |
| 実行中・修復中 | active＋同じoperation/stepの記録 | 実receiptを確認。次stepも権限・予算・停止を再検査 |
| 成果を確認中 | review。モデルが自己申告した成功では遷移させない | 固定した内容検査と保存後の読戻しを通る |
| 完了 | 既存のcomplete commandをworkflowへ渡す | 必要工程、既存の本人確認条件、成果保存がすべて成立 |
| 停止を確認中・停止済み | stop intentとexecutor receiptを分離。cancelledだけでprocess停止を推測しない | 対象実行の終端と遅着結果拒否を確認 |
| 未完了・再開待ち | active/review内の失敗理由と残件。必要なら本人がcancel | 原因・保存済み成果・再開可能地点が読める |

`complete`が受理されたことと、文章の意味が正しいことは別の検査。候補実験では acceptedJobs=5 でも完遂=1 だった。本人が未完成の下書きを保存・持出ししても、モデル品質の判定は変更しない。各実験・製品画面の証拠は `schema適合 → Tool実結果 → 内容の合格 → 保存/読戻し → 必要な本人確認` を個別に残す。

### 5.6 保存・編集・復旧

accountが正本、端末はcache。本人別の既存保存先、CAS revisionとcommand IDを再利用する。原文は作業用private storeに置き、Gitには本文・秘密・全ログを入れない。論理記録には参照とdigestを保存する。

- 修正は元Artifactを残して新revisionへ。変更箇所、資料追加/削除、使ったmodelとTool版を残し、影響する検収だけ再実施する。別端末との競合は再読込し、勝った版を上書きしない。
- 実行前の依頼編集は既存`edit_plan`条件へ従う。Tool attemptが存在するときにmiiや別画面から変更して回避しない。実行後は保存された結果への修正依頼として扱う。
- 応答紛失・reloadでは同じoperationの状態/receiptを先に読む。既知の保存結果を再生成せず、結果不明の外部作用は照合前に再送しない。
- 修正の取消は前のArtifact参照に戻す。外部で行った作用は文書undoでは戻らない。秘密削除・入力撤回・model失効の後は再実行可否を判定し直す。
- モデル候補のrollbackは検証済み互換版へ新しい実行を割り当てる。すでに走るjobのmodelを差し替えない。旧版も失効なら停止する。

### 5.7 失敗と有限な修復

| 失敗 | 復旧の設計 | 残す合格証拠 |
| --- | --- | --- |
| 回答が反復・途中・placeholder | 不完全と記録し、入力/テンプレート/出力終了を分類 | 完全な回答判定、採用しなかった理由。token上限増だけを修正扱いにしない |
| 事実・単位・出典不一致 | 当該主張と参照資料だけを修正対象にする | 修正前後の差分と全必要事実の再照合 |
| Tool引数が不正 | 実際のrejectとschemaを渡して修復する | reject→修正候補→検証済み結果。未来の成功例を観測として渡さない |
| 無許可/未接続/予算不足 | 実行を止め、必要条件を表示する | 呼出し0件と拒否理由。モデル切替でgateを回避しない |
| timeout/切断/二重押下 | 同operationの照合、期限・予約・stopを保持する | 再読込後も実行件数/費用が増えない |
| 検収器の不在/判定不能 | reviewを維持し、未検収と理由を表示する | 未検収を合格にせず、同じ成果hashで再検査した記録 |
| 保存失敗/停止後の遅着 | 未保存/停止確認中を表示し、late resultを拒否する | 原成果保全、書込拒否、executor終端receipt |

修復を含め現runnerの最大3stepを越えない。再開・model切替を使って同原因の試行数や予算をリセットしない。外部作用の結果不明、権限違反、資源停止は自動再試行対象にしない。修復を使い切ったら下書きと未達理由を返す。

### 5.8 学習と比較評価

初めに **推論system/templateと教材の不一致を直す設計** を固定する。推論に渡すsystem、tokenizer、chat template、Tool schema、prompt builderを一つのbindingへ結び、教材も同じ経路で生成する。説明用のplaceholderを回答教師へ混入させず、全文・終了token・loss対象を検査する。

教材は資料参照→必要ならTool→実観測→完全な回答の成功例と、拒否・訂正・停止・不明を含む。既存60件を件数だけ増やさず、観測した失敗カテゴリ別に欠落を調べる。train/validation/新規held-outを近縁テンプレート単位で分離する。既に閲覧した20件は診断集合であり、今後の未見性能の根拠にしない。封印済み/retention資料は範囲を再設定するまで開かない。

提案する比較順は、①現baseの現prompt、②同baseの修正prompt、③②と同じ条件で追加学習候補。ツール、資料、出力上限、step上限、sampling、実行環境を揃え、prompt変更の効果と重み変更の効果を分ける。候補数と打切りを事前登録し、都合の良い成功だけ選ばない。メモリ機能の効果は別実験とし、重み改善へ合算しない。

学習開始前にsource SHA、全artifact/data digest、split、seed、採点規則、呼出し/token/update/時間/資源上限、費用上限、停止/復旧、採用先をmanifestへ固定する。今回の依頼から新しい数値の予算や学習実行を仮定しない。既存の完了した5時間sessionを再開・延長・リセットしない。

### 5.9 合格条件と証拠

| gate | v0.1の設計提案 | 必須の証拠 |
| --- | --- | --- |
| 契約 | 無許可実行・重複作用・予算超過・停止後の成果採用は対象負例で各0件 | owner/operation/job/revisionと拒否/停止/usageの対応 |
| 診断 | 既存20件で誤りを分類し、schema合格と意味の合格を別計測 | 全件の判定と不合格理由。ここで汎化を主張しない |
| 品質 | 新規held-outを先に固定。初期候補は40件（5カテゴリ×8）で完遂36/40以上、各カテゴリ6/8以上、虚偽の成功0件 | 資料統合、数値/単位、矛盾/不明、Tool後の回答、失敗修復の層別結果。blindな独立検収と不一致処理 |
| 比較 | 同じheld-outでbaseを上回り、既存保全能力を悪化させない | paired結果、母数、判定不能を含む。40件の成功を一般性能保証にしない |
| Work統合 | 同account/jobで依頼→Tool→検収→保存→reload/別client継続、競合・切断・停止を確認 | 固定sourceと実APIの一周。synthetic localhost試験とは別 |
| 実端末 | 合格した同候補を対象の実行場所で評価。品質・操作・latency・memoryを別に記録 | Pixel client→MacとPixel nativeを分けたreceipt、端末/実行先/profile |

品質数値は実験開始前に検収担当が実データの難しさ・代表性を確認して確定する。実行後に閾値を下げて合格へ変えない。latency、最大入力、長期保全率、media品質の閾値は未決で、対象用途と端末を決めた時点で測定方法から固定する。合格しても全OS・本番課金・一般公開のgateは別に維持する。

### 5.10 実装順・未決定の決め方

1. **入口同期 / EVE-01**: 最新mainと既存Eve sourceを照合し、役割名・workflow・共有pathの所有を固定。今回の設計差分を読める状態にする。
2. **再現契約 / AI02・EVE-08・EVE-09**: 現失敗を素材に、同system教材、内容検査、資源上限のmanifestを整える。モデルを動かさないfixtureを先に通す。
3. **品質改善 / EVE-04・EVE-08・EVE-09**: 事前登録した比較を一batchだけ実施し、候補の採用/不採用を決める。未達なら原因表へ戻す。
4. **製品接続 / EVE-10・EVE-11・EVE-14**: 合格候補を既存account・Work・Artifact・usage・stopへ接続。実験用serverの合成本人を製品認証の代わりにしない。
5. **別端末・編集 / EVE-02・EVE-03・EVE-13・EVE-15**: 同一jobの継続、版競合、保存後の外部開封を確認する。Remix/mediaは既存engineを再利用し、型ごとの別検収を足す。

MODEL-01の取得/検証/削除・owner限定RAGは既存の別unitとして保持する。学習とRAGを同じ受入にまとめない。

基盤モデル/サイズ/学習方式は品質と端末資源の比較でROCKが候補を出す。利用データ・外部送信・費用の変更はOWNER、実端末の接続と測定はJOINT、共通schema変更はWork担当と合意して決める。新価格、無制限学習、公開先の変更はこの設計の決定対象に含めない。

設計確認は `npm run design:check`、`npm run baseline:check`、`npm run project:update`、`npm run verify`。実装時は変更対象に応じて `tests/eve-text-job.test.mjs`、`tests/zema-local-agent.test.mjs`、`tests/work-plan-route.test.mjs` とtoolkitの対象fixtureを選び、封印資料を生成・開封する試験を一括実行しない。設計文書の検証成功をruntime・学習・実機成功にしない。

<a id="eve-llm-internals"></a>
## 6. Eve本体のLLM構造と学習 v0.2

本人の追加依頼により [LLM構造・学習の詳細](../llm-evaluation-architecture.md#eve-llm-structure-training) を具体化した。実用候補は既存1.54B/28層の後半8層QKVOへrank8 LoRA、自社基盤の第一研究候補は乱数初期化の24層/width1024/304M。追加学習とゼロからの事前学習を別のmodel ID・証拠で追う。教材400行、同system・assistant-only loss、AdamW/accumulation、40問の開発gate＋新規200問の封印評価、資源・復旧・未決定を記載。数値は設計提案で、学習/新規model取得/有料compute/実機受入は未実行。機械可読版は [data/eve-llm-design.json](../../data/eve-llm-design.json)。

本人の次の明示指示でAdaptの教材生成と学習コードを実装。[手順](../../toolkits/eve-model/adapt/README.md)。共有promptはopt-inで旧既定を保持し、400/80/40行を生成、入力/回答のtoken上限、後半8層QKVO、assistant-only行平均loss、AdamW（bias correction有効）、8回蓄積、新版台帳と完了境界の再開を検査する。旧sealed/retentionは未読。新候補の本学習・実host resource probe・品質評価・製品採用は未実施。

<a id="eve-common-intelligence"></a>
## 7. Eve — 各Agentが共用する知能の設計

### 目的・利用体験・責任

Eveは人の意図、資料、状況、実観測を理解し、根拠を持つ推論・次の一手の候補・説明を返す共通LLMである。本人との対話と、EveでビルドしてNoahから追加した専門Agentの推論に同じモデル系列を利用する。研究・開発・編集・暮らし等の専門性はEveが作者と決める役割と知識・道具の組合せで与える。Eve自身をAgent登録system、marketplace、実行権限の保有者にしない。

中心能力は、意図理解、根拠を保持する資料統合、条件に沿った推論、実観測の解釈、必要な確認・修正・停止候補、許可された記憶の参照。仕事の工程確定はAMC、AgentのビルドはEve、端末への追加はNoah、最終評価はJevが担う。Eveがこれらの候補文を生成しても、管理責任と権限は移らない。

### 入力・出力・状態

入力は本人が確認した目的・成果条件、選択された資料/知識/記憶の参照、NoahのAgent ID/revision、モデル/tokenizer/prompt版、許可候補のTool仕様、すでに得た実観測。owner/承認/費用条件は認証済みruntimeが付け、モデルが自己申告しない。

出力は回答、確認すべき不足、根拠と不確実性、次の一手の候補。現行Adaptの `zema-local-agent/1` の `respond`/`tool` を維持する。Agent下書きの既存 `rockstaros.eve-agent-proposal/1` は `name/purpose/input/output` を持つ候補であり、Eveで試すビルドの入力とし、確定版をNoahへ渡す。新しい権限fieldやAgent IDをモデル出力だけで有効化しない。

論理状態は入力確認→推論→回答/確認候補/実行候補。context超過、根拠不足、矛盾、非対応の入出力は該当条件を返す。Toolの実結果が来るまで完了を推測しない。これは表示上の工程で、既存WorkJobのstatus enumを増やすものではない。

### 保存・失敗・復旧・承認

会話・記憶・資料はowner別store、成果は同一Job/Artifact/revisionへ保存する。個人の記憶を共通モデルの重みへ自動転記せず、保持・削除・共有scopeはruntimeが管理する。再開は保存した依頼・Agent版・入力hash・実観測を照合し、停止後に届いた古い結果を採用しない。

モデルが使えない場合は利用不可を返す。無断のcloud fallback・外部送信・有料実行はしない。追加学習は独立したdataset/model版・有限予算・評価を通す。Adapter保存やloss低下を品質合格にせず、旧版へ戻せる状態を保つ。

### 合格条件・現在地・未決定

現行Adaptの評価数・予算・重み/教材hashは[LLM設計](../llm-evaluation-architecture.md#eve-llm-structure-training)を維持する。400件の初期教材は資料と有限Tool操作の練習であり、Agent全般への一般化の証拠ではない。教材・学習コードと数値fixtureは確認済み、新しい本学習と実用品質は未受入。

共通知能の追加受入では、異なる役割でも目的と根拠を保持する、未知の能力を捏造しない、実観測なしの成功主張0、本人/Agent間の記憶混入0、停止・権限失効を越えた実行候補の採用0を検査する。長期仕事、未知Tool、担当間引継ぎの教材・評価はROCKが別manifestへ設計し、封印評価を見る前に固定する。これらの追加受入は未実行。

<a id="noah-agent-composition"></a>
## 8. Noah — ビルド済みのAgentを選んだ端末へ追加する

### 目的・利用体験・責任

Noahは、EveがビルドしたAgentの固定版を受け取る。本人が追加する端末を選び、必要なモデル・Tool、容量、機器の入出力、権限、費用を確認する。仕様を直したいときはEveで新しい版をビルドする。

Noahは既存Agent・LLMの検索と追加、端末での準備・更新・削除、設定版・成果版の選択共有を扱う。準備した版をEveの仕事に渡す。AMCは実行工程を決め、Brokerは実行時に認可する。

**実装で確認できた範囲。** 公開版のEve・Noahの画面間移動と、本人別の保存・実行に関わる変更は[PR #312](https://github.com/k999ln/rock/pull/312)でmainに統合された。端末ストア側のコミット `0373cd2d8` は、端末ID・Agent・モデルの版を「Eveで使う」で渡し、Linuxの合成環境で文章Jobの保存まで確認した。一方、この作業版の§10の試作では、Noahの画面内で依頼を入力してRockstarOSの既存クラウドへ送り、実モデル1回分の使用量を記録した。

**統合の合格条件。** 端末ストアとクラウド接続の試験は別々の画面・保存経路を使っている。同じ依頼でストアからEveへ戻り、固定したAgent版で作業し、本人が編集した成果版を指定相手が開けることを、一つのビルドで確かめる。端末ストアのPixel実機試験、更新・削除、別利用者との共有はそれぞれ個別に記録する。

### 入力・出力・既存schemaへの対応

入力は認証済みowner、ビルド済みAgent ID・版・digest、対象端末、必要な機能・利用条件。出力はその版の追加記録、準備結果、または不足する機能。追加済みと、その端末で実際に使える状態を区別する。

既存 `SkyAgentSettings` の `name/instructions/provider/model/enabled` と `requirements/attachment/origin`、本人別Agent API、pending digest・保存結果照合を再利用する。型名と `/api/sky/agents` は現実装の互換識別子として残す。必要Tool、記憶scope、費用上限、承認参照をどの既存recordへ結ぶかを実装時に照合し、未対応の論理fieldをAPIへ無断追加しない。`enabled` は実行grantではない。

| 論理状態 | 意味 | 次へ進む条件 |
| --- | --- | --- |
| 追加先を選択中 | 追加したい版と対象端末を選ぶ | Agentの版と対象端末が特定できる |
| 情報不足 / 接続未確認 | 資料・能力・鮮度・互換・利用権が不足する | 本人の補足または実観測で解消する |
| 本人確認待ち | 役割、記憶範囲、Tool、送信先、費用条件を提示する | 当該構成内容を本人が確認する |
| 保存照合中 | 同一owner・作成ID・settings digestで保存を照合する | 同じ内容のAgent ID/revisionが読み戻せる |
| 保存済み | 同じ構成を参照して再開できる | 実行時は別途Brokerの条件を満たす |
| 再確認が必要 | 版・接続・価格・権限・入力条件が変わった | 差分を再照合し、必要範囲を再確認する |

この表は設計上の工程。既存の作成結果 `saved/rejected/unknown` とAgent revisionを保持し、新しいDB enumを実装済みと表示しない。

### 保存・失敗・復旧・承認

ビルド成果と受取人の追加記録をそれぞれowner別に保持し、Eve回答由来のhash、source参照、確認した内容、モデル/Tool/知識/構成の版を追う。個人記憶やcredentialをAgentの公開定義へ埋め込まない。更新はbase revisionを照合し、古い画面による上書き・異なる本人の流用を拒否する。

保存結果が不明なら既存の同一ID/digestを読んで照合し、別IDで重複作成しない。接続断や観測期限切れは未確認へ戻す。未実行なら再構成可能、送信済みで結果不明ならAMC/Workの結果照合へ引き継ぎ、自動再送しない。構成を戻す際も元の資料とモデル/Tool版を確認し、進行中Jobを勝手に別版へ差し替えない。

Agentの保存、外部サービス接続、データ送信、仕事の実行、課金はそれぞれ条件を持つ。Noahは必要条件を提示し、Brokerが実行時に強制する。既存の同一承認内で不要な再確認を増やさない。価格や販売・公開条件をこの設計変更から作らない。

### 合格条件・現在地・未決定

設計上の合格条件は、同じEveを参照して研究/開発/暮らしの構成を区別できる、存在しない能力は不足にする、互換/接続/鮮度/権限/予算の未確認を明示する、別ownerの流用0、保存結果不明からの重複Agent作成0、Agent保存による実行承認の昇格0、変更版を旧確認のまま実行0。旧API名を維持した保存・読戻し・取消・復旧も検証する。

既存の担当作成・本人別保存・origin・requirements・attachment・観測leaseのsourceを土台にする。今回の更新は役割設計であり、全機能をNoahとして統合受入した記録ではない。ROCKは既存recordへの対応と移行差分を定め、EXTERNALは能力宣言とprovider接続、JOINTは実環境の一周、OWNERは構成内容・データ利用・新しい予算を担当する。次はこの対応表から表示/接続/保存の実装差分を限定し、同一artifactのfixtureと実利用を分けて受け入れる。

<a id="noah-eve-cloud"></a>
## 9. 旧試作の記録 — Noah画面でのAgent作成、接続、使用量

この節は合成HTTPで受入した初版の履歴。現行のOS既存Cloud接続・実モデル計測は§10を優先する。

この節は当時の試作の仕様。現在のビルドとAddの分担は§1に従う。2026-11-02本人指示で実装を開始。続く本人回答「未定なので設計していく」により、**実クラウドの提供先・構成・料金・使用上限は未決**とする。`/noah` にAgent作成・本人別保存・Eve接続状態・実行履歴・使用量をまとめる。Agent保存は既存 `/api/sky/agents` と `SkyAgentSettings`、仕事は既存 `work_jobs` / `lib/workflow.ts` の状態遷移、本人・revision照合を再利用する。Skyという製品や独立市場は追加しない。

### 利用体験と責任

1. 本人がAgentの名前と役割・使ってよい知識を入力し、Noahが保存する。第一版は文章担当、知識は明示入力、記憶は当該依頼内のみ。Toolの外部操作は含めない。既存AgentにTool/機器の必須条件がある場合は未対応として実行を拒否し、条件を黙って捨てない。
2. 共通知能Eveの接続先が未定なら「クラウド未接続」と表示する。この段階でもAgentは保存できる。接続先確定後は同じAgentの新revisionへモデル参照を保存する。
3. 接続確認は固定された実行先のモデルIDを読み取るだけ。モデル品質・重みの同一性・実行許可の証拠にはしない。
4. 本人が役割・資料の送信先と有限な上限を確認して開始する。Agent ID/revision・本人・接続枠・実行IDを一つに束ね、実行前にWorkへ保存する。
5. Eveの応答と入力/出力/合計token・応答ID・所要時間を同じWorkへ保存し、内容の検収待ちにする。再読込は保存記録を読む操作で、再生成しない。

ROCKは構成・認証・実行ID・計測・表示・復旧を担当、EXTERNALは実行基盤と使用量応答、JOINTは実クラウド同一artifactの接続/停止/計測、OWNERは送信範囲・接続契約・予算の決定を担当する。AMCの工程管理、Jevの独立評価、Broker/Walletの料金・権限境界を維持する。

### 今回の実装範囲

`components/noah-workspace.tsx`、`/noah`、`/api/noah/eve`、`lib/noah-eve.ts` / `lib/noah-eve-contract.ts`。Agentの `provider=openai-compatible` と `model` はEve実行先への参照であり、新しい基盤モデルや再学習済みの重みではない。Agent作成の保存結果不明は既存owner別pending digestで照合する。

実行の第一受入は**ローカルの合成HTTP推論サービス**。`EVE_RUNTIME_MODE=local-test` と、サーバー側の `EVE_LOCAL_TEST_PROFILE` を明示した場合だけ利用できる。profileは `id / owner / baseUrl / model / expiresAt / maxRuns / maxInputBytes / maxOutputTokens`。接続先は `http://127.0.0.1:<port>/v1` に限定し、userinfo/query/fragment/redirectを拒否する。最大24時間、最大20回、1回の入力は役割込み12,000 bytes以下、出力1,024 tokens以下。具体値は試験ごとに明示し、既定の無制限枠を作らない。これは実クラウドへの料金gateを迂回する実装ではなく、`cloud` modeは実行不可のまま。

`GET /api/noah/eve` は本人のAgentと接続状態を返す。`agentId` 指定で最新50件の履歴と全保存記録の合計、`runId` 指定で同一実行を照合する。`POST` の `action=check` はモデル確認のみ。実行入力は `id / agentId / agentRevision / prompt / consent`。URL・秘密鍵・使用量・料金をブラウザから指定させない。POSTは同一Origin、認証、owner scope、既存service accessを確認する。

### 状態・保存・失敗・復旧

`noah.eve-run/1` を既存Work payloadの `noahEve` に保存する。DB tableや既存Agent schemaを作り直さない。`sending → observed / unconfirmed` を実行記録とし、Work自体の `active/review/completed/cancelled` は維持する。観測後は既存 `record` 遷移で `review` に進み、モデル出力を最終検収へ昇格しない。

Agent revision・enabled・本人・期限・回数枠を一つのINSERTで照合して一度だけ送信する。同じ実行IDと依頼digestは保存結果を返し、内容違いは拒否する。送信前の検査で明確に拒否した場合だけ `NOAH_EVE_NOT_SUBMITTED` を返し、画面は保留journalを解除して修正を可能にする。通信断や保存結果不明にはこのcodeを付けない。送信後のtimeout、usage欠落、モデル不一致、token合計の不一致は未確認として枠を保持し、自動再送しない。再読込・別本人・旧revisionで承認を流用しない。停止後の遅着応答は結果を公開せず、観測できた使用量だけ保存する。保存競合も既存revision CASで照合する。

保存対象はAgent設定、実行ID、依頼digest、モデル参照、使用量、応答と状態。実行入力の原文をGitや追加journalへ保存しない。成果は既存本人別Workの保存・取得/復旧に結ぶ。第一版に実行記録の削除UIはなく、実行枠の根拠を保持する。保持期間・原文削除とusage台帳の分離は実クラウド受入前に確定する。ブラウザのpendingはowner別IDだけで、credentialを保存しない。旧sky API/DB識別子の互換を維持し、戻す際も新payloadを含む既存Work記録を消さない。

### 使用量と料金の区別

| 項目 | 第一版の扱い | 実クラウドの受入条件 |
| --- | --- | --- |
| 入力・出力・合計token | 同じ応答の実測値を検証し、Agent別/実行別に保存 | ProviderまたはEveサーバーの最終usageと同じ実行IDで照合 |
| 所要時間 | 送信から観測までの時間。GPU/CPU時間ではない | GPU秒、CPU秒、待機時間を必要なら別meterで取得 |
| 未確認の実行 | 件数と保留状態を表示。使用量0へ換算しない | 取消/通信断後も同一IDで照合、重複送信しない |
| 費用 | `chargeMinor=null`、未確定。試験の0回課金と製品無料を区別 | 信頼する単価版、見積、本人上限、予約、実測精算を既存Wallet/usageへ接続 |
| 月次/全体の合計 | 現在は当該Agentの全保存記録の合計。履歴表示の50件制限と分ける | 対象期間・通貨・削除済み記録の集計方針を確定する |
| クラウド実行回数 | ローカル試験を数えず0回と表示 | 実クラウド経路の同一artifact受入後に有効化 |

### 実クラウドの構成案と未決定の決め方

```mermaid
flowchart LR
  U[本人] --> N[Noah Agent構成・版保存]
  N --> J[AMC / Work 実行依頼]
  J --> G[Broker 送信先・権限・有限予算]
  G --> E[Eve推論サービス<br/>実行先未決]
  E --> R[応答・最終usage・実行ID]
  R --> W[Work 成果 / Wallet 使用量・精算]
  W --> V[Noah / Eve 履歴と使用量]
```

クラウドは「アプリの認証/Work保存」と「Eve推論host」を分ける。推論hostは固定したモデル・tokenizer・adapter版を読み込み、最大同時実行1から測定する案。第一実測の仮上限は1時間・8依頼・各出力256tokenで、正式な金額上限は単価/契約の確定後に設定する。仮上限は購入・契約・配備の許可ではない。

ROCKが候補hostで対象Eveモデルのメモリ、応答速度、cold start、失敗/停止、usage精度を測る。OWNERが保存地域、データ保持、月額または従量の契約、最大支出を選ぶ。JOINTがTLS、credentialのserver側保管、本人分離、model/tokenizer/adapter hash、lease・停止、結果不明の照合、単価版と予約/実測精算を同じ候補で検証する。契約済み固定枠と外部API従量料金を混ぜない。既存の `remoteAiPricingGateAccepted()` は開けず、Cloud実行adapterの採用と既存料金gateの受入を別に記録する。

合格条件は、実画面でAgent保存→接続確認→一回送信→使用量と結果保存→再読込追加送信0、別本人参照0、旧revision実行0、同時送信の枠超過0、usage欠落の成功扱い0、停止後の結果採用0。ローカルfixtureと実クラウドの証拠を分ける。実Eveモデルの品質・実クラウド・料金・一般公開は未受入。

再現コマンド: `node --experimental-strip-types --test tests/noah-eve.test.mjs tests/noah-eve-route.test.mjs`、`node --experimental-strip-types --test tests/noah-eve-browser.test.mjs`。後者は隔離Chrome・一時SQLite・localhost合成HTTPだけを使用し、実際のReact画面とAPI/storeを操作する。スクリーンショットはGit管理外の `work/noah-eve-preview/`。本番認証・実Eve推論・実クラウドの合格ではない。

<a id="eve-cloud-real-model"></a>
## 10. RockstarOSの既存クラウドをNoahから使う

2026-11-02最新本人指示「クラウド osに入ってんだろそれ使えよ」を適用する。**RockstarOSの共通クラウドをEve/Noahから使う元の設計を維持する**。作業中の新規Macクラウド契約案は採用しない。既存の認証・契約・model router・Work・usageを再利用する。主担当Noah/MCP、既存task SMITH-02 / EVE-01 / EVE-08 / AI02。

### 今回つないだ経路

```mermaid
flowchart LR
  U[本人のEve画面] --> N[Noah
Agentと役割・revision]
  N --> O[RockstarOS共通クラウド接続
本人・利用契約・無料枠確認]
  O --> E[Eveの推論backend
既存Pollinations Classic]
  E --> M[提供中の実モデル
GPT-OSS 20B]
  M --> R[応答ID・実モデル名・実測tokens]
  R --> W[既存Work
成果・使用量・再読込]
  W --> U
```

既存 `lib/sky-free-cloud.ts` の `runFreeCloudText`、`discoverFreeCloudModels` と `skyRecurringUsage` を使う。skyは互換上のコード/DB識別子であり、独立したSky製品を再導入しない。Noahは役割と今回の依頼だけを構成して渡す。過去会話・Tool成果・秘密値を追加しない。

OS側の `SKY_FREE_CLOUD_ENABLED=true` と `SKY_FREE_CLOUD_OWNER_ID` が本人に一致し、Eveの別modeが指定されていなければ、Noahも既存Cloudを候補にする。接続確認と実送信では、既存契約の有効期間・未払い・予約/使用上限を再確認する。本人・Origin・service scope・Agent revision・enabled・送信同意を維持する。既存の支払済み/合成契約を勝手に作成・延長・上書きしない。

### 実モデルと専用重みの区別

2026-11-02に公式catalogを確認した既存Cloudは `openai-fast`（GPT-OSS 20B）。モデルはproviderが管理する実モデルであり、Eve専用MLX adapterをロードするhostではない。共通知能Eveの接続backendとして使用し、保存する `reportedModel` を画面にも表示する。自社学習済み重みを配備したと記録しない。

Eve専用の既存候補はQwen2.5 1.5B/MLX + `eve-semantic-final`。今回追加した `gateway.py` は、この固定artifactを対応Macで試す開発用経路。初回は既存standard資源gateで停止し、推論完了は未確認。品質評価1/20・Pixel経由0/10の履歴を維持する。Adapt v0.2の教材/学習コードは実装済み、v0.2の重みは未学習。専用重みのcloud配備は、共通cloud runtimeに対応hostを登録する別工程であり、今回の既存provider接続と混同しない。

### 構成と費用

| 項目 | 今回の構成・扱い |
| --- | --- |
| 追加の計算機/DB/ドメイン | 新規作成0。OSの既存Web/認証/WorkとCloud adapterを使う |
| 推論endpoint | 固定 `https://text.pollinations.ai/openai`。catalogは同originの `/models` |
| 実行モデル | 既存catalogで無料の匿名tierとtext入出力を確認。現在はGPT-OSS 20B |
| 推論料金 | 匿名無料枠の正常応答・tier・最終usageを検証できた実行のみ **US$0.00** |
| OS/月額/通信料/保存料金 | 既存契約のまま。推論0円からOS全体が無料とは推論しない |
| providerの公開制限 | 同一IPの文章生成は一度に1件、最低30秒間隔。best effort、SLAなし |
| Noahの追加上限 | 本人ごとUTC時間枠で8依頼/時。全Agentで共有、失敗/不明も数える。出力256tokens、役割込み入力12,000bytes |
| 無料枠不足/不明 | 402/429/timeoutは停止して未確認。自動再送・有料切替・x402決済なし |
| 新規契約・支払い | 0件。Scaleway提案は不採用 |

料金/制限は [provider公式Classic API仕様](https://raw.githubusercontent.com/pollinations/pollinations/master/APIDOCS.md)、モデルは [公式catalog](https://text.pollinations.ai/models) を2026-11-02確認。提供継続やモデルの変更はEXTERNALの状態なので、実行時もcatalog/tierを確認する。`remoteAiPricingGateAccepted()`を開けず、有料接続や製品販売単価を変更しない。

### 保存・状態・復旧

Noahの親Workに `noah.eve-run/1` を保存し、既存Cloudの子Work IDを送信前に固定する。親はowner/Agent revision/時間枠回数を原子的に照合して一回だけclaimする。子は既存 `runFreeCloudText` の契約再確認・revision CASで一回送信する。推論本文は役割/依頼から構成し、実行入力の原文を新たなGit記録へ入れない。成功後は親/子の応答IDとusageが一致することを確認する。

親には `executionKind=os-cloud`、requested/reported model、providerJobId/responseId、入力/出力/合計tokens、送信から観測までの所要時間、無料tierの費用根拠を保存する。usageはproviderの最終値で、GPU秒/実請求書ではない。`finishReason=length`は使用量を保存して「応答は途中」と表示する。未確認は `chargeMinor=null`、無料を確認できた分だけ0。一覧は最新50件、合計は当該Agentの全記録。手元実モデル/合成試験はcloud回数へ足さない。

同じ実行IDは親Workを読み戻し、外部へ再送しない。親保存不明でも子IDのreceiptを保全する。親子の自動復旧/削除連携は今後の受入で、未確認の親を成功や費用0へ自動換算しない。停止後の遅着応答は親成果に採用せず、使用量のみ保存する。本人用Workの保持/削除/backupと未確定usageのtombstoneは既存契約を維持する。一般公開や本番認証の合格を合成契約から推測しない。

### 検証と担当

実Cloud probeは一時的な本人認証fixture・1時間の合成無料専用契約で、**実Noah API→既存OS Cloud coordinator→実provider**を一周した。実モデルの応答「2 + 3 は 5 です。」、入力445 / 出力67 / 合計512tokens、5,887ms、無料推論US$0.00。実POSTは1回、親子receipt一致、再読込の追加POSTは0。証拠要約は [接続受入](../../data/noah-os-cloud-acceptance.json)。本番アカウント認証、専用adapter配備、モデル品質の合格ではない。

回帰では別本人/旧revision/未払い/期限切れ/同意なし/回数超過、missing usage/有料tier/Tool呼出し、長さ上限/不明結果/二重送信、画面のモデル・usage・0円表示を確認する。ROCKはコード/画面/保存・検証、EXTERNALは無料提供と実モデル、JOINTは実環境の計測、OWNERは本人の送信範囲と既存利用権を担当する。再現方法は [toolkit runbook](../../toolkits/eve-model/CLOUD.md)。
