# Mac 側へ渡す紙: Agent の市場とアキラ決済を、本番で使えるようにする（2026-12-11）

作成: 2026-12-11（Claude Opus 5.5）。読む人: 本人のノエルと、Mac の Codex。この紙だけで、会話を見ていない人が一人で進められるように書きました。

**この紙に、鍵や秘密の値そのものは書きません。** 書くのは、環境の値の名前と、入れると何が起きるかだけです。

## 0.1 K 候補の現在値（2026-12-11）

- G 反映後の確認済み main は `21d3728028eea5cbfbea2ed556e86e1de217e854`。K 枝はこの main を通常 merge 済みで、PR・main 反映は未完了です。
- `titleOpen`・`payoutOpen`・`creditOpen` は既定を真にしました。`marketOpen`・`careOpen` は偽のまま、`instantRail` は `akira_test` のままです。`NOAH_AKIRA` が無い間は利用者画面に出ません。
- 関係者印は account と、Stripe fingerprint の用途限定 SHA-256 mark を使います。`noah_runner_devices.credential_sha256` は owner に紐づく接続認証値で物理端末を owner 横断で証明しないため、端末印は trusted physical-device authority が接続されるまで unknown とします。帳簿行には作成時点の支払い印だけを不変に写し、当時に無い古い行は未知のままです。現在の買い手判定は保存済みの印の履歴を保守的に照合します。欠けた印は未知として比較せず、買い手本人確認（Stripe Identity 等）は作っていません。生の fingerprint・口座・端末値は保存・返却しません。
- 新しい足すだけの migration は `0078_noah_market_related_marks.sql`（`drizzle/` と `drizzle-main/`、0077 の後）。本番 D1 にはまだ適用していません。

## 0. 3 行で

- K 実装前の記録: コードは main にあります（PR #271〜#282）。名義の売り買い・売り場・手入れの選び方・予測リーグ・払い出し・お金の画面です。設定は、全部「閉」のままでした。現在値は上の「0.1 K 候補の現在値」を正本にします。
- 表を作る migration（`0072_noah_akira_market.sql`）は PR #283 で main に入りました。本番 D1 にはまだ適用していません。
- K の関係者印と `titleOpen`・`payoutOpen`・`creditOpen` の候補は、上の枝で検査・レビュー中です。`marketOpen`・`careOpen` は偽のままで、設定を開ける環境値は本人が決めるまで入れません。

## 1. 今の状態（2026-12-11 の main `21d372802` と K 候補枝）

| 物 | 状態 |
| --- | --- |
| アキラ決済の帳簿・集金・払い出し・行（作業票 211〜216） | main（PR #271〜#274・#277・#278） |
| 名義の売り買い（作業票 217・221） | main（PR #275・#276） |
| 名義の売り場（作業票 222） | main（PR #280）。設定 `marketOpen` は偽 |
| 運用の権限の付け替え・手入れの選び方（作業票 223 の段 2） | main（PR #281）。設定 `careOpen` は偽 |
| 予測リーグの段 2（作業票 224） | main（PR #282）。`NOAH_FORECAST_LEAGUE` が無い間は閉 |
| 表の migration `0072_noah_akira_market.sql` | main（PR #283）。本番 D1 には未適用 |
| 関係者印の migration `0078_noah_market_related_marks.sql` | K 候補枝のみ。PR・main・本番 D1 には未反映 |
| 開ける設定の最後の PR（手順 8） | K 候補が検査・レビュー中。`marketOpen`・`careOpen` は偽 |

## 2. 本人が先に決める事

1. **PR #283 の、前からある試験 4 本の期待を直してよいか。** 直す中身は、PR #283 の本文の表のとおりです（表の数 287 → 301 などの数の記録と、migration の一覧に 1 行、0072 だけの確かめの段落、「表が無い」試験の台）。前の migration（0058・0064・0065・0070）の時も、同じ形で足されています。「はい」なら、次の担当が当てて、`verify` が通ったらマージします。
2. 本番の環境の値を、いつ入れるか（4 章）。入れるまで、利用者の画面には何も出ません。
3. 開ける順番（設計書 `docs/noah/agent-market.md` の 11 章。Claude の見方では、予測リーグと手入れの「自分でする」は、お金が動かないので先にできます）。

## 3. Mac 側がする事（この順番で）

### 3.1 main と公開しているソースを比べる（`AGENTS.md` §8）

1. `git fetch origin main` をして、main の先頭の SHA を記録します。
2. 保存した Sites のソースと、main の両方で `git rev-parse 'HEAD^{tree}'` を比べます。公開しているソースに、main に無い変更があれば、先に main に取り込みます。

### 3.2 本番の D1 に表を足す（PR #283 がマージされた後だけ）

- 当てる migration は、**`0072_noah_akira_market.sql` の 1 つだけ**です（`drizzle/` と `drizzle-main/` に同じ物。journal の `idx 52`・`when 4102444800045`）。
- 公開の手順で、migration は本番の D1 に流れます（`drizzle/README.md`・作業票 218 の 12 行目）。手で流す必要はありません。
- 中身は、足すだけの文です（`CREATE TABLE / INDEX / TRIGGER IF NOT EXISTS`）。14 表: `noah_akira_people`・`noah_akira_lines`・`noah_akira_statements`・`noah_akira_collections`・`noah_akira_entries`・`noah_akira_moves`・`noah_akira_payouts`・`noah_akira_titles`・`noah_akira_trades`・`noah_akira_listings`・`noah_akira_wants`・`noah_akira_care`・`noah_akira_care_log`・`noah_league_forecasts`。
- 当てる前と後で、本番の D1 の表の一覧を読み、**上の 14 表が増えただけで、ほかの表が減っていない・変わっていない事**を確かめます。結果を PR か作業記録に書きます。
- 本人は 2026-12-11 03:45 に「本番のデータベースに表を当てる」事を許しています（`docs/structure/07-decisions-from-minutes.md` の 2026-12-11 の行）。
- K 候補の `0078_noah_market_related_marks.sql` は、枝にある間は本番 D1 に当てません。PR がレビュー・必須検査を通って main に入った後も、通常の公開手順でのみ適用し、別の手作業では流しません。

### 3.3 公開の一覧に行を足す（同じ PR で、記録も取り直す）

`services/sky-web/main-page-policy.mjs` に、次の 3 つを足します。この file だけを直すと、CI の `release-readiness` が落ちます（記録 `data/web-security-response-current.json` が、一覧の file の要約を持っているため。PR #274 で外した理由）。

| 足す行 | 置く所 | 画面 |
| --- | --- | --- |
| `'/noah/review/akira'` | `'/noah/review/teikibin'` の隣 | 運営の画面「アキラ決済の帳簿」（売り場の見張りを含む） |
| `'/noah/market'` | `'/noah/teikibin'` の隣 | 名義の売り場（検索に出さない。`robots: noindex`） |
| `'/noah/league'` | `'/noah/teikibin'` の隣 | 予測リーグ（検索に出さない） |

足した後に、本番と同じ組み立てを手元の wrangler で動かし、`npm run web:security:record` で `data/web-security-response-current.json` を取り直して、同じ PR に入れます。

### 3.4 公開して、確かめる

1. `AGENTS.md` §8 の手順で公開します。
2. 公開した後に `npm run noah:prod:check -- https://avoado.si --out=<Git の外の dir>` を回し、結果を記録します。今回の変更は、接続と依頼の流れを変えていないので、`--write` は要りません。
3. 次の画面を、スマホ（390 px）と PC（1280 px）で開き、はみ出し・44 px より小さい押す所・画面の誤りが 0 である事を確かめます（**この環境では、まだ確かめていません**）。
   - `/noah/manage/cloud?view=money`（お金・名義の売り買い・手入れの仕方）
   - `/noah/manage/cloud?view=money&trade=<売り買いの番号>`（重要な事の紙・引き継ぎの紙・つなぎ先の知らせ）
   - `/noah/market`、`/noah/league`
   - Noah に載っている Agent の詳細（`/noah/ready/agent?id=<tool_id>`）の「この Agent の名義」の箱
   - `/noah/review/akira`（運営）、`/noah/review/fund`（審査者。予測リーグのみんなの見込みの箱）
4. 設定が閉の間に、上の画面に、売り場・手入れ・予測リーグの箱が出ない事も確かめます。

### 3.5 Stripe のテスト環境で一周する

- 手順は `docs/noah/akira-stripe-test-sheet.md`（作業票 213）。テスト用の鍵（`sk_test_` で始まる物）で行います。本番の鍵は使いません。
- 確かめる物: 支払い方法の登録・後払いの集金・今すぐ払う・銀行振込（下の 6 章の 3）・返金・不審請求・通知（webhook）・払い出し（作業票 214）・名義の売り買いの手数料の集金（売り手が払う 16%。手数料が先）。

## 4. 本番の環境の値（入れるのは本人。値は、ここに書かない）

| 名前 | 入れると何が起きるか | 今 |
| --- | --- | --- |
| `NOAH_AKIRA` | `on` で、アキラ決済の入口と画面が開く。無い時は、全部閉 | 無い（閉） |
| `NOAH_AKIRA_MERCHANT` | 明細に出す売り手の名前 | 無い |
| `NOAH_AKIRA_RULES` | 決めた値の上書き（JSON）。例えば `titleOpen`・`payoutOpen`・`creditOpen` を真にすると、名義の売り買い・払い出し・取り込みが開く。形が違うと、全部閉になる | 無い（`docs/contracts/noah-akira-v1.rules.json` の候補値。3つは真、`instantRail` は `akira_test`） |
| `NOAH_MARKET_RULES` | 売り場と手入れの設定（JSON）。`marketOpen`（売り場）・`careOpen`（Eve に任せる手入れ）。`titleOpen` が偽の間は、どちらも閉 | 無い（全部偽） |
| `NOAH_AKIRA_STRIPE_WEBHOOK_SECRET` | 決済会社の通知の署名を確かめる鍵（`whsec_` で始まる） | 本人が入れる |
| `SKY_STRIPE_SECRET_KEY` | 決済会社の鍵。realm と同じ種類だけ使う（test は `sk_test_`、live は `sk_live_`） | 本人が入れる |
| `SKY_PAYMENTS_MODE` | `live` と、下の `NOAH_AKIRA_LIVE` の両方がそろった時だけ、本物のお金（realm `live`） | — |
| `NOAH_AKIRA_LIVE` | `approved` で本物のお金。**本人だけが入れる** | 無い（test） |
| `NOAH_FORECAST_LEAGUE` | `on` で予測リーグが開く（お金を賭けない） | 無い（閉） |
| `NOAH_FORECAST_ALLOW` | 予測リーグを試す人の一覧（本人の ID をカンマで区切る）。審査者は、一覧に無くても使える | 無い |
| `NOAH_REVIEWER_USER_IDS`・`NOAH_REVIEWER_OWNER_SCOPES` | 審査者・運営の人（今ある値） | 今あるまま |

**2026-12-25 追記（R-noah-payments-02・R-noah-payments-06）**: 今のコードは、realm `live` では決済の会社の部品（Stripe の実装）を作りません。上の表の `live` の行は、決済の会社との契約が済み、その会社の実装を足した後の話です。条件は [アキラ決済の設計書](akira-payment-design.md) の 8 章の先頭。

- 引き継ぎ書の 10 章にある `NOAH_AKIRA_ALLOW`（少しずつ開ける時の、試す人の一覧）は、**今のコードには読む所がありません。** 入れても何も起きません。アキラ決済を一部の人だけに開けたい時は、作る作業が要ります。
- `instantRail`（買い切りの集金の道）は、`akira_test` のままです。本物の道にするのは、作業票 219 と、本番の前の受入（作業票 218）の後です。

## 5. PR #283（migration）後と K 候補の道

1. PR #283 は main に入りました。公開と本番 D1 の適用は、本人が許した通常手順と必須検査の後に行います。
2. K 候補は、`AKIRA_DECIDED` の `titleOpen`・`payoutOpen`・`creditOpen` を真、`NOAH_MARKET_DECIDED` の `marketOpen`・`careOpen` を偽、`instantRail` を `akira_test` のままにしています。関係者印の欠落は未知として扱い、買い手本人確認は作りません。
3. K の PR は、通常検査と Sol レビューが完了するまでマージしません。本番 D1 への適用・公開・実環境の一周は、今回の候補の範囲外です。

## 6. 確かめていない事（「できた」と書かない物）

1. **画面を 390 px と 1280 px で開く確かめ。** この環境には、Noah を動かして開くブラウザがありません。画面の試験（文・押せる物・送る要求）は通っていますが、見た目（はみ出し・押す所の大きさ）は見ていません。
2. **Stripe のテスト環境での一周。** テストの鍵がこの環境に無いので、偽の決済会社で試験を通しただけです（作業票 213・214・217）。
3. **`customer_balance` の形。** 銀行振込の Checkout（`lib/noah-akira-stripe.ts` の `payCheckout`）は、`payment_method_types[0] = customer_balance` と `payment_method_options.customer_balance = { funding_type: 'bank_transfer', bank_transfer: { type: 'jp_bank_transfer' } }` を送ります。この形を、本物の Stripe が受けるかは、まだ確かめていません。
4. **Accounts v2 の受取先の読み方。** 払い出し（`lib/noah-akira-payout.ts`）は、売る人の受取先を `sky_commerce_sellers.account_id` から読み、Stripe Connect の送金の先にします。受取先が Accounts v2 で作られた口座の時に、この読み方と送金がそのまま通るかは、まだ確かめていません。
5. 本番の D1 に、何も当てていません。本番の公開もしていません。
6. 関係者印は K 候補で実装済みですが、買い手の本人確認はありません。印が欠ける時は未知として扱い、売り場は `marketOpen` が偽のため閉じています。本番 D1 への migration 適用・公開・Stripe の実環境一周は未実施です。

## 7. やってはいけない事（この紙で進める時も同じ）

- 本番の鍵（`sk_live_`）を、試しに使う・表示する・記録する事。
- `NOAH_AKIRA_LIVE` を、本人の言葉なしに入れる事。
- 口座の番号・カードの番号を受ける入口を作る事。代金を預かる入口を作る事。
- 利回り・評価額・見込みを、一般の画面と売り買いの画面に出す事（弁護士の答え Q35・Q48 の後に決める）。
- お金を賭ける予測の仕組みを作る事。
