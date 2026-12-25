# 仕様の年表（入口）

<!-- 手で直さない。`npm run timeline:sync` が data/spec-timeline.json から書き直します。 -->

質問する前に、まずここで、その分野の年表を読んでください。決まっている事は聞き直しません。

印の意味: ● コードあり　◐ 設計書だけ　○ まだ無い　◌ 未確認　✕ 置き換え済み。状態は、言葉の検索で付けた粗い物です。

| 分野 | 点 | ● | ◐ | ○ | ◌ | ✕ | 最新 | ページ |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- |
| Eve の仕様 | 122 | 71 | 32 | 6 | 11 | 2 | 2026-12-25 | [eve.md](eve.md) |
| Noah の棚・検索・集める仕組み | 92 | 43 | 30 | 9 | 8 | 2 | 2026-12-25 | [noah-find.md](noah-find.md) |
| Agent の詳細（ディテール） | 61 | 36 | 13 | 10 | 0 | 2 | 2026-12-25 | [noah-detail.md](noah-detail.md) |
| つなげる・動かす・クラウド | 91 | 48 | 26 | 9 | 7 | 1 | 2026-12-25 | [noah-connect.md](noah-connect.md) |
| チャット・音声 | 25 | 11 | 1 | 4 | 8 | 1 | 2026-12-19 | [chat.md](chat.md) |
| トークン（ニューロン・計算枠） | 30 | 11 | 3 | 1 | 15 | 0 | 2026-12-13 | [token.md](token.md) |
| マーケットプレイス（売り買い・評価額・予測） | 29 | 14 | 13 | 1 | 0 | 1 | 2026-12-22 | [market.md](market.md) |
| お金（決済・払い出し・定期便） | 59 | 20 | 15 | 5 | 18 | 1 | 2026-12-25 | [money.md](money.md) |
| キャラクター・遺伝子 | 32 | 22 | 2 | 3 | 1 | 4 | 2026-12-14 | [character.md](character.md) |
| eSIM・料金・本人確認 | 34 | 5 | 19 | 2 | 8 | 0 | 2026-12-22 | [esim.md](esim.md) |
| みんなの計算・端末の LLM | 29 | 12 | 5 | 4 | 8 | 0 | 2026-12-22 | [compute.md](compute.md) |
| 稼ぐ仕組み | 94 | 33 | 26 | 13 | 22 | 0 | 2026-12-25 | [earn.md](earn.md) |
| mii・RockstarOS | 83 | 9 | 15 | 6 | 53 | 0 | 2026-12-25 | [device.md](device.md) |
| 安全・法律・規約 | 46 | 21 | 14 | 4 | 7 | 0 | 2026-12-25 | [safety.md](safety.md) |
| 見た目・ブランド・入口 | 86 | 34 | 17 | 9 | 24 | 2 | 2026-12-15 | [brand.md](brand.md) |
| 進め方・リポジトリの決まり | 124 | 20 | 33 | 10 | 61 | 0 | 2026-12-24 | [ops.md](ops.md) |
| 取り入れた外の仕組み | 54 | 17 | 15 | 4 | 18 | 0 | 2026-12-25 | [external.md](external.md) |
| そのほか | 33 | 3 | 5 | 1 | 24 | 0 | 2026-12-25 | [other.md](other.md) |
| 合計 | 984 | 368 | 250 | 84 | 267 | 15 | | |

1 つの点が 2 つの分野に出る事があります。合計は、点を 1 回だけ数えた数です。

全体図は [spec-timeline.svg](../assets/spec-timeline.svg)。

## 点の足し方

会話で仕様が決まったら、決定の記録（`docs/structure/07-decisions-from-minutes.md`）に 1 行足し、次の命令で点を足します。決定 1 つに 1 点です。

```
node scripts/spec-timeline.mjs add --date 2026-12-13 --time 18:54 --area market \
  --title "題" --detail "説明" --status docs --evidence "docs/…" [--also <分野の id>,<分野の id>] \
  --source-file docs/structure/07-decisions-from-minutes.md --source-key "行の最初の 40 字"
npm run timeline:sync
```

## 状態の直し方

コードが入ったら、`data/spec-timeline.json` の点の `status` と `evidence` を直し、`npm run timeline:sync` を実行します。
まだコードになっていない決定は `node scripts/spec-timeline.mjs open [分野の id]` で見られます。
決定の記録に足した行に点を足し忘れても、`npm run timeline:sync` が、その行に仮の点を足します。
仮の点は「そのほか」の分野に、「未確認」の状態で出ます（説明が「仮の点（自動）」で始まります）。
仮の点を見つけた人が、行を読んで、題・分野・状態を直し、`npm run timeline:sync` を実行します。
`npm run timeline:check` は、点が無い行を知らせるだけです。`node scripts/spec-timeline.mjs check --strict` で、足し忘れを失敗にできます。
