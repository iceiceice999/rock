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
- Jev の合格条件: 設定が閉じている時の v1 の文との差 0 文字。手を持たない設計の保存した JSON の差 0。台帳に無い手・planned の手・形の合わない引数の実行 0。門の条件を 1 つ欠いた時の実行 0（条件ごと）。同じ対象への 2 回目 0（同時でも）。`unknown` の後の送り直し 0。同じ実行を 2 回受けた時に 2 回動いた手 0。委任状を止めた後・期限の後・設計が変わった後に動いた手 0。skip で聞いた・鳴らした回数 0。モデルの入力・手の記録・出来事に出た本人情報の値 0。`registration.start` の引数の値の鍵 0。手の記録の DELETE と state 以外の書き換え 0。24 時間・30 日・1 回 3 つを超えて動いた手 0。別の本人の委任状・手の記録を読めた回数 0。（`tests/noah-hands*.test.mjs`）
- 出力先: スマホ・PC の Noah。自分用 Agent の画面の「続けて任せる」の中（「この Agent が持つ手」「委任状」「手の記録」）。新しいページは作らない。
- Wallet: 今あるニューロンの枠から引く（続けて任せるの実行と同じ）。新しい課金型は作らない。
- hardware profile 依存: 全部（Web と Worker）。
- 失敗時: 失敗か結果不明が、同じ本人・同じ相手で 3 回続いたら、`pair:<本人>:<相手>` のブレーキを自動で掛け、本人に知らせる（夜でも）。
- 記録: 委任状（止めた時刻だけ 1 回書ける）、手の記録（足すだけ。引数は SHA-256 だけ）、ブレーキ、手を持つ実行。

## 2. 手の台帳（`lib/noah-hands.ts`）

| 手 | 種類 | 状態 | 実行する役 |
| --- | --- | --- | --- |
| `earn.sources.read` | 読む | ready | 公開の募集を読む（`NOAH_WORK_SHARE_PUBLIC_READ` が閉じていれば `unbound`） |
| `registration.start` | 名乗る | ready | 今ある登録の入口を本人として呼ぶ。渡すのは登録先の ID と項目の名前だけ。本人確認が要らないと[売り場の表](noah-earn-venues.md)で確かめた所だけ動き、ほかは本人に渡す（`person_only`） |
| `earn.proposal.send` | 外へ出す | ready | `NOAH_DOVE` が開いている時だけ、箱へ入れる役（`lib/noah-hands-dispatch.ts`）がつながる。サーバーは売り場へ送らない。閉じている時は `unbound`。出し方は[売り場の表](noah-earn-venues.md)で決まる（ココナラは `silent`。本人が注意に同意した時だけ、本人の Mac が送る。同意が無い時は、文を作って、本人が送る）。[Dove](noah-dove.md) |
| `earn.reply.send`・`earn.delivery.submit`・`earn.payment.readback` | — | planned | 設計に入れられない |

## 3. 門の印（上から順。最初に欠けた所）

`closed`・`unbound` → `not_in_design`・`design_changed` → `no_mandate`・`expired`・`revoked`・`out_of_scope`・`new_destination`・`owner_denied`・`owner_confirm`・`changed` → `unverified`・`rule_silent`・`rule_forbidden`・`person_only` → `brake` → `already` → `content`・`not_read` → `cap`。台帳の検査で落ちた物は `ledger`（記録はせず、出来事にだけ書く）。

聞く（`ask`）のは、欠けたのが「聞いてよい印」（`new_destination`・`owner_confirm`・`changed`・`person_only`。委任状が「範囲の外の時だけ聞く」の時は `out_of_scope` も）だけの時です。手は動かさず、知らせ `hands:ask` を、同じ委任状・同じ印・同じ相手につき 1 回だけ出します。ほかの印が 1 つでも欠けたら `skip` で、聞きません・鳴らしません。

**毎回確かめる（`confirm`）は、今は知らせるだけです。本人が承認して、その 1 回を動かす仕組みは、まだありません。** 範囲を広げる時は、委任状を出し直します。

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

## 3.2 2026-12-25 に足した決まり（応募の鍵・上限の表・委任状の範囲と期限）

決まりの番号は、仕事を取ってくる Agent の R-noah-job-fetch-01・14・15。作業の番号は W-noah-job-fetch-1（残り）・16 と、「千人が使っても壊れない条件」。**どれも、表（`drizzle/0103_noah_hand_applications.sql`）を当てるまでは効かず、手・入口・画面は前と同じ形で動きます。**

- **応募の送り方は、1 つの関数で決める。** `lib/noah-hands-rule.ts` の `noahApplySendMode` が、売り場の表（`venueSendMode`）と、売り場の印（`NOAH_ACCOUNTS` の応募・本人の口）の両方を見て、厳しい方を返します。表の答えが、印の許す所より自動に近い時は、本人が自分で送ります。箱へ入れる所（`lib/noah-hands-dispatch.ts`）と門の判定は、この関数を呼びます。門へは、その委任状の、その相手への同意を渡します。本人が自分で送る形と、本人が 1 件ずつ押す形は門を通り、文は「あなたが送る応募」に入ります。端末へ渡すかは、箱へ入れる所が、同じ委任状の同意をもう一度読んで決めます。クラウドから送る道を足す時も、同じ関数を呼びます。
- **同じ募集に 2 回応募しない。** （本人・売り場・募集の番号）は、表 `noah_hand_applications` の主キーです。売り場は売り場の印の ID、番号は募集の ID の `_` より後ろです。鍵は、手の記録に `claimed` を足すのと同じ 1 つのまとまりで取ります（箱へ入れる前）。行は足すだけで、消せません・書き換えられません。
- **数の上限は、1 つの表から引く。** 正本は `lib/noah-hand-caps.ts` の `NOAH_EARN_CAPS`（数字は全部候補）。応募は、1 つの売り場で、始めの 7 日は 24 時間に 1 件、その後は 24 時間に 10 件です。「始め」は、その本人がその売り場で最初に鍵を取った時です。同じ募集に応募できる人は 3 人までです。上限に当たった応募は鍵を取らず、手の記録は `skipped`（印は `cap`）になります。失敗にも害の合図にも数えず、次の日にまた出せます。委任状の 24 時間の数（本人が選んだ数）と、ブレーキは、今までどおり別に効きます。
- **委任状の範囲は 5 つ。** Agent・売り場・仕事の種類・金額の上限・期限。足したのは、仕事の種類（売る型の ID。`lib/sky-gig-offers.ts`）と、1 件の金額の上限（初めの値 100,000 円は候補）です。表は `noah_hand_mandate_scopes`（委任状 1 つに 1 行）。範囲の外の応募は `out_of_scope` で、送りません。範囲の外が 3 回（候補）続いたら、画面に、範囲を広げる案を 1 つ出します。
- **期限は、黙って切らさない。** 期限の 30 日前と 7 日前（候補）と、切れた時に、知らせを 1 回ずつ入れます（符号は `hands:mandate-soon`・`hands:mandate-expired`。送った印は `noah_hand_mandate_notices`）。知らせが表に入った事を確かめてから、印を置きます。
- **本人が 1 回押すと、1 期ぶん延びる。** 入口は `mandate.extend`。延ばせるのは、30 日前の知らせが出る幅に入ってからです。委任状の行は書き換えられないので、同じ範囲の新しい委任状を 1 つ足し、前の物に止めた時刻を入れます。2 つは `root_id` でつながり、同じ `root_id` の同じ期は 1 行しか入りません。同じ委任状に 2 回押しても、延びるのは 1 回分です。切れた後に押した時は、押した時から 1 期です。文の版か設計が変わった委任状と、本人が止めた委任状は、延びません。
- **延ばした時は、箱で待っていた応募を続ける。** 箱の「渡してよいか」の文は、その手の記録の委任状か、その委任状を延ばした物（同じ `root_id`）が生きている事を見ます。止めた時と、出し直した時（別の `root_id`）は、前と同じく渡しません。

## 4. 表と入口

| 物 | 名前 |
| --- | --- |
| 表 | `noah_mandates`・`noah_hand_calls`・`noah_hand_brakes`・`noah_hand_runs`・`noah_hand_postings`（`drizzle/0094_noah_hands.sql`） |
| 表（2026-12-25） | `noah_hand_applications`・`noah_hand_mandate_scopes`・`noah_hand_mandate_notices` と、`noah_mandates` の期限の索引（`drizzle/0103_noah_hand_applications.sql`。本番の D1 には、まだ当てていない） |
| 入口 | `GET`・`POST /api/noah/hands`（`mandate.agree`・`mandate.revoke`・`registration.open`。運営だけ `brake.set`・`brake.clear`。範囲の本人の部分は `:` を含んでよい）。範囲の表がある時だけ: `mandate.agree` が `workKinds`・`priceCapYen` を受け、`mandate.extend` が在り、返事に `scope` が付く |
| 見回り | `/api/noah/automation/tick` が、委任状の期限の知らせを入れる（`lib/noah-hand-terms-server.ts`。`NOAH_HANDS` か `NOAH_STANDING` が閉じている時は、D1 に何も書かない） |
| 設定 | `NOAH_HANDS`（`on` で開く） |
| 応募の手（作業票 350・351） | [Dove](noah-dove.md)。`NOAH_DOVE` が開いている時だけつながる |
| 296 がつなぐと決めていた所 | `createNoahHandsRunner` の `rule(hand, destination) => 'allowed' \| 'accepted' \| 'silent' \| 'forbidden' \| 'unknown' \| 'person'` と `executors['earn.proposal.send']: (ctx, args) => Promise<{ state, summary }>`、入口の `rule` |

## 5. 開け方（本人が行う）

1. 本番の D1 に migration を当てる（足すだけ。`AGENTS.md` §6 の 4 つの条件）。`0094` の後に `0103` も当てる（`0103` は、`noah_mandates` に索引を 1 つ足すので、`0094` が先）。`0103` が無い間は、応募の鍵・数の上限の表・委任状の範囲と期限は効かない。
2. `NOAH_STANDING` が開いている事を確かめる（手は、続けて任せるの中でだけ動く）。
3. `NOAH_HANDS=on` を置いて、今の保存版を配備し直す。最初は、会社の自分のアカウントだけで回す。
4. 止める時は、`NOAH_HANDS` を外して配備し直す。続けて任せる Agent は、v1 の文に戻る。委任状と手の記録は残る。
