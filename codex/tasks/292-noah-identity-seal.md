# 292 — 登録エージェントの「投函口の箱」（パスポートまで預かる）と、渡した記録

- 作る人: Opus。見張る人: Sonnet。設計: Claude Fable（2026-12-14）。
- 設計の正本: [Dove と登録エージェント](../../docs/noah/dove-and-registration-20261214.md) の 4 章・5 章・10 章。先に全部読む。
- 本人の言葉（2026-12-14 03:52 の音声メモ）:「登録エージェントが必要。…自分のなんか KYC 名前、住所、パスポート番号とかパスポートとか、そんなも込みで」。2026-10-10:「パスポートは狙われるので危ない」「専用鍵が入ったクラウドかローカル」。
- 設定: `NOAH_IDENTITY_SEAL`（`on` で開く）。**閉じたまま PR を出す。** 本番の D1・R2・Worker に触らない。鍵を作らない。

## 1. 何を作るか（1 段落）

本人確認の書類（種類・発行国・番号・有効期限・画像 1〜2 枚）を、本人のブラウザの中で公開鍵で封をしてから預かる、新しい入れ物を作る。封を開ける鍵は、登録を実行する別の Worker（`services/noah-registration-browser`）だけが持つ。Noah の画面のサーバーは、封をした物を置くだけで、開けられない。入れた物は、だれにも（本人にも）表示しない。消す事はできる。登録を実行する役が、決まった登録先のフォームに入れる時だけ開ける。どこに何を渡したかは、足すだけの表に残す。

## 2. 先に読む物

1. `docs/services/noah-registration-agent.md`（全部。特に「共通情報と委任」「送信アダプターへの保存情報の受け渡し」「自作ブラウザ実行基盤」「登録先フォームの検出と自動入力」）。
2. `lib/noah-profile-contract.ts`・`lib/noah-profile-store.ts`・`lib/noah-profile-api.ts`・`lib/noah-registration-profile.ts`・`lib/noah-registration-contract.ts`。
3. `services/noah-registration-browser/README.md`・`worker.mjs`・`protocol.mjs`・`test/`。
4. 試験: `tests/noah-profile*.test.mjs`・`tests/noah-registration*.test.mjs`・`tests/noah-browser-registration.test.mjs`。
5. 表の書き方の手本: `drizzle/0088_noah_cabins.sql`（足すだけの表。書き換えと削除を止める trigger）。
6. 画面: 「端末・接続」の保存済み情報（`/noah/manage/connections?view=profile-data`）を出している部品（`node scripts/map.mjs noah autofill --code` と `rg -n "profile-data" components app` で探す）。

## 3. する事（この順）

### 3.1 封の形（`lib/noah-identity-seal.ts`。ブラウザと Worker の両方で動く。WebCrypto だけ）

- 版: `noah-seal/1`。種類: `passport`・`drivers_license` の 2 つだけ。国は ISO 3166-1 の 2 文字。
- 封の作り方: 中身の鍵は AES-256-GCM（1 回ごとに新しい鍵）。部品ごとに 12 バイトの乱数の IV。中身の鍵は、RSA-OAEP（SHA-256。3072 bit 以上）の公開鍵で包む。
- 部品: `number`（番号。UTF-8 の文字列）、`file1`、`file2`（画像。無くてもよいのは `file2` だけ）。
- 結び付け（AAD）: `noah-seal/1\0<ownerScope>\0<sealId>\0<部品の名前>\0<種類>\0<国>`。別の本人・別の書類・別の部品に差し替えたら、開かない。
- 封筒（JSON。平文で持ってよい物だけ）: `{ v, kid, sealId, kind, country, expiresOn, createdAt, wrappedKey, parts: [{ name, iv, bytes, mime? }] }`。番号の桁や、画像の中身から作った値（ハッシュ・縮小画像）は、封筒に入れない。
- 関数: `sealIdentity(publicKey, input)`（ブラウザ用）、`unsealIdentity(privateKeys, envelope, blobs, ownerScope)`（Worker 用）、`checkUnsealed(kind, country, number, files)`（開けた後の検査）。
- 開けた後の検査: 画像は先頭のバイトで PNG・JPEG・PDF を見分ける。1 件 5MiB まで。番号は、英大文字と数字だけ・6〜12 文字。日本のパスポートは英字 2 字 ＋ 数字 7 字。日本の運転免許証は数字 12 字。合わなければ、使わずに失敗にする。
- 入力の検査（ブラウザ側。使い勝手のため）も同じ決まり。有効期限が過ぎた書類は、受け付けない。

### 3.2 公開鍵の置き場所

- 公開鍵は、**リポジトリのファイル** `data/noah-identity-seal-keys.json` に置く。形は `{ "keys": [ { "kid": "...", "jwk": { ... }, "addedOn": "YYYY-MM-DD" } ] }`。この PR では `{"keys": []}`（空）。空の間は、設定が `on` でも閉じる。
- 環境変数にしない理由: 画面のサーバーの設定だけを書き換えて、公開鍵をすり替える事を防ぐ。鍵を足すには、PR と配備が要る。
- 開ける鍵（秘密）は、登録を実行する Worker の秘密 `NOAH_SEAL_PRIVATE_JWKS`（`{ "<kid>": <JWK> }`。3 世代まで）。この PR では、試験用の鍵の組を、試験の中で毎回作る（リポジトリに鍵を入れない）。
- 鍵の作り方と入れ方の手順を、`docs/services/noah-identity-seal.md` の「開け方」に書く（`openssl` か `node -e` の 1 行。Git・ログ・PR・チャットに秘密を書かない、と明記）。

### 3.3 置く所と表（migration は `0089_noah_identity_seals.sql`。番号は、始める時と PR の直前に確かめる）

- 封をした物は、今ある登録情報と同じ R2 の入れ物の、別の先頭（`noah-seal/v1/<本人の digest>/<sealId>/envelope.json` と `part-<名前>`）に置く。
- 表 `noah_identity_seals`: `id`（sealId）、本人（今ある表の本人の持ち方に合わせる）、`kid`、`bytes`、`expires_on`（日付。期限の知らせと掃除のため）、`created_at`、`deleted_at`。1 人 2 件まで（生きている物）。
- 表 `noah_identity_handovers`（**足すだけ**）: `id`、本人、`seal_id`（無い時は NULL）、`destination`（登録先の ID）、`destination_revision`、`level`（`contact`・`payout`・`document`）、`fields`（項目の名前の JSON。値は入れない）、`mandate_id`（無い時は NULL。作業票 293 が使う）、`state`（`started`・`sent`・`failed`・`unknown`）、`created_at`、`settled_at`。trigger で、DELETE と、`state`・`settled_at` 以外の UPDATE を止める。`state` は `started` からだけ変えられる。
- `db/schema.ts`・journal・`data/database-status.json`・`docs/database-status.md`・`tests/database-status*.test.mjs`・`tests/migration-union*.test.mjs` を合わせる（0088 の PR の差分を手本にする）。

### 3.4 入口（`/api/noah/profile/seal`）

- `GET`: `{ available, keys: [{ kid, jwk }]（最新の 1 つ）, ownerScope, seals: [{ id, kind, country, expiresOn, createdAt }], handovers: [最近の 20 件。値なし] }`。番号・画像・包んだ鍵は返さない。
- `POST`: `action` は `begin`（封筒を受ける。検査して、仮の印で置く）・`part`（部品 1 つ。大きさは封筒の `bytes` と一致）・`commit`（全部そろっていたら、表に 1 行足す）・`delete`（R2 の物を消し、表に `deleted_at`）。1 時間たっても `commit` されない仮の物は、次の `begin` の時に消す。
- 守り: 同じ origin、`X-Rock-Owner-Scope`、JSON の大きさ、今ある「サインインした本人だけ」（`NOAH_PROFILE_SIGNED_IN_GROUPS` の「本人確認」と同じ扱い）、同意の文の版（`NOAH_SEAL_CONSENT_VERSION`。押した時刻と版を封筒の横に残す）。
- **読み戻す入口を作らない。** サーバーの画面側のコードに、開ける鍵を読む所・`unsealIdentity` を呼ぶ所を作らない。

### 3.5 登録への渡し方

- 登録先の設定（`NOAH_REGISTRATION_PROVIDERS` の `fields[]`）に、`seal: 'number' | 'file1' | 'file2'` を足す。`seal` を持つ項目があってよいのは、`execution: 'browser'` の登録先だけ。ほかの実行の形で `seal` があったら、設定の誤りとして受付を閉じる。
- `seal` を使う登録先は、設定に `identityBasis: { text, source, checkedOn }`（本人確認の書類が要ると読める、公式の文の引用・URL・確かめた日）を持つ。無い時・`checkedOn` が 90 日より古い時は、`seal` の項目を渡さない（登録は「本人が画面で入れる」に落ちる）。
- 画面のサーバーは、封筒と部品（封をしたまま）を、今ある HMAC 付きの道で、登録を実行する Worker に渡す。Worker が開けて、検査して、フォームに入れる。
- 画像を `<input type="file">` に入れる方法: ページの中で `DataTransfer` と `File` を作って `input.files` に入れ、`change` を起こす（Worker にはファイルの道が無いので、`uploadFile` は使えない）。番号は、今ある文字の入力と同じ。
- 今の決まりのまま: 設定したセレクターに合う、見えている欄だけ。配置が変わった・未対応の必須欄・値の不一致は、自動の送信を止めて、本人に画面を渡す。CAPTCHA と、生きた顔の確認は、越えない。
- 渡す直前に `noah_identity_handovers` へ `started` の行を足し、終わったら `sent`・`failed`・`unknown` にする。`unknown` は送り直さない。
- 開けた中身は、Durable Object・ログ・Work・通知・画面への返事に入れない。使い終わったら、変数を捨てる。
- 内部の試験用の流れ（`fixture`）に、番号の欄とファイルの欄を足す。

### 3.6 画面（保存済み情報の中。新しいページは作らない）

- 「本人確認の書類（投函口）」の節。種類・発行国・番号・有効期限・画像 1〜2 枚。説明は 3 文:「この端末の中で封をしてから預けます。」「入れた書類は、Noah の画面にも、あなたにも、もう表示しません。登録を実行する時だけ開きます。」「いつでも消せます。」
- 入れた物の一覧（種類・国・期限・入れた日・消す）。「渡した記録」（いつ・どこに・どの項目の名前）。
- マイナンバーは入れないでください、の 1 行。種類の選択肢に、マイナンバーカードを出さない。
- 6 つの言葉。押す所は 44px 以上。設定が閉じている時・鍵が空の時は、HTML に 1 字も足さない。

### 3.7 文書

- `docs/services/noah-identity-seal.md`（04 §3 の書式。合格条件は下の 4 章を数で）。`docs/services/noah-registration-agent.md` に、日付の節を 1 つ足して、新しい箱を指す。`services/noah-registration-browser/README.md` の「file upload をしない」を直す。
- `data/repo-areas.json` に新しいファイルを足して、`npm run map:sync`・`npm run map:check`。

## 4. 合格条件（試験で数える。全部 0 か、全部成功）

| 見る事 | 数 |
| --- | --- |
| 画面のサーバーが受けた入力・置いた物・返した物に、番号と画像の平文が出た回数 | 0 |
| 画面のサーバーのコードが、開ける鍵を読む・`unsealIdentity` を呼ぶ所 | 0（試験で、import の向きを確かめる） |
| 読み戻す入口（番号・画像・包んだ鍵を返す道） | 0 |
| 別の本人の ownerScope で開けられた封 | 0 |
| 部品を入れ替えた・1 バイト変えた封が開いた回数 | 0 |
| 知らない `kid` の封を、Worker が使った回数 | 0 |
| 開けた後の検査（形・大きさ・番号の形）に落ちた物を、フォームに入れた回数 | 0 |
| `execution: 'browser'` 以外に、封を渡した回数 | 0 |
| 根拠の文が無い・90 日より古い登録先に、封を渡した回数 | 0 |
| 渡した記録の DELETE・書き換えが通った回数 | 0 |
| 結果不明の後に、送り直した回数 | 0 |
| 仕事の記録・ログ・通知・Durable Object に出た中身 | 0 |
| 設定が閉じている時・鍵が空の時に、足された HTML・通った POST | 0 |
| 同じ `commit` を 2 回送った時に増えた行 | 0 |
| 1 人 3 件目の封 | 受け付けない |

## 5. 守る事

- 今ある書類の入れ物（`documents`。アプリの鍵で暗号。本人がダウンロードできる）を変えない。古い入れ物から新しい箱へ、勝手に写さない。
- 今ある登録の流れ（Agentboard・固定フォーム）の動きを変えない。今ある試験の期待を変えない（変えた時は、行と理由を PR 本文に）。
- 実在の登録先を足さない。実在のサイトへ送らない。鍵を作って置かない。設定を開けない。
- モデル（LLM）に、封の中身を渡す道を作らない。

## 6. PR 本文に書く事

「今の流れ」（書類が、ブラウザ → 画面のサーバー → R2 → Worker → フォーム、と動く間に、どこで封がされていて、だれが開けられるか）を 6 行で。残る穴（例: 公開鍵のファイルを書き換える配備をされたら、その後に入れた書類は守れない）を正直に。
