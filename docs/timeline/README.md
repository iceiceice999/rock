# 仕様の年表（入口）

<!-- 手で直さない。`npm run timeline:sync` が data/spec-timeline.json から書き直します。 -->

質問する前に、まずここで、その分野の年表を読んでください。決まっている事は聞き直しません。

印の意味: ● コードあり　◐ 設計書だけ　○ まだ無い　◌ 未確認　✕ 置き換え済み。状態は、言葉の検索で付けた粗い物です。

| 分野 | 点 | ● | ◐ | ○ | ◌ | ✕ | 最新 | ページ |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- |
| Eve の仕様 | 63 | 29 | 17 | 4 | 11 | 2 | 2026-12-14 | [eve.md](eve.md) |
| Noah の棚・検索・集める仕組み | 88 | 40 | 30 | 8 | 8 | 2 | 2026-12-13 | [noah-find.md](noah-find.md) |
| Agent の詳細（ディテール） | 59 | 33 | 14 | 10 | 0 | 2 | 2026-12-14 | [noah-detail.md](noah-detail.md) |
| つなげる・動かす・クラウド | 80 | 40 | 23 | 9 | 7 | 1 | 2026-12-13 | [noah-connect.md](noah-connect.md) |
| チャット・音声 | 24 | 11 | 1 | 3 | 8 | 1 | 2026-12-08 | [chat.md](chat.md) |
| トークン（ニューロン・計算枠） | 28 | 10 | 2 | 1 | 15 | 0 | 2026-12-13 | [token.md](token.md) |
| マーケットプレイス（売り買い・評価額・予測） | 24 | 11 | 11 | 1 | 0 | 1 | 2026-12-14 | [market.md](market.md) |
| お金（決済・払い出し・定期便） | 51 | 19 | 14 | 2 | 15 | 1 | 2026-12-13 | [money.md](money.md) |
| キャラクター・遺伝子 | 30 | 20 | 2 | 3 | 1 | 4 | 2026-12-14 | [character.md](character.md) |
| eSIM・料金・本人確認 | 28 | 3 | 18 | 0 | 7 | 0 | 2026-12-13 | [esim.md](esim.md) |
| みんなの計算・端末の LLM | 24 | 8 | 6 | 2 | 8 | 0 | 2026-12-14 | [compute.md](compute.md) |
| 稼ぐ仕組み | 67 | 14 | 22 | 9 | 22 | 0 | 2026-12-14 | [earn.md](earn.md) |
| mii・RockstarOS | 70 | 1 | 11 | 5 | 53 | 0 | 2026-12-14 | [device.md](device.md) |
| 安全・法律・規約 | 29 | 12 | 8 | 3 | 6 | 0 | 2026-12-14 | [safety.md](safety.md) |
| 見た目・ブランド・入口 | 79 | 30 | 17 | 7 | 23 | 2 | 2026-12-13 | [brand.md](brand.md) |
| 進め方・リポジトリの決まり | 109 | 10 | 30 | 9 | 60 | 0 | 2026-12-13 | [ops.md](ops.md) |
| 取り入れた外の仕組み | 53 | 16 | 15 | 4 | 18 | 0 | 2026-12-13 | [external.md](external.md) |
| そのほか | 11 | 1 | 4 | 0 | 6 | 0 | 2026-12-14 | [other.md](other.md) |
| 合計 | 842 | 283 | 228 | 73 | 243 | 15 | | |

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
`npm run timeline:check` は、決定の記録に足した新しい行に点が無いと落ちます。
