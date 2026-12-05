# 151 Noah — 小さな道具を売り始める準備

本人の言葉（2026-12-03）: 「２ドルとかでも購入ハードル低くて必要な機能だったら思考〇で買ってくれる」「需要を調べて…考えるエージェントとその他多数のそれを作るエージェント」。2026-12-04 に本人が判断を Claude に任せ、Claude が置き場所・決済・鍵の形を決めて作った（[仕様書の 9 章](../../docs/services/eve-small-tools.md)、[決めた事の記録](../../docs/noah/decisions-delegated-20261204.md) の 2 章）。

## 今の状態（2026-12-04）

- 今作れる道具は 10 本。会社のサイトの `/tools` に並ぶ（main へのマージと公開の後）。
- 売る設定（`SMALL_TOOLS_*` の 9 個）がそろうまでは売らない。Web の道具は無料で動く。
- 公開・売上・ストアの審査は、まだ無い。需要の数（月の検索数・ストアの利用者の数）は、1 つも測っていない。

## 人がやる事（Codex と Claude はやらない。AGENTS.md §6）

1. Stripe で、月額の商品と価格を作る。支払いリンクを作り、支払いの後の行き先を `https://<サイト>/tools/thanks?session_id={CHECKOUT_SESSION_ID}` にする。
2. Stripe で、制限つきの鍵を作る（定期課金と Checkout Session の読み取りだけ）。
3. 販売者の表示（名前・問い合わせ先・特定商取引法にもとづく表示の本文）を決める。
4. 本番の実行環境に、`SMALL_TOOLS_*` の 9 個を入れる（[仕様書の 9.3 章](../../docs/services/eve-small-tools.md)の表）。
5. Chrome ウェブストアと Edge アドオンに、開発者として登録する。審査への提出を押す。

## Codex がやる事

1. 人が 4 まで終えた後、本番で `node --experimental-strip-types scripts/noah-small-tools.mjs site-check --base=https://<サイト>` を回す。「売る設定がある時」の項目は、ブラウザの中で答えを差し替えるので、本番の Stripe は呼ばない。結果を PR に書く。
2. 拡張機能の売る版を作る（`build --mode=release --checkout=https://<サイト>/tools/buy --verify=https://<サイト>/api/tools/license --legal=https://<サイト>/tools/legal`）。最初の 1 本は、文字数カウント。
3. ストアに出す画面の写真（1280×800）と説明を、道具ごとにそろえる。料金・権限の理由・プライバシーが書いてある事を、作る役の点検で確かめる。
4. 需要の数を入れる。出どころと確かめた日が付く数だけを、考える役に渡す（`eveThinkTools` の `signals`）。出どころの無い数は入れない。
5. 作る役（`eve-part:small-tool-builder`）を、Eve の部品の登録簿と Jev の確かめの記録に入れる。先に、確かめの見本の仕事を 1 つ決める（例: 「文字数カウントを作り、Chromium の確かめに通す」）。
6. 次の中身を、点の高い順に作る（`plan` の出力）。1 本ごとに、単体の試験と Chromium の確かめを足す。部品を足したら `sources --write` で写しを作り直す。

## 完了条件

- 本番の `site-check` が、不合格 0。
- 売る版の点検（作る役）が 0 件。売る版に、サイトを読む権限・外のコード・試験用の切り替えが無い。
- 公開した道具ごとに、公開の日・ストアの URL・審査の結果を CHANGELOG に書く。証拠の無い「公開」「売上」は書かない。

## やらない事

- 保存の道具（動画・音声・有料の物）。同じ中身の名前違い。中身の無い入口のページの大量生産（仕様書の 3 章）。
- サーバーや AI が要る道具（決めた事の記録の 2 章の問 8）。
- 値段を決める事（AGENTS.md §3。候補は月 300 円・US$2）。

## 2026-12-05 本番503の切り分け

- 入力のないライセンス受取は400（修正 `9e9099f363`）。本番のSites環境設定には `SMALL_TOOLS_STRIPE_KEY`、`SMALL_TOOLS_STRIPE_PRICES`、`SMALL_TOOLS_LICENSE_SECRET` が未登録。正しいセッションのライセンス発行には3項目が必要。
- Sky決済の未知の操作は404、未対応のメソッドは405。発売前の表示は `configured: false` を維持する。実決済には未登録の `SKY_STRIPE_WEBHOOK_SECRET` が必要。
- ローカル検証は `node --experimental-strip-types --test tests/noah-tool-license.test.mjs tests/sky-commerce.test.mjs`、`npm run sky:check`、`npm run billing:check`。模擬Stripeで検証し、実決済・返金の検証は未実施。

公開版342（Sitesソース `7e61fcbfa8193739f3f444b446bf1e4bbae82f26`）は、公開に使ったGitHub main `dbb83ba108` と同じツリー `b32062cec6c0ef320fdc33f58eb0fa66f0fb5af2`。avoado.siで、決済IDなし・不正なIDのライセンス受取と、鍵なしの照合がHTTP 400を返すことを確認した。

`npm run release:check` で現行ソースとWebセキュリティ検証記録の一致を確認した。`npm run web:security:check -- https://avoado.si` はPASS。対象はヘッダー8種、転送、マニフェスト、Service Worker、静的ファイル。ライセンスの関連テスト5件、型チェック、Lint、本番ビルドが通過した。
