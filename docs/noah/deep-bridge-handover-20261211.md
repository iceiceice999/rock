# 引き継ぎ書: 「奥の入口」（task 260・PR #258）の仕上げと、「今日の分」（task 262）の実装

2026-12-11 04:49（日本時間）に書いた。書いた人は Claude（Fable）。読む人は、この会話を一度も見ていない Opus を想定している。この 1 枚と、ここから指す文書だけで、最後まで進められるように書いた。

## 0. 最初に読む所

- **今どうなっているか。** Noah の新しい頁「奥の入口」（`/noah/deep`）は、式・画面・ブラウザーの拡張機能・試験まで作り終わり、GitHub の PR #258（下書き）に全部 push してある。本物の窓口（国会会議録・法令・論文）から資料が並ぶ事も、確かめた。
- **残っている事。** (A) 検証の残りを回して、PR の本文を書き直し、下書きを外す。(B) もう 1 つの新しい機能「今日の分」（`/noah/clips`）を実装する。(C) ノエルが申請を済ませた後の段。
- **してはいけない事。** ノエルが「マージして」と言うまで、PR #258 を main へマージしない（この会話の依頼は「push まで」だった。マージすると、定期の配備で本番に出る）。本番のデータベース・本物のお金・外のサービスへの申請には、触らない。

読む順は、この文書 → [AGENTS.md](../../AGENTS.md)・[CLAUDE.md](../../CLAUDE.md)（作業規則）→ 必要になった時に [短い設計](../services/noah-deep-bridge.md)・[決まりの正本](spec-260-deep-bridge.md)・[作業票 260](../../codex/tasks/260-noah-deep-bridge.md)・[作業票 262](../../codex/tasks/262-noah-clip-menu.md)。地図は `node scripts/map.mjs noah deep`。

## 1. この会話の目的と、ノエルが言った事・決めた事

### 1.1 依頼

2026-12-11 02:59 のノエルの依頼（そのままの文）:

> 会話を元にメタ認知しながらそれぞれのトピックの仕組みを分析して。それをもとに自由にNoahの仕組みを改良したり新機能作るためにopus使って実装pushまでして　https://github.com/iceiceice999/rock

「会話」は、2026-12-08〜12-10 のノエルと Claude の会話と、12-10 の音声メモ（2 人の会話の書き起こし。誰の発言か・決定かは、確かめていない）である。

### 1.2 ノエルが言った事（会話と音声メモから）

| 日 | 言った事 | この作業での受け止め |
| --- | --- | --- |
| 12-08 | Noah を「ディープウェブとの架け橋」になるように設計したい。狙いは、正しいものが発信される、偏らないものを発信できるようにする事 | 元の資料を、安く確かめられる入口を作る |
| 12-09 | 正しさを確かめる「専用」の仕組みではなく、Telegram のように「あくまで自由」な場所。Noah に Tor（Onion Browser）のような役割を持たせたい。組み合わせの案に「それは素晴らしい発明だね」 | 正しい・誤りを判定しない。言葉を会社が見ない形にする |
| 12-10（音声メモ） | 新しい SNS で戦わず、今ある SNS の上に乗る拡張機能にする。「使いにくい」と感じた瞬間を拾って、すぐ Noah で道具にする（例: 保存した筋トレの動画を、自分用の 15 分にまとめる）。つながった事は、関係図ではなく、使っている様子で見せる。表に出ていない文献（国会図書館の資料など）を生かしたい | 拡張の入口（右クリック・「これ不便」）、場所ごとの今の様子を見せる画面、「今日の分」の設計 |
| 12-10 22:07（音声メモ） | 会社は「エージェントをビルドするだけの会社」として売り出す | 言葉を、Noah のサーバーへ送らない |
| 12-11 02:59 | 上の依頼。「opus 使って」「push まで」 | 実装は Opus。マージは、言われていない |
| 12-11 04:49 | Fable の枠を節約する。頭脳が要る部分だけ Fable が終わらせ、残りは Opus へ引き継ぐ | この文書を書いた |

### 1.3 Claude が決めた事（任された既定。ノエルが、いつでも変えられる）

ノエルは、細かい所を決めていない。Claude が決めて、[短い設計](../services/noah-deep-bridge.md) の 5 章と [決定の記録](../structure/07-decisions-from-minutes.md)（2026-12-11 02:59 の行）に書いた。大事な物だけ、ここに書く。

| 事 | 決めた事 | 理由 |
| --- | --- | --- |
| 「橋」が届く深さ | 検索に出ない正規の場所（図書館・統計・議事録・法令・論文）まで。Tor でしか開けない所（.onion）は巡回しない。招待が要る集まりにも入らない | 「正しいものが発信される」に効くのは、元の資料を安く確かめられる事。.onion の巡回は、守る事と費用が大きく、明日の利用者の作業を変えない |
| たずねる所 | 利用者の端末（ブラウザー）から、直接たずねる。Noah のサーバーを通さない | サーバーを通すと、会社が言葉を見る側になる。相手の「続けてたずねない」決まりも、1 人ずつなら守れる |
| 正しさ | 判定しない。出どころを並べるだけ。反応の数で並べ替えない | 12-09 の「あくまで自由で」 |
| 申請や登録が要る場所 | 申請が済むまでは、言葉を入れた形で、その場所の検索の頁を開くだけ | 相手の決まりを破らない。申請は、ノエルがする（AGENTS.md §6） |
| お金 | この入口では、動かさない | 匿名で見られる所と、お金の所を、1 か所に置かない |
| 画面の言葉 | 最初は日本語だけ | 最初の場所が日本の資料。2026-11-21 の先例 |
| 数（言葉は日本語 3 つ・英語 4 つまで、8 秒で打ち切り、10 分だけ覚える、など） | 全部「候補」 | 変えるのはノエル |

## 2. ここまでにやった事

### 2.1 作った物

| 物 | 場所 | 状態 |
| --- | --- | --- |
| 会話の仕組みの分析（話題ごとの仕組み 10 個、Claude の読みの癖と手当て、作った物との対応） | [deep-bridge-mechanisms-20261211.md](deep-bridge-mechanisms-20261211.md) | 済み |
| 短い設計（04 §3 の書式） | [../services/noah-deep-bridge.md](../services/noah-deep-bridge.md) | 済み |
| 決まりの正本（場所の一覧 16、言葉の取り方、たずね方、画面の文、拡張とのつなぎ、確かめた事と出典） | [spec-260-deep-bridge.md](spec-260-deep-bridge.md) | 済み |
| 式 7 本 | `lib/noah-deep-terms.ts`・`noah-deep-places.ts`・`noah-deep-connectors.ts`・`noah-deep-run.ts`・`noah-deep-cite.ts`・`noah-deep-view.ts`・`lib/noah-handoff.ts` | 済み。Fable が読んで確かめた |
| 画面 | `app/noah/deep/page.tsx`・`components/noah-deep-bridge.tsx`・`components/noah-deep-bridge.module.css` | 済み。Fable がコードと画面の写真を確かめた |
| 今ある画面への足し | `components/noah-pain-entrance.tsx`（出口「検索に出ない所から探す」と、拡張の「これ不便」を受ける所） | 済み |
| 公開する頁の一覧 | `services/sky-web/main-page-policy.mjs`（`/noah/deep` を足した）、`lib/noah-share-metadata.ts` | 済み |
| ブラウザーの拡張機能（版 0.9.0） | `toolkits/noah-autofill-extension/`（`manifest.json`・`build.mjs`・`src/background.ts`・`popup.ts`・`content.ts`・`chrome.ts`・`ui.css`、新しい `src/deep-bridge.ts`・`src/handoff.ts`） | 済み。Fable が差分を読んで確かめた |
| 試験 | `tests/noah-deep-*.test.mjs`（6 本）・`tests/noah-handoff.test.mjs`、見本 `tests/fixtures/noah-deep/`、拡張の確かめの台本 `scripts/test-noah-deep-extension.mjs` | 済み |
| 地図 | `data/repo-areas.json` に話題 `deep` を足した（`node scripts/map.mjs noah deep`） | 済み |
| 画面の応答の実測の記録 | `data/web-security-response-current.json`（取り直した。3.4 を見る） | 済み |
| 記録 | `CHANGELOG.md` の先頭、`docs/products/noah.md` の「新しい記録」、`codex/tasks/00-index.md` の 260 の行、`docs/structure/07-decisions-from-minutes.md` | 済み |
| 次の作業票 | [261](../../codex/tasks/261-noah-deep-bridge-next.md)（申請の後の段）、[262](../../codex/tasks/262-noah-clip-menu.md)（「今日の分」。設計は [../services/noah-clip-menu.md](../services/noah-clip-menu.md)） | 書いただけ。実装は無い |

### 2.2 言葉の意味（この文書と、決まりの正本で使う言葉）

| 言葉 | 意味 |
| --- | --- |
| 場所 | 検索に出ない正規の資料がある所（国会会議録検索システムなど）。全部で 16 |
| 届き方 | Noah が場所にどう届くか。「その場で出す」（4 か所）・「拡張があれば、その場で出す」（arXiv の 1 か所）・「言葉を入れた形で、検索の頁を開く」（6 か所）・「入口だけ案内する」（5 か所） |
| 接続口 | 1 つの場所への、決まったたずね方と読み方（`lib/noah-deep-connectors.ts`。LLM を使わない） |
| たずね役 | 接続口を使って、決まり（決まった相手だけ・1 本ずつ・間隔・8 秒・大きさ）を守って通信する物（`lib/noah-deep-run.ts`） |
| 探す言葉 | 利用者の文から取り出した言葉（`lib/noah-deep-terms.ts`） |
| 札 | 資料 1 件に付ける、出どころの情報（場所・持ち主・番号・日付・取得日） |
| 渡し | 拡張や別の頁から、URL を使わずに文を渡す仕組み（`lib/noah-handoff.ts`） |
| 橋 | 拡張が Noah の頁に入れる小さい台本（`deep-bridge.js`）。頁と拡張の間の知らせを運ぶ |

### 2.3 だれが何をしたか

分析・設計・決まり・見直しは Fable がした。実装と試験の実行は Opus がした（式・画面・拡張の 3 人）。Fable は、Opus の報告をうのみにせず、コード・試験・画面の写真を読んだ。実際の投稿に近い 15 の文で言葉の取れ方を試し、決まりを 3 回直した（3.2）。

## 3. わかった事

### 3.1 場所ごとの決まり（2026-12-11 に、1 回ずつたずねて確かめた。細かい表は、決まりの正本の 8 章）

- 国会会議録の検索用 API は、手続きなしで使える。ブラウザーの頁から直接呼べる。続けてたずねる時は、数秒空ける。0 件の時は、答えに `speechRecord` が無い。半角の「AI」でも全角の「ＡＩ」でも、同じ件数が返る。
- e-Gov 法令 API（Version 2）は、登録なしで使える。ブラウザーの頁から直接呼べる。**0 件の時は、HTTP 404 と `{"code":"404001"}` が返る**（誤りではない）。全部の言葉を含む条文だけが当たるので、3 つの言葉では 0 件になりやすい。
- PubMed と Crossref は、鍵なしで、ブラウザーの頁から直接呼べる。Crossref は「1 秒に 1 回・同時に 1 本」。
- arXiv は、鍵なしで使えるが、ブラウザーの頁からは直接呼べない（拡張の裏側からなら呼べる）。「3 秒に 1 回」。
- 国立国会図書館サーチ・J-STAGE・e-Stat・CiNii の API は、会社が使うには、申請や登録が要る。だから、今は検索の頁を開くだけにしてある。

### 3.2 探す言葉の取り方（一番、判断が要った所）

端末の「語に分ける関数」（`Intl.Segmenter`）を使う。漢字の語が続く所は、10 字までなら、そのまま 1 つの言葉にする（「個人情報保護委員会」を分けると、別の物が当たるため）。実際の投稿に近い文で試して、次の 3 つを直した。直しは全部、決まりの正本（2・3 章）と試験に入っている。

| 見つかった弱い所 | 直し |
| --- | --- |
| 「マイナ保険証の」→「保険」（「証」が落ちる）。「東京都の」→「東京」。「最高裁が判断した」→ 消える | 最後の 1 字を外すのは、すぐ後ろの語が送りがなの時だけにした。助詞の前では外さない |
| 「10万円」→「万円」、「2024年度予算」→「年度予算」、「30代女性」→「代女性」 | 数字のすぐ後ろの、数える字（万・円・年・代など）を外す |
| 「AIの規制」→ 国会会議録へ「規制」だけが送られる。`WHO` が、数えない言葉 `who` に当たって消える | 日本語の場所には、日本語の言葉に続けて英字の言葉も送る（合わせて 3 つまで）。全部が大文字の語は、数えない言葉に当たっても残す |

ほかに決めた事: 立場の言葉（賛成・反対・支持・擁護・批判）は、探す言葉に入れない。立場の言葉で探すと、片方の立場の資料だけが集まるからである。0 件で言葉が 2 つ以上の時は、1 つ目の言葉だけで、1 回だけたずね直す。

分かっている限界: ひらがなだけの名詞（「がん」「こども」）は取れない。「マイナ保険証」は「マイナ」と「保険証」に分かれる。「税収上振れ」は「税収上」になる。利用者は、画面の札を押して、言葉を外す・足す事ができる。

### 3.3 画面と拡張で確かめた結果

| 確かめ | 結果 |
| --- | --- |
| 式の試験（`tests/noah-deep-*.test.mjs`・`tests/noah-handoff.test.mjs`・`tests/noah-autofill-*.test.mjs`） | 全部通過（落ちた数 0） |
| 型の確かめ（リポジトリ全体）・`npm run lint:product` | 誤り 0 |
| 開発用のサーバーで、本物の窓口へ（Opus。390 px と 1280 px） | 「少子化対策の財源として、消費税を上げるべきだ」→ 国会会議録 5 件・法令 2 件（3 つの言葉では 0 件で、「少子化対策」だけでたずね直した事が画面に出る）。`fertility` を足すと PubMed 5 件。はみ出し 0。44 px より小さい押す所 0 |
| Crossref | 開発中の 1 回だけ「つながりませんでした」になった。後で Fable が、本物のブラウザーの頁から、同じ設定で 1 回たずねて、読める事を確かめた（200）。作業場の出口は多くの人と共用なので、「1 秒に 1 回」の制限に当たったと見ている |
| 本番用に組み立てた物（`npm run build` → 手元の本番用サーバー）で、`/noah/deep`（Fable） | 200。国会会議録 5 件・法令 2 件。外への通信は、その 2 か所への 3 回だけ。頁の URL と `localStorage` に、言葉は無い。渡しは、1 回だけ読めて、消える |
| 拡張（Opus。本物の Chromium に入れる台本。外へは通信しない） | 10 項目が通過 |

### 3.4 `npm run verify` について分かった事

1. **`release:check` で止まった。原因と直しは、分かっている。** 公開する頁の一覧（`services/sky-web/main-page-policy.mjs`）は、「画面の応答の実測の記録」（`data/web-security-response-current.json`）の入力の 1 つである（一覧は `scripts/web-security-evidence.mjs` の `WEB_SECURITY_INPUTS`）。一覧に頁を足すと、記録の hash が古くなる。[handover-20261204.md](handover-20261204.md) の 4.2 の手順で取り直すと、通る。**「今日の分」で `/noah/clips` を足す時も、同じ事が起きる**（手順は 6 章の B-6）。
2. **`sky:a2a:workflow:test` で止まる。この作業場の事情で、このブランチの変更とは関係が無い。** 作業場は、外への通信に中継（`HTTPS_PROXY`）を使う。wrangler が「Proxy environment variables detected」という注意書きを出し、検査（`scripts/check-sky-a2a-workflow.mjs`）が、それを JSON として読もうとして落ちる。中継の設定を外す事は、作業場の決まりで、してはいけない。この手順は飛ばして、残りを 1 つずつ回す（6 章の A-3）。
3. その前の 18 手順（`private:check` 〜 `sky:launch:check`）は、通った。飛ばした手順の後の 8 手順（`sky:a2a:workflow:positive`・`sky:agent-runtime:check`・`android:architecture:check`・`device-support:check`・`android:first-flash:check`・`shared:check`・`typecheck`・`lint:product`）も、通った。
4. **全部の試験（`npm test`）は、6,982 本のうち 6,942 本が通り、35 本が落ち、5 本が飛ばされた。落ちた試験は、このブランチが原因ではない。** 落ちた試験の名前は 34 個で、全部、この作業を始める前（main が `2ed23a5d` の時）の記録にある（その時は 69 本が落ちていた。main で 33 本が直った）。新しく落ちた試験は、0 本である。この機能の試験（名前に `noah-deep`・`noah-handoff`・`noah-autofill`・`main-page-policy`・`release-readiness` が入る物）は、1 本も落ちていない。落ちている 34 個の名前は、付録 B に書いた（MCP・バックアップ・SQLite の記録など、この作業場の事情で落ちる物である）。
5. **その後の手順のうち、落ちたのは 3 つで、どれも、このブランチが触っていない場所である。** `fashion:package:check`（「Fashion Brand Ops Connector ZIPがsourceと一致しません」と出る）、`test:noah-coconala`（3 本のうち 1 本が落ちる）、`test:avocado-mini-site`（`astro: not found`。その場所の依存が、作業場に入っていない）。通った手順は、`mcp:package:check`・`sdk:package:check`・`billing:check`・`operator-dock:check`・`test:fashion-brand-ops`・`test:public-preview`・`build`・`release:web-bundle:check`・`release:web-assets:check`・`test:api`・`mission:check`・`work:check`・`bot:check`・`noah:harvest:check` である。
6. **上の 4 と 5 は、この文書などの文書を足す途中〜前に回した結果である。** その後に変えたのは、文書だけである（`docs/noah/`・`codex/tasks/261`・`262`）。コードは変えていない。文書を読む試験が、足した後の文書で通るかは、まだ確かめていない（6 章の A-3）。

## 4. 試してだめだった事と、その理由

| 試した事 | だめだった理由 | 今の形 |
| --- | --- | --- |
| 漢字が続く所を、そのまま言葉にする | 「年々下」「人口減少続」のような、動詞の頭の字が混ざった言葉ができる。「賃上げ」も取れない | 文の全体を語に分けてから、漢字の語をつなぐ |
| 語に分けた結果を、そのまま言葉にする | 「個人情報保護委員会」が 5 つに割れて、別の物が当たる | 10 字までの漢字の並びは、そのまま 1 つの言葉にする。割った語は「ほかの候補」に出す |
| 最後の漢字 1 字を、後ろがひらがななら外す | 「保険証の」の「証」が落ちる | 後ろの語が送りがなの時だけ外す |
| 日本語の場所には、日本語の言葉だけを送る | 「AIの規制」の「AI」が送られない | 英字の言葉も続けて送る（合わせて 3 つまで） |
| 3 つの言葉を、そのまま法令にたずねる | 全部を含む条文だけが当たるので、0 件になる | 0 件なら、1 つ目の言葉だけで、1 回だけたずね直す |
| `npm run typecheck`（`tsc --noEmit`）を、そのまま回す | メモリーが足りずに落ちる事がある | `NODE_OPTIONS=--max-old-space-size=4096` を付ける |
| 型の確かめの小さい設定を、Git の外に置く | 型の定義を探す場所がずれる | リポジトリ全体の `tsconfig.json` で回す（途中の記録があれば 10 秒ほど） |
| 画面の確かめで、通信が静かになるまで待つ（`networkidle`） | Noah の殻が通信を続けるので、終わらない | `domcontentloaded` の後、欄（`textarea`）が出るのを待つ |
| 拡張の確かめで、開いたタブの最初の読み込みを `context.route` で止める | 拡張が開いたタブの最初の読み込みは、止められなかった。本番の `https://avoado.si/noah/deep` と `/noah/pain` を、2 回読みに行った（GET だけ。URL に文は無い） | 台本は、届かない中継を指定して、外への通信を全部止める |
| 外の窓口を試す時に、作り物のメールアドレスや会社の名前を付ける | 身元の情報を作って外へ送る事は、してはいけない（作業場の決まりで止まった） | 何も付けずに、1 回ずつ、間隔を空けてたずねる |
| 重い作業を、同時に回す（型の確かめ・開発用サーバー・Opus） | 03:55 に、作業場が作り直された（メモリーは 8 GB）。コミットしていない作業が消える所だった | 重い作業は 1 つずつ。作りかけは、こまめにコミットして push する |

## 5. 今の状態

| 物 | 状態 |
| --- | --- |
| リポジトリ | GitHub `iceiceice999/rock`。この会話の作業場では `/home/claude/rock` |
| ブランチ | `claude/noah-deep-bridge-20261211`。全部 push 済み |
| PR | [#258](https://github.com/iceiceice999/rock/pull/258)。**下書きのまま**。本文は、設計だけを書いた古い物のまま（付録 A の下書きに書き直す） |
| main との関係 | main の `a37e1ce3`（PR #259〜#265 まで）を、取り込み済み。その後に main が進んでいたら、A-2 で取り込む |
| コミット（古い順） | `2db77521` 分析・設計・決まり・作業票 → `930f46dc`・`1320bae4` 決まりの直し → `fc0c4357` 式と試験 → `b3e6da1d` 言葉の取り方の直し → `0eabfe65`・`dd511ff9` 作りかけの保存 → `ac5a6da0` 拡張 → `6f9562c9` 決まりの書き足し → `ffce093c` 作りかけの保存（画面の最後の形は、ここに入っている）→ `1e579507` main の取り込み → `5ef7a3c2` 地図 → `69eabf53` 完了の記録 → `3571e8c1` 実測の記録の取り直し → この文書のコミット |
| 「途中の保存」という名前のコミット（3 つ） | 作業場が作り直されても作業が消えないように、作りかけを保存した物。歴史は書き換えない（AGENTS.md §6）。そのままにする |
| 動いている作業 | 無い（検証の残りの手順を回す台本は、終わった。結果は 3.4 に書いた）。手順ごとの記録は `/tmp/claude-0/s/350314226262/scratchpad/rest/summary.txt`（手順ごとに 1 行）と、同じ所の `<手順の名前>.log`。その台本が回っている間に、この文書などの文書を足した（コードは変えていない）。文書を読む試験の結果は、その前後で変わりうる。**新しい会話からは、結果が見えない。その時も、迷った時も、A-3 を最初から回す** |
| 待っている物 | ノエルの答え（8 章）。特に、PR #258 をマージしてよいか |
| 一時のファイル | この会話の作業場の `/tmp/claude-0/s/350314226262/scratchpad/` に、確かめの写真・記録・手元の本番用サーバーの状態がある。リポジトリの中には、一時のファイルは無い。`dist/` は `npm run build` の出力で、Git は見ない |

## 6. 残りの作業（この順で）

### A. 「奥の入口」の仕上げ

**A-1. 作業場を用意する。**

```sh
# この会話を続ける時は、もうある: cd /home/claude/rock
# 新しい会話の時:
git clone https://github.com/iceiceice999/rock.git && cd rock
git fetch origin claude/noah-deep-bridge-20261211 && git checkout claude/noah-deep-bridge-20261211
npm ci
pwd && git status -sb && git log --oneline -3
```

終わったと言える条件: `git status` が「変更なし」で、ブランチが `claude/noah-deep-bridge-20261211`。先頭のコミットが、この文書を足したコミットである。

**A-2. main が進んでいたら、取り込む。**

```sh
git fetch origin main
git merge-base --is-ancestor origin/main HEAD && echo "取り込み済み" || git merge --no-ff origin/main
```

ぶつかった時の直し方は、7 章の「main を取り込んで、ぶつかった時」。終わったと言える条件: `git status` に `UU` の行が無い。取り込んだ時は、コミットして push する。

**A-3. 検証を回す。** 重い物は、1 つずつ回す（メモリーは 8 GB）。この会話の作業場では、下の全部を 1 回回し終えている（結果は 3.4）。その後に足したのは、文書だけである。だから、**続きの人は、(1)〜(3) と、(4) の全部の試験を 1 回回して、落ちた試験の名前が付録 B から増えていない事を確かめれば足りる**（(5) は、main を取り込み直した時と、新しい作業場の時だけ回す）。

```sh
# (1) この機能の試験。落ちた数が 0 である事
node --experimental-strip-types --test tests/noah-deep-*.test.mjs tests/noah-handoff.test.mjs tests/noah-autofill-*.test.mjs tests/main-page-policy.test.mjs 2>&1 | grep -E "^# (tests|pass|fail)"
# (2) 型。何も出ずに終われば、誤り 0
NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit -p tsconfig.json
# (3) lint と、地図と、公開の条件
npm run lint:product && npm run map:check && node scripts/check-release-readiness.mjs
# (4) 全部の試験。結果を Git の外のファイルに残す（10 分以上かかる）
npm test > <Git の外>/npm-test.log 2>&1; grep -E "^# (tests|pass|fail|skipped)" <Git の外>/npm-test.log
grep -E "^not ok " <Git の外>/npm-test.log | sort > <Git の外>/failed.txt
# (5) 検証の全部の手順
NODE_OPTIONS=--max-old-space-size=4096 npm run verify > <Git の外>/verify.log 2>&1; tail -20 <Git の外>/verify.log
```

`npm run verify` は、この作業場では `sky:a2a:workflow:test` で止まる（3.4 の 2）。止まったら、その後ろの手順を、1 つずつ回す。1 つ落ちても、次へ進めて、手順ごとの結果を残す。

```sh
for step in sky:a2a:workflow:positive sky:agent-runtime:check android:architecture:check device-support:check android:first-flash:check shared:check typecheck lint:product test fashion:package:check mcp:package:check sdk:package:check billing:check operator-dock:check test:noah-coconala test:fashion-brand-ops test:avocado-mini-site test:public-preview build release:web-bundle:check release:web-assets:check test:api mission:check work:check bot:check noah:harvest:check; do
  NODE_OPTIONS=--max-old-space-size=4096 npm run -s "$step" > "<Git の外>/$(echo $step | tr ':' '_').log" 2>&1; echo "STEP $step exit=$?"
done
```

手順の並びは、`package.json` の `verify` の並びと同じである（main で並びが変わっていたら、`package.json` の方に合わせる）。

落ちた手順や試験があった時の判断は、7 章の「検証で落ちた時」。終わったと言える条件: 落ちた物の 1 つずつについて、「このブランチが原因か、そうでないか」と、その根拠を書けている。このブランチが原因の物は、直して、もう一度回して、通っている。

**A-4. 拡張の確かめの台本を回す（外へは通信しない）。**

```sh
NOAH_PLAYWRIGHT_PACKAGE=/opt/npm-tools/node_modules/playwright-core \
NOAH_CHROME_PATH="$(ls -d /opt/pw-browsers/chromium-*/chrome-linux64/chrome | head -1)" \
NOAH_TEST_OUTPUT=<Git の外>/ext-e2e node scripts/test-noah-deep-extension.mjs
```

終わったと言える条件: 最後の行が `10/10 passed`。Playwright や Chromium が無い作業場では、回さずに、「回せなかった」と理由を PR に書く（`playwright install` は実行しない）。

**A-5. PR #258 の本文を書き直し、下書きを外す。**

付録 A の下書きを、Git の外のファイルに写す。「確かめた事と結果」の表の `<<…>>` の所を、A-3 と A-4 の結果で埋める。確かめていない事は、消さずに「確かめていない」と書く。

```sh
gh api -X PATCH repos/iceiceice999/rock/pulls/258 -F body=@<Git の外>/pr-body.md --jq .html_url
gh pr ready 258 --repo iceiceice999/rock || gh api -X POST repos/iceiceice999/rock/pulls/258/ccr/ready_for_review
```

`gh pr ready` は、作業場によっては使えない（GraphQL が止められている）。その時は 2 つ目の形を試す。どちらも使えなければ、下書きのままにして、ノエルに「下書きを外してください」と伝える。終わったと言える条件: PR の頁に、新しい本文が出ている。

**A-6. マージは、ノエルが「マージして」と言った時だけ。**

言われた時は、先に A-2 と A-3 の (1)〜(3) をやり直してから、次を実行する。

```sh
gh api -X PUT repos/iceiceice999/rock/pulls/258/merge -f merge_method=merge --jq .merged
```

`CHANGELOG.md` と作業票の一覧には、もう PR #258 と書いてあるので、マージの後に足す記録は無い。マージすると、定期の配備が、本番（avoado.si）に出す。出た後の確かめは A-7。

**A-7. 本番に出た後（出たかどうかは、ノエルか、配備をした担当に聞く）。**

```sh
npm run noah:prod:check -- https://avoado.si --out=<Git の外>/prod-check
```

頁の一覧は `app/noah` から自動で集まるので、`/noah/deep` も入る。結果を PR か `docs/products/noah.md` の「新しい記録」に書く。拡張の、本物の Chrome での確かめ（右クリック →「Nöah で奥を見る」→ 欄に文が入る）は、ノエルがする（8 章）。

**A-8. 片付ける。** Git の外に作ったファイルを消す。自分が立てたサーバーが残っていないか、`pgrep -af "vinext|workerd|wrangler"` で確かめる（止めるのは、自分が立てた物だけ。プロセスの番号で止める）。

### B.「今日の分」（`/noah/clips`）を実装する

保存した動画の URL を貼ると、今日やる分（初めは 15 分）に組んで、公式の再生の枠で、続けて流す道具である。設計は [../services/noah-clip-menu.md](../services/noah-clip-menu.md)、手順は [作業票 262](../../codex/tasks/262-noah-clip-menu.md)。作業票の最後の「実装の指示」の節に、触るファイル・決まり・確かめ・記録を、全部書いた。**その節のとおりに進める。** ここには、順番だけを書く。

- B-1. ブランチを切る。PR #258 がまだマージされていない時は、`claude/noah-deep-bridge-20261211` から `claude/noah-clip-menu-20261211` を切る（「奥の入口」のファイルを見本にするため）。マージされた後なら、最新の main から切る。
- B-2. 式と試験（`lib/noah-clip-menu.ts`・`tests/noah-clip-menu.test.mjs`）。
- B-3. 画面（`app/noah/clips/page.tsx`・`components/noah-clip-menu.tsx`・`.module.css`）と、公開する頁の一覧。
- B-4. 実際のブラウザーで確かめる（390 px と 1280 px）。
- B-5. 地図に話題を足す（`data/repo-areas.json`。`npm run map:sync`・`npm run map:check`）。
- B-6. 画面の応答の実測の記録を取り直す（`/noah/clips` を、公開する頁の一覧に足すため。3.4 の 1）。
- B-7. 記録（`CHANGELOG.md` の先頭・`docs/products/noah.md`・`codex/tasks/00-index.md` の 262 の行）と、PR。PR の base は、#258 がまだなら `claude/noah-deep-bridge-20261211`、マージ済みなら `main`。
- B-8. マージは、A-6 と同じ（ノエルが言った時だけ）。

ノエルが「今日の分は作らない」と言った時は、B を止める（8 章の 2）。何も言われていなければ、A が終わった後に進める。

### C. 申請の後の段（task 261）

国立国会図書館サーチ・e-Stat・CiNii・J-STAGE を「その場で出す」に上げる作業は、ノエルの申請が通るまで、始めない。[作業票 261](../../codex/tasks/261-noah-deep-bridge-next.md) に、申請が要らない小さい直しの候補も書いた。A と B が終わって、ノエルが「進めて」と言った時だけ進める。

## 7. 先に決めておいた判断

### 検証で落ちた時

| 起きた事 | する事 |
| --- | --- |
| `release:check` が「Web security policy: local production response実測またはinput hashが不一致」で落ちる | 入力のファイルが変わった。[handover-20261204.md](handover-20261204.md) の 4.2 の手順（`npm run build` → 手元の本番用サーバーを `127.0.0.1:8787` に立てる → `node scripts/check-web-security-response.mjs http://127.0.0.1:8787 --record-local-production`）で取り直し、`data/web-security-response-current.json` をコミットする。D1 の表を入れる手順は、この記録には要らない（`/api/health` が 503 でも、記録は取れる）。終わったら、サーバーを止める |
| `sky:a2a:workflow:test` が、`Unexpected non-whitespace character after JSON` で落ちる | 作業場の事情（3.4 の 2）。飛ばして、PR に理由を書く。`HTTPS_PROXY` は外さない |
| wrangler を使う手順（`sky:a2a:workflow:positive`・`sky:agent-runtime:check`・`billing:check`・`operator-dock:check`）が、通信や中継の誤りで落ちる | このブランチは、その場所（`services/sky-*`・`services/sky-billing`・`services/operator-dock`）を変えていない。誤りの文を 1 行、PR に写して、次へ進む |
| `npm test` で落ちた試験がある | 名前に `noah-deep`・`noah-handoff`・`noah-autofill`・`main-page-policy`・`release-readiness`・`repo-map`（地図）が入る物は、このブランチが原因の疑いが強い。原因を調べて、**式や文書の方を直す**（試験を消さない・ゆるめない）。それ以外は、同じ試験を main で回して比べる（`git worktree add <Git の外>/main-tree origin/main` の中で、その試験のファイルだけを `node --experimental-strip-types --test tests/<名前>.test.mjs` で回す。`node_modules` は、元の場所への symlink を張る）。main でも落ちるなら、このブランチが原因ではない。PR に「main でも落ちる」と、試験の名前を書く。参考: 作業を始める前（main が `2ed23a5d` の時）は、6,806 本のうち 69 本が落ちていた。その後、main で 33 本が直った（PR #261） |
| `release:web-bundle:check` か `release:web-assets:check` が、頁や部品が増えた事で落ちる | 検査の台本（`scripts/check-web-bundle-inventory.mjs` など）が出す文を読み、台本が示す更新の手順があれば、それに従う。手で数を書き換えない。手順が分からない時は、落ちたままにして、PR に誤りの文を写し、ノエルに伝える |
| `npm run build` が、メモリーで落ちる | ほかの重い作業（開発用サーバー・型の確かめ）を止めてから、`NODE_OPTIONS=--max-old-space-size=4096` を付けて回す |

### main を取り込んで、ぶつかった時

| ファイル | 直し方 |
| --- | --- |
| `CHANGELOG.md`・`docs/structure/07-decisions-from-minutes.md`・`docs/README.md`・`docs/noah/README.md`・`docs/products/noah.md` | 両側の行を、全部残す（AGENTS.md §8）。`CHANGELOG.md` は、自動で両側が残る設定になっている |
| `codex/tasks/00-index.md` | 両側の行を残し、番号の順に並べる。同じ番号を、ほかの会話が使っていた時は、**こちらの番号を変えない**（260〜262 は、もう PR とコミットの文に書いてある）。ぶつかった事を、PR とノエルに伝える |
| `data/repo-areas.json` | 両側の話題を、両方残す。その後 `npm run map:sync` と `npm run map:check` |
| `services/sky-web/main-page-policy.mjs`・`lib/noah-share-metadata.ts` | 両側が足した頁を、両方残す。その後、実測の記録を取り直す（上の表の 1 行目） |
| `data/web-security-response-current.json` | どちらかを取って、取り直す（上の表の 1 行目） |
| `components/noah-pain-entrance.tsx`・`toolkits/noah-autofill-extension/` | 両側の変更を、両方生かす。こちらが足したのは、渡しを受ける所・出口のボタン・橋の知らせ・拡張の入口だけである。今ある動き（道を出す・自動入力）は、main の側を優先する。直した後、A-3 の (1) と A-4 を回す |

### そのほか

| 起きた事 | する事 |
| --- | --- |
| 画面や式に、誤りを見つけた | 決まりの正本（spec-260）と食い違っているなら、コードを直す。正本の方が誤りなら、正本を直してから、コードと試験を直す。どちらの時も、試験を足す |
| 本物の窓口へたずねたい | 1 つの確かめにつき、「奥を見る」を 1 回だけ。くり返す確かめは、`tests/fixtures/noah-deep/` の見本を `page.route` で返す。身元の情報（メールアドレス・名前）を付けない |
| Crossref や PubMed が、たまに「つながりませんでした」になる | 相手の制限（Crossref は 1 秒に 1 回）に当たっている。画面が失敗を出して、ほかの場所が止まらなければ、正しい動きである。直さない |
| ノエルが、数（言葉の数・待ち時間など）や場所を変えたいと言った | 決まりの正本の数を直し、`lib/noah-deep-*.ts` の定数と試験を合わせる。場所を足す時は、正本の 1 章の表に 1 行足し、相手の利用条件の頁を読んで、届き方を決める。申請が要る場所は、「検索の頁を開く」から始める |
| ノエルが「サーバーを通して、もっと多くの場所をその場で出したい」と言った | 大きい変更である（会社が言葉を見る側になる）。その場で作らず、何が変わるか（言葉の扱い・記録・相手の利用条件）を 1 枚にまとめて、ノエルに見せてから進める |
| 作業場が作り直された・会話が途切れた | この文書と `git log` を読んで、A-1 から確かめ直す。コミットしていない物は、無い前提で進める |

## 8. やってはいけない事と、落とし穴

- **PR を main へマージしない**（ノエルが言うまで）。main へ直接 push しない。force push をしない。push 済みの歴史を書き換えない。
- **本番に触らない。** 本番のデータベース（D1）への migration、本物のお金、本番の鍵は、この作業に要らない。本番の `https://avoado.si` を、試験の台本から読みに行かない（公開の後の `noah:prod:check` だけが例外）。
- **外のサービスへ、申請・登録・問い合わせを送らない**（AGENTS.md §6）。国立国会図書館サーチ・e-Stat・CiNii・J-STAGE の申請は、ノエルがする。
- **Chrome ウェブストアなどへ、拡張を公開しない。**
- **言葉を、URL・保存先・記録・Noah の API に残す変更を入れない。** `/noah/deep` から `/api/` を呼ばない。`console` に言葉を出さない。相手から来た文を、HTML として入れない。
- **試験を消さない・ゆるめない。** 落ちた時は、式を直す。
- `archive/` と `docs/evidence/` を触らない。全体を検索しない（地図を使う。AGENTS.md §1）。
- **ほかの会話とぶつかる所。** 同じ夜に、10 ほどの会話が、同じリポジトリに PR を出している。main は、1 時間に何度も進む。みんなが同じ所に行を足すファイル（上の表）は、取り込むたびにぶつかりうる。作業票の番号と PR の番号は、ほかの会話が先に取っている事がある（足す前に、`codex/tasks/00-index.md` の最後と、GitHub の PR の一覧を見る）。
- **作業場の落とし穴。** メモリーは 8 GB（重い作業は 1 つずつ）。外への通信は中継を通る（Playwright は `proxy: { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' }`。番号は、作業場が作り直されると変わる。証明書の確かめを切らない）。`playwright install` を実行しない。GitHub は `gh api` の REST だけが使える事がある。push は `git -c push.negotiate=true push origin HEAD:refs/heads/<ブランチ>`。
- **コミットの書き方。** 作者は `--author="noellesugar99 <noellesugar99@users.noreply.github.com>"`。コミットの文の最後に、その会話の決まりの行（`Co-Authored-By:` と `Claude-Session:`）を付ける。

## 9. ノエルに聞く事

1. **PR #258 を、main へマージしてよいですか。** マージすると、定期の配備で、本番（avoado.si）に `/noah/deep` が出ます。依頼は「push まで」だったので、マージしていません。
2. **「今日の分」（保存した動画を、今日やる分に組む頁）を、運営が最初の 1 つとして作る形で、進めてよいですか。** 音声メモの例（筋トレの動画を 15 分に）を、Claude が機能の設計にしました。止める時は、言ってください。何も無ければ、Opus が進めます。
3. **申請をしますか。** 国立国会図書館サーチの API 利用申請、e-Stat の利用登録、CiNii の開発者登録（会社で使う事を、先にメールで伝える決まり）、J-STAGE の営利利用の申請です。通ると、その場所の資料も、その場で出せます。申請は、ノエル本人がします。
4. **「橋」が届く深さは、今の形で良いですか。** 今は、検索に出ない正規の場所までです。Tor の機能（.onion の頁を開く・公開する・回線を貸す）は、作っていません。12-09 に「素晴らしい発明」と言った組み合わせのうち、匿名の通信網そのものも欲しい時は、言ってください（短い設計の 5 章の表を、1 行変える形にしてあります）。
5. **たずねるのを、利用者の端末だけにした事は、それで良いですか。** サーバーを通せば、もっと多くの場所を、その場で出せます。その代わり、会社が言葉を見る側になります。
6. **拡張（0.9.0）は、どう配りますか。** 今は、開発中の試作です。Chrome ウェブストアへの公開は、ノエルの許可が要ります。公開の後に、本物の Chrome で、右クリック →「Nöah で奥を見る」を試してください。
7. **画面の言葉を、6 つの言語にしますか。** 今は日本語だけです（作業票 261）。
8. 音声メモは 2 人の会話です。この作業で使った考え（SNS の上に乗る・不便をその場で道具にする・動いている様子で見せる）のうち、ノエルの考えと違う物があれば、教えてください。

## 付録 A. PR #258 の本文の下書き

`<<…>>` の所を、A-3 と A-4 の結果で埋めてから、A-5 で使う。

```markdown
## 先に結論

Noah に「奥の入口」（`/noah/deep`）を足しました。気になった投稿や文を貼ると、探す言葉を取り出し、検索に出てこない正規の場所（国会会議録・e-Gov 法令・PubMed・Crossref）へ、**本人の端末が直接**たずねて、元の資料を、出どころの札（場所・番号・日付）を付けて並べます。言葉は Noah のサーバーへ送りません。URL にも保存先にも残しません。正しいか誤りかは決めません。

本物の窓口で確かめました。「少子化対策の財源として、消費税を上げるべきだ」から、国会会議録 5 件・法令 2 件が並びます（英語の言葉を足すと PubMed 5 件）。本番用に組み立てた物（build）でも、同じ結果を確かめました。

**まだの事は 3 つです。** main へのマージ（依頼は「push まで」だったので、していません）、本番（avoado.si）への公開、本物の Chrome での拡張の確かめです。

## 依頼と、読み方

本人の依頼（2026-12-11 02:59）:「会話を元にメタ認知しながらそれぞれのトピックの仕組みを分析して。それをもとに自由にNoahの仕組みを改良したり新機能作るためにopus使って実装pushまでして」。

分析は `docs/noah/deep-bridge-mechanisms-20261211.md` に書きました。話題ごとの仕組み（10 個）、Claude 自身の読みの癖と手当て、そこから作った物の対応の表です。引き継ぎは `docs/noah/deep-bridge-handover-20261211.md` です。

## 作った物

| 物 | 場所 |
| --- | --- |
| 分析・設計・決まりの正本 | `docs/noah/deep-bridge-mechanisms-20261211.md`・`docs/services/noah-deep-bridge.md`・`docs/noah/spec-260-deep-bridge.md` |
| 式（探す言葉・場所と届き方・接続口・たずね役・引用の文・渡し） | `lib/noah-deep-*.ts`・`lib/noah-handoff.ts` |
| 画面 | `app/noah/deep/page.tsx`・`components/noah-deep-bridge.tsx`（日本語だけ） |
| 今ある画面の改良 | `components/noah-pain-entrance.tsx`（出口「検索に出ない所から探す」。拡張の「これ不便」を受ける） |
| 拡張（0.9.0） | `toolkits/noah-autofill-extension/`（右クリック「Nöah で奥を見る」、ポップアップの「奥を見る」「これ不便」。足した権限は `contextMenus` だけ） |
| 試験 | `tests/noah-deep-*.test.mjs`・`tests/noah-handoff.test.mjs`・`scripts/test-noah-deep-extension.mjs` |
| 次の作業票 | `codex/tasks/261-…`（申請の後の段）・`262-…`（「今日の分」） |

| 届き方 | 場所 |
| --- | --- |
| その場で出す（4） | 国会会議録・e-Gov 法令・PubMed・Crossref |
| 拡張があれば、その場で出す（1） | arXiv |
| 言葉を入れた形で、検索の頁を開く（6） | 国立国会図書館サーチ・同デジタルコレクション・e-Stat・CiNii Research・J-STAGE・e-Gov データポータル |
| 入口だけ案内する（5） | EDINET・裁判例検索・J-PlatPat・官報・WARP |

## 守った線

- 言葉は Noah のサーバーへ送らない。`/api/` を呼ばない。URL・`localStorage`・記録に残さない。拡張から渡す時も、文は URL に載せず、一時の置き場から 1 回だけ読んで消す。
- 正しいか誤りかを決めない。反応の数で並べ替えない。立場の言葉（賛成・反対・批判など）は、探す言葉に入れない。
- 送る相手は、場所の一覧にある相手だけ。転送は追わない。Cookie も送り元も送らない。同じ場所へは 1 本ずつ、決まった間隔を空ける。
- 相手から来た文は、文字としてだけ出す。リンクは、その場所の host の `https:` だけ。
- .onion は巡回しない。この入口では、お金を動かさない。申請・登録・問い合わせは、していない。

## Claude が決めた事（任された既定。変えられます）

`docs/services/noah-deep-bridge.md` の 5 章と、`docs/noah/deep-bridge-handover-20261211.md` の 1.3 に書きました。数（言葉は日本語 3 つ・英語 4 つまで、8 秒、10 分など）は、全部「候補」です。

## 確かめた事と結果

| 確かめ | 結果 |
| --- | --- |
| `node --experimental-strip-types --test tests/noah-deep-*.test.mjs tests/noah-handoff.test.mjs tests/noah-autofill-*.test.mjs tests/main-page-policy.test.mjs` | <<数。落ちた数>> |
| `npx tsc --noEmit`（リポジトリ全体）・`npm run lint:product`・`npm run map:check` | <<結果>> |
| `scripts/test-noah-deep-extension.mjs`（本物の Chromium に拡張を入れる。外へは通信しない） | <<10/10 passed か、回せなかった理由>> |
| 開発用サーバーで、本物の窓口へ（390 px・1280 px） | 国会会議録 5 件・法令 2 件（3 つの言葉では 0 件 →「少子化対策」だけでたずね直した事が画面に出る）・PubMed 5 件。はみ出し 0。44 px より小さい押す所 0 |
| 本番用に組み立てた物（`npm run build` → 手元の本番用サーバー）で `/noah/deep` | 200。国会会議録 5 件・法令 2 件。外への通信は、その 2 か所への 3 回だけ。URL と保存先に言葉なし。渡しは 1 回だけ読めて、消える |
| 画面の応答の実測の記録（公開する頁の一覧に `/noah/deep` を足したので、取り直した） | PASS。`node scripts/check-release-readiness.mjs` は通過 |
| `npm test`（全部の試験） | 6,982 本のうち 6,942 本が通過、35 本が落ち、5 本が飛ばし。落ちた試験の名前 34 個は、全部、作業を始める前（main が `2ed23a5d` の時。69 本）から落ちていた物で、新しく落ちた試験は 0 本。この機能の試験は、1 本も落ちていない <<文書を足した後に回し直した結果で、数を直す>> |
| `npm run verify` | `sky:a2a:workflow:test` で止まる（作業場の通信の設定が出す注意書きを、検査が JSON として読もうとするため。このブランチの変更と関係が無い）。その前の 18 手順は通過。残りの 26 手順を 1 つずつ回した結果: 22 手順が通過（`typecheck`・`lint:product`・`build`・`release:web-bundle:check`・`release:web-assets:check`・`test:api`・`test:public-preview` など）。落ちたのは `test`（上の行）と、このブランチが触っていない 3 つ（`fashion:package:check`: ZIP が source と一致しない / `test:noah-coconala`: 3 本のうち 1 本 / `test:avocado-mini-site`: `astro: not found`） |

本物の窓口へたずねた回数は、少なく抑えました（開発中の 3 回の「奥を見る」と、本番用の組み立てでの 1 回。ほかは偽の応答）。身元の情報は付けていません。

## 確かめていない事・知っておいてほしい事

- 本番（avoado.si）への公開は、していません。公開の後に `npm run noah:prod:check -- https://avoado.si --out=<Git の外>` を回してください。
- 拡張は、本物の Chrome では確かめていません。橋は `https://avoado.si` の頁でだけ動くので、公開の後にしか一周を確かめられません。
- Crossref は、開発中の 1 回だけ「つながりませんでした」になりました。後で、本物のブラウザーの頁から同じ設定で 1 回たずね、読める事を確かめました。相手の「1 秒に 1 回」の制限に当たったと見ています。
- 拡張の確かめの台本が、最初の 2 回だけ、本番の `https://avoado.si/noah/deep` と `/noah/pain` を読みに行きました（GET だけ。URL に文は無い）。今の台本は、外への通信を全部止めています。
- 言葉の取り方には限界があります。ひらがなだけの名詞（「がん」「こども」）は取れません。「マイナ保険証」は「マイナ」と「保険証」に分かれます。本人が、札を押して外す・足す事ができます。

## 本人がする事

1. この PR を main へマージするか決める（マージすると、定期の配備で本番に出ます）。
2. 公開の後、PC の Chrome で拡張（0.9.0）を入れ直し、文を選んで右クリック →「Nöah で奥を見る」を試す。
3. 申請（その場で出す場所を増やしたい時）: 国立国会図書館サーチ・e-Stat・CiNii・J-STAGE。

## 進め方の記録

- 分析・設計・決まり・見直しは Fable、実装と試験の実行は Opus です。Fable は、実際の投稿に近い 15 の文で言葉の取れ方を試して、決まりを 3 回直しました。
- 「途中の保存」という名前のコミットが 3 つあります。作業場が一度作り直されたので、作りかけの分が消えないように保存した物です。
- main（PR #259〜#265）を取り込みました。ぶつかったのは `codex/tasks/00-index.md` の最後の行だけで、両側を残しました。

🤖 Generated with [Claude Code](https://claude.com/claude-code)

<<この会話の決まりの行（会話の URL）>>
```

## 付録 B. 今、落ちている試験の名前（34 個。2026-12-11 の、この作業場での結果）

全部、この作業を始める前から落ちていた。`npm test` を回し直した時に、ここに無い名前が落ちていたら、その試験を調べる（7 章の「`npm test` で落ちた試験がある」）。

```text
MCP flow citation sample returns the complete formatted document
MCP lifecycle lists four tools and runs all four through stdio
Mini unifont actually resolves the patched 8.x package
Noah operation packs ship existing runtimes and preserve their boundaries after extraction
PC citations runs the real fixed CLI with bounded failure and cleanup
Root history registers exact aliases and existing filename migrator skips CREATE replay
apply requires private owned parents, trusted ancestry and a single-link source; successful backup is durable snapshot bytes
backup disappearance just before COMMIT is caught by the SQLite commit authorizer and rolls back
backup replacement after fd creation or writing cannot redirect bytes into a sentinel
backup-parent replacement cannot publish or commit a fake backup
concurrent writer lock refuses alias mutation without partial rows
exclusive no-follow backup creation rejects a symlink installed at the open syscall
failed reauthorization invalidates the previous Passport and approval before dispatch
fresh database never records an unapplied alias
independent history delta validation rolls back a silent injected metadata rewrite
installation validates hashes, handles spaced paths, and needs no repository or SSD
journal/path changes and forged audit fail closed; symlink backup is never followed
legacy MCP preserves the real bundled lifecycle and four local processors
local backup must be separate and never overwritten; remote flags cannot be inferred
main history is an unchanged no-op and does not fabricate Root history
mid-transaction SQLite failure rolls back history/audit and restores exact logical state
offline source refuses recovery sidecars and WAL headers before SQLite can recover or create files
old main actual Workbench lacks the draft consumer, not accepted as a complete helper-only bridge
planning rejects every unreviewed SQL/journal addition before any source execution or file effect
receipt/pending/stop/revocation/deletion data and Drizzle high watermark survive restart; old-client invalid kind and stale CAS refuse
repeated reconciliation preserves original aliases, timestamps and append-only audit
replay validates missing schema, immutable guards, provenance and audit-history completeness without repairs
short writes and tampered descriptor readback never qualify as a verified backup
source path replacement at descriptor acquisition or writer-lock acquisition refuses before domain mutation
stale state and missing explicit digest fail before writing or replacing a backup
tool execution requires an exact, single-use approval and blocks direct bypass
unknown metadata insert triggers cannot delete tombstones, rewrite stop payloads, ignore or rewrite history
unknown source bytes and partial schema never gain canonical history
write authorizer rejects domain writes and independent postconditions roll back even an injected policy failure
```
