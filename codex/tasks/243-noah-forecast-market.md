# 243 — 予想の市場: 点で予想する（お金を賭けない。通信も保存もしない計算）

2026-12-11。設計は Claude（Fable）。実装は Opus。設計書は [モデルの棚の設計書](../../docs/noah/model-shelf-design-20261211.md) の 5 章。土台は [Eve のファンドの、お金を賭けない予測](../../docs/services/eve-noah-agent-fund.md)（表 `eve_fund_forecasts`）。

## 0. この task で出来上がる物

| 物 | 完了の確かめ方 |
| --- | --- |
| `lib/noah-forecast-market.ts`（値付け・予想・答え合わせ・点の出入り） | `tests/noah-forecast-market.test.mjs` が通る |
| `docs/contracts/noah-forecast-market-v1.sql`（表の下書き。移行には入れない） | SQLite で 2 回流しても、定義が変わらない |
| `docs/services/noah-forecast-market.md`（04 §3 の書式の 1 枚） | 「Jevの合格条件」に、設計書 5.8 の 6 行が入っている。「Wallet」の行に「お金・計算枠・物の出入りは無い」とある |

**今の動きは 1 文字も変えません。** 新しい file を足すだけです。画面・API・保存は、この task では作りません。設定 `NOAH_FORECAST_MARKET` は、名前を文書に書くだけです（既定は閉）。

## 1. 決まっている事（変えない。ここが一番大事）

| 事柄 | 決まり |
| --- | --- |
| 点 | 会社が無料で配る。**お金・計算枠・物で買えない。お金・計算枠・物に換えられない。人へ渡せない。** この 3 つの道を、関数・型・表のどこにも作らない |
| 賞 | 称号と順位だけ。お金・計算枠・物の賞を出す欄・関数・設定を作らない |
| Wallet・Broker・アキラ決済 | 呼ばない。import しない |
| 問い | 運営（自動）だけが立てる。答えは Noah の台帳の数で機械的に決まる物だけ |
| 参加できない人 | その Agent の作者・持ち主・売り買い中の人 |
| 締め切り | 対象の期間が始まる前 |
| 答え合わせ | 1 回だけ。後から直せない。元の記録が足りない時は「無効」にして、使った点を全員に返す |
| 予想の値段の使い道 | 棚の順位と Eve の選び方の入力にしない（この task では、どこにもつながない） |

お金を賭ける版は、設計書 5.6 のとおり、作りません。本人から「Polymarket と同じ賞に」と言われていますが、この作業票の範囲は点だけです。実装の途中で、お金・計算枠・物につなぐ欄や関数を足さないでください。

## 2. 先に読むファイル（この順）

1. 設計書の 5 章（全部）。
2. `drizzle-main/0070_eve_fund_forecasts.sql`（全部。お金を賭けない予測の表と、後から直せない trigger の書き方）。**この file は変えません。**
3. `lib/eve-fund-revenue.ts` の先頭 80 行と、`docs/services/eve-noah-agent-fund.md` の「2026-12-04」の節。
4. `lib/noah-akira.ts` の `akiraAllocate`（整数の分け方と、丸めの決め方の手本）。
5. `lib/noah-teikibin.ts` の 1〜120 行（file の作り）。

## 3. `lib/noah-forecast-market.ts`

点は全部、**点の 1,000 分の 1（整数）**で持ちます。名前は `milliPoints`。持ち分（「はい」「いいえ」をいくつ持つか）も、同じ単位の整数です。

定数（`NOAH_FORECAST_RULES`、`Object.freeze`。数字は候補）:

- `liquidityMilli: 100_000`（b = 100 点）
- `monthlyGrantMilli: 1_000_000`（月に 1,000 点を配る）
- `monthlyDecayBps: 5000`（月末に、持っている点の半分を減らす）
- `maxTradeMilli: 200_000`（1 回の予想で買える量の上限）
- `minDistinctUsers: 20`（問いの対象になる Agent の、使った人の数の下限）

値付け（設計書 5.3 の式）:

| 関数 | 返す物 | 決まり |
| --- | --- | --- |
| `forecastCost(qYes, qNo)` | `milliPoints` | `b × ln(e^(qYes÷b) + e^(qNo÷b))`。あふれないよう、大きい方を外に出した形（`max + b × ln(1 + e^(−|差|÷b))`）で計算する |
| `forecastPriceBps(qYes, qNo)` | 「はい」の値段（0〜10000 の整数） | 四捨五入。「いいえ」は `10000 − はい` |
| `forecastBuy(market, side, shares)` | `{ costMilli, market }` | 払う点は `C(後) − C(前)` を**切り上げ**。0 以下にならない（最小 1）。`shares` は 1 以上 `maxTradeMilli` 以下の整数 |
| `forecastMakerWorstMilli()` | 会社が 1 つの問いで出す点の上限 | `b × ln 2` を切り上げ |

小数の計算は `Math.exp`・`Math.log`・`Math.log1p` を使ってよいです。その代わり、次の 2 つを試験で必ず確かめます。(a) 払う点は、いつも式の値以上（切り上げ）。(b) どんな順で買っても、答え合わせで会社が払う点の合計 − 集めた点の合計が、`forecastMakerWorstMilli()` を超えない。

問いと予想:

```ts
export type ForecastQuestionKind = 'accepted-more-than-last-month' | 'distinct-users-at-least' | 'yield-at-least' | 'still-on-shelf';
export type ForecastMarket = {
  id: string; agentId: string; kind: ForecastQuestionKind; threshold: number | null;
  closesAt: number; windowStart: number; windowEnd: number; judgeAt: number;
  qYesMilli: number; qNoMilli: number;
  state: 'open' | 'closed' | 'resolved' | 'void';
  outcome: 'yes' | 'no' | null;
};
```

| 関数 | 決まり |
| --- | --- |
| `forecastOpenMarket(input)` | `closesAt < windowStart < windowEnd <= judgeAt` を確かめる。`distinctUsers < minDistinctUsers` の Agent は断る。`threshold` は、種類が要る時だけ必須 |
| `forecastCanTrade(market, trader, now)` | `{ ok: true } \| { ok: false, reason }`。理由: `closed`（`now >= closesAt` か、`state` が `open` でない）・`insider`（`trader.ownerScope` が、作者・持ち主・売り買い中の人の一覧に入っている）・`not-verified`（eSIM の登録が無い）|
| `forecastTrade(market, wallet, side, shares, trader, now)` | `forecastCanTrade` に通り、点が足りる時だけ。返す物: 新しい `market`、新しい `wallet`、帳簿の行 1 つ（`{ kind: 'buy', marketId, side, shares, costMilli }`）。点が足りない時は `NoahAgentError` |
| `forecastResolve(market, facts, now)` | `now >= judgeAt` で、`state` が `open` か `closed` の時だけ。`facts`（台帳の数）が全部そろっていれば `outcome` を決めて `resolved`、欠けていれば `void`。`resolved`・`void` の問いに 2 回目を呼ぶと `NoahAgentError` |
| `forecastPayout(market, positions)` | `resolved`: 当たった側の持ち分 1,000 につき 1,000 点（＝ 1 つあたり 1 点）。`void`: 各人が、その問いで払った点の合計をそのまま返す。返す物は、人ごとの行の配列 |
| `forecastMonthEnd(wallet)` | 持っている点に `monthlyDecayBps` を掛けて減らし（減らす量は切り捨て）、`monthlyGrantMilli` を足す。行 2 つ（`decay`・`grant`）を返す |
| `forecastLedgerCheck(rows)` | 設計書 5.8 の式 `配った点 ＝ 持っている点 ＋ 使った点（会社へ） − 受け取った点（会社から） ＋ 月末に減らした点` を、行の合計で確かめる。合わなければ、ずれの量を返す |

`ForecastWallet` の型には、`balanceMilli` と `ownerScope` だけを持たせます。**入金・出金・送る、に当たる関数と行の種類を作りません。** 行の種類は `grant`・`decay`・`buy`・`payout`・`refund` の 5 つだけです。

答えの決め方（`facts` の形と、種類ごとの式）:

| 種類 | 要る数 | 「はい」になる時 |
| --- | --- | --- |
| `accepted-more-than-last-month` | 対象の月と、その前の月の、検収に通った件数（同じ人の 2 件目からは数えない数） | 対象の月 ＞ 前の月 |
| `distinct-users-at-least` | 対象の月の、使った人の数 | 数 ≥ `threshold` |
| `yield-at-least` | 対象の 3 か月の利回り（bps） | 利回り ≥ `threshold` |
| `still-on-shelf` | 判定の日に、棚に載っているか | 載っている |

## 4. 表の下書き（`docs/contracts/noah-forecast-market-v1.sql`）

表は 4 つ: 問い（`noah_forecast_markets`）、持ち分（`noah_forecast_positions`）、点の持ち主（`noah_forecast_wallets`）、帳簿（`noah_forecast_ledger`）。

- 帳簿の `kind` の CHECK は `('grant','decay','buy','payout','refund')` の 5 つだけ。
- 問いの答えの欄は、`0070_eve_fund_forecasts.sql` と同じ形の trigger で、1 回しか書けないようにする。`resolved`・`void` の行の更新と削除を止める。
- 帳簿は足すだけ。更新と削除を止める trigger。
- 円・計算枠・Wallet・決済に当たる列を作らない。先頭の注釈に「点はお金・計算枠・物に換えられない。移行には入れていない」と書く。

## 5. 試験（`tests/noah-forecast-market.test.mjs`）

- 値段: `qYes = qNo` で 5000。`qYes` を増やすと上がる。「はい」＋「いいえ」＝ 10000。
- 切り上げ: 1,000 回の決まった乱数（種を固定した自作の乱数。`Math.random` を使わない）の買いで、払う点 ≥ 式の値。
- 会社の上限: 同じ 1,000 回の後、どちらの答えでも、会社が払う点 − 集めた点 ≤ `forecastMakerWorstMilli()`。
- 大きい数: `qYes = 10^9`、`qNo = 0` で、無限大・NaN にならない。
- 作者・持ち主・売り買い中の人は `insider`。eSIM の登録が無い人は `not-verified`。締め切りの後は `closed`。
- 問いを立てる: 時刻の順が違うと断る。使った人が 19 人の Agent は断る。
- 答え合わせ: 2 回目は `NoahAgentError`。`judgeAt` より前は断る。数が欠けていれば `void`。
- 払い: 当たった側だけが受け取る。`void` では、払った点がそのまま戻る（1 点のずれも無い）。
- 月末: 1,000 点 → 500 点減って 1,000 点足し、1,500 点。
- 帳簿: 3 人・2 つの問い・月末 1 回の一連の流れで、`forecastLedgerCheck` のずれが 0。
- 作りの確かめ: `lib/noah-forecast-market.ts` の本文に、`wallet`（小文字の、点の持ち主の型以外の意味）・`akira`・`broker`・`yen`・`neuron` の import が無い事を、file を読んで確かめる（`from './` の行を拾い、許した file だけか見る）。
- SQL: `node:sqlite` で 2 回流す。帳簿の更新・削除、答えの書き直しが trigger で落ちる。`kind` に `'deposit'` を入れると CHECK で落ちる。`node:sqlite` が使えない時は飛ばして、PR 本文に書く。

## 6. やらない事

- 画面・API・保存・棚や Eve へのつなぎ込みを作らない。
- お金・計算枠・物の賞、点を買う・換える・送る道を作らない。設定でも開けられないようにする（設定そのものを作らない）。
- `CHANGELOG.md`・`codex/tasks/00-index.md`・`README.md`・`docs/structure/07-decisions-from-minutes.md` を変えない。
- main へ直接 push しない。ブランチ `claude/noah-forecast-market-20261211` を `origin/main` から切り、PR を出す。merge しない。

## 7. 終わりの報告

作った file、試験の数と結果、`npx tsc --noEmit` と `npm run lint:product` を回せたか、`node:sqlite` の確かめを飛ばしたか、設計書と違う作りにした所とその理由。
