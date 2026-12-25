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
  3. 門（担当: AMC。`lib/noah-hand-gate.ts`）— 合格条件: 9 つの条件（9 番目は「登録がそろっている」。2026-12-25）のどれか 1 つでも欠けたら、実行 0 回。skip は本人に聞かない・鳴らさない。
  4. 記録（担当: AMC）— 合格条件: 動かす前に `noah_hand_calls` に `claimed`。同じ実行の同じ番・同じ本人と手と相手と対象は、一意の索引で 2 行目が入らない。
  5. 実行する役（担当: 外から渡す関数）— 合格条件: 結果が分からない時は `unknown` にして、送り直さない。
  6. 確かめる（担当: Jev）— 合格条件: 下の数。
- Jev の合格条件: 設定が閉じている時の v1 の文との差 0 文字。手を持たない設計の保存した JSON の差 0。台帳に無い手・planned の手・形の合わない引数の実行 0。門の条件を 1 つ欠いた時の実行 0（条件ごと）。同じ対象への 2 回目 0（同時でも）。`unknown` の後の送り直し 0。同じ実行を 2 回受けた時に 2 回動いた手 0。委任状を止めた後・期限の後・設計が変わった後に動いた手 0。skip で聞いた・鳴らした回数 0。モデルの入力・手の記録・出来事に出た本人情報の値 0。`registration.start` の引数の値の鍵 0。手の記録の DELETE と state 以外の書き換え 0。24 時間・30 日・1 回 3 つを超えて動いた手 0。別の本人の委任状・手の記録を読めた回数 0。（`tests/noah-hands*.test.mjs`）
- 出力先: スマホ・PC の Noah。自分用 Agent の画面の「続けて任せる」の中（「この Agent が持つ手」「委任状」「手の記録」）。新しいページは作らない。
- Wallet: 今あるニューロンの枠から引く（続けて任せるの実行と同じ）。新しい課金型は作らない。
- hardware profile 依存: 全部（Web と Worker）。
- 失敗時: 失敗か結果不明が、同じ本人・同じ相手で 3 回続いたら、`pair:<本人>:<相手>` のブレーキを自動で掛け、本人に知らせる（夜でも）。Noah の中の記録を読むだけの手（`earn.payment.readback`）の失敗は、数えない。
- 記録: 委任状（止めた時刻だけ 1 回書ける）、手の記録（足すだけ。引数は SHA-256 だけ）、ブレーキ、手を持つ実行。

## 2. 手の台帳（`lib/noah-hands.ts`）

| 手 | 種類 | 状態 | 実行する役 |
| --- | --- | --- | --- |
| `earn.sources.read` | 読む | ready | 公開の募集を読む（`NOAH_WORK_SHARE_PUBLIC_READ` が閉じていれば `unbound`） |
| `registration.start` | 名乗る | ready | 今ある登録の入口を本人として呼ぶ。渡すのは登録先の ID と項目の名前だけ。本人確認が要らないと[売り場の表](noah-earn-venues.md)で確かめた所だけ動き、ほかは本人に渡す（`person_only`） |
| `earn.proposal.send` | 外へ出す | ready | `NOAH_DOVE` が開いている時だけ、箱へ入れる役（`lib/noah-hands-dispatch.ts`）がつながる。サーバーは売り場へ送らない。閉じている時は `unbound`。出し方は[売り場の表](noah-earn-venues.md)で決まる（ココナラは `silent`。本人が注意に同意した時だけ、本人の Mac が送る）。[Dove](noah-dove.md) |
| `earn.payment.readback` | 読む | ready | Noah の中の「最初の入金」の照合の記録を読むだけ（`NOAH_FIRST_EARNING` が閉じていれば `unbound`）。売り場にも銀行にもつながない。下の 2.1 |
| `earn.reply.send`・`earn.delivery.submit` | 外へ出す | planned | 設計に入れられない。保存の時に断り、まだ使えない手の名前を出す。足りない物は下の 2.2 |

### 2.1 入金を読み戻す（2026-12-25）

- 引数は `{"source":"<売り場の ID>"}` だけ。返すのは `verified`（1 か 0）と、1 の時の額・日付・種類（`payout`・`bank`）。取引の番号と、照合した人は返さない。
- 数えるのは、照合が済んだ入金だけ。本人の申告だけの物・注文だけの確認・取り消した物・別の売り場の物は数えない。`verified: 0` は「照合済みの記録が無い」で、「入金が無い」ではない。
- **今の記録は、1 人について最初の入金 1 件だけ。** 2 件目からの入金と、仕事 1 件ごとの入金は、記録が無いので読めない。

### 2.2 返信と納品が、まだ予定の理由（2026-12-25）

- 返信: ココナラの利用規約は、自動の応答を禁じている（売り場の印の `forbids.reply`）。依頼者から届いた文の記録も無いので、どの文への返信かを鍵にできず、2 回送らない守りを作れない。
- 納品: 受注した仕事の記録（どの募集が、どの取引になったか）と、納品物を検収した記録が、手の側に無い。
- 両方: 渡す箱（`noah_hand_dispatches`）は、表の CHECK で応募だけを受ける。別の手を渡すには、新しい表が要る。

## 3. 門の印（上から順。最初に欠けた所）

`closed`・`unbound` → `not_in_design`・`design_changed` → `no_mandate`・`expired`・`revoked`・`out_of_scope`・`new_destination`・`owner_denied`・`owner_confirm`・`changed`・`registration_missing` → `unverified`・`rule_silent`・`rule_forbidden`・`person_only` → `brake` → `already` → `content`・`not_read` → `cap`。台帳の検査で落ちた物は `ledger`（記録はせず、出来事にだけ書く）。

聞く（`ask`）のは、欠けたのが「聞いてよい印」（`new_destination`・`owner_confirm`・`changed`・`registration_missing`・`person_only`。委任状が「範囲の外の時だけ聞く」の時は `out_of_scope` も）だけの時です。手は動かさず、知らせ `hands:ask` を、同じ委任状・同じ印・同じ相手につき 1 回だけ出します。ほかの印が 1 つでも欠けたら `skip` で、聞きません・鳴らしません。

**毎回確かめる（`confirm`）は、今は知らせるだけです。本人が承認して、その 1 回を動かす仕組みは、まだありません。** 範囲を広げる時は、委任状を出し直します。

**本人の任せ方（`NOAH_TRUST` が開いている時だけ）。** 門が `run` と答えた後、手の記録を取る（`claim`）前に、[任せ方](noah-trust.md)を読みます（`lib/noah-hands-trust.ts`。手と種類の表は `lib/noah-hands.ts` の `NOAH_HAND_TRUST`。種類が 2 つ以上の時は、いちばん厳しい答え）。「たずねる」の時は動かさず、`skipped`・`trust_wait` と書きます。本人が許可すると、出来事 `trust:<行の id>` で Agent を起こします。次の回に同じ引数で手が来たら、許可を使って 1 回だけ進みます。許可を使った後に `claim` が負けた時は進めず、もう一度聞きます。本人が断った・待ちがいっぱい・任せ方を読めない時は `trust_denied` です。`NOAH_TRUST` が閉じている時は、任せ方を読みません（動きは今のまま）。

## 3.1 2026-12-14 の守りの確かめで足した決まり（直し 1）

- **止める・ブレーキは、途中の手にも効く。** 手を 1 つ動かすたびに、委任状とブレーキを読み直します。`claim` の 1 つの文が、「委任状が止めていなくて期限の内」と「範囲（全体・相手・本人・組）に外していないブレーキが無い」を見るので、止める操作と同時に来ても閉じます。
- **本人が登録先ごとに決めた事を、委任状は越えない。** 委任状が飛ばしてよいのは、本人がその登録先について、まだ何も決めていない時の最初の確かめだけです。「任せない」・すべての委任の停止 → `owner_denied`（通さない）。「毎回確かめる」→ `owner_confirm`（聞く）。登録先の条件が、本人が前に確かめた時から変わった → `changed`（聞く）。手の道は、今ある登録の解決を「確かめ済み」にしないで呼びます（`registrationProfileResolver` の 3 つ目の引数 `false`）。画面から送る道は今のままです。
- **委任状の相手は、同意した時の一覧で固める。** `destinations` は、いつも同意した時の相手の ID の一覧です。同意の後に運営が足した相手は、`future` で決めます。`auto` は聞かずに進めます。`ask` は 1 回知らせて、本人が委任状に足すまで進めません（`new_destination`）。**本人確認の段（`document`）が要る相手は、`future` が `auto` でも、一覧に無ければ聞きます。** 画面の初めの値は `auto` です。
- **応募は、読んで「出してよい」となった募集にだけ。** `earn.sources.read` は、読んだ募集ごとに、本人・Agent・源・募集の ID・判定・型の最低額・読んだ時刻を `noah_hand_postings` に置きます（依頼者の名前と本文は置きません）。`earn.proposal.send` は、そこに「出してよい」で在り、読んでから 14 日以内で、置いた最低額以上の時だけ通ります（`not_read`）。
- **対象の鍵は決まった形だけ。** 募集の ID は源ごとの形（ココナラは `coconala_<先頭が 0 でない数字>`）。相手の ID は小文字・`:` なし。合わない物は直さずに拒みます。
- **数は「直前の 24 時間」（応募）と「直前の 30 日」（新しい登録）で、本人と Agent ごとに数える**（直し 2。地域の日や月で区切ると、本人が地域を変えるだけで数をやり直せるため。委任状を作り直しても、数は戻らない）。
- **閉じている時は、手を持つ設計を保存しない**（自分用 Agent の入口が 400）。
- **手が頼んだ登録は、本人が開ける。** 手の記録の行から `registration.open` を押すと、その仕事だけの鍵（本人と仕事の ID からの HMAC）を受け取り、今ある登録の入口で状況を読み、確かめの頁へ進みます。開けるのは、手が登録を頼んでから 24 時間以内だけです（`registration.open` が手の記録の時刻を見る。登録の入口も、仕事の期限〔1 日〕を過ぎた物は 410 で読ませない）。別の本人は開けません。
- **足すだけの表は、REPLACE でも消せない**（`BEFORE INSERT` の trigger。同じ `id` は止める〔ABORT〕。別の `id` でも、一意の索引〔同じ実行の同じ番・同じ対象・1 つの Agent に生きている委任状 1 つ〕に当たる行は、黙って入らない〔`RAISE(IGNORE)`。REPLACE が古い行を消す前に止まる。`ON CONFLICT DO NOTHING` と同じ結果〕）。

## 4. 表と入口

| 物 | 名前 |
| --- | --- |
| 表 | `noah_mandates`・`noah_hand_calls`・`noah_hand_brakes`・`noah_hand_runs`・`noah_hand_postings`（`drizzle/0094_noah_hands.sql`） |
| 入口 | `GET`・`POST /api/noah/hands`（`mandate.agree`・`mandate.revoke`・`registration.open`。運営だけ `brake.set`・`brake.clear`。範囲の本人の部分は `:` を含んでよい） |
| 設定 | `NOAH_HANDS`（`on` で開く） |
| 応募の手（作業票 350・351） | [Dove](noah-dove.md)。`NOAH_DOVE` が開いている時だけつながる |
| 296 がつなぐと決めていた所 | `createNoahHandsRunner` の `rule(hand, destination) => 'allowed' \| 'accepted' \| 'silent' \| 'forbidden' \| 'unknown' \| 'person'` と `executors['earn.proposal.send']: (ctx, args) => Promise<{ state, summary }>`、入口の `rule` |

## 5. 開け方（本人が行う）

1. 本番の D1 に migration を当てる（足すだけ。`AGENTS.md` §6 の 4 つの条件）。
2. `NOAH_STANDING` が開いている事を確かめる（手は、続けて任せるの中でだけ動く）。
3. `NOAH_HANDS=on` を置いて、今の保存版を配備し直す。最初は、会社の自分のアカウントだけで回す。
4. 止める時は、`NOAH_HANDS` を外して配備し直す。続けて任せる Agent は、v1 の文に戻る。委任状と手の記録は残る。
