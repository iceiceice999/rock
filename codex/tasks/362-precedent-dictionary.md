# 362　発言の辞書と審議の道具（`scripts/precedent.mjs`）

2026-12-25 本人指示（06:55）:「全ての発言を法律前例だとして今回の新案はどう受け止めるか審議するみたいなシステムを作って、それに基づいて設計書を作って」「発言の辞書があれば全部わかるぐらいの情報量上げてるよ。参照してないから私に聞くんでしょ」。

決まりは [docs/precedents/README.md](../../docs/precedents/README.md)。この作業票は、その道具を作る。**設計は Fable、実装は Opus。**

読む人は、この会話を見ていない前提で書いてある。下の順に作れば迷わない。

## 0. 先に知る事

- データはもう入っている: `data/precedents/points.jsonl`（論点。1 行に 1 つ）、`utterances.jsonl`（発言の台帳）、`subjects.json`（主題）。**この 3 つの中身は直さない。**形だけを読む。
- 外の物は使わない。Node だけ（`scripts/spec-timeline.mjs` と同じ書き方。純粋な関数を `export` し、最後に CLI）。
- 文は日本語。やさしい言葉。出力は 1 行を短く。
- 試験は `tests/precedent.test.mjs`（`void test(…)` と書く。lint の決まり）。

## 1. データの形

### 1.1 `data/precedents/points.jsonl`（もうある）

```json
{"id":"P-20261213-1a2b3c","date":"2026-12-13","time":"18:54","dateNote":"…","source":{"type":"claude-chat","chat":"750effc3","turn":2,"span":[120,260],"utterance":"<発言の sha256 の先頭 16 字>"},"speaker":"N","kind":"決定","subject":"noah-free-paid","areas":["noah","money"],"quote":"…原文…","reading":"…","answersTo":"…","reason":"…","marker":"…"}
```

- `id`: `P-<日付8桁>-<6桁の16進>`。足す時は `sha1("<chat>#<turn>|<span[0]>|<quote>")` の先頭 6 字（`source.type` が `record` の時は `sha1("record|" + source.line + "|" + span[0] + "|" + quote)`、そのほかの時は `sha1("<source.type>|<source.note ?? "">|<quote>")`）。ぶつかったら末尾に `-2`、`-3`。
- `time`・`dateNote`・`answersTo`・`reason`・`marker`・`areas` は無くてよい。
- `speaker`: `N`（本人が打った）・`V1`（音声・1 人）・`V2`（音声・2 人の会話）・`R`（記録から。下の「記録の層」）。
- `kind`: `決定`・`指示`・`希望`・`案`・`却下`・`理由`・`不満`・`問い`・`事実`・`未決`。
- 公開しない論点は `"private": true` で、`quote` は `null`。`reading` は中身を言わない定型の文。
- 原文を公開の版に置かない論点は `"quoteHeld": true` で、`quote` は `null`。`reading` は本物の読み（公開してよい）。2026-12-25 の時点では、会話から取った公開の論点の全部がこの形（本人の返事待ち）。
- 手元の原文: `data/precedents/local/points.full.jsonl`（1 行に `{"id","quote","reading","private"}`。`.gitignore` に `data/precedents/local/` を足す）があれば、`search`・`brief`・`show`・`ask` は、その原文を探す文と画面の出力に使う。**`sync` と `check` は、このファイルを読まない**（作る文書に原文を混ぜないため）。
- **先例になる種類**（行き先が要る）: `決定`・`指示`・`希望`・`案`・`却下`。ほかは材料。`dupOf` のある論点は、種類が何でも先例に数えない。
- **記録の層**: 07 の行から取った論点。`speaker: "R"`、`source: {"type":"record","file":"docs/structure/07-decisions-from-minutes.md","line":"<その行の sha1 の先頭 12 字>","span":[s,e]}`。任意で `who`（「本人決定」など）と `verbatim`（真偽）。呼び名は「記録から（<who>）」。`quote` は 07 の行の一部で、もう公開されている文なので伏せない。
- **くり返し**: `dupOf`（別の論点の番号）がある論点は「くり返し」（同じ文を別の会話へ貼った物、または 07 の記録が会話の論点と同じ発言を指す物）。`sameAs`（番号の配列。任意）は、同じ発言を指すほかの論点。
  - 行き先は要らない。「行き先の無い先例」にも、先例の数にも入れない。
  - `search`・`ask` は既定で出さない（`--all` で出す）。
  - `brief`・`show`・`sync` は、もとの論点のすぐ下に「くり返し: P-…（記録から）」か「くり返し: P-…（別の会話）」と 1 行で出す。もとの論点の行には「（記録あり）」「（くり返し n 回）」を付ける。もとが別の主題にある時は、くり返しの側の主題にも「くり返し: P-…。もとは P-…（主題 …）」と 1 行で出す。
  - つながりは 1 段だけ（`dupOf` の先は `dupOf` を持たない）。

### 1.2 新しく作るファイル（最初は空でよい。1 行に 1 つの JSON）

`data/precedents/links.jsonl`
```json
{"from":"P-…新しい方","to":"P-…古い方","type":"置き換える","note":"…","ruling":"docs/precedents/rulings/<主題>.md"}
```
`type`: `置き換える`・`狭める`・`広げる`・`くり返す`・`ぶつかる`・`答える`。

`data/precedents/requirements.jsonl`
```json
{"id":"R-noah-port-day-01","subject":"noah-port-day","text":"お金の出し入れは、月に 1 回の決まった日だけに行う。日は毎月変える。","cites":[{"point":"P-…","fp":"9f3a1c2e"}],"timeline":["2026-12-13-money-ab12cd"],"origin":"本人","status":"code","evidence":["lib/noah-port-day.ts"],"tests":["tests/noah-port-day.test.mjs"],"task":null,"reviewed":"2026-12-25"}
```
- `id`: `R-<主題>-<2桁>`。`origin`: `本人`（先例がそのまま言っている）・`読み`（先例から審議で出した）・`Claudeの案`（先例に無い。候補）。
- `status`: `code`（コードあり。`evidence` が要る）・`partial`（一部あり。`evidence` が要る。足りない物は審議の記録に書く）・`docs`（設計書だけ）・`task`（作業票あり。`task` が要る）・`none`（まだ無い）・`hold`（本人の未決）・`rejected`（採らない。理由は審議の記録）・`unchecked`（未調査。コードをまだ確かめていない）。画面と文書での呼び名は、順に「コードあり・一部あり・設計書だけ・作業票あり・まだ無い・保留・採らない・未調査」。
- `cites[].fp`: 引いた時の論点の指紋。`sha1(reading + "|" + kind + "|" + subject)` の先頭 8 字（原文は番号の中に入っているので、指紋には入れない。原文を後から公開の版に足しても、指紋は変わらない）。`cites` に文字列（`"P-…"`）だけを書いてもよく、`stamp` 命令が `{point, fp}` に直す。
- `timeline`: 仕様の年表（`data/spec-timeline.json`）の点の id。無くてよい。

`data/precedents/dispositions.jsonl`（決まりに入らない先例の行き先）
```json
{"point":"P-…","state":"置き換え","by":"P-…","reason":"…","ruling":"docs/precedents/rulings/<主題>.md"}
```
`state`: `置き換え`（`by` が要る）・`採らない`・`保留`・`対象外`・`記録だけ`。`reason` は必ず書く。

`data/precedents/aliases.json`
```json
{"groups":[["Eve","eve.si"],["Noah","ノアット"],["Qwen","クエン"]]}
```
各組の先頭が正しい形。検索で、組の中のどれかが問いに出たら、組の全部の形で探す。使ってよい 2 字の形（イブ・リブ・イボ・ノア・黒田・売買・月１・ダヴ・系統・配給）は、問いの語（空白で区切った 1 語）と完全に同じ時だけ言い換える（「ライブ配信」の中の「イブ」は言い換えない）。ほかの、かな・漢字の入った 2 字以下の形は、表に書いてあっても使わない（別の語に当たるため）。英数字の形は、1 語として一致した時だけ使う。**最初の中身は、この作業票の 6 章の表をそのまま入れる。**

### 1.3 仕様の年表の層

`data/spec-timeline.json` の点（`points[]` の `id`・`date`・`time`・`area`・`title`・`detail`・`status`）も、探す対象にする。出す時の番号は `T-<点の id>`。年表のファイルは読むだけで、書かない。

## 2. 命令

`node scripts/precedent.mjs <命令> …`。知らない命令・引数の間違いは、使い方を 1 画面で出して終了コード 2。

### 2.1 `search <言葉…> [--subject <主題>] [--kind <種類>] [--since <YYYY-MM-DD>] [--speaker N|V1|V2|R] [--limit 20] [--no-timeline] [--all] [--full] [--json]`

1. 問いを整える: NFKC、英字は小文字。
2. 言い換え: 問いの中に `aliases.json` のどれかの形があれば、その組の全部の形を「同じ言葉」として足す。
3. 文字の切り方: 英数字の並びは 1 語。それ以外（かな・漢字）は 2 文字ずつずらした組（bigram）。1 文字だけの語はその 1 文字。
4. 探す文: 論点は `quote + reading + answersTo + reason + 主題の呼び名`（`quote` が `null` の時は、手元の原文があればそれを使い、無ければ飛ばす）。年表の点は `title + detail`。
5. 点数: BM25（k1=1.2、b=0.75）を bigram と語の両方で足す。問いの語（言い換えを足す前の、空白で区切った各語）が探す文にそのまま入っていたら、語ごとに +3。主題の呼び名か主題の id に問いの語が入っていたら +2。
6. 並び: 点数の高い順。同じ点数は、日付の新しい順、番号の順。**同じ入力なら、いつも同じ並び。**
7. 出す形（1 件 2 行）:
```
P-20261213-1a2b3c 12/13 18:54 [決定/N] noah-free-paid  無料で使えるのは、お金を稼ぐ体感を得るまで。…
    「3. 無料でも機能は全部使える形に変えますか…お金を稼ぐ体感を得るまで、ココナラとかなら報酬一件目まで…」
```
原文は 120 字で切る（`--full` で切らない）。原文が無い時の 2 行目は、公開しない論点（`private`）なら「（公開しない。審議の記録を見る）」、原文を置いていない論点（`quoteHeld`）なら「（原文は手元の辞書）」。手元の原文がある時は、どちらもその原文を出す。年表の点は `T-…  12/13 [年表/コードあり] 題` と説明の先頭 120 字。
8. 0 件の時は「0 件。探した言葉: …（言い換え: …）」と出す。終了コード 0。
9. くり返し（`dupOf`）は出さない。`--all` で出す。

### 2.2 `brief <主題 | P-番号 | "案の文"> [--full] [--json]`

審議の下ごしらえ。**これ 1 回で、その主題を審議するのに要る物が全部出る事。**

主題を渡した時、次の順で出す。
1. 見出し: 主題の id と呼び名。論点の数（種類ごと）。公開しない論点の数。
2. 「現在の決まり」: その主題の `requirements.jsonl` の行（`R-… [状態] 文（根拠 P-…, P-…）`）。読み直しが要る物には `⚠ 読み直し` を付ける（2.6 の検査と同じ判定）。
3. 「発言の流れ」: その主題の論点を、日付・時刻の古い順に全部。形は search と同じ 2 行。置き換えられた論点には `→ P-… に置き換え`、行き先が `採らない` などの時は `→ 採らない: 理由` を付ける。行き先がまだ無い先例には `→ 行き先なし` を付ける。
4. 「関係」: その主題の論点が出てくる `links.jsonl` の行。
5. 「近い主題」: その主題の論点の文を全部つないだ物を問いにして、ほかの主題の論点を探し、主題ごとに上位 3 件の点数の平均を出し（3 件より少ない時は、ある分の平均）、高い順に 5 つの主題（id・呼び名・一番近い論点 1 件）。`misc` は出さない。
6. 「年表の点」: 同じ問いで年表の点を探し、上から 10 件。
7. 「審議の記録」: `docs/precedents/rulings/<主題>.md` があればその道筋、無ければ「まだ無い。docs/precedents/README.md の 5 章の形で作る」。

`P-番号` を渡した時は、その論点を全文で出し、続けてその主題の brief を出す。
`"案の文"`（主題でも番号でもない文字列）を渡した時は、search の上位 30 件を主題ごとにまとめ、「関係しそうな主題」を点数の順に 5 つ（主題ごとに上位 3 件の論点つき）出す。最後に「次に `brief <主題>` を実行する」と 1 行。

### 2.3 `ask "<問い>" [--all] [--json]`

聞く前の照会。search の上位 8 件（年表を含む）を出し、最後に次の 1 行を出す。
```
照会: <sha1(問い + "|" + 出した番号を , でつないだ物) の先頭 10 字> | 近い先例 <件数> 件 | 一番近い: <番号 または なし>
```
問いの語（言い換えを足す前の、問いから作った語と bigram。重なりは 1 つに数える）のうち、一番上の結果の探す文に入っている割合が 0.25 以上の時は、（分母から、ひらがなだけの 2 字の組と、聞く言葉「何・誰・どこ・いつ・どれ・どう・なぜ・いくら・ですか・ますか・でしょうか」を外す。聞く言葉は、問いを切る前に取り除く。分母が 0 なら出さない）その前に「近い先例があります。先に読んで、自分で決めてください（docs/precedents/README.md 3 章の 9）。」と出す。

### 2.4 `show <P-番号 | R-番号 | T-番号 | 主題>`

その 1 件を全部の項目で出す。論点は、関係（links）・行き先・引いている決まりも出す。主題は brief と同じ。

### 2.5 `add --file <jsonl> [--dry-run]`

足す行の形（1 行に 1 つ）: `date`・`speaker`・`kind`・`subject`・`quote`（公開しない時は `private: true` で `quote: null`）・`reading` は必ず。`time`・`dateNote`・`source`・`areas`・`answersTo`・`reason`・`marker`・`who`・`verbatim`・`dupOf`・`sameAs` は任意。
- `quoteHeld: true` か `private: true` の行に `quote` が入っていたら、番号はその原文から作り、`points.jsonl` には `null` を書く。
- 形を確かめ、番号を作り、同じ番号がもうあれば飛ばし（「もうある」と出す）、無ければ `points.jsonl` の末尾に足す。足した番号を出す。
- 主題が `subjects.json` に無い時は足さずに、終了コード 1。

### 2.6 `check [--strict] [--json]`

**誤り（終了コード 1）**
- JSON として読めない行。要る項目が無い。種類・話し手・状態の値が決まりの外。
- 番号の重なり。主題が `subjects.json` に無い。
- `private` か `quoteHeld` の論点に `quote` が入っている。どちらでもない論点の `quote` が空。
- `links`・`requirements.cites`・`dispositions` が、無い論点を指している。`dispositions.state` が `置き換え` なのに `by` が無い。`reason` が無い。
- `dupOf`・`sameAs` が、無い論点を指している。`dupOf` の先が、さらに `dupOf` を持つ。
- `requirements` の `status` が `code` か `partial` なのに `evidence` が空、または `evidence`・`tests`・`task` の道筋のファイルが無い（道筋の後ろの `:行` や `#見出し` は外して確かめる）。
- `docs/precedents/rulings/*.md` と `docs/precedents/principles.md` の中の `P-\d{8}-[0-9a-f]{6}(-\d+)?` と `R-[a-z0-9-]+-\d{2}` が、データに無い。

**知らせ（終了コード 0。`--strict` の時は誤り）**
- 行き先の無い先例（種類が 決定・指示・希望・案・却下 で、どの決まりにも引かれず、`dispositions` にも無く、`置き換える` の関係の `to` にもなっていない）。主題ごとの数と、番号を 1 行ずつ。
- 読み直しが要る決まり: 引いている論点の今の指紋が `fp` と違う。または、引いている論点が `置き換える` の関係の `to` になっていて、その `from` を同じ決まりが引いていない。`reviewed` は記録として残すだけで、判定には使わない。
- `docs/precedents/dictionary/` が、今のデータから作った物と違う（`npm run precedent:sync` で直る）。誤りにしないのは、並行する枝が両方とも論点を足して main に入ると、main が落ちるため。
- 審議の記録の「## 9. 本人に聞く事」の節に、項目（`- ` か `1. ` で始まる行）があるのに `照会:` の行が無い。
- 審議の記録が無い主題で、先例が 1 つ以上ある物。

最後に 1 行: `precedent: 論点 764・先例 445・行き先あり 0・決まり 0・誤り 0・知らせ 3`（数は例。先例は、くり返しを除いた数）。

### 2.7 `sync`

`docs/precedents/dictionary/<主題>.md` と `docs/precedents/dictionary/README.md` を書き直す。同じデータなら、いつも同じ中身（日付・時刻の順。同じ時刻は会話の中で出た順、最後に番号の順。今日の日付や時刻を書かない）。

`<主題>.md` の形:
```
# <主題の呼び名>（<主題の id>）

<!-- 手で直さない。`npm run precedent:sync` が data/precedents/ から書き直します。 -->

論点 N 件（決定 a・指示 b・…）。公開しない論点 m 件。審議の記録: [rulings/<主題>.md](../rulings/<主題>.md)（無ければ「まだ無い」）。

## 現在の決まり
- R-…-01［コードあり］文（根拠 P-…）
（無ければ「まだ無い」）

## 発言（古い順）

### 2026-12-13
- **P-20261213-1a2b3c** 18:54［決定・本人が打った］無料で使えるのは、…
  > 原文（全部。改行は空白に）
  - 何への答えか: …／理由: …／行き先: R-noah-free-paid-01
```
話し手の言い方: `N`→本人が打った、`V1`→音声（1 人）、`V2`→音声（2 人の会話。話し手は未確認）、`R`→記録から（<who>）。公開しない論点は、原文の行を「（公開しない）」にする。原文を置いていない論点（`quoteHeld`）は、原文の行を出さない。
`README.md` は、主題の表（id・呼び名・論点の数・先例の数・行き先なしの数・決まりの数・審議の記録の有無）。

### 2.8 `stamp`

`requirements.jsonl` の `cites` のうち、文字列だけの物と `fp` が無い物に、今の指紋を入れて書き直す。`--refresh R-…` を付けると、その決まりの `fp` を全部今の指紋にし、`reviewed` を今日にする（審議し直した後に使う）。

### 2.9 `coverage [--json]`

主題ごとに、論点・先例・行き先あり（決まり／置き換え／採らない／保留／対象外／記録だけ）・行き先なし・決まりの数（状態ごと）を表で出す。最後に合計。先例は、くり返しを除いた数。

## 3. つなぐ所

- `package.json`: `"precedent:check": "node scripts/precedent.mjs check"`、`"precedent:sync": "node scripts/precedent.mjs sync"`。`repository:check` の最後に `&& node scripts/precedent.mjs check` を足す（知らせは落とさない。誤りだけ落とす）。
- `.gitattributes`: `data/precedents/*.jsonl merge=union` を足す（並行する枝で、両方の行を残すため）。
- `data/README.md`: 表に 1 行（`precedents/`・発言の辞書と決まり・[docs/precedents/README.md]・`npm run precedent:check`）。
- `docs/README.md`: 1 行足す（docs/ へ文書を足した時の決まり。`AGENTS.md` §3）。
- 地図（`data/repo-areas.json`）: 役割 `overview` に、話題 `precedents`（呼び名「発言の辞書と審議」。`data/precedents/`・`docs/precedents/`・`scripts/precedent.mjs`・`tests/precedent.test.mjs`）を足し、`npm run map:sync`・`npm run map:check`。
- `AGENTS.md`（120 行以内を守る。行を足さずに、次の 2 行を置き換える）:
  - §1 の最後の行を、次に置き換える: 「本人に質問する前と、仕様を考える前に、`node scripts/precedent.mjs brief <主題>`（発言の辞書と審議。[決まり](docs/precedents/README.md)）と、その分野の年表（`docs/timeline/<分野>.md`）を読む。質問は `precedent.mjs ask` で先例が無い時だけ。決まっている事を聞き直さない。」
  - §3 の「会話で仕様が決まったら、その日のうちに 3 つをそろえる: ①…」の行を、「…4 つをそろえる: ⓪ 発言を論点にして `data/precedents/points.jsonl` に足し（`precedent.mjs add`。原文は、本人が公開を許すまで伏せる。[決まり](docs/precedents/README.md)）、主題の審議の記録を直す、① 07 に行を足す…」に置き換える（①②③の文は今のまま）。
- `CLAUDE.md` §6 の「質問する前に、その分野の年表…を読む。決まっている事は聞かない。」の行を、「質問する前に、`node scripts/precedent.mjs ask "<問い>"` を実行し、その分野の年表も読む。決まっている事は聞かない。」に置き換える。
- `CHANGELOG.md` の先頭に 1 行。`codex/tasks/00-index.md` にこの作業票の行。`docs/structure/07-decisions-from-minutes.md` の見出しのすぐ下に、上の本人指示の行を 1 行（1 行に 1 つの話題）。`node scripts/spec-timeline.mjs add` で点を 1 つ（分野 ops）。`npm run timeline:sync`。

## 4. 試験（`tests/precedent.test.mjs`）

データは試験の中で作った小さい見本を使う（本物のデータに頼らない）。少なくとも次を確かめる。

1. 文字の切り方: 「Eveのモデル」→ 語 `eve` と bigram `のモ`・`モデ`・`デル`。
2. 言い換え: 問い「クエン」で、原文に「Qwen」しか無い論点が出る。問い「イブ」で「Eve」の論点が出る。「ライブ配信」では言い換えない。
3. 並びが決まっている: 同じ入力で 2 回、同じ並び。同じ点数は新しい日付が先。
4. 番号: 同じ入力から同じ番号。ぶつかった時に `-2`。
5. `check` の誤り: 番号の重なり・無い主題・公開しない論点に原文・無い論点を指す関係・`code` なのに証拠なし、のそれぞれで誤りになる。
6. `check` の知らせ: 行き先の無い先例を数える。理由・事実・問い・不満は数えない。指紋が変わった決まりを「読み直し」にする。置き換えられた論点を引き、置き換えた論点を引いていない決まりを「読み直し」にする。くり返しは先例に数えない。辞書のずれは知らせにする。
7. `sync`: 同じデータで 2 回書いて、中身が同じ。公開しない論点の原文が、作った文書のどこにも出ない。
8. `ask`: 最後の行が `照会: ` で始まり、同じ入力で同じ文字。「近い先例があります」は、割合が 0.25 以上の時だけ出る。
9. `add`: 足した行が末尾に入る。同じ行を 2 回足しても 1 行。

## 5. 終わりの条件

- `node --experimental-strip-types --test tests/precedent.test.mjs` が全部通る。
- 本物のデータで `node scripts/precedent.mjs check` の誤りが 0。`sync` の後に `git status` で `docs/precedents/dictionary/` が出て、もう一度 `sync` しても差が出ない。
- 手元の原文（`/home/claude/canon-work/full/points.full.jsonl` を `data/precedents/local/points.full.jsonl` へ写して試す。**コミットしない**）がある時、`node scripts/precedent.mjs search 月1回 入金` で、2026-12-13 の「月１だけ現金で入金したり出金できる日があって…」の論点が上位 5 件に入る。`search クエン` で Qwen の論点が出る。手元の原文が無い時も、`search 寄港日` と `search 手数料 16%` が読みから論点を返す。
- `npm run map:check`・`npm run repository:check`・`npx oxlint scripts/precedent.mjs tests/precedent.test.mjs`（または `npm run lint:product` の対象なら、それ）が通る。
- 公開しない論点と、原文を置いていない論点の原文が、リポジトリのどこにも無い（`data/precedents/points.jsonl` の `private: true`・`quoteHeld: true` の行の `quote` が全部 `null`。`data/precedents/local/` は `.gitignore` に入っている）。

## 6. 言い換えの表の最初の中身（`aliases.json`）

各行の先頭が正しい形。短くて別の語に当たる形（「親」「子」「トラ」「入金」「SIM」など）は入れない。かな・漢字の形は 3 字以上と、1.2 の「使ってよい 2 字の形」だけにする。先頭の「分身」「白虎」は組の名前として残すが、2 字なので道具は使わない。

```
Eve, eve.si, イブ, リブ, イボ
Noah, ノアット, ノア
mii, マイコン, avocado mini, avocadoMini, アボカドミニ
Qwen, クエン
Fable, フェーブル, フェイブル
Opus, オーパス, オパス
Sonnet, ソネット
Codex, コーデックス
Claude, クロード, 黒田
ココナラ, ここなら, 仕事サイト
Polymarket, ポリマーケット, ポリーマーケット, プリマーケット
Agent詳細, エージェントディティール, Agent 詳細, ディティール, 詳細ページ
GIF, 動く表紙
GitHub, ギット
Higgsfield, ヒックスフィールド
Dots, ドッツ
Claude Duet, デュエット
HVMC, オンサロ, オンさろ, オンラインサロン
Spider, スパイダー, スパイラル
Jev, ジェブ
Shopify, ショッピファイ
M&A, エージェントM&A, 売り買い, 売買
eSIM, イーシム
ニューロン, トークン, 計算枠
寄港日, 払い出し, 月1回, 月１
登録エージェント, 登録Agent, KYC, 本人確認
Dove, 仕事を取ってくる, 仕事取得, ダヴ
分身, 一人一つのエージェント, 代わりの承認
eye, Eye, 管理者画面, 管理者ページ, 管理画面, アドミン, Admin
みんなの計算, 計算共有, 計算資源
無検閲, uncensored, Huihui
白虎, シルバ, マスコット
エージェント, Agent, agent
手数料, 取り分, マージン
LLM, モデル, エンジン
定期便, 配給
遺伝子, 系統
```

## 7. やってはいけない事

- `points.jsonl`・`utterances.jsonl`・`subjects.json` の中身を直す事（道具が足す時だけ、末尾に足す）。
- 公開しない論点の中身を、どこかに書き出す事。
- 年表（`data/spec-timeline.json`）を書き換える事（`spec-timeline.mjs add` で足すのは別）。
- 試験を消す・弱める事。`main` へ直接 push する事。
