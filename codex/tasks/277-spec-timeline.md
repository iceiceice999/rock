# 277 — 仕様の年表を作る（決定 1 つを 1 つの点にして、README の一番下に出す）

作成: 2026-12-13（Claude Fable 5.2）。実装する人（Sonnet。見る役は Opus）への作業票です。

本人の指示（2026-12-13 18:54）:「githubに会話系とか思いつきとかclaudeに打ち込んだ情報で新しいシステムとか仕様とか取り入れられる外部システムとかは全部その日の日付とこういう仕様に変更みたいな感じで分野ごとにタイムライン作って点が話した内容（つまり実装したもの）とその日付が書かれて何個も点がつながってどの項目は何日にこういう仕様にしたなみたいなのがわかるようにしてreadmeの一番下に追加して。項目は、eveの仕様、noahの仕様、ディティールにある内容、チャット機能、トークンの仕組み、マーケットプレイスの仕組み、、、などなど色々あると思うから全部考えて作って載せて」「原因解明と2度とそういうことが起こらないようにして」。

読む順: この 1 枚 → [なぜ見落としたか](../../docs/noah/why-a-decision-was-missed-20261213.md)（5 章の表が、この作業の目的）。

## 1. 作る物（7 つ）

### 1.1 データ `data/spec-timeline.json`

形:

```json
{
  "version": 1,
  "areas": [ { "id": "eve", "label": "Eve の仕様" } ],
  "points": [
    {
      "id": "2026-12-11-market-a1b2c3",
      "date": "2026-12-11",
      "time": "17:59",
      "area": "market",
      "title": "名義を売った時の手数料は 16%",
      "detail": "払うのは売り手。使う事には % をかけない。",
      "source": { "file": "docs/structure/07-decisions-from-minutes.md", "key": "2026-12-11 本人指示（17:08・17:59・18:17" },
      "status": "code",
      "evidence": "lib/noah-akira-config.ts"
    }
  ]
}
```

- `areas` は、次の 18 個を、この順で入れる。

| id | label |
| --- | --- |
| eve | Eve の仕様 |
| noah-find | Noah の棚・検索・集める仕組み |
| noah-detail | Agent の詳細（ディテール） |
| noah-connect | つなげる・動かす・クラウド |
| chat | チャット・音声 |
| token | トークン（ニューロン・計算枠） |
| market | マーケットプレイス（売り買い・評価額・予測） |
| money | お金（決済・払い出し・定期便） |
| character | キャラクター・遺伝子 |
| esim | eSIM・料金・本人確認 |
| compute | みんなの計算・端末の LLM |
| earn | 稼ぐ仕組み |
| device | mii・RockstarOS |
| safety | 安全・法律・規約 |
| brand | 見た目・ブランド・入口 |
| ops | 進め方・リポジトリの決まり |
| external | 取り入れた外の仕組み |
| other | そのほか |

- `status` は 5 つ: `code`（コードあり）・`docs`（設計書だけ）・`none`（まだ無い）・`unchecked`（未確認）・`replaced`（置き換え済み）。
- `time` は、無ければ `null`。`evidence` は、無ければ `""`。
- `source.key` は、出どころの行を見つけるための文字。決定の記録の行なら、行の先頭の `- ` や `| ` を除いた、最初の 40 字。行番号は使わない（記録は上に足すので、番号がずれる）。
- `id` は `<date>-<area>-<title の sha1 の先頭 6 字>`。同じ id ができたら、後ろに `-2`、`-3` を付ける。
- 並びは、日付の新しい順。同じ日は、時刻の新しい順（時刻の無い物は後）。その後は id の順。

**最初のデータ。** 頼む時に渡す下書き（点の JSON の配列が 10 個と、今日の点が 1 個）を 1 つにまとめて作る。下書きの点は `line`（決定の記録の行番号。main `e03b5385` の時の番号）を持っている。まとめる時に、`git show e03b5385:docs/structure/07-decisions-from-minutes.md` のその行を読み、`source.key` に直す。日付と題が全く同じ点は、1 つにする。`area` が表に無い値の点は `other` にする。

### 1.2 道具 `scripts/spec-timeline.mjs`

外の物を足さない。Node だけで動かす。命令は 4 つ。

| 命令 | する事 |
| --- | --- |
| `node scripts/spec-timeline.mjs sync` | データから、1.3〜1.5 の出力を全部書き直す |
| `node scripts/spec-timeline.mjs check` | 1.6 の検査。だめなら、何がだめかを日本語で出して、終了コード 1 |
| `node scripts/spec-timeline.mjs open [分野の id]` | 状態が `none` と `docs` の点を、新しい順に出す。「まだコードになっていない決定」の一覧 |
| `node scripts/spec-timeline.mjs add --date … --time … --area … --title … --detail … --status … --evidence … --source-file … --source-key …` | 点を 1 つ足して、並べ直して保存する。`--time`・`--evidence` は省ける |

`package.json` に `"timeline:sync"` と `"timeline:check"` を足す。`"repository:check"` の最後に ` && node scripts/spec-timeline.mjs check` を足す（これで `npm run verify` と CI に入る）。

### 1.3 README の一番下

`README.md` の一番下（今ある `</details>` の後）に、次の形を足す。`<!-- spec-timeline:start -->` から `<!-- spec-timeline:end -->` までを、`sync` が書き直す。

```
<!-- spec-timeline:start -->
<a name="timeline"></a>
## 仕様の年表

話して決めた仕様を、分野ごとに、日付の点で並べた物です。● コードあり　◐ 設計書だけ　○ まだ無い　◌ 未確認　✕ 置き換え済み。状態は、言葉の検索で付けた粗い物です。全部の点は[年表の入口](docs/timeline/README.md)にあります。

![仕様の年表の全体図](docs/assets/spec-timeline.svg)

<details>
<summary><b>Eve の仕様</b>　点 57・最新 2026-12-13</summary>

● 2026-12-13 18:54　**題**　— 説明<br>
│<br>
◐ 2026-12-11 03:06　**題**　— 説明<br>
│<br>
（新しい順に 10 点まで）

[この分野の全部の点（57）](docs/timeline/eve.md)

</details>
（18 の分野を、1.1 の表の順で。点が 0 の分野は出さない）
<!-- spec-timeline:end -->
```

- 題と説明の中の `|`・`<`・`>`・`*`・`_`・`` ` `` は、Markdown を壊さないように逃がす。
- README の「200 行以内」の決まりは、この節を数えない（`AGENTS.md` §5 に書く。1.7）。`<!-- spec-timeline:start -->` より上は、1 字も変えない。

### 1.4 分野ごとのページ `docs/timeline/<id>.md` と入口 `docs/timeline/README.md`

- 分野ごとのページ: その分野の全部の点。月ごとの見出し（`## 2026-12`）の下に、新しい順。1 点は、次の形。
  `● 2026-12-11 17:59　**題**　— 説明　〔コードあり: \`lib/…\`〕　[出どころ](../structure/07-decisions-from-minutes.md#L13)`
  行番号（`#L13`）は、`sync` の時に、`source.key` を含む最初の行を探して付ける。見つからない時は、行番号無しでファイルだけにリンクする。点と点の間に `│` の行を入れて、つなげる。
- 入口: 分野の表（分野・点の数・状態ごとの数・最新の日付・ページへのリンク）、印の意味、点の足し方（`add` の例）、状態の直し方、「質問する前にここを読む」という 1 文。
- どちらも、`sync` が全部書き直す。手で直さない、と先頭に書く。

### 1.5 全体図 `docs/assets/spec-timeline.svg`

- 幅 1000。分野 1 つが 1 行（高さ 28）。左に分野の名前（幅 250）。右に時間の軸（一番古い点の月の初めから、一番新しい点の月の終わりまで）。
- 行ごとに、最初の点から最後の点まで、細い線（太さ 1）を 1 本引く。その上に、点を置く。同じ分野・同じ日の点は 1 つの丸にまとめ、半径を `3 + 1.5 × √(その日の点の数)`（最大 10）にする。
- 丸の色は、その日の点で一番多い状態の色。`code` `#1D9E75`、`docs` `#EF9F27`、`none` `#E24B4A`、`unchecked` `#B3B3B3`、`replaced` は中が空の丸（線 `#878787`）。
- 字と軸の線は `#878787`（明るい画面でも暗い画面でも読める色）。背景は透明。月の目盛り（`2026-09` など）を上に出す。下に、色の意味を 1 行で出す。
- `<title>` と `<desc>` を入れる。外のフォントや画像を読み込まない。

### 1.6 検査（`check`）

次のどれかに当たったら、落とす。

1. データの形が違う（項目が足りない、`area`・`status` が表に無い、日付が `YYYY-MM-DD` でない、id が重なる）。
2. `sync` をもう一度したら、出力のどれかが変わる（README の節・`docs/timeline/*.md`・SVG が、データと合っていない）。
3. 決定の記録（`docs/structure/07-decisions-from-minutes.md`）の、`- 2026-12-13` 以降の日付で始まる行のうち、どの点の `source.key` にも当たらない行がある（新しい決定に、点が無い）。当たるかどうかは、行が `source.key` を含むかで見る。

落とさずに知らせるだけの物: 直近 14 日の日付で、状態が `none` か `docs` の点の数と、その題（10 個まで）。

### 1.7 決まりの文

- `AGENTS.md`（120 行以内を守る。今 115 行）に 3 行足す。
  - §1 の「読み方の決まり」の最後に: `- 本人に質問する前と、仕様を考える前に、その分野の年表（\`docs/timeline/<分野>.md\`）と \`node scripts/spec-timeline.mjs open <分野>\` を読む。決まっている事を聞き直さない。`
  - §3 の最初の行の後に: `- 会話で仕様が決まったら、その日のうちに 3 つをそろえる: ① 07 に行を足す（1 行に 1 つの話題）、② \`node scripts/spec-timeline.mjs add\` で点を足す（決定 1 つに 1 点。状態つき）、③ コードを直すか作業票を作る。実装が入ったら点の状態を直し、\`npm run timeline:sync\`。`
  - §5 の README の行の後に: `- README の一番下の「仕様の年表」は \`npm run timeline:sync\` が書き直す節で、200 行の数に入れない（2026-12-13 本人指示）。`
- `CLAUDE.md` の §6 の最初の行の後に 1 行: `- 質問する前に、その分野の年表（\`docs/timeline/<分野>.md\`）を読む。決まっている事は聞かない。`
- `docs/README.md` に、`docs/timeline/` の 1 行を足す。
- `data/repo-areas.json` に、`docs/timeline/`・`data/spec-timeline.json`・`scripts/spec-timeline.mjs` を、役割 `overview` に入れる（今の定義の書き方を読んでから、同じ書き方で）。`npm run map:sync` と `npm run map:check`。

## 2. 試験

`tests/spec-timeline.test.mjs`（`node:test`）を足す。

1. 見本のデータ（点 5 つ。分野 2 つ。状態 5 種）から、README の節・分野のページ・SVG の文字列を作る関数が、決まった文字列を返す。
2. `sync` を 2 回続けても、2 回目は何も変わらない。
3. 題に `|` や `<` が入った点で、出力が壊れない。
4. `add` が、id を正しく付け、並べ直す。同じ題を 2 回足すと、2 つ目の id に `-2` が付く。
5. 検査 3 が、点の無い新しい行を見つける。

道具の中の関数（描く・並べる・検査する）は、ファイルを読み書きする所と分けて、試験から呼べるようにする。

## 3. する事（この順）

1. 頼まれた枝（`claude/decisions-20261213` の続き、または指定の枝）で作業する。`pwd` で場所を確かめる。
2. 1.2 の道具と 2 の試験を書く。`node --test tests/spec-timeline.test.mjs` が通る。
3. 1.1 の最初のデータを作る。点の数と、状態ごとの数を、PR 本文に書く。
4. `npm run timeline:sync`。README の一番下・`docs/timeline/`・SVG ができる。README の、節より上が変わっていない事を `git diff` で確かめる。
5. 1.7 の決まりの文。`wc -l AGENTS.md` が 120 以下。
6. `npm run timeline:check`・`npm run repository:check`・`npm run project:check`・`node --test tests/spec-timeline.test.mjs` が通る。`npm run verify` は長いので、通らない段があったら、その段が自分の変更のせいかを見て、自分のせいなら直す。前から落ちている段は、PR 本文に書く。
7. `CHANGELOG.md` の先頭に 1 行。`codex/tasks/00-index.md` の 277 の行に ✅ と PR 番号。
8. commit（author は `noellesugar99 <noellesugar99@users.noreply.github.com>`）。push。PR。

## 4. 守る事

- 決定の記録（07）の中身は変えない。
- 状態を、確かめずに `code` にしない。下書きの状態を、そのまま使う。
- README の、節より上を変えない。試験を消さない。
- 迷った所は、止まらずに、この作業票の考え方に近い方で進め、PR 本文の「自分で決めた事」に書く。

## 5. 終わったと言える条件

- README の一番下に、年表の節と全体図が出ている。18 の分野のうち、点のある分野が全部ある。
- `docs/timeline/` に、入口と、分野ごとのページがある。
- `npm run timeline:check` が通る。点の無い新しい行を足すと、落ちる（試験で確かめてある）。
- `node scripts/spec-timeline.mjs open` が、まだコードになっていない決定を出す。
- `AGENTS.md` が 120 行以内。
