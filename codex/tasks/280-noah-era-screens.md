# 280 — 無料の画面を「昭和のパソコン」に、eSIM の画面を「2027」にする

作成: 2026-12-13（Claude Fable 5.2）。実装する人（Sonnet。見る役は Opus）への作業票です。

本人の指示（2026-12-13 18:54）:「うん、なんか無料版は昭和のパソコンのめっちゃ使いづらい画面と、有料版は2027年最新のサイトって感じ」。15:26 のメモ:「eSIM 使わないと UI がめっちゃ雑みたいな」「別に機能は使えるよ」。

読む順: この 1 枚 → [設計](../../docs/noah/pass-cabin-ark-20261213.md) の 3 章 → `AGENTS.md` §9 → 下に名前を書いたファイル。

## 1. 考え方

- 画面の「時代」を 2 つ持つ。`showa`（昭和のパソコン）と `2027`（今の Noah の画面そのまま）。
- 変えるのは、見た目と並びだけ。機能は 1 つも消さない。押す所の大きさ（44px 以上）と、読み上げ（見出し・ラベル・alt）は、そのまま守る。
- `2027` の時は、今の画面と 1 画素も変わらない事（HTML の属性が 1 つ増えるだけ）。

## 2. 作る物

### 2.1 時代を決める所

- 新しいファイル `lib/noah-era.ts`: `export type NoahEra = 'showa' | '2027'` と、純関数 `noahEra({ param, saved, splitOpen, paid }): NoahEra`。
  1. 住所の `?era=showa` か `?era=2027` があれば、それ（本人が見比べるための道）。
  2. 無ければ、同じタブで前に選んだ値（`sessionStorage` の `noah-era`）。
  3. 無ければ、切り替えの設定が開いていて（`splitOpen`）、有料でない人（`paid` が偽）は `showa`。
  4. それ以外は `2027`。
- 切り替えの設定は `NOAH_ERA_SPLIT`。値が `on` の時だけ開く。既定は閉じている（全員 `2027`）。設定の読み方と、サーバーから画面への渡し方は、今ある設定（例: `NOAH_FIRST_EARNING`。`lib/noah-cloud-server.ts` の 35 行あたり）の書き方を読んで、同じにする。開くのは本人。この作業票では開けない。
- 「有料」は、今ある読み方をそのまま使う（`lib/noah-plan.ts`。作業票 279 が eSIM を足す。279 が main に入っていなければ、今の読み方のままでよい）。分からない時（サインインしていない時）は、無料として扱う。
- 殻（`components/noah-shell.tsx` の 137 行あたり。`data-theme` を付けている所）に、`data-era="showa"` か `data-era="2027"` を付ける。`<html>` にも `data-noah-era` を付ける（初回の描画でちらつかないように、今ある `data-noah-appearance` の付け方（`app/noah/layout.tsx` の、最初に動く小さいスクリプト）と同じ場所で、`?era=` と `sessionStorage` だけを見て付ける。設定と有料の分は、サーバーが最初の HTML に付ける）。
- `?era=` で選んだ値は `sessionStorage` に入れ、同じタブの中では、ページを移っても続く。

### 2.2 昭和の見た目（CSS）

`components/noah-service-shell.module.css` に、`.shell[data-era="showa"]` の節を足す（明るい・暗いのどちらの時も、この節が勝つ）。

| 物 | 値 |
| --- | --- |
| 使う色 | 8 色だけ。黒 `#000000`・青 `#0000FF`・赤 `#FF0000`・紫 `#FF00FF`・緑 `#00FF00`・水色 `#00FFFF`・黄 `#FFFF00`・白 `#FFFFFF` |
| 地 | 黒 |
| 字 | 白。弱い字は水色。リンクと押す所の字は黄。だめな事は赤。できた事は緑 |
| 箱 | 地は黒。白い 1px の線。角丸 0。影 0。重ねの色（グラデーション）0 |
| 押す所 | 黒地に黄の字と黄の 1px の線。押している間は、地が黄・字が黒。大きさは変えない |
| 字の形 | `"MS Gothic", "Osaka-Mono", "Noto Sans Mono CJK JP", ui-monospace, monospace`。太さは全部ふつう。大きさは、見出しも本文も 16px（見出しは、前に `■ ` を付けて区別する） |
| 動き | 全部止める（`animation: none`・`transition: none`）。例外は 1 つだけ。ページの題の後ろで点滅する四角いカーソル `█`（1 秒に 1 回。`steps(1)`。`prefers-reduced-motion` の時は点滅しない） |
| 絵・動画 | `filter: grayscale(1) contrast(1.6)` と `image-rendering: pixelated`。動画は自動で再生しない（CSS でできない所は、殻の `data-era` を読んで、今ある動画の部品 1 か所で止める。動画の部品がいくつもある時は、一番使われている 1 つだけを直し、残りを PR 本文に書く） |
| 並び | 一覧（カードの格子）は 1 列にする。カードの前に、CSS の数え方（counter）で `01:`・`02:` の番号を出す |
| 色の変数 | 今ある変数（`--noah-theme-text`・`--noah-theme-muted`・`--noah-theme-panel`・`--noah-theme-raised`・`--noah-theme-line`・`--noah-theme-link`・`--noah-theme-danger`・`--noah-theme-success`・`--noah-brand`・`--radius` など）を、この節で上書きする。変数を使っていない色（直に書いた色）が部品に残っている所は、目立つ物から直し、直しきれない物を PR 本文に並べる |
| 押す所の輪 | キーボードで選んだ時の輪は、黄の 2px |

### 2.3 一番上の 1 行

`showa` の時だけ、殻の一番上に 1 行を出す（新しい部品 `components/noah-era-banner.tsx`）。

```
NOAH BASIC  640K　eSIM を入れると 2027 年の画面になります［くわしく］
```

- ［くわしく］は、今ある eSIM のページ（`/noah/esim`）へのリンク。
- 文は、今ある辞書の決まり（日本語の元の文の後に、英語・中国語・韓国語・スペイン語・アラビア語）に合わせて、6 つの言葉で足す。
- 「解約しにくい」「データ無制限」は書かない（`AGENTS.md` §6）。
- `2027` の時は、何も出さない（HTML に 1 字も足さない）。

### 2.4 見本

`design/references/components/noah-era-showa.html` に、外の物を読み込まない 1 枚の見本を置く（黒い画面・番号つきの一覧 5 件・押す所 2 つ・一番上の 1 行・点滅するカーソル）。本人が、本番を開かなくても、見た目を確かめられるようにする。`design/references/README.md` に 1 行足す。

## 3. 試験と確かめ

- `tests/noah-era.test.mjs`: `noahEra` の 4 つの順（`param` が勝つ・`saved`・設定と有料・既定）。知らない値（`?era=abc`）は無視する。
- 殻の HTML の試験があれば、`data-era="2027"` が足された分だけ期待を直し、直した行を PR 本文に書く。試験は消さない。
- `2027` の時に、今の画面と変わらない事: `showa` の CSS が全部 `.shell[data-era="showa"]` の下にある事を、`rg` で確かめる（この節の外に、新しい決まりを足していない）。
- 画面の確かめ: 開発サーバー（`npm run dev`）で `/noah?era=showa` と `/noah?era=2027` を、390 px と 1280 px で開く。Playwright（Chromium）が使えれば、画面の写真を撮り、(a) 横のはみ出しが無い、(b) 44px より小さい押す所が無い、(c) `2027` の写真が、変更の前と同じ、を測る。Chromium を入れられない時は、入れようとした命令と結果を PR 本文に書き、CSS の読みで確かめた事を書く。確かめていない事を、確かめたと書かない。

## 4. する事（この順）

1. 頼まれた枝で作業する。`pwd` で場所を確かめる。
2. 2.1 と試験。
3. 2.2。先に 2.4 の見本を作り、それに合わせて CSS を書く。
4. 2.3。
5. 3 の確かめ。
6. `npx tsc --noEmit -p .`、`npm run lint:product`、関係する試験。`npm run verify` の中で、自分の変更のせいで落ちる段が無い事。
7. `docs/structure/04-eve-noa-amc-sky.md` の画面構成の節（`#frontend-page-composition`）に、「時代（`data-era`）」の 3 行を足す（日付 2026-12-13）。
8. 年表の道具が main にあれば、点の状態を直して `npm run timeline:sync`。
9. `CHANGELOG.md` の先頭に 1 行。`codex/tasks/00-index.md` の 280 の行に ✅ と PR 番号。commit・push・PR。

## 5. 守る事

- commit の author は `noellesugar99 <noellesugar99@users.noreply.github.com>`。
- 設定 `NOAH_ERA_SPLIT` を開けない。D1 の migration を足さない。
- 機能を消さない。押す所を小さくしない。読み上げの文を消さない。
- 外の字（Web フォント）や絵を読み込まない。
- 迷った所は、止まらずに、この作業票の考え方に近い方で進め、PR 本文の「自分で決めた事」に書く。

## 6. 終わったと言える条件

- `/noah?era=showa` で、黒い画面・等幅の字・番号つきの 1 列・一番上の 1 行になる。`/noah?era=2027` で、今の画面のまま。
- 設定が閉じている間、`?era=` を付けない人は、全員が今の画面のまま。
- 新しく落ちた試験が 0。消した試験が 0。
