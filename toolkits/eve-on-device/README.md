# Eve on this device

英語・中国語の依頼から Eve が設計し、AMC が文章の工程を実行し、Jev が別の呼出しで成果を検査する試用版です。ローカルで独立して動かせます。公開中の Eve の入力欄と起動処理には組み込みません。追加学習は止め、まず公開モデルを測ります。

## PC で試す手順

リポジトリの依存パッケージと Python 3 を用意し、ルートで次のコマンドを実行します。

```sh
node scripts/build-eve-on-device.mjs
python3 -m http.server 4173 --bind 127.0.0.1 --directory work/eve-on-device
```

[端末内の試用版](http://127.0.0.1:4173/eve-local/index.html)を開き、下の手順2から進みます。停止するときはターミナルで Ctrl+C を押します。再試行するときは同じポートを使います。試用を終えて端末にデータを残さない場合は、このアドレスのサイトデータをブラウザで消します。

ビルドは既存の固定版 Wllama の取得・照合処理を再利用します。生成先は `work/eve-on-device/eve-local/` だけです。初回はランタイム取得のためネット接続が必要です。ビルドでモデル本体は取得しません。試用版の HTML、サービスワーカー、生成物を Git や本番の `public/eve-local/` に入れないでください。

## 以前の非公開試用版での iPhone 13 mini 向け手順

1. Safari で[非公開の端末内 Eve 試用版 v2](https://eve-08b-local-nr.noellesugar1.chatgpt.site/eve-local/index.html)を開きます。アプリの保存には HTTPS が必要です。開発用の PC の `localhost` は iPhone 自身を指すため、そのまま携帯から開けるアドレスではありません。
2. `Interface language` で `English` または `中文` を選び、Wi-Fi で `Download public model` / `下载公开模型` を押します。公開の **Qwen3.5-0.8B Q4_K_M** を一度取得します。容量は 532,517,120 bytes（約 533 MB）。取得先の版と SHA-256 を固定して照合し、このブラウザの IndexedDB に保存します。取得には通信が必要です。会話を取得先へ送信する処理はありません。
3. `Design an assistant` / `设计助手` を選び、短い入力と合格条件を英語か中国語で書いて `Ask Eve` / `请 Eve 设计` を押します。例えば「From the supplied notes, return exactly two bullet points. Notes: Alice owns the draft. Bob owns the review.」を使えます。
4. 計画を確かめて `Run these text steps` / `运行这些文本步骤` を押します。AMC の各工程、成果、Jev の結果を読みます。モデルによる意味の評価が肯定でも、自動合格にはせず要確認とします。入力の条件が計画や成果から抜けていないか、自分でも照らします。`Stop` / `停止` で中断できます。
5. 最初のページとモデルの取得が済んだ後に、ページを閉じて再度開き、次に通信を切って同じ入口を開きます。英語と中国語で各 1 件を試し、取得・推論・工程別の検査・再起動後の保存・通信断後の起動を別々に記録します。iPhone 上でこれを最後まで確認するまでは、オフライン利用の合格とはしません。

PocketPal などの別アプリへの切替や、携帯への Python のインストールは不要です。モデルと依頼はこの端末で処理します。ブラウザの保存データを消した場合や、OS に保存領域を回収された場合は再取得が必要です。モデルのファイル容量とは別に、実行用のメモリと保存用の空き領域が必要です。

この版の実行対象は、手元の材料から文章を作る工程です。外部への送信・公開・コード実行・端末操作の完了は生成しません。候補の選択と許可は Eve 側のホスト、工程の実行は AMC、成果の検査は Jev が担当します。Jev は助言であり、操作権限や本人の最終受入を与えません。以前保存した合格を、再起動後の現在の合格として再利用しません。

## 確認済みと残る確認（2026-12-29）

手元のデスクトップで、固定版の公開モデル 532,517,120 bytes を直接取得し、SHA-256 の照合まで 27.46 秒でした。最終の実ブラウザ UI 検査は 7/7 件通り、WASM で英語 14.28 秒・中国語 4.96 秒の実行はともに `needs-review` になりました。サービスワーカーでのオフライン再起動は 0.056 秒、WASM を初期化し直したオフライン再実行は 7.06 秒でした。390px 幅で横にはみ出さないことも確認しました。これらの時間は、その回の PC と回線の記録であり、iPhone の所要時間ではありません。

一般的なアルファベット順の課題は、英語・中国語の両方でまだ誤ります。Atlas の順序を明示した狭い例が通っても、並べ替え全般の合格とはしません。初回には中国語の条件が計画から抜け、同じモデルによる Jev の意味の評価も誤って合格を返しました。修正後はモデルの肯定だけでは自動合格にせず `needs-review`（要確認）を残します。設計・生成が動いた事と、依頼の意味を正しく満たした事は別です。追加学習の再開は決めていません。

試用画面の組込み、モデルの保存・照合、実行と検査、キャッシュの境界を自動試験し、手元のデスクトップの実ブラウザでも通信断後の再起動と推論を確認しました。サービスワーカーはアプリの固定資産だけを保存し、モデルは IndexedDB に保存します。会話、API、外部サイトをアプリのキャッシュへ加えません。これらの確認だけでは Safari の実機上の保存・推論・オフライン起動を証明しません。

**非公開試用版は配備済みですが、iPhone 13 mini の実機検証は未確認です。iPhone 8 は軽量化の目標で、対応を保証する段階ではありません。** ブラウザの実行コードは Safari 16.4 向けに作成し、CPU の単一スレッド、コンテキスト 1,536 tokens、短い入出力に制限しています。端末ごとの応答時間、メモリ不足による停止、英語・中国語の成果を測り、公開モデルで足りない内容が分かってから追加学習を判断します。

## 自動試験

```sh
node --experimental-strip-types --test tests/eve-browser-model.test.mjs tests/eve-local-run.test.mjs tests/eve-local-runtime-stage.test.mjs tests/eve-on-device-integration.test.mjs tests/jev-local-acceptance.test.mjs
```

[公開モデルの元](https://huggingface.co/Qwen/Qwen3.5-0.8B) · [固定した GGUF の版](https://huggingface.co/unsloth/Qwen3.5-0.8B-GGUF/tree/6ab461498e2023f6e3c1baea90a8f0fe38ab64d0)（Apache-2.0） · [設計の正本](../../docs/structure/04-eve-noa-amc-sky.md#eve-on-device-public-model) · [Eve の記録](../../docs/products/eve.md)
