# AGENTS.md — Codex の作業規則（2026-11-02 改訂、100 行以内）

旧版（15KB）は `archive/root-snapshot-20261029/AGENTS.md`。削除せず置き換えた。細則が要るときだけ読む。

## 1. 最初に読むもの（これ以外は task に書かれた範囲だけ）

1. `codex/tasks/NN-*.md` — 渡された task 1 枚。
2. `docs/structure/09-repo-layout.md` — 役割 → フォルダの表。task の対象行だけ使う。
3. 対象の設計正本 `docs/structure/0X-*.md`（表に書いてある）。確定要望の一覧は `docs/product-baseline.md`（structure と矛盾したら structure が勝つ）。
4. 「現段階からプロンプト作成」を頼まれたときだけ `docs/prompt-playbook.md`。

全体 grep をしない。ルートの `.ignore` が archive/, docs/evidence/, workspaces/ 等を rg/fd から外している。歴史を調べる必要がある task だけ `--no-ignore`。

## 2. 名前

- 正本は `docs/structure/06-naming.md`。外: avokado / mii / Eve / Sky / RockstarOS / Pro。内: Eve（2026-11-24 に Noa＝旧Smith を統合）, AMC（旧Jennifer を吸収）, Jev, Spider, Sky, Work/Job/Receipt（旧Zema）, Broker, Wallet, Game。
- avoado.si の公開サービス名は最新の本人指示により Eve と Noah。他は内部名。AI の表記は si。
- 旧名が本文にあったら task 03/04 の手順で直す。API path・D1 table・enum・環境変数は変えない。

## 3. 設計の変え方

- 決定は `docs/structure/07-decisions-from-minutes.md` に日付付きで 1 行足してから、該当 `docs/structure/0X` を直す。新しい日付が古い決定を上書きする。
- 数字（月額 ¥800 / $8.88、¥410,000、BOM 目標）は候補。Codex は変えない。変えるのは本人。
- 新サービスは `docs/services/<name>.md` を `04 §3` の書式で先に書く。合格条件（Jev が判定できる数値・真偽）が書けないサービスは作らない。
- 新ハードは `systems/rock-star-os/targets/<profile>/README.md`。profile には入出力・電源・通信・演算上限・表示層だけ。仕事の意味・権限・課金は書かない。
- docs/ 直下へ文書を足したら `docs/README.md` に 1 行。設計 JSON（data/design-document-index.json, data/repository-map.json, data/product-baseline.json）が参照するパスを動かしたら同じ PR で更新。

## 4. 検証

- PR 前: `npm run verify`（task 02 後は typecheck + lint:product + test。それまでは現行の長いチェーン）。
- data/ や設計 JSON を触ったら `npm run verify:design`（task 02 後）。Sky/課金なら `npm run sky:check` / `npm run billing:check`。
- テストを消して通さない。失敗したテストは直すか、理由を PR 本文に書いて本人に判断を渡す。

## 5. 記録

- README.md は、初めて読む人と投資家・提携先のための入口（2026-12-08 本人決定）。型は「見出し → 3 行以内の説明 → 画像 1 枚 → 1 行の説明とリンク」。**検証記録・公開版の番号・受入の残件・コードの場所は README に書かない。**
- 製品の使い方や状況が変わったら、同じ commit で `docs/products/<製品>.md` の「新しい記録」の節の先頭に、日付付きで書く（どのファイルかは `docs/products/README.md` の表）。日付付きの受領票は CHANGELOG.md へ。
- README を直すのは次の時だけ: 札（公開中／試行中／設計中）が変わった。README の画像の画面が大きく変わった。README の説明が事実と合わなくなった。「この 1 か月で変わったこと」を入れ替える（5 行まで。1 行足したら 1 行消す）。README は 200 行以内に保ち、`docs/products/README.md` の「README に残す語句」は消さない。
- 完了したら `CHANGELOG.md` の**先頭**に `## YYYY-MM-DD` の下へ 1 行（何を・どこを・PR # または main への直接反映）。末尾追記や README への受領票は書かない。
- `codex/tasks/00-index.md` の該当行に ✅ と PR # または反映コミットを記録する。
- 次の担当が再開できるよう、未完了・検証コマンド・結果を PR 本文か作業記録に残す。証拠のない「完了」「収益」「公開」は書かない。

## 6. やってはいけないこと（本人の明示許可が要る）

- 実資金の移動、本番 Stripe 鍵、本番 D1 への migration 適用、外部サービスとの契約・申込・問い合わせ送信。
- 端末の購入・初期化・bootloader 解除・flash、OS 署名鍵の生成・保管、Play / App Store への公開。
- `docs/evidence/`・`archive/` の中身の編集・削除。公開済み git 履歴の書き換え。
- 「解約しにくい」「データ無制限」を UI・広告文に書くこと（03-esim.md §7）。
- Private Pixel、Pro、robo data bank、MATOU、Princeton 関連は今回の整理の対象外。触らない。

## 7. 境界（変えない前提）

- RockstarOS は一つ。ハード差は hardware profile（02-rockstaros.md）。account が正本、端末は cache。
- eSIM は RockstarOS の鍵付き回線。GB を売らない。OS 本体を eSIM に入れない（03-esim.md）。
- mii は Spatial Core（4 Tower + Hub）＋ 差し替え可能な表示層。Tower に OS を 4 コピー入れない（01-mii.md）。
- Eve → AMC → Jev の内部構造は潰さない（Noa は 2026-11-24 の本人決定で Eve へ統合。内部の接続の組み立ても Eve が持つ）。Eve は自分が作った組み合わせを合格にしない。Jev は権限を持たない。Spider は読むだけ。Broker と Wallet のゲートを飛ばさない。
- 端末内 LLM の出力、remote 完了、CI 成功は、本人の承認・Tool 成功・実機合格に昇格しない。QEMU / 単体 APK / PWA の合格を実機 OS の合格と呼ばない。

## 8. マージ時

- 追記型文書（CHANGELOG, docs/structure/07, 各設計書の日付節）は両側を保全。README.md と data/*.json は新しい側を土台に古い側の差分だけ足す。片側で丸ごと解決しない。古い側が README に足した段落は、README ではなく `docs/products/<製品>.md` の「新しい記録」へ移す（§5）。
- GitHub `iceiceice999/rock` の `origin/main` を正本とする。作業開始時と push 前に最新 main を確認し、作業のまとまりごとに対象差分を検証・コミットして `git push origin HEAD:refs/heads/main` で反映する。main が進んだら新しい変更を取り込んで再検証する。競合や拒否があれば変更を保全して報告する。force push は禁止。
- avoado.si の動作は本番で確認する。公開済みソースに独自の変更があれば先に main に取り込む。Sites の版を有効にする前に、GitHub 最新 main と保存した Sites ソースの両方で `git rev-parse 'HEAD^{tree}'` を照合する。検証した main の SHA と公開版を記録する。
- avoado.si の公開ソースを変える作業は、main への反映に続けて Sites へ保存・公開し、本番確認まで行う。定期実行でも、最新 main の tree が現在の公開版と異なり、公開ソースの差分がある時だけ同じ手順で配備する。未承認の本番D1 migrationを含む版は公開しない。
- 公開した後は `npm run noah:prod:check -- https://avoado.si --out=<Git の外の dir>` で本番を確かめ、結果を PR か記録に書く（Noah の全部の画面を 390px・1280px、本人の有無で測る。はみ出し・44px より小さい押す所・画面の誤りは 0。API の probe と端末の違い）。接続・依頼の流れを変えた時は `--write` も付ける（受入と一周。作った物は最後に消す）。Playwright（Chromium）が要る。無い所では、ある所で動かす。

## 9. 画面を作る時（デザイン参照ライブラリ）

- ブラウザで確認できる作業更新を反映するたびに、Codex の外部ブラウザ（Chrome など）で対象ページの既存タブを再読み込みする。対象タブがなければ該当 URL を外部ブラウザで開く。プレビューの更新ならプレビュー URL、本番公開の更新なら本番 URL を使い、変更が見えることを確かめる。
- 画面を作る・変える前に `design/references/README.md` と、対象の画面に関係する参照画像を見る。`moodboard/` は色・書体・写真・余白、`components/` は部品の置き方と動き。
- 今あるデザインの値と共通の部品（`components/*.module.css`・`components/noah-*`）を使って、参照の意図を入れる。参照を写して新しい部品を増やさない。
- 作った後は、対象の画面をスマホ（390 px）と PC（1280 px）の幅で開き、README の「確かめる点」と見比べる。参照を足したら README に追記する。
