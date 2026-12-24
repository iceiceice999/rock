# SORACOM Endorse を eSIM 1 回線で確かめる

**購入・発行・支払方法の登録は本人がします。Codex と Claude はしません。** 回線の状態を変える操作も、試験回線の持ち主が実行します。作業の記録には [記録の表](endorse-live-record.md) を使います。

## 1. この実験で分かること

- E1：試験回線からログインなしで取った Endorse の証明を照合できるか。
- E2：回線を中断すると新しい証明が取れず、再開すると取れるか。
- E3：ローカルの試験用サーバーが、SIM と端末の生の番号を残さずに束ねられるか。

普段の回線のまま Noah の通信だけ自動で切り替えることや、自社ブランドの回線で動くことは別の試験です。

## 2. 買う前に見るもの

1. [導入候補と過去の見積り](noah-pilot-rfq.md)を開きます。
2. [planX2 の料金](https://soracom.jp/services/air/cellular/pricing/price_iot_sim_esim_profile_download/)と[Endorse の料金・無料枠の条件](https://www.soracom.jp/services/endorse/price/)を購入直前に確認します。
3. [eSIM の導入条件](https://docs.soracom.io/en/services/air/esim-profiles)で、端末が対応しているかと、購入後に返金・再導入・端末間移管ができない条件を確認します。

## 3. Arc で購入前に試せる範囲

1. 手元に接続済みの Arc がある場合、[Endorse の接続先](https://docs.soracom.io/en/developers/service-endpoints#soracom-endorse)を開きます。
2. Arc を使う端末で `https://endorse.soracom.io` を開き、`token` が返るかを見ます。
3. 結果を予備確認として扱います。Arc の応答に端末の IMEI が含まれる保証は確認できていません。Arc が未契約の場合は、費用と条件があるためこの段を飛ばします。

## 4. 試験回線とスマホの準備

1. SORACOM コンソールで受付 #40809 の回答を確認します。
2. 料金と発行条件に納得したら、本人が支払方法を登録します。
3. 試験用の planX2 eSIM を1回線だけ発行します。
4. 試験回線を専用グループに入れ、[Endorse のグループ設定](https://users.soracom.io/ja-jp/docs/endorse/validate-token/)で Endorse を有効にします。含める項目は IMSI と IMEI を選びます。
5. Android なら「設定」→「ネットワークとインターネット」→「SIM」から eSIM を追加し、発行画面の QR を読みます。機種ごとの違いは[公式導入案内](https://docs.soracom.io/en/services/air/esim-profiles)を参照します。
6. iPhone なら「設定」→「モバイル通信」→「eSIMを追加」から、発行画面の QR を読みます。「モバイルデータ通信の切替を許可」はオフにします。
7. スマホの Wi-Fi を切り、データ回線に試験用 eSIM を選びます。別の SIM に自動で切り替わらないことを確認します。

## 5. Mac を準備する

1. このリポジトリのルートでターミナルを開きます。
2. `umask 077` を実行し、試験ファイルを Git の外に作ります。トークンと鍵はクラウド同期のない場所に置きます。
3. [公式の公開鍵の手順](https://users.soracom.io/ja-jp/docs/endorse/validate-token/)で示す配布先から、署名ヘッダーの `kid` と一致する公式 PEM を取得します。署名ヘッダーは手元だけで読み、任意の URL や公開 JWT 解析サイトを使いません。
4. 公開鍵を保存したファイルの名前を `ENDORSE_PEM` に入れ、下のコマンドで `SIM_PROOF_PUBLIC_KEYS_JSON` を作ります。ひとつの `kid` と PEM 本文が対応します。
5. 下のコマンドで照合用の秘密値を作ります。eSIM Go 用の値は流用しません。同じ試験中はこの値を維持します。

```sh
export SIM_PROOF_PUBLIC_KEYS_JSON="$(node -e 'const fs=require("node:fs");const p=process.argv[1];process.stdout.write(JSON.stringify({[require("node:path").basename(p)]:fs.readFileSync(p,"utf8")}))' "$ENDORSE_PEM")"
export SIM_PROOF_HASH_SECRET="$(openssl rand -base64 48)"
```

## 6. E1：同じ SIM か確かめる

1. スマホで `https://endorse.soracom.io` を開き、JSON の応答を保存します。
2. AirDrop が使える場合は Mac へ直接渡します。Android では USB など直接渡せる手段を使います。応答をチャットやオンラインサービスへ貼りません。
3. Mac のターミナルで、応答のファイルを `ENDORSE_RESPONSE` に指定し、`node scripts/esim-endorse-live-check.mjs "$ENDORSE_RESPONSE"` を実行します。既定で発行から約10分で期限が切れます。
4. 表示された `simDigestHead` の8文字を控えます。
5. スマホで新しい応答を取り、同じ道具を `--compare` と控えた8文字を付けて実行します。`sameSim: true` を確認します。
6. E1 に `ok` と `sameSim` を記録します。

## 7. E2：中断と再開を確かめる

この planX2 eSIM は中断中も月1.80 USD。状態変更への別料金は料金表にありません。再開後は通信モジュールを再起動します。復旧時間の数値は公式料金表に記載がありません。

1. [SAM の操作名](https://users.soracom.io/ja-jp/docs/sam/permission-names/)を参照し、本人が試験回線に限定した認証鍵を用意します。項目名は `SORACOM_AUTH_KEY_ID` と `SORACOM_AUTH_KEY`。ターミナルで非表示入力し、一時的にだけ環境へ渡します。
2. 試験回線の SIM ID を同様にターミナルで非表示入力して `TEST_SIM` に置きます。通常回線と取り違えていないことをコンソールで確かめます。
3. `node scripts/esim-soracom-line.mjs status --sim "$TEST_SIM"` で状態を読みます。
4. `node scripts/esim-soracom-line.mjs suspend --sim "$TEST_SIM"` で、通信なしの試し実行を確認します。
5. 持ち主が同じコマンドに `--yes-change-line` を付け、試験回線を中断します。
6. スマホで Endorse のページを再読み込みし、新しいトークンが取れないことを見ます。
7. 持ち主が `node scripts/esim-soracom-line.mjs resume --sim "$TEST_SIM" --yes-change-line` で再開します。
8. スマホを再起動し、新しいトークンが取れることを見ます。
9. E2 に状態と合否を記録します。

## 8. E3：生の番号が残らないことを確かめる

1. 先に `node --experimental-strip-types --test tests/esim-sim-proof.test.mjs` を実行します。これは合成の試験で、応答と保存行、出力されたログへの番号漏れをチェックします。
2. 本物のトークンで追加確認する場合は、作業用 clone で依存を入れ、`npm run dev -- --host 127.0.0.1` のループバックだけを使います。新しい使い捨てのローカル D1 を用意し、同じ環境で `SIM_PROOF_PUBLIC_KEYS_JSON` と `SIM_PROOF_HASH_SECRET` を渡します。ローカル開発の設定は Git に置きません。
3. `sim_bindings` の [0056 migration](../../drizzle/0056_sim_bindings.sql) が使い捨て DB に入っていることを確認します。table が無い場合は[ローカル DB の手順](../database-status.md)で準備し、公開 DB に接続していないことを確認してから続けます。
4. ループバックでだけ、`Origin` を同じローカル URL、`oai-authenticated-user-id` を `esim-endorse-local-fixture` にして、スマホの JSON 応答を `POST /api/devices/sim-proof` の本文として渡します。コマンドにトークンを書かず、`curl --data-binary @"$ENDORSE_RESPONSE"` でファイルから読みます。成功応答を共有せずローカルに保存します。
5. ローカル D1 の `sim_bindings` の列名と行数を確認します。束ねた行の `sim_digest` と `device_digest` が64桁の16進数で、IMSI と IMEI を保存する列が無いことを確認します。
6. 応答、ローカルログ、保存行の出力を使い捨てフォルダに置き、番号を1行ずつ書いた権限600の一時ファイルを `IDENTIFIERS_FILE` に指定します。`rg -l -F -f "$IDENTIFIERS_FILE" local-reply.json local-dev.log local-db-rows.json` に一致したファイルがなく、終了1であることを確認します。トークンの原本は検索対象に含めません。
7. E3 に一致件数と結果だけを記録します。

## 9. 終わった後

1. 試験回線を残すかどうかを本人が決めます。中断で月額基本料は止まりません。
2. 一時ファイルと試験DBを片付け、試験用の鍵を失効させます。
3. ターミナルで `unset SIM_PROOF_PUBLIC_KEYS_JSON SIM_PROOF_HASH_SECRET SORACOM_AUTH_KEY_ID SORACOM_AUTH_KEY TEST_SIM` を実行します。

## 10. うまくいかないとき

- `configuration`：表示された環境変数の名前を見て、設定したターミナルと値の形式を見直します。
- `malformed`：ファイルが取得時の JSON または JWT であり、途中で切れていないか見ます。
- `invalid_proof`：新しいトークンを取り、Mac の時刻、公式の公開鍵と `kid` の対応、IMSI と IMEI の選択を見直します。既存の検証器は署名・期限・発行元をまとめて拒否します。
- `http_error`：HTTP 状態とエラーコードを見て、SAM の許可とグローバルカバレッジを確認します。
- 復旧しない場合：試験回線が Active であることを確認し、通信モジュールを再起動します。
