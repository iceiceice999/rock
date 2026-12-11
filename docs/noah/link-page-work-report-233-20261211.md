# 作業記録 — task 233 リンクのページ（2026-12-11、Claude）

作業票は [codex/tasks/233-noah-link-page.md](../../codex/tasks/233-noah-link-page.md)、設計は [docs/services/noah-link-page.md](../services/noah-link-page.md)。ブランチは `claude/noah-link-page-20261211`（2026-12-11 の main `fd043d26` から切った）。この記録は、この作業の会話を読めない次の担当のために書いた。

## 0. 要点（最初にここだけ読めばよい）

- 利用者は `avoado.si/u/<名前>` を SNS のプロフィールに貼れる。開くとスマホ向けの 1 列のページで、写真・名前・ひとこと・Agent（1 つ 1 行、「使う」）・リンク（会社の印つき）・下の帯「Noahで自分のページを作る」が出る。ログインも Cookie も要らない。
- 名前は管理の画面（`/noah/manage/cloud?view=profile` →「プロフィールを共有」）で決める。ほかの人の Agent は、Agent の詳細の「自分のページに載せる」で足せる。
- 開いた数と押された数を数える。表は移行 `0072`（**本番 D1 には未適用。本人の許可が要る**）。表が無い間も頁は開き、数える口は 204 を返して何もしない。管理の画面の数は「準備中」と出る。
- 手順 1〜8 は全部できた。手順 9（CHANGELOG・00-index・docs/products・地図の更新）は、決まりにより、この記録と最終報告で代えた。
- 本番への公開・本番 D1 への移行は、していない。

## 1. 画面の写真（スマホ 390 px）

| 頁（明るい表示） | 頁（暗い表示） | Agent が 12 個 |
| --- | --- | --- |
| ![頁・明るい](assets/link-page-233/page-390-light.png) | ![頁・暗い](assets/link-page-233/page-390-dark.png) | ![Agent 12 個](assets/link-page-233/page-12-agents-390-light.png) |

| リンク 12 個・名前 30 字・ひとこと 80 字 | 編集の画面（管理の画面の「リンクのページ」） |
| --- | --- |
| ![リンク 12 個](assets/link-page-233/page-12-links-long-name-390-light.png) | ![編集](assets/link-page-233/editor-390.png) |

- 写真は手元の dev サーバー（見本のデータ）で撮った。Agent の絵は、表紙・キャラクターの動画がある物はその絵、無い物は名前の頭文字の面。
- 編集の画面は、プロフィールの画面がいつも暗いボルドーの配色（今の作品集の決まり）なので、明るい表示でも暗く見える。

## 2. やった事（手順ごと）

| 手順 | 結果 | 主なファイル |
| --- | --- | --- |
| 1. 純粋な関数 | できた | `lib/noah-link-page.ts`（使えない名前の一覧・`parseNoahLinkHandle`・`noahLinkPageSettings`・`noahLinkPageItems`・`noahLinkService`・`noahLinkVia`・`isLikelyBot`。ほかに日の名前・字の数え方） |
| 2. 名前の保存 | できた | `lib/noah-profile-sharing.ts`（`claimHandle`・`handleTaken`・`readPublicByHandle`・`updatePage`。R2 の鍵 `noah-private/profile-handle/v1/<名前>`） |
| 3. 読む所と口 | できた | `lib/noah-profile-sharing-server.ts`（`readNoahLinkPage`）、`lib/noah-profile-sharing-api.ts`（GET `?handle=`・`?stats=1`、POST `handle`・`page`・`pin`）、`lib/noah-link-page-view.ts` |
| 4. 頁 | できた | `app/u/[handle]/page.tsx`・`app/u/layout.tsx`・`components/noah-link-page.tsx`・`.module.css` |
| 5. 数える | できた | `drizzle/0072_noah_link_page_stats.sql`（と `drizzle-main/`）、`db/schema.ts`、`lib/noah-link-page-stats.ts`、`app/api/noah/link-page/hit/route.ts` |
| 6. 編集する所 | できた | `components/noah-link-page-editor.tsx`・`.module.css`（6 つ全部）、`components/noah-profile-share.tsx`、`components/sky-marketplace.tsx`（詳細のボタン）、`lib/noah-i18n-link-page.ts`（60 文 × 5 言語） |
| 7. 試験 | できた | `tests/noah-link-page.test.mjs`（28 件） |
| 8. 画面を確かめる | できた | 下の 4 章 |
| 9. 記録 | 決まりにより代えた | この記録 |

## 3. 確かめのコマンドと結果

| コマンド | 結果 |
| --- | --- |
| `npm run typecheck`（`NODE_OPTIONS=--max-old-space-size=3072 npx tsc --noEmit`） | 誤り 0。既定のメモリ（約 2GB）では node が落ちるので、上限を上げて回した |
| `npm run lint:product` | 型を使う段（tsgolint）が、マシンのメモリ不足で 2 回とも止められた（SIGKILL。同じマシンで別の担当も試験を回していた）。変えたファイルだけを `npx oxlint <ファイル>` で確かめ、誤り 0 |
| `node --experimental-strip-types --test tests/noah-link-page.test.mjs` | 28 件すべて通った |
| 今ある `tests/noah-profile*.test.mjs`・`noah-standalone`・`sky-marketplace`・`noah-marketplace-unified`・`noah-storefront`・`noah-akira`・`noah-menu-served`・`database-status`・`migration-union` と新しい試験 | 144 件すべて通った |
| `npm run schema:check` | 通った（211 tables、migration/journal 一致） |
| `npm run database:check` | 通った（288 tables） |
| `npm run map:check` | 通った |
| 全部の試験 `node --experimental-strip-types --test --test-concurrency=1 tests/*.test.mjs`（1 回） | 6845 件。通った 6756、失敗 84。内訳は下の表 |

### 全部の試験の失敗 84 件の内訳（`git stash` せず、失敗した試験のファイルを読んで判断した）

| 試験のファイル | 件 | 理由 | この作業との関係 |
| --- | --- | --- | --- |
| `tests/release-readiness.test.mjs` | 15 | 15 件とも、最初に「Web security policy: local production response実測またはinput hashが不一致です」で止まる。`data/web-security-response-current.json` が、`services/sky-web/main-page-policy.mjs` の SHA-256 を記録している（`scripts/web-security-evidence.mjs` の `WEB_SECURITY_INPUTS`）。違うのは、このファイル 1 つだけだった | **ある**。`/u/` を本番の入口で通すために `main-page-policy.mjs` を変えたため。下の「残った事」の 1 つ目 |
| `tests/migration-aliases.test.mjs` | 24 | 「Secure SQLite authorizer/serialize/deserialize APIs are required」。このマシンの Node の SQLite に、要る機能が無い | 無い（環境） |
| `tests/rockstar-device-authorization-ui.test.mjs`・`noah-business`・`noah-resale`・`noah-reviewer`・`noah-draft-storage-panel`・`noah-maintenance-ui`・`noah-operation-panel` | 28 | 画面の試験の台に `@/components/noah-locale` などが無い | 無い（変えたファイルを読まない。後の main でこれらの試験が直されている） |
| `tests/noah-back-navigation.test.mjs` | 2 | `components/noah-shell.tsx` の形と、ボードへの保存 | 無い（変えていないファイル） |
| `tests/noah-ready-ui`・`noah-project-detail-ja`・`noah-detail-plain`・`eve-chat-ui`・`game-work-draft-ui`（`git show` の古いコミットが無い） | 6 | それぞれの画面・データ | 無い（変えたファイルを読まない） |
| `tests/mcp.test.mjs`・`mcp-connector`・`mr-pc-adapter`・`noah-mac-runner`・`noah-operation-packs`・`undici-dependency-security` | 9 | root で動いている・Apple Silicon が要る・外の依存 | 無い（環境） |

`release-readiness` の 15 件は、ここでは直せなかった。証拠を作り直す決まった方法は「`npm run build` → 作った Worker を `127.0.0.1` で動かす → `node scripts/check-web-security-response.mjs http://127.0.0.1:<port> --record-local-production`」（実際に応答を測って `data/web-security-response-current.json` を書く）。ここで build はできたが、このマシンの workerd が古く（「requires compatibility date 2026-10-01, but the newest date supported by this server binary is 2026-08-18」）、Worker が起動しなかった。手で hash だけを書き換えると、測っていない証拠になるので、していない。

## 4. 画面の確かめ（Playwright・Chromium・手元の dev サーバー）

頁 `/u/<名前>` は 5 つの場合 × 390 px・1280 px × 明るい・暗い、で 20 回開いた（ほかにアラビア語の右から左の表示で 4 回）。

| 場合 | はみ出し | 44 px より小さい押す所 | コンソールの誤り | キーボードで上から順に全部に届く |
| --- | --- | --- | --- | --- |
| Agent 0・リンク 0・ひとこと空 | 0 | 0 | 0 | はい |
| Agent 1・リンク 12・ひとこと 80 字・表示名 30 字・名前 30 字 | 0 | 0 | 0 | はい |
| Agent 12・リンク 0 | 0 | 0 | 0 | はい |
| Agent 12（自分 10・足した 3 のうち 2。13 個目は切れる）・リンク 12・リンクが先 | 0 | 0 | 0 | はい |
| Agent 2・リンク 4（ふつう） | 0 | 0 | 0 | はい |
| 上の 4 つ目をアラビア語（右から左） | 0 | 0 | 0 | はい |

- 「Agent が先」の場合は全部、最初の画面（390×844）に Agent が 1 つ以上見えた。「リンクが先」は本人が選んだ順なので、Agent はリンクの後になる。
- 編集の画面: 390・1280 × 明暗で、はみ出し 0、44 px より小さい押す所 0。名前の欄の表示は `ab`→「3字以上です」、`admin`・`1abc`→「使えない名前です」、今の名前→「今の名前です」、空いた名前→ 400 ミリ秒後に「使えます」。管理の画面のコンソールには、今ある別の口（`/api/noah/tiger-reward`・`/api/noah/agents`・`/api/noah/personal-agents`）の 503 が出るが、手元の D1 にその表が無いためで、この作業の口の誤りは 0。
- 詳細の「自分のページに載せる」: 押すまで通信 0、ボタンの高さ 44 px、押すと「自分のページに載せました。」。
- `/u/Case_Full_Links_First` は 308 で小文字の住所へ、無い名前は 404、`indexable` が false の頁の HTML に `<meta name="robots" content="noindex, nofollow">`。
- 手元での本人: `vite.config.ts` の `ROCKSTAR_LOCAL_DEVELOPMENT_USER_ID`（`local-preview:rockstar-owner`）で自動でサインインした。登録情報の鍵は、Git に入らない `.env.local` に使い捨ての鍵を置き、終わった後に消した。Agent の掲載の表は、手元の D1（`.wrangler`）の中に作って見本を入れた（`.wrangler` も最後に消した）。手元では本人を切り替えられないので、「共有を始めていない人」「2 人が同時に名前を取る」は試験で確かめた。

## 5. 設計書 1 章の Jev の合格条件（試験で測った数）

| 合格条件 | 測った数 | 試験 |
| --- | --- | --- |
| 同じ名前の持ち主が 2 人いる数 0 | 0（6 人が同時に取って、取れたのは 1 人） | 「2 人が同じ名前を同時に…」 |
| 非公開の Agent・下書き・メールアドレスがページに出た数 0 | 0（目印の文字列 4 つが、描いた頁のどこにも無い） | 「頁: 非公開の Agent・下書き…」 |
| `http`・`https` 以外のリンクが出た数 0 | 0（`javascript:` は出ない） | 「リンクは今の決まり…」 |
| 数えた記録の中の、人を特定する物 0 | 0（行の欄は owner_hash・day・item・count の 4 つだけ。IP・Cookie・User-Agent・Referer の目印が表のどこにも無い） | 「数える口: 保存した行には…」 |
| ページを消した後に、そのページが開けた数 0 | 0（共有を止めた後・名前を変えた後・名前を変える途中で落ちた後） | 「共有を止めると…」「名前を変えた後…」「名前を変える途中で落ち…」 |
| 390 px ではみ出し 0、44 px より小さい押す所 0 | 0・0（4 章の 24 回） | 画面の確かめ |

## 6. 作業票と違う形にした所と、その理由

1. **`via` の値は `u_<名前>`**（作業票は `via=<名前>`）。`/noah?via=` は、もう試行の入口（`components/noah-trial-entry.tsx`）が「試行の札」（英小文字・数字・`-`）として読み、サインインした人を試行へ入れようとする。名前をそのまま入れると、札と同じ形の名前で、見た人が試行の入口へ送られる。`_` を含む `u_<名前>` は、札の形に決して合わない。値を作るのは `noahLinkViaValue`（`lib/noah-link-page.ts`）の 1 か所。
2. **共有を止めても、名前は持ち主の物のまま**（手放さない）。作業票の試験「もう一度始めると、同じ名前で開ける」を満たすため。止めている間、住所は開かず、ほかの人も取れない。名前を手放す操作は足していない。
3. **編集の部品と詳細のボタンは `next/dynamic` で後から読む**。今ある画面の試験の台（`tests/fixtures/noah/screen.mjs`）が新しい lib を知らず、プロフィールの画面の今ある試験 4 件が止まったため。台も試験も変えず、読み込みの形で直した（その部品は、使う時だけ読まれる）。
4. **名前の欄の結果に「30字までです」を足した**（作業票の 4 つに加えて）。31 字以上を打った時に理由を出すため。
5. **ページの設定の保存（`page`）では、足した Agent を変えられない**。足す・外すは `pin` だけ。画面の保存と詳細のボタンが、互いの変更を上書きしないようにするため。
6. 頁の題・説明・検索の決まりは、試験で確かめられるよう `noahLinkPageMetadata`（`lib/noah-link-page-view.ts`）に置いた。

## 7. Fable からの確かめ 3 つの結果

1. **古い名前の記録が残っても、古い住所は開かない**。`readPublicByHandle` → 中の `shareByHandle` が、名前の記録の持ち主の共有の記録を読み、`value.handle !== handle` なら `null` を返す（`lib/noah-profile-sharing.ts`）。試験「名前を変える途中で落ち、前の名前の記録が releasedAt: null のまま残っても、前の住所は開かない」を足し、通った。
2. **今ある試験 2 つの変更は、移行を 1 つ足した事で変わる数・名前だけ**。変えた行は次の通り（ほかの行は変えていない）。
   - `tests/database-status.test.mjs`: `assert.equal(report.summary.tableCount, 287);` → `288`、`assert.equal(report.webSchema.tableCount, 210);` → `211`、`assert.equal(report.webSchema.migrationCount, 52);` → `53`、`assert.equal(report.webSchema.latestMigration, '0071_noah_teikibin_consents.sql');` → `'0072_noah_link_page_stats.sql'`、`['sky', 139],` → `['sky', 140],`。
   - `tests/migration-union.test.mjs`: 移行の一覧に `'0072_noah_link_page_stats.sql',` を 1 行足し、`).first()).created_at), 4102444800044);` → `4102444800045`。
3. **作業票の「触ってよい所」に無い 3 つのファイル**。
   - `components/application-runtime.tsx`: `/u/` でも OS の動き（`CommunityOsRuntime`。開くと `/api/sky/community-os` などへ通信する）を載せないため、条件に `|| pathname.startsWith('/u/')` を足しただけ。`/noah`・`/princeton` とほかの道の動きは同じ（今ある試験 `tests/noah-standalone.test.mjs` が通る）。
   - `services/sky-web/main-page-policy.mjs`: 本番の入口が、表に無い道を 404 にするため、`/u/<名前>` の形（`/^\/u\/[a-z][a-z0-9_]{2,29}$/i`）を 200 に足しただけ。ほかの道の扱いは同じ。
   - `components/sky-marketplace.tsx`: 作業票の「Agent の詳細の頁（ボタンを 1 つ足すだけ）」に当たる。審査済み Package の詳細の `intro` に、Agent の Package の時だけ「自分のページに載せる」を 1 つ足した。ほかの表示・購入の動きは変えていない。

## 8. 移行がぶつかった時に直す人へ

- 移行は `0072_noah_link_page_stats`。`drizzle/meta/_journal.json` と `drizzle-main/meta/_journal.json` に同じ行（`idx` 52、`when` 4102444800045）を足した。
- `data/database-status.json` と `docs/database-status.md` は、手で書いていない。**`npm run database:status`**（中身は `node scripts/database-status.mjs`）で作り直した。ぶつかったら、両方の移行と `db/schema.ts` を合わせた後に、もう一度 `npm run database:status` を回せば作り直せる。確かめは `npm run database:check`。
- `0073` が先に main に入ったら、この `0072` の `when` が `0073` の値より小さくならないよう直す（`drizzle/README.md`: 後の行は、厳密に大きい `when`）。番号が前後するのは `0069`（`when` が最大）と同じで、許されている。試験の 2 つの数（上の 7 章の 2）も、両方を足した値にする。

## 9. 残った事・本人だけができる事

- **`data/web-security-response-current.json` の作り直し**（3 章の表）。新しい workerd がある所（例: 本人の Mac）で、`npm run build` の後、作った Worker を `127.0.0.1` で動かし、`node scripts/check-web-security-response.mjs http://127.0.0.1:<port> --record-local-production`。これで `tests/release-readiness.test.mjs` の 15 件が通るはず（ほかの入力の hash は合っていた）。`npm run start` は、空の D1 に移行を当てようとして止まる（`drizzle/README.md` の決まり）ので、`npx wrangler dev --config dist/server/wrangler.json --persist-to <Git の外> --port <port> --ip 127.0.0.1` で動かすとよい。
- **本番 D1 への移行 `0072` の適用**（本人の許可が要る。AGENTS.md §6）。当てるまで、数は「準備中」のまま、頁はそのまま開く。
- 本番への公開（Sites）と、公開後の `npm run noah:prod:check`。
- `CHANGELOG.md`・`codex/tasks/00-index.md` の 233 の行・`docs/products/` の Noah の「新しい記録」・地図（`npm run map:sync`）の記録。この作業の決まりで触っていない。`npm run map:check` は今のままで通る。
- `npm run lint:product` を、メモリに余裕のあるマシンで 1 回回す（4 章・3 章のとおり、ここでは型を使う段が止められた）。
- 設計書 5 章の本人が決める事（紹介した人にお金を分けるか、など）は、決めていない。`via` を付けるだけで、お金は動かさない。
- 分からなかった事: 本番の Instagram のアプリの中のブラウザーでの見え方は、確かめていない（手元の Chromium で、Instagram の User-Agent を名乗って開いただけ）。
