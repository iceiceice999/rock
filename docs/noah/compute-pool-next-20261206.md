# みんなの計算の続きの設計書（Codex へ。2026-12-06）

作成: 2026-12-06（Claude Fable 5.2）。読む人: Codex と本人。本人の言葉（2026-12-06 00:08）「続きの設計書をくれたらまたcodexに渡すよ。もし頭脳を使うものがあればそれだけ終わらせてあとは設計書にしてほしい」に応える文書です。

**この文書の使い方。** 決まり・止まる条件・報告の型は、[Codex への指示書](compute-pool-codex-playbook-20261205.md) のままです。作業の順番だけ、この文書の 3 章が新しい正本です（指示書の 8 章より、こちらが勝ちます）。**試験を回す検証は、これからは Codex が自分でします**（4 章）。Fable に戻すのは、4.6 の時だけです。

## 0. 先に結論

1. 昨日の夜に「本人の確認は Noah 用 eSIM の利用権で行う」と決まりました。この決定で、設計に穴が 2 つできました。**パソコンは eSIM を持たないので、今の作りでは参加できません。** スマホも、利用権の確認の印（クッキー）が切れると、共有が止まります。
2. 直し方を決めました（2 章）。**共有は、端末のトークンだけで続ける。本人の確認は、登録の時だけ使う。** パソコンは「パソコンが鍵を作り、スマホが許す」形で登録します。どちらも移行は要りません。
3. 本番の台帳は、審査者だけが読める口から読めるようにします（2.7）。Cloudflare の画面が無くても、task 185 を進められます。
4. 作業は 9 個です（3 章）。上から 1 つずつ進めます。

## 1. 今の状態（2026-12-06 0 時、main `742702c7`）

| 物 | 状態 |
| --- | --- |
| 第 1 段（サーバー・ブラウザーの参加・Mac のターミナルの参加） | main にある。本番では、受付が閉じている |
| task 186 規約 | 検証済み。main にある |
| task 187 埋め込みページ・数のファイル | 検証済み。main にある。「自分で戻る」決まりを足した |
| task 172 Android | 給電中の消灯の動きは、実機で確かめてある。残りは 3 章の W3 |
| task 185 本番の開始 | 止まっている（本番の台帳を読めない）。W4 で読めるようにする |
| task 173・174・180〜184・188・189 | 始まっていない |
| main の全部の検査 | 1 件が落ちている（依存の数の記録が古い）。W5 |

検証の記録は [compute-pool-verification-20261205.md](compute-pool-verification-20261205.md) です。

## 2. 新しく決めた設計（Fable の判断と理由）

### 2.1 決まり: 共有は、端末のトークンだけで続ける

| 事 | 何で確かめるか |
| --- | --- |
| 端末を登録する（同意する） | 本人（Noah 用 eSIM の利用権）。「同意して参加する」を押した時の 1 回だけ |
| 仕事を受ける・返す・状態を読む | 端末のトークンだけ |
| 残りの計算枠・今月ためた計算枠を見る | 本人。読めなくても、共有は止めない |

理由は 3 つです。

- 今の埋め込みページは、共有中も本人の状態を読み続けます。利用権の確認の印が切れると（期限・回線の条件）、端末は正しく登録されているのに、`signedOut` になって止まります。
- 計算共有は Wi-Fi で動かします。本人の確認は専用の回線に寄っていきます（[03 の「専用回線での利用条件」](../structure/03-esim.md)）。2 つを結んだままにすると、将来「Wi-Fi では共有できない」になります。
- パソコンには eSIM がありません。端末のトークンだけで動く形にすれば、パソコンも同じ作りで参加できます。

今も、仕事を受ける・返す呼び出しは、端末のトークンだけで通ります（`lib/noah-compute-pool-browser.ts` の `makeBrowserPoolApi`）。足りないのは、状態を読む口だけです。

### 2.2 端末の状態を読む口（端末の操作 `status`）

端末の操作（今は `claim`・`heartbeat`・`release`・`complete`）に、`status` を足します。

| 項目 | 決まり |
| --- | --- |
| 送る物 | `{ action: 'status', deviceId, deviceToken }` |
| 確かめ方 | ほかの端末の操作と同じ（`authenticateDevice`）。登録が無い・止められた・同意の版が古い時は 403 |
| 返す物 | `{ now, accepting, validTotal, invalidTotal, quarantinedUntil, lastClaimAt }`。`accepting` は、新しい仕事を配っているか |
| しない事 | 何も書かない。片付け（`sweep`）を動かさない。本人の数（計算枠の残りなど）を返さない |
| 受付が閉じている時 | `claim` が今返している形と同じにする（コードを読んで合わせる） |

### 2.3 埋め込みページの動き方

`window.noahPoolEmbed.start` の引数に、`device` を足します。

```ts
start({ workers, kind, device? }: { workers?: number; kind?: string; device?: { id: string; token: string } })
```

| 場面 | 動き |
| --- | --- |
| `device` が渡された（パソコンのアプリ） | その端末で共有する。ページの保存場所を使わない。本人の口を 1 回も呼ばない |
| `device` が無く、ページに保存した端末がある（スマホ・ブラウザーの 2 回目から） | 端末の `status` を読む。200 なら、**本人の口を待たずに**共有を始める。403 なら、保存を消して止まる。本人が「同意して参加する」をもう一度押すまで、登録し直さない（2026-12-25 の仮の決め。同意なしの自動登録を防ぐため。前の案は「次の行へ」） |
| どちらも無い（はじめて） | 本人の口（GET）を読む。401 なら `signedOut`。開いていれば `enroll` して保存し、共有を始める |

状態（`EmbedState`）の出どころを分けます。

| 鍵 | 出どころ | 読む時 |
| --- | --- | --- |
| `phase`・`passedTotal`・`passedToday`・`restUntil` | 端末の `status` と、`claim` の応答 | 始める時、共有中は 60 秒ごと、結果を返した後（前の読み込みから 15 秒以上あいている時だけ） |
| `balance`・`earnedThisMonth` | 本人の口（GET） | 始める時に 1 回、その後は 10 分ごと。**読めなくても（401 でも）、共有を止めない。** まだ読めていない時は `null` |

- `signedOut` になるのは、「端末が無い」と「本人の口が 401」の両方の時だけです。
- 仕事を受ける前の確かめ（`eligible`）は、通信がつながっているか（`navigator.onLine`）だけにします。状態を読みません。
- 「自分で戻る」決まり（60 秒ごと）は残します。端末がある時は、端末の `status` で読み直します。
- ページを開いている本人が変わった時（本人の口が読めて、保存した端末の持ち主と違う時）は、共有を止めて、保存を消します。今と同じです。

### 2.4 パソコンの登録:「パソコンが鍵を作り、スマホが許す」

パソコンは本人を確かめられません。だから、スマホ（利用権がある）で許します。秘密の値は、パソコンから出ません。

```mermaid
sequenceDiagram
  participant PC as パソコンのアプリ
  participant PH as スマホ（Noah の画面）
  participant SV as サーバー
  PC->>PC: 端末 ID とトークンを作る。トークンは鍵束に置く
  PC->>PH: QR を出す（端末 ID と、トークンのハッシュ）
  PH->>PH: 同じ 4 けたの番号が出ている事を見る
  PH->>SV: 「同意して参加する」（enroll。端末 ID・ハッシュ・種類 node）
  PC->>SV: 5 秒ごとに status（端末のトークン）
  SV-->>PC: 200（登録された）
  PC->>SV: 共有を始める
```

| 項目 | 決まり |
| --- | --- |
| パソコンが作る物 | 端末 ID（UUID）と、トークン（今のサーバーが作る物と同じ形。`crypto.randomUUID()`）。トークンは OS の鍵束に置く。ファイル・ログ・画面に出さない |
| QR の中身 | `https://<Noah のホスト>/noah/shared-compute?pair=<端末ID>.<トークンの SHA-256（16 進 64 字）>`。**トークンそのものは入れない** |
| 確かめの番号 | ハッシュの先頭 8 字を数として読み、10000 で割った余りを 4 けたで出す。パソコンとスマホの両方に出す。本人が、同じ番号である事を見る |
| スマホの画面 | `pair` が付いている時だけ、節「パソコンを登録する」を出す。番号、1 文（規約へのリンク）、ボタン「同意して参加する」。**押すまで、何も送らない** |
| サーバー（`enroll`） | `deviceTokenHash`（小文字の 16 進 64 字）を受けられるようにする。渡された時は、トークンを作らず、そのハッシュを保存する。応答にトークンを入れない。種類は `node` だけ。同じ端末 ID が生きている時は、今の決まりのとおり断る |
| パソコンの待ち | `status` を 5 秒ごと、10 分まで。200 で登録の完了。10 分で QR を作り直す |
| 止められた時 | `status`・`claim` が 403 になったら、鍵束のトークンを消して、QR の画面に戻る |

- QR を作る部品は、もうあります（`components/esim-purchase-setup.tsx` が使っている物を読んで、同じ物を使う）。
- ターミナルの参加（スマホの画面でトークンを作って、コマンドに貼る形）は、今のまま残します。
- スマホを持たない人は、パソコンを登録できません。本人の確認が eSIM の利用権だからです（5 章の問 1）。

### 2.5 状態を読む回数

今の埋め込みページは、仕事を聞くたび・結果を返すたび・5 秒ごとに、本人の状態を読みます。サーバーは、読むたびに片付けも動かします。2.3 の形にすると、共有中の読み込みは「端末の `status` を 60 秒ごと」と「本人の口を 10 分ごと」になります。端末の `status` は片付けを動かしません。

### 2.6 丸めの限界が無い 3 つの数（候補）

| 数 | 下 | 上 |
| --- | --- | --- |
| `invite.skipIfSharedMinutesToday` | 0 | 1440 |
| `invite.pauseAfterIgnored` | 1 | 30 |
| `invite.pauseDays` | 1 | 90 |

本人が「これでよい」と言うまで、コードに入れません（指示書の G3。5 章の問 2）。

### 2.7 本番の台帳を、審査者の口から読む

[task 188](../../codex/tasks/188-compute-pool-watch.md) の口（`GET /api/noah/shared-compute/pool/ops`。審査者だけ）に、次の 2 つを足します。読むだけです。

| 鍵 | 中身 | 取り方 |
| --- | --- | --- |
| `migrations.applied` | 台帳の新しい 5 行（`hash`・`created_at`） | `SELECT hash, created_at FROM __drizzle_migrations ORDER BY created_at DESC LIMIT 5` |
| `migrations.pending` | まだ当たっていない移行の名前 | `drizzle-main/meta/_journal.json` を読み込み、`when` が、台帳の一番新しい `created_at` より大きい物 |
| `tables` | みんなの計算の表と索引の数 | `SELECT type, count(*) FROM sqlite_master WHERE name LIKE 'noah_compute_p%' GROUP BY type` |

これで、[task 185](../../codex/tasks/185-compute-pool-go-live.md) の手順 2〜4 を、Cloudflare の画面なしで進められます。台帳の表が無い・読めない時は、その理由を文字で返します（数を作らない）。

今分かっている事: Sites の画面の表の一覧に `eve_fund_forecasts`（移行 0070 の表）があります。移行は時刻の順（0067 → 0068 → 0070 → 0071 → 0069）に当たるので、0067 は、もう当たっている見込みです。この口で確かめます。

## 3. 作業（上から 1 つずつ）

**足りない所の一覧（2026-12-25。R-noah-compute-pool-02）。** みんなの計算に足りない所は、次の表だけを正本にします。作業票が済むたびに、その行の状態を直します。順番も、この表が下の W1〜W9 より勝ちます。

| 順 | 足りない所 | 作業票 | 済んだと確かめる方法 | 状態（2026-12-25） |
| --- | --- | --- | --- | --- |
| 1 | 本番の台帳の確かめと、運営の 2 人の一周 | [185](../../codex/tasks/185-compute-pool-go-live.md) | 185 の手順 9 が全部できた | まだ。止まっていた理由（本番の台帳を読む方法）は、審査者だけの口を先に使う形に票を直した。本番で読めるかは、作業の時に確かめる |
| 2 | 自分の仕事を自分の端末で動かす（最初は Mac だけ）。先に、Mac のアプリと、Mac の分の測りが要る | [184](../../codex/tasks/184-own-work-on-device.md)（[174](../../codex/tasks/174-compute-pool-mac.md)・[182](../../codex/tasks/182-device-llm-lot.md) の Mac の分） | ターミナルの操作 0 回で動く。本人の端末が使える時に、ほかの人の端末へ出た件数 0 | 場所を選ぶ所（つながっている・空いている・力が足りる）と試験はある（2026-12-25 分担 G11。まだ main に入っていない）。本物の Mac へ仕事を渡す道は、174 と 182 の後に作る |
| 3 | 共有を端末のトークンだけで続ける。パソコンの登録 | [190](../../codex/tasks/190-compute-sharing-device-token.md) | 利用権の印が切れても共有が止まらない | コードと試験はある（2026-12-25 分担 G11。まだ main に入っていない）。390px・1280px の画面と Android の実機の確かめが残る |
| 4 | 1 人が集めすぎない上限 | [189](../../codex/tasks/189-compute-pool-open-guard.md) | 1 人 1 日の上限を超えた発行 0 | 未着手 |
| 5 | ブラウザーの確かめの道具 | [191](../../codex/tasks/191-compute-sharing-check-tool.md) | 1 つの命令で 50 項目が通る | 未着手 |
| 6 | 速い便 | [300](../../codex/tasks/300-noah-compute-express.md)・[345](../../codex/tasks/345-land-compute-express-366.md) | 画面に円の値段が 0 件。閉じている時、配る順と枠の差が 0。開いた時の模擬で、速い便がふつうより遅い件数 0。eSIM が無い人が速い便を使えた件数 0 | コードは main にある（PR #366）。設定は既定で閉じている。計算枠が足りない時の案内（「ふつうの速さで進める」）は、コードと試験がある（2026-12-25 分担 G11。まだ main に入っていない） |
| 7 | ほかの端末でモデルを動かす測り | [182](../../codex/tasks/182-device-llm-lot.md) の残り | 測った表がある | 測る道具・公開の問い 200 本・表の形まである（2026-12-25 分担 G11）。実機とモデルの測定は、まだ無い。最初に測るモデルは Qwen |
| 8 | Android の直し・Windows・iPhone のアプリ | [192](../../codex/tasks/192-compute-pool-android-fixes.md)・[183](../../codex/tasks/183-compute-pool-windows.md)・[173](../../codex/tasks/173-compute-pool-iphone.md) | 実機の記録がある | 3 つとも未着手 |

順 2 を一周のすぐ後に置くのは、各自の端末での計算を優先する決まり（R-noah-compute-pool-13・04。P-20261218-b59d06）のためです。

下の表は、2026-12-06 に決めた作業の分け方です。

| 順 | 作業 | 作業票 | 実機 |
| --- | --- | --- | --- |
| W1 | 共有を、端末のトークンだけで続ける（端末の `status`、埋め込みページ、読む回数） | [190](../../codex/tasks/190-compute-sharing-device-token.md) | 不要 |
| W2 | パソコンの登録（`enroll` のハッシュ、スマホの画面） | [190](../../codex/tasks/190-compute-sharing-device-token.md) の後半 | 不要 |
| W3 | Android の直し（計算する画面の開き直し、`onBattery.enabled`、JDK だけの試験） | [192](../../codex/tasks/192-compute-pool-android-fixes.md) | 一部 |
| W4 | 見張りの口と、台帳の読み取り。その後に、本番の開始 | [188](../../codex/tasks/188-compute-pool-watch.md) → [185](../../codex/tasks/185-compute-pool-go-live.md) | 不要 |
| W5 | main の全部の検査を通す（依存の数の記録） | 4.4 | 不要 |
| W6 | 検証の道具を、リポジトリに置く | [191](../../codex/tasks/191-compute-sharing-check-tool.md) | 不要 |
| W7 | 会社の仕事 → 利用状況の枠 → 一般に開く前の守り | [180](../../codex/tasks/180-company-work-to-devices.md) → [181](../../codex/tasks/181-compute-pool-usage-frame.md) → [189](../../codex/tasks/189-compute-pool-open-guard.md) | 不要 |
| W8 | Mac のアプリ → Windows のアプリ（どちらも 2.4 の登録と、端末だけの動き方を使う） | [174](../../codex/tasks/174-compute-pool-mac.md) → [183](../../codex/tasks/183-compute-pool-windows.md) | 要る |
| W9 | iPhone のアプリと測定 | [173](../../codex/tasks/173-compute-pool-iphone.md) | 要る |

- W1 を先にする理由: Android・iPhone・Mac・Windows の全部が、この作りに乗るからです。後で直すと、4 つのアプリを直す事になります。
- W4 の 188 は、[task 180](../../codex/tasks/180-company-work-to-devices.md) を待たずに始めます。会社の発行の数（`mint24h` の会社の分）は `null` にして、180 の後に足します。
- W8 の作業票（174・183）は、「アプリの中のブラウザーで埋め込みページを開き、端末の種類は `browser`」と書いてあります。**これは古いです。** パソコンは、2.4 で登録し（種類は `node`）、埋め込みページに `device` を渡して動かします（2.3）。作業票の先頭に、この読み替えを書きました。

## 4. Codex が自分で検証する型

Fable は、試験を回す検証をしません。Codex が、作業票ごとに、次の型で検証します。

### 4.1 毎回の検査

指示書の 7 章のコマンドに、次の 3 つを足します。

- 型の検査がメモリー不足で落ちた時は、`NODE_OPTIONS=--max-old-space-size=5120 npm run -s typecheck` で動かす。
- 依存が足りなくてビルドが落ちた時は `npm install` をする。**`package-lock.json` が変わったら、コミットしない**（`git checkout -- package-lock.json` で戻す）。
- 手元の Worker は、状態の置き場をリポジトリの外にする: `npx wrangler dev --config dist/server/wrangler.json --compatibility-date 2026-08-18 --port 8791 --ip 127.0.0.1 --persist-to <Git の外のフォルダー>`。`--persist-to` を付けないと、状態が `dist/` の中にでき、次のビルドが止まります。

### 4.2 全部の試験（`npm test`）で落ちた時の分け方

1. 落ちた試験のファイルの名前を控える。
2. 何も変えていない main の写しを作り、同じファイルを動かす。

   ```bash
   git fetch origin main
   git worktree add --detach ../rock-main-check origin/main
   ln -s "$PWD/node_modules" ../rock-main-check/node_modules
   (cd ../rock-main-check && node --experimental-strip-types --test --test-concurrency=2 <落ちたファイル>)
   git worktree remove ../rock-main-check
   ```

3. 次の表で分ける。

| 分け | 見分け方 | する事 |
| --- | --- | --- |
| 自分の変更が原因 | main の写しでは通る | 実装を直す。試験を弱めない |
| main でも落ちる。ほかの担当の変更に、試験の期待が追いついていない | main の写しでも落ちる。落ちた行が、最近の変更（`git log -3 -- <関係するファイル>`）と対応する | その変更の意図（`07` か `CHANGELOG.md` の行）に合わせて、期待だけを直してよい。何をなぜ直したかを、コミットの文と報告に書く。試験を消す時は、本人に聞く |
| main でも落ちる。記録の取り直しが要る | 「実測」「hash が不一致」と出る | 4.3 |
| main でも落ちる。審査の記録が要る | 依存の数・ライセンス・署名・公開の証拠の数が合わない | **数だけを直さない。** 4.4 |
| この機械では動かない | 「macOS が要る」「Node 24 が要る」「管理者では動かない」と出る | 直さない。機械の名前と理由を報告に書く |

### 4.3 画面の応答の実測の記録（`release-readiness` が「実測または hash が不一致」で落ちる時）

`scripts/web-security-evidence.mjs` の `WEB_SECURITY_INPUTS` にあるファイル（`components/noah-shell.tsx`・`services/sky-web/main-page-policy.mjs` など）が変わると、記録を取り直す必要があります。

```bash
npm run build
npx wrangler dev --config dist/server/wrangler.json --compatibility-date 2026-08-18 --port 8791 --ip 127.0.0.1 --persist-to <Git の外のフォルダー> &
node scripts/check-web-security-response.mjs http://127.0.0.1:8791 --record-local-production
node --experimental-strip-types --test tests/release-readiness.test.mjs
```

記録（`data/web-security-response-current.json`）は、最後にビルドしたソースで取ります。main と合わせ直した後に、対象のファイルが変わっていたら、もう一度取ります。

### 4.4 依存の数の記録（W5）

`tests/release-readiness.test.mjs` の「current release matrix passes while preserving real blockers」が、`packageEntries: 984` を期待して、今は 1001 で落ちます。依存を 2 つ足した変更（`880891e2`。`onnxruntime-web`・`gifenc`）の後、ライセンスの審査の記録が直っていないためです。

1. `npm run release:check` と、その中身のスクリプトを読み、依存の一覧と審査の記録が、どのファイルにあるかを確かめる。
2. 足された依存（17 個）の 1 つずつについて、`node_modules/<名前>/package.json` の `license` と、ライセンスのファイルを読む。記録の決まり（今ある行の形）に合わせて足す。
3. 審査が要る種類（相互主義・選択・表示の義務）の物があれば、今ある「審査が要る」の行の形で足す。**分からない物を「問題なし」と書かない。**
4. 試験の中の 3 つの数（`packageEntries`・`uniqueComponents`・`reviewRequired`）は、記録を直した後に、道具が出す数に合わせる。
5. この作業は、依存を足した担当の範囲です。その担当がもう直していたら（`git log -3 -- tests/release-readiness.test.mjs`）、何もしない。

### 4.5 ブラウザーの確かめ（W6）

Fable が検証で使った台本の下書きが [codex/tasks/assets/191-browser-check-draft.mjs](../../codex/tasks/assets/191-browser-check-draft.mjs) にあります。規約のページ・よくある質問・埋め込みページ・参加の画面を、390px と 1280px で、50 項目確かめます。みんなの計算の API の応答だけを差し替え、ページ・プログラム・ハッシュの照合は本物を使います。[task 191](../../codex/tasks/191-compute-sharing-check-tool.md) で、これをリポジトリの道具にします。道具にした後は、画面を変えた作業票の検証で、毎回動かします。

### 4.6 Fable に戻す時（これ以外は戻さない）

- 設計書どうし・本人の決定どうしが食い違い、指示書の 5 章の R1 でも決まらない時。
- 作っている途中で、設計の穴が見つかった時（例: 決まりのとおりに作ると、止まったまま戻らない場面がある）。
- 新しい方式を選ぶ必要が出た時（例: OS が、決めた方法を許さない）。
- 検収・台帳・同意の決まりを変える必要が出た時。

戻す時は、「何が起きたか」「読んだファイルと行」「考えた案（2 つ以上）」を、1 枚にまとめます。試験の結果の確かめだけを、Fable に頼みません。

## 5. 本人に聞く事（答えが無い間は、既定で進める）

| 問 | 決める事 | 既定 |
| --- | --- | --- |
| 1 | パソコンは、スマホで許して登録する形でよいか。スマホ（Noah 用 eSIM）を持たない人は、パソコンだけでは参加できない | この形で進める |
| 2 | 2.6 の 3 つの数の限界 | 入れない（今のまま） |
| 3 | [iPhone の設計書 14 章](compute-pool-iphone-app-20261205.md) の 6 つ（通知の呼び名、電池での 30 分、電池の下限、オフの人へのおさそい、アプリの名前、モバイル通信） | その表の既定 |
| 4 | 本番を開く時の値（運営の 2 人の本人 ID、最初の計算枠） | 聞くまで開かない |

## 6. はまりやすい所（今回分かった物）

- **埋め込みページは、殻が何もしないと、止まったまま戻らない場面があった。** 直してあるが、殻の側も「`idle` を受けたら、条件がそろっていれば `start` を送り直す」を守る（[iPhone の設計書 3 章](compute-pool-iphone-app-20261205.md)）。Android の殻は、今もそう動いている。
- **Android の計算する画面（WebView）は、OS に止められる事がある。** 今は開き直さない（W3）。
- **リンクの色と下線は、殻の決まりが消す。** 部品の CSS では、`.親 a.名前` の形で書く（`components/noah-compute-pool.module.css` の `.pool a.termsLink`）。番号つきの一覧も、全体の決まりが番号を消す（`list-style: decimal` を書く）。
- **main は数分おきに進む。** push の直前に `git fetch` をして、合わせ直す。`CHANGELOG.md` と `07` は、両側を残す。日付が変わったら、`CHANGELOG.md` の先頭に、新しい日付の見出しを作る。
- **本人の確認が変わった。** 試験や文に「サインイン」が残っていたら、今の形（eSIM の利用案内）に合わせる。
