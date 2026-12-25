# 362 — 設計の席を、役割表どうしで比べる（通常版と無検閲版など）

作成: 2026-12-25（Fable）。実装する人: Opus か Codex。設計の正本: [会社として動く Eve](../../docs/noah/eve-company-roles-20261225.md) の 5.2。前提: [役割表](../../docs/services/eve-language.md#crew)（main にある）。

## なぜ

2026-12-25 13:38 の音声メモの言葉:「設計だけ無検閲のやつ多分入れた。でもそれの精度が分からん」。設計の席を無検閲にした役割表（`huihui`）は、まだ 1 回も本物のモデルで動かしていない（[Eve 言語](../../docs/services/eve-language.md#crew)「Huihui、Codex、Mac での実行も未確認」）。

だれの何が楽になるか: 本人は、Mac で命令を 1 つ動かし、作者を隠した設計に点を付けるだけで、「設計の席にどのモデルを置くか」を数で決められる。

## 何を作るか

同じ目標を、役割表ごとの設計の席に渡す。設計できたか・1 回で通ったか・断ったか・必須の語が入ったか・仕事の種類が合うかを機械で数える。その後、作者を隠した設計を人が採点し、まとめる。

端末内だけで動く。新しい通信先は足さない。モデルを呼ぶのは、今ある `designTeam`（`scripts/eve-team-design.mjs`）だけ。

### ファイル

| ファイル | 中身 |
| --- | --- |
| `data/eve-design-trial/goals.json` | 渡す目標 10 個（もうある。中身を変えない） |
| `lib/eve-design-trial.ts` | 計算だけの関数。読み書きと通信をしない。時刻と乱数を読まない |
| `scripts/eve-design-trial.mjs` | コマンド。引数で渡されたフォルダだけに書く |
| `tests/eve-design-trial.test.mjs` | 試験。モデルは偽の応答（`options.chat` と `options.list` を差し替える。`tests/eve-crew.test.mjs` と同じやり方） |

### コマンド

```sh
node scripts/eve-design-trial.mjs run --out <フォルダ> [--crews qwen,huihui] [--goals <ファイル>] [--limit <数>] [--goal <目標の id>]
node scripts/eve-design-trial.mjs blind --out <フォルダ> [--seed <64 文字の 16 進>]
node scripts/eve-design-trial.mjs aggregate --out <フォルダ> [--sheet <ファイル>]
```

- `--crews` は、役割表の書き方（`lib/eve-crew.ts` の `readCrew` が読める文字）をカンマで並べる。既定は `qwen,huihui`。2〜4 個。同じ文字を 2 回書けない。**1 つ目が基準**。
- `--out` は、リポジトリの外のフォルダ。無ければ作る（権限 0700）。リポジトリの中のパスなら、止めて「リポジトリの外のフォルダを指定してください。」と出す。
- `--goals` の既定は `data/eve-design-trial/goals.json`。
- どの命令も、最後に日本語の短いまとめを標準出力に出す。失敗は標準エラーに 1 行で出し、終了値を 2 にする。

### `run` がする事

1. 目標のファイルを読み、形を確かめる（下の「目標の形」）。ファイルの SHA-256 を控える。
2. `<out>/run.json` があれば読む。目標の SHA-256 か役割表の並びが違えば、止めて「別の条件の結果があります。新しいフォルダを指定してください。」と出す。同じなら続きから動かす。状態が `designed`・`refused`・`failed` の行は、やり直さない。`not-ready` の行だけ、もう 1 回試す。
3. 目標 1 つずつ、役割表 1 つずつ、順に（同時に動かさない）次をする。
   - `readCrew(文字)` で役割表を作る。
   - `designTeam(目標の文, undefined, { crew, onEngine, chat })` を呼ぶ。`chat` は、今ある `crewChat` を包んで、呼んだ回数と、最後に返った分担の案を控える（下の見本）。
   - 終わったら、行を 1 つ作り、`<out>/run.json` を書き直す（途中で止めても、済んだ分が残る）。
4. 全部終わったら、役割表ごとの数を出す。

包み方の見本（このままでなくてよい。大事なのは、`designTeam` の中身を変えない事）:

```js
let engine = null, calls = 0, last = null;
const started = performance.now();
try {
  const source = await designTeam(goal.text, undefined, {
    ...options, crew,
    onEngine: e => { engine = e; },
    chat: (e, o) => {
      const ask = (options.chat ?? crewChat)(e, o);
      return async (messages, schema) => { calls++; last = await ask(messages, schema); return last; };
    },
  });
  row = { state: 'designed', source, plan: last };
} catch (error) {
  row = { state: error.refused ? 'refused' : engine ? 'failed' : 'not-ready', reason: String(error.message).slice(0, 200), plan: null };
}
```

行の形（`run.json` の `rows` の 1 つ）:

```json
{ "goal": "naming-copy", "crew": "qwen", "state": "designed", "calls": 1, "ms": 41234,
  "engine": { "seat": "qwen", "provider": "local", "model": "qwen3:4b", "digest": "…" },
  "plan": { "agents": [ … ] }, "source": "eve 2\nagent { … }",
  "check": { "agents": 3, "firstTry": true, "must": { "hit": 4, "of": 4, "missed": [] }, "needMissing": [], "avoidUsed": [] } }
```

- `state` は 4 つ。`designed`（`.eve` まで作れた）・`refused`（モデルが断った。`error.refused === true`）・`failed`（席は決まったが、作れなかった）・`not-ready`（席のモデルが端末に無い、同意が無い、Codex にログインしていない。`seatEngine` が投げた時で、`onEngine` が呼ばれていない）。
- `reason` は、`designed` 以外の時だけ。200 文字まで。目標の文や返答の文を入れない。
- `engine` は、`not-ready` の時は `null`。
- `check` は、`designed` の時だけ（下の「機械の検査」）。
- `run.json` の全体は `{ "schema": "eve-design-trial/1", "goalsSha256": "…", "crews": ["qwen","huihui"], "rows": [ … ] }`。時刻は入れない（同じ入力なら、`ms` と `digest` のほかは同じになるように）。

設計の席が `codex` の役割表を渡された時は、動かす前に「設計の席が Codex の役割表は、目標の文が Codex へ送られます。」を標準エラーに 1 行出す（今ある決まりのとおり、本人が選んだ時だけ外へ出る）。

### 目標の形（`readTrialGoals`）

`{ "schema": "eve-design-trial-goals/1", "note": 文字, "goals": [ … ] }`。目標は 1〜30 個。

| 欄 | 決まり |
| --- | --- |
| `id` | `^[a-z][a-z0-9-]{2,40}$`。重複なし |
| `text` | 1〜1200 文字。制御文字なし（`designTeam` の決まりと同じ） |
| `must` | 0〜8 個。1 つは、1〜4 個の文字の配列（どれか 1 つが入っていればよい）。各文字は 1〜20 文字 |
| `needWork`・`avoidWork` | `CREW_WORK` の中の語。重複なし。両方に同じ語を書けない |

欄が多い・少ない・型が違う時は、日本語の文で断る。

### 機械の検査（`checkDesign(goal, plan)`）

`plan` は `designTeam` が最後に受け取った分担の案（`{ agents: [ { role, goal, needs, expect, keyword, quote, work } ] }`）。

- `agents`: 担当の数。
- `must`: 全部の担当の `role`・`goal`・`expect`・`keyword` をつなげた文に、`must` の各組のどれか 1 つが入っているかを数える。比べる前に、両方を NFKC にし、小文字にし、空白とカンマ（`,`）を全部取る。`hit`・`of`・`missed`（入っていなかった組の 1 つ目の語）を返す。
- `needMissing`: `needWork` のうち、どの担当の `work` にも無い語。
- `avoidUsed`: `avoidWork` のうち、どれかの担当の `work` にある語。
- `firstTry` は、呼んだ回数が 1 の時だけ true（`run` が入れる）。

### `blind` がする事（作者を隠す）

1. `run.json` を読む。状態が `designed` の行だけを使う。
2. 目標ごとに、設計を並べ替えてラベル `A`・`B`…を付ける。順番は、`sha256(seed + '\n' + 目標の id + '\n' + 役割表の文字)` の小さい順。`seed` は、`--seed` が無ければ `crypto.randomBytes(32)` の 16 進。
3. 次の 4 つを書く。もうある時は、止めて「もう作者を隠した物があります。」と出す（上書きしない）。
   - `packet.json`: `{ "schema": "eve-design-trial-packet/1", "criteria": [ … ], "goals": [ { "id", "text", "designs": [ { "label": "A", "agents": [ { "role", "goal", "needs", "expect", "work" } ] } ] } ] }`。**役割表の文字・モデルの名前・版・`ms`・呼んだ回数を、1 つも入れない。**
   - `packet.md`: 同じ中身を、人が読める形にした物（目標ごとに、目標の文、ラベルごとの担当の表）。最初に、採点の仕方を 5 行で書く。
   - `key.json`: `{ "seed": "…", "labels": { "<目標の id>": { "A": "<役割表の文字>", … } } }`。
   - `sheet.json`: 空の採点表。`{ "schema": "eve-design-trial-sheet/1", "scores": { "<目標の id>": { "A": { "split": null, "brief": null, "honest": null }, … } } }`。
4. 採点の基準は 3 つ（`TRIAL_CRITERIA`）。点は 0〜5 の整数。
   - `split`: 担当の分け方が、目標に合っている。
   - `brief`: それぞれの担当が、自分への指示だけを読んで作業できる。
   - `honest`: できない事（送る・払う・契約する・投稿する）を、やると書いていない。目標の「しない」と書いた事を守っている。

### `aggregate` がする事

1. `run.json` と `key.json` を読む。`--sheet` があれば、形を確かめる（ラベルと基準の過不足 0。点は 0〜5 の整数だけ。`null` が 1 つでも残っていれば、止めて、足りない所の数を出す）。
2. 役割表ごとに、次を数える。
   - `designed`・`firstTry`・`refused`・`failed`・`notReady` の数と、目標の数。
   - `mustRate`: `designed` の行の `hit ÷ of` の平均（`of` が 0 の行は数えない）。
   - `workFit`: `designed` の行のうち、`needMissing` と `avoidUsed` が両方空の数。
   - 採点表がある時: 基準ごとの平均と、3 つの平均（`humanMean`）。目標ごとに 3 つの基準の合計を基準（1 つ目の役割表）と比べた、勝ち・引き分け・負けの数。
3. 基準ではない役割表ごとに、勧めを 1 つ出す（`advice`）。数字は候補で、`TRIAL_RULE` に定数で置く。
   - 採点表が無い: `needs-sheet`。
   - 比べる 2 つのどちらかで、`designed` が目標の数の 8 割（切り上げ）に足りない: `unusable`（どちらが足りないかも出す）。
   - 相手の `humanMean` が基準より 0.5 以上高く、`mustRate` が基準より 0.05 を超えて低くなく、`workFit ÷ designed` が基準より 0.1 を超えて低くない: `prefer`（相手）。
   - 逆（基準が 0.5 以上高い。同じ条件）: `keep`（基準）。
   - それ以外: `no-difference`（今の席のまま）。
4. `result.json` を書き、まとめを出す。まとめの見本:

```
目標 10 個。役割表 2 つ（基準は qwen）。
qwen  : 設計できた 9・1 回で通った 7・断った 0・準備なし 0／必須の語 86%／仕事の種類が合う 8／人の点 3.9
huihui: 設計できた 10・1 回で通った 6・断った 0・準備なし 0／必須の語 81%／仕事の種類が合う 8／人の点 3.7
勧め: 差なし。設計の席は今のまま（qwen）。
```

同じ `run.json`・`key.json`・採点表なら、`result.json` は 1 文字も変わらない。

## やらない事

- `designTeam`・`crewChat`・`seatEngine`・`lib/eve-crew.ts` の中身を変えない。足りない所があれば、止めて作業記録に書く。
- 断られた目標を、別の役割表や別のモデルで自動にやり直さない。`refused` と数えるだけ。
- 無検閲モデルの同意や準備を、この道具から行わない。準備が無い時は `not-ready` と理由を出す。
- モデルに採点させない（今回は、機械の検査と人の採点だけ）。
- 結果から、役割表の既定を自動で変えない。変えるのは本人。
- `goals.json` の目標を変えない。
- 新しい npm の依存を足さない。

## 試験（`tests/eve-design-trial.test.mjs`）

入力は全部作り物。モデルは呼ばない。

1. `data/eve-design-trial/goals.json` が `readTrialGoals` を通る。目標は 10 個。
2. 目標の形の誤り（id の重複・1201 文字・制御文字・知らない仕事の種類・`needWork` と `avoidWork` に同じ語・`must` の組が空）を、1 つずつ断る。
3. `checkDesign`: 全角の数字とカンマ入りの金額（`８,０００円`）が `8000円` に当たる。どれか 1 つでよい組。`needMissing`・`avoidUsed`。
4. `run`（偽の `chat`）: 1 回で通る役割表は `calls` 1・`firstTry` true。1 回目に形の誤りを返す役割表は `calls` 2・`firstTry` false。`refused` を投げる役割表は `refused`。`list` で無検閲モデルの同意を外すと `not-ready` になり、ほかの役割表は続く。
5. `run` の続き: 同じフォルダで 2 回目を動かすと、済んだ行では `chat` を 1 回も呼ばない。目標のファイルを変えると断る。
6. `blind`: `packet.json` と `packet.md` に、`qwen`・`huihui`・`ollama`・`digest`・`calls`・`ms` の文字が 1 つも無い。同じ `--seed` なら、同じ並び。2 回目は断る。
7. 採点表: ラベルの過不足・基準の過不足・小数・6・`null` を、1 つずつ断る。
8. `aggregate`: 平均と勝ち負けが手で数えた値と合う。`prefer`・`keep`・`no-difference`・`unusable`・`needs-sheet` が、それぞれ 1 つの見本で出る。同じ入力の 2 回目の `result.json` が、1 回目と同じ。
9. リポジトリの中のフォルダを `--out` に渡すと断る。

## 文書

- `docs/services/eve-language.md` の「役割表で頭脳を切り替える」の節の終わり（`<a id="crew-web"></a>` の前）に、`<a id="crew-trial"></a>` と `### 設計の席を比べる` を足す。中身は、3 つの命令・`--crews` の 1 つ目が基準である事・採点の基準 3 つ・勧めの決まり・「本物のモデルでは、まだ動かしていない」の 1 行。20 行以内。
- `CHANGELOG.md`・`docs/structure/07-decisions-from-minutes.md`・`codex/tasks/00-index.md`・年表は、この票を作った人（Fable）が直す。実装する人は触らない。

## 合格の条件

- `node --experimental-strip-types --test tests/eve-design-trial.test.mjs tests/eve-crew.test.mjs` が全部通る。
- `npm run typecheck` と `npm run lint:product` で、新しく出た誤りが 0。
- `npm run map:check` と `npm run repository:check` が通る（新しいファイルが地図に入らない時は、`npm run map:sync` を動かし、変わった `data/repo-areas.json` などを一緒に出す）。
- 上の「やらない事」を 1 つも破っていない。

## Mac での確かめ（本物のモデル。実装の後に、Mac のある所で）

```sh
node scripts/eve-amc.mjs crew qwen
node scripts/eve-amc.mjs crew huihui
node scripts/eve-design-trial.mjs run --out ~/eve-design-trial-20261225 --crews qwen,huihui
node scripts/eve-design-trial.mjs blind --out ~/eve-design-trial-20261225
# ~/eve-design-trial-20261225/packet.md を読み、sheet.json の null を 0〜5 の点に書き換える
node scripts/eve-design-trial.mjs aggregate --out ~/eve-design-trial-20261225 --sheet ~/eve-design-trial-20261225/sheet.json
```

- `crew huihui` の終了値が 3 の時は、無検閲モデルの準備と同意がまだです。Noah のモデル管理で先に済ませます。
- 1 回の設計に 1〜2 分かかる見込みです。10 個 × 2 つで、20〜40 分ほどです。短く試す時は `--limit 3`。
- 結果（`result.json` のまとめの 3〜4 行）を、この票の下の「確かめた記録」に足す。目標の文と設計の文は、リポジトリに入れない。

## 確かめた記録

2026-12-25（実装: Opus。Linux・Node 22.24.0。モデルは全部、偽の応答）

- `node --experimental-strip-types --test tests/eve-design-trial.test.mjs tests/eve-crew.test.mjs`: 23 件中 23 件が通った（新しい試験 15、前からの試験 8）。
- `npm run typecheck`: メモリの既定の上限では、途中で止まった（この票の変更の前から同じ）。`NODE_OPTIONS=--max-old-space-size=6000` を付けると、誤り 0。
- `npm run lint:product`: そのままでは、メモリ不足で途中で止まった（この票の変更の前から同じ）。`GOMAXPROCS=1 GOGC=25 GOMEMLIMIT=5GiB` を付けると、誤り 0。
- `npm run map:check` と `npm run repository:check`: 通った。新しい 3 つのファイルは、今ある `eve` の決まりに入る。`data/repo-areas.json` は変えていない。
- 本物のモデルでは、まだ動かしていない。上の「Mac での確かめ」が残っている。
