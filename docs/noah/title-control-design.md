# 名義と一緒に運用の権限を渡す: 今の仕組みを読んだ結果と、設計の案（task 223 の段 1）

作成: 2026-12-11（Claude Opus 5.5）。[task 223](../../codex/tasks/223-noah-title-control-and-care.md) の 1.2 の 9 つの問いへの答えです。設計の正本は [Agent の市場の設計書](agent-market.md) の 5.1 と 6 章です。

- 2026-12-11: 段 2 を、引き継ぎ書（`docs/noah/agent-market-handover-20261211.md`）の判断 1〜3 で作った（PR #281）。名義の単位は公開した包みの `tool_id`。売り買いが終わると、包みの持ち主を買った人に書き換え、前の販売の条件を止め、設定を写し（つなぎ先は写さない）、手入れを「自分でする」に戻す（`lib/noah-title-control.ts`）。手入れの選び方は `lib/noah-title-care.ts`。下の 0 章の「止まる」は、判断 1 で答えが出た。5 章の 6（環境変数の対応を表に移す）は、判断 1 の理由 3 で、しない。

**この文書は、読んだ結果と案だけです。コード・設定・表の下書きは、1 行も変えていません。** 段 2（作る事）は、本人がこの文書を見て「はい」と言ってから、task 223 を書き直して進めます。

答えごとに、読んだ file と行を書きます。行の番号は、main の `2ed23a5d` の物です。読んでいない所は「読んでいない」、分からない所は「分からない」と書きます。推測で埋めていません。

## 0. 先に、一番大事な事

**今の Noah には、「Agent」を指す名前が 4 種類あり、持ち主も、その名前ごとに別々に記録されています。** 名義（アキラ決済の `agent_ref`）を 1 つ書き換えても、残りの 3 つの持ち主は動きません。どの名前を「名義の単位」にするかが、まだ決まっていません。

| 名前の種類 | どこにあるか | 持ち主の記録 |
| --- | --- | --- |
| 載せた Agent の元（アップロード） | 表 `noah_agent_uploads` の `id` | 列 `owner_id` |
| 公開した包み（Package） | 表 `sky_tool_packages` の `package_key`（`tool_id@版`） | 列 `user_id` |
| 組み合わせ（Eve が作る・人が作る） | repo の中の file（`data/eve-combinations/*.json`）の `id` と版 | 項目 `author`（`eve` か、人の id） |
| 遺伝子の記録の個体 | `lib/noah-genome.ts` の `ref`（「id@版」） | 項目 `maker`（作った人。売っても変えない） |

task 223 の 3 章の「止まって、本人に聞く事」の 2 つ目（「持ち主の種類が 1 つにまとまっておらず、書き換えに、今ある物の作り直しが要る時」）に当たります。**ここで止まります。** 下の答えは、この前提で書きました。

## 1. 今、Agent の「持ち主」は、どこに、何種類あるか

| 持ち主の種類 | 表・file | 列・項目 | 根拠 |
| --- | --- | --- | --- |
| 載せた人（元の file を持つ人） | `noah_agent_uploads` | `owner_id`。読む・消すは、全部 `owner_id = ?` で絞る | `lib/noah-agent-store.ts` 22 行（`row`）、25 行（`list`）、56〜57 行（`remove`） |
| 公開した人（包みの持ち主） | `sky_tool_packages` | `user_id`。同じ `tool_id` を、別の人は登録できない | `lib/sky-tool-package-store.ts` 59〜62 行（`create` の `WHERE NOT EXISTS (… tool_id = ? AND user_id <> ?)`） |
| 売る人（販売の条件と、売上の受取先） | `sky_commerce_offers`・`sky_commerce_sellers` | `seller_user_id`・`user_id`。受取先は `account_id`（Stripe の口座） | `lib/sky-commerce-store.ts` 21〜23 行、48〜60 行。`lib/sky-commerce.ts` 253 行（「自分のツールだけ販売設定できます」） |
| 注文の売り手 | `sky_commerce_orders` | `seller_user_id`（注文の時に固定） | `lib/sky-commerce.ts` 290〜295 行（`reserveOrder`）。`lib/sky-commerce-store.ts` 12〜19 行 |
| Agent の設定を持つ人 | `sky_agent_settings` | `owner_user_id` | `lib/sky-agent-library-store.ts` 11 行、65〜66 行 |
| つなぎ先（外の道具との接続）を持つ人 | `sky_connections` | `user_id`（道具ごと） | `lib/sky-agent-library-store.ts` 12 行 |
| 組み合わせを作った人 | repo の file（`data/eve-combinations/*.json`） | `author`（`eve` か `person` と id） | `lib/eve-combination.ts` 53 行。`lib/eve-combination-catalog.ts` 7〜10 行（file を読む） |
| 作者の分を受け取る人（収益の記録の側） | 環境変数 `NOAH_REVENUE_AUTHOR_OWNERS`（作者の id → 利用者の id） | `authorOwners` | `lib/noah-revenue-operation.ts` 30〜36 行、98〜106 行（`revenueAuthorRelation`） |
| 外の稼ぎ口の口座（運用する人の口座） | 環境変数 `NOAH_REVENUE_OPERATOR_ACCOUNTS`（利用者の id → 外の口座） | `operatorAccounts` | `lib/noah-revenue-operation.ts` 35 行、83〜88 行 |
| 遺伝子の記録の作った人 | `lib/noah-genome.ts` の記録 | `maker` | `lib/noah-genome.ts` 42 行 |
| 名義（作者の分を受け取る人） | `noah_akira_titles`（下書き。本番に無い） | `owner_id`。足すだけ（直す・消すは DB が断る） | `docs/contracts/noah-akira-v1.sql` 280〜299 行 |

分かっていない事:

- `noah_agent_uploads`・`sky_tool_packages`・組み合わせの file・遺伝子の記録の 4 つを、互いに結ぶ表があるか。`sky_tool_packages.create` は、元の file の行（`noah_agent_uploads`）を `owner_id` が同じ事で確かめています（`lib/sky-tool-package-store.ts` 63〜65 行）。組み合わせの file と包みを結ぶ所は、読んだ範囲には、ありませんでした。**分からない。**
- 環境変数の 2 つ（`AUTHOR_OWNERS`・`OPERATOR_ACCOUNTS`）は、本番で誰が書き換えているか。**分からない。** 名義を売ると、ここも書き換える事になります。今は人が設定を直す形です。

## 2. その持ち主を見て、動きを決めている所

入口ごとに、どの列を見ているかです。

| 動き | 入口 | 見ている列 | 根拠 |
| --- | --- | --- | --- |
| 載せる | `POST /api/noah/agents`（`lib/noah-agent-api.ts` の `create`） | `noah_agent_uploads.owner_id`（入れる時に、押した人を書く。1 人 100 個まで） | `app/api/noah/agents/route.ts` 3 行。`lib/noah-agent-store.ts` 30〜36 行 |
| 自分の Agent を読む | `GET /api/noah/agents`・`GET /api/noah/library` | `owner_id`・`owner_user_id`。買った人は、払った注文がある版だけ読める | `lib/noah-agent-api.ts` 57・60 行。`lib/noah-library.ts` 12〜18 行 |
| 元の file を読む | `noahAgentStore(...).sourceKey` | `owner_id` | `lib/noah-agent-store.ts` 29 行 |
| 消す | `lib/noah-agent-api.ts` の削除 | `owner_id` | `lib/noah-agent-api.ts` 175 行。`lib/noah-agent-store.ts` 56〜57 行 |
| 公開する（包みを作る） | `POST /api/noah/publisher` ほか（`app/api/sky/tool-packages`・`app/api/sky/telegram/build`） | `sky_tool_packages.user_id` | `app/api/noah/publisher/route.ts` 6 行。`lib/noah-publisher.ts` 96〜101 行。`app/api/sky/tool-packages/route.ts` 64 行 |
| 公開の提出・取り下げ | `lib/noah-publisher.ts` の `transition`（`submit`・`withdraw`） | `user_id`（`getOwner`・`publishDeclared`・`withdraw`） | `lib/noah-publisher.ts` 103〜116 行。`lib/sky-tool-package-store.ts` 99〜116 行、147〜160 行 |
| 値段を決める（販売の条件） | `POST /api/sky/commerce/offers`（`saveOffer`） | `sky_tool_packages.user_id` と押した人が同じ。受取先の登録が済んでいる | `lib/sky-commerce.ts` 246〜268 行 |
| 売上を見る・返金する | `GET /api/sky/commerce/seller`・`POST …/refund` | `sky_commerce_orders.seller_user_id` | `lib/sky-commerce.ts` 215〜224 行、338〜342 行 |
| 買う | `POST /api/sky/commerce/checkout` | 自分の出品は買えない（`item.userId === userId`）。受取先は、販売の条件の持ち主の口座 | `lib/sky-commerce.ts` 269〜315 行（281〜284 行） |
| Agent の設定を直す | `skyAgentLibraryStore(...).save` | `sky_agent_settings.owner_user_id` | `lib/sky-agent-library-store.ts` 26〜66 行 |
| 作り直しを採用する | `eveAdoptRebuild`（関数。入口は読んでいない） | 押した人が `person` である事だけ。持ち主かどうかは、この関数では見ていない | `lib/eve-combination-rebuild.ts` 222〜230 行 |
| 版を上げる | 公開では、版ごとに別の `package_key`（`tool_id@版`）。組み合わせは、新しい版の file を足す | `user_id`・file の `author` | `lib/sky-tool-package-store.ts` 59〜62 行。`lib/eve-combination-rebuild.ts` 1〜11 行（「元の版は書き換えない」） |
| 鍵や設定を読む | つなぎ先は `sky_connections.user_id`。開発者の鍵（`app/api/sky/developer-tokens`）は、読んでいない | `user_id` | `lib/sky-agent-library-store.ts` 12 行 |

読んでいない入口: `app/api/sky/developer-tokens/route.ts`、`app/api/noah/operations/route.ts`、`app/api/work-jobs/route.ts` の Agent に結び付いた仕事。

## 3. 持ち主を、別の人に書き換えた時、壊れる物

| 壊れる物 | 理由 | 根拠 |
| --- | --- | --- |
| 売上の受取先 | 販売の条件と注文は、売り手の Stripe の口座（`account_id`）を持っています。持ち主だけを書き換えると、次の注文の代金が、前の持ち主の口座へ行きます | `lib/sky-commerce.ts` 282〜295 行（`accountId: seller.accountId`）。`lib/sky-commerce-store.ts` 12〜19 行 |
| 進行中の注文と返金 | 注文の `seller_user_id` は、注文の時に固定です。返金は、その人しか押せません | `lib/sky-commerce.ts` 338〜341 行 |
| 外の稼ぎ口の口座 | 収益の証憑は、運用する人の外の口座（`operatorRef`）で照合します。持ち主が替わると、買った人の口座は、まだ登録されていません | `lib/noah-revenue-operation.ts` 83〜88 行 |
| 作者の分の受け取り | `authorRelation` は、作者の id → 利用者の id の対応（環境変数）で決まります。書き換えない限り、前の持ち主が「作者」のままです | `lib/noah-revenue-operation.ts` 98〜106 行 |
| つなぎ先 | `sky_connections` は人ごとです。前の持ち主のつなぎ先を、買った人は使えません（使えてはいけません）。Agent の設定が、前の持ち主のつなぎ先を前提にしている時、その工程は止まります | `lib/sky-agent-library-store.ts` 12 行 |
| 元の file の読み出し | 元の file の鍵（`source_key`）は、`owner_id` で絞って読みます。包みの元（`artifact.uploadId`）も、同じ持ち主の行を確かめます | `lib/noah-agent-store.ts` 29 行。`lib/sky-tool-package-store.ts` 63〜65 行 |
| 同じ `tool_id` の次の版 | `tool_id` は、最初に登録した人の物です。持ち主を替えても、`tool_id` の行が前の人の物なら、買った人は次の版を登録できません | `lib/sky-tool-package-store.ts` 62 行 |
| 前の持ち主の端末で動く物 | Mac で動かす仕事（Runner）が Agent に結び付いているか。**読んでいない。分からない。** | — |
| 前の持ち主の下書き | 作り直しの提案は、関数の答えで、保存する所を読んでいない。**分からない。** | `lib/eve-combination-rebuild.ts` 1〜11 行 |

## 4. コードと設定の中身を、買った人が読めるようにする所・読めないようにする所

- **今、作った人だけが読める物**: 元の file（`noah_agent_uploads` の `source_key`・`original_key`）。`owner_id` で絞っています（`lib/noah-agent-store.ts` 29 行）。Agent の設定（`sky_agent_settings`）も、持ち主だけです（`lib/sky-agent-library-store.ts` 11 行）。
- **今、買った人も読める物**: 払った注文がある版の、公開した包みの中身（`manifest`。つなぎ先の URL を含む）。`lib/noah-library.ts` 13〜18 行と、`lib/sky-commerce.ts` 97〜111 行（`endpointUrl`・`releaseManifestSha256`）。
- **読めるようにする所の案**: 名義の持ち主を、`noah_agent_uploads` の読み出しで「持ち主と同じ」と数える 1 か所（`row` の条件）に足す。ただし、元の file の中に前の持ち主の鍵が書いてあるかは、**分からない**（file の中身の決まりを読んでいない）。だから、先に「元の file に鍵を書かない」決まりがあるかを確かめる必要があります。
- 買った人が、中身を Noah の外へ持ち出せるかは、設計書の 12 章の問 9 の答え（本人）と、質問表の Q47 の答えを待ちます。

## 5. 書き換えを、名義の記録と同じ時に行うには

名義の記録を足す所は、task 217 の `tradeFinish`（task 221 では、`title.balance.received` の中）です。その中で、次を 1 つの「書き換え」として呼ぶ形を、案として書きます。**作るのは、本人の「はい」と、0 章の「名義の単位」が決まった後です。**

1. 名義の記録を足す（`noah_akira_titles`。`cause = 'trade'`）。
2. 運用の権限を書き換える（下の 3〜5 を、名前の種類ごとに 1 行ずつ。どの行も「まだ書いていなければ書く」形）。
3. 公開した包み: `sky_tool_packages.user_id` を書き換えるか、新しい持ち主の名前で「持ち主の付け替え」の表を足す。今の表は `user_id` を直に見ているので、書き換えの方が、入口の直しが少ないです（`lib/sky-tool-package-store.ts` 99・110・147 行の 3 か所が `user_id` を見ている）。
4. 販売の条件: 前の持ち主の販売の条件を止める（`active = 0`）。買った人が、自分の受取先を登録してから、新しい販売の条件を作る。代金の受取先を、自動で付け替えません。
5. 元の file と Agent の設定: 名義の持ち主にも読み出しを許す（4 章）。`sky_agent_settings` は人ごとなので、買った人の分を、前の持ち主の設定から写して作る（つなぎ先は写さない。6 番の決まり 3）。
6. 収益の記録の対応（環境変数の 2 つ）: 今は人が設定を直す形です。名義の売り買いでは、この 2 つを表に移さないと、自動で書き換えられません。**ここは、作り直しが要ります。**

途中で止まっても、もう一度呼べば続きを書ける形にするため、2 の各行は「名義の記録の `trade_id` を持つ行が、まだ無い時だけ書く」にします（task 217 の手順 8 の 4 と同じ書き方）。

## 6. 手入れの選び方を、どこに持つか

案です。

- 新しい表 `noah_title_care`（名前は候補）。列: `agent_ref`・`owner_id`・`mode`（`'self'` か `'eve'`。既定は `'self'`）・`cap_minor`（月の上限。最初の値は 3,000 円。設計書の 6 章）・`updated_at`。
- 変えた記録は、足すだけの別の表（`noah_title_care_log`。いつ・誰が・前の値・次の値）。名義の記録と同じく、直す・消すを DB が断る形。
- 持ち主が替わったら、`mode` は `'self'` に戻す（前の持ち主の「任せる」を、買った人に引き継がない）。
- 設定 `careOpen`（既定は偽）。偽の間は、`'eve'` を選べない。

今ある物で、使える物: 月の上限の考え方（アキラ決済の `capDefaultMinor`・`capMaxMinor`。`lib/noah-akira-config.ts` の `AKIRA_DECIDED`）。

## 7. 「Eve に任せる」で、Eve が本人に聞かずにしてよい事・してはいけない事

今の Eve の入口に、設計書の 6 章の表を当てはめました。

| Eve の動き | 今の決まり | 任せた時 | 根拠 |
| --- | --- | --- | --- |
| 作り直す工程を選ぶ（`eveRebuildTargets`） | 本人に聞かずに選んでよい | 同じ | `lib/eve-combination-rebuild.ts` 34〜49 行 |
| 候補を試運転する | 試す予算（`budget.trialYen`）の内側だけ。外への送信はしない | 同じ。予算は、月の上限の内側 | `lib/eve-combination-rebuild.ts` 1〜11 行・183〜184 行。[決まり](../services/agent-engineering-rules.md) の 8 章の 2 |
| 新しい版を作る | 元の版は書き換えない | 同じ | `lib/eve-combination-rebuild.ts` 1〜11 行。決まりの 12 章の 3 |
| 新しい版を採用する（入れ替え） | **本人が押す**（`eveAdoptRebuild` は `person` だけ） | 範囲を決めた「うん」を先にもらう形にするなら、ここを変える事になる。**Jev の合格が要る**。Eve は自分が作った版を合格にしない | `lib/eve-combination-rebuild.ts` 225〜226 行。決まりの 12 章の 4。AGENTS.md §7 |
| 値段を変える | 持ち主だけ（`saveOffer`） | 持ち主に聞く | `lib/sky-commerce.ts` 246〜268 行 |
| 公開をやめる | 持ち主だけ（`withdraw`） | 持ち主に聞く | `lib/noah-publisher.ts` 116 行 |
| 売る | — | 持ち主に聞く（名義の売り買いは、持ち主の操作だけ） | task 217 の手順 6 |
| 月の上限を超える | — | 持ち主に聞く | 設計書の 6 章 |
| お金・外への送信・登録・個人の情報 | 本人の番を飛ばさない | 同じ | 決まりの 12 章の 9 |

Jev の合格が要る所: 入れ替える版の全部（試運転の合格と、採用の前の合格）。今の採用の関数（`eveAdoptRebuild`）は、合格を受け取っていません。入れ替えの前に、Jev の合格を確かめる所を足す必要があります（決まりの 12 章の 4）。

「任せる」を、決まりの 8 章の 3（「使い始めるのは、本人が『うん』と言った後だけ」）に合うと数えてよいかは、本人が決めます（設計書の 12 章の問 6）。

## 8. 利用料の請求

- 帳簿の行の種類には、もう `agent_usage` と `cloud_usage` があります（`lib/noah-akira.ts` 9 行）。月の上限を見るのは、この 2 つです（`lib/noah-akira.ts` 250 行からの `akiraCanCharge`。上限が 0 なら `cap_required`、超えたら `cap_exceeded`）。
- 案: Eve が任された手入れで使った分は、`agent_usage` の行にし、行の中身（`detail`）に `{ care: true, agentRef }` を入れる。こうすると、今ある月の上限の仕組みが、そのまま効きます。
- この行が、[task 222](../../codex/tasks/222-noah-title-market.md) の `upkeepYen` の元になります（`lib/noah-title-income.ts` の `NoahTitleLine` の `kind: 'upkeep'`）。
- **分からない事**: 行を足す関数（`addLine`）は、task 211（帳簿の保存）で作る物で、まだ main にありません。`detail` に何を入れられるかは、task 211 ができてから確かめます。

## 9. 試験の案

| 確かめる事 | file |
| --- | --- |
| 名義が動いた時に、0 章の 4 つの名前の持ち主が、全部同じ時に動く。途中で止めて、もう一度呼ぶと、残りだけ書く | `tests/noah-akira-title.test.mjs`（task 217 で作る）に足す |
| 前の持ち主の販売の条件が止まり、次の注文が前の持ち主の口座へ行かない | `tests/sky-commerce*.test.mjs` の書き方に合わせて足す（今ある試験の名前は、読んでいない） |
| 前の持ち主のつなぎ先を、買った人が使えない。止まっている工程が、買った人の画面に出る | 新しい試験 `tests/noah-title-control.test.mjs` |
| `mode` の既定が `'self'`。持ち主が替わると `'self'` に戻る。`careOpen` が偽の時、`'eve'` を選べない | 同じ |
| 任せた時も、値段・公開をやめる・売る・上限を超える事は、持ち主に聞く（Eve の操作が 409） | 同じ |
| Eve が作った版を、Jev の合格なしに入れ替えない | 同じ。`tests/eve-combination-rebuild*.test.mjs` の書き方に合わせる |
| 任せた手入れの行が `agent_usage` で、月の上限で止まる。`upkeepYen` に入る | 同じと、`tests/noah-title-income.test.mjs` |
| 作った人の記録（`maker`）が、売っても変わらない | `tests/noah-genome*.test.mjs` の書き方に合わせる |

## 10. 本人に決めてほしい事

1. **名義の単位を、どの名前にするか**（0 章）。Claude の案は「組み合わせの id（遺伝子の記録の個体）を単位にし、公開した包み・元の file・設定を、その単位に結ぶ表を足す」です。今は結ぶ表が無いので、作り直しが要ります。
2. 収益の記録の対応（環境変数の 2 つ。5 章の 6）を、表に移してよいか。
3. 設計書の 12 章の問 5・6・9（任せた時に払う物・先にもらう「うん」・コードの持ち出し）。
