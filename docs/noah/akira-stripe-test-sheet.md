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
4. 運営（審査者）で、`line.add` を使い、その人に 1,000 円の `cloud_usage` の行を足す。明細が 1 枚できる。
5. 運営で `collect.due` を押す。明細が「入金」になる。Stripe のダッシュボードの「支払い」に、1,000 円が 1 件ある。
6. カードが通らない時: 支払い方法を、テストのカード `4000 0000 0000 0341`（登録はできるが、請求で断られる）で登録し直し、4・5 をする。明細が「支払いの期限待ち」（`past_due`）になる。
7. 利用者の画面で「今すぐ払う」を押し、`4242` のカードで払う。戻ると、明細が「入金」になる。
8. 運営で `refund`（行の番号と理由）を押す。Stripe の「支払い」に、返金が 1 件ある。審査者の `?audit=1` の J1〜J11 が全部 0。
9. Stripe の「Webhook」の送り先の画面で、送った通知が全部 200 である事を見る。

うまくいかない時に見る所:

- 「決済の接続設定が完了していません」: 鍵の値が `sk_test_`（か `rk_test_`）で始まっていない。`SKY_PAYMENT_ORIGIN` が https でない。
- 通知が 400: `NOAH_AKIRA_STRIPE_WEBHOOK_SECRET` が、送り先の署名の鍵と違う。
- 明細が「確認中」（`collecting`）のまま: 運営で `collect.due` を押すと、番号で読み直す。Stripe の実費（`balance_transaction.fee`）が、まだ出ていない時がある。

## 結果を書く所

確かめた日と、上の 1〜9 のうち通った番号を、`CHANGELOG.md` の先頭に 1 行で書く。
