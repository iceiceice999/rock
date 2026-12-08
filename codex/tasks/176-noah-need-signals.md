# 176 — Noah が負を細かく読んで道を出し、無ければ Eve が作る（画面・端末の保存・モデルの配り方・API・毎日の作る順）

設計: [docs/noah/spec-176-need-resolution.md](../../docs/noah/spec-176-need-resolution.md)（最初に全部読む）と [docs/services/noah-need-signals.md](../../docs/services/noah-need-signals.md)。
決定: [07](../../docs/structure/07-decisions-from-minutes.md) の 2026-12-08 と 2026-12-09 の行。

## 0. もうある物（Claude が作った。式と数字を変えない）

| ファイル | 何をするか |
| --- | --- |
| `lib/noah-need-concepts.ts` | 辞書。文から種類・段階・分野・繰り返し・期日・強さ・慎重・命に関わる言葉・地域を読む。カードの役割を読む |
| `lib/noah-need-sources.ts` | 15 の入口の情報（`NOAH_NEED_SOURCE_INFO`）、読まない入口、出来事のそろえ方（`noahNeedEvents`）、書き出しの読み取り（`noahNeedFrom*` の 9 つ） |
| `lib/noah-need-embed.ts` | 埋め込みの形、本番のモデルの情報と指紋（`NOAH_RURI_MODEL`）、transformers.js をつなぐ関数（`noahRuriEmbedder`）、代わりの埋め込み（試験用）、数のファイルの形 |
| `lib/noah-need-frame.ts` | 出来事を流れにまとめ、10 の欄で読む（`noahNeedFrames`）。出してよいか（`noahNeedFrameEligible`） |
| `lib/noah-need-route.ts` | カードの情報（`noahCardProfiles`）、合い方（`noahEmbeddingFits`・`noahLexicalFits`）、道（`noahNeedRoute`）、ホームの 3 つ、Eve に頼む候補 |
| `lib/noah-need-engine.ts` | 1 回の計算（`noahNeedRun`）。画面はこれだけを呼ぶ |
| `lib/eve-need-spec.ts` | Eve の設計図（`eveNeedSpec`）と、外へ出る粗い欄（`eveNeedCoarse`・`eveNeedCoarseFrom`） |
| `lib/eve-need-birth.ts` | 頼みの検査（`eveNeedRequest`。`frame` も受け取る）、作る順（`eveNeedBuildPlan`）、設計図を付ける（`eveNeedPlanSpecs`）、差し出す 1 文（`eveNeedOffer`） |
| `lib/noah-need-signals.ts` | 前の版の計算（試験のために残す。画面からは使わない） |
| `data/noah-part-card-vectors.json` | カード 140 枚の数（本番のモデルで作った物） |
| `scripts/noah-need-card-vectors.mjs`・`scripts/noah-need-eval.mjs` | カードの数を作り直す・選び方を測る |
| 試験 47 本（`tests/noah-need-*.test.mjs`・`tests/eve-need-birth.test.mjs`） | 消さない・変えない |

**この task でやるのは、画面・端末の保存・モデルの配り方・API・毎日の作る順をつなぐ事だけ。** 重み・半減期・線（0.83・0.875・0.845）・3 人・1 日 20 個などの数字は変えない。変えたい理由が出たら、PR 本文に書いて止める。

## 1. モデルを配る（新しい `lib/noah-need-model.ts` と、Web Worker の `public/noah-need/worker.mjs`）

1. 依存に `@huggingface/transformers` の `3.8.1` を足す（`package.json` の dependencies、版は `3.8.1` に固定）。
2. モデルのファイルを、自社の置き場（R2 の公開の場所。`avoado.si/models/ruri-v3-30m-int8/` で配る）に置く。元は Hugging Face の `Xinexin/nearword-ruri-v3-30m-onnx`（main）の `onnx/model_quantized.onnx`・`tokenizer.json`・`tokenizer_config.json`・`config.json`。置く前に、`onnx/model_quantized.onnx` と `tokenizer.json` の sha256 が `NOAH_RURI_MODEL.model.sha256`・`NOAH_RURI_MODEL.tokenizer.sha256` と同じかを確かめ、違えば置かずに止める。元のモデル（cl-nagoya/ruri-v3-30m、Apache-2.0）の LICENSE の文を、同じ場所に `LICENSE.txt` として置く。
3. Worker の中で transformers.js を読み、`env.allowRemoteModels = true`・`env.remoteHost = 'https://avoado.si/models/'`・`env.remotePathTemplate = '{model}/'` にし、`pipeline('feature-extraction', 'ruri-v3-30m-int8', { dtype: 'q8' })` で読む。Hugging Face へは取りに行かない。
4. 取りに行くのは、本人が「先に出す」の入口を 1 つ以上オンにした後で、かつ通信が Wi-Fi の時（`navigator.connection?.type` が `'cellular'` でなく、`saveData` が真でない時）だけ。取れるまでは、`noahNeedRun` に `cardVectors: null` を渡す（言葉の重なりの照合で「確か」の物だけが出る）。
5. 文を数にした結果は、IndexedDB の `noah-need-vectors` に、鍵 `${kind}:${noahTextHash(text)}` で残し、同じ文を 2 回数にしない。数そのものは端末の外へ出さない。
6. 画面は Worker に `{ texts, kind }` を送り、`Float32Array[]` を受け取る。この形を `NoahNeedEmbedder` にして `noahNeedRun` に渡す（`id: NOAH_RURI_MODEL.id`・`dims: 256`・`sameThreshold: NOAH_RURI_MODEL.sameThreshold`）。画面の主の処理でモデルを動かさない（固まるため）。

## 2. 端末の保存（新しい `lib/noah-need-store.ts`）

1. 置き場は IndexedDB の `noah-need`（出来事が 2,000 件まで増えるため。`localStorage` は使わない）。サーバーへは送らない。形は次の 1 つだけ。
   `{ schema: 'noah-need-store/2', consent: Record<NoahNeedEventSource, boolean>, keepSensitive: boolean, homeRegions: string[], events: NoahNeedEvent[], declined: { key: string, at: number }[], hidden: string[], gapDeclined: { signature: string[], at: number }[] }`
   初めの値: `consent` は 15 個とも `false`、`keepSensitive` は `false`、`homeRegions` は `['jp']`。
2. 読み書きは必ず `try`/`catch` で包む。読めない・壊れている時は初めの値を返す。例外を画面へ投げない。
3. 足す関数 `noahNeedRemember(raw: Omit<NoahNeedEvent, 'source'> & { source: string })` は、`noahNeedEvents([raw], consent, now)` を通った物だけを足す（許可・読まない入口・命に関わる言葉・窓は、この関数が確かめる）。さらに、`noahNeedEventSensitive(event)` が真で `keepSensitive` が `false` なら、保存せず、その画面の間だけ持つ（願いの入口が慎重な言葉を残さない決まりと同じ）。足した後、`noahNeedEvents(全部, consent, now)` を通して古い物と 2,000 件を超える物を消してから保存する。
4. 入口の許可を `false` にした時は、その入口の出来事を全部消す。「全部消す」で `events`・`declined`・`gapDeclined` を消す（`hidden` は残す。棚の「非表示」と同じ考え）。`keepSensitive` を `false` にした時は、慎重な出来事を全部消す。

## 3. 出来事を足す所（本人が自分で出した時だけ）

| 入口 | 足す所 | 足す物 |
| --- | --- | --- |
| `pain-entrance` | `components/noah-pain-entrance.tsx` の送る所 | 本人が送った文（声は、端末の中で文字になった後の文） |
| `eve-talk` | `components/noah-engineering-eve.tsx` の `send()` | 本人が送った文（声は、本人がボタンか呼びかけで始めた時だけ） |
| `wish` | `lib/noah-wish-store.ts` の `noahWishKeep` を呼ぶ所 | 残した願いの文（願いの入口が残さない文は足さない） |
| `noah-search` | `components/noah-shell.tsx` の検索を送る所 | 本人が検索を送った言葉 |
| `noah-outcome` | `components/noah-pain-entrance.tsx` で負の台帳へ送る所と、ホームの「これじゃない」「消えた」 | `{ text: 本人の困りごとの文, outcome: { cardKey, result } }`。result は消えた＝`solved`、消えなかった＝`not-solved`、これじゃない＝`declined`、途中でやめた＝`abandoned` |
| 書き出しの 9 つ | 推薦の設定の画面の「読み込む」（4 章） | 下の表の関数の結果 |

| 書き出し | 関数 | 受け付けるファイル |
| --- | --- | --- |
| 検索履歴・閲覧した頁の題名 | `noahNeedFromBrowserHistory` | Google Takeout の `マイアクティビティ.json`（検索）と `BrowserHistory.json` |
| 予定 | `noahNeedFromCalendar` | `.ics` と、Google カレンダーの JSON |
| 買った記録 | `noahNeedFromPurchases` | Amazon の注文履歴の CSV と JSON |
| リマインダー | `noahNeedFromReminders` | JSON（`title`・`due`・`done`） |
| 自分の投稿 | `noahNeedFromOwnPosts` | X の書き出しの `tweets.js` |
| 画面の時間 | `noahNeedFromScreenTime` | JSON（`category`・`minutesPerWeek`・`weekStart`） |
| 健康の様子 | `noahNeedFromHealth` | JSON（`date`・`sleepMinutes`・`steps`）。Apple ヘルスケアの書き出し（XML）は、今は読まない |
| 家計の様子 | `noahNeedFromMoney` | 明細の CSV（`date`・`description`・`amount`、または 日付・摘要・金額） |
| メールの件名 | `noahNeedFromMail` | Noah にメールのつなぎ先が無いので、今は画面に出さない。PR 本文に「まだ」と書く |

ファイルは `FileReader` で端末の中で読み、関数の結果だけを `noahNeedRemember` に渡す。ファイルそのもの・URL・読まなかった列は保存しない。読めない形なら「読めない形でした。何も残していません。」とだけ出す。

**やってはいけない事**: 呼びかけていない時のマイク・裏の録音・他のアプリの画面や通知・クリップボード・連絡先・細かい位置を読む事。`NOAH_NEED_REFUSED_SOURCES` の名前で出来事を作る事（関数が止める）。

## 4. 設定の画面（`components/noah-recommendations.tsx`）

1. 今の「興味と利用履歴でおすすめを調整する」の下に、「先に出す（端末の中だけで計算します）」の欄を足す。一番上に 1 行「呼びかけていない時のマイクは、使いません。」。
2. 15 のスイッチを、声の種類ごとに 5 つの見出しで並べる（言った・調べた・した・届いた・測った）。各スイッチの名前は `NOAH_NEED_SOURCE_INFO[source].label`、下の 1 行は `.what`。初めは全部オフ。メールの件名は今は出さない（3 章）。
3. 書き出しを読む入口には、スイッチの横に「読み込む」を置く（ファイルを選ぶ）。オンにしていない入口の「読み込む」は押せない。
4. 「健康と家計など、慎重な物も端末に残す」のスイッチ（`keepSensitive`、初めはオフ）。オフの時は「慎重な物は、開いている間だけ使い、閉じたら消えます。」と出す。
5. 「住んでいる地域」（初めは日本。`NOAH_REGION_LABEL` の中から複数選べる）。
6. 「全部消す」。
7. 文言は 5 つの言語の表に足す（今の `t()` の仕組み）。

## 5. ホーム（`components/noah-pin-home.tsx`）

1. タイムラインの並びの先頭（今の「困りごとから選ぶ」の入口の隣）に「今きいていそうな物」の枠を足す。
2. 開いた時に、端末の保存を読み、`noahNeedRun({ events, embedder, profiles: noahCardProfiles(cards), cardVectors, now: Date.now(), tzOffsetMinutes: -new Date().getTimezoneOffset(), options: { homeRegions, declined: new Set(declined の key), hidden: new Set(hidden), proof }, gapDeclined })` を 1 回呼ぶ。`cardVectors` は `noahUnpackVectors(data/noah-part-card-vectors.json, embedder)`（モデルがまだ無ければ `null`）。`proof` は `GET /api/noah/pain-ledger` の行から作る（読めなければ渡さない）。入力が変わらない限り使い回す。
3. `feed` が 0 なら、枠ごと出さない。
4. 道 1 つを 1 枚のカードにする。中身: 理由（`route.reason`）、道の段を左から並べた小さな札（道具は `NOAH_CARD_ROLE_LABEL[step.role]` と道具の名前、本人がやる段は「あなたが押す」、Eve が作る段は「Eve が作れる」）、「試す」（1 段目の道具の詳細へ）、「これじゃない」（`declined` に足し、`noah-outcome` の `declined` も足す）、「この相手を出さない」（`hidden` に足す）。`tier` が `maybe` の時は「合ってる？」に「はい」「これじゃない」を出す。押す所は 44 px 以上。
5. `route.sensitive` が真の物は、通知・ロック画面・共有の画面・OG 画像に出さない。ホームでは、カードの上に「あなたにだけ見えています」を小さく出す。

## 6. Eve に頼む（ホームの枠の下）

1. `gaps` の 1 番目だけを出す: 「『{example}』に合う道は、まだありません。Eve に作ってもらう？」（慎重な物は「最近の様子に合う道は、まだありません。」）。
2. 押すと、設計図の下書き（`gap.spec` の title・trigger.label・proof.check・parts）と、1 文を直せる欄（初めの値は `example`）を出す。
3. 本人が「送る」を押した時だけ、`POST /api/eve/need-requests` に `{ signature, brief, sensitive, frame: coarse }` の 4 つだけを送る。
4. 「いらない」は `gapDeclined` に足す。
5. 願いの入口の「作ってほしい物」から Eve へ渡す時も同じ API を使う（`signature` は `evePainTerms(text)` を長い順に並べて他の語の一部を外した先頭 8 つを並べ直した物、`sensitive` は `noahNeedIsSensitive(text)`、`frame` は送らない）。

## 7. API（新しい `app/api/eve/need-requests/route.ts` と `lib/eve-need-requests.ts`）

1. 保存先は R2 の 1 つの物 `eve/need-requests/v1.json`。**D1 の表は足さない**（本番 D1 への migration を要らなくするため。`lib/noah-pain-ledger.ts` と同じ作り）。書き方も同じ: 読んだ時の etag と同じ時だけ書き、違えば 1 回だけやり直す。
2. `POST`: サインインした本人だけ。同じ origin、`application/json`、本文 2 KB まで、`OWNER_SCOPE_HEADER` の一致（`createNoahPainLedgerApi` と同じ確かめ方を写す）。本文は `eveNeedRequest` で検査する。人の印は `noahPainPerson(owner)` と同じ形の hash（前置きは `eve-need-requests/1:`）。30 日より古い物と、新しい順で 5,000 件を超える物を消して保存する。
3. `GET`: 本人の頼みだけを返す（`brief`・時刻・作った物の状態）。他の人の頼み・人の情報は返さない。
4. 応答に、本人の id・人の印を 1 つも出さない（試験で確かめる）。

## 8. 毎日 1 回の作る順（`scripts/eve-need-build.mjs`）

1. R2 の頼みと、負の台帳の行を読み、`eveNeedBuildPlan({ requests, ledger, now })` を呼び、`eveNeedPlanSpecs(plan)` で設計図を付ける。`leftovers` は、残った手間の記録の置き場がまだ無いので、今は渡さない（PR 本文に「まだ」と書く）。
2. 設計図（`spec`）を Eve のビルド（`lib/eve-personal-build.ts` と、端末に合う LLM を選ぶ仕組み）への入力にする。`spec.examples` を試運転の例、`spec.acceptance` を Jev の合格条件として渡す。みんなの分（`mode: 'shared'`）の設計図には本人の言葉が入っていない。そこへ本人の 1 文を足さない。
3. どちらも試運転まで。外への送信・登録・課金はしない。合否は Jev。できた物は、頼んだ本人の画面に `eveNeedOffer` の 1 文で出す。使い始めるのは本人が「うん」と押した後だけ。
4. 実行の記録（いつ・何個作ったか・`later` の数）を、Git の外の dir に書く。人の印は書かない。
5. 毎日の起動は、今の定期実行の仕組み（Noah の予定実行）を使う。新しい常駐の仕組みを作らない。

## 9. 受け入れ条件（機械で判定できる形）

- 今ある 47 本と、新しく足した試験が全部通る（`npm test`）。`npm run typecheck` で、今回足したファイルの誤り 0。`npm run lint:product` の誤り 0。
- 許可を全部オフにした時、端末の保存の `events` は 0 件で、ホームの枠は出ず、モデルを取りに行く通信は 0 回（試験と、ブラウザの通信の記録）。
- 命に関わる言葉の文は、端末の保存に 0 件。`keepSensitive` がオフの時、慎重な出来事は端末の保存に 0 件（試験）。
- `noahNeedRun` の計算の間の、外への通信は 0 回（モデルのファイルの読み込みを除く。ブラウザの通信の記録で、計算の前後を比べる）。
- モデルのファイルの sha256 が `NOAH_RURI_MODEL` と一致しない時、そのファイルを使わない（試験）。
- `POST /api/eve/need-requests` の本文に `signature`・`brief`・`sensitive`・`frame` 以外の項目があれば 400（試験）。応答に本人の id・人の印が 0（試験）。
- ホームの枠と設定の画面は、390 px と 1280 px で、はみ出し 0・44 px より小さい押す所 0（`npm run noah:prod:check` と同じ測り方）。
- 手元の Chrome で、スマホの幅で、Worker でモデルを読み、設計書 7 章の 3 人と同じ出来事で、同じ流れと道が出る（PR 本文に画面の写真）。

## 10. 守る事

- 推定した負を、実行・課金・送信・登録の承認にしない。
- 本番 D1 への migration をしない（この task では要らない）。
- 0 章のファイルの式と数字を変えない。
- 記録: `CHANGELOG.md` の先頭、`docs/products/noah.md` の「新しい記録」、この task の `00-index.md` の行。
