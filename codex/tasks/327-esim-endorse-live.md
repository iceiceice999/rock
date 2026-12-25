# 327 — eSIM の実回線 1 本の実験（手順書・トークンを確かめる道具・回線を止める／戻す道具・記録の表）

- 作る人: Codex。設計: Claude Fable（2026-12-22）。
- 設計の正本: [2026-12-22 の音声メモの設計書](../../docs/noah/memo-20261222-design.md) の 11 章。土台は作業票 [102](102-sim-proof-endorse.md)（SIM の証明。実装済み）と [`docs/esim/noah-pilot-rfq.md`](../../docs/esim/noah-pilot-rfq.md)。
- 音声メモの言葉（2026-12-22 23:19）:「eSIM を普通に買ったらクラウドにつなげられるか実験できるかみたいな」「クラウドにつなげるみたいなシステムがあって」。
- 設定: 無し。手で動かす道具と文書だけ。本番の Worker・D1・設定に触らない。migration: 無し。

## 1. 何を作るか（1 段落）

SORACOM の eSIM を 1 回線だけ使って、3 つの事（E1: ログインなしで SIM が分かる、E2: こちらから回線を止める・戻すができる、E3: 生の番号が残らない）を、人が確かめられるようにする。作る物は 4 つ。① 手順書、② 実回線で取ったトークンを確かめる道具、③ 回線の状態を見る・止める・戻す道具、④ 記録の表。回線の購入・発行・スマホへの導入は本人がする。Codex は、お金のかかる操作と外への送信を 1 回もしない。

## 2. 先に読む物（この順）

1. この 1 枚と、設計書の 11 章。
2. 作業票 102（全部。Endorse のトークンの形と、設定の名前が書いてある）。
3. `lib/sim-proof.ts`（全部）と `tests/esim-sim-proof.test.mjs`（道具の試験の手本）。
4. `docs/esim/noah-pilot-rfq.md`（全部。今の状態: 運営アカウントあり・SIM 0 件・支払方法なし・受付 #40809 は回答待ち）。
5. `docs/structure/03-esim.md` の 0.3（鍵としての働き）と 0.6.1（仕入れ先）と 9 章・10 章。outline で行を選ぶ。
6. SORACOM の公式の資料（作業票 102 の中のリンクから開く）: Endorse のトークンの取り方、Endorse の設定、公開鍵の置き場所。それと、公式の API の説明のうち、SIM の状態を見る・止める・戻す操作と、API の認証の仕方。**ここに書いていない URL・操作の名前・引数を、推測で使わない。**

## 3. する事（この順番で）

### 3.1 公式の資料で確かめて、作業票に書き足す

1. Endorse のトークンを端末から取る方法（開く所・要る設定・返る形）を、公式の資料の通りに、この作業票の一番下の「確かめた事」に書く。出どころの URL と、読んだ日を付ける。
2. SIM の状態を見る・止める・戻す API（操作の名前・HTTP の方法と道・要る権限）と、API の認証の仕方（鍵の種類・期限）を、同じ所に書く。
3. 止めている間の基本料がかかるか、止めた回線を戻すのに費用や待ち時間があるかを、公式の料金のページで確かめて書く。書いていない事は「公式の資料に記載なし」と書く。
4. **買う前に試せる道。** 仮想の SIM（SORACOM Arc）で Endorse のトークンが取れるかを、公式の資料で確かめる。結果は 3 つのどれか 1 つを書く: 「取れると書いてある（URL）」「取れないと書いてある（URL）」「書いていない」。「書いていない」の時は、取れる前提で手順を作らない。

### 3.2 トークンを確かめる道具（`scripts/esim-endorse-live-check.mjs`）

5. 使い方は `node scripts/esim-endorse-live-check.mjs <トークンを入れたファイル>`。ファイルの代わりに `-` を渡すと標準入力から読む。トークンを引数に直接書かせない（シェルの履歴に残るため）。
6. 設定は環境変数から読む: `SIM_PROOF_PUBLIC_KEYS_JSON`（信頼する `kid` と PEM の表）と `SIM_PROOF_HASH_SECRET`（32 文字以上）。作業票 102 と同じ名前・同じ形。足りない時は、足りない名前を言って終了 2。道具は、鍵を外から取りに行かない。
7. 中身は `lib/sim-proof.ts` の `verifySimProof` を呼ぶだけにする。署名の確かめを、この道具の中で作り直さない。
8. 出す物は JSON 1 行だけ: `{ "ok": true, "simDigestHead": "<先頭 8 文字>", "deviceDigestHead": "<先頭 8 文字>", "issuedAt": "<ISO>", "expiresAt": "<ISO>" }`。失敗の時は `{ "ok": false, "reason": "<expired | bad_signature | unknown_key | bad_issuer | malformed>" }`（理由の名前は、`verifySimProof` が返す物に合わせる）。終了は、成功 0・失敗 1・設定の不足 2。
9. **出してはいけない物:** トークンの本体、IMSI、IMEI、digest の全体、秘密の値。失敗の時も出さない。
10. `--compare <前に出た simDigestHead>` を足す。同じ SIM なら `"sameSim": true`。E1 の「同じ SIM から来たと分かる」を、2 回取ったトークンで確かめるため。

### 3.3 回線の状態を見る・止める・戻す道具（`scripts/esim-soracom-line.mjs`）

11. 使い方は `node scripts/esim-soracom-line.mjs status|suspend|resume --sim <SIM の番号>`。
12. **既定は、何も変えない試し実行。** `suspend` と `resume` は、`--yes-change-line` を付けた時だけ本当に呼ぶ。付けない時は、呼ぶはずの操作の名前と道を出して終了 0。`status` は読むだけなので、そのまま呼ぶ。
13. 認証の鍵は環境変数から読む（名前は、3.1 の 2 で確かめた種類に合わせて `SORACOM_AUTH_KEY_ID` と `SORACOM_AUTH_KEY` にする。公式の呼び名が違う時は公式に合わせ、ここを書き直す）。鍵をファイル・ログ・出力に書かない。`.env` の例のファイルにも本物の値を書かない。
14. 呼ぶ道と方法は、3.1 の 2 で確かめた物だけを使う。HTTP の失敗は、状態の番号と、公式の誤りの名前だけを出す（応答の全体を出さない。SIM の番号を、先頭 4 文字と末尾 2 文字だけにして出す）。
15. 通信の部分は、差し替えられる関数（`fetch` を引数で受ける）にして、試験で本物を呼ばない。

### 3.4 手順書（`docs/esim/endorse-live-runbook.md`）

16. 読む人は、技術に詳しくない本人。やさしい言葉で、番号付きの手順にする。1 つの番号に 1 つの操作。節は次の順。
    1. **この実験で分かる事**（E1・E2・E3 を 1 行ずつ）と、分からない事（普段の回線のまま Noah だけ自動で切り替える事、自分のブランドの回線にする事）。
    2. **お金と、買う前に見る物。** `docs/esim/noah-pilot-rfq.md` の表の数字は 2026-11-22 の物なので、公式の料金のページを見直す事。1 回線だけ発行する事（返金・端末間の移し替えができない、と公式の案内にあるため）。
    3. **買う前に試す**（3.1 の 4 が「取れると書いてある」だった時だけ、この節を書く。違う時は、節ごと書かずに「買う前に試す道は、公式の資料で確かめられませんでした」と 1 行）。
    4. **人がする準備**: 受付 #40809 の回答を見る → 支払方法を入れる → eSIM を 1 回線発行する → Endorse を使う設定にする（設定の名前は 3.1 の 1 の通り）→ スマホに入れる（Android と iPhone を分けて書く）→ Wi-Fi を切り、データ回線をこの eSIM にする。
    5. **Mac の準備**: 公式の置き場所から公開鍵を取り、`SIM_PROOF_PUBLIC_KEYS_JSON` の形にする手順。`SIM_PROOF_HASH_SECRET` を作るコマンド（`openssl rand -base64 48`）。この 2 つを Git に入れない事。
    6. **E1**: スマホでトークンを取る → Mac へ渡す（AirDrop か、自分宛てのメモ。10 分で期限が切れるので急ぐ、と書く）→ 道具で確かめる → もう 1 回取って `--compare` → 結果を記録の表に書く。
    7. **E2**: `status` → `suspend` の試し実行 → `--yes-change-line` を付けて止める → スマホでトークンが取れない事を見る → `resume` → 取れる事を見る → 記録の表に書く。止めている間の費用（3.1 の 3）を頭に書く。
    8. **E3**: 手元の試験用の環境（本番ではない）で `/api/devices/sim-proof` に束ねる → `sim_bindings` の行を見る → IMSI・IMEI の生の値が無い事を、探すコマンドで確かめる → 記録の表に書く。手元の起動の仕方は、今ある手順（`package.json` の scripts）を指す。
    9. **終わった後**: 回線を止めるか残すかを本人が決める。使った鍵と秘密の値の片付け方。
    10. **うまく行かない時**: 理由の名前（`expired`・`unknown_key` など）ごとに、する事を 1 行ずつ。
17. 手順書の頭に「購入・発行・支払方法の登録は、本人がします。Codex と Claude はしません」と書く。

### 3.5 記録の表（`docs/esim/endorse-live-record.md`）

18. 頭に、実験の日・使った機種・OS の版・回線の種類（プランの名前）を書く欄。表は E1・E2・E3 の 3 行で、列は、した事・出た結果（`ok`・`sameSim`・状態の名前）・合否・気づいた事。**SIM の番号・EID・ICCID・IMSI・IMEI・電話番号・トークンを書かない、と頭に太字で書く。** digest は先頭 8 文字だけ書いてよい。
19. 表の下に「分かった事」「次に決める事」の節を空で置く。

### 3.6 試験（`tests/esim-endorse-live.test.mjs`）

20. 確かめる道具: 試験用の鍵で署名した正しいトークンで `ok: true`。期限切れ・別の鍵・1 文字書き換え・発行者違いで、それぞれ `ok: false` と決まった理由。出力に、トークンの本体・IMSI・IMEI の生の値・digest の全体が 0 件（試験で字を探す）。設定の不足で終了 2。`--compare` の同じ・違う。
21. 回線の道具: `suspend`・`resume` は、`--yes-change-line` が無い時に通信の関数が 0 回呼ばれる。付けた時は、3.1 の 2 で確かめた道と方法で 1 回。失敗の応答で、鍵と SIM の番号の全体が出力に 0 件。
22. 試験は、本物の SORACOM も本物の回線も呼ばない。

### 3.7 記録

23. 作業票 323 が足した年表の点（e）の状態を、道具が入った事が分かる状態に直す（「コードあり」。ただし実回線の合格ではない、と詳しい説明に書く）。`npm run timeline:sync`。
24. `docs/products/esim.md` の「新しい記録」の先頭に、日付付きで 2〜3 行。**「実回線で確かめた」と書かない。** 書いてよいのは「確かめる道具と手順書を入れた。実回線の確かめは未実施」。
25. `docs/esim/noah-pilot-rfq.md` の末尾に、日付付きで 1 段落（手順書と道具の場所）。今ある文は変えない。
26. `CHANGELOG.md` の先頭に 1 行。`codex/tasks/00-index.md` の 327 の行に ✅ と PR 番号。枝は `codex/esim-endorse-live`。author は `noellesugar99`。

## 4. してはいけない事（`AGENTS.md` §6）

- 回線の購入・発行・支払方法の登録・有料の物の作成をしない。
- SORACOM・ほかの事業者へ、問い合わせ・申込を送らない。受付 #40809 に書き足さない。
- 本物の API を、`status` も含めて、Codex が呼ばない（鍵を持たない。持たされても使わない）。
- 運営の鍵・秘密の値・トークン・SIM の番号を、Git・ログ・PR・記録の表に入れない。
- `lib/sim-proof.ts` と `/api/devices/sim-proof` の動きを変えない。直す必要を見つけた時は、直さずに PR 本文に書く。
- 「実回線で合格」「つながる」と、確かめる前に書かない。「解約しにくい」を、どの文にも書かない。
- 居場所の記録・基地局の情報の保存・生体の情報での本人の特定に当たる物を作らない（設計書 10 章）。

## 5. 検証

```sh
node --experimental-strip-types --test tests/esim-endorse-live.test.mjs tests/esim-sim-proof.test.mjs
node --experimental-strip-types --test tests/esim-*.test.mjs
npm run typecheck
npm run lint:product
npm run design:check
npm run map:check
```

## 6. 終わったと言える条件

- 3.1 の 4 つが、出どころの URL つきで、この作業票に書き足してある。
- 2 つの道具と試験が main にある。試験で、秘密の字の漏れが 0 件。
- 手順書を、技術に詳しくない人が上から順に読んで、止まらずに進める（Codex が自分で、手順の番号を 1 つずつ読み直し、前の番号で出ていない言葉が後の番号に出ていない事を確かめる）。
- 記録の表が空のまま main にある。実回線の結果は、本人が実験した後に書き入れる。

## 確かめた事（2026-12-24）

- Endorse を有効にしたグループで `parametersToEndorse.imsi` と `parametersToEndorse.imei` を選ぶ。端末から `GET https://endorse.soracom.io` で `{ "token": "…" }` を得る。署名は RS256。ヘッダーの `kid` は公開鍵ファイル名で、公式の鍵配布先は `https://s3-ap-northeast-1.amazonaws.com/soracom-public-keys/`。発行後の既定は600秒。[発行・設定・検証](https://users.soracom.io/ja-jp/docs/endorse/validate-token/) · [有効期間](https://docs.soracom.io/en/services/endorse/configuration)
- グローバルカバレッジの管理 API は `https://g.api.soracom.io`。AuthKey ID と AuthKey Secret を `POST /v1/auth` に渡し、期限付きの `apiKey` と `token` で `X-Soracom-API-Key`・`X-Soracom-Token` を設定する。既定86400秒、道具では180秒。SAM の許可は `Sim:getSim`、`Sim:suspendSim`、`Sim:activateSim` のうち作業に必要なものだけを、試験回線に限定する。[認証](https://docs.soracom.io/en/developers/soracom-api) · [SAM の操作名](https://users.soracom.io/ja-jp/docs/sam/permission-names/)
- 状態は `GET /v1/sims/{sim_id}`。中断は `POST /v1/sims/{sim_id}/suspend`。再開は `POST /v1/sims/{sim_id}/activate`。[SIM API](https://docs.soracom.io/en/api#tag/SIM)
- planX2 eSIM の基本料は Suspended でも月1.80 USD。状態変更への別課金はなく、再開後は通信モジュールを再起動する。復旧時間の数値は料金表に記載なし。[planX2 料金](https://soracom.jp/services/air/cellular/pricing/price_iot_sim_esim_profile_download/)
- Arc でも Endorse に到達し、トークンを取得できると公式の接続先一覧に記載がある。Arc で `imsi` と `imei` の両方が得られるという記載は確認できないため、Arc の成功を実回線 E1 の合格に使わない。[接続先一覧](https://docs.soracom.io/en/developers/service-endpoints) · [Arc の仕組み](https://docs.soracom.io/en/services/arc)
- トークンは既存の `verifySimProof` が成功した時だけ受け入れる。既存の関数は失敗を `null` に統一するため、CLI の理由は拒否した入力のヘッダーや項目から得る切り分けの目安。署名は二重に検証せず、入力の値や生の番号は表示しない。
- 手元の使い捨て DB で試験用トークンを束ね、HTTP 200、保存行 1 件、応答・保存行・ログで生の番号の一致 0 件を確認した。本人の実回線の E1〜E3 は未実施。
