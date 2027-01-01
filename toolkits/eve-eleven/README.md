# Eve の11本を端末内で使う

2027年1月1日。12月29日の仕様と30日に保存された作業を参照した新しい実装です。以前の原本は変更していません。Eve の制作画面（/noah/engineering）の「11のエージェントを使う」から開きます。Noahの市販一覧への登録は不要です。開発時はルートで npm run dev を実行すると配信用のJSONが生成されます。

Eve画面でのみ、既存の同一サイトの接続を使い、Xの下書き保存、予約確認、取消、Telegramの本人連携を操作できます。Xの送信にはNoah側の公式接続と送信許可が必要です。公開告知は渡された本文を照合します。端末のモーションと通知は本人が許可したときに限り、画面を開いている間だけ動作します。

## 最初の一回

配布物の Eve.html をJavaScriptが動くブラウザーで開き、担当を選択し、例を書き換えて実行します。初期画面は③です。「入力データを編集・読み込み」でJSONを直接編集できます。iOSのファイルプレビューではJavaScriptが動かない場合があります。ローカル保存が無効だと実行できません。HTMLは通信しません。閉じている間の常駐動作はありません。

ブラウザーの台帳と直近25件の表示履歴は同じ保存領域に残ります。共用端末への私的な入力は避け、必要な記録は「履歴と台帳を保存」で退避してください。保存上限に達した場合は書き込みエラーを表示します。ブラウザーとPC版は別管理です。

## PC で継続運転する

Node.js 24以降の node:sqlite が使える環境で展開し、このフォルダーに移動します。外部ライブラリは不要です。例はUTF-8で保存します。

```sh
node cli.mjs list
node cli.mjs example 06 > order.json
node cli.mjs run 06 order.json order-demo-1
node cli.mjs get order-demo-1
node cli.mjs history
node cli.mjs inbox
node cli.mjs tick
node cli.mjs watch
node --test *.test.mjs
```

watch は1分ごとに⑧⑪を確認し、Ctrl+Cで終了します。⑧の模擬応答は明示入力した場合のみ進みます。通知はPC内の受信箱へ保存します。実機のプッシュ配信はしません。入力はファイルの代わりに - で標準入力も使えます。出力はJSON、blocked・failed は終了コード2です。EVE_HOME で保存先を指定でき、既定はホームの .eve-eleven/records.db です。DBは平文です。

同じ実行IDと入力の再送は保存済みの結果を返します。処理中に切断された場合は history で確認し、未完了を確かめた場合のみ node cli.mjs abandon 実行ID で破棄します。再実行には別IDを使います。自動再送はしません。別プロセスの実行も同じDBなら担当ごとに排他します。

## 11本の扱い

|担当|入力・判断・出力|
|---|---|
|01 工程継続|stepsとdependsOnで前提を指定。countはヘッダーを除いた行数、saveは前工程の出力、modelは指定したローカルモデルを使います。failures の refusal は再送なし。空欄の工程は保留。外部の仕事は実行済みの記録を与えます。|
|02 設計比較|modelIds 4件と answers またはPCの登録モデルで実行。「実測した4回答を読み込む」で今回の結果を検算できます。語句の採点は設計品質の目安です。金額・重複数・欠損数が合わない回答は順位から外します。対象は1行1レコードの支出CSVです。|
|03 担当表|ブラウザーは「氏名は作業を〇月〇日まで。」と「担当未定の作業は〇〇。」に対応。PCでは設計・実行モデルを分け、元の文と突き合わせた行をCSV化します。任意の文章に対応する保証はありません。|
|04 資料照合|materials に本文、出典、日付、版を指定。根拠の抜粋、未確認項目、食い違いの候補を返します。出典間の相違は誤りの確定ではありません。|
|05 引き継ぎ|完成資料、下書き、イベント、必要資料を入力。event は unsent、disconnected、refusal。steps[].requires に必要な成果名を指定すると再開可能な仕事と保留を分けます。|
|06 報酬|最初に未入金。receipt の id は入金識別子、refund の receipt は元入金。金額不明は null、同じ返金IDで金額を確定。手数料は返金後の売上に比例、直接費固定、四捨五入、端数は運営側で調整。実際の支払いは行いません。|
|07 Dove|brief と facts から3案。作者名をスコアに使わず、ルールで採点します。history の確定観測が5件以上で根拠不足や条件不適合の重みを調整。応募や実績の独立確認はしません。|
|08 X|draft で title と https の url から2案。create の publishAt は UTC または時差付き。edit で改版。tick の adapterResult は success、429、expired、unknown。unknown は mockId を指定した reconcile まで保留。実API・実投稿なし。|
|09 告知|公開告知の提供本文・URL・転載・更新を整理。同じ資料は同じIDを使用。Telegramや登録先へのログイン・自動収集は行いません。|
|10 mii|consent に recipientId を指定後、event で重複しない eventId と kind を登録。motion、no_detect、low_battery、no_signal を区別。無信号3回で機器を警告。revoke で宛先を外します。実センサー接続は含みません。|
|11 リマインド|毎週金曜・日本時間。hour は0〜23。pause で weeks を2にすると2週間停止。resume、edit、cancel、delete に対応。ブラウザーのカレンダー用出力は独立した予定です。取り込み後の停止・削除はカレンダー側でも必要です。|

## ローカルモデルの使用

本人が管理する端末のループバック専用のモデルサーバーを使用します。自動ダウンロード、外部事業者への代替送信はありません。OpenAI互換の /v1/models と /v1/chat/completions を使い、応答モデル名が一致しない場合は保留します。サーバー側もオフラインで運用してください。モデルの重みは同梱していません。

```sh
export EVE_PORTS='{"eve-design":19641,"eve-base":19642,"qwen-08":19643,"qwen-9":19644}'
node cli.mjs run 02 records/structured.json comparison-1
node cli.mjs run 03 records/meeting-input.json meeting-1
```

検証環境では llama-server の --offline --no-webui --host 127.0.0.1 --alias モデル名 --port ポート番号 -c 4096 -np 1 --reasoning off を使用。設計用のみ --lora で追加学習を適用。モデル名とポートは端末に合わせて変更してください。記録された実測条件と制限は[検証記録](VERIFICATION.md)、調べた原典は[中国語調査](RESEARCH.md)を参照してください。

ブラウザー版を作り直す場合は esbuild 0.25.12 を PATH に置いて node build.mjs Eve.html を実行します。ブラウザー版自体の実行にはビルドツールは不要です。
