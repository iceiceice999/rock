# 328 — 分身の土台（本人の考えを取り込み、新しく保つ）

作成: 2026-12-24（Claude Opus。設計は Claude Fable）。実装する人: Codex。設計の正本は [分身の設計書](../../docs/noah/proxy-agent-design-20261224.md)。この票と設計書が食い違ったら、設計書が勝つ。AGENTS.md と食い違ったら、AGENTS.md が勝つ。

## 目的（本人の言葉。2026-12-23 23:53・23:56。だれの発言かは未確認）

「一人一つのエージェント」「最新の考えてることについてはできないから、そこをどう更新していくか」。この票は「本人の言葉を受け取り、新しい言葉で古い言葉を上書きする」所だけを作る。相手への返事は 329 から。

## 読む物（この順。ほかは読まない）

1. この票。
2. 設計書の 5.1・5.2・5.3・5.4・5.8〜5.11、6.5・6.6、付録 A、付録 B.1・B.2。
3. 手本のコード: `lib/noah-trust-api.ts`・`lib/noah-trust-server.ts`・`lib/noah-trust-store.ts`・`app/api/noah/trust/route.ts`・`tests/noah-trust-api.test.mjs`・`docs/services/noah-trust.md`。
4. 暗号とモデルの呼び方: `lib/noah-sns-accounts.ts` の `noahSnsCipher`、`lib/noah-sns-server.ts` の `modelText`・`generator`（どちらも export されていない。中身を新しい file に小さく書く。`noah-sns-server.ts` は変えない）。

## 作る file

| file | 中身 |
| --- | --- |
| `drizzle/0095_noah_bunshin.sql`・`drizzle-main/0095_noah_bunshin.sql` | 設計書の付録 A をそのまま。2 つは同じ中身 |
| `lib/noah-bunshin.ts` | 通信しない決まりだけ（型・数・式） |
| `lib/noah-bunshin-store.ts` | D1 の出し入れだけ |
| `lib/noah-bunshin-model.ts` | 付録 B の文と、返事を読む関数 |
| `lib/noah-bunshin-api.ts` | 入口・取り込み・合図 |
| `lib/noah-bunshin-server.ts` | 環境変数・D1・暗号・AI・知らせをつなぐ |
| `app/api/noah/bunshin/route.ts` | `app/api/noah/trust/route.ts` と同じ 3 行（`noahBunshinService`） |
| `docs/services/noah-bunshin.md` | サービスの定義（`docs/services/noah-trust.md` と同じ書式） |
| `tests/noah-bunshin.test.mjs`・`tests/noah-bunshin-api.test.mjs`・`tests/fixtures/noah/bunshin.mjs` | 試験と、試験の世界（下） |

## 手順

### 1. 番号を取る

1. `git fetch origin main` をして、最新の main から枝 `codex/328-noah-bunshin-intake` を切る。設計書が main に無ければ、枝 `claude/noah-proxy-agent-20261224` から切り、main を merge する。
2. `git ls-tree --name-only origin/main drizzle/ | sort | tail -5` を見る。`0095` が空いていればそれを使う。使われていたら、次の空いた番号にし、下の `0095` を全部読み替える。
3. 2026-12-24 の時点で、main の最後は `0094_noah_hands.sql`。開いている PR #370 は 0089、#366 と #368 は 0091 を使う。0095 とは重ならない。

### 2. 表を足す

1. 付録 A の SQL を 2 つの file に入れる。
2. `drizzle/meta/_journal.json` と `drizzle-main/meta/_journal.json` の `entries` の最後に、1 行ずつ足す。`idx` は最後の行 + 1、`version` は `"6"`、`when` は最後の行の `when` + 1、`tag` は `"0095_noah_bunshin"`、`breakpoints` は `true`。
3. `db/schema.ts` の最後に、表 7 つと索引 19 個を `sqliteTable` で書く。書き方は同じ file の `noahTrustSettings`・`noahTrustRequests`（4448 行の近く）を手本にする。変数名は `noahBunshinOwners`・`noahBunshinPairs`・`noahBunshinSources`・`noahBunshinStatements`・`noahBunshinQuestions`・`noahBunshinGates`・`noahBunshinChecks`。
4. `tests/migration-union.test.mjs` に新しい file 名を足す。274 行の近くの一覧と、627〜636 行の近くの分岐。足し方は `0090_noah_trust.sql` と同じにする（trigger は 0 個）。
5. `npm run database:status` で、`data/database-status.json` と `docs/database-status.md` を作り直す。手で数字を書かない。
6. `tests/database-status.test.mjs` の期待を、足した分だけ変える。`tableCount` は 352 → 359、`migrationCount` は 72 → 73、`latestMigration` は `0095_noah_bunshin.sql`。main が進んでいて元の数が違う時は、「今の main の数 + 7」「+ 1」にする。
7. `npm run schema:check`・`npm run database:check`・`node --experimental-strip-types --test tests/migration-union.test.mjs tests/database-status.test.mjs` が通るまで、次へ進まない。

### 3. `lib/noah-bunshin.ts`（通信しない）

この file は、D1・`fetch`・`env`・時計を使わない。時刻は引数で受け取る。

```ts
export type BunshinSourceKind = 'typed' | 'transcript' | 'conversation' | 'answer';
export type BunshinStatementKind = 'decision' | 'boundary' | 'preference';
export type BunshinStatementState = 'candidate' | 'new' | 'active' | 'held' | 'superseded' | 'withdrawn' | 'rejected';
export type BunshinFreshness = 'fresh' | 'aging' | 'stale';
export type BunshinSpeaker = 'owner' | 'unknown';
export type BunshinLine = { n: number; speaker: BunshinSpeaker; text: string };
export type BunshinRelation = 'same' | 'differs' | 'unrelated';

export const NOAH_BUNSHIN_LIMITS = { /* 設計書 5.11 の表の値を全部 */ } as const;
export const NOAH_BUNSHIN_CIPHER_INFO = 'noah-bunshin-v1';
export const NOAH_BUNSHIN_CONSENT_VERSION = '2026-12-24';

export function bunshinNormalize(text: string): string;            // NFKC・小文字・空白と記号を取る
export function bunshinOverlap(a: string, b: string): number;      // 5.11 の式。0〜1
export function bunshinParseLines(body: string, onlyOwner: boolean): { lines: BunshinLine[]; dropped: number };
export function bunshinQuoteAllowed(quote: string): boolean;       // 8〜300 字・5.11 の「捨てる形」に当たらない
export function bunshinPrivate(text: string): boolean;             // 5.11 の私的な言葉の印
export function bunshinFreshness(kind: BunshinStatementKind, saidAt: number, confirmedAt: number | null, now: number): BunshinFreshness;
export function bunshinApplyRelation(input: { relation: BunshinRelation; newKind: BunshinStatementKind; oldKind: BunshinStatementKind; newSaidAt: number; oldSaidAt: number; sameSource: boolean }): 'none' | 'new-wins' | 'old-wins' | 'hold';
export function bunshinPickCheck(statements: { id: string; kind: BunshinStatementKind; state: BunshinStatementState; otherId: string | null; saidAt: number; confirmedAt: number | null }[], now: number): { kind: 'conflict' | 'aging'; statementId: string; otherId: string | null } | null;
export function bunshinLag(rows: { receivedAt: number; processedAt: number }[]): { count: number; medianMs: number | null; p95Ms: number | null };
```

細かい決まり:

- `bunshinParseLines`: 改行で分ける。空の行は捨てる（`dropped` に数えない）。`onlyOwner` が真なら全部 `owner`。行の頭の印は `/^\s*([^:：\n]{1,20})[:：]\s*(.*)$/u` で読む。名前が `私`・`自分`・`me`・`ME`・`Me` なら `owner`。それ以外の名前なら捨てて `dropped` に 1 足す。ただし名前の所が `http`・`https`、または数字だけ（時刻 `10:30` など）なら、印とは見なさず `unknown`。印が無い行は `unknown`。`n` は 1 から。
- `bunshinApplyRelation`: 設計書 5.4 の表の順に見る。`unrelated` → `none`。`newSaidAt < oldSaidAt` → `old-wins`。`same` → `new-wins`。`differs` は、`sameSource` か時刻が同じ → `hold`、`newKind` が `preference` で `oldKind` が `preference` でない → `hold`、それ以外 → `new-wins`。同じ時刻の `same` は `new-wins`。
- `bunshinFreshness`: 始まりは `confirmedAt ?? saidAt`。決めた事・止める事は 30 日まで `fresh`、90 日まで `aging`、後は `stale`。好みは 14 日・45 日。ちょうどの時刻は、前の段に入れる。
- `bunshinPickCheck`: `held` の組があれば、いちばん古い 1 組（`statementId` は新しい方、`otherId` は古い方）。無ければ `active` で `aging` の `decision`・`boundary` のうち、始まりがいちばん古い 1 つ。無ければ `null`。
- `bunshinLag`: 中央値と 95% は、小さい順に並べて `Math.ceil(n * p) - 1` 番目。0 件は `null`。

### 4. `lib/noah-bunshin-model.ts`

```ts
export type BunshinGenerate = (prompt: { system: string; user: string; maxOutputTokens: number }) => Promise<string>;
export function bunshinJson(text: string): unknown | null;   // 最初の { から最後の } まで。壊れていたら null
export async function bunshinExtract(generate: BunshinGenerate, lines: BunshinLine[]): Promise<{ line: number; quote: string; kind: BunshinStatementKind }[]>;
export async function bunshinRelate(generate: BunshinGenerate, fresh: string[], old: string[]): Promise<{ fresh: number; old: number; relation: 'same' | 'differs' }[]>;
```

- `system` と `user` の文は、付録 B.1・B.2 を 1 字も変えずに写す。版の名前も定数で持つ。
- `bunshinExtract` は、コードで次を全部確かめる。行の番号が渡した行にある。`quote` がその行の `text` に**そのまま**入っている（`includes`。直してから比べない）。`bunshinQuoteAllowed` が真。種類が 3 つのどれか。通らない物は捨てる。同じ引用は 1 つにする。20 個まで。
- モデルが例外を投げた時は、そのまま投げる（取り込みは「失敗」にする）。返事が JSON でない時は、空の一覧。
- 本文の中の `<<<` と `>>>` は、渡す前に全角の `＜＜＜`・`＞＞＞` に替える。引用の確かめは、替える前の行で行う。

### 5. 保存と入口

`lib/noah-bunshin-store.ts` は `createNoahBunshinStore({ db })`。`read`・`write`・`missing` の形は `lib/noah-trust-store.ts` と同じ（表が無い時、読む関数は空、書く関数は 503 `setup-required`）。版のある行を変える時は、必ず `WHERE … AND revision = ?` の 1 文。2 つ以上の行を一緒に変える時は `db.batch`。文は暗号のまま出し入れし、この file では開かない。

`lib/noah-bunshin-api.ts` は `closedNoahBunshin()` と `createNoahBunshinService(deps)`。返すのは `{ open, handle, tick }` だけ。ほかの関数を外に出さない。

```ts
export type NoahBunshinDeps = {
  open: boolean;
  authenticate: (request: Request) => Promise<string>;
  store: NoahBunshinStore;
  cipher: NoahSnsCipher;
  generate: BunshinGenerate | null;               // 無い時、材料は pending のまま（OK を出さない側に倒れる）
  notify: (owner: string, source: string) => Promise<void>;
  isOperator: (owner: string) => Promise<boolean>; // 331 で使う。328 では受け取るだけ
  now?: () => number; uuid?: () => string; code?: () => string;
};
```

暗号の `aad`: 材料は `source:<id>`、言葉は `statement:<id>`、呼び名は `label:<組の id>`。

`POST` の body（知らない鍵は 400。`revision` は今の版）:

| `action` | 鍵 | 決まり |
| --- | --- | --- |
| `create` | `consent` | `consent` は `true` だけ。もう行があれば 409 |
| `settings` | `minRate`・`revision` | `minRate` は 80〜100 の整数。`revokeWindowMs`・`answerDecided`・`answerProvisional` はまだ受け取らない（400） |
| `rest`・`wake` | `revision` | `frozen` の時は 409。`wake` は `last_seen_at` を今にする |
| `invite` | `label` | 1〜40 字。生きている組と招待は 5 つまで（超えたら 409）。返事に、合言葉を**この 1 回だけ** `inviteCode` で返す |
| `accept` | `code`・`label` | 合言葉の SHA-256 で探す。無い・期限切れ・使った後は全部同じ 404。自分の招待は 400。同じ向きの生きた組があれば 409 |
| `pair.end` | `pairId`・`revision` | 本人か聞く人だけ。他人は 404。`end_reason` は押した人で決める |
| `ingest` | `kind`・`onlyOwner`・`givenKind`・`body`・`recordedAt`・`audience`・`consent` | 下 |
| `statement.set` | `statementId`・`op`・`audience`・`allowPrivate`・`revision` | `op` は `confirm`（候補 → `new`）・`reject`（候補だけ。文を NULL）・`withdraw`（文を NULL）・`share`（`audience` を変える。`allowPrivate: true` の時だけ `private_forced` を 0 にする） |
| `check.answer` | `checkId`・`answer`・`revision` | `aging` は `same`・`gone`、`conflict` は `new`・`old`・`neither` |
| `check.next` | なし | 開いている問いがあれば、それを返す。無ければ `auto = 0` で 1 問 |

- 合言葉は 32 字（`code` の既定は `crypto.getRandomValues` の 16 byte を 16 進）。表には SHA-256 だけ。
- `ingest`: `kind` は `typed`・`transcript`・`conversation` だけ（`answer` は 400）。`givenKind` は `typed` で 8〜300 字の時だけ。`consent` は `true` だけ。`recordedAt` は未来を断る（今 + 5 分まで許す）。`audience` は自分の生きた組の id だけ、5 つまで。字数・行数は 5.11。超えたら 400。同じ材料（`owner_id` と、`bunshinNormalize` の前の本文の SHA-256）は 200 で、新しい行を作らず `ingest: { state: 'duplicate' }` を返す。
- 材料の本文として保存するのは、`bunshinParseLines` で残った行だけ。他の人の行は、暗号にする前に捨てる。
- 取り込みの順は設計書 5.3 の 1〜7。`givenKind` がある時はモデルを呼ばず、文の全部を 1 つの言葉にする。残った行が 4,000 字以下なら要求の中で終わらせ、長い時は `pending` のまま返す。
- モデルが失敗したら `attempts` を 1 足す。3 回目で `failed` にして本文を NULL にする。
- 比べる（5.4）: `new` の言葉 1 つずつについて、`active` と `held` の言葉から `bunshinOverlap >= 0.2` を高い順に 20 個。0 個ならモデルを呼ばず `active`。結果の書き込みは 1 回の `db.batch`。`active` になった時刻を `usable_at` に入れる。
- `new` の言葉が残ったままモデルが失敗した時は、`new` のまま次の合図で続ける。`new` を勝手に `active` にしない。
- 生きている言葉が 400 を超える時は、新しい材料を 409「言葉がいっぱいです。使わない言葉を取り下げてください。」で断る。

`GET` の返事:

```ts
{ open: true, ownerScope, limits: { sourceChars, questionChars, undoChars, noteChars, labelChars },
  me: null | { state, restReason, minRate, answerDecided: false, answerProvisional: false, revokeWindowMs, revision,
    reading: boolean, counts: { active, held, aging, stale, candidate },
    candidates: { id, text, kind, saidAt, revision }[],          // 30 件まで
    statements: { id, text, kind, state, saidAt, freshness, audience, privateForced, revision }[], // 新しい順 30 件
    check: null | { id, kind, text, saidAt, otherText, otherSaidAt, revision },
    lag: { count, medianMs, p95Ms }, lastSource: null | { state, statements, droppedLines } },
  pairs: { id, side: 'owner' | 'asker', state, label, expiresAt, revision }[],
  inviteCode?: string, ingest?: { state, statements, droppedLines } }
```

- `GET` は本人の `last_seen_at` を今にする（1 時間に 1 回まで書く）。
- 1 日 1 問の `auto = 1` は、`GET` の時に作る。日は UTC の `YYYY-MM-DD`。前の日の開いた問いは `skipped` にしてから作る。
- 聞く人には、本人の言葉・数・状態を何も返さない。

`tick()`: `pending` を古い順に 5 件、`new` の残りの比べ直し、期限の過ぎた招待と組を `ended`（`expired`）にする。1 人の失敗で全体を止めない。返すのは `{ processed: number }`。

`lib/noah-bunshin-server.ts`: 開くのは `NOAH_BUNSHIN === 'on'`、`DB` がある、`noahSnsCipher(NOAH_BUNSHIN_KEY, NOAH_BUNSHIN_CIPHER_INFO)` が `null` でない時だけ。`isOperator` は `noahReviewerAccess`（`lib/noah-reviewer.ts`）を `lib/noah-standing-server.ts` の `standingClosedRuns` と同じ形で使う。例外は外に出さず、閉じた形を返す。

`app/api/noah/automation/tick/route.ts`: `noahTrustService().tick()` の行の下に、同じ形で `noahBunshinService().tick()` を足す。返事の JSON は変えない。

`.env.example`: `NOAH_TRUST=` の下に、`NOAH_BUNSHIN=`・`NOAH_BUNSHIN_KEY=`・`NOAH_BUNSHIN_ANSWER=`・`NOAH_BUNSHIN_PROVISIONAL=` を空で足す。1 行の説明は英語（上の行と同じ調子）。鍵の値は書かない。

`data/repo-areas.json`: `noah` の話題 `trust` の次に、話題 `bunshin`（名前「分身（本人の代わりに、前に決めた事を答える）」、`words` は `["bunshin"]`、`design` は `docs/services/noah-bunshin.md` と設計書）を足し、`npm run map:sync`。

## 試験

`tests/fixtures/noah/bunshin.mjs` に `bunshinWorld(t, options)` を作る。形は `tests/noah-trust-api.test.mjs` の `world` と同じ（`DatabaseSync(':memory:')`・`d1`・DDL を 2 回）。モデルは台本（配列の返事を順に返し、受け取った prompt を記録する）。329〜332 も、この世界を使う。

`tests/noah-bunshin.test.mjs`（式）:

| 入力 | 期待 |
| --- | --- |
| `bunshinParseLines('私: 見出しは短い方でいい\nB: それでいこう\n値段は後で決める', false)` | 残る 2 行。1 行目 `owner`、2 行目 `unknown`、`dropped` 1 |
| 同じ文で `onlyOwner` 真 | 残る 3 行、全部 `owner`、`dropped` 0 |
| `'10:30 に会う'` | 1 行、`unknown` |
| `bunshinOverlap('見出しは短い方', '見出しは短い方')`・`('あ', 'あ')` | 1・0 |
| `bunshinQuoteAllowed` に `'a@example.com に送る'`・`'番号は 123-456 です'`・`'短い'`・`'見出しは短い方でいい'` | 偽・偽・偽・真 |
| 決めた事で 30 日・30 日 + 1 ms・90 日 + 1 ms | `fresh`・`aging`・`stale` |
| `differs` で、新しい方が `preference`、前が `decision` | `hold` |
| `differs` で、新しい方の時刻が古い | `old-wins` |
| `bunshinLag` に 1・2・3・4 分 | 中央値 2 分・95% は 4 分 |

`tests/noah-bunshin-api.test.mjs`（入口）:

1. 閉じている時: GET `{ open: false }`、POST 404、`tick` `{ disabled: true }`。D1・本人の確かめ・モデルに触った数 0。
2. DDL を 2 回流しても、`sqlite_master` が同じ。表 7 つ。
3. 他の人の行「B: 秘密の話です」を含む材料: どの表のどの列にも、モデルへの prompt にも、「秘密の話」が無い。
4. 暗号でない列に、材料・言葉・呼び名・合言葉の文字が無い（表の全部の行を `JSON.stringify` して調べる）。
5. モデルが、行に無い引用を返す → 言葉 0 個、材料は `empty`。
6. 上書き: 「見出しは長い方にする」（古い）の後に「見出しは短い方にする」、モデルは `differs` → 前は `superseded`、後は `active`。
7. 古い材料を後から渡す → 後から入れた方が `superseded`。
8. 好みが、決めた事と食い違う → 両方 `held`。問いが `conflict` で出る。「前の方」→ 前が `active`・後が `superseded`。
9. 印の無い行 → `candidate`。`confirm` の前は `active` にならない。`reject` で文が NULL。
10. モデルが 3 回失敗 → `failed`、本文 NULL。2 回目までは `pending`。
11. 1 日 1 問: 同じ日に GET を 3 回 → `auto = 1` は 1 行。次の日 → 前は `skipped`、新しい 1 行。
12. 招待: 合言葉は 1 回だけ使える。期限切れ・使った後・でたらめは、同じ 404 と同じ文。
13. 他人の材料・言葉・組・問いの id → 404。版が違う → 409。知らない鍵 → 400。別の origin → 403。
14. 聞く人の GET に、本人の言葉の文字が無い。

## 合格の条件（全部、真偽か数）

- 他の人の行が保存された・モデルに渡った件数 0。
- 材料に無い引用が言葉になった件数 0。
- 暗号でない列に文が入った件数 0。
- `candidate`・`new`・`held` が、本人の確かめや比べ直し無しに `active` になった件数 0。
- 閉じている時の D1 への書き込みと読み込み 0。
- `npm run verify` で、main に比べて新しく落ちた試験 0。

## やってはいけない事

- 設定を開ける。鍵の値を作って Git に入れる。録音の音を受け取る。
- モデルの返事だけで状態を決める。引用を直してから比べる。
- 任せ方・手・続けて任せるの file を変える（`tick/route.ts` に 1 行足すのだけよい）。
- 試験を消す・ゆるめる。画面を作る（330 の仕事）。

## 終わりの記録

`CHANGELOG.md` の先頭、`docs/products/noah.md` の「新しい記録」、`codex/tasks/00-index.md` の行に ✅ と PR 番号。PR 本文に、動かした命令・結果・残りを書く。本番の D1 へ当てるのは、main に入った後に AGENTS.md §6 の 4 つを満たした時だけ。

## 2026-12-25｜モデルの 1 日の上限（W-noah-proxy-5）

- 分身がモデルを呼ぶ回数に、全員で 1 日（UTC の日付）の上限を置く。数は `lib/noah-cloud-contract.ts` の `NOAH_BUNSHIN_CLOUD_LIMITS.dailyModelCalls`（50。候補）。無料の Agent の枠（全員で 1 日 60 件）とは別に数える。
- 呼ぶ前に、`noah_bunshin_model_days`（0117）を 1 文で「枠があれば 1 増やす」。取れない時・表が無い時は、モデルを呼ばない。
- 枠が無い日の材料は `pending` のままで、失敗の回数（`attempts`）に数えない。比べる相手がある言葉は `new` のまま残る。どちらも、枠が戻った後の tick で続ける。本人が種類を付けた言葉は、モデルを使わずに取り込む。
- 未完了: 使うモデルは `NOAH_CLOUD_MODEL` を既定として使っている。Eve の役割表は本人の端末の会話にだけ保存され、サーバーから読む口が無い。役割表をアカウントに保存する口ができたら、`lib/noah-bunshin-server.ts` の `generator` をそこから読む形に直す。
- 試験: `tests/noah-bunshin-budget.test.mjs`

## 2026-12-25｜千人の時の取り込みの量（W-noah-proxy-4）

- 1 回の合図で取る数を、待ちの半分（5〜50 に収める。候補）にする。`lib/noah-bunshin-intake.ts` の `bunshinTickSize`。`NOAH_BUNSHIN_LIMITS` は変えない。
- 本人ごとに 1 件ずつ回す。最近順番が回った人は、その時刻に並び直すので、合図をまたいでも 1 人が列を占めない。
- 取る時に、`noah_bunshin_source_claims`（0117）へ 3 分（候補）の印を 1 文で付ける。取れなかった材料は飛ばす。終わらなかった材料は印を外し、途中で切れた印は期限の後に取り直す。その場で取り込む短い材料も、同じ印を使う。
- 合図の始めから 90 秒（候補）を過ぎたら、新しい材料を始めない。比べ直しは 150 秒（候補）まで。呼び出し側は 240 秒で切り、分身の後にも仕事が続くため。
- 未完了: 1,000 人が 1 件ずつ渡すと、モデルが速くても 24 回の合図（24 分）かかる。「95% が 5 分以内」（候補）には、1 回に 190 件が要り、上限 50（候補）では届かない。モデルの 1 日の上限（上の節）が 50 回の間は、1 日に約 50 件で止まる。
- 試験: `tests/noah-bunshin-intake.test.mjs`

## 2026-12-25｜聞いた物の種類の欄（W-noah-proxy-2）

- 聞いた物が人か Agent かの欄 `asker_kind`（`person`・`agent`）を、0117 の `noah_bunshin_question_askers` に置く。質問 1 つに 1 行。0099 はもう main にあって変えられず、`ALTER TABLE … ADD COLUMN` は 2 回流すと止まるので、別の表にした（仮の決め）。
- 今は `person` だけを受ける。`ask` の `askerKind` が無い時は `person`。`agent` やほかの値は 400 で断り、何も書かない。
- 試験: `tests/noah-bunshin-asker-kind.test.mjs`

## 2026-12-25｜新しい言葉が続けて入る道（W-noah-proxy-8）

- 道筋・新しさの数え方・保留は、`docs/services/noah-bunshin.md` の「新しい言葉が入る道」に書いた。
- `statement.set` の `confirm` は、`confirmed_at` を入れない（R-noah-proxy-11）。入れると、古い書き出しの言葉が、押した日から新しい扱いになる。
- `quotes_cipher` の中身を `{ quotes, wordsUntil }` にした。前の形（引用の配列）も読める。列と表は足していない。
- 未完了: 自動でつなぐ形は、公式の口の有無をまだ確かめていないので、作っていない。
- 試験: `tests/noah-bunshin-fresh-words.test.mjs`

## 2026-12-25｜発言の辞書の写しと、まとめて確かめる所（W-noah-proxy-3、R-noah-proxy-10）

- 形: 0099 の言葉の行に無い欄（番号・話し手・辞書での種類・読み・置き換えの関係）を、0117 の `noah_bunshin_statement_points` に、言葉の行の id につなげて置く。日付は `said_at`、原文は `text_cipher`。読みは `reading_cipher`（`aad` は `reading:<言葉の id>`）。`ALTER TABLE … ADD COLUMN` は 2 回流すと止まるので、別の表にした（仮の決め）。
- `ingest` の論点の形: `kind: 'conversation'`・`madeAt`（ファイルを作った時刻）・`ids`（今の辞書から渡す番号の全部）・`points`（40 個まで）・`audience`・`consent`。`body` などの欄とは混ぜられない。話し手が `N` でない物・知らない欄がある物は 400。返事の `ingest.points` に、足した・直した・使わなくした・入らなかった数が入る。番号の無い、今までの形も受ける。
- 番号は本人ごとに 1 つ。同じ番号を渡しても行は増えない。原文・種類・日付が変わった時は、前の行の文を消して `withdrawn` にし、新しい id の行へ番号をつなぎ替える（前の文を根拠にした返事を使い回さないため）。「私の言葉です」の印と見せる相手は引き継ぐ。
- `ids` に無い番号は、文と読みを消して `withdrawn` にする。`madeAt` が前より古いファイルは 409。
- 辞書から来た言葉は、`withdraw` を 409 で断る。`reject`（自分の言葉ではない）は、確かめた後でも受け、流し直しても戻さない。1 日 1 問で「もう違う」と答えた時は、文を消さず `superseded` にする。
- 辞書の言葉どうしは、モデルで比べない。新旧は、辞書の「置き換える」が決める。ぶつかったままの論点は、道具が両方とも渡さない。辞書でない言葉とは、今までどおり比べる。
- `statement.batch`: `confirm`・`reject` に `{ id, revision }` を並べる。受けるのは、`conversation` の材料で、ほかの人の行を捨てていない物の候補だけ。1 つでも合わなければ 409 で、何も書かない。新しさは戻さない（R-noah-proxy-11）。
- `GET` の `candidates` に `reading` と `batch`（`{ conversation, day }`。まとめて押せない物は `null`）、`statements` に `dictionary` を足した。まとめて押せる候補は、30 件で切らずに全部返す。
- 試験: `tests/noah-bunshin-points.test.mjs`・`tests/noah-bunshin-from-precedents.test.mjs`・`tests/noah-bunshin-ui.test.mjs`
