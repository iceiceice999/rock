# 09 リポのどこを直すか（Codex・Claude 向け。token を使わない地図）（2026-12-11 改訂）

原則: **目次 → 部分 → 細部の順に、要る所だけ開く。** 全体を読まない。全体を検索しない。

2026-11-02 の版は「役割 → フォルダ」の表だけだった。Noah だけで 2,000 ファイルを超え、表の 1 行（`lib/noah-*`）では開くファイルが決まらなくなった。2026-12-11 に、定義 1 枚（`data/repo-areas.json`）と、その場で一覧を出す道具（`scripts/map.mjs`）に替えた（本人の依頼「最初に目次みたいなの観てそこから部分に飛んでそのさらに細部を編集する」）。

## 1. 入口 3 ファイル

| ファイル | 読む人 | 行数上限 |
| --- | --- | --- |
| README.md | 初めて読む人と投資家・提携先。説明と画像だけ（AGENTS.md §5） | 200 |
| AGENTS.md | Codex と Claude。作業規則と、役割の表（目次）。毎回読み込まれるので短く保つ | 120 |
| CHANGELOG.md | 誰が・いつ・何を変えたか。先頭に 1 行足すだけで、読まなくてよい | 無制限（追記のみ） |

## 2. 役割 → 話題 → ファイル → 行の範囲（これが地図）

### 2.1 読む順

| 段 | コマンド | 出る物 | 出力の大きさ |
| --- | --- | --- | --- |
| 目次 | AGENTS.md §1 の表（`node scripts/map.mjs` でも出る） | 役割の一覧 | 約 1KB |
| 部分 | `node scripts/map.mjs noah` | その役割の設計の正本・話題の一覧・検証コマンド・メモ | 約 3KB |
| 細部 | `node scripts/map.mjs noah teikibin` | その話題のファイル。行数と 1 行の説明つき | 約 3KB |
| 行 | `node scripts/map.mjs outline <file>` | 見出し（文書）や関数（コード）の行範囲 | 1〜3KB |

そのほかの使い方:

- `node scripts/map.mjs noah teikibin --docs` — 設計と作業票だけ。仕組みを考える時に使う。`--code` はコードだけ、`--tests` は試験だけ、`--data` はデータだけ。
- `node scripts/map.mjs noah teikibin store` — 末尾に語を足すと、パスにその語を含むファイルだけに絞る。話題が無い役割（`rockstaros` など）は、役割の後に語やフォルダ名を足して絞る。
- `node scripts/map.mjs where 定期便` — 呼び名やファイル名の一部から、役割と話題を探す。パスを渡すと、そのファイルの持ち場を答える。
- `node scripts/map.mjs outline <file> --grep=語` — その語がある行を、150 文字に切って出す。1 行が長い文書（決定表など）を探す時に使う。
- 話題の一覧の最後に、その話題の試験だけを回すコマンドが出る。全部の試験（900 本以上）を回さずに確かめられる。

<a id="amc-owners"></a>

### ページとファイルの担当を AMC に引き渡す

ページは URL ごと、それ以外は地図の役割・話題・担当ごとに仕事を分ける。同じ専門 Agent を複数のページで再利用する。正本は `data/repo-areas.json` の `ownerRole` と [AMC の役割表](../../data/amc/company-roles.json)。話題の指定は役割の既定値に優先する。担当の決め方、共有ファイルの受け渡し、検収の手順は [AMC の運用](../../codex/tasks/305-amc-owners.md) にまとめた。

- `npm run amc:owners` で担当別の件数、`npm run amc:owners -- pages` でページ一覧、`npm run amc:owners -- files` で Git 管理下の全パスを見る。
- `npm run amc:owners -- plan /noah/profile components/noah-profile.tsx` で指定した範囲だけの担当・検収者・検証方法を引く。担当の照会では起動や承認を行わない。
- パスを追加したら Git に登録し、`npm run amc:owners -- check` で担当漏れを確かめる。`npm run verify` でも同じ検査が走る。

[クラウドでの巡回と Eve のモデル選定](../../codex/tasks/309-amc-cloud.md)を通常運用とする。[AMC の常時巡回](../../codex/tasks/307-amc-patrol.md) はこの担当表の個別担当だけを順番に取り上げる。`npm run amc:patrol -- status` で実行中の範囲、次の候補、本人の選択待ちと直近の結果を確認できる。

### 2.2 一覧をファイルに書いて残さない理由

ファイルの一覧・行数・行の範囲は、編集のたびに変わる。文書に書いて残すと古くなり、並行して進む作業の枝どうしでぶつかる。だから、毎回 Git の追跡ファイルから作る。手で保つのは `data/repo-areas.json` だけで、中身は置き場所と呼び名なので、めったに変わらない。

### 2.3 分け方の決まり

- **役割**: 定義の `areas` を上から順に当てて、最初に当たった所がそのファイルの持ち場。1 つのファイルは 1 つの役割にだけ入る。
- **話題**: ファイルのパスを語に分け（`lib/noah-teikibin-store.ts` → `noah` `teikibin` `store`）、先頭の置き場所の名前（`lib`・`app`・`docs` など）と、続く役割の名前（`noah` など）を飛ばして、左から最初に当たった語の話題にする。2 語の組（`device-repair` など）は 1 語より先に見る。どの語にも当たらないファイルは `other`。
- **層**: 設計（`docs/` と md）・作業票（`codex/tasks/`）・画面（`app/`）・API（`app/api/`）・部品（`components/`）・中身（`lib/`）・試験・道具（`scripts/`）・データ・素材（画像など。一覧には出さない。`--assets` で出す）。

### 2.4 役割の表（`data/repo-areas.json` から作る。手で直さない）

<!-- map:layout:start -->
| 役割 | 何 | 設計の正本 | 主な場所 | 話題 | 検証 |
| --- | --- | --- | --- | --- | --- |
| `rules` | 作業規則と、この地図 | AGENTS.md, CLAUDE.md, docs/structure/09-repo-layout.md | `AGENTS.md`, `CLAUDE.md`, `.ignore`, `docs/structure/09-repo-layout.md` ほか 5 | — | `npm run map:check` |
| `esim` | eSIM（RockstarOS の鍵付き回線） | docs/structure/03-esim.md, docs/service-design/08-mini-connectivity-and-billing.md, docs/products/esim.md | `docs/structure/03-esim.md`, `docs/service-design/08-mini-connectivity-and-billing.md`, `docs/products/esim.md`, `docs/esim/**` ほか 12 | — | `node --experimental-strip-types --test tests/esim-*.test.mjs` |
| `mii` | mii（旧 avocadoMini）のハードと空間入力 | docs/structure/01-mii.md, docs/avocado-mini-r5/README.md, docs/products/mii.md | `docs/structure/01-mii.md`, `docs/products/mii.md`, `docs/mii/**`, `docs/avocado-mini-*/**` ほか 19 | — | `npm run avocado:r5:check` |
| `jev` | Jev（合格を判定する。権限は持たない） | docs/structure/04-eve-noa-amc-sky.md, docs/jev-ecosystem-integration-design.md, docs/llm-evaluation-architecture.md | `docs/jev-*.md`, `docs/llm-evaluation-architecture.md`, `lib/jev-*`, `components/jev-*` ほか 4 | — | `node --experimental-strip-types --test tests/jev-*.test.mjs` |
| `spider` | Spider（読むだけの見張り） | docs/structure/04-eve-noa-amc-sky.md, docs/spider-guard.md | `docs/spider-guard.md`, `lib/spider-*`, `components/spider-*`, `toolkits/spider-guard/**` ほか 5 | — | `node --experimental-strip-types --test tests/spider-*.test.mjs` |
| `amc` | AMC（仕事の指揮。旧 Jennifer を含む） | docs/structure/04-eve-noa-amc-sky.md, docs/mission-control.md, docs/amc-goal-orchestrator.md, docs/jennifer-coordination.md | `docs/mission-control.md`, `docs/amc-*.md`, `docs/jennifer-coordination.md`, `lib/amc-*` ほか 21 | — | `npm run mission:check` |
| `wallet` | Wallet・課金・精算 | docs/structure/05-business.md, docs/sky-billing.md, docs/wallet-commerce-design.md | `docs/sky-billing.md`, `docs/wallet-*.md`, `docs/*wallet*`, `docs/value-spend-runtime.md` ほか 35 | — | `npm run billing:check` |
| `broker` | Broker・権限・A2A・MCP | docs/agent-control-plane.md, docs/a2a-pricing-extension.md, docs/sky-a2a-bridge.md | `docs/agent-control-plane.md`, `docs/a2a-*.md`, `lib/a2a-*`, `lib/agent-control-plane.ts` ほか 7 | — | `npm run sky:a2a:workflow:test` |
| `work` | Work・Job・Receipt（旧 Zema の仕事の状態） | docs/structure/04-eve-noa-amc-sky.md, docs/sky-work-loop.md | `lib/work-*`, `lib/workflow.ts`, `lib/receipt-signature.ts`, `components/work-*` ほか 18 | — | `npm run work:check` |
| `game` | Game・creator SDK | docs/game-api-contract-draft.md, docs/gx00-owner-isolation-adr.md | `docs/gx0*-*.md`, `docs/game-api-contract-draft.md`, `lib/game-*`, `sites/avocado-mini/creator-kit/**` ほか 1 | — | `npm run test:avocado-mini-site` |
| `eve` | Eve（相談して Agent を組み立てる si） | docs/structure/04-eve-noa-amc-sky.md, docs/products/eve.md, docs/services/eve-si.md, docs/services/eve-design-rulebook.md | `docs/products/eve.md`, `docs/services/eve-*.md`, `docs/services/Eve-Cloud-Workspace.*`, `services/eve-work-browser/**` ほか 37 | chat build llm model small-tools news runtime | `node --experimental-strip-types --test tests/eve-*.test.mjs` |
| `noah` | Noah（Agent のストア・接続・仕事・お金） | docs/structure/04-eve-noa-amc-sky.md, docs/products/noah.md, docs/noah/README.md, docs/noah-design.md, docs/noah-detailed-design.md | `docs/products/noah*.md`, `docs/products/compute.md`, `docs/products/mac.md`, `docs/noah/**` ほか 47 | home detail market character library shelf clips intake connect tool autofill publish cloud benefit repair letgo device compute deep usage akira teikibin revenue eve work reward-lens trust bunshin community launch esim eye ui | `npm run verify` |
| `sky` | Sky（Tool と Agent の市場・クラウド・MCP） | docs/sky.md, docs/sky-tools-complete-design.md, docs/service-design/README.md | `docs/sky.md`, `docs/sky-*.md`, `docs/contracts/sky-*`, `docs/design-validation/**` ほか 24 | tool agent linux mcp commerce web network launch | `npm run sky:check` |
| `rockstaros` | RockstarOS（共通の OS 層・Android・対応端末） | docs/structure/02-rockstaros.md, docs/native-os-integration.md, systems/rock-star-os/docs/architecture.md, docs/products/rockstaros.md | `docs/structure/02-rockstaros.md`, `docs/products/rockstaros.md`, `docs/native-*.md`, `docs/rockstaros-*` ほか 61 | — | `npm run android:architecture:check`, `npm run device-support:check` |
| `db` | DB（schema と migration） | docs/database-status.md, drizzle/README.md | `db/**`, `drizzle/**`, `drizzle-main/**`, `drizzle-pending/**` ほか 10 | — | `npm run database:check`, `npm run schema:check` |
| `rocketstar` | rocketstar（独立した工学 program。保存した設計資料） | docs/rocketstar-design/README.md | `docs/rocketstar-design/**`, `sites/avocado-mini/rocket-star/**`, `sites/avocado-mini/src/pages/rocket-star/**`, `sites/avocado-mini/scripts/build-rocketstar.mjs` ほか 1 | — | — |
| `sites` | 公開サイト（avocado-mini の Astro など） | sites/avocado-mini/docs/experience-images-v4.md | `sites/**`, `tests/sites-*`, `tests/public-*`, `scripts/sites-*` ほか 4 | — | `npm run test:avocado-mini-site` |
| `tools` | 個別の小さなサービスと道具 | docs/agents-and-tools.md | `docs/agents-and-tools.md`, `docs/csv-*`, `docs/campus-layer.md`, `docs/fashion-*.md` ほか 116 | csv campus coconala mercari fashion legal-patent material fund community decision | `npm run csv:check` |
| `ops` | 運用・リリース・CI | docs/release-minimum-gates.md, docs/release-signing-operations.md, docs/validation.md, scripts/README.md | `.github/**`, `docs/release-*.md`, `docs/security-incident-response.md`, `docs/git-consolidation.md` ほか 64 | — | `npm run release:check` |
| `core` | 共通の土台（画面の殻・共通部品・本人確認・設定） | docs/backend-design.md, docs/wallet-front-design.md | `app/*.tsx`, `app/*.ts`, `app/*.css`, `app/account/**` ほか 66 | — | `npm run typecheck`, `npm run lint:product` |
| `codex` | Codex・Cursor の担当設定と作業票 | codex/tasks/00-index.md, docs/workstreams/README.md | `codex/**`, `.codex/**`, `.cursor/**`, `.openai/**` ほか 6 | — | `npm run bot:check` |
| `overview` | 全体像・決定・事業・README | docs/structure/00-overview.md, docs/structure/05-business.md, docs/strategy/ec-product-agent-market.md, docs/structure/06-naming.md, docs/structure/07-decisions-from-minutes.md, docs/product-baseline.md, docs/README.md | `tests/company-role-*`, `README.md`, `project.md`, `SECURITY.md` ほか 21 | — | `npm run baseline:check`, `npm run design:check` |
| `overview` | 全体像・決定・事業・README | docs/structure/00-overview.md, docs/structure/05-business.md, docs/structure/06-naming.md, docs/structure/07-decisions-from-minutes.md, docs/product-baseline.md, docs/README.md | `tests/company-role-*`, `README.md`, `project.md`, `SECURITY.md` ほか 21 | — | `npm run baseline:check`, `npm run design:check` |
<!-- map:layout:end -->

## 3. 「読まなくてよい」の定義

Codex と Claude はタスクに書かれたフォルダ以外を開かない。定義の `skip` に入っている物は、役割の一覧に出ない。`search: false` の物はルートの `.ignore` にも入り、`rg` の検索に当たらない（`.ignore` は定義から作る）。

- `history` — `docs/evidence/**`（実行証拠 JSON）、`archive/**`（復元用）、`workspaces/**`（H1/M1–M4 の作業区分。data/development-portfolio.json と重複）、`docs/merge-loss-audit-*`、`toolkits/mr`、`vendor/mr`、`drizzle-legacy/`、`CHANGELOG.md`。task 01 で `docs/evidence` と `workspaces` を archive へ移す予定は変えていない。
- `saved-originals` — `docs/rocketstar-design/outputs/**`。保存した設計の原本。書き換えない。読む時は README の表からパスで開く。
- `big-data` — 1 行が巨大なデータと生成物。`data/noah-research-index.json`（11MB が 1 行）などに普通の語の検索が当たると、結果が数 MB になる。読む時は `jq` などで要る所だけ取り出す。
- `out-of-scope` — AGENTS.md §6 で、本人の許可なしに触らないと決めた物（検索には当たる）。
- `data/*.json` のうち product-baseline / design-document-index / repository-map は**チェックスクリプトの入力**。パスを動かしたら task 01 の手順で更新する。

`npm run map:check` は、1 行が 20,000 文字以上ある文字のファイルが検索から外れているかも確かめる。新しく足したデータが当たった時は、定義の `big-data` の `paths` に足して `npm run map:sync` を実行する。

## 4. 新しいものを足すときの置き場所

| 足すもの | 置き場所 |
| --- | --- |
| 新サービス（ヨガ矯正など） | docs/services/<name>.md（04 §3 の書式）→ lib/<役割>-<name>.ts |
| 新ハード profile | systems/rock-star-os/targets/<profile>/README.md |
| 新 Codex タスク | codex/tasks/NN-<slug>.md、00-index.md に 1 行 |
| 決定の変更 | docs/structure/07 に日付付き 1 行 → 該当 docs/structure/0X を直す |
| 完了の記録 | CHANGELOG.md 先頭に 1 行（日付・何を・PR 番号） |
| 新しい役割・話題・呼び名 | data/repo-areas.json に足す → `npm run map:sync` → `npm run map:check`（§6） |

ファイル名は、今の決まりのまま `<役割>-<話題>-<部品>` の順にする（例: `lib/noah-teikibin-store.ts`、`components/noah-teikibin.tsx`、`tests/noah-teikibin.test.mjs`）。この順なら、定義を直さなくても同じ話題に入る。

## 5. 本人Macの作業先を一本化（2026-11-26）

本人の訂正「統合してほしい、最新状態の形」により、通常の作業先は1か所とする。

| 置き場所 | 役割 |
| --- | --- |
| `/Users/kaiya/Documents/ChatGPT/avokdo` | 統合した作業先。取得済み最新`origin/main`を土台に、未取り込みの設計・コードを保持する |
| ルートの`avokado.code-workspace` | VS Codeの入口。上の1フォルダを「avokado llc」と表示する |
| `work/workspace-refresh-20261126/main-reference` | 元`/Users/kaiya/Developer/avokado-main`。最新mainに更新後、復元用として退避。通常編集しない |
| `work/workspace-refresh-20261126/files`・`manifest.json`・`changes.patch` | 更新前の未コミット35ファイルとSHA-256、差分。Git管理外の復元用 |

元の開発ブランチ`codex/noah-isolated-desktop-20261123`は保持。作業中変更はstash `7c9e0326d724e5fd1da1848203dc22d44a9f563a`にも保全した。最新mainにも別履歴で実装が進んでいるため、旧コード全体を再マージせず、今回の未コミット差分を最新の文書・コード構成に載せ直した。旧ブランチ固有の変更を追加採用する場合は、その差分を別途評価する。

2026-11-26 の統合時点は `origin/main` = `141fdb1879`、統合用ブランチは `codex/workspace-latest-20261126`。作業時は `git fetch origin` と `git status --short --branch` で最新 main と手元の差分を確認する。2026-12-05 以降の main への反映と公開手順は [AGENTS.md](../../AGENTS.md) §8 に従う。

2026-11-26追補: 別チャットと未マージPRの統合一覧・旧ブランチの扱い・task番号対応は[task138](../../codex/tasks/138-cross-chat-sync.md)。VS CodeとGitHubの照合は同じcommit/treeを基準に行い、公開版との一致は公開担当が別途確認する。

最終の通常作業ブランチは`codex/chat-sync-20261126`、GitHubの同名branchと[PR #80](https://github.com/iceiceice999/rock/pull/80)が保存先。先のworkspace-latest branchは旧チェックポイントとして保持する。

## 6. 地図の直し方（2026-12-11）

地図の定義は `data/repo-areas.json` の 1 枚。直したら `npm run map:sync`（AGENTS.md §1 の表・この文書の §2.4 の表・`.ignore` を書き直す）と `npm run map:check` を実行する。

| したい事 | 直す所 |
| --- | --- |
| 新しい置き場所を役割に入れる | その役割の `paths` に足す。上にある役割が先に取るので、順番に気をつける |
| 役割を足す | `areas` に `id`・`name`・`summary`・`design`・`paths`・`verify` を書く |
| 話題を足す | その役割の `topics` に `id`・`name`・`words`（ファイル名に出る語）を書く。設計の正本があれば `design` |
| `other` に入ったファイルを話題に入れる | そのファイル名の最初の語を、合う話題の `words` に足す |
| 日本語の呼び名で探せるようにする | 役割か話題に `also`（別の呼び名）を足す。`where` だけが使い、分け方には影響しない |
| 大きいデータを検索から外す | `skip` の `big-data` の `paths` に足す |

`npm run map:check`（`npm run repository:check` と `npm run verify` に入っている）が確かめる事:

- `paths` が、今ある追跡ファイルのどれかに当たる（消えた置き場所を指す古い定義を見つける）。
- `design` に書いた文書がある。話題にファイルが 1 件以上ある。同じ語が 2 つの話題に入っていない。
- どの役割にも入っていないファイルが 3% 以下（`node scripts/map.mjs unmapped` で一覧）。
- 1 行が 20,000 文字以上の文字のファイルが、検索から外れている。
- AGENTS.md §1 の表・この文書の §2.4 の表・`.ignore` が定義と同じ。AGENTS.md が 120 行以内。
| `overview` | 全体像・決定・事業・README | docs/structure/00-overview.md, docs/structure/05-business.md, docs/strategy/ec-product-agent-market.md, docs/structure/06-naming.md, docs/structure/07-decisions-from-minutes.md, docs/product-baseline.md, docs/README.md | `tests/company-role-*`, `README.md`, `project.md`, `SECURITY.md` ほか 21 | — | `npm run baseline:check`, `npm run design:check` |
<!-- map:layout:end -->

## 3. 「読まなくてよい」の定義

Codex と Claude はタスクに書かれたフォルダ以外を開かない。定義の `skip` に入っている物は、役割の一覧に出ない。`search: false` の物はルートの `.ignore` にも入り、`rg` の検索に当たらない（`.ignore` は定義から作る）。

- `history` — `docs/evidence/**`（実行証拠 JSON）、`archive/**`（復元用）、`workspaces/**`（H1/M1–M4 の作業区分。data/development-portfolio.json と重複）、`docs/merge-loss-audit-*`、`toolkits/mr`、`vendor/mr`、`drizzle-legacy/`、`CHANGELOG.md`。task 01 で `docs/evidence` と `workspaces` を archive へ移す予定は変えていない。
- `saved-originals` — `docs/rocketstar-design/outputs/**`。保存した設計の原本。書き換えない。読む時は README の表からパスで開く。
- `big-data` — 1 行が巨大なデータと生成物。`data/noah-research-index.json`（11MB が 1 行）などに普通の語の検索が当たると、結果が数 MB になる。読む時は `jq` などで要る所だけ取り出す。
- `out-of-scope` — AGENTS.md §6 で、本人の許可なしに触らないと決めた物（検索には当たる）。
- `data/*.json` のうち product-baseline / design-document-index / repository-map は**チェックスクリプトの入力**。パスを動かしたら task 01 の手順で更新する。

`npm run map:check` は、1 行が 20,000 文字以上ある文字のファイルが検索から外れているかも確かめる。新しく足したデータが当たった時は、定義の `big-data` の `paths` に足して `npm run map:sync` を実行する。

## 4. 新しいものを足すときの置き場所

| 足すもの | 置き場所 |
| --- | --- |
| 新サービス（ヨガ矯正など） | docs/services/<name>.md（04 §3 の書式）→ lib/<役割>-<name>.ts |
| 新ハード profile | systems/rock-star-os/targets/<profile>/README.md |
| 新 Codex タスク | codex/tasks/NN-<slug>.md、00-index.md に 1 行 |
| 決定の変更 | docs/structure/07 に日付付き 1 行 → 該当 docs/structure/0X を直す |
| 完了の記録 | CHANGELOG.md 先頭に 1 行（日付・何を・PR 番号） |
| 新しい役割・話題・呼び名 | data/repo-areas.json に足す → `npm run map:sync` → `npm run map:check`（§6） |

ファイル名は、今の決まりのまま `<役割>-<話題>-<部品>` の順にする（例: `lib/noah-teikibin-store.ts`、`components/noah-teikibin.tsx`、`tests/noah-teikibin.test.mjs`）。この順なら、定義を直さなくても同じ話題に入る。

## 5. 本人Macの作業先を一本化（2026-11-26）

本人の訂正「統合してほしい、最新状態の形」により、通常の作業先は1か所とする。

| 置き場所 | 役割 |
| --- | --- |
| `/Users/kaiya/Documents/ChatGPT/avokdo` | 統合した作業先。取得済み最新`origin/main`を土台に、未取り込みの設計・コードを保持する |
| ルートの`avokado.code-workspace` | VS Codeの入口。上の1フォルダを「avokado llc」と表示する |
| `work/workspace-refresh-20261126/main-reference` | 元`/Users/kaiya/Developer/avokado-main`。最新mainに更新後、復元用として退避。通常編集しない |
| `work/workspace-refresh-20261126/files`・`manifest.json`・`changes.patch` | 更新前の未コミット35ファイルとSHA-256、差分。Git管理外の復元用 |

元の開発ブランチ`codex/noah-isolated-desktop-20261123`は保持。作業中変更はstash `7c9e0326d724e5fd1da1848203dc22d44a9f563a`にも保全した。最新mainにも別履歴で実装が進んでいるため、旧コード全体を再マージせず、今回の未コミット差分を最新の文書・コード構成に載せ直した。旧ブランチ固有の変更を追加採用する場合は、その差分を別途評価する。

2026-11-26 の統合時点は `origin/main` = `141fdb1879`、統合用ブランチは `codex/workspace-latest-20261126`。作業時は `git fetch origin` と `git status --short --branch` で最新 main と手元の差分を確認する。2026-12-05 以降の main への反映と公開手順は [AGENTS.md](../../AGENTS.md) §8 に従う。

2026-11-26追補: 別チャットと未マージPRの統合一覧・旧ブランチの扱い・task番号対応は[task138](../../codex/tasks/138-cross-chat-sync.md)。VS CodeとGitHubの照合は同じcommit/treeを基準に行い、公開版との一致は公開担当が別途確認する。

最終の通常作業ブランチは`codex/chat-sync-20261126`、GitHubの同名branchと[PR #80](https://github.com/iceiceice999/rock/pull/80)が保存先。先のworkspace-latest branchは旧チェックポイントとして保持する。

## 6. 地図の直し方（2026-12-11）

地図の定義は `data/repo-areas.json` の 1 枚。直したら `npm run map:sync`（AGENTS.md §1 の表・この文書の §2.4 の表・`.ignore` を書き直す）と `npm run map:check` を実行する。

| したい事 | 直す所 |
| --- | --- |
| 新しい置き場所を役割に入れる | その役割の `paths` に足す。上にある役割が先に取るので、順番に気をつける |
| 役割を足す | `areas` に `id`・`name`・`summary`・`design`・`paths`・`verify` を書く |
| 話題を足す | その役割の `topics` に `id`・`name`・`words`（ファイル名に出る語）を書く。設計の正本があれば `design` |
| `other` に入ったファイルを話題に入れる | そのファイル名の最初の語を、合う話題の `words` に足す |
| 日本語の呼び名で探せるようにする | 役割か話題に `also`（別の呼び名）を足す。`where` だけが使い、分け方には影響しない |
| 大きいデータを検索から外す | `skip` の `big-data` の `paths` に足す |

`npm run map:check`（`npm run repository:check` と `npm run verify` に入っている）が確かめる事:

- `paths` が、今ある追跡ファイルのどれかに当たる（消えた置き場所を指す古い定義を見つける）。
- `design` に書いた文書がある。話題にファイルが 1 件以上ある。同じ語が 2 つの話題に入っていない。
- どの役割にも入っていないファイルが 3% 以下（`node scripts/map.mjs unmapped` で一覧）。
- 1 行が 20,000 文字以上の文字のファイルが、検索から外れている。
- AGENTS.md §1 の表・この文書の §2.4 の表・`.ignore` が定義と同じ。AGENTS.md が 120 行以内。
