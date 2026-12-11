# 260 — 奥の入口（検索に出ない正規の場所から、元の資料を探す）

設計は [docs/services/noah-deep-bridge.md](../../docs/services/noah-deep-bridge.md)、式・数・画面の文の正本は [docs/noah/spec-260-deep-bridge.md](../../docs/noah/spec-260-deep-bridge.md)（下では「spec」と書く）。本人の依頼は 2026-12-08〜12-11。この票は、spec を順に作る手順である。spec と食い違ったら、spec が勝つ。

## 目的

気になった文から、検索に出ない正規の場所（国会の議事録・法令・論文など）の元の資料を、本人の端末が直接たずねて並べる。Noah のサーバーは、言葉を受け取らない。正しいか誤りかは決めない。

## 作る物

| 物 | ファイル |
| --- | --- |
| 探す言葉 | `lib/noah-deep-terms.ts`（spec 2 章） |
| 場所の一覧と、届き方 | `lib/noah-deep-places.ts`（spec 1・3 章） |
| 接続口（URL を作る式と、読む式） | `lib/noah-deep-connectors.ts`（spec 4 章） |
| たずね役 | `lib/noah-deep-run.ts`（spec 5 章） |
| 引用の文 | `lib/noah-deep-cite.ts`（spec 6 章） |
| 渡しと、頁と拡張の間の知らせ | `lib/noah-handoff.ts`（spec 7 章） |
| 画面 | `app/noah/deep/page.tsx`・`components/noah-deep-bridge.tsx`・`components/noah-deep-bridge.module.css`（spec 9 章） |
| 困りごとの入口に足す物 | `components/noah-pain-entrance.tsx`（spec 9 章の最後） |
| 拡張 | `toolkits/noah-autofill-extension/`（`manifest.json`・`build.mjs`・`src/background.ts`・`src/popup.ts`・`src/content.ts`・`src/chrome.ts`・`src/ui.css`、新しい `src/deep-bridge.ts`・`src/handoff.ts`。spec 7 章） |
| 試験 | `tests/noah-deep-terms.test.mjs`・`noah-deep-places.test.mjs`・`noah-deep-connectors.test.mjs`・`noah-deep-run.test.mjs`・`noah-deep-cite.test.mjs`・`noah-handoff.test.mjs` |
| 試験の見本 | `tests/fixtures/noah-deep/`（2026-12-11 の実際の応答を短くした物。もう置いてある。足す時は、同じ形で） |

## 守る事（作る前に読む）

1. **言葉を URL・保存先・記録に残さない。** `/noah/deep` の URL に言葉を載せない。`localStorage`・`IndexedDB`・Cookie に置かない。`console.log` に出さない。Noah の API を呼ばない（この機能のために、`app/api` に口を足さない）。
2. **送る相手は、接続口の `hosts` だけ。** 本人が貼った URL へは、取りに行かない（保存された写しを本人が押した時の、`archive.org` への問い合わせだけが例外）。
3. **相手の文は、文字としてだけ出す。** `dangerouslySetInnerHTML` を使わない。リンクは、`noahDeepLinkOk` に通った URL だけ。
4. **lib は、通信・保存・時計を自分で持たない。** `fetch`・`now`・`sleep` は、呼ぶ側が渡す。`lib/noah-deep-*.ts` と `lib/noah-handoff.ts` は、`node --experimental-strip-types` でそのまま読める書き方にする（`enum`・`namespace`・引数の `private` などを使わない。読み込みは `./x.ts` と拡張子を書く）。
5. **拡張の裏側は、頁から URL を受け取らない。** 受け取るのは、場所の id と言葉だけ。
6. **今ある動きを変えない。** 自動入力（`noah:state`・`noah:preview` など）と、`agent-power-bridge` の動きは変えない。`/noah/pain` の今の流れ（道を出す・記録する・Eve に渡す）は変えない。
7. **D1 の移行・新しい API の口・お金・送信は、足さない。**
8. 触らない所: `archive/`・`docs/evidence/`・`workspaces/`、ほかの製品のフォルダ。

## 手順（この順で。1 つ終えるごとに、その試験を回す）

### 1. `lib/noah-deep-terms.ts` と試験

spec 2 章のとおり。試験に入れる事:

- 整える: NFKC、制御文字、2,000 字で切る、文字列でない物は空。
- URL: 3 つまで。末尾の句読点を落とす。`#` より後ろを落とす。名前とパスワードが入った URL は捨てる。URL の中の語（`https`・`com`）が言葉にならない。
- 宛名（`@name`）は消える。`#少子化` は「少子化」が残る。
- 語に分ける関数は、**文の全体**を受け取る（spec 2 章の 8）。試験では、決まった語の配列を返す偽の関数を渡す。
- 「日本の若者の投票率は年々下がり続けている」→ 日本語の言葉は「若者」「投票率」。偽の関数（`日本・の・若者・の・投票・率・は・年々・下がり・続・け・て・いる`）でも、`null`（使えない時）でも同じ。
- 「少子化対策の財源として、消費税を上げるべきだ」→ 日本語の言葉は、どちらの時も「少子化対策」「財源」「消費税」。偽の関数（`少子化・対策・の・財源・として・、・消費・税・を・上げる・べ・きだ`）の時は、候補に部分の候補「少子化」「対策」（`part: true`）が入る。`null` の時は、部分の候補が無い。
- 「賃上げを求める声が広がっている」→ 偽の関数（`賃上げ・を・求める・声・が・広・が・って・いる`）の時「賃上げ」。`null` の時「賃上」。
- 「税収増えても賃金上がらない」→ 偽の関数（`税収・増え・て・も・賃金・上・が・ら・ない`）でも `null` でも「税収」「賃金」。
- 「人口減少続く地方」→ 偽の関数（`人口・減少・続く・地方`）でも `null` でも「人口減少」「地方」。
- 「子育て支援金の負担」→ 偽の関数（`子育て・支援・金・の・負担`）の時「子育て」「支援金」「負担」。
- 「個人情報保護委員会」（9 字）は、そのまま 1 つの言葉。偽の関数（`個人・情報・保護・委員・会`）の時、部分の候補は「個人」「保護」「委員会」（「情報」は数えない言葉）。「新型出生前診断」は、偽の関数（`新型・出生・前・診断`）の時も、そのまま 1 つの言葉。11 字以上（「独立行政法人国立印刷局」。偽の関数 `独立・行政・法人・国立・印刷・局`）は、そのままでは候補にならず、「独立」「行政」「法人」「国立」「印刷局」が普通の候補になる。`null` の時は、4 字ずつ。
- 「日本経済」は「日本経済」のまま（端の「日本」を削らない）。「日本」だけの時は、候補にならない。
- 助詞の前の 1 字は外さない:「マイナ保険証のトラブル」（偽の関数 `マイ・ナ・保険・証・の・トラブル`）→「保険証」が候補にある。「保険証って何」（`保険・証・って・何`）→「保険証」。「東京都の合計特殊出生率」（`東京・都・の・合計・特殊・出生率`）→「東京都」「合計特殊出生率」。「最高裁が判断した」（`最高・裁・が・判断・した`）→「最高裁」。「税収上振れ」（`税収・上・振・れ`）→「税収上」（分かっている限界）。
- 数字のすぐ後ろ:「給付金10万円を配る。2024年度予算、30代女性、月500円徴収、18歳選挙権、1人当たり」→ 偽の関数（`給付・金・10・万・円・を・配る・。・2024・年度・予算・、・30・代・女性・、・月・500・円・徴収・、・18・歳・選挙・権・、・1・人当たり`）の時、候補は「給付金」「予算」「女性」「徴収」「選挙権」だけ。`null` の時も、「万円」「年度予算」「代女性」「円徴収」「歳選挙権」が候補に無く、「給付金」「予算」「女性」「徴収」「選挙権」がある。「三権分立」は、どちらの時も、そのまま。
- 部分の候補は、`noahDeepPick` で自動では選ばれない。`added` に入れた時だけ選ばれる。
- 偽の関数が、例外を投げる・配列でない物を返す・つなげても元に戻らない配列を返す時は、`null` の時と同じ答えになる。
- かぎかっこの中は先に来る。英語の引用符の中の、空白を含む句（"declining birth rate"）は 1 つの英語の言葉になる。
- カタカナ（「インボイス制度」→「インボイス」「制度」）。半角カタカナは全角になる。
- 英語: `GLP-1`・`COVID-19`・`C2PA` が 1 つの言葉。`the`・`and` は入らない。大文字と小文字が違う同じ語は 1 回。
- 数えない言葉（「日本」「問題」「拡散」「政府」「批判」「反対」）は入らない。ひらがなだけの語は入らない。英語の `is`・`to`・`according` は入らない。全部が大文字の `WHO`・`IT`・`US` は入る（`who`・`it`・`us` は入らない）。
- 候補は 12 個まで。日本語は 3 つ、英語は 4 つまで。
- `noahDeepPick`: 足した言葉が先。外した言葉は入らない。上限を超えたら、後ろの候補が落ちる。
- `noahDeepTermOk`: 空・41 字・改行・`://` を断る。1 字（「癌」）は通す。
- 同じ文を 2 回読むと、同じ答え。
- 本物の `Intl.Segmenter` を使う試験を 1 本（Node にある時だけ。端末で分かれ方が違う事があるので、ゆるく確かめる:「賃上げを求める声が広がっている」の日本語の言葉の 1 つ目が「賃上」で始まる。「少子化対策の財源として、消費税を上げるべきだ」の日本語の言葉が「少子化対策」「財源」「消費税」）。

### 2. `lib/noah-deep-places.ts` と試験

spec 1・3 章の表を、そのまま書く（文も、そのまま）。試験に入れる事:

- id が重ならない。全部の URL が `https:` で始まる。`door` がある場所は `{q}` がちょうど 1 回。`reach` が `door` の場所は `door` がある。`guide` の場所は `door` が無い。`direct` と `extension` の場所は、接続口（`NOAH_DEEP_CONNECTORS`）がある。接続口がある場所は、`direct` か `extension`。`checkedAt` は `YYYY-MM-DD`。`why`・`holds` が空でない。
- `noahDeepQuery`: 日本語の場所は、日本語の言葉に続けて英語の言葉（合わせて 3 つまで。同じ言葉は 1 回）。日本語の言葉が 3 つある時は、英語の言葉は入らない。英語だけの時は、英語の言葉（3 つまで）。英語の場所は、英語の言葉だけ（4 つまで）で、日本語だけの時は空。
- `noahDeepPlan`: spec 3 章の全部の分かれ道（日本語だけ・英語だけ・両方・どちらも無い × 拡張がある・無い）。英語だけの時、日本語の `direct` の場所は `ask`（英語の言葉を送る）。並びが種類の順。
- `noahDeepDoorUrl`: 日本語と空白と `&` を含む言葉が、正しく `encodeURIComponent` される。

### 3. `lib/noah-deep-connectors.ts` と試験

spec 4 章のとおり。見本（`tests/fixtures/noah-deep/`）を読んで確かめる。試験に入れる事:

- 5 つの場所の URL（言葉の空白・日本語・`&`・`"` の扱い）。
- 見本を読んだ結果の、全部の欄（題・誰が・どこで・日付・抜粋・元の頁・番号）。
- 0 件: 国会会議録（`kokkai-empty.json`）、法令（404 と `egov-empty.json`）、PubMed（番号が 0 個）。
- 法令の、`404001` でない 404 は `NoahDeepStatusError`。500 も同じ。
- 読めない JSON・要る欄が無い物は `NoahDeepShapeError`。1 件だけ形が違う時は、その 1 件を飛ばす。
- 国会会議録の「会議録情報」は飛ばす。発言の頭の「○…　」が抜粋に入らない。
- 法令の抜粋に `<span>` が残らない。
- 相手の文に `<script>` や `<img onerror>` が入っていても、タグが消える。`javascript:` や、ほかの host の URL は、資料にならない。
- `noahDeepPubmedDate` の 6 つの形（spec 4.3）。Crossref の `[[null]]`。
- arXiv の 2 件を読む。`<id>` の形が違う物は飛ばす。
- 保存された写し: 見本を読む。写しが無い時・`available` が `false` の時・host が違う時は `null`。
- `noahDeepExcerpt`: 言葉の前後を取る。「…」を付ける。140 字を超えない。言葉が無ければ頭から。
- `noahDeepRecordProblems`: 長すぎる欄、`http:` の URL、空の番号を見つける。

### 4. `lib/noah-deep-run.ts` と試験

spec 5 章のとおり。試験は、偽の `fetch`・偽の時計・偽の待ちで行う（本物の通信をしない）。試験に入れる事:

- 決まった相手でない URL は、`fetch` を呼ばずに `blocked`。
- `fetch` に渡す設定（`redirect: 'error'`・`credentials: 'omit'`・`referrerPolicy: 'no-referrer'`）。付けるヘッダーは `Accept` だけ。
- 同じ場所へ 2 回たずねると、前の通信が終わった時刻から `spacingMs` を空ける（PubMed の 2 回の通信も同じ）。違う場所は、待たずに進む。
- 8 秒で打ち切って `timeout`。`fetch` が投げたら `network`。500 は `status`。読めない物は `shape`。512 KiB を超えたら `shape`。
- 1 つの場所の失敗が、ほかの場所の結果を変えない。
- 同じ場所・同じ言葉の 2 回目は、10 分の間は `fetch` を呼ばない。10 分を過ぎたら呼ぶ。失敗は覚えない。31 件目で、一番古い物が消える。
- 資料は 5 件まで。`noahDeepRecordProblems` に当たる資料は出ない。
- 0 件で、言葉が 2 つ以上の時は、1 つ目の言葉だけで、もう 1 回だけたずねる（`used` が 1 つ目の言葉、`narrowed` が `true`）。言葉が 1 つの時は、たずね直さない。たずね直しも 0 件なら `empty`。たずね直しの前にも、間隔を空ける。失敗（`status` など）の時は、たずね直さない。
- `noahDeepResultProblems`: 正しい結果は 0 件。場所の id が違う・`url` の host が違う・形が違う結果を見つける。

### 5. `lib/noah-deep-cite.ts`・`lib/noah-handoff.ts` と試験

spec 6・7 章のとおり。試験に入れる事:

- 引用の文: 抜粋がある時・無い時、誰が・どこで・日付が無い時（区切りごと省く）。札の 1 行。`noahDeepDay` に時刻帯を渡した時の日付。
- 渡し: 置いて読むと 1 回だけ読める。2 回目は `null`。120 秒を過ぎた物・先の時刻の物・種類が違う物・空の文・長すぎる文（切って渡す）・JSON でない物。保存先が使えない時（例外を投げる保存先）は、`false` と `null` を返す。
- 知らせ: `noahBridgeMessage` が、5 つの形だけを通す。`noah` が `'bridge/1'` でない物、知らない `type`、長すぎる文、場所の id でない物、言葉が配列でない物を断る。

### 6. 画面

1. 作る前に、[design/references/README.md](../../design/references/README.md) と、`components/noah-pain-entrance.tsx`・`components/noah-unified.module.css` を読む。今ある値と共通の部品を使う。新しい色や書体を足さない。
2. `app/noah/deep/page.tsx` は、`app/noah/pain/page.tsx` と同じ形（`noahShareMetadata` の path の型に `'/noah/deep'` を足す）。題は「検索に出ない所から探す — Noah」、説明は「国会の発言・法令・論文など、検索に出てこない正規の場所から、元の資料を探します。たずねるのはあなたの端末で、Noah は判定しません。」。
3. `services/sky-web/main-page-policy.mjs` の `MAIN_PAGE_PATHS` に `'/noah/deep'` を足す（公開する頁の境界。足さないと本番で開けない）。この一覧と合わせている試験・検査があれば、同じ PR で合わせる。`scripts/noah-prod-check.mjs` が頁の一覧を持っていれば、`/noah/deep` を足す。
4. `components/noah-deep-bridge.tsx` を、spec 9 章のとおりに作る。たずね役は `noahDeepRunner({ fetch: window.fetch.bind(window), now: Date.now, sleep })` を、画面ごとに 1 つ作る。
5. 拡張があるかは、橋の知らせ（`type: 'extension'`）で知る。頁は、開いた時に `ready` を送る。
6. `components/noah-pain-entrance.tsx` に、spec 9 章の最後の 2 つを足す。

### 7. 拡張

1. `manifest.json`: `permissions` に `contextMenus` を足す。`content_scripts` に `{ "matches": ["https://avoado.si/noah/deep*", "https://avoado.si/noah/pain*"], "js": ["deep-bridge.js"], "run_at": "document_idle" }` を足す。`version` を `0.9.0` にする。`description` に「気になった文を、Nöah の奥の入口へ送れます。」を足す。
2. `build.mjs`: 組み立てる一覧に `deep-bridge` を足す。
3. `src/handoff.ts`: 文を一時の置き場（`chrome.storage.session` の `noah-handoff-v1`）に置き、行き先（`lib/noah-public-origin` の origin ＋ `noahHandoffPath(kind)`）を新しいタブで開く関数。裏側とポップアップの両方が使う。
4. `src/background.ts`:
   - 入れた時・更新した時（`chrome.runtime.onInstalled`）に、右クリックの項目「Nöah で奥を見る」（`contexts: ['selection']`）を作る。押されたら、選んだ文を `deep` で渡す。
   - 橋からの「渡しを受け取る」: 送り主が、この拡張の橋で、一番上の画面で、URL が `https://avoado.si/noah/deep` か `/noah/pain` で始まる時だけ。種類が頁と合う時だけ。読んだら消す。
   - 橋からの「たずねる」: 送り主が `/noah/deep` の橋の時だけ。場所の届き方が `extension` の時だけ。`noahDeepRunner` でたずねて、結果を返す。
   - 今ある `parse` と `handle` は変えない（新しい知らせは、別の分かれ道で受ける）。
5. `src/deep-bridge.ts`: spec 7 章の表のとおり。`window` の知らせは、`event.source === window` と `event.origin === location.origin` を確かめ、`noahBridgeMessage` に通った物だけを扱う。`location.origin` が `https://avoado.si` でなければ、何もしない。
6. `src/content.ts`: ポップアップからの「今の頁の題と、選んだ文」の問いに答える（送り主がこの拡張の時だけ。題は 200 字、選んだ文は 2,000 字まで）。今ある動きは変えない。
7. `src/popup.ts`: 同意の後の画面に、「このページから Nöah へ」の枠を足す。「奥を見る」（選んだ文、無ければ題）と、「これ不便」（一言の欄 200 字と「送る」。空なら押せない）。`https:` でない頁・Noah の頁では、枠を出さない。
8. `src/chrome.ts`: 使う API（`contextMenus`・`runtime.onInstalled`）の型を足す。

## 確かめ（全部やって、結果を PR 本文に書く）

1. `node --experimental-strip-types --test tests/noah-deep-*.test.mjs tests/noah-handoff.test.mjs` が全部通る。
2. `npm run typecheck` と `npm run lint:product` が通る。
3. `npm test`（全部の試験）と `npm run verify` が通る。この票の前から落ちている試験は、直さずに、名前と理由を書く。
4. `node toolkits/noah-autofill-extension/build.mjs <Git の外の dir>` が通り、`deep-bridge.js` ができる。
5. 実際のブラウザーで `/noah/deep` を開く（390 px と 1280 px）。文を入れて「奥を見る」を押し、国会会議録と法令から、本物の資料が並ぶ事を確かめる。はみ出し 0、44 px より小さい押す所 0。通信の一覧に、Noah の API への、言葉を含む通信が無い事を確かめる。画面の写真は、Git の外に置く。
6. `/noah/pain` を開き、道を出した後に「検索に出ない所から探す」が出て、押すと `/noah/deep` の欄に文が入る事を確かめる。URL に文が載っていない事を確かめる。

確かめられない物（PR 本文に「未確認」と書く）: 拡張の右クリックからの一周（橋が `https://avoado.si` でだけ動くため、公開の後に、本人の Chrome で確かめる）。

## 完了の記録

`CHANGELOG.md` の先頭、`docs/products/noah.md` の「新しい記録」、`codex/tasks/00-index.md` のこの票の行に、PR の番号を書く。
