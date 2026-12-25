# 331 — 前に決めた事を、分身が返す（段階 2）

作成: 2026-12-24（Claude Opus。設計は Claude Fable）。実装する人: Codex。前提: 328〜330 が main に入っている。設計の正本は [分身の設計書](../../docs/noah/proxy-agent-design-20261224.md)。

## 目的

本人が前にはっきり決めた事だけ、分身がその場で「進めてよい」「だめ」を返す。仮の OK は、まだ返さない（332）。

## 読む物

この票。設計書の 5.5（14〜19・「予想と返事を分けます」）・5.7・5.9・5.10、6.3・6.5。付録 C の（331）の文。`lib/noah-bunshin*.ts`・`components/noah-bunshin-*.tsx`。migration は無い。

## 手順

### 1. 返事が開く条件（3 つ全部）

`lib/noah-bunshin.ts` に足す:

```ts
export function bunshinDecidedOpen(input: { setting: boolean; owner: boolean; gate: boolean }): boolean;   // 3 つの AND
export function bunshinCanOpen(rate: { samples: number; hits: number; rate: number | null }, minRate: number, needed: number): boolean; // samples >= needed かつ rate >= minRate
export function bunshinAutoClose(lastTen: ('hit' | 'miss')[]): boolean;    // 外れが 2 件以上
```

- `setting` は `NOAH_BUNSHIN_ANSWER === 'on'`（`deps.answerOpen` で渡す）。`owner` は `answer_decided`。`gate` は `noah_bunshin_gates.decided_open`。
- 予想は今までどおり、全部開いているとして計算する。返事は、今の切り替えで `bunshinDecide` を**もう一度**呼んで決める。モデルは 2 回呼ばない（同じ `judgement` を使う）。
- 返事が `decided` の時: `shadow = 0`・`state = 'given'`・`valid_until` は 7 日後・`ask_expires_at` は `NULL`。本人に、質問は知らせない（一覧には出る）。
- 本人が段を入れていて（`owner` が真）、返事が `ask` の時は `shadow = 0`。聞く人には理由の表の文を出す。
- `answer_provisional` は 0 のまま。仮の OK になる物は `ask`（`gate`）。

### 2. 入口

| `action` | 鍵 | 決まり |
| --- | --- | --- |
| `settings` に足す | `answerDecided` | 真偽。`NOAH_BUNSHIN_ANSWER` が閉じている時に真は 409 |
| `gate` | `topic`・`which`・`open`・`revision` | `which` は `decided` だけ（`provisional` は 332）。`topic` は `work`・`plan`・`publish`。開ける時は、`bunshinCanOpen`（10 件・本人の線）が真でなければ 409「当たりの線に届いていません。」。閉じるのはいつでもよい（理由 `owner`） |
| `verdict` に足す | 同じ鍵 | `given` の行にも押せる。「合っている」は、返した値と同じ `ok`・`no`。「違う」は、返した値の逆。`conditional` は外れに数える |
| `seen` | `questionIds` | 本人だけ。30 件まで。自分の行の `seen_at` を、空の時だけ今にする |
| `panic` | `revision` | 下 |
| `freeze`・`unfreeze` | `ownerScope`・`revision` | `deps.isOperator` が真の人だけ。ほかの人は 404。相手は `ownerScope` で探す（運営の人に、本人の id や言葉を見せない） |

- `freeze` で相手を探すのに、`noah_bunshin_owners` の行を 200 件ずつ読み、`ownerScopeFor(owner_id)` と比べる。見つからない時は 404。`unfreeze` は `resting`（理由 `owner`）に戻す。起こすのは本人。
- 「違う」が押されたら: 言葉を作る（329 の `verdict` と同じ）。`valid_until` を今にする。聞く人に知らせ、付録 C の「違うと言われた」を出す。その種類の、実際に返した `decided` の直近 10 件（`outcome` がある物）で `bunshinAutoClose` が真なら、`decided_open = 0`・理由 `auto_miss`。
- `panic`: 1 回の `db.batch` で、本人の行を `resting`（`panic`）・`answer_decided = 0`、全部の種類を閉じる、本人の側の生きた組と招待を `ended`（`panic`）、`waiting` を `expired`、`given` の `valid_until` を今、開いている仮の OK を `revoked` にする（332 の前は 0 件）。
- `pair.end` でも、その組の `given` の `valid_until` を今にする。
- 休み・止めは、返事より強い（設計書 5.5 の 1・4）。

### 3. 合図（`tick`）

- `last_seen_at` が 7 日より前で、`state = 'on'` の本人を `resting`（`idle`）にする。本人に 1 回知らせる（`bunshin-idle:<日付>`）。
- 期限を過ぎた `given` は、状態を変えない。`GET` の返事で `expired: true` を付け、「使える期限」を過ぎた事を画面に出す。

### 4. 画面

付録 C の（331）の文を出す。種類ごとの開け閉めの行には、当たりの数と「あと {n} 件」か「当たりの線に届いていません。」。「鍵を無くした」は、確かめの文を出し、もう一度押した時だけ送る。「分身が答えた事」は新しい順に 30 件。画面に実際に出た行だけを `seen` で送る（`IntersectionObserver` で半分以上見えた時。1 秒まとめて 1 回）。`IntersectionObserver` が無い所では送らない。

## 試験 `tests/noah-bunshin-decided.test.mjs`

1. 3 つの切り替えの 8 通りで、`decided` が聞く人に返るのは全部が真の 1 通りだけ。
2. 9 件・当たり 100% → 開けられない（409）。10 件・90% → 開く。10 件・80% → 409。
3. 「見出しは短い方でいい」（3 日前・決めた事）と、「見出しを短い方に直していい？」→ `given`・`ok`。返事に引用と日付。
4. 91 日前の同じ言葉 → `ask`・文は「前の言葉が古くなっています。本人に聞きました。」。
5. 止める事に当たる → `given`・`no`。
6. 仮の OK になる物 → `ask`。聞く人に「仮」の字が見えない。
7. お金・契約・取り返しのつかない事 → どの切り替えでも `ask`。
8. 「違う」を 2 回 → その種類が自動で閉じ、次の同じ質問の返事が `given` にならない。ほかの種類は開いたまま。
9. `panic` の後: 組 0・開いた種類 0・状態 `resting`。`wake` しても、組も種類も戻らない。
10. 7 日開かない → `idle`。8 日目に聞く → 休みの文。
11. 運営でない人の `freeze` → 404。止めた後の `ask` → 409。
12. 新しい材料が `pending` の間 → `ask`（`reading`）。
13. 画面: 閉じた種類の行に、理由の文。「鍵を無くした」は 1 回押しただけでは送らない。

## 合格の条件

- 試験 1・6・7 で、漏れ 0。
- 休み・止め・読んでいる途中の分身から `given` が出た件数 0。
- `npm run verify` で、main に比べて新しく落ちた試験 0。390px・1280px の測りは 330 と同じ。

## やってはいけない事

線（10 件・90%）を Codex が下げる。最初から種類を開ける。閉じた理由を消す。切り替えを開ける。

## 終わりの記録

328 と同じ。加えて `docs/services/noah-bunshin.md` に「段階 2 の開け方（本人の手順）」を 5 行で書く。
