# 279 — Pass（つなげると付く番号つきの券）と、接続枠（無料 6・eSIM 無限）

作成: 2026-12-13（Claude Fable 5.2）。実装する人（Sonnet。見る役は Opus）への作業票です。

本人の指示（2026-12-13 18:54）:「（つなぐ口は接続枠で持つ形でよいか）うん」「（枠の数は）無限」。15:26 のメモ:「みんなが株を持ってないとそのエージェントに接続できないみたいな感じ」。

読む順: この 1 枚 → [設計](../../docs/noah/pass-cabin-ark-20261213.md) の 6 章 → 下に名前を書いたファイル。探す時は `node scripts/map.mjs noah` で話題を見て、接続の話題を開く。

## 1. 作る物

### 1.1 Pass の番号

- Pass の番号は、「その Agent に、何番目につなげた人か」です。
- 元の記録は、今ある接続の表 `noah_connections`（`db/schema.ts` の 2493 行あたり。列 `owner_id`・`family_key`・`connected_at`・`disconnected_at`・`id`）。表も列も足さない。
- 数え方: `family_key` が同じ行を、`owner_id` ごとにまとめ、その人の一番古い `connected_at` を「最初につなげた時」とする。番号は、自分より「最初につなげた時」が早い人の数 + 1。同じ時刻の時は、その人の一番古い行の `id` の文字の順。
- 切った接続（`disconnected_at` がある行）も数える。だから、外しても番号は変わらない。戻っても同じ番号になる。
- 持っている人の数（その Agent の Pass の枚数）は、`owner_id` の種類の数。今つながっている人の数とは別に出す。
- 純関数と、DB を引く関数を分ける。新しいファイル `lib/noah-pass.ts`（`noahPassNumber(rows, ownerId)`・`noahPassCount(rows)`）と、今ある接続の読み書きの所（`lib/noah-connect.ts` の周り。読んで確かめる）に、1 つの Agent について `{ number: number | null, holders: number }` を返す関数。SQL は、`family_key` で絞り、今ある索引 `noah_connections_family` を使う。1 回の問い合わせで出す（人の数だけ問い合わせない）。

### 1.2 画面

- Agent の詳細（`components/noah-ready-detail.tsx`。219 行あたりの `NoahConnectButton` のすぐ下）に、1 行を足す。
  - つなげた事がある人: 「Pass No.17　・　この Agent の Pass は 1,204 枚」
  - つなげた事が無い人: 「この Agent の Pass は 1,204 枚。つなげると、あなたの番号が付きます」
  - だれもつなげていない時: 「つなげると、Pass No.1 です」
- 掲載中の Agent の、予測市場の形の詳細（`components/noah-market-detail.tsx`）でも、「つなげる」の帯の近くに、同じ 1 行を出す。
- 新しいページは作らない。新しい部品は 1 つ（`components/noah-pass-line.tsx`）。色・字・間は、今ある変数と部品を使う。
- 文は、今ある辞書の決まり（日本語の元の文の後に、英語・中国語・韓国語・スペイン語・アラビア語）に合わせて、6 つの言葉で足す。数は、その言葉の区切り方で出す。
- 番号を返す入口は、今ある詳細・接続の入口（API）に項目を足す形にする。どの入口が詳細に使われているかは、`components/noah-ready-detail.tsx` の読み込みを読んで確かめる。新しい入口を作る時は、PR 本文に理由を書く。
- 本人が分からない時（サインインしていない・鍵が無い時）は、枚数だけ出す。

### 1.3 接続枠: 無料 6・eSIM 無限

- 今: `lib/noah-shelf.ts` の 593 行あたり `NOAH_PLAN_CARDS = { free: 6, paid: NOAH_ASK_LIMITS.connectLive }`（有料 50）。門は `noahPlanConnectGate`（608 行あたり）。枠の表示は `lib/noah-allowance.ts` の `noahAgentSlotsAllowance` と `lib/noah-allowance-server.ts`。料金の読み方は `lib/noah-plan.ts`（`NOAH_PLAN_SOURCE = null`。有料かどうかは、今は定期便の台帳 `lib/noah-teikibin-store.ts` の `paidPlan` で見ている）。
- 直す 1: 有料の枠を「無限」にする。`NOAH_PLAN_CARDS.paid` を `null`（無限の印）にし、門は `null` の時にいつも通す。枠の表示は、`limit: null` を持てる形にし（`canStart: true`）、画面には「無限」と出す（6 つの言葉）。`limit` を数として使っている所（割合の輪の計算など）は、`null` の時に輪を出さず、数だけ出す。型を直し、`limit` を読む所を全部たどる（`rg -n "kind: 'agents'" lib components` と、`NoahAllowance` を使う所）。
- 直す 2: 安全のための柵（`NOAH_ASK_LIMITS.connectPerMinute` 10・`connectPerDay` 100）は、そのまま残す。無限でも、この柵は効く。
- 直す 3: 「有料」の読み方に、eSIM を足す。2026-12-13 の決定で、有料は「eSIM（月 800 円）の人」です。`lib/noah-plan.ts` を全部読み、今の読み方（定期便の台帳）に加えて、eSIM の利用権がある人（`lib/esim-cloud-access.ts` の `esimCloudAccessStore` の `status` か `listActive`。呼び方は `app/api/noah/point-market/route.ts` の 14 行あたりを手本にする）も有料と数える。どちらかが真なら有料。読み方の切り替え（`NOAH_PLAN_LIMITS`）は、今のまま閉じておく。開くのは本人。
- 無料の 6 は変えない。

## 2. 試験

- `tests/noah-pass.test.mjs`: 番号（1 人・3 人・同じ時刻・切った人・戻った人・同じ人が 2 回つなげた）。枚数。
- 今ある接続・枠・棚の試験（`node scripts/map.mjs noah --tests` から、接続と枠の物を探す）に足す: 有料で 51 個目がつながる。無料で 7 個目が止まる。枠の表示が `limit: null` で壊れない。eSIM の利用権だけある人が有料になる。
- 詳細の HTML の試験があれば、Pass の行が足された分だけ期待を直し、直した行を PR 本文に書く。試験は消さない。

## 3. する事（この順）

1. 頼まれた枝で作業する。`pwd` で場所を確かめる。
2. 1.1 と試験。
3. 1.3 と試験。
4. 1.2。390 px と 1280 px で、行がはみ出さない事を確かめる（Playwright が使えれば測る。使えなければ、CSS を読んで、折り返しの決まりを PR 本文に書く）。
5. `npx tsc --noEmit -p .`、`npm run lint:product`、関係する試験。`npm run verify` の中で、自分の変更のせいで落ちる段が無い事。
6. `docs/noah/` の接続の設計書（`node scripts/map.mjs noah` が出す、接続の話題の正本）の「新しい記録」か、日付の節に、2026-12-13 の 3 行（Pass の番号・無限・eSIM が有料）を足す。
7. 年表の道具（`scripts/spec-timeline.mjs`）が main にあれば、点の状態を `code` に直して `npm run timeline:sync`。無ければ、PR 本文に書く。
8. `CHANGELOG.md` の先頭に 1 行。`codex/tasks/00-index.md` の 279 の行に ✅ と PR 番号。commit・push・PR。

## 4. 守る事

- commit の author は `noellesugar99 <noellesugar99@users.noreply.github.com>`。
- D1 の migration を足さない。設定（`NOAH_*`）を開けない。
- Pass は、売れない・譲れない・値段が無い。売り買いの入口を作らない。
- 番号を、ほかの人の名前と一緒に出さない（出すのは、本人の番号と、全体の枚数だけ）。
- 迷った所は、止まらずに、設計の考え方に近い方で進め、PR 本文の「自分で決めた事」に書く。

## 5. 終わったと言える条件

- つなげた人の詳細に「Pass No.○」が出る。外して戻っても同じ番号（試験）。
- 有料（定期便の台帳か eSIM の利用権）の人は、何個でもつなげられる。無料は 6 まで（試験）。
- 新しく落ちた試験が 0。消した試験が 0。
