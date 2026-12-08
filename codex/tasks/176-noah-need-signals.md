# 176 — Noah が負を先に出す仕組みと、Eve の作る列（画面・保存・接続）

設計: [docs/services/noah-need-signals.md](../../docs/services/noah-need-signals.md)（最初に全部読む）。
決定: [07](../../docs/structure/07-decisions-from-minutes.md) の 2026-12-08 の行。

## 0. もうある物（Claude が作った。中を変えない）

| ファイル | 何をするか |
| --- | --- |
| `lib/noah-need-signals.ts` | 信号をそろえる（`noahNeedSignals`）。書き出した検索履歴を読む（`noahNeedSignalsFromHistoryExport`）。負を推定する（`noahNeedProfile`）。出す 3 つを選ぶ（`noahNeedFeed`）。合う物が無い負をまとめる（`noahNeedGaps`）。命に関わる言葉と慎重な言葉の判定（`noahNeedIsCrisis`・`noahNeedIsSensitive`） |
| `lib/eve-need-birth.ts` | 頼みの形の検査（`eveNeedRequest`）。作る順を決める（`eveNeedBuildPlan`）。差し出す 1 文（`eveNeedOffer`） |
| `tests/noah-need-signals.test.mjs`（12 本）・`tests/eve-need-birth.test.mjs`（9 本） | 上の 2 つの試験。消さない・変えない |

この 2 つのファイルは、通信・保存・時計を使わない。**この task でやるのは、画面・端末の保存・API・毎日の実行をつなぐ事だけ。** 式の数字（重み・半減期・3 人・20 個）を変えない。変えたい理由が出たら、PR 本文に書いて止める。

## 1. 端末の保存（新しいファイル `lib/noah-need-store.ts`）

1. 置き場は、このブラウザの `localStorage` の `noah-need-v1`。サーバーへは送らない。形は次の 1 つだけ。
   `{ schema: 'noah-need-store/1', consent: { 'pain-entrance': boolean, 'eve-talk': boolean, 'noah-search': boolean, 'history-import': boolean }, signals: { source, text, at }[], declined: { cardKey, at }[], hidden: string[], gapDeclined: { signature: string[], at }[] }`
2. 読み書きは必ず `try`/`catch` で包む。読めない・壊れている時は、空の形（許可は全部 `false`）を返す。例外を画面へ投げない。
3. 信号を足す関数 `noahNeedRemember(source, text, at)` を作る。中で次の順に確かめる。
   - その入口の許可が `false` なら、何もしない。
   - `noahNeedIsCrisis(text)` が真なら、何もしない（残さない）。
   - `noahNeedIsSensitive(text)` が真の文（慎重な言葉）は、残さない。
   - それ以外は足し、`NOAH_NEED_WINDOW_DAYS`（90 日）より古い物と、新しい順で 400 件を超える物を消してから保存する。
4. 許可を `false` にした入口の信号は、その時に全部消す。「全部消す」の押す所で、`signals`・`declined`・`gapDeclined` を全部消す（`hidden` は残す。棚の「非表示」と同じ考え。`docs/noah/spec-110-shelf.md` の 6 章）。

## 2. 信号を足す所（4 つ。どれも、本人が自分で出した時だけ）

| 入口 | 足す所 | 足す時 |
| --- | --- | --- |
| `pain-entrance` | `components/noah-pain-entrance.tsx` の `submit()` | 本人が送った文。声で入れた時は、端末の中で文字になった後の文 |
| `eve-talk` | `components/noah-engineering-eve.tsx` の `send()` | 本人が送った文（声は、本人がボタンか呼びかけで始めた時だけ） |
| `noah-search` | `components/noah-shell.tsx` の検索を送る所 | 本人が検索を送った言葉 |
| `history-import` | 推薦の設定の画面（`components/noah-recommendations.tsx`）に「検索履歴を読み込む」を足す | 本人がファイルを選んだ時。ファイルは `FileReader` で端末の中で読み、`noahNeedSignalsFromHistoryExport` に渡す。ファイルそのもの・URL・題名は保存しない。読めない形なら「読めない形でした。何も残していません。」とだけ出す |

**やってはいけない事**: 呼びかけていない時のマイク・裏の録音・他のアプリの画面や通知・クリップボードを読む事。`NOAH_NEED_REFUSED` の入口の名前で信号を作る事（式が止める）。

## 3. 許可の画面（`components/noah-recommendations.tsx`）

1. 今の「興味と利用履歴でおすすめを調整する」の下に、「先に出す（端末の中だけで計算します）」の欄を足す。入口ごとに 4 つのスイッチ。初めは全部オフ。
2. 各スイッチの下に 1 行の説明を付ける（設計書 2 章の「何か」の列の文）。一番上に「呼びかけていない時のマイクは、使いません。」を 1 行出す。
3. 「全部消す」の押す所（1 の 4）。
4. 文言は 5 つの言語の表に足す（今の `t()` の仕組み）。

## 4. 出す所（ホーム）

1. Noah のホーム（`components/noah-pin-home.tsx` のタイムラインの並びの先頭。今の「困りごとから選ぶ」の入口の隣）に「今きいていそうな物」の枠を足す。
2. 開いた時に、端末の保存を読み、`noahNeedSignals` → `noahNeedProfile` → `noahNeedFeed` の順に呼ぶ。部品のカードは `data/noah-part-cards.json`（今の `/noah/pain` と同じ読み方）。`proof` は `GET /api/noah/pain-ledger` の行から作る（読めなければ渡さない）。計算は 1 回だけ。入力が変わらない限り、`useMemo` で使い回す。
3. 出す物が 0 なら、枠ごと出さない（空の枠を見せない）。
4. 各カードに、名前・理由の 1 文（`reason`）・「試す」（今の部品のカードの詳細へ）・「これじゃない」（`declined` に足す）・「この相手を出さない」（`hidden` に足す）を置く。押す所は 44 px 以上。
5. `sensitive` が真の物は、通知・ロック画面・共有の画面・OG 画像に出さない。ホームでは、カードの名前の上に「あなたにだけ見えています」を小さく出す。

## 5. 合う物が無い負（Eve に頼む）

1. 同じ計算の `noahNeedGaps` の 1 番目だけを、ホームの枠の下に 1 行で出す: 「『{example}』に合う物は、まだありません。Eve に作ってもらう？」。`gapDeclined` に入っている物は出さない（式が除く）。
2. 押すと、1 文を直せる欄を開く（初めの値は `example`）。本人が「送る」を押した時だけ、`POST /api/eve/need-requests` に `{ signature, brief, sensitive }` の 3 つだけを送る。
3. 「いらない」は `gapDeclined` に足す。
4. 願いの入口の「作ってほしい物」（`lib/noah-wish-store.ts`）から Eve へ渡す時も、同じ API を使う（`signature` は `evePainTerms(text)` を並べた物の先頭 8 つ、`sensitive` は `noahNeedIsSensitive(text)`）。

## 6. API（新しい `app/api/eve/need-requests/route.ts` と `lib/eve-need-requests.ts`）

1. 保存先は R2 の 1 つの物 `eve/need-requests/v1.json`。**D1 の表は足さない**（本番 D1 への migration を要らなくするため。`lib/noah-pain-ledger.ts` と同じ作り）。書き方も同じ: 読んだ時の etag と同じ時だけ書き、違えば 1 回だけやり直す。
2. `POST`: サインインした本人だけ。同じ origin、`application/json`、本文 2 KB まで、`OWNER_SCOPE_HEADER` の一致（`noah-pain-ledger.ts` の `createNoahPainLedgerApi` と同じ確かめ方を、そのまま写す）。本文は `eveNeedRequest` で検査する。人の印は `noahPainPerson(owner)` と同じ形の hash（前置きは `eve-need-requests/1:`）。30 日より古い物と、新しい順で 5,000 件を超える物を消して保存する。
3. `GET`: 本人の頼みだけを返す（`brief` と時刻と、作った物の状態）。他の人の頼み・人数以外の人の情報は返さない。
4. 応答に、本人の id・人の印を 1 つも出さない（試験で確かめる）。

## 7. 毎日 1 回の作る順（`scripts/eve-need-build.mjs`）

1. R2 の頼みと、負の台帳の行を読み、`eveNeedBuildPlan({ requests, ledger, now })` を呼ぶ。`leftovers` は、残った手間の記録の置き場がまだ無いので、今は渡さない（PR 本文に「まだ」と書く）。
2. `today` の `build-shared` は、Eve のビルド（`lib/eve-personal-build.ts` と、端末に合う LLM を選ぶ仕組み）に、**`signature` だけ**を材料として渡す。本人の 1 文は渡さない。
3. `today` の `trial-personal` は、その本人の分だけを、その本人の 1 文を材料に作る。
4. どちらも試運転まで。外への送信・登録・課金はしない。合否は Jev。できた物は、頼んだ本人の画面に `eveNeedOffer` の 1 文で出す。使い始めるのは本人が「うん」と押した後だけ。
5. 実行の記録（いつ・何個作ったか・`later` の数）を、Git の外の dir に書く。人の印は書かない。
6. 毎日の起動は、今の定期実行の仕組み（Noah の予定実行）を使う。新しい常駐の仕組みを作らない。

## 8. 受け入れ条件（機械で判定できる形）

- 今ある 21 本と、新しく足した試験が全部通る（`npm test`）。`npm run typecheck` で、今回足したファイルの誤り 0。
- 許可を全部オフにした時、端末の保存の `signals` は 0 件で、ホームの枠は出ない（試験）。
- 命に関わる言葉・慎重な言葉の文は、端末の保存に 0 件（試験）。
- `POST /api/eve/need-requests` の本文に、`signature`・`brief`・`sensitive` 以外の項目があれば 400（試験）。応答に本人の id・人の印が 0（試験）。
- ホームの枠と設定の画面は、390 px と 1280 px で、はみ出し 0・44 px より小さい押す所 0（`npm run noah:prod:check` と同じ測り方）。
- 推定の計算中の通信は 0 回（ブラウザの通信の記録で、計算の前後を比べる）。

## 9. 守る事

- 推定した負を、実行・課金・送信・登録の承認にしない。
- 本番 D1 への migration をしない（この task では要らない）。
- `lib/noah-need-signals.ts`・`lib/eve-need-birth.ts` の式と数字を変えない。
- 記録: `CHANGELOG.md` の先頭、`docs/products/noah.md` の「新しい記録」、この task の `00-index.md` の行。
