# 402 — 紹介リンク（番号をリンクで運ぶ・登録・数える・PR の表示）【発案】

作成: 2026-12-25（Fable の発案。数字と決まりは、本人の確認待ち）。実装する人: Codex。設計の正本: [Agent のカードと紹介リンク](../../docs/noah/agent-card-and-referral-20261225.md) の 7 章と 8 章。先に要る物: [400](400-noah-agent-card.md)、[373](373-noah-referral-reward.md)（紹介のお礼。2026-12-25 に main に入った）。

**設定 `NOAH_REFERRAL_LINK` は、既定で閉じる。開けるのは本人。** 373 の設定（`NOAH_REFERRAL`）が閉じている時は、この設定が `on` でも動かない。

## なぜ

2026-12-25 18:19 の録音の言葉:「どこの URL から飛んできたかっていうのは多分簡単に識別できるはず…そこでなんかアフィリエイト報酬取ってあげて、みんながどんどんそのツイートができるように、自分がいいものを見つけて発信することがちゃんとその利益をマネタイズ」。

紹介のお礼（373）は、番号を手で打つ形だけ。リンクで運ぶ道が無い。

だれの何が楽になるか: 知らせる人は、共有の子画面で「紹介リンクにする」を入れるだけでよい。来た人は、番号を打たずに、1 回押すだけで登録できる。

## 守る線（設計 7 章・11 章。変えない）

1. **お礼は、投稿した事に付けない。** 投稿・リポスト・いいねを、数えない・条件にしない・X の API で確かめない（X Developer Policy: "you may not sell or receive monetary or virtual compensation for any X actions."）。
2. **カードの絵・題・説明に、お礼と特典を書かない。** 付けるのは「PR」の印だけ（X のカードの決まり: "You may not attach monetary incentives (including virtual currency) within your Card or on X from your Card"）。
3. **番号と人を結ぶのは、来た本人が「登録する」を押した時だけ。**
4. **数える表に、人を特定する物を入れない。**
5. お礼の条件・量・台帳（373）を、この票で変えない。

## 読む物（この順）

1. この票。設計の 7 章・8.1・8.2・11 章の X と Safari と日本の行・12.3 の「紹介リンク」の行。
2. [作業票 373](373-noah-referral-reward.md) と、`lib/noah-referral.ts`（`NOAH_REFERRAL_TERMS`・`newNoahReferralCode`・`readNoahReferralCode`・`createNoahReferralStore` の `issue`・`claim`・`settle`・`view`・入口の `createNoahReferralApi`）、`lib/noah-referral-server.ts`（設定を読む所）、`app/api/noah/referral/route.ts`（入口。中身は `createNoahReferralApi`）、`components/noah-invites.tsx` の `NoahReferralBox`。
3. `lib/noah-link-page.ts` の `isLikelyBot`。`lib/noah-link-via.ts` と `lib/noah-link-use.ts`（「使われた」を、人を特定せずに 1 回だけ数える作り）。
4. 400 で作った `lib/noah-agent-card.ts`・`lib/noah-agent-share.ts`・`components/noah-agent-share.tsx`。

## 作る物

| 物 | 場所 |
| --- | --- |
| 通信しない式 | `lib/noah-referral-link.ts`（新しい） |
| 設定とサーバーの入口 | `lib/noah-referral-link-server.ts`（新しい。env を読むのは、ここだけ） |
| migration（足すだけ） | `drizzle/<main の最新の次の番号>_noah_referral_link.sql` |
| 着いた時の入口 | `app/api/noah/referral/arrival/route.ts`（ページの応答で Cookie を付けられる時は、作らない） |
| 今ある入口の直し | `lib/noah-referral.ts` の `createNoahReferralApi`（GET の答えに数を足す。POST に `action: 'consent'` を足す。今ある、同じ Noah からの操作・アカウントの印・JSON の確かめは、そのまま通す） |
| 画面 | `components/noah-agent-share.tsx`（切り替えと決まりの紙）、詳細の画面の接続のボタンの下（知らせの 1 行と、登録の箱）、`NoahReferralBox`（数） |
| タグ | `lib/noah-agent-share.ts`（`r` で来た時だけ、絵の URL に `pr=1`） |
| 試験 | `tests/noah-referral-link.test.mjs`（新しい） |

## 手順（この順で。1 つ終えるごとにコミット）

1. **先に確かめる。** `lib/noah-referral.ts` が main にある。無ければ、止まる条件へ。X の「有償の関係」の決まりの頁と、Developer Policy の頁を開き、設計 11 章の原文と、対象外の分野の一覧を確かめる。違っていたら、止まる条件へ。確かめた日と頁の住所を、PR 本文に書く。
2. **通信しない式**（`lib/noah-referral-link.ts`）。
   - `noahReferralLinkUrl(id, code)`: `noahAgentShareUrl(id)` に `r=<code>` を足す。
   - `readNoahReferralParam(value)`: 値が 1 つで、`readNoahReferralCode` に通る時だけ、番号を返す。
   - `noahRefCookie`: 名前 `noah_ref`。値は「<番号>.<着いた日（日本時間の YYYYMMDD）>」。読む時は、形を確かめ、30 日（`NOAH_REFERRAL_LINK_TERMS.cookieDays = 30`。候補）を過ぎた物は捨てる。
   - `noahReferralCookieAllowed(country)`: EU の 27 か国・アイスランド・リヒテンシュタイン・ノルウェー・英国・スイスの時は false（設計 7.3。案）。国が分からない時は true。
   - `noahReferralLinkAllowed({ topic, name, summary }, denyIds)`: 設計 7.7。`money` は false。語の表（日本語と英語）に当たる時は false。出さない ID の表に当たる時は false。
   - `noahReferralShareText({ comment, title, locale })`: 先頭に「PR」（`locale` が `en` の時は「#ad」）を付けた文。
3. **migration（足すだけ）。**
   - `noah_referral_link_stats`: `code TEXT NOT NULL`、`day TEXT NOT NULL`（日本時間の YYYY-MM-DD）、`agent_id TEXT NOT NULL`、`kind TEXT NOT NULL CHECK (kind IN ('opened','connected','used'))`、`count INTEGER NOT NULL DEFAULT 0`、主キー（`code`, `day`, `agent_id`, `kind`）。公式アカウントの印は、`code = 'x'`（番号は 10 字なので、重ならない）。
   - `noah_referral_link_consents`: `owner_id TEXT PRIMARY KEY`、`version TEXT NOT NULL`、`agreed_at INTEGER NOT NULL`（決まりの紙に同意した記録）。
   - `noah_referral_codes` に、列 `stopped_at INTEGER`（null は、止めていない）を足す。
   - 「使われた」を 2 回数えない印は、`lib/noah-link-use.ts` の作り（`noah_link_page_uses`）を、紹介の番号にも使える形へ広げる。広げられない時だけ、同じ形の表 `noah_referral_link_uses` を足す。どちらにしたかを、PR 本文に書く。
   - 何も入っていない DB に 2 回流しても、定義が変わらない事（`AGENTS.md` §6 の ②）。本番へ当てるのは、main に入った後（§6 の ①〜④）。
4. **着いた時。** 詳細のページ（`app/noah/ready/agent/page.tsx`）が受ける引数に、`r` と `src` を足す。
   - 設定が開いていて、`r` が `readNoahReferralParam` に通り、番号が止まっておらず、その Agent が `noahReferralLinkAllowed` の時だけ、下の 3 つをする。当てはまらない時は、`r` を捨てて、ふつうに開く（エラーにしない）。
   - Cookie: 応答の `Set-Cookie` で付ける（`HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=2592000`）。**先に、vinext で、ページの応答に Cookie を付けられるかを試す。** 付けられない時は、着いた時に画面が `POST /api/noah/referral/arrival`（本文は `{ agentId, r }`）を 1 回呼び、その応答で付ける。`noahReferralCookieAllowed` が false の国では、付けない（`r` を、サインインの戻り先の URL に残して運ぶ）。画面のスクリプトで `document.cookie`・`localStorage`・`sessionStorage` に番号を書かない。
   - 数える: `opened` を 1 つ足す。`isLikelyBot` の時は足さない。同じブラウザで同じ日に、同じ番号の Cookie がもうある時は足さない。
   - 知らせる: 接続のボタンの下に 1 行「このリンクは、紹介リンクです。」。押すと、設計 7.3 の説明が開く（`<details>`。新しいページは作らない）。
   - `src=x`（公式アカウントの投稿の印）の時は、番号の所を `x` にして、同じ決まりで Cookie を付け、`code = 'x'` で数える。人の紹介の番号の Cookie がもうある時は、`x` で上書きしない。`x` の時は、知らせの 1 行と、登録の箱を出さない（お礼が無いため）。
5. **つないだ時・使われた時。** `noah_ref` を持つ人が、その Agent に初めてつないだ時に `connected` を 1 つ。その人の最初の依頼が受け付けられた時に `used` を 1 つ（`lib/noah-link-use.ts` と同じ決まり。同じ依頼を 2 回数えない）。番号は、Cookie から読む。**D1 に、人の ID と番号を並べて書かない。** 番号の持ち主が、自分の番号で来た分は、数えない（その場で比べるだけ。比べた結果を残さない。`lib/noah-link-use.ts` の「ページの持ち主が自分で使った分」と同じ扱い）。
6. **登録の箱。** サインインした人に、`noah_ref` があり、紹介の記録がまだ無く、373 の「登録できる人」（最初の仕事を終える前）で、番号が自分の物でない時、接続のボタンの下に 1 回だけ出す:「紹介の番号 ○○○○ を登録しますか。」［登録する］［しない］。
   - 「登録する」→ 今ある `POST /api/noah/referral`（`action: 'claim'`）。成功・失敗のどちらでも、Cookie を消す。
   - 「しない」→ Cookie を消す。
   - 押す所は 44px 以上。390px と 1280px で確かめる。
7. **共有の子画面。** 設計 7.2 の 5 つを満たす時だけ、「紹介リンクにする」を出す。
   - 初めて入れた時に、決まりの紙（設計 7.9 の 5 行）を、子画面の中で開く。「同意して作る」を押すと、`POST /api/noah/referral`（`action: 'consent'`。新しく足す。`noah_referral_link_consents` に書き、番号が無ければ `issue` と同じ事をする）。
   - 入れている間、URL は `noahReferralLinkUrl`、X へ渡す文は `noahReferralShareText`、子画面の絵は `pr=1` 付き。「PR」の字は、ひとことの欄の外に固定で出す。
   - 切り替えは、子画面を開くたびに、切った状態で始まる。
8. **タグ。** `r` が通った時だけ、`noahAgentShareMetadata` の絵の URL に `pr=1` を足す。`canonical` と `og:url` には、`r`・`src` を入れない。
9. **紹介の箱に数を出す。** `GET /api/noah/referral` の答えに、自分の番号の、今日・7 日・30 日の `opened`・`connected`・`used` の合計と、お礼が出た数（373 の記録）を足す。`NoahReferralBox` に出す。出す文は、数と、決まり（条件・月の上限・期限）だけ。金額と「稼げる」を書かない。
10. **番号を止める。** 運営が、番号に `stopped_at` を入れる・消す入口を、今ある運営の入口の作り（`node scripts/map.mjs noah eye` で場所を見る）に合わせて足す。止めた番号は、`r` を捨てる・登録を断る・数えない。出したお礼の取り消しは、この票では作らない（373 の「作っていない物」のまま。本人に聞く）。
11. **試験**（下）。`npm run verify`。390px と 1280px で、共有の子画面・詳細の画面・紹介の箱を開いて確かめる。
12. **記録。** `CHANGELOG.md` の先頭に 1 行。`00-index.md` の 402 に ✅。`docs/services/noah-agent-card.md` と `docs/products/noah.md` の「新しい記録」に、できた事を書く。年表の点（題「紹介リンク」）の状態を直して `npm run timeline:sync`。

## 変えない事・やらない事

- 373 のお礼の条件・量・台帳・trigger。
- ふつうの共有の URL（番号を付けない）。2026-11-22 の決定「共有URLは公開Agent IDのみ」は、本人が「紹介リンクにする」を選ばない時は、そのまま生きている。
- 投稿したかどうかを、調べない。X の API を、この票で呼ばない。
- 紹介する側から、お金を取らない。2 段目のお礼を作らない。
- 紹介料（現金）と、作者が払うお礼（[405](405-noah-author-referral-fee.md)）を作らない。
- 画面・共有の文・カードに、お礼の量と「稼げる」を書かない。

## 止まる条件（ここで止めて、作業記録に書いて本人に渡す）

- `lib/noah-referral.ts` の形が、この票の「読む物」と違う。
- X の決まりの原文が、設計 11 章と違う（特に、対価と、カードの中のお金の誘い）。
- Cookie を、サーバーの応答で付ける道が、どちらも作れない。
- 数える表に、人の ID を書かないと作れない事が分かった。

## 試験

`node --experimental-strip-types --test tests/noah-referral-link.test.mjs tests/noah-referral.test.mjs`

- 設定: 空・`off`・373 が閉 → 何も出ない・D1 を読まない。
- `r`: 形の違う値・2 つ付いた値・止めた番号・出さない分野の Agent → 捨てて、ふつうに開く。
- Cookie: 値の形。30 日ちょうどと、31 日目。EU・英国・スイスでは付けない。後から来た番号が上書きする。`x` は、人の番号を上書きしない。`x` の時は、登録の箱が出ない。
- 数える: bot は数えない。同じ日の 2 回目は数えない。`connected` と `used` は 1 人 1 回。番号の持ち主が自分で来た分は数えない。表に書く列に、人の ID が無い。
- 登録: 「登録する」を押さないと、`noah_referral_links` に行ができない。自分の番号は登録できない（373 が断る）。最初の仕事を終えた人には、箱が出ない。
- 共有: 切り替えを入れない URL に `r` が無い。入れた時の文の先頭が「PR」（英語は「#ad」）。絵の URL に `pr=1`。
- タグ: `canonical` と `og:url` に `r`・`src` が無い。
- 分野: `money` と、語の表に当たる Agent には、切り替えが出ない。
- 禁じる字: 共有の文・カードへ渡す文字・紹介の箱の文に、金額と「稼げ」「もらえ」が無い（`scripts/check-noah-wording.mjs` も通る）。

## 合格の条件

設計 12.3 の「紹介リンク」「全部」の行。`npm run verify` が通る。

## 開ける前に、本人がする事

1. 設計 13 章の問い 3・4。
2. 設計 14 章の 1・2（専門家に確かめる）。
3. 373 を開ける条件（eSIM の 1 回線で 1 人の仕組みと、月の請求が、本番で動いている事）。

## 作業記録（2026-12-29）

コード・表（`0151_noah_referral_link.sql`）・画面・試験を作った。設定 `NOAH_REFERRAL_LINK` は閉じたまま。本番の表と公開はまだ。

この票と違う形にした所:

- 番号を止めた印は、`noah_referral_codes` の列ではなく、別の表 `noah_referral_code_stops` に持つ。SQLite の「列を足す」は 2 回流すと失敗し、`AGENTS.md` §6 の ② を満たせないため。
- 「1 人 1 回」の指紋は、新しい表を作らず、今ある `noah_link_page_uses`（0107）を使う。指紋の行に、番号は書かない。
- Cookie は、着いた時に画面が `POST /api/noah/referral/arrival` を呼び、その応答で付ける（ページの応答では付けない）。
- 紹介リンクは、新しいカード（作業票 400）が作れた Agent だけに出す。「PR」の印は、そのカードの絵に付くため。だから、`NOAH_AGENT_CARD` も開いている事が要る。

確かめた事: X の開発者の決まり（[Developer Policy](https://docs.x.com/developer-terms/policy.md)。2026-10-28 の写し）の、対価・カードの中のお金の誘い・協賛の 3 つの文は、設計 11 章の原文と同じ。[有償の関係の決まり](https://help.x.com/es/rules-and-policies/paid-partnerships.html)（2026-12-21 の写し）は、アフィリエイトのリンクも対象で、"#ad" などの表示を求める。

**確かめられなかった事: 有償の関係で対象外になる分野の一覧。** 読めた写しには一覧が無かった。出さない語の表（`lib/noah-referral-link.ts`）は、設計 7.7 の案に、金融・酒・たばこ・武器・大人向けを足した物。開ける前に、公式の頁を人が開いて合わせる。

残り: 実機と本番での確かめ。公開した版への依頼（launch・delegation）は、紹介リンクの前にその Agent を使っていた人も、最初の 1 回だけ数える（一覧の Agent は、前に使った人を数えない）。
