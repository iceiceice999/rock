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

Node 26 と、既定では Ollama に用意した Eve の指定版 qwen3:4b または qwen2.5:1.5b を使う。プロジェクトのルートで次のいずれかを実行する。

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
- `--run` は ZIP のルールをデータとして読み、既定では入力を Mac 内のモデルに渡す。新しい依頼では文体見本を外し、試作と共通の形式・重要語・一部の断定を検査する。1回再試行しても違反が残ると表示を保留する。この検査は Mac のコマンドにあり、ZIP 単体での実行には含まれない。新しい下書きはターミナルに表示する。本人が事実、表現、許諾、権利、納期を確認する。応募、契約、納品、請求、決済、公開登録には接続しない。

### 試験記録（2026-12-17）

初版では主機能の脱落、語順だけの違い、入力にない効能の付加を確認。別の題材と広告表示を含む検査を追加した。公開募集から作った担当の試験には架空の文具、雑貨、携帯タイマーを使った。40件中4件の詳細を取得し、2件を除外。残る2件の元案件も応募数と納期で見送り。商品名・投稿原稿に限った2体で4回の試作、ZIP内のテストと結果ファイルの照合を実施。新しい題材で文体見本のボタン機能や未確認の収納性を加えた例があり、検査を追加した。外部の受注・入金や販売品質の合格は確認していない。

```sh
node --experimental-strip-types --test tests/eve-revenue-*.test.mjs tests/eve-agent-builder.test.mjs tests/eve-agent-engineering.test.mjs tests/sky-recipe-planner.test.mjs tests/sky-gig-desk.test.mjs
```


<a id="operation-model"></a>

## Mac の Eve で操作ごとにモデルを選ぶ（2026-12-18）

プロジェクトのルートで Node 26 を使う。まず `--preview` で工程、候補、選択結果、理由を表示できる。入力を読まず、推論も発注しない。

```sh
node scripts/eve-operation.mjs extract --preview
node scripts/eve-operation.mjs code --allow-codex --allow-claude --preview
node scripts/eve-operation.mjs creative --allow-huihui --preview
printf '%s\n' 'りんご、みかん、野菜という3語のうち果物だけを抽出して。' | node scripts/eve-operation.mjs extract
```

### どの工程に使うか

- Mac で制作担当を作るときと `--run` で下書きを作るときに、推論の直前に毎回選ぶ。テスト手順は code、記事や資料の構成は plan、コピー・投稿・台本は creative、検査で指示を直した回は revise。候補と理由を標準エラーに出す。試作時の各回の工程、モデル名と理由は担当の `scheme.json` と `report.md` にも残る。ZIP にある単体実行用の設定は変えない。
- 単独の工程も実行できる。標準入力は許可済みの文章を3,000文字まで。既定では Mac の Ollama だけを使う。準備済みで版の一致するモデルのうち、ファイル容量が搭載メモリの4分の1以内のものを候補にする。
- 単発の実行で `--allow-codex`、`--allow-claude` を指定した場合に限り、該当 CLI のログイン状態を調べる。例は `node scripts/eve-revenue-factory.mjs --run copy-audience --allow-codex --allow-claude`。作成済みの担当 ID を使う。許可した外部サービスに選ばれた回の入力と指示が送られ、利用枠を消費する場合がある。ログイン成功から残高や応答成功は判断できない。外部へ出せない資料では指定しない。
- `--allow-huihui` は単発の創作に限る。先に同じ作業フォルダの Noah で Huihui Qwen3 4B の注意に同意して準備する。保存した同意、準備状態、専用の名前とモデル版を照合する。指定しても未準備なら候補から外れる。共有の評価台帳には載せない。
- `--watch` と `eve-revenue-loop.mjs start` の常駐処理は通常のローカルモデルだけ。Mac のコマンドからクラウド定期実行、ブラウザの設定、既存 ZIP の実行先は変わらない。

### 選択理由の読み方

`measured` は月次台帳の工程・実行場所・モデル名が一致し、同じ例題に合格した候補から、既存の品質基準、検収済み1件の費用、応答時間で選んだ場合。理由は「例題で測った結果で選択」で始まる。利用可能な合格候補がなく上限指定もないときは、未計測の候補から次の優先順で選び `preference` と表示する。理由は「決めた順で選択（例題では測っていない）」で始まる。これは初期設定で、実測順位ではない。例題に不合格の候補を未計測扱いで再利用しない。

何も指定しない時は、どの工程も役割表の席のモデル（端末内の通常版。Qwen）だけを使う。Claude・Codex・Huihui は候補にならない。起動時に本人が選んだ物だけが、次の場所に加わる。工程と5つの仕事の種類の対応は `lib/eve-operation-model.ts` の `OPERATION_WORK`。

| 工程 | 仕事の種類 | 何も指定しない時 | 本人が選んだ時に加わる場所 |
| --- | --- | --- | --- |
| 分類 classify・抽出 extract | `chores` | 小さいローカルモデルから | 後ろに Claude、Codex |
| コード・試験手順 code | `code` | ローカル | 前に Codex、Claude |
| 修正 revise | `write` | ローカル | 前に Codex、Claude |
| 計画 plan | `design` | ローカル | 前に Claude、Codex |
| 要約 synthesize | `write` | ローカル | 前に Claude、後ろに Codex |
| 創作 creative | `write` | ローカル | 前に同意済みの Huihui、Claude、後ろに Codex |

`--max-median-ms=3000` は応答時間の中央値3秒まで、`--max-milli-yen=500` は検収済み1件の平均費用0.5円までの比較条件。どちらも過去の測定値で絞り込む。指定した値が未計測なら除外し、候補がなくなれば送信前に止まる。実際の利用料や待ち時間の上限を保証する機能はない。

依頼文やモデルの出力から、接続先の追加や権限の変更はできない。許可した外のモデルから返事が無いとき（空・つながらない・時間切れ）は、端末内の通常版で同じ工程を1回だけ続け、入れ替えを1行で記録する。拒否を検知したとき、理由の分からない失敗のとき、応答の形式を確認できないときは自動転送しない。下書きは本人が内容を確認する。ツールの実行、応募、本人確認、決済はこのコマンドの対象外。

### 検証記録（2026-12-18、ed846851e6f）

- `node --test --test-concurrency=2 tests/eve-*.test.mjs tests/noah-model-manager.test.mjs` で778件通過。模擬応答で初稿に Claude、検査後の修正に Codex が選ばれ、拒否・中断・応答不良では自動転送されないことを確認。`npm run typecheck`、`npm run lint:product`、`npm run design:check`、`npm run repository:check`、`npm run project:check` も通過。
- Mac 内で抽出に Qwen 2.5 1.5B、広告見出しに Qwen 3 4B を選び、構造化した回答を確認。架空の案件で担当1体をメモリ上に作り、例題2件が形式検査を通過。Codex と Claude はログイン状態と送信なしの選択まで。Huihui は未導入のため、同意・版・容量の照合と選択を模擬試験した。現行台帳には4候補の実測比較がない。外部推論、応募、購入、本人確認、入金は行っていない。
- `PATH=/opt/homebrew/opt/openssl@3/bin:$PATH npm run verify` は途中版の全体試験で8,046件通過、6件省略。ブラウザ試験1件がタイムアウトし、Mini の依存検査1件が失敗して中断。専用作業ツリーに `npm --prefix sites/avocado-mini ci` と `npm --prefix toolkits/noah-coconala ci` で指定版を用意し、`node --experimental-strip-types --test --test-concurrency=1 tests/undici-dependency-security.test.mjs tests/eve-smith-mii-browser.test.mjs` で6件すべて通過。
- 中断後の検査は `npm run fashion:package:check` から `npm run noah:harvest:check` まで verify と同じ順に別途実行し、すべて通過。ビルド、配布ファイル検査、仕事 API の1,918項目を含む。全体検証を最初から最後まで続けて再実行した結果はない。

<a id="revenue-run"></a>

## avokado の案件別の運転（2026-12-18、Mac）

Mac 1 台を事業者の受付兼制作端末として試す。Node 26、Ollama と既定の Qwen を使用。ココナラの公開一覧 1 ページ、該当する詳細を最大 4 件ずつ確認する。テスト手順、広告原稿、商品名とコピー、記事構成、動画台本、説明資料の構成を扱う。本文は命令として扱わず、金額・日程・許諾を確認できる範囲で提案を絞る。

```sh
node scripts/eve-revenue-run.mjs
node scripts/eve-revenue-run.mjs --status
node scripts/eve-revenue-run.mjs --watch
```

引数なしは 1 回、`--status` は台帳の当月分、`--watch` は処理後 15 分空けて繰り返す。Mac の標準処理は公開募集の確認と提案書・担当 ZIP の作成まで。起動済みの定期検索とは重ねない。定期検索はこのコードを取得するだけでは有効にならない。フォルダは `~/Library/Application Support/Noah/avokado-orders`。ここに空の `STOP` を置くと次の検索と未送信の操作を止める。常駐運転は Ctrl+C でも停止できる。`STOP` を移動すると次の定期検索から再開する。送信済みの操作は取り消さない。

- `last-run.json` に前回の募集件数と見送り理由、`orders.sqlite` に端末 ID、案件、操作と入金の対応を保存。案件番号の下に `proposal.txt`、`estimate.json`、`agent.zip` と制作後の `avokado-番号.txt` がある。端末 ID、顧客の素材、署名ファイル、実際の成果物は事業者内に保管する。複数の端末間で台帳を同期・分配する機能は未接続。
- 商品数を明記した商品名・投稿原稿は最大 10 点を 1 回で提案。1 点ごとに許可された素材を照合し、重複原稿は保留。制作形式はテキスト。撮影や実地テストなどは含めない。1 回 7 応募まで、1 日 30 応募まで。失敗・結果不明時は再送せず専用 Chrome の受付記録を照合する。
- 2026-12-21に[月70万円の目標](318-eve-monthly-orders.md)に更新。実績欄は日本時間の着金月ごとに、銀行着金から確定直接費を引いた合計。手数料はもう一度引かない。接続なしの `linked: false`、確認件数 0 の場合、口座残高は不明。仮払いと検収だけでは計上しない。まとめ振込は Wallet が注文単位に照合・配賦した明細 ID が必要。分割入金、返金と過年度の修正は別途照合する。
- 価格は自社の内部試算。商品企画の仮例では手数料 22%、予備費 10%、作業と確認費 1,160 円/点、営業と受注対応に 3,000 円/件を置いた。1 点 8,000 円なら残り 1,280 円で月 547 件。8 点合計 64,000 円なら残り 31,240 円で月 23 件。仮の受注率 10% で、それぞれ 5,470 応募と 230 応募に相当する。単品では 30 日間の応募上限 900 件を超える。募集数・受注確率・継続発注は未確認。試算は税・端末購入費・固定費を含まない。

### 実取引用の接続仕様

`--live` を明示した場合、または[取引接続](#noah-connection)で定期運転を許可して `--scheduled` を指定した場合、事業者の専用の [Mac 接続](../../toolkits/noah-coconala/README.md) と、運営が登録した署名の照合を有効にする。`--inbox` を併用すると新規検索を省き、既存案件を処理する。応募直前の募集条件は再取得する。運営は事業用の利用資格、操作範囲と提供先の許諾を先に確認する。他人の本人確認情報、アカウントや銀行口座は使わない。

1. 初回登録で生成される専用フォルダの `keys.json` は `seller` に事業アカウントの数字 ID（文字列）、`route` に事業者本人の端末だけで動く `own` または会社が受けて配る `company`、`broker`、`market`、`jev`、`wallet` に異なる Ed25519 公開鍵（SPKI PEM）を置く。初回に組合せを固定する。署名側の秘密鍵を制作端末へ渡さない。画面上の出品者を確認できないと送らない。既存の `noahEarnRule` で未確認・禁止の経路は止める。現時点でココナラの会社受注・外部分配は未確認。事業者本人の端末でも Broker が当該操作の権限・利用条件を確認する。3 回連続して結果が不明または失敗なら新しい送信を止め、受付記録を照合する。
2. 各工程で案件フォルダの `工程.request.json` を読み、所管する接続元が照合結果を `工程.proof.json` に原子的に書き込む。形式は `{body, signature}`。body の request は request ファイルの JSON をパース後、キー順を変えずに `JSON.stringify` した UTF-8 の SHA-256 小文字 hex。signature は同様に直列化した body への Ed25519 署名の base64。日時は Unix ミリ秒。リクエストの書換えや承認撤回があれば停止する。署名を生成する実サービス側の接続は別途必要。
3. 取引成立と支払保全は売り場で成立した記録を照合する。契約条件の勝手な変更、振込申請や銀行操作は行わない。[売上金の受け取り方法](https://help.coconala.com/hc/ja/articles/218722247)に沿って事業者の本人確認と受取口座を用意する。着金は Wallet から照合済みの証拠を受ける。該当する証拠が届かなければ待機する。

| 工程 | 確認者 | body の照合項目（request は共通） |
| --- | --- | --- |
| apply / deliver | Broker | allowed、ownerApproved、platformPermitted が true、有効期限 expires。案件・送信先・金額・納期・送信内容を固定し、納品時は検収とファイルのハッシュも含む |
| order | 取引サービスの接続元 | status は funded、gross、room、scopeAccepted・aiAllowed・redacted が true、material は許可済みの素材のみ。1 商品 1〜3,000 文字、複数商品は商品順の配列。declined は終了 |
| review | Jev | pass、humanReviewed が true。本人または担当者の内容・権利の確認と独立した検収が必要。送信権限は持たない |
| accepted | 取引サービスの接続元 | status は accepted、購入者の検収時刻 acceptedAt |
| paid | Wallet | status は bank_posted、currency は JPY、明細 ID の deposit、契約額 gross、控除額 fee、手取り bank、確定直接費 direct、costFinal が true、着金時刻 postedAt。金額は円単位の整数 |

実行例の [試験](../../tests/eve-revenue-orders.test.mjs) は架空の鍵と取引を一時領域で作る。テストの署名を本番に流用しない。

### 運転と検査の記録（2026-12-18）

- 事業者側の Mac で、公開募集だけを 6 時間ごとに確認するユーザー単位の定期実行を登録。コマンドは上記の引数なし。初回終了コード 0。公開一覧 40 件から 3 件の詳細を確認し、1 件は条件外、残りは応募数と納期のため見送り。応募、実受注、納品、出金操作なし。実際の入金は未確認。
- 非公開の模擬環境で Qwen による試作のやり直しと新規原稿作成を実行。模擬署名で応募、受注、独立検収、納品、購入者検収、入金を照合。事業者の台帳とは分離。別プロセスの同時起動を拒否し、終了後に同じ端末として再開できた。実取引の署名発行元、本人・売り場での運転許諾、振込先の接続と複数端末への割当は未確認。
- `node --test tests/eve-revenue-*.test.mjs tests/eve-operation*.test.mjs toolkits/noah-coconala/test/background.test.mjs` は最終差分で 52 件合格。型、lint、設計、年表、担当、リポジトリを照合。
- `npm run verify` の主試験は 8,060 件通過、6 件省略、既存の復旧試験 2 件が一時領域の容量不足と DB ファイルのオープン失敗で中断。テストの削除なし。`TMPDIR=/private/tmp node --test tests/sites-owner-workspace-recovery.test.mjs` で同ファイル 6 件がすべて通過。後続の各検査を分割実行。ローカルの API 試験でも空き容量不足が発生し、dist 複製時に Node の COPYFILE_FICLONE を指定して再実行。仕事 API 1,918 項目、CSV 385 項目に合格。ほかの後続検査も通過。全体の一括合格は未確認。

<a id="local-registration"></a>

## Macの登録Agentとオフライン開発（2026-12-18）

[登録設定・開発・停止と削除の手順](../../toolkits/noah-registration/README.md)。端末内のEveが一文から文章処理Agentの設計票を組み立て、架空の例で試し、既存のNoahのビルドを使う。登録先は本人の選択から固定する。モデルが作るのは文章のみ。ローカルでの登録と外部サービスへの登録を区別する。

既存の設計票からも登録依頼を追加できる。以下はリポジトリのルートで実行する。ZIP作成時に同名ファイルを上書きしない。設計票からのビルドには推論も通信も要らない。

```sh
node scripts/noah-registration-local.mjs init
node scripts/noah-registration-local.mjs setup
node scripts/eve-agent-builder.mjs --rules examples/eve-agent-engineering/meeting-actions.json meeting-actions.zip --register local
node scripts/noah-registration-local.mjs status
```

- `--register` の省略時は登録しない。`local` はMac内の作者登録、`agentboard` と `coconala` は本人が選んだ用途の下書き。既存の [Noahの外部登録](../../docs/services/noah-registration-agent.md) への送信やアカウントの自動作成は行わない。
- `~/Library/Application Support/Noah/registration/queue.sqlite` に登録先、ZIPのSHA-256、処理状態、登録情報の版だけを保存する。利用未設定なら `needs_setup` または `needs_profile`。保存後は登録Agentが保留中の依頼を再確認する。同じ登録先・同じZIPは1件にまとめる。再確認で以前の登録情報と版が違えば保留する。
- `registered_local` はこのMacでの登録。`draft_offline` は外部向け未提出。`paused`、`not_permitted`、`locked` は利用不可。`unavailable` は登録依頼の保存自体ができなかった場合。開発したZIPは残る。営業の運転と情報の再利用は別々に停止する。

<a id="noah-connection"></a>

## Noahでの取引接続と再開（2026-12-18）

1. Macの事業者本人が `npm --prefix toolkits/noah-coconala run login` で専用ブラウザにログインして閉じる。[ココナラの本人確認](https://help.coconala.com/hc/ja/articles/218832717) と [受取口座の登録](https://help.coconala.com/hc/ja/articles/218722247) は公式の手順で行う。Noahはマイナンバーカードを読み取らない。
2. `node scripts/eve-revenue-run.mjs --connection` は照合だけを行う。結果は `~/Library/Application Support/Noah/avokado-orders/connection.json`。未登録のときは同じ場所に初回用の `connection-request.json` を作る。専用ブラウザを使用中なら `profile_busy`。取得できなかった表示は不明のままにする。
3. 接続担当が各発行元を別経路で確認し、依頼の `site`、`device`、`challenge` と、前述の `seller`、`route`、公開鍵4件、定期運転の許可 `scheduled`（真偽値）を単一のJSONにまとめる。依頼の一致は発行元の真正性を証明しない。秘密鍵や個人情報は不要。運営が確認したファイルで `node scripts/eve-revenue-run.mjs --install-connection <ファイル>` を実行する。出品者が一致した初回だけ登録する。中断時は同じ設定で再実行できる。登録操作では送信しない。
4. `--scheduled` は未接続または定期運転の許可がない間は公開案件の確認と端末内の準備だけを行う。提案ができると登録Agentに下書きを依頼する。接続後も本人確認済み・受取口座登録済みの両方の表示が読み取れない場合は応募と納品を止める。権限を持つBrokerの案件別の確認、受注記録、納品前の独立検収など各工程の条件も必要。機械で読み取れる表示やCSVの形式は、実アカウントで未確認。
5. [公式の売上CSV](https://help.coconala.com/hc/ja/articles/900000064326) を同一サイトの確認済みリンクから読める場合は、台帳上の納品・検収済み取引に対応する行だけを照合する。売上や振込表示で入金を確定しない。明細と着金の照合にはWalletの接続が必要。送信結果が不明な場合は自動で再送しない。`avokado-orders/STOP` があれば新規運転を止める。

### Macでの確認記録（2026-12-18）

- `node scripts/noah-registration-local.mjs init` で専用実行ファイルを設置し、`status` で `needs_profile` を確認。本人の情報は未入力。Swift の `-D TEST_REGISTRATION` で架空の登録先別の利用、無効化、表示直前の失効を試験。未構築状態の停止・削除も対話なしでは成功と返さない。実際のキーチェーンへの本人情報の保存とMacの生体認証は未実施。
- 外部ネットワーク権限のないNodeで既存の会議メモ用設計票からZIPを作成し、保留中の登録1件を照合。さらに独立した一時フォルダで `Agent開発.command` を実行。端末内の Qwen 3 4B が一文から設計・試作し、会議メモの架空例の担当者名、日付、作業内容が一致した。入力例を変えた品質評価は未実施。ZIPの整合性と同梱の固定テスト2件が通過。実際の取引・本人の登録簿とは分離した。
- 先に設置したMacの6時間ごとの検索を `--scheduled` に変更。起動時の終了コード0。公開一覧40件から候補3件を確認し、新規応募0。初回接続依頼を生成。専用Chromeは使用中。実取引の接続4件・本人確認・口座は未確認。実応募・受注・納品・着金の確認なし。
- `node --test --test-concurrency=1 tests/eve-revenue-*.test.mjs tests/eve-operation*.test.mjs tests/eve-local-development.test.mjs tests/eve-agent-builder.test.mjs tests/noah-registration-local.test.mjs tests/noah-coconala.test.mjs toolkits/noah-coconala/test/background.test.mjs` は84件すべて合格。設計・年表・担当・リポジトリ・接続・課金・Botの検査も合格。
- `npm run verify` の再実行で型検査とlintを通過。主試験は同時実行中に時間切れが続いたため途中で停止した。そこで失敗したAMC・課金復旧の2ファイルは `node --test --test-concurrency=1 tests/amc-goal-cycle.test.mjs tests/billing-process-recovery.test.mjs` で46件、模擬回線の1件は `node --test --test-name-pattern='運営Dockの指定を本人の模擬回線' tests/esim-noah-free-trial.test.mjs` で再確認し、すべて通過。並行してmainに入ったテスト修正4ファイルはmain版で26件を再確認。後続検査のうち公開プレビューまで通過。専用ツリーのWebビルドは容量不足で失敗、再実行中に空きが約270MBになり停止した。全体検査の残りとビルド後のAPI検査は空き容量と負荷が落ち着いてから再確認が必要。Webサイトの変更・配信なし。

<a id="conversation-trial"></a>

## 相談で決めた設計をMacで試す（2026-12-19）

[Eveの相談](https://avoado.si/noah/engineering)で設計案を作り、「会話を書き出す」で保存した `eve-conversation.json` を使う。文章を受け取り、文章を返す本人用Agentが対象。操作はMacのターミナルで行う。Node 26と、Ollamaに準備した通常版のQwenが必要。リポジトリのルートで以下を実行すると、[架空の会話](../../examples/eve-agent-engineering/meeting-conversation.json)から試せる。

```sh
node scripts/eve-agent-builder.mjs --conversation examples/eve-agent-engineering/meeting-conversation.json ./meeting-trial --examples examples/eve-agent-engineering/meeting-actions.json
```

手元の相談を試す場合は、実際の保存場所に合わせて最初のファイル名を変える。設計本文も成果物に入るので、顧客の情報や秘密がないことを先に確認する。既存フォルダには書き込まない。

```sh
node scripts/eve-agent-builder.mjs --conversation "$HOME/Downloads/eve-conversation.json" ./my-trial
```

- **設計の範囲**　画面と同じ読み方で、最新の設計案を持つEveの返信を使う。JSONは1 MiB、会話は100件まで。会話本文、下書き、候補の識別子、接続の設定は使わない。目的・入力・成果・工程・合格条件が[設計票](../../docs/services/eve-agent-build.md#設計に使う雛形)に収まらない場合は、Eveで短くして書き出し直す。
- **例題**　`--examples` は1〜3件の例題の配列か、`examples` を含む設計票。設計票を渡しても例題だけを読む。省略時は端末内で一つの項目の値を用意し、その値がある場合、欠けた場合、別の値と食い違う場合を試す。自動生成した例題や期待語が目的とずれることがある。保存された `rules.json` の `examples` を確認・修正し、次回は `--examples ./my-trial/rules.json` と新しい保存先を指定すると同じ条件で比較できる。
- **回答の照合**　`trial.json` の `index` は0から始まる例題番号。`answer` はそのモデルの回答、`missing` は足りない語、`forbidden` は含まれた禁止語、`echo` は入力の復唱。`incomplete` はモデルの版、応答、完了などの確認ができなかった状態。例題の採点語を回答生成の指示に足さない。
- **結果**　端末の固定版モデルを比べ、全例の語句条件を満たした候補のうち応答時間の合計が最短のものを `agent.zip` に指定する。該当なしなら終了コード1で、設計票と試作記録を残す。`matched` は例題の照合だけを示し、`evaluated` は常にfalse。登録依頼・外部送信・掲載・請求は行わない。ZIPには設計票と例題を含み、回答は別ファイルにだけ保存する。

### 試作の確認記録（2026-12-19、b80b17ad700）

Macで上の会議例を実行し、次に `--examples` を省いて別の保存先で実行した。各値はこのMacで一度測った結果。合格条件の一部を語句で確認したもので、一般的な精度や独立した検収結果を表さない。

| 例題 | Qwen 2.5 1.5B | Qwen 3 4B |
| --- | --- | --- |
| 指定した会議メモ2件 | 0/2、合計3.5秒 | 2/2、合計121.3秒 |
| 自動生成した期限の例3件 | 1/3、合計4.6秒 | 3/3、合計92.2秒 |

どちらもQwen 3 4Bを指定したZIPを作成した。期限が4月8日なら原文の「4月8日」、期限がない場合と4月8日・4月9日が同じ作業に指定された場合は「要確認」と返った。ZIP内の固定テストは各2件通過。5件の保存済み応答を実行入口に渡し、送る手順と入力、受け取る本文と `result.txt` の内容・SHA-256を照合した。別の仕事での検収、配布、作者登録は未実施。

- `node --experimental-strip-types --test --test-concurrency=2 tests/eve-*.test.mjs` は809件成功、失敗・スキップ0。独立検収で別モデルの回答、中断、例題修正後の再試行を確認し、修正後に再検収した。
- `npm run design:check`、`npm run map:check`、`npm run timeline:check`、型検査、製品lintは通過。年表はEveの1件を追加し、既存の出典リンクを更新した。12月17日の既存5件に対する仮の点の自動追加は今回の記録に含めていない。
- `npm run verify` はOpenSSL 3とローカル待受を使用。全体のNode試験8,202件は8,195件成功、6件スキップ、Miniサイトの依存関係が未導入で1件失敗。`npm --prefix sites/avocado-mini ci --offline --ignore-scripts` の後、`node --test tests/undici-dependency-security.test.mjs` で当該試験を含む4件が通った。残りの検査は `fashion:package:check` から `noah:harvest:check` まで順に実行し、ビルド、仕事APIの1,918項目を含めて通過。全体の一括再実行はしていない。
