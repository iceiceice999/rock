# 482 — ゲーム制作（その人らしさから作り、心が動いたかを確かめる）

今ある「ゲームを作る」の画面で、その人の素材からゲームを作り、「動く」と「もう一度遊びたくなる」を別々に確かめる。

作成: 2027-01-01（Claude）。2027-01-02 仕上げ。実装する人: Codex。設計の正本: [ゲーム制作](../../docs/services/eve-game-heart-20270101.md)（長い設計書。この票と食い違う時は、設計書が正しい）。1 枚: [eve-game-heart.md](../../docs/services/eve-game-heart.md)。入口: [穴の地図](../../docs/services/eve-design-gaps-20270101.md)の 12 番。

状態: **未着手。この設計で足す物は、まだコードに無い。** 設定は閉じたまま作る。開けるのは本人。数字は全部「候補」で、変えるのは本人。下の「○ 章」と「15.1」のような番号は、設計書の章と節の番号である。

## 何を作るか

**何を作るか（3 文）。** 今ある「ゲームを作る」の画面に、その人の絵・言葉・音・色を入れる所を足す。作ったゲームが「動く」事と、「もう一度遊びたくなる」事を、別々に確かめて、両方そろった時だけ「出してよい」と言う。無料の枠で今日あと何本作れるかを始める前に言い、途中で足りなくなっても、端末の中で最後まで仕上げる。

- **減らす手間**: [6 種](../../docs/services/eve-effort-ledger-20270101.md)のうち「待つ」（途中で止まって枠が戻るのを待つ）、「直す」（同じような物しか出ないので作り直す）、「確かめる」（人に見せてよいかを、自分で判断し続ける）。測る物は、始めた後に止まった制作の数（線: 0）、1 本を作るのに押した回数（線: 今と同じ 1 回）、作り直しの回数。素材を選ぶ時間は「自分でやりたい分」に数え、手間に入れない（2.2）。

## 先に読む物（この順）

設計書は長いので、順ごとに、要る章だけを読む。

1. 冒頭の 10 項目、0 章（今の状態）、1 章（考え方）。
2. 13 章（作る順・戻し方・やらない事）、10 章（決めた事）、14 章（夜に main に入った物）。
3. 順 1 の前に 5 章と 15.4。順 2 の前に 7.1。順 3 の前に 7.2・15.1・15.6・15.7・15.8。順 4 の前に 4 章・15.3・15.4。順 5 の前に 2 章・15.2・15.3。順 6 の前に 6 章・15.5。順 7 の前に 3 章・15.4・9 章。順 8 の前に 16 章。順 9 の前に 9 章と 7.1。
4. 試験は 12 章（見本の仕様と、番号ごとの場面と、期待する結果）。

## 先に要る物

- 無い。ほかの設計書と並行でよい。[手間の通帳](../../docs/services/eve-effort-ledger-20270101.md)の `lib/eve-effort.ts` が main に入っていれば、順 5 と順 6 で使う。無ければ、その記録だけを省く。
- 順 2 と順 3 は、中継（`services/noah-cloud-agents/`）の配り直しが要る。Web より先に配っても、後に配っても動く形にする（古い側は、足りない欄を `null` とみなす）。
- 順 9 は、順 2 が本番に出た後なら、いつ行ってもよい。ほかの順を止めない。Mac（iOS のシミュレーター）は、今ある PC の橋が動く機械を使う。本人の操作は要らない。
- 順 1 から順に進める。[手間の通帳](../../docs/services/eve-effort-ledger-20270101.md)と[10 番](../../docs/services/eve-first-morning-20270101.md)の部品は、main に入っていれば使う。無くても進める。

## やる事（順 1〜順 9。1 つの順が 1 つの PR）

どの PR も、`npm run typecheck`・`npm run lint:product`・その順の試験・今ある `tests/eve-game*.test.mjs`・`npm run verify` を通す。画面を変える順は `npm run noah:design:check` も。今ある試験（`tests/eve-game*.test.mjs`・`tests/eve-chat.test.mjs`・`tests/noah-neuron-runtime.test.mjs`・`tests/noah-free-cloud-neurons.test.mjs`）は、**書き換えずに全部通す。**

試験で使う見本の仕様（12 章。架空）: 題 `風の谷道`、主人公 `ミナ`、集める物 `木の実`、色 3、目標 5、速さ 1700、種 953、選択肢 `森に入る・川を渡る・風に乗る・道を歩く・星を拾う・塔に登る`、試験 `boundary`。

### 順 1. 「選ぶと、結果が変わる」の試験（5 章の 1）と、進み具合の番号の直し

- **変えるファイル**: 新: `lib/eve-game-heart.ts`（`choiceResults`・`choiceOk`・`worldResults`・`pathResults`・`EVE_GAME_TEXT`。文は、使う順の PR で足す）・04 の書式の 1 枚（もうある。実装に合わせて直す）。変: `lib/eve-game-trials.ts`（合格の前に `choiceOk` を見る）・`components/eve-game.tsx`（H24 と、`choice_same` の文）
- **通す試験**: H4・H14・H24
- **終わりの条件**: 今ある 7 つの型が、全部そのまま通る

**確かめの命令**: `npm run typecheck`・`npm run lint:product`・`node --experimental-strip-types --test tests/eve-game-heart.test.mjs tests/eve-game-evidence.test.mjs`・今ある `tests/eve-game*.test.mjs`・`npm run verify`・`npm run noah:design:check`

試験のファイル: `tests/eve-game-heart.test.mjs`（新）に H4・H14。`tests/eve-game-evidence.test.mjs`（新）に H24。

**足す名前**: `lib/eve-game-heart.ts` に、型 `ChoiceResult`、関数 `choiceResults`・`choiceOk`・`worldResults`・`pathResults`（形は下の「型と関数」の 15.4）と、`EVE_GAME_TEXT`（画面の文の置き場所。15.8。文は、使う順の PR で足す）。

**手順**

1. 「選ぶと、結果が変わる」（5 章の 1）: 選ぶ所が 1 つでもある作品は、選び方を全部流して、結末・得点・残る物のどれかが 2 種類以上になる事を確かめる。全部が同じなら不合格（`choice_same`）。動く所は `playTrials` の中で、ブラウザの自動の遊びの前。
2. 型ごとの流し方と `key` の作り方は、下の「型と関数」の 15.4 の表と文のとおり。**探索の型は、残る物（船で渡ったか、橋で渡ったか）まで比べる。**
3. 進み具合の表示（`components/eve-game.tsx` の `build`）を、「1 / 3」「2 / 3」「3 / 3」にする。検査の間は、番号を出さずに「操作とクリアを確認中」（H24）。
4. `choice_same` の文を足し、`components/eve-game.tsx` で出す（文は、下の「理由の符号と、本人に見せる文」の表）。
5. この順の直し（進み具合の番号と、`choice_same`）は、設定の外にある。設定を閉じても、元に戻らない（下の「戻し方」の表）。
6. 04 の書式の 1 枚は、[eve-game-heart.md](../../docs/services/eve-game-heart.md) にもうある。実装で中身が変わった所を直す。

2 つめの試験「素材を変えると、作品が変わる」（`materialChanged`）は、順 5 で作る（5 章の 2）。

### 順 2. モデルの証拠と、使った量（7.1）

- **変えるファイル**: 変: `services/noah-cloud-agents/eve-chat.mjs`・`lib/eve-chat-api.ts`・`lib/eve-game-engine.ts`・`lib/eve-game-heart.ts`（`model.` の文）・`components/eve-game.tsx`
- **通す試験**: H7・H11
- **終わりの条件**: 古い中継でも、今のとおり動く

**確かめの命令**: `npm run typecheck`・`npm run lint:product`・`node --experimental-strip-types --test tests/eve-game-evidence.test.mjs`・今ある `tests/eve-game*.test.mjs`・`node --experimental-strip-types --test tests/eve-chat.test.mjs tests/noah-neuron-runtime.test.mjs tests/noah-free-cloud-neurons.test.mjs`（書き換えずに通す）・`npm run verify`・`npm run noah:design:check`

試験のファイル: `tests/eve-game-evidence.test.mjs` に H7・H11。

**足す名前**: `lib/eve-game-heart.ts` の `EVE_GAME_TEXT` に、`model.` の文（`model.chosen`・`model.sent`・`model.named`・`model.unnamed`。下の「画面の文」の表）。

**ZIP の `inference.json`** は、形の名前を `eve-game-inference/1` から `eve-game-inference/2` に上げる。工程ごとの記録に、次を分けて書く（7.1 の表を、そのまま写す）。

| 欄 | 意味 | 今（main `fa2cf9b63`） |
| --- | --- | --- |
| `chosen` | Eve が選んだ名前 | 今の `model`。`model` も残し、同じ値を `chosen` にも書く |
| `dispatchedModel` | その名前で送り、使える返事が来た | ある（PR #621） |
| `workerModel` | 中継が、その名前を指定して呼んだ | コードはある。本番の中継からは、まだ届いていない（PR #624 の記録）。無い時は欄を書かない（今のまま） |
| `providerModel` | 提供者の返事に書いてあるモデルの名前（`model` の欄。200 字まで） | **無い。足す。** 提供者が名前を返さない時は `null` と書き、「提供者は名乗らない」と記録する |
| `usage` | その工程で使った量（提供者の返事にある、入れた字と出した字の数。`{ inputTokens, outputTokens, neurons }`） | **無い。足す。** どちらかの数が無い時は `null`。上限で埋めない |
| `charged` | 枠から引いた量。今は、呼ぶ前の上限ぶん | **無い。足す。** 「あと何本」は、この数で数える |

**作り方（順に）**

1. `services/noah-cloud-agents/eve-chat.mjs` の `runInference` に、最後の引数 `seen?: (meter) => void` を足す。`env.AI.run` の返事から、`providerModel`（`reply.model` が文字の時）と、`usage`（2 つの数が両方ある時だけ、今ある `noahCloudReplyUsage` で出す）と、`charged`（引数の `cap`）を渡す。
2. `inferEve` は、モデルを指定した `chat` の返事に、`inference` の**隣に** `meter: { providerModel, usage, charged }` を足す。`inference` の中には足さない。今ある試験（`tests/eve-chat.test.mjs`）が、`inference` の形を 1 字も違わない事で見ているからである。
3. `lib/eve-chat-api.ts` は、`game: true` の時だけ、`meter` の形を確かめて、そのまま返す。形が違えば `meter` を `null` にする。返事そのものは止めない（モデルの照合の失敗とは違う）。
4. `lib/eve-game-engine.ts` の `GameResponse` に `providerModel?: string | null`・`usage?: …| null`・`charged?: number | null` を足し、`runGame` が、受け取った `meter` を入れる。古い中継の時は、3 つとも `null`。
5. 形式が合わずに中継が 502 を返した時は、使った量が分からない。`usage` と `charged` は `null` と書く。

画面（今ある「開発手順とモデルの自動選択」の折りたたみ）の言い方も分ける:「選んだ」「送った」「相手が名乗った」。`providerModel` が `null` の時は、「動いたモデル」と書かず、「相手は名乗らない」と書く。

- この順は、中継（`services/noah-cloud-agents/`）の配り直しが要る。Web より先に配っても、後に配っても動く形にする（古い側は、足りない欄を `null` とみなす）。
- 配り直した後に、本番で 1 本作り、`inference.json` を見る（9 章の 3。中継の `workerModel` は、本番にまだ届いていない）。

### 順 3. 設定の入口と、あと何本（7.2）、途中で足りない時の仕上げ

- **変えるファイル**: 新: `lib/eve-game-left.ts`。変: `lib/eve-game-heart.ts`（`GAME_HEART_LIMITS`）・`services/noah-cloud-agents/worker.mjs`・`lib/eve-chat-api.ts`・`app/api/noah/eve-chat/route.ts`・`components/noah-engineering-eve.tsx`・`components/eve-game.tsx`・`components/eve-game-builder.tsx`（H25 の 1 行）・`lib/eve-game-engine.ts`
- **通す試験**: H8・H12・H13・H18 の「あと何本」・H23・H25・H28・H33
- **終わりの条件**: 設定が閉のまま main にある

**確かめの命令**: `npm run typecheck`・`npm run lint:product`・`node --experimental-strip-types --test tests/eve-game-heart.test.mjs tests/eve-game-evidence.test.mjs tests/eve-game-own.test.mjs tests/eve-game-heart-ui.test.mjs`・今ある `tests/eve-game*.test.mjs`・`node --experimental-strip-types --test tests/eve-chat.test.mjs tests/noah-neuron-runtime.test.mjs tests/noah-free-cloud-neurons.test.mjs`（書き換えずに通す）・`npm run verify`・`npm run noah:design:check`

試験のファイル: H12 は `tests/eve-game-heart.test.mjs`。H8・H13・H28・H33 は `tests/eve-game-evidence.test.mjs`。H18（この順では「あと何本」の分）は `tests/eve-game-own.test.mjs`（新）。H23・H25 は `tests/eve-game-heart-ui.test.mjs`（新。画面の試験台 `tests/fixtures/noah/screen.mjs` の一覧に、新しい部品が読むファイルを足す）。

**足す名前**

- `lib/eve-game-heart.ts`: `GAME_HEART_LIMITS`（15.1）。`EVE_GAME_TEXT` に、この順で使う文（15.8）。
- `lib/eve-game-left.ts`（新）: 型 `GameLeft`、関数 `readGameLeft`・`gamesLeft`・`roundCost`。
- `lib/eve-game-engine.ts`: `class GameShort extends Error`、型 `GameTheme`・`GameAction`、`stageParsers`、`finishGame`。
- `components/eve-game.tsx`: `finishHere(input, checkpoint)`。
- `components/eve-game-builder.tsx`: PC の欄の 1 行（H25）。

**設定の入口**（15.1）

1. `app/api/noah/eve-chat/route.ts` が `EVE_GAME_HEART` を読む（値が `on` の時だけ開く）。`createEveChatApi` へ `gameHeart: boolean` を渡し、`GET /api/noah/eve-chat` の返事に、開いている時だけ `gameHeart: true` を足す（今ある `gene` と同じ形）。
2. `components/noah-engineering-eve.tsx` は、`setGeneOpen` の隣でこれを読み、`EveGameEntry` へ `heart` として渡す。

**あと何本**（7.2。見本と決まりを、そのまま写す）

> 今日は、あと 2 本作れます（1 本で 3 回、モデルを使います）。3 本目からは、端末の中だけで作ります。

- 計算: 次の 3 つのうち、**いちばん小さい数**にする。数の正本は `lib/noah-cloud-contract.ts` の `NOAH_FREE_CLOUD_LIMITS`。

| 上限 | 今の数 | 作れる本数 |
| --- | --- | --- |
| 本人の 1 日の量 | 2,400（`ownerDailyNeurons`。ごほうびがある人は、中継が返す上限が正） | （本人の残り − 取り置き 1,200）÷ 1 本ぶんの量 |
| 本人の 1 日の件数 | 12 件（`ownerDailyJobs`） | 残りの件数 ÷ 3。1 本に 3 件使うので、まだ使っていない日でも 4 本まで |
| 全体の 1 日の量と件数 | 8,000（`dailyNeurons`）と 60 件（`dailyJobs`） | （全体の残り − 取り置き 1,200）÷ 1 本ぶんの量 と、残りの件数 ÷ 3 の小さい方 |

- 端数は切り捨てる。今の見込み（1 本 420）では、何も使っていない日で、量は 2 本、件数は 4 本、全体は 16 本と 20 本になり、**答えは 2 本**である（検算）。
- **この式は、少なめに出る。** 本当は、最後の工程を受け付けられれば作れるので、3 本めが通る日もある。多く言って途中で止めるより、少なく言う方を選ぶ。
- 1 本ぶんの量は、初めは見込みの 420（15.1）。`charged` が 3 工程とも分かる制作が 20 本ぶん（候補）たまったら、その中央の値に替える。記録は、端末の中の `localStorage` の `rock-eve-game-cost-v1` に、時刻と `charged` の合計だけを 40 本ぶんまで残す。
- 量は、**使った量ではなく、引いた量（`charged`）で数える。** 中継は、呼ぶ前に上限ぶんを引き、後で戻さない（0 章の 5）。使った量で数えると、多く言ってしまう。
- 形が合わずに送り直した工程も、1 件に数える。送り直しがあった時は、計算し直す。

**数の読み方（順に）**

1. `services/noah-cloud-agents/worker.mjs` の `owner-usage` を、`detail: true` が付いた時だけ、`{ used, limit, held, jobs, jobLimit, all: { used, limit, held, jobs, jobLimit }, running, concurrent }` を返す形に広げる。`held` は、動いている仕事の取り置きの合計。`running` は、動いている仕事の数。入口の `fetch` は、今は `action` と `owner` だけを中へ渡す。`detail: body.detail === true` も渡す。`owner-usage` の処理は、日付の入れ替えと、切れた取り置きを消す処理より前にある。だから、数える時に次の 3 つを守る。(a) `held` と `running` は、`lease.until` が今より後の物だけを数える。(b) 保存の日付が今日でない時は、`used` と `jobs` を 0 とみなす。取り置きは、日をまたいでも数える。(c) 何も保存しない。全体の `limit` は `noahCloudDailyNeurons(env.NOAH_CLOUD_DAILY_NEURONS)`、本人の `limit` は今の `ownerLimit`。本人の `held` からは、今の受付と同じに、`funding` が `ledger` の物を除く。**`detail` が無い時の返事は、今の `{ used, limit }` のまま**である（今ある 2 つの試験のファイルが、この形を固定している。`tests/noah-neuron-runtime.test.mjs` と `tests/noah-free-cloud-neurons.test.mjs`）。
2. `lib/eve-chat-api.ts` に `GET ?view=game-left` を足し、15.6 の `GameLeft` に直して返す。中継へは `deps.runtime({ action: 'owner-usage', owner: await noahCloudDigest(owner), detail: true })` を送る。持ち主の印は、今の `chat` と同じ物である。ほかの人の使い方が分かる数は返さない（全体は、残りだけ）。
3. 画面は、`access` があり、`heart` が `true` の時だけ、制作の画面を開いた時と、1 本できた後に読む。
4. `gamesLeft` が 1 以上なら、いつものとおり。0 なら、`left_none` の文を出し、同じ配信先のボタンで、端末の中だけで作る（`access` を渡さない、今の道）。`busy` なら `left_busy`。数が読めない時（`null`）は、数を出さず、今のとおり始める。

**始めた後に、足りなくなった時。** ほかの人や、ほかの仕事が先に枠を使うと、数えた後でも足りなくなる。その時は止めない。

1. `lib/eve-game-engine.ts` に `class GameShort extends Error` を足し、枠が足りない時の 2 つの `throw`（送る前に分かった時と、429 が返った時）を、これに替える。文は今のまま。ほかの仕事が 2 件動いている時の 429 も、同じに扱う。
2. `components/eve-game.tsx` の `build` は、設定が開いていて `GameShort` を受け取ったら、`finishHere(input, checkpoint)`（同じファイルに足す関数）を呼ぶ。中では、`finishGame(checkpoint.answers, checkpoint.models, localGame(input.target, input.genre, input.idea))`（`lib/eve-game-engine.ts`。下）を呼び、返った `spec` を `playTrials` へ渡す。自動の遊びの検査は、いつもどおり通す。
3. `models` には、本当に答えたモデルだけを書く。ZIP の記録には `finishedOnDevice: [残りの工程の番号]` を書く（0 から数える）。画面には `left_short` の文を出す。
4. 設定が閉じている時は、今のとおり止まり、［この工程から再開］を出す。

足す型と関数（`GameTheme`・`GameAction`・`stageParsers`・`finishGame`）の形は、下の「型と関数」の 7.2 にある。`makeGame` も `stageParsers` を使う。誤りの文と、受け付ける値の範囲は、1 字も変えない。

- 取り置き 1,200 と、1 日 2,400 の数は変えない（変えるのは本人）。実測が 20 本ぶんたまったら、`usage`・`charged`・取り置きの 3 つを並べた表を、Codex が作業票 482 の終わりの記録に書き、本人に見せる（10 章の 2）。

**そのほか**

- 「あと何本」は、`access` がある時だけ読む。端末の中だけの時は、数を聞かない。実行先を確認中（`pending`）の間は出さない（14 章）。
- 同時に動ける数が埋まっている時は `busy` を返し、送る前に `left_busy` の文を出す（ボイスモードで 2 件が動いている時など）。声でゲームの画面を開く道は、作らない。
- 接続していない PC の欄に、「この許可は、PC でビルドする時だけ要ります。」を 1 行出す（`pc.permission`。H25）。
- ［モデルで作り直す］は、`gamesLeft` が 1 以上に戻った時にだけ出す。押すと、残しておいた `checkpoint` で、残りの工程から続ける（H33。下の「理由の符号」の表の `left_short`）。
- この順は、中継の配り直しが要る。Web より先に配っても、後に配っても動く形にする。

### 順 4. 音・次の面・細部の点検（4 章）

- **変えるファイル**: 新: `lib/eve-game-sound.ts`・`lib/eve-game-own.ts`（型 `Sprite`・`OwnCue`・`GameSound`・`GameOwn` だけ。`GameExtra` が使う）。変: `lib/eve-game-heart.ts`（`gameStages`・`gameChecks`・`checkScore`・`checksFile`）・`lib/eve-game-preview.ts`・`lib/eve-game-world-view.ts`・`lib/eve-game-trials.ts`・`lib/eve-game-package.ts`・`components/eve-game.tsx`
- **通す試験**: H1・H15・H16 の決まった音・H18・H26・H31（素材の分は順 5）
- **終わりの条件**: 点検の 8 項目に、全部の型で数が出る

**確かめの命令**: `npm run typecheck`・`npm run lint:product`・`node --experimental-strip-types --test tests/eve-game-heart.test.mjs tests/eve-game-own.test.mjs tests/eve-game-heart-ui.test.mjs`・今ある `tests/eve-game*.test.mjs`・`npm run verify`・`npm run noah:design:check`

試験のファイル: H15 は `tests/eve-game-heart.test.mjs`。H16 の決まった音・H18・H31 は `tests/eve-game-own.test.mjs`（H31 の素材の分は順 5）。H1・H26 は `tests/eve-game-heart-ui.test.mjs`（H26 の `plays` の分は順 6）。

**足す名前**

- `lib/eve-game-sound.ts`（新）: 決まった音。
- `lib/eve-game-own.ts`（新）: 型 `Sprite`・`OwnCue`・`GameSound`・`GameOwn` だけ（関数は順 5）。
- `lib/eve-game-heart.ts`: 型 `GameStage`・`GameExtra`・`GameCheckId`・`GameCheck`・`GameDetail`・`ChecksFile`、関数 `gameStages`・`gameChecks`・`checkScore`・`checksFile`。
- `previewGame`・`worldPage` に最後の引数 `extra?: GameExtra`。`projectFiles` に最後の引数 `extra?: GameExtra`。`playTrials` に最後の引数 `score?: (kind, spec) => number`。

**点検の項目**（4 章を、そのまま写す。線の値は 15.1 の定数。数の出し方は、下の「型と関数」の 15.4 の表）

| 項目 | 測り方 | 線の候補 |
| --- | --- | --- |
| 手ごたえ | 押してから、絵と音が変わるまでの時間 | 0.1 秒以内 |
| 最初の成功 | 始めてから、最初に「できた」が出るまで | 10 秒以内 |
| やり直しの軽さ | 失敗してから、もう一度始められるまで | 押すのは 1 回、1 秒以内 |
| 音 | 鳴る音の種類 | 3 種類以上 |
| くり返さない | ［つぎの面］を押して続けて 2 回遊んだ時、面の並びが違う | 違う |
| 終わらない | クリアの後に、次の面がある（1 つの作品に 3 面。3 つめの次は 1 つめ） | ある（録音の趣旨: 終わらないゲームがよい） |
| 文字に頼らない | 遊ぶのに読まなければならない語の数 | 12 語以内（録音の趣旨: 子どもでも遊べる） |
| 選ぶと変わる | 5 章の試験 | 通る |

**手順**

1. 今のコードには音が 0 種類、次の面が 0 で、どの型も 2 つ以上が線に届かない。点検と一緒に、下の「型と関数」の 15.3 の決まった音と［つぎの面］を入れる。
2. 線に届かない項目は、作品を止めずに、画面に「ここはまだ」と 1 行で出す。3 案を並べる時は、届いた項目の数が多い案を先にする。今の順は、届いた数が同じ時だけ使う。
3. `extra` が無い時、`previewGame`・`worldPage` が返す文字は、今と 1 字も違わない。**通信を止める札は、`extra` があっても変えない。**
4. `words` は、今の言葉のままだと 4 つの型で線の 12 を超える。線を上げて隠さない。文を短くするのは、この順の中で、今ある試験が見ている言葉を変えずにできる所だけ。
5. 足す点検は、端末の中で 15 秒まで（今ある自動の遊びの時間切れと同じ）。この順の PR に、型ごとの実測を書く（11 章）。
6. ZIP に `checks.json` を足す（`checksFile`）。設定が開いていて、点検の結果がある時だけ書く。書く所と形は、下の「型と関数」の 15.4（コードと、終わりの方の「`checks.json` を書く所」）。設定が閉の時は、書かない（H31）。

### 順 5. 素材（2 章）と、「素材を変えると、作品が変わる」の試験（5 章の 2）

- **変えるファイル**: 新: `components/eve-game-own.tsx`・`components/eve-game-own.module.css`。変: `lib/eve-game-own.ts`（関数を足す）・`lib/eve-game-heart.ts`（`materialChanged`）・`lib/eve-game-preview.ts`・`lib/eve-game-world-view.ts`・`lib/eve-game-engine.ts`（H9）・`lib/eve-game-package.ts`・`components/eve-game.tsx`
- **通す試験**: H2・H3・H9・H16・H18・H20・H23・H27・H31
- **終わりの条件**: 素材がモデルと PC へ出た数 0

**確かめの命令**: `npm run typecheck`・`npm run lint:product`・`node --experimental-strip-types --test tests/eve-game-heart.test.mjs tests/eve-game-own.test.mjs tests/eve-game-heart-ui.test.mjs`・今ある `tests/eve-game*.test.mjs`・`npm run verify`・`npm run noah:design:check`

試験のファイル: H3・H9 は `tests/eve-game-heart.test.mjs`。H2・H16・H18・H20・H27・H31（素材の分）は `tests/eve-game-own.test.mjs`。H23 は `tests/eve-game-heart-ui.test.mjs`。

**足す名前**

- `components/eve-game-own.tsx`・`components/eve-game-own.module.css`（新）。
- `lib/eve-game-own.ts` に関数を足す: `makeSprite`・`readPicture`・`readSound`・`ownLines`・`ownLine`・`colorTones`・`checkOwn`・`likeNames`・`plainIdea`。
- `lib/eve-game-heart.ts`: `materialChanged`。

**受け取る素材**（2.1。全部、無くてもよい）

| 素材 | 使い道 | 端末の中での処理 |
| --- | --- | --- |
| 絵・写真（1〜3 枚） | 主人公、集める物、背景 | 背景を抜いて、32×32（背景は 64×36）の点の絵にする（決まった画像処理。モデルを呼ばない。手順は 15.2） |
| ひとこと・短い文（日記、手紙、思い出） | 遊んでいる間の出来事（6 行まで）、最後のひとこと | 文の切れ目で分け、**本人の言葉をそのまま** 1 行ずつ置く（`ownLines`）。モデルも抜き出しの部品も呼ばない。言い換えない。選択肢の言葉には使わない（選択肢は次の工程と PC へ渡る欄なので） |
| 音（3 秒までを 3 つ） | 取った時・失敗した時・クリアの音 | 3 秒・11,025 Hz・モノラルにし、大きさをそろえる（15.2） |
| 色（1 つ選ぶ） | 世界の色 | 選んだ色から、濃さの違う 3 色を作る（`colorTones`）。白い字が読める明るさまで、自動で下げる。選ばない時は、今の色番号 1〜4 |

**手順**

1. 下の「素材が端末の外へ出る道」の決まりを、全部守る。
2. 楽しい決め事だけを本人に残す（2.2）: ボタンを 1 回押せば、何も決めなくても 1 本できる（今のまま）。聞かない。置き場所は、`components/eve-game.tsx` の `playbar` の後（作品の枠のすぐ下）。7 つのボタンのうち、初めに見せるのは［主人公を自分の絵にする］［世界の色を変える］［最後のひとことを書く］の 3 つで、ほかの 4 つは［もっと］の中。
3. 押した時の動き: 素材を受け取る → `previewGame` に渡し直す → 隠した枠で、今ある自動の遊びをもう一度通す → 合格したら入れ替える。不合格なら、前の作品のままにして、理由を 1 行で出す。**モデルは呼ばない。**
4. `makeSprite`・`ownLines`・`colorTones`・`readSound`・`likeNames` の手順は、下の「型と関数」の 15.2 のとおり。
5. 絵の受け入れは、PNG・JPEG・WebP、12 MB、2,400 万画素まで（14 章）。漫画と動画の原稿と絵は、ゲームへ自動で渡さない。
6. まねにしない（2.3）: 名前・人物・絵・音・面の並びは、その人の素材と Eve の部品だけから作る。案の文に今ある作品の名前が入っていた時は、その名前を作品に入れない（`likeNames`）。
7. 手間の通帳の `lib/eve-effort.ts` が main に入っていれば、素材を選ぶ時間は `chosen`（自分でやりたい分）に数え、手間に入れない。無ければ、この記録だけを省く。
8. 2 つめの試験「素材を変えると、作品が変わる」（`materialChanged`。5 章の 2）を、この順で入れる（H3）。

### 順 6. 作品の保存と、「見せたい」「出してよい」（6 章）

- **変えるファイル**: 新: `lib/eve-game-works.ts`・`components/eve-game-works.tsx`。変: `components/eve-game.tsx`・`lib/eve-game-heart.ts`（`gameState`・`setTesters`）・`lib/eve-game-preview.ts` と `lib/eve-game-world-view.ts`（`eveHeart` の知らせ）・`lib/eve-game-package.ts`（素材を入れずに作る）
- **通す試験**: H5・H6・H10・H17・H18・H19・H23・H26 の `plays`・H29
- **終わりの条件**: 5 人中 3 人で表示が変わる

**確かめの命令**: `npm run typecheck`・`npm run lint:product`・`node --experimental-strip-types --test tests/eve-game-heart.test.mjs tests/eve-game-own.test.mjs tests/eve-game-heart-ui.test.mjs`・今ある `tests/eve-game*.test.mjs`・`npm run verify`・`npm run noah:design:check`

試験のファイル: H5・H6 は `tests/eve-game-heart.test.mjs`。H10・H17・H18・H19・H29 は `tests/eve-game-own.test.mjs`。H23 と、H26 の `plays` は `tests/eve-game-heart-ui.test.mjs`。

**足す名前**

- `lib/eve-game-works.ts`（新）: 型 `GameWork`・`KeptGame`、関数 `saveWork`・`listWorks`・`removeWork`・`readWork`・`openKeptGame`。
- `components/eve-game-works.tsx`（新）。
- `lib/eve-game-heart.ts`: `gameState`・`setTesters`。
- `lib/eve-game-preview.ts` と `lib/eve-game-world-view.ts`: `eveHeart` の知らせ。

**「出してよい」の条件**（6 章を、そのまま写す）

**「出してよい」と言う条件を、3 つ全部にする。**

1. 自動の試験に通った（今の検査＋5 章）。
2. 作った本人が「見せたい」を押した。
3. 試しに遊んだ人のうち、決めた数の人が「もう一回の人」だった（候補: 5 人中 3 人）。数え方は 6.2。

3 つそろうまでの表示は「動く試作」。そろったら「出してよい」。決めるのは関数 `gameState`（15.5）で、置き場所は作品の題の下の 1 行。「出してよい」は、**店の審査や、売れる事の約束ではない。** 表示のそばに、配信先の条件（今ある「SDK・権利・公開条件」）へのリンクを置く。

素材を変えたり、面を作り直したりしたら、「見せたい」と人数を 0 に戻す。違う作品になるためである。

**作った本人**（6.1）

遊び終わった時に、質問票は出さない。端末の中で、次を数える: 最後まで遊んだか、「もう一回」を押したか、次の日に自分から開いたか。その下に、1 つだけ置く。

> 遊んでくれて、ありがとう。
>
> **これ、誰かに見せたい？**　［見せたい］　［まだ］

この 1 枚は、本人が 1 回クリアした後に、作品の枠の下に出す。同じ作品では 1 回だけで、［まだ］を押した後は、［もう一度］か［つぎの面］を 3 回（候補。`askAgain`）押すまで出さない。

「見せたい」は、気持ちの記録と、次の一歩（6.2）を兼ねる。「まだ」の時は、2.2 の 3 つの決め事と、4 章の「ここはまだ」を出す。

**試しに遊んでもらう**（6.2）

- 「見せたい」を押すと、1 つのファイルで動く版（今の `game.html`）の渡し方を出す。初めに「この中には、あなたの絵・言葉・音が入っています。」と出し、［1 つのファイルで保存］と、使える端末では［渡す相手を選ぶ］（端末の共有の窓。形は `components/noah-agent-share.tsx` の `navigator.canShare`）を置く。［素材を入れずに作る］も押せる。渡す相手と渡し方は、本人が選ぶ。Eve は送らない。
- 遊んだ人の画面の最後には、今ある［もう一度］と［つぎの面］だけを置く。
- **「もう一回の人」の決まり**: 1 回遊び終わった後に、［もう一度］か［つぎの面］を自分から押した人、または、もう一回遊びたいと本人に言った人。押した事は、どこへも送られない。本人が、そばで見るか、聞くかして、人数だけを手で入れる。
- **線の決まり**: 遊んだ人が 3 人以上で、もう一回の人が 3 人以上の時に、そろう。
- **気持ちを「送る」所は、今回は作らない。** 見本の画面（`game.html`）は、通信を全部止めている（`lib/eve-game-preview.ts` の `default-src 'none'`）。この決まりは変えない。
- 手で数える形だけにする。本人が人数を手で入れる（［遊んだ人: 5］［もう一回の人: 3］。名前は聞かない。いつでも直せる）。
- 送る口は、作らない（10 章の 4）。

**数え方**（6.3）

作品ごとに、端末の中に次を残す（型は 15.5 の `GameWork`）: 本人が最後まで遊んだ回数、もう一回の回数、次の日に開いたか、「見せたい」、試しに遊んだ人数と「もう一回」の人数。次の日に開けるように、最初の画面（配信先を選ぶ所）の下に、前に作った物を新しい順に 3 つまで置く。これは[手間の通帳](../../docs/services/eve-effort-ledger-20270101.md)の「採用」の証拠にもなる。設定 `EVE_GAME_HEART` が閉の時は `download` を、開の時は「見せたい」を押した事を `adopted` とする。素材を変えてから「見せたい」を押した作品は `adopted-after-fix` とする。

保存の決まり（いつ保存するか・10 番への渡し方・残したゲームの開き方）は、下の「型と関数」の 15.5 にある。

### 順 7. 型を増やす道（3 章）と、参照資料の一覧（9 章の 1）

- **変えるファイル**: 新: `docs/services/eve-game-references.md`。変: `lib/eve-game-heart.ts`（`genreGate`・`genreProbe`）
- **通す試験**: H22
- **終わりの条件**: 新しい型を足す人が、表だけを見て足せる

**確かめの命令**: `npm run typecheck`・`npm run lint:product`・`node --experimental-strip-types --test tests/eve-game-heart.test.mjs`・今ある `tests/eve-game*.test.mjs`・`npm run verify`

試験のファイル: H22 は `tests/eve-game-heart.test.mjs`。

**足す名前**: `lib/eve-game-heart.ts` に、型 `GenreProbe`・`GenreMissing`、関数 `genreProbe`・`genreGate`（形は下の「型と関数」の 15.4）。

**新しい型を足す条件**（3 章を、そのまま写す。**この設計では、新しい型そのものは足さない**）

| 足す物 | 条件 |
| --- | --- |
| ルール | 同じ入力で同じ結果になる関数で書く。乱数は種から作る |
| 面の作り方 | 種 1〜9,999 の全部で「解ける」事を、全数の検査で確かめる（今の 3 型と同じ。29,997 通りの前例） |
| 配信先ごとのコード | 別に書いた正解と、結末が一致する（Web と Luau で 800 通り一致の前例） |
| 自動の遊び | クリア・失敗・やり直しを、決まった操作で流せる |
| 5 章の 2 つの試験 | 通る |
| 4 章の点検 | 全部の項目に数が出る |

この 6 つの条件は、関数 `genreGate(probe)`（`lib/eve-game-heart.ts`。型は 15.4）が機械で確かめる。新しい型を足す人が変えるファイルは、次の 7 つで全部である: `lib/eve-game-project.ts`（名前・決まりの文・向く配信先）、`lib/eve-game-world.ts`（ルールと面）、`lib/eve-game-world-view.ts`（絵）、`lib/eve-game-engine.ts`（`worldHints`）、`lib/eve-game-trials.ts`（案の言葉から選ぶ `hints`）、`lib/eve-game-starters.ts`（配信先ごとのコード）、`components/eve-game.tsx`（印の絵）。**この設計では、新しい型そのものは足さない。** 足す条件と検査だけを作る。最初に足す型は、素材を入れた作品が 20 本（候補）たまった時に、Codex が `choice` と `fresh` の届き方を見て案を出し、本人が選ぶ。

**参照資料の一覧**（9 章の 1）

1. `docs/services/eve-game-references.md`（新）を書く。古い作業場の物を、今の main に合わせて入れ直す。**コードは取り込まず、出典・ライセンス・リンクの一覧だけ**を置く。
2. Codex が、本人の機械の上で古い作業場を読む。見つからない物は「見つからない」と書く。公開のリポジトリなので、本人の機械の中の場所は書かない。

### 順 8. 工程ごとにモデルを動かす部品を、ほかの仕事でも使える形に広げる（16 章）

- **変えるファイル**: 新: `lib/eve-stage-run.ts`・`lib/eve-stage-memo.ts`。変: `lib/eve-game-engine.ts`・`lib/eve-chat-api.ts`
- **通す試験**: H21・H30・H32
- **終わりの条件**: ゲームの動きが変わらず、2 工程の別の仕事が動く

**確かめの命令**: `npm run typecheck`・`npm run lint:product`・`node --experimental-strip-types --test tests/eve-stage-run.test.mjs`・今ある `tests/eve-game*.test.mjs`・`node --experimental-strip-types --test tests/eve-chat.test.mjs`・`npm run verify`

試験のファイル: H21・H30・H32 は `tests/eve-stage-run.test.mjs`（新）。`tests/eve-game-engine.test.mjs` と `tests/eve-game-selection.test.mjs` は、**書き換えなしで全部通る**事が、正しく外へ出せた証拠である。

**足す名前**

- `lib/eve-stage-run.ts`（新）: 型と関数は、下の「型と関数」の 16.2。
- `lib/eve-stage-memo.ts`（新）: 型 `MemoRow`、関数 `memoStages`。
- ほかの仕事の実績の保存（`rock-eve-stage-selection-v1`）は、この順では作らない（下の決まりの文のとおり）。
- `lib/eve-chat-api.ts` の POST に `stage: true`。`lib/eve-game-engine.ts` の `makeGame` は、3 つの `StageDef` を作って `runStages` を呼ぶ関数になる。

**外へ出す時の決まり**（16.2 を、そのまま写す）

- **`runStages` は、送る文に何も足さない。** 今のゲームの文は、説明・工程の文・送り直しの時だけの注意・終わりの決まりの文（1 行で返す）の順で、注意の文が真ん中に入る。終わりの文は、ゲームだけの決まりである。だから、どれも `prompt` の中で作る。
- **送り直しの決まりは、今と同じ。** `ask` の返事が文字だけの時は、自動では送り直さない。`inference` が付いた返事で、`correctable` が真の時だけ、別のモデルで 1 回。
- `makeGame` は、3 つの `StageDef` を作って `runStages` を呼ぶ関数になる。送る文・選ぶ順・誤りの文は、1 字も変えない。**`GameCheckpoint` と `GameAttempt` の形も変えない。** `makeGame` が `onAttempt`・`onAccepted`・`onInvalid` を受け取り、そのたびに、今の形（`index`・`target`・`genre` つき）で `state.attempts`・`state.answers`・`state.models`・`state.lastInvalid` に書く。実績の記録と `observe` も、`onAttempt` の中で呼ぶ。`runStages` は `state` を知らない。`tests/eve-game-engine.test.mjs` と `tests/eve-game-selection.test.mjs` が、書き換えなしで全部通る事が、正しく外へ出せた証拠である（H21）。
- 実績の保存は、ゲームは今の `rock-eve-game-selection-v1` のまま。ほかの仕事の実績は、**順 8 では作らない**（`pick` を渡さなければ、いつもの選び方になる）。相談の画面につなぐ時に、新しい名前 `rock-eve-stage-selection-v1` に、`job`・`variant`・`stage`・モデル・成否・時間だけを書く。文の中身は書かない。
- 送る口は、`lib/eve-chat-api.ts` の POST に、`stage: true` を足す。働きは `game: true` と同じ（モデルの指定が要る・Agent の候補を探さない・送り先を返す）。`game: true` は、今のまま残す。両方を同時に付けたら 400。
- **守る線は、全部の仕事で同じ。** 断られたら止まる（別のモデルへ回さない）。送り直しは 1 工程に 1 回。間違った返事を、次のモデルへ見せない。枠と許しは、1 回ごとに今の口で確かめる。無検閲のモデルは、自動で選ばない（今の `candidateRows` の決まり）。
- **端末の中のモデルでも使える。** `ask` に、端末の中で動かす関数を渡せばよい。「この端末の中だけ」の時は、クラウドの `ask` を渡さない。

**最初に使う、ゲームのほかの仕事**（16.3 を、そのまま写す）

**話のメモから、「決まった事・だれが・いつまで」の表を作る。** 2 工程にする。1 工程めは抜き出し（`extract`。1 行に `決まった事|担当|期限` を 1 つ。12 行まで）、2 工程めはそろえ直し（`reformat`。同じ行数で、期限を `YYYY-MM-DD` にそろえる。分からない期限は `不明`）。選んだ理由は 3 つある。今の画面の例と見本（`/eve/try?try=work-note`）に、もう同じ頼み方がある。合格をコードで確かめられる（行の数、もとのメモに言葉があるか、日付の形）。間違っても、外へ何も出ない。

```ts
// lib/eve-stage-memo.ts（新しく作る。通信しない）
export type MemoRow = { item: string; who: string; due: string }   // 決まった事・担当・期限
export function memoStages(memo: string): readonly [StageDef<MemoRow[]>, StageDef<MemoRow[]>]   // メモは 4,000 字まで。超えたら Error('memo_long')
```

1 工程めの `accept`: 1〜12 行で、どの行も `|` で 3 つに分かれる。`item` と `who` は、NFKC にそろえて空白を除いたメモの中に、そのままある字でなければならない。無い担当と期限は `不明` と書く。`due` も、`不明` でなければ、メモの中にある字。2 工程めの `accept`: 行の数と、`item`・`who` が、1 工程めと同じ。`due` は `YYYY-MM-DD` の本当にある日付か、`不明`。年が 1 工程めの `due` に無い時は、`不明` だけを受け付ける。`correctable` は、どちらも、断りの文でなく、`|` がある返事の時に真。

| 見本のメモ（架空） | 返事 | 期待する結果 |
| --- | --- | --- |
| `会場の鍵を返す。担当は田中。期限は 2027 年 2 月 10 日。` | `会場の鍵を返す\|田中\|2027 年 2 月 10 日` → `会場の鍵を返す\|田中\|2027-02-10` | 2 工程とも合格。1 行の表 |
| `会場の鍵を返す。担当は田中。期限は 2 月 10 日。` | `会場の鍵を返す\|田中\|2 月 10 日` → `会場の鍵を返す\|田中\|2027-02-10` | 2 工程めは不合格（年がメモに無い）。別のモデルの `会場の鍵を返す\|田中\|不明` は合格 |
| 1 つめと同じ | `会場の鍵を返す\|鈴木\|2027 年 2 月 10 日` | 1 工程めは不合格（`鈴木` がメモに無い） |

順 8 で作るのは、`StageDef` 2 つと、その試験までである（置き場所は `lib/eve-stage-memo.ts`）。相談の画面から自動で呼ぶ所は、[保存した手順](../../docs/services/eve-saved-steps-20270101.md)の型が main に入った後に、その型の 1 つの手順としてつなぐ。先につなぐと、入口が 2 つになるためである。

### 順 9. 本番の推論で、iOS の作品と、Switch のソースを 1 本ずつ（9 章の 2）

- **変えるファイル**: コードは変えない。見つかった不具合は、別の PR で直す
- **通す試験**: 無い（本番での確かめ）
- **終わりの条件**: Codex が、PR #624 と同じやり方で作る。作業票 482 に、配信先ごとに 1 行がある: 3 工程が合格した `inference.json` があるか、iOS はシミュレーターの中で起動してクリアまで進んだか、Switch はソースができたか（「ソースだけ。ビルドと実機は未確認」と書く）。枠が足りない日は、次の日に続ける

**確かめの命令**: コードは変えない。記録を足す PR では `npm run verify`。

**手順**

1. 順 9 は、順 2 が本番に出た後なら、いつ行ってもよい。ほかの順を止めない。Mac（iOS のシミュレーター）は、今ある PC の橋が動く機械を使う。本人の操作は要らない。
2. iOS は、シミュレーターの中の起動とクリアまで。Switch は、ソースの生成まで。**Switch 用のビルドと実機は、この設計の外の仕事である。** 任天堂と Unity の承認がそろった PC でしか、できない。承認・契約・申込は、本人の明示の許可が要る（`AGENTS.md` §6）
3. 作り方は、PR #624 と同じ。枠が足りない日は、次の日に続ける。
4. 結果は、この票の「順 9 の記録」に、配信先ごとに 1 行で書く。中身は、上の「終わりの条件」のとおり。見つかった不具合は、別の PR で直す。
5. ストアへの公開・署名・契約・申込・支払いは、しない（本人の明示の許可が要る。`AGENTS.md` §6）。

### 順の表の外で残っている事（9 章の表を、そのまま写す）

| 番号 | 残っている事 | 次の一手 | だれ |
| --- | --- | --- | --- |
| 1 | 中国語の参照資料（14 件）の反映が main に無い | 古い作業場の物を、今の main に合わせて入れ直す。コードは取り込まず、出典・ライセンス・リンクの一覧だけを `docs/services/eve-game-references.md` に置く（順 7）。Codex が、本人の機械の上で古い作業場を読む。見つからない物は「見つからない」と書く | Codex |
| 2 | 本番の実推論で、iOS の新しい作品を 1 本と、Switch の新しい作品のソースを 1 本作る（Android は済んだ。PR #624） | **作る順の順 9。** iOS は、シミュレーターの中の起動とクリアまで。Switch は、ソースの生成まで。**Switch 用のビルドと実機は、この設計の外の仕事である。** 任天堂と Unity の承認がそろった PC でしか、できない。承認・契約・申込は、本人の明示の許可が要る（`AGENTS.md` §6） | Codex |
| 3 | 中継の報告（`workerModel`）が、本番に反映されたか | **まだ届いていない**（PR #624 の記録）。順 2 で中継を配り直した後に、本番で 1 本作り、`inference.json` を見る | Codex |
| 4 | 実推論の作品に不具合を入れて直す試験 | **済んだ。** 4 つの作品の複製で合格（PR #624）。わざと入れた、知っている不具合からの復旧である | — |
| 5 | 検証のために本人が許した、ブラウザのローカルネットワークの許可 | 本人には聞かない。PC の欄に「この許可は、PC でビルドする時だけ要ります。」を出す（10 章の 3） | Codex（順 3） |
| 6 | 進み具合の「1 / 4」 | 工程の数（3）に合わせる。検査の間は番号を出さない（順 1。H24） | Codex |
| 7 | 実機・各ストアの中での動作 | 「未確認」のまま書く。シミュレータを「実機相当」と書かない | — |

右の列のうち、今ある物は、ソース・ビルドの物・確かめた範囲の記録である。**ストアの説明の文・画像・年齢の区分の下書きは、この設計の順 1〜順 9 では作らない。** 本人が、ある作品を、ある配信先に出すと決めた時に、Codex が、その配信先の分だけの作業票を 1 枚書く。（設計書の 8 章の文のまま）

### 戻し方（設計書の 13 章の文と表のまま）

- **戻し方。** `EVE_GAME_HEART` を閉じれば、足した機能は画面から消える。端末に保存した作品は残り、もう一度開ければ見える。ただし、次の直しは設定の外にあり、閉じても元に戻らない。

| 設定を閉じた時 | 中身 |
| --- | --- |
| 今と同じ | 入口、配信先のボタン、押す回数、`game.html` と ZIP の中身（`inference.json` を除く）、枠が足りない時に止まって［この工程から再開］を出す事、PC の橋へ送る物 |
| 出ない | 素材、音、［つぎの面］、点検と `checks.json`、あと何本、途中で足りない時の仕上げ、［モデルで作り直す］、「見せたい」、前に作った物、PC の許可の 1 行 |
| 今と違う（順 1） | 進み具合の番号が「1 / 3」になり、検査の間は番号が消える。選んでも結果が同じ配置は不合格になり、その時だけ `choice_same` の文が出る。今ある 7 つの型では、種の全部で、不合格は 0 のはずである（H14） |
| 今と違う（順 2） | 折りたたみの「開発手順とモデルの自動選択」の言い方が、「選んだ・送った・相手が名乗った」に分かれる。ZIP の `inference.json` の形が `eve-game-inference/2` になり、欄が増える |
| 見た目は同じで、中だけが変わる（順 8） | 工程を動かす部品が、`lib/eve-stage-run.ts` に移る。送る文は、1 字も変わらない |

  この 3 つ（順 1・順 2・順 8）を元に戻す時は、その PR を戻す PR を出す。

## 守る名前と形

**12 本で同じにした決まり**（どの作業票でも、このとおりにする）:

- 設定は、閉じたまま main に入れる。開けるのは本人。
- migration は、足すだけ。番号は設計書で決めない。PR を出す時の、main の次の番号を付ける。`drizzle/` と `drizzle-main/` の両方に、同じ中身で置く。
- 型 `KeptLine`（依頼の何文目かと、その文の原文）と、関数 `phoneSentences`（依頼を文に分ける）は、今ある `lib/eve-phone.ts` に 1 つだけ置く。先に入る PR が足し、後の PR は足さずに使う。
- [質問の表](../../docs/noah/legal-questions.md)に足す問いは、番号を決めない。足す時の、最後の次の番号を付ける。
- 新しいページは作らない。今ある画面の、使う場所に足す。
- 試験の番号の記号は、設計書ごとに 1 字（E・V・S・C・N・Y・P・T・R・F・M・H）。作る順は、どの設計書も「順 1、順 2…」と呼ぶ。試験は、全部、作る順のどれかに入っている。
- 画面の文は、その画面が今使っている辞書に置く（多くは `lib/noah-i18n-*.ts` で、キーは日本語の文そのもの）。置き場所は、各設計書の「文の一覧」に書いてある。

### 言葉の分け方（設計書の 7.3 の文のまま）

- 言葉を分ける。検査済みの設定から作り直した時は「作り直した」。ソースの一部を規則で変えた時は「直した」。これは、この文書と、作業票と、製品の記録の書き方である。PC の橋の文（`scripts/eve-game/core.mjs`）は変えない。

### 素材（本人の絵や文）が端末の外へ出る道（設計書の 2.1 と 6.2 の文のまま）

- 素材は端末の中だけで使う。モデルへ送るのは、今と同じ短い欄だけ（題名・数・選択肢の言葉）。絵と音は送らない。**PC の橋へも送らない。** 橋は、決まった 9 つの欄のほかを受け取らない作りで（`scripts/eve-game/core.mjs` の `validateJob`）、この決まりは変えない。だから、素材が入るのは、ブラウザで遊ぶ物と `game.html` だけである。画面に「PC で作る配信先ごとの物には、まだ絵・言葉・音は入りません。」と出す。
- 素材は、仕様（`GameSpec`）とは別の型（`GameOwn`。15.2）で持つ。`eve-game.json` の形は変えない。ZIP には `own/own.json` を 1 つ足す。ZIP の中で素材が入るのは、`game.html` と `own/own.json` の 2 つだけ（15.3）。
- **本人の素材から作った言葉は、クラウドへ送らない。** ひとこと・日記・手紙から作った出来事と、最後のひとことは、端末の中で、コードが作品に入れる。次の工程へ送る欄にも入れない。
- **保存する ZIP には、素材がいつも入る。** 入れるかを、本人に選ばせない。自分の端末に保存する物だからである。素材がある時は、［ゲームとコードを保存（ZIP）］の上に「この中には、あなたの絵・言葉・音が入っています。」を 1 行出す。素材を入れない物がほしい時は、6.2 の［素材を入れずに作る］で、1 つのファイルとして作る。
- 人の顔が写った写真・ほかの人が作った絵や音は、本人が「自分の物、または使ってよい物」と 1 回確かめた時だけ使う。

- 「見せたい」を押すと、1 つのファイルで動く版（今の `game.html`）の渡し方を出す。初めに「この中には、あなたの絵・言葉・音が入っています。」と出し、［1 つのファイルで保存］と、使える端末では［渡す相手を選ぶ］（端末の共有の窓。形は `components/noah-agent-share.tsx` の `navigator.canShare`）を置く。［素材を入れずに作る］も押せる。渡す相手と渡し方は、本人が選ぶ。Eve は送らない。
- **気持ちを「送る」所は、今回は作らない。** 見本の画面（`game.html`）は、通信を全部止めている（`lib/eve-game-preview.ts` の `default-src 'none'`）。この決まりは変えない。

### 今ある試験が固定している形（変えない。設計書の文のまま）

7.1 の作り方の 2:

> `inferEve` は、モデルを指定した `chat` の返事に、`inference` の**隣に** `meter: { providerModel, usage, charged }` を足す。`inference` の中には足さない。今ある試験（`tests/eve-chat.test.mjs`）が、`inference` の形を 1 字も違わない事で見ているからである。

7.2 の数の読み方の 1（`owner-usage`）:

> `services/noah-cloud-agents/worker.mjs` の `owner-usage` を、`detail: true` が付いた時だけ、`{ used, limit, held, jobs, jobLimit, all: { used, limit, held, jobs, jobLimit }, running, concurrent }` を返す形に広げる。`held` は、動いている仕事の取り置きの合計。`running` は、動いている仕事の数。入口の `fetch` は、今は `action` と `owner` だけを中へ渡す。`detail: body.detail === true` も渡す。`owner-usage` の処理は、日付の入れ替えと、切れた取り置きを消す処理より前にある。だから、数える時に次の 3 つを守る。(a) `held` と `running` は、`lease.until` が今より後の物だけを数える。(b) 保存の日付が今日でない時は、`used` と `jobs` を 0 とみなす。取り置きは、日をまたいでも数える。(c) 何も保存しない。全体の `limit` は `noahCloudDailyNeurons(env.NOAH_CLOUD_DAILY_NEURONS)`、本人の `limit` は今の `ownerLimit`。本人の `held` からは、今の受付と同じに、`funding` が `ledger` の物を除く。**`detail` が無い時の返事は、今の `{ used, limit }` のまま**である（今ある 2 つの試験のファイルが、この形を固定している。`tests/noah-neuron-runtime.test.mjs` と `tests/noah-free-cloud-neurons.test.mjs`）。

15.6:

> 中継の `owner-usage` に、`detail: true` を渡した時だけ、欄を足して返す。**渡さない時の返事 `{ used, limit }` は、1 字も変えない**（今ある試験が、形を固定している）。

### 定数（全部「候補」。`lib/eve-game-heart.ts` の `GAME_HEART_LIMITS`）

| 名前 | 値 | 意味 |
| --- | ---: | --- |
| `testersMax` / `testersMin` / `againMin` | 5 / 3 / 3 | 試しに遊ぶ人の上限と下限、「もう一回の人」の線 |
| `roundNeurons` / `roundJobs` | 420 / 3 | 1 本ぶんの量と件数の、初めの見込み |
| `measuredRounds` / `costRows` | 20 / 40 | 見込みを、実際の中央の値に替えるまでの本数と、残しておく本数 |
| `askAgain` | 3 | ［まだ］の後に、もう一度聞くまでの、遊び直しの回数 |
| `stages` | 3 | 1 つの作品が持つ面の数 |
| `feelMs` / `firstSeconds` / `retryPresses` / `retryMs` | 100 / 10 / 1 / 1,000 | 点検の線 |
| `soundKinds` / `words` | 3 / 12 | 点検の線 |
| `humanMs` | 1,500 | 人が 1 回押すのにかかるとみなす時間 |
| `pictures` / `sounds` / `soundSeconds` | 3 / 3 / 3 | 素材の上限 |
| `events` / `lineChars` | 6 / 40 | 出来事の数と、1 行の字の上限 |

`roundNeurons` の 420 は検算から出した。今のコードで、7 つの型・6 つの配信先・180 字の案の全部を組み立て、`noahCloudCallNeuronsCap` で上限を出すと、3 工程の最大は 99 ＋ 203 ＋ 107 ＝ 409 だった。切り上げて 420 にした。形式が合わずに 3 工程とも送り直すと、さらに 198 ＋ 107 ＋ 212 ＝ 517 まで増える。 無料の枠の数の正本は `lib/noah-cloud-contract.ts` の `NOAH_FREE_CLOUD_LIMITS` で、この設計では変えない。

### 設定

| 設定 | 既定 | 開けられる人 | 開けた時に変わる事 |
| --- | --- | --- | --- |
| `EVE_GAME_HEART` | 閉（値が `on` の時だけ開く） | 本人 | 素材・音・次の面・点検・あと何本・途中で足りない時の仕上げ・「見せたい」・作品の保存・PC の許可の 1 行が出る |

### 型と関数（設計書のコードと決まりを、そのまま写す）

#### 7.2 途中で足りない時の仕上げ（順 3）

```ts
// lib/eve-game-engine.ts に足す。makeGame の中にある「答え → 欄」の 3 つの式を、そのまま外へ出す
export type GameTheme = Pick<GameSpec, 'title' | 'hero' | 'prize' | 'palette'>
export type GameAction = Pick<GameSpec, 'goal' | 'pace' | 'seed' | 'choices'>
export const stageParsers: readonly [(reply: string) => GameTheme, (reply: string) => GameAction, (reply: string) => GameSpec['test']]
export function finishGame(answers: readonly string[], models: readonly string[], base: GameSpec): { spec: GameSpec; finishedOnDevice: number[] }
  // 済んだ答えを stageParsers で読み、その欄だけで base を上書きする
  // 答えが無い工程と、読めない答えの工程は、base の値のまま。その番号を finishedOnDevice に入れる
  // spec.models は、読めた答えのモデルだけ（工程の順）。この関数は投げない
```

`makeGame` も `stageParsers` を使う。誤りの文と、受け付ける値の範囲は、1 字も変えない。

#### 15.2 素材の型と関数（順 4・順 5）

```ts
// lib/eve-game-own.ts（新しく作る。通信しない）
export type Sprite = {
  w: number; h: number       // hero と prize は 32×32、back は 64×36
  colors: string[]           // '#rrggbb'。15 色まで
  cells: string              // w×h 字。'0' は透明、'1'〜'f' は colors の番号（1 から）
}
export type OwnCue = 'take' | 'miss' | 'clear'
export type GameSound = { rate: 11025; pcm: string }   // 8 ビット・モノラル。base64。3 秒まで
export type GameOwn = {
  version: 1
  hero?: Sprite; prize?: Sprite; back?: Sprite
  color?: string             // '#rrggbb'
  events: string[]           // 出来事。6 行まで、1 行 40 字まで
  last?: string              // 最後のひとこと。40 字まで
  sounds: Partial<Record<OwnCue, GameSound>>
  rights: boolean            // 本人が「自分の物、または使ってよい物」と 1 回確かめた
}
export function makeSprite(pixels: Uint8ClampedArray, width: number, height: number, box: { w: number; h: number; cut: boolean }): Sprite
export async function readPicture(file: File, box: { w: number; h: number; cut: boolean }): Promise<Sprite>   // ブラウザだけ
export async function readSound(file: File): Promise<GameSound>                                               // ブラウザだけ
export function ownLines(text: string): string[]
export function ownLine(text: string): string | undefined
export function colorTones(hex: string): [string, string, string]
export function checkOwn(value: unknown): GameOwn        // 保存した物を読む時の検査。違えば Error('own_format')
export function likeNames(idea: string): string[]        // 2.3 の、今ある作品の名前
export function plainIdea(idea: string): string          // 名前を「ある作品」に替えた案
```

- **`makeSprite` の手順**: (1) 透ける点（不透明度 128 未満）は透明。(2) `cut` が `true` の時、四隅のうち 3 つ以上が互いに近い色（赤・緑・青の差の最大が 32 以下）なら、四隅から、つながった近い色を透明にする。(3) 残った点を囲む四角で切る。残りが全体の 2% に足りなければ、(2) を無かった事にする。(4) 縦横の比を保って、箱に入るいちばん大きい大きさにし、升ごとに色を平均する。升の半分以上が透明なら透明。(5) 赤・緑・青を、それぞれ 0・51・102・153・204・255 のいちばん近い数にし、多い順に 15 色を残す。ほかは、いちばん近い残った色にする。同じ数の時は、色の字の順。
- **写真のまま出さず、点の絵にする理由**: 作品の `game.html` は、画像の読み込みも止めている（`default-src 'none'`）。この決まりを変えずに、絵を SVG の四角として書ける。今ある画面の点の絵の見た目とも合う。写真の顔が、そのままの姿で人に渡る事も減る。
- **`ownLines`**: 改行と `。！？!?` で切り、前後の空白と、制御の字を消し、NFKC にそろえる。4 字より短い行は捨てる。40 字を超えたら 40 字で切る。同じ行は 1 つ。前から 6 行。**モデルも、抜き出しの部品も呼ばない。** 本人の言葉を、そのまま使う。
- **`colorTones`**: 色相はそのまま、あざやかさは 70% まで。1 つめは、白い字との比が 4.5 以上になる所まで明るさを 50% から 1% ずつ下げる。2 つめは 22%、3 つめは 12%。見本: `#3366cc` は `#3366cc`・`#162d5a`・`#0c1831`、`#ffff00` は `#797915`・`#5f5f11`・`#343409`、`#ffffff` は `#757575`・`#383838`・`#1f1f1f`（検算）。
- **`readSound`**: `AudioContext.decodeAudioData` で読み、モノラルにまとめ、11,025 Hz にし、頭の 3 秒を取り、いちばん大きい所を 0.8 にそろえる。3 つ入れても、base64 で約 132 KB。
- **`likeNames`**: 案の中の、`「」`・`『』`・`""` で囲まれた言葉と、`みたいな`・`のような`・`っぽい`・`風の` のすぐ前の、かたかな・漢字・英数字の続き（2 字以上）。見つけた名前は、モデルへ送る前に「ある作品」に替える。返ってきた題名・人物・集める物・選択肢に、その名前が入っていたら、形式が合わない時と同じに扱う。端末の中だけの作りは、もともと案の言葉を題名に使わない。

#### 15.3 作品の中身を作る関数の変え方（順 4・順 5）

```ts
// lib/eve-game-heart.ts（新しく作る。通信も保存もしない）
export type GameStage = { seed: number; pace: number }
export type GameExtra = { own?: GameOwn; sound: true; stages: GameStage[] }
export function gameStages(genre: Genre, spec: GameSpec, passing: readonly GameSpec[]): GameStage[]
  // 世界の 3 つの型: 今見ている spec.seed を 1 つめにし、残りの合格した案の種を passing の順に続ける（1〜3 個。同じ種は 1 つ）
  // ほか: 種は (spec.seed − 1 ＋ i×2371) % 9999 ＋ 1。リズムは速さも ((pace − 900 ＋ i×400) % 1501) ＋ 900。i は 0〜2

// lib/eve-game-preview.ts と lib/eve-game-world-view.ts（変える）
export function previewGame(genre, spec?, testId?, studio = false, extra?: GameExtra): string
export function worldPage(kind, spec?, testId?, studio = false, extra?: GameExtra): string
```

- `extra` が無い時、返す文字は今と 1 字も違わない。PC の橋（`scripts/eve-game/youtube.mjs`）と今ある試験は `extra` を渡さないので、変わらない。
- **`extra` を渡す所は 3 つだけ**: 作品の枠、隠した枠の自動の遊び、ZIP の `game.html`。`projectFiles` に、最後の引数 `extra?: GameExtra` を足す。今は、1 回作った文字を `preview.html`・`game.html`・YouTube の `starter/index.html` の 3 つに使う。`extra` がある時は、`game.html` だけを `extra` つきで作り、ほかの 2 つは `extra` なしで作る。
- 通信を止める札（`default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; …`）は、`extra` があっても変えない。絵は SVG の四角、音は Web Audio の数の並びで入れる。どちらも読み込みを起こさない。
- 本人の言葉は、`textContent` でだけ画面に置く。HTML として組み立てない。埋め込む JSON は、今と同じに `<` を `\u003c` に替える。

| 素材 | 世界の 3 つの型 | ほかの 4 つの型 |
| --- | --- | --- |
| `hero` | `id="courier"` の中身を替える（動きの目印なので、`id` は残す） | 背景の左下に立たせる |
| `prize` | クリアの場面に置く | `action` の ★ を替える。ほかは、クリアの画面に置く |
| `back` | 背景のいちばん奥に敷く（濃さ 45%） | 同じ |
| `color` | 空と海の 2 色（`colorTones` の 1・2 番目） | 背景の 3 色 |
| `events` | 場面の番号（`step`）が初めて増えた時に、上の小さい札に 1 行 | `n` が増えた時と、分かれ道の場面ごとに、下の 1 行に出す |
| `last` | クリアの札に、消えずに出す | クリアの言葉の下に 1 行 |
| 音 | 取った・失敗した・クリア | 同じ |

- **決まった音**（素材が無い時）: 押した 440 Hz・60 ミリ秒、取った 880 Hz・80 ミリ秒、失敗した 220 Hz・120 ミリ秒、クリア 523 → 784 Hz・240 ミリ秒。大きさは 0.08。置き場所は `lib/eve-game-sound.ts`。鳴らすのは、遊ぶ人が押した後だけ。画面の上に［音を消す］を置く。
- **次の面**: クリアの後、［もう一度］の隣に［つぎの面］を足す。［もう一度］は、今の言葉と場所のまま、先頭に残す（今ある自動の遊びが見ている）。世界の型では、`<nav>` の外（上の小さいボタンの列）に置く。3 つめの次は、1 つめに戻る。
- **世界の型で、面を替えた時の、枠と親の画面の合わせ方。** 親の画面（`components/eve-game.tsx`）は、今、1 つの `createWorld` の場面と 1 つの `saveKey` で、枠の中の位置を追っている。面が増えるので、次の形に替える。
  1. `worldPage` は、`extra.stages` の面ごとに `{ world, key }` を持つ。`key` は `saveKey(kind, { ...spec, seed: 面の seed })`。`spec` が無い時は、今のまま 1 つだけ。
  2. 面を替えたら、枠の中の位置を 0 に、保存した場所を「無し」に戻し、新しい `key` で `eveWorld: 'ready'` を送る。
  3. 親の画面は、`key` から場面の並びを引く対応表を、同じ `gameStages` から作る。位置と保存した場所も、`key` ごとに持つ。知らせの `key` で面を選ぶ。表に無い `key` は捨てる。
  4. 端末の保存の名前（`eve:world/2` の組）は、`key` が面ごとに違うので、そのまま使う。

#### 15.4 点検と、2 つの試験の関数（順 1・順 4・順 7）

```ts
export type ChoiceResult = { kind: 'end' | 'mid'; key: string }
export function choiceResults(genre: Genre, spec: GameSpec): ChoiceResult[] | null   // 選ぶ所が無い型は null
export function worldResults(nodes: readonly WorldNode[]): ChoiceResult[]              // 世界の場面から。choiceResults が中で使う
export function pathResults(rules: ReturnType<typeof gameRules>): ChoiceResult[]      // 分かれ道の 8 通りから。同じ
export function choiceOk(results: readonly ChoiceResult[] | null): boolean            // null は true。違う key が 2 つ以上で true
export function materialChanged(genre: Genre, a: { spec: GameSpec; own?: GameOwn }, b: { spec: GameSpec; own?: GameOwn }): boolean
export type GameCheckId = 'feel' | 'first' | 'retry' | 'sound' | 'fresh' | 'next' | 'words' | 'choice'
export type GameCheck = { id: GameCheckId; value: number | null; limit: number; ok: boolean }
export type GameDetail = { feelMs: number; retryMs: number; cues: string[] }          // ブラウザの自動の遊びが返す
export function gameChecks(genre: Genre, spec: GameSpec, extra: GameExtra, detail: GameDetail | null): GameCheck[]   // いつも 8 つ
export function checkScore(checks: readonly GameCheck[]): number                       // ok の数
export type GenreProbe = {                                                            // 3 章の 6 つの条件。どれも真なら合格
  rule: () => boolean        // 同じ入力で 2 回流して、同じ結果になる
  solvable: () => boolean    // 種 1〜9,999 の全部で解ける。種を使わない型は true
  starter: () => boolean     // 配信先 6 つの全部で、gameStarter か previewGame がコードを返す
  play: () => boolean        // クリア・失敗・やり直しを、決まった操作で流せる。失敗が無い型は、クリアとやり直し
  choice: () => boolean      // choiceOk(choiceResults(genre, spec))
  checks: () => boolean      // gameChecks が 8 つ返り、value が null なのは、選ぶ所が無い型の choice と、語を数えられない端末の words だけ
}
export type GenreMissing = keyof GenreProbe
export function genreProbe(genre: Genre): GenreProbe                                  // 今ある型から作る
export function genreGate(probe: GenreProbe): { ok: boolean; missing: GenreMissing[] }   // 投げた確かめは、偽とみなす
export type ChecksFile = { format: 'eve-game-checks/1'; target: Target; genre: Genre; selectedSeed: number; score: number; checks: GameCheck[] }
export function checksFile(target: Target, genre: Genre, spec: GameSpec, checks: readonly GameCheck[]): ChecksFile
```

**`choiceResults` の決め方。** 結末・得点・残る物を、次の字の組にする。

| 型 | 流し方 | 結果の種類（検算。種 1〜9,999 の全部） |
| --- | --- | ---: |
| `adventure` | 3 回の左右、8 通りを全部。`gameRules` の道と線から、結末の言葉 | 2 |
| `chain` | `createWorld` の全部の場面。落とした後の連鎖の数と、クリアの言葉 | 3 |
| `jump` | 同じ。外したか、登り切ったか | 2 |
| `rpg` | 同じ。クリアの場面に入る前の、船か橋か（`route`）。荷物の連鎖の数 | 5（途中の結果が 3、終わり方が 2） |
| `action`・`puzzle`・`rhythm` | 選ぶ所が無い | `null` |

**`worldResults` の `key` の作り方。** クリアでない場面 `n` から行ける場面を `m` とする。`m` がクリアなら、`{ kind: 'end', key: 'end:' + m.text + ':' + (m.outcome ?? '') + ':' + (n.route ?? '') }`。クリアでなく `m.outcome` があれば、`{ kind: 'mid', key: 'mid:' + m.outcome }`。同じ `key` は 1 つにする。この式で、種 1〜9,999 の全部（目標 5）を数えた（検算）。

探索の型は、クリアの場面が 1 つしか無い。だから「クリアの言葉」だけで比べると、全部同じに見える。**残る物（船で渡ったか、橋で渡ったか）まで比べる。**

**点検の数の出し方。** `feel`・`retry`・`sound` は、今ある自動の遊びの後に、隠した枠の中で測る（`verify` が受け取る `eveTest` の知らせに、`detail` を足す。ほかの知らせは変えない）。残りの 5 つは、画面を使わずに計算で出す。

| id | 出し方 | 見本の仕様で出る値 |
| --- | --- | --- |
| `feel` | 1 回目に押す前と後で、字・絵・押せるかの並びが変わるまでのミリ秒。同じ処理の中で変わらない時は、1,000 ミリ秒まで 10 ミリ秒ごとに見る | 測って出す |
| `first` | 初めて数が増えるまでに押す回数 × 1.5 秒 ＋ 決まった動きの時間（連鎖は 1 こまで 0.26 秒、ジャンプは 0.59 秒） | `action` 1.5、`puzzle` 3.0、`adventure` 1.5、`jump` 2.09、`rpg` 1.5、`rhythm` は速さの半分で 0.85、`chain` は種で変わり 3.78〜9.78（検算。9,999 通り） |
| `retry` | 失敗した場面から、また動ける場面までに押す回数。時間は `detail.retryMs` | 全部の型で 1 回 |
| `sound` | `detail.cues` の、違う名前の数 | 3 か 4 |
| `fresh` | 1 つめと 2 つめの面で、並び（種から出る場所・札の順・道・速さ）が違えば 1 | 1 |
| `next` | 次の面の数 | 2 |
| `words` | 始めの 1 画面の、決まりの文とボタンの、違う語の数（`Intl.Segmenter`）。使えない端末では `null` | 手元の計算では 7〜21 語 |
| `choice` | 違う結果の数。選ぶ所が無い型は `null` で `ok` は `true` | 上の表 |

- 正直に書く: 今の言葉のままだと、`words` は `adventure`（18）・`chain`（18）・`jump`（21）・`rpg`（16）の 4 つで、線の 12 を超える。これは「ここはまだ」と出る。線を上げて隠さない。文を短くするのは、順 4 の中で、今ある試験が見ている言葉を変えずにできる所だけを直す。
- **`checks.json` を書く所**: `components/eve-game.tsx` の `download` の中で、`playtest.json` を書く所の隣。設定が開いていて、点検の結果がある時だけ、`files['checks.json'] = JSON.stringify(checksFile(…), null, 2)` と書く。点検の結果は、`build` が選んだ案の `gameChecks` の答えを、画面の状態に持っておく。素材と本人の言葉は入れない。README の文は変えない。
- `playTrials` に、最後の引数 `score?: (kind, spec) => number` を足す。渡した時だけ、点検の届いた数が多い順に並べ、同じ数なら今の `rank` の順にする。渡さなければ、今の並びのまま。`score` は、`test` が合格した後に呼ぶ。`test` が返す物（`Promise<void>`）は変えない。画面の側の `verify` は、受け取った `detail` を、種（`spec.seed`）ごとの `Map<number, GameDetail>` に入れてから終わる。`score` は、その `Map` を読んで `checkScore(gameChecks(…))` を返す。

#### 15.5 作品の保存（順 6）

```ts
// lib/eve-game-works.ts（新しく作る。IndexedDB だけ）
// DB の名前 'eve-game-works-v1'、版 1。store 'works'、鍵は ['owner', 'id']。索引 'recent' は ['owner', 'updatedAt']
export type GameWork = {
  owner: string              // 利用者の印。無い時は 'browser'
  id: string
  revision: number           // 直すたびに 1 増える。読んだ時の数と違えば保存しない
  createdAt: number; updatedAt: number
  target: Target; genre: Genre; spec: GameSpec
  own?: GameOwn
  stages: GameStage[]
  autoPassed: boolean        // 今ある検査と、5 章の試験に通った
  checks: GameCheck[]
  plays: number              // 本人が最後まで遊んだ回数
  again: number              // 本人が［もう一度］か［つぎの面］を押した回数
  nextDay: boolean           // 作った次の日より後に、自分から開いた（端末の日付）
  show: boolean              // ［見せたい］
  testers: { count: number; again: number }   // 本人が手で入れる。0 ≤ again ≤ count ≤ 5
}
export async function saveWork(work: GameWork): Promise<'saved' | 'conflict'>
export async function listWorks(owner: string): Promise<GameWork[]>      // 新しい順
export async function removeWork(owner: string, id: string): Promise<void>
// lib/eve-game-heart.ts
export function gameState(work: GameWork): { state: 'prototype' | 'ready'; left: ('auto' | 'show' | 'testers')[] }
  // testers がそろうのは、count が testersMin 以上で、again が againMin 以上の時
export function setTesters(work: GameWork, count: number, again: number): GameWork   // 範囲の外は Error('testers_range')
// lib/eve-game-works.ts
export async function readWork(owner: string, id: string): Promise<GameWork | null>
export type KeptGame = { workId: string | null; game: string | null }   // 10 番の EveKept の 2 つの欄
export async function openKeptGame(owner: string, kept: KeptGame, heart: boolean): Promise<{ work: GameWork } | { target: Target; genre: Genre; spec: GameSpec } | null>
```

- 遊んだ数は、今の画面の中の枠から数える。世界の型は、今ある知らせ（`eveWorld: 'action'`）でクリアが分かる。ほかの 4 つの型は、`studio` が `true` の時だけ、`eveHeart: 'finish'` と `'again'` を親の画面へ知らせる。**保存したファイルには、この知らせを入れない。**
- 自動では消さない。本人が一覧で［消す］を押した時だけ消す。
- **初めに保存する時**は、自動の遊びに合格した後（今の `build` の `setBuilt(spec)` の所）。`id` は `crypto.randomUUID()`。その後は、遊んだ数・素材・「見せたい」・人数が変わるたびに、同じ `id` で保存する。別の配置に替えた時は、同じ作品の `spec` と `stages` を替え、「見せたい」と人数を 0 に戻す。
- **10 番（[初めての 1 回と、次の朝](../../docs/services/eve-first-morning-20270101.md)）への渡し方。** 10 番の `lib/eve-first-marks.ts` が main にある時だけ、10 番が決めた時（`download` の成功と、［もう一度遊ぶ］）に、`EveGameStudio` が次を呼ぶ。

```ts
await eveFirstKeep({
  owner, id: gameId, kind: 'game', title: spec.title, chatId: null, firstStep: null, stepsId: null,
  game: JSON.stringify({ format: 'eve-game/1', target, genre, title: spec.title, spec }),
  workId: heart && saved ? work.id : null,   // saved は、saveWork が 'saved' を返した事
})   // day・at・shownDays・closed は、10 番の決まりで入れる
```

  `gameId` は 10 番の「ゲームは作った番号」で、`work` がある時は `work.id` と同じ値にする。素材は渡さない。
- **残したゲームを開く。** 10 番の［遊ぶ］は、`openKeptGame` を呼ぶ。`heart` が真で、`workId` の作品が `eve-game-works-v1` にあれば、`{ work }` を返す（素材・面・「見せたい」が戻る）。無ければ、`kept.game` を `restoreEveSpec` で読む。読めなければ `null` を返し、10 番の `first-game-broken` の文を出す。モデルは呼ばない。`EveGameStudio` は、受け取った物を 10 番の `restored` で受ける。

#### 15.6 枠の見通しの関数（順 3）

```ts
// lib/eve-game-left.ts（新しく作る）
export type GameLeft = {
  neurons: number; jobs: number          // 本人の今日の残り（動いている仕事の取り置きを引いた後）
  allNeurons: number; allJobs: number    // 全体の今日の残り（同じ）
  reserve: number                        // 1 件の取り置き（今は 1,200）
  busy: boolean                          // 同時に動ける数が埋まっている
  resetsAt: number                       // 次の UTC 0 時
}
export function readGameLeft(value: unknown): GameLeft | null
export function gamesLeft(left: GameLeft, round: { neurons: number; jobs: number }): number
export function roundCost(rows: readonly { round: string; charged: number | null }[]): { neurons: number; jobs: 3; measured: boolean }
```

- 中継の `owner-usage` に、`detail: true` を渡した時だけ、欄を足して返す。**渡さない時の返事 `{ used, limit }` は、1 字も変えない**（今ある試験が、形を固定している）。
- Web の側は、`GET /api/noah/eve-chat?view=game-left` を足す。返事は `{ ownerScope, left: GameLeft | null }`。設定が閉・中継が古い・通信の失敗は、どれも `left: null`。

#### 16.2 工程を順に動かす部品（順 8）

```ts
// lib/eve-stage-run.ts（新しく作る。通信は、渡された ask だけ）
export type StageDef<T = unknown> = {
  id: string                                   // 仕事の中で 1 つの名前
  workload: 'extract' | 'classify' | 'synthesize' | 'plan' | 'reformat'
  prompt: (done: readonly unknown[], retry: boolean) => string
    // 送る文の全部。done は、前の工程の、検査に通った結果。retry が真の時の注意の文も、終わりの決まりの文も、ここで入れる
  accept: (reply: string, done: readonly unknown[]) => T   // 合わなければ throw。これが工程の合格条件
  correctable: (reply: string) => boolean      // 送り直してよい、形だけの間違いか
}
export type StageScope = { owner: string; job: string; variant: string }   // 例: { job: 'game', variant: 'steam/rpg' }
export type StageReceipt = { requestId: string; dispatchedModel: string; workerModel?: string }   // 今の GameResponse の 3 つの欄
export type StageMeter = { providerModel: string | null; usage: { inputTokens: number; outputTokens: number; neurons: number } | null; charged: number | null }
export type StageAnswer = string | { reply: string; inference: StageReceipt; meter?: StageMeter | null }
export type StageAsk = (model: string, content: string) => Promise<StageAnswer>
export type StageAttempt = { stage: string; index: number; model: string; valid: boolean; elapsedMs: number; receipt?: StageReceipt; meter?: StageMeter | null }
export type StageStep = { stage: string; index: number; total: number; model: string; completed: boolean; basis?: 'history' | 'retry' }
export function isModelRefusal(reply: string): boolean
export async function runStages(input: {
  scope: StageScope
  stages: readonly StageDef[]
  models: readonly string[]                    // 使ってよいモデル
  answers: readonly string[]                   // 済んだ工程の答え。再開の時に渡す。もう一度 accept で読む
  invalid?: { stage: string; model: string }   // 前の回に、形が合わずに止まった工程とモデル。その工程では、別のモデルから始め、送り直さない
  ask: StageAsk
  pick?: (stage: StageDef, candidates: readonly string[], baseline: string) => string | undefined   // 実績から選ぶ
  onInvalid: (value: { stage: string; model: string } | null) => void   // 形が合わなかった時と、それを消す時
  onAttempt: (attempt: StageAttempt) => void   // 1 回送るたびに 1 回
  onAccepted: (index: number, reply: string, model: string) => void     // 工程が合格した時
  progress?: (event: StageStep) => void
  errors: { noModel: string; refused: string; resume: string }          // 投げる誤りの文。accept の誤りは、そのまま投げる
}): Promise<unknown[]>                          // 工程の順の、accept の結果
```

### 理由の符号と、本人に見せる文（15.7。画面は、符号を出さず、文だけを出す。今ある文は変えない）

| 符号 | 意味 | 本人に見せる文 | 次の一手 |
| --- | --- | --- | --- |
| `choice_same` | 選んでも結果が同じ | `選んでも結果が変わらない所が見つかったので、作り直します。` | 自動で、次の配置の案へ。全部だめなら、今の「操作テストが通りません」の文 |
| `picture_type` | 絵の形か大きさが違う | `12 MB 以内の PNG・JPEG・WebP を選んでください。` | 別の絵 |
| `picture_blank` | 絵に何も残らない | `絵をうまく読み取れませんでした。はっきりした絵でもう一度どうぞ。` | 別の絵。作品は、そのまま遊べる |
| `sound_read` | 音を読めない | `この音は使えませんでした。今の音のままにしました。` | 別の音 |
| `rights_missing` | 確かめが無い | `自分の物か、使ってよい物の時だけ、印を付けてください。` | 印を付ける |
| `own_format` | 保存した素材が壊れている | `保存した素材を読めませんでした。作品は、素材なしで遊べます。` | 素材を選び直す |
| `left_none` | 始める前に、1 本ぶんに足りない | `今日のモデルの分は、あと 1 本に足りません。この端末の中だけで作ります。朝 9 時に戻ります。` | 同じボタンで、端末の中だけで作る |
| `left_short` | 途中で足りなくなった | `残りの {n} つの工程は、この端末の決まりで仕上げました。` | 遊ぶ。［モデルで作り直す］は、`gamesLeft` が 1 以上に戻った時にだけ出す。押すと、残しておいた `checkpoint` で、残りの工程から続ける（順 3） |
| `left_busy` | ほかの仕事が 2 件動いている | `ほかの仕事が終わると始められます。この端末の中だけなら、今すぐ作れます。` | 待つか、端末で作る |
| `work_conflict` | 別のタブで直した | `別の画面で変わっています。新しい方を開きました。` | 開き直した物で続ける |
| `work_store` | 保存できない | `この端末に保存できませんでした。この画面を閉じると消えます。` | ZIP で保存 |
| `testers_range` | 人数が範囲の外 | `人数は 5 人まで、「もう一回」は人数までです。` | 直す |

### 画面の文（15.8）

制作の画面は、今は日本語だけである（`components/eve-game.tsx` の終わりの注記。入口のボタンだけ 6 言語）。だから、足す文も、`lib/eve-game-heart.ts` の `EVE_GAME_TEXT`（キーと日本語の文の組）に 1 か所でまとめる。`lib/noah-i18n-*.ts` には、今は足さない。制作の画面を 6 言語にする時に、このまとまりを移す。

| キー | 文 |
| --- | --- |
| `own.title` | `自分の物にする（どれも 1 回押すだけ）` |
| `own.hero`・`own.prize`・`own.back` | `主人公を自分の絵にする`・`集める物を自分の絵にする`・`背景を自分の絵にする` |
| `own.color`・`own.events`・`own.last`・`own.sound` | `世界の色を変える`・`思い出を 1〜6 行入れる`・`最後のひとことを書く`・`音を入れる` |
| `own.rights` | `自分の物、または使ってよい物です` |
| `own.pc` | `PC で作る配信先ごとの物には、まだ絵・言葉・音は入りません。` |
| `own.more` | `もっと` |
| `left.count` | `今日は、あと {n} 本作れます（1 本で 3 回、モデルを使います）。` |
| `left.after`・`left.remake` | `{n} 本目からは、端末の中だけで作ります。`・`モデルで作り直す` |
| `model.chosen`・`model.sent`・`model.named`・`model.unnamed` | `選んだ`・`送った`・`相手が名乗った`・`相手は名乗らない` |
| `state.prototype`・`state.ready` | `動く試作`・`出してよい` |
| `state.left` | `あと: {list}`（`自動の試験`・`あなたの「見せたい」`・`もう一回の人`） |
| `checks.title`・`checks.item` | `ここはまだ`・`{name}: 今 {value}、目安 {limit}` |
| `show.thanks`・`show.ask`・`show.yes`・`show.later` | `遊んでくれて、ありがとう。`・`これ、誰かに見せたい？`・`見せたい`・`まだ` |
| `show.has`・`show.without` | `この中には、あなたの絵・言葉・音が入っています。`・`素材を入れずに作る` |
| `show.save`・`show.share` | `1 つのファイルで保存`・`渡す相手を選ぶ` |
| `testers.count`・`testers.again` | `遊んだ人`・`もう一回の人` |
| `works.title`・`works.open`・`works.remove` | `前に作った物`・`続きを遊ぶ`・`消す` |
| `sound.off`・`sound.on`・`stage.next` | `音を消す`・`音を出す`・`つぎの面` |
| `pc.permission` | `この許可は、PC でビルドする時だけ要ります。` |

### 保存と形の名前

- ブラウザの保存: IndexedDB `eve-game-works-v1`（版 1。store `works`、鍵は `['owner', 'id']`。索引 `recent` は `['owner', 'updatedAt']`）。`localStorage` の `rock-eve-game-cost-v1`（時刻と `charged` の合計だけを 40 本ぶんまで）と `rock-eve-stage-selection-v1`（ほかの仕事の実績。文の中身は書かない）。今ある `rock-eve-game-selection-v1` は、ゲームのまま使う。
- ZIP: `inference.json` の形の名前は `eve-game-inference/2`。`own/own.json` を 1 つ足す。`eve-game.json` の形は変えない。

## 決めた事（設計書の 10 章。理由と、変える所は、設計書にある）

| 番号 | 問い | 決め |
| ---: | --- | --- |
| 1 | 「出してよい」の線 | 試しの 5 人のうち 3 人の「もう一回」 |
| 2 | 取り置き 1,200 を見直すか | 実測を 20 本ぶんためてから、数を本人に見せる。それまで変えない |
| 3 | ローカルネットワークの許可 | 制作の画面が 1 行で知らせる。本人には聞かない |
| 4 | 気持ちを送る口 | 作らない。本人が人数を手で入れる |
| 5 | 途中で枠が足りない時 | 止めずに、残りを端末の中の決まりで仕上げる |
| 6 | 本人の文から、出来事をどう作るか | 本人の言葉を、そのまま 1 行ずつ置く。モデルを呼ばない |
| 7 | 絵をどう入れるか | 点の絵に直して、SVG の四角で描く |
| 8 | 素材を、配信先ごとの PC のビルドに入れるか | 入れない。画面にそう書く |
| 9 | 新しい設定を作るか | `EVE_GAME_HEART` を 1 つ。閉じたまま入れる |
| 10 | 使った量の記録を、どこに足すか | 返事の `inference` の隣の `meter` と、`owner-usage` の `detail: true` |
| 11 | 今ある作品の名前の一覧を持つか | 持たない。書き方の手がかりだけで見つける |
| 12 | モデルに修正案を出させるか | 今回は出させない |
| 13 | 工程ごとにモデルを動かす部品を、次に何で使うか | 話のメモから、決まった事・担当・期限の表を作る 2 工程 |
| 14 | 「もう一回」を、何で数えるか | 自分から押した人か、もう一回遊びたいと本人に言った人。遊んだ人が 3 人以上で、もう一回の人が 3 人以上の時にそろう |
| 15 | 素材を、ZIP のどこに入れるか | `game.html` と `own/own.json` だけ。`preview.html` と `starter/` には入れない |
| 16 | 残したゲームを、どの保存から開くか | この文書の `eve-game-works-v1` に作品があれば、それ。無ければ、10 番の `kept.game` |
| 17 | 本番での iOS と Switch の 1 本ずつを、どこまでこの設計に入れるか | 順 9 に入れる。iOS はシミュレーターまで、Switch はソースまで |
| 18 | 素材を ZIP に入れるかを、本人に選ばせるか | 選ばせない。いつも入れて、1 行で知らせる |

**本人にしかできない事**は、この設計を進める間は無い。使う時に本人がする事は、設定を開ける事と、遊ぶ事と、見せる相手を選ぶ事だけである。配信先に出す時の 1 回は、8 章の表。

## やらない事（設計書の 13 章）

- 各ストアへの提出・署名・契約・支払いをしない。
- モデルの返事を、コードとして実行しない（今のまま）。
- モデルに、不具合の修正案を出させない（7.3）。
- 遊んだ人の名前・端末・遊んだ記録を集めない。気持ちを送る口も作らない。
- 本人の素材から作った言葉・絵・音を、クラウドへも、PC の橋へも送らない。
- 「稼げる」を画面と広告に書かない。
- 新しいページを作らない。新しいモードを増やさない。
- 取り置き 1,200 と、1 日 2,400 の数を変えない。引き方（呼ぶ前に上限ぶんを引く）も、この設計では変えない。

## 終わりの条件

- [ ] 順 1〜順 9 の「終わりの条件」が、全部そろう。
- [ ] 試験 H1〜H33（33 個）が、期待どおりになる。
- [ ] 冒頭の Jev の合格条件を全部満たす: 自動の試験に通っただけの作品に「出してよい」と表示した数 0。どの選択をしても結末が同じ作品の数 0。提供者が名乗っていないモデルの名前を「動いたモデル」と表示した数 0。本人の素材を、本人の操作なしに ZIP の外や端末の外へ出した数 0。始めた後に、枠が足りずに止まった制作の数 0。今ある作品の名前・人物・絵・音・面の並びを、そのまま使った数 0。
- [ ] 今ある試験が、書き換えなしで全部通る。`npm run verify` が通る。
- [ ] 画面は、390 px と 1280 px の幅で、はみ出し 0、44 px より小さい押す所 0（H23）。
- [ ] `EVE_GAME_HEART` は閉のまま。開けるのは本人。閉の時、`game.html` と ZIP の中身が今と 1 字も違わない（`inference.json`・進み具合の番号・`choice_same` の文・モデルの折りたたみの言い方は除く。「戻し方」の表。H18）。

## 記録（順が終わるたびに足す）

- `CHANGELOG.md` の先頭に 1 行。
- [作業票の一覧](00-index.md)の 482 の行に、✅ と PR 番号（全部の順が終わった時）。
- [Eve の記録](../../docs/products/eve.md)の「新しい記録」の先頭に、日付付きで 1 件。
- 決定が動いた時は、`docs/structure/07-decisions-from-minutes.md` の 1 行と、年表の 1 点（`AGENTS.md` §3）。
- 次の 4 つは、数がたまった時にする（設計書の 3 章・7.2・7.3・10 章）。

| いつ | する事 |
| --- | --- |
| 実測が 20 本ぶんたまった時 | `usage`・`charged`・取り置きの 3 つを並べた表を、この票の下の「実測の記録」に書き、本人に見せる。それまで取り置き 1,200 と 1 日 2,400 は変えない |
| `Eve-Builds` に残った知らない不具合が 10 件たまった時 | 一覧にし、人の規則で直せた割合を、この票に書く。半分に届かない時だけ、Claude が設計を 1 本書く |
| 素材を入れた作品が 20 本たまった時 | `choice` と `fresh` の届き方を見て、最初に足す型の案を出す。本人が選ぶ |
| 素材入りの作品を PC でビルドした回数が 10 回になった時 | 作業票を 1 枚書く |

### 順 9 の記録（配信先ごとに 1 行）

| 配信先 | 3 工程が合格した `inference.json` | 確かめた所 |
| --- | --- | --- |
| iOS | まだ無い | シミュレーターの中で起動してクリアまで: まだ無い |
| Switch | まだ無い | ソースだけ。ビルドと実機は未確認 |

### 実測の記録

まだ無い。
