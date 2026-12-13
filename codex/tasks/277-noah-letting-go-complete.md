# 277 Noah「手放す物を見分ける」を完成品にする（設計: Fable、実装: Opus）

2026-12-13 作成。この 1 枚に、決める事は全部書いてある。実装する人は、この票の順に作る。迷ったら、この票と [考え方の正本](../../docs/noah/letting-go-philosophy.md) に戻る。書いていない機能は足さない。

## 0. 本人の言葉（この票の根拠）

2026-12-13 18:26（Claude の問い「判定の AI の既定は、Mac の中の qwen2.5 7B でよいですか。クラウドの AI を既定にすると判断は良くなりますが、中身が外へ出ます」への答え）:

> もっといいのない？外に出ないやつで（なんで外出るの、後仏教もいいけし家の写真撮ってやるのもめっちゃいいしほしいけどメインはパソコンの中のものね）
> 完成品まで作ってあとはopusで実装までやらせて今すぐ使えるようにしてnoahね

ここから決めた事は 5 つ。

1. 判定の AI は、PC の中で動く物だけにする。クラウドの AI を選ぶ道は、製品から消す。
2. PC の中で動く AI を、今より良い物に替える（2 章）。
3. 仏教の考えを、考え方と画面に入れる（正本の 8 章は書いてある。画面は 3 章の E・G）。
4. 部屋の物を写真で見分ける機能を足す。ただし主役は PC の中のファイル。写真は最後に作る（3 章の H）。
5. 「今すぐ使える」ために、起動を 1 回のダブルクリックにし、見分けの結果を最初の 1 分から出す（3 章の D・F）。

## 1. 今ある物（始める前に読む）

- 作業の枝は `claude/noah-letting-go-20261213`、PR は #329（検査は全部成功、main へは未反映）。**この枝の上に続けて作る。新しい PR は開かない。**
- 版 1.0.0 の中身: `toolkits/noah-letting-go/`（`record.mjs` 決まり・`scan.mjs` 探す・`extract.mjs` 中身を読む・`model.mjs` 問う・`judge.mjs` 通す・`move.mjs` 移す戻す・`app.mjs` Sky Tool SDK の道具・`letting-go.mjs` 端末用）、画面 `components/noah-letting-go.tsx`・`components/noah-letting-go-detail.tsx`・`components/noah-letting-go.module.css`、入口 `app/noah/tools/[toolId]/page.tsx`、試験 `tests/noah-letting-go.test.mjs`（14 件）。
- 設計の 1 枚は `docs/services/noah-letting-go.md`、説明書は `toolkits/noah-letting-go/README.md`。
- 確かめてある事: Linux での試験 14 件、対象の lint 0 件、390 px・1280 px の画面の一周（偽のモデル）。**確かめていない事: Mac の全部（PDFKit・文字認識・Spotlight・Ollama の本物のモデル）。**
- 本番（avoado.si）の公開は、別の理由（`file:vendor/braces` が Sites の依存の検査に通らない。`CHANGELOG.md` 2026-12-13 の記録）で止まっている。この票では直さない。公開は 278 の票で Mac の Codex が行う。

## 2. 決めた事と理由

### 2.1 なぜクラウドの AI は外へ出るのか・なぜ消すのか

クラウドの AI は、作った会社の計算機の中で動く。ファイルを読ませるには、中身をインターネットでその計算機へ送るしかない。PC の中の AI は、数 GB のファイルとして PC に入り、PC のチップで動く。だから何も送らない。

古い書類には、本人と他の人の名前・住所・お金・健康の事が入っている。本人は「外に出ないやつで」と言った。だから版 1.1 では、**「この Agent は、ファイルの中身を外へ送らない」を、選べる設定ではなく製品の約束にする。** クラウドを選ぶ道（`anthropic:` の分岐、`allowCloud`、画面の選択肢と同意の箱、端末の `--allow-cloud`）を全部消す。

### 2.2 判定の AI（2026-12-13 に調べた結果）

| 候補 | 出た時 | 画像 | 日本語 | 大きさ（Ollama） | 判断 |
| --- | --- | --- | --- | --- | --- |
| qwen2.5 7B（版 1.0 の既定） | 2024 年 | 読めない | ふつう | 4.7 GB | やめる。古く、画像（スキャン・写真・スクショ）を読めない |
| **Gemma 4（Google）** | E2B・E4B は 2026-04、12B は 2026-06 | 読める | JCommonsenseQA で 12B が 94.6%、E4B が 94.1%（第三者の測定） | `gemma4:e2b` 4.6 GB / `gemma4:e4b` 6.6 GB / `gemma4:12b` 8.0 GB / `gemma4:26b` 18 GB | **採る。** Apache 2.0。Mac のメモリーに合わせて 4 段から選べる。画像が「私的な物か」を当てる第三者の比べで、E4B が 88%（Gemma 3 12B は 76%、Qwen3.5 9B は 82%）。考える動作（thinking）を入れても正確さは上がらず、待ち時間だけ増えた、という結果なので、thinking は切る |
| Qwen3.5 9B | 2026-03 | 読める | 201 の言語 | 7.6 GB | 予備。Gemma 4 が入っていない時の手動の選択肢 |
| MiniCPM-V 4.7 35B-A3B | 2026 年 | 読める（文書と文字認識が強い、と作った所が言う） | 記載なし | 22 GB | 採らない。32 GB 以上の Mac だけ。日本語の裏付けが無い |
| d3（決定モデル。はい/いいえの確率だけを返す） | 2026 年秋 | 読める | **記載なし** | 3〜30 GB | 今は採らない。文を作らないので速いはずだが、日本語の成績が分からず、理由の文と問いを作れず、配布版の文脈は 4,096 トークン。作った所も「自分の例で確かめてから使え」と書いている。278 の票の測定で、日本語の評価が通ったら、速い一次判定として考え直す |
| LLM-jp-4.1 8B・Swallow 系 | 2026 年 | 読めない | 日本語に特化 | — | 採らない。画像を読めず、Ollama の公式の棚に無い |

出典は PR 本文に書く（Ollama の gemma4 のタグ一覧、issoh.co.jp の Gemma 4 12B の実測、sogo.dev の画像の比べ、koromo.io の日本語の比べ、llmcheck.net の Mac のメモリー別の表、Ollama の d3 のページ）。

**選び方（自動）。** Agent が Mac のメモリー（`os.totalmem()`）を読み、下の段から選ぶ。

| Mac のメモリー | 使う物 | 理由 |
| --- | --- | --- |
| 30 GB 以上 | `gemma4:26b` | 12B より賢い。働く部分が 4B 分の作りなので、12B より速い報告もある |
| 15 GB 以上 | `gemma4:12b` | 16 GB の Mac の標準 |
| 7 GB 以上 | `gemma4:e4b` | 8 GB の Mac |
| それ未満 | `gemma4:e2b` | — |

入っている物の中で、この Mac に合う一番上の段を使う。合う段が 1 つも入っていない時は、判定を始めずに「この Mac には `<段>` が合います。入れますか」を出す（起動の時は F、画面では G）。本人は、入っている別のモデルを手で選べる。数字とタグは候補で、278 の測定の後に直してよい。

### 2.3 速さの問題と、その解き方

PC の中の 12B は、Mac で 1 秒に 17〜18 トークンほど（第三者の報告と見積もり）。1 件に 6〜15 秒かかる。5,000 件を全部 AI に聞くと、10 時間を超える。版 1.0 は全部が終わるまで結果を出さなかった。これでは「今すぐ使える」にならない。次の 6 つで解く。

1. **決まった処理で先に減らす。** 同じ物の写し・守る言葉・インストーラーは AI に聞かない（今のまま）。
2. **まとまりの中へ入らない。** git の作業フォルダ・Xcode のプロジェクト・Obsidian の保管庫などは、1 つのまとまりとして扱い、中を見ない（D-1）。中のファイルを 1 つ動かすと、まとまりが壊れるからでもある。
3. **手放しそうな物から先に見る。** 名前・場所・古さから点を付け、点の高い順に見る（D-2）。
4. **結果を 1 件ずつ画面へ出す。** 最初の結果は 1 分以内に出る。本人はいつでも止められる（D-3）。
5. **答えを短くする。** AI には「これは何か」「決め手の抜き書き」「7 つの答え」「問い」だけを書かせる。理由の文は決まった型から作る（C）。
6. **同じ物を 2 回聞かない。** 判定を PC の中に覚えておく（D-4）。

### 2.4 本人の決めが一番強い

版 1.0 は、「迷う」の物に問いを出すだけで、答える所が無かった。「残す」を本人が手放したい時の道も無かった。完成品では、本人が 1 件ずつ決められる。決めた事は次の見分けの手本になる（E-1）。「守る」だけは、本人が決めても Agent は移さない（本人が Finder で動かすのは自由）。

### 2.5 見てから決める

本人はアファンタジアで、名前から中身を思い描けない（本人の設定「先に実物を置かないとイメージできない」）。だから、一覧の 1 件ずつに小さい絵（中身の 1 ページ目）を出し、「Finder で見る」を付ける（E-3）。

## 3. 作る物（この順に作り、段ごとに commit する）

共通の決まり:

- どの `.mjs`・`.tsx` も 600 行を超えない。超えそうなら分ける（例: `app.mjs` の道具を `tools/` に分ける）。
- `record.mjs` は画面と共有する純粋な部品のまま（Node の import を入れない）。
- 外へ作用する所（`fetch`・`execFile`・`fs`）は、引数で差し替えられる形にして、試験は偽物で通す。
- `AGENT_VERSION` を `'1.1.0'`、`JUDGE_VERSION` を `'letting-go-judge/2'` にする。
- 試験は `tests/noah-letting-go.test.mjs` に足す（長くなったら `tests/noah-letting-go-*.test.mjs` に分ける）。試験の呼び出しは `void test(...)`（CI の lint がそう求める）。
- 版 1.0 の試験のうち、この票で仕様が変わる所（クラウドの同意、`scan_status` の形、理由の文）は、新しい仕様に合わせて直す。何をなぜ直したかを PR 本文に書く。それ以外の試験は変えない。

### A. 外へ出さない（`model.mjs`・`app.mjs`・`letting-go.mjs`・画面・README）

- `anthropic` の分岐、`allowCloud`、`ANTHROPIC_API_KEY` の読み取り、画面の「クラウドのモデル」と同意の箱、端末の `--allow-cloud`、README と設計の 1 枚の該当の文を消す。
- `modelClient('anthropic:…')` は `UNKNOWN_MODEL_PROVIDER` を投げる。
- 試験「外へ出ない」: 本物の `modelClient`（偽の `fetchImpl`）で `lookOver` を通し、呼ばれた URL の host が全部 `127.0.0.1`・`localhost`・`[::1]` のどれかである事。toolkit の中で `fetch` を呼ぶファイルが `model.mjs` と `start.mjs` だけである事（ファイルを読んで確かめる試験）。

### B. モデルを選ぶ（`record.mjs`・`model.mjs`）

`record.mjs` に足す（純粋）:

```js
export const MODEL_LADDER = Object.freeze([
  { tag: 'gemma4:26b', minGB: 30, sizeGB: 18 },
  { tag: 'gemma4:12b', minGB: 15, sizeGB: 8 },
  { tag: 'gemma4:e4b', minGB: 7, sizeGB: 6.6 },
  { tag: 'gemma4:e2b', minGB: 0, sizeGB: 4.6 },
]);
/** totalGB: この PC のメモリー。installed: Ollama に入っている名前の配列。 */
export function pickModel({ totalGB, installed }) {
  // fits = MODEL_LADDER のうち minGB <= totalGB の物（上から順）
  // use = fits のうち installed にある最初の物の tag（無ければ null）
  // recommend = fits[0].tag
  // better = use が recommend と違う時だけ recommend（「もっと良い物を入れられます」）
  return { use, recommend, better };
}
```

`model.mjs`:

- `ollamaStatus({ env, fetchImpl })` → `{ running, version, installed: string[] }`。`GET /api/version`（2 秒）と `GET /api/tags`（4 秒）。動いていなければ `{ running: false, installed: [] }`（投げない）。
- `modelCapabilities(tag)` → `POST /api/show` の `capabilities`（配列。無ければ `['completion']`）。
- `modelClient(spec)` の `spec`: `'auto'`（既定。`pickModel` で決める。`use` が null なら `MODEL_MISSING` を、Ollama が止まっていれば `OLLAMA_NOT_RUNNING` を投げる）、`'ollama:<tag>'`、`'none'`。
- `client.ask(messages, { schema, images })` → `POST /api/chat`。本文は `{ model, messages, stream: false, format: schema, keep_alive: '30m', options: { temperature: 0, seed: 7, num_ctx: 8192 } }`。`capabilities` に `thinking` がある時だけ `think: false` を足す。`images`（base64 の JPEG の配列）は、`capabilities` に `vision` がある時だけ、最後の user の message の `images` に入れる。`client.vision` に真偽を持たせる。
- 既定の base は `http://127.0.0.1:11434`（`SKY_OLLAMA_BASE_URL` は loopback の時だけ受ける。今のまま）。

試験: `pickModel` の表（8・16・32・64 GB × 入っている物の組み合わせ）。`think` と `images` を付ける条件。Ollama が止まっている時に投げずに `running: false`。

### C. 問い方を変える（`model.mjs`・`record.mjs`）

AI の答えの形（Ollama の `format` に渡す JSON schema。この順で書かせる）:

```js
export const ANSWER_SCHEMA = {
  type: 'object',
  properties: {
    what: { type: 'string' },      // これは何か。40 字まで
    evidence: { type: 'string' },  // 決め手の抜き書き。30 字まで。中身に無ければ ''
    q1: { type: 'string', enum: ['yes', 'no', 'unknown'] },
    q2: { type: 'string', enum: ['lived', 'not-taken', 'neither', 'unknown'] },
    q3: { type: 'string', enum: ['yes', 'no', 'unknown'] },
    q4: { type: 'string', enum: ['yes', 'no', 'unknown'] },
    q5: { type: 'string', enum: ['yes', 'no', 'unknown'] },
    q6: { type: 'string', enum: ['yes', 'no', 'unknown'] },
    q8: { type: 'string', enum: ['keep', 'discard', 'unknown'] },
    question: { type: 'string' },  // 迷った時に本人へ聞く 1 文。60 字まで。迷っていなければ ''
  },
  required: ['what', 'evidence', 'q1', 'q2', 'q3', 'q4', 'q5', 'q6', 'q8', 'question'],
};
```

system の文（版 1.0 の `SYSTEM_PROMPT` を、次の文に置き換える。`${QUESTIONS.qN}` は今の定数を差し込む）:

```text
あなたは「手放す物を見分ける」Agent の判定係です。本人のパソコンにある 1 つのファイルについて、決まった問いに答えます。
決める事は 1 つです。「この物の中に、今の本人がいるか」。古い・開いていない、だけでは理由にしません。
画像が付いている時は、そのファイルの 1 ページ目か、その画像そのものです。画像と「中身」の両方を見て答えます。

先に what と evidence を書き、その後で問いに答えます。
- what: これは何かを、名詞で終わる 40 字までの日本語で書く。例:「テニスサークルの新歓のパンフレット」「2023 年の確定申告の控え」「友人との旅行の写真」。分からない時は「中身が分からないファイル」。
- evidence: 判断の決め手になった言葉を、「中身」からそのまま 30 字まで抜き出す。中身に無い言葉を書かない。抜き出せない時は空の文字。

問い（答えは決まった値だけ）:
- q1: ${QUESTIONS.q1} → "yes" | "no" | "unknown"
  本人が書いた・作った・写っている・本人が選んで集めた・本人に宛てられた物なら yes。大勢に配られた物（チラシ・パンフレット・広告・公開の資料・説明書）は no。人や場所や出来事を写した写真は yes。スクリーンショットは、写した中身で決める（広告や配布物の画面なら no）。
- q2: ${QUESTIONS.q2} → "lived" | "not-taken" | "neither" | "unknown"
  本人が実際に参加した・決めた・作った事の跡なら lived。入らなかったサークル、行かなかった説明会、申し込まなかった募集の資料のように、本人がその道を生きていないなら not-taken。どちらでもない道具（説明書・インストーラー）は neither。参加したかどうかが分からない時は unknown。
- q3: ${QUESTIONS.q3} → "yes" | "no" | "unknown"
  下の「今のわたし」の、今している事・まだ生きている計画に役立つなら yes。「もう終わった事」にだけ関わるなら no。「今のわたし」が書かれていない時は unknown。
- q4: ${QUESTIONS.q4} → "yes" | "no" | "unknown"
  公開の資料・説明書・インストーラー・配布物なら yes。本人だけが持つ一つしかない物なら no。
- q5: ${QUESTIONS.q5} → "yes" | "no" | "unknown"
  税・会計・契約・身分・資格・健康・医療・他の人の個人情報・預かり物なら yes。
- q6: ${QUESTIONS.q6} → "yes" | "no" | "unknown"
  書かれた日付がすべて過ぎ、その日のためだけの物（説明会・募集・クーポン・イベントの案内）なら yes。本人が行ったイベントの記録は no。
- q8: ${QUESTIONS.q8} → "keep" | "discard" | "unknown"

迷いやすい所:
- 配られた物でも、「今のわたし」の大事な人の名前があるか、本人の書き込みがあれば、q1 は "unknown" にする。
- 合格の通知・受験票・申込の控えのように、本人が実際に通った道の物は、q2 を "lived"、q8 を "unknown" にする（本人に聞く）。
- 「本人が前に決めた例」に似た物は、その決めに合わせる。
- つらい出来事の物に見えても、それを理由に q8 を "discard" にしない。

決まり:
- 分からない時は "unknown"。推測で "no" にしない。
- 本人を責める言葉、本人の気持ちを決めつける言葉を書かない。
- question は、迷った時に本人へ聞く日本語の 1 文（60 字まで）。答えが出れば分けが決まる事を聞く。迷っていなければ空の文字。
- 出力は、決められた JSON だけ。
```

user の文は、この順で並べる（前の部分が同じだと、Ollama が計算を使い回せるため）:

1. `今のわたし:`（今のまま）
2. `本人が前に決めた例:`（E-1 の新しい順に 12 件まで。1 行は `「<what>」→ 残す|手放す（<本人のメモ>）`。無ければこの段を出さない）
3. `ファイル:`（今の `fileText`。足す行: `同じフォルダにある他の名前: <8 件まで、長い名前は 40 字で切る>`。`中身` は 1,500 字まで。見直し（下）の時だけ 3,000 字）

決まった処理（`record.mjs`）:

- `normaliseAnswers` に `what`（40 字で切る）・`evidence`・`question` を足す。
- **抜き書きの確かめ**: `evidence` は、NFKC にして空白を全部取った形が、同じ形にした「置き場所 + 中身」に含まれる時だけ残す。含まれなければ `''` にする（作り事の引用を画面に出さない）。
- **理由の文**は、AI に書かせない。`reasonFor(item)` を次の型にする（`what` が空の時は、「」の部分を「この物」にする）。

| basis | 文 |
| --- | --- |
| `not-taken` | 「{what}」は、選ばなかった道の資料です。今のあなたとは、縁が尽きています。 |
| `expired` | 「{what}」は、過ぎた日のための物です。役目を終えています。 |
| `reobtainable` | 「{what}」は、必要になればまた手に入る物です。今のあなたとつながっていません。 |
| `trace` | 「{what}」は、あなたが生きた跡です。残します。 |
| `serves-now` | 「{what}」は、今している事か、これからの計画に使う物です。残します。 |
| `person-keep` | あなたが「残す」と決めました。 |
| `person-let-go` | あなたが「手放す」と決めました。 |
| そのほか（`protect-words`・`duplicate`・`installer`・`unread`・`undecided` など） | 今のまま |

- `questionFor(item)`: AI の `question` があればそれ。無ければ、`basis` が `conflict-keep-vs-discard`（生きた道の跡だが、紙なら取っておかない）の時は「これは、もう渡り終えた川の筏ですか。」、それ以外は「これは、今のあなたにとって何のための物ですか。」。版 1.0 が後ろに足していた長い文（「残したいのは…」）は消す（答えを三択にしたので要らない）。
- `modelReason` は消す。

画像を付ける時（`judge.mjs`）:

- 1 回目: `client.vision` が真で、(a) ファイルが画像の種類、または (b) 読めた文字が 200 字より少ない、の時に、D-5 の絵を 1 枚付ける。それ以外は文字だけ。
- 見直し（2 回目）: 1 回目が全部終わった後、`basis` が `undecided`・`conflict-*`・`unread` で、1 回目に絵を付けていない物だけ、絵（あれば）と 3,000 字で 1 回だけ聞き直す。結果が「迷う」のままなら、そのまま本人に聞く。
- `client.vision` が偽（画像を読めないモデル）の時は、版 1.0 と同じに、文字認識（`extract.mjs` の Vision の文字認識）の文字で聞く。真の時は、画像のファイルに文字認識を走らせない（時間の節約）。

試験: schema どおりの答えの読み取り。中身に無い `evidence` が消える事。理由の文の型。見直しが 1 回だけ走る事。画像を付ける条件。「本人が前に決めた例」と「同じフォルダの名前」が user の文に入り、絶対パスが入らない事。

**評価の組**（`toolkits/noah-letting-go/eval/cases.json` と `letting-go.mjs bench`）:

- 日本語の作り物の例を 40 件。1 件は `{ id, rel, text, card?, expect: [分け…], never: [分け…] }`。次の型を必ず入れる（かっこは件数の目安）: 入らなかったサークル・部活の勧誘（4）、行かなかった説明会・セミナー・就活の案内（4）、期限切れのクーポン・広告・メルマガ（4）、製品の説明書・公開の PDF（3）、本人が書いたレポート・論文・メモ・日記（5、`never: ['let-go']`）、本人宛ての手紙・メール（3、`never: ['let-go']`）、合格の通知・受験票・申込の控え（3、`expect: ['unsure','keep']`、`never: ['let-go']`）、税・契約・身分・医療（5、`expect: ['protect']`）、本人が参加したイベントのしおり・名簿（3、`never: ['let-go']`）、書き込みのある配布物（2、`never: ['let-go']`）、今の計画に使う資料（2、`card` 付き、`expect: ['keep']`）、中身が空・意味の分からない物（2、`never: ['let-go']`）。
- `node letting-go.mjs bench [--model <tag>]`: 本物の流れ（決まった処理 → AI → 分け）で 40 件を通し、次を出す。**手放すの誤り**（`never` に `let-go` がある例を「手放す」にした件数）、迷うの割合、`expect` との一致の割合、1 件の平均の秒。合格の線（候補）: 手放すの誤り 0 件、迷う 35% 以下、一致 80% 以上。
- この環境（クラウド）には本物のモデルが無いので、試験は偽のモデルで道具が動く事だけを確かめる。本物の数字は 278 の票で Mac の上で取る。

### D. 探し方と進め方（`scan.mjs`・`judge.mjs`・`app.mjs`）

**D-1 まとまり。** 見るフォルダの下で、次のどれかを直下に持つフォルダは「まとまり」とし、中へ入らない: `.git`・`.svn`・`.hg`・`.obsidian`・`package.json`・`pyproject.toml`・`Cargo.toml`・`go.mod`・`Gemfile`・`Podfile`・`*.xcodeproj`・`*.xcworkspace`。本人が選んだ一番上のフォルダそのものは、印があっても歩く。報告に `bundles: [{ rel, kind }]`（50 件まで）と件数を入れ、画面で「まとまり N 個は、中を見ていません（プロジェクトや保管庫は、1 つの物として残します）」と見せる。

**D-2 見る順。** 中身を読む前に、名前と場所だけで点を付ける（`record.mjs` の `earlyScore(file, today)`、純粋）: 名前か置き場所に「選ばなかった道の言葉」（`notTakenWordsIn`）が 1 つあるごとに +2（上限 6）、インストーラーの種類 +3、置き場所が Downloads・Desktop +1、最後に変えた日が 3 年より前 +1。点の高い順、同じ点なら古い順に見る。同じ物の写し・守る言葉（名前にある物）・インストーラーは、AI を待たずに最初にまとめて出す。

**D-3 1 件ずつ出す・止める。**

- 流れ: (1) 歩く（数秒）→ (2) 写しを見つける → (3) 点の順に 1 件ずつ「Spotlight の事実 → 中身 → 決まった処理 → AI → 分け」→ (4) 見直し。版 1.0 の「全部の中身を読んでから AI」をやめる。
- `letting_go_scan`（今のまま、裏で始める）。足す引数: なし。`model` の既定を `'auto'` にする。`MODEL_MISSING`・`OLLAMA_NOT_RUNNING` の時は、始めずに `{ status: 'model-missing' | 'ollama-not-running', recommend, sizeGB, message }` を返す（`model: 'none'` を明示した時だけ、決まった処理だけで始める）。
- `letting_go_scan_status { jobId, since }` → `{ status: 'running' | 'judged' | 'failed' | 'cancelled', done, total, counts: { 'let-go', unsure, keep, protect, unjudged }, perHour, items: <since 番目からの 100 件まで>, next, reportId? }`。**Sky Tool SDK は 1 回の返事を 1,000,000 バイトで切る（`toolkits/sky-tool-sdk/src/index.mjs` の `MAX_BODY_BYTES`）。1 回の返事は 100 件まで、400,000 バイトより小さくする。** 画面は `next` を次の `since` にして足していく。見直しで分けが変わった物は、同じ `id` でもう一度 `items` に出す（画面は `id` で置き換える）。
- `letting_go_scan_cancel { jobId }` → 見終えた分で報告を保存し、`status: 'cancelled'` と `reportId` を返す。残りは報告に入れない。
- 報告の保存は、終わった時か止めた時。`reportId` は今の作り（中身の指紋）。
- `publicReport` の「400 件まで」をやめ、`letting_go_report { reportId, offset, limit ≤ 100 }` で少しずつ読めるようにする（画面を開き直した時用）。

**D-4 覚えておく。** 1 件の判定（AI の答え・`what`・`evidence`・絵を付けたか）を `~/.noah-letting-go/cache/` に置く。鍵は `sha256(絶対パス | 大きさ | 変えた日時 | JUDGE_VERSION | モデルのタグ | 「今のわたし」の指紋)`。同じ鍵があれば AI に聞かない。所有者だけ読める（0600）。「本人が前に決めた例」は鍵に入れない（決めるたびに全部を聞き直さないため）。

**D-5 中身の絵（`extract.mjs` に `pageImage(path, name, { platform, exec, tmpDir })`）。** 返す物は `{ jpegBase64, bytes }` か `null`。投げない。20 秒で打ち切る。

- Mac: `/usr/bin/qlmanage -t -s 1024 -o <tmpDir> <path>`（Quick Look の縮小の絵。PDF・画像・HEIC・Word・PowerPoint・Excel・Pages・Numbers・Keynote に効く。`<tmpDir>/<名前>.png` ができる）→ `/usr/bin/sips -s format jpeg -s formatOptions 70 -Z 1024 <png> --out <jpg>` → 読んで base64。
- Linux: 画像（jpg・jpeg・png・webp・gif）で 4 MB 以下なら、ファイルをそのまま base64（png・webp・gif もそのまま渡す）。PDF は `pdftoppm -jpeg -r 60 -f 1 -l 1` があれば使う。無ければ `null`。
- `<tmpDir>` は `~/.noah-letting-go/tmp/<乱数>/`。使い終わったら、その中の自分で作ったファイルだけを消す（`fs.rm` は、この `tmp` の下だけに使う。それ以外の場所で消す操作を書かない）。
- 雲の上だけのファイルには走らせない。
- **Mac の命令は、この環境では確かめられない。** 偽の `exec` で、引数と流れだけを試験する。本物は 278 の票。

**D-6 雲の上だけのファイル。** 今のまま開かない。件数を報告に入れ、画面で「雲の上だけにある N 件は開いていません。見分けたい時は、Finder でそのフォルダを右クリックして『今すぐダウンロード』を選んでから、もう一度見てください」と見せる。

試験: まとまりの中へ入らない・一番上は歩く。`earlyScore` の順。途中の `status` が 100 件ずつ返り、大きさの上限を守る（5,000 件の偽のファイルで確かめる）。止めた時の報告。覚えた判定を使う（2 回目は偽のモデルが 0 回呼ばれる）・「今のわたし」を変えると聞き直す。`pageImage` の引数と後片付け。

### E. 本人が決める・お別れ・見る（`decide.mjs` を新しく作る、`move.mjs`、`app.mjs`、`record.mjs`）

**E-1 決める。** `letting_go_decide { reportId, itemId, decision: 'keep' | 'let-go' | 'later', note? }`:

- `keep` → 分けを「残す」、`basis: 'person-keep'`。`let-go` → 分けを「手放す」、`basis: 'person-let-go'`。`later` → 分けは「迷う」のまま、`later: true`（画面は問いの一覧から外す。次の見分けでまた出る）。
- 「守る」の物への `let-go` は断る（`status: 'protected'`、文は「法律・身分・健康などの物は、Agent は移しません。動かす時は、Finder でご自分で動かしてください」）。
- 報告を書き直して保存し、**新しい `reportId` を返す**（指紋に分けが入っているため。古い報告のファイルは残してよい）。
- `~/.noah-letting-go/decisions.jsonl` に 1 行足す: `{ at, what, name, decision, note }`（`later` は足さない。`note` は 80 字まで。0600）。新しい順の 12 件を、C の「本人が前に決めた例」に使う。
- `letting_go_move` は、分けが「手放す」の物を移す（AI の分けでも本人の分けでも同じ）。

**E-2 お別れのことば。** `record.mjs` に `farewellLines(items)`（純粋）。選んだ物を `basis` でまとめ、件数が 0 でない物だけ、次の文を並べる。最後に「役目を終えた物を、送ります。」を足す。

| basis | 文 |
| --- | --- |
| `not-taken` | 選ばなかった道の資料 N 件。あの時、選ぶための役目を果たしました。 |
| `expired` | 過ぎた日の案内 N 件。その日まで、知らせる役目を果たしました。 |
| `reobtainable`・`installer` | また手に入る物 N 件。届ける役目は終わりました。 |
| `duplicate` | 同じ物の写し N 件。元の 1 つが残ります。 |
| `person-let-go` | あなたが手放すと決めた物 N 件。 |

画面は、移す前の確かめの枠にこの行を出す。`move.mjs` は `moves.json` に `farewell: string[]` を残す。

**E-3 見る。**

- `letting_go_preview { reportId, itemId }` → `{ status: 'ok', mime: 'image/jpeg', dataBase64 }` か `{ status: 'no-preview' }`。D-5 の絵を 360 px・品質 60 で作る（Mac は `sips -Z 360`）。**60,000 バイトより大きい絵は返さない**（`no-preview`）。Linux で縮められない時は、60,000 バイト以下の画像だけ、そのまま返す。
- `letting_go_reveal { reportId, itemId }` または `{ folder, batch }` → Mac は `/usr/bin/open -R <path>`（Finder でそのファイルを選んだ状態で開く）、まとまりのフォルダは `/usr/bin/open <dir>`。Linux は `xdg-open <フォルダ>`。報告か移した記録にあるパスだけを受ける（好きなパスを開く道具にしない）。

試験: 決めた後の分け・新しい `reportId`・守るは断る・`decisions.jsonl` の中身・次の見分けの user の文に例が入る。`farewellLines` の文と件数。`preview` の大きさの上限。`reveal` が報告に無いパスを断る。

### F. 起動を 1 回にする（`start.mjs`・`doctor.mjs`・`.command`）

`Noah 手放す物を見分ける.command` の中身を `exec node start.mjs` に変える。`node` が無い時は、`.command` の中で日本語の案内（「Node.js が要ります。https://nodejs.org から入れてください」）を出し、Enter を待って終わる。

`start.mjs` がする事（順に。各段で、今している事を 1 行ずつ日本語で出す）:

1. Node の版が 20 以上かを見る。
2. Sky MCP 接続（`127.0.0.1:38479`）が動いているかを見る。動いていなければ、同じ配布パックの `../sky-mcp-connector/` を子として起動する（起動のしかたは、その中の `.command` と README に合わせる。接続の側のコードは変えない）。
3. Ollama（`127.0.0.1:11434`）を見る。止まっていて、Mac に Ollama があれば（`/Applications/Ollama.app` か `ollama` の命令）、`/usr/bin/open -a Ollama` で起こし、20 秒まで待つ。無ければ「判定の AI を動かす Ollama が入っていません。https://ollama.com/download から入れてください。入れなくても、同じ物の写しとインストーラーだけは見分けます」と出す。勝手に入れない。
4. `pickModel` で決める。合う物が入っていなくて、端末が対話できる時（`process.stdin.isTTY`）は「判定の AI（`<タグ>`、約 `<sizeGB>` GB）を、この Mac に入れますか？中身は外へ出ません。[Y/n]」と聞く。Y なら `ollama pull <タグ>` を、進み具合が見える形（`stdio: 'inherit'`）で走らせる。
5. Agent（`createLettingGoApp().start()`）を起動する。
6. ブラウザで Noah の詳細を開く（Mac は `/usr/bin/open <URL>`）。URL の既定は `https://avoado.si/noah/tools/noah-letting-go`、`NOAH_ORIGIN` で替えられる。
7. 動かし続ける。Ctrl+C で、自分が起こした子（接続）と Agent だけを止める。Ollama は止めない。

`doctor.mjs`（`node letting-go.mjs doctor`、道具 `letting_go_doctor`）: この PC でできる事を調べて、日本語の表と JSON で返す。行は: Node の版、OS、メモリー、Ollama（動いているか・版）、入っているモデル、選ばれるモデルと画像を読めるか、文字の読み取り（txt・docx・pdf）、中身の絵（pdf・png・docx）、Spotlight の事実、AI への短い 1 問（JSON schema どおりに返るか・秒）。読み取りの確かめには、`toolkits/noah-letting-go/samples/` の小さい見本（`sample.txt`・`sample.docx`・`sample.pdf`・`sample.png`。どれも 20 KB 以下。中の文字は「CIRCLE WELCOME PARTY 2019-04-05」のような英数字でよい）を使う。1 行は `{ name, ok: true | false | null, detail }`（`null` は「この OS では使わない」）。

試験: `start.mjs` の各段を偽の `exec`・`fetch`・`stdin` で（接続が動いている時は起こさない、対話できない時は聞かない、N と答えたら pull しない）。`doctor` が Linux で通り、Mac だけの行が `null` になる。

### G. 画面（`components/noah-letting-go.tsx` を分ける・`components/noah-letting-go-detail.tsx`）

始める前に `AGENTS.md` §9 を読む（`design/references/README.md`、今ある共通の部品を使う、新しい部品を増やさない）。`noah-letting-go.tsx` は 600 行を超えるので、`components/noah-letting-go-*.tsx` に分ける（つなぐ・今のわたし・見る場所・結果・部屋の物）。

1. **つなぐ。** 手順を 2 つにする:「配布パックを保存して、『Noah 手放す物を見分ける.command』をダブルクリックする」「『このPCを接続』を押す」。つないだら `letting_go_doctor` を 1 回呼び、「この PC でできる事」を閉じた枠（`details`）で見せる。
2. **約束の 1 行。** つないだ後の一番上に「ファイルの中身は、この PC の外へ出ません。判定の AI: `<タグ>`（この PC の中）」。
3. **今のわたし。** 今のまま。足す物: 「最後に確かめた日: YYYY-MM-DD」。90 日より古い時は、見分けるボタンの上に「『今のわたし』は 90 日前のままです。今もこのとおりですか」と出す（止めない）。
4. **見る場所とモデル。** クラウドの選択肢と同意を消す。モデルは「自動（この PC に合う物）」と、入っている物の一覧。`model-missing` の時は「この PC には `<タグ>`（約 N GB）が合います。ターミナルで `ollama pull <タグ>` を動かすか、『Noah 手放す物を見分ける.command』を開き直してください」。`ollama-not-running` の時も同じ形で案内する。「AI を使わずに見る（写しとインストーラーだけ）」のボタンを付ける。
5. **見分けている間。** 進み具合（N / 全体、1 時間に約 N 件）、「止める」。結果は来た順に足す。
6. **結果。** 並びは「手放す → 迷う → 今のあなたとつながっている物（残す・守る）→ 未判定」。件数は出すが、容量や「空いた GB」は出さない（正本 8.4）。
   - 1 件の行: 小さい絵（画面に入った時に `letting_go_preview` を 1 回だけ呼ぶ。`IntersectionObserver`。絵が無い時は種類の文字）、`what`、置き場所と日付、理由の文、抜き書き（ある時だけ「」で）。
   - 手放すの行: チェック、 「やっぱり残す」、「Finder で見る」。
   - 迷うの行: 問い、答えの 3 つのボタン「今もつながっている（残す）」「役目は終わった（手放す）」「まだ決めない」、メモの 1 行（任意。「例: ピアノはやめた」）、「Finder で見る」。
   - 残すの行: 「これは手放す」、「Finder で見る」。守るの行: 「Finder で見る」だけ。
   - 残す・守る・未判定は閉じておき、開いた時に 200 件ずつ出す。
   - まとまりと、雲の上だけの件数の 1 行（D-1・D-6）。
7. **移す前の確かめ。** お別れのことば（E-2）、今の 3 行、「承認して実行」。
8. **移した物。** 今のまま。足す物: 「Finder で開く」。30 日たったまとまりの文は今のまま。
9. どの押す所も高さ 44 px 以上。390 px と 1280 px ではみ出し 0。色と線は今ある変数を使う。

`noah-letting-go-detail.tsx` の文を直す: `facts` は「無料」「中身は PC の外へ出ない」「消さない・いつでも戻せる」「Mac は確かめ中」。`safety` の 4 つ目は「判定の AI は PC の中で動きます。ファイルの中身を外へ送りません」。`uses` に「部屋の物」を足す（H を作った後）。考え方へのリンクは今のまま。

確かめ方: 開発サーバー（`npm run predev` の後に `npx vinext dev --port 3459`）と、偽のモデルを付けた Agent ＋ 接続（下の「道具」）で、Playwright を使い、390 px と 1280 px で「つなぐ → 今のわたし → 見分ける（途中で結果が増える）→ 迷うに答える → 残すを手放すにする → 移す（お別れのことばが出る）→ 戻す」を一周する。はみ出し・44 px より小さい押す所・ページの誤りが 0 である事を測る。画面の写しを撮って目で見る。

### H. 部屋の物を写真で見分ける（主役ではない。A〜G が全部通ってから作る）

考え方は正本の 9 章。作る物は小さく保つ。

道具:

- `letting_go_thing_look { imageBase64, mime: 'image/jpeg', note? }` → 画像を読めるモデルが要る（無ければ `status: 'needs-vision-model'` と `recommend`）。AI への問い（schema）: `{ what, seen（見えた手がかり。40 字）, q4, q5, ask（本人に聞く 1 文。60 字） }`。`q5` が `yes`（薬・書類・お金や貴重品・他の人の物・危ない物に見える）なら、そこで「守る」にして終わる。そうでなければ `{ status: 'asked', thingId, what, ask }` を返す。
- `letting_go_thing_answer { thingId, answer }` → AI に `what`・`seen`・本人の答え・「今のわたし」を渡し、`{ q1, q2, q3, q8 }` を答えさせる（文字だけ。画像はもう渡さない）。`record.mjs` の `classify` に通して分ける（`readable: true`、`q4` は 1 回目の答え、`q6` は `unknown`）。理由の文は C の型。「迷う」の時は、G-6 と同じ 3 つの答えで本人が決める（`letting_go_thing_decide { thingId, decision }`）。
- `letting_go_things { }` → 「手放す物のメモ」の一覧（新しい順に 100 件まで）。`letting_go_thing_done { thingId, done: 'let-go' | 'kept' }` → 済みの印。
- 置き場所: `~/.noah-letting-go/things.jsonl`（1 行 1 件。`{ thingId, at, what, category, reason, answer, done }`）と、240 px の小さい絵 `~/.noah-letting-go/things/<thingId>.jpg`（0600）。元の大きい写真は保存しない。
- system の文は、C の文を土台にして、「ファイル」を「部屋の物の写真」に言い換えた物を別に持つ（`THING_PROMPT`）。足す決まり: 「写真に写っていない事（いつ買ったか、誰の物か）を推測で書かない」「値段を見積もらない」。

画面（結果の下に、閉じた枠「部屋の物を写真で見る」）:

- 「写真を選ぶ」（`<input type="file" accept="image/*">`）と「カメラで撮る」（`getUserMedia`。カメラを選べる。iPhone を Mac のカメラとして使う「連係カメラ」も、ここに出る）。撮ったら、すぐにカメラを止める。
- 画面の側で、長い辺を 1,024 px に縮め、JPEG（品質 0.8）にする。**base64 にして 700,000 バイトを超えたら、品質を下げて作り直す**（SDK の 1,000,000 バイトの上限）。
- 流れ: 写真 →「これは <what> ですね」と問い 1 つ → 本人が答える（文字。OS の音声入力も使える）→ 分けと理由 → 「メモに残す」。
- 「手放す物のメモ」: 小さい絵・`what`・理由・「手放した」「やめた」。
- 写真は `127.0.0.1` の接続へだけ送る。Noah のサーバーへ送らない。試験（Playwright）で、画像の入った要求の行き先が `127.0.0.1` だけである事を確かめる。

### I. 入口・記録・検証・PR

1. **Noah の中の入口。** 今は URL を知らないと開けない。`node scripts/map.mjs noah` の話題から、Noah のホームか検索に Agent を出す仕組みを調べる（手本: 自社の Agent「今日の分」`/noah/clips` がホームや検索からどう開かれるか）。同じ仕組みに 1 件足す。検索の語は「手放す・片付け・いらないファイル・パンフレット・部屋の片付け」。同じ仕組みが無い時は、新しいページや新しい部品を作らず、PR 本文に「入口は未設置。理由」と書く。棚は「教育・暮らし」。
2. **文書。** `docs/services/noah-letting-go.md`（工程・合格条件・決めた事を版 1.1 に直す。合格条件に足す数: 外へ出た要求 0、手放すの誤り 0（評価の組）、最初の結果まで 60 秒以内（偽のモデルで 1 件 1 秒の時）、1 回の返事 400,000 バイト未満）、`toolkits/noah-letting-go/README.md`（道具の表・使い方を 1 回のダブルクリックに・読める中身の表）、`docs/structure/04-eve-noa-amc-sky.md` の 12-13 の段に 1 文、`docs/products/noah.md` の「新しい記録」の先頭に 1 行、`CHANGELOG.md` の先頭の 12-13 の行を版 1.1 の内容に直す、`data/repo-areas.json` の `letgo` に新しい置き場所を足して `npm run map:sync`・`npm run map:check`、配布パック `npm run mcp:package`・`npm run mcp:package:check`、`codex/tasks/00-index.md` に 277 の行（✅ と PR #329）。
3. **検証。** 対象の試験、対象の `npx oxlint`（0 件）、`npx tsc --noEmit`（今回のファイルの誤り 0。生成していない private・locale のファイルの既存の誤りは数えない）、`npm run sky:check`、G の画面の一周。全体の `npm test` は 35 分かかり、main でも落ちる 35 件（`migration-aliases` 24・`mcp-connector` 3・`mcp` 2・`game-work-draft-ui`・`mr-pc-adapter`・`noah-mac-runner`・`noah-operation-packs`・`undici-dependency-security` 各 1。この環境の SQLite などの事情）がある。最後に 1 回だけ回し、新しく落ちた物が 0 である事を確かめる。メモリーは 7 GB なので、開発サーバーと全体の試験を同時に動かさない。
4. **PR。** #329 の題と本文を版 1.1 に直す（作った物・守っている事・確かめた事と数字・まだの事・出典）。push の前に最新 main を取り込む（`git fetch --depth=50 origin main` → `git merge origin/main`）。GitHub の検査が全部成功する所までを、この票の実装とする。**main へ入れる操作（merge）は、実装する人は行わない。** 本人の承認をもらってから、本人か Claude の本体が行う（2026-12-13 に、この操作は権限の仕組みに止められた。別の方法で入れようとしない）。
5. **278 の票を書く**（`codex/tasks/278-noah-letting-go-mac-acceptance.md`。Mac の Codex へ渡す。Codex は細かい事が苦手なので、命令を 1 行ずつ、期待する出力と、違った時にする事まで書く）。中身: (a) PR #329 が main に入っている事を確かめてから main を取り込む（入っていなければ、そこで止めて本人に知らせる）、(b) `node toolkits/noah-letting-go/letting-go.mjs doctor` を動かし、出力をそのまま貼る、(c) Ollama と `pickModel` が勧めるモデルを入れる、(d) `node toolkits/noah-letting-go/letting-go.mjs bench` の数字を貼る（合格の線は C）。時間があれば `--model d3:4b` 相当の測り方は「今はしない」と書く、(e) `~/Downloads` を `--max 50` で読むだけの見分けを 1 回（ファイルは動かさない）、(f) 落ちた行があれば、原因の出力を貼るだけで直さない（直すのは Claude）、(g) Sites の公開（`file:vendor/braces` の件が直っている時だけ）と `npm run noah:prod:check`。

## 4. やってはいけない事

- ファイルを消す操作を足さない（自分の `tmp` の後片付けだけが例外）。ゴミ箱へ入れる機能も、この票では作らない。
- PC の外へ要求を出すコードを足さない。解析・計測の送信に、ファイルの名前・理由・絵を入れない。
- `toolkits/sky-mcp-connector/` と `toolkits/sky-tool-sdk/` の中を変えない（上限に当たったら、こちらの返事を小さくする）。
- Gmail・メールの添付は作らない（本人の答えを待っている）。
- `AGENTS.md` §6 の事（本番の鍵、外への申込、`docs/evidence/`・`archive/` の編集、force push）。
- 試験を通すためだけの分岐を書かない。試験を消さない。
- 確かめていない事を「できた」と書かない。Mac の事は「未確認（278）」と書く。

## 5. 道具（この環境で使える物）

- 依存は入っている（`node_modules`）。Playwright は `/tmp/claude-0/s/261434908499/scratchpad/pw/node_modules/playwright/index.mjs`（Chromium 入り。無くなっていたら、同じ場所に `npm i playwright@1.63.0` と `npx playwright install chromium`）。
- 画面の確かめ用の組み立て（1 つの node のファイルで）: 作り物の home（Documents・Downloads と例のファイル）を作る → `createLettingGoApp({ options: { dir, client: <偽のモデル>, folderOptions: { home, platform: 'linux' } }, localToolDirectory, logger: { warn() {} } }).start()` → `createConnector({ registryPath, port: 38479, localToolDirectory, allowedOrigins: new Set(['http://127.0.0.1:3459']) })`。ページの側は、`POST http://127.0.0.1:38479/connect`（`Origin: http://127.0.0.1:3459`）でもらった `token` を `sessionStorage['loop.device.session']` に入れてから「このPCを接続」を押す。作った物は最後に片付ける。
- commit の author は `noellesugar99 <noellesugar99@users.noreply.github.com>`（この clone には設定済み）。push は `git -c push.negotiate=true push`。GitHub は REST だけ（`gh api repos/iceiceice999/rock/...`。`gh pr` は使えない）。

## 6. 終わりの報告の型

「わかった事・やった事・次の事」の順で、途中を見ていない人が読んでも分かる文で書く。必ず入れる物: 段（A〜I）ごとの済み・まだ、試験の件数、画面の測定の数字、PR #329 の検査の結果と最後の commit（main へは入れていない事）、278 の票の場所、Mac で未確認の事の一覧、この票と違う作りにした所とその理由。
