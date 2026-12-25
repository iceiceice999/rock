# Noah の任せ方（種類ごとに、たずねる・知らせる・任せる）
- 本人が言う一言: 「銀行口座には絶対通知がいるとかいう人もおるやろうし、別にいらんわ…100% そっちでやってくれ、みたいな。…こっちパソコンでオンにするかオフにするか」（2026-12-14 の音声メモ #12）。設計: `docs/noah/memo-20261214-design.md` の 6 章（中身はこの文書へ移した）。作業票 298（設計書の 12 章。最初は 293 と呼んでいた）。
- Goal（Eveが作る）: Eve は作らない。Noah の共通の門。目的＝Agent が本人の代わりに何かをする前に、種類ごとに本人が決めた段で止める・知らせる・進める / 入力＝種類・送り先の名前・項目の種類・額 / 期待成果＝`deny`・`ask`・`tell`・`trust` のどれか 1 つと、要る時だけ行 1 つ / 予算上限＝`money_out` の 1 回の上限額 / 要る権限＝本人のサインイン。
- Eveがつなぐもの: なし。門と委任状（[Dove と登録エージェント](../noah/dove-and-registration-20261214.md) の 6.2・6.3。Dove の作業票 293）の後ろで読まれる本人の好み。今ある「接続ごとの任せる範囲」（`lib/noah-profile-store.ts` の `validateGrant`・`authorize`）を読むだけ（書かない・動きを変えない）。知らせは今ある `lib/noah-push.ts` の `notifyOwner`。
- AMCの工程:
  1. 純関数 `lib/noah-trust.ts`: 種類の表・`noahTrustDecide`・確かめの関数（下の表と「決め方」）。
  2. 表 `drizzle/0090_noah_trust.sql`（`drizzle/` と `drizzle-main/` の両方。足すだけ）: `noah_trust_settings`（主キー owner_id・category）と `noah_trust_requests`（（owner_id, action_key）は 1 つだけ）。
  3. 保存 `lib/noah-trust-store.ts`、入口と内部の関数 `lib/noah-trust-api.ts`、組み立て `lib/noah-trust-server.ts`、入口 `app/api/noah/trust/route.ts`。
  4. 画面 `components/noah-trust-settings.tsx`（操作の設定 `app/noah/preferences/page.tsx` の中の節「任せ方」）。
- 切り替え: `NOAH_TRUST=on`（既定は閉。開けるのは本人）。閉じている時、GET は `{ open: false }`、POST は 404、`request` は種類 `work` に `trust`、ほかに `ask`（`via: 'screen-only'`）を返し、行を書かない。呼んだ側は、画面の「進める」を本人が押した事を許可として扱う。

## 種類と段（既定と床は候補。変えるのは本人）

| 符号 | 種類 | 例 | 既定 | 床 |
| --- | --- | --- | --- | --- |
| `money_out` | お金を払う・送る | 購入・広告費・送金 | たずねる | 知らせる。任せる時は 1 回の上限額が要る |
| `payout_account` | 受け取り口座を出す・変える | 報酬の受け取り口座の登録 | 知らせる | 知らせる |
| `identity` | 身分証・本人確認の書類を出す | 身分証の画像の提出 | 知らせる | 知らせる |
| `personal` | 名前・住所・電話・メールを出す | 会員登録の欄 | 任せる | なし |
| `signup` | 新しいサービスに登録する・規約に同意する | 仕事のサイトへの登録 | 知らせる | なし |
| `send` | 応募・返信・納品を送る | 案件への応募 | 任せる | なし |
| `publish` | 人に見える所へ出す | 記事・投稿・出品 | 知らせる | なし |
| `work` | 下ごしらえ | 調べる・下書き・加工 | 任せる | なし |

既定は、11-18 の決定（「完全自動化する」。送信は自動を初期値）に合わせて、待たずに進める段に寄せてある（設計書 2 章 K7）。既定でたずねるのは、支払いだけ。床を置く理由: 口座・身分証・支払いは、他人に乗っ取られた時に被害が大きい。「知らせる」は待たせないので、速さは変わらない。

委任状との関係（設計書 2 章 K6）: 委任状は「どの Agent に・どの手を・どの相手に・何回まで・いつまで」を本人が 1 回で決める物。任せ方は、その範囲の中で「この種類の時は、聞いてほしい・知らせてほしい・黙って進めてほしい」という本人の好み。門は、委任状を見た後に任せ方を読む。任せ方は、委任状が無い動きを通す力を持たない（`trust` は「委任状が通した動きを、待たずに黙って進めてよい」という意味だけ）。

段: たずねる `ask`（進める前に聞き、答えを待つ）・知らせる `tell`（待たずに進め、行を書いて知らせる）・任せる `trust`（待たずに進める。知らせない。行も書かない）。

決め方（`noahTrustDecide`）: 次の中でいちばん厳しい段を返す。① 本人の段（無ければ既定） ② 種類の床 ③ 接続ごとの任せる範囲（`deny` は実行しない、`confirm` はたずねる、`allow` は制限なし） ④ `money_out` で上限額がある時、額が上限を超える（または額が分からない）なら、たずねる。接続ごとの「任せない」は、種類の「任せる」より強い。

## 入口（ほかの仕組みが使う形）

- サーバーの中から: `import { noahTrustService } from '@/lib/noah-trust-server'` → `const trust = noahTrustService()`。
- 門の呼び方（門の 3 番。門はまだコードが無い）: 委任状が動きを通した後だけ、`trust.request(owner, {...})` を呼ぶ。`deny` → 進めない。`trust` → 進める。`tell` → 進める（行と知らせは、この関数が済ませる）。`ask` で `request` がある → 待つ。`request.state === 'approved'` になったら `trust.consume(owner, request.id)` が真の時だけ 1 回進める。`ask` で `via: 'screen-only'`（閉じている時）→ 今の画面の「進める」を本人が押すまで待つ。委任状が通さなかった動きでは呼ばない（呼んでも、通す力は無い）。
- `trust.request(owner, { category, source, sourceRef, actionKey, target, items?, amountMinor?, currency?, connection? })` → `{ decision: 'trust' }`・`{ decision: 'tell', request }`・`{ decision: 'ask', request }`・`{ decision: 'ask', via: 'screen-only' }`（閉じている時）・`{ decision: 'deny', reason: 'delegation' | 'denied' | 'expired' | 'used', request? }`。`connection` は `{ target, action, digest }`（`authorize` と同じ 3 つ）。同じ `actionKey` の 2 回目は、前の行の答えを返す（行も知らせも増えない）。`request.state === 'approved'` の時だけ、次へ。
- `trust.consume(owner, requestId)` → `approved` を `used` にして `true`。2 回目・期限の後・他人の行・閉じている時は `false`。`true` の時だけ動きを 1 回進める。
- `trust.tick()`（`/api/noah/automation/tick` が呼ぶ）: 前の日（UTC）に「知らせる」が 20 件を超えた人へ、「ほか n 件」を 1 回。
- HTTP `GET /api/noah/trust` → `{ open: true, ownerScope, categories: [{ category, level, defaultLevel, floor, trustNeedsCap, capMinor, revision }], waiting: [...], recent: [...] }`（`recent` は新しい順に 20 件）。閉じている時は `{ open: false }`。
- HTTP `POST /api/noah/trust`（同じ Noah から・`OWNER_SCOPE_HEADER`・JSON・4 KiB まで・知らない鍵は 400）: `{ action: 'set', category, level, capMinor?, revision }`（行が無い時の版は 0。床より低い段は 400。版が違うと 409）。`{ action: 'decide', requestId, answer: 'approve' | 'deny', via: 'screen' | 'device' | 'push', revision }`（他人の id は 404。待ちでない・期限切れ・版違いは 409）。返事は GET と同じ形。

- Jevの合格条件（試験: `tests/noah-trust.test.mjs`・`tests/noah-trust-api.test.mjs`・`tests/noah-trust-ui.test.mjs`）:
  - 床より低い段の保存 0 件（入口で 400、表の CHECK でも断る。真）。
  - `ask` の動きが、許可の前に実行へ進んだ件数 0。やめた後・期限切れの後に進んだ件数 0（`consume` が偽。真）。
  - 同じ許可を 2 回使えた件数 0（真）。
  - `tell` の動きが、行を書かずに進んだ件数 0（表が無い時は 503 で止まる。知らせが失敗しても行は残る。真）。
  - 上限額を超えた支払いが、たずねずに進んだ件数 0（真）。
  - 接続ごとの「任せない」を、種類の「任せる」が上書きした件数 0（範囲を読めない時も進めない。真）。
  - 他人の待ちを読めた・答えられた件数 0（無い物と同じ 404。真）。
  - 表と知らせに、値そのものが入った件数 0（メールの形・6 桁以上の数字・知らない項目名は 400。push の source は行の id だけ。真）。
  - 切り替えが閉じている時、今ある登録・自動入力・続けて任せるの動きの差分 0（自動入力と続けて任せるは、任せ方を呼ばない。登録は、預けた番号を入れる所だけが段を読み、閉じている間は「たずねる」と読む。閉じた入口は D1 に触らない。真）。
- 出力先: スマホ・PC の Noah の「操作の設定」の節「任せ方」。待ちの一覧と「許可する」「やめる」、8 行の 3 つの段、上限額の欄。閉じている時は何も出さない。6 つの言葉。
- Wallet: なし（お金を動かさない。上限額は門の数だけ）。
- hardware profile依存: phone でも可。端末（作業票 301）は、許可を出すだけ（`via: 'device'`）。
- 失敗時: 本人の答えを待つ物は、24 時間（`NOAH_TRUST_WAIT_MS`。候補）で `expired`。呼んだ側は進めず、新しい `actionKey` で聞き直す。
- 記録: `noah_trust_requests`（種類・送り先の名前・項目の種類・額・いつ・どこで答えたか・使ったか）。値そのものは入れない。

## 自分で決めた事（作業票 298 の実装）

- `money_out` の「任せる」は、上限額がある時だけ保存できる。決め方では床（知らせる）が効くので、上限の中でも知らせは必ず届く（行を書く）。上限を超える・額が分からない時は、たずねる。
- 許可も、待ちと同じ期限（作ってから 24 時間）の後は使えない。
- 接続ごとの任せる範囲が読めない時（鍵が無い・保存が読めない）は `deny`。今の `authorize` が 503 で止めるのと同じ考え（止めを飛ばさない）。
- push は今ある道のまま、中身の無い合図。記録に残るのは source（`noah-trust:<行の id>`、まとめは `noah-trust:more:<日>:<n>`）だけ。「種類: 送り先」の文は `noahTrustNoticeText` が作り、画面の待ちの一覧に出す。合図の文そのものを端末に出す道は、今の push には無い（つながない所）。
- 1 日は UTC の日。まとめは次の日の tick で 1 回（同じ source は push の側で 2 回目を送らない）。tick が丸 1 日動かなかった日のまとめは送らない。

## 今回つなぐ所・つながない所

- つないだ: 入口・保存・画面・知らせの合図・接続ごとの任せる範囲の読み取り・tick・ほかの仕組みが呼ぶ受け口（`request`・`consume`）。
- 門へのつなぎ: Dove の設計書の門（Dove の作業票 293。まだコードが無い）が、門の 3 番で `request` を呼ぶ。この作業票では、受け口と、上の「門の呼び方」までを作った。Dove・報酬の側には、ここではつないでいない。
- 次につなぐ: 端末の許可（作業票 301）は、`decide`（`via: 'device'`）と GET の `waiting` を使う。
- 登録 Agent（2026-12-25 につないだ。R-noah-registration-agent-07、W-noah-registration-agent-3・9）: 預けた番号（[投函口の箱](noah-identity-seal.md)）を登録先の欄に入れる所だけは、任せ方の「身分証」の段に従う。段が「知らせる」以上なら、聞かずに入れ、入れる前に知らせの行を残す。行を残せない時は、聞かずには入れない。「たずねる」の時は、本人が登録の画面で選んだ時だけ入れる。`NOAH_TRUST` が閉じている時・段を読めない時は、「たずねる」と読む（仮の決め）。段は、送る直前にもう 1 回読む（`lib/noah-registration-profile.ts`・`lib/noah-registration-server.ts`）。登録のほかの項目は、任せ方を見ず、今までどおり、接続ごとの任せる範囲と同意で決まる。
- つながない（次の作業票。本人の答えの後）: どこでも自動入力の「重要な項目（口座・パスポート）は毎回、本人に確かめる」。今ある合格条件を変える話なので、設計書 2 章 K4 のとおり、本人の答え（設計書 13 章の問い 5）の後にする。それまで、今のまま動く。

## まだ決まっていない事

- 問い 5: 口座・身分証・支払いは「知らせる」より下げられない床でよいか。自動入力の「毎回確かめる」も、任せ方に従う形へ変えるか（今の作り: 床を置く。登録 Agent は、預けた番号を入れる所だけ「身分証」の段に従う。自動入力は今のまま）。
- 本番 D1 へは、まだ当てていない（`AGENTS.md` §6 の手順で当てる）。`NOAH_TRUST` は閉じたまま。
