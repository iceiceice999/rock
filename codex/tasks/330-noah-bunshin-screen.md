# 330 — 分身の画面（操作の設定と、実行中の頁）

作成: 2026-12-24（Claude Opus。設計は Claude Fable）。実装する人: Codex。前提: 328・329 が main に入っている。設計の正本は [分身の設計書](../../docs/noah/proxy-agent-design-20261224.md) の付録 C。

## 目的

本人が、分身を作る・相手を招く・考えを渡す・今日の 1 問に答える。聞く人が、分身に聞く。新しい頁は作らない。

## 読む物

1. この票。設計書の付録 C.1・C.2・5.5 の 2 つの表。
2. `components/noah-trust-settings.tsx`・`components/noah-trust-settings.module.css`・`components/noah-standing-inbox.tsx`・`components/noah-standing.module.css`・`app/noah/preferences/page.tsx`・`components/noah-work-page.tsx` の 44 行の近く・`lib/noah-i18n-trust.ts`・`lib/noah-i18n.ts`・`tests/noah-trust-ui.test.mjs`・`tests/fixtures/noah/screen.mjs` の 270〜300 行の近く。
3. `design/references/README.md` と、設定・一覧に関係する参照画像。

## 作る file

| file | 中身 |
| --- | --- |
| `components/noah-bunshin-settings.tsx`・`components/noah-bunshin-settings.module.css` | 付録 C.1。`app/noah/preferences/page.tsx` の `<NoahTrustSettings />` のすぐ下に置く |
| `components/noah-bunshin-inbox.tsx`・`components/noah-bunshin-inbox.module.css` | 付録 C.2。`components/noah-work-page.tsx` の `<NoahStandingInbox />` のすぐ後ろに置く |
| `lib/noah-bunshin-client.ts` | `readBunshin()` と `postBunshin(ownerScope, body)`。形は `readTrust`・`postTrust` と同じ。2 つの部品で使う |
| `lib/noah-i18n-bunshin.ts` | `NOAH_BUNSHIN_MESSAGES`。日本語が鍵、値は英語・中国語・韓国語・スペイン語・アラビア語の順。`lib/noah-i18n.ts` に、`NOAH_TRUST_MESSAGES` と同じ形で足す |
| `tests/noah-bunshin-ui.test.mjs` | 下の試験 |

## 手順

1. 文は、付録 C の表の文字を**そのまま**使う。`{…}` は `t(文, { … })` で入れる。表で（331）・（332）と付いた文は、辞書には今入れてよいが、画面にはこの票で出さない。
2. 開いていない時・読み込み中・読めない時は、HTML に何も足さない（`return null`）。
3. 設定の節の並び: 題と説明 → 状態と段階の札 → 今日の 1 問 → 候補 → 今の考えを渡す → 聞ける人 → 言葉の数と一覧 → 当たりの数 → 速さ。分身がまだ無い時は、題・説明・作る前の説明 3 つ・同意の印・「分身を作る」だけ。同意の印が無い間は、ボタンを押せない。
4. 合言葉は、返事の `inviteCode` を画面の状態にだけ持つ。`localStorage`・URL・記録に入れない。読み直したら消える。
5. 「今の考えを渡す」: 渡し方 1（既定）と 2 の選び。渡し方 2 の時だけ、2 の説明を出す。「この文を、そのまま 1 つの言葉として入れる」は、渡し方 1 で 300 字以下の時だけ押せる。使ってよい相手は、生きた組の印の一覧。最初はだれも選ばれていない。2 回目からは、`GET` の返事の一番新しい材料の相手を使わず、画面で直前に選んだ物だけを引き継ぐ（保存先の `default_audience` は、この票では使わない）。同意の印が無い間は「分身に渡す」を押せない。渡した後は、本文の欄を空にする。失敗した時は、消さない。
6. 言葉の一覧: 文・種類・日付・新しさ・使ってよい相手の印・「取り下げる」。私的な言葉の印が付いた物は、「この言葉は、だれの質問にも使いません。」と「使ってよいことにする」を出す（この 2 つは付録 C に無い文。ここで足す）。
7. 実行中の節は、`me.waiting` も `asked` も、聞く人としての生きた組も無い時は、出さない。例外: `NOAH_BUNSHIN` が開いていて、合言葉を入れる所が要る人のために、設定の節の「聞ける人」の下に、合言葉の欄と「つながる」も置く。
8. 並び: 「あなたの番です」→「分身に聞く」→ 自分が聞いた物（新しい順）。
9. 聞く人が見る返事の上には、いつも「これは本人ではなく、分身の返事です。」を出す。本人の答えには、これを出さず「本人の答え: …」を出す。2 つを同じ見た目にしない。
10. 「条件つき」は、一言が空の間は押せない。押した後に、付録 C の「条件つきの後の手がかり」を出す。
11. 押す所は 44px 以上。390px で横にはみ出さない。色だけで状態を伝えない（必ず文字を付ける）。欄には `label` を付ける。結果は `aria-live="polite"`、誤りは `role="alert"`。
12. 6 つの言葉の訳は Codex が書く。英語の画面の呼び名は「Stand-in」。訳でも「承認」「OK」を、本人が押した物と分身の物で混ぜない。英語では、分身の「前に決めた事です」は `Already decided`、仮の OK は `Provisional OK`、本人の承認は `OK from {label}`。
13. `tests/fixtures/noah/screen.mjs` に、新しい module の行を足す（`@/lib/noah-trust` の行と同じ形）。

## 試験 `tests/noah-bunshin-ui.test.mjs`

1. `{ open: false }`・500・401 で、2 つの部品とも node が 0。
2. 分身が無い時: 同意の印の前は「分身を作る」が押せない。印の後に押すと、body は `{ action: 'create', consent: true }`。
3. 渡し方 2 で渡した時の body に、`onlyOwner: false`・`consent: true`・選んだ組の id。
4. 候補の「私の言葉です」→ `{ action: 'statement.set', op: 'confirm', … }`。
5. 今日の 1 問の 2 つの型で、押す所の数が 2 と 3。body の `answer` が正しい。
6. 本人の番: 「条件つき」は一言が空なら押せない。
7. 聞く人の画面の文字に、「分身の予想」が無い。「これは本人ではなく、分身の返事です。」がある。
8. 合言葉が、`localStorage` に入らない。
9. 辞書: 付録 C の日本語の鍵が全部あり、5 つの訳が空でない。`{…}` の名前が、訳でも同じ。

## 合格の条件

- 閉じている時、今ある 2 つの頁の HTML の差分 0。
- 390px と 1280px で、はみ出し 0・44px より小さい押す所 0・画面の誤り 0（Playwright で、入口の返事を台本にして測る。スクリーンショットを PR に貼る）。
- 6 つの言葉で、日本語が残った文 0。
- `npm run verify` で、main に比べて新しく落ちた試験 0。

## やってはいけない事

新しい頁や、下の帯の項目を足す。付録 C の文を言い換える。切り替えを開ける。本物の人の名前や会話を、見本や試験に使う。

## 終わりの記録

`CHANGELOG.md`・`docs/products/noah.md`・`docs/services/noah-bunshin.md` の「画面」・索引の ✅ と PR 番号。
