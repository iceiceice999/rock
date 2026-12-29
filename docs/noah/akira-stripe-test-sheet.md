# アキラ決済: Stripe のテスト環境で確かめる紙（task 213）

作成: 2026-12-11。読む人: 本人（ノエル）か、Mac の Codex。**鍵の値は、この紙にも、チャットにも、書かないでください。**

この紙は、後払いの集金を、Stripe のテスト環境（お金が動かない環境）で一周する手順です。作業した環境には Stripe の鍵が無かったので、ここまでは「偽の決済会社」の試験（`tests/noah-akira-collect.test.mjs`）でだけ確かめています。

## 準備

1. Stripe のダッシュボードを開き、右上を「テスト環境」にする。
2. 「開発者 → API キー」で、`sk_test_` で始まる鍵を作る。値は、Cloudflare の環境の値 `SKY_STRIPE_SECRET_KEY` にだけ入れる。
3. 「開発者 → Webhook」で、送り先を足す。URL は `https://<テストの場所>/api/noah/akira/webhook`。イベントは `checkout.session.completed`・`checkout.session.expired`・`payment_intent.succeeded`・`payment_intent.payment_failed`・`charge.dispute.created`・`charge.dispute.closed`。
4. 送り先の「署名の鍵」（`whsec_` で始まる）を、環境の値 `NOAH_AKIRA_STRIPE_WEBHOOK_SECRET` に入れる。
5. 環境の値 `NOAH_AKIRA=on`・`SKY_PAYMENTS_MODE=test`・`SKY_PAYMENT_ORIGIN=<テストの場所の https の URL>` を入れる。`NOAH_AKIRA_LIVE` は入れない。
6. 本番の D1 ではなく、テストの D1 に、アキラ決済の表（migration）を当てる。

期待する見え方: `GET /api/noah/akira` が `{ "open": true, "realm": "test", ... }` を返す。うまくいかない時は、審査者で `GET /api/noah/akira?audit=1` を開き、`ready` が false なら表が無い。

## 一周

1. Noah にサインインし、お金の画面で「支払い方法を登録」を押す。月の上限に 3,000 円を入れ、同意して進む。
2. Stripe の画面で、テストのカード `4242 4242 4242 4242`（期限は未来の日付、3 桁は何でもよい）を入れる。
3. Noah に戻る。お金の画面に「Visa 4242」と出る。
4. 運営（審査者）で、`line.add` を使い、その人に 1,000 円の `agent_usage` の行を足す。`creatorOwnerId` に作った人（払う人と別のテストのアカウント）、`agentRef` にその Agent の番号を入れる。明細が 1 枚できる。`cloud_usage` は、2026-12-21 の決定で使わないので 409 になる。
5. 運営で `collect.due` を押す。明細が「入金」になる。Stripe のダッシュボードの「支払い」に、1,000 円が 1 件ある。
6. カードが通らない時: 支払い方法を、テストのカード `4000 0000 0000 0341`（登録はできるが、請求で断られる）で登録し直し、4・5 をする。明細が「支払いの期限待ち」（`past_due`）になる。
7. 利用者の画面で「今すぐ払う」を押し、`4242` のカードで払う。戻ると、明細が「入金」になる。
8. 運営で `refund`（行の番号と理由）を押す。Stripe の「支払い」に、返金が 1 件ある。審査者の `?audit=1` の J1〜J11 が全部 0。
9. Stripe の「Webhook」の送り先の画面で、送った通知が全部 200 である事を見る。

うまくいかない時に見る所:

- 「決済の接続設定が完了していません」: 鍵の値が `sk_test_`（か `rk_test_`）で始まっていない。`SKY_PAYMENT_ORIGIN` が https でない。
- 通知が 400: `NOAH_AKIRA_STRIPE_WEBHOOK_SECRET` が、送り先の署名の鍵と違う。
- 明細が「確認中」（`collecting`）のまま: 運営で `collect.due` を押すと、番号で読み直す。Stripe の実費（`balance_transaction.fee`）が、まだ出ていない時がある。

## 銀行振込（task 217 の手順 11）

1. 50,000 円以上の明細（名義の売り買いの手数料など）で、「銀行振込で払う」を押す。Stripe の画面に、振込先（顧客ごとの口座）が出る。
2. Stripe のテスト環境の「振込を試す」で、明細と同じ額を入れる。通知 `checkout.session.async_payment_succeeded` が届き、明細が「支払い済み」になる。
3. もう 1 つの明細で「銀行振込で払う」を押し、振込をしないまま「振込をやめる」を押す。明細が「支払いが必要」に戻る。
4. 多く払った・少なく払った分は、Stripe の「顧客の残高」に残る。Noah の帳簿には、入金になった額だけが入る。

## 払い出し（task 214）

1. 作者のアカウントで、`/noah/sell` から受取先（Stripe の Connect）を登録する。テスト環境の「準備ができた」状態にする。
2. 作者の受け取り残高を作る（買い切りなどで売れた分）。「お金」の画面で、払い出しの条件に同意する。
3. 月が変わった後に、運営の画面の「払い出し」で、終わった月を選び「下書きを見る」→「払い出しを作る」→「一覧を読む」→「送金する」。
4. Stripe の画面の「送金」に、`transfer_group` が `akira-payout:<番号>:1` の送金が 1 件ある事を見る。
5. 月の終わりに、Stripe の請求（Connect の料金）の実額を、運営の画面の「送金の実費」に写す。分担の合計の方が多ければ、差が受け取る人へ戻る。
6. 運営の画面の「突き合わせ」で、合わない数が 0 である事を見る。
7. 会社の Stripe の残高が、送る額より少ないと、送金は断られる（払い出しは「失敗」になり、預かりが戻る）。Stripe の「残高を自動で銀行へ出す」設定（Payouts の schedule）を見て、送金に使う残高が残るようにする。
8. 銀行振込で払う人は、運営の画面の「銀行振込で払う人」で決める。CSV を出して振り込み、「振り込んだ記録を書く」に、振込の番号と、銀行に払った手数料の実額を入れる。

## 買い切り（task 219）

手元の開発の場所だけで試す（`SKY_PAYMENTS_PROVIDER=akira`・`SKY_PAYMENTS_MODE=test`・`SKY_PAYMENT_ORIGIN` は localhost）。`NOAH_AKIRA=on`、`NOAH_AKIRA_RULES={"instantRail":"stripe_card"}`、`SKY_STRIPE_SECRET_KEY` は `sk_test_` の鍵。

1. 残高が 0 円の人で、Agent を買う。Stripe の画面が開く。テストのカードで払うと、Stripe の「支払い」が「未確定（Uncaptured）」になる。
2. 戻った画面（購入履歴）で、Agent へつながると、Stripe の支払いが「成功」に変わり、注文が「購入済み」になる。
3. 残高がある人で買う。買う前の箱に「残高から ○ 円・カードから ○ 円」と出て、Stripe の画面の額が、カードの分だけになる。残高だけで足りる時は、Stripe の画面は開かない。
4. つながらない Agent で買う。Stripe の支払いが「キャンセル」になり、残高が元に戻る。
5. カードの画面を閉じて、1 時間たってから、運営の `collect.due` を押す。注文が期限切れになり、残高が元に戻る。
6. 売り手が返金する。Stripe の返金は、カードの分だけ。残高の分は、残高へ戻る。審査者の `?audit=1` の J16 が 0。

## 結果を書く所

確かめた日と、上の 1〜9 のうち通った番号を、`CHANGELOG.md` の先頭に 1 行で書く。
