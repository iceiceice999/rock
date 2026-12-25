# 377 — Eve の決まりのファイル（EVE.md）と、送る前の確かめ

作成: 2026-12-25（Fable）。実装する人: Opus（この作業票と同じ PR）。設計: [設計して渡す Eve](../../docs/noah/eve-design-and-handoff-20261225.md) の 6 章・7 章、[決まりのファイル](../../docs/services/eve-rules.md)。

## なぜ

音声メモ（2026-12-25。2 人の会話。この作業へは 15:44 に届いた。録音の控えは `2026-12-25-1550`）: 「MD ファイル作って、そのルールちゃんと決めとく」「毎回毎回指示するのめんどくさい」「完全に触らなくても勝手に進んでるような」「だいたい途中で止まってて」。

今の Eve は、役割表を毎回 `--crew` で指定し、Mac の「Codexに渡す」は毎回、確認の窓を出す。Codex のログインが切れている時と、ネットが無い時は、理由の分からない失敗として止まる。

## 守る事（全部の変更に当てはまる）

1. 今ある試験を消さない。書き換えない。足すだけ。
2. 決まりのファイルが無い時に変わる動きは、4 章の「送る前の確かめ」と、5.3 の「本人の確認が無い時」だけ。
3. 外へ出る物を増やさない。続けるモデルに無検閲モデル（`huihui`）を使わない。モデルが断った工程と、理由の分からない失敗は、別のモデルへ回さない。
4. 依頼の文・設計書・CLI の出力・決まりのファイルの中身を、誤りの文と記録に入れない。誤りの文に入れてよいのは、行の番号と、この作業票に書いた決まった文だけ。
5. 試験は、通信をしない。本物の `codex`・`claude`・`osascript`・Ollama を呼ばない。時刻と場所は外から渡す。
6. npm の依存を足さない。`app/`・`components/`・`lib/eve-crew.ts` を変えない（公開サイトの中身を変えない）。
7. 今ある計画の文（`scripts/eve-team-amc.mjs` の `scope`）を変えない。変えると、保存済みの計画が「一致しません」で開けなくなる。

## 1. `lib/eve-rules.ts`（新しく作る。純粋な関数だけ。ファイルも時刻も読まない）

```ts
import { checkCrew, crewEngine, type Crew } from './eve-crew.ts';
import type { HandoffCause } from './eve-handoff.ts';

export const EVE_RULES_NAME = 'EVE.md';
export const EVE_RULES_MAX_CHARS = 65536;
export type OutsideRule = { ask: 'each' } | { ask: 'standing'; perDay: number };
export type StopChoice = 'continue' | 'stop';
export type EveRules = {
  crew: Crew | null;                           // 役割表の節が無ければ null
  outside: { codex: OutsideRule };
  stops: Record<HandoffCause, StopChoice>;     // 6 つの理由の全部
};
export const EVE_RULES_DEFAULT: EveRules;      // crew null・codex は each・全部 continue。凍らせる
export function readEveRules(text: string): EveRules;      // 読めない時は Error を投げる
export function describeEveRules(rules: EveRules): string[];
```

### 1.1 読み方（`readEveRules`）

1. `text` が文字列でない、NUL（`\0`）を含む、`EVE_RULES_MAX_CHARS` より長い時は投げる: `決まりのファイルを読めません。大きさと文字を確かめてください。`
2. 行に分ける（`\r\n` と `\n`）。行の番号は 1 から。各行は、前後の空白を取り、`normalize('NFKC')` してから見る（全角の `：` `（` `）` と数字を、半角と同じに読むため）。
3. 行の種類:
   - 空の行 → 読み飛ばす。
   - `>` で始まる → メモ。読み飛ばす。
   - `## ` で始まる → 節。名前は、残りの前後の空白を取った物。`役割表`・`外のモデル`・`止まった時`・`断られた時` のどれか。それ以外は `N 行目: 節の名前は 役割表 / 外のモデル / 止まった時 / 断られた時 から選んでください。`。同じ節が 2 回出たら `N 行目: 同じ節を 2 回書けません。`
   - `# ` で始まる（`#` が 1 つ）→ 題。読み飛ばす。
   - `- ` で始まる → 決まりの行。節の外にあれば `N 行目: 決まりの行は、節（## で始まる行）の下に書いてください。`。最初の `:` で名前と値に分け、前後の空白を取る。どちらかが空なら `N 行目: 「- 名前: 値」の形で書いてください。`。同じ節で同じ名前が 2 回出たら `N 行目: 同じ名前を 2 回書けません。`
   - それ以外 → `N 行目を読めません。メモは行の頭に「>」を付けてください。`
4. 節ごとの読み方:
   - **役割表**: 名前は `設計`→`design`、`コード`→`code`、`文章`→`write`、`調べ物`→`search`、`雑用`→`chores`。英語の名前（`design` など）もそのまま読む。ほかは `N 行目: 仕事の種類は 設計 / コード / 文章 / 調べ物 / 雑用 から選んでください。`。値は席の名前。値が大文字小文字を問わず `claude` なら `N 行目: Claude は役割表に入れられません（2026-12-24 の決め）。`。`crewEngine(値)` が `null` なら `N 行目: モデルは qwen / qwen2.5:1.5b / qwen3:4b / huihui / codex / ollama/モデル名:版 から選んでください。`。仕事が `design` で、`crewEngine(値).external` が `true`（`codex`）なら `N 行目: 設計は端末の中のモデルで行います。codex は設計に書けません。`（設計は、採用の前に動く。ファイルに書くと、打つたびに確かめる機会が無いまま、目標が外へ出るため）。節があれば、書いていない仕事を `qwen` で埋め、`checkCrew({ name: EVE_RULES_NAME, seats })` を通した物を `crew` にする。節に行が 1 つも無くても、節があれば全部 `qwen` の役割表になる。
   - **外のモデル**: 名前は、小文字にして `codex` だけ。`claude` なら `N 行目: Claude へ渡す決まりは書けません。`。ほかは `N 行目: 外のモデルの名前は codex だけです。`。値は、空白を全部取ってから見る。`毎回確認する` → `{ ask: 'each' }`。`確認なしで渡す(1日N回まで)`（N は 1〜3 桁の数字）→ N が 1〜200 なら `{ ask: 'standing', perDay: N }`。それ以外は `N 行目: 「毎回確認する」か「確認なしで渡す（1日20回まで）」の形で書いてください。回数は 1 から 200 です。`
   - **止まった時**: 名前と理由の対応は次の表。値は `端末のモデルで続ける` → `continue`、`止める` → `stop`。ほかの名前は `N 行目: 名前は 返事が無い時 / ネットにつながっていない時 / ログインを確かめられない時 / 本人の確認が無い時 から選んでください。`。ほかの値は `N 行目: 値は「端末のモデルで続ける」か「止める」です。`

     | 名前 | 理由（`HandoffCause`） |
     | --- | --- |
     | `返事が無い時` | `timeout`・`empty`・`unreachable`（3 つとも同じ値にする） |
     | `ネットにつながっていない時` | `offline` |
     | `ログインを確かめられない時` | `signed-out` |
     | `本人の確認が無い時` | `unanswered` |

   - **断られた時**: 名前は `断られた時` だけ。値は `止めて本人に出す` だけ。ほかの名前・値は `N 行目: 断られた工程は、別のモデルへ回せません。書けるのは「- 断られた時: 止めて本人に出す」だけです。`
5. 返す物は凍らせる（`Object.freeze`。中の物も）。同じ `text` なら、いつも同じ物を返す。

### 1.2 言葉にする（`describeEveRules`）

次の行の配列を返す（順もこのまま）。

1. 役割表がある時: `役割表: 設計 <席>・コード <席>・文章 <席>・調べ物 <席>・雑用 <席>`。無い時: `役割表: 書いていません（端末の中の自動の選び方を使います）`
2. `Codex へ渡す時: 毎回、Mac の窓で確認します` または `Codex へ渡す時: 確認なしで渡します（1 日 N 回まで）`
3. `返事が無い時: 端末のモデルで続けます` または `返事が無い時: 止めます`（`timeout` の値で決める）
4. `ネットにつながっていない時: …`（同じ形）
5. `ログインを確かめられない時: …`
6. `本人の確認が無い時: …`
7. `断られた時: 止めて本人に出します（変えられません）`

## 2. `scripts/eve-rules.mjs`（新しく作る。ファイルを読む所）

```js
export function eveRulesPath(env = process.env, platform = process.platform, home = homedir())
export function loadEveRules({ path = eveRulesPath(), stat = lstatSync, read = readFileSync, uid = process.getuid?.() } = {})
export function sendLedger({ path = join(dirname(eveRulesPath()), 'eve-sends.json'), now = () => new Date() } = {})
```

- `eveRulesPath`: `env.EVE_RULES_FILE` があれば、それ。絶対パスでなければ投げる（`EVE_RULES_FILE は絶対パスで書いてください。`）。無ければ、`platform === 'darwin'` は `<home>/Library/Application Support/Noah/EVE.md`、ほかは `<home>/.config/noah/EVE.md`。
- `loadEveRules` は投げない。返す形は `{ path, found, rules, error? }`。
  - `stat(path)` が `ENOENT` → `{ path, found: false, rules: EVE_RULES_DEFAULT }`。
  - 次の時は `{ path, found: true, rules: EVE_RULES_DEFAULT, error }`。`error` の文:
    - `stat` のほかの失敗、`read` の失敗 → `決まりのファイルを開けません。`
    - ふつうのファイルでない（リンク・フォルダ）→ `決まりのファイルは、ふつうのファイルにしてください（リンクは使えません）。`
    - `size > 65536` → `決まりのファイルが大きすぎます（64KB まで）。`
    - `uid` が数で、`stat.uid !== uid` → `この決まりのファイルは、ほかの人の持ち物です。`
    - `(stat.mode & 0o022) !== 0` → `この決まりのファイルは、ほかの人が書き換えられます。chmod 600 で直してください。`
    - `readEveRules` が投げた → その文。
  - どれでもなければ `{ path, found: true, rules }`。
- `sendLedger` は `{ take(provider, perDay) }` を返す。記録の形は `{ "schema": "eve-sends/1", "day": "2026-12-25", "sends": { "codex": 3 } }`。日は、`now()` の端末の時刻の年月日。
  - `take`: 今日の数が `perDay` より小さければ、1 を足して保存し、足した後の数（1 以上）を返す。それ以外は、何も書かずに 0 を返す。0 を返すのは、上限に届いた時、記録の形が違う・読めない時、保存できない時、ほかの Eve が数えている最中の時。0 の時、呼んだ側は確認の窓へ戻る。
  - 数えるのは 1 つの Eve だけ。記録と同じフォルダに `eve-sends.json.lock` を `wx`（権限 `0o600`）で作れた時だけ数え、終わったら消す。作れなかった時は 0。ただし、その `.lock` の更新の時刻が `now()` より 10 秒以上前なら、前の Eve が止まった残りと見て、消してから 1 回だけやり直す。
  - 保存は、同じフォルダに一時ファイル（権限 `0o600`、`wx`）を書いてから `renameSync`。フォルダが無ければ作る（`0o700`）。
  - `provider` は `codex` だけ受ける。`perDay` は 1〜200 の整数だけ受ける。ほかは投げる（`回数を数えるのは codex だけです。`・`回数の上限を確かめてください。`）。それ以外では投げない。

## 3. `lib/eve-handoff.ts`（足す。今ある動きは変えない）

1. 理由を足す。

   ```ts
   export type HandoffCause = 'timeout' | 'empty' | 'unreachable' | 'offline' | 'signed-out' | 'unanswered';
   export const HANDOFF_CAUSES = ['timeout', 'empty', 'unreachable', 'offline', 'signed-out', 'unanswered'] as const;
   /** 送る前に分かった理由。この時は、外へ何も送っていない。 */
   export const UNSENT_CAUSES = ['offline', 'signed-out', 'unanswered'] as const;
   ```

2. `handoffMessage(from, to, cause?)`。`cause` が無い時と、`timeout`・`empty`・`unreachable` の時は、今の文のまま。`to` の書き方（`engineLabel(to).replace(/[a-z0-9]$/iu, '$& ')`）は、どの文でも同じ。下の `X` は `engineLabel(from)`、`Y` は `to` の書き方。

   | 理由 | 文 |
   | --- | --- |
   | 無し・`timeout`・`empty`・`unreachable` | `X から返事が無かったので、Yで続けました。`（今のまま） |
   | `offline` | `この端末がネットにつながっていないので、X へは送らず、Yで続けました。` |
   | `signed-out` | `X のログインを確かめられないので、送らず、Yで続けました。` |
   | `unanswered` | `本人の確認が無かったので、X へは送らず、Yで続けました。` |

3. `handoffHeldMessage(from, cause)` を足す。

   | 理由 | 文 |
   | --- | --- |
   | `timeout`・`empty`・`unreachable` | `X から返事が無かったので、止めました（決まりのファイルのとおり）。` |
   | `offline` | `この端末がネットにつながっていないので、X へは送らず、止めました（決まりのファイルのとおり）。` |
   | `signed-out` | `X のログインを確かめられないので、送らず、止めました（決まりのファイルのとおり）。` |
   | `unanswered` | `本人の確認が無かったので、X へは送らず、止めました（決まりのファイルのとおり）。` |

4. `handoffStep` に、選べる引数を 2 つ足す。

   ```ts
   preflight?: (signal: AbortSignal) => HandoffCause | null | undefined | Promise<HandoffCause | null | undefined>;
   continueOn?: (cause: HandoffCause) => boolean;
   ```

   - `preflight` がある時は、`first.run` の前に 1 回呼ぶ（本人の停止 `signal` に従う）。返した値が `UNSENT_CAUSES` のどれかなら、**`first.run` を呼ばずに**、その理由で入れ替えへ進む。ほかの値（`null`・`timeout` など・知らない値）は無視して、今までどおり `first.run` を呼ぶ。`preflight` が投げた時は、本人の停止なら止め、それ以外は無視して `first.run` を呼ぶ（確かめは、続けるためだけの物）。
   - 理由が決まった後（今ある 3 つの理由も同じ）、`continueOn` があり、`continueOn(cause)` が `false` なら、`next()` を呼ばずに投げる: `Object.assign(Error(handoffHeldMessage(first.engine, cause)), { held: cause })`。
   - `onSwitch` に渡す行と、返す `switched` の `message` は、`handoffMessage(first.engine, second.engine, cause)`。
   - `preflight` も `continueOn` も無い時の動きは、今と 1 つも変わらない。
   - 確かめを 1 回動かして、送る前の理由（か `null`）を返す関数 `unsentCause(preflight, signal)` を外に出す（`sendDesign` が、確認の窓の前に使う）。

## 4. 送る前の確かめ（`scripts/eve-operation.mjs` に足す）

```js
export const OUTSIDE_HOSTS = { codex: ['chatgpt.com', 'api.openai.com'], claude: ['api.anthropic.com', 'claude.ai'] };
export async function signInState(provider, signal, run = command)      // 'in' | 'out' | 'missing' | 'unknown'
export async function reachable(hosts, signal, dial = tcp)               // true | false | null
export async function outsideReady(provider, signal, { state = signInState, online = reachable, env = process.env } = {})  // 'signed-out' | 'offline' | null
```

- `signInState`: 今ある `signedIn` と同じ命令（Codex は `login status`、Claude は `auth status --json`）を、同じ `command` で動かす。成功（Claude は `loggedIn === true`）→ `'in'`。Claude で `loggedIn` が `true` でない → `'out'`。失敗の時: `error.code` が文字列（`ENOENT` など。入っていない）→ `'missing'`。`error.name === 'TimeoutError'`、または JSON を読めない → `'unknown'`。それ以外（動いて、成功しなかった）→ `'out'`。今ある `signedIn` は変えない。
- `tcp(host, signal)`（外に出さなくてよい）: `node:net` で 443 番へつなぐ。つながったら閉じて成功。3 秒で `ETIMEDOUT` の誤りにする。`signal` で止まる。
- `reachable`: `hosts` の全部に `dial` を同時に試す。1 つでも成功 → `true`。全部が網の誤り（`ENOTFOUND`・`EAI_AGAIN`・`ECONNREFUSED`・`ENETUNREACH`・`EHOSTUNREACH`・`ETIMEDOUT`・`ENETDOWN`・`EADDRNOTAVAIL`）→ `false`。それ以外 → `null`。
- `outsideReady`: `OUTSIDE_HOSTS` に無い `provider` → `null`。`state` が `'out'` → `'signed-out'`。次に、`env` に `HTTPS_PROXY`・`https_proxy`・`HTTP_PROXY`・`http_proxy`・`ALL_PROXY`・`all_proxy` のどれかがあれば `null`（プロキシの先は確かめられない）。`online` が `false` → `'offline'`。ほかは `null`。
- `operationRunner` の 2 つ目の引数に `preflight`（`(provider, signal) => …`）と `continueOn` を足し、外のモデル（`codex`・`claude`）の `handoffStep` に渡す。無ければ今と同じ。`inferFields` の `catch` は、`error.held` がある時だけ、その誤りをそのまま投げ直す（今は全部を 1 つの文に替えている）。
- `import.meta.main` の所では、`operationRunner(policy, { preflight: outsideReady, continueOn: cause => rules.stops[cause] !== 'stop' })` にする。`rules` は `loadEveRules().rules`。読めない時は、`error` と `直すまで、既定の決まりで動きます。` を標準エラーに出す。

## 5. つなぐ所

### 5.1 `scripts/eve-crew.mjs`

- `crewChat` の引数に `preflight` と `continueOn` を足し、Codex の `handoffStep` に渡す。無ければ今と同じ。
- `liveCrewChat(engine, options = {})` を足して外に出す。`engine.provider !== 'codex'` の時は `crewChat(engine, options)` をそのまま返す（決まりのファイルを読まない）。`codex` の時は、`(options.load ?? loadEveRules)()` の `rules` を使い、`crewChat(engine, { preflight: signal => outsideReady('codex', signal), continueOn: cause => rules.stops[cause] !== 'stop', ...options })` を返す（`options` が勝つ）。`error` がある時は、`(options.warn ?? console.error)(error + ' 直すまで、既定の決まりで動きます。')` を出す。同じ文は、1 回の実行で 1 回だけ出す。`load` と `warn` は `crewChat` へ渡さない。

### 5.2 `scripts/eve-team-amc.mjs`・`scripts/eve-team-design.mjs`

- `teamAdapters` の既定の `chat` を `liveCrewChat` にする。`designTeam` の `options.chat ?? crewChat` を `options.chat ?? liveCrewChat` にする。`scripts/eve-design-trial.mjs` は変えない。
- `teamAdapters` の担当の `catch` に、`error.held` の枝を足す。`error.held` がある時は、`issue` を `error.message` にする（`error.refused` の次、`error.nothingFound` の前）。別のモデルは呼ばない。

### 5.3 `scripts/eve-mac.mjs`

- `allowCodex(signal, run = promisify(execFile), platform = process.platform)` を外に出し（`export`）、`'confirmed'`・`'unanswered'`・`'declined'` を返す物にする。AppleScript の最後の行を、次の 2 行に替える。窓の文・ボタン・`giving up after 60` は変えない。

  ```applescript
  if gave up of answerDialog then return "unanswered"
  if button returned of answerDialog is "Codexに送る" then return "confirmed"
  ```

  標準出力が `confirmed` → `'confirmed'`、`unanswered` → `'unanswered'`、それ以外と、命令の失敗（キャンセル）と、Mac でない時 → `'declined'`。
- `sendDesign(design, signal, confirm, request, { local, timeoutMs, preflight, rules, sends } = {})`。順は「確かめる → 本人の許しを得る → 渡す」。使えないと分かっている時に、確認の窓を出さないため。
  1. `handoff(design)` で確かめる（今のまま）。
  2. `preflight` がある時は、`unsentCause(preflight, signal)` を 1 回動かす。送る前の理由が返ったら、`confirm` も `sends.take` も呼ばずに 5 へ進む（外へ送らないので、許しは要らない）。
  3. 理由が無い時だけ、許しを得る。`rules?.outside.codex.ask === 'standing'` で `sends` がある時は、`sends.take('codex', perDay)` を呼ぶ。1 以上が返ったら、その数を覚え、`confirm` を呼ばない。0 の時と、決まりが無い時は、`confirm(signal)` の答えを読む: `true` と `'confirmed'` → 進む、`'unanswered'` → 答えが無い、ほか全部 → `null` を返す（今のまま）。
  4. 答えが無い時で、`rules?.stops.unanswered === 'stop'` → `null` を返す。
  5. `handoffStep` に渡す `preflight` は、2 の理由があれば `() => その理由`、答えが無い時は `() => 'unanswered'`、どちらでもなければ渡さない（確かめは 2 で済んでいる）。`continueOn` は、`rules` がある時だけ `cause => rules.stops[cause] !== 'stop'`。
  6. 返す物: 入れ替えた時は今のまま（`engine` と `note`）。入れ替えず、3 で数を覚えた時は `{ proposal, tests, note: '決まりのファイルのとおり、確認なしで Codex に送りました（今日 ' + 数 + ' 回目。1 日 ' + perDay + ' 回まで）。' }`。どちらでもない時は今のまま `{ proposal, tests }`。
- `liveSend(design, signal, { load = loadEveRules, ledger = sendLedger, confirm = allowCodex, request = cliDraft, ready = outsideReady, local } = {})` を足して外に出す。`load()` の `rules` と `error` を読み、`sendDesign(design, signal, confirm, request, { preflight: s => ready('codex', s), rules, sends: ledger(), ...(local ? { local } : {}) })` を呼ぶ。`error` があり、返事が `null` でない時は、`note` の頭に `error + ' 直すまで、既定の決まりで動きます。'` を足す（元の `note` があれば、空白 1 つでつなぐ）。`eveMacServer` の 3 つ目の引数の既定を `liveSend` にする。
- `eveMacServer` の `catch` は、`/codex` で `error.held` がある時だけ、その文を `error` に入れて 503 を返す。ほかは今のまま。

### 5.4 `scripts/eve-mac-ui.tsx`

「Codexに渡す」の下の、待っていない時の文の最後の 1 文だけを替える。

- 今: `返事が無い時は、このMacのモデルで続けます。`
- 後: `返事が無い時と、Macでの確認に答えが無い時は、このMacのモデルで続けます。`

### 5.5 `scripts/eve-amc.mjs`

- 命令 `rules` を足す（フォルダの引数は無し）。`loadEveRules()` の結果を `{ path, found, error?, rules: describeEveRules(rules) }` の JSON で出す。`error` がある時は終了値 2。`help` に 1 行足す。
- `standingCrew(load = loadEveRules, warn = console.error)` を足して外に出す。`error` があれば `warn(error + ' 直すまで、既定の決まりで動きます。')`。`rules.crew` があれば `warn('決まりのファイルの役割表を使います。')` を出して、それを返す。無ければ `undefined`。
- `goal` で、`--crew` も `--model` も無い時（`args.length === 1`）は、`standingCrew()` があれば、それを `crew` にする。無ければ今のまま（`model` は `auto`）。
- `init` で、Eve 2 の設計に何も付けない時は、`standingCrew()` があれば `request.crew` にする。無ければ今のまま（`request.model = 'auto'`）。

## 6. 見本と文書（Fable が書いた。直さなくてよい）

`examples/eve-agent-engineering/EVE.md`、`docs/services/eve-rules.md`、`docs/noah/eve-design-and-handoff-20261225.md`。実装した文が、これらの文と違う時は、文書ではなく実装を合わせる。文書の方が間違っていると思った時は、直さずに、PR の報告に書く。

## 7. 試験（新しいファイルを 2 つ。書き方は `tests/eve-engine-router.test.mjs` に合わせる）

`tests/eve-rules.test.mjs`:

1. 見本の `examples/eve-agent-engineering/EVE.md` を読むと、`EVE_RULES_DEFAULT` と同じ決まりになる。
2. 役割表: 書いた仕事だけ替わり、書いていない仕事は `qwen`。英語の名前も読める。節だけ書くと全部 `qwen`。`claude`・知らないモデル・`ollama/…-cloud`・無検閲の `ollama/` の名前は、行の番号つきで断る。`設計: codex` と `design: codex` は断り、`コード: codex` は通る。役割表の名前は `EVE.md`。
3. 外のモデル: `毎回確認する`。`確認なしで渡す（1日20回まで）`（全角）と `確認なしで渡す(1日 20 回まで)`（半角・空白入り）。1 と 200 は通る。0・201・`claude`・知らない名前は断る。
4. 止まった時: 4 つの名前 × 2 つの値。`返事が無い時: 止める` は 3 つの理由に効く。
5. 断られた時: `止めて本人に出す` だけ通る。`無検閲で続ける` などは断る。
6. 読めない行、節の外の行、同じ節、同じ名前、知らない節は、行の番号つきで断る。**誤りの文に、その行の中身（例: `秘密の言葉`）が出ない。**
7. メモ・題・空の行・`\r\n` を読める。NUL と、長すぎる文は断る。同じ文からは同じ決まり。返した物は凍っている。
8. `describeEveRules`: 既定と、全部を書いた時の行。
9. `eveRulesPath`: Mac とほかの場所、`EVE_RULES_FILE`、相対パスは断る。
10. `loadEveRules`（本物の一時フォルダを使う）: 無い時、読める時、読めない行がある時、リンク、`chmod 666`、大きすぎる時、持ち主が違う時（`uid` を渡す）。どの時も投げない。
11. `sendLedger`（一時フォルダ）: `take` は 1・2 と数え、上限に届くと 0 を返して記録を変えない。日が替わると 1 から。壊れた記録は 0 で、記録を書き換えない。新しい `.lock` がある間は 0。10 秒より古い `.lock` は消して数える。終わった後に `.lock` が残らない。記録の権限は `0o600`。`codex` のほかと、1〜200 の外の上限は投げる。

`tests/eve-handoff-ready.test.mjs`:

12. `signInState`: 成功 → `in`。動いて失敗 → `out`。`code: 'ENOENT'` → `missing`。`TimeoutError` → `unknown`。Claude の `{"loggedIn":false}` → `out`、読めない JSON → `unknown`。
13. `reachable`: 1 つ成功 → `true`。全部が網の誤り → `false`。知らない誤りが混ざる → `null`。
14. `outsideReady`: `out` → `signed-out`（網は見ない）。`in` で網が `false` → `offline`。プロキシの環境では網を見ない。知らない `provider` → `null`。
15. `handoffStep` の `preflight`: 3 つの理由のどれでも、`first.run` を 0 回、`next` を 1 回。文は理由ごとに 3 章の表のとおり。`preflight` が投げても、`null` を返しても、`timeout` を返しても、`first.run` を呼ぶ。`preflight` の途中で本人が止めたら、止まる。
16. `handoffStep` の `continueOn`: `false` を返すと、`next` を 0 回、`held` つきの誤りを投げ、文は 3 章の表のとおり。今ある 3 つの理由にも効く。`continueOn` が `true` なら今までどおり。
17. `crewChat`（`codex` の席）: `preflight` が `offline` → `invoke`（Codex）を 0 回、端末のモデルで答える。2 回目の呼び出しも端末のモデルのまま、`preflight` は呼ばれない。`liveCrewChat` は、端末の席では `load` を呼ばない。`codex` の席では `load` を 1 回呼び、`options.preflight` が勝つ。`load` が `error` を返すと、`warn` に 1 回だけ知らせる。
18. AMC の一周（`tests/eve-engine-router.test.mjs` の最後から 2 つ目の試験と同じ作り）: `codex` の席で `preflight` が `signed-out` → Codex の呼び出し 0 回。`child1.json` の `switched` と `status` に `Codex のログインを確かめられないので、送らず、Qwen（qwen3:4b）で続けました。` がある。`phase` は `awaiting_owner_acceptance`。
19. AMC で `continueOn` が `false`: 担当の `issue` に 3 章の「止めました」の文がある。端末のモデルの呼び出し 0 回。担当は合格にならない。
20. `sendDesign`: (a) `confirm` が `'unanswered'` → `request` 0 回、端末のモデル 1 回、`note` は `本人の確認が無かったので、Codex へは送らず、Qwen（qwen3:4b）で続けました。` (b) `rules` が確認なしで、`take` が 3 を返す → `confirm` 0 回、`request` 1 回、`note` に `今日 3 回目`。(c) `take` が 0 を返す（上限・数えられない）→ `confirm` が呼ばれる。`confirm` が `true` なら送り、`note` は無し。(d) `rules.stops.unanswered` が `stop` で `'unanswered'` → `null`、`request` 0 回。(e) `preflight` が `offline` か `signed-out` → `confirm` 0 回、`take` 0 回、`request` 0 回、端末のモデルで続ける（決まりが確認なしでも、無くても同じ）。決まりがその理由で「止める」なら、`held` の文で止まり、`confirm` は 0 回。(f) `confirm` が `false`・`'declined'`・`undefined` → `null`。(g) `preflight` が投げる・`null` を返す → 今までどおり `confirm` を呼ぶ。`preflight` は 1 回しか呼ばれない。
20b. `liveSend`: `load` が `error` を返し、返事がある → `note` の頭にその文と `直すまで、既定の決まりで動きます。`。返事が `null` → `null`。`error` が無い → `note` を変えない。
21. `allowCodex`: `run` を渡して、標準出力 `confirmed`・`unanswered`・空・失敗の 4 つ。Mac でない時は `run` を呼ばずに `'declined'`（`process.platform` を見る所は、引数で替えられるようにしてよい）。
22. `operationRunner`: 外のモデルで `preflight` が `offline` → 外を 0 回、端末のモデルで答え、記録の文は理由の文。`continueOn` が `false` → `held` の文がそのまま誤りになる。
23. `eveMacServer`: `send` が `held` つきの誤りを投げると、503 の `error` がその文になる。`held` の無い誤りは、今の文のまま。
24. `standingCrew`: 決まりに役割表がある → それを返し、知らせを 1 行。無い → `undefined`。`error` がある → 知らせに `error` が入り、`undefined`。

## 8. 検証（この順に動かし、結果を PR 本文に書く）

1. `node --experimental-strip-types --test tests/eve-rules.test.mjs tests/eve-handoff-ready.test.mjs`（全部合格）。
2. `node --experimental-strip-types --test --test-concurrency=2 tests/eve-*.test.mjs`。この変更で新しく落ちる試験が 0 である事。クラウドの作業場での記録（2026-12-25）: 変更の前の main は 1,048 件のうち不合格 4、変更の後は 1,079 件のうち不合格 1。前も後も落ちるのは `eve-revenue-orders` の 1 件（「応募・仮払い・制作…」。main だけでも同じ落ち方）。残りの 3 件（`eve-sdk-delegation-d1-browser` の 1 件、`eve-smith-mii-browser` の 2 件）は、前の 1 回だけ落ち、後の 3 回では通った（動かすたびに変わる試験で、この変更とは関係が無い）。
3. `npm run typecheck`、`npm run lint:product`。クラウドの作業場では、型の検査がメモリ不足で止まるので、`NODE_OPTIONS=--max-old-space-size=6144` を付けた。どちらもエラー 0。
4. `npm run private:check`・`npm run project:check`・`npm run repository:check`・`npm run design:check`。記録を足した後に、もう一度。

## 9. 記録（実装の後。Fable が行う）

07 に行を足す。`node scripts/voice-minutes.mjs topic` で、録音 `2026-12-25-1550`（先に main へ入った作業が控えた、同じ録音）に話題を足す。`node scripts/spec-timeline.mjs add` で点を足し、`npm run timeline:sync`・`npm run map:sync`。`CHANGELOG.md` の先頭、`codex/tasks/00-index.md`、`docs/noah/README.md`、`docs/products/eve.md`、`docs/structure/04-eve-noa-amc-sky.md`、`docs/services/eve-language.md`、`codex/tasks/359-eve-mac.md` に書く。

## 10. まだの事（この作業票ではやらない）

- 本物の Mac・Codex・確認の窓での確かめ（[作業票 379](379-eve-ready-check-on-mac.md)）。
- 利用枠が切れた時の見分け（同じ 379 で材料を集める）。
- Mac の画面から、設計書を担当に分けて渡す道（[作業票 378](378-eve-mac-team.md)）。

## 11. 見直しで変えた事（2026-12-25、Fable。最初の実装を読んだ後）

1. **設計の席に `codex` を書けなくした**（1.1）。設計は採用の前に動く。ファイルに書くと、目標が毎回、確かめ無しで外へ出る。1 回だけ使いたい時は、今までどおり `--crew qwen+design=codex` と打つ。
2. **確かめを、確認の窓より前にした**（5.3）。使えないと分かっている時に、窓を出さない。
3. **回数は、鍵を掛けて 1 つの Eve だけが数える**（2）。Eve を 2 つ開いても、上限を超えて確認なしで送らない。鍵のファイルには、数えている Eve の印（乱数）を入れる。保存の直前に、自分の鍵のままかを確かめ、違えば数えない（0 を返す）。ほかの Eve の鍵は消さない。回数は、許しを得た時に数える（その後で Codex が黙っても、1 回と数える）。
4. **決まりのファイルを読めない時は、Mac の画面と `run` でも知らせる**（5.1・5.3）。

## 12. 同じ日に先に main へ入った物との関係（2026-12-25、Fable。main を取り込んだ後）

この作業票は、最初は 368 でした。同じ日に、別の作業が 365〜370 を main に入れ、開いている PR が 371〜376 を使っていたので、377 にしました（次の 2 枚は 378・379）。

- **委任状（[稼ぐボタン](../../docs/noah/earn-button-20261225.md)の「任せる事の紙」、作業票 369）。** 手（操作）の許可は、委任状が持つ。決まりのファイルは、手の許可を持たない。書ける事を増やす時も、手の許可は足さない。
- **自動の振り分け（[作業票 370](370-eve-engine-router.md)）。** 別の層（`lib/eve-engine-router.ts`。同じ日に main へ入った）。`lib/eve-handoff.ts` の送る前の 3 つ（`offline`・`signed-out`・`unanswered`）は、何も送っていないので、370 の `StallCause` には入れない。言葉の対応は、設計書の 7 章。
- **手元の席（[作業票 366](366-eve-local-seat.md)）。** `lib/eve-crew.ts` と `scripts/eve-crew.mjs` を変える。決まりのファイルの役割表は、席の名前を `crewEngine` で確かめるので、`local/名前` は、366 が入れば書ける。366 を実装する時は、`lib/eve-rules.ts` の席の一覧の文（「モデルは qwen / … から選んでください。」）にも `/ local/名前` を足す。`liveCrewChat` は、`codex` 以外の席では `crewChat` をそのまま呼ぶので、変えなくてよい。
