# 248 — 学習の入口の第 2 段: 同意と判定を、保存できる所まで

2026-12-11。設計と実装は Claude（Opus。本人、2026-12-11 04:31「任せる」「全部 opus でやって」）。設計書は [モデルの棚の設計書](../../docs/noah/model-shelf-design-20261211.md) の 3 章と 8 章。前の段は [task 246](246-eve-learning-gate.md)（判定の関数と、表の下書き）。

## 0. この task で出来上がる物

| 物 | 完了の確かめ方 |
| --- | --- |
| 移行 `drizzle/0074_eve_learning_gate.sql`（`drizzle-main/` にも同じ物）と journal、`db/schema.ts` の 3 つの表 | `node scripts/check-web-schema.mjs` が通る。`tests/eve-learning-store.test.mjs` の「移行 0072」が、下書きと同じ定義・2 回流しても変わらない事を確かめる。**本番の D1 には当てない** |
| 同意の保存と取り消し（`lib/eve-learning-store.ts`） | 同じ試験の「同意」「取り消し」「他人の同意」が通る |
| 注意の文（版 `eve-learning-notice/1`。`lib/eve-learning-contract.ts`） | 「注意の文」の試験が、決めた事が全部入り、返しの言葉が無い事を確かめる |
| 判定の保存（`saveDecisions`・`judgeWork`）と、仕事の記録からの組み立て（`lib/eve-learning-record.ts`） | 「判定の保存」「仕事の記録から組み立てる」の試験が通る |
| 本人用の API `GET/POST /api/noah/learning`（`lib/eve-learning-api.ts`・`app/api/noah/learning/route.ts`） | 「API」の試験が通る |
| 成果データの画面の節「専門家の学習に使ってよい」（`components/noah-learning-consent.tsx`） | `tests/eve-learning-ui.test.mjs` が通る。390 px と 1280 px で開いて確かめる |
| 設定 `EVE_LEARNING_GATE`（`lib/eve-learning-flags.ts`。既定は閉） | 閉の時、API は本人の確認も表の読み書きもせず 404、画面の節は何も出さない事を試験で確かめる |
| 文書: `docs/services/eve-learning-gate.md`、設計書 3 章と 8.1 | 作った物と合っている |

## 1. 決まっている事（変えない）

| 事柄 | 決まり | 出典 |
| --- | --- | --- |
| 判定の条件 | `decideLearning` の C1〜C8 と、返す理由の順を変えない。条件を足さない・減らさない | 依頼（2026-12-11）、設計書 3.2・3.3 |
| 同意 | 成果データの提供（`noah-quality-v1`、品質確認と不具合調査）とは**別の同意**で、別の表。その同意を学習に使い回さない | 設計書 3.1 |
| 確かめる欄 | 同意の時に `thirdPartyFree`（入力に、本人以外の人が権利を持つ文章が入っていない）を必ず聞く | 設計書 3.2 の C6 |
| 返し | 学習を許可した人への返し（計算枠・お金・物）を作らない。注意の文にも書かない | 本人、2026-12-11「今はいらない」 |
| 使う人 | 限らない（使うのは全員。学習に入る記録だけを選ぶ） | 設計書 3 章 |
| 分からない時 | 通さない。今の仕事の記録から取れない欄に、勝手に 0・false・true を入れない | 設計書 3.3、依頼 |
| 外へ | 本番の D1 に何も当てない。R2 に何も書かない。外へ何も送らない | 依頼 |
| 設定 | `EVE_LEARNING_GATE` が `'true'` の時だけ動く。既定は閉 | 設計書 8.1 |

## 2. 調べて分かった今の作り（2026-12-11 の main `a37e1ce3`）

- **成果データの提供（手本）。** 目的の版は `lib/noah-result-data-contract.ts` L2 の `NOAH_DATA_POLICY = 'noah-quality-v1'`。書き込みは `lib/noah-result-data.ts` L98〜131 の `mutate`（`share` は操作の UUID と入力の hash で再送を見分け、内容が違えば 409。上限は INSERT の文の中で数える L124〜126。`revoke` は本人の行だけを更新 L100〜106）。API は `lib/noah-result-data-api.ts` L7〜35（本人の確認 L11、ownerScope の照合 L14、同一 Origin L25、JSON L26、本文の上限 L27）。環境を読むのは `lib/noah-result-data-server.ts` L1〜6 だけ。
- **画面の置き場所。** 成果データの画面は `components/noah-result-data.tsx`（L20 の部品。提供の節は L152〜167）。この部品は `components/noah-saved.tsx` L70 で `NoahWorkPage` の `legacyResults` として描かれる。`tests/noah-result-data-ui.test.mjs` L14〜31 の台は、知らない import を見ると落ちる。だから節は別の file に作り、頁（`noah-saved.tsx`）から `learning` の prop で渡す（成果データの部品に import を足さない）。`tests/fixtures/noah/screen.mjs` L156〜245 は `./` で始まる部品を本物で読み、`@/lib/owner-intent` などの決まった lib だけを解く。だから節の部品は、lib の値を import せず、文・工程・期間を API の返事から受け取る（型だけ import する）。
- **表が無い時の扱い（手本）。** `lib/eve-fund-store.ts` L35 の `missingTable`（`no such table`）で、読みは null、書きは `'missing'` を返す（L106〜115、L129〜141）。
- **設定の読み方（手本）。** `lib/eve-shelf-flags.ts` L23〜45、`lib/noah-flags.ts` L27・L52〜70。値は `'true'` の時だけ開。形の違う値は閉にして warnings に書く。環境を読むのは `lib/*-server.ts` だけ。
- **判定の関数。** `lib/eve-learning-gate.ts` L64〜91 の `decideLearning`、L155〜198 の読み取り（知らない鍵・欠けた欄で null）。表の下書きは `docs/contracts/eve-learning-v1.sql` L1〜55。
- **移行の置き方。** `drizzle/` と `drizzle-main/` に同じ SQL を置き、両方の `meta/_journal.json` に 1 行足す（前の最後は `0069_noah_work_share`、idx 51、when `4102444800044`）。`scripts/check-web-schema.mjs` L26〜64 は、`db/schema.ts` の表と、移行を流した結果の表が一致する事、SQL と journal が一致する事、when が昇順な事を確かめる。`tests/database-status.test.mjs`（表の数・移行の数・最新の移行・領域ごとの数）と `tests/migration-union.test.mjs`（main の移行の一覧と高水位の when）は、移行を足すたびに進める決まりの数を持つ（0070・0071 の時も同じく進めた）。`data/database-status.json` と `docs/database-status.md` は `node scripts/database-status.mjs` で作り直す。
- **仕事の記録。** `lib/workflow.ts` L329〜392 の `WorkJob`。成果は `noahExecution`（`lib/noah-execution.ts` L11〜22）で、`verification` は常に `'host_observed_unverified'`、`completedAt` はミリ秒。`amcGoal.overallAcceptance`（`lib/amc-tool.ts` L87〜130）は受入の記録だが、Jev の検収ではない。工程（抽出・分類・形を整える）・棚・仕事の種類・手直しの回数・再依頼の回数・Spider の検査・無検閲のモデルか・消した後の本文の hash は、仕事の記録のどこにも無い。
- **本人の確認の通り道。** `/api/noah/data` は `lib/noah-browser-session.ts` L29 と `lib/noah-esim-access.ts` L9 の一覧に入っている（Noah のブラウザーの本人と、eSIM の本人が使える）。同じ人が同じ画面で使えるよう、`/api/noah/learning` も同じ 2 か所に足す。
- **翻訳。** `lib/noah-i18n.ts` L904 の `noahTranslate` は、日本語の文を鍵に、英・中・韓・西・亜の 5 つを引く。画面の文は `lib/noah-i18n-<話題>.ts` に置いて、`NOAH_MESSAGES` に足す。

## 3. 作る物

1. **移行 0074（2026-12-11 に 0072 から付け替えた。0072 は PR #283、0073 は PR #268 が先に使った）。** 下書きと同じ 3 つの表。journal は idx 54、when `4102444800047`。`db/schema.ts` に `eveLearningConsents`・`eveLearningDecisions`・`eveLearningBatches`。
2. **同意（`lib/eve-learning-store.ts`）。** 入力は `{ action: 'consent', id（UUID）, noticeVersion: 'eve-learning-notice/1', stepRefs（extract・classify・reformat の 1〜3 個、重なり無し）, days（90・180・365）, thirdPartyFree: true }` だけ。始まりは同意した時、終わりは始まり + 期間。同じ `id` の再送は、本人・工程・期間・版が同じなら今の行を返す。違えば 409（他人の `id` も 409 で、中身を見せない）。1 人 200 件まで（INSERT の文の中で数える）。取り消しは本人の行の `revoked_at` に時刻を入れるだけ（2 回目は同じ行を返す。他人の行は 404）。
3. **注意の文（`lib/eve-learning-contract.ts` の `EVE_LEARNING_NOTICE`）。** 依頼の (a)〜(e) を全部入れる。返しは書かない。
4. **判定の保存。** `saveDecisions(values, examHashes)`: 読めない記録は数えて保存しない。工程の評価用の問いの hash の集まりが無い記録は、C8 を確かめられないので数えて保存しない。同意は記録の本人の物だけを表から読む（取り消した物も渡す）。`INSERT OR IGNORE`（同じ判定の版で 2 回判定しても書き換えない）。`object_key` は NULL のまま。`judgeWork(owner, workId, examHashes)`: 本人の仕事を 1 件読み、`learningRecordFromWork` で組み立てる。取れない欄があれば、判定も保存もせず、足りない欄を返す。
5. **API。** GET は注意の文・工程・期間・自分の同意・自分の記録の判定（新しい順に 50 件）。POST は同意と取り消し。守り方は成果データの API と同じ。表が無い時、GET は `ready: false`、POST は 503。
6. **画面。** 成果データの画面の最後に節を 1 つ。成果データの見た目（`noah-result-data.module.css`）をそのまま使い、新しい見た目の部品を足さない。押す所の高さは 44 px 以上。
7. **設定。** `parseEveLearningFlags(env)` → `{ gate, warnings }`。閉の時、API は 404 を最初に返す（本人の確認も、表を読む口を作る事もしない）。画面の節は 404 を見て何も出さない。

### 仕事の記録から取れる欄・取れない欄（`lib/eve-learning-record.ts` の `EVE_LEARNING_FIELD_SOURCES`）

| 欄 | 今 | 元・理由 |
| --- | --- | --- |
| `workId` | 取れる | `work_jobs.id`（UUID の 36 文字の時だけ） |
| `ownerScope` | 取れる | `work_jobs.user_id` から `ownerScopeFor` |
| `completedAt` | 取れる | `noahExecution.completedAt`（`state=returned`、整数のミリ秒の時だけ） |
| `stepRef` | 取れない | 工程（抽出・分類・形を整える）の印が無い |
| `shelf` | 取れない | 棚の印が無い |
| `kind` | 取れない | 仕事の種類の印が無い。`templateId` は代わりにならない |
| `acceptedByJev`・`evaluationVersion` | 取れない | Jev の検収の結果と版が仕事の記録に残らない |
| `fixCount` | 取れない | 本人の手直しを数える所が無い（`eveTool.repairCount` は自動の直し） |
| `reRequestCount` | 取れない | 再依頼を数える所が無い |
| `spiderFindings`・`spiderComplete` | 取れない | Spider の、氏名・連絡先などを消す検査がまだ無い |
| `modelUnfiltered` | 取れない | 実行したモデルが無検閲かの記録が無い |
| `textSha256` | 取れない | 消した後の本文が無い（消す前の本文の hash は代わりにならない） |

なので今は、どの仕事の記録も「読めない」になり、判定の表には 1 行も入らない。これは正しい動き（分からない時は通さない）。

## 4. 試験

- `node --experimental-strip-types --test tests/eve-learning-store.test.mjs tests/eve-learning-ui.test.mjs tests/eve-learning-gate.test.mjs`
- 移行に関わる物: `node --experimental-strip-types --test tests/database-status.test.mjs tests/migration-union.test.mjs` と `node scripts/check-web-schema.mjs`
- 変えた画面と本人の確認の通り道に関わる物: `tests/noah-result-data*.test.mjs`・`tests/noah-page-consolidation.test.mjs`・本人の確認と翻訳を読む試験。
- 足した・変えた file に絞った `tsc`（リポジトリの tsconfig を継いだ一時の設定）と `npx oxlint <files>`。

## 5. やらない事

- `decideLearning` の条件と理由の順を変えない。`lib/noah-result-data*.ts` の動き・表・同意を変えない。
- R2 へ本文を写す所、束を作る所、学習を動かす所、判定を呼ぶ所（検収の終わりのフック・定期の実行）を作らない。
- 学習を許可した人への返しを作らない。使う人を限る仕組みを作らない。
- 本番の D1 に何も当てない（AGENTS.md §6 は 2026-12-11 から、足すだけの移行を条件つきで許しているが、この task の依頼は「当てない」）。R2 に何も書かない。外へ何も送らない。
- `CHANGELOG.md`・`codex/tasks/00-index.md`・`README.md`・`docs/structure/07-decisions-from-minutes.md` を変えない。
- main へ直接 push しない。ブランチ `claude/eve-learning-gate-stage2-20261211` から PR を出し、merge しない。

## 6. 次の段で要る物（この task の外）

1. 仕事の記録に、工程・棚・仕事の種類の印を残す所（Eve が工程を組む時）。
2. Jev の検収の結果と版を、仕事の記録に残す所。
3. 本人の手直しと再依頼を数える所（Work の記録）。
4. Spider の、氏名・連絡先などを消す検査と、消した後の本文の hash。
5. 実行したモデルの記録（無検閲かどうか）。
6. 工程ごとの評価用の問いの hash の集まり（設計書 4.2 の 1）。
7. 判定を呼ぶ所、R2 への写し、束、取り消しの時に本文を消す所（`removed_at`）。
