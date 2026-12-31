# 製品ごとの詳細

[成果物と調査を日付・ファイルから探す](recovery/README.md)

[READMEへ戻る](../../README.md)

ここは、製品ごとの使い方・確認の記録・コードの場所を置く所です。ルートの README は、初めて読む人と投資家・提携先のための入口にして、説明と画像だけを置きます（2026-12-08 本人決定。決まりは [AGENTS.md](../../AGENTS.md) §5）。

## どのファイルに書くか

製品の使い方や状況が変わったら、下の表のファイルの「新しい記録」の節の先頭に、`- YYYY-MM-DD 内容（task 番号・PR）` の形で足します。README には足しません。

| 書く内容 | ファイル |
| --- | --- |
| Noahのストア、ホーム、検索、Agentの詳細、登録、クラウド、収集、収益系のAgent | [noah.md](noah.md) |
| スマホ向け公開版の作りと、段階ごとの検証記録（MVP L1〜L9、棚、300人の試行） | [noah-public-launch.md](noah-public-launch.md) |
| Eveの相談、Agent Engineering、工程と検収、開発資金の画面 | [eve.md](eve.md) |
| みんなの計算、参加型計算、仕事と配給、見本帳、端末を提供した人への還元 | [compute.md](compute.md) |
| 専用eSIMの導入、回線の照合、料金の案 | [esim.md](esim.md) |
| RockstarOS、対応端末、製品どうしのつながり | [rockstaros.md](rockstaros.md) |
| 自分のMacでAgentを動かす（Runner） | [mac.md](mac.md) |
| miiの構造、短編、配線図、通信、火災警報、研修の比較試験 | [mii.md](mii.md) |
| 開発の始め方、検証のコマンド、作業フォルダ | [development.md](development.md) |

## README に残す語句

次の語句と目印は、既存の検査が README から読みます。README を直す時も消しません。

| README に要る物 | 読んでいる検査 |
| --- | --- |
| `R5を現行設計` と `シミュレーション・実験室接続は未実装` | `scripts/check-sky.mjs` |
| `docs/avocado-mini-r5/README.md` へのリンク、`製造承認は**保留中**`、`R5実機試験の完了実績は0件`、`[全タスクの進捗](project.md#…)` | `tests/avocado-r5-docs.test.mjs` |
| `product-baseline.md` へのリンク | `scripts/check-product-baseline.mjs` |
| `<!-- project-overview:start -->` から `<!-- project-overview:end -->` までの 3 行（中の文は `npm run project:update` が書き直す） | `scripts/project-status.mjs` |
| `<a name="status"></a>` と `<a name="mii"></a>`（ほかの文書がここへリンクしている） | `docs/README.md`、`docs/product-baseline.md` など |

README には `<!-- project-status:start -->` と `codex/os-game-design-review-20260909` を書きません（同じ検査が、無い事を確かめています）。

## README の画像

2026年12月の画像は `docs/assets/readme/2026-12/` にあります。画面の撮り方、図の書き出し方、次に撮り直す時の手順は [task 193](../../codex/tasks/193-readme-front.md) にあります。

## 事業の目標（2026-12-08 にREADMEから移した文）

<!-- moved-from-readme:goal:start -->

「すべての人に、一人ひとりのAgentを」が事業の目標です。Eveにいつもの困りごとを伝えて作るか、NoahにあるAgentを選び、自分の用事を頼んで成果を受け取り、次も使えることを目指します。[事業設計書](../noah/shared-compute-business.md#すべての人に一人ひとりのagentを)

<!-- moved-from-readme:goal:end -->

## 2026-11-26 時点の開発状況（2026-12-08 にREADMEから移した表と文）

以下は、2026年12月8日までREADMEの「今どこまで動くか」にあった表と文です。文は変えずに、リンクの行き先だけをこのページの場所に合わせて直しています。今の状態は [README の表](../../README.md#status) を見てください。

<!-- moved-from-readme:status:start -->

Noahで新規Agentの表紙に静止画を選ぶと、端末内で奥行きを推定し、5秒の往復GIFを作ります。処理できない場合は元の画像で保存します。[表紙の仕様と計測](../services/noah-agent-character.md#登録時の静止画表紙)

2026年11月26日照合。公開第258版のAgent詳細では、表紙の上にヘッダーが重なり、左上のNöahロゴから一覧に戻れます。dotsyの詳細でこの操作を本番確認しています。[第258版の公開記録](https://github.com/iceiceice999/rock/pull/102)

| 対象 | 実装・確認できた範囲 | 次に確かめること |
| --- | --- | --- |
| Noahのストア | スマホもPCも、検索と一つのAgent一覧から選ぶ。右上のアカウントメニューからAgent Engineering・実行中・保存した成果を開く。第256版の本番で、スクロールによりスマホ幅390pxで20→40件、PC幅1280pxで20→40→60件を表示した。[本番の操作記録](https://github.com/iceiceice999/rock/pull/99) | 初めて使う人が検索から自分の仕事の成果までたどり着けるかを測る |
| スマホでの実行・保存 | 6言語のUIに対応。Pixelの実機でAgentboardの公式APIへの新規登録、認証付き実行、成果の保存と再表示を確認。本番ではブラウザの保存先100個を用意し、同時5人・計400要求の受付と保存先の分離を確認した。[Pixelの記録](../../codex/tasks/100-noah-standalone-ui.md#pixel-203-acceptance) | 任意の外部サイトでのブラウザ登録、複数利用者による本番の同時実行。Memoryの修正は実行用Workerへの配備と匿名スマホでの成果再表示を確認する。[Memoryの修正](https://github.com/iceiceice999/rock/pull/95) |
| EveでAgentを作る | ストアの「Agent Engineering」で目的を相談し、複数のAgentをどう組み合わせるか提案を受けて保存できる。試運転・外部接続・掲載申請へ進める。[設計と受入](../../codex/tasks/130-eve-si-agent-engineering.md) | 各組み合わせで、本人の目的または収益案件の成果地点まで実行し、結果を検収する |
| 収益系Agent | 仕事の成果画面で、承認額・入金額・最終費用・作者分を別々に表示する。別の作者の取り分は、入金と最終費用がそろうまで未確定。そろった時点で、費用を引いた正の差額の20%（円未満切り捨て、赤字なら0円）が確定する。本人用の収益業務パックでは、クラウドで3担当を3回動かし、同じ入力で確認用の下書きを計9件保存した。3回とも担当ごとの本文は同じだった。[収益明細の仕様](../services/eve-si.md) · [実行記録](../../codex/tasks/132-noah-revenue-pack-phone.md) | 実際に入金された本人の仕事で金額と作者分を照合する。平均手取り・定期便の配送実績は集計前 |
| 専用eSIMとクラウド | 公開NoahはWi-Fiや今のSIMで使える。模擬回線では0円申込、専用経路の照合、端末を閉じた後の成果取得を確認。第257版の導入画面は「準備中」。[公開記録](https://github.com/iceiceice999/rock/pull/91) · [eSIM設計](../structure/03-esim.md) | 事業者の実回線を発行し、iPhone・Androidで開通から実行・請求まで確かめる。月額800円・標準5接続・Pro 18接続は比較候補。[事業設計](../structure/05-business.md) |
| 本人のMac | 本人のMacでRunnerの接続承認、専用Linuxゲストでの入力・読取、成果受領・停止を確認。配布ZIPは空の保存領域からの導入まで確認した。[Macの受入](../../codex/tasks/71-noah-standalone-launch.md) | 別のMacで初回導入から一周し、前面アプリと入力を妨げないことを継続観測する |
| RockstarOS・mii | RockstarOS 1.0はDeveloper Preview。Webには会話・仕事・成果の共通保存処理がある。miiはR5を現行設計としてソフトを試作中。R5実機試験の完了実績は0件。製造承認は**保留中**。[共通OS](../structure/02-rockstaros.md) · [R5](../avocado-mini-r5/README.md) | 端末を替えた仕事の再開と、同一R5実機で光学・熱・電源・停止・取付・警報を確認する。V2・天井型および[部屋全体の裸眼表示](../mii/design/28-room-scale-si-rd.md)は比較・研究段階 |

掲載Agentの調査では、11月25日時点で「実行準備が必要」だった2,428件のうち、手元で8件、提供元で2件の成果を受け取りました。この調査で新たにNoah本番に保存できた成果は0件です。[実行経路ごとの調査台帳](../services/noah-cloud-agents.md#2026年11月25日の検証結果)

開発中の変更は、[Agent開発資金と定期便の設計](https://github.com/iceiceice999/rock/pull/100)と[初回売上・着金を試す手順](https://github.com/iceiceice999/rock/pull/101)の各PRで、提案内容と統合状況を確認できます。

miiの販売・予約は受け付けておらず、価格と発売日は未定です。MacのRunnerは電源が入り、ネットワークにつながっている間に動作します。 [導入と実行の仕様](../services/noah-standalone-launch.md) · [検証記録](../../codex/tasks/71-noah-standalone-launch.md) · [進捗](../../project.md) · [mii公式の開発状況](https://avocadomini.si/#status)

<!-- moved-from-readme:status:end -->
