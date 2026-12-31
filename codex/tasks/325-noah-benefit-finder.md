# 325 — 給付の申請もれを探す Agent（9 つの問い・公式ページで確かめた制度の表・答えは端末の中だけ）

- 狙い: お年寄りが楽しい事をして暮らせるだけのお金が届く事を狙う。金額は約束しない。
- 2026-12-25 の点検の後の直し: 「受け取った」は、通帳や通知で確かめたかと金額を聞く。確かめた物だけを入金の件数に入れる。金額は空でもよい（件数だけ）。同じ給付は 1 件。
- 作る人: Codex。設計: Claude Fable（2026-12-22）。
- 設計の正本: [2026-12-22 の音声メモの設計書](../../docs/noah/memo-20261222-design.md) の 8 章。先に 8 章と 10 章を全部読む。
- 音声メモの言葉:「少子高齢化の問題は解決しましょう」「お年寄りの方々にまず使ってもらいたい」「申請しといたら、あの区からもらえるやつとか」。
- 設定: `NOAH_BENEFIT_FINDER`（`on` で開く）。**閉じたまま PR を出す。** 閉じている間、ほかの頁の出方は 1 バイトも変わらない。migration: 無し。本番の D1・R2・Worker に触らない。

## 1. 何を作るか（1 段落）

お年寄り本人か手伝う家族が 9 つの問いに答えると、国の制度の中から、当てはまるかもしれない給付・還付・減免を並べる頁を作る。制度の表は、公的機関の公式ページで 1 件ずつ確かめた物だけを入れる。照合は、通信しない関数がブラウザの中でする。答えはサーバーへ送らない。申請するのは本人で、Agent は申請書を作らず、取り分も取らない。出せるのは「窓口に持って行くメモ」までにする。

## 2. 先に読む物（この順）

1. この 1 枚と、設計書の 8 章（全部）・10 章・13 章の問い 3 と 5。
2. `AGENTS.md` §3（新サービスは `docs/services/<name>.md` を先に書く）と §9（画面を作る時）。
3. `docs/structure/04-eve-noa-amc-sky.md` の §3（サービス定義の書式）と `#frontend-page-composition`。outline で行を選ぶ。
4. 手本にする今ある物: `docs/services/noah-scam-guard.md` と `lib/noah-scam-guard.ts`（端末の中で調べる・言い切らない文の作り）、`components/noah-registration.tsx`（1 画面に問い 1 つの形があればその部品）。
5. 設定の読み方: `rg -n "NOAH_HANDS" lib/noah-hand-gate.ts lib/noah-hands-api.ts` で、`on` の時だけ開く切り替えの書き方を見て、同じ書き方にそろえる。
6. `design/references/README.md`。

## 3. 新しい頁を作る理由（`AGENTS.md` §9）

今ある頁（ホーム・詳細・登録）は、Agent を探す・つなぐ・登録情報を入れる頁です。9 つの問いに 1 つずつ答える流れを置ける場所がありません。お年寄りが使うので、字と押す所を大きくする必要もあります。なので `/noah/benefits` を 1 つ足します。棚やホームからの入口は、今回は足しません（本人が実物を見てから決める）。

## 4. する事（この順番で）

### 4.1 サービス定義を先に書く

1. `docs/services/noah-benefit-finder.md` を、04 §3 の書式で書く。入れる事: 何をするか、だれが使うか、入力（9 つの問い）、出力（候補の一覧とメモ）、しない事（設計書 8.4 の 5 つをそのまま）、合格の条件（設計書 8.7 の 8 つをそのまま）、切り替え、公開の前の確かめ（13 章の問い 5）。合格の条件が Jev の判定できる数値・真偽になっている事を確かめる。

### 4.2 制度の表（`data/noah-benefits/jp-national.json`）

2. 形は設計書 8.2 の通り。全体は `{ "schema": "noah-benefits/1", "country": "JP", "items": [ … ] }`。
3. 1 件ずつ、次の手順で作る。**記憶で書かない。**
   1. 設計書 8.2 の 5 の候補の名前を 1 つ取る。
   2. 公的機関の公式ページを探して開く。使ってよい所は、`mhlw.go.jp`・`nenkin.go.jp`・`nta.go.jp`・`kyoukaikenpo.or.jp`・`*.lg.jp`・`*.go.jp` だけ。まとめサイト・保険会社・士業の事務所のページは元にしない。
   3. そのページに書いてある条件のうち、9 つの問いの答えで決められる物だけを `conditions` に入れる。`field` に使える名前は 4.3 の `BenefitAnswers` の項目だけ。`op` は `>=`・`<=`・`==`・`in` だけ。
   4. 1 つの条件に、根拠の文を `sourceText` として 1 つ付ける。公式ページの文から、15 語（日本語なら 40 字）より短く、1 つの元につき 1 か所だけ引く。それより長く写さない。
   5. 9 つの問いで決められない条件が残る制度は、`needsOfficeCheck: true` を付ける（照合の結果は、合っても `ask` になる）。
   6. 金額は、公式ページがその年度の定額を 1 つだけ示している時だけ `amountNote` に「{年度} 年度は月額 {金額} 円（基準額）」のように、元の言い方のまま書く。計算で変わる物・人で変わる物は null。
   7. `bring`（持って行く物）と `deadlineNote`（期限）は、公式ページに書いてある時だけ入れる。無ければ `[]` と null。
   8. `sourceUrl` と `sourceCheckedOn`（開いた日。`YYYY-MM-DD`）を入れる。
4. 条件を表の形にできなかった制度、公式ページを見つけられなかった制度は、入れない。入れなかった名前と理由を、この作業票の一番下に「入れなかった物」として書く。
5. 件数の目安は 8 件以上。8 件に届かなくても、確かめていない物で埋めない。届かなかった時は、その数と理由を PR 本文に書く。
6. `data/noah-benefits/README.md` を書く。表の形・足し方・確かめ方（4.2 の手順）・「180 日より古い行は画面に注意が出る」事。

### 4.3 通信しない関数（`lib/noah-benefit-finder.ts`）

7. 型。

   ```ts
   export type BenefitAnswers = {
     /** 生まれた年と月。わからない時は null。 */
     born: { year: number; month: number } | null;
     /** 市区町村の名前（自由に書いた字。照合には使わず、メモに出すだけ）。 */
     city: string | null;
     household: 'alone' | 'couple' | 'with-family' | 'other' | null;
     pension: 'old-age' | 'disability' | 'survivor' | 'none' | null;
     /** 住民税がかからない世帯か。 */
     taxExempt: boolean | null;
     housing: 'own' | 'rent' | 'facility' | null;
     careCertified: boolean | null;
     highMedicalCost: boolean | null;
     pensionerDied5y: boolean | null;
   };
   export type BenefitMatch = { id: string; status: 'likely' | 'ask' | 'no'; met: string[]; unknown: string[]; failed: string[]; stale: boolean };
   ```

   `conditions` の `field` に使える名前は、`ageYears`（`born` と今日から計算する満年齢）・`household`・`pension`・`taxExempt`・`housing`・`careCertified`・`highMedicalCost`・`pensionerDied5y`。

8. `parseBenefitCatalog(value: unknown)`: 表の形を全部検査する。合わない行が 1 つでもあれば、例外を投げる（どの `id` の、どの項目か、を文に入れる）。検査する事: `schema`、`id` が重ならない、`sourceUrl` が `https://` で始まり、ホストが 4.2 の 3-2 の所で終わる、`sourceCheckedOn` が本当にある日付、`field` と `op` が決まった値、`sourceText` が 40 字以下。
9. `benefitAge(born, today)`: 満年齢。月までしか分からないので、誕生月の中は「まだ誕生日が来ていない」として数える（年齢を多く見積もらない）。`born` が null、未来、150 年より前は null。
10. `findBenefits(answers, catalog, today): BenefitMatch[]`: 制度ごとに、
    - 条件の答えが null（わからない）→ その条件の `field` を `unknown` に入れる。
    - 答えがあって合う → `met`。合わない → `failed`。
    - `failed` が 1 つ以上 → `no`。
    - `failed` が 0 で、`unknown` が 1 つ以上、または `needsOfficeCheck` が true → `ask`。
    - それ以外 → `likely`。
    - `stale` は、`today` − `sourceCheckedOn` が 180 日より大きい時に true。
    - 返す順は、`likely` → `ask` → `no`、同じ中では表の順。乱数・時刻（`today` 以外）・通信を使わない。
11. `benefitMemo(answers, matches, catalog, today)`: 「窓口に持って行くメモ」の中身を、普通の字の行の列で返す（答えの一覧・候補の名前・申請する所・持って行く物・公式ページ・作った日）。`no` の制度は入れない。

### 4.4 画面（`app/noah/benefits/page.tsx`、`components/noah-benefit-finder.tsx`、`.module.css`）

12. 切り替え。`NOAH_BENEFIT_FINDER` が `on` でない時、頁は `notFound()`。切り替えの読み方は 2-5 で見た書き方にそろえる。
13. 流れは 4 つの段。
    1. はじめの画面: 何をする頁か 2 行。「答えはこの端末の中だけで使います。運営には送りません」。「申請するのはあなたです。この頁は、当てはまるかもしれない制度を並べるだけです」。「はじめる」ボタン。
    2. 問い: 1 画面に 1 つ。全部に「わからない」の選択肢。「もどる」と「つぎへ」。今が何問目か（「3 / 9」）。
    3. 結果: `likely` を上、`ask` を下。1 件ごとに、名前・なぜ候補か（`met` と `unknown` を、問いの言葉に戻して出す）・申請する所・公式ページへのリンク・持って行く物・期限（ある時）・`amountNote`（ある時）・`stale` の時は「情報が古い可能性があります。公式ページで確かめてください」。候補が 0 件の時は「今の答えでは、候補が見つかりませんでした。『わからない』を減らすと、見つかる事があります」。
    4. メモ: `benefitMemo` を出し、「印刷する」（`window.print()`）と「答えを消す」。
14. 言い方の決まり（設計書 8.3）。`likely` の文は「当てはまるかもしれません。{office}で確かめてください」。`ask` の文は「{unknown の問いの名前}が分かると、判断できます。{office}で聞けます」。「もらえます」「受け取れます」「必ず」「確実」を、どの文にも使わない。
15. 保存。答えは `localStorage` の 1 つの鍵（`noah.benefit.answers.v1`）にだけ置く。読み書きは `try/catch` で包み、使えない時は頁の中の変数だけで動く。「答えを消す」で鍵を消す。受け取った記録（制度の `id`・日付・金額〔任意〕）は別の鍵（`noah.benefit.received.v1`）。見出しは「本人の記録」。
16. **通信をしない。** この頁の部品は `fetch`・`XMLHttpRequest`・`navigator.sendBeacon`・フォームの送信を 1 回もしない。制度の表は、ビルドの時に頁へ入れる（`import` で読む）。利用の計測の印（今ある計測の部品があっても）は、この頁では、問いの答え・候補の `id`・市区町村の字を送らない。送ってよいのは「頁を開いた」事だけで、それも今ある決まりで送っている時に限る。
17. 見た目。本文は 18 px 以上。押せる物は 56 px 以上。色と余白は今ある変数を使う。390 px と 1280 px で横にあふれない。
18. 文字は `t('…')` を通す。日本語が元。この頁は日本の制度なので、ほかの言語の訳は足さなくてよい（今ある決まりで日本語に戻る）。

### 4.5 試験

19. `tests/noah-benefit-finder.test.mjs`（通信しない関数）。
    - 表の検査: `data/noah-benefits/jp-national.json` が `parseBenefitCatalog` を通る。全部の行に `sourceUrl` と `sourceCheckedOn` がある。ホストが決まった所で終わる。`sourceText` が 40 字以下。
    - 壊れた表（`http://` の URL、知らない `field`、重なる `id`、無い日付）は、それぞれ例外。
    - 全部 null の答えで、`likely` が 0 件。
    - 作り物の表（試験の中で作る 3 件）で、`likely`・`ask`・`no` がそれぞれ 1 件以上、決まりの通りに出る。
    - `benefitAge`: 誕生月の中、誕生月の前の月、後の月、null、未来。
    - 同じ入力で 2 回呼んで、結果が同じ。
    - `stale`: 180 日ちょうどは false、181 日は true。
20. `tests/noah-benefit-finder-ui.test.mjs`（画面）。
    - 切り替えが閉じている時は案内のみを表示し、回答を読み書きしない（2026-12-31 に404から変更）。
    - 開いている時、9 つの問いが順に出て、全部「わからない」を選べる。
    - 描いた文字の全部（はじめ・問い・結果・メモ）に「もらえます」「受け取れます」「必ず」「確実」が 0 件。
    - 部品のソースに `fetch(`・`XMLHttpRequest`・`sendBeacon` が 0 件（ソースの字を探す試験）。動かした時も、試験の中で `globalThis.fetch` を数える物に替えて、呼ばれた数が 0。
    - 「答えを消す」の後、2 つの鍵が無い。

## 5. してはいけない事

- 申請書・届出書・請求書の下書きを作らない。役所の書式を埋める物を作らない（設計書 8.4 の 1）。
- 取り分・手数料・成功報酬を取る物を作らない。金額から何かを引く計算を作らない。
- 手（`registration.start` ほか）・登録エージェント・Broker・Wallet につながない。
- 答えをサーバー・D1・ログ・計測へ送らない。
- 確かめていない制度・金額・条件を表に入れない。記憶で埋めない。
- 医療・税・法律の助言の文を書かない。
- 切り替えを開かない。棚・ホーム・README に入口を足さない。
- 9 つの問いの外で、本人を特定する情報（氏名・住所の番地・電話・基礎年金番号・マイナンバー）を聞かない。

## 6. 検証

```sh
node --experimental-strip-types --test tests/noah-benefit-finder.test.mjs tests/noah-benefit-finder-ui.test.mjs
npm run typecheck
npm run lint:product
npm run design:check
npm run map:check
npm run verify
```

画面は、手元で `NOAH_BENEFIT_FINDER=on` にして、390 px と 1280 px で 4 つの段を全部通る。写真を PR に付ける。新しく落とした試験は 0。

## 7. 記録

- `data/repo-areas.json` に、話題（`noah` の中の新しい話題 `benefit`。呼び名は「給付の申請もれ」「給付」）と置き場所を足し、`npm run map:sync`。
- `docs/README.md` は直さない（`docs/services/` の中なので）。`docs/services/` の一覧があれば 1 行足す。
- 作業票 323 が足した年表の点（d）の状態を「コードあり」に直し、`npm run timeline:sync`。
- `docs/products/noah.md` の「新しい記録」の先頭に、日付付きで 2〜3 行（閉じたまま入れた事・開ける条件）。
- `CHANGELOG.md` の先頭に 1 行。`codex/tasks/00-index.md` の 325 の行に ✅ と PR 番号。
- 枝は `codex/noah-benefit-finder`。author は `noellesugar99`。自動検査が通ったら merge。切り替えは閉じたままなので、本番の出方は変わらない。Sites への保存・公開は `AGENTS.md` §8 の通り。

## 8. 終わったと言える条件

設計書 8.7 の 8 つの条件が、試験で全部示せている。表の全部の行が公式ページで確かめてある。「入れなかった物」がこの作業票に書き足してある。切り替えは閉じたままで、PR が main に入っている。

## 入れなかった物

- 加給年金は、被保険者期間や扶養する配偶者・子の年齢、生計維持を 9 問で判断できない。振替加算は、老齢年金を受けている場合の相談として収録した。[日本年金機構](https://www.nenkin.go.jp/service/jukyu/seido/roureinenkin/kakyu-hurikae/20150401.html)
- 高額療養費、高額医療・高額介護合算、医療費控除は、対象期間・費目・保険者・金額を照合する必要がある。「この 1 年に医療や介護に多くお金がかかったか」の答えだけでは条件にできない。[高額療養費](https://www.kyoukaikenpo.or.jp/benefit/high_cost_medical_expenses/002/index.html)・[高額介護合算](https://www.kyoukaikenpo.or.jp/benefit/high_cost_medical_expenses/003/)・[医療費控除](https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1120.htm)
- 葬祭費は、故人の加入保険、葬祭を行った人、葬祭日を聞いていない。年金受給者の死亡だけでは照合できない。[横浜市の公式案内](https://www.city.yokohama.lg.jp/kurashi/koseki-zei-hoken/kokuho/sonota4/data.files/0057_20260330.pdf#page=41)
