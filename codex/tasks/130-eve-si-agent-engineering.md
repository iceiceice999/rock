# 130 Eve（eve.si）— Agent Engineering

Noahのメニューの「Eve」がAgent Engineeringの作者画面。相談から届く組み合わせ案は、各担当の入出力と最終成果を示す。外部への送信・掲載は別途本人が操作する。[PR #49](https://github.com/iceiceice999/rock/pull/49)

本人指示（2026-11-24）「エージェントをこれとこれを繋げたらお金になるみたいなのはエージェントエンジニアリングって造語にして、それを上手に組み合わせるための eve.si にする」と、同日の回答 8 つ。仕様: [docs/services/eve-si.md](../../docs/services/eve-si.md)。決定: [07](../../docs/structure/07-decisions-from-minutes.md) の 2026-11-24 の 2 行。

進み具合・試験の一覧・起動の手順: [codex/progress/130-eve-si/](../progress/130-eve-si/)（`progress.txt`・`tests.json`・`init.sh`）。再開する時は `progress.txt` と `git log` を読んでから続ける。

## 段

1. **形と検査**: `lib/eve-combination.ts`（型、検査の規則 1〜9、`defineCombination`、設計図からの変換、工程の合格条件 `eveCheckAccept`）、`lib/eve-glue.ts`（つなぎ目の変換。宣言型で、外へ通信できない作り）。
2. **手で 1 本通す**: `lib/eve-combination-paper.ts`（試運転）、`data/eve-combinations/` の 1 本（金融以外の紹介 × 登録済みブログ）。
3. **需要の台帳**: `lib/eve-demand.ts`（受注の募集・ASP の案件・売り場の公開価格から、出典付きの需要）。
4. **Eve の探索と発見**: `lib/eve-combination-search.ts`（型への当てはめ）、`lib/eve-discover.ts`（需要からの逆算と順の広げ方、見込みの利益）。
5. **採点と作り直し**: `lib/eve-combination-score.ts`、`lib/eve-combination-rebuild.ts`。
6. **人が作り、使ってもらう**: 作者の受け取りの計算（`lib/eve-combination-score.ts`）、画面と API。

## 合格条件

仕様の「作る順」の表。`bash codex/progress/130-eve-si/init.sh`（task 130 の試験・元の部品の試験・型の検査）、`npm run typecheck`。

## やらないこと

- 外部サービスへの登録・申込・公開・送金を、Claude・Codex が代わりに行わない（AGENTS.md 6 章）。本人が押す工程（tap・human・review）は、中身と手順を用意して止める。
- 試運転で、外へ出す工程を実行しない。
- Eve が作った組み合わせを、Eve が合格にしない（合格は Jev）。
- コード識別子（`smith`・`noa`）・API・保存識別子を変えない。

## 収益系Agentを使った人の成果画面

「マイAgent → 保存した成果」から元の仕事を開くと、成果承認額・入金額・仕事全体の費用・作者20%の確定状態を確認できる。組み合わせ詳細から単独の収益記録を作る場合も同じ一覧で開く。運用者・提供元と仕事の対応は[サービス設計](../../docs/services/eve-si.md#提供元との接続)に従う。

対象の回帰検査は `node --experimental-strip-types --test tests/noah-work-revenue-api.test.mjs tests/noah-work-revenue-receipt.test.mjs tests/noah-provider-mcp.test.mjs tests/noah-ask-ui.test.mjs tests/eve-start-revenue-work.test.mjs`。本番の実入金の受入には、提供元の接続と当該利用者の入金済みの仕事が必要。

## 2026-12-02 既存Agentの受付とリファクタ

- Eveの相談入力欄と添付から、既存Agentの公開URL・コード・ファイルを登録フォームへ渡す。`lib/eve-existing-agent.ts`で入力を分類し、元の入力・権利確認・既存の下書きと登録APIを使う。登録後は返されたIDの検証結果・差分から同じIDの掲載準備へ進む。
- 公開リポジトリURLは取得欄へ引継ぎ、取得前の登録を止める。接続URLは方式を作者が確認。コードを相談モデルへ自動送信しない。対応する構文整理とローカル固定テスト付き整理の既存境界を維持。
- 検証: 関連53件成功（`/tmp/eve-existing-tests.log`）。型チェック・製品lint成功。Chromeで390px/1280pxの実画面を合成APIと実際の登録リファクタ関数で操作し、貼付原本の一致→構文整理→同一IDの結果画面と掲載リンクを確認。横はみ出し・ブラウザ例外0。記録は `/tmp/eve-existing-browser/report.json`、画面PNGは同ディレクトリ。外部モデル・本番保存・掲載申請は行っていない。
- 全体`verify`は `release:check` の既存Webセキュリティ実測/input hash不一致で停止（`/tmp/eve-existing-verify.log`）。全体合格とはしない。
- 再開: `node --experimental-strip-types --test tests/eve-existing-agent.test.mjs tests/noah-engineering-eve.test.mjs tests/noah-engineering-hub.test.mjs tests/noah-upload-account-ui.test.mjs tests/noah-agent-upload.test.mjs tests/noah-registration-spider.test.mjs tests/noah-upload-refactor.test.mjs`、`npm run typecheck`、`npm run lint:product`。
- 未完了: 本番配備・本番通し受入、公開Webから固定テスト付き修正への接続（task77）。今回の入口追加は任意Agentの完全自動リファクタ/自動公開の受入ではない。PR未作成。

## 2026-12-03 Agent Engineering の設計雛形とモデル選定

[雛形](../../examples/eve-agent-engineering/meeting-actions.json)の目的・入出力・制約・例題を使い、既存LLMで動くNoah用のZIPを生成する。[作者の操作、登録と実行の型](../../docs/services/eve-agent-build.md#agent-engineering)。

本人Macの固定モデルと架空の会議メモ2例で確認。Qwen 2.5 1.5B は1件、Qwen 3 4B は2件通過。選んだ4BをNoahのモデル中継で呼び、生成したNode入口から担当と期限を含む結果本文と同じbytesの `result.txt` を受領。続けて生成ZIPをNoahの専用Linux VMに渡し、選定に使っていないメモ「井上さんが木曜までに図面を提出する」で試運転した。通常の実行器から「作業：図面を提出する｜担当：井上さん｜期限：木曜」を受け取り、ファイルのSHA-256も一致。Chromeの390pxと1280pxでJSONの編集、ZIP取得、登録フォームへの同一モデルの引継ぎを確認した（アカウントAPIは模擬）。本番登録・掲載・Jev検収は未実施。

再現試験は `node --experimental-strip-types --test tests/eve-agent-engineering.test.mjs tests/noah-terminal.test.mjs tests/noah-model-manager.test.mjs tests/noah-upload-account-ui.test.mjs tests/noah-upload-runs-on.test.mjs`。

[PR #168](https://github.com/iceiceice999/rock/pull/168) のローカル検証は、関連45試験成功。全体は `npm run verify` のリポジトリ試験5,870成功・5スキップ。検証用Workerの作業データをdist外へ退避し、ビルドから残りの全工程を再開して通過した。

## 2026-12-05 相談から作る自分用Agentのモデル選定

Eveの設計に用途を付け、自分用Agentの作成時に抽出・分類はGPT-OSS 20B、統合・計画はGPT-OSS 120Bを選ぶ。選定したモデルはAgent詳細・無料クラウドの実行・利用記録で確認できる。既に保存したAgentは20Bで再実行できる。[実装](https://github.com/iceiceice999/rock/commit/c3e55a4017)

関連137試験で、設計の保存からモデルを固定した実行、異なるモデルの返答の拒否、120Bの利用量と記録を検証した。ローカルのChromeで390pxと1280pxのモデル表示を確認した（API応答は模擬）。公開候補の `npm run build` とWebの公開条件チェックは通過。OpenSSL 3を使った `npm run verify` は、Skyのプロジェクト別ガイドに `noah-ios-autofill` がないため停止した。

本人が定期便の本番D1 migration 0071を許可した後、Sites 329を公開した。GitHub main `8923d677cbbf56dbf9b864c146e05898d1b5c732` とSitesソース `e55bcdc1dacb27a473c2d340b70bff3efb2ae9fb` のtreeは `b24d8b1dcd97aa0f236263d65cc0e578bd254308` で一致。公開時の配備IDは `appgdep_6b13a962e7d08191b7972868b8caf056`。

公開後、Cloudflareの実モデルで応答形式を確認し、無料クラウドWorkerにJSON Schemaと用途省略時の判定を追加した。Worker版 `b6b40961-4ad8-44b3-a85c-9e40d65df663`、[実装](https://github.com/iceiceice999/rock/commit/05633b3597)。補正後の関連61試験が通り、架空の抽出・計画の本番相談はどちらもHTTP 200で各用途を返した。本番の本人データを使ったAgentの作成・実行は未確認。

`npm run noah:prod:check -- https://avoado.si --write --out=/private/tmp/avokdo-eve-prod-check` を実行。62経路を390px・1280pxと本人セッションの有無で測り、はみ出し・44px未満の操作・画面エラー・404はすべて0。端末比較、受入16項目、接続の一周は通過し、受入の接続・ボード・登録情報は片付けた。API確認は別機能の `/api/tools/license/claim` が503のため全体では未合格。共有の相談URLに限った画面確認は4条件すべて通過。

## 2026-12-05 EveがAgentをビルドする作業のLLM

本人の訂正を反映。「この設計で自分用Agentを作る」と、Eveは抽出・分類の設計にGPT-OSS 20B、統合・計画の設計にGPT-OSS 120Bを使い、成果を作る手順をビルドする。使用モデルと手順をAgentに保存し、後の依頼でその手順を使う。新規Agentの実行モデルは従来のGPT-OSS 20B。既存Agentの設定と実行中の仕事は保存済みのモデルを使う。[実装](https://github.com/iceiceice999/rock/commit/34be8c03e0)

関連63試験、型検査、製品lint、本番用ビルドを通過。架空の抽出・計画の設計を実Cloudflareモデルでビルドし、選定された20B・120Bの両方で手順生成を確認した。作成ボタンが通るAPIでは、ビルドから保存、再送時の再利用、後の依頼への手順引継ぎ、不一致の結果を保存しないことを試験した。本人のデータを使う本番のAgent作成は未実施。`npm run verify` は公開条件のWebセキュリティ実測と入力ハッシュの照合で停止した。

Sites 332のソースは `e2219035bf90643f2a0e78a7689100a563a16816`、対応するGitHub mainは `4ed24877277decab4276e8f697790e7a25e17f2f`、両方のtreeは `b9529901f844d0e9d96c9a6c9f5035aa542180d9`。Sites配備 `appgdep_6b13afaae7b081918f1666e998dad6ce`、無料クラウドWorker版 `24e28dbe-4ac2-4d42-b3ad-f06d00dd3da3`。本番EveをChromeで開き、模擬Agentデータを使って本番配信の詳細画面でビルドモデルと手順を390px・1280pxで開けることを確認した。

公開後に `npm run noah:prod:check -- https://avoado.si --out=/private/tmp/avokdo-eve-builder-prod` を実行。62経路を390px・1280pxと本人セッションの有無で測定し、はみ出し・44px未満の操作・画面エラー・404はすべて0。端末比較も通過。API確認は別機能の `/api/tools/license/claim` が匿名・ブラウザーの両方で503のため全体では未合格。

## 2026-12-05 ホームのモデル接続と相談の再開

[実装](https://github.com/iceiceice999/rock/commit/bb97365362)と[公開経路の修正](https://github.com/iceiceice999/rock/commit/967575f051)をmainに直接反映した。このMacで開いたNoahのホームでOllamaの「接続設定」からQwenを準備すると、Eveは用途に応じてビルド用の候補に加える。公開Webでは無料クラウドがAgentの手順を生成する。Eveの「設計を読み込む」から書き出しJSONの設計案を確認してビルドできる。

Sites 340のソースは `a418437a3ec761779137032ff6728a09879cc539`、公開時のGitHub mainは `3b6b6e6d35f7a13567347a0e727eecb8addb086d`。両方のtreeは `8d5ff03d696dcfb8b1065f6c47dbb1be26b45814`、配備IDは `appgdep_6b13c129f2708191b7dcbcf04e04bbca`。Chromeで公開ホームのOllamaカードから設定に進み、Eveで設計の読み込みを開けることを確認した。390px・1280pxのブラウザー試験では、試験用の設計と応答を使い、読み込みからビルド結果の表示まで確認した。

関連134試験・型検査・製品lint・本番用ビルドが通過した。MacのOllamaで架空の会議メモ抽出の設計からQwen 2.5 1.5Bで手順を実生成した。共有された本番URLでは元相談の履歴が表示されず、届いた添付はテキスト化されたAndroidソースZIPだった。本人の設計を使った本番のビルドは未実施。

`npm run noah:prod:check -- https://avoado.si --write --out=/private/tmp/avokdo-eve-home-models-prod-final` で64経路を390px・1280pxとブラウザーセッションの有無で測定した。404、はみ出し、44px未満の操作、画面エラーはすべて0。端末比較、受入16項目、接続の一周は通過した。実行時点のAPI確認で `/api/tools/license/claim` が匿名とブラウザーの両方で503を返したため、全体の判定は未合格だった。

全体検証で、モデル詳細のテストがOllamaにも従来のURLを期待し、モデル一覧の模擬応答にContent-Typeが足りないことを検出した。両方の試験を更新し、モデル画面・同意・公開ルーティングの18試験を再実行して通過した。別のホーム検索変更に関する `tests/noah-mobile-ux.test.mjs` の検索フォームの試験は未合格。

## 2026-12-05 文章による設計案の読み込み

Eveの「設計を読み込む」で文章を貼り付け、無料クラウドの相談APIで設計案に整理できる。入力、成果、合格条件、手順を表示し、「この設計で自分用Agentを作る」が押されるまでビルドしない。確認点が返った場合は文章を編集して再送できる。既存のJSON読み込みも同じ設計カードに進む。

## 2026-12-05 本人用Agentの共通詳細

Eveで作った本人用Agentの詳細を公開Agentと同じテンプレートに載せた。表紙とアイコン、名前、「使う」、詳細、入力・操作・出力の説明を表示する。ビルドのモデル・手順・合格条件は同じ画面から開ける。本人用の実行・成果には既存の所有者確認を使う。

Sites 355のソース `e0108e79aa51482f358423ab849b575c426b17d4` とGitHub main `6903b1ca5d07501ddd223f3167e7ed34bad0df27` はtree `ccdca0ee627eb8551f985b883e8e159a05c32602` で一致。配備 `appgdep_6b13f4d2bfcc8191890b4dadc817f4fa` の公開成功を確認した。公開版352とのD1差分はない。本番の会議メモ担当表抽出Agentの詳細で「使う」から依頼欄へ進み、保存済みCSVの3行を開いた。390pxの黒表示と1280pxの白表示で共通詳細・使用モデル・手順・成果を確認し、横はみ出しと書き込みは0。

詳細とEveの関連11試験、型検査、本番用ビルドは通過。最初の全体検証で検出した自動入力拡張の試験は `cc0ec97984` で修正し、Miniの作業領域へ固定依存を入れた後に両者の再試験7件が通過した。最新mainでの全体検証は、別機能の `lib/noah-autofill-plan.ts` の不要なエスケープを検出するlintで停止した。

`npm run noah:prod:check -- https://avoado.si --out=/private/tmp/avokdo-detail-unify-prod` が全体合格。79経路を390px・1280pxとブラウザーセッションの有無で測定し、はみ出し・44px未満の操作・画面エラー・404はすべて0。端末比較と公開API確認も合格。

## 2026-12-05 全種類のAgent詳細の本番確認

公開版364の配備 `appgdep_6b13fe9a2d0481918fa5a7f72f671f5a` は成功した。Sitesのソース `dc088917b4cb543c2338de191588341699f0ff8e` と公開時のGitHub main `acdc92057f70dbbe7dc8729142a3dc68d7daaf33` のtreeは `4df6246900b6297e2a6a4cbbb54057f27f95ebe7` で一致した。前の公開版362とのD1差分はない。

外部Chromeで、指定されたAetherWaveの詳細と、実際にEveでビルドした会議メモ担当表抽出Agentの詳細を見比べ、表紙、名前と主操作、詳細、使い方の順を確認した。Eveの詳細でビルド用のGPT OSS 20Bと保存済みの4手順も表示した。

本番の別セッションで、Pakki Packaging Brand Directoryを接続し、取り込み確認用のWeb Agentを登録した。390pxと1280pxのChromeでそれぞれ開き、共通の詳細・使い方・関連Agent、接続済み表示、取り込み済みAgentの「使う」から登録内容への移動を確認した。各画面の横はみ出しは0。試験用接続は解除し、登録は削除後の404を確認した。

配布版とライブラリの版管理は、本番のページに試験用API応答を渡して同じ幅で表示した。配布版の「自分のMacで接続・実行」と、版管理の閲覧専用表示を確認した。確認した本人の一覧に利用可能な配布版はなく、公開レジストリにある1件は配布ファイルを持たなかった。実物の配布版の表示とMac上での実行は未確認。

最新mainの共通詳細、Eve、接続済み、版管理の対象46試験が通過した。

`npm run noah:prod:check -- https://avoado.si --out=/private/tmp/avokdo-all-detail-prod` は全体合格。81経路の画面比較と公開API確認が通過した。

## 2026-12-05 ビルドの入口と使用モデルの選択

Eveのビルド入口をトラ、中央の音声・文章入力、相談例の構成にした。作成・登録済みAgentの表示で「自分のAgentを作る」「外部Agentをつなぐ」「動きを試す」「ストアに載せる」を出す。本人用Agentの試運転は同じAgentの入力欄へ進む。

設計確認のビルド用LLMは自動選択が初期値。抽出・分類と統合・計画に応じてクラウドモデルを選ぶ。同じMacに準備済みの対応モデルがあれば、用途に応じた優先順で使う。本人がモデルを指定した場合は、そのモデルで手順を生成して記録する。同じ設計で別のモデルを指定したときは別のAgentとして保存される。

公開時のGitHub main `475ea4527e6d8a4866b97d7e55a421e8041e6bb4` とSites版368のソース `cb6c5f04e1344448f0c103b5fefb87a2ddf3b68d` のtreeは `281f9df09d1be539ac67165a20865a567035e229` で一致した。Sites配備 `appgdep_6b140d78c2948191b6bc51214106b52c` と推論Worker版 `96e55709-931d-4e14-814a-ac1bde30944a` は公開済み。Sites版367からD1の差分はない。

関連77試験、型検査、製品lint、Webビルド、推論Workerのdry runを実施して通過した。Chrome（390px・1280px）で、開発環境と本番配信の両方に試験用の応答を渡し、設計前の画面、自動・手動の各ビルド経路、作成後の4項目、同じAgentの試運転欄を確認した。本番の本人のEve相談では、初期表示の自動選択がGPT OSS 20Bであることと、GPT OSS 120Bにも切り替えられることを確認した。

固定依存の準備後に `npm run verify` が全体合格。`npm run noah:prod:check -- https://avoado.si --out=/private/tmp/avokdo-eve-build-home-prod` も全体合格し、81経路の画面比較、端末比較、公開API確認が通過した。

## 2026-12-05 開発中のAgentと相談画面の見出し

Eveのヘッダーの「開発中のAgent」に、端末にある未ビルドの設計案と、本人用の登録下書きを表示する。設計案は元の相談の設計欄、登録下書きは同じ登録方式の編集欄を開く。登録画面にあった重複した再開一覧を外した。保存済みの下書きと、整理した下書きを復元する操作は引き続き使える。新しい相談の見出しは「what do u want？」になった。

公開版377の配備 `appgdep_6b141d5760ac819196a655a3a3236733` は成功した。公開時のGitHub main `b960c0b1e2f60a7225c958c3d38cf3427bc9b1eb` とSitesソース `c70d0100b83d8acbb00056cc2f47756ce430ff42` のtreeは `92fc4adcf4c266233419b328ff99d190ec04581a` で一致し、公開版376からD1の差分はない。

外部Chromeで本番の本人用Eveを再読み込みし、新しい見出しと「開発中のAgent」の空表示を確認。試験データを使った390px・1280pxの画面検証で、未ビルド設計案と登録下書きの再開、ビルド済みの設計案が一覧に出ないこと、重複一覧の撤去を確認した。対象55試験、型検査、製品lint、本番用ビルドおよびローカルWeb応答計測が通過した。

続けてEveのヘッダーから共通検索を外した。公開版378の配備 `appgdep_6b141f3eca5c81918062016595c4f233` は成功。公開時のGitHub main `20c0d29fd6d9d98d0fb9bf724e620bd28b7062e0` とSitesソース `a659a343272ce23c5251d1e6df5e8aae85505545` のtreeは `3b7dd001b6b95cdd2ff9858ac42a76aa58d2ac32` で一致し、版377からD1差分はない。外部Chromeで本番の相談を開き直し、共通検索ボタンが消え、見出し・開発中一覧・中央の相談入力が表示されることを確認した。

最終版ではヘッダーとEve相談の対象28試験、最終のChrome試験、Web応答の実測に合格した。全体検証に残った投稿・利用状況・計算共有の4試験は、Eve変更前のmain `faebd9d207` でも同じ失敗を再現した。

公開版378の `npm run noah:prod:check` は390pxと1280pxの両方で全体合格した。各幅で83経路をブラウザー本人の有無で測り、端末比較と公開API確認も通過した。
