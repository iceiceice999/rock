# Eve 月額比較用の隔離 Linux

価格欄の前後1行に試用、前払い、期間限定などの条件があれば、その行の比較を保留する。返金保証の日数だけでは保留しない。呼出元と隔離環境は同じ版の lib/eve-work-compare.ts を使う。

この Worker は、1 回の依頼につき 1 台の使い切りの Cloudflare Container で月額比較だけを実行する。公開ページの取得と本人の認証は呼出元が済ませる。成功・一部完了・比較不能は比較表の中で区別する。計算結果を本人へ返す前に、呼出元が読取記録と照合する。

## データの流れ

1. サーバーから `POST /compare`、`Content-Type: application/json`、`Authorization: Bearer <EVE_WORK_COMPUTE_KEY>` で送る。本文は UTF-8 で最大 1 MiB。認証できない依頼や入力不備では Linux を起動しない。
2. `rows` は会社・プラン・公開 URL・前回の月額（整数円）・税込または税抜の区別を持つ 1〜3 件。`pages` は同じ順の読取記録。1 件の表示テキストは 65,536 文字以内で、時刻は UTC の ISO 形式。取得不能なら空の本文と読取処理が作った `error` を送る。
3. Worker は新しい Durable Object の Linux を `enableInternet: false` で起動する。Node 24 のイメージはダイジェストで固定。計算プログラムは同じコミットの [比較処理](../../lib/eve-work-compare.ts) をビルド時に組み込む。コンテナに渡すのは検査した JSON の標準入力だけ。認証ヘッダー、鍵、Cookie、呼出元が指定するコマンドは渡さない。
4. 正常時は `ComparisonResult` をそのまま JSON で返す。`verified` は照合できた件数、`status` は `completed`、`partial`、`failed` のいずれか。各行の根拠は `rows`、比較表は `csv` に入る。転送・起動・計算に最大 7 秒を使い、残り 1 秒を回収と応答に充てる。8 秒で応答を打ち切る。正常時も失敗時も `destroy()` を呼ぶ。呼出元が切れてもコンテナの親プロセスは起動から 8 秒で終了する。

架空データの例

```json
{
  "rows": [{"company":"A社","plan":"ライト","previous":1000,"tax":"included","url":"https://example.com/price"}],
  "pages": [{"text":"ライト 月額 1,200円（税込）","observedAt":"2026-12-29T03:00:00.000Z"}]
}
```

認証失敗は HTTP 401、入力不正は 400、上限超過は 413、JSON 以外は 415、実行や回収の失敗は 503、期限超過は 504。起動や回収に時間がかかった場合も同じ要求を自動で再実行しない。応答が不明な時は比較成功にしない。本文や計算結果を Worker のログや永続ストレージに書き込まない。

## 配備

Cloudflare Containers が利用できるアカウント、Docker、Node.js とリポジトリの開発依存を使う。計算とイメージ保管には事業者の料金が適用される。対象アカウント・運営予算・実行枠は配備先で管理する。

1. リポジトリのルートで `npm ci` を終え、`services/eve-work-compute` に移動する。以降のコマンドはこのディレクトリで実行する。
2. `npx --yes --package=wrangler@4.166.0 -- wrangler deploy` で専用 Worker を配備する。Wrangler が `node build.mjs` を呼び、Docker のビルド範囲に `container/compute.mjs` を生成する。生成物は Git に入れない。鍵が未設定の間は認証が通らない。
3. `npx --yes --package=wrangler@4.166.0 -- wrangler secret put EVE_WORK_COMPUTE_KEY` で 32 文字以上の専用のランダムな値を設定する。呼出元のサーバーにも同じ値を秘密情報として設定する。画面、URL、設定ファイルには書かない。
4. 呼出元には配備した Worker の HTTPS オリジンを設定する。接続先は `https://eve-work-compute.<アカウントのサブドメイン>.workers.dev`。/compare の応答、外部通信の遮断、終了時の回収を確認してから運営枠を開く。計算処理を変えるときは Sites 側の検収処理と同じ版を使う。

### 配備前の確認

ルートの Wrangler 4.122.0 はこのコンテナ設定を認識できないため、既存の noah-cloud-agents と同じ 4.166.0 を指定する。Docker が使える場所では `npx --yes --package=wrangler@4.166.0 -- wrangler deploy --dry-run` で確認する。Docker がない場合の `--dry-run --containers-rollout none` は Worker と計算プログラムのビルド、設定の確認まで。Linux イメージの作成と起動は検証されない。

## Cloudflare の仕様

隔離環境は [Sandboxes の Linux 実行手順](https://developers.cloudflare.com/sandbox/get-started/) と [Durable Object Container API](https://developers.cloudflare.com/containers/api/durable-object-container/) に従う。ジョブごとの分離と鍵の扱いは [Sandbox security](https://developers.cloudflare.com/sandbox/concepts/security/)、コンテナのビルド設定は [Wrangler の構成](https://developers.cloudflare.com/workers/wrangler/configuration/) を参照。
