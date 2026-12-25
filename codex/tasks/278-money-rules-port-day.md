# 278 — お金の決まり 4 つ（寄港日・決済の実費・16% の内訳・最低 5,000 円を外す）

**2026-12-25 の注: この作業票の「満月の日」は、「秘密の種で決める日」へ置き換わりました（W-noah-port-day-1）。今の決まりは[設計](../../docs/noah/pass-cabin-ark-20261213.md)の 5.1。下の文は、当時の記録として残します。**

作成: 2026-12-13（Claude Fable 5.2）。実装する人（Sonnet。見る役は Opus）への作業票です。

本人の指示（2026-12-13 18:54）:「月１だけ現金で入金したり出金できる日があって毎月その日にちが変わるみたいな会話した」「（決済の実費は）説明した上で私を待たずに好きに実装して」「（16% は残すか）うん、あと遺伝子分の遺伝子の作者の分配も」。

読む順: この 1 枚 → [設計](../../docs/noah/pass-cabin-ark-20261213.md) の 5 章（全部読む）→ `node scripts/map.mjs noah akira` が出すファイルのうち、下に名前を書いた物。

## 1. 作る物

### 1.1 寄港日を出す関数（新しいファイル `lib/noah-port-day.ts`）

寄港日は、満月の日です。満月の時刻（UTC）の日の 0 時から、48 時間です。

- `noahFullMoonAfter(ms: number): number` — `ms` より後の、最初の満月の時刻（UTC のミリ秒）。
- `noahPortDay(ms: number): { fullMoonAt: number; opensAt: number; closesAt: number }` — `ms` を含む寄港日、または `ms` より後の最初の寄港日。`opensAt` は満月の時刻の UTC の日の 0:00。`closesAt` は `opensAt` + 48 時間。
- `noahIsPortDay(ms: number): boolean` — `opensAt <= ms < closesAt`。
- `noahPortDayForMonth(month: 'YYYY-MM'): { fullMoonAt; opensAt; closesAt }` — その月を締めた後の、最初の寄港日。その月の次の月の 1 日 0:00（UTC）より後に `opensAt` が来る、最初の寄港日。

満月の時刻は、計算で出す（Jean Meeus『Astronomical Algorithms』49 章の、月の相の式。平均の満月 `JDE = 2451550.09766 + 29.530588861 k + 0.00015437 T² − 0.000000150 T³ + 0.00000000073 T⁴`（満月は k が整数 + 0.5）に、太陽の平均近点角 M・月の平均近点角 M′・月の緯度の引数 F・昇交点の経度 Ω と、離心率の補正 E を使う、満月用の周期の補正（25 項）と、惑星の補正（14 項）を足す。JDE から UTC へは、ΔT を引く（2026〜2040 年は 69〜75 秒。式は 1 次式でよい）。式を覚えていない所は、調べて書く。推測で係数を書かない。外の物（npm の天文の道具）は足さない。乱数は使わない。

**合っているかの確かめ（試験に入れる）。** NASA の月の相の表（[Phases of the Moon: 2001 to 2100](https://eclipse.gsfc.nasa.gov/phase/phases2001.html)。世界時）の満月と、3 分以内で合う事。

```
2026-12-24 01:28
2027-01-22 12:17
2027-02-20 23:23
2027-03-22 10:44
2027-04-20 22:27
2027-05-20 10:59
2027-06-19 00:44
2027-07-18 15:45
2027-08-17 07:29
2027-09-15 23:04
2027-10-15 13:47
2027-11-14 03:26
2027-12-13 16:09
2028-12-02 01:40
2028-12-31 16:48
2029-12-20 22:46
2030-12-09 22:40
```

計算が 3 分以内に入らない時は、式のどこかが違う。直す。どうしても入らない時だけ、計算をやめて、上の表と同じ出どころの 2026-12〜2035-12 の満月を、`lib/noah-port-day.ts` の中の表にして持つ（その時は、表の出どころと取った日を、ファイルの先頭に書く）。

### 1.2 寄港日を、払い出しにつなぐ

- `lib/noah-akira-config.ts` の決まりに、`portDayOnly: boolean` を足す。既定（開いた時の値）は `true`。閉じた時の値（`AKIRA_CLOSED`）は `true`。型・検査（`isBoolean`）・`NOAH_AKIRA_RULES` の上書きの読み方は、今ある `payoutOpen` と同じ書き方にする。
- `lib/noah-akira-payout.ts` の、払い出しの実行（`payoutRun`）は、`portDayOnly` が `true` の時、`noahIsPortDay(now())` が偽なら、`NoahAgentError('払い出しは、寄港日（満月の日と次の日）にだけ実行できます。次の寄港日: YYYY-MM-DD', 409)` で止める。下書き（`payoutPreview`）は、いつでも見られるままにし、結果に `portDay: { opensAt, closesAt }`（`noahPortDayForMonth(month)`）を足す。
- 後払いの請求（`lib/noah-akira-collect.ts` の `collectDue`）は、`portDayOnly` が `true` の時、月の終わりの請求（cause が `month` の物）を、`noahIsPortDay(now())` の時だけ作る。しきい値の請求（cause が `threshold`）は、今のまま変えない（上限を守るための物だから）。すぐ払う（`payNow`）も変えない。
- 「お金」の画面（`components/noah-akira-money.tsx`）に、「次の寄港日: 12月24日（満月）」の 1 行を足す。日付は、見る人の時刻帯で出す。初回の描画とサーバーで日付がずれないように、今ある確認日の出し方（2026-12-13 に直した、初回描画の後に端末の時刻帯で出す形）と同じにする。文は、今ある辞書の決まり（`lib/noah-i18n*.ts`。日本語の元の文の後に、英語・中国語・韓国語・スペイン語・アラビア語）に合わせて 6 つの言葉で足す。

### 1.3 決済の実費を、受け取る側が持つ（会社の取り分が 0% の時だけ）

- 今: `lib/noah-akira-store.ts` の 377 行あたり `pspBearer: creatorOwnerId === null ? 'company' : rules.pspBearer`。
- 直す: 決まりに `pspBearerZeroTake: 'company' | 'creator'` を足す（既定 `'creator'`。閉じた時は `'company'`）。行を作る時、`creatorOwnerId !== null` かつ その行の `takeBps === 0` の時は `rules.pspBearerZeroTake` を使う。それ以外は今のまま。
- 計算（`lib/noah-akira.ts` の `akiraSplit` の `feeShareMinor`）は、今のままで動く。変えない。
- 領収の表示（`akiraReceipt`）で、`pspBearer === 'creator'` の行に、「会社の取り分 0 円・決済の会社の実費 ○ 円」が出るかを確かめる。出ていなければ、足す（6 つの言葉）。

### 1.4 名義を売った時の 16% の内訳と、最低額

- `brokerFeeMinMinor: 5_000` → `0`（2026-12-11 の決定「手数料の最低 5,000 円を外す」。`docs/noah/agent-market.md` の 205 行あたりの「取り下げる言葉が無いので残す」という文も、「2026-12-11 の決定で外した」に直す）。
- 決まりに `brokerLineageShareBps: number` を足す（既定 `5000` ＝ 16% のうち半分。閉じた時は `0`）。検査は `isBps`。
- 新しい純関数 `akiraLineageShares`（`lib/noah-akira.ts`）:

```ts
export function akiraLineageShares(input: {
  feeMinor: number;            // 売り手が払った 16% の額
  shareBps: number;            // そのうち遺伝子の作者へ渡す割合（5000 = 半分）
  generations: readonly (readonly { ownerId: string; weight: number }[])[]; // [0] が 1 代前。weight は血の割合（正の数）
}): { toOwners: { ownerId: string; minor: number }[]; tankMinor: number; companyMinor: number }
```

  - 渡す元 `pool = floor(feeMinor × shareBps / 10000)`。`companyMinor = feeMinor − pool`。
  - 代 g（0 から 4 まで。5 代前まで）の取り分は `floor(pool / 2^(g+1))`。その代に作者がいれば、`akiraAllocate`（今ある関数）で `weight` に比べて分ける。同じ `ownerId` は足し合わせる。その代に作者がいなければ、その代の分はタンクへ。
  - `tankMinor = pool − (作者へ渡した合計)`。端数も、6 代目より前の分も、ここに入る。
  - `toOwners の合計 + tankMinor + companyMinor === feeMinor` が、いつも成り立つ（試験で確かめる）。
  - 売り手本人が祖先の作者でもある時も、そのまま渡す（特別扱いしない）。
- **つなぐ所。** 名義の売り買いが成立して `broker_fee` の行が入金された時（`lib/noah-akira-title.ts` と `lib/noah-akira-store.ts` を読んで、場所を確かめる）に、上の関数で分ける。祖先の作者を引く所は、`lib/noah-genome-lineage.ts`・`lib/noah-lineage.ts`・`lib/eve-agent-lineage-catalog.ts` を読んで、「売られた名義（`tool_id`）→ 代ごとの作者（owner）と血の割合」を返せるかを確かめる。
  - 返せる時: 帳簿に、作者ごとの受け取りの行と、タンクの行を足す。帳簿の勘定の足し方は、今ある勘定（`akiraAccounts`）の書き方に合わせる。DB の表や列を足す事になる時は、**足さずに止めて**、下の「返せない時」と同じにする（この作業票は migration を足さない）。
  - 返せない時（記録が名義とつながっていない時）: 関数・決まり・試験までを入れ、つなぐ所には、祖先を引く関数の口だけを作る（今は空の配列を返す）。空の時は `pool` の全部が `tankMinor` になるが、タンクの勘定が無いので、帳簿には今までどおり会社の行だけを書き、`tankMinor` の額を行の `detail` に記録する。PR 本文に「祖先の作者につなぐ記録が無いので、まだ会社の行に入っている。額は記録している」と書く。うその完了を書かない。

## 2. 試験

- `tests/noah-port-day.test.mjs`: 1.1 の 17 個の満月と 3 分以内。`noahPortDay`・`noahIsPortDay` の境目（開く 1 ミリ秒前・開いた時・閉じる 1 ミリ秒前・閉じた時）。`noahPortDayForMonth('2026-11')` が 2026-12-24 を返す。`noahPortDayForMonth('2026-12')` が 2027-01-22 を返す。
- 今ある akira の試験（`node scripts/map.mjs noah akira --tests`）に足す: `portDayOnly` で払い出しが止まる・通る。`collectDue` の月の請求が寄港日だけ。`pspBearerZeroTake` の 3 つの場合（0% で作者あり・0% でない・作者なし）。`brokerFeeMinMinor` が 0 で、小さい額の 16% がそのまま出る。`akiraLineageShares` の合計が合う（祖先 0 人・1 代だけ・5 代全部・同じ人が 2 つの代にいる・端数）。
- 前からある試験で、期待が 5,000 円や `'company'` を前提にしている物は、期待を直し、直した行と理由を PR 本文に書く。試験は消さない。

## 3. する事（この順）

1. 頼まれた枝で作業する。`pwd` で場所を確かめる。
2. 1.1 と、その試験。
3. 1.3（小さい）と、その試験。
4. 1.4 と、その試験。
5. 1.2 と、その試験。
6. `docs/noah/akira-payment-design.md` の 7 章（規則）の R16 の後に、「寄港日」「実費を持つ人」「16% の内訳」の 3 行を足す（日付 2026-12-13 と、設計へのリンクつき）。`docs/services/noah-akira-payment.md` の 17 行あたりの「決済の実費は今のまま会社が持つ」を直す。
7. `npx tsc --noEmit -p .`（または `npm run typecheck`）、`npm run lint:product`、関係する試験、`npm run billing:check` があれば、それも。`npm run verify` の中で自分の変更のせいで落ちる段が無い事。
8. `node scripts/spec-timeline.mjs` が main にあれば、関係する点の状態を `code` に直して `npm run timeline:sync`。無ければ、PR 本文に「点の状態はまだ直していない」と書く。
9. `CHANGELOG.md` の先頭に 1 行。`codex/tasks/00-index.md` の 278 の行に ✅ と PR 番号。commit・push・PR。

## 4. 守る事

- commit の author は `noellesugar99 <noellesugar99@users.noreply.github.com>`。
- 設定（`NOAH_AKIRA`・`NOAH_AKIRA_RULES`・`NOAH_AKIRA_LIVE`）を開けない。本物のお金を動かさない。D1 の migration を足さない。
- Stripe の呼び方を変えない。
- 数（5.5%・8%・48 時間）は候補。定数 1 つで変えられる形にする。
- 迷った所は、止まらずに、設計の考え方に近い方で進め、PR 本文の「自分で決めた事」に書く。

## 5. 終わったと言える条件

- 17 個の満月の試験が通る。
- 寄港日でない時に払い出しの実行が止まり、寄港日には通る（試験）。
- 会社の取り分が 0% の行で、実費が受け取る側に付く（試験）。
- 16% の最低額が無い。内訳の関数の合計が、どの場合も合う（試験）。
- 新しく落ちた試験が 0。消した試験が 0。
