# Noah — Agent の「手」（委任状・門・手の記録）

2026-12-14 作成。**状態: サーバー・門・表・入口・画面を実装した。設定（`NOAH_HANDS`）は閉じている。本番の D1 には、まだ当てていない。**

設計の正本は [Dove と登録エージェント](../noah/dove-and-registration-20261214.md) の 4 章・6 章・10 章。作業の順は [作業票 293](../../codex/tasks/293-noah-hands.md)。土台は [続けて任せる](noah-standing.md)（[設計](../noah/standing-agent-20261213.md) 8 章「外へ書く Agent」の段）。

## 1. 書式（04 §3）

- 本人が言う一言:「完全自動化する。やれない理由を探さないで」（2026-11-18）。「勝手に取ってきてほしいよね。全部。…もう全く俺は触らん」「それ今イブで作れないのかな？」（2026-12-14 03:52）。
- Goal（Eve が作る）: 目的＝Eve で作った自分用 Agent に、外に起こせる操作（手）を持たせ、続けて任せた回に、本人が押さずに 1 回ずつ動かす / 入力＝設計の `hands`、本人の委任状、Agent の返事の最後の `use: <手> || <JSON>` / 期待成果＝門を通った手だけが 1 回ずつ動き、結果は次に起きた時に出来事（`hand_result`）として届く。
- Eve がつなぐもの: 自分用 Agent の設計（`personalAgents`）、続けて任せる（`lib/noah-standing-engine.ts`）、公開の募集の読み取り（`lib/noah-coconala-pages.ts`・`triageGig`）、登録の入口（`createNoahRegistrationApi`）。
- AMC の工程:
  1. 文を選ぶ（担当: AMC）— 合格条件: 設定が開いていて、設計に手があり、生きている委任状がある回だけ `noah-standing-v2`。それ以外は v1 のまま（文の差 0）。
  2. 台帳の検査（担当: AMC）— 合格条件: 台帳に無い手・予定（planned）の手・形の合わない引数は、実行 0 回。
  3. 門（担当: AMC。`lib/noah-hand-gate.ts`）— 合格条件: 8 つの条件のどれか 1 つでも欠けたら、実行 0 回。skip は本人に聞かない・鳴らさない。
  4. 記録（担当: AMC）— 合格条件: 動かす前に `noah_hand_calls` に `claimed`。同じ実行の同じ番・同じ本人と手と相手と対象は、一意の索引で 2 行目が入らない。
  5. 実行する役（担当: 外から渡す関数）— 合格条件: 結果が分からない時は `unknown` にして、送り直さない。
  6. 確かめる（担当: Jev）— 合格条件: 下の数。
- Jev の合格条件: 設定が閉じている時の v1 の文との差 0 文字。手を持たない設計の保存した JSON の差 0。台帳に無い手・planned の手・形の合わない引数の実行 0。門の条件を 1 つ欠いた時の実行 0（条件ごと）。同じ対象への 2 回目 0（同時でも）。`unknown` の後の送り直し 0。同じ実行を 2 回受けた時に 2 回動いた手 0。委任状を止めた後・期限の後・設計が変わった後に動いた手 0。skip で聞いた・鳴らした回数 0。モデルの入力・手の記録・出来事に出た本人情報の値 0。`registration.start` の引数の値の鍵 0。手の記録の DELETE と state 以外の書き換え 0。1 日・月・1 回 3 つを超えて動いた手 0。別の本人の委任状・手の記録を読めた回数 0。（`tests/noah-hands*.test.mjs`）
- 出力先: スマホ・PC の Noah。自分用 Agent の画面の「続けて任せる」の中（「この Agent が持つ手」「委任状」「手の記録」）。新しいページは作らない。
- Wallet: 今あるニューロンの枠から引く（続けて任せるの実行と同じ）。新しい課金型は作らない。
- hardware profile 依存: 全部（Web と Worker）。
- 失敗時: 失敗か結果不明が、同じ本人・同じ相手で 3 回続いたら、`pair:<本人>:<相手>` のブレーキを自動で掛け、本人に知らせる（夜でも）。
- 記録: 委任状（止めた時刻だけ 1 回書ける）、手の記録（足すだけ。引数は SHA-256 だけ）、ブレーキ、手を持つ実行。

## 2. 手の台帳（`lib/noah-hands.ts`）

| 手 | 種類 | 状態 | 実行する役 |
| --- | --- | --- | --- |
| `earn.sources.read` | 読む | ready | 公開の募集を読む（`NOAH_WORK_SHARE_PUBLIC_READ` が閉じていれば `unbound`） |
| `registration.start` | 名乗る | ready | 今ある登録の入口を本人として呼ぶ。渡すのは登録先の ID と項目の名前だけ |
| `earn.proposal.send` | 外へ出す | ready | つながない（`unbound`）。作業票 296 がつなぐ |
| `earn.reply.send`・`earn.delivery.submit`・`earn.payment.readback` | — | planned | 設計に入れられない |

## 3. 門の印（上から順。最初に欠けた所）

`closed`・`unbound` → `not_in_design`・`design_changed` → `no_mandate`・`expired`・`revoked`・`out_of_scope` → `unverified`・`rule_silent`・`rule_forbidden` → `brake` → `already` → `content` → `cap`。台帳の検査で落ちた物は `ledger`（記録はせず、出来事にだけ書く）。委任状が「範囲の外の時だけ聞く」で、欠けたのが `out_of_scope` だけの時は `ask`（知らせ `hands:ask`）。

## 4. 表と入口

| 物 | 名前 |
| --- | --- |
| 表 | `noah_mandates`・`noah_hand_calls`・`noah_hand_brakes`・`noah_hand_runs`（`drizzle/0090_noah_hands.sql`） |
| 入口 | `GET`・`POST /api/noah/hands`（`mandate.agree`・`mandate.revoke`。運営だけ `brake.set`・`brake.clear`） |
| 設定 | `NOAH_HANDS`（`on` で開く） |
| 作業票 296 がつなぐ所 | `createNoahHandsRunner` の `rule(hand, destination) => 'allowed' \| 'accepted' \| 'silent' \| 'forbidden' \| 'unknown'` と `executors['earn.proposal.send']: (ctx, args) => Promise<{ state, summary }>`、入口の `rule` |

## 5. 開け方（本人が行う）

1. 本番の D1 に migration を当てる（足すだけ。`AGENTS.md` §6 の 4 つの条件）。
2. `NOAH_STANDING` が開いている事を確かめる（手は、続けて任せるの中でだけ動く）。
3. `NOAH_HANDS=on` を置いて、今の保存版を配備し直す。最初は、会社の自分のアカウントだけで回す。
4. 止める時は、`NOAH_HANDS` を外して配備し直す。続けて任せる Agent は、v1 の文に戻る。委任状と手の記録は残る。
