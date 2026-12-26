# 410　Noah と Eve の画面の大きさと色を、1 つの決まりにそろえる

2026-12-27　本人（ノエル）の指示（05:30）「じゃあ全部反映させて実装してプッシュ、メイン、マージ全部完璧にやって全部使ってね。」。対象は、本人が渡した X の 5 つの投稿（①公式の規格、②impeccable、③①の引用と感想、④道具 10 個のリスト、⑤Matsynth）。画面の決まりの正本は [DESIGN.md](../../DESIGN.md)。道具ごとの使った所・使わない所・許諾は[道具の記録](../../docs/noah/design-tools-20261227.md)。

## 根拠

- 「黒・白の表示モードを全Noah画面に反映する」（2026-11-26 の決定。年表で「まだ無い」だった）。測ると、暗い表示と明るい表示で、読めない字が 431 か所あった。
- 「Noahのブランドカラーはオレンジ」（2026-11-23 の決定）。紫と黄緑の操作の色を、これに合わせた。
- 「ぽよん」の動きとポップな図解（2026-11-24）は、そのまま残す。段を当てない例外にした。
- 段の数字（余白 8 段・字 7 段・角 4 段・太さ 4 つ）は、Claude の案。Apple の文字の段から選んだ。数字を変えたい時は、`data/noah-design-scale.json` の数を直して `npm run noah:design:fix` を動かすと、全部の画面が一度に変わる。

## した事

1. 段の表と、検査・直す道具（`data/noah-design-scale.json`・`scripts/noah-design-scale.mjs`）。171 枚の CSS を段にそろえた。`npm run verify` と PR の検査に入れた。
2. 共通の色を、明るい表示にも全部定義した（`components/noah-service-shell.module.css`）。値の無い色の名前と、暗い画面だけを考えた固定の色を直した。
3. 読めない字を数える道具（`scripts/noah-contrast-check.mjs`）。全部の画面を両方の表示で開く。
4. 仕事の詳細に「頼んだ仕事の 1 行」（印・状態・動く時計。`components/noah-run-line.tsx`）。
5. 空のボードの表紙・Ark・Cabin に、方舟の甲板の板（`public/noah/ark-planks.webp`）。
6. 飾りだけの英語のラベルを外した（「FIND YOUR AGENT」など）。事実を言うラベルは残した。
7. スマホの `/noah/tools`（古い道具の一覧）で、全画面の並びが一覧の上に重なり、どちらも読めなかったのを直した。スマホでは一覧だけを出し、色を Noah にそろえた。

## 合格の条件

| 見る物 | 条件 |
| --- | --- |
| `npm run noah:design:check` | 段に無い値 0、値の無い色の名前 0、使われていない例外 0 |
| `npm run noah:contrast:check -- <URL>` | 94 の道 × 暗い・明るいで、読めない字 0 |
| `npm run noah:prod:check -- <URL>` の画面の検査 | 390px と 1280px で、はみ出し 0・44px より小さい押す所 0・誤り 0 |
| `tests/noah-design-scale.test.mjs` | 全部合格。2 回直しても変わらない |

## 途中の枝を取り込む人へ

CSS の数を広く動かしたので、`components/noah-*.module.css` を触っている枝は、取り込みでぶつかる。先に、枝の側の数も同じ段にそろえると、ぶつかる所がほとんど無くなる（#473 の取り込みでは 19 枚が 9 枚になり、残りは色だけだった）。

1. 枝で、道具と表だけを main から取る: `git checkout origin/main -- scripts/noah-design-scale.mjs data/noah-design-scale.json`
2. `node scripts/noah-design-scale.mjs fix` を動かして、コミットする。
3. main を取り込む。残ったぶつかりは、色の名前が `--noah-theme-*` の側を残す。
4. `npm run noah:design:check` を通す。

## 残っている事

- サインインした本人の画面を、本当の画面で測る（ここにはサインインの環境が無い）。
- 公開した後の `noah:prod:check` と `noah:contrast:check`。
