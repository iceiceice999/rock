# 478 — 学習と試験の台帳

学習 1 回ごとに記録票を 1 枚残す。試験が「まだ見ていない」か「もう見た」かを 1 つの台帳で管理する。おかしい点や線は、検査の道具が落とす。

作成: 2027-01-01（Claude。2027-01-02 仕上げ）。実装する人: Codex。状態: **未着手。コードは無い。`data/eve-training/` もまだ無い。**

設計書（正本）: [学習と試験の台帳](../../docs/services/eve-training-ledger-20270101.md)。入口: [穴の地図](../../docs/services/eve-design-gaps-20270101.md)の 8 番。運用の手順なので、04 の書式の 1 枚は作らない。

**設定は閉じたまま作る。開けるのは本人。** この票は設定を足さない。製品の動き・画面・D1・本番の重みは変えない。

下の「○ 章」は、設計書の章の番号である。この票と設計書が食い違う時は、設計書が正。食い違いは PR の本文に書く。

## 何を作るか

学習 1 回ごとに、何ができるようになったか・いくらかかったか・採るか捨てるかを 1 枚の記録票に残す。試験ごとに、まだ見ていない試験か、もう見た試験かを 1 つの台帳で管理し、点や線の付け方がおかしい時は検査の道具が落とす。減らす手間は「確かめる」（点が本物かを本人が聞き直す）と「探す」（前の学習の結果がどこにあるか）で、本人が同じ事を聞き直した回数と、記録票の無い学習の数で測る（どちらも 0 が目標）。

## 先に読む物

1. [AGENTS.md](../../AGENTS.md)、[中国語ルールブック](../中国語ルールブック.md)、[Eve 開発・設計ルールブック](../../docs/services/eve-design-rulebook.md)。
2. 設計書の冒頭（10 項目）→ 0 章（今の状態）→ 1 章（名前の決まり）→ 11 章（作る順）。
3. 順 1 は、2 章・3 章・4 章・5 章・10 章。順 2 は 4.2。順 3 は 0.1・2.3・11.1。順 4 は、11 章の「4 のくわしい手順」・3.1・4 章（件数の数え直し）・4.2・6 章。順 5 は 4 章・4.2・5 章。
4. どの順でも、12 章（決めた事）と 13 章（やらない事）。

## 先に要る物

- 順 1〜3 は、ほかの作業票を待たない。秘密の形の式 `scripts/recovery/private-patterns.json` がまだ無ければ、順 1 が作る。ただし、順 3 のうち、本番の 2 本の重みの照合値を実物で確かめる所（11.1）は、本人の機械の上で、Codex が行う（重みの置き場が、本人の機械の中にあるため。本人の操作は要らない）。
- 順 4 は、[作業票 479](479-recovery-without-one-mac.md)の順 2（非公開の置き場への切り替え）の後にする。本人の機械の上で行う。残り物の回収をするのは、この順 4 だけである。
- 順 5 の後に、次の比較（6 章）と次の学習へ進める。それには [作業票 472（検算）](472-jev-recompute.md)も要る。この票では、比べも学習もしない。

## 学習に進む条件（この台帳のいちばん大事な決まり。3 章）

学習を始める前に、次の 3 つの問いに、この順で答える。答えは記録票の `before` に書く。

1. **それは、コードで必ず決まる事か。** 決まる事は学習させない。コードで解く。
2. **学習しない版で、線に届くか。** 「学習しない版」は、同じ土台に出す形と見本を見せ、状態の計算をコードに任せた物。届くなら学習しない。
3. **残った誤りは、どんな型か。** 学習させるのは残った型だけ。直したかは、別の文型で作った試験で確かめる。

機械が確かめる手順は次のとおり。

1. 学習の前に、記録票を途中まで作る。要る欄は `schema`・`runId`・`name`・`purpose`・`before`（`gate` を含む）・`base` だけである。
2. `npm run eve:training:check -- --gate=data/eve-training/runs/<runId>.json` を動かす。調べるのは、検査 18 と、要る欄の形と、検査 13 だけである。
3. 終わりの番号が 0 の時だけ、本人に GPU を借りる承認を聞く。0 でない時は聞かない。本人に、条件の足りない学習の承認をさせない。
4. 学習しない版は、手元の機械で測る。測るために GPU を借りない。手元で動かない土台は、`baselinePassed` が `null` のままで、先へ進まない。
5. 0 で終わった記録票に、学習の後で残りの欄を書き足す。`gate` は後から直さない。この途中の記録票は、学習が終わるまで main に入れず、作業の branch に置く。

次に作る教材には、作る時に、全部の行へ `meaning` を書く。この条件の前に、手元で `overlapCounts` を動かし、重なりが 3 つとも 0 である事を見る（4.2）。

**GPU を借りる承認は、その依頼の時だけの物である。この設計からは頼まない。** 前の承認を使い回さない。

## やる事（設計書 11 章の順。1 つが 1 つの PR）

各順の「変えるファイル」「通す試験」「確かめの命令」「終わりの条件」は、設計書 11 章の表の字のままである。下の ＋ は、その順で新しく作る物を表す。

どの順でも、PR の前に `npm run verify` を通す。試験のファイルを全部動かす時は `node --test tests/eve-training-*.test.mjs` である。本物のデータを読む試験は T24 である。これが入っているので、`npm test`（`verify` の中）が、いつも台帳を調べる。`verify` の並びは変えない。

### 順 1 — 検査の道具と、試験の台帳

**変えるファイル**

- ＋`scripts/eve-training-check.mjs`
- ＋`data/eve-training/tests.json`（4 章の表の全部の行。件数は表のまま）
- ＋`tests/eve-training-check.test.mjs`
- `package.json`（`eve:training:check`）
- まだ無い時だけ ＋`scripts/recovery/private-patterns.json`

**足す型と関数**

- 関数: `readRun(value): TrainingRun`、`readLedger(value): TestLedger`、`checkRun(run, ledger, fileName): Problem[]`、`checkLedger(ledger): Problem[]`、`checkGate(run, ledger): Problem[]`、`checkAll(dir): Problem[]`。
- `Problem` は `{ code, where, message, level: 'error' | 'warn' }`。
- 型 `TrainingRun`・`TestLedger`・`LedgerTest` は、下の「守る名前と形」のとおり。
- 定数: `MAX_TEXT`（400）、`MAX_LINE_USES`（3）、`MIN_WEIGHT_PLACES`（2）。

**やる事**

1. `tests.json` を作る。`schema` は `eve-training-tests/1`。1 つの試験に 1 行。問いの文は入れない。行と値は、下の「台帳に最初に入れる行」と「`tests.json` に書く値」のとおり。
2. 件数は、下の表の数のまま入れる。手元の束で数え直すのは、順 4 である。
3. `scripts/eve-training-check.mjs` を作る。下の検査 1〜18 を全部入れる。1 つで止めず、全部を並べる。`error` が 1 つでもあれば、終わりの番号を 1 にする。通信も、書き込みもしない。
4. 出す文は、下の検査の表のとおり。`<所>` には `runId` と欄の名前（台帳の時は試験の `id`）を入れる。本人の画面には出さない。
5. `--gate=<記録票>` の道を作る。上の「学習に進む条件」の 1 と 2 のとおりにする。
6. 境界を作る: 記録票が 0 枚なら、台帳だけを調べて通る。台帳が無い時は `et_schema` で落とす。JSON として読めないファイルは、そのファイルだけを `et_schema` にして、ほかを続ける。
7. 検査 18 で `checkTest` の `state` を見るのは、`--gate` の時だけにする。ほかの条件は、いつも調べる。
8. `package.json` に `eve:training:check` を足す。
9. 検査 13 は `scripts/recovery/private-patterns.json` を読む。無ければ、[失っても戻せる](../../docs/products/recovery/design-20270101.md)の 3.1 の全文を、同じ名前・同じ中身で作る。あれば、足さずに使う。
10. 試験を書く。架空の記録票と台帳は、試験のファイルの中で作り、1 つの欄だけを変えて使う。採れる時の組（線のある点が合格し、その試験の重なりが 3 つとも 0 で、0 の数がそろい、下がりが上限の中で、`by` が「本人」）も 1 つ作り、`error` が 0 である事を T2 の中で確かめる。
11. 試験の中の役割は、`runId` の 2 つ目の部分で見分ける（`design`・`extract`・`change`・`survey`・`choice`）。土台の部分には、英小文字・数字・点だけを使う（例 `0.8b`）。

**通す試験**: T1〜T24・T26〜T29

**確かめの命令**

```sh
npm run eve:training:check
node --test tests/eve-training-check.test.mjs
```

**終わりの条件**: `npm run eve:training:check` の終わりの番号が 0。

### 順 2 — 重なりを調べる道具

**変えるファイル**

- ＋`scripts/eve-training-overlap.mjs`
- ＋`tests/eve-training-overlap.test.mjs`

**足す型と関数**

- `overlapCounts(train: string[], exam: { text: string; meaning: string | null }[], trainMeanings: string[]): { exact: number; normalized: number; meaning: number | null }`
- 呼び方: `node scripts/eve-training-overlap.mjs --train=<教材.jsonl> --exam=<試験.jsonl>`

**やる事**

1. 文字の一致は、前後の空白だけを取って比べる。
2. 正規化した文の一致は、`toolkits/eve-phone/gen.mjs` の `plain` と同じにする（NFKC、小文字、空白を全部取る）。その後、句読点も取る。
3. 意味の指紋の一致は、「言語・操作・対象の番号・仕事の種類」を `|` でつないだ字を比べる。教材と試験を作る道具が、行ごとに `meaning` の欄に書く。欄が 1 行でも無い教材か試験では `null`（調べていない）を返す。`null` は 0 ではない（下の「重なりの `null`」）。
4. 出すのは 3 つの件数だけにする。問いの文は、画面にもファイルにも出さない。
5. この順は、架空の教材と試験で終える。本物の件数を台帳に入れるのは、順 4 である。

**通す試験**: T25

**確かめの命令**

```sh
node --test tests/eve-training-overlap.test.mjs
```

**終わりの条件**: 架空の教材と試験で、3 つの件数だけが出る。問いの文は出ない。

### 順 3 — 今までの学習の記録票

**変えるファイル**

- ＋`data/eve-training/runs/*.json`。本番の 2 本、教材 A・B の 12 本、9B と 27B、採否の 5 択、調査票、4B の試し

**足す型と関数**: 無い（順 1 の型を使う）。

**やる事**

1. 記録票を作る対象は、本番の 2 本、教材 A・B の 12 本、9B と 27B、採否の 5 択、調査票、4B の試しである。
2. 値は、記録から写す。記録に無い欄は `null` にする。**数字を作らない。** `runId` の日付が 2027-01-02 より前の記録は、`before.gate` を `null` にしてよい。
3. 学習の道具の値は、次の所から写す: `base.weightsSha256` は `manifest.json` の `base_weights_sha256`。`data[].sha256` は `data_sha256.train`。`spec.batch`・`spec.learningRate` は `batch`・`lr`。
4. `best` を使った学習は、`spec.select` を `validation-loss` にし、`selectedAt` は記録の `valid <歩> <損失>` がいちばん小さい歩にする。
5. `scores[]` は、`eval.mjs` の結果の `sum` を、言語ごとに 1 行（`slice`）と、全部の和の 1 行にする。
6. `errors[]` は、`wrong` を型に分けた件数だけを書く。問いと答えの文は写さない。`manifest.json` の `base` と `data`（機械の中の道）は写さない。
7. 本番の 2 本（設計の札・抜き出し）の `decision` は、11.1 のとおりにする: `adopt` は `trial`、`by` は「本人」、`reason` は「公開は承認済み。線を決める用の試験は、まだ」。`publicApproval` は `{ "date": "2026-12-31", "scope": "一般公開" }`。
8. 検査の 15 は `trial` にも当たる。だから、**本番の 2 枚の `weights` だけは、`null` や推測で済ませず、実物で確かめて書く**（設計書 11.1）。下の ① から ④ の順で確かめる。
   - ① 本番の `/eve-local/` から 2 本を受け取り、大きさと SHA-256 を、名札（まだ無ければ `lib/eve-in-browser.ts` の値）と合わせる。合えば、`where` の 1 つ目を `site` とする。
   - ② 公開の時に使う、承認済みの部品の置き場（本人の機械の中。Git の外）の 2 本も、同じに合わせる。合えば、2 つ目を `owner-machine` とする。無ければ、① で受け取って合わせた物を、そこへ置く。
   - ③ 2 つとも合った時だけ、`verifiedLocally` を `true` にする。場所の道の名前は書かない。
   - ④ どちらかが合わない時は、記録票を作らず、食い違いを PR に書く。`adopt` を替えて検査を通す事はしない。
9. 本番の 2 本の `zeroCounts` は、測るまで空にしてよい（検査の 8 は、`trial` では、1 以上の時だけ落とす）。画面の表示（設計の札は今のまま、抜き出しは「お試し」）は変えない。学習は本人の機械で行ったので、`machine.where` は `owner-machine`、`cost.unit` は `none`、`approval` と `stoppedConfirmed` は `null` でよい。
10. 4B の試し（`toolkits/eve-model/recovered-20261229/`）は 1 枚作り、採否を「研究用」にする。本番の 2 本の学習の結果と手書き 36 問は、[PR #578](https://github.com/iceiceice999/rock/pull/578) から 2 枚に写す。

**通す試験**: 新しい試験は無い。順 1 の、本物のデータを読む試験が通ったまま

**確かめの命令**

```sh
npm run eve:training:check
```

**終わりの条件**: 本番の 2 本の重みは、実物で確かめた値がある（11.1）。ほかの、記録に無い欄は `null`。**数字を作らない**

### 順 4 — 本人の機械にだけある物を、非公開の置き場へ。続けて、件数の数え直し、重なりの数、教材 A 対 B の結論、日本語の禁止の見落としの数え直し

Codex が、本人の機械の上で行う。本人の操作は要らない。本人には聞かない。

**変えるファイル**

- 非公開の置き場の控え（`kind: "training"`）と `missing.md`
- `data/eve-training/tests.json`（`count`・`sha256`・`overlap`）
- 記録票 2 枚の `decision.reason` と `zeroCounts`
- 設計書の 6 章の表（11 方式の当てはめ）

**足す型と関数**: 無い。[作業票 479](479-recovery-without-one-mac.md)の `seal.py` を使う。

**やる事**

1. 集める物は、全成績の `q4-all.json`、調査票と採否の 5 択の束、次の試験の作業フォルダ、11 方式の設計書、線と選ぶ事に使う試験の問いと正解（`design-ja-48`・`change-order-90`・`change-applied-42`）である。
2. 土台の重み（もう一度受け取れる物）、途中の保存、ログの中の生の回答は入れない。ログは、件数と時刻だけを残した写しを入れる。
3. `seal.py` に、次の形で渡す。1 つの控えの上限（元の大きさ 256 MiB。候補）を超える時は、種類ごとに分ける。

```text
--in <フォルダ> --kind training --count <ファイルの数> --from <いちばん古い日> --to <いちばん新しい日> --products eve --store <非公開の置き場の写し>
```

4. 見つからない物は、名前だけを、非公開の置き場の `missing.md` に書く。本人には聞かない。
5. 公開の側には、「入れた控えの数」と「見つからない物の数」だけを、再開の記録に書く。
6. `q4-all.json` から、抜き打ち 48 問・言語別・狙った型の A 対 B を出し、結論を 1 行で、教材 A と教材 B の 2 枚の記録票の `decision.reason` に書く。ファイルが見つからない時は「全成績が見つからないので、比べられない」と書いて終わる。
7. どちらの時も、結論が変わるまで、0.8B の土台は「教材 A・最後の保存」にする。
8. `design-ja-48` で、日本語の依頼の禁止の見落とし（`missed-ban-ja`）を数え直し、`zeroCounts` に書く。
9. 11 方式の設計書を読み、設計書 6 章の前半・後半のどこに当たるかを、その表に足す。当たらない方式は加えず、名前と理由を 1 行で残す。
10. 件数を、手元の束で数え直す。合わない時は、数えた数を `count` に書き、前の数と違う事を `note` に書く。束が見つからない時は、台帳の表の数のまま、`note` に「束が手元に無い」と書く。
11. 手元にある教材と試験の組に、順 2 の道具を動かし、件数を `tests.json` の `overlap` と `independentOf` に入れる。手元の束の照合値は `sha256` に入れる。入るのは、文字と正規化の 2 つの件数である。意味の件数は `null` のままにする。

**通す試験**: 新しい試験は無い。順 1 の、本物のデータを読む試験が通ったまま（設計書の表の「同じ」）

**確かめの命令**

```sh
npm run eve:training:check
node scripts/eve-training-overlap.mjs --train=<教材> --exam=<試験>
```

**終わりの条件**: 控えが目録にあり、1 回戻して照合値が合う。手元にある教材と試験の組は、文字と正規化の 2 つの件数が台帳に入る。意味の件数は `null` のまま。

### 順 5 — 線を決める用の、新しい試験 3 つ

**変えるファイル**

- 問いは非公開の置き場へ。公開の側は、`data/eve-training/tests.json` の 3 行だけ（`design-line`・`change-line`・`extract-line`）

**足す型と関数**: 無い。

**やる事**

1. 3 つの試験を作る。`design-line` は英 60・中 60・日 30（候補）。`change-line` は操作ごとに 12 問以上で、`CLEAR` を含む。`extract-line` は 60 行以上（どれも候補）。
2. 学習に使った文型は、問いに使わない。問いの全部の行に、作る時に `meaning` を書く。教材との重なりを、順 2 の道具で調べる。今ある教材との重なりは、文字 0・正規化 0 にする。意味は、今ある教材に欄が無いので `null` で、`note` に「今ある教材に意味の欄が無いので、調べていない」と書く。
3. 問いと正解の文は、公開のリポジトリと公開の置き場に置かない。非公開の置き場に、暗号にして置く。
4. 台帳の 3 行は、`planned` から `unseen` に変え、`count`・`languages`・`sha256`・`overlap` を書く。

**通す試験**: 新しい試験は無い。順 1 の、本物のデータを読む試験が通ったまま（設計書の表の「同じ」）

**確かめの命令**（順 4 と同じ 2 つ）

```sh
npm run eve:training:check
node scripts/eve-training-overlap.mjs --train=<教材> --exam=<試験>
```

**終わりの条件**: `state` が `unseen`。問いの全部の行に `meaning` がある。今ある教材との重なりは、文字 0・正規化 0。意味は `null` で、`note` に「今ある教材に意味の欄が無いので、調べていない」とある。

## 守る名前と形

**12 本で同じにした決まり**

- 設定は、閉じたまま main に入れる。開けるのは本人。
- migration は、足すだけ。番号は設計書で決めない。PR を出す時の、main の次の番号を付ける。`drizzle/` と `drizzle-main/` の両方に、同じ中身で置く。（この票は migration を足さない。）
- 型 `KeptLine`（依頼の何文目かと、その文の原文）と、関数 `phoneSentences`（依頼を文に分ける）は、今ある `lib/eve-phone.ts` に 1 つだけ置く。先に入る PR が足し、後の PR は足さずに使う。（この票は使わない。）
- [質問の表](../../docs/noah/legal-questions.md)に足す問いは、番号を決めない。足す時の、最後の次の番号を付ける。
- 新しいページは作らない。今ある画面の、使う場所に足す。
- 試験の番号の記号は、設計書ごとに 1 字（E・V・S・C・N・Y・P・T・R・F・M・H）。作る順は、どの設計書も「順 1、順 2…」と呼ぶ。試験は、全部、作る順のどれかに入っている。（この票の記号は T。）
- 画面の文は、その画面が今使っている辞書に置く（多くは `lib/noah-i18n-*.ts` で、キーは日本語の文そのもの）。置き場所は、各設計書の「文の一覧」に書いてある。（この票は画面の文を足さない。）

**置き場所と名前**

- 記録票は `data/eve-training/runs/<runId>.json`。`runId` は「日付-役割-土台-連番」（例 `20270101-survey-9b-1`）。
- 試験の台帳は `data/eve-training/tests.json`。
- 丸数字（①〜⑪）は役割の番号にだけ使い、必ず役割の名前を付ける。指示書の番号は「指示書 01」のように書く。学習した 1 本は「役割・土台・教材・保存の選び方」の 4 つで呼ぶ。点には必ず「何を測った点か」を付ける。
- 記録票と台帳には、教材の本文、試験の問いの文、利用者の記録を入れない。`purpose.ownerWords` は、本人の言葉の要約だけにする。

**型（記録票。設計書 2.1）**

```ts
// scripts/eve-training-check.mjs が読む形。知らない欄があれば落とす。
type TrainingRun = {
  schema: 'eve-training-run/1';
  runId: string;                  // ファイルの名前と同じ。<YYYYMMDD>-<役割>-<土台>-<連番>
  name: string;                   // 1 章の呼び名
  purpose: {
    can: string;                  // できるようになる事。仕事の言葉で 1 文
    cannotYet: string;            // まだできない事。無ければ「見つかっていない」
    show: string;                 // 動く物で見せる方法。無ければ「無い」
    ownerWords: string;           // 本人の言葉の要約だけ
  };
  before: {
    codeFirst: string;            // 3 章の問い 1 の答え
    noTrainBaseline: { what: string; score: number | null; of: number | null; note: string }; // 問い 2 の答え
    gate: {
      decidedByCode: boolean;     // 問い 1。コードで必ず決まるなら true。true なら学習しない
      baselineTest: string | null;     // 問い 2 で使った、台帳の試験の id。use が line の物
      baselinePassed: boolean | null;  // 学習しない版が、線に届いたか。測っていなければ null
      remaining: { kind: string; count: number }[]; // 問い 3。残った誤りの型と件数
      checkTest: string | null;   // 残った型を直したかを確かめる、別の文型の試験の id
    } | null;                     // null は、2027-01-02 より前の学習を写す時だけ
  };
  base: { repo: string; revision: string; weightsSha256: string | null; uncensored: boolean };
  data: {
    name: string; count: number | null; validation: number | null;
    sha256: string | null;        // train.py の manifest.json の data_sha256.train
    madeBy: string;
    containsUserRecords: boolean;
    learningBatch: string | null; // 利用者の記録を使った時だけ。eve_learning_batches の束の番号
  }[];
  spec: {
    updates: number | null; batch: number | null; learningRate: number | null;
    select: 'validation-loss' | 'final' | `test:${string}` | 'unknown'; // unknown は、昔の記録を写す時だけ
    selectedAt: number | null;    // 選んだ歩
    other: string;
  };
  machine: { gpu: string | null; where: 'owner-machine' | 'rental' | 'unknown'; peakMemoryGiB: number | null; minutes: number | null };
  cost: {
    unit: 'credits' | 'yen' | 'none';  // none は、本人の機械で、払う額が無い時
    pricePerHour: number | null; spent: number | null; cap: number | null;
    approval: { date: string; scope: string } | null;
    stoppedConfirmed: boolean | null;
  };
  scores: {
    test: string; testVersion: number; slice: string;
    measure: 'works' | 'labels' | 'operation' | 'rows' | 'form' | 'other';
    measures: string;
    before: number | null; after: number; of: number;
    line: number | null;          // 合格に要る数。台帳の線から計算した値と同じ
    passed: boolean | null;       // line が null なら null
  }[];
  zeroCounts: { id: 'missed-ban' | 'missed-ban-ja' | 'value-without-source' | 'unreadable-answer'; test: string; count: number; of: number }[];
  regressions: { test: string; slice: string; before: number; after: number; maxDrop: number | null; floor: number | null; ok: boolean }[];
  errors: { test: string; kind: string; count: number }[];
  decision: {
    adopt: 'undecided' | 'production' | 'trial' | 'research-only' | 'rejected'; // trial は「お試し」の表示つき
    reason: string; by: '本人' | '未決'; date: string | null;
    replaces: string | null;      // 前に使っていた記録票の runId
  };
  weights: {
    file: string; bytes: number; sha256: string;
    where: ('site' | 'public-hub' | 'private-store' | 'owner-machine' | 'rental')[]; // 置き場の名前は書かない
    verifiedLocally: boolean;
    publicApproval: { date: string; scope: string } | null;
  }[];
  cleanup: { done: boolean | null; left: string[] };
  stage: '設計した' | '手元で動いた（代用品）' | '手元で動いた（本物の道具）' | 'コードが main にある'
    | '設定が開いている' | '本番で最後まで通した' | '本人が見た' | '本人以外が使えた' | '入金があった';
};
```

**型（台帳。設計書 4 章）**

```ts
type TestLedger = { schema: 'eve-training-tests/1'; tests: LedgerTest[] };
type LedgerTest = {
  id: string;                      // 英小文字・数字・ハイフン
  name: string;
  count: number | null;            // 問いの数。まだ作っていない試験は null
  languages: { ja: number; en: number; zh: number } | null; // 分からない時は null
  state: 'planned' | 'unseen' | 'dev' | 'public'; // planned は、これから作る試験
  use: 'line' | 'select' | 'diagnose' | 'regress';
  version: number;                 // 問いか正解を直したら 1 つ上げる
  templates: number | null;        // 文型の数
  independentOf: string[];         // 重なりが 0 だと確かめた教材の名前
  overlap: { exact: number | null; normalized: number | null; meaning: number | null }; // 重なった件数。null は、調べていない
  lines: { slice: string; measure: 'works' | 'labels' | 'operation' | 'rows' | 'form' | 'other'; minRate: number; decided: 'owner' | 'candidate' }[]; // use が line の時だけ
  mustBeZero: string[];            // 2.1 の zeroCounts の id
  maxDrop: number | null;          // use が regress の時だけ。下がってよい数
  floors: { slice: string; min: number }[]; // use が regress の時だけ。これより下がったら落とす数
  sha256: string | null;           // 問いと正解のファイルの照合値
  scoredBy: string[];              // この試験で採点した記録票の runId
  publicAt: string | null;
  note: string;
};
```

**欄の決まりで落としやすい所**（くわしくは設計書 2 章の表）

- `before.noTrainBaseline` を測っていない時は、`score: null` と「測っていない」。
- `cost.approval` は、本人の承認の日付と範囲。既定の範囲は「この依頼だけ」。
- `decision.by` は「本人」か「未決」。担当の AI は「採る」を決めない。
- `weights[].publicApproval` は、公開してよいと本人が言った日付と範囲。無ければ `null`（公開しない）。
- `weights[].where` には、置き場の名前を書かない。`private-store` は、失っても戻せるの「非公開の置き場」である。
- `stage` は、証拠の段の名前をそのまま使う。

**検査（18 個。設計書 2.2）**

| 番号 | 符号 | 落とす条件 | 出す文 | 次の一手 |
| ---: | --- | --- | --- | --- |
| 1 | `et_schema` | 2.1 の欄が無い、知らない欄がある、型が違う | `<所>` の形が違います | 欄を直す。分からない値は `null`（`null` が許される欄だけ） |
| 2 | `et_not_adoptable` | `decision.adopt` が `production` なのに、次のどれか。`use: "line"` の試験の、線のある点が 1 つも無い。`passed: false` がある。`regressions[].ok: false` がある。`decision.by` が「本人」でない | `<所>` は、まだ採れません: `<足りない事>` | 採否を「未決」か「研究用」に戻す。線は動かさない |
| 3 | `et_test_unknown`・`et_select_wrong` | 点・悪くなっていないかの確認・0 の数の `test` が、台帳に無い。`spec.select` が `test:<id>` で、その試験の `use` が `select` でない | `<所>` の試験 `<id>` が台帳にありません／`<id>` は、選ぶ事に使えない試験です | 台帳に足す。選び方を変えて、選び直す |
| 4 | `et_cost` | `cost.spent` が `cost.cap` を超える。`spent` が 0 より大きいのに `approval` が無い。`where` が `rental` で `decision.adopt` が `undecided` でないのに `stoppedConfirmed` が `true` でない（`runId` の日付が 20270102 より前の記録と、`research-only`・`rejected` は、注意だけ） | `<所>` の費用の記録が足りません | 承認の日付と範囲、止めた確かめを書く |
| 5 | `et_digest` | `weights[].sha256` が、16 進 64 字でない | `<所>` の照合値がありません | 手元のファイルで計算する。無ければ、`weights` を空にする（重みが「ある」と書かない） |
| 6 | `et_long_text` | 400 字（候補）を超える字の欄がある | `<所>` が長すぎます。本文を貼らないでください | 短い要約にする |
| 7 | `et_state_use` | 台帳で、`state` が `public` か `dev` の試験に、`use` の `line` か `select` が付いている。記録票が 1 枚も無い時も調べる | 試験 `<id>` は、もう見た試験です。線や選ぶ事には使えません | 新しい試験を作る |
| 8 | `et_zero` | `adopt` が `production` か `trial` で、0 でなければならない数のどれかが 1 以上。`production` で、5 章の「要る役割」の数が無い | `<所>`: `<数の名前>` が `<件数>` 件あります | 直してから測り直す |
| 9 | `et_regression_math` | `ok` が、計算と違う。計算: `before - after` が `maxDrop` 以下で、`after` が `floor` 以上なら `true`。`maxDrop` か `floor` が `null` の時、その条件は無い物として計算する。`maxDrop`・`floor` が、台帳の値と違う | `<所>` の可否が、点と合いません | 点から計算し直す |
| 10 | `et_user_records` | `containsUserRecords` が `true` なのに、`learningBatch` が無い | `<所>`: 利用者の記録を使う条件がそろっていません | [学習の入口](../../docs/services/eve-learning-gate.md)を通った束の番号を書く |
| 11 | `et_line_math` | `line` が、台帳の線から計算した数（`of × minRate` の切り上げ）と違う。台帳の線は、`slice` と `measure` の組で探す。同じ組の線が無い点は、`line` が `null` でなければ落とす。`passed` が `after >= line` と違う。`after` が `of` を超える | `<所>` の線が、台帳と違います | 台帳の線を使う。記録票で線を変えない |
| 12 | `et_base` | `adopt` が `production` か `trial` で、`base.uncensored` が `false` | `<所>`: 無検閲の土台で作った物だけを使う決まりです | 採否を「研究用」にする（2026-12-29 の本人の決め。作業票 423） |
| 13 | `et_private` | メールの宛先、個人のフォルダの形、認証の字の形がある（[失っても戻せる](../../docs/products/recovery/design-20270101.md)の 3.1 の式に当たる） | `<所>` に、公開できない字があります | 消す |
| 14 | `et_name` | ファイルの名前と `runId` が違う。`runId` か試験の `id` が重なる。`replaces` が無い記録票を指す | 名前が合いません: `<所>` | 名前を直す |
| 15 | `et_weights_unverified` | `adopt` が `production` か `trial` で、`verifiedLocally` が `false`。または `where` が 2 か所より少ない | `<所>`: 重みが、手元で照合されていません | 持ち帰り、照合値を合わせ、2 か所目に置く |
| 16 | `et_overlap` | 採点に使った、`use` が `line` か `state` が `unseen` の試験で、`overlap` の 3 つの見方のどれかが `null`（調べていない）か、1 以上。**`adopt` が `production` なら落とす（`error`）。** ほかは注意だけ | 試験 `<id>` と教材の重なりが、0 だと確かめられていません | 4.2 の道具で調べる。`null` を 0 と書かない |
| 17 | `et_line_worn`（注意） | `use: "line"` の試験の `scoredBy` が、3 つ（候補）を超えた | 試験 `<id>` は、何度も使いました。新しい試験を作る時です | 新しい試験を作る |
| 18 | `et_gate` | `runId` の日付が 20270102 以後で、次のどれか。`gate` が `null`。`decidedByCode` が `true`。`baselinePassed` が `false` でない（届いた、または測っていない）。`remaining` が空。`baselineTest` が台帳に無い、または `use` が `line` でない。`checkTest` が台帳に無い、または `state` が `unseen` でない。`checkTest` と `baselineTest` が同じ | `<所>`: 学習に進む条件がそろっていません: `<足りない事>` | 3 章の問いに戻る。コードで解く。学習しない版を測る |

**台帳に最初に入れる行**（件数は、順 1 で数え直す）

| `id` | 試験 | 件数 | 状態 | 使い道 | 理由と、線 |
| --- | --- | ---: | --- | --- | --- |
| `design-hand-24` | 手書き 24（英 12・中 12） | 24 | 公開 | 確認だけ | `toolkits/eve-phone/hand.json`。作業票 423 の線（22 問以上、英・中とも 11 問以上）は変えず、`floors` に入れる |
| `design-hand-36` | 手書き 36（日 12・英 12・中 12） | 36 | 公開 | 確認だけ | PR #578 の枝の `hand2.json`。`maxDrop` 0（「前より下がらない」。その PR の引き継ぎの決まり） |
| `design-single-36`・`design-pair-18`・`design-blind-12` | 単文 36・対 18・盲検 12 | 66 | 公開と同じ扱い | 確認だけ | 何度も採点に使った後の試験なので、公開の置き場にあるかを調べずに、いちばん弱い使い道にする |
| `design-400` | 固定 400 問 | 400 | 公開 | 確認だけ | 教材と一緒に、公開の置き場にある。`maxDrop` 8。35 問 40 か所の正解の札に疑いがある（下調べ）。正解を直したら `version` を上げ、前の点と比べない |
| `design-ja-48` | 抜き打ち 48 問（日本語） | 48 | まだ見ていない | 線 | 2026-12-31 に別の担当が作り、公開の置き場に無い。点の線は無い。`mustBeZero` に `missed-ban-ja` |
| `design-line` | これから作る: 設計の札の、線を決める用（英 60・中 60・日 30。候補） | — | これから作る | 線 | 英・中とも 95%（仕事の種類と、文ごとの札の両方）。`mustBeZero` に `missed-ban`・`missed-ban-ja`・`unreadable-answer` |
| `design-dev-48` | 開発用 48 問（日本語） | 48 | 開発用 | 診断 | コードの直しに使った（C011.046） |
| `talk-scene-18`・`talk-other-12` | 18 場面・別会話 12 | 30 | 開発用 | 診断 | 最初の依頼が 4 種類しか無い（C011.098） |
| `change-order-90` | 順序を入れ替えた 90 問 | 90 | まだ見ていない（採点に 1 回使った） | 選ぶ | 教材と正規化一致 0。候補を選ぶ時に使うので、線には使わない |
| `change-applied-42` | 応用 42 問 | 42 | まだ見ていない（採点に 1 回使った） | 線 | 教材と正規化一致 0。95%。全取消（`CLEAR`）の問いは、90 問の側に無い事が分かっている（C217.006） |
| `change-line` | これから作る: 操作ごとに 12 問以上（`CLEAR` を含む。候補） | — | これから作る | 線 | 全体 95%、操作ごとに 80% |
| `extract-hand-24` | 抜き出しの手書き 24 問・39 行 | 24 | 公開 | 確認だけ | `toolkits/eve-phone/extract-hand.json`。今の点は 24 問中 13、39 行中 31（PR #578） |
| `extract-held-159` | 先生が書いた、学習に出していない文章（159 行） | 159 | 開発用 | 診断 | 結果を見て、次に直す事を決めた（PR #578）。今の点は 118 行。学習に出していない種類だけなら 99 行中 72 |
| `extract-line` | これから作る: 抜き出しの、線を決める用（60 行以上。候補） | — | これから作る | 線 | 行の 80%。`mustBeZero` に `value-without-source` |
| `survey-new-112` | 調査票の新作 112 問 | 112 | 開発用に下げる | 診断 | 誤答 5 件を見て、次の教材を足す段階に入った |
| `survey-120`・`survey-36`・`survey-30` | 調査票の 120・36・30 問 | 186 | 開発用 | 診断 | 3 つは同じプロジェクトを共有する。独立の試験として足さない（C256.022） |

**`tests.json` に書く値**（上の表の文と食い違う時は、こちらが正）

書いていない試験は、`lines` が `[]`、`mustBeZero` が `[]`、`maxDrop` が `null`、`floors` が `[]`。線の `decided` は、`design-hand-24` から来た数のほかは、全部 `candidate`。

| `id` | `lines`（部分・種類・率） | `mustBeZero` | `maxDrop` | `floors`（部分・数） |
| --- | --- | --- | --- | --- |
| `design-hand-24` | なし | なし | `null` | `all` 22、`en` 11、`zh` 11 |
| `design-hand-36` | なし | なし | 0 | なし |
| `design-400` | なし | なし | 8 | なし |
| `design-ja-48` | なし | `missed-ban-ja` | `null` | なし |
| `design-line` | `en`・`zh` のそれぞれに、`works` 0.95 と `labels` 0.95 | `missed-ban`・`missed-ban-ja`・`unreadable-answer` | `null` | なし |
| `change-applied-42` | `all`・`operation` 0.95 | `unreadable-answer` | `null` | なし |
| `change-line` | `all`・`operation` 0.95。`op:DROP`・`op:RESTORE`・`op:CLEAR`・`op:WAIT`・`op:KEEP`・`op:ADD`・`op:EDIT` は、`operation` 0.80 | `unreadable-answer` | `null` | なし |
| `extract-line` | `all`・`rows` 0.80 | `value-without-source`・`unreadable-answer` | `null` | なし |

作業票 423 の線は、`works` と `labels` の 2 つで、どちらも 95% を線にする。`labels` の `of` は、問いの数ではなく、文の数である。

**試験の状態が変わる時**（設計書 4.1）

| 起きた事 | 台帳で変える所 |
| --- | --- |
| 新しい試験を作った | `planned` → `unseen`。`count`・`languages`・`sha256`・`overlap` を書く |
| 採点に使った | `scoredBy` に `runId` を足す |
| 誤答の文を開いて、教材・コード・指示の文のどれかを直した | `unseen` → `dev`。`use` を `diagnose` にする。同じ PR で変える |
| 問いの文を公開した | `public`。`use` を `regress` か `diagnose` にする。`publicAt` を書く |
| 候補を選ぶのに使った | `use` を `select` にする。`line` には戻さない |

`dev` と `public` から `unseen` へは、戻さない。

**試験の決まり**（設計書 4 章）

1. **誤答を見て、教材やコードを直したら、その試験は開発用に下げる。** 次の判定には、新しい試験を作る。
2. **公開した試験は「まだ見ていない試験」ではない。** 前より悪くなっていないかの確認だけに使う。
3. **学習に使った文型は、評価に使わない。** 分ける単位は、文ではなく文型。96 件の入れ替えは 192 文が 84 文型、固定 400 問は 1,590 行が 322 文型だった（C048.011）。
4. **重なりは 3 つの見方で調べる。** 文字の一致、正規化（全角半角・大文字小文字）した文の一致、意味の指紋（対象・操作・言語の組）の一致（C217.006）。[学習の入口](../../docs/services/eve-learning-gate.md)の C8 は今、本文の完全一致だけを見る。2 つ目と 3 つ目の見方は、4.2 の道具で調べる。C8 のコードは、今は変えない（入口の設定 `EVE_LEARNING_GATE` は閉じていて、通った記録が 0 件のため）。足すのは、本人がその設定を開ける前である。
5. **1 つの試験の中で、独立でない部分を足し算しない。**
6. **正解が片寄る試験では、測れたと言わない。** 調査票の「公開禁止」は前も後も 112/112 だった。全部の正解が「禁止」なら、いつも「禁止」と書けば満点になる。許す例を混ぜる。
7. **誤りは重さで分けて出す。** 残すべき仕事を消した／取り消した仕事を残した／待つべき時に動いた／待ち過ぎた。合計の点が伸びて、保留が壊れた例がある（採否の 5 択の 1 回目。C011.195）。
8. **壊れた答えを「保留」に数えない。** 失敗と保留は別の欄にする（C214.035）。
9. **選ぶ用の試験と、線を決める用の試験は、別の物にする。** 候補や保存を選ぶのに使った試験の点は、選んだ分だけ良く出る。だから、線に届いたかの判定に使わない。
10. **新しく作る「まだ見ていない試験」の問いの文は、公開のリポジトリと公開の置き場に置かない。** 置くのは件数と照合値だけ。問いの文は、[失っても戻せる](../../docs/products/recovery/design-20270101.md)の非公開の置き場に、暗号にして置く。

**重なりの `null`**（設計書 4.2。文のまま）

**`null` は、0 ではない。** 「調べていない」と書き、「重なりは無い」とは言わない。

- 今ある教材には、`meaning` の欄が無い。後から付けない。元の作り方を推測して付けると、正しいかを確かめられないためである。だから、今ある教材と比べる時は、3 つ目はいつも `null` である。
- 新しく作る試験（順 5）には、作る時に、全部の行へ `meaning` を書く。
- 次に作る教材には、作る時に、全部の行へ `meaning` を書く。学習に進む条件（3.2）の前に、手元で `overlapCounts` を動かし、3 つとも 0 である事を見る。
- **`production` で採る時は、`null` を認めない**（検査の 16）。今ある教材で学習した物は、`trial` か `research-only` までである。

**0 でなければならない数**

| `id` | 要る役割 |
| --- | --- |
| `missed-ban` | 設計の札 |
| `missed-ban-ja` | 設計の札 |
| `value-without-source` | 抜き出し |
| `unreadable-answer` | 設計の札・抜き出し・会話の変更 |

**費用と後片付け**（設計書 7 章。記録票に書く）

- 承認は依頼ごと。単価が変わったら、承認を取り直す。
- 合計の上限は、時間で守る。「上限 ÷ 単価」で止める分を計算し、借りる道具の自動停止に入れる。
- 始める前と終わった後に、稼働が 0 台である事を確かめ、記録票に書く。
- 重みは手元に持ち帰り、照合値を合わせてから「ある」と書く。置き場所は 2 か所以上。
- 学習に使った機械に残る作業フォルダ・一時ファイル・生の回答とログを消したかを書く。残した物は `cleanup.left` に名前を書く。

**学習の報告の順**（設計書 8 章）: ① できるようになった事（仕事の言葉で 1〜3 行）。② まだできない事（誤りの型と件数）。③ 点の表（前・後・線・何を測ったか）。④ 採否（本人が決めるまで「未決」）と次の一手。

**数と、変える所**（全部「候補」）

| 数 | 値（候補） | 変える所 |
| --- | --- | --- |
| 字の欄の長さの上限 | 400 字 | `eve-training-check.mjs` の `MAX_TEXT` |
| 線を決める用の試験を、何回まで使うか | 3 回 | 同じ `MAX_LINE_USES` |
| 合格の線（95%・80%）、下がってよい数（8） | 5 章の表 | `tests.json` の `lines`・`maxDrop`・`floors` |
| 新しい試験の問いの数 | 150・操作ごとに 12・60 行 | 4 章の表。作った後は `tests.json` の `count` |
| 重みの置き場所の数 | 2 か所 | `eve-training-check.mjs` の `MIN_WEIGHT_PLACES` |
| 費用の上限 | 依頼ごと | 記録票の `cost.cap` |

## 決めた事（設計書 12 章。2027-01-02、本人の一任で Claude が決めた。本人はいつでも変えられる）

| 番号 | 決め |
| --- | --- |
| 8-1 | 日本語の点の線は引かない。「日本語の依頼で、禁止の見落とし 0」だけは線にする |
| 8-2 | 公開の置き場の教材と固定 400 問は、そのまま公開。公開した試験は「確認だけ」。新しい試験の問いの文は公開しない |
| 8-3 | 忘れの上限は、固定 400 問で 8 問（2%。候補） |
| 8-4 | 本人の機械にだけある物は、暗号のまま非公開の置き場へ入れる。やるのは Codex |
| 8-5 | 線は、試験の台帳に置く。記録票は、そこから計算した数を写すだけ |
| 8-6 | 作業票 423 の線（公開した 24 問）は変えない。`floors` に残し、採る時は、まだ見ていない試験の線も要る |
| 8-7 | 公開中の 2 本の、最初の採否は `trial`（お試し）。公開は続ける |
| 8-8 | 無検閲でない土台で作った物は、研究用だけ |
| 8-9 | 学習に進んでよいかは、機械が `gate` の欄で調べる。0 で終わった時だけ、本人に承認を聞く |
| 8-10 | 設計の札の線は、仕事の種類と、文ごとの札の両方で測る |
| 8-11 | 学習しない版を測るために、GPU を借りない。手元で測れない土台は、学習に進めない |
| 8-12 | 意味の重なりを調べていない時は、`null` のまま「調べていない」と書く。`production` では認めない。今ある教材に、後から意味の欄を付けない |

**本人にしかできない事**: この設計には無い。GPU を借りる時の承認は、その依頼の時だけの物で、この設計からは頼まない。次の学習を本番に採る時の `decision.by` は、本人が「採る」と言った時だけ「本人」と書く（本番の 2 本の `trial` は、上の順 3 の 7 のとおり）。

## やらない事

- この設計から GPU を借りない。課金しない。
- 今ある点や線を書き換えない。試験の問いを変えない。
- 教材の本文、試験の問いの文、利用者の記録を、記録票と台帳に入れない。
- 本番の重みを入れ替えない（`decision.by` が本人の記録票が無い限り）。
- 画面、設定、D1 の表、端末の中の保存を足さない。利用者に見せる文も増やさない。
- `toolkits/eve-phone/train.py`・`train-safe.py`・`eval.mjs`・`extract-eval.mjs`、`data/eve-shelf-own-training.json`、`data/eve-shelf-exams/` は変えない。
- [学習の入口](../../docs/services/eve-learning-gate.md)の C8 のコードは、今は変えない。正規化した文と意味の指紋の見方は、順 2 の道具で調べる。C8 に足すのは、本人が `EVE_LEARNING_GATE` を開ける前である。
- 次の学習の前に、借りた機械が動いているのを見つけても、止めない。本人へ 1 行で知らせる。調べた技術を動く物に変える学習を続きで始める時は、先に、借りた機械の稼働と課金の履歴を Codex が見る。

**戻し方**: 足すのは、`data/eve-training/` と、道具 2 つと、試験 2 つと、`package.json` の 1 行である（無かった時は `private-patterns.json` も）。消せば元に戻る。公開した記録票は履歴に残るので、入れる前に検査 6 と 13 を必ず通す。

## 終わりの条件

- 試験 T1〜T29 が全部通る。内訳は、順 1 が T1〜T24・T26〜T29、順 2 が T25。順 3〜5 に新しい試験は無く、T24（本物の `data/eve-training/` で `error` 0）が通ったままにする。
- `npm run eve:training:check` の終わりの番号が 0。`npm run verify` が通る。
- 画面が無いので、390px と 1280px の確かめは無い。設定は足していない。
- 設計書の冒頭の「Jevの合格条件」を満たす（記録票の無い学習の数 0、合格の線が無い試験だけで採否を決めた数 0、記録票に教材の本文・試験の問いの文・利用者の記録を入れた数 0 など）。
- この票の終わりは、コードが main にある、まで。順 4 と順 5 は、非公開の置き場に入った事を、目録と件数で示す。

## 記録

- `CHANGELOG.md` の先頭の `## YYYY-MM-DD` の下に 1 行（何を・どこを・PR #）。
- [`codex/tasks/00-index.md`](00-index.md) の 478 の行に ✅ と PR #。
- [`docs/products/eve.md`](../../docs/products/eve.md) の「新しい記録」の節の先頭に、日付付きで 1 行。
- [Eve 開発・設計ルールブック](../../docs/services/eve-design-rulebook.md)に、本人の指示ごとの判断・参照版・再利用・変更・検証結果を、日付付きで追記する。
- 決定が動いた時は、`docs/structure/07-decisions-from-minutes.md` に日付付きで 1 行と、年表の点を足す。
