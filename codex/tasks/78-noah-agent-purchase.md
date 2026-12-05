# 78 Agent の売り買い（試用・つながってから払う・直した版の権利）

設計: docs/noah-agent-market-design.md §4.8、docs/services/noah-agent-purchase.md。先に 96・74。

## 最初に確かめること

自社アキラ決済の sandbox で、受取先登録 → 仮売上 → 接続確認 → 確定の順を300円Agentで通す。接続失敗は仮売上の取消を確認する。

## やること

1. `/api/noah/launch` の公開一覧に、有料の公開版を出す。主ボタンは接続計画の entitlement の段から決める。
2. 販売条件に `trialRuns` と `updates` を足す。既存の条件は `trialRuns=0`・`updates=this_version` として読む。migration は drizzle/ に置き、本番へは適用しない。
3. 利用権の判定を、`updates=family` の注文が同じ系列の審査済みの新しい版にも効くようにする（`authorizedNoahRelease`）。
4. 仮売上 → 接続の確認 → 確定、または取消。同じ注文 ID で冪等。
5. 本人の同意の上で支払い方法を Stripe に保存し、2 回目から 1 タップにする。
6. 作者の受取先の登録を、価格を 1 円以上にした時だけ求める。

## 変えないもの

- 手数料率（`lib/sky-marketplace-policy.ts`）、最低価格、JPY、返金と紛争の処理、test / live の分離。
- 価格・宛先・手数料はサーバーが決める。戻り URL で支払い済みにしない。
- 提供者サーバー型の有料 Agent は、task 82 の利用権の受け渡しが入るまで売らない。

## 合格条件

- 接続の確認が通らない注文は確定されない。通った注文だけ確定され、分配の額が既存の計算と一致する（差 0）。
- 更新を含む条件で買った本人が、直した版を追加の支払い無しで使える。この版のみの条件では使えない。
- 返金の後、全部の版で新しい実行が拒否される。
- tests/noah-agent-purchase.test.mjs、`npm run billing:check`、`npm run typecheck`。

## 2026-12-05 アキラ決済の名称と300円の試験

- **合格した範囲。** ローカルのNoahホームに、審査済みデータを使ってテスト専用の文字整形Agentを掲載。Chromeの390px・1280pxで同じカードから利用条件を開き、「アキラ決済で購入する」と300円を確認。模擬Stripeの署名通知を実装済みの決済ハンドラで検証し、購入履歴・MCP URLコピー・接続画面への遷移まで確認。300円の注文で既存の手数料30円と作者分270円を確認した。
- **接続の範囲。** 隔離したMCPテストAgentは未購入時の呼び出しを拒否し、購入後に試験用クライアントから握手・道具一覧・文字整形を実行。権利を提供元へ渡してNoah内からそのまま接続する機能は未受入。テスト用Agentの接続判定を製品の購入権受け渡しの証拠にしない。
- **Stripeの実サンドボックス。** テストモードを確認してConnectをテスト環境で有効化した後、現行の受取先作成 `POST /v1/accounts` がこのサンドボックスで拒否され、StripeはAccounts v2を案内した。このため実Stripe Checkoutでの300円の支払い、実Webhook、実分配は未受入。
- **残り。** Accounts v2での受取先登録と準備状況の確認、実サンドボックスのホスト型CheckoutとWebhook、購入者の利用権を接続先へ渡す経路。task 78の仮売上→接続確認→確定も今回の試験範囲外。
- **検証の再開。** `node --experimental-strip-types --test tests/sky-commerce.test.mjs tests/noah-marketplace-unified.test.mjs`。ブラウザの証拠は作業時のGit外ディレクトリ `work/akira` に保存。テスト出品と注文はローカルの一時DBを使った。

### 接続後確定の実装と検証

- Accounts v2の受取先作成、審査済みMCP版への署名済み利用権、仮売上→MCP接続→確定・取消を実装した。
- Chromeの390px・1280pxで、ローカルNoahホームの文字整形Agent、300円、購入履歴の「Agentに自動接続し、決済を確定しました」を確認。模擬決済で、接続の3リクエスト中は注文が未確定で、接続が成功した後に300円が確定。実際に動かしたローカルMCP Agentが文字整形を返した。テストでは接続失敗時の取消と、他人・未購入・返金済みの実行拒否も確認した。
- 実Stripeサンドボックスでv2受取先の作成とStripe登録画面の表示を確認。テスト受取先の登録が未完了で分配権限が有効にならず、300円の実Checkout作成は `insufficient_capabilities_for_transfer`。実決済・実分配は登録完了後に受入する。
- 検証コマンドは `node --experimental-strip-types --test tests/sky-stripe.test.mjs tests/sky-commerce.test.mjs tests/noah-marketplace-unified.test.mjs` と `npm run typecheck`、`npm run lint:product`、`npm run billing:check`、`npm run sky:check`。


### 自社アキラ決済への切り替え

- ローカルのテスト台帳とChromeで、テスト用受取先の登録、390px・1280pxのNoahホームから文字整形Agentの300円表示、購入とMCP自動接続後の確定を確認。確定前の台帳は未確定。確定後に購入権で文字整形を実行し、手数料30円・作者分270円を照合した。
- API試験では二重確定の防止、他人の注文へのアクセス拒否、接続失敗の取消、期限切れ、返金後の実行拒否、Stripeテスト注文との分離を確認。実資金の決済・出金は未受入。
- `npm run verify` は最新mainの `components/noah-shell.tsx` とWebセキュリティ検証記録のハッシュ不一致で停止。本変更の親と候補で当該ファイルのハッシュは同一。対象のテスト3本は70件合格。

### avoado.siの公開テスト

- 300円の固定Agentに限定したテストモードと、同じWorker内の署名付きMCP接続を追加。公開環境での受入は版と実測を確認して記録する。
- 公開試験の購入APIはNöahのアカウントセッションを使用。ローカルのAPI試験でパスワードログインした本人の300円注文が接続後に確定し、外部のサインイン情報だけの購入と他人の注文照会は拒否されることを検証。対象61件合格。
- 次の本人指示により公開テストをNöah用eSIMの本人照合へ切り替え、専用ログインページは410。avoado.siの回線照合設定は未接続。
