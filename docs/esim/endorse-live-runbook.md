# eSIM 1 回線で Endorse を確かめる

**購入・発行・支払方法の登録は、本人がします。Codex と Claude はしません。**

## 1. この実験で分かる事

1. E1。スマホの回線から発行したトークンを Mac で確かめ、同じ SIM の印が出るかを見る。
2. E2。試験の回線を一度止め、トークンが取れなくなるかと、戻した後に取れるかを見る。
3. E3。手元の試験用サーバーに結びつけ、生の IMSI と IMEI が応答・保存行・ログに残らないかを見る。

Noah だけを自動でこの回線へ回す切り替えや、自社ブランドの回線は別の実験です。この回線はデータ通信に使います。通話用の番号や音声通話は前提にしません。

## 2. お金と、買う前に見る物

1. [2026-11-22 の見積り](noah-pilot-rfq.md#候補と費用)を開きます。
2. 購入直前に [eSIM の公式料金](https://soracom.jp/services/air/cellular/pricing/price_iot_sim_esim_profile_download/) と [Endorse の別料金](https://www.soracom.jp/services/endorse/price/) を見直します。
3. 試す端末が SGP.22 と LPA に対応しているか、端末の説明書で確認します。
4. 対象端末と金額を確かめ、発行するのは 1 回線と決めます。[公式案内](https://docs.soracom.io/en/services/air/esim-profiles)では返金、移し替え、削除後の再導入ができません。

## 買う前に試す

1. すでに Arc を使っている場合は、[公式の接続先一覧](https://docs.soracom.io/en/developers/service-endpoints#soracom-endorse)で発行口を確認します。Arc をまだ使っていない場合は次の節へ進みます。
2. Arc でつないだ端末から [Endorse の発行口](https://endorse.soracom.io) を開き、応答にトークンがあるかを確認します。
3. 結果は予備確認として記録します。Arc のトークンに試験に必要な IMSI と IMEI の両方が入ることは、公式資料では確認できませんでした。

## 3. 本人がする準備

1. SORACOM の受付 #40809 の回答を確認します。
2. 承認と費用を確認してから、本人が支払方法を登録します。
3. コンソールでグローバルカバレッジを選び、承認された eSIM を 1 回線だけ発行します。
4. 試験の回線だけが入るグループを用意します。
5. そのグループの [Endorse](https://docs.soracom.io/en/services/endorse/configuration) を有効にします。
6. 付加する項目を IMSI と IMEI の 2 つにします。有効期間は既定の 600 秒です。
7. Mac の画面に、その 1 回線のインストール用 QR コードを開きます。
8. Android の場合は、設定の「ネットワークとインターネット」→「SIM」→「SIM を追加」から QR コードを読み取ります。機種で名前が異なる場合は端末の手順に従います。
9. iPhone の場合は、設定の「モバイル通信」→「eSIM を追加」→「QR コードを使用」で読み取ります。
10. スマホのモバイルデータ回線に試験の eSIM を選びます。iPhone で「モバイルデータ通信の切替を許可」が出る場合は試験中はオフにします。
11. Wi-Fi をオフにします。VPN や自動回線切り替えがある場合は、試験中だけ切ります。

## 4. Mac の準備と E1

1. ターミナルでリポジトリを開き、確認用の秘密を作ります。

   ```sh
   export SIM_PROOF_HASH_SECRET="$(openssl rand -base64 48)"
   umask 077
   export ENDORSE_TMP="$(mktemp -d)"
   ```

2. スマホで [Endorse の発行口](https://endorse.soracom.io) を開きます。[公式手順](https://docs.soracom.io/en/services/endorse/request)では、応答の `token` がトークンです。
3. 応答を一時ファイルに保存し、iPhone は AirDrop、Android は USB など、自分の端末どうしで直接 Mac へ渡します。近くの人への共有やクラウド同期は避けます。トークンは既定で 10 分で期限が切れます。
4. 受け取った応答のファイルを `$ENDORSE_TMP/response.json` として置きます。
5. トークンを Mac の一時領域に取り出し、署名鍵のファイル名だけを表示します。

   ```sh
   node --input-type=module <<'JS'
   import { readFileSync, writeFileSync } from 'node:fs';
   import { decodeProtectedHeader } from 'jose';
   const dir = process.env.ENDORSE_TMP;
   const { token } = JSON.parse(readFileSync(dir + '/response.json', 'utf8'));
   const { kid } = decodeProtectedHeader(token);
   if (typeof kid !== 'string' || !/^[a-zA-Z0-9_-]+\.pem$/u.test(kid)) process.exit(1);
   writeFileSync(dir + '/token.jwt', token, { mode: 0o600 });
   writeFileSync(dir + '/kid', kid, { mode: 0o600 });
   console.log(kid);
   JS
   ```

6. [公式の説明](https://users.soracom.io/ja-jp/docs/endorse/validate-token/)の置き場所から、その公開鍵を取得します。

   ```sh
   curl -fsS "https://s3-ap-northeast-1.amazonaws.com/soracom-public-keys/$(cat "$ENDORSE_TMP/kid")" -o "$ENDORSE_TMP/key.pem"
   ```

7. 公開鍵を検査用の設定に入れます。秘密とこの設定を Git に入れません。

   ```sh
   export SIM_PROOF_PUBLIC_KEYS_JSON="$(node -e 'const fs=require("node:fs"), d=process.env.ENDORSE_TMP; process.stdout.write(JSON.stringify({[fs.readFileSync(d+"/kid","utf8")]:fs.readFileSync(d+"/key.pem","utf8")}))')"
   ```

8. 確認します。期限を過ぎていたら新しく取ったトークンに入れ替えます。

   ```sh
   node scripts/esim-endorse-live-check.mjs "$ENDORSE_TMP/token.jwt"
   ```

9. スマホで新規に発行し、手順 3〜5 で保存し直します。鍵のファイル名が変わったら手順 6〜7 も行います。
10. 下の `前の8文字` を一度目の `simDigestHead` に替えて比べます。

    ```sh
    node scripts/esim-endorse-live-check.mjs "$ENDORSE_TMP/token.jwt" --compare 前の8文字
    ```

11. [記録の表](endorse-live-record.md)の E1 に `ok` と `sameSim` を書きます。印を記録する場合は先頭 8 文字だけを書きます。

## 5. E2。回線を止めて戻す

planX2 の [公式料金](https://soracom.jp/services/air/cellular/pricing/price_iot_sim_esim_profile_download/)では、止めている間も月の基本料がかかります。ステータス変更による課金はありません。再開時は端末側の再起動が必要で、待ち時間の長さは公式資料に記載がありません。この節の実行操作は本人が行います。

1. コンソールで試験回線の **SIM ID** を控えます。ICCID・IMSI とは別の欄です。
2. 試験回線だけの `Sim:getSim`、`Sim:suspendSim`、`Sim:activateSim` を許可した SAM ユーザーの認証キーを用意します。
3. Mac のターミナルで次を実行します。聞かれた値は貼り付けて Enter を押します。入力した値は表示されません。

   ```zsh
   read -rs 'PILOT_SIM?試験回線の SIM ID: '; printf '\n'
   read -rs 'SORACOM_AUTH_KEY_ID?認証キー ID: '; printf '\n'
   read -rs 'SORACOM_AUTH_KEY?認証キーシークレット: '; printf '\n'
   export SORACOM_AUTH_KEY_ID SORACOM_AUTH_KEY
   ```

4. 対象の状態と、表示される SIM ID の先頭・末尾をコンソールに表示される値と照合します。planX2 は既定のグローバルカバレッジです。

   ```sh
   node scripts/esim-soracom-line.mjs status --sim "$PILOT_SIM"
   ```

5. 止める操作を試し実行します。

   ```sh
   node scripts/esim-soracom-line.mjs suspend --sim "$PILOT_SIM"
   ```

6. 本人が対象を確認し、実際に止める場合だけ実行します。

   ```sh
   node scripts/esim-soracom-line.mjs suspend --sim "$PILOT_SIM" --yes-change-line
   ```

7. スマホで発行口を新しいタブから 1 回開き、新しいトークンが発行されない事を確認します。前に保存したトークンや、ブラウザの以前の表示は判定に使いません。
8. 本人が試験回線を戻します。

   ```sh
   node scripts/esim-soracom-line.mjs resume --sim "$PILOT_SIM" --yes-change-line
   ```

9. スマホを再起動します。
10. 試験 eSIM がデータ回線になっていて Wi-Fi が切れていることを確認します。
11. 発行口を開き、新しく取れたトークンを E1 の道具で確かめます。
12. [記録の表](endorse-live-record.md)の E2 に、停止・再開の状態と新規発行の可否を書きます。

## 6. E3。手元の試験用サーバーで残り方を確かめる

1. 本番の URL やデータを使わない、新しく作ったローカル作業場所を用意します。
2. その作業場所の `.dev.vars` に、E1 と同じ `SIM_PROOF_HASH_SECRET` と `SIM_PROOF_PUBLIC_KEYS_JSON` を一時設定します。このファイルを Git に追加しません。

   ```sh
   node -e 'const fs=require("node:fs"); fs.writeFileSync(".dev.vars", ["SIM_PROOF_HASH_SECRET", "SIM_PROOF_PUBLIC_KEYS_JSON"].map(k=>k+"="+process.env[k]).join("\n")+"\n",{flag:"wx",mode:0o600})'
   ```

3. リポジトリの開発起動を使い、ログは一時ディレクトリに置きます。

   ```sh
   npm run dev -- --port 4176 > "$ENDORSE_TMP/dev.log" 2>&1
   ```

4. 別のターミナルで同じ作業場所を開き、`ENDORSE_TMP` を「4. Mac の準備と E1」の手順 1 で作ったパスに設定します。
5. 端末から新しいトークンを取ります。E1 の手順 3〜5 で `token.jwt` を置き直します。
6. ローカルだけの `/api/devices/sim-proof` に試験の名義で結びつけます。

   ```sh
   node -e 'process.stdout.write(JSON.stringify({token:require("node:fs").readFileSync(process.env.ENDORSE_TMP+"/token.jwt","utf8").trim()}))' \
     | curl -fsS -X POST http://localhost:4176/api/devices/sim-proof \
       -H 'Origin: http://localhost:4176' -H 'oai-authenticated-user-id: local-endorse-pilot' \
       -H 'Content-Type: application/json' --data-binary @- -o "$ENDORSE_TMP/bind.json" -w '%{http_code}\n'
   ```

7. 503 が返り、初めて使うローカル DB の場合は、用意した試験用の場所で既存の `0056` を反映します。DB ファイルが 1 件であることを確認する下のコマンドを実行します。成功したら 6 をもう一度実行します。

   ```sh
   node --input-type=module <<'JS'
   import { readdirSync, readFileSync } from 'node:fs';
   import { DatabaseSync } from 'node:sqlite';
   const directory = '.wrangler/state/v3/d1/miniflare-D1DatabaseObject';
   const files = readdirSync(directory).filter(name => name.endsWith('.sqlite') && name !== 'metadata.sqlite');
   if (files.length !== 1) throw Error('試験用のローカル DB が 1 件ではありません。');
   const db = new DatabaseSync(directory + '/' + files[0]);
   try {
     db.exec(readFileSync('drizzle-main/0056_sim_bindings.sql', 'utf8'));
   } finally { db.close(); }
   JS
   ```

8. 次をコピーして実行します。見るのは行が 1 件あるか、応答・行・ログに生の番号が何件あるかだけです。

   ```sh
   node --input-type=module <<'JS'
   import { readFileSync, readdirSync } from 'node:fs';
   import { DatabaseSync } from 'node:sqlite';
   import { decodeJwt } from 'jose';
   const dir = process.env.ENDORSE_TMP;
   const binding = readFileSync(dir + '/bind.json', 'utf8');
   const id = JSON.parse(binding).binding?.id;
   if (!id) throw Error('束ねた行が確認できません。');
   const claim = decodeJwt(readFileSync(dir + '/token.jwt', 'utf8').trim())['soracom-endorse-claim'];
   const storage = '.wrangler/state/v3/d1/miniflare-D1DatabaseObject';
   const rows = [];
   for (const file of readdirSync(storage).filter(name => name.endsWith('.sqlite') && name !== 'metadata.sqlite')) {
     const db = new DatabaseSync(storage + '/' + file, { readOnly: true });
     try {
       if (db.prepare("SELECT 1 FROM sqlite_master WHERE name='sim_bindings'").get()) {
         rows.push(...db.prepare('SELECT * FROM sim_bindings WHERE id=?').all(id));
       }
     } finally { db.close(); }
   }
   const log = readFileSync(dir + '/dev.log', 'utf8');
   const leaks = [binding, JSON.stringify(rows), log].flatMap(out => [claim.imsi, claim.imei].filter(value => out.includes(value))).length;
   console.log(JSON.stringify({ bindingRows: rows.length, rawNumberMatches: leaks }));
   if (rows.length !== 1 || leaks !== 0) process.exitCode = 1;
   JS
   ```

9. [記録の表](endorse-live-record.md)の E3 に件数だけを書きます。

## 7. 終わったら

1. 試験回線を残すか止めるかを本人が決めます。
2. 試験用 Endorse の設定と SAM 認証キーを残す必要があるか本人が確認します。
3. ターミナルの開発サーバーを止めます。
4. 試験用の `.dev.vars` と、一時ディレクトリのトークン・応答・ログを消します。AirDrop 等で受け取った元のファイルも消します。
5. ターミナルの一時環境変数を解除します。

   ```sh
   unset SIM_PROOF_HASH_SECRET SIM_PROOF_PUBLIC_KEYS_JSON SORACOM_AUTH_KEY_ID SORACOM_AUTH_KEY PILOT_SIM ENDORSE_TMP
   ```

## 8. うまく行かない時

失敗の名前は切り分けの目安です。合格は `ok: true` の時だけです。

- `expired`。スマホで新しく取り直し、Mac の時計を確認します。
- `unknown_key`。トークンの `kid` と公式の公開鍵を確認します。
- `bad_signature`。ファイル保存時にトークンが途中で切れていないか、対応する鍵かを確認します。
- `bad_issuer`。発行口が公式の URL かを確認します。
- `malformed`。保存したファイルが発行口の JSON 応答、またはその中のトークンであるか確認します。
- `configuration`。出力に出た設定の名前を確認します。
- 状態が戻らない時。コンソールで状態とプランを確認し、再開後に通信モジュールを再起動します。通信中断の所要時間は実測して記録します。
