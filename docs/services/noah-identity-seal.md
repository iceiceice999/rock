# Noah — 本人確認の書類の「投函口の箱」（登録エージェントが、パスポートまで預かる）

2026-12-14 作成（作業票 292。設計の正本は [Dove と登録エージェント](../noah/dove-and-registration-20261214.md) の 4・5・10 章）。**設定 `NOAH_IDENTITY_SEAL` は閉じたまま。公開鍵のファイルは空。**

- 本人が言う一言: 「登録エージェントが必要。…自分のなんか KYC 名前、住所、パスポート番号とかパスポートとか、そんなも込みで」（2026-12-14 03:52）。「パスポートは狙われるので危ない」「専用鍵が入ったクラウドかローカル」（2026-10-10）。
- Goal: 本人確認の書類（種類・発行国・番号・有効期限・画像 1〜2 枚）を 1 回だけ預け、会社が確かめた登録先の登録フォームに、登録を実行する役が入れる。Noah の画面のサーバーが破られても、書類は読めない。
- Noah がつなぐもの: 本人のブラウザ（封をする）→ 画面のサーバー（封をした物を置くだけ）→ R2 → 登録を実行する Worker `services/noah-registration-browser`（開けて、検査して、フォームに入れる）。
- AMC 工程: 保存済み情報で書類を入れる → ブラウザの中で封をする → 置く → 登録の依頼で書類を選ぶ → 渡す直前に「渡した記録」に started → Worker が開けて入れる → sent・failed・unknown。
- Jev 合格条件: 下の「合格条件」の表（全部 0 か、全部成功）。
- 出力先: R2 の `noah-seal/v1/<本人の digest>/<sealId>/`（`envelope.json`・`part-number`・`part-file1`・`part-file2`・`consent.json`）と、D1 の `noah_identity_seals`・`noah_identity_handovers`（`drizzle/0089_noah_identity_seals.sql`）。
- Wallet: お金は動かない。
- hardware profile 依存: ブラウザの WebCrypto（RSA-OAEP と AES-GCM）だけ。
- 失敗時: 開けられない・形が違う物は使わず、本人に画面を渡す。結果が分からない時は送り直さない。
- 記録: 渡した記録に、いつ・どこへ・どの項目の名前を・どの封で、を残す。値は残さない。

## 封の形（`lib/noah-identity-seal.ts`）

- 版 `noah-seal/1`。種類は `passport`・`drivers_license` の 2 つだけ（マイナンバーカードは出さない）。国は ISO 3166-1 の 2 文字。
- 中身の鍵は AES-256-GCM（1 回ごとに新しい鍵）。部品ごとに 12 バイトの乱数の IV。中身の鍵は、RSA-OAEP（SHA-256。3072 bit 以上）の公開鍵で包む。包む時の OAEP の label にも、本人・封の ID・種類・国を入れる。
- 部品: `number`（番号。32 バイトまで `\0` で埋めてから封をする。封筒の大きさから桁数が分からないように）、`file1`、`file2`（無くてもよいのは `file2` だけ）。
- 結び付け（AAD）: `noah-seal/1\0<ownerScope>\0<sealId>\0<部品の名前>\0<種類>\0<国>`。別の本人・別の書類・別の部品に差し替えたら、開かない。
- 封筒（平文で持ってよい物だけ）: `{ v, kid, sealId, kind, country, expiresOn, createdAt, wrappedKey, parts: [{ name, iv, bytes, mime? }] }`。番号の桁・画像から作った値（ハッシュ・縮小画像）は入れない。
- 開けた後の検査（`checkUnsealed`）: 画像は先頭のバイトで PNG・JPEG・PDF を見分け、封筒の `mime` と合わなければ使わない。1 件 5MiB まで。番号は英大文字と数字だけ・6〜12 文字。日本のパスポートは英字 2 字＋数字 7 字。日本の運転免許証は数字 12 字。ブラウザ側の入力の検査（`checkIdentityInput`）も同じ決まりで、有効期限が過ぎた書類は受け付けない。

## 入口（`/api/noah/profile/seal`）

- `GET`: `{ available, ownerScope, keys: [最新の公開鍵 1 つ], consentVersion, consentText, seals: [{ id, kind, country, expiresOn, createdAt }], handovers: [最近の 20 件。項目の名前だけ] }`。閉じている時は `{ available: false }` だけ。番号・画像・包んだ鍵は返さない。**読み戻す入口は無い。**
- `POST` の `action`: `begin`（封筒と同意の版。形・鍵・期限・数を確かめ、仮の印で置く）、`part`（部品 1 つ。大きさは封筒の `bytes` と同じ）、`commit`（全部そろったら表に 1 行。2 回送っても 1 行）、`delete`（R2 の物を消し、表に `deleted_at`）。1 時間たっても `commit` されない仮の物は、次の `begin` で消す。
- 守り: 同じ origin、`X-Rock-Owner-Scope`、JSON の大きさ（部品は暗号文 5MiB の base64 まで、ほかは 8KiB）、サインインした本人だけ（ブラウザだけの本人は置けない）、同意の文の版 `NOAH_SEAL_CONSENT_VERSION`（押した時刻と一緒に `consent.json` に残す）。1 人 2 件まで（入口と trigger の両方で止める）。

## 登録への渡し方

- 登録先の設定（`NOAH_REGISTRATION_PROVIDERS`）の `fields[]` に `seal: 'number' | 'file1' | 'file2'`。`seal` を持てるのは `execution: 'browser'` の登録先だけ。ほかの形・保存情報の項目と重ねた時・同じ部品を 2 回使った時は、設定の誤りとして受付を全部閉じる。
- `seal` を使う登録先は `identityBasis: { text, source, checkedOn }`（公式の文の引用・登録先の origin の URL・確かめた日）を持つ。無い時・`checkedOn` が 90 日より古い時は、封を渡さない（本人が画面で入れる）。
- 登録の依頼の `profile.sealId` で書類を選ぶ。画面のサーバーは、封筒と部品（封をしたまま）を、今ある HMAC 付きの道で Worker に渡す。渡す直前に `noah_identity_handovers` へ `started` の行を足す。同じ本人・登録先・封に `started` か `unknown` の行があれば、足さずに封を渡さない（結果が分からなかった封は、二度と自動では渡さない）。
- Worker は、署名を、届いた文字列そのものに対して確かめる（封を含む登録は大きいので、読む上限は 16MiB）。開けた中身は変数にだけ置き、Durable Object・ログ・返事に入れない。使い終わったら捨てる。
- 番号は今ある文字の入力と同じ。画像は、ページの中で `DataTransfer` と `File` を作って `input.files` に入れ、`change` を起こす。今の決まり（設定したセレクターに合う見えている欄だけ、配置の変化・未対応の必須欄・値の不一致は自動の送信を止める）は変えない。封の値を入れたのに送れない時は、本人に画面を渡す前に、封の欄を空にする。CAPTCHA と生きた顔の確認は越えない。
- Worker の返事 `seal`: `filled`（入れて送った → `sent`）、`cleared`（入れなかった・空にした → `failed`）、`rejected`（開けなかった・検査に落ちた → `failed`）。返事が無い・届かない時は `unknown`。
- モデル（LLM）には、封の中身を渡す道を作らない。

## 開け方（本人の許可の後。この PR では鍵を作らない）

1. 登録を実行する役の鍵の組を、手元の 1 台で作る（Git・ログ・PR・チャットに秘密を書かない）。例: `node -e "crypto.subtle.generateKey({name:'RSA-OAEP',modulusLength:3072,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['encrypt','decrypt']).then(async k=>{const fs=require('fs');fs.writeFileSync('seal-private.json',JSON.stringify({'k2026a':await crypto.subtle.exportKey('jwk',k.privateKey)}),{mode:0o600});console.log(JSON.stringify(await crypto.subtle.exportKey('jwk',k.publicKey)))})"`。
2. 秘密の方は、Worker の秘密 `NOAH_SEAL_PRIVATE_JWKS` に、Wrangler の secret（標準入力から）で入れ、手元のファイルを消す。3 世代まで置ける。
3. 公開の方だけを、`data/noah-identity-seal-keys.json` の `keys` に `{ "kid": "k2026a", "jwk": {…}, "addedOn": "YYYY-MM-DD" }` として足し、PR を出して配備する（環境変数にしない。画面のサーバーの設定だけで公開鍵をすり替えられないように）。
4. 登録先の設定に `seal` の項目と `identityBasis` を足し、`NOAH_IDENTITY_SEAL=on`。実在の登録先は、そのサイトの手順と規約を確かめてから。

## 今の流れ（どこで封がされていて、だれが開けられるか）

1. 本人のブラウザ: 書類の平文がある唯一の所。ここで公開鍵で封をする。
2. 画面のサーバー（Sites）: 封筒と暗号文を受けて置くだけ。開ける鍵を持たない。読み戻す入口も無い。
3. R2: 封をしたまま置く。
4. 登録の依頼: 画面のサーバーが、封をしたまま HMAC 付きの道で Worker に渡す。
5. Worker: 秘密 `NOAH_SEAL_PRIVATE_JWKS` で開け、検査して、決まった登録先のフォームに入れる。中身は残さない。
6. 登録先: 入れた値を受け取る（そこから先は登録先の管理）。

## 残る穴（正直に）

- 会社は、登録を実行する Worker の鍵を持つので、技術の上では書類を開けられます。この箱は「Noah の画面のサーバーが破られても読めない」作りで、「運営（会社）も読めない」作りではありません。
- 公開鍵のファイルを書き換える配備をされたら、その後に入れた書類は守れない。Worker の秘密が漏れたら、その鍵で封をした書類は読める（鍵を替えて、古い封を消してもらう）。
- 封筒の `mime` と部品の大きさは平文（番号の大きさは埋めて隠す）。画像の大きさから、だいたいの種類が分かる事がある。
- 登録先のページが、送った後に番号や画像を画面に出すと、本人に画面を渡す時に見える。CAPTCHA・本人確認で本人に画面を渡す時も同じ。
- 期限の 30 日前の知らせ、期限切れの自動の掃除、委任が切れて 90 日での削除（設計書 5.6）は、まだ作っていない。

## 合格条件（`tests/noah-identity-seal.test.mjs` と `services/noah-registration-browser/test/seal.test.mjs` で数える）

| 見る事 | 数 |
| --- | --- |
| 画面のサーバーが受けた入力・置いた物・返した物に、番号と画像の平文が出た回数 | 0 |
| 画面のサーバーのコードが、開ける鍵を読む・`unsealIdentity` を呼ぶ所 | 0 |
| 読み戻す入口 | 0 |
| 別の本人の ownerScope で開けられた封 | 0 |
| 部品を入れ替えた・1 バイト変えた封が開いた回数 | 0 |
| 知らない `kid` の封を、Worker が使った回数 | 0 |
| 開けた後の検査に落ちた物を、フォームに入れた回数 | 0 |
| `execution: 'browser'` 以外に、封を渡した回数 | 0 |
| 根拠の文が無い・90 日より古い登録先に、封を渡した回数 | 0 |
| 渡した記録の DELETE・書き換えが通った回数 | 0 |
| 結果不明の後に、送り直した回数 | 0 |
| 仕事の記録・ログ・通知・Durable Object に出た中身 | 0 |
| 設定が閉じている時・鍵が空の時に、通った POST | 0 |
| 同じ `commit` を 2 回送った時に増えた行 | 0 |
| 1 人 3 件目の封 | 受け付けない |
