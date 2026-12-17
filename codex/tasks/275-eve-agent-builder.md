# 275 Eve の子エージェントを作る Codex エージェント

Codex で「`eve-agent-builder` を使って、会議のたびに宿題を拾い直す手間を減らしたい。手元には会議メモがある」と依頼する。Eve は負が消えた証拠を決め、負の台帳に通った道があれば再利用する。手持ちの素材・使える部品・証拠・費用から道を選び、試運転で実費と本人の分数を測る。残った手間が次の候補になる。[Agent Engineering の決まり](../../docs/services/agent-engineering-rules.md#3-公式を導く)

部品が足りないときは、目的・入出力・制約・評価例を `eve-agent-rules/1` の設計票にして既存の Eve ビルドに渡す。本人用 Noah Agent の ZIP と未計測のモデル候補が得られる。

```sh
node scripts/eve-agent-builder.mjs --rules examples/eve-agent-engineering/meeting-actions.json meeting-actions.zip
```

組み合わせを作る場合は [Noah の遺伝子の式](../../docs/noah/agent-genome.md#3-記録遺伝子) で、親の版、継承した工程、眠った工程を記録する。

下書きの JSON 単体がある場合は、リポジトリのルートで実行する。

```sh
node scripts/eve-agent-builder.mjs draft.json
node scripts/eve-agent-builder.mjs draft-v2.json draft-v1.json
```

登録済みの親は自動で読み込む。ローカルにしかない親と、それぞれの前の版は第 2 引数以降に渡す。出力の `combination` が子の組み合わせ、`genome` が親の版と hash・働く単位・眠る単位を含む記録。次の版を作るときは `combination` を単体で保存した JSON を使う。 `structuralCheck` は既存の構造検査の結果。利用開始に必要な Jev の判定は既存の経路に引き継ぐ。

## 確かめる点

- 登録済みの親を基に子を作り、同じ下書きから同じ hash を得る。
- 既存の工程を差し替え、前の工程を眠っている単位として記録する。
- 親の版が見つからない場合と既存版の重複を検出する。
- `npm run bot:check` と、既存の遺伝子・系統の試験を通す。

対象試験は `node --test tests/eve-agent-builder.test.mjs tests/eve-agent-lineage.test.mjs tests/noah-genome*.test.mjs` の 33 件。レントラックスの版 2 を親にする新規作成、版の更新、親の欠落、重複を合成データで確認した。別の Codex セッションから役割を呼び出し、登録済みの親の参照とコマンドを返すことも確認した。

2026-12-13 の修正で、既存の設計票から会議メモ用の Agent を ZIP にできること、モデルを未計測と返すこと、既存 ZIP を保全することを検証した。作成・選定規則・系統の対象試験は 51 件。

## Macで公開募集を調べる

2026-12-14。Node 24.10以上、Python 3、Chrome、Ollamaの固定版 qwen3:4b を使う。初回はリポジトリで npm ci と npm --prefix toolkits/noah-coconala ci を実行する。

```sh
node scripts/eve-revenue-loop.mjs start
node scripts/eve-revenue-loop.mjs status
node scripts/eve-revenue-loop.mjs review
node scripts/eve-revenue-loop.mjs stop
```

専用ChromeでNoahにサインインする。本人の登録情報の再利用が有効な間だけ、スキル・実績の記述をWeb制作、開発、執筆、資料作成、デザイン、動画制作、翻訳の分類に照合する。該当なし、再利用停止、本人変更では運転を止める。設定を直したら start で再開する。最初に結びついた本人専用。サインイン待ちの間は募集を探さない。

既存のココナラ公開募集の読取処理を使い、1周につき詳細を最大4件、候補を最大2件調べる。予算に数字と円の表記があり、登録スキルと一致する募集を対象にする。予算から利益は判定できない。募集先には本人の情報を渡さない。登録情報APIの応答本文は台帳に保存しない。氏名、連絡先、口座、本人確認書類はモデルに渡さない。

Eveの設計票から分野ごとのZIPを作り、生成したAgentのメッセージ関数をローカルモデルに接続する。募集の課題、試作、検収条件、提案、確認事項を下書きする。見出し、本文の引用、試作の長さ、禁止表現を検査し、不足を指示に加えて一度だけ作り直す。通った修正の版と遺伝子を次の同分野の募集に引き継ぐ。失敗は要再設計として残す。この検査は形式の確認まで。本人の削減時間、費用の2割改善、Jevの最終合格、受注や入金は未判定。応募、契約、納品、決済の操作は含まない。

Mac内の ~/Library/Application Support/Noah/eve-revenue に専用Chromeの状態とSQLite台帳を置く。運転中の review は本人の再照合後に直近20件を表示する。完了した募集IDは再処理しない。各周の後に15分待つ。通信やモデルの失敗時は5分後に再試行する。停止時は実行権を取り消し、保存済みの成果を残す。スリープ中は動かず、再起動後は start が必要。サーバーへの配備は不要。

検証は node --test tests/eve-revenue-cycle.test.mjs tests/eve-agent-engineering.test.mjs tests/eve-agent-ecosystem.test.mjs tests/noah-genome.test.mjs（33件）、npm --prefix toolkits/noah-coconala test（3件）、npm run bot:check が通過。公開一覧31件から候補2件を取得。架空のPython募集で実モデルの試作が本人確認待ちまで進んだ。本人の登録情報を使う実案件の試験と全体の npm run verify は未実施。

## クラウド運転

2026-12-14。既存の運営本人用。Noahの定期実行が有効で、本人の登録情報の再利用、対応するスキル、無料クラウドの接続が必要。Macの運転を止めてから一度だけ専用Chromeでサインインする。接続後はMacと独立して動く。開始、状態、直近の成果、停止を次の順で操作する。

```sh
node scripts/eve-revenue-loop.mjs stop
node scripts/eve-revenue-loop.mjs cloud-start
node scripts/eve-revenue-loop.mjs cloud-status
node scripts/eve-revenue-loop.mjs cloud-review
node scripts/eve-revenue-loop.mjs cloud-stop
```

専用の自分用Agentを保存し、Noahの既存の接続・無料枠・委任の条件を通す。開始後の予定は /api/noah/automation/tick で確認する。公開一覧のうち詳細を最大4件、試作を1件ずつ扱う。試作の入力は募集の題名と本文の抜粋、分野別の指示。プロフィール本文とブラウザのCookieはモデルに渡さない。成果は本人のWorkに残る。応募や支払いは実行しない。

/api/noah/eve-revenue は運営本人1人の専用枠。R2の暗号化した記録をETagで更新する。15分後を次の探索予定とし、実行中は1分ごとに同じIDを照会する。結果不明のときは再発注しない。接続や登録情報の変更、委任停止で保留する。停止は次の実行と遅れて届く結果の取り込みを止める。受け付け済みの推論はWork側で終わることがある。停止後の再開時は未確定のIDの照会を優先する。Macの旧台帳はアップロードしない。

検証は node --test tests/eve-revenue*.test.mjs tests/noah-standing*.test.mjs tests/eve-agent-engineering.test.mjs tests/noah-genome.test.mjs で96件通過。型検査、変更箇所のlint、ココナラの公開一覧と詳細の取得を確認。本人接続後の実行数・次回予定は cloud-status で確かめる。配備だけでは開始にならない。

## 2026-12-14 Eye とみんなの計算

[管理画面](https://avoado.si/eye)の「変更」→「運転」から操作する。公開一覧の比較、資源不足時の処理、権限は[運営者枠の仕様](../../docs/services/noah-compute-pool.md)を参照。tests/eve-revenue-pool.test.mjs で異なる持ち主2人の模擬端末、一般語だけの入力、検収番号の再利用、取り消しと計算枠の返却を確認。スマホ390pxとPC1280pxで状態表示・開始・停止の模擬操作を確認。本番の本人確認と端末による実行は未確認。

型検査は通過。node --test tests/eve-revenue-*.test.mjs tests/noah-eye.test.mjs tests/noah-compute-pool*.test.mjs tests/noah-work-share*.test.mjs tests/noah-compute-points.test.mjs の112件中111件通過。残りは tests/noah-compute-pool-runner.test.mjs の実プロセス試験。Macがバッテリー使用中で参加条件を満たさず、3プロセスが辞退したので、電源接続時に再検証する。

2026-12-14 3b28e85a8ca。Eye の運転は既存アカウントの本人確認と運営者照合を行う。端末内の許可済みイベントから選択した職種のみを停止まで案件の並べ替えに使う。node --experimental-strip-types --test tests/eve-revenue-*.test.mjs tests/noah-eye.test.mjs tests/rockstar-password.test.mjs は37件合格。390/1280px 模擬ログイン合格。実際の本人認証、開始、次周は本番の運転表示で別途確認する。

2026-12-14 88079567d39。Eyeの収益Agentで共通認証を先に照合する。node --experimental-strip-types --test tests/eve-revenue-*.test.mjs tests/noah-eye.test.mjs tests/request-auth.test.mjs tests/rockstar-password.test.mjs は48件合格。運転開始と自動周回は、運営者の本番記録で判定する。

2026-12-14 Eyeの /eye/operations はeSIMの会員登録を引き継ぐ。本人確認と運転権限を分け、端末だけの登録では開始しない。本番の発行・周回は未確認。

<a id="local-service-agents"></a>

## Macで公開募集から制作担当を作る

Node 26、Ollama と既存の Eve が指定する qwen3:4b のモデル版を使う。プロジェクトのルートで次のいずれかを実行する。

```sh
# 1回検索して試作する
node --experimental-strip-types scripts/eve-revenue-factory.mjs
# 検索を繰り返す。停止は Ctrl+C
node --experimental-strip-types scripts/eve-revenue-factory.mjs --watch
# 作成済みの担当に新しい依頼を1行で渡す。末尾は saved または reused の name
node --experimental-strip-types scripts/eve-revenue-factory.mjs --run copy-audience
```

- 1回につきココナラの公開一覧1ページ、候補の詳細を最大4件読む。継続時は処理後15分待つ。端末内の処理は1件ずつ、次の候補まで最低1秒あける。Macの電源とネット接続が必要。自動起動や外部への書き込みは行わない。
- 商品名・コピー、投稿原稿、記事構成、動画台本、資料構成、テスト手順の6種類で、用途に応じた指示を選ぶ。秘密情報、生成利用の禁止、期限切れなどを検出した案件は除外する。判定は文字列に基づくため条件の最終確認は本人が行う。
- 原案件の採否と、成果物の一部分を別途提供する案を分ける。手数料や本人の確認時間は既存の Sky の仮定を使う。営業、追加修正、税は試算に含めない。入金は未確認のままにする。
- 保存先は `~/Documents/Eve-Cardputer/Noah-Agents/services/<担当ID>/`。提供条件を `scheme.json` と `report.md` に残す。架空の1題（コピーと投稿は2題）で形式、重要語、一部の不用意な断定を調べ、失敗時は指示を直して1回だけ再試行する。合格したときだけ ZIP と試作例を残す。同種の担当は再利用し、失敗した同じ募集の再試作は見送る。
- `--run` は ZIP のルールをデータとして読み、入力を Mac 内のモデルに渡す。新しい依頼では文体見本を外し、試作と共通の形式・重要語・一部の断定を検査する。1回再試行しても違反が残ると表示を保留する。この検査は Mac のコマンドにあり、ZIP 単体での実行には含まれない。新しい下書きはターミナルに表示する。本人が事実、表現、許諾、権利、納期を確認する。応募、契約、納品、請求、決済、公開登録には接続しない。

### 試験記録（2026-12-17）

初版では主機能の脱落、語順だけの違い、入力にない効能の付加を確認。別の題材と広告表示を含む検査を追加した。公開募集から作った担当の試験には架空の文具、雑貨、携帯タイマーを使った。40件中4件の詳細を取得し、2件を除外。残る2件の元案件も応募数と納期で見送り。商品名・投稿原稿に限った2体で4回の試作、ZIP内のテストと結果ファイルの照合を実施。新しい題材で文体見本のボタン機能や未確認の収納性を加えた例があり、検査を追加した。外部の受注・入金や販売品質の合格は確認していない。

```sh
node --experimental-strip-types --test tests/eve-revenue-*.test.mjs tests/eve-agent-builder.test.mjs tests/eve-agent-engineering.test.mjs tests/sky-recipe-planner.test.mjs tests/sky-gig-desk.test.mjs
```
