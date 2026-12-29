# Eve の料金比較で使う専用ブラウザ

Eve の Web 側は、接続設定のない状態でも公開ページの HTML またはテキストを読み取れる。通常は [読取処理](../../lib/eve-work-reader.ts) が Cloudflare Workers の HTMLRewriter でスクリプト・非表示属性・取り消し価格等を除き、料金欄を取り出す。別のスタイルシートを適用した見た目までは判定しない。

専用ブラウザを設定すると、同じ URL の読取をこの Worker が引き受ける。Worker が取得した HTML を通信禁止の Chromium で開き、ページ内のスタイルを反映した本文を返す。ページの JavaScript は無効で、外部のスタイルや画像を追加で取得しない。ログインや JavaScript の実行が必要な価格は確認できない。ブラウザ側で失敗した時に別の経路から再取得することはない。

## 接続手順

1. 運営の Cloudflare アカウントで Browser Run の利用枠を確認する。ルートで `npm ci --prefix services/eve-work-browser` を実行し、`npx wrangler deploy --config services/eve-work-browser/wrangler.jsonc` で専用 Worker を配備する。
2. この用途だけのランダムな鍵を32バイト以上生成し、`npx wrangler secret put EVE_WORK_BROWSER_KEY --config services/eve-work-browser/wrangler.jsonc` の標準入力から登録する。登録作業用ブラウザの鍵・URLを流用しない。
3. Sites の Eve に同じ秘密値を `EVE_WORK_BROWSER_KEY` として設定し、`EVE_WORK_BROWSER_URL` には `https://eve-work-browser.<アカウントのサブドメイン>.workers.dev` を指定する。どちらも未設定にすると、以後の読取は Web 側の静的読取になる。片方だけ設定した場合は処理を止める。

## 受け渡しと制限

- Web が署名して `POST /v1/read` に渡すのは、本人が選んだ公開 HTTPS URL 一つ。時刻と署名を30秒の範囲で検証する。前回の金額、表全体、認証情報を渡さない。
- 数字のアドレス、内部用の名前、認証付き URL、ポート指定、クエリ、フラグメントを拒否する。外向きの GET は1回、転送の追従は0回。[配備済み Workers の外向き fetch](https://developers.cloudflare.com/workers/runtime-apis/fetch/#outbound-fetch-ip-protections) が実際の接続時に非公開 IP を拒否する。ローカルの模擬環境では外部に公開しない。
- UTF-8 の本文を展開後1 MiB、抽出結果を65,536文字に制限。取得は8秒、専用 Worker は全体17秒で中止を要求する。Web の待機上限は20秒。ブラウザは処理ごとに終了し、接続喪失時に備えて無操作期限を10秒に設定する。
- [Browser Run の接続制限](https://developers.cloudflare.com/browser-run/features/guardrails/#block-all-web-requests) は許可先0件。閲覧の根拠に使うテキストだけを Web 側に返す。遠隔操作・登録・送信・画面保存の入口は持たない。
