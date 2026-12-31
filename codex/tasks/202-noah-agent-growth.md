# 202 Noah — 成長を画面に出す（実績 → レベル・能力値・飾り）

作成: 2026-12-05（Claude Fable 5.2）。本人の指示（2026-12-05 19:05）の「装飾品はある程度使われて成果が出たもの（ココナラとかの稼ぐ系だったらお金、株ボットだったらペーパートレーディングの成果、ダイエット系だったらみんなの平均評価と数の掛け算…）で図ることはできない？」の、画面の部分です。 番号は、前は 192 でした。main が 190〜192 を別の指示書に使ったので、付け直しました（2026-12-06）。

設計の正本は [`docs/noah/agent-genome.md`](../../docs/noah/agent-genome.md) の 5 章と 6 章です。式は `lib/noah-agent-worth.ts`、検査は `tests/noah-agent-worth.test.mjs`（8 件）です。[task 200](200-noah-creature-screens.md)（画面）と [task 201](201-noah-genome-ledger.md)（台帳）の後に進めます。

## 0. この task で出す物・出さない物

| 物 | この task |
| --- | --- |
| レベル（合格した回数の 3 乗根） | 出す |
| 能力値 6 つ（成果・たしかさ・はやさ・やすさ・てまいらず・つづく力）と、理論値 | 出す。記録が無い能力値は「まだ記録がありません」と出す |
| 飾り（持ち物・メダル・はちまき・えりまき・後光・わく）と、その理由の文 | 出す |
| 試算の評価額 | **出さない**（[task 203](203-noah-agent-valuation.md)。専門家の答えの後） |

## 1. 今の Noah にある実績の記録（2026-12-05 に、コードを読んで確かめた事）

| 式に渡す数（`NoahRecord`） | 今ある記録 | 確かめた所 |
| --- | --- | --- |
| `runs`・`accepted`（一覧の Agent） | 端末で動かした回。`noah_runner_commands` の `kind='run'`。完了は `state='succeeded'`、失敗は `'failed'`。Agent は `json_extract(payload,'$.pin.agentId')` | `db/schema.ts` の `noahRunnerCommands` |
| `runs`・`accepted`（Eve の組み合わせ） | 回の記録 `EveRun`（`data/eve-runs/`。公開できる回は 1 件） | `lib/eve-run-records.ts`・`lib/eve-combination-run.ts` |
| `users` | 「利用人数」。完了を確かめたアカウントの数（上の表から `COUNT(DISTINCT owner_id)`） | `lib/noah-feedback.ts` の `summary` |
| `returning` | 記録はある（同じ表の `owner_id` と時刻）。数える式は、まだ無い | — |
| `endorsed` | 「王冠」。`noah_agent_crowns` の `enabled=1`。1 アカウント 1 票。**使っていない人も付けられる**（`crown()` と入口に、使ったかの確かめが無い） | `lib/noah-feedback.ts` |
| `monthlyNetYen` | 仕事の収益の証憑から、Agent の版ごとの実収益を出す関数（`eveAgentRevenue`）。入金と費用がそろった仕事だけ | `lib/eve-fund-revenue.ts`・[Eve のファンドの文書](../../docs/services/eve-noah-agent-fund.md) |
| `minutes`・`costYen`・`ownerMinutes` | まとまった記録は、見つけていない。`EveRun.costYen`（回ごとの費用）はある | `lib/eve-combination-run.ts` |
| `ratingSum`・`ratingCount`（星） | 無い | — |
| `paperDailyReturns`（検証売買） | 無い | — |
| `topBuyerShare` | 無い | — |

## 2. 決まっている事（Claude の案。数は全部、候補）

1. **数えるのは、確かめられた記録だけ。** 本人の申告・外の星・「いいね」は、数えません（今の採点の決まり `lib/eve-combination-score.ts` と同じ）。
2. **記録が無い数は、null で渡します。0 と書きません。** 0 は「0 分・0 円だった」の意味になり、満点になります（式が、null の能力値には値も点数も出しません）。
3. **合格の数え方は 2 つ。どちらで数えたかを、画面に書きます。**
   - Eve の組み合わせ: Jev が合格にした回。
   - 一覧の Agent: Noah が実行の完了を確かめた回（`succeeded`）。これは、Jev の合格より弱い確かめです。画面では「実行が完了した回」と書き、「Jev の合格」とは書きません（AGENTS.md §7「remote 完了…は、本人の承認・Tool 成功・実機合格に昇格しない」）。
4. **成果の種類は、どの記録があるかで決めます。** 確かめられた入金の記録がある個体は、お金（`net`）。検証売買の記録がある個体は、検証売買（`paper`）。どちらも無い個体は、評価（`rating`）。人が手で種類を付けません。
5. **評価は、今ある王冠で数えます。数えるのは、使った人が付けた王冠だけ**です（`endorsed` ＝ 完了を確かめたアカウントのうち、王冠を付けているアカウントの数）。星の評価は、新しく作りません（本人が決めたら作ります）。
6. **順位（はちまき）は、同じ分野・同じ成果の種類の中で比べます。** 比べる相手が 20 体より少ない間と、合格が 5 回より少ない間は、出しません。
7. **キャラクターに冠はかぶせません。** 王冠（利用者の 1 票）と、まぎらわしいためです。
8. 作った人が自分の Agent を動かした回・自分で付けた王冠は、数えません（自分で数を作れるためです）。今の記録で「作った人」を見分けられない Agent は、そのまま数え、見分けられない事を PR 本文に書きます。

## 3. やる事（この順）

### 3.1 記録をまとめる関数（通信しない）

`lib/noah-agent-record.ts`（新しいファイル）。入力は、D1 から読んだ行（下の 3.2）。出力は `NoahRecord`。

```ts
export type NoahRunRow = { owner: string; state: 'succeeded' | 'failed'; at: number };
export function noahRecordFromRuns(input: {
  runs: readonly NoahRunRow[];           // 一覧の Agent を動かした回（完了と失敗だけ。取り消し・不明は入れない）
  crownOwners: readonly string[];        // 王冠を付けているアカウント
  makerOwners: readonly string[];        // 作った人のアカウント（数えない）
  monthlyNetYen: readonly number[];      // 締まった月の純収入（古い順。無ければ空）
  accept: 'jev' | 'completed';           // 合格の数え方（画面に書く）
}): NoahRecord & { accept: 'jev' | 'completed' }
```

- `runs` ＝ 完了 ＋ 失敗。`accepted` ＝ 完了。取り消し（`cancelled`）・不明（`unknown`）・待ち（`queued`・`claimed`）は、どちらにも数えません。
- `users` ＝ 完了が 1 回以上あるアカウントの数（作った人を除く）。
- `returning` ＝ `users` のうち、「最初に完了した回の後、30 日以内の、別の日（UTC）に、もう 1 回完了した」アカウントの数。
- `endorsed` ＝ `users` のうち、`crownOwners` に入っているアカウントの数。
- `minutes`・`costYen`・`ownerMinutes`・`topBuyerShare` ＝ null。`ratingSum`・`ratingCount` ＝ 0。`paperDailyReturns` ＝ 空。
- `kind` ＝ `monthlyNetYen` が 1 か月以上あれば `net`、無ければ `rating`（検証売買の記録ができたら、`paper` を足します）。
- 返す前に `noahRecordProblems` を通し、誤りがあれば、空の記録を返して、誤りの文を一緒に返します。

### 3.2 読む所（サーバー）

`lib/noah-agent-record-store.ts`。今の `lib/noah-feedback.ts` の `summary` と同じ表を読みます。

- 1 体ぶん: `noah_runner_commands` から、その Agent の `kind='run'` で `state IN ('succeeded','failed')` の行（`owner_id`・`state`・`updated_at`）。行が多い Agent のために、アカウントごとの集計（完了の回数・最初と 2 回目の日）を SQL で作り、行をそのまま全部は読みません。SQL と、使う索引（今ある `noah_runner_usage` は完了だけ）を PR 本文に書きます。索引が要る時は migration になるので、本人の許可が要ります。
- 王冠: `noah_agent_crowns` の `enabled=1` の `owner_id`。
- 純収入: `eveAgentRevenue`（`lib/eve-fund-revenue.ts`）を、日本時間の 1 か月ごと（`eveJstMonthRange`）に呼びます。**数え方を、新しく作りません。** 最初の仕事より前の月は並べません。照合待ち（`pending`）の仕事がある月は、確定するまで並べません（0 円にしません）。個体の全部の版を足します。
- アカウントの ID は、数えるためだけに使います。返事にも記録にも出しません。
- まとめた結果は、1 日に 1 回の数え直し（今ある棚の `rollupIfDue` と同じ形）で作って持ち、画面は、持っている結果を読みます。画面を開くたびに数え直しません。持つ場所は、[task 201](201-noah-genome-ledger.md) の 3.8 と同じ決め方にします。

### 3.3 順位と、親の実績

- 順位の相手（`peers`）: 同じ分野（台帳の分野）・同じ成果の種類の、ほかの個体の「今の力」（`noahOutcome(record).now`）。3.2 の数え直しの中で、分野と種類ごとに並べます。
- 親の実績（`parents`）: 血の割合（`noahBlood`）・親のメダルの段・親の月の見込み。後光と理論値に使います。親は、記録の `parents` と `active` の持ち主からたどります（式は `lib/noah-genome.ts`）。
- 理論値（`steps`）: 組み合わせの工程ごとに、その部品の個体の、たしかさ（合格 ÷ 動いた回）を渡します。時間・費用・手間は、記録が無いので渡しません（`undefined`）。実績のある部品が 1 つも無い時、式は理論値を出しません。
- 珍しさの順位（`rarityTop`）: task 201 の 3.8 の表から。個体が 20 体より少ない間は、渡しません。

### 3.4 画面

- 絵: `noahCreatureSvg(phenotype, { gear })`。飾りは `noahWorth(record, context).gear`。カード・家系図・Agent の詳細の全部で、同じ飾りにします（task 200 と同じく、決める所は 1 か所）。
- Agent の詳細に「成長」の段を足します（家系図の上か下。`design/references/README.md` を見て決めます）。
  - レベルと、次のレベルまでの回数（例: 「レベル 3。あと 37 回で 4」）。
  - 能力値 6 つ。点数（0〜100）の棒と、元の値（例: 「たしかさ 96 %（50 回のうち 48 回）」）。理論値がある物は、棒の上に印を付け、「部品の実績から出る上限は 72 %」と書きます。記録が無い物は、棒を出さずに「まだ記録がありません」。
  - たしかさの横に、合格の数え方を書きます（「Jev が合格にした回」か「実行が完了した回」）。
  - 飾りの一覧。付いている飾りと、まだ付いていない飾りの両方を、理由の文（`why[].text`）と一緒に出します。次の段まで何が要るかが、文から分かります。
- 棚から下がった個体は、絵を灰色にします（`resting`）。飾りは、付けたまま出します（メダルは節目なので、外れません）。
- 言葉は 6 言語（`lib/noah-i18n-lineage.ts` か、新しい辞書）。式が返す日本語の文（`why[].text`・`problems`）は、そのまま出さずに、鍵と数を受け取って、辞書の文に入れます。そのために、`noahEarnedGear` の返事に、文に入れた数（人数・割合・節目）を項目として足します（文の中身は変えません）。
- 画面の言葉に「遺伝子」「劣性」「淘汰」を出しません。「評価額」「値段」も、この task では出しません。

### 3.5 検査

| ファイル | 確かめる事 |
| --- | --- |
| `tests/noah-agent-record.test.mjs` | 3.1 の数え方。取り消しと不明は数えない。作った人は数えない。使っていない人の王冠は数えない。また使った人（30 日・別の日）。記録が無い数は null。同じ行からは同じ記録。行の順を変えても同じ記録 |
| 同じファイル | 種類の決まり（入金の記録がある → お金。無い → 評価） |
| 画面の試験（今ある `tests/fixtures/noah/screen.mjs` の台） | 記録が無い個体は、飾りなし・レベル 1・「まだ記録がありません」。合格の数え方の文が出る。6 言語に、出してはいけない言葉が無い |
| 今ある検査 | `tests/noah-agent-worth.test.mjs`・`tests/eve-fund-api.test.mjs`・`tests/eve-fund-revenue.test.mjs`・`tests/eve-fund-ui.test.mjs`・`tests/noah-feedback.test.mjs` が、変えずに通る |

## 4. 完了条件

- 一覧の Agent と、Eve の組み合わせの両方で、レベル・能力値・飾りが、確かめられた記録だけから出る。
- 同じ個体の飾りが、カード・家系図・Agent の詳細で同じ。
- 記録が無い能力値に、点数が出ていない。
- 手元の本番用ビルドで、Agent の詳細（記録あり・なし）と組み合わせの詳細を、390 px と 1280 px で開き、はみ出し 0・44 px より小さい押す所 0・画面の誤り 0。日本語・英語・アラビア語・ホワイトモード。
- 手元の D1 に見本の行を入れて、数え直しを 2 回回し、同じ結果になる。SQL の速さ（行の数と時間）を PR 本文に書く。
- `npm run verify` が通る。`CHANGELOG.md`・`codex/tasks/00-index.md`・`README.md`・設計書の 5.2 の表（「今の Noah にある物」）を直す。

## 5. 止まって、本人に聞く事

- 索引や表を足す migration が要る時（本番に当てる前）。
- 王冠を、使った人だけが付けられるように入口を変えるか（今は、だれでも付けられます。この task は、数える時に絞るだけで、入口は変えません）。
- 星 1〜5 の評価を作るか。検証売買（実際のお金を動かさない売買の記録）の仕組みを作るか。どちらも、新しい機能です。
- 節目の数（メダル・はちまき・えりまきの段）。式の表（`NOAH_WORTH_RULES`）は候補です。変えるのは本人です（AGENTS.md §3）。
- 一覧の Agent の「実行が完了した回」を、レベルに数えてよいか（仮: 数える。画面に数え方を書く）。

## 6. やらない事

- 評価額・値段・売買（[task 203](203-noah-agent-valuation.md)）。
- 実績の無い個体に、見本の数を入れて飾りを出す事（証拠の無い実績を、画面に出しません）。
- 式の数を変える事。入金の数え方を、新しく作る事。
- 外の星・ダウンロード数・「いいね」を、飾りに使う事（`components/noah-agent-source-ratings.tsx` の決まり「Source counts … are never converted into Noah crowns」と同じ考え方です）。

## 7. 実装の記録（2026-12-29。絵を使わない所だけ）

- 済んだ: 一覧の Agent の「成長」を、口コミ・評価の欄に出す（`components/noah-agent-growth.tsx`）。レベル・次のレベルまでの回数・たしかさ・つづく力・王冠を付けた人・飾り（メダルとえりまき）。言葉は 6 言語。式は `lib/noah-agent-worth.ts` の物をそのまま使い、数は変えていない。
- 数える所は、票の `noah_runner_commands`（端末で動かした回）ではなく、`noah_asks`（スマホから頼んだ回）にした。画面の「人が利用」が、今はここから数えているため（`lib/noah-feedback-server.ts`）。`succeeded` と `failed` だけを数える。新しい表も索引も要らない（`lib/noah-agent-growth.ts` の `readNoahUseCounts`）。
- 出すのは、使った人が 5 人から（人数・王冠の数と同じ線。仕様書 250 の 2.3）。少ない間は、レベルから、だれが使ったかを推し量れるため。
- 1 日 1 回の数え直しの代わりに、同じ Agent を 10 分に 1 回だけ数える。
- 「作った人の回を数えない」は、できていない。外から載せた Agent は、作った人のアカウントが分からない。
- まだ: キャラクターの絵に飾りを付ける事（200・204 の絵の後）、順位（はちまき）、親の実績（後光）、珍しさ（わく）、理論値、Eve の組み合わせの成長、はやさ・費用・手間の記録、お金の成果で数える事。
