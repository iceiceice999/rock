# デザインの道具の記録 — どれを、どこに使ったか（2026-12-27）

本人（ノエル）の指示（2026-12-27 05:30）「全部反映させて実装してプッシュ、メイン、マージ全部完璧にやって全部使ってね」で、X の 5 つの投稿にあった道具と考え方を Noah に入れた記録。画面の決まりそのものは [DESIGN.md](../../DESIGN.md)。

| 渡された投稿 | 中身 | 入った所 |
| --- | --- | --- |
| ① [blackright0](https://x.com/blackright0/status/2136452638153589164) | 6 社の公式の規格を AI に読ませ、仕様書を 1 枚作ってから画面を作る | `DESIGN.md` と、大きさの段・検査 |
| ② [moksahero](https://x.com/moksahero/status/2136757805491294383) | デザインの検査の道具 `impeccable` | `npm run noah:design:slop` と、直した 4 か所 |
| ③ [5vvba77p0tjsdks](https://x.com/5vvba77p0tjsdks/status/2136564816450080925) | ①の引用と感想 | ①と同じ |
| ④ [aymenpursue](https://x.com/aymenpursue/status/2136770827643416672) | AI らしいデザインを減らす道具 10 個のリスト（②もこの中にある） | 下の表 |
| ⑤ [studio_yebisu](https://x.com/studio_yebisu/status/2136629072973430791) | 木やコンクリートの表面を計算で作る `Matsynth` | 方舟の甲板の板 |

## 使い方の結論

道具の決まりを 10 個並べると、互いにぶつかる（例: 「弾む動きは古い」と、本人が選んだ「ぽよん」。「丸い札を使わない」と、今の Noah の札）。そこで、全部を読んで、合う決まりだけを `DESIGN.md` の 1 枚にまとめた。機械で確かめられる決まりは、検査にした。

| 検査 | 何を見るか | いつ |
| --- | --- | --- |
| `npm run noah:design:check` | 余白・字・角・太さ・字の間が、段の中か | `npm run verify` と PR の検査 |
| `npm run noah:design:fix` | 段に無い値を、いちばん合う段へ直す | 検査が止めた時 |
| `npm run noah:design:slop` | `impeccable` 4.13.21 の検査（飾りの型・`DESIGN.md` に無い角と字） | 画面を作った後 |
| `npm run noah:contrast:check -- <URL>` | 全部の画面を、暗い・明るいの両方で開き、読めない字を数える | 色を変えた後と、公開の後 |

## 道具ごとの記録

| 道具（commit） | 許諾 | 使った所 | 使わなかった所と理由 |
| --- | --- | --- | --- |
| 公式の規格 6 つ（Apple・Google・Microsoft・IBM・Atlassian・Ant） | 読むだけ | 主軸を Apple の Human Interface Guidelines の 1 つに決めた。字の 7 段は、Apple の文字の段（Caption 2・Footnote・Subheadline・Body・Title 2・Title 1・Large Title）から。余白は、4px を基にする Fluent 2 と 8px を基にする Atlassian の両方に合う 8 段 | ほかの会社の部品の形は混ぜない。投稿の手順どおり、主軸は 1 つ |
| [impeccable](https://github.com/pbakaus/impeccable)（a80f046） | Apache-2.0 | `DESIGN.md` をこの道具が読む正式な形で書いた。検査を npm scripts に入れ、設定を `.impeccable/config.json` に置いた。角の丸い箱の片側だけの太い線（4 か所）を直した | 編集のたびに自動で動く設定（hook）は入れない。AI の操作を断っても動くと、作者の説明にある。使った記録の送信（telemetry）も切った |
| [affectui](https://github.com/flohoeller/affectui)（64f1fbe） | MIT | 仕事の詳細に「頼んだ仕事の 1 行」（印・状態・動く時計）を入れた。記録は `vendor/affectui/` | 残りの部品は、今ある Noah の部品と役が重なるので増やさない（AGENTS.md 9 章） |
| [design-anti-slop](https://github.com/prathameshagrawal/design-anti-slop)（5937afd） | MIT（README の記載） | 3 つの層（見た目・組み立て・考え方）の順で全画面を見直した。光る格子の値段の箱を、ふつうの面にした | 作る前に 4 つ質問する手順は、本人への聞き直しになるので使わない |
| [ui-ux-pro-max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill)（6ee57c6） | MIT | 対比 4.5 以上・押す所 44px 以上・入力欄の字 16px 以上の確かめ | 配色と書体の提案は、Noah の色と書体が決まっているので使わない |
| [taste-skill](https://github.com/Leonxlnx/taste-skill)（033b4aa） | MIT | 飾りのラベル・光・札の並びを外す決まり。見出しの折り返し | 作業の終わりに自動でコードを動かす設定がある。入れない |
| [no-slop-ui](https://github.com/LeoStehlik/no-slop-ui)（50a6a72） | MIT | 4・8・12・16・24・32 の余白、見出しの上のラベルを置かない、色の付いた影を使わない | 「丸い札を使わない」は、本人の参照と合わない |
| [frontend-design](https://github.com/anthropics/skills/tree/main/skills/frontend-design)（719bc4d） | Apache-2.0 | 「1 画面に目立つ物は 1 つ」の考え方 | 新しい書体を足す決まりは使わない |
| [no-slop-design](https://github.com/agshinrajabov/no-slop-design)（ae2ecc2） | MIT | 色を番号ではなく役の名前で書く。明るい・暗いの両方に必ず値を持つ | 別の形のトークンのファイルは作らない。元は `data/noah-design-scale.json` の 1 つ |
| [hallmark](https://github.com/Nutlope/hallmark)（04977e1） | MIT | 「外してはいけない決まり」と「理由があれば外せる決まり」を分ける形。例外には必ず理由を書く | 紹介ページの組み立ての決まりは、道具の画面には当てない |
| [emilkowalski/skills](https://github.com/emilkowalski/skills)（82d613b） | MIT | 動きの決まりで全部の CSS を見直した。押した時の縮み・`ease-in` を使わない・動きを減らす設定は、Noah が既に満たしていた。長さの目安を `DESIGN.md` に書いた | 新しい動きの部品は入れない |
| [Matsynth](https://github.com/xirtus/Matsynth)（f214b8b） | MPL-2.0 | 方舟の甲板の板（`public/noah/ark-planks.webp`、12KB）を生成した。空のボードの表紙・Ark・Cabin の箱の上の縁に使う | 本体のコードはリポジトリに入れない（絵だけ）。mii の 3D の塔（`sites/avocado-mini/src/tower-scene.js`）は、今どの頁からも呼ばれていないので使わない |

## 甲板の板の作り方

Matsynth の `examples/solids.rs` を、1 辺 960px にして動かした: `--wide 1.1 --wear 0.35 floorboard`。左端の 960×960 から 960×600 を切り出し、640×400 の WebP（質 72）にした。写真は使っていない。

## 直す前と後

大きさは CSS に書いた値の種類を、px にそろえて数えた（例外の場面は除く）。画面は、手元の同じ作りの Noah を同じ道具で測った（94 の道、サインインなし）。

| 見た物 | 前 | 後 |
| --- | --- | --- |
| 余白の値 | 76 種類 | 19 種類（8 段、細い線の 1・2px、8 の倍数の大きい余白） |
| 字の大きさ | 67 種類 | 10 種類（7 段と、大見出しの 40・48・56px） |
| 角の丸み | 35 種類 | 7 種類（4 段と、2〜4px の細い端） |
| 字の太さ | 19 種類 | 4 種類 |
| 読めない字（暗い・明るいの合計） | 431 か所（暗い 129・明るい 302） | 0 か所 |
| 横のはみ出し（390px・1280px） | 0 | 0 |
| 44px より小さい押す所 | 1 | 0 |
| 2 つの画面が重なる頁（スマホの `/noah/tools`） | 1 | 0 |

読めない字の原因は 3 つだった。①明るい表示の時に、共通の色に値が 1 つも無く、画面ごとの予備の色（暗い画面のための白い字）が出ていた。②無い名前の色（`--os-surface`・`--noah-theme-bg` など 9 つ）を使っていて、暗い表示でも白い面になっていた。③殻の「リンクの字の色は親と同じ」という決まりが、ボタンの形のリンクの字の色を消していた。どれも、画面ごとではなく元の 1 か所で直し、[試験](../../tests/noah-design-scale.test.mjs)で守る。

## 残っている事

- サインインした本人の画面は、手元のサーバーと試験の人のデータで全部開いて測り、見つけた 4 つを直した（[作業票 410](../../codex/tasks/410-noah-design-scale.md) の「続き」）。本番で本当の ChatGPT のサインインをした画面は、見ていない。
- 公開されていない画面（`/work`・AMC・Spider など）の CSS は、段を当てていない。
