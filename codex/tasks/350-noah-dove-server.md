# 350 — Dove（仕事を取ってくる Agent）のサーバー側。296 をこの票と 351 に分けて置き換える

作成: 2026-12-24（Claude Opus）。実装する人: Codex。前提: 293・294（main にある）と、343〜345（表の番号を取り合わないため）。設計の正本: [Dove と登録エージェント](../../docs/noah/dove-and-registration-20261214.md) の 6・7 章、`docs/services/noah-hands.md`。**296 と違う所は、この票が勝つ。**

## 296 から変えた所

1. **道は「本人の口」だけ。** 2026-12-18 の本人の答え「会社でまとめて仕事を取るのは、完全になし」により、`company` の道をつながない（設計書 7.2 の「会社の口」は、この決定より古い）。
2. **HMAC の切符は作らない。** 代わりに、サーバーが 1 回だけ渡す「渡す箱」の行を使う。理由: 本人の Mac が鍵で確かめて取りに来るので、切符を別に署名しても守りは増えない。取り止め・ブレーキを、渡す瞬間にもう一度見られる。
3. 手の結果に「まだ終わっていない」（`pending`）を足す。今の `runner` は、実行した場で `sent`・`failed`・`unknown` のどれかに決める。Mac が後で動く時は、全部 `unknown` になり、3 回でブレーキが掛かる。

## 手順

### 1. 決まりの関数 `lib/noah-hands-rule.ts`

```ts
export function noahHandRule(hand: HandName, destination: string, today: string): HandRuleVerdict;
```

- `earn.sources.read` → `'allowed'`（公開の頁を読むだけ。今の「決まりを渡さない間、読む手だけ通る」と同じ結果にする。`'unknown'` を返すと、読む手まで止まる）。
- `earn.proposal.send` で `destination === 'coconala-requests'` → `NOAH_ACCOUNTS` の `coconala` を `noahEarnRule(account, 'apply', 'own', today)` に渡した結果。今のデータでは `'silent'`。**本人が委任状で注意（`NOAH_MANDATE_ACK_TEXT`）に同意した時だけ通る。** `accepted` は会社の道の物なので使わない。
- それ以外 → `'unknown'`（名乗る手も。今と同じく止まったまま）。
- `lib/noah-hands-server.ts` の `createNoahHandsRunner` と `createNoahHandsApi` の両方に `rule` として渡す。

### 2. 表（足すだけ。番号は main の次の空き。file 名 `NNNN_noah_hand_dispatches.sql`）

`noah_hand_devices`: `id`（36 字・主キー）、`owner_id`、`name`（1〜40 字）、`key_sha256`（64 字・一意）、`created_at`、`last_seen_at`（空でよい）、`revoked_at`（空でよい）。本人ごとに、生きている物は 1 つ（部分 unique 索引）。

`noah_hand_dispatches`: `call_id`（36 字・主キー。`noah_hand_calls.id`）、`owner_id`、`agent_id`、`run_id`、`seq`、`hand`（`earn.proposal.send` だけの CHECK）、`payload_cipher`（空でよい）、`payload_sha256`（64 字）、`state`（`waiting`・`taken`・`done`・`expired`）、`device_id`、`created_at`、`expires_at`、`taken_at`、`lease_until`、`finished_at`。索引は `(owner_id, state, created_at)` と `(state, expires_at)`。`done`・`expired` の時は `payload_cipher` が NULL の CHECK。

journal・schema・database-status・`tests/migration-union.test.mjs` の足し方は、343 の 2・3・4・6 と同じ。

### 3. 手の結果に `pending`

- `HandExecutorResult['state']` に `'pending'` を足す。
- `act` の中: `pending` の時は `settle` を呼ばない（行は `claimed` のまま）。出来事の文は「<手> を本人のパソコンへ渡しました。結果は後で届きます。」。失敗の続きを数えない。
- `HandCallState` は変えない（表の CHECK に無いため）。
- `staleToUnknown` の WHERE に `AND id NOT IN (SELECT call_id FROM noah_hand_dispatches WHERE state IN ('waiting', 'taken'))` を足す。足さないと、次の回の初めに、待っている応募が `unknown` になる。表がまだ無い時は今の文を使う。

### 4. 実行する役 `lib/noah-hands-dispatch.ts`

- `createProposalDispatchExecutor({ store, cipher, hasDevice })`。生きている端末が無い本人には、`prepare` の中で `earn.proposal.send` の行を Agent の文に出さない。それでも来た時は `{ state: 'failed', summary: '本人のパソコンがつながっていません。' }` を返す（`failed` の募集には、もう出せない。だから先に文から外す）。
- 渡す中身は `{ kind: 'apply', target, message, price, due }` の 5 つで、**この順番**。`target` は `posting` の `coconala_` を外した数字だけ（1〜20 桁。違えば `failed`）。`message` は前後の空白を取る。`toolkits/noah-coconala/jobs.mjs` の `actionInput('apply', …)` が返す形と同じ。あの file は Node の部品を使うので、サーバーからは呼ばない。形が同じ事は、試験の中で両方を作って比べる。
- `payload_sha256` は、その 5 つの `JSON.stringify` の SHA-256。
- 暗号は `noahSnsCipher(NOAH_HANDS_KEY, 'noah-hand-dispatch-v1')`。`aad` は `dispatch:<callId>`。鍵が無ければ、この役をつながない（今と同じ `unbound`）。
- `expires_at` は 6 時間後（候補）。

### 5. 端末の口 `app/api/noah/hands/device/route.ts`

`POST` だけ。`Authorization: Bearer <鍵>`。鍵の SHA-256 で端末を探す。無い・取り消し済みは同じ 401。Cookie は読まない。body は 4,000 byte まで。

| `action` | する事 |
| --- | --- |
| `take` | 自分の `taken` で `lease_until` の内の行があれば、それをもう一度返す。無ければ、いちばん古い `waiting` を 1 つ。渡す前に、`noah_hand_calls` が `claimed`・委任状が生きている・4 つの範囲にブレーキが無い事を、**`taken` にする同じ 1 つの UPDATE 文**で確かめる。合わない行は `expired`（call は `failed`）。`lease_until` は 10 分後。返事は `{ job: null }` か `{ job: { callId, action, sha256 } }`（`action` は上の 5 つ） |
| `report` | `callId`・`result`（`sent`・`failed`・`unknown`）。自分が取った行だけ。`settle` → 行を `done` → 続けて任せるに出来事を入れる。2 回目は、同じ結果なら 200、違えば 409 |

- 出来事: `noahStandingService().enqueue({ source: 'work_returned', eventKey: \`${handEventKey(runId, seq)}:done\`, … })`。
- `failed`・`unknown` の時は、`act` の後ろにある「続いたらブレーキ」と同じ事をする。その部分を関数に出して、2 か所から呼ぶ（写さない）。
- 合図（`tick/route.ts`）: 期限を過ぎた `waiting` → `expired`・call は `failed`。`lease_until` から 30 分過ぎた `taken` → `expired`・call は `unknown`。

### 6. 端末を足す・外す（`/api/noah/hands` の POST）

`device.add`（`name`。返事で鍵を 1 回だけ出す。32 byte の乱数。前の端末は取り消す）、`device.revoke`（`deviceId`。`waiting` は全部 `expired`）。GET に `device: null | { id, name, lastSeenAt }` を足す。

### 7. Eve が手を提案する

- `lib/eve-chat.ts` の `EveChatPlan` に `hands?: HandName[]` を足し、`parseEveChatReply` は `designHands` で確かめ、通らない時は `hands` を捨てる（計画は残す）。`evePlanDraft` で設計へ渡す。`lib/eve-personal-build.ts` は、もう `hands` を読む。
- 手を足すのは、`NOAH_HANDS` が開いていて、最後の利用者の文に「仕事」「案件」「応募」「受注」のどれかと、「取って」「探して」「応募して」「稼」のどれかがある時だけ。文の一致で足す手は `earn.sources.read` と `earn.proposal.send`。
- 相談の画面の設計案に「この Agent が持つ手」を出す。文は `NOAH_HAND_LEDGER` の `label` と `summary`。

### 8. 画面（`components/noah-hands.tsx`）

- 「このパソコンで応募を送る」の節: 端末が無い時「パソコンを 1 台つなぐ」、鍵は 1 回だけ見せる、つなぐ命令 1 行（351 の `node toolkits/noah-coconala/dove.mjs --setup`）、最後に見えた時刻、「外す」。
- Dove の札（`earn.proposal.send` を持つ Agent だけ）: 今日出した数と上限・待っている数・結果が分からない数・「全部止める」（委任状を止める）。受注の数は、読み戻す手がまだ無いので出さない。`—` ではなく「まだ数えていません」。

## 試験（`tests/noah-hands-dispatch.test.mjs`。`tests/fixtures/noah/hands.mjs` を使う）

1. 注意に同意していない委任状 → `rule_silent` で、箱に 0 行。同意 → 1 行・call は `claimed`。
2. 次の回が来ても、待っている call は `claimed` のまま。
3. `take` を同時に 2 回 → 同じ端末に同じ行。別の端末 → 401 か `null`。
4. 渡す前に委任状を止める → `take` は `null`・call は `failed`。ブレーキでも同じ。
5. `report` の 2 回目が違う結果 → 409。
6. 6 時間 → `failed`。取った後に連絡なし → `unknown`。どちらも送り直さない。
7. 表・ログに、提案文・鍵が平文で無い。
8. 設定が閉じている時: 口は 404、Eve の計画に `hands` が無い、画面の差分 0。
9. 読む手が、今までどおり通る。名乗る手が、今までどおり止まる。

## 合格の条件

門を通らない応募が箱に入った件数 0。同じ募集への 2 回目 0。取り止めの後に渡した件数 0。実在の売り場への送信 0（この票に、送る code は無い）。`npm run verify` で新しく落ちた試験 0。

## 切り替え

`NOAH_DOVE=on`（箱・端末の口・Eve の提案。既定は閉）と `NOAH_HANDS_KEY`。`NOAH_HANDS` と `NOAH_STANDING` も要る。`.env.example` に空で足す。開けるのは本人。

## 記録

`CHANGELOG.md`・`docs/services/noah-dove.md`（新しく書く）・`docs/services/noah-hands.md` の 4 章・索引（296 の行に「350・351 へ分けた」）・年表の Dove の点。
