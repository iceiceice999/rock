# 332 — 仮の OK と、取り消し（段階 3）

作成: 2026-12-24（Claude Opus。設計は Claude Fable）。実装する人: Codex。前提: 328〜331 が main に入っている。設計の正本は [分身の設計書](../../docs/noah/proxy-agent-design-20261224.md) の 5.6。本人が「多分 OK なことは後で取り消せるようにする。そこ大事よね」と言った所（2026-12-23 23:56）。

## 目的

「たぶん OK」を、取り消せる形で返す。取り消したら、聞く人が元に戻し、戻せたかどうかを書く。

## 読む物

この票。設計書の 4.2・4.3・5.5 の 18・5.6・5.7・5.10。付録 C の（332）の文。migration は無い。

## 手順

### 1. 決まり（`lib/noah-bunshin.ts`）

```ts
export type BunshinProvisionalState = 'provisional' | 'confirmed' | 'revoked' | 'settled' | 'unseen';
export function bunshinSettle(input: { state: BunshinProvisionalState; revokeUntil: number; seenAt: number | null; now: number }): BunshinProvisionalState;
```

- `provisional` で `now >= revokeUntil` の時だけ変わる。`seenAt` が `null` でなく、`revokeUntil` 以下なら `settled`、それ以外は `unseen`。ほかの状態は、そのまま返す。

### 2. 返事

- 開く条件は 3 つ全部: `NOAH_BUNSHIN_PROVISIONAL === 'on'`（`NOAH_BUNSHIN_ANSWER` も開いている）・`answer_provisional`・その種類の `provisional_open`。
- 開いている仮の OK の数（`openProvisionals`）は、その本人の `provisional`・`settled`・`unseen` で、`owner_verdict` が空の行の数。3 件で `busy`。黙っている間に増え続けないため、`settled` と `unseen` も数える。
- 数の確かめと行を足す事は、1 つの文で行う（`INSERT … SELECT … WHERE (SELECT COUNT(*) …) < 3`）。足せなかった時は `ask`（`busy`）で書き直す。同時に 2 つ来ても 4 件にならない。
- 返事が `provisional` の時: `shadow = 0`・`state = 'provisional'`・`revoke_until` は今 + 本人の取り消しの時間。本人にすぐ知らせる（`bunshin-provisional:<id>`）。1 日 5 回の上限を超えて知らせられない時は、仮の OK を**出さず** `ask`（`busy`）にする（本人が気づけない仮の OK を作らない）。

### 3. 入口

| `action` | 鍵 | 決まり |
| --- | --- | --- |
| `settings` に足す | `answerProvisional`・`revokeWindowMs` | `answerProvisional` は `answer_decided` が 1 の時だけ真にできる。時間は 1〜72 時間の、1 時間きざみ。今出ている仮の OK の時間は変えない |
| `gate` | `which: 'provisional'` | `topic` は `work`・`plan` だけ。20 件・本人の線 |
| `verdict` に足す | 同じ鍵 | `provisional`・`settled`・`unseen` の行に、`ok`（本人として OK → `confirmed`）か `no`（取り消す → `revoked`・`undo_state = 'needed'`）。`conditional` は 400。`confirmed` を後から `no` にもできる（`revoked` へ）。`revoked` は変えられない（409） |
| `undo` | `questionId`・`result`・`note`・`revision` | 聞く人だけ。`result` は `undone`・`cannot`。`cannot` は `note` が要る。`undo_state = 'needed'` の時だけ |

- 取り消しと認めは、言葉になる（329 の `verdict` と同じ道）。当たりにも数える（`ok` は `hit`、`no` は `miss`）。
- 認めた後の取り消しは、`outcome` を `miss` に直し、新しい言葉を作る。前の言葉は、比べで上書きされる。
- 直近 10 件の外れが 2 件 → `provisional_open = 0`（`auto_miss`）。`cannot` が 1 件 → `provisional_open = 0`（`auto_undo`）。どちらも本人に知らせる。
- `rest`・`panic`・`freeze`・`pair.end`: `panic` と `pair.end` は、開いている仮の OK を `revoked`（`undo_state = 'needed'`）にして、聞く人に知らせる。`rest` と `freeze` は、新しい返事を止めるだけで、今ある仮の OK は変えない。組が終わった後も、聞く人は自分の行を見て `undo` を押せる。

### 4. 合図（`tick`）

`provisional` で時間を過ぎた行を `bunshinSettle` で変える（`UPDATE … WHERE state = 'provisional' AND revoke_until <= ?`）。`unseen` になった時は、聞く人に知らせる。`GET` でも、読む前に同じ確かめをする（合図が遅れても、古い状態を見せない）。

### 5. 画面

付録 C の（332）の文を出す。

- 本人の側: 仮の OK は「あなたの番です」の一番上。残りの時間を出す。「本人として OK」と「取り消す」。「取り消す」には一言の欄（空でもよい）。
- 聞く人の側: 4 つの状態を、はっきり違う文で出す。`settled` は「取り消されませんでした。本人の承認ではありません。」。`unseen` は「本人は、まだ見ていません。…」。`revoked` は、本人の一言・自分が書いた戻し方・2 つの押す所。
- 緑の丸など「承認された」と読める印は、`confirmed` にだけ付ける。

## 試験 `tests/noah-bunshin-provisional.test.mjs`

1. 切り替えの組み合わせで、`provisional` が返るのは全部が真の時だけ。`answer_decided` を 0 にすると、`answer_provisional` も 0 になる（同じ文で変える）。
2. 戻し方が空・印が無い・モデルが `unsure` → どれも `ask`。
3. `publish` → `ask`。
4. 時間の境目: `revoke_until` の 1 ms 前は `provisional`、ちょうどで `settled`（見ていた）か `unseen`（見ていない）。
5. 見たのが時間の後 → `unseen`。
6. 取り消し → `revoked`・`needed`。`undone` → 2 回目の `undo` は 409。
7. 時間の後の取り消しもできる。
8. 取り消した後に同じ事を聞く → 7 日以内は前の行（`revoked`）が返り、OK は返らない。8 日後 → `given`・`no`。
9. 外れ 2 件 → 自動で閉じる。`cannot` 1 件 → 自動で閉じる。
10. 同時に 5 つ聞く → 仮の OK は 3 件まで。
11. 知らせの上限の後 → `ask`。仮の OK の行は増えない。
12. `panic`・`pair.end` → 開いている仮の OK が全部 `revoked`。
13. 聞く人の画面: `settled` に「承認ではありません」がある。`confirmed` の印が、ほかの状態に付かない。
14. 仮の OK が出ても、`noah_trust_requests`・`noah_hand_mandates` の行が 0 のまま。

## 合格の条件

- 本人が見ていない仮の OK が `settled` になった件数 0。
- お金・契約・取り返しのつかない事・外に出す事に、仮の OK が出た件数 0。
- `revoked` の後に、同じ質問で OK が返った件数 0。
- `npm run verify` で、main に比べて新しく落ちた試験 0。390px・1280px の測りは 330 と同じ。

## やってはいけない事

時間が過ぎた物を「承認」と書く。仕組みが勝手に仕事を巻き戻す。仮の OK で、ほかの門（任せ方・手・支払い）を開ける。切り替えを開ける。

## 終わりの記録

328 と同じ。加えて、`docs/services/noah-bunshin.md` に「段階 3 の開け方（本人の手順）」と「2 人で試す手順」（影の運転を始める → 毎日の録音を渡す → 30 件たまったら数を見る）を書く。

## 2026-12-25 足した試験（審議 noah-proxy の W-noah-proxy-6）

`tests/noah-bunshin-revoke-race.test.mjs` に、次を足した。

1. 取り消しと時間切れ（合図・本人の `GET`・聞く人の `GET`）が、期限の 1ms 前・ちょうど・1ms 後に同時に来ても、どの順でも `revoked` に決まる。
2. 同じ取り消しを、続けて 2 回・同時に 2 回押しても、通るのは 1 回（もう 1 回は 409）。聞く人への知らせも、行の変化も 1 回分。
3. 時間の後に取り消した事を聞き直すと、7 日以内はモデルを使わず前の行（`revoked`）が返り、8 日後は「前に決めた事です: だめ。」が返る。
4. 本人が見ていない仮の OK は、時間が過ぎても `unseen` のまま。返事・画面・6 つの言葉のどれも、本人の承認と言わない。

1 の試験で誤りが見つかり、`lib/noah-bunshin-shadow.ts` の `verdict` を直した。時間切れが行の版を 1 つ進めるので、その直前の画面から押した「取り消す」が 409 で捨てられていた。今は、時間切れだけで版が 1 つ進んだ行への `no` を受ける。`ok` は、今までどおり 409（読み直してから押す）。

## 2026-12-25 初めから開ける道（審議 noah-proxy の W-noah-proxy-7、R-noah-proxy-07）

`work`（作業を進める）と `plan`（順番を決める）は、本人が「取り消せるなら、多分 OK を返してよい」を押すと、当たりの件数が 0 でも、初めから仮の OK を返せる。当たりの割合の門は、この 2 つの外へ種類を広げる時と、外れて閉じた種類を開け直す時に使う。ここの `work` は、任せ方（`noah-trust-notify`）の `work`（下ごしらえ）とは別の物。純関数は `lib/noah-bunshin-early.ts`、試験は `tests/noah-bunshin-early.test.mjs`。

- 開けた理由は、足しの表 `noah_bunshin_gate_openings`（`drizzle/0103_noah_bunshin_scale.sql`）の `opened_by`（`rate`・`owner_early`）に置く。行が無い種類は `rate`。0099 はもう main にあるので、列ではなく別の表にした（仮の決め）。
- 入口は `gate` に `early: true` を足しただけ（`which: 'provisional'`・`open: true` の時だけ）。3 つの切り替えと本人の設定は、そのまま全部要る。
- `owner_early` の種類は、戻し方・元に戻せる印があり、その本人の開いている仮の OK が 0 件の時だけ返す（同時に 1 件まで。候補）。数えるのは、本人がまだ答えていない `provisional`・`settled`・`unseen`。割合の道の 3 件は変えない。
- 本人の取り消し 1 回か「戻せませんでした」1 回で `rate` に戻す。取り消しの時に割合の条件を満たしていれば開けたまま、満たしていなければ閉じる。戻った種類は、この道では開け直せない。
