# 仕様の年表（入口）

<!-- 手で直さない。`npm run timeline:sync` が data/spec-timeline.json から書き直します。 -->

質問する前に、まずここで、その分野の年表を読んでください。決まっている事は聞き直しません。

印の意味: ● コードあり　◐ 設計書だけ　○ まだ無い　◌ 未確認　✕ 置き換え済み。状態は、言葉の検索で付けた粗い物です。

| 分野 | 点 | ● | ◐ | ○ | ◌ | ✕ | 最新 | ページ |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- |
| Eve の仕様 | 153 | 101 | 33 | 5 | 10 | 4 | 2026-12-29 | [eve.md](eve.md) |
| Eve の仕様 | 154 | 101 | 33 | 5 | 10 | 5 | 2026-12-29 | [eve.md](eve.md) |
| Noah の棚・検索・集める仕組み | 102 | 54 | 30 | 8 | 8 | 2 | 2026-12-29 | [noah-find.md](noah-find.md) |
| Agent の詳細（ディテール） | 68 | 41 | 15 | 10 | 0 | 2 | 2026-12-29 | [noah-detail.md](noah-detail.md) |
| つなげる・動かす・クラウド | 104 | 60 | 27 | 9 | 7 | 1 | 2026-12-27 | [noah-connect.md](noah-connect.md) |
| チャット・音声 | 25 | 12 | 1 | 3 | 8 | 1 | 2026-12-19 | [chat.md](chat.md) |
| トークン（ニューロン・計算枠） | 32 | 13 | 3 | 1 | 15 | 0 | 2026-12-25 | [token.md](token.md) |
| マーケットプレイス（売り買い・評価額・予測） | 31 | 17 | 11 | 1 | 0 | 2 | 2026-12-25 | [market.md](market.md) |
| お金（決済・払い出し・定期便） | 63 | 24 | 15 | 4 | 18 | 2 | 2026-12-25 | [money.md](money.md) |
| キャラクター・遺伝子 | 36 | 24 | 3 | 4 | 1 | 4 | 2026-12-25 | [character.md](character.md) |
| eSIM・料金・本人確認 | 41 | 10 | 22 | 1 | 8 | 0 | 2026-12-25 | [esim.md](esim.md) |
| みんなの計算・端末の LLM | 34 | 18 | 5 | 3 | 8 | 0 | 2026-12-25 | [compute.md](compute.md) |
| 稼ぐ仕組み | 121 | 58 | 30 | 11 | 22 | 0 | 2026-12-28 | [earn.md](earn.md) |
| mii・RockstarOS | 98 | 22 | 18 | 5 | 53 | 0 | 2026-12-27 | [device.md](device.md) |
| 安全・法律・規約 | 67 | 40 | 19 | 2 | 6 | 0 | 2026-12-26 | [safety.md](safety.md) |
| 見た目・ブランド・入口 | 94 | 40 | 23 | 6 | 23 | 2 | 2026-12-29 | [brand.md](brand.md) |
| 進め方・リポジトリの決まり | 140 | 35 | 36 | 9 | 60 | 0 | 2026-12-27 | [ops.md](ops.md) |
| 取り入れた外の仕組み | 56 | 20 | 16 | 2 | 18 | 0 | 2026-12-27 | [external.md](external.md) |
| そのほか | 30 | 4 | 7 | 2 | 17 | 0 | 2026-12-28 | [other.md](other.md) |
| 合計 | 1118 | 490 | 276 | 76 | 257 | 19 | | |
| 合計 | 1118 | 489 | 276 | 76 | 257 | 20 | | |

1 つの点が 2 つの分野に出る事があります。合計は、点を 1 回だけ数えた数です。

全体図は [spec-timeline.svg](../assets/spec-timeline.svg)。

## 使える範囲の読み方

「コードあり」の点で `use` が無いものは、使えるかは未確認です。
使える範囲を確かめた点には、`open`（使える）、`gated`（設定で閉じている）、`partial`（途中）、`not-default`（既定の画面ではない）のいずれかを記録します。
`open` を付ける場合は、使えた環境と条件を説明に残します。本番への配備や本番での動作は、それぞれの検証記録で確認します。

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
コードがある点の使える範囲を記録するには、`use` を直します。点を足す時は `--status code --use gated` のように指定できます。
まだコードになっていない決定は `node scripts/spec-timeline.mjs open [分野の id]` で見られます。
決定の記録に足した行に点を足し忘れても、`npm run timeline:sync` が、その行に仮の点を足します。
仮の点は「そのほか」の分野に、「未確認」の状態で出ます（説明が「仮の点（自動）」で始まります）。
仮の点を見つけた人が、行を読んで、題・分野・状態を直し、`npm run timeline:sync` を実行します。
`npm run timeline:check` は、点が無い行を知らせるだけです。`node scripts/spec-timeline.mjs check --strict` で、足し忘れを失敗にできます。
