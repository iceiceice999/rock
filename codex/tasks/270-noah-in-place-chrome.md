# 270 Noah を、使っているサイトの上に出す Chrome 拡張（押して話す・入った道具を見せる）

> 2026-12-11 の注: この作業票は 2026-12-08 に書いた物で、その日は GitHub へ push できず main に入らなかった。番号を 194 から 270 へ変えた以外、本文は変えていない。始める前に、設計書の末尾の「2026-12-11 に足した事」を読む（拡張の「これ不便」・受け取り箱・「探して無い時に、その場で作る」との受け持ちの分け方が書いてある）。12-08 の後に main が進んでいるので、本文が挙げるファイルの行や名前が今と違う時は、今の main に合わせる。

2026-12-08。設計の正本は [docs/services/noah-agent-in-place.md](../../docs/services/noah-agent-in-place.md)。この文書は、Codex に渡す指示書です。task 271（iPhone）とは独立していて、先に終わらせてよいです。

## 0. この task で出来上がる物

Chrome 114 以上で動く、新しい拡張機能 1 つ（試作）。本人が拡張のボタンを押して不便を話すと、サイドパネルに「道」が出る。本人が「この画面を渡す」を押した時だけ、見ているタブの題名・リンク・見出しを読む。作業中は、サイドパネルに「どの道具に入り、今何をしているか」が行ごとに出て、見ているページの隅にも小さな札が出る。

| # | 物 | 場所 |
| --- | --- | --- |
| 1 | 拡張機能の本体 | `toolkits/noah-in-place-extension/`（新しい別の拡張。既存の `toolkits/noah-autofill-extension` は変えない） |
| 2 | 道具の状態を持つ小さな部品（画面に依らない） | `lib/noah-in-place-state.ts` |
| 3 | 試験（部品） | `tests/noah-in-place-state.test.mjs` |
| 4 | 試験（本物の Chrome に入れて確かめる） | `scripts/test-noah-in-place-extension.mjs`（`scripts/test-noah-autofill-extension.mjs` の作りに合わせる） |
| 5 | 作り物のページ（試験用。外へ通信しない） | `tests/fixtures/noah-in-place/` |
| 6 | 記録 | `CHANGELOG.md` の先頭、`codex/tasks/00-index.md` の 270 の行、`docs/services/noah-agent-in-place.md` の末尾の「確かめた結果」の節（新しく足す） |

## 1. 決まっている事（変えない）

- 本人の指示（2026-12-08）: 他の媒体の上に乗せる。使いにくいと思った所で、すぐ Agent になる。動いている事が、関係図でなく実際に使っている様子で分かる。
- 常時は聞かず、常時は見ない。押している間だけ（既定案。本人が変えない限りこの task はこれで作る）。
- 売る版の拡張は、全サイトを常に読む権限（`host_permissions`、全サイトに入る `content_scripts`）を持たない。使う権限は `activeTab`・`scripting`・`sidePanel`・`storage` だけ。既存の自動入力の拡張（全サイトの権限を持つ試作）は、この task では変えない。
- 渡す画面は、題名・リンク・見出しの一覧だけ。入力欄の値、パスワード・カード・個人番号の欄、画像、本文全体は読まない。`input`・`textarea`・`select` の `value` は、種類に関係なく読まない。
- Noah 自身の画面（`avoado.si` と、その下のドメイン）では、画面を渡す操作を出さない。
- 声や文の中身を、実行の承認に使わない。「作る」「頼む」は、本人が別に押す（`lib/eve-pain-intake.ts` の決まり）。
- 不便の文を、URL に載せない。ログにも出さない。

## 2. 触ってよい物・いけない物

**作ってよい・変えてよい物**: 0 章の表の物。`package.json` の `scripts`（`noah:inplace:build` と `noah:inplace:test` を足す。`npm run verify` の鎖には、本人が決めるまで足さない）。`docs/README.md` は、設計書の 1 行だけ足してある（足し済み）。

**変えない物**: `toolkits/noah-autofill-extension/` の中、`lib/eve-pain-intake.ts` の中、`data/noah-part-cards.json`、`archive/`、`docs/evidence/`。Chrome ウェブストアへの公開・申込・提出は、AGENTS.md §6 の通り本人の許可が出るまでしない。

## 3. 作る物

### 3.1 構成

```
toolkits/noah-in-place-extension/
  manifest.json      MV3。permissions は ["activeTab","scripting","sidePanel","storage"] だけ。host_permissions なし。content_scripts なし
  build.mjs          esbuild で background.js / side-panel.js / page-reader.js / office-card.js を作る。出力先を引数で受ける（既存の build.mjs と同じ）
  src/background.ts  拡張のボタンを押した時にサイドパネルを開く。メッセージの受け渡し
  src/side-panel.html, side-panel.ts, side-panel.css
  src/page-reader.ts 押された時だけ、そのタブへ差し込む。題名・リンク・見出しだけを返す
  src/office-card.ts 押された時だけ、そのタブの隅に札を出す（閉じた shadow root）
  src/chrome.ts      使う API だけの型（`toolkits/noah-autofill-extension/src/chrome.ts` の書き方に合わせる。sidePanel と scripting を足す）
  src/README.md      入れ方（Chrome で「パッケージ化されていない拡張機能を読み込む」）と、権限の説明
```

- サイドパネルは、拡張のボタンを押した時に開く。`chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true })` を使う。`chrome.sidePanel.open()` は、本人の操作の中でだけ呼ぶ（Chrome 116 以上。114・115 では、ボタンで開く方だけにする）。
- 画面を渡す時は、`chrome.scripting.executeScript({ target: { tabId }, files: ['page-reader.js'] })`。呼ぶのは「この画面を渡す」を押した時だけ。`activeTab` は、本人の操作の後、そのタブにだけ一時的に効く。別のサイトへ移ったり、タブを閉じたりすると失効する。**失効した時は、読めなかった事を状態に出す**（成功と見せない）。
- ページの隅の札（`office-card.ts`）は、画面を渡した後に、同じ仕組みで差し込む。閉じた shadow root・`position: fixed`・ページの並びを動かさない。押せるのは「止める」と「閉じる」だけ。読んでいる項目は、1 つずつ枠で示すが、ページの DOM は書き換えない（枠は札の側に重ねて描く）。

### 3.2 話から道を出す

- `lib/eve-pain-intake.ts` の `evePainPlan` をそのまま使う（同じ入力で同じ結果。通信・保存・LLM なし）。esbuild で拡張に入れる。部品のカード（`data/noah-part-cards.json`、約 130KB）は、`build.mjs` が作る時に写して入れる。サイドパネルに「道の一覧: 2026-12-08 版」のように、写した日を出す。
- 話す入口は、押している間だけ聞く。`lib/mini-local-speech.ts` の使い方を `components/noah-pain-entrance.tsx` で読んで合わせる。声が使えない時は、文字の入力欄だけで動く（落ちない）。1,000 文字（`EVE_PAIN_MAX_CHARS`）まで。
- 道が出たら、「道」のカード（使う道具・入れる物・確かめられる点）を出す。「作る」「頼む」は別のボタン。この task の「頼む」は、Noah の画面（`avoado.si`）を新しいタブで開く所までにする（行き先の作り方は `lib/noah-engineering-eve.ts` の `engineeringEveHref` を読んで合わせる。**不便の文は URL に載せず、部品の鍵だけを載せる**）。

### 3.3 道具の状態（`lib/noah-in-place-state.ts`）

画面に依らない小さな部品にして、サイドパネルとページの隅の札が同じ物を使う。

- 道具 1 つの形: `{ id, name, origin, state, line, done, total, reason }`。`state` は `'before' | 'working' | 'entered' | 'refused'`。
- 日本語の表示: 入る前 / 作業中 / 入りました / 入れませんでした（理由を付ける）。色だけで伝えない（言葉と形を必ず付ける）。
- 遷移は一方向: `before → working → entered`。`before → refused` と `working → refused` もある。**後戻りと、`entered` から `working` へは戻れない**。戻そうとしたら例外を投げる（試験が確かめる）。
- `done` は `total` を超えない。`total` が不明の間は、n/N を出さず「確認中」と出す。**時間で進む見せかけの進み具合は作らない**。実際に処理した件数だけを `done` に入れる。
- 状態を変える入口は、実際の処理の結果を受けた時だけ。呼んでいない道具を `entered` にする入口は作らない。
- 記録は、押した日時・入った道具の名前・各状態の時刻・渡した画面の種類と件数だけ。画面の中身と声の録音は残さない。

### 3.4 画面（サイドパネル）

- 上から: 話す・文字を入れる欄 → 「道」のカード → 「この画面を渡す」（`activeTab` が要る時だけ出る）→ 道具の行の一覧 → 「止める」。
- 道具の行 1 つ: 名前・状態の言葉・今の 1 文・n/N・細い進み具合の線。作業中の行は、黄色の外枠（`#FFC53D`。Noah の既存の強調色があればそれに合わせる。AGENTS.md §9）。入った行は黒地。入る前の行は点線。
- 「入りました」になった瞬間に、行の上に黒い帯「Noah が入りました」を 1 回だけ出す。0.35 秒で上から入る。`prefers-reduced-motion: reduce` では動かさず、すぐ出す。
- 幅は 320〜480 px（サイドパネルの幅）で、はみ出しなし。押す所は 44 px 以上。AGENTS.md §9 の通り、`design/references/README.md` と、`components/noah-agent-office.tsx` の言葉を先に読む。

## 4. 試験と、完了の条件

| 条件 | 確かめ方 |
| --- | --- |
| 部品の試験が全部通る | `node --experimental-strip-types --test tests/noah-in-place-state.test.mjs` |
| 遷移の試験: 後戻り・飛び越え・`done > total` が全部例外になる | 上の試験 |
| 押す前に読んだ数が 0 | 本物の Chrome に拡張を入れ、作り物のページを開く。ボタンを押す前に、`chrome.scripting` の実行が 0 回、ページの DOM の変更が 0 回であること（試験用の目印で数える） |
| 値を読んだ数が 0 | 作り物のページに、入力欄（値入り）、`type=password`、`autocomplete=cc-number` の欄、画像、長い本文を置く。渡された JSON に、その値・欄・画像・本文が 1 つも入っていない |
| Noah 自身の画面で動かした数が 0 | ホスト名の判定の部品を単体で試験する。`avoado.si` と `*.avoado.si` では「この画面を渡す」を出さず、`avoado.si.example.test` や `notavoado.si` のような似た名前では出す。実際の `avoado.si` へは通信しない |
| 失効した時の表示 | 渡した後に、同じタブを別のサイトへ移す。状態が `refused`（理由「タブが変わりました」）になり、成功と出ない |
| 権限 | 出来た `manifest.json` に `host_permissions` と `content_scripts` が無い。`permissions` が `["activeTab","scripting","sidePanel","storage"]` だけ |
| 画面 | サイドパネルのページ（`chrome-extension://…/side-panel.html`）を 320・400・480 px で開き、はみ出し 0・44 px より小さい押す所 0。作業中・入りました・入れませんでした・入る前の 4 つの状態が、全部この画面で見える（作り物の入力で出す） |
| 通信 | 試験では、拡張から外への通信が 0（`context.route('**/*', …)` で、`chrome-extension:` と作り物のホスト以外を `abort` し、`abort` された数が 0） |

- 本物の Chrome に入れる試験は、既存の `scripts/test-noah-autofill-extension.mjs` と同じく、`NOAH_PLAYWRIGHT_PACKAGE`・`NOAH_CHROME_PATH`・`NOAH_TEST_OUTPUT`（Git の外）を環境変数で受ける。拡張を起動時に読み込める Chrome（Chrome for Testing・Chromium）が要る。`sidePanel` はヘッドレスで動かない場合がある。動かない時は、サイドパネルのページを通常のタブで開いて画面の確認をし、`sidePanel` が開く事は、動かせなかったと記録に書く（成功と書かない）。
- `npm run verify`（task 02 後は typecheck + lint:product + test）を通す。通らない失敗は、直すか、理由を PR 本文に書いて本人に判断を渡す。テストを消して通さない。
- 実機の Chrome（本人の Chrome）に入れて確かめるのは、本人がやる。PR 本文に、入れ方と確かめる手順を 5 行以内で書く。

## 5. やらない事

- Chrome ウェブストアへの公開・申込。
- 本番 D1 への migration。新しい API の追加（この task は、既存の部品と `avoado.si` の画面を開く所まで）。
- ユーザー補助（accessibility）や全サイトの権限を足す事。常時の録音・常時の画面の読み取り。
- 他社サイトへ、本人の操作なしで書き込んだり押したりする事。
- 動画・画像・本文の保存や再配布。
- 見本の動き（時間で進む作り物）を、そのまま製品に入れる事。

## 6. 報告の形

PR 本文に、次を書く。

1. 作った物の一覧と、4 章の各条件の結果（コマンドと、通った・落ちた）。
2. 動かせなかった物（`sidePanel` がヘッドレスで開かない等）と、その理由。
3. 本人に判断を渡す物（設計書の「本人に聞く事」のうち、この task で既定案のまま作った物）。
4. 未完了と、次の担当が再開するための手順。
