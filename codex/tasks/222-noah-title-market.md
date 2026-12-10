# 222 — Noah: 名義の売り場（売れる条件・重要な事の紙の第 2 版・売り物の一覧・Agent の詳細の「買いたい」・申し出）

作成: 2026-12-11（Claude Fable 5.2）。設計の正本は [Agent の市場の設計書](../../docs/noah/agent-market.md) の 3.2・3.5・5.2・5.3・7 章です。先に [task 217](217-akira-title-trade.md) と [task 221](221-akira-title-trade-v2.md)（1 対 1 の売り買い）、[task 203](203-noah-agent-valuation.md) の段 1（月ごとの数を作る関数）。

**既定は閉。** 新しい設定 `marketOpen`（真か偽。既定は偽）を足します。偽の間、この票で作る利用者の入口は、全部 404 です。箱も、一覧も、出しません。`titleOpen` が偽の時は、`marketOpen` が真でも、閉じます。

## 0. 目的

本人の言葉（2026-12-10 21:13）: 「エージェントディティールを見たときに、そのエージェントを買うみたいなボタンがすでにあって」「300万から買える」。

task 217 は、売り手が URL を自分で伝える形です。この票は、次の 5 つを足します。

1. 売りに出せるかを判定する関数（通信しない）。
2. 名義の純収入を、帳簿から作る関数（関係者の入金を外す）。
3. 重要な事の紙の第 2 版。
4. 売り物の一覧と、Agent の詳細の箱「この Agent の名義」。
5. 買い手からの申し出。

入札と交換は、作りません。

## 1. 先に読むファイル（この順）

1. [Agent の市場の設計書](../../docs/noah/agent-market.md) の 3.2・3.5・3.7・5.2・5.3・7 章・10 章。
2. [task 217](217-akira-title-trade.md) の手順 6（`titleFacts`）・12（入口）・13（画面）。[task 221](221-akira-title-trade-v2.md)。
3. `lib/noah-agent-worth.ts` の `noahValuation`・`NoahValuationExtras`・`noahDeal`。
4. [task 203](203-noah-agent-valuation.md) の 3.1（月の並べ方の決まり）。
5. `lib/noah-genome.ts`（働く単位と、`noahGenomeVerify`）。Agent の詳細の画面の file（`docs/structure/09-repo-layout.md` の表で、Noah の Agent の詳細の行を見て決める。全体 grep はしない）。
6. `design/references/README.md`（AGENTS.md §9）。

## 2. 手順

### 2.1 名義の純収入を、帳簿から作る（`lib/noah-title-income.ts`。新しく作る。通信しない関数と、帳簿を読む関数を、分ける）

```ts
export type NoahTitleMonth = {
  month: string;            // 'YYYY-MM'（日本時間）
  titleYen: number;         // 名義に入った額（sale の作者の分 − refund_sale の作者の分）。関係者の分を外した後
  relatedYen: number;       // 外した、関係者からの入金
  upkeepYen: number;        // 持ち主が払った、その Agent の手入れの利用料
  refunds: number;          // 返金した行の数
  disputes: number;         // 不審請求の数
};
export type NoahTitleIncome = {
  months: NoahTitleMonth[];        // 締まった月だけ。古い順。最初の入金の月から
  pendingMonths: string[];         // 照合待ちの行がある月（並べない）
  buyers: number;                  // 直近 12 か月の、関係者でない・本人の確認が済んだ買い手の数
  topBuyerShare: number | null;    // 直近 12 か月の、一番大きい買い手の割合（買い手を見分けられない時は null）
  unverifiedYen: number;           // 本人の確認が無い払い手の入金（数えていない額。直近 12 か月）
};
/** 通信しない。行の一覧から、月ごとの数を作る。 */
export function noahTitleIncome(lines: readonly NoahTitleLine[], related: ReadonlySet<string>, until: number): NoahTitleIncome
```

決まり（設計書の 3.2・3.5）:

- 月の並べ方は、task 203 の 3.1 と同じ（日本時間。締まっていない月は並べない。最初の入金より前は並べない。入金の無い月は 0 円。照合待ちの月は並べず、`pendingMonths` に入れる）。
- **関係者。** 払い手が、次のどれかなら、関係者です。その行の作者の分を、`titleYen` に入れず、`relatedYen` に入れます。
  1. その時の名義の持ち主。
  2. 働く単位を作った人（遺伝子の記録の `maker`）。
  3. 進行中の売り買いの買い手。
  4. 1〜3 の人と、同じ人だと見分けられる払い手。見分け方は、今ある仕組みで分かる物だけを使います（同じ本人の印・同じ支払い方法の印・同じ端末の印）。**どの印が今あるかを、先に読んで、PR 本文に表で書いてください。** 無い印は、作りません。使えません、と書きます。
- **本人の確認が無い払い手。** 作者の分を、`titleYen` に入れません。`unverifiedYen` に入れます。本人の確認の有無を、今の仕組みで読めない時は、この決まりをあてず、PR 本文にそう書いて、`unverifiedYen` を 0 にします。
- `topBuyerShare` は、`titleYen` に入れた行だけで出します。
- 評価額へのつなぎ方: `noahValuation({ monthlyNetYen: months.map((m) => m.titleYen - m.upkeepYen), topBuyerShare, ownerMinutesPerMonth, excludedRelatedYen: 直近 12 か月の relatedYen の合計 })`。持ち主の手間の記録が無い時は、`ownerMinutesPerMonth` に `null` を渡します（0 を渡さない）。

### 2.2 売りに出せるかを判定する（`lib/noah-title-eligible.ts`。通信しない）

```ts
export const NOAH_TITLE_RULES = { months: 12, buyers: 10, minValueYen: 3_000_000 } as const; // 全部、候補
export type NoahTitleCheck = { key: 'inside' | 'months' | 'buyers' | 'verified' | 'clean' | 'value' | 'people' | 'company'; ok: boolean; text: string };
export function noahTitleEligible(input: {...}): { ok: boolean; checks: NoahTitleCheck[] }
```

条件は、設計書の 5.2 の表の 8 つです。`text` は、画面にそのまま出せる文にします。届いていない時は、あとどれだけ足りないかを書きます。

| 鍵 | 条件 | 届いていない時の文の例 |
| --- | --- | --- |
| `inside` | 入金が、全部 Noah の帳簿を通っている | 「この Agent は、Noah の外のアカウントで入金を受けています。今は、売りに出せません。」 |
| `months` | 締まった月が 12 か月以上 | 「記録が、あと 4 か月要ります（今 8 か月）。」 |
| `buyers` | 関係者でない買い手が 10 人以上 | 「買い手が、あと 3 人要ります（今 7 人）。」 |
| `verified` | 記録の検査に通っている。棚に載っている | 「記録の検査に通っていません。」 |
| `clean` | 進行中の不審請求・止められた売り買いが無い | 「確かめ中の請求があります。」 |
| `value` | 試算の評価額（中の数）が 300 万円以上 | 「試算の評価額が、まだ届いていません。」**（額は、書かない。評価額の数を一般の画面に出すのは、質問表の Q48 の答えの後のため。持ち主にも、数は出さない）** |
| `people` | 売り手が、本人の確認を済ませている（買い手の確認は、同意の時に見る） | 「本人の確認を、済ませてください。」 |
| `company` | 会社が回す Agent ではない | 「会社が運営する Agent は、売りに出せません。」 |

- `inside` の判定: その Agent の入金の記録が、アキラ決済の帳簿の行だけである事。外の入金の証憑（`work_jobs` の `noahRevenue.receipts`）がある Agent は、偽。判定に使う記録を読んで、PR 本文に書いてください。
- `title.offer`（task 217）の最初に、この判定を呼びます。`ok` が偽なら 409 と、`checks` を返します。**`marketOpen` が偽の間は、呼びません**（task 217 の動きを、変えないため）。

### 2.3 重要な事の紙の第 2 版（task 217 の `titleFacts` に、足す）

紙の版を `facts_version: 2` として、次を足します。前の項目は、そのまま残します。

- 月ごとの `relatedYen`（外した額）と、`upkeepYen`。
- 直近 12 か月の、買い手の数の段（「10 人まで」「100 人まで」「100 人より多い」）と、一番大きい買い手の割合。
- 続いた月数（`noahValuation(...).tenureMonths`）。
- 本人の確認が無い払い手の入金（数えていない額）。
- 持ち主の手間の記録（月の平均の分。記録が無い時は「記録なし」）。
- 引き継ぎの紙（設計書の 5.3）。売り手が書く 4 つの欄。各 400 字まで。「売る理由」は空でもよいが、空の時は「書いていません」と出す。
- 手数料と、売り手の手取り（task 221 の手順 9）。
- **入れない物**: 試算の評価額・利回り・元を取る月数・見込み（task 217 の決まりのまま）。
- 4,000 字を超える時の削り方は、task 217 と同じ（月ごとの行を、新しい 12 か月に限る）。引き継ぎの紙は、紙とは別の列に持ちます（表の下書きに、列 `handover TEXT CHECK (handover IS NULL OR length(handover) <= 2000)` を足す。本番に当たっていない事を、先に確かめる）。

### 2.4 売りに出す・申し出を受ける（表の下書きに、表を 1 つ足す）

`docs/contracts/noah-akira-v1.sql` に、下書きの表 `noah_akira_listings` を足します（本番には当てません）。

| 列 | 意味 |
| --- | --- |
| `agent_ref` | Agent。1 つの Agent に、有効な行は 1 つ |
| `owner_id` | 出した時の名義の持ち主 |
| `mode` | `'ask'`（言い値）か `'open'`（申し出を受ける） |
| `ask_minor` | 言い値（`mode = 'ask'` の時だけ） |
| `deposit_minor` | 手付（`mode = 'ask'` の時だけ） |
| `state` | `'active'`・`'closed'` |
| `created_at`・`closed_at` | — |

- 操作（`POST /api/noah/akira` の `action`）: `title.list`（持ち主。`noahTitleEligible` が真の時だけ）・`title.unlist`（持ち主）。
- `mode = 'ask'` の行に、買い手が「買いたい」を押した時: その値段と手付で、売り買いを作り（task 217 の `title.offer` と同じ中身を、持ち主の名前で書く。紙は、この時に固定する）、押した人が、そのまま紙を読む画面へ進みます。同意は、紙を読んだ後に、買い手が自分で押します（task 217 の `title.agree`）。1 つの Agent に、進行中の売り買いは 1 つ、の決まりは、そのまま守ります。
- 名義の持ち主が替わった時（`done`）と、売り買いが始まった時は、行を `closed` にします。

### 2.5 申し出（買い手から）

下書きの表 `noah_akira_bids_open`（名前は候補）を足します。

- 操作: `title.want`（買い手。入力は `{ agentRef, priceMinor }`）・`title.want.cancel`（買い手）・`title.want.accept`（持ち主。その値段で、売り買いを作る。手付は、持ち主が入れる）・`title.want.decline`（持ち主）。
- 決まり: 本人の確認が済んだ人だけ。持ち主本人は、出せない。1 人が、1 つの Agent に出せる有効な申し出は、1 つ。期限は 14 日（過ぎた物は、読む時に「期限切れ」として扱う。定期の呼び出しは、作らない）。`mode = 'open'` か `'ask'` の Agent にだけ、出せる。
- 持ち主に見せる物: 値段と、出した日。**出した人の ID は、返さない**（受けた後、売り買いの中でも、相手の ID は返さない。task 217 の決まり）。

### 2.6 Agent の詳細の箱「この Agent の名義」

設計書の 7.2 の表のとおりです。`marketOpen` が偽の時は、箱を出しません。

- 置く所: 詳細の画面の「掲載情報」の節の中（今の順は、用途図解 → 詳細・操作 → 口コミ → 掲載情報）。新しい部品を増やさず、今ある箱の部品を使います（AGENTS.md §9）。
- 持ち主が見た時: `noahTitleEligible` の `checks` を、届いた物と、届いていない物に分けて出します。届いていない物には、`text` を出します。
- 試算の評価額・利回りは、出しません。
- 言葉は、6 言語ぶん（`lib/noah-i18n*.ts`）。

### 2.7 売り物の一覧（`/noah/market`）

- 出す物: `state = 'active'` の行。カードは、キャラクター・名前・分野・言い値（`mode = 'ask'` の時）か「申し出を受けています」・直近 12 か月の名義に入った額の棒（紙と同じ数。関係者の分を外した後）・続いた月数・買い手の数の段。
- 並べ方: 新しい順・続いた月数の長い順・言い値の安い順。運営のおすすめは、作らない。
- 検索に出るページ（sitemap）には、入れません。
- 必ず出す文: 「代金は、買い手が売り手へ、銀行振込で直接払います。Noah は代金を預かりません。」「ここに出ている数は、今までの記録です。これからの入金を、約束する物ではありません。」

### 2.8 運営の画面に足す

- 売って 90 日のうちに、名義に入る額が、紙の月の平均の 3 割より下になった売り買いの一覧（設計書の 3.5）。読むだけです。自動で止めません。
- 売りに出す前の 90 日に、一番大きい買い手の割合が、0.3 以上変わった行の印（task 203 の 4 章の決まり）。

### 2.9 同じ物を出さない約束の、見張り（通信しない関数だけ）

`lib/noah-title-eligible.ts` に足します。

```ts
/** 2 つの記録の、働く単位の重なり（0〜1）。小さい方の単位の数で割る。 */
export function noahUnitOverlap(a: NoahGenome, b: NoahGenome): number
```

- 載せる時に止める所は、作りません。約束の書き方が、まだ決まっていないためです（質問表の Q56）。運営の画面に、「売った人が、売ってから 12 か月の間に載せた Agent のうち、売った Agent との重なりが 0.5 以上の物」の一覧を出すだけにします。

## 3. テスト

| ファイル | 確かめる事 |
| --- | --- |
| `tests/noah-title-income.test.mjs` | 月の並べ方（task 203 の 3.1 と同じ決まり）。関係者 3 種の行が `relatedYen` に入り、`titleYen` に入らない。本人の確認が無い払い手は `unverifiedYen`。`topBuyerShare`（3 人が 50・30・20 → 0.5）。買い手の数。手で計算した値 |
| `tests/noah-title-eligible.test.mjs` | 8 つの条件を 1 つずつ落として、その鍵だけが偽になる。文に、あとどれだけ足りないかが入る。`value` の文に、額が入っていない。`noahUnitOverlap`（同じ記録は 1、重なりなしは 0、4 つのうち 2 つは 0.5） |
| `tests/noah-akira-title.test.mjs`（足す） | `marketOpen` が偽の時、`title.list`・`title.want` が 404 で、`title.offer` は、条件を見ずに今までどおり動く。真の時、条件に届かない Agent の `title.offer` と `title.list` が 409。「買いたい」で、言い値と手付の売り買いが 1 つできる。2 人が同時に押しても 1 つ。申し出は 1 人 1 つ。持ち主は出せない。期限切れは受けられない。相手の ID を返さない。紙に、評価額・利回り・見込みの鍵が無い |
| 画面の試験 | `marketOpen` が偽の時、箱と一覧が出ない。真の時、状態ごとの箱（設計書の 7.2 の 5 つ）。390 px と 1280 px で、はみ出し・44 px より小さい押す所が無い |

## 4. 受け入れ条件

- 3 章のテストが全部通る。前の作業票のテストが、変わらず通る。`npm run verify`。
- `marketOpen` の既定が偽。偽の時、今までの動きと、画面が、変わらない。
- 一般の画面・一覧・紙・API の返事に、試算の評価額・利回り・元を取る月数・見込みが無い（試験）。
- 代金を受け取る・預かる入口が無い（R22）。口座の番号を入れる所が無い（R19）。
- 本番の D1 に、何も当てていない。
- 記録: `CHANGELOG.md` の先頭・`codex/tasks/00-index.md`・設計書の 11 章。

## 5. 止まって、本人に聞く事

- 関係者を見分ける印が、1 つも無かった時（関係者の決まりの 4 が、あてられない）。
- 本人の確認の有無を、読めなかった時。
- 表の下書きが、もう本番に当たっていた時。
- `NOAH_TITLE_RULES` の数（12・10・300 万円）。候補です。変えるのは本人です。

## 6. やらない事

- 入札・交換（設計書の 5.4・7.4。指示書は、まだありません）。
- 評価額・利回りを、一般の画面に出す事。
- 載せる時に、重なりで止める事。
- メッセージのやり取りの窓。値段のおすすめ。
- `marketOpen`・`titleOpen` を真にする事。
