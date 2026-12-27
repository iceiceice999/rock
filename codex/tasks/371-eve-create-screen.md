# 371 — Agent を作る画面の見た目を、3 つの見本から選んで仕上げる

**今（2026-12-28）: 本人の指示で作り直す事になり、勧めていた「一点集中」と Eve の絵で作った。**できた物: 入口の Eve の絵、2 択（ふつうに相談・Agentを作る）、糸の 4 つの形とたまご、例の 1 列、役割表を「履歴と設定」の中へ。残り: 帯の 4 工程を設計案の 6 つの段とまとめる事、「＋」の中身の整理、下の 1 行。最後に、本人が仕上がりを見る。

作成: 2026-12-25（Claude）。番号は、まとめの時に 362 から 371 に付け直した。実装する人: Claude か Codex。決まりの正本: `docs/precedents/rulings/eve-create-screen.md` の R-eve-create-screen-01〜07 と、`docs/precedents/rulings/eve-character.md` の R-eve-character-02・03。

## この票がある理由

作る画面の見た目を良くする頼みは、2026-12-15 に出た。その時に作業票が作られず、残ったのは、3 つの案を比べたという 1 行だけだった。そのため、止まっている事に 10 日間気づけなかった。「残っている事」が全部終わるまで、[一覧](00-index.md)に ✅ を付けない。

## 済んだ事

| 作業 | 中身 |
| --- | --- |
| W-eve-create-screen-1 | Eve から開くモデルの一覧に、同じ名前を 2 回出さない。試験は `tests/noah-home-front-ui.test.mjs`。画面を見た日は、状態のファイル（`docs/precedents/split/status/G02.md`）に書く |
| W-eve-create-screen-2 | 見本 3 つ・並べた 1 枚・写真 27 枚。3 つとも、トラと Eve を入れ替えられる |
| W-eve-character-1 の部品 | 止まった Eve の絵 `components/noah-eve-figure.tsx`。まだ、どの画面でも使っていない |
| W-eve-character-4 | 並べた 1 枚の下に、Eve の絵柄 3 つ・今の歩く絵・選ばなかった案 |

## 残っている事（この順番）

1. **まとめ役か次の担当が、並べた 1 枚を開ける住所を本人に渡す。** ファイルは `design/references/components/eve-create-compare.html`。GitHub の画面では HTML が開かないので、ブランチのプレビューに置く。本番に新しいページは足さない。`design/` と `public/noah/mascots/` を、同じ並びのまま置くと動く。
2. **本人が、型を 1 つと、トラか Eve かを選ぶ。** 勧める型は「一点集中」。返事の日付と中身を、`AGENTS.md` §3 のとおりに記録する。Eve の絵への返事は、`docs/noah/byakko-and-eve-character-20261213.md` の 2.2 に書く。
3. **選ばれた型を、下の「選ばれた後の作り方」で製品に入れる。**
4. **仕上がりを本人が見る。** 直す所が 0 と言うまで直す。
5. **受入の 7 を、人が見る。** 機械の試験の合格で代わりにしない。

## 選ばれた後の作り方

### 元にできるコード

「一点集中」と Eve の絵で一度作った実装が、commit `ecd5fc81f` にある（試験つき。本人が選ぶ前だったので、製品から外した）。次で取り出せる。

```sh
git diff c0c80227 ecd5fc81f -- components/noah-engineering-eve.tsx components/noah-engineering-eve.module.css components/noah-engineering.tsx components/eve-studio.tsx components/noah-eve-figure.tsx components/noah-eve-figure.module.css lib/eve-figure.ts lib/noah-i18n-eve-create.ts lib/noah-i18n.ts tests/fixtures/noah/screen.mjs tests/eve-figure.test.mjs tests/noah-engineering-eve.test.mjs tests/noah-engineering-hub.test.mjs
```

そのまま当てない。下の順番と表に合わせて、要素を 1 つずつ入れる。この実装は、下の表より前の決まりで作ったので、糸の形と「聞く」「部品」の判定が違う。

### 型（W-eve-create-screen-3）

- 会話が始まった後の画面から直す。順番: ① 入力欄（会話の途中と前で、同じ形・同じ場所）② 送る所（1 つだけ強い色）③「＋」の中身（ファイル・設計を読み込む・新しい相談・会話を書き出す・自分用 Agent・既存の Agent を整えて掲載する）④ 設計案の箱 ⑤ 下の 1 行（履歴・組み合わせ例・端末で相談・設定）⑥ 会話の前だけにある例の 3 つ（1 列。書き始めたら消える）。
- 1 つ替えるたびに、commit 1 つと、390 px・1280 px の写真。
- ③・⑤・⑥ の形は「一点集中」の時の例。ほかの型なら、その見本の置き方に合わせる。順番と、操作を消さない事は同じ。
- 押せない押す所には、理由を 1 文で書く。例:「先に、Agent の説明を書いてください」。
- 押す所の高さは 44 px 以上。角の丸みと余白は、今ある値から 1 組だけ。新しい色は足さない。語の途中で行を変えない。

### 絵（W-eve-character-1・2）

- Eve が選ばれたら、会話の前の `NoahTiger` を `NoahEveFigure` に替え、会話の途中の帯にも小さく出す。読み上げの名前は「Eve」。2 つ目からは読み上げない。糸の 4 つの形を足す。
- トラが選ばれたら、絵は替えない。帯にもトラを置く。糸は作らない。
- 見出し「what do u want？」は、本人の返事があるまで変えない。
- `tests/noah-engineering-eve.test.mjs` の「本人が選ぶ前は…」を、選ばれた方の絵が 1 つだけ出る形に書き直す。

### 帯の 4 つの工程（W-eve-create-screen-4）

光らせるのは、本当に終わった工程だけ。設計案の中の 6 つの段（相談・設計・接続・テスト・Build・稼働）はこの 4 つに寄せ、同じ物を 2 か所に出さない。1 回押して作る時の段と、糸の形も、この 1 つの表を使う。

| 工程（画面の名前） | 終わったと言える時 | 1 回押して作る時の段 | 糸の形（途中） |
| --- | --- | --- | --- |
| 聞く | 言葉を受け取り、Eve が聞く事が残っていない | 言葉を送った | ひし形 |
| 確かめ方 | 合格の条件が、設計案に書いてある | 設計した | ひし形 |
| 部品 | 使う部品と、つなぐ物が決まった | 設計した | 組んだ形 |
| 作って試す | Agent ができて、試験に通った | 作った・試した | 組んだ形。通ったら、たまご |

始める前の糸は輪。失敗した時は、ほどけて輪に戻る。できた時だけ、その Agent のキャラクター（`lib/noah-agent-character.ts` の `noahAgentCharacter`）が、たまごから 1 回出る。動きを減らす設定の人には、形だけを替える。試験は、5 つの状態（待つ・返事を待つ・作っている・できた・失敗した）で、形が表のとおりになる事を見る。

## 受入の条件

1. Eve から開くモデルの一覧に、同じ候補の名前が 2 回出る数 0。大きな選択枠 0。見た日の記録がある。
2. 見本 3 つ × 3 場面 × 3 つの幅の写真 27 枚が、開ける 1 ページに並ぶ。案ごとに 3 行の説明がある。1 枚目は、会話の途中の画面。
3. 本人が選んだ記録より前に、main に入った型の変更 0。トラか見出しが消えた数 0。
4. 置き換える前にあった操作が、全部押せる。消えた操作 0。強い色の押す所は 1 つだけ。
5. 終わっていない工程が光った数 0。Eve の画面の進み方の印は 1 組だけ。
6. 390 px・1280 px・1440 px で、横のはみ出し 0、44 px より小さい押す所 0。
7. 初めて見る人が、画面だけを見て「困りごとを渡すと、Eve が Agent を作って試してくれる」と言える（人が見る）。
8. 本人が、仕上がりを見て、直す所を 0 と言った。

## 検証コマンド

```sh
node --experimental-strip-types --test tests/noah-engineering-eve.test.mjs tests/eve-figure.test.mjs tests/eve-chat-ui.test.mjs tests/noah-home-front-ui.test.mjs
```

PR の前は `npm run verify`。

## やらないこと

- 本番に新しいページを足さない。設定を足さない。
- API・保存の形・URL の鍵（`eveChat`・`eveStart`・`improve`・`eveSelection`）を変えない。
- できていない Agent や、終わっていない工程を、できたように見せない。
- トラを使うほかの画面（`components/noah-wish-home.tsx` など）を変えない。
