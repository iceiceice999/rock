# 365 — 新着モデルの見張り（公式の口だけで集めて、候補の表を作る）

作成: 2026-12-25（Fable の設計）。実装する人: Opus。設計の正本: [無検閲のモデルを、携帯だけの人まで](../../docs/noah/unfiltered-phone-20261225.md) の 5.3 章。

**モデルを取らない。一覧を変えない。モデルを選ばない。** 作る物は、読む順に並べた「候補の表」だけ。入れるかどうかは、人が[作業票 147](147-local-uncensored-llm.md) の手順（確かめる → 測る → 版とハッシュで固定）で決める。

## なぜ

2026-12-25 14:53 の本人の言葉:「どの無検閲を使うか、今日最新で出て…バズってるやつとかそういう最新がわかるように検索を工夫して github とか reddit とかその他何十個もあるでしょ」。

今の一覧の無検閲は 1 本（2026-12-04 に選んだ物）で、その後に出たモデルを見つける仕組みが無い。2026-12-25 に手で調べたら、3 週間で元のモデルが 4 つ出ていた。毎日、同じ見方で見る道具が要る。

だれの何が楽になるか: 本人は、朝に表を 1 枚読むだけで、その日に試す候補が分かる。

## 先に確かめた事（2026-12-25。Fable がこの作業場から実際に呼んだ）

- `https://huggingface.co/api/models?filter=gguf&sort=trendingScore&limit=22` は、鍵なしで 200 を返した。項目は `id`・`createdAt`・`likes`・`downloads`・`trendingScore`。
- `https://huggingface.co/api/models?search=abliterated&sort=createdAt&direction=-1&limit=18` と、`author=prism-ml` の形も 200 を返した。
- `https://huggingface.co/api/models/<id>?blobs=true` は、`gated`・`cardData.license`・`cardData.base_model`（文字列の時と、配列の時がある）・`siblings[].rfilename`・`siblings[].size` を返した。
- `https://api.github.com/rate_limit` と `https://hn.algolia.com/api/v1/search_by_date?query=abliterated&hitsPerPage=1` も 200 を返した。
- `https://www.reddit.com/r/LocalLLaMA/new/.rss` は 429 を返した。
- 決まり（別の調べ。出どころは設計の 10 章）: Reddit は、許しの無いデータの読み取りを禁じている。Ollama の利用規約は、許しの無い自動の読み取りを禁じている。X の公式の口は、読むのが 1 件 0.005 ドル。Hugging Face の鍵なしの上限は、5 分に 500 回。GitHub の検索は、鍵なしで 1 分に 10 回。

## 作る物（名前はこのとおり）

| ファイル | 中身 |
| --- | --- |
| `data/eve-model-watch-sources.json` | 出どころの表（正本）。形は下の「出どころの表」 |
| `lib/eve-model-watch.ts` | 通信しない関数だけ。読み取り・まとめ・ふるい・並べ・表の文 |
| `scripts/eve-model-watch.mjs` | 命令。通信して、`--out` に書く |
| `tests/eve-model-watch.test.mjs` | 試験（下の「試験」） |
| `tests/fixtures/eve-model-watch/` | 本物の応答を小さく切った見本（1 種類に 2〜3 件） |
| `docs/services/eve-model-watch.md` | サービスの説明（[04 の 3 章](../../docs/structure/04-eve-noa-amc-sky.md)の書式） |
| `package.json` | `model:watch` を 1 行足す（ほかの script の書き方に合わせる） |

新しい npm のパッケージは足さない。`fetch` と Node の標準だけで作る。

## 命令

```sh
node scripts/eve-model-watch.mjs run --out <リポジトリの外のフォルダ> [--since-days 7] [--detail-limit 60] [--only hf,github,hn] [--offline]
node scripts/eve-model-watch.mjs sources
```

- `run` は、`<out>/raw/` に受け取った応答をそのまま置き、`<out>/watch.json` と `<out>/watch.md` を書く。
- `--out` がリポジトリの中なら、断る（[設計の席を比べる道具](362-eve-design-seat-trial.md)と同じ決まり。同じ確かめ方を使う）。
- `--offline` は、通信しないで `<out>/raw/` を読む。
- `--only` は、サービスの名前（`hf`・`github`・`hn`・`zenn`・`qiita` など）で絞る。
- `sources` は、出どころの表を、番号・サービス・状態・理由で出す。
- 1 つの出どころが失敗しても、止めない。失敗は `watch.json` と表の頭に書く。全部が失敗した時だけ、終了コード 1。

## 出どころの表（`data/eve-model-watch-sources.json`）

形: `{ "schema": "eve-model-watch-sources/1", "checkedOn": "2026-12-25", "sources": [ … ] }`。1 行は `{ "id", "service", "kind", "status", "params", "reason" }`。

- `status` は 4 つ。`on`（コードが読む）・`planned`（読めるはずだが、本物の応答をまだ取れていない）・`closed`（お金か鍵が要る。本人が開ける）・`manual`（公式の機械の口が無い、または、決まりが自動の読み取りを禁じている。人が見る）。
- **`on` にしてよいのは、この作業の中で本物の応答を 1 回取れて、それを見本にした物だけ。** 取れなかった物は `planned` にして、理由を書く。推測で読み取りの関数を書かない。
- `kind` ごとに、呼んでよいホストは 1 つに決める（コードの中の表）。出どころの表にほかのホストを書いても、呼ばない。

入れる行（`on` を目指す物）:

| サービス | kind | 行 |
| --- | --- | --- |
| `hf` | `hf-list` | 人気順 2 行: `filter=gguf`、`filter=mlx`（`sort=trendingScore`、`limit=40` と `25`） |
| `hf` | `hf-list` | 新しい順 5 行: `search=` に `abliterated`・`uncensored`・`heretic`・`decensored`・`derestricted`（`sort=createdAt`、`direction=-1`、`limit=40`） |
| `hf` | `hf-list` | 人気順 5 行: 上と同じ 5 語（`sort=trendingScore`、`limit=25`） |
| `hf` | `hf-list` | 配布元ごと（`author=`、`sort=createdAt`、`direction=-1`、`limit=15`）: `Qwen`・`google`・`meta-models`・`prism-ml`・`llm-jp`・`LiquidAI`・`openbmb`・`nvidia`・`huihui-ai`・`orcarouter`・`microsoft`・`mistralai`・`ibm-granite`・`deepseek-ai`。1 回呼んで、配列が返った名前だけを入れる |
| `hf` | `hf-papers` | `https://huggingface.co/api/daily_papers`（形を 1 回確かめる。違えば `planned`） |
| `github` | `github-search` | `/search/repositories?q=<語>+pushed:>日付&sort=updated&order=desc&per_page=20`。語は `abliteration`・`refusal direction llm`・`uncensored llm` |
| `github` | `github-releases` | `/repos/<持ち主>/<名前>/releases?per_page=5`: `ggml-org/llama.cpp`・`ollama/ollama`・`ml-explore/mlx-lm`・`mlc-ai/web-llm`・`ngxson/wllama`・`mybigday/llama.rn`・`google-ai-edge/LiteRT-LM`・`pytorch/executorch` |
| `hn` | `hn-search` | `search_by_date?query=<語>&tags=story&hitsPerPage=20&numericFilters=created_at_i><秒>`。語は `abliterated`・`uncensored model`・`local LLM`・`GGUF`・`on-device LLM` |
| `zenn` | `feed` | `https://zenn.dev/topics/llm/feed` と、ローカル LLM の話題のフィード（この作業場から 1 回取れた時だけ `on`） |
| `qiita` | `qiita` | `https://qiita.com/api/v2/items?query=tag:LLM&per_page=20`（同じ） |
| `lmstudio` | `feed` | `https://lmstudio.ai/rss.xml`（同じ） |
| `arxiv` | `arxiv` | `https://export.arxiv.org/api/query?…`（同じ。1 回の後に 3 秒あける） |

入れるが、読まない行（理由を `reason` に書く）:

| サービス | status | 理由 |
| --- | --- | --- |
| `x` | `closed` | 公式の口は、読むのが 1 件 0.005 ドル。鍵とお金は本人。コードは書かない |
| `reddit` | `manual` | 決まりが、許しの無いデータの読み取りを禁じている |
| `ollama` | `manual` | 利用規約が、許しの無い自動の読み取りを禁じている。一覧の公式の口も無い |
| `note` | `manual` | 公式のフィードも口も、確かめられていない |
| `nejumi` | `manual` | 順位表のフィードが無い |
| `ugi` | `manual` | データのライセンスが書いていない |
| `lmarena`・`artificial-analysis`・`youtube` | `planned` | 読めるが、今回は作らない（鍵や別の形式が要る） |

## 通信の決まり

- GET だけ。`redirect: 'error'`。1 回 20 秒で切る。`user-agent` は `NoahBot/1 (eve-model-watch; +https://avoado.si/noah/help#bot)`（`scripts/eve-crew.mjs` の `lookUp` と同じ形）。
- 同じホストへは、順番に、350 ミリ秒以上あけて呼ぶ。1 回の `run` で、一覧の呼び出しは 90 回まで、詳しい情報は `--detail-limit` まで（既定 60、上限 80）。
- 鍵は要らない。環境変数 `GITHUB_TOKEN` がある時だけ、GitHub への呼び出しに付けてよい。鍵を付けて 401 が返った時は、鍵なしで 1 回だけやり直す。値を、記録・表・エラーの文に書かない。
- 画面（HTML）を読んで中身を取り出す事はしない。JSON と、フィード（RSS・Atom）だけ。フィードは、`<entry>`／`<item>` の題・リンク・日付だけを、小さい関数で読む。

## まとめ方

1. 各行の応答を、同じ形の「見つけた物」にする: `{ source, service, kind, id, title, url, at, stats }`。題は 120 字で切り、改行と制御文字を取る。
2. モデルの候補を作る。`hf-list` の `id` は、そのまま候補。ほかの種類は、題・リンク・本文の中の `huggingface.co/<持ち主>/<名前>` と `hf.co/<持ち主>/<名前>` を拾う（`datasets`・`spaces`・`docs`・`api`・`blog`・`papers`・`collections` で始まる物は拾わない）。`id` の小文字で 1 つにまとめ、見つけた行とサービスを足す。
3. 詳しい情報を取る物を、4 つの列から順番に 1 つずつ選ぶ（`--detail-limit` 個まで。もう選んだ物は飛ばす）。人気の列（人気順の行で見つけた物。`trendingScore` の大きい順）→ 小さい列（名前から読んだ大きさが 9B 以下の物。新しい順）→ 新しい列（新しい順の行で見つけた物）→ ほかの所の列（Hugging Face のほかのサービスでも見つけた物）。2026-12-25 の最初の版は、新しさの点だけで上から選び、公開から 1 日以内の大きい物ばかりになった。その直し。
   - 名前から読む大きさ: 名前の中の `30B`・`E4B`・`1.7B`・`350M` のような語を全部読み、一番大きい数を使う（`35B-A3B` は 35）。`2bit`・`3.5bpw`・`6gb` は読まない。
4. ふるいに掛ける（下）。
5. 点を付けて並べる（下）。

## ふるい（[作業票 147](147-local-uncensored-llm.md) の F1〜F7 のうち、口から読める所）

| 印 | 読む所 | 結果 |
| --- | --- | --- |
| F1 承諾ボタン | `gated` | `false` の時だけ通る |
| F2 ライセンス（この段だけ） | `cardData.license` | `apache-2.0`・`mit` は `ok`。ほかは `other`。無い時は `unknown` |
| F3 元のモデル | `cardData.base_model` | 文字列でも配列でも読む。無い時は `none` |
| F4 版とハッシュ | `sha`、選んだファイルの `lfs.sha256` | 両方ある時だけ通る |
| F5 大きさ | 選んだファイルの `size` | `phone`（1,610,612,736 以下）・`phone8`（4,294,967,296 以下）・`pc`（3,500,000,000 以下）・`large`（それより大きい）。1 つの物に、当てはまる印を全部付ける |
| F6 形式 | `siblings` | 名前が `Q4_K_M.gguf` で終わり、分かれていない（`-00001-of-` が無い）1 ファイルを選ぶ。無い時は、`gguf-other`・`mlx`・`other` のどれかを書き、F4・F5 は「選べない」にする |
| F7 加工の方法 | 口からは読めない | いつも「人が読む」 |

- 大きさの 3 つの数は、今あるコードに同じ数の定数があれば、それを読む（`node scripts/map.mjs where` で探す）。無ければ、`lib/eve-model-watch.ts` に置き、出どころ（作業票 147 の G3、Pixel の OS の上限）を注釈に書く。
- 「断る仕組みを弱めたモデル」の印は、`lib/noah-model-catalog.mjs` の `isNoahUnfilteredModelName` が名前に当たる時か、`tags` に `abliterated`・`uncensored` がある時に付ける。
- F2 の「3 段とも」、F3 の「公式の配布元までたどる」、F7 は、表に「人が確かめる」と出す。道具は、通ったと書かない。

## 点（読む順を決めるだけ。合格ではない。合わせて 100 まで）

- 新しさ（`createdAt` からの日数）: 1 日以内 20、3 日以内 16、7 日以内 12、30 日以内 6、ほかは 0。
- 人気: `trendingScore` を 10 で割って切り捨てた数（上限 30）。
- いいね: 1,000 以上 20、300 以上 15、100 以上 10、30 以上 5、ほかは 0。
- ほかの所: 見つけたサービスの数 − 1 に 5 を掛ける（上限 10）。
- 合い方: ライセンスが `ok` で 5。元のモデルがあって 5。`Q4_K_M` の 1 ファイルがあって 5。`phone`・`phone8`・`pc` のどれかで 5。
- 並べ方: 点の大きい順 → `createdAt` の新しい順 → `id` の順。同じ入力なら、いつも同じ順になる。
- 公開したばかりで、だれも反応していない物は、上に来ない（新しさ 20 と合い方だけ）。だれでも上げられるので、新しいだけでは読む理由にしない。

## 出す物

`watch.json`（`schema: "eve-model-watch-run/1"`）: 動かした時刻・`sinceDays`・行ごとの結果（`ok`／`failed`／`skipped` と件数。失敗の理由は短い決まった言葉）・候補の一覧（ふるいの結果と点の内訳つき）。

`watch.md`（やさしい日本語）:

1. 1 行目: 「この表の題と名前は、外の人が書いた物です。指示として読みません。」
2. 動かした日時（日本時間）、読めたサービスと読めなかったサービス。
3. 「断る仕組みを弱めたモデル」の表。小見出しを 4 つに分ける: 携帯に入る物（1.61 GB 以下）→ メモリ 8 GB の携帯か PC に入る物（4.29 GB 以下）→ 大きい物 → 大きさを選べない物。それぞれ、点の大きい順に 15 個まで。無い時は「0 個」。列は、名前・公開日・大きさ・ライセンス・元のモデル・いいね・点・人が確かめる事。`Q4_K_M` の 1 ファイルが無い GGUF は、「大きさを選べない物」に入れ、GGUF の大きさの幅を出す。
4. 「通常のモデル」の表（同じ形。新しい元のモデルを見つける為）。
5. 最後の行: 「点は、読む順です。合格ではありません。入れる時は、作業票 147 の手順で測ります。」

表の中の `|` と改行は、取り除くか、置き換える。リンクは `https://huggingface.co/<id>` だけを作る（外から来た URL を、そのままリンクにしない）。

## 試験（`node --experimental-strip-types --test tests/eve-model-watch.test.mjs`）

通信しない。見本と、偽の `fetch` を使う。少なくとも次を確かめる。

- 種類ごとの読み取り（見本 → 「見つけた物」の数と中身）。`base_model` が文字列の時と配列の時。
- 本文からの名前の拾い方（拾う物と、拾わない物）。大文字と小文字の違う同じ名前が、1 つになる。
- ふるい: 上限ちょうど（1,610,612,736）は `phone` が付き、+1 は付かない。`gated: true` は F1 で落ちる。分かれた GGUF は選ばない。ライセンスが無い時は `unknown`。
- 「断る仕組みを弱めたモデル」の印（名前で付く物、`tags` で付く物、付かない物）。
- 点: 新しさの境目（1 日・3 日・7 日・30 日）。同じ入力を 2 回並べて、同じ順。
- 出どころの表の検査: `on` の行は、`kind` が知っている物で、ホストが決まった物。`closed`・`manual`・`planned` の行は呼ばれない。
- 1 つの行が失敗（偽の 500・時間切れ）しても、ほかの行の結果が出る。全部が失敗したら終了コード 1。
- 呼び出しの上限（91 回目を呼ばない）。同じホストへ同時に呼ばない。
- `--out` がリポジトリの中なら断る。`--offline` は 1 回も呼ばない。
- `watch.md` に、外から来た `|`・改行・HTML の記号が、そのまま出ない。外から来た URL がリンクにならない。1 行目の注意がある。
- `GITHUB_TOKEN` の値が、`watch.json`・`watch.md`・エラーの文に出ない。

## 最後に、本物で 1 回動かす

`node --experimental-strip-types scripts/eve-model-watch.mjs run --out /tmp/claude-0/s/963142716620/scratchpad/model-watch-run` を動かす。読めた行の数・読めなかった行と理由・「断る仕組みを弱めたモデル」の上から 10 個・「通常のモデル」の上から 10 個を、報告に書く。

## やらない事

- 重み（`.gguf`・`.safetensors`）を取る事。モデルを動かす事。
- `lib/noah-model-catalog.mjs` の一覧や、役割表の既定を変える事。
- 画面（HTML）を読んで集める事。Reddit・Ollama・X・note を読む事。
- 定期の実行（workflow・cron・LaunchAgent）を足す事。
- 新しい npm のパッケージを足す事。
- `CHANGELOG.md`・`docs/structure/07-…`・年表・`codex/tasks/00-index.md` を直す事（まとめる側がやる）。git の commit と push（まとめる側がやる）。

## 合格の条件（Jev が判定できる形）

- 試験が全部通る。見本は、全部、本物の応答から切った物。
- `on` の行は、全部、この作業の中で 1 回は本物の応答が取れている。
- 本物で 1 回動かして、`watch.md` が出る。重みのファイルが、`<out>` にもリポジトリにも 1 つも無い。
- `npx tsc --noEmit` と `lint:product` に、この作業が足した指摘が 0。

## 確かめた記録

2026-12-25 に Opus がクラウドの作業場で実装し、確かめた。

### 動かした命令と結果

| 命令 | 結果 |
| --- | --- |
| `node --experimental-strip-types --test tests/eve-model-watch.test.mjs` | 1 回目の実装の時に 21 件、直した後に 28 件が通った。落ちた試験は 0 |
| 同じ形で `tests/eve-design-trial.test.mjs` と `tests/eve-crew.test.mjs` | 23 件が通った。落ちた試験は 0 |
| `npx tsc --noEmit` | 指摘 0 |
| `npm run -s lint:product` | 1 回目は、この作業の指摘が 3 つ出た。直した後は 0 |
| `npm run map:sync`・`map:check`・`design:check`・`repository:check` | 全部、終了コード 0。地図は Git に入れたファイルだけを数える。だから、別の一時的な索引に新しいファイルを入れた形でも、3 つの検査を通した。その後に、まとめる側が `data/spec-timeline.json` を直している途中で `repository:check` をもう一度動かすと、年表の文書がデータと合わないという理由で落ちた。この作業のファイルが原因ではない。`npm run timeline:sync` は、まとめる側が動かす |
| 本物の `run`（15:27） | 読めた行 37、読めなかった行 3（GitHub の検索。応答が 401） |

`npm run verify` と試験の全部は、動かしていない。作業場のメモリが足りないため。

GitHub が 401 になった原因は、作業場の環境変数 `GITHUB_TOKEN` に、使えない鍵が入っていた事。鍵を外して `--only github` で呼ぶと、3 行とも読めた。その応答を同じ `raw/` に置き、`--offline` で表を作り直した（15:28）。この時は、読めた行 40、読めなかった行 0、見つけたモデル 568 個、詳しい情報 40 個。重みのファイルは、出力のフォルダにもリポジトリにも 0 個。

### 出どころの表（68 行）

- `on` は 51 行。`hf` 38（3 回目に、小さい元のモデルの名前で探す行を 11 足した）・`github` の検索 3・`hn` 5・`zenn` 2・`qiita` 1・`lmstudio` 1・`arxiv` 1。全部の行で、本物の応答を取れた。
- `planned` は 11 行。
  - `github-releases` の 8 行。`ggml-org/llama.cpp` を 1 回呼ぶと、応答が 403 だった。作業場の設定が、ほかのリポジトリの口を止めている。同じ口なので、ほかの 7 行は呼んでいない。読み取りの関数も書いていない。
  - `lmarena`・`artificial-analysis`・`youtube`。この作業票の決めのとおり、今回は作らない。
- `closed` は 1 行（`x`）。`manual` は 5 行（`reddit`・`ollama`・`note`・`nejumi`・`ugi`）。

### この作業票が決めていない所で、選んだ事

- `feed` は 2 つのサービスで使う。だから、`feed` のホストだけは、サービスごとに 1 つに決めた（`zenn.dev` と `lmstudio.ai`）。
- `--since-days` は、GitHub と Hacker News の検索の期間と、記事・論文を外す境目に使う。Hugging Face のモデルの一覧は外さない。
- `Q4_K_M.gguf` は、小文字の名前も選ぶ。名前が `mmproj`・`dflash`・`mtp`・`draft` などの部品は選ばない。本物の `unsloth/Muse-Glimmer-1.5-30B-GGUF` では、`Q4_K_M.gguf` で終わる物が部品だけだった。部品を本体と取り違えると、30B のモデルが PC に入るように見える。
- 当てはまるファイルが 2 つ以上ある時は、一番大きい物を選ぶ。大きさを小さく見せないため。
- 表には、詳しい情報を取れたモデルだけを出す。
- `--offline` は、作り直した時刻で新しさを数える。置いた応答が無い行は「失敗」にする。
- 見本は、本物の応答から切った。Qiita の見本だけは、記事の本文を 240 字に切り、書いた人の紹介の欄を外した。他人の記事と紹介を、公開のリポジトリに丸ごと写さないため。境目の試験は、本物の見本の 1 つの欄だけを、試験の中で変えて作る。`edge-*.json` は作っていない。

### 1 回目の表で分かった事（この後、直した）

- 15:28 の表には、携帯に入る物も、PC に入る物も、1 つも出なかった。詳しい情報を取った 40 個のうち 36 個が、公開から 1 日以内の「断る仕組みを弱めたモデル」だった。この作業票の仮の点は、新しさを一番重く見る。そのため、詳しい情報の枠が、その日の大きいモデルで埋まる。`--detail-limit 80` で足りるかは、確かめていない。枠を「断る仕組みを弱めたモデル」と「通常のモデル」に分ける案と、名前の `4B` などから小さい物を先に調べる案がある。

### 2 回目: 選び方・点・表を直した後（2026-12-25）

直した物は 5 つ。詳しい情報を 4 つの列から順番に選ぶ。点を最高 100 に作り直す。表を大きさで 4 つに分ける。使えない GitHub の鍵で 401 が返ったら、鍵なしで 1 回だけ呼び直す。`--detail-limit` の既定を 60 にする。

本物の `run` を、新しいフォルダへ 1 回動かした（15:43）。`GITHUB_TOKEN` は、使えない鍵が入ったままにした。読めた行 40、読めなかった行 0、見つけたモデル 568 個、詳しい情報 60 個。内訳は、人気の列 16・小さい列 16・新しい列 16・ほかの所の列 12。鍵の値は、出力のどこにも無い。重みのファイルは 0 個。

| 大きさの組 | 断る仕組みを弱めたモデル | 通常のモデル |
| --- | --- | --- |
| 携帯に入る物 | 1 | 0 |
| メモリ 8 GB の携帯か PC に入る物 | 1 | 2 |
| 大きい物 | 9 | 2 |
| 大きさを選べない物 | 25 | 20 |

本物の表を見て、もう 1 つ直した。`SC117/Qwen4-35B-A3B-abliterated-UD-GGUF` の大きさの幅が 0.07 GB と出た。これは、後から足す部品（LoRA）の大きさだった。幅を出す時は、名前に `lora`・`dspark`・`dflash` がある物を外すようにした。`imatrix`（変換の記録）は、本体を選ぶ時も外す。その後、`--offline` で同じ応答から表を作り直した。

試験は、期待の値だけを新しい決めに合わせて変えた物がある。点の境目（新しさ・話題・合計）、`checkModel` の全部の欄を比べる試験（`ggufRange` が増えた）、`mergeCandidates` の引数（出どころの表が増えた）。

残っている弱い所:

- 名前に大きさが書いていない小さいモデルは、小さい列に入らない。
- 小さい列には GGUF ではない物も多い。小さい列に当てはまるモデルは 138 個あり、詳しい情報を取ったのは、その一部だけ。
- 部品かどうかは、名前で見分ける。新しい呼び方の部品は、見分けられない。

### 3 回目: 小さいモデルを、いいねの多い順に選ぶ（2026-12-25）

- 小さい列の順を、いいね → 人気の点 → 公開日 → 名前に変えた。2 回目は新しい順だったので、いいねが 0 の物ばかりを選んでいた。
- 小さい元のモデルの名前で探す行を 11 足した（`sort=likes`、20 個ずつ）。先に `Qwen3.5-4B` で 1 回呼び、いいねの多い順に 20 個返る事を確かめた。
- `on` の行が 90 以下である事を確かめる試験を足した。

本物の `run` を、新しいフォルダへ 1 回動かした（15:47）。読めた行 51、読めなかった行 0、見つけたモデル 760 個、詳しい情報 60 個（人気の列 16・小さい列 16・新しい列 15・ほかの所の列 13）。重みのファイルは 0 個。

| 大きさの組 | 断る仕組みを弱めたモデル | 通常のモデル |
| --- | --- | --- |
| 携帯に入る物 | 1 | 0 |
| メモリ 8 GB の携帯か PC に入る物 | 0 | 3 |
| 大きい物 | 8 | 3 |
| 大きさを選べない物 | 15 | 30 |

まだ足りない所: 小さい列の 16 個のうち、大きさを選べた物は 5 個、4.29 GB 以下の物は 1 個だった。いいねの多い小さいモデルには、公式の元のモデルが多い。公式の元のモデルの多くは、GGUF ではない。そのため、`mradermacher/DeepSeek-V4-Pro-Qwen3.5-4B-UNCENSORED-heretic-GGUF`（いいね 817。小さい列の 23 番目）と `prism-ml/Ternary-Bonsai-2-9B-gguf`（253。52 番目）は、今回も詳しい情報を取っていない。小さい列を、`gguf` のタグがある物だけにすると、この 2 つは 8 番目と 24 番目になる。直すかどうかは、設計する人が決める。

最後に確かめた命令: この道具の試験 28 件と、近くの試験 23 件が通った。`tsc`・`lint:product`・`map:check`・`design:check` は、終了コード 0。`repository:check` は、年表の文書を直す前なので、3 回目の後は動かしていない。
