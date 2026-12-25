# 362 — Agent を作る画面の見た目を、3 つの見本から選んで仕上げる

作成: 2026-12-25（Claude）。番号 362 は仮。ほかの分担の票と重なったら、まとめ役が付け直す。実装する人: Claude か Codex。決まりの正本: `docs/precedents/rulings/eve-create-screen.md` の R-eve-create-screen-02〜04 と、`docs/precedents/rulings/eve-character.md` の R-eve-character-02・03。

## この票がある理由

作る画面の見た目を良くする頼みは、2026-12-15 に出た。その時、作業票も、12/15 の決定の行も作られなかった。残っていたのは、3 つの案を比べたという 12/14 の 1 行だけで、採用は「未確認」のままだった。そのため、作業が止まっている事に 10 日間気づけなかった。この票は、同じ頼みがまた落ちた時に、気づくためにある。「残っている事」が全部終わるまで、[一覧](00-index.md)に ✅ を付けない。

## 目的

1. 違う型の見本 3 つを、スマホと PC の幅で並べ、本人が見て 1 つ選べるようにする（R-02）。
2. 作る画面で一番目立つ物を、入力欄と送る所だけにする。今ある操作は 1 つも消さない（R-03）。
3. Eve がする事（困りごとを聞く → 確かめ方を決める → 部品を集める → 作って試す）が、画面を見ただけで分かるようにする。会話の前も途中も同じにする（R-04）。

## 済んだ事（枝 `claude/w-g02-20261225`）

commit の欄が `<commit>` の行は、まだ済みと読まない。番号が入った行だけが済みである。

| 作業 | 中身 | commit |
| --- | --- | --- |
| W-eve-create-screen-1 | Eve から開くモデルの一覧に、大きな選択枠と、同じ名前の 2 回出しが無い事を確かめる | `a594c9a1` |
| W-eve-create-screen-2 | 見本 3 つと、18 枚の写真 | `c537bd4a・1b82207d` |
| W-eve-create-screen-3 | 仮の決めの「一点集中」を、要素を 1 つずつ置き換えて製品に入れる | `d8da7b27・ae6d2371・bfc98c0b` |
| W-eve-create-screen-4 | 会話の途中の帯に、小さな Eve と 4 つの工程を置く | `809990e4・bfc98c0b` |
| W-eve-character-1 | Eve の画面に立つ絵を、Noah のトラから Eve に替える（`components/noah-eve-figure.tsx`） | `809990e4` |
| W-eve-character-2 | 糸の 4 つの形を、画面の状態から決める（`lib/eve-figure.ts`） | `809990e4・bfc98c0b` |

## 残っている事

1. **本人が見本を見て、1 つ選ぶ。** 見本は `design/references/components/` の 3 つ。
   - `eve-create-instrument.html`（計器・研究所）
   - `eve-create-lineage.html`（遺伝子・継承）
   - `eve-create-focus.html`（一点集中。今の仮の決め）
2. **選んだ結果を記録する。** `AGENTS.md` §3 のとおり、決定の記録に 1 行、年表に 1 点を足す。「一点集中」なら、仮の決めを本人の決定に直して終わる。
3. **受入の 5 を、人が見る。** この画面を初めて見る人に、説明をしないで見せる。機械の試験の合格で代わりにしない。

### 本人が別の型を選んだ時の替え方

- W-eve-create-screen-3 の 6 つの要素は、1 つの commit（`d8da7b27`）にまとめて入った。要素ごとの commit は無い。替える時は、要素ごとに次の所を上書きする: 入力欄は `conversationField`、送る所は `.send`、「＋」の中身は `addItems`、例は `examplesShown`、下の 1 行は `.buildUtilities`、設計案の箱は `.plan`（どれも `components/noah-engineering-eve.tsx` と `components/noah-engineering-eve.module.css`）。全部を一度に戻さない。
- 替える順番は、入力欄 → 送る所 →「＋」の中身 → 例の 3 つ → 下の 1 行 → 設計案の箱。1 つ替えるたびに、下の検証コマンドを流し、390 px と 1280 px の写真を撮る。
- 触るのは `components/noah-engineering-eve.tsx` と `components/noah-engineering-eve.module.css`。4 つの工程の判定（`lib/eve-figure.ts` の `eveWorkSteps`）は、どの型でもそのまま使う。
- 「遺伝子・継承」で点に出す名前は、実在する部品の名前だけにする。

## 受入の条件

1. Eve から開くモデルの一覧に、同じ候補の名前が 2 回出る数 0。大きな選択枠 0（R-01）。
2. 見本 3 つ × 3 場面 × 2 つの幅の写真（18 枚）が、1 か所に並んでいる（R-02）。
3. 会話の前と途中のどちらでも、強い色の押す所は 1 つだけ（R-03）。
4. 置き換える前にあった操作が、全部押せる。消えた操作 0（R-03）。
5. 初めて見る人が、画面だけを見て「困りごとを渡すと、Eve が Agent を作って試してくれる」と言える（人が見る。R-04）。
6. 終わっていない工程が光った数 0（R-04）。
7. 390 px・1280 px で、横のはみ出し 0、44 px より小さい押す所 0（R-03）。

## 検証コマンド

```sh
node --experimental-strip-types --test tests/noah-engineering-eve.test.mjs tests/eve-figure.test.mjs tests/eve-chat-ui.test.mjs
```

PR の前は `npm run verify`。受入の 2・3・7 は、画面を 390 px と 1280 px で開いて確かめる。受入の 5 は人が見る。

## やらないこと

- 本番に新しいページを足さない。見本は `design/references/` の中だけに置く。
- API・保存の形・URL の鍵（`eveChat`・`eveStart`・`improve`・`eveSelection`）を変えない。
- 見出しの文字「what do u want？」を変えない。新しい色を足さない。
- できていない Agent や、終わっていない工程を、できたように見せない。
