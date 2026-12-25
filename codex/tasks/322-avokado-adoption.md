# 322　Eveの制作室と、mii・eSIMの記録の照合

2026-12-22。既存のEve、AMC、Spider、Noahの仕組みを使う。公開サイトの変更、外部サービスへの登録、機器の操作は含めない。

## 使い方

依存関係を入れたリポジトリのルートで `node scripts/eve-language.mjs studio studio.html` を実行し、出力したファイルをブラウザーで開く。既存ファイルがあれば別名を使う。画面を閉じると入力は消える。本人が選んだ資料のリンクを開く時だけ外のサイトへ移る。

- **分担**　「例を入れる」から試せる。手順記事は企画・根拠・原稿・校正・図解・振り返り。判断は事実と仮定、比較、後から生じる影響、反証、試行。学習は診断、練習、解説、復習。修正点も全担当に渡す。機密候補を伏せてから自分で読み直し、設計を保存する。
- **読み上げ**　「台本にする」で目標と担当別の作業を渡す。自分の文章も入力できる。`# 章名` で章を分け、`役名：本文` ごとに端末内の日本語音声を選ぶ。声がないときも章と話者をJSONで保存できる。録音、声の複製、音声ファイルの生成は行わない。
- **モデル**　提供元・型名・無料枠の種類・カード要否で絞る。端末内モデルは容量とライセンスも表示する。候補への接続や自動切替は行わない。
- **学ぶ**　11テーマ。学習時間の示された講座は週に確保できる時間で週数を計算する。確認済みと未確認を分けたメモを保存できる。税務の項目では個人の番号や書類を収集しない。

### 使える場所（2026-12-25 に、コードと試験を読んで確かめた。本番は未確認）

制作室は、上のコマンドで作る 1 枚の HTML で、端末の中だけで開く。Noah の Web には制作室のページが無い。Eve の相談の画面（`/noah/engineering`）の「履歴と設定」に、この節への 1 行の案内がある。

| 機能 | 端末の中だけ（制作室） | Noah の Web にある物 |
| --- | --- | --- |
| 制作 | 「分担」。手順記事 6 担当・判断 5 担当・学習 4 担当を組み、`.eve` に保存する | 一部。Eve に相談して設計案を作り、「試してみる」で文章を作る。決まった 3 つの分担は無い |
| 読み上げ | 「読み上げ」。台本を章と話者に分け、端末内の声で読む | 一部。願いの答えの短い文（`components/noah-wish-result.tsx`）と、端末の接続が要る Eve の画面の今の様子（`components/eve-interaction-panel.tsx`）だけ。台本は読めない |
| 学習 | 「分担」の学習と、「学ぶ」の 11 テーマ | 一部。願いの入口の「たんごカード」（`lib/noah-wish-instant.ts`）だけ |
| 事前確認 | 「学ぶ」の確認項目と、「個人情報の候補を伏せる」 | 無い |

`/noah/guides/eve-workshop` は、Agent の作り方の説明で、制作室ではない。

例として、設計を `article.eve` として保存した場合、次の順で検査し、まだ使っていない作業先でAMCの下書きを作る。実際の保存先を指定する。

```sh
node scripts/eve-language.mjs check article.eve
node scripts/eve-amc.mjs init ./article-review article.eve --model qwen2.5:1.5b
```

担当ごとに2回、取りまとめは1回。最大試行回数は順に13、11、9回。前の成果が欠けていれば依存する作業は待つ。設計の作成、形式検査、実行の承認、品質の判定は別々に扱う。本人の承認なしに投稿や取引はしない。

## 参考にしたものと判定方法

| 分野 | 反映したこと | 確認の限界 |
| --- | --- | --- |
| 無料枠 | [Awesome Free AI APIs](https://github.com/RitOnchain/awesome-free-ai-apis/tree/be44c5d654178be46d5e28854ef7d224fa5e30d1) の会話用モデルを選別。@RitOnchain、[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。80社、224系統、401経路 | 登録条件と残量は変わる。2経路がNoahの上限計算に対応。実測のない候補は選定しない |
| 読み上げ | [Alexandria](https://github.com/Finrandojin/alexandria-audiobook) の章と役割の分け方を既存のEveの音声機能に適用 | 端末の声と原稿の利用権を本人が確認する |
| 確認リスト | [講座、IRS、金融教育、展示会などへの参照と確認項目](../../lib/eve-workshop-guides.ts) | 申込や証明、税務判定、売買は行わない。機器評価は仕様値と実測を分ける |
| 実行と再開 | [既存のAMCとNoahの工程管理](317-noah-durable-work.md)を利用。並列の上限、独立検収、中断と再開を維持 | 開発用MCP、[自社ビルド比較](315-rockstaros-zword.md)の権限は広げない |
| 居住区の電源 | [研究計画](308-fusion-energy-research.md)に沿い、供給電力、排熱、質量、保守を同条件で比較する確認項目を追加 | 推進と電源を分ける。実現性や宇宙での運用は未確認 |
| mii | [USB距離計の記録](../../docs/structure/01-mii.md#usb-lidar)の破損、順序、時刻と慣性センサーの値を調べる。変換器があれば区画ごとに有効な奥行きの中央値を出す | 変換器は同梱しない。実機の精度と同期は未確認 |
| eSIM | [試験カードの4件の一覧](../../toolkits/esim-bootstrap/README.md#euicc-replay)から状態遷移を模擬環境で再生。順序違い、途中の取り違え、複数枚を拒否 | 識別子を出力しない。回線開通、利用権、請求の証拠に使わない |

### モデルの比較を再現する

```sh
node --experimental-strip-types scripts/eve-llm-free-catalog.mjs --family=gpt-oss-20b --step=extract --input-bytes=4096
node --experimental-strip-types scripts/eve-llm-free-catalog.mjs --prepare=/path/to/awesome-free-ai-apis/data | cmp - scripts/eve-llm-free-catalog.json
```

比較に残量を使う場合は、取り置きを引いた全体の `--account-left` と本人の `--owner-left` を両方渡す。値は試算に限る。固定版の再作成では上流のデータファイルのハッシュを照合する。鍵や利用者の実測台帳をHTMLに含めない。

## 検証

- `node --experimental-strip-types --test tests/{eve-workshop,eve-voice,eve-llm-free-catalog,mii-lidar,esim-euicc-replay}.test.mjs` で設計、入力保護、声の選択、カタログ、距離計、カード照合を検査する。
- Chromeの390px・1280pxで、3設計、台本、モデルの検索、11テーマと保存した内容を確認。ページの横はみ出し、44px未満の操作領域、意図しない通信、画面の例外はいずれも0。AMCで作った3つの下書きは実行0件。実声と実モデルでの品質は未確認。
- 2026-12-22の確認結果。上記26件が成功。設計3種で全15担当に目標と修正点が届いた。固定版の再作成結果も一致。最新main（e842812e305）を取り込んだ後、`project:check`、`repository:check`、`map:check`、`amc:owners -- check`、`design:check`、`sky:check`、`avocado:r5:check`、`timeline:check`、型検査とlintが成功。年表の既存5件の未登録通知は残る。`verify:design` はこの版にない。
- `npm run verify` ではOpenSSL 3を使い、単体試験8,374件中8,368件成功、5件スキップ、Miniの依存解決1件失敗。独立作業ツリーに `npm --prefix sites/avocado-mini ci` と `npm --prefix toolkits/noah-coconala ci` を実施。失敗を含む `tests/undici-dependency-security.test.mjs` と `tests/eve-language*.test.mjs` の41件が成功。後続の `fashion:package:check` から `noah:harvest:check` までを同じ順で実行し、ビルド、仕事API 1,918項目、CSV 385項目を含め成功。全体の結果は分割実行での確認。公開や実機受入は含まない。
