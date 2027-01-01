# 481 — みんなのメモリ（仮称）

大事な文章を、端末の中で暗号にして片に分け、本人の端末 3 台に置く（第 1 歩）。次に、招いた人の端末へ広げる（第 2 歩）。

作成: 2027-01-01（Claude）。2027-01-02 仕上げ。実装する人: Codex。設計の正本: [みんなのメモリ（仮称）](../../docs/services/noah-shared-memory-20270101.md)（長い設計書。この票と食い違う時は、設計書が正しい）。1 枚: [noah-shared-memory.md](../../docs/services/noah-shared-memory.md)。入口: [穴の地図](../../docs/services/eve-design-gaps-20270101.md)の 11 番。

状態: **未着手。コードは無い。** 設定は閉じたまま作る。開けるのは本人。数字は全部「候補」で、変えるのは本人。下の「○ 章」と「12.1」のような番号は、設計書の章と節の番号である。

## 本物の文と鍵は、AI に見せない（先に読む。設計書の文のまま）

**本物の文と鍵は、AI に見せない。** 本物の本を預ける・戻す画面を、Codex も Claude も開かない・読まない・写真に撮らない。開くのも、押すのも、本人だけである。確かめは、使い捨ての鍵と架空の文で行う（12.11）。

## 第 2 歩の門（先に読む。設計書の文のまま）

第 1 歩（順 1〜順 7）は、この設計のまま作ってよい。

**第 2 歩の門。** **第 2 歩（順 8〜順 10）のコードは、次の 3 つがそろうまで main に入れない。**

1. 13 章の作り（鍵・分け前・読む許し・取り消し・知らせ・新しい携帯）を、この設計書を書いた担当でも、点検した担当でもない目で、もう 1 回点検した記録。見つかった穴と、直した事を、作業票 481 に書く。
2. 第 2 歩の試験の全部（案内役が悪い時の試験を含む）。案内役が悪い時の試験は、M31・M33〜M37・M42 である。コードと試験は、main に入れない作業用のブランチの上で作る。
3. 15 章の法務の問いの答え。

そろうまで、設定 `NOAH_MEMORY_GUILD` は、本人にも開けない。動かしてよいのは、運営の試しの書庫だけで、手元の環境で、架空の文だけを預ける。本番の D1 に、第 2 歩の表を作らない。

## 何を作るか

**何を作るか（3 文）。** 大事な文章を、端末の中で暗号にして、3 つの片に分け、本人の端末 3 台に 1 つずつ置く。どの 1 台をなくしても、残りの 2 台で読み戻せる。その次に、同じ部品を、本人が招いた 5〜8 人の端末へ広げ、預かった 1 人では読めない書庫にする（読める条件と、守れない事は 3.10）。

- **減らす手間**: [6 種](../../docs/services/eve-effort-ledger-20270101.md)のうち「探す」と「手続き」。端末をなくした後に、鍵や文章を探し回る手間と、控えを作る手続きを減らす。測る物は、預ける時に押す回数（候補の線: 3 台で合わせて 5 回まで。最初の本だけは、復元の鍵を入れる 2 回が加わり、7 回。**押す回数のほかに、QR を読む 2 回と、4 桁の見比べ 2 回がある**）、戻す時に押す回数（候補の線: 2 回まで。ほかに、QR を読む 1 回）、戻すまでの秒。数え方は 12.9。

## 先に読む物（この順）

設計書は長いので、順ごとに、要る章だけを読む。

1. 冒頭の 10 項目と、「本物の文と鍵は、AI に見せない」「第 2 歩の門」の行。
2. 0 章（今の状態）、2 章（言葉）、3.1（作る順）、3.10（だれが読めて、だれが読めないか）。
3. 9 章（作る順と門）、10 章（決めた事）、11 章（やらない事）。
4. 順 1 の前に 12.1〜12.4 と 12.11。順 2 の前に 5.2・5.6・12.7。順 3 の前に 12.5・12.6・12.9・12.10・12.11・14 章。順 4 の前に 3.4・12.8。順 5 の前に 12.11。順 6 の前に 5 章と 15 章。順 8〜順 10 の前に 3.2〜3.9 と 13 章。
5. 試験は 8 章（番号ごとの場面と、期待する結果）。

## 先に要る物（下の 3 つは、設計書の 9 章の文のまま）

- **ほかの設計書を待つ物は、1 つだけ。** 順 1〜順 6 は、どの設計書も待たない（順 5 は、使い捨ての鍵を自分で作る）。順 7 は、[失っても戻せる](../../docs/products/recovery/design-20270101.md)（9 番）の順 1（束ねる道具）と順 2（非公開の置き場）が済んだ後に行う。置き場が無い間は、入れる所が無いためである。順 7 は、ほかのどの順も止めない。
- 本人が、本物の鍵で使い始めるのは、順 1〜順 5 と、9 番の順 3（鍵の紙）が済んだ後である（12.11）。
- 順 8 のブランチは、順 5 の記録がある後に始める。**順 8〜順 10 を main に入れるのは、上の門を通った後だけ。** 順 6 の、先行研究の結果は、順 8 を止めない（研究と製品は別。1 章）。順 6 で足す法務の問いは、答えが出るまで、順 8〜順 10 を main に入れる事を止める。

- [手間の通帳](../../docs/services/eve-effort-ledger-20270101.md)は待たない。`lib/eve-effort.ts` が main に入っていれば、順 3 で使う。

**第 2 歩の門（設計書の文のまま）**

第 1 歩（順 1〜順 7）は、この設計のまま作ってよい。

**第 2 歩の門。** **第 2 歩（順 8〜順 10）のコードは、次の 3 つがそろうまで main に入れない。**

1. 13 章の作り（鍵・分け前・読む許し・取り消し・知らせ・新しい携帯）を、この設計書を書いた担当でも、点検した担当でもない目で、もう 1 回点検した記録。見つかった穴と、直した事を、作業票 481 に書く。
2. 第 2 歩の試験の全部（案内役が悪い時の試験を含む）。案内役が悪い時の試験は、M31・M33〜M37・M42 である。コードと試験は、main に入れない作業用のブランチの上で作る。
3. 15 章の法務の問いの答え。

そろうまで、設定 `NOAH_MEMORY_GUILD` は、本人にも開けない。動かしてよいのは、運営の試しの書庫だけで、手元の環境で、架空の文だけを預ける。本番の D1 に、第 2 歩の表を作らない。

## やる事（順 1〜順 10。1 つの順が 1 つの PR）

どの PR も、`npm run typecheck`・`npm run lint:product`・その順の試験・`npm run verify` を通す。設定は、全部閉じたまま入れる。

### 順 1. 計算の芯と、本の形

- **変えるファイル**: 新: `lib/noah-memory-rules.ts`・`lib/noah-memory-codec.ts`・`lib/noah-memory-book.ts`・`lib/noah-memory-key.ts`（復元の鍵の形。12.11）・`docs/noah/memory-format.md`・04 の書式の 1 枚（もうある。実装に合わせて直す）
- **通す試験**: M1・M2・M5・M10・M12・M13・M16〜M20（M20 は、リンクの計算の分）・M45・M46
- **終わりの条件**: 見本の値が 1 字も違わない。画面はまだ無い

**確かめの命令**: `npm run typecheck`・`npm run lint:product`・`node --experimental-strip-types --test tests/noah-memory-codec.test.mjs tests/noah-memory-book.test.mjs`・`npm run verify`

試験のファイル: `tests/noah-memory-codec.test.mjs` に M1・M2・M10・M12・M16。`tests/noah-memory-book.test.mjs` に M5・M13・M17・M18・M19・M20（リンクの計算の分。画面の分は順 3）・M45・M46。鍵の形の試験は、試験の中で作った使い捨ての鍵で行う。**鍵の字を、試験のファイルにも書かない**（その場で組み立てる）。

**足す名前**

- `lib/noah-memory-rules.ts`: `MEMORY_OWN_N`・`MEMORY_OWN_K`・`MEMORY_BOOK_MAX_BYTES`・`MEMORY_CHUNK_BYTES`・`MEMORY_QR_MAX_CHARS`・`MEMORY_TITLE_MAX`・`MEMORY_DRILL_DAYS`、型 `MemoryCode`（14 章の符号）。
- `lib/noah-memory-codec.ts`: `gfMul`・`gfDiv`・型 `Part`・`makePieces`・`joinPieces`・`splitKey`・`joinKey`・`arriveRate`・`piecesFor`。
- `lib/noah-memory-book.ts`: 型 `MemoryBook`・`MemoryPieceBox`・`OpenResult`、関数 `sealBook`・`openBook`・`readPieceBox`・`bookDigest`・`bookCode`・`pieceLink`・`readPieceLink`。
- `lib/noah-memory-key.ts`（復元の鍵の形。通信も保存もしない。記録にも何も書かない）: 型 `RecoveryKeyInfo`、関数 `readRecoveryLines`・`readRecoveryFile`・`recoveryKeys`・`recoveryFile`。形と決まりは、下の「型と関数」の「復元の鍵」（12.11）。

**手順**

1. `lib/noah-memory-codec.ts` は import を 0 にする。通信も保存もしない。計算は、設計書の 12.3 の式 1 本だけを使う。5.2 の小さい例の係数は使わない。
2. 暗号と照合値は、ブラウザの道具（Web Crypto）を使う。新しいパッケージを入れない。手順は、12.4 の「暗号の手順」の 1〜6 を、そのとおりに書く。
3. `random` を呼ぶ順を固定する: 本の番号（16。渡された時は呼ばない）→ 本の鍵（32）→ 鍵の分け方の乱数（32）。本番では `crypto.getRandomValues` を渡す。
4. `openBook` は、12.4 の「`openBook` の手順」の 1〜8 を、そのとおりに書く。**途中まで解けた文は返さない。**
5. `readPieceBox` の検査は、12.4 の「`readPieceBox` の検査」のとおり。
6. `sealBook` に 61 字以上の題が来た時は `too_large`。
7. M17 は、**設計書の 12.4 の「見本の値」と、1 字ずつ比べる。** 値は、設計書から写す。手で打ち直さない。
8. `docs/noah/memory-format.md` を新しく書く。12.3 の式、12.4 の形、見本の値を、3 ページ以内で書く。コードを見ずに、別の人が同じ道具を作れる事を目指す。**本物の片と鍵は、1 つも書かない。**
9. `lib/noah-memory-key.ts` は、下の「型と関数」の「復元の鍵」のとおりに書く。指紋は、9 番の 3.1 と同じ式で計算し直して比べる。誤りの文にも、記録にも、鍵の字を 1 字も入れない（M46）。
10. 04 の書式の 1 枚は、[noah-shared-memory.md](../../docs/services/noah-shared-memory.md) にもうある。実装で中身が変わった所を直す。

### 順 2. 読み出しの道具と、触って分かる図

- **変えるファイル**: 新: `toolkits/noah-memory/build.mjs`・`toolkits/noah-memory/six-pieces.mjs`（5 で割った余りの計算。`readable(rows)` が、選んだ 3 つで読めるかを返す）・`toolkits/noah-memory/six-pieces.html`（それを束ねた 1 枚）・`toolkits/noah-memory/reader.html`・`public/noah-memory-reader.json`（作る物。git に入れない）。変: `package.json`（`predev`・`prebuild`）・`.gitignore`
- **通す試験**: M8・M11・M23・M30・M48
- **終わりの条件**: 通信を切った PC で、見本の片 2 つから本文が出る

**確かめの命令**: `npm run typecheck`・`npm run lint:product`・`node --experimental-strip-types --test tests/noah-memory-tools.test.mjs`・`npm run verify`

試験のファイル: `tests/noah-memory-tools.test.mjs` に M8・M11・M23・M30・M48（M29 は、順 4 で同じファイルに足す）。

**手順**（設計書の 12.7 を、そのまま写す）

- `toolkits/noah-memory/build.mjs`（新しく作る）が、`lib/noah-memory-codec.ts`・`lib/noah-memory-book.ts`・`lib/noah-memory-key.ts` を、今ある `esbuild` で 1 つの HTML に束ね、`toolkits/noah-memory/reader.html` と、同じ中身を `{"html": "…"}` の形にした `public/noah-memory-reader.json` の 2 つに書く。**`reader.html` は main に入れる。`public/noah-memory-reader.json` は git に入れない。** `.gitignore` に足し、`package.json` の `predev` と `prebuild` の、`node toolkits/eve-eleven/build.mjs --site` の隣で `node toolkits/noah-memory/build.mjs --site` を動かして、毎回作る。`--site` は JSON だけを書く。何も付けない時は、`reader.html` だけを書く。`public` に `.html` を直接置かない。本番の入口（`services/sky-web/main-page-policy.mjs` の `mainPageStatus`）が、一覧に無い `.html` を 404 にするからである（この関数で確かめた。`.json` は通る。`public/eve-eleven.json` と同じやり方。これも git に入っておらず、ビルドが作る）。画面は JSON を読み、`memory-reader.html` という名前のファイルにして渡す。HTML に通信を止める札（`default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'`）を付ける。
- 道具がする事は 1 つ: 片のファイルを 2 つ以上選ぶか、片のリンクを貼ると、本文を出す。復元の鍵の形の本は、字を出さず、番号と指紋と［鍵のファイルに保存］だけを出す。保存も通信もしない。インターネットが無い PC でも、ファイルを開けば動く。
- 預ける画面の終わりに、［読み出しの道具も保存する］を置く（任意）。
- 手順書は `docs/noah/memory-format.md`（新しく作る）。12.3 の式、12.4 の形、見本の値を、3 ページ以内で書く。コードを見ずに、別の人が同じ道具を作れる事を目指す。公開のリポジトリに置くので、**本物の片と鍵は 1 つも書かない。**

**触って分かる図**（設計書の 5.6）

- `toolkits/noah-memory/six-pieces.mjs` に、5 で割った余りの計算と `readable(rows)` を書く。`six-pieces.html` は、それを束ねた 1 枚で、通信しない。初めは「そのまま写した 6 つ」と「5.2 の 6 つ」を並べ、3 つを押すと、読めるか読めないかと、20 通りのうち何通り読めるか（8 と 20）が出る。図の下に「小さい例です。本物の計算は、別の数の集まりを使います（12.3）」と書く。

### 順 3. 端末の保存と、画面

- **変えるファイル**: 新: `lib/noah-memory-store.ts`・`lib/noah-memory-server.ts`・`lib/noah-i18n-memory.ts`・`components/noah-memory.tsx`・`components/noah-memory.module.css`・`app/api/noah/shared-memory/route.ts`。変: `components/noah-shared-compute.tsx`（タブ）・`app/noah/shared-compute/page.tsx`（`memoryOpen`）・`lib/noah-i18n.ts`・`tests/fixtures/noah/screen.mjs`・`data/repo-areas.json`
- **通す試験**: M20 の画面の分・M21・M22・M28・M32・M44・M47・M49 と `npm run noah:design:check`・`npm run map:check`
- **終わりの条件**: 設定が閉のまま main にある。今ある 4 つのタブの動きが変わらない

**確かめの命令**: `npm run typecheck`・`npm run lint:product`・`node --experimental-strip-types --test tests/noah-memory-ui.test.mjs`・`npm run verify`・`npm run noah:design:check`・`npm run map:check`（`data/repo-areas.json` を直した時は、`AGENTS.md` §1 のとおり、先に `npm run map:sync`）

試験のファイル: `tests/noah-memory-ui.test.mjs` に M20 の画面の分・M21・M22・M28・M32・M44・M47・M49。画面の試験台は `tests/fixtures/noah/screen.mjs`。新しい部品が読むファイルを、この試験台の一覧に足す。IndexedDB は、試験の中の小さい代わりの物で動かす。だから `lib/noah-memory-store.ts` は、DB を開く関数を、引数で受け取れる形にする。

**足す名前**

- `lib/noah-memory-store.ts`: DB `noah-memory-v1`（版 1）、型 `StoredPiece`・`MemoryDrill`、関数 `savePiece`・`listPieces`・`removePiece`・`recordDrill`・`listDrills`・`pruneOld`。
- `lib/noah-memory-server.ts`: `readMemoryConfig`。
- `lib/noah-i18n-memory.ts`: `NOAH_MEMORY_MESSAGES`。形は `lib/noah-i18n-pool.ts` と同じ。**キーは日本語の文そのもの**で、値は英語・簡体字・韓国語・スペイン語・アラビア語の 5 つ。`lib/noah-i18n.ts` の一覧に足す。
- `components/noah-memory.tsx`: `NoahMemory`。

**復元の鍵を入れる所**（12.11。M47・M49）: ［復元の鍵を入れる］を足す。入れる道は、［写した鍵を入れる］と［鍵のファイルを選ぶ］の 2 つ。**鍵の字は、画面に出さない。** 決まりは、下の「型と関数」の「復元の鍵」を、そのまま守る。画面の見本は、設計書の 12.9。

**画面と口**（12.9・12.10）

1. タブは、`components/noah-shared-compute.tsx` の `SHARED_COMPUTE_TABS` の最後に 1 つ足す。キーは `memory`、行き先は `/noah/shared-compute?view=memory#memory-title`。新しいページは作らない。
2. `NoahSharedCompute` の読み込みの `useEffect` は、`view === 'memory'` の時は `/api/noah/shared-compute` と `/plan` を呼ばない。中身は `NoahMemory` だけを出し、`NoahComputePool` を出さない。`WORK_SHARE_VIEWS` は変えない。`aria-current` は `memory` も見る。
3. `app/noah/shared-compute/page.tsx` は、サーバーの側で `readMemoryConfig` を読み、`memoryOpen` を渡す（`export const dynamic = 'force-dynamic'`。渡されない時は `false`）。閉じている時、タブは出さず、画面は `/api/noah/shared-memory` を呼ばない。
4. 押す所は 44 px 以上。色と余白は `DESIGN.md` の段だけを使う。ほかの部品は `noah-unified.module.css` の物を使う。390 px でも 1280 px でも 1 列（QR の横に 4 桁を置く）。画面の見本は、設計書の 12.9。
5. 口は `app/api/noah/shared-memory/route.ts`（GET だけ）。閉: 404 `{ error: 'not_found' }`。開: 200 `{ receive: true, deposit: boolean }`、`Cache-Control: private, no-store`。`deposit` は、`requestUser` と `ownerScopeFor`（`lib/owner-intent.ts`）で今の利用者の印を出し、`NOAH_MEMORY_OWNER_SCOPES` の一覧にある時だけ `true`。本人確認ができない時は `false`。
6. 手間の通帳の `lib/eve-effort.ts` が main に入っていれば、預ける時間を `memory-keep`（種類は `procedure`）、戻す時間を `memory-restore`（種類は `search`）で書く。仕事の番号は乱数で、本の番号を使わない。`rated` は偽。中身・題・4 桁・本の番号は書かない。まだ無ければ、書かない。

**動きと境界（設計書の 12.6 を、そのまま写す）**

**預ける（いちばん初めの端末。たいてい PC）**

1. `/noah/shared-compute?view=memory` を開く。「みんなの計算」の隣のタブである。
2. 題と本文を入れる（貼る・打つ・文字のファイルを 1 つ選ぶ）。本文は、どこへも送らない。
   復元の鍵を預ける時は、本文の欄を使わない。［復元の鍵を入れる］から入れる（12.11）。
3. ［3 つに分ける］を押す。`sealBook` が 3 つの入れ物を作る。**作った直後に、1 と 2、1 と 3、2 と 3 の 3 通りで `openBook` を動かし、元の文と同じかを比べる。** 1 通りでも違えば、何も保存せず `seal_check_failed` を出す。
4. 1 つめを、この端末に保存する。`persist()` が `false` の時は、［ファイルに保存して置く］を出す。この時だけ、押す回数が 1 回増える。片を置いた後の画面には、どの端末でも、「戻す時も、このブラウザで開いてください。」を出す。
5. 2 つめを出す。リンクが 1,200 字以内なら QR、超えたらファイル（名前は `memory-<4 桁>-2.json`）。ファイルで渡した時は、もう 1 台で同じ画面を開き、［片のファイルを選ぶ］で選ぶ。もう 1 台の携帯のカメラで QR を読むと、その携帯で同じ画面が開く。携帯の画面に 4 桁が出る。4 桁が同じなら、携帯で［この端末に置く］を押す。`persist()` が認められない端末では、［ファイルに保存して置く］に変わる。
6. 預けた端末で［3 つめへ］を押し、3 台目で同じ事をする。
7. ［終わる］を押すと、預けた端末のメモリから、本文・鍵・2 つめ・3 つめを捨てる。元のファイルは消さない。

押す回数は、預けた端末で 3 回（分ける・3 つめへ・終わる）、ほかの 2 台で 1 回ずつ。合わせて 5 回。押す回数のほかに、QR を読むのが 2 回、4 桁の見比べが 2 回ある。

**戻す（元の端末が無い時）**

1. 残った端末の 1 台で、同じ画面を開く。置いてある片が、4 桁と保存した日で並ぶ。一覧の下に、いつも［片のファイルを選ぶ］を置く（ファイルで保存した片と、ファイルで渡された片を読む所。2 つ以上を一度に選べる）。**片は、置いた時のブラウザの中にある。** 同じ端末でも、別のブラウザや、ホーム画面に置いたアプリからは、見えない。片が 1 つも並ばない時は、「この端末のこのブラウザには、片がありません。置いた時と同じブラウザで開くか、保存したファイルを選んでください。」と出す。
2. もう 1 台で片を選び、［QR を出す］（大きい本は［ファイルを出す］）を押す。
3. 初めの 1 台のカメラで QR を読む（または、［片のファイルを選ぶ］で選ぶ）。選んだ片は、リンクで届いた片と同じに扱う（受け取っただけでは保存しない）。**同じ本の片がその端末にもあれば、［戻す］を押さなくても、その場で `openBook` を動かす。**
4. 題と本文を出す。［写す］と［ファイルに保存］を置く。本文が復元の鍵の形の時は、字を出さず、番号と指紋だけを出す（12.11）。結果を `drills` に 1 行書く。

**届いた片を受け取る時の決まり**

- `#piece=` を読んだら、すぐに `history.replaceState` で `#` から後ろを消す。画面を読み直しても、2 回目の受け取りは起きない。
- 受け取っただけでは保存しない。4 桁と大きさと日付を出し、本人が押した時に保存する。知らない人が片のリンクを送っても、勝手に置かれないためである。
- 第 1 歩の画面が `fetch` で呼ぶのは、設定を聞く GET と、読み出しの道具の JSON を読む GET の 2 つだけ。片・鍵・題・本文・4 桁は送らない。

**境界**

| 場面 | 動き |
| --- | --- |
| 題か本文が空（空白だけも同じ） | ［3 つに分ける］を押せない。理由は `empty` |
| JSON のバイト数が 8 MiB を超える | `too_large`。分けない |
| 同じ片をもう一度受け取る | `same`。「もう置いてあります」と出し、行を増やさない |
| 2 つのタブで同時に保存する | IndexedDB の 1 つの処理の中で「読んで、無ければ書く」をする。後の方は `same` |
| 通信が切れている | 開いている画面なら、預ける・戻すは動く。画面を開けない時は、読み出しの道具（12.7）を使う |
| 保存が失敗する（空きが無い、私的な窓） | `storage_failed`。ファイルで保存する道を出す |
| 預ける途中で画面を閉じた | 1 台目の片だけが残る。次に開いた時に「2 つめと 3 つめが、まだです」と出し、［やり直す］を置く。やり直しは、新しい版で 3 つとも作る |
| 設定が閉じている | タブを出さない。`#piece=` が付いていても保存しない。「今は受け付けていません」と、読み出しの道具の場所を出す |
| 形の名前が新しい（`noah-memory/2` など） | `unsupported`。中身を触らない |

### 順 4. 応える割合の道具

- **変えるファイル**: 新: `toolkits/noah-memory/answer-rate.mjs`
- **通す試験**: M29
- **終わりの条件**: Codex が、1 台の PC の 3 つのブラウザの窓で 1 時間動かし、窓を閉じた分が `null` になる。**本人の端末での 7 日は、使い始める時の事で、この順の終わりに入れない**（10 章）

**確かめの命令**: `npm run typecheck`・`npm run lint:product`・`node --experimental-strip-types --test tests/noah-memory-tools.test.mjs`・`npm run verify`

試験のファイル: `tests/noah-memory-tools.test.mjs` に M29。

**終わりの確かめ**: Codex が、1 台の PC の 3 つのブラウザの窓で 1 時間動かし、閉じた窓の分が `null` になる事を見る。本人の端末での 7 日は、使い始める時の任意の事で、この順の終わりに入れない。

**道具の作り**（設計書の 12.8 を、そのまま写す）

置き場所は `toolkits/noah-memory/answer-rate.mjs`（新しく作る。Node だけで動く）。**中身は何も預けない。**

**使うのは、本人が使い始めた後で、任意である。** 道具を作る順 4 は、これを待たない。

1. Codex が、本人の PC で `node toolkits/noah-memory/answer-rate.mjs --days=7` を動かす。同じ Wi-Fi の中だけで待つ。外の住所では動かない（`privateAddress` で確かめる）。
2. 端末ごとに、中身の無いページの QR を出す（端末は `a`・`b`・`c` の 3 つ）。本人は、それぞれの端末で QR を 1 回ずつ読む（合わせて 3 回。約 2 分の見込み）。開いたまま使い続けなくてよい。それが、測りたい実際の姿である。
3. 道具は 10 分に 1 回、3 台を呼ぶ。30 秒以内に返事が来たかと、かかったミリ秒だけを、1 行ずつファイルに書く。
4. 7 日の後に、`summarize` が表を出す: 時間帯（0〜23 時）ごとの応える割合、応えるまでの秒の中央の値、3 台が同時に応えなかった割合、`piecesFor` が出す片の数。

```ts
type AnswerRow = { at: string; device: 'a' | 'b' | 'c'; ms: number | null }   // null は、30 秒以内に返事が無かった
export function summarize(rows: readonly AnswerRow[]): {
  byHour: { hour: number; calls: number; answered: number; medianMs: number | null }[]
  allMissed: number        // 3 台とも応えなかった回の割合（0〜1）
  worstRate: number        // いちばん悪い時間帯の、応える割合
  pieces: number           // piecesFor(worstRate, 4, 0.99)
}
```

定数は、道具の中の `EVERY_MS`（600,000）・`WAIT_MS`（30,000）・`DAYS`（7）。同じ Wi-Fi の中の数なので、外にいる時の割合は分からない。結果の表に「家の Wi-Fi の中だけ」と必ず書く。

### 順 5. 使い捨ての鍵で、最後まで一周

- **変えるファイル**: コードは変えない。Codex が、手元の環境で `NOAH_MEMORY` を開け、別々の保存場所を持つブラウザ 3 つ（1 つは携帯の幅）で行う
- **通す試験**: M13 の 3 通りと M47 を、画面で
- **終わりの条件**: 架空の本と、使い捨ての鍵の本が、どの 2 つでも戻せた記録が、作業票 481 に 1 行ある。これが済んだら、本人が使い始められる（12.11）

**確かめの命令**: コードは変えない。記録を足す PR では `npm run verify`。

**手順**

1. Codex が、手元の環境で `NOAH_MEMORY` を開ける。本番の設定は使わない（本番の設定を開けるのは、本人である）。
2. 別々の保存場所を持つブラウザ 3 つ（1 つは携帯の幅）を使う。本人の端末は使わない。
3. 使い捨ての鍵は、その場で 32 バイトの乱数から作る。架空の本と、使い捨ての鍵の本で、M13 の 3 通りと M47 を、画面で通す。**本物の鍵と文は、使わない。**
4. どの 2 つでも戻せた事を、この票の「順 5 の記録」に 1 行書く。

**最初の本の順番**（設計書の 12.11 を、そのまま写す。2 は、本人が使い始める時の事で、この順の作業ではない）

[失っても戻せる](../../docs/products/recovery/design-20270101.md)の鍵の控えは、紙と、パスワードの置き場の 2 つが先である。**第 1 歩は、その 2 つに代わる物ではなく、3 つ目の控えである。** 順番は次のとおり。

1. **AI がする所まで（順 5）。** Codex が、使い捨ての鍵と架空の本で、同じ画面と手順を最後まで通す。使い捨ての鍵は、その場で 32 バイトの乱数から作る。
2. **本人がする 1 回（使い始める時）。** 9 番の鍵の紙が済んだ後に、本人が、自分の端末で行う。
   1. PC でタブを開き、［復元の鍵を入れる］を押す。
   2. パスワードの置き場の「rock の復元の鍵」から、本人が鍵の 2 行を写す。［写した鍵を入れる］を押す。
   3. 画面に出た番号と指紋が、紙と同じなら、［3 つに分ける］から先は 12.6 と同じ。
   4. 続けて、2 台で 1 回戻す。元の PC を使わない 2 台で行うと、いちばん確かである。
3. 本人が「戻せた」と言った時に、その日付だけを、復元の練習の記録に書く。番号・指紋・片は書かない。本人に記録を頼まない。端末の `drills` には、自動で 1 行残る。

**本物の鍵の画面を、AI は開かない・読まない・写真に撮らない。** 9 番の 3.2 と同じ決まりである。2 の間、Codex も Claude も、ブラウザの道具と画面の写真を使わず、写し取りの領域と鍵のファイルを読まない。片の QR が 2 つあれば鍵が戻るので、QR だけの画面も同じに扱う。本人が AI との会話の中で困った時は、画面に出た理由の文だけを聞く。鍵・片・QR・リンクを、会話・記録・リポジトリに残さない。この決まりは、第 2 歩の紙の控えと、本人の本物の文にも当てる。

### 順 6. 先行研究との比べ

- **変えるファイル**: 新: `docs/noah/memory-prior-work.md`。変: `docs/noah/legal-questions.md`（15 章の 4 つ）
- **通す試験**: 無い（読む仕事）
- **終わりの条件**: 5.4 の 4 つと Filecoin の中身を読み、5.5 の「先行手法より良い」の行の比べる相手ごとに、数か「同じ条件の数は無い」を書いた。午後の版の直し残し（読む時に直す方式と控えの方式を分ける、論文の題名の取り違え。C371.018）も直した

**確かめの命令**: `npm run typecheck`・`npm run lint:product`・`npm run verify`（この順に試験は無い）。

**手順**

1. 5.4 の表の 4 つ（AONT-RS、Proactive Secret Sharing、抜き打ちの確かめの先例の Permacoin と Arweave の方式、5.2 の D）と Filecoin の中身を読み、`docs/noah/memory-prior-work.md` に書く。5.5 の表の「先行手法より良い」の行の比べる相手（そのままの複製、符号と別の修復、作り直しの通信を減らす符号、読む時に直す方式、5.4 の A〜C、Filecoin）ごとに、数か「同じ条件の数は無い」を書く。
2. 午後の版の直し残しを直す: 読む時に直す方式と控えの方式を分ける。論文の題名の取り違え（C371.018）。
3. [弁護士と税理士への質問](../../docs/noah/legal-questions.md)に、設計書の 15 章の 4 つの問いを足す。**番号は決めない。** 足す時の、最後の次の番号から付ける。**聞くのは本人で、Codex は問い合わせを送らない。**
4. 4 つの答えが出るまで、順 8〜順 10 のコードを main に入れない。順 6 の先行研究の結果は、順 8 を止めない。

### 順 7. 本文の控え

- **変えるファイル**: コードは変えない
- **通す試験**: 無い
- **終わりの条件**: 本人の手元にだけある設計書の本文（朝の版 5 つ、午後の版 6 つ）が、暗号のまま、[復元](../../docs/products/recovery/design-20270101.md)の非公開の置き場にある。Codex が、本人の機械の上で、9 番の `seal.py` を使い、`kind` を `research` にして入れる。本人の操作は要らない

**確かめの命令**: コードは変えない。記録を足す PR では `npm run verify`。

**手順**

1. **ほかの設計書を待つのは、この順だけ。** [失っても戻せる](../../docs/products/recovery/design-20270101.md)（9 番。[作業票 479](479-recovery-without-one-mac.md)）の順 1（束ねる道具）と順 2（非公開の置き場）が済んだ後に行う。順 7 は、ほかのどの順も止めない。
2. Codex が、本人の機械の上で行う。本人の操作は要らない。
3. 本人の手元にだけある設計書の本文（朝の版 5 つ、午後の版 6 つ）を、9 番の `seal.py` で、`kind` を `research` にして、暗号のまま、非公開の置き場に入れる。平文は、公開のリポジトリにも、この票にも書かない。

### 順 8. 第 2 歩の計算と、紙の控え

- **変えるファイル**: 新: `lib/noah-memory-guild.ts`・`lib/noah-memory-paper.ts`。変: `lib/noah-memory-rules.ts`
- **通す試験**: M3・M4・M9・M14・M15・M24・M25・M26・M33〜M40・M42
- **終わりの条件**: サーバー無しで、模擬の 9 台の間で一周する

**確かめの命令**: `npm run typecheck`・`npm run lint:product`・`node --experimental-strip-types --test tests/noah-memory-guild.test.mjs`・`npm run verify`

試験のファイル: `tests/noah-memory-guild.test.mjs` に M3・M4・M9・M14・M15・M24・M25・M26・M33〜M40・M42。

**始める前に**: 順 5 の記録がある事。**この順のコードは、門を通るまで main に入れない。** main に入れない作業用のブランチの上で作る。

**足す名前**

- `lib/noah-memory-rules.ts`: 13.2 の定数（下の「守る名前と形」の表）。
- `lib/noah-memory-guild.ts`: 通信も保存もしない計算だけ。型 `OwnerKeyShare`・`GuildBook`・`GuildPiece`・`HolderShare`・`Member`・`Permit`・`Knock`・`Parcel`・`WrapPurpose`・`WrapInfo`、関数 `guildShape`・`placePieces`・`bookSecrets`・`splitOwnerKey`・`joinOwnerKey`・`sealGuildBook`・`openGuildBook`・`guildDigest`・`macFor`・`macOk`・`makePermit`・`permitOk`・`secondPathOpen`・`wrapFor`・`unwrapWith`。
- `lib/noah-memory-paper.ts`: `paperLines`・`readPaper`。

**手順**（設計書の 13.1〜13.4・13.6）

1. 鍵は 13.1 のとおりに組み立てる。`A = HKDF-SHA256(O, 塩 = 本の番号 16 バイト, 情報 = "noah-memory/1 owner|<版>", 32 バイト)`、`B = K XOR A`。1 本目の道は `B` を 5 人のうち 3 人に分ける。2 本目の道（選んだ本だけ）は `K` を 5 人のうち 4 人で分ける。**`B` の分け前と `K` の分け前の乱数は、別々に新しく引く。**
2. **同じ版で、本を 2 回閉じない。** 送り直す時は、前に作った箱をそのまま送る。作り直す時は、版を必ず 1 上げる。
3. 信頼する 1 人は、鍵の持ち手 5 人とは別の人にする。`MEMORY_GUILD_MIN` の数にも、群の数にも入れない。
4. `openGuildBook` の順、`guildDigest` の材料、端末の確かめの文字（用途ごと）、鍵の分け前を閉じる手順 1〜4 は、13.2 のとおり。**同じ使い捨ての鍵で、2 つ閉じない。**
5. 紙の控えの形は 13.3 のとおり（11 バイトずつ 3 行。行ごとに確かめ 1 バイト。字は 32 種類）。合わない時は、どの行が違うかを言う。
6. 置き方は 13.4 の表（群の数 → 片の数と、戻すのに要る数。4 以下は始めない）。
7. 読む・取り消す・携帯をなくした・直すの動きは、13.6 の 1〜6 のとおり。

### 順 9. 案内役

- **変えるファイル**: 新: migration 1 つ（一緒に直す物は 13.5）・`lib/noah-memory-guild-store.ts`・`lib/noah-memory-guild-api.ts`。変: `app/api/noah/shared-memory/route.ts`
- **通す試験**: M6・M7・M27・M31・M41・M43 と、`npm run schema:check`・`npm run database:check`。M33・M35・M37 は、口を通してもう一度
- **終わりの条件**: `NOAH_MEMORY_GUILD` が閉のまま。今ある表の定義が変わらない

**確かめの命令**: `npm run typecheck`・`npm run lint:product`・`node --experimental-strip-types --test tests/noah-memory-guild.test.mjs`・`npm run verify`・`npm run schema:check`・`npm run database:check`

試験のファイル: `tests/noah-memory-guild.test.mjs` に M6・M7・M27・M31・M41・M43。M33・M35・M37 は、口を通してもう一度通す。

**足す名前**

- `lib/noah-memory-guild-store.ts`（表の読み書き）と `lib/noah-memory-guild-api.ts`（処理）。
- `app/api/noah/shared-memory/route.ts` に `POST` を足す。設定 `NOAH_MEMORY_GUILD`（既定は閉。`on` の時だけ開く）が閉じている間は 404。

**手順**（設計書の 13.5）

1. migration は、足すだけを 1 本。**番号は決めない。** ファイルの名前は `<次の番号>_noah_memory.sql` で、`drizzle/` と `drizzle-main/` の両方に同じ中身で置く。2 回流しても同じになる。今ある表は、1 つも変えない。SQL の全文は、下の「表」の節にある。1 字も変えずに写す。
2. 一緒に直す物: `drizzle/meta/_journal.json` と `drizzle-main/meta/_journal.json`（`when` は、今の最後の値より大きくする）、`db/schema.ts`、`data/database-status.json`、`tests/database-status.test.mjs` と `tests/migration-union.test.mjs` の一覧（今ある行は変えない）。
3. 口の `action` と、箱の `kind` ごとの中身は、下の 2 つの表のとおり。`open`・`invite` は、本人確認があり、`NOAH_MEMORY_OWNER_SCOPES` にある人だけ。`join`・`rejoin` は、本人確認がある人だけ。ほかの全部は、端末の番号と、その端末だけの合言葉で確かめる（形は今の `authenticateDevice` と同じ。表は別）。その端末の書庫の外の物は、404 にする。
4. **サーバーに、平文・本の鍵・`O`・`A`・`B`・取り消す前の札・本の題を送らない。**
5. 本番の D1 へは、門を通って main に入った後に、`AGENTS.md` §6 の「足す migration」の 4 つの条件で当てる。それより前に、本番の D1 に第 2 歩の表を作らない。

### 順 10. 第 2 歩の画面

- **変えるファイル**: 変: `components/noah-memory.tsx`・`lib/noah-i18n-memory.ts`・`lib/noah-memory-store.ts`（版 2。13.2）
- **通す試験**: M32（第 2 歩の見本の画面も）・M50 と、M3・M14・M24 の文
- **終わりの条件**: 架空の 6 人で、預ける・読む・携帯をなくす・やめるの 4 つが、画面だけで通る

**確かめの命令**: `npm run typecheck`・`npm run lint:product`・`node --experimental-strip-types --test tests/noah-memory-ui.test.mjs tests/noah-memory-guild.test.mjs`・`npm run verify`・`npm run noah:design:check`

試験のファイル: M50 は `tests/noah-memory-guild.test.mjs`、M32（第 2 歩の見本の画面も）は `tests/noah-memory-ui.test.mjs`（8 章の「試験のファイル」の分け方）。M3・M14・M24 は `tests/noah-memory-guild.test.mjs` にある。この順では、期待する結果の文が、画面に出る事も確かめる。

**手順**（設計書の 13.7 と 4 章）

1. 同じタブの中に、「自分の端末」と「招いた人」の切り替えを置く。新しいページは作らない。
2. 預ける時・状態・足りない時の見本は、設計書の 4 章。鍵の置き場所を決める・読ませる・取り消した・信頼する 1 人の画面の見本は、13.7。
3. 文は `lib/noah-i18n-memory.ts` に足す。キーは、13.7 と 4 章の見本の文。4 章の「8 つの片」と「元気な片 7 / 8」の数は、`8 つ` を `{n} つ`、`元気な片 {m} / {n}` というキーにして、13.4 の数を入れる。本の題は `{title}`、人の名前は `{name}`。
4. 画面では、「預かると申し込んだ人」「今、片を預かっている人」「今、本を開ける人」を別々に出す。
5. 390 px と 1280 px で、はみ出し 0、44 px より小さい押す所 0（M32。第 2 歩の見本の画面も）。
6. 端末の保存を版 2 にする（M50。下は、設計書の 13.2 の文と表のまま）。

- **端末の保存（`lib/noah-memory-store.ts` の DB `noah-memory-v1` を、版 2 にする。順 10）。** 版 1 の `pieces` と `drills` は変えない。置き場を 5 つ足すだけである。

| 置き場 | 鍵 | 中身 |
| --- | --- | --- |
| `guildDevice` | `guildId` | 端末の番号、役、合言葉、公開鍵、取り出せない秘密の鍵（`CryptoKey`）、招きの番号と乱数、本人の鍵の分け前（`OwnerKeyShare`。持つ端末だけ） |
| `guildMembers` | `['guildId', 'deviceId']` | 本人の端末だけ。`Member` と、招きの番号・乱数・`confirmedAt` |
| `guildHeld` | `['bookId', 'version', 'kind']` | `GuildBook`、預かった `GuildPiece`、`HolderShare` |
| `guildKnocks` | `['bookId', 'version']` | `Knock`、読む人の公開鍵 |
| `guildPending` | `id` | 送る前の箱（同じ物を送り直すため）、読む人の使い捨ての鍵の組と期限 |

- 第 1 歩のコードが終わった、と言うのは順 5 まで済んだ時。**第 1 歩が使えた、と言うのは、本人が、本物の鍵を 3 台に預け、2 台で戻せた時。** 第 2 歩が終わった、と言うのは、本人が招いた 5 人以上で、元の端末といつもの案内役を使わずに 1 冊を戻した時。

**戻し方。** 設定を閉じれば、タブと口は消える。端末に置いた片と、案内役の行は残る。置いた片は、設定が閉じていても、読み出しの道具で読める。表は消さない。**戻せない物が 1 つある: 読んだ人の手元の文。**

## だれが読めて、だれが読めないか（設計書の 3.10 を、そのまま写す）

| だれ | 読めるか |
| --- | --- |
| 第 1 歩の端末 1 台 | 読めない。2 台そろえば読める |
| 第 2 歩の、預かる 1 人 | 読めない |
| 鍵の持ち手が組んだ時 | 2 本目の道を作った本は、4 人で読める。作っていない本は、5 人全員でも読めない。本人の鍵の分け前が 2 つ加われば、3 人で読める |
| 案内役（保存した物から） | **読めない。** ただし、暗号文・行き先・時刻のほかに、本の大きさ・版・照合値・だれの端末があるかを見る |
| 画面を配る側 | **悪い画面を配れば、打った文は読める。** ブラウザで暗号にする作りでは、ここは防げない。保存した読み出しの道具（12.7）は、後から書き換えられない |

案内役ができて、防げない事は 3 つある。箱を届けない事、知らせや取り消しを隠す事、古い名簿や古い本の目録を返す事。どれも、文を読めるようにはしない。ただし、2 本目の道の取り消しを隠されると、持ち手 4 人が、本人の取り消しを知らずに開ける。

## 守る名前と形

**12 本で同じにした決まり**（どの作業票でも、このとおりにする）:

- 設定は、閉じたまま main に入れる。開けるのは本人。
- migration は、足すだけ。番号は設計書で決めない。PR を出す時の、main の次の番号を付ける。`drizzle/` と `drizzle-main/` の両方に、同じ中身で置く。
- 型 `KeptLine`（依頼の何文目かと、その文の原文）と、関数 `phoneSentences`（依頼を文に分ける）は、今ある `lib/eve-phone.ts` に 1 つだけ置く。先に入る PR が足し、後の PR は足さずに使う。
- [質問の表](../../docs/noah/legal-questions.md)に足す問いは、番号を決めない。足す時の、最後の次の番号を付ける。
- 新しいページは作らない。今ある画面の、使う場所に足す。
- 試験の番号の記号は、設計書ごとに 1 字（E・V・S・C・N・Y・P・T・R・F・M・H）。作る順は、どの設計書も「順 1、順 2…」と呼ぶ。試験は、全部、作る順のどれかに入っている。
- 画面の文は、その画面が今使っている辞書に置く（多くは `lib/noah-i18n-*.ts` で、キーは日本語の文そのもの）。置き場所は、各設計書の「文の一覧」に書いてある。

**鍵と本文の決まり**（設計書の 6 章の文のまま）: 預ける本文・鍵・片は、Eve にも、どのモデルにも渡さない。この設計の順には、Eve の側のコードは無い。

### ファイル

新しく作る: `lib/noah-memory-rules.ts`・`lib/noah-memory-codec.ts`・`lib/noah-memory-book.ts`・`lib/noah-memory-key.ts`・`lib/noah-memory-store.ts`・`lib/noah-memory-server.ts`・`lib/noah-i18n-memory.ts`・`lib/noah-memory-guild.ts`・`lib/noah-memory-paper.ts`・`lib/noah-memory-guild-store.ts`・`lib/noah-memory-guild-api.ts`・`components/noah-memory.tsx`・`components/noah-memory.module.css`・`app/api/noah/shared-memory/route.ts`・`toolkits/noah-memory/`（`build.mjs`・`reader.html`・`six-pieces.mjs`・`six-pieces.html`・`answer-rate.mjs`）・`docs/noah/memory-format.md`・`docs/noah/memory-prior-work.md`・migration `<次の番号>_noah_memory.sql`。

変える: `components/noah-shared-compute.tsx`・`app/noah/shared-compute/page.tsx`・`lib/noah-i18n.ts`・`tests/fixtures/noah/screen.mjs`・`data/repo-areas.json`・`package.json`・`.gitignore`・`docs/noah/legal-questions.md`・`db/schema.ts`・`data/database-status.json`・`drizzle/meta/_journal.json`・`drizzle-main/meta/_journal.json`・`tests/database-status.test.mjs`・`tests/migration-union.test.mjs`。

### 定数（全部「候補」。置き場所は `lib/noah-memory-rules.ts`）

第 1 歩（12.2）:

| 定数 | 値 | 意味 |
| --- | ---: | --- |
| `MEMORY_OWN_N` / `MEMORY_OWN_K` | 3 / 2 | 第 1 歩の片の数と、戻すのに要る数 |
| `MEMORY_BOOK_MAX_BYTES` | 8,388,608 | 1 冊の上限（8 MiB） |
| `MEMORY_CHUNK_BYTES` | 262,144 | 1 区間の大きさ（256 KiB） |
| `MEMORY_QR_MAX_CHARS` | 1,200 | QR に入れる URL の字の上限。超えたらファイルで渡す |
| `MEMORY_TITLE_MAX` | 60 | 本の題の字の上限 |
| `MEMORY_DRILL_DAYS` | 30 | 戻す練習を、次に勧めるまでの日数 |

第 2 歩（13.2）:

| 定数 | 値 | 意味 |
| --- | ---: | --- |
| `MEMORY_GUILD_MIN` / `MEMORY_GUILD_MAX` | 5 / 8 | 招く人の数（信頼する 1 人は数えない） |
| `MEMORY_HOLDERS` / `MEMORY_HOLDERS_NEED` | 5 / 3 | 鍵の持ち手の数と、1 本目の道で要る数 |
| `MEMORY_SECOND_NEED` / `MEMORY_SECOND_WAIT_DAYS` | 4 / 30 | 2 本目の道で要る数と、待つ日数 |
| `MEMORY_GUILD_BOOK_MAX_BYTES` | 262,144 | 第 2 歩の最初の 1 冊の上限（1 区間）。日本語で約 8 万 7 千字 |
| `MEMORY_CHECKS` / `MEMORY_CHECK_DAYS` | 60 / 7 | 抜き打ちの問いの数と、聞く間隔 |
| `MEMORY_RELAY_DAYS` | 7 | 受け渡しの箱に置く日数 |
| `MEMORY_LOST_DAYS` | 30 | 応えない片を「欠け」とみなす日数 |
| `MEMORY_PERMIT_HOURS` | 24 | 読む許しの期限。持ち手の画面は、いつも開いているとは限らないので、1 日待つ |
| `MEMORY_RELAY_MAX_CHARS` | 196,608 | 箱 1 つの中身の上限。SQL の `CHECK` と同じ数 |

### 型と関数（設計書のコードを、そのまま写す）

```ts
// lib/noah-memory-codec.ts（新しく作る。import は 0。通信も保存もしない）
export function gfMul(a: number, b: number): number          // 0〜255 どうしの掛け算
export function gfDiv(a: number, b: number): number          // b が 0 の時は Error('gf_zero')
export type Part = { x: number; bytes: Uint8Array }          // x は 1〜n の番号
export function makePieces(data: Uint8Array, k: number, n: number): Part[]
  // data の長さは k の倍数。違えば Error('piece_length')。返す片の長さは data.length / k
export function joinPieces(parts: readonly Part[], k: number): Uint8Array
  // 違う x が k 個そろわない時は Error('need_more')。多い時は、x の小さい方から k 個を使う
export function splitKey(secret: Uint8Array, k: number, n: number, random: (bytes: number) => Uint8Array): Part[]
  // random(32 × (k-1)) を 1 回だけ呼ぶ。c1 は頭の 32 バイト、c2 は次の 32 バイト…
export function joinKey(parts: readonly Part[], k: number): Uint8Array
export function arriveRate(n: number, k: number, rate: number): number   // 3.4 の表の計算（二項分布）
export function piecesFor(rate: number, k: number, target: number): number  // target を満たす最小の n。1,000 を超えたら 1,000
```

```ts
// lib/noah-memory-book.ts（新しく作る。使うのは noah-memory-codec と Web Crypto だけ）
export type MemoryBook = {
  format: 'noah-memory/1'
  id: string               // 本の番号。乱数 16 バイトの base64url（22 字）
  version: number          // 1 から。預け直すたびに 1 増える
  createdAt: string        // ISO の時刻（UTC）
  k: number                // 戻すのに要る片の数
  n: number                // 片の数
  plainBytes: number       // 手順 1 の JSON のバイト数
  chunks: number           // 区間の数 = ceil(plainBytes / MEMORY_CHUNK_BYTES)
  keyCheck: string         // SHA-256("noah-memory/1 key" ＋ 本の鍵)。base64url 43 字
  pieceSha256: string[]    // 片ごとの照合値。並びは x = 1〜n
  shareSha256: string[]    // 鍵の分け前ごとの照合値。並びは x = 1〜n
}
export type MemoryPieceBox = {
  format: 'noah-memory-piece/1'
  book: MemoryBook         // 3 つの入れ物で、同じ中身
  index: number            // x。1〜n
  share: string            // 鍵の分け前。32 バイトの base64url
  data: string             // 片。base64url
}
export type OpenResult =
  | { ok: true; title: string; text: string; used: number[]; ignored: { index: number; code: MemoryCode }[] }
  | { ok: false; code: MemoryCode; need: number; ignored: { index: number; code: MemoryCode }[] }

export async function sealBook(input: { title: string; text: string },
  options: { id?: string; version?: number; now: number; random: (bytes: number) => Uint8Array }): Promise<MemoryPieceBox[]>
export async function openBook(boxes: readonly MemoryPieceBox[]): Promise<OpenResult>
export function readPieceBox(raw: string): MemoryPieceBox            // 形の検査。違えば Error('piece_format')
export async function bookDigest(book: MemoryBook): Promise<string>  // 16 進 64 字
export async function bookCode(book: MemoryBook): Promise<string>    // 4 桁。bookDigest の頭 8 桁を 10,000 で割った余り
export function pieceLink(box: MemoryPieceBox, origin: string): string | null   // MEMORY_QR_MAX_CHARS を超えたら null
export function readPieceLink(hash: string): MemoryPieceBox | null   // '#piece=…' だけを読む。ほかは null
```

```ts
// lib/noah-memory-store.ts（新しく作る。IndexedDB だけ）
// DB の名前 'noah-memory-v1'、版 1
export type StoredPiece = {
  key: string              // '<本の番号>:<版>:<index>'（store 'pieces' の鍵）
  box: MemoryPieceBox
  code: string             // 4 桁
  label: string            // この端末で本人が付けた題。預けた端末だけに入る。ほかの端末では ''
  savedAt: number          // ms
  fileSaved: boolean       // ファイルの控えも保存したか
}
export type MemoryDrill = { id: string; bookId: string; version: number; at: number; used: number[]; ok: boolean }
  // store 'drills'。中身と題は書かない
export async function savePiece(piece: StoredPiece): Promise<'saved' | 'same' | 'conflict'>
export async function listPieces(): Promise<StoredPiece[]>
export async function removePiece(key: string): Promise<void>
export async function recordDrill(drill: MemoryDrill): Promise<void>
export async function listDrills(): Promise<MemoryDrill[]>
export async function pruneOld(bookId: string, keepFrom: number): Promise<number>   // keepFrom より古い版だけを消し、消した数を返す
```

```ts
type AnswerRow = { at: string; device: 'a' | 'b' | 'c'; ms: number | null }   // null は、30 秒以内に返事が無かった
export function summarize(rows: readonly AnswerRow[]): {
  byHour: { hour: number; calls: number; answered: number; medianMs: number | null }[]
  allMissed: number        // 3 台とも応えなかった回の割合（0〜1）
  worstRate: number        // いちばん悪い時間帯の、応える割合
  pieces: number           // piecesFor(worstRate, 4, 0.99)
}
```

```ts
// lib/noah-memory-server.ts（新しく作る）
export function readMemoryConfig(env: Record<string, unknown>): { owners: readonly string[] } | null   // 閉なら null
// app/api/noah/shared-memory/route.ts（新しく作る。GET だけ）
// 閉: 404 { error: 'not_found' }
// 開: 200 { receive: true, deposit: boolean }   Cache-Control: private, no-store
```

```ts
// lib/noah-memory-guild.ts（新しく作る。通信も保存もしない計算だけ）
type Random = (bytes: number) => Uint8Array
export type OwnerKeyShare = { format: 'noah-memory-owner/1'; x: 1 | 2 | 3; share: string; check: string }
  // share は 32 バイトの base64url。check は SHA-256("noah-memory/1 owner-key" ＋ O) の base64url
export type GuildBook = MemoryBook & {       // shareSha256 は、第 2 歩では空の配列
  holders: { n: 5; k: 3 }
  second: { n: 5; k: 4; waitDays: number } | null    // 2 本目の道を作らない本は null
  cancelHash: string         // 取り消しの札の照合値（下）
  revokeHash: string         // 版をやめる札の照合値（下）
  holderShareSha256: string[]          // B の分け前の照合値。並びは x = 1〜5
  secondShareSha256: string[] | null   // K の分け前の照合値。並びは x = 1〜5。second が null なら null
}
export type GuildPiece = { format: 'noah-memory-guild-piece/1'; bookId: string; version: number; index: number; data: string }
export type HolderShare = { format: 'noah-memory-holder/1'; bookId: string; version: number; x: number
  first: string              // B の分け前
  second: string | null      // K の分け前
  knockKey: string | null }  // 知らせの鍵。second がある時だけ
export type Member = { deviceId: string; group: string; publicKey: string }   // publicKey は P-256 の生の 65 バイトの base64url。並びは招いた順
export type Permit = { bookId: string; version: number; readerKey: string; expiresAt: number; mac: string }   // 読む許し
export type Knock = { bookId: string; version: number; firstSeenAt: number; lastNow: number; cancelled: boolean }
export type Parcel = { epk: string; body: string }
export type WrapPurpose = 'holder-share' | 'read-share' | 'owner-a' | 'owner-share'
export type WrapInfo = { purpose: WrapPurpose; id: string; version: number; x: number }   // id は本の番号。owner-share だけは書庫の番号で、version は 0

export function guildShape(groups: number): { n: number; k: number } | { code: 'too_few_groups' }
export function placePieces(members: readonly Member[], n: number): { index: number; deviceId: string }[] | { code: 'too_few_groups' }
  // 渡された並びで、群ごとに最初の 1 台を選ぶ。前から n 個に、1〜n を付ける
export async function bookSecrets(ownerKey: Uint8Array, bookId: string, version: number): Promise<{ a: Uint8Array; cancel: Uint8Array; revoke: Uint8Array; knock: Uint8Array }>
export async function splitOwnerKey(ownerKey: Uint8Array, random: Random): Promise<OwnerKeyShare[]>   // 3 つのうち 2 つ
export async function joinOwnerKey(shares: readonly OwnerKeyShare[]): Promise<{ ok: true; ownerKey: Uint8Array } | { ok: false; code: 'need_owner_key' | 'key_mismatch'; need: number }>
export async function sealGuildBook(input: { title: string; text: string }, options: { id?: string; version: number; now: number; groups: number; second: boolean; ownerKey: Uint8Array; random: Random }): Promise<{ book: GuildBook; pieces: GuildPiece[]; shares: HolderShare[] }>
  // random の順: 本の番号（渡された時は呼ばない）→ K → B の分け方（64）→ K の分け方（96。second の時だけ）
export async function openGuildBook(input: { book: GuildBook; pieces: readonly GuildPiece[]; revoked: boolean
  path: { kind: 'first'; a: Uint8Array | null; shares: readonly { x: number; share: string }[] } | { kind: 'second'; shares: readonly { x: number; share: string }[] } }): Promise<OpenResult>
export async function guildDigest(book: GuildBook): Promise<string>   // 16 進 64 字
export async function macFor(secret: Uint8Array, text: string): Promise<string>        // HMAC-SHA256 の base64url
export async function macOk(secret: Uint8Array, text: string, mac: string): Promise<boolean>   // crypto.subtle.verify で比べる
export async function makePermit(inviteSecret: Uint8Array, toDevice: string, permit: Omit<Permit, 'mac'>): Promise<Permit>
export async function permitOk(inviteSecret: Uint8Array, toDevice: string, permit: Permit, want: { bookId: string; version: number; now: number }): Promise<boolean>
export function secondPathOpen(knock: Knock, now: number, waitDays: number): boolean   // 取り消されておらず、max(now, lastNow) − firstSeenAt が waitDays × 86,400,000 以上
export async function wrapFor(publicKey: string, bytes: Uint8Array, info: WrapInfo): Promise<Parcel>
export async function unwrapWith(privateKey: CryptoKey, publicKey: string, parcel: Parcel, info: WrapInfo): Promise<Uint8Array>   // 開けない時は Error('open_failed')
```

- 関数は `lib/noah-memory-paper.ts` の `paperLines(share: { x: number; bytes: Uint8Array }): Promise<[string, string, string]>` と、`readPaper(lines: readonly string[]): Promise<{ ok: true; x: number; bytes: Uint8Array } | { ok: false; row: 1 | 2 | 3 }>`。

#### 復元の鍵（12.11。順 1〜順 3・順 5）

```ts
// lib/noah-memory-key.ts（新しく作る。通信も保存もしない。記録にも何も書かない）
export type RecoveryKeyInfo = { id: string; fingerprint: string }      // 画面に出してよいのは、この 2 つだけ
export async function readRecoveryLines(text: string): Promise<{ text: string; keys: RecoveryKeyInfo[] }>
  // 1〜3 行。どの行も rock-recovery:<鍵の番号>:<16 進 64 字>:<指紋 8 字>。空の行と前後の空白は捨てる
  // 番号は k と数字。指紋を計算し直して比べる。同じ番号が 2 つ・違う字が 1 つでもあれば、Error('recovery_key')
  // 返す text は、そろえた行を改行でつないだ物。これを本文にする
export async function readRecoveryFile(name: string, raw: string): Promise<{ text: string; keys: RecoveryKeyInfo[] }>
  // 9 番の鍵のファイル。名前は k<数字>.key、中身は 44 字（32 バイトの base64url と =）。終わりの改行 1 つは許す
export async function recoveryKeys(text: string): Promise<RecoveryKeyInfo[] | null>   // 戻した本文が鍵の形なら番号と指紋。違えば null
export async function recoveryFile(text: string, id: string): Promise<{ name: string; body: string }>   // k2.key と、44 字
```

- **指紋**は、9 番の 3.1 と同じ。`sha256("rock-recovery/1:" ＋ 32 バイト)` の 16 進の、先頭 8 字。
- **本の題**は `復元の鍵` に決める。本文は、上の `text`。2 つの鍵の本は、JSON が 222 バイト、リンクは約 1,100 字で、QR の上限（1,200 字）に入る（検算）。
- **入れる道は 2 つ。** ［写した鍵を入れる］は、押した時に `navigator.clipboard.readText()` で 1 回だけ読み、読めたら、写し取りの領域を空にする。断られた時は、貼る枠を出す。枠は入力の欄ではない。貼る操作（`paste`）の中身だけを読み、`preventDefault` で、字を画面に出さない。［鍵のファイルを選ぶ］は、端末の中で読むだけで、送らない。
- **鍵の字を置く所は、部品のメモリの 1 か所だけ**（`useRef`）。画面の木・属性・入力の欄・`localStorage`・誤りの文・`console` に出さない。分けた後と、［終わる］・画面を離れた時に捨てる。ブラウザのメモリを、確実に 0 で埋める事はできない。
- **戻した時。** `recoveryKeys` が `null` でなければ、番号と指紋だけを出す。［鍵のファイルに保存］は、鍵ごとに `k2.key` の形で保存する。本人は、9 番の鍵の置き場へ移す。［写す］は、2 行を写し取りの領域へ入れ、「写しました。貼り終わったら、この画面に戻ってください。写し取りの領域を空にします。」と出す。60 秒たった時に、空にしてみる。ブラウザは、前に出ていない画面に、写し取りの領域を書かせない。本人は、貼るためにパスワードの置き場へ移っているので、その時に空にできない事が多い。空にできなければ、画面が前に戻った時（`visibilitychange`・`focus`）に、すぐ空にする。空にできた時に「写し取りの領域を空にしました。」と出す。「60 秒で消えます」とは、画面に書かない（約束できないため）。
- 本人が、ふつうの本文の欄に鍵を貼った時も、`recoveryKeys` で見つけ、欄を空にして、同じ「鍵を読みました」に替える。
- **それでも残る弱い所。** 画面を配る側が悪い画面を配れば、鍵は読める（3.10）。写し取りの領域は、その端末のほかのアプリが読めることがある。端末のブラウザに入れた拡張機能も、画面を読める。だから、紙とパスワードの置き場の 2 つを先にする。

保存と形の名前: IndexedDB `noah-memory-v1`（版 1。store `pieces`・`drills`。版 2 は順 10 で、`guildDevice`・`guildMembers`・`guildHeld`・`guildKnocks`・`guildPending` を足す）。形の名前は `noah-memory/1`・`noah-memory-piece/1`・`noah-memory-book/1`・`noah-memory-guild/1`・`noah-memory-guild-piece/1`・`noah-memory-holder/1`・`noah-memory-owner/1`。片のリンクは `https://avoado.si/noah/shared-compute?view=memory#piece=…`。第 2 歩のリンクは `#invite=`・`#cancel=`・`#return=`。

### 設定

| 設定 | 既定 | 開けられる人 | 開けた時に変わる事 |
| --- | --- | --- | --- |
| `NOAH_MEMORY` | 閉（値が `on` の時だけ開く） | 本人 | 片を受け取る・置く・戻すができる |
| `NOAH_MEMORY_OWNER_SCOPES` | 空（だれも預けられない） | 本人 | ここに書いた利用者だけに、［3 つに分ける］を出す。書き方と検査は `NOAH_COMPUTE_POOL_OWNER_SCOPES` と同じ（`lib/noah-compute-pool-config.ts` の `readPoolConfig`） |

第 2 歩の設定は、設計書の 13.5 の次の文のとおりである: 「口は、第 1 歩の `app/api/noah/shared-memory/route.ts` に `POST` を足す。設定 `NOAH_MEMORY_GUILD`（既定は閉。`on` の時だけ開く。開けるのは本人で、9 章の門を通った後）が閉じている間は 404。処理は `lib/noah-memory-guild-api.ts`、表の読み書きは `lib/noah-memory-guild-store.ts`（どちらも新しく作る）。」

### 表（第 2 歩。順 9 だけで作る。SQL の全文）

```sql
CREATE TABLE IF NOT EXISTS noah_memory_members (
  guild_id TEXT NOT NULL,
  device_id TEXT NOT NULL,
  owner_scope TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('owner','keeper','trusted')),
  group_tag TEXT NOT NULL,
  public_key TEXT NOT NULL,
  token_hash TEXT NOT NULL,
  invite_id TEXT NOT NULL,
  invite_mac TEXT NOT NULL,
  joined_at INTEGER NOT NULL,
  confirmed_at INTEGER,
  last_answer_at INTEGER NOT NULL DEFAULT 0,
  left_at INTEGER,
  PRIMARY KEY (guild_id, device_id)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_memory_members_owner ON noah_memory_members(owner_scope, guild_id);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS noah_memory_members_invite ON noah_memory_members(guild_id, invite_id);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS noah_memory_vaults (
  guild_id TEXT PRIMARY KEY NOT NULL,
  body TEXT NOT NULL CHECK(length(body) <= 65536),
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS noah_memory_books (
  guild_id TEXT NOT NULL,
  book_id TEXT NOT NULL,
  version INTEGER NOT NULL CHECK(version >= 1),
  digest TEXT NOT NULL,
  book_json TEXT NOT NULL CHECK(length(book_json) <= 8192),
  created_at INTEGER NOT NULL,
  revoked_at INTEGER,
  PRIMARY KEY (book_id, version)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS noah_memory_places (
  book_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('piece','share')),
  idx INTEGER NOT NULL CHECK(idx BETWEEN 1 AND 8),
  device_id TEXT NOT NULL,
  group_tag TEXT NOT NULL,
  state TEXT NOT NULL CHECK(state IN ('sent','held','lost')),
  changed_at INTEGER NOT NULL,
  PRIMARY KEY (book_id, version, kind, idx)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS noah_memory_places_group ON noah_memory_places(book_id, version, group_tag) WHERE kind = 'piece' AND state <> 'lost';
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS noah_memory_relay (
  id TEXT PRIMARY KEY NOT NULL,
  guild_id TEXT NOT NULL,
  to_device TEXT NOT NULL,
  from_device TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('book','piece','share','owner-share','read','permit','answer','knock','cancel','revoke')),
  body TEXT NOT NULL CHECK(length(body) <= 196608),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  taken_at INTEGER
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_memory_relay_inbox ON noah_memory_relay(to_device, taken_at, created_at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS noah_memory_checks (
  book_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  idx INTEGER NOT NULL,
  seq INTEGER NOT NULL,
  nonce TEXT NOT NULL,
  answer_hash TEXT NOT NULL,
  asked_at INTEGER,
  result TEXT CHECK(result IN ('ok','wrong','silent')),
  PRIMARY KEY (book_id, version, idx, seq)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS noah_memory_receipts (
  id TEXT PRIMARY KEY NOT NULL,
  guild_id TEXT NOT NULL,
  book_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  device_id TEXT NOT NULL,
  act TEXT NOT NULL CHECK(act IN ('kept','checked','read','repaired','returned','revoked')),
  at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_memory_receipts_book ON noah_memory_receipts(book_id, version, at);
```

### 口の `action`（第 2 歩）

| `action` | する人 | 送る物 | 動きと、返す物 |
| --- | --- | --- | --- |
| `open` | 本人 | 書庫の番号、端末の番号、公開鍵 | 書庫を作り、本人の端末を `owner` で入れる。`{ token }` |
| `rejoin` | 本人の新しい携帯 | 書庫の番号、端末の番号、公開鍵 | 同じ `owner_scope` の `owner` の行がある時だけ、`owner` の行を足す。`{ token }` |
| `join` | 招かれた人の端末 | 書庫の番号、招きの番号、端末の番号、公開鍵、役、`invite_mac` | 端末を足す。招きの番号が使われていれば `invite_used`。`{ token }`（1 回だけ。表には SHA-256 だけ） |
| `confirm` | `owner` | 端末の番号 | 本人の端末が `invite_mac` を確かめた後に、`confirmed_at` を書く。`confirmed_at` が無い端末あての箱は、受け付けない |
| `vault` | `owner` | 閉じた名簿 | 表 `noah_memory_vaults` の 1 行を替える |
| `deposit` | `owner` | 本の目録、置き場所、受け渡しの箱、抜き打ちの問い | 1 つの `batch` で全部入れる。1 つでも入らなければ、全部入らない。同じ本・版・照合値なら `{ same: true }`。照合値が違えば `version_used` |
| `state` | `owner` と `keeper` | 本の番号と版（無ければ、書庫の全部） | `{ books: [{ bookId, version, book, digest, revokedAt, places: [{ kind, idx, deviceId, state }] }], members: [{ deviceId, role, group, publicKey, inviteId, inviteMac, confirmedAt, lastAnswerAt }], vault }`。`members` の確かめの欄と `vault` は、`owner` にだけ返す |
| `inbox` | どの端末も | — | 自分あての箱を、古い順に 10 個まで。`{ boxes: [{ id, kind, from, body, createdAt }] }` |
| `taken` | 受け取った端末 | 箱の番号、片の照合値（片の時だけ） | 片は、照合値が目録と同じ時だけ `held`。箱の中身を空の字にする |
| `check` | `keeper` | 本・版・番号・答え | 答えの SHA-256 を比べ、`ok` か `wrong` を書く。`{ result }` |
| `send` | どの端末も | 相手の端末、`kind`、`body` | 中身を見ずに渡す。`kind` は `owner-share`・`read`・`permit`・`answer`・`knock` |
| `cancel` / `revoke` | `owner` | 本・版・札 | 全部の持ち手へ、同じ箱を配る。`revoke` は、SHA-256 が目録と合う時だけ `revoked_at` も書く。**日数は数えない** |
| `leave` | `keeper` | 置いてある片の番号 | `left_at` を書く。片の移し方は 13.6 の 6 と同じ |

### 箱の `kind` と `body`（第 2 歩）

| `kind` | `body` | 受け取った端末がする事 |
| --- | --- | --- |
| `book` | `{ book: GuildBook, mac }` | `mac` を確かめる。違えば `invite_changed` で、後の片も分け前も置かない |
| `piece` | `GuildPiece` | `book` の後だけ受ける。照合値が合えば置く。片は閉じない（もう暗号文である） |
| `share` | `Parcel`（中は `HolderShare`。用途 `holder-share`） | 開けて、2 つの分け前の照合値を目録と比べてから、端末に置く |
| `owner-share` | `{ parcel: Parcel, mac: string \| null }`（中は `OwnerKeyShare`。用途 `owner-share`） | 信頼する 1 人は `mac` を確かめて置く。返す時と、本人の端末どうしでは `mac` は `null` で、受け取った端末が、そろえた後に `check` を見る |
| `read` | `{ bookId, version, readerKey, mac }` | 本人の端末だけが受ける。`mac` が合う時だけ［この人に読ませる］を出す |
| `permit` | `{ permit: Permit, a: Parcel \| null, book: GuildBook \| null, bookMac: string \| null }` | 片を持つ人と持ち手は、`permitOk` なら返す。読む人には、`a`（用途 `owner-a`）と目録が入る |
| `answer` | `{ bookId, version, piece: GuildPiece \| null, share: Parcel \| null }`（用途 `read-share`） | 読む端末だけが受ける。分け前の照合値と、片の照合値を目録と比べる |
| `knock` | `{ bookId, version, readerKey, mac }` | 知らせの鍵で `mac` を確かめる。違えば捨てる |
| `cancel` / `revoke` | `{ bookId, version, tag }` | SHA-256 が目録の値と同じ時だけ、効く |

### 理由の符号と、本人に見せる文（型は `MemoryCode`。画面は、符号を出さず、文だけを出す）

| 符号 | 意味 | 本人に見せる文 | 次の一手 |
| --- | --- | --- | --- |
| `empty` | 題か本文が空 | `題と本文を入れてください。` | 欄へ戻る |
| `too_large` | 本か題が上限を超えた | `長すぎます。{max} までにしてください。` | 分けて預ける |
| `seal_check_failed` | 分けた直後の確かめが合わない | `正しく分けられませんでした。何も置いていません。` | もう一度押す |
| `random_unavailable` | 乱数を作れない | `このブラウザでは、安全な鍵を作れません。` | 別のブラウザで開く |
| `piece_format` | 片として読めない | `みんなのメモリの片ではありません。` | 別のファイルを選ぶ |
| `unsupported` | 新しい形の片 | `新しい形の片です。画面を読み直してください。` | 読み直す |
| `need_more` | 片か分け前が足りない | `あと {need} 片で読めます。` | 別の端末で QR を出す |
| `book_mismatch` | 別の本の片が混ざった | `別の本の片です。確かめの番号を見比べてください。` | 正しい片を選ぶ |
| `old_version` | 古い版の片 | `前の版の片なので、使っていません。` | そのままでよい |
| `piece_changed` | 片の照合値が違う | `{n} つめの中身が変わっているので、使っていません。` | 別の片を足す |
| `share_changed` | 鍵の分け前の照合値が違う | `{n} つめの鍵の部分が変わっているので、使っていません。` | 別の片を足す |
| `key_mismatch` | 戻した鍵が違う | `鍵が合いません。文は出していません。` | 別の組で試す |
| `open_failed` | 暗号を解けない | `読めませんでした。文は出していません。` | 別の組で試す |
| `conflict` | 同じ番号で中身が違う | `同じ番号の、中身が違う片がもうあります。上書きしていません。` | 4 桁を見比べる |
| `storage_failed` | 保存できない | `この端末に置けませんでした。ファイルで保存できます。` | ファイルに保存 |
| `closed` | 設定が閉じている | `今は受け付けていません。前に置いた片は、読み出しの道具で読めます。` | 道具を開く |
| `too_few_groups` | 群が 4 つ以下 | `同時に落ちにくい人が、あと {need} 人要ります。` | 招く |
| `need_holders` | 持ち手が足りない | `あと {need} 人の協力で読めます（待っている人: {names}）。` | 待つ・知らせる |
| `need_owner_key` | 本人の鍵が足りない | `あなたの鍵が、あと 1 つ要ります。` | 紙を打つ・信頼する人へ頼む |
| `paper_row` | 紙の字が違う | `{row} 行めの字を、もう一度見てください。` | その行だけ直す |
| `second_waiting` | 2 本目の道を待っている | `{date} まで待ちます。その間、持ち主は取り消せます。` | 待つ |
| `second_cancelled` | 取り消された | `持ち主が取り消しました。` | 終わり |
| `revoked` | やめた版 | `この版は、持ち主がやめました。` | 新しい版を使う |
| `invite_changed` | 招きの確かめが合わない | `招かれた端末を確かめられませんでした。リンクを作り直してください。` | 招き直す |
| `invite_used` | 招きの番号が、もう使われた | `このリンクは、もう使われています。新しいリンクをもらってください。` | 招き直す |
| `ask_changed` | 読む人の公開鍵か、読む許しが合わない・期限切れ | `読む人の端末を確かめられませんでした。何も渡していません。` | 読む人が、もう一度頼む |
| `recovery_key` | 復元の鍵として読めない | `復元の鍵として読めませんでした。写した字か、ファイルを確かめてください。` | 写し直す |
| `return_changed` | 返ってきた本人の鍵の分け前が合わない | `返ってきた鍵の控えが合いません。4 桁を、電話か対面で見比べてください。` | もう一度頼む |
| `version_used` | 同じ版で、中身が違う本が来た | `この版は、もう預けてあります。新しい版で預け直します。` | 自動で版を 1 上げて、作り直す |

### 画面の文のキー（`lib/noah-i18n-memory.ts`。キーは日本語の文そのもの）

| キー（日本語の文） |
| --- |
| `みんなのメモリ（仮称）` |
| `大事な文章を、自分の端末 3 台に分けて置く` |
| `どの 1 台をなくしても、残りの 2 台で読めます。文章と鍵は、どこへも送りません。` |
| `題`・`本文`・`3 つに分ける`・`3 つめへ`・`終わる`・`やり直す` |
| `復元の鍵を入れる`・`復元の鍵を預ける`・`鍵の字は、画面に出しません。`・`写した鍵を入れる`・`鍵のファイルを選ぶ`・`ここに貼ってください。字は出ません。` |
| `鍵を読みました`・`{id}　指紋 {fingerprint}`・`鍵のファイルに保存`・`写しました。貼り終わったら、この画面に戻ってください。写し取りの領域を空にします。`・`写し取りの領域を空にしました。`（［写す］の字は、下の行の `写す` を使う。同じキーを 2 つ作らない） |
| `{n} つめを、この端末に置きました`・`戻す時も、このブラウザで開いてください。` |
| `片のファイルを選ぶ`・`この端末のこのブラウザには、片がありません。置いた時と同じブラウザで開くか、保存したファイルを選んでください。` |
| `{n} つめ: 別の端末のカメラで、この QR を読んでください。` |
| `{n} つめ: このファイルを、別の端末へ渡してください。` |
| `確かめの番号 {code}（読んだ端末にも、同じ番号が出ます）` |
| `ファイルで渡す`・`QR を出す`・`ファイルを出す` |
| `この端末に置きますか` |
| `3 つのうちの {n} つめ`・`{date} に作られた物`・`これ 1 つでは、何も読めません。` |
| `この端末に置く`・`ファイルに保存して置く`・`置かない` |
| `読めました（{list} を使いました）`・`写す`・`ファイルに保存`・`読み出しの道具も保存する` |
| `2 つめと 3 つめが、まだです。` |
| `前に戻す練習をしたのは {date} です。もう一度、2 台で読めるかを試せます。` |

上の表の「本人に見せる文」の列も、同じファイルにキーとして入れる。第 2 歩の文（13.7 と 4 章の見本）も、順 10 で同じファイルに足す。

## 決めた事（設計書の 10 章。理由と、変える所は、設計書にある）

| 番号 | 問い | 決め |
| ---: | --- | --- |
| 1 | 先に作るのは、招いた人の書庫か、だれでも入れる書庫か | 招いた人の書庫（第 2 歩）。だれでも入れる形は、規約と法務の確認の後 |
| 2 | 本の持ち主がいなくなった後に、開けるようにするか（読む道の 2 本目） | 持ち主が預ける時に選ぶ。選ばない本には作らない |
| 3 | 計算の提供と、預かりの提供を交換できるようにするか | しない |
| 4 | 名前 | 「みんなのメモリ（仮称）」のまま |
| 5 | 端末が 3 台無い人の、本人の鍵の置き場所 | 携帯・紙の控え・信頼する 1 人の端末の、3 つのうち 2 つ。第 2 歩に入れる。第 1 歩は、本人の端末 3 台のまま |
| 6 | 第 1 歩で、片をどう渡すか | QR（小さい本）とファイル（大きい本）。サーバーに置かない |
| 7 | 今ある「みんなの計算」の端末の名簿を使うか | 使わない。第 2 歩で新しい名簿を作る |
| 8 | 片と鍵の計算を、外のパッケージに任せるか | 任せない。1 つの小さいファイルに書く |
| 9 | 招いた人が 8 人に足りない時 | 群の数に合わせて、片の数を減らす。5 人より少なければ始めない |
| 10 | 第 2 歩の 1 冊の上限 | 初めは 256 KiB。形は 8 MiB まで使える |
| 11 | 本人の鍵を、本ごとに作るか | 1 人に 1 つ。本ごとの分は、計算で作る |
| 12 | 取り消しを、何で確かめるか | 本人の鍵から作る札の、照合値 |
| 13 | 第 2 歩を、いつ main に入れるか | 9 章の門の 3 つがそろった後。それまで `NOAH_MEMORY_GUILD` は、本人にも開けない |
| 14 | 読む人の端末が本物かを、だれが確かめるか | 本人の端末。本人は［この人に読ませる］を 1 回押す。持ち手は押さない |
| 15 | 知らせの鍵を、乱数で作るか、本人の鍵から作るか | 本人の鍵 `O` から作る |
| 16 | 招いた人の確かめ済みの一覧を、どこに控えるか | 本人の鍵で閉じて、案内役に置く |
| 17 | 欠けた片の置き先が無い時 | 欠けたままにし、本人の端末が次に開いた時に、新しい版で預け直す |
| 18 | 端末が 3 台無い人が、預ける時と読ませる時に、本人の鍵をどうそろえるか | 紙の控えの QR を、そのたびに 1 回読む。携帯に鍵をそのまま置かない |
| 19 | 本物の鍵を本にする画面を、だれが開くか | 本人だけ。Codex も Claude も、開かない・読まない・写真に撮らない。AI は、使い捨ての鍵で、同じ手順を最後まで確かめる |
| 20 | 鍵の字を、本文の欄に入れるか | 入れない。写し取りの領域か、鍵のファイルから読み、画面には番号と指紋だけを出す。戻した時も、字は出さない |
| 21 | 順 5 を、本人の端末で行うか | 使い捨ての鍵とブラウザ 3 つで、Codex が行う。本人の 1 回は、使い始める時だけ |

**実装を進めるために、本人がする事は無い**（順 1〜順 7）。下の表は、使い始める時と、第 2 歩へ進む時の事である。

| いつ | 何を | なぜ本人か | 何分（見込み。まだ測っていない） |
| --- | --- | --- | --- |
| 使い始める時（順 5 と、9 番の順 3 の後） | 設定 `NOAH_MEMORY` を開ける。入れる値は、Codex が用意する | 設定を開けるのは本人 | 約 1 分 |
| 同じ時 | 本物の鍵を、自分の端末 3 台に預け、2 台で 1 回戻す。預ける: 押す 7 回（鍵を入れる 2 回を含む）、QR を読む 2 回、4 桁の見比べ 2 回。戻す: 押す 2 回、QR を読む 1 回 | 鍵は、本人だけが見る。端末は、本人の手元にある | 約 5 分 |
| 使い始めた後に、してもよい（任意） | 応える割合を測るページの QR を、3 台で 1 回ずつ読む（合わせて 3 回。12.8）。しなければ、第 2 歩の数は、候補のまま進む | 端末は、本人の手元にある | 約 2 分 |
| 第 2 歩へ進む時だけ | 15 章の 4 つの問いを、専門家へ送る | 外の人への問い合わせ（`AGENTS.md` §6） | 文は用意してある |

## やらない事（設計書の 11 章）

- **本物の鍵や、本物の文を預ける・戻す画面を、Codex も Claude も、ブラウザの道具で開かない・読まない・写真に撮らない。** 鍵のファイルを `cat` などで出さない。写し取りの領域も読まない。`AGENTS.md` §9 の「画面を開いて確かめる」は、本物を扱う間の画面には当てない。見た目の確かめと試験は、使い捨ての鍵と架空の文で行う。
- 鍵・本文・片を、Eve にも、どのモデルにも渡さない。
- 設定が閉じている間、参加者の端末に何も保存しない。公開しない。
- 新しい暗号の部品を自分で作らない。使うのは、ブラウザの道具と、広く知られた式だけで、組み合わせ方だけを研究する。
- 「新しい」「ブロックチェーン級」を、5.5 の条件を満たす前に書かない。
- 写真・動画・他人の個人情報を置く設計にしない。
- みんなの計算の受付・規約・台帳・端末の名簿を、この設計から開かない、変えない。
- 第 1 歩で、片・鍵・題を、サーバーへ送らない。アクセスの記録に残る所（URL の `?` の後ろ）にも書かない。
- だれでも入れる書庫（第 3 歩）を、この文書から作らない。
- 端末が自動で片を集めに行く見張りを、第 1 歩では作らない。

## 終わりの条件

- [ ] 順 1〜順 10 の「終わりの条件」が、全部そろう（順 8〜順 10 は、下の門を通った後に main に入れる）。
- [ ] 試験 M1〜M50（50 個）が、期待どおりになる。
- [ ] 冒頭の Jev の合格条件を全部満たす: 預かる端末が読めた平文の数 0。案内役のサーバーに残った平文と鍵の数 0。預かりに参加していない人が開けた本の数 0。片が決めた数まで欠けた時に、戻せなかった本の数 0。第 2 歩から後で、同じ群に 2 片以上を置いた本の数 0。本人の鍵が取り消した後に、2 本目の道で開いた本の数 0。取り消した版を開いた数 0。照合値が合わない片を使って本を組み立てた数 0。
- [ ] `npm run verify` が通る。
- [ ] 画面は、390 px と 1280 px の幅で、はみ出し 0、44 px より小さい押す所 0、キーが無い文 0（M32。6 言語）。
- [ ] `NOAH_MEMORY`・`NOAH_MEMORY_GUILD` は閉、`NOAH_MEMORY_OWNER_SCOPES` は空のまま。開けるのは本人。

**第 2 歩の門（設計書の文のまま）**

第 1 歩（順 1〜順 7）は、この設計のまま作ってよい。

**第 2 歩の門。** **第 2 歩（順 8〜順 10）のコードは、次の 3 つがそろうまで main に入れない。**

1. 13 章の作り（鍵・分け前・読む許し・取り消し・知らせ・新しい携帯）を、この設計書を書いた担当でも、点検した担当でもない目で、もう 1 回点検した記録。見つかった穴と、直した事を、作業票 481 に書く。
2. 第 2 歩の試験の全部（案内役が悪い時の試験を含む）。案内役が悪い時の試験は、M31・M33〜M37・M42 である。コードと試験は、main に入れない作業用のブランチの上で作る。
3. 15 章の法務の問いの答え。

そろうまで、設定 `NOAH_MEMORY_GUILD` は、本人にも開けない。動かしてよいのは、運営の試しの書庫だけで、手元の環境で、架空の文だけを預ける。本番の D1 に、第 2 歩の表を作らない。

## 記録（順が終わるたびに足す）

- `CHANGELOG.md` の先頭に 1 行。
- [作業票の一覧](00-index.md)の 481 の行に、✅ と PR 番号（全部の順が終わった時）。
- [Noah の記録](../../docs/products/noah.md)の「新しい記録」の先頭に、日付付きで 1 件。
- 決定が動いた時は、`docs/structure/07-decisions-from-minutes.md` の 1 行と、年表の 1 点（`AGENTS.md` §3）。
- 下の 3 つの節は、この票の中に書く。

### 順 4 の記録（Codex の 1 時間の確かめ）

まだ無い。中身と住所は書かない。本人が任意で 7 日測った時の表は、ここに足し、「家の Wi-Fi の中だけ」と必ず書く。

### 順 5 の記録（使い捨ての鍵で、最後まで一周）

まだ無い。鍵・片・QR・リンクは書かない。

### 第 2 歩の別の目の点検の記録（門の 1）

まだ無い。見つかった穴と、直した事を、ここに書く。
