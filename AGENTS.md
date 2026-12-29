# AGENTS.md — Codex と Claude の作業規則（2026-12-30 改訂、130 行以内）

旧版（15KB）は `archive/root-snapshot-20261029/AGENTS.md`。削除せず置き換えた。細則が要るときだけ読む。 本人の無検閲・Rock開発は、開始時に最新mainの本書と [本人用モデル運用](codex/personal-model-routing.md) を読み、[開始スキル](.codex/skills/rock-project-start/SKILL.md) に従う。初回設計はAstra、設計済みの続行はLuna Max、必要時のみSol Mediumへ相談し、難しい判断はAstraへ戻す。速度はLunaだけFast（1.5倍速）、SolとAstraは必ずStandard（1倍速）。モデル切替時は速度も戻す。製品内のモデル設定へ適用を広げない。 Eve・関連するRockの設計や参考リポジトリを使う変更では [Eve 開発・設計ルールブック](docs/services/eve-design-rulebook.md) を読み、本人の指示ごとに判断・参照版・再利用・変更・検証結果を日付付きで同じMDへ追記する。既存の規則・権限・作業範囲は守る。

## 1. 読む順（地図 → 話題 → ファイル → 行の範囲）

このリポジトリは 8,000 ファイルを超える。全体を読まない。全体を検索しない。次の順で、要る所だけ開く。

1. 渡された task（`codex/tasks/NN-*.md`）があれば、その 1 枚を読む。
2. 下の表から役割を 1 つ選び、`node scripts/map.mjs <役割>` を実行する。設計の正本・話題・検証コマンドが出る。
3. 話題がある役割は `node scripts/map.mjs <役割> <話題>`（例: `noah teikibin`）。その話題のファイルが、行数と 1 行の説明つきで出る。仕組みだけ考える時は末尾に `--docs`、コードだけは `--code`、試験だけは `--tests`。
4. 開くファイルを決める。40KB を超える文書と 600 行を超えるコードは、先に `node scripts/map.mjs outline <file>` で見出しと関数の行範囲を見て、その範囲だけ読む。
5. どこにあるか分からない語は `node scripts/map.mjs where <語>`（日本語の呼び名でも、ファイル名の一部でもよい）。

<!-- map:areas:start -->
| 役割 | 何が入っているか |
| --- | --- |
| `rules` | 作業規則と、この地図 |
| `esim` | eSIM（RockstarOS の鍵付き回線） |
| `mii` | mii（旧 avocadoMini）のハードと空間入力 |
| `jev` | Jev（合格を判定する。権限は持たない） |
| `spider` | Spider（読むだけの見張り） |
| `amc` | AMC（仕事の指揮。旧 Jennifer を含む） |
| `wallet` | Wallet・課金・精算 |
| `broker` | Broker・権限・A2A・MCP |
| `work` | Work・Job・Receipt（旧 Zema の仕事の状態） |
| `game` | Game・creator SDK |
| `eve` | Eve（相談して Agent を組み立てる si） |
| `noah` | Noah（Agent のストア・接続・仕事・お金） |
| `sky` | Sky（Tool と Agent の市場・クラウド・MCP） |
| `rockstaros` | RockstarOS（共通の OS 層・Android・対応端末） |
| `db` | DB（schema と migration） |
| `rocketstar` | rocketstar（独立した工学 program。保存した設計資料） |
| `sites` | 公開サイト（avocado-mini の Astro など） |
| `tools` | 個別の小さなサービスと道具 |
| `ops` | 運用・リリース・CI |
| `core` | 共通の土台（画面の殻・共通部品・本人確認・設定） |
| `codex` | Codex・Cursor の担当設定と作業票 |
| `overview` | 全体像・決定・事業・README |
| `eve` | Eve（相談して Agent を組み立てる si）
| `noah` | Noah（Agent のストア・接続・仕事・お金）
| `noah` | Noah（2026-12-30：public material の 4 補助関数：`normalizeDate`, `itemsAreDuplicates`, `selectPrimaryItem`, `itemsAreASeries`）
<!-- map:areas:end -->

読み方の決まり:

- ページ・ファイルの担当は `npm run amc:owners -- plan <URLのパスまたはファイル> …` で引く。AMC が担当別に分け、共用ファイルは現担当に集約し、実装者と別の人員が検収する（[手順](docs/structure/09-repo-layout.md#amc-owners)・[常時巡回](codex/tasks/307-amc-patrol.md)）。
- 検索は `rg` を使い、地図が示したパスに絞る（例: `rg -n "語" lib/noah-teikibin*.ts`）。`grep -R`・`git grep`・`find`・`ls lib` で全体をなめない。ルートの `.ignore` が、歴史（archive/, docs/evidence/ など）と 1 行が巨大なデータを `rg` から外している。歴史を調べる必要がある task だけ `--no-ignore`。
- 追記する文書は、書く所だけ読む。`CHANGELOG.md` は先頭 15 行。`docs/structure/07-decisions-from-minutes.md`（311KB）は先頭 5 行を読み、見出しのすぐ下に足す。`codex/tasks/00-index.md`（87KB）は `rg -n` で該当の行を探し、その行だけ直す。
- `data/` の大きい JSON は全部読まない。`jq` か `rg` で要る所だけ取り出す。
- 対象の設計正本は `docs/structure/0X-*.md`（地図に出る）。確定要望の一覧は `docs/product-baseline.md`（structure と矛盾したら structure が勝つ）。「現段階からプロンプト作成」を頼まれたときだけ `docs/prompt-playbook.md`。
- 地図の定義は `data/repo-areas.json`。置き場所や呼び名を足したら定義も直し、`npm run map:sync` と `npm run map:check`。仕組みの説明は `docs/structure/09-repo-layout.md`。
- 本人に質問する前と、仕様を考える前に、その分野の年表（`docs/timeline/<分野>.md`）と `node scripts/spec-timeline.mjs open <分野>` を読む。決まっている事を聞き直さない。

## 2. 名前

- 正本は `docs/structure/06-naming.md`。外: avokado / mii / Eve / Sky / RockstarOS / Pro。内: Eve（2026-11-24 に Noa＝旧Smith を統合）, AMC（旧Jennifer を吸収）, Jev, Spider, Sky, Work/Job/Receipt（旧Zema）, Broker, Wallet, Game。
- avoado.si の総称は Eve（エヴァ）。メインは /noah/engineering。Noah は Agent 一覧の副画面。他は内部名。AI の表記は si。
- 旧名が本文にあったら task 03/04 の手順で直す。API path・D1 table・enum・環境変数は変えない。

## 3. 設計の変え方

- 決定は `docs/structure/07-decisions-from-minutes.md` に日付付きで 1 行足してから、該当 `docs/structure/0X` を直す。新しい日付が古い決定を上書きする。
- 会話で仕様が決まったら、その日のうちに 3 つをそろえる: ① 07 に行を足す（1 行に 1 つの話題）、② `node scripts/spec-timeline.mjs add` で点を足す（決定 1 つに 1 点。状態つき）、③ コードを直すか作業票を作る。実装が入ったら点の状態を直し、`npm run timeline:sync`。録音 1 本ごとに `voice-minutes` で話題の行き先を記録する。
- 数字（月額 ¥800 / $8.88、¥410,000、BOM 目標）は候補。Codex は変えない。変えるのは本人。
- 新サービスは `docs/services/<name>.md` を `04 §3` の書式で先に書く。合格条件（Jev が判定できる数値・真偽）が書けないサービスは作らない。 Noah に載せる Agent を作る時は、まず Eve で作る。作れなかった時は、Eve の穴を記録する（`docs/services/agent-engineering-rules.md`）。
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
- README の一番下の「仕様の年表」は `npm run timeline:sync` が書き直す節で、200 行の数に入れない（2026-12-13 本人指示）。
- 完了したら `CHANGELOG.md` の**先頭**に `## YYYY-MM-DD` の下へ 1 行（何を・どこを・PR # または main への直接反映）。末尾追記や README への受領票は書かない。
- `codex/tasks/00-index.md` の該当行に ✅ と PR # または反映コミットを記録する。
- 次の担当が再開できるよう、未完了・検証コマンド・結果を PR 本文か作業記録に残す。証拠のない「完了」「収益」「公開」は書かない。

## 6. やってはいけないこと（本人の明示許可が要る）

- 実資金の移動、本番 Stripe 鍵、外部サービスとの契約・申込・問い合わせ送信。
- 本番 D1 への migration のうち、表・列・行を消す物と、今ある列の意味を変える物（戻せない操作）。
- 端末の購入・初期化・bootloader 解除・flash、OS 署名鍵の生成・保管、Play / App Store への公開。
- `docs/evidence/`・`archive/` の中身の編集・削除。公開済み git 履歴の書き換え。
- 「解約しにくい」「データ無制限」を UI・広告文に書くこと（03-esim.md §7）。
- Private Pixel、Pro、robo data bank、MATOU、Princeton 関連は今回の整理の対象外。触らない。

### 本番 D1 への migration（2026-12-11 本人決定。その都度の許可は要らない）

本人の言葉（04:37）:「全部許可する、で今後のは許可いらないように書き直して」。表・列・索引・trigger を**足す** migration は、次の 4 つを満たせば、許可を待たずに本番へ当ててよい。① file が main に入っている（PR の検査で、新しく落ちた試験が 0）。② 何も入っていない DB に 2 回流しても、定義が変わらない。③ 当てる前に本番の表の一覧を控え、当てた後に、足した表があり、ほかの表の定義が変わっていない事を確かめる。④ 当てた migration の名前・main の SHA・時刻・確かめた結果を、`CHANGELOG.md` の先頭と PR 本文に残す。
消す・意味を変える migration は、上の「やってはいけないこと」のままで、実行の前に本人へ確かめる。migration を当てても、機能の設定（`NOAH_*`・`EVE_*`）は開かない。開くのは本人。

## 7. 境界（変えない前提）
- Eve言語では指示からAgentを設計し、設計・実行とも本人が選んだ端末内LLM（同意済みの無検閲モデルを含む）を使えるようにする。AMCは全成果を照合し、許可と予算の範囲で再計画を続ける。独立した仕事を止めず、権限や検収は別に保つ。[規則](docs/structure/04-eve-noa-amc-sky.md#eve-local-agents)
- RockstarOS は一つ。ハード差は hardware profile（02-rockstaros.md）。account が正本、端末は cache。
- eSIM は RockstarOS の鍵付き回線。GB を売らない。OS 本体を eSIM に入れない（03-esim.md）。
- mii は Spatial Core（4 Tower + Hub）＋ 差し替え可能な表示層。Tower に OS を 4 コピー入れない（01-mii.md）。
- Eve → AMC → Jev の内部構造は潰さない（Noa は 2026-11-24 の本人決定で Eve へ統合。内部の接続の組み立ても Eve が持つ）。Eve は自分が作った組み合わせを合格にしない。Jev は権限を持たない。Spider は読むだけ。Broker と Wallet のゲートを飛ばさない。
- 端末内 LLM の出力、remote 完了、CI 成功は、本人の承認・Tool 成功・実機合格に昇格しない。QEMU / 単体 APK / PWA の合格を実機 OS の合格と呼ばない。

## 8. マージ時

- 追記型文書（CHANGELOG, docs/structure/07, 各設計書の日付節）は両側を保全。`CHANGELOG.md`・`docs/structure/07-decisions-from-minutes.md`・`codex/tasks/00-index.md` は、`.gitattributes` の `merge=union` が両側の行を自動で残す（手で衝突を直さなくてよい。取り込んだ後に、先頭の並びだけ目で確かめる）。README.md と data/*.json は新しい側を土台に古い側の差分だけ足す。片側で丸ごと解決しない。古い側が README に足した段落は、README ではなく `docs/products/<製品>.md` の「新しい記録」へ移す（§5）。
- GitHub `iceiceice999/rock` の `origin/main` を正本とする。作業開始時と push 前に最新 main を確認し、作業のまとまりごとに対象差分を検証・コミットして task branch へ push し、PR を開く。自動検査が成功した PR だけを merge で main に入れてよい（入れる人は問わない）。main が進んだら新しい変更を取り込んで再検証する。競合や拒否があれば変更を保全して報告する。force push は禁止。
- avoado.si の動作は本番で確認する。公開済みソースに独自の変更があれば先に main に取り込む。Sites の版を有効にする前に、GitHub 最新 main と保存した Sites ソースの両方で `git rev-parse 'HEAD^{tree}'` を照合する。検証した main の SHA と公開版を記録する。
- avoado.si の公開ソースを変える作業は、main への反映に続けて Sites へ保存・公開し、本番確認まで行う。定期実行でも、最新 main の tree が現在の公開版と異なり、公開ソースの差分がある時だけ同じ手順で配備する。未承認の本番D1 migrationを含む版は公開しない。
- 公開した後は `npm run noah:prod:check -- https://avoado.si --out=<Git の外の dir>` で本番を確かめ、結果を PR か記録に書く（Noah の全部の画面を 390px・1280px、本人の有無で測る。はみ出し・44px より小さい押す所・画面の誤りは 0。API の probe と端末の違い）。接続・依頼の流れを変えた時は `--write` も付ける（受入と一周。作った物は最後に消す）。Playwright（Chromium）が要る。無い所では、ある所で動かす。

## 9. 画面を作る時（デザイン参照ライブラリ）

- Noah／Eve は機能ごとにページを増やさない。[画面構成の正本](docs/structure/04-eve-noa-amc-sky.md#frontend-page-composition)に沿い、既存画面の使う場所に組み込む。独立した目的があり分ける必要がある時だけ、既存画面に収まらない理由と用途を作業票に書く。
- ブラウザで確認できる作業更新を反映するたびに、Codex の外部ブラウザ（Chrome など）で対象ページの既存タブを再読み込みする。対象タブがなければ該当 URL を外部ブラウザで開く。プレビューの更新ならプレビュー URL、本番公開の更新なら本番 URL を使い、変更が見えることを確かめる。
- 画面を作る・変える前に `design/references/README.md` と、対象の画面に関係する参照画像を見る。`moodboard/` は色・書体・写真・余白、`components/` は部品の置き方と動き。
- 余白・字・角・色の名前は、ルートの [DESIGN.md](DESIGN.md) の段だけを使う。`npm run noah:design:check` が、段に無い値を止める（`noah:design:fix` で直る）。共通の部品（`components/noah-*`）で参照の意図を入れ、参照を写して新しい部品を増やさない。
- 作った後は、対象の画面をスマホ（390 px）と PC（1280 px）の幅で開き、README の「確かめる点」と見比べる。参照を足したら README に追記する。

## 10. 現在の Noah Inbox 状態（2026-12-30 本番安定版）

### 4 大補助関数
Noah の public material 処理に特化した 4 つのヘルパー関数。`lib/noah-inbox.ts` に統合：

| 関数 | 役割 | 特徴 |
| --- | --- | --- |
| `normalizeDate` | 日付を月名 + 2 桁番号に統一 | 3 パート分割で月名の文字数検知。`'Jan  8'` → `'Jan8'`、`'January  8'` → `'Jan8'`。8 文字月名は `slice(0,3)` で 4 文字効果。 |
| `itemsAreDuplicates` | 重複判定の優先順位 | `note`（body 文）→ `imageText` → `url` → `date` の順。結合文字列同一で `true` を返す。 |
| `selectPrimaryItem` | 複数アイテムから主選 | 日付長→`note` 長→`url` 存在順でソート。配列直接返却。空配列なら `null`。 |
| `itemsAreASeries` | 連続日付の系列判定 | 月名（`match[1]`）で微細な一意性。一意な日付が総数の半分以下なら真。 |

### 型拡張
- `NoahInboxState`: 検証状態と日付フィールドを追加
- `NoahInboxItem`: 日付、参照、検証フィールドを追加
- `NoahInboxVerification`: 状態管理用型

### 主要テスト（26 通し）
`tests/noah-inbox.test.mjs` で 11 つの補助関数テスト、全体 26 パス：
- `normalizeDate`: 月名マッピングと 2 桁フォーマット
- `itemsAreDuplicates`: ボディ優先の重複判定
- `selectPrimaryItem`: 日付長と本文長による主選
- `itemsAreASeries`: 月名ベースの連続日付系列

### 検証コマンド
```bash
node --test tests/noah-inbox.test.mjs
```

### 関連ファイル
- `lib/noah-inbox.ts`: 199 行、4 補助関数統合
- `tests/noah-inbox.test.mjs`: 11 通しのヘルパーテスト
- `docs/timeline/external.md`: 外部接続の年表
- `docs/structure/07-decisions-from-minutes.md`: Noah/Eve 統合決定
- `docs/noah/spec-85-intake.md`: 主要 intake メカニズムの仕様
