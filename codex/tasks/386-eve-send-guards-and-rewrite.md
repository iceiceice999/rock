# 386 — 送りすぎと遅れの守り、Codex を使えるようになった時の書き直し

**番号について（2026-12-25）:** はじめは 380 だった。同じ日に、別の作業の PR #440 が 380 を使ったので、386 に変えた。この PR（#441）のコミットの文にある「作業票 380」は、この作業票の事。

作成: 2026-12-25（Fable）。実装する人: Opus（この作業票と同じ PR）。先に要る物: [作業票 377](377-eve-rules-and-ready-check.md)（PR #436 で main に入った）。設計: [設計して渡す Eve](../../docs/noah/eve-design-and-handoff-20261225.md) の 6 章・7 章・7.1。

## なぜ

本人の答え（2026-12-25 17:25）。

- 問 2（Codex へ確認なしで渡す時の 1 日の上限）:「引き渡す時にトークン使いすぎてたりオフライン環境だと全体の作業進捗が遅れる場合は適切に設定して、他にもないかな」。
- 問 3（Codex を使えない時に、端末のモデルで続けてよいか）:「続けて、使えるようになったら書き換え、みたいな」。

今の作り（377）で足りない物は 4 つ。

1. 送った量を数えていない。回数は Mac の「Codexに渡す」だけを数える。役割表で `codex` を選んだ計画は、採用した後、何回でも Codex を呼ぶ。
2. Codex が黙った時、次の `codex` の工程も、また上限（コードは 300 秒）まで待つ。担当が多い計画では、待つ時間が積み上がる。
3. 確認なしで渡す決まりは、設計書に本人の情報らしい文字（メール・電話番号）があっても、窓を出さない。
4. 端末のモデルで続けた成果を、Codex を使えるようになった後に書き直す道が無い。

だれの何が楽になるか: 本人は、上限を 1 回決めておけば、送りすぎを気にせず任せられる。Codex が黙った後も、計画が待ち時間で遅れない。Codex が戻ったら、命令 1 つで、続けた分だけを書き直せる。

## 守る事（全部の変更に当てはまる）

1. 今ある試験を消さない。この PR より前からある試験は、書き換えない。この PR で足した 2 つの試験ファイル（`tests/eve-rules.test.mjs`・`tests/eve-handoff-ready.test.mjs`）は、この作業票で決まりが増える所（読み取った決まりの行の数、止まった時の名前の一覧、数える記録の形）だけ、新しい決まりに合わせて直してよい。弱めない。
2. 決まりのファイルが無い時と、新しい行を書いていない時に、今の動きを変えない。変わってよいのは、4.2 の「休む」（Codex が黙った後の 10 分）と、5 章の最後の 1 文だけ。
3. 外へ出る物を増やさない。続けるモデルに無検閲モデル（`huihui`）を使わない。モデルが断った工程と、理由の分からない失敗は、別のモデルへ回さない。
4. 依頼の文・設計書・CLI の出力・決まりのファイルの中身・成果の本文を、誤りの文と記録（`eve-sends.json`）に入れない。数える記録に入れてよいのは、日付・回数・文字の数だけ。
5. 試験は、通信をしない。本物の `codex`・`osascript`・Ollama を呼ばない。時刻と場所は外から渡す。
6. npm の依存を足さない。`app/`・`components/`・`lib/eve-crew.ts` を変えない。
7. 今ある計画の文（`scripts/eve-team-amc.mjs` の `scope`）を、今ある担当について変えない。変えると、保存済みの計画が「一致しません」で開けなくなる。新しい分かれ道（引き継ぐ担当）にだけ、新しい文を足す。
8. 型・lint が通る事（`npm run typecheck`・`npm run lint:product`）。

## 1. `lib/eve-handoff.ts`（送る前の理由を 2 つ足す）

```ts
export type HandoffCause = 'timeout' | 'empty' | 'unreachable' | 'offline' | 'signed-out' | 'unanswered' | 'over-budget' | 'resting';
export const HANDOFF_CAUSES = [...今の 6 つ, 'over-budget', 'resting'] as const;
export const UNSENT_CAUSES = ['offline', 'signed-out', 'unanswered', 'over-budget', 'resting'] as const;
/** 返事が無かった理由（外へは送った）。この後は、しばらく送らない。 */
export const SILENT_CAUSES = ['timeout', 'empty', 'unreachable'] as const;
```

`causeText` に 2 つ足す（`name` は `engineLabel(from)`）。

| 理由 | 文の前半 |
| --- | --- |
| `over-budget` | `今日 ` + name + ` へ送る上限に届いたので、送らず、` |
| `resting` | `さきほど ` + name + ` から返事が無かったので、今は送らず、` |

出来上がる文の例: `今日 Codex へ送る上限に届いたので、送らず、Qwen（qwen3:4b）で続けました。`・`さきほど Codex から返事が無かったので、今は送らず、止めました（決まりのファイルのとおり）。`

`Preflight` の型に、2 つ目の引数を足す（無くてもよい）。`handoffStep` は、今までどおり `preflight(signal)` で呼ぶ（2 つ目は、呼ぶ側が包んで渡す）。

```ts
type Preflight = (signal: AbortSignal, info?: { chars: number }) => HandoffCause | null | undefined | Promise<HandoffCause | null | undefined>;
```

送る文字の数を数える関数を、ここに足す（`scripts/eve-crew.mjs` と `scripts/eve-mac.mjs` の両方が使う。Mac の束に、役割表のコードを巻き込まないため、ここに置く）。

```ts
/** 外のモデルへ送る文字の数（メッセージの本文と、形の指定）。 */
export const handoffChars = (messages: ReadonlyArray<{ content?: unknown }>, schema?: unknown) =>
  messages.reduce((sum, message) => sum + String(message.content ?? '').length, 0) + (schema ? JSON.stringify(schema).length : 0);
```

ほかは変えない。`unsentCause` は、新しい 2 つも通す（`UNSENT_CAUSES` を見ているので、表を足せば足りる）。

## 2. `lib/eve-rules.ts`（決まりを 2 行足す。本人の情報らしい文字を見分ける）

### 2.1 型と既定

```ts
export type EveRules = {
  crew: Crew | null;
  outside: { codex: OutsideRule; codexCharsPerDay: number | null }; // null は「上限を決めていない」
  stops: Record<HandoffCause, StopChoice>;
};
```

既定は `codexCharsPerDay: null`、`stops['over-budget']`・`stops.resting` は `'continue'`。`sealed` は今までどおり凍らせる。

### 2.2 `## 外のモデル` に足す行

```markdown
## 外のモデル
- codex: 確認なしで渡す（1日20回まで）
- codex に送る量: 1日200000字まで
```

- 名前は、小文字にして、空白を全部取ってから比べる（`codex に送る量`・`codexに送る量`・`Codex に送る量` は同じ）。今ある `codex` の行も、同じやり方で比べる（`Codex` と書いても読める事は、今と同じ）。
- 値は、空白と `,` を取ってから、`/^1日(\d{4,7})字まで$/u` に合う物。数は 1,000 から 5,000,000。合わない時の誤り: `N 行目: 「1日200000字まで」の形で書いてください。数は 1000 から 5000000 です。`
- 同じ名前を 2 回書いたら、今と同じ誤り（`同じ名前を 2 回書けません。`）。
- 知らない名前の誤りの文を、次に替える: `N 行目: 外のモデルの行は「codex」と「codex に送る量」だけです。`（`claude` の誤りは今のまま、先に見る。`claude に送る量` も `Claude へ渡す決まりは書けません。` にする。名前が `claude` で始まる時、と決める。）

### 2.3 `## 止まった時` に足す名前

```ts
const STOP_NAMES = new Map([
  ['返事が無い時', ['timeout', 'empty', 'unreachable', 'resting']],
  ['ネットにつながっていない時', ['offline']],
  ['ログインを確かめられない時', ['signed-out']],
  ['本人の確認が無い時', ['unanswered']],
  ['送る上限に届いた時', ['over-budget']],
]);
```

「さきほど返事が無かった」（`resting`）は、「返事が無い時」と同じ行で決まる。名前の誤りの文は、今の作り（表の名前を並べる）のままで、5 つ並ぶ。

### 2.4 `describeEveRules`（9 行になる）

順は次のとおり。

1. `役割表: …`（今のまま）
2. `Codex へ渡す時: …`（今のまま）
3. `Codex へ送る量: ` + （`null` の時 `上限を決めていません`、数の時 `1 日 200000 字まで（届いた後は、確認なしでは送りません）`。数は、区切り無しの数字）
4. `返事が無い時: …`
5. `ネットにつながっていない時: …`
6. `ログインを確かめられない時: …`
7. `本人の確認が無い時: …`
8. `送る上限に届いた時: …`
9. `断られた時: 止めて本人に出します（変えられません）`

### 2.5 本人の情報らしい文字

```ts
/** メール・電話番号・郵便番号・長い番号らしい文字があるか。あらい網で、確認なしで渡すかどうかにだけ使う。 */
export function hasPersonalMarks(text: string): boolean
```

`text.normalize('NFKC')` に、次のどれかがあれば `true`: `@`。数字が 6 つ以上続く（`\p{Nd}{6,}`）。数字 2〜4 個・線・数字 2〜4 個・線・数字 3〜4 個（電話番号の形）。`〒`。数字 3 個・線・数字 4 個（郵便番号の形。前後が数字でない所だけ）。「線」は、`-` と、`\u2010` から `\u2015`、`\u2212`（マイナス）、`\u30FC`（長音）のどれか。文字列でない時は `true`（分からない時は、確認する側へ倒す）。日付の `2026-12-25` は、電話番号の形（最後が 3〜4 個）にも郵便番号の形（3 個・4 個）にも合わないので、`false`。

## 3. `scripts/eve-rules.mjs`（数える記録に、文字の数を足す）

記録の形（`eve-sends.json`。名前 `eve-sends/1` は変えない。`chars` は無くても読める）。

```json
{"schema":"eve-sends/1","day":"2026-12-25","sends":{"codex":3},"chars":{"codex":41200}}
```

- 読む時: `chars` が無ければ 0。あって、`chars.codex` が 0 以上の安全な整数でなければ、読めない記録（今の `unreadable` と同じ扱い）。日付が違えば、回数も文字も 0。
- 書く時: いつも `sends` と `chars` の両方を書く。

```js
sendLedger({ path, now }) → {
  // 今ある物。3 つ目と 4 つ目を足す。回数と文字の両方が上限の内の時だけ、両方を足して、新しい回数を返す。
  take(provider, perDay, chars = 0, charsPerDay = null) → number,   // 0 は「本人に聞く側へ戻る」
  // 新しい物。文字の上限の内なら、文字だけを足して true。回数は足さない。
  spend(provider, chars, charsPerDay) → boolean,                     // false は「送らない」
}
```

- `take`: `chars` は 0 以上の安全な整数、`charsPerDay` は `null` か 1,000〜5,000,000 の整数。違えば `Error('文字の上限を確かめてください。')` を投げる（`provider` と `perDay` の誤りは今のまま）。`charsPerDay` が `null` の時は、文字の上限を見ない（文字の数は足す）。
- `spend`: `provider` が `codex` でない時と、数が上の範囲に無い時は投げる。鍵・保存・自分の鍵かの確かめは、`take` と同じ道を通す（同じ中の関数にまとめる）。数えられない時（鍵が取れない・記録を読めない・書けない）は `false`。
- どちらも、上限を超える時は、何も書かない。

## 4. `scripts/eve-crew.mjs`（休む・文字を数える・決まりを当てる）

### 4.1 `crewChat`

- `handoffStep` に渡す `preflight` を、文字の数つきで包む: `preflight: preflight && (each => preflight(each, { chars: handoffChars(messages, shape) }))`。
- 新しい引数 `onHeld`（無くてもよい）。`handoffStep` が `held` の付いた誤りを投げた時に、`onHeld(error.held)` を呼んでから、同じ誤りを投げ直す。ほかの誤りには触らない。
- ほかは変えない。

### 4.2 休む（返事が無かった後の 10 分）

```js
export const OUTSIDE_REST_MS = 600000;
/** 返事が無かった外のモデルへ、しばらく送らないための覚え。プロセスの中だけ。 */
export function outsideRest(now = Date.now) → { note(provider), resting(provider) → boolean }
```

`note` は `now() + OUTSIDE_REST_MS` を覚える。`resting` は、その時刻より前なら `true`。ファイルには書かない（Eve を開き直したら、もう 1 回だけ確かめる）。

### 4.3 `liveCrewChat(engine, { load = loadEveRules, warn = console.error, ledger = sendLedger, rest = 共有の outsideRest(), ...options })`

`codex` の席の時だけ、次を組み立てる（ほかの席は今のまま `crewChat`）。

```js
const book = ledger();
const budget = rules.outside.codexCharsPerDay;
return crewChat(engine, {
  preflight: async (signal, info) => {
    if (rest.resting('codex')) return 'resting';
    const cause = await outsideReady('codex', signal);
    if (cause) return cause;
    return budget !== null && !book.spend('codex', info?.chars ?? 0, budget) ? 'over-budget' : null;
  },
  continueOn: cause => rules.stops[cause] !== 'stop',
  ...options,
  onSwitch: row => { if (SILENT_CAUSES.includes(row.cause)) rest.note('codex'); options.onSwitch?.(row); },
  onHeld: cause => { if (SILENT_CAUSES.includes(cause)) rest.note('codex'); options.onHeld?.(cause); },
});
```

- 順は、休む → 使えるか → 上限。送らないと分かった時に、文字を数えない。
- `options.preflight`・`options.continueOn` を渡した時は、今までどおり、渡した物が勝つ（試験のため）。`onSwitch`・`onHeld` は、上のとおり両方を呼ぶ。
- 共有の覚えは、ファイルの中に 1 つだけ作る（`const liveRest = outsideRest();`）。

## 5. `scripts/eve-mac.mjs`（Mac の「Codexに渡す」）

`sendDesign` の、確認なしで渡す所を、次の順にする（ほかは今のまま）。

1. 送る前の確かめ（今のまま）。理由があれば、窓も数えもしない。
2. `perDay` が 1 以上でも、`hasPersonalMarks(content)` が `true` なら、`perDay` を 0 として扱う（窓で確認する）。
3. `perDay` が 1 以上の時: `count = sends.take('codex', perDay, handoffChars(messages, schema), rules.outside.codexCharsPerDay)`。0 なら窓で確認する（今と同じ）。
4. 窓で確認した時は、文字を数えない（本人が 1 回ずつ見ているため）。

`messages` と `schema` を、3 より前に作る（今は後ろにある。順を入れ替えるだけ）。`handoffChars` は `lib/eve-handoff.ts` から、`hasPersonalMarks` は `lib/eve-rules.ts` から読む。

端末のモデルで続けた時の `note` の後ろに、次の 1 文を足す（半角の空白 1 つでつなぐ）: `Codex を使えるようになったら、もう一度「Codexに渡す」を押すと、Codex の案を受け取れます。`

Mac の「Codexに渡す」は、本人が押した 1 回なので、4.2 の「休む」を当てない。

## 6. 書き直し（`scripts/eve-team-amc.mjs`・`scripts/eve-amc.mjs`）

### 6.1 考え方

- 端末のモデルで続けた担当は、成果の記録（`childN.json`）に `switched`（理由の 1 行）が残っている。
- 書き直しは、**新しい計画（新しいフォルダ）** として作る。前の計画と成果は、変えない。
- 書き直すのは、続けた担当と、その成果を使った後ろの担当だけ。ほかの担当の成果は、前の計画から引き継ぐ（もう一度は作らない）。
- 新しい計画は下書き。採用するのは本人（設計と採用を分ける決めのまま。本人の答え 問 6「しない」）。

### 6.2 `scripts/eve-team-amc.mjs`

依頼（`request`）に、欄を 2 つ足す（どちらも無くてよい）。

- `carry`: `{ 担当の名前: 成果の文 }`。前の計画から引き継ぐ成果。
- `rewriteOf`: 前の計画の番号（`state.plan.id` の文字列）。記録のためだけ。

`teamContract(request)`:

- `carry` は、`crew` がある時だけ書ける（`model`・`replay` と一緒は、今の誤り `Eve 2 は --model、--crew、--replay のどれか一つを指定してください。` と同じ形で `引き継ぐ成果は、役割表の計画でだけ使えます。` を投げる）。
- `carry` は、配列でないオブジェクト。名前は、`scheme` が `think` の担当の名前だけ。値は、空でない文字列で 32,000 文字まで。違えば `引き継ぐ成果の形を確認してください。`
- 引き継ぐ担当は、書き直す担当より後ろに置けない。確かめ方: 「新しく作る担当」を、`think` で `carry` に無い担当とする。担当を宣言の順に見て、入力に「新しく作る担当」か「影響を受けた担当」がある担当を「影響を受けた担当」にする。`carry` にある担当が「影響を受けた担当」なら `引き継ぐ成果は、書き直す担当より後ろに置けません。`
- `rewriteOf` は、あれば `/^eve-[0-9a-f]{32}$/u` に合う文字列。違えば `前の計画の番号を確認してください。`
- 工程とモデルの確かめで、引き継ぐ担当は、模擬回答と同じく `engine.model === null` である事を求める（`if (c.scheme !== 'think' || replay !== undefined || carried(c)) return engine.model !== null;`）。
- 引き継ぐ担当の `scope` は `前の計画の成果を引き継ぐ。` + `c.name + ' は最大' + c.tries + '回。外部操作なし。'`。ほかの担当の `scope` は、1 字も変えない。

`pinTeam(request, options)`: 引き継ぐ担当には `{ operation, model:null, reason:'前の計画の成果を引き継ぐ' }` を入れる（席を確かめない）。

`teamAdapters` の `worker.run`: 引き継ぐ担当は、モデルを呼ばない。1 回目は `answer = request.carry[child.name]`。2 回目より後は `answer = null`、`issue = '引き継いだ成果が検査に通りません。'`。記録の `engine` は、今までどおり `request.engines[index]`。

`teamStatus`: 済んだ担当の記録に `switched` があれば、その担当の行に `switched`（理由の 1 行）を足す。無い担当には、欄を足さない。記録は、今ある `verifiedOutputs` と同じ確かめ（照合記録・ハッシュ・検査）を通った物だけを読む。

新しく出す関数:

```js
/** 済んだ計画から、書き直す担当と、引き継ぐ成果を決める。 */
export function rewriteParts(state, p) → { redo: string[], carry: Record<string,string> }
```

- `state.phase` が `awaiting_owner_acceptance` か `accepted` でなければ `前の計画が終わってから実行してください。`
- `redo` は、`switched` のある `think` の担当と、その成果を（じかに、または間をはさんで）入力に使う `think` の担当。宣言の順。
- `carry` は、残りの `think` の担当の、確かめ済みの成果。
- `think` でない担当（まとめ・抜き出し・書式）は、どちらにも入れない（新しい計画で、もう一度計算する）。

### 6.3 `scripts/eve-amc.mjs`

```js
export async function rewrite(previous, directory, { ready = outsideReady, signal = AbortSignal.timeout(20000), ...options } = {})
  → { created: boolean, reason?: string, redo: string[], carried: string[] }
```

1. `openJob(previous)`。Eve 2 で、`request.crew` がある計画だけ。違えば `書き直しは、役割表で作った Eve 2 の計画でだけ使えます。`
2. `rewriteParts(state, p)`。`redo` が空なら、何も作らずに `{ created:false, reason:'端末のモデルで続けた担当はありません。', redo:[], carried:[] }`。
3. `await ready('codex', signal)` が理由を返したら、何も作らずに `{ created:false, reason:… }`。理由の文は次のとおり。確かめ自体が失敗した時（投げた時）は、今までの考え方どおり、使える物として先へ進む。

   | 返った物 | 文 |
   | --- | --- |
   | `offline` | `この端末がネットにつながっていないので、まだ書き直せません。` |
   | `signed-out` | `Codex のログインを確かめられないので、まだ書き直せません。` |

4. `draft(directory, { source:request.source, crew:request.crew, carry, rewriteOf:state.plan.id, ...(request.designer ? { designer:request.designer } : {}), ...(request.company ? { company:request.company } : {}) }, options)`。
5. `{ created:true, redo, carried:Object.keys(carry) }` を返す。

命令: `node scripts/eve-amc.mjs rewrite 前のフォルダ 新しいフォルダ`。

- 引数が 2 つでなければ、使い方を出す。使い方の一覧に 1 行足す: `node scripts/eve-amc.mjs rewrite DIR NEW_DIR`
- 作った時: 標準エラーに `書き直しの下書きを作りました。書き直す担当 N 人、引き継ぐ担当 M 人。採用は approve で行います。` を出し、標準出力に、新しいフォルダの `status` を出す（今ある最後の 1 行と同じ）。終了値は 0。
- 作らなかった時: 標準出力に `{ "created": false, "reason": "…" }` を出し、終了値は 3。
- `main` の今の分かれ道（`command === 'rules'` など）を壊さない。`rewrite` は、`directory` が前のフォルダ、`args[0]` が新しいフォルダ。

## 7. 試験

### 7.1 `tests/eve-rules.test.mjs`（足す。決まりが増えた所だけ直す）

- `codex に送る量`: 読める形（空白あり・無し・大文字・`200,000`）。読めない形（999、5000001、`字` 無し、`1日` 無し、2 回書く）。`claude に送る量` は Claude の誤り。知らない名前は新しい誤りの文。
- `送る上限に届いた時`: `止める` と `端末のモデルで続ける`。`返事が無い時: 止める` で、`stops.resting` も `stop` になる。
- `describeEveRules` が 9 行で、3 行目と 8 行目が上の文。見本（`examples/eve-agent-engineering/EVE.md`）は、既定と同じまま。
- `hasPersonalMarks`: `true` になる例（`a@example.com`、`090-1234-5678`、全角の `０９０−１２３４−５６７８`、`03ー1234ー5678`、`09012345678`、`〒150`、`150-0001`、`123456`、文字列でない値）。`false` になる例（`2026-12-25`、`QRコードを作る`、`3 回まで`、`12345`、`1200 文字`、空の文字列）。
- 数える記録: `take` の 3 つ目・4 つ目（回数は内で文字が超える → 0 で何も書かない。両方内 → 回数と文字が増える）。`spend`（内 → true で文字だけ増える。超える → false で何も書かない。日付が変わる → 0 から。`chars` の無い古い記録を読める。読めない記録 → false。鍵が取られている → false）。`take` と `spend` を交互に呼んでも、もう片方の数を消さない。

### 7.2 `tests/eve-handoff-ready.test.mjs`（足す）

- `handoffStep`: `preflight` が `over-budget`・`resting` を返すと、`first.run` を呼ばずに `next` へ進み、文が 1 章の表のとおり。`continueOn` が `false` なら `held` で止まる。
- `crewChat`: `preflight` の 2 つ目の引数に、`handoffChars` と同じ数が届く。`held` の時に `onHeld` が 1 回呼ばれる。
- `liveCrewChat`（偽の決まり・偽の記録・偽の時計・偽の Codex）:
  - Codex が時間切れ → 端末で続く。同じ `rest` で、次の `codex` の工程は、Codex を呼ばずに `resting` で続く。10 分たつと、また Codex を呼ぶ。
  - `返事が無い時: 止める` の決まりで、時間切れ → 止まる。次の工程は、Codex を呼ばずに、`さきほど …、今は送らず、止めました（決まりのファイルのとおり）。` で止まる。
  - 上限あり・内 → Codex を呼び、文字が数えられる。上限あり・超える → Codex を呼ばずに `over-budget` で続く。`送る上限に届いた時: 止める` なら止まる。
  - ネットにつながっていない時は、文字を数えない（`spend` を呼ばない）。
  - 上限を決めていない時は、`spend` を呼ばない。
- `sendDesign`: 確認なしの決まりで、設計書にメールがある → 窓が出る（`take` を呼ばない）。確認なしで送る時、`take` の 3 つ目に文字の数、4 つ目に上限が渡る。端末で続けた時の `note` の最後が、5 章の 1 文。

### 7.3 `tests/eve-rewrite.test.mjs`（新しく作る。書き方は `tests/eve-crew.test.mjs` と、Eve 2 の計画を動かしている今ある試験に合わせる）

偽の役割表の道具（`list`・`chat`・`look`）で、担当 4 人の計画を作る: A（調べ物・端末）→ B（コード・`codex`。入力は A）→ C（文章・端末。入力は B）と、D（文章・端末。入力は依頼だけ）。最後は、まとめ（`bundle`）で C と D を返す。

1. 1 回目: Codex が黙る（時間切れ）。B は端末のモデルで続き、`awaiting_owner_acceptance` まで進む。`status` の B の行に `switched` があり、A・C・D の行には無い。
2. `rewriteParts`: `redo` は `['B','C']`（名前は試験で付けた物）。`carry` は A と D の成果。
3. `rewrite`（`ready` は `null` を返す）: 新しいフォルダに下書きができる（`phase` は `draft`）。前のフォルダの中身は、1 バイトも変わらない（前後でファイルの一覧とハッシュを比べる）。
4. 新しい計画を採用して動かす（Codex は今度は答える）: A と D はモデルを呼ばず、前の成果と同じ文になる。B は Codex の答えになり、C は作り直される。最後の成果に、B の新しい答えが入っている。
5. `rewrite` で、`ready` が `offline`・`signed-out` を返す → 何も作らず、理由の文が表のとおり。フォルダができていない。
6. 続けた担当がいない計画 → 何も作らず、`端末のモデルで続けた担当はありません。`
7. 終わっていない計画（下書きのまま）→ `前の計画が終わってから実行してください。`
8. `teamContract`: `carry` に、`think` でない担当・知らない名前・空の文・32,001 文字・配列 → 誤り。書き直す担当より後ろの担当を `carry` に入れる → 誤り。`--model` や `--replay` と一緒 → 誤り。`rewriteOf` の形が違う → 誤り。
9. 引き継いだ成果が検査に通らない時（`carry` の文を、検査に合わない物にする）→ その担当は止まり、別のモデルを呼ばない。
10. `carry` の無い依頼の計画（今までの計画）は、`scope`・番号・検査が、この変更の前と同じ（今ある試験が通る事で確かめる。足す試験では、`carry` の無い依頼の `plan` に `前の計画` の字が無い事を見る）。

## 8. 検証（この順に動かし、結果を報告に書く）

1. `node --experimental-strip-types --test tests/eve-rules.test.mjs tests/eve-handoff-ready.test.mjs tests/eve-rewrite.test.mjs`（全部合格）。
2. `node --experimental-strip-types --test --test-concurrency=2 tests/eve-*.test.mjs`。新しく落ちる試験が 0 である事。前から落ちているのは `eve-revenue-orders` の 1 件だけ（main でも同じ落ち方）。
3. `NODE_OPTIONS=--max-old-space-size=6144 npm run typecheck`、`npm run lint:product`。どちらもエラー 0。
4. `git status` で、変えたファイルが、この作業票に書いた物だけである事。

## 9. やらない事

- 文書（`docs/`・`CHANGELOG.md`・`codex/tasks/`・`examples/`・`data/`）を書く事。Fable が行う。
- コミットと push。Fable が行う。
- 書き直しを、自動で採用する事。Mac の画面のボタン（[作業票 378](378-eve-mac-team.md) に足す）。
- Codex の出力から、利用枠切れを見分ける事（[作業票 379](379-eve-ready-check-on-mac.md)）。
- 1 回だけの命令（`node scripts/eve-operation.mjs … --allow-codex`）に、上限と「休む」を当てる事（本人が打った 1 回なので、当てない）。

## 10. 報告に書く事

変えたファイルの一覧。8 章の 1〜3 の結果（件数）。作業票と違う作りにした所と、その理由。分からなかった所。

## 11. 見直しで変えた事（2026-12-25、Fable。Opus の実装を読んだ後）

1. **5 章の最後の 1 文（`Codex を使えるようになったら、もう一度「Codexに渡す」を押すと…`）は、`sendDesign` ではなく `liveSend` で足す。** 前からある試験（`tests/eve-engine-router.test.mjs`）が、`sendDesign` の `note` を 1 字ずつ比べているため。Mac の Eve は `liveSend` を使うので、本人の画面に出る文は同じ。
2. **`liveCrewChat` に、確かめの差し替え口 `ready = outsideReady` を足した。** 試験で、本物の `codex` を呼ばずに、休む → 使えるか → 上限 の順を確かめるため。
3. **確かめ自体が失敗した時（投げた時）も、上限は数える。** 確かめの失敗は「使える物として先へ進む」ので、その先で送る文字を数えないと、上限をすり抜ける。
4. **続けるモデルが無くて止まった時（`続けるモデルがありません。`）も、返事が無かった事を覚えて、次の工程を待たせない。** `handoffStep` が、その誤りに `stalled`（止まった理由）を付ける。`crewChat` は、`held` と同じく、`stalled` でも `onHeld` を呼ぶ。この 1 点は、[作業票 381](381-eve-search-places.md) の最初に直す。
5. 書き直しの命令（`rewrite`）が下書きを作る道（終了値 0）は、本物の Codex と Ollama が要るので、通しの試験が無い。関数 `rewrite()` は、採用して動かす所まで試験している。本物での確かめは [作業票 379](379-eve-ready-check-on-mac.md) に足す。
