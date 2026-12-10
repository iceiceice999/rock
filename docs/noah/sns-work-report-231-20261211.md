# 作業票 231 の作業記録（SNS の自動の返事の本体・守り・画面・インスタのつなぎ役）

2026-12-11、Claude（実装の担当）が書いた。設計は [docs/services/noah-sns-extension.md](../services/noah-sns-extension.md)、作業票は [codex/tasks/231-noah-sns-first-step.md](../../codex/tasks/231-noah-sns-first-step.md)。ブランチは `claude/noah-sns-core-20261211`。この文書は、この後を引き継ぐ担当（作業の会話を見ていない人）のために書いた。

**要点（最初に読む所）**

- 作業票の手順 1〜9 は全部できた。手順 10（CHANGELOG・00-index・docs/products・地図の同期）は、この作業の決まりで行っていない（Fable が後でまとめて書く）。
- 本物の SNS へは 1 件も送っていない。全部を偽の応答で確かめた。本番 D1 への移行と本番への公開もしていない。
- 守りの試験は全部通った（SNS の試験 4 ファイル・53 件、下の 3 章）。画面は 390px・1280px、明るい表示・暗い表示で、はみ出し 0、44px より小さい押す所 0、SNS の口の誤り 0。
- 見直し（Fable）の 5 つも直した（6 章）。そのうち「同時の 2 通」は、Fable の案（受けた順で比べる）では直らない場合があったので、印を付けた順で比べる形にした。

## 1. 画面（スマホの幅 390px）

つなぐ（8 つの札。インスタは偽の鍵とアカウントで「つながっている」。他の 7 つは「準備中」）:

![つなぐ](assets/sns-231/1-connect.png)

型から選ぶ（6 つの型と白紙）:

![型から選ぶ](assets/sns-231/2-templates.png)

ルールを作る（上の 1 行の文の〔 〕を押すと、その欄が開く）:

![ルールを作る](assets/sns-231/3-rule-editor.png)

相手に届く形と、試す（何も送らない・保存しない）:

![試す](assets/sns-231/4-try.png)

ルールの一覧（止める・また動かす・全部を止める）と、記録（他の人の本文は出さない）:

![ルール](assets/sns-231/5-rules.png)

![記録](assets/sns-231/6-records.png)

## 2. やった事（手順ごと）

| 手順 | 結果 | 主なファイル |
| --- | --- | --- |
| 1 純粋な関数 | できた | `lib/noah-sns-core.ts`（ルールの確かめ・当て方・守り・文の作り方・モデルへの文）、`lib/noah-sns-broker.ts`（送る直前の確かめ `authorizeNoahSnsSend`） |
| 2 移行 | できた（本番には当てていない） | `drizzle/0073_noah_sns.sql`、`drizzle-main/0073_noah_sns.sql`、両方の `meta/_journal.json`（`when` は 4102444800046。0072 の分を空けた）、`db/schema.ts`、`data/database-status.json`、`docs/database-status.md` |
| 3 保存と暗号 | できた | `lib/noah-sns-store.ts`、`lib/noah-sns-accounts.ts` |
| 4 本体 | できた | `lib/noah-sns-engine.ts`、`app/api/noah/automation/tick/route.ts`（1 行） |
| 5 インスタのつなぎ役 | できた | `lib/noah-sns-instagram.ts`、`lib/noah-sns-adapters.ts` |
| 6 口 | できた | `lib/noah-sns-api.ts`、`lib/noah-sns-server.ts`、`app/api/noah/sns/**` |
| 7 画面 | できた | `components/noah-sns.tsx`、`components/noah-sns.module.css`、`app/noah/sns/page.tsx`、`app/noah/sns/events/[id]/page.tsx`、`lib/noah-i18n-sns.ts`（6 言語）、`lib/noah-i18n.ts`（登録 1 行）、`components/noah-account-menu.tsx`（本人のメニューのメインメニューのすぐ後に 1 つ） |
| 8 試験 | できた | `tests/noah-sns-core.test.mjs`、`tests/noah-sns-engine.test.mjs`、`tests/noah-sns-instagram.test.mjs`、`tests/noah-sns-api.test.mjs`、`tests/fixtures/noah/sns.mjs` |
| 9 画面を確かめる | できた | 下の 4 章 |
| 10 記録 | この作業の決まりで行わない | Fable が書く |

## 3. 確かめのコマンドと結果

| コマンド | 結果 |
| --- | --- |
| `node --experimental-strip-types --test tests/noah-sns-*.test.mjs` | 53 件すべて通った（core 14・engine 22・instagram 10・api 7） |
| `npm run typecheck`（ヒープを 4GB にして実行） | SNS のファイルの誤り 0。誤りは `lib/legal-ai.ts`・`lib/legal-intake.ts`・`lib/patent-ai.ts` の 3 件だけで、生成されるファイル `lib/generated/private-content.ts` が無い事による既存の物（この作業と関係ない） |
| `npm run lint:product` | 誤り 0 |
| `npm run schema:check` | 通った（214 表、migration と journal が一致） |
| `npm run database:check` | 通った（291 表） |
| `npm run map:check` | 通った（役割なし 0） |
| 全部の試験（`--test-concurrency=1`） | 下の 3.1 |

注意: `npm run typecheck` は、このマシン（7GB）では Node の既定のヒープ（2GB）で止まる。`NODE_OPTIONS=--max-old-space-size=4096` を付けて回した。

### 3.1 全部の試験

`node --experimental-strip-types --test --test-concurrency=1 tests/*.test.mjs` を 1 回回した（2026-12-11、ブランチの途中の版。877 ファイル）。6,870 件のうち、通った 6,777・失敗 88・飛ばした 5。

失敗した 23 ファイルを、この枝を切った所（merge-base）の元のコードでも回して比べた。元のコードでも同じ失敗が 68 件あった（`migration-aliases` 24・`rockstar-device-authorization-ui` 13・`noah-draft-storage-panel` 4・`mcp-connector` 3・`noah-maintenance-ui` 3・`noah-operation-panel` 3 など。node:sqlite の安全な API が無い、`@/components/noah-locale` が解決できない、など、この作業と関係ない理由）。

この作業のせいで増えた失敗は 20 件で、次のとおり。

| 試験 | 件数 | 理由 | 今 |
| --- | --- | --- | --- |
| `tests/release-readiness.test.mjs` | 15 | 本人のメニューの入口を `components/noah-shell.tsx` に足した事で、殻のファイルを見張る記録の値が合わなくなった | **直した**（殻を元に戻し、入口を `components/noah-account-menu.tsx` に移した。40 件すべて通る） |
| `tests/noah-home-unification.test.mjs` | 2 | メインメニューの並びと `nav` の数を決め打ちしている | **直した**（同じ。メインメニューの外の `div` に置いた。全部通る） |
| `tests/migration-union.test.mjs` | 2 | 移行ファイルの一覧（`'0071_noah_teikibin_consents.sql'` で終わる）と、最後の `when`（`4102444800044`）を数字で決め打ちしている。`0073` を足すと必ず外れる | **残っている**。試験は書き換えない決まりなので、本人（Fable）の判断に渡す。直すなら、一覧に `'0073_noah_sns.sql'` を足し、`4102444800044` を `4102444800046` にする（`0072` が先に入れば、その分も） |
| `tests/database-status.test.mjs` | 1 | 表の数 `287` を数字で決め打ちしている。`0073` で 4 表を足したので 291 | **残っている**。同じく判断に渡す。直すなら `287` を `291` にする（`0072` の表の分も足す） |

過去の移行（0069・0071）でも、この 2 つの試験の数は、main を取り込む時にまとめて直されてきた（`git log -- tests/database-status.test.mjs`）。

## 4. 画面の確かめ（手順 9）

手元で `npm run dev -- --port 4231` を起こし、Playwright（Chromium）で `/noah/sns` を開いた。本人は、手元だけで効く `ROCKSTAR_LOCAL_DEVELOPMENT_USER_ID`（`local-preview:rockstar-owner`。`vite.config.ts` が入れる）で開いた。

1. 鍵も表も無い状態: 画面は開き、「準備中」と出た。例外は出なかった。
2. 偽の状態: 環境変数（`NOAH_SNS_TOKEN_KEY`・`NOAH_IG_APP_ID`・`NOAH_IG_APP_SECRET`・`NOAH_IG_VERIFY_TOKEN` は全部、偽の値）を渡して起こし、手元の D1（`.wrangler/state`）にだけ `0073` を当て、偽のアカウント（暗号にした偽のトークン）と偽の記録 5 件を入れた。終わった後、手元の D1 の状態は消した。
3. 型から 1 つ（「コメントの言葉に、リンクを DM で送る」）を開き、アカウントを選び、見本のリンクを替え、試した（当たる・当たらないの両方）。下書きを保存し、「このルールで自動に送る」で動かし、止め、また動かし、止めた。「全部を止める」と「全部をまた動かす」、記録の 1 件の頁まで通した。390px の明るい表示と 1280px の暗い表示の両方で通した。

| 状態 | 幅と表示 | 横のはみ出し | 44px より小さい押す所 | コンソールの誤り |
| --- | --- | --- | --- | --- |
| 鍵も表も無い | 390・1280 × 明るい・暗い（4 通り） | 0 | 0 | 1（下の注） |
| 偽のアカウントと記録 | 390・1280 × 明るい・暗い（4 通り） | 0 | 0 | 1（下の注） |
| 作る → 試す → 動かす → 止める（8 画面） | 390 明るい・1280 暗い | 0 | 0 | 1（下の注） |

注: 誤り 1 件は、Noah の殻が読む `/api/noah/tiger-reward` の 503（手元にその表が無いため。既存の口で、SNS の口ではない）。SNS の口の誤りは 0。

画面の確かめで見つけて直した事: (1) 画面が `lib/noah-sns-core.ts` を読むと `lib/decision/policy.ts` から `node:crypto` まで読み込まれ、ブラウザで誤りになっていた。送る直前の確かめを `lib/noah-sns-broker.ts`（サーバーだけが読む）に分けた。(2) 狭い札の「準備中」が 2 行に割れていた。(3) 文の 1 行のつなぎの言葉が途中で割れていた。

## 5. 設計書 1 章の Jev の合格条件を、試験で測った数

| 合格条件 | 測った数 | 試験 |
| --- | --- | --- |
| 署名の合わない知らせからの反応 | 0 件（保存 0 件・通信 0 回） | `noah-sns-api`「知らせの口」 |
| 同じ出来事への二重の反応 | 0 件（同じ知らせ 3 回・知らせと読みに行く形の両方・同時の 2 つで、送信 1 回） | `noah-sns-engine`「同じ知らせが 2 回」「ほぼ同時の 2 つ」 |
| 時間の窓の外で送った数 | 0（8 日前のコメントへの DM、25 時間前の DM への返事） | `noah-sns-engine`「8 日前」 |
| 動かしていないルール・つないでいないアカウント・別の相手へ送った数 | 0（下書き・止めた・期限切れ・中身を変えた後・つないでいないアカウント。別の相手は 409） | `noah-sns-engine`「承認していない」、`noah-sns-core`「authorizeNoahSnsSend」 |
| 受け取った文を命令として実行した回数 | 0（命令どおりの文を返す偽のモデルでも、そのリンクは送られない） | `noah-sns-engine`「受け取った文の命令に従わない」 |
| 守りを通らなかった文を送った数 | 0（代わりの文に替わる。代わりの文も外れたら送らない） | `noah-sns-engine`「モデルの文が守りに外れたら」 |
| ルールに無いリンクを送った数 | 0 | 同上、`noah-sns-core`「守り」 |
| 1 日の上限を超えた数 | 0（順に来た時・同時に 3 人の時） | `noah-sns-engine`「1 日の上限」「ほぼ同時の 2 つ」 |
| 本人が止めた後の送信 | 0 件（ルールを止めた・全部を止めた・外した） | `noah-sns-engine`「全部を止める」 |
| 公式の口を通さない操作 | 0 件（通信先は `graph.instagram.com` の口だけ。共有された投稿の `payload.url` を取りに行く通信 0 回） | `noah-sns-instagram`「本体とつなげた時」 |

## 6. 見直し（Fable）の 5 つの結果

1. **電話番号の判定**: 日付（`YYYY-MM-DD`・`YYYY/MM/DD`・`YYYY.MM.DD`・`YYYY年M月D日`・`M/D`・`M月D日`）・時刻（`H:MM`・`H時M分`）・値段（`¥`・`$`・`円`）を空白に置き換えてから数える形にした（`noahSnsHasPhone`）。「2026-12-11 10:00 に開きます」「12/24 18:00〜21:00」「¥1,200,000,000」は通り、「090-1234-5678」「+81 90 1234 5678」「０９０１２３４５６７８」は `contact` で外れる。
2. **同時の 2 通**: 送る前に、その出来事の行に `status = 'sending'` と `rule_id` を書き、その後で「自分より先の印（`sending`・`sent`）」を数える形にした。**Fable の案と違う所**: 「先」を `received_at` の順で決めると、後に受けた方が先に数え終えて送り、先に受けた方も後で数えて送る、という 2 通が起きる。だから、印を書いた順で決める。印の時刻（`processed_at`）は、そのルールの今までの印より必ず大きい値にする（1 つの UPDATE の中で `max(今, 今までの最大 + 1)`。D1 は 1 文ずつ順に動くので、印の順は必ず決まる）。印を書いた行は、終わった時も `processed_at` を変えない。`sending` のまま 10 分たった行は、`tick` が `failed`（`stuck`）にする（送り直さない）。試験: 同じ相手の 2 つを両方の順で `Promise.all` して送信 1 回、上限 1 で 3 人を同時にして送信 1 回、止まった印が `stuck` になる。移行 `0073` の `status` に `sending` を足した（まだどこにも当てていないので、同じ番号のまま直した）。
3. **事実を作らない決まり**: モデルへの決まりの文に「目的と『必ず入れる事』に書いていない事実（値段・日時・在庫・場所・約束）を作らない。分からない事は、分からないと書き、持ち主が後で返すと伝える。」を足した。
4. **同意の state の鍵**: **前は分けていなかった**（`noah-sns-state-v1\0` を前に付けた `NOAH_SNS_TOKEN_KEY` を、そのまま HMAC の鍵にしていた）。HKDF（情報 `noah-sns-state-v1`）で作った別の鍵にした。試験は、署名が、生の鍵とも前の形とも違う事を見る。
5. **欄ごとの理由**: 決めた文 1 つずつに守りを当て、外れた理由（`GUARD_MESSAGES`）を、その欄のすぐ下に赤字で出す（`aria-invalid`・`aria-describedby`）。他の欄も、確かめの結果が指す欄の下に出す。画面で確かめた: `@shop へどうぞ` → 「返事の相手ではない人を @ で呼んでいます。相手の名前は {name} で入れてください。」、一覧に無いリンク → 「『入れてよいリンク』に無いリンクがあります。」、電話番号 → 「メールアドレスや電話番号があります。」、日付だけの文は通る。どれかが外れている間、保存は押せない。

## 7. 公式の頁で確かめた事（作業票の「Claude が確かめていない事」）

自分で組み立てた URL は許可が取れず読めなかった。検索で見つけた公式の頁を読んだ。読めたのは頁の写し（2026-10 の物）で、12 月の最新版とは限らない。

| 事 | 結果 | 読んだ頁 |
| --- | --- | --- |
| 同意の画面・トークンの受け取り・長い期限への交換・更新 | 同意: `https://www.instagram.com/oauth/authorize`（`client_id`・`redirect_uri`・`response_type=code`・`scope`・`state`）。短いトークン: `POST https://api.instagram.com/oauth/access_token`（`client_id`・`client_secret`・`grant_type=authorization_code`・`redirect_uri`・`code`。返り値は `data[]` の `access_token`・`user_id`・`permissions`）。長いトークン（60 日）: `GET https://graph.instagram.com/access_token?grant_type=ig_exchange_token&client_secret=…&access_token=…`。更新: `GET https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=…`（24 時間たった、期限の前のトークンだけ）。**更新はまだ作っていない**（8 章）。 | https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/business-login.md |
| 自分の投稿の一覧の引数 | 頁にあるのは `since`・`until` だけ。`fields`・`limit` の説明は無かった。作りは `fields=id,timestamp&limit=5`（**頁で確かめられなかった**）。 | https://developers.facebook.com/documentation/instagram-platform/instagram-graph-api/reference/ig-user/media.md |
| 投稿のコメントの一覧の引数 | 「1 回で 50 件まで」「新しい順」「時刻で絞れない」。既定の欄は `id`・`text`・`timestamp`。コメントの欄に `from`・`username`・`parent_id`・`media` がある。作りは `fields=id,text,timestamp,from,username,parent_id&limit=50`（`limit` の説明は頁に無かった）。 | https://developers.facebook.com/documentation/instagram-platform/instagram-graph-api/reference/ig-media/comments 、https://developers.facebook.com/documentation/instagram-platform/instagram-graph-api/reference/ig-comment.md |
| 版の番号 | Graph API の版の表で最新は v26.0（2026-07-29）。Send Messages と Comment Moderation の例も v26.0。作業票の v27.0 は、読めた頁では確かめられなかった。`IG_GRAPH_VERSION = 'v26.0'` にした。 | https://developers.facebook.com/docs/graph-api/changelog/versions 、https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/messaging-api.md 、https://developers.facebook.com/documentation/instagram-platform/comment-moderation.md |
| `timestamp` の単位 | 知らせの例の `time` は 10 桁（秒）。DM の `timestamp` の例は読めた頁に無かった。10 桁は秒・13 桁はミリ秒・ISO の文字列も読む関数にした（`igTimeMs`）。 | https://developers.facebook.com/docs/instagram-platform/webhooks |
| コメントへの返事の文の上限 | 頁に書いていない。300 字にした。返事は最上位のコメントにだけ付く、隠したコメントとライブには返せない、と書いてある。 | https://developers.facebook.com/documentation/instagram-platform/instagram-graph-api/reference/ig-comment/replies.md |

読めなかった頁: `webhooks/examples.md`（相手の会社の側の誤りで取れなかった）、`ig-media/comments.md`（同じ）。

## 8. 作業票と違う形にした所と、後に続くつなぎ役の担当が知るべき事

**違う形にした所**

- 送る直前の確かめは `lib/noah-sns-broker.ts` に置いた（作業票は `lib/noah-sns-core.ts`）。画面が core を読むため、`lib/decision/policy.ts`（`node:crypto` を読む）を画面に持ち込まないように分けた。中身は作業票のとおり。
- `noah_sns_accounts` の `(provider, account_id)` の一意は、外した（`revoked`）行を除く形にした。外した後に、別の人がつなぎ直せるようにするため。
- `noah_sns_events` に `processed_at`（1 日の上限と同時の 2 通に使う）と `claimed_at`（知らせの直後と時刻の合図が、同じ出来事を同時に処理しないため）を足した。`status` に `sending` を足した。モデルの 1 日の枠の数を数える表 `noah_sns_model_usage` を足した（文の中身は持たない）。
- ルールの命令に `draft`（止めたルールを下書きに戻す）を足した。止めたルールは承認が消えるので、下書きに戻して確かめ直す道が要る。
- 名前の無いブラウザの席（`noah-browser:`）は、サインインしていない扱いにした（SNS をつなぐには本人のアカウントが要る）。
- 試す（preview）は、モデルを呼んだ時だけ 1 日の枠の回数を数える（数を 1 つ書く。ルールと出来事は保存しない）。
- インスタの `replyAllowsLinks` は偽（公開の返事にリンクを入れない。リンクは DM で送る）。
- 型「@ で呼ばれたら知らせる」: インスタのつなぎ役は `mention` をまだ受けないので、開くと「コメントが来たら知らせる」になり、その事を画面に 1 行出す。

**つなぎ役の型の最終形**（`lib/noah-sns-core.ts` の `NoahSnsAdapter`）

作業票の形に、次を足した: `connectUrl(state, config, redirectUri)` と `finishConnect(code, config, deps, redirectUri)` に `redirectUri` を渡す。`afterConnect(account, config, deps)`（つないだ後の用意。返り値は `error_code`、成功は `null`）。`setupNote(config)`（「準備中」・「審査の前」の 1 行）。

**つなぎ役の足し方**

1. `lib/noah-sns-<provider>.ts` に `NoahSnsAdapter` を 1 つ書く（SNS の決まりは全部この中に閉じ込める。本体に書かない）。`parseWebhook` は例外を投げず、形の違う物は捨てる。`eventKey` は `'<provider>:<kind>:<相手の会社の ID>'`。画像や動画の場所は `shares` に入れない。
2. `lib/noah-sns-adapters.ts` の `noahSnsAdapters()` に 1 行足す（札の文は `NOAH_SNS_CARDS` に既にある）。
3. 従量の口（`pricing: 'metered'`）は、送る直前の確かめが 422 で止める。Wallet の確かめ（task 236）を `lib/noah-sns-broker.ts` に足すまで送らない。
4. 試験は `tests/fixtures/noah/sns.mjs`（node:sqlite の D1 と偽のつなぎ役）を使う。
5. 知らせの口・同意の口・一覧の口は `app/api/noah/sns/[provider]/…` で、つなぎ役を足すだけで動く。

## 9. 残った事・本人だけができる事・分からなかった事

**残った事**

- トークンの更新（60 日で切れる）を、まだ作っていない。`refresh_access_token` を `tick` で呼ぶ形が要る。
- モデル: このリポジトリには、すぐ文を返すモデルの呼び出しが無かった（Noah クラウドは非同期の仕事の形）。`lib/noah-sns-server.ts` は、Workers AI の結び付け（`AI`）がある時だけ `generate` を入れる。今の設定には `AI` が無いので、モデルが書く形のルールは「うまく書けない時の文」で動く。返り値の形（`output_text` など）は本物で確かめていない。
- 受け取り箱（task 234）と本人への知らせ: 今は無いので、受け取り箱・知らせのルールは `skipped`（`inbox-unavailable`・`notify-unavailable`）と記録される。同じ失敗 3 回で止まった事も、本人へは知らせない（一覧に理由が出る）。
- インスタの `mention`（@ で呼ばれた）は受けていない。
- 自分の投稿の一覧の `fields`・`limit` は、公式の頁で確かめられなかった（7 章）。
- 検証のエラー文のうち、数を入れて作る文（「1〜40 字で入れてください」など）は、6 言語の辞書に無い（日本語で出る）。

**本人だけができる事**（設計書 7 章のとおり）

Meta の開発者の画面でのアプリ作り・会社の確認・審査の申請・アプリを Live にする事。本番の秘密に `NOAH_SNS_TOKEN_KEY`（16 進 64 字）・`NOAH_IG_APP_ID`・`NOAH_IG_APP_SECRET`・`NOAH_IG_VERIFY_TOKEN`（と、審査の後に `NOAH_IG_REVIEWED=1`）を入れる事。本番 D1 に `0073` を当てる許可。

**分からなかった事**

- インスタの DM の知らせの `timestamp` の桁（頁に例が無かった）。
- 版 v27.0 が出ているか（読めた頁の写しは 2026-10 の物）。

## 10. コミットと push

コミットは `git log --oneline origin/main..HEAD` で見られる（作者は noellesugar99、手順ごと）。この文書のコミットの後に、ブランチ `claude/noah-sns-core-20261211` を `origin` へ push した（PR は作っていない。merge もしていない。main へは push していない）。push の結果は、この節の下の行に書き足す。

この時点で `origin/main` は、この枝を切った後に 27 コミット進んでいた。`git merge-tree` で、取り込んでもぶつかる所は無い事を確かめた（取り込みはしていない）。

push の結果（2026-12-11）: `git -c push.negotiate=true push -u origin claude/noah-sns-core-20261211` が通った（`5248278f..ef30fcb6`。リモートの枝は前に `5248278f` まであり、そこからの早送り）。`git status -sb` は `## claude/noah-sns-core-20261211...origin/claude/noah-sns-core-20261211`（差 0）。この行を足したコミットも、同じ枝に push した。
