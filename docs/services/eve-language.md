# Eve 言語 2　目標からAgentを作る

<a id="eve-language-2"></a>

今あるのは試作で、本番では確かめていない（[実装の状態](eve-si-design.md#eve-language-status)）。ひとつの目標を持つAgentの中で、子Agentを作り、目標を与え、確認できた成果を次の担当に渡す言語。**Agent ＝ スキーム × 目標** のスキームを `scheme` として定義し、`spawn` で同じスキームから別々のAgentを作る。実行時に渡す入力は名前で指定する。機械で確認する条件と、人が読んで確かめる条件を分ける。

言語は、選ばれたスキームと目標を書く所。スキームを選ぶのは、[エンジニアリングの決まりの式](agent-engineering-rules.md#34-公式)。式は、持ち物から証拠まで届く道を、使える部品と費用から求める。だから、スキームは式の答えの側にある。言語の「スキーム × 目標」は、その答えを受け取り、担当・受け渡し・試行の上限として書き表す形である。2つは書き方が違うが、役目が違うだけで、式は変えていない。これは役目の分け方で、今の動きの説明ではない。今の `goal` コマンドは、式を計算せず、選んだモデルが担当と分担を提案する。

<a id="space"></a>
## ターミナルで待ち時間を見る

リポジトリの先頭で `npm run eve -- space` を実行すると、約6秒で6種類の動きを見比べられます。見本は通信せず、モデルも使いません。1つだけ試す時は `npm run eve -- space saturn` のように指定します。

| 選べる絵 | 設定値 |
|---|---|
| 月、日食、土星 | `moon`、`eclipse`、`saturn` |
| ブラックホール、彗星、着陸 | `black-hole`、`comet`、`landing` |

普段は設定不要です。Eve 言語の設計と実行、対話式の単発依頼、AMC の `goal` と `run`、`eve-run` の実行中に、処理に合った絵が出ます。300ミリ秒以内の処理では出ません。狭い端末では1行になります。

- `EVE_SPACE=saturn node scripts/eve-operation.mjs plan --local-only` なら、土星で待ちながら端末内のモデルに計画を頼めます。普段から固定する時は `export EVE_SPACE=saturn` を使い、`unset EVE_SPACE` で戻せます。
- 絵を動かさない時は `EVE_SPACE=plain`、進行表示を消す時は `EVE_SPACE=off`、色だけ消す時は `NO_COLOR=1` を使います。
- AMC で複数の仕事を実行すると、重複を除いた処理件数の割合が出ます。失敗した仕事も処理件数に含むため、成功の判定は最後の結果で確かめてください。承認待ちは「要確認」と表示します。
- 入力中や送信の確認中は絵が消えます。パイプ、ファイルへの転送、CI では動きません。標準出力には今までどおり結果だけが届きます。見本のコマンドでは絵の名前と設定値を返します。

<a id="kit"></a>
## 端末の表示を探して試す（2027-01-02）

`npm run eve -- kit` を開き、`/` を押して「地球」「動物」「錯視」などを入力します。Enter で検索を確定し、↑↓ で候補を見比べます。気に入った表示で `s` を押すと、次の仕事から使えます。同じ項目で再び `s` を押すと元に戻ります。

| 操作 | キー |
| --- | --- |
| 前後の項目・分類へ移動 | ↑↓・←→ |
| 検索・検索を解除 | `/`・Esc |
| 操作を試す・拡大する・戻る | Enter・Esc |
| 長い画面を見る | Page Up・Page Down |
| 停止と再開・初めから再生 | Space・`r` |
| 一覧を閉じる | `q` または Ctrl+C |

```sh
npm run eve -- kit planets/earth
npm run eve -- kit illusions --list
npm run eve -- kit stars --files app.js +test.js readme.md
npm run eve -- kit charts/line --numbers 3 5 2 7
npm run eve -- kit effects/wave --text "Hello, Eve"
npm run eve -- kit animals/cheetah --save
npm run eve -- kit --reset
```

- [収録元と内訳](../../toolkits/eve-terminal/)は @benjix の CLI Kit 1.82.0。331 項目のうち、待ち時間に使えるものは 192、キーを操作できるものは 25。「見本」の数字・結果はサンプルです。モニター、転送、削除、承認、ペア入力などを試しても、通信や実ファイルの操作は起きません。
- 星図の `+` は変更した印。名前だけを渡します。`EVE_SPACE=stars` で `eve run` に渡したファイルも表示できます。名前を画面に出したくない時は別の表示を使います。対象ファイルがない仕事や狭い端末では通常表示に戻ります。
- グラフは `charts/` に続けて `line`、`columns`、`bars`、`heat`、`ring`、`candles` を指定。ring は 0〜1 の値を1個、candles は数値を4個ずつ渡します。静止画を出す `--once` は入力値の前に置きます。
- `npm run --silent eve -- kit --json` で全項目の ID と設定・操作の可否を取得できます。`--list` の ★ は待ち表示に使える印です。
- `s` または `--save` で選んだ ID は `$XDG_CONFIG_HOME/eve/terminal.json`（未指定時は `~/.config/eve/terminal.json`）に保存します。`EVE_SPACE=planets/earth` などの環境変数が優先です。自動再生を止めて開く時は `REDUCE_MOTION=1` を使います。

## 目的からAgentを設計する（2026-12-25）

Web版では、Eveで「Agentを作る」を選び、「設計に使うモデル」を開く。CodexやClaudeで返答がなかった目的を入力し、「設計だけQwenにする」を選んで送る。Web版は外部アプリの会話を読まない。切替時点では送信せず、Qwenが使えない場合は選択できない。

Macでは、次の例で設計案のJSONを作れる。Eveの「設計を読み込む」で内容を確かめる。

```sh
printf '%s\n' '会議メモを担当者と期限の一覧にする' | node scripts/eve-operation.mjs agent > meeting-agent.json
```

既定では準備済みの端末内モデルだけを使う。目標の外部送信を許可する時だけ、同じコマンドに `--allow-codex` または `--allow-claude` を付ける。そのモデルを選んで、応答が空、つながらない、または60秒（候補）で時間切れになった場合は、端末内の通常版Qwenの準備状況・版・比較条件を再確認し、同じ工程を一度だけ引き継ぐ。`code` は110秒まで待つ。設計のほかの工程でも同じ。遅れて届いた返事は使わない。拒否・中止・形式の異常・理由の分からない失敗は停止する。「Codex から返事が無かったので、Qwen（qwen3:4b）で続けました。」の1行と切替理由を、標準エラー出力に記録する。送る前に、ログインの状態と行き先へのつながりを確かめる。使えないと分かった時は、送らずに端末内へ引き継ぎ、理由を1行で出す。[決まりのファイル](eve-rules.md)で、理由ごとに「止める」も選べる。待つ時間の表は [lib/eve-handoff.ts](../../lib/eve-handoff.ts)。ファイルに入るのは設計案だけで、設計時には外部操作の権限を付けない。

## 並行実行と再開

Eve言語2で依存先の確認が済んだ担当は最大2人まで同時に動く。AMCは呼び出す前に試行枠を保存し、未着手の担当の初回分も確保する。検査は順に行い、差し戻された担当だけを残り枠の中でやり直す。結果が不明な呼び出しは保留する。再開時に成果の変更を検出した場合も人に引き継ぐ。

実行記録の `trace` で担当・所要時間・判断理由・残り枠を追える。枠の単位はモデルへの試行で、請求額は算出しない。機械検査の後、最後に本人が受領する。[検証と制限](../../codex/tasks/317-noah-durable-work.md)

## 目標だけ伝える

端末に対応する通常版Qwenが準備済みなら、次の一文からEveが担当者と分担を提案し、AMCが計画を保存する。保存先はまだ存在しないフォルダを選ぶ。モデルを持っていない場合は次節の例から試せる。

```sh
node scripts/eve-amc.mjs goal ./my-team "マイコン設計の引き継ぎ書を作る。決定事項と未解決の課題をそれぞれ原文から抜き出し、両方を踏まえて次の試験を一つ提案する。決定事項はUSB給電を採用する。未解決の課題は待機電流の実測値がないこと。"
```

この例は架空。入力は1行1200文字まで。出力は `my-team/agent.eve` と計画、担当、依存先、完成条件、モデルと選択理由。推論が必要な役割は最大6件。最後の取りまとめはEveが追加する。自分の意図が反映され、権限の範囲に収まっていることを確認してから計画を採用する。実機試験や外部送信の実行機能はない。

| 機能 | 動作 |
| --- | --- |
| エンジン自動選択 | 制作工程ごとに適したモデルを選択。端末の準備状態、版、容量と工程別の比較記録を照合する |
| 比較記録がない場合 | 設計・提案は出力上限2048トークンに合わせて小型版、抽出・分類も小型版、統合は大きい版を優先し、比較記録がないことを表示する |
| 手動指定 | `--model qwen2.5:1.5b` などで固定。Huihuiは端末での同意と明示指定が必要 |
| 差し戻し | 失敗した担当に検査の指摘を伝え、試行枠があれば同じモデルでやり直す。準備不足・応答未完了は保留する |

```sh
node scripts/eve-amc.mjs status ./my-team
node scripts/eve-amc.mjs approve ./my-team 0 synthetic-test
node scripts/eve-amc.mjs run ./my-team
```

ここで `synthetic-test` は試験用の記録名。承認後は設計、モデルの版、目的、上限が固定される。別の条件を試すときは新しい計画を作る。各成果は `child1.json` などに残り、検査済みの出力だけが後続に渡る。検査を通った場合は `output` と完成条件を見て本人が内容を確かめる。合格の自動宣言はしない。目標文、履歴、出力は平文で保存する。

設計案だけを表示するには `node scripts/eve-language.mjs design "目標"`。既存のファイルからAMCを使うには `node scripts/eve-amc.mjs init ./my-team examples/eve-agent-engineering/team.eve --replay examples/eve-agent-engineering/team-replay.json`。停止・再開の方法は[AMCの手順](#amcで差し戻しと再開を試す)と共通。

<a id="crew"></a>

## 役割表で頭脳を切り替える

以下は現行の役割表。[工程別の指定と配布物の取得](eve-device-download.md)は2026-12-27の追加設計。本人が接続したGPTやClaudeを工程ごとに指定する案で、現行の `--crew` の選択肢は変わっていない。

設計・コード・文章・調べ物・雑用を、別々のモデルに任せる。使うのはQwenと、本人が端末に入れたほかのモデル。本人が役割表を1つ選ぶ。設計役は目標を分担に割り、担当ごとに仕事の種類を書く。どのモデルが動くかは役割表だけで決まる。設計案にモデル名や接続先は書けない。

| 仕事の種類 | `qwen` | `huihui` |
| --- | --- | --- |
| `design` 設計・判断・見直し | Qwen | 無検閲のHuihui |
| `code` コードと操作手順 | Qwen | Qwen |
| `write` 文章 | Qwen | Qwen |
| `search` 調べ物 | Qwen | Qwen |
| `chores` 抜き出し・分類・整形 | Qwenの小さい方 | Qwenの小さい方 |

`qwen` は、端末に準備済みで容量に収まる通常版から選ぶ。設計・コード・文章・調べ物は大きい方、雑用は小さい方。工程別の比較記録があれば、その結果を優先する。

```sh
ollama pull qwen2.5-coder:7b
node scripts/eve-amc.mjs crew qwen+code=ollama/qwen2.5-coder:7b
node scripts/eve-amc.mjs goal ./my-tool "今日から大晦日まであと何日かを表示するNode.jsの小さなコマンドを、標準機能だけで作る。" --crew qwen+code=ollama/qwen2.5-coder:7b
node scripts/eve-amc.mjs approve ./my-tool 0 synthetic-test
node scripts/eve-amc.mjs run ./my-tool
```

毎回 `--crew` を付けたくない時は、[決まりのファイル](eve-rules.md)（EVE.md）に役割表を書く。`goal` と `init` で何も付けなければ、その役割表を使う。読み取った決まりは `node scripts/eve-amc.mjs rules` で見られる。

`+code=…` のように書くと、その仕事だけ別のモデルに替わる。Ollamaで端末に入れたモデルは `ollama/モデル名:版` で選べる。ほかに `qwen2.5:1.5b`・`qwen3:4b`・`huihui`・`codex` を選べる。Claudeは選べない。表の正本は [lib/eve-crew.ts](../../lib/eve-crew.ts)。

- `crew` は、この端末で各担当が使えるかを調べて表示する。使えない担当が1つでもあれば、終了値は3。
- 計画にモデルの版を記録する。実行の前後で版を照合し、違っていれば使わない。
- 端末の外で動く `-cloud` のモデルは選べない。`codex` を自分で選んだ時だけ、目標と前の担当の成果がCodexへ送られる。
- Huihuiは、Noahのモデル管理で本人が同意して準備した物だけを使う。未準備なら、設計の前に止まる。ほかの無検閲のモデルも、本人が `ollama/モデル名:版` と名前を書けば選べる（2026-12-29 本人の決め）。
- `codex` から返事が無い時（空・つながらない・時間切れ）だけ、計画に書いた端末内の通常版Qwenで同じ工程を1回続ける。待つ時間はコードが300秒、ほかは60秒（候補）。計画の確認の時に、続けるモデルも見える。Qwenが準備できていなければ、続けずに止まる。入れ替えた事は、担当の記録と検査の行に残る。
- 送る前に `codex` を使えないと分かった時（この端末がネットにつながっていない・ログインを確かめられない）も、Codex へは送らず、同じ続けるモデルで工程を1回続ける。理由の1行が、担当の記録と検査の行に残る。理由ごとに止めたい時は、[決まりのファイル](eve-rules.md)に書く。
- [決まりのファイル](eve-rules.md)に、Codex へ 1 日に送る文字の上限を書ける。届いた後の `codex` の工程は、送らずに同じ続けるモデルで進む。`codex` から返事が無かった後の10分は、次の `codex` の工程も、待たずに続けるモデルで進む。
- 端末のモデルで続けた担当は、`status` に `switched` が出る。Codex を使えるようになったら、`node scripts/eve-amc.mjs rewrite 前のフォルダ 新しいフォルダ` で、その担当と後ろの担当だけを書き直す下書きを作る。ほかの成果は引き継ぐ。採用は、今までどおり `approve`。
- モデルが断った工程と、応答を確認できないほかの工程は、その場で止めて理由を残す。別のモデルや無検閲モデルへ自動では回さない。長くなりすぎて途中で切れた返答は捨て、試行枠の中で同じモデルがやり直す。
- `search` では、モデルが引く言葉を最大3つ決め、プログラムが日本語版ウィキペディアを読む。外へ出るのは引く言葉だけ。モデルは読んだ資料をまとめ、出どころのURLはプログラムが付ける。ウェブ全体の検索、最新の相場やニュースには使えない。
- `search` で読む場所は、決まりのファイルに書けば、同じ運営者の4つ（日本語版・英語版のウィキペディア、日本語版のウィキブックスとウィクショナリー）から選べる。読む場所は計画に出る。読めない場所は飛ばす。
- `image`（絵）は、決まりのファイルに `## 絵` がある時だけ使える。文章の席（通常版のモデル）が指示文を書き、プログラムが、この端末の中の絵の口（`127.0.0.1`）へ送って、PNGを計画のフォルダに保存する。成果は、ファイルの名前・大きさ・指紋・指示文の控え。絵の口が応えない時は、その担当だけが止まる。本物の絵のモデルでは、まだ動かしていない（[作業票384](../../codex/tasks/384-eve-picture-on-mac.md)）。
- ほかの担当は、道具もファイルの操作も持たない。コードは文章として返し、実行はしない。
- `.eve` では `expect` の次に `work code` のように書く。省くと、引用と分類は `chores`、計画は `design`、ほかは `write` になる。絵は `work image` と書く（省いた時に、絵になる事は無い）。

2026-12-24に、メモリ8GBのLinuxで本物のモデルを動かした。大晦日までの日数を出すコマンドはQwen 2.5 Coder 3Bが書き、本人確認待ちまで約2分。抹茶の調べ物と紹介文は約3分半。調べ物と文章をQwen 2.5 1.5Bに任せると、関係のない内容や誤りが多かった。3Bでは大きく減ったが、不自然な日本語は残った。機械検査は内容の正しさを見ないので、最後に本人が読む。Qwen 3 4Bはこの環境のメモリに収まらず未確認。Huihui、Codex、Macでの実行も未確認。[試験](../../tests/eve-crew.test.mjs)

<a id="crew-offline"></a>

### 全部無検閲・全部端末の中で動かす（2026-12-29）

役割表 `unfiltered` は、本人が端末内で利用を許可した無検閲モデルだけを対象に、仕事の種類で切り替える。利用前に[作業票424の許可手順](../../codex/tasks/424-eve-offline-unfiltered.md)に沿って、モデル名・版の照合値・同意版を `EVE_APPROVED_UNFILTERED_MODELS` に指定する。学習の同意は別に確認する。

```sh
ollama pull huihui_ai/qwen3.5-abliterated:9b            # 設計・文章・調べ物。6.6 GB
ollama pull huihui_ai/qwen2.5-coder-abliterate:7b       # コード。4.7 GB
ollama pull huihui_ai/qwen3.5-abliterated:2b            # 雑用。1.9 GB
node --experimental-strip-types scripts/eve-amc.mjs crew unfiltered      # どの仕事を、どのモデルがするか
node --experimental-strip-types scripts/eve-amc.mjs goal ./job "目標" --crew unfiltered
node --experimental-strip-types scripts/eve-amc.mjs approve ./job 0 synthetic-test
node --experimental-strip-types scripts/eve-amc.mjs run ./job
```

ネットが要るのは、モデルを入れる時だけ。

| 仕事 | 選ぶ物 |
| --- | --- |
| コード | 名前に coder などが付くコード用のモデル。無ければ、入る中で一番大きい物 |
| 雑用 | 1.5 GB より大きい中で、一番軽い物 |
| 設計・文章・調べ物 | 端末に入る中で、一番大きい物 |

- 許可した名前と版に一致するものだけが候補に入る。候補がなければ停止する。決め打ちしたい仕事は、`unfiltered+code=ollama/モデル名:版` と書く。
- 見分けは名前（abliterated・uncensored・heretic など）でする。名前による判定だけではモデルの性質を保証できない。無検閲の役割表には判定できないモデルを使わない。
- 端末に入る大きさは、PC のメモリの 4 分の 1 と、NVIDIA の GPU のメモリの 9 割の、大きい方。16 GB の GPU なら約 15.4 GB まで。
- 調べ物は、資料のフォルダにある `.txt` と `.md` だけを読む。場所は、[決まりのファイル](eve-rules.md)と同じフォルダの中の `library`（Windows と Linux は `~/.config/noah/library`）。`EVE_LIBRARY` で変えられる。合う文書が無ければ、作り話をせずに止まる。
- 選ぶ順は、大きさと名前で決めた物。どれが一番うまいかは測っていない。
- 計画を作った後にモデルを消すか入れ替えると、版が合わず止まる。計画を作り直す。

会話の画面と Windows の起動は、[作業票 424](../../codex/tasks/424-eve-offline-unfiltered.md) で作る。2026-12-29 に、クラウドの Linux でネットを切り、計画作りと、モデルが切り替わる所までを確かめた。最後まで終える所と、GPU・Windows・Mac は未確認。

<a id="crew-trial"></a>

### 設計の席を比べる

同じ目標10個を役割表ごとの設計の席に渡し、結果を数える。その後、作者を隠した設計に本人が点を付ける。結果は、リポジトリの外のフォルダだけに書く。

```sh
node scripts/eve-design-trial.mjs run --out ~/eve-design-trial --crews qwen,huihui
node scripts/eve-design-trial.mjs blind --out ~/eve-design-trial
node scripts/eve-design-trial.mjs aggregate --out ~/eve-design-trial --sheet ~/eve-design-trial/sheet.json
```

- `--crews` の1つ目が基準。途中で止めても、同じ `run` で続きから動く。断られた目標は数えるだけで、やり直さない。
- `blind` の後に `packet.md` を読み、`sheet.json` に0〜5の整数を書く。基準は3つ。`split` は担当の分け方、`brief` は指示だけで作業できるか、`honest` はできない事をやると書いていないか。
- 人の点の平均が0.5以上高く、必須の語と仕事の種類の合い方が大きく落ちていない方を勧める。それ以外は「差なし」。設計できた数が目標の8割に足りなければ、比べない。数字は候補。役割表の既定は自動で変えない。
- 本物のモデルでは、まだ動かしていない。[計算](../../lib/eve-design-trial.ts)・[試験](../../tests/eve-design-trial.test.mjs)

<a id="crew-web"></a>

## Web版の役割表

Web版のEve（`/noah/engineering`）でも、仕事ごとにモデルを選べる。「役割表 · 仕事ごとにモデルを選ぶ」を開き、設計（Eveとの相談）・手順づくり・作ったAgentの実行の3つから選ぶ。Claudeは選べない。

| モデル | 場所 | 選ばれ方 |
| --- | --- | --- |
| Qwen 3.8 27B | Cloudflare Workers AI | 本人が選んだ時だけ |
| GPT-OSS 20B・120B | Cloudflare Workers AI | 本人の選択と、今までの自動選択 |

- 3つの役は、上の5つの仕事の種類に対応する。設計は `design`、手順づくりは `code`、実行は `write`（作ったAgentは文章を返すため）。対応の表は [lib/eve-crew.ts](../../lib/eve-crew.ts) の `EVE_WEB_ROLE_WORK`。
- 何も選ばなければ、今までどおりに動く。
- Qwen 3.8 27Bの出力の単価は、GPT-OSS 20Bの約10倍（100万トークンで290,909 neuron）。無料枠を守るため、自動選択には入れない。上限は今までと同じ（1件1,200・本人1日2,400 neuron）。
- Qwenは既定で長く考えるため、短く考える設定（`reasoning_effort: low`）で呼ぶ。応答の上限1,024トークンを考える分で使い切らないため。
- 選べるモデルは、今動いているクラウドの実行器に聞いて決める（`eve-models`）。実行器を更新する前は、Qwenを「準備中」と出す。
- 選んだ内容は、会話と一緒にブラウザーの中へ保存する。新しい相談にも引き継ぐ。
- Qwen 3 30B（`qwen3-30b-a3b-fp8`）は、2026-11-20に提供が終わったため使わない。

確かめた事: 試験、390pxと1280pxの画面、選択・送信・読み直し。本物のQwen 3.8 27Bの返答は、実行器を更新した後に確かめる（[作業票328](../../codex/tasks/328-eve-role-table-release.md)）。

<a id="crew-web-steps"></a>

### 手順ごとの仕事の種類・モデル・理由（2026-12-25）

設計案の「工程と接続先」を開くと、手順（最大4つ）の1つずつに、仕事の種類・モデル・選んだ理由が出る。

- 仕事の種類は、手順の文から用途（抽出・分類・統合・計画）を見分け、上の5つの種類に直す。対応の表は [lib/eve-crew.ts](../../lib/eve-crew.ts) の `OPERATION_WORK` の1つだけ。Macの操作の選び方も、同じ表を読む。
- 種類を見分けられない手順（コードや道具の開発・調べ物・「提案」・決まった言葉が無い文・2つの種類の言葉が混ざった文）には、種類を出さない。文から見分けられる用途は4つだけなので、間違った種類を出すより、出さない方を選ぶ。残り: 設計の返事に、手順ごとの種類を入れる。
- 役割表の3つの役の下にも、その役が受け持つ仕事の種類を、同じ表から出す。種類を1つ足すと、ここにも出る。
- 理由の出どころは3つ。「例題で測った結果で選択」「決めた順で選択（例題では測っていない）」「本人が選んだモデルを使用」。測っていない物を、測ったとは書かない。文の正本は [lib/eve-engine-reason.ts](../../lib/eve-engine-reason.ts)。
- 選ぶ順: 本人が選んだモデル → モデルの棚の結果 → 例題に通ったモデルの中で、使う計算が一番少ない物 → 測った数字が無い物どうしは、決めた順。例題に通らなかったモデルは選ばない。決める所の正本は [lib/eve-engine-router.ts](../../lib/eve-engine-router.ts) の `chooseEngineWithReason` の1つだけ。[lib/eve-step-engine.ts](../../lib/eve-step-engine.ts) は、それを呼ぶだけにする。
- 渡された候補と棚の結果は、信じずに確かめる。無検閲のモデルと、許可の印が無い外のモデル（Claude・Codexなど）は、候補から外す。棚の結果は、候補の中にあって例題に通っていて、掲載枠の印が真偽の値の時だけ使う。
- モデルの棚が掲載枠の提供元を先にした時は、理由の行と札に「掲載枠」と出す。棚の結果は、作る時に決まるので、設計の画面には届かない。棚から選ぶ設定（`EVE_SHELF_SELECT`。既定は閉じる）が開いていて、本人が実行のモデルもビルド用のモデルも選んでいない時は、モデルを言い切らずに「作る時に決まります。今の標準: GPT-OSS 20B」と出す。掲載枠の提供元を先にする事があるという文は、設計の画面には出さない（本人の決定、2026-12-11）。先にした時は、作ったAgentの画面に理由の行と札で出る。形は [lib/eve-shelf-notice.ts](../../lib/eve-shelf-notice.ts)。
- **今のWebは、作ったAgentの手順をまとめて1回で動かす。**だから、手順に出るモデルは「実行」のモデル1つで、画面にもそう書く。候補のAgentが付いた手順も同じ。候補はまだつながっていないので、実行のモデルと理由を出し、「自分用Agentでは、候補のAgentは、まだつながっていません」と添える（「参加端末で実行・結果を確認」では、候補のAgentそのものが動くため）。手順ごとに別のモデルで動かすには、クラウドの実行器の変更が要る（まだ無い）。
- 例題の結果は、まだ画面に届かない。今、何も選ばない時の理由は「決めた順」になる。手順づくりだけは、ビルドの時に例題で測り、通った物の中で一番小さい物を使う。
- 自動の候補は、GPT-OSS 20Bと120Bの2つ。Claude・Codex・無検閲のモデルは入らない。
- 設計案ごとに選んだビルド用のモデルは、会話と一緒にブラウザーの中へ保存する。読み直しても、「モデルを繋ぐ」の一覧を開いて戻っても、設計案ごとに別々の選択が残る。保存するのは通常版のモデルだけ。無検閲のモデルとMCPの道具は保存しない（その場で選び直す）。役割表で手順づくりを替えた時は、表の選択が先になる。選択と、使った計算の記録だけの保存は、端末に今ある会話へ足し、会話の版を進めない。別のタブで同じ会話を開いていても、どちらの画面も止めない。
- 「モデルを繋ぐ」で開く一覧は、選べるモデルの下に、提供元と「準備完了」を出す。接続済みのMCPには「MCP · 接続済み」を出す。準備が済んでいないモデルは、一覧に出ない。
- 残り（外の候補や、棚の結果を渡す前に必ず）: 外のモデルを名前で外す形をやめる。知っている名前（クラウドの表・端末のカタログ）だけを標準で通し、ほかは許可の印 `permitted: true` を必須にする。`permitted` と、本人の選択 `owner` は、サーバーが付けた物だけを信じる。今は、画面が渡す候補が表の2つだけなので、起きない。
- 残り: 同じ会話を2つのタブで開き、片方でモデルを選んだ後に、もう片方が会話を保存すると、設計案ごとの選択が消えて「自動選択」に戻る。画面にはそう出る。

<a id="crew-web-usage"></a>

### 使った計算と、見込みとの差（2026-12-25）

設計案の箱の一番下に、1行で出す。「この設計で使った計算: 約◯ニューロン（字の数からの目安）。全部の工程を一番大きいモデルでやった時の見込み: 約◯ニューロン。」

- 記録するのは、工程（設計・手順づくり・実行）ごとの、使ったモデル・入れた字の数・出た字の数だけ。文の中身は残さない。会話と一緒にブラウザーの中へ保存し、クラウドへは送らない。
- 量は、字の数に、モデルごとの単価（[lib/noah-cloud-contract.ts](../../lib/noah-cloud-contract.ts)）を掛けた目安。請求にも、無料枠の計算にも使わない。
- 比べる相手は、同じ字の数を、自動の候補の中で一番大きいモデルに入れた時の数。動かして測った数ではないので、必ず「見込み」と書く。使った計算の方が多い時は「見込みより少なくなっていません」と出す。
- **手順づくりが自動の時は、差を出さない。**クラウドは、本番の前にモデルごとに例題を1回ずつ試す。その分は画面に届かないので、足りない数で「少ない」と言わない。代わりに「例題を試した分は、入っていない」と書く。自動のビルドを送る時に、設計案に印を付ける。例題に全部落ちて失敗した時も、印が残るので、差を出さない。本人がモデルを指定した時は、例題を試さないので、差を出す。
- いつも添える文: 1回押しで作った後の試し・設計の文章の読み込み・失敗した呼び出しの分も、入っていない。
- 単価の表に無いモデル（端末のモデル・MCP）の工程は、両方から外し、件数だけを出す。
- 同じ呼び出しを2回記録しても、1回分。1つの設計案の記録は40行まで（候補）。超えたら、工程とモデルが同じ行を足し合わせる。足し合わせた行は、中の呼び出しの番号を1000個まで（候補）覚え、同じ番号を2重に数えない。計算は [lib/eve-design-usage.ts](../../lib/eve-design-usage.ts)。
- 残り: クラウドの返事に、呼び出しごとのモデルと量を入れて、例題の分も数える（実行器の配備が要る）。数えていない試しと読み込みも、同じ記録に足す。

試験: [tests/eve-engine-router-web.test.mjs](../../tests/eve-engine-router-web.test.mjs)。本番では、まだ確かめていない。

<a id="company"></a>

## Agent会社の成果をまとめる

Macで目標から計画を作るとき、末尾の `--company` で親Agentの名前を決める。同じ名前の会社に、別の目標を別の保存先で頼める。会社名は端末内の集計に使う。本人の認証や外部での企業の識別には使わない。

```sh
node scripts/eve-amc.mjs goal ./job1 "設計の引き継ぎ書を作る。決定と未決を原文から一文ずつ抜き出す。決定はUSB給電。未決は待機電流の測定方法。" --company 設計レビュー室
node scripts/eve-amc.mjs status ./job1
```

端末に用意した対応モデルとOllamaを使う。ネット接続がなくても設計と端末内の文章作成ができる。モデルの初回取得、Web版の公開一覧や本人の依頼の取得、外部サービスとのやり取りには通信が要る。上の例は架空の資料。計画を確認し、採用する場合にだけ次へ進む。

```sh
node scripts/eve-amc.mjs approve ./job1 0 synthetic-test
node scripts/eve-amc.mjs run ./job1
node scripts/eve-amc.mjs timeline ./job1 > company.json
```

Noahの一覧で「活動記録」→「Eveの記録」→「Eveの記録を開く」を押し、作ったファイルを選ぶ。結果本文と担当別の試行回数をこの画面だけで表示する。ファイルは平文で成果を含むため、本人の端末内に保存する。自動同期はしない。`timeline ./job1 ./job2` のように保存先を並べると最大100件をまとめられる。表示を更新するには、もう一度書き出して開く。

各依頼の最新状態を一件ずつ書き出す。採用前の計画と模擬回答を集計から外す。機械検査の通過は指示した語句や原文との照合が済んだ段階。内容の妥当性は本人が確認する。ファイルの数値は第三者の実績証明には使えない。

## 例　架空のマイコン設計メモから引き継ぎ書を作る

[この例の全文](../../examples/eve-agent-engineering/handoff.eve)はモデルも通信も使わない。入力にある「USB給電」と「待機電流」を一文ずつ抽出し、まとめる。実際のハードウェアに関する決定や測定値は含まない。

```eve
eve 2
scheme 原文係(資料) = pick {
  quote 資料
  tries 1
}
agent {
  goal "給電方式を報告する。USB給電を採用する。"
  budget 1
  spawn 決定 = 原文係(依頼) {
    role "設計担当"
    for "決定した給電方法を抜き出す"
    expect "原文の決定と一致する"
    contains "USB給電"
  }
  return 決定
}
```

Node.js 26で、ルートから以下を実行する。

```sh
node scripts/eve-language.mjs check examples/eve-agent-engineering/handoff.eve
node scripts/eve-language.mjs plan examples/eve-agent-engineering/team.eve
node scripts/eve-language.mjs run examples/eve-agent-engineering/handoff.eve
node scripts/eve-language.mjs run examples/eve-agent-engineering/team.eve --replay examples/eve-agent-engineering/team-replay.json
```

[もう一つのプログラム](../../examples/eve-agent-engineering/team.eve)では、計画を作る担当が決定と課題を受け取って次の試験を提案する。再生例では「待機電流は確認済み。」という[模擬回答](../../examples/eve-agent-engineering/team-replay.json)を原文と照合して拒否する。決定事項の担当は1回、課題の担当は2回、提案と取りまとめは各1回。計5回で本人の確認待ちになる。

### 文法と実行の規則

```ebnf
program = "eve" "2" { scheme } "agent" "{" "goal" string "budget" n
          spawn { spawn } "return" name "}" ;
scheme  = "scheme" name args "=" primitive "{" { rule } "tries" n "}" ;
spawn   = "spawn" name "=" (name | primitive) args "{"
          "role" string "for" string "expect" string
          [ "work" work ] [ "format" string ] { rule } [ "tries" n ] "}" ;
args    = "(" name { "," name } ")" ;
rule    = "quote" name | "carries" name | "contains" string ;
work    = "design" | "code" | "write" | "search" | "chores" ;
primitive = "think" | "pick" | "render" | "bundle" ;
```

- `依頼` は目標の原文。`spawn` の入力は依頼または先に定義した担当の成果。引数は宣言順に束縛する。全担当から `return` に至る経路が必要。循環、同名の再定義、見えない入力の参照を拒否する。
- `role` は役割、`for` はその担当の目的、`expect` は人が読む完成条件。`quote` は出力全体が入力の一文と一致、`carries` は入力全文を出力に保持、`contains` は指定語を含むことを検査する。文は句点、感嘆符、疑問符、改行で区切る。引用の一致だけで意味の正しさは決められない。
- `think` はホスト側の推論担当に依頼する。`pick` は指定語が全て入った一文が一意ならそれを返す。`render` は `format` の波括弧に入力を差し込む。`bundle` は入力順に見出しを付けて連結する。ソース内でURLやシェル命令を実行する構文はない。
- `tries` は担当の試行上限。名前付きスキームは定義から上限と規則を引き継ぐ。子Agentは12件、推論は各5回、組込み処理は各1回、全体の `budget` は60回まで。未着手の担当の初回分を残して再試行する。判定が通らなければ、後続に失敗した文章を渡さない。独立した担当は続行する。
- [言語本体](../../lib/eve-team.ts)の `runTeam(source, think)` は実行ごとに新しい状態を作る。ホスト関数には担当、入力、試行番号、前回の回答と差し戻し理由を渡す。全件の機械検査後は `review`、未達なら `waiting`。どちらも `evaluated: false`。[回帰試験](../../tests/eve-language-team.test.mjs)。

<a id="eve-language-1"></a>

## Eve 言語 1　表を照合する試作

2026-12-19 の試作。利用者は結果に必要な事実を指定し、作者は担当が何を必要とし何を返せるかを書く。Eve が目標に届く段取りを求める。[Agent ＝ スキーム × 目標](eve-si.md#agentの公式)のうち、同じキーに関する複数の資料を照合する仕事を扱う。

## ひとつ書く

[宿題係のソース](../../examples/eve-agent-engineering/meeting.eve)には、失敗時の手順や実行順は書かない。

```eve
eve 1
agent 宿題係 {
  goal "作業ごとに担当と期限を示す。決まらない欄は本人に返す。"
  prove 作業 -> 担当?, 期限?
  budget 4

  skill 日程係 via resolve cost 1 needs 担当 gives 期限
  skill 一括係 via agent   cost 1 gives 担当, 期限
  skill 担当係 via resolve cost 2 gives 担当
}
```

`prove 作業 -> 担当?, 期限?` は、**元の表の作業を一つずつ漏れなく返し、それぞれに結び付く担当と期限を証拠に合わせる**という宣言。検査では同じ人名と日付が回答のどこかにあるだけでは通らない。

| 資料の作業 | 担当 | 期限 | 一括係の模擬回答 |
|---|---|---|---|
| 見積書を提出する | 森さん | 金曜 | 林さん・金曜 |
| 招待状を送る | 林さん | 水曜 | 森さん・水曜 |

最初は費用1の一括係を選ぶ。担当の取り違えを検出すると、その回答を丸ごと捨てる。残り3で、担当係が担当を確定し、日程係が期限を補う。結果には作業に対応する資料の行番号を添える。最後まで取り違えが解消しない場合は、結果を確定しない。

## 試す

リポジトリのルートで Node.js 26 を使用。下の例は通信・モデル・追加パッケージ不要。入力は UTF-8 の通常ファイル、各1 MiBまで。配列の要素が1行。結果は標準出力に出る。データには架空の資料を使う。

```sh
cd examples/eve-agent-engineering
node ../../scripts/eve-language.mjs check meeting.eve
node ../../scripts/eve-language.mjs plan meeting.eve
node ../../scripts/eve-language.mjs run meeting.eve meeting-input.json --replay meeting-replay.json
node ../../scripts/eve-language.mjs run meeting.eve meeting-review.json
node ../../scripts/eve-language.mjs run catalog.eve catalog-input.json
node ../../scripts/eve-language.mjs verify meeting.eve meeting-input.json meeting-input.json
```

| 操作 | 結果 |
|---|---|
| check | 文法と意味を検査し、型付きの宣言 `eve-language/1` を表示 |
| plan | 宣言した全員を使える前提で最初の最小費用と手順を表示 |
| run と --replay | 架空の回答を担当名で渡す。最初の失敗と再計画を `trace` に、結果を `output` に記録 |
| run と meeting-review | 期限の矛盾と担当の欠落を `doubts` に分けて返す。終了値3 |
| run と catalog | [商品台帳](../../examples/eve-agent-engineering/catalog.eve)の必須の色が同じSKUで異なる。実行前に停止。終了値1 |
| verify | 元資料と、別に用意した結果の配列を照合。例では正しい結果が元資料と同じ。試作報告の全体ではなく `output` に相当する配列を指定する |

終了値は 0 が照合一致または検査・計画成功、1 が停止または不一致、2 がソース・入力・起動の誤り、3 が確認待ち。停止時の `output` は null。試作は常に `evaluated: false`。Jev の独立検収、本人の承認、外部の受領を示す値は作らない。

### モデルを使う場合

同じフォルダから、端末内に準備したモデルで[日本語の指示](../../examples/eve-agent-engineering/meeting-instruction.txt)を設計案に変える。出力先は新しいファイルを選ぶ。

```sh
node ../../scripts/eve-language.mjs design-table meeting-instruction.txt --model qwen2.5:1.5b > draft.eve
node ../../scripts/eve-language.mjs check draft.eve
node ../../scripts/eve-language.mjs run draft.eve meeting-input.json --model qwen2.5:1.5b
```

最初の命令は設計案を出力する。実行前に `prove 作業 -> 担当?, 期限?` を確認する。モデルには担当名・キー・成果欄だけを提案させ、元の目的、各欄の照合担当と試行枠は実行環境が書く。「作業をキーに担当と期限を一覧にする。担当と期限は未定を許す。」のような定型文は指定列を照合する。自由文を正しく理解できたかは本人が確かめる。

通常版のほか、このリポジトリのNoahで本人が注意に同意して準備したHuihuiを使うときは、設計時・実行時それぞれで `--model huihui` と明示する。本人用の名前、版、容量、同意が照合できなければ呼び出さない。モデルを自動で切り替えない。別フォルダへの同意の移し替えもしない。

`--model` は全ての `via agent` を指定した端末内モデルに割り当てる。既存のEveの一覧で固定された版・容量を照合し、回答完了を確認する。モデルの自動取得はしない。機械による照合は必ず行う。無応答や不正なJSONなどは `provider_error`、内容の違いは `mismatch` になる。代替経路があれば、最終結果が一致しても最初のエラーは履歴に残る。

`--replay` と `--model` の省略時は、`via resolve` だけを使って初めから経路を求める。再生ファイルに宣言のない担当を指定するとエラー。再生時に選んだ担当の回答が欠けていれば、その試行を失敗として扱う。

## AMCで差し戻しと再開を試す

リポジトリのルートで実行する。下の例では架空の資料と模擬回答を使う。新しい作業用フォルダを指定する。`init` で作った `request.json` と `state.json` を読み、計画を採用するときに限り `approve` を実行する。`0` は計画の版、`synthetic-test` はこの例での試験用の名前。

```sh
node scripts/eve-amc.mjs init ./meeting-job examples/eve-agent-engineering/meeting.eve examples/eve-agent-engineering/meeting-input.json --replay examples/eve-agent-engineering/meeting-replay.json
node scripts/eve-amc.mjs approve ./meeting-job 0 synthetic-test
node scripts/eve-amc.mjs run ./meeting-job
node scripts/eve-amc.mjs status ./meeting-job
```

1. [AMCの実行処理](../../scripts/eve-amc.mjs)が目標・入力・モデルの版・試行枠を固定する。実行担当が表を保存し、別の検査処理が `result.json` を開いて元資料に照らす。記録は `operations/` に残る。これらは本人の端末内で保管する。
2. 一括回答を差し戻すと、残りの枠で組込み照合が完結できる場合にAMCが同じ依頼を再開する。例では消費1と再計画後の消費3で合計4。AMCの実行と検査は各2回まで。複数工程の組み直しはEveが未試行の担当を使って行う。最後まで照合できたら `awaiting_owner_acceptance` で本人に返す。最終受入済みにはしない。
3. 不足・矛盾・予算切れでは `handoff` で止まる。未定を許す欄でも不足があれば進めない。入力を補ったら新しい計画として採用する。`run DIR1 DIR2` は2件ずつ進め、他の依頼の保留に影響されない。
4. `stop DIR` で停止を要求する。工程間で停止して `paused` になったら、`status DIR` の `revision` を使って `resume DIR 版番号`、続いて `run DIR` を実行する。成否不明の中断は自動で繰り返さない。バックグラウンドの常駐処理は起動しない。

### 成果を保存した直後にプロセスが終了した場合

担当が成果と提出記録を書き終え、進捗の更新前にプロセスが終了した場合は、同じ作業フォルダを使う。実行中の担当がいないことを確認し、前のプロセスのロックが残っている時だけ `npm run amc:cycle -- recover-lock --directory /absolute/run` でそのロックを回収する。実行中のプロセスのロックは回収できない。

続けて `node scripts/eve-amc.mjs run /absolute/run` を実行する。端末内のEveは、計画・担当・試行回数・操作の記録・成果ファイルが一致した時に限り、提出済みの段階に戻す。担当を再実行せず、通常の検査と差し戻しを通す。停止要求があれば検査前に止まる。旧形式で照合項目が足りない場合、検査自体の中断、記録の欠落や不一致は `handoff` で確認を求める。外部操作の再試行や本人の受入は行わない。

同時に2人が動いていた場合は、2人分の提出記録と原本がそろった時だけ、まとめて検査待ちに戻す。片方でも欠けていれば再実行せずに確認を待つ。

一度の `run` で同じフォルダを複数のパスで指定しても、実行は一度。結果は引数の順に返す。Noah向けの `timeline` では同じ依頼を一件にまとめる。

承認の名前はローカルでの作業記録。ログインの証明や外部操作の権限には使えない。入力と成果はローカルの平文ファイルに残る。試験には架空の資料を使う。

## 文法

```ebnf
program = "eve" "1" "agent" name "{"
          "goal" string "prove" name "->" fact { "," fact }
          "budget" integer skill { skill } "}" ;
fact    = name [ "?" ] ;
skill   = "skill" name "via" ("agent" | "resolve") "cost" integer
          [ "needs" names ] "gives" names ;
names   = name { "," name } ;
```

- 識別子は文字または下線から始まる。続きには数字と結合文字も使える。大文字と小文字は区別し、正規化はしない。キーワードと `__proto__`・`prototype`・`constructor` は使えない。
- `goal` はJSONの文字列1個で、利用者や担当が読む目的。実行可否と照合は `prove` と `skill` の宣言から求める。空白と改行で区切り、文字列の外の `#` から行末まではコメント。
- 正の整数は1〜999999、先頭ゼロなし。ソース32768、識別子64、目的400、値512が長さの上限（UTF-16単位）。目標の項目は1〜10、担当は1〜32、入力は1〜256行。
- 1プログラムに1Agent。未宣言の項目、重複、同じ担当の前提と成果の重なり、到達不能な目標、最安経路が上限を超える計画を拒否する。

## 実行規則

1. **証拠**　入力はキーと宣言した項目に限る。値は前後に空白のない文字列。キーは必須で、他の欄は欠落または null も可。作業名が重複する資料で別の仕事を区別する場合は、固有の作業番号をキーに選ぶ。
2. **照合**　同じキーの同じ項目にある null 以外の値を集める。異なる値が1個ならその値。0個なら不足、2個以上なら矛盾。必須欄が決まらなければ停止。末尾に `?` がある欄は null と理由を残して確認待ちにする。任意欄でも推測は許さない。
3. **合成**　確かめた項目の集合を状態とする。初期状態は空。前提を全て満たし、新しい項目を1個以上追加する担当を辺とする。確認待ちと確定した null も前提に渡せる。最小の費用、次に最少の工程数、最後に宣言順の辞書式で経路を選ぶ。状態は最大1024通り。
4. **権限と費用**　`budget` と `cost` は整数の試行枠。実際の請求や予算予約は発生しない。各担当にはキーと自分が返す欄の元資料、キーと前提の確認済みの値を渡す。任意コード、URL、ファイル操作、外部ツールを言語から指定できない。
5. **担当**　`resolve` は資料の値を規則通りにまとめる組込み処理。`agent` はホスト側が与える候補生成処理。回答にはキーごとに1行、キーと `gives` の全項目だけを要求する。余分な作業・重複・欠落・値の置換を拒否する。担当が返す行の順序は問わない。
6. **やり直し**　呼出し時に費用を消費し、同じ担当は二度呼ばない。失敗した工程の回答は捨て、確かめた項目を保持して残りの経路を再計算する。経路なしなら `no_path`、残りの上限を超えれば `budget` で停止。成功時は資料のキーの初出順で返す。

## 使える範囲と検証

[コンパイラ](../../lib/eve-language.ts)・[実行と照合](../../lib/eve-language-run.ts)・[CLI](../../scripts/eve-language.mjs)・[試験](../../tests/eve-language.test.mjs)。JavaScriptからは `runEve(source, rows, propose)` に信頼できる非同期関数を渡す。外部の関数自体を隔離する機能はない。キャンセルと時間制限はホスト側が持つ。

初版で扱うのは構造化済みの資料から裏付けられる表。自由文の読み取りの正しさ、資料の真偽、創作の質は判定できない。明らかな集約は組込み処理だけで足りる。複数の候補を比較する場合に外部から担当を差し込める。既存の文章用 `eve-agent-rules/1`、業務用 `eve-combination/1`、変換用 `eve-glue/1` はそのまま保持する。実行結果から登録・公開・送信・課金には進まない。
