# 293 — Agent が「手」を持つ（手の台帳・門・委任状・手の記録・続けて任せるの `use:`）

- 作る人: Opus。見張る人: Sonnet。設計: Claude Fable（2026-12-14）。
- 設計の正本: [Dove と登録エージェント](../../docs/noah/dove-and-registration-20261214.md) の 4 章・6 章・10 章。先に全部読む。土台は [続けて任せる](../../docs/noah/standing-agent-20261213.md)（8 章「外へ書く Agent」が、この作業票）。
- 本人の言葉:「完全自動化する。やれない理由を探さないで」（2026-11-18）。「勝手に取ってきてほしいよね。全部。…もう全く俺は触らん」「それ今イブで作れないのかな？」（2026-12-14 03:52）。
- 設定: `NOAH_HANDS`（`on` で開く）。**閉じたまま PR を出す。** 閉じている間、続けて任せる Agent の動きは、1 バイトも変わらない。

## 1. 何を作るか（1 段落）

Eve で作った自分用 Agent の設計に、「手」（外に起こせる操作 1 つ）を持たせられるようにする。モデルは、返事の最後に `use: <手> || <JSON>` と書くだけ。AMC が、門（8 つの条件）を通った物だけを、1 回ずつ実行する。結果は、出来事として箱に戻る。本人は、最初に 1 回だけ委任状に同意する。範囲の中は、聞かずに進む。出した事は、足すだけの表に残る。同じ相手・同じ対象には、2 回出ない。結果が分からない時は、送り直さない。

## 2. 先に読む物

1. `docs/noah/standing-agent-20261213.md`（全部）と、`docs/noah/spec-290-standing-agent.md` の「受ける」「聞いて待つ」「合格条件の表」の節（`node scripts/map.mjs outline` で行を選ぶ）。
2. `lib/noah-standing-contract.ts`（`NOAH_STANDING_LIMITS`・`NOAH_STANDING_SOURCES`・`parseStandingResult`）・`lib/noah-standing-engine.ts`・`lib/noah-standing-store.ts`・`lib/noah-standing-api.ts`・`lib/noah-standing-server.ts`。
3. `lib/noah-personal-agents.ts`（`personalStandingPrompt`。「この文は後から変えない」）・`lib/eve-personal-build.ts`（`PersonalPlan`・`evePersonalPlan`）・`lib/eve-chat.ts`（`EveChatPlan`）。
4. 手がつなぐ先: `lib/noah-work-share.ts`・`lib/noah-work-share-server.ts`・`lib/noah-coconala-pages.ts`（公開の募集を読む所。`NOAH_WORK_SHARE_PUBLIC_READ`）、`lib/noah-registration-server.ts`・`lib/noah-registration-profile.ts`（登録を頼む所）、`lib/sky-gig-desk.ts`（`triageGig`・`selectProposals`・`draftProposal`）。
5. 試験: `tests/noah-standing*.test.mjs`。表の手本: `drizzle/0083_noah_standing.sql`・`drizzle/0088_noah_cabins.sql`。

## 3. する事（この順）

### 3.1 手の台帳（`lib/noah-hands.ts`）

| 手 | 種類 | 状態 | 引数（これ以外の鍵は拒む） |
| --- | --- | --- | --- |
| `earn.sources.read` | `read` | `ready` | `{ source: string（確かめた源の ID）, max?: 1〜4 }` |
| `registration.start` | `identity` | `ready` | `{ destination: string（登録先の ID）, level: 'contact' \| 'payout' \| 'document' }`。**値を入れる鍵は無い** |
| `earn.proposal.send` | `send` | `ready`（実行する役は、この作業票ではつながない） | `{ source, posting（募集の ID）, offer（売る型の ID）, priceYen（整数）, dueOn（YYYY-MM-DD）, text（200〜3000 文字） }` |
| `earn.reply.send`・`earn.delivery.submit`・`earn.payment.readback` | `send`・`send`・`read` | `planned` | 設計に入れられない |

- `handArgs(hand, value)`: 形と大きさを確かめる。合わない時は `null`。
- `handTarget(hand, args)`: 2 回出さないための鍵 `{ destination, targetKey }`（応募は `source` と `posting`。登録は `destination`。読むだけの手は、鍵を作らない）。
- 画面に出す名前と説明（6 つの言葉）。

### 3.2 設計に手を入れる

- `PersonalPlan`（と `EveChatPlan`）に、任意の `hands?: string[]`。4 つまで。`ready` の手だけ。重なりなし。決まった順に並べて保存する。
- **手が無い設計は、今と同じ文字の並びで保存される事**（`hands: []` を足さない）。今ある「保存済みの設計と一致するか」の比べ方（`JSON.stringify`）と、今ある試験を壊さない。
- 自分用 Agent の画面に「この Agent が持つ手」を出す（設定が開いていて、手がある時だけ）。Eve の相談が手を提案する所は、作業票 296。

### 3.3 表（migration は `0094_noah_hands.sql`。番号は、始める時と PR の直前に確かめる）

- `noah_mandates`: `id`、本人、`agent_id`、`design_digest`（同意した時の設計の digest）、`hands`（JSON）、`level`（`none`・`contact`・`payout`・`document`）、`destinations`（`"verified"` か、ID の JSON の列）、`sends_per_day`、`signups_per_month`、`mode`（`auto`・`confirm`）、`acks`（JSON。決まりに許す文が無い相手のうち、本人が注意を読んで同意した相手の ID と、その注意の文の版）、`text_version`、`agreed_at`、`expires_at`、`revoked_at`。1 つの Agent に、生きている委任状は 1 つ。
- `noah_hand_calls`（**足すだけ**。state だけ進む）: `id`、本人、`agent_id`、`run_id`、`seq`、`hand`、`destination`、`target_key`、`args_digest`（引数の SHA-256。引数そのものは置かない）、`mandate_id`、`decision`（`run`・`skip`・`ask`）、`reason`（下の印）、`state`（`claimed`・`sent`・`failed`・`unknown`・`skipped`）、`created_at`、`settled_at`。`send` と `identity` の手は、`(本人, hand, destination, target_key)` で `state != 'skipped'` の行が 1 つだけ（部分の一意の索引）。同じ実行の同じ番（`run_id`・`seq`）も 1 つだけ。
- `noah_hand_brakes`: `scope`（`all`・`destination:<id>`・`owner:<本人>`・`pair:<本人>:<id>`）、`reason`、`set_by`（`operator`・`auto`）、`set_at`、`cleared_at`。
- schema・journal・database-status・試験を合わせる。

### 3.4 門（`lib/noah-hand-gate.ts`。純粋な関数。上から順に見て、最初に欠けた所の印を返す）

| 順 | 条件 | 欠けた時の印 |
| --- | --- | --- |
| 1 | 設定が開いている。その手に、実行する役がつながっている | `closed`・`unbound` |
| 2 | 設計にその手がある。設計の digest が、委任状の時と同じ | `not_in_design`・`design_changed` |
| 3 | 委任状がある。期限の内。止めていない。その手・その相手・その段を含む | `no_mandate`・`expired`・`revoked`・`out_of_scope` |
| 4 | 相手の決まりが、その手を止めていない。判定は、外から渡す関数が返す（`allowed`・`accepted`・`silent`・`forbidden`・`unknown`。作業票 294 の売り場の印から、296 がつなぐ）。通るのは `allowed` と `accepted`。`silent` は、委任状の `acks` にその相手がある時だけ通る。`forbidden`・`unknown` は通らない。関数が渡されない間は、`read` の手だけ通る | `unverified`・`rule_silent`・`rule_forbidden` |
| 5 | ブレーキが掛かっていない（全体・相手・本人・本人と相手の組） | `brake` |
| 6 | 同じ本人・同じ相手・同じ対象に、まだ出していない | `already`（前の行の state も返す） |
| 7 | 中身の検査（`earn.proposal.send`: 文の長さ、AI を使う事と人が確かめる事の明記〔今ある下書きの検査と同じ言葉〕、額が型の最低以上、納品日が今日より後、文の中の URL が 0） | `content` |
| 8 | 1 日の数（委任状の `sends_per_day`）・月の新しい登録の数（`signups_per_month`）・1 回の実行で 3 つまで | `cap` |

- 結果: 全部満たす → `run`。欠けた時、委任状の `mode` が `confirm` で、欠けたのが 3（`out_of_scope`）だけの時 → `ask`。それ以外 → `skip`。
- **`skip` は、本人に聞かない。鳴らさない。**

### 3.5 続けて任せるにつなぐ

- 新しい版の文 `noah-standing-v2`（v1 の文は 1 字も変えない）。v2 を使うのは、設定が開いていて、設計に手があり、生きている委任状がある回だけ。v2 は、v1 の文に、「使える手の一覧（名前・1 行の説明・引数の形）」と、「`use: <手> || <JSON>` を 3 行まで書ける。結果は、次に起きた時に出来事として届く。同じ対象に 2 回は出ない」を足す。「返すのは文だけ」という v1 の 1 文は、v2 では「外に起きるのは、`use:` に書いて門を通った操作だけ」に置き換える。
- `parseStandingResult` に `uses: { hand: string; args: unknown }[]`（3 つまで。4 つ目からは `ignored`）。**v1 の回では、`use:` の行は今までどおり `ignored` に数えるだけ**（呼ぶ側が版を渡す。既定は v1）。
- 受ける役（engine）: 結果を受けた後、`uses` を 1 つずつ、台帳の検査 → 門 → `noah_hand_calls` に `claimed`（一意の索引で、2 回目は入らない）→ 実行する役 → `sent`・`failed`・`unknown`。実行する役は、外から渡す（`executors: Record<手, (ctx, args) => Promise<{ state, summary }>>`）。
- 結果は、新しい出どころ `hand_result` の出来事として箱に入れる（中身: 手・相手・対象の鍵・state・印・公開してよい短いまとめ。2,000 文字まで）。`skip` も入れる（Agent が、まとめに書けるように）。
- 同じ実行を 2 回受けても、手は 1 回だけ動く（`run_id`・`seq` の一意）。受ける途中で落ちても、`claimed` のまま残った行は、次の回に `unknown` にする（送り直さない）。
- 害の合図: 同じ本人・同じ相手で `failed` か `unknown` が 3 回続いたら、`pair:` のブレーキを `auto` で掛け、本人に知らせる（今ある「止まった時は、すぐ」の知らせ）。
- 本人確認の段（`level: 'document'`）の登録を出した時は、すぐ知らせる。夜の決まり（22 時〜7 時は朝へ回す）の外にする。

### 3.6 この作業票でつなぐ実行する役

- `earn.sources.read`: 今ある公開の募集の読み取り（`NOAH_WORK_SHARE_PUBLIC_READ` が閉じていれば、`unbound` と同じ扱い）。読んだ募集を、今ある `triageGig` に通し、1 件ごとに「ID・題・予算・期限・出してよいか・理由」だけのまとめにする。依頼者の名前と本文は、出来事に入れない。
- `registration.start`: 今ある登録の入口の、サーバー側の関数を呼ぶ。渡すのは、登録先の ID と、項目の**名前**だけ。値は、今ある登録の解決（`registrationProfileResolver`）が、送る直前に入れる。委任状の `level` より上の段の項目がある登録先は、`out_of_scope`。今ある「初回の確かめ」を飛ばしてよいのは、委任状があって門を通った時だけ。
- `earn.proposal.send`: つながない（`unbound`）。試験では、試験用の実行する役を渡す。

### 3.7 入口と画面

- `/api/noah/hands`: `GET`（台帳・自分の委任状・自分の最近の手の記録 30 件）。`POST`（`mandate.agree`・`mandate.revoke`。運営だけ: `brake.set`・`brake.clear`）。`mandate.agree` の検査: サインインした本人。Agent が自分の物で、その手を持つ。数の上限（`sends_per_day` は 30 まで・初めの値 10、`signups_per_month` は 10 まで・初めの値 5、期限は 12 か月まで・初めの値 12 か月）。同意の文の版。`acks` に入れられるのは、判定が `silent` の相手だけ（`forbidden` の相手は入れられない）。注意の文は「この売り場の決まりは、自動の応募を許すと書いていません。アカウントを止められる事があります。」
- 画面（新しいページは作らない）: 続けて任せるを始める時の確かめに、手がある時だけ「委任状」の段を足す（持つ手・どの段の本人情報まで・相手・1 日の数・月の登録の数・期限・「範囲の中は、初めての相手でも、聞かずに進めます。送った事は、1 日 1 回のまとめで知らせます。止まった時は、すぐ知らせます。知らせ方は、任せ方で変えられます。いつでも止められます。出した後の物は取り消せません。」）。実行中の画面に「手の記録」（いつ・どの手・どこに・結果）。止めるボタン（`mandate.revoke`）。6 つの言葉。44px。

### 3.8 文書

- `docs/services/noah-hands.md`（04 §3 の書式）。`docs/services/noah-standing.md` と `docs/noah/standing-agent-20261213.md` の 8 章に、1 行ずつ足して指す。`data/repo-areas.json`、`map:sync`・`map:check`。

## 4. 合格条件（試験で数える）

| 見る事 | 数 |
| --- | --- |
| 設定が閉じている時の、v1 の文との差（文字） | 0 |
| 手を持たない設計の、保存した JSON の差 | 0 |
| 台帳に無い手・`planned` の手・形の合わない引数が、実行された回数 | 0 |
| 門の 8 つの条件の、それぞれを 1 つだけ欠いた時に実行された回数 | 0（条件ごとに 1 本ずつ試験） |
| 同じ対象への 2 回目の送信（同時に 2 つ来た時も） | 0 |
| `unknown` の後の送り直し | 0 |
| 同じ実行を 2 回受けた時に、2 回動いた手 | 0 |
| 委任状を止めた後・期限の後・設計が変わった後に動いた手 | 0 |
| `skip` で本人に聞いた・鳴らした回数 | 0 |
| モデルの入力・手の記録・出来事に出た、本人情報の値（氏名・住所・口座・書類） | 0 |
| `registration.start` の引数に、値を入れられる鍵 | 0 |
| 手の記録の DELETE・state 以外の書き換え | 0 |
| 1 日の数・月の数・1 回 3 つを超えて動いた手 | 0 |
| 別の本人の委任状・手の記録を読めた回数 | 0 |

## 5. 守る事

- v1 の文と、手を持たない Agent の動きを変えない。今ある試験の期待を変えない（変えた時は、行と理由を PR 本文に）。
- モデルに、ウェブを自由に触らせる道・好きな URL を開く道・コードを動かす道を作らない。手は、台帳にある物だけ。
- Eve は、自分が作った組み合わせを合格にしない。門の判定は、Agent の返事ではなく、AMC のコードがする（`AGENTS.md` §7）。
- 実在の売り場へ送らない。設定を開けない。
- 作業票 292（封の箱）と 294（売り場の印）は、別の人が同時に作っている。そのファイル（`lib/noah-identity-seal*.ts`・`lib/noah-business.ts`）を変えない。つなぐ所は、関数を外から渡す形にして、この作業票の中では試験用の物を渡す。

## 6. PR 本文に書く事

「今の流れ」: Agent の返事の `use:` 1 行が、検査 → 門 → 記録 → 実行する役 → 出来事、と進む道を 8 行で。門の印の一覧。作業票 296 がつなぐ所（外から渡す関数の名前と形）。
