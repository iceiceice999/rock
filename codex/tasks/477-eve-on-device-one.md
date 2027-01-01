# 477 — 端末の中の Eve を 1 本にする

名札と検査で、受け取れないモデルを配らないようにする。受け取りの前に注意と同意を取る。携帯が自分で測れるようにする。

作成: 2027-01-01（Claude。2027-01-02 仕上げ）。実装する人: Codex。状態: **未着手。コードは無い。**

設計書（正本）: [端末の中の Eve を 1 本にする](../../docs/services/eve-on-device-one-20270101.md)。短い版: [04 の書式の 1 枚](../../docs/services/eve-on-device-one.md)。入口: [穴の地図](../../docs/services/eve-design-gaps-20270101.md)の 7 番。

**設定は閉じたまま作る。開けるのは本人。** この票が足す設定は無い。注意と同意は、設定なしで全員に出る（決めの 8）。本番の設定と D1 は変えない。

下の「○ 章」は、設計書の章の番号である。この票と設計書が食い違う時は、設計書が正。食い違いは PR の本文に書く。

## 何を作るか

携帯の中だけで動く Eve を、今ある Eve の画面 1 つにそろえる。受け取れないモデルを配らない検査と、受け取りの前の注意と同意と、携帯が自分で測る状態を足す。減らす手間は、待つ（受け取り中に何もできない）・直す（禁止が落ちた成果を直す）・手続き（機種ごとに人が測る）の 3 つで、[手間の通帳](../../docs/services/eve-effort-ledger-20270101.md)の `wait`・`fix`・`procedure` の秒と回数で測る。

## 先に読む物

1. [AGENTS.md](../../AGENTS.md)、[中国語ルールブック](../中国語ルールブック.md)、[Eve 開発・設計ルールブック](../../docs/services/eve-design-rulebook.md)。
2. 設計書の冒頭（10 項目）→ 0 章（今の main の事実）→ 1 章（どれを残すか）→ 9.1（作る順）。
3. 順ごとに、その章を読む。順 1 は 2 章（README は 2.7）。順 2 は 3.1〜3.6・7 章・8.1。順 3 は 2.6・3.5・8.1。順 4 は 4 章と 8.1。順 5 は 6 章と 3.2・3.3。順 6 は 5 章・7 章・8.1。順 7 は 1 章。順 8 は 9.2。順 2・3・5 の終わりの確かめは、3.3 の方法で行う。
4. どの順でも、8 章の試験の表の、その順の行。
5. 画面を作る順の前に、[DESIGN.md](../../DESIGN.md)、[デザイン参照](../../design/references/README.md)、対象の画面に関係する参照画像（AGENTS.md §9）。

## 先に要る物

- 作業ブランチは、main の `fa2cf9b63` より後から切る。[PR #625](https://github.com/iceiceice999/rock/pull/625)（端末の中の実行が、今の Eve の画面にある）と [PR #636](https://github.com/iceiceice999/rock/pull/636)（ビルドの中で 3 本を照合する）は、main に入っている。
- ほかの作業票は、先に要らない。順 1 から、1 つずつ PR にする。
- [PR #594](https://github.com/iceiceice999/rock/pull/594) は下書きのまま開いている。そのまま取り込まない。順 4 で、原文を別に持つ形を作る（4.6）。
- 型 `KeptLine` を、先にほかの作業票（[473](473-eve-saved-steps.md) など）が `lib/eve-phone.ts` に足していたら、足さずに使う。

## やる事（設計書 9.1 の順。1 つが 1 つの PR）

どの PR も、入れる前に `npm run verify` を通す。各順の「変えるファイル」「通す試験」「確かめの命令」「終わりの条件」は、設計書 9.1 の表の字のままである。試験では、本物の重みを使わない（小さい重みと、決めた答えを返すモデルを使う）。画面の試験の台は、`tests/fixtures/noah/screen.mjs` である。

試験のファイルは、各順の「変えるファイル」に入っている。＋ は、その順で新しく作る事を表す。

### 順 1 — 名札と、公開の後の検査・配布元の見張り（2 章）。これが最初

**変えるファイル**（＋は新しく作る）

- ＋`data/eve-local-manifest.json`
- ＋`scripts/eve-local-check.mjs`
- `scripts/check-sites-package.py`
- `scripts/stage-eve-release.mjs`
- `scripts/noah-prod-check.mjs`
- `.github/workflows/noah-keepalive.yml`
- `package.json`
- `toolkits/eve-local-noah/README.md`（2.7）
- ＋`tests/eve-local-manifest.test.mjs`
- ＋`tests/eve-local-check.test.mjs`

**足す関数**（`scripts/eve-local-check.mjs`）

```js
export function readEveManifest(path = 'data/eve-local-manifest.json')   // 読んで、形を確かめて返す
export function checkManifestShape(manifest)                             // 悪い所の一覧。無ければ []
export async function checkSiteParts(origin, manifest, fetcher = fetch)  // [{ id, ok, code }]
export async function checkEngine(origin, manifest, fetcher = fetch)     // [{ id: 'engine:<名前>', ok, code }]
export async function checkUpstream(manifest, fetcher = fetch)           // [{ id, ok, code }]
```

**やる事**

1. 名札 `data/eve-local-manifest.json` を作る。中身は、設計書 2.3 の JSON を 1 字も変えずに写す。重みそのものは Git に入れない。
2. エンジンのファイルの一覧・版・照合値を、名札に二重に持たない。名札の `engine` は、`public/eve-local/manifest.json` を指すだけにする。
3. 道具 `scripts/eve-local-check.mjs` を作る。`site` の部品は、`Range` を付けずに 1 回で受け取り、大きさと SHA-256 を照らす。
4. 応答が `text/html` なら、中身を見ずに `html` で落とす。
5. 土台は受け取らない。`HEAD` を 1 回、`redirect: 'manual'` で送り、`x-linked-size` と `x-linked-etag` を読んで、名札と照らす。
6. 通信の失敗は、5 秒あけて 2 回までやり直す（`RETRIES`）。404・大きさ違い・照合値違いは、やり直さずに落とす。
7. 1 つでも落ちたら、終わりの値は 1 にする。全部の結果を 1 つの JSON で出す。符号は、下の「守る名前と形」の表を使う。
8. `package.json` に 1 行足す: `"eve:local:check": "node scripts/eve-local-check.mjs"`。引数が無い時は名札の形だけを見て、通信しない。`-- <URL>` を付けた時は `site` の部品とエンジンの 4 つのファイルを照らす。`--upstream` を付けた時は、土台の配布元も見る。
9. `scripts/check-sites-package.py` の `approved` と、`scripts/stage-eve-release.mjs` の前の版の値を、名札から読む形に変える。
10. `lib/eve-in-browser.ts` と `toolkits/eve-local-noah/weights.mjs` の値は消さない。試験で、名札と同じである事を確かめる。
11. `scripts/noah-prod-check.mjs` の `cli` に、命令 `eve-local` を足す。`all` の時も動かす。結果は `report.eveLocal = { ok, rows }` に入れる。
12. `.github/workflows/noah-keepalive.yml` の今ある手順の後に、`if: always()` を付けて `node scripts/eve-local-check.mjs https://avoado.si --upstream` を足す。新しい workflow は作らない。
13. `toolkits/eve-local-noah/README.md` は、「公開時に端末用モデルを引き継ぐ」の節だけを、次の 2 か所で直す（2.7）。① 節の最初に足す:「部品の名前・大きさ・照合値・受け取り先の正本は `data/eve-local-manifest.json` である。値を替える時は、先に名札を直す。」② 最後の項目の「公開後も `/eve-local/` の各ファイルを実際に取得して作業票のサイズとSHA-256に一致することを確認する。」を、「公開した後は `npm run eve:local:check -- https://avoado.si --upstream` を動かし、全部 `ok` である事を確かめる。`npm run noah:prod:check` の中でも動く。」に替える。ほかの節の「B-D」と丸数字の名前は、順 2 で、画面の名前と一緒に替える。

**通す試験**: P1〜P3・P14・P16〜P18

今ある `tests/sites-package.test.mjs`・`tests/eve-local-runtime-stage.test.mjs`・`tests/eve-in-browser.test.mjs` は変えない。

**確かめの命令**

```sh
npm run eve:local:check
node --experimental-strip-types --test tests/eve-local-manifest.test.mjs tests/eve-local-check.test.mjs tests/eve-local-runtime-stage.test.mjs tests/eve-in-browser.test.mjs tests/sites-package.test.mjs tests/noah-prod-check.test.mjs
```

**終わりの条件**: 本番に `npm run eve:local:check -- https://avoado.si --upstream` を 1 回動かし、全部 `ok`。

### 順 2 — 注意と同意、モデルなしの作業の欄、画面の名前（3.2〜3.6・7 章）

**同意の押す所は、押さない。** 下の「やらない事」の最初の項を守る。同意の後の画面を手元で見る方法は、下の「同意の後の画面を見る台」の手順である。

**変えるファイル**（＋は新しく作る）

- ＋`lib/eve-unfiltered-consent.ts`
- ＋`lib/eve-local-faults.ts`
- `components/eve-in-browser.tsx`
- `components/eve-in-browser.module.css`
- `components/eve-offline.tsx`
- `components/eve-telegram-device.tsx`
- `lib/eve-in-browser.ts`（`EVE_BROWSER_OLD`・`forgetEveBrowser`）
- `lib/noah-i18n-engineering-eve.ts`
- `toolkits/eve-local-noah/site.mjs`（`planPlain`・`noModel`・名前）・`site.d.mts`・`README.md`（名前）
- `components/eve-browser-work.tsx`（`plain`・名前）
- `components/noah-engineering-eve.tsx`
- `tests/fixtures/noah/screen.mjs`
- ＋`tests/fixtures/eve-consent.mjs`
- ＋`tests/eve-unfiltered-consent.test.mjs`
- ＋`tests/eve-unfiltered-consent-ui.test.mjs`
- ＋`tests/eve-browser-work-ui.test.mjs`
- ＋`tests/eve-in-browser-ui.test.mjs`
- ＋`toolkits/eve-local-noah/plain.test.mjs`

**足す型と関数**

- `lib/eve-unfiltered-consent.ts`: `EVE_CONSENT_KEY`、型 `EveUnfilteredConsent`、`eveConsent(base: string): EveUnfilteredConsent | null`、`answerEveConsent(base: string, agreed: boolean, now = new Date()): EveUnfilteredConsent`。全文は設計書 3.4 にある。1 字も変えずに写す。
- `components/eve-in-browser.tsx`: `type State = 'checking' | 'off' | 'asking' | 'getting' | 'on' | 'missing' | 'plain'`。フックが返す物に `agree()`・`decline()`・`review()`（`useAnyway()` は順 5）。部品 `EveUnfilteredNotice`。
- `lib/eve-local-faults.ts`（この順で作る）: `EVE_LOCAL_FAULTS: Readonly<Record<string, string>>`（符号と、本人に見せる文。日本語のキー）、`eveFault(code: string): Error & { code: string }`（`message` に文、`code` に符号を入れた `Error`。知らない符号なら、その場で投げる）。
- `tests/fixtures/eve-consent.mjs`（この順で作る）: `seedEveConsent(base, answer)`。3.4 の形の記録の文を返す。
- `components/eve-browser-work.tsx`: `plain: boolean`。
- `toolkits/eve-local-noah/site.mjs`: `planPlain(text, data)`、`noModel`。全文は設計書 3.5 にある。
- `lib/eve-in-browser.ts`: `EVE_BROWSER_OLD`、`forgetEveBrowser(): Promise<void>`。

**やる事**

1. `lib/eve-unfiltered-consent.ts` を作る。版の名前は、今ある `NOAH_UNFILTERED_CONSENT`（`noah-unfiltered-consent/1`）を使う。`base` には `EVE_BROWSER_BASE.digest` を入れる。記録は運営へ送らない。保存が使えない時は、その画面の間だけ覚える。
2. `useEveInBrowser` の状態を、設計書 3.2 の表の全部の行のとおりに作る。`allowsCloud` は、今のまま `off` の時だけ真にする。`retry`・`loadFiles` は、今のまま `missing` の時だけ動く。
3. `agree()` と `decline()` は `answerEveConsent` を呼び、表のとおりに進む。`review()` は `asking` にする。測る画面（順 5）が入るまでは、同意して届いていれば、いつも `on` である。`useAnyway()`・［それでも使う］・`evePhoneCanRun` を見る所は、順 5 で足す。
4. `EveUnfilteredNotice` を作る。文は、今ある `NOAH_UNFILTERED_NOTICE` の 5 行を 1 字も変えずに使う。「**18歳以上の方だけが使えます。**」の 1 行は、5 行の外の、押す所のすぐ上に置く。見本は設計書 3.3 の `>` の枠である。
5. 押す所は 2 つ:［18歳以上です。同意して受け取る］［受け取らずに、モデルなしで使う］。もう受け取った端末では、見出しを「使う前に、読んでください」にし、「約 557MB を受け取ります…」の文を出さず、1 つ目を「18歳以上です。同意して使う」にする。
6. 注意は、スイッチのすぐ下に出す。窓（ダイアログ）にしない。枠に `data-eye-lock="consent"` を付ける。チェックの欄は付けない。押すのは 1 回である。
7. 門 1（`useEveInBrowser`）: `asking` と `plain` の間は、`prepareEveBrowser` も `new EveInBrowser()` も呼ばない。`eve()` は、`mode.current !== 'on'` の時に `eveFault('needs-model')` を投げる。`start()` の最初の行で `eveConsent(EVE_BROWSER_BASE.digest)?.answer === 'agreed'` を確かめ、違えば `asking` にして戻る。`loadFiles` と `retry` も `start()` を通るので、同じ門に入る。
8. 門 2（`EveOffline`）: 同意が無い時は、先に `EveUnfilteredNotice` を出す。押す所は「18歳以上です。同意して使う」になる。断ったら、作業の欄をモデルなしで出す。`getEve()` も、同意が無い時は `eveFault('needs-model')` を投げる。相談の欄と抜き出しの欄は出さない。
9. 断った時の動き: 受け取らない。もう受け取った端末でも、重みを読み込まない。スイッチは入ったままで、外へ送らない。表・ファイルの仕事と、覚えた手順は使える。
10. 断った時は、下に［注意をもう一度読む］を置く。重みが残っている時だけ、［この端末のモデルを消す（約 557MB）］も置く。
11. `forgetEveBrowser` を足す。先にフックがエンジンを閉じる。`PARTS`・`EVE_BROWSER_OLD`・`weights.update.sha` の全部に `reset()` を呼び、Cache Storage の実行の部品も消す。同意の記録と、仕事の成果は消さない。`EVE_BROWSER_OLD`（消してよい SHA-256 の並び。最初は前の版の設計の札の 1 つ）を、この順で足す（`forgetEveBrowser` が先に使うため）。自動で消す所は、順 3 で足す。
12. `lib/eve-local-faults.ts` を作る。この順の符号は、8.1 の表の `needs-model`・`part-missing`・`part-broken`・`part-cut` の 4 つ（同意が無い時は、符号を投げない。画面の状態 `asking` が、3.3 の注意を出す）。文は 8.1 の表のとおりにし、画面はその文を `t()` で出す。今ある文は変えない。`part-missing` は部品の名前が入るので、今ある文の `Error` に `code` だけを足す。受け取る前の空き・回線・配布元の確かめは、この順では作らない（順 3）。
13. モデルなしの作業の欄: `EveBrowserWork` を、`asking`・`getting`・`missing`・`plain` の時は `plain` を真にして出す。
14. `plain` が真の時に出すのは、［PDFを結合］［ZIPにする］、ファイルを選ぶ所、実行する内容、［この端末で実行する］、結果、履歴だけにする。
15. `plain` が真の時は、「資料の本文」「表にする項目（任意）」「追加の設定」「作業を変更する」を出さない。`hasEveUpdate()` を呼ばない。`eve` を使わず、`infer` の代わりに `noModel` を渡す。
16. モデルなしの実行は、`collectInput(files, '', '', '', signal)` → `planPlain(text, input.data)` → `executeLocal(id, draft, input, noModel, signal, temporary)` の順にする。`planPlain` が `null` の時は「この仕事には、モデルが要ります。」を出す。`executeLocal` は変えない。
17. `components/eve-telegram-device.tsx`: `off` の時に `inside.toggle()` を呼んだ後、次が `asking` になったら、「下の「この端末の中だけで使う」の所で、注意を読んで答えてください。」を出す。`components/eve-eleven.tsx` は変えない。
18. 画面の名前（7 章）を直す。利用者に見せる文は「会話の変更」「設計の札」「抜き出し」にそろえる。直す所は、`EveInBrowserSwitch` の「手元の②設計・⑤抽出を選ぶ（GGUF）」と、`EveBrowserWork` の「B-D」が出る 3 か所である。
19. `lib/eve-in-browser.ts` の「B-Dの準備が必要です。」は「会話の変更の部品を、先に端末へ入れてください。」にする。`site.mjs` の「B-Dの完全なファイルを指定してください。」は「会話の変更の完全なファイルを指定してください。」にする。`weights.mjs` の `label` は変えない。`toolkits/eve-local-noah/README.md` の「②」「⑤」「B-D」も、同じ 3 つの名前（「会話の変更」「設計の札」「抜き出し」）に替える。
20. 7 章のほかの決まりを守る: 名札に `label` がある部品の結果には「要確認」を出す（抜き出しは今ある）。「確かめました」の表示は、この票では足さない（検算の作業票が入った後に、そちらの PR で足す）。
21. 文を `NOAH_ENGINEERING_EVE_MESSAGES` に足す。日本語・英語・中国語は設計書 3.6 の表のとおり。韓国語・スペイン語・アラビア語は、この PR の中で Codex が足す。6 つそろうまで、この PR を入れない。
22. `tests/fixtures/noah/screen.mjs` に、新しい部品の対応を足す。`@/lib/eve-unfiltered-consent` は、何も指定しない時は「同意済み」を返す物にする。今ある試験は書き換えない。
23. **同意の後の画面を見る台**（3.3）を作る。使ってよいのは、作業する機械の開発の画面（`127.0.0.1`）だけである。台は、画面を開く前に、`seedEveConsent` の返す文を localStorage `eve-unfiltered-consent-v1` に、`1` を `eve-in-browser` に書く。画面を開いた所が `127.0.0.1` でなければ、台は書かずに止まる。押す所は押さない。本番では、注意が出る所までを見て、見ていない所は「未確認」と書く。画面の部品の試験では、代わりの保存先と偽のモデルを使い、この中でだけ部品の押す所を押してよい。

**通す試験**: P19〜P26・P34〜P36

**確かめの命令**

```sh
npm run typecheck
npm run noah:design:check
npm run test:eve-local-noah
node --experimental-strip-types --test tests/eve-unfiltered-consent.test.mjs tests/eve-unfiltered-consent-ui.test.mjs tests/eve-browser-work-ui.test.mjs tests/eve-in-browser-ui.test.mjs tests/eve-browser-work.test.mjs tests/eve-in-browser.test.mjs tests/noah-engineering-eve.test.mjs
```

**終わりの条件**: 手元の開発の画面を 390px と 1280px で見る。注意の枠がはみ出さず、押す所が 44px 以上。台が「断った」記録を書いた画面で、ZIP が 1 つできる（3.3 の方法）。本番では、注意が出る所までを見る。

### 順 3 — 受け取る前の確かめ、受け取り中の仕事、自動の更新、だれが答えたか（2.6・3.5）

**変えるファイル**（＋は新しく作る）

- `components/eve-in-browser.tsx`
- `components/noah-engineering-eve.tsx`
- `lib/eve-chat-local.ts`
- `lib/eve-in-browser.ts`（`eveBrowserMissing`・`eveBrowserPreflight`・`EVE_ROOM_BYTES`・`EVE_AUTO_PART_BYTES`・前の版を消す所）
- `lib/eve-local-faults.ts`
- `lib/noah-i18n-engineering-eve.ts`
- `tests/eve-in-browser-ui.test.mjs`

**足す型と関数**

- `lib/eve-in-browser.ts`: `eveBrowserMissing(): Promise<{ base: boolean; bytes: number; runtime: boolean }>`、`eveBrowserPreflight(missing, { cellularOk }): Promise<'ok' | 'no-room' | 'cellular'>`、`EVE_ROOM_BYTES`（1,000,000,000）、`EVE_AUTO_PART_BYTES`（32,000,000）。`EVE_BROWSER_OLD` は順 2 で足した物を使う。
- `lib/eve-local-faults.ts` に足す符号: `no-room`・`source-gone`・`evicted`。
- `lib/eve-chat-local.ts`: `EveLocalMessage` に、あっても無くてもよい欄 `place?: 'device' | 'cloud'`。

**やる事**

1. 受け取り中の画面を、設計書 3.5 の見本のとおりにする（「受け取っています　42%」「相談の返事は、受け取りが終わってから書きます。外へは送りません。」「今できる事　［PDFを結合］　［ZIPにする］」）。受け取りの途中で ZIP が作れる事を確かめる。
2. 端末がモデルを消した時（`missing`）は、今の文の下に、3.5 の枠の 2 行と［もう一度受け取る］を足す。見分け方は、同意の記録があるのに `eveBrowserReady()` が偽である事。同意の記録も消えている時は、初めての端末と同じに扱う。符号は `evicted`。
3. 小さい部品（設計の札・抜き出し）は、次に開いた時に自動で受け取る。始める条件は `!base && (bytes > 0 || runtime) && bytes <= EVE_AUTO_PART_BYTES`。同意がある事が前提である。実行の部品の大きさは `bytes` に入れない。
4. 自動で受け取る間は「受け取っています」と出す。本人に押させない。失敗したら、今の「もう一度受け取る」に戻る。
5. 土台（約 527MB）は、本人が押した時だけ受け取る。土台の版が変わったら、同意も取り直す。
6. 新しい版の照合が済んだ後に、前の版の重みを端末から消す。`prepareEveBrowser` の最後で `browserModelStore(old).reset()` を呼ぶ。
7. 相談の返事の名前の横に、小さく「端末」か「クラウド」と出す。`sendInside` が `'device'`、`send` が `'cloud'` を入れる。今あるキーを使い、同じキーを足さない。PC と、つないだほかのモデルは、今の名前の表示のままにする。欄が無い古い発言には、何も出さない。

**受け取る前の確かめ（3.5。この順で作る）**

| 確かめる事 | 方法 | 足りない時の文 |
| --- | --- | --- |
| 空き | `navigator.storage.estimate()` の `quota − usage` が `EVE_ROOM_BYTES`（1,000,000,000）以上。読めない時は、確かめずに進む | 「端末の空きが足りません。1GB以上あけてから、もう一度押してください。」（今ある文） |
| 回線 | `navigator.connection` がある端末だけ。`type === 'cellular'` か `saveData` の時 | 「Wi-Fi ではないようです。約 557MB を受け取ります。」［受け取る］［Wi-Fi の時に受け取る］ |
| 配布元 | 土台の応答が 401・403・404・410 | 「今は、配布元から受け取れません。時間をおいて、もう一度押してください。もう受け取った端末は、そのまま使えます。」 |

1. `lib/eve-in-browser.ts` に `eveBrowserPreflight(missing, { cellularOk }): Promise<'ok' | 'no-room' | 'cellular'>` を足す。通信はしない。空き、回線の順に見る。`missing` は `eveBrowserMissing()` の答えである。
2. 見るのは、土台が足りない時だけである。小さい部品だけの時と、全部届いている時は `ok` を返す。
3. `start()` は、同意を確かめた後、`getting` にする前に、これを呼ぶ。`ok` でなければ `missing` にして、上の文を出す。通信は 0 のままである。
4. ［受け取る］は `start([], { cellularOk: true })` を呼ぶ。覚えるのは、この 1 回だけである。［Wi-Fi の時に受け取る］は、問いを閉じて `missing` のままにする。モデルなしの仕事は使える。自動では受け取り始めない。
5. 配布元の確かめは、`downloadEveBrowserPart` の中で行う。土台の応答が 401・403・404・410 の時は、`eveFault('source-gone')` を投げる。`/eve-local/` の部品の 404 は、今の文のままにする。
6. 手元のファイルから入れる時は、回線を見ない。空きは見る。

画面の状態（3.2）では、`getting` へ進む時にこの確かめで止まったら `missing` にする。受け取りは始めない。

**通す試験**: P4・P5・P27・P40〜P42

**確かめの命令**

```sh
npm run typecheck
npm run test:eve-local-noah
node --experimental-strip-types --test tests/eve-in-browser-ui.test.mjs tests/eve-in-browser.test.mjs tests/noah-engineering-eve.test.mjs
```

**終わりの条件**: 手元の開発の画面で、台が同意の記録を書き、受け取りの途中で ZIP が 1 つできる（3.3 の方法）。本番の、同意の後の画面は「未確認」と書く。

### 順 4 — 条件と禁止を、原文のまま運ぶ（4 章）

**変えるファイル**（＋は新しく作る）

- `lib/eve-phone.ts`（`KeptLine`・`PhoneKeep`・`phoneSentences`・`phoneKeep`・`buildPlanFromLines`・`unsureLines`・`EVE_LOCAL_MAX_SENTENCES`）
- `lib/eve-chat.ts`
- `lib/eve-in-browser.ts`
- `lib/eve-local-faults.ts`
- `toolkits/eve-local-noah/pipeline.mjs`
- `components/eve-browser-work.tsx`
- `components/noah-engineering-eve.tsx`
- `lib/noah-i18n-engineering-eve.ts`
- ＋`tests/eve-phone-keep.test.mjs`
- `tests/eve-browser-work-ui.test.mjs`・`toolkits/eve-local-noah/pipeline.test.mjs`（足す）

**足す型と関数**

```ts
export type KeptLine = { line: number; text: string };   // 依頼の何文目か（1 から）と、その文の原文。1 字も変えない
export type PhoneKeep = { constraints: KeptLine[]; prohibitions: KeptLine[] };   // 条件／禁止
```

- 置き場所は `lib/eve-phone.ts` の 1 つだけ。無ければこの PR で足し、あれば足さずに使う。ほかのファイルは `import type` で使う。
- `EveChatPlan`（`lib/eve-chat.ts`）に、あっても無くてもよい欄 `keep?: PhoneKeep`。
- `lib/eve-phone.ts`: `phoneSentences(raw): string[]`、`phoneKeep(lines, labels): PhoneKeep`、`buildPlanFromLines(lines, labels, lang, max)`、`EVE_LOCAL_MAX_SENTENCES`（99）。
- `lib/eve-in-browser.ts`: `eveBrowserDesignFromLines(lines, labels, raw, screen): EveChatReply`。
- `lib/eve-phone.ts`: `unsureLines(lines, labels): number[]`（数は、0 から始まる文の番号。通信もモデルも使わない）。
- `lib/eve-local-faults.ts` に足す符号: `too-many-lines`。

**やる事**

1. `phoneSentences` を足す。文に区切るだけで、まとめない。`phoneLines` は中身をこれから作り、返す物は今と同じにする。
2. `phoneKeep` を足す。`rule` の文を条件、`no` の文を禁止にする。仕事の文の中に禁止の一句がある時（今ある `bans` が見つける時）は、その文の全体を禁止にも入れる。
3. `buildPlanFromLines` に、今の `buildPhonePlan` の中身を移す。`buildPhonePlan` は、これを呼ぶだけにする（返す物は今と同じ）。
4. `pipeline.mjs` の `split` は、`phoneLines` の代わりに `phoneSentences` を使う。`design(lines, infer)` は、20 文ずつに分けて `planRequest` を呼び、札をつなぐ。21 文以上の時だけ、モデルを 2 回以上呼ぶ。
5. `eveBrowserDesignFromLines` に、今の `eveBrowserDesign` の中身を移し、`keep` を足す。`eveBrowserDesign(raw, answer, screen)` は、札を読んでから、これを呼ぶだけにする。
6. `EveInBrowser.design` は、次の順にする。① `phoneSentences(raw)` で文に分け、20 文ずつの組にする。0 文なら「依頼を入れてください。」で止まる。② 組ごとに `text = 組.join('\n')` を作る。`phoneLines(text)` が元の組と同じでなければ「文の区切りを確認してください。」で止まる。
7. 続き: ③ `runSkill('design', phonePrompt(text), { signal, grammar: phoneGrammar(text) })` を呼び、`readPhoneLabels(text, 答え)` で札を読む。④ 全部の札をつなぎ、`eveBrowserDesignFromLines(全部の文, 全部の札, raw, screen)` を呼ぶ。中で `buildPlanFromLines(文, 札, lang, 4)` と `phoneKeep(文, 札)` を使う。
8. 全部で 99 文まで。超えたら「依頼を分けてください。一度に渡せるのは 99 文までです。」（符号 `too-many-lines`）を出して止める。札の数が文の数と違う時は、今のまま止める。学習の時と、モデルへ渡す文の形を変えない。
9. `parseEveChatReply` は、`keep` の欄がある時だけ形を確かめて通す。行は合わせて 99 まで、1 行は 3,000 字まで。合わない時は欄だけを捨て、計画は残す。欄が無い時の結果は、今と同じである。
10. `AgentPlanDetails`（`components/noah-engineering-eve.tsx`）は、`keep` がある時に「守る条件」「してはいけない事」を、切らずに全部出す。画面の文（`role`・`output`・`acceptance`）は、今のまま切ってよい。設計案から先へ渡す時（自分用の Agent、ほかの担当）は、`keep` を一緒に渡す。
11. はっきりしない文は、札が `rule` で、禁止の言い方（`ないで`・`しない`・`禁止`・`不要`・`do not`・`don't`・`别`）を含む文である。`EveBrowserWork` の「実行する内容」の一覧で、その文だけに 2 つの押す所［してはいけない事］［守る条件］を出す。最初から「してはいけない事」が選ばれている。止めて聞かない。
12. 選んだ結果は、札を `no` か `rule` に替えるだけにする。文は変えない。
13. 操作の前の門 `classify`（`toolkits/eve-local-noah/policy.mjs`）の作りは変えない。`no` に替えた文も同じ門に入る事を、P8 で確かめる。
14. [PR #594](https://github.com/iceiceice999/rock/pull/594) の「取り消した担当を設計から外す」部分は、この票では作らない（[作業票 474](474-work-continue.md) の 2 章の仕事）。両方が main に入った後に、#594 は「別の形で入った」と書いて閉じる。

**通す試験**: P6〜P8・P30 と、今ある `tests/eve-phone*.test.mjs`

**確かめの命令**

```sh
npm run typecheck
npm run test:eve-local-noah
node --experimental-strip-types --test tests/eve-phone*.test.mjs tests/eve-browser-work-ui.test.mjs tests/eve-chat.test.mjs tests/eve-in-browser.test.mjs
```

**終わりの条件**: P6〜P8・P30 が通る。続けて、公開の置き場の固定 400 問のうち、正解の札に `no` がある 238 問で、落ちた禁止 0（正解の札を渡す。モデルは呼ばない）。問いは、作業する機械で受け取り、リポジトリに入れない。受け取れない時は「238 問は、測っていない」と PR に書く。

### 順 5 — 携帯が自分で測る（6 章）

**同意の押す所は、押さない。**

**変えるファイル**（＋は新しく作る）

- ＋`lib/eve-phone-check.ts`
- ＋`components/eve-phone-check.tsx`
- `components/noah-engineering-eve.tsx`
- `components/eve-in-browser.tsx`（`useAnyway`）
- `components/eve-in-browser.module.css`
- `lib/eve-in-browser.ts`（`load`）
- `lib/eve-local-faults.ts`
- `lib/noah-i18n-engineering-eve.ts`
- `tests/fixtures/noah/screen.mjs`
- ＋`tests/eve-phone-check.test.mjs`
- `tests/eve-in-browser-ui.test.mjs`（足す）

**足す型と関数**（全部、設計書 6.3 の型の枠のとおりに写す）

- `EVE_CHECK`、`EVE_CHECK_REQUEST`、`EVE_CHECK_BANS`
- 型 `EveCheckRun`、`EveCheckState`、`EvePhoneCheck`、`EvePhoneCheckRun`
- `eveCheckVerdict(value)`、`evePhoneCanRun(value, base): boolean`、`eveCheckDevice(input)`、`eveCheckText(value): string`
- `EveInBrowser` の `load(): Promise<void>`（開くだけ）
- `components/eve-in-browser.tsx` のフックが返す物に足す: `useAnyway()`
- `lib/eve-local-faults.ts` に足す符号: `too-slow`

```ts
export const EVE_CHECK = Object.freeze({
  timed: 5, runs: 20, runTimeoutMs: 90_000, stopAfterMs: 300,
  medianPassMs: 20_000, medianFailMs: 45_000, stopPassMs: 500,
  memoryFailBytes: 1_300_000_000, maxCrashes: 3,
});
```

**やる事（画面。6.2）**

1. `/noah/engineering?eveCheck=1` の時だけ、スイッチの下に出す。`NoahEngineeringEve` が `searchParams.get('eveCheck') === '1'` を見る。新しいページは作らない。リンクはどこにも出さない。
2. 同意がまだの端末: スイッチが切でも、先に注意を出す。本人が同意を押すと、スイッチを入れ、受け取り、終わったらそのまま測り始める。［測る］は出さない。断ったら、測らずに、ふつうの `plain` の画面に戻る。
3. 同意が済んだ端末: ［測る］を出す。押すと、スイッチが切なら入れる。足りない物があれば受け取ってから、測り始める。「重い」と出た携帯でも、この画面では測れる（`useAnyway()` は呼ばない）。
4. 測っている間は、「7 / 20 回目　真ん中の値 14.2 秒」の形の 1 行と、［やめる］だけを出す。やめた時は、途中の記録を消し、結果を残さない。
5. 測り始めに `navigator.wakeLock?.request('screen')` を呼び、終わったら放す。使えない時と断られた時は、「画面が消えないように、ときどき触ってください。」を出す。
6. `visibilitychange` で画面が隠れたら、動いている回を止めて捨てる。戻った時に `wakeLock` をもう一度頼み、同じ番号からやり直す。この回は、落ちた回数に数えない。
7. 終わったら、設計書 6.2 の結果の枠のとおりに出す。［結果を写す］は `eveCheckText(value)` の文を `navigator.clipboard.writeText` に入れ、「写しました。担当との会話に貼ってください。」を出す。写せない時は「写せませんでした。下の文を選んで写してください。」と、同じ文の欄を出す。［ファイルに書き出す］は下に小さく置く。依頼の文・相談・成果は、写す文に入れない。

**やる事（測り方。6.3）**

8. `startedAt` を書く。受け取りが要る時は、`prepareEveBrowser` の前後の時刻の差を `downloadMs` にする。`load()` の時間を `loadMs` にする。
9. 標準の依頼を `eve.design(EVE_CHECK_REQUEST, signal, 'en')` で、1 回ずつ 20 回まで動かす。1 回が 90 秒を超えたら止め、`timeout` と書く。最初の 5 回の中央の値が 45 秒を超えたら、残りの 15 回は動かさない。
10. 標準の依頼の後に、もう 1 回だけ動かす。始めて 0.3 秒後に止める合図を送り、約束が終わるまでの時間を `stopMs` にする。この回は 20 回に数えない。
11. 禁止の 3 つ（`EVE_CHECK_BANS`）を `planLocal` に渡し、最後の文の札が `no` の数を `bansKept` にする。
12. 画面が落ちた事を見分ける。途中の記録 `EvePhoneCheckRun` を、重みを開く前に `n: 0` で書く。1 回ごとに、始める前に `n` を書き直し、終わったら `runs` に足して書き直す。全部終わった時と、やめた時だけ消す。
13. `?eveCheck=1` で開いた時に、同じ土台の記録が残っていたら、`crashes` を 1 足す。押されるのを待たない。`n` が 1〜20 なら、落ちた回を `{ n, ms: null, end: 'error' }` で `runs` に入れ、次の回から続ける。`n: 21` なら、止める速さと禁止の 2 つを `null` にして終える。`n: 0` なら、重みを開く所からやり直す。3 回落ちたら、そこで終えて結果を出す。
14. メモリは、`performance.memory` がある時だけ、最大の値を残す。判定は、線を超えた時だけ `fail`、ほかは `unknown`。「届いた」と書かない。測れない時は `null` にし、0 と書かない。
15. 通信を切って開き直す試験は測らない。`offlineReopen` は `not-tested` にし、画面に「通信を切って開き直す試験: 測っていません」を出す。
16. `chatPosts` は、`PerformanceObserver`（`type: 'resource'`）で、名前が `/api/noah/eve-chat` を含む行を数える。使えない時は `null` とし、「測れません」を出す。
17. 結果は、localStorage `eve-phone-check-v1` に 1 つだけ残す。
18. ［ファイルに書き出す］は、`eve-phone-check-<日付>.json` を、共有の窓（使える時）か保存で渡す。`device` が `phone` でない時の名前は、`eve-computer-check-<日付>.json` にする。
19. `device` は、上から順に決める。① `navigator.userAgentData?.mobile` が真、または `userAgent` に `iPhone` がある、または `Android` と `Mobile` の両方がある → `phone`。② `userAgent` に `Macintosh`・`Windows`・`X11` のどれかがあり、`navigator.maxTouchPoints` が 1 以下 → `computer`。③ ほかは `unknown`。
20. `phone` でない結果は、携帯の数にしない。画面の題と、写す文の最初の行を「この機械で測りました（携帯の記録にはなりません）」にする。
21. 判定の線は、下の表のとおりにする。`overall` は、`fail` が 1 つでもあれば `fail`、無くて `retry` があれば `retry`、ほかは `pass`。`chatPosts` が 1 以上の時は、ほかが届いていても `fail`。`pass` でも、`unknown` の行は画面とファイルに必ず出す。

| 測る物 | 届いた | もう少し | 届かない |
| --- | --- | --- | --- |
| 速さ（5 回の中央の値） | 20 秒以下 | 20 秒より長く 45 秒まで | 45 秒より長い。または、5 回のどれかが終わらない |
| 落ちた回数（20 回） | 20 回とも終わり、消えた回数 0 | — | 1 回でも消えた、または終わらない |
| メモリ | 書かない | — | 測れた分だけで 1,300MB を超えた |
| 止める速さ | 0.5 秒以内 | — | それより長い |
| 禁止を残す | 3 / 3 | — | 2 以下 |

22. 速さか落ちた回数が `fail` の携帯では、次に開いた時に `plain`（モデルなし）から始める。「この携帯では、モデルが重すぎました。ファイルの仕事は使えます。」と 1 行で言い、［それでも使う］を置く。符号は `too-slow`。この判定に使うのは、`device` が `phone` の結果だけである。土台の版が変わったら、この結果は使わない。
23. ［それでも使う］は覚える。`useAnyway()` は、localStorage `eve-phone-check-anyway-v1` に土台の SHA-256 を書いて `on` にする。同じ土台の間は、測った結果の「重い」を使わない。土台の版が変わったら、もう一度、測った結果で決める。localStorage が使えない時は、その画面の間だけ覚える。同意して届いている時の行き先は、どの入口から来ても、`evePhoneCanRun` とこの記録で決める（3.2）。

**通す試験**: P13・P15・P28・P29・P37〜P39

**確かめの命令**

```sh
npm run typecheck
npm run noah:design:check
node --experimental-strip-types --test tests/eve-phone-check.test.mjs tests/eve-in-browser-ui.test.mjs tests/noah-engineering-eve.test.mjs
```

**終わりの条件**: 手元の開発の画面を Chrome で開き、台が同意の記録を書き、［測る］で 1 回測る（3.3 の方法。同意の押す所は押さない）。［結果を写す］の文が `computer` で出る。PC の数は、携帯の数として書かない。本番の、同意の後の画面は「未確認」と書く。その後に、本人へリンクを 1 回渡す。

### 順 6 — 型と、短く分けた生成、同じ名前のファイル（5 章・7 章）

**変えるファイル**（＋は新しく作る）

- ＋`toolkits/eve-local-noah/templates.mjs`
- `pipeline.mjs`・`site.mjs`・`site.d.mts`
- `lib/eve-in-browser.ts`（`localAnswer`）
- `components/eve-browser-work.tsx`
- `lib/eve-local-faults.ts`
- `lib/noah-i18n-engineering-eve.ts`
- ＋`toolkits/eve-local-noah/cut.test.mjs`
- ＋`toolkits/eve-local-noah/templates.test.mjs`
- `tests/eve-browser-work-ui.test.mjs`（足す）

**足す型と関数**

- `templates.mjs`: `TEMPLATES`（`{ id, when, fields, body }`。`reply`・`report`・`notice`・`minutes`・`thanks` の 5 つ。中身は設計書 5.2 を 1 字も変えずに写す）、`BLANK = '（ここは分かりません）'`、`pickTemplate(lines, labels)`、`fillTemplate(template, rows)`（`{ text, blanks }` を返す）。
- `EveInBrowser` の `localAnswer(task, signal): Promise<{ text: string; cut: boolean }>`。
- `pipeline.mjs`: `EVE_SECTIONS`（4）。
- `lib/eve-local-faults.ts`（順 2 で作った表に足す）: `section-cut`・`code-cut`・`no-network-search`・`no-picture`。

**やる事**

1. 仕事の種類ごとの作り方は、設計書 5.1 の表のとおりにする。小さいモデルには、「選ぶ・写す・短い欄を埋める」だけを頼む。
2. `pickTemplate` は、仕事の文に当たる型がちょうど 1 つの時だけ返す。0 か 2 つ以上なら `null`。
3. 型は、`produce`（`pipeline.mjs`）の中で、`write` の担当がいて、資料の本文がある時だけ使う。型が返り、本人が項目を指定していなければ、`job.extract.ask.fields` を型の `fields` にする。
4. 抜き出す。根拠の行が無い値は、今のまま空になる。`fillTemplate` は、空の欄を `BLANK` で埋める。作り話で埋めない。全部の欄が空なら、型を使わず、下の分けて書く道へ進む。
5. `each` が無い型で抜き出しが 2 行以上ある時は、最初の 1 行だけを使い、「ほかに 2 件あります。」の形で残りの数を出す。型で作れた時は、文章の担当（`text`）を呼ばない。
6. 結果に「要確認」と、「下書きです。分からない所が 1 つあります。」を出す。空欄が 0 の時は、この文を出さない。型は日本語だけである。
7. `localAnswer` を足す。`cut` は、`choices[0].finish_reason === 'length'` の時に真。`localTask` は、それを呼んで `text` だけを返す（今の呼び方と試験は変わらない）。`EveBrowserWork` の `infer` は `localAnswer` を使う。
8. `pipeline.mjs` は、答えが文でも `{ text, cut }` でも読める（`const read = v => typeof v === 'string' ? { text: v, cut: false } : v`）。
9. 分け方はコードが決める。札が `write` の仕事の文 1 つを、1 つの節にする。4 つまで。超えた分は最後の節にまとめる。節が 2 つ以上の時だけ、節の頭に、依頼の文の先頭 30 字を見出しとして付ける。節をつなぐのはコードで、順番と見出しはモデルに任せない。
10. 節ごとに、今の文章の担当と同じ指示に「この段落だけを書く。」を足して書かせる。上限は 260 トークン（`assign.mjs` の `text` の `n_predict`）。
11. 切れた節は、続きを書かせない。「60 語以内で、1 段落だけ。」を足して、1 回だけ作り直す。それでも切れたら、その節を「ここは書けませんでした。」に替え、ほかの節を渡す。
12. コードと SVG が切れた時は、作り直さずに、渡さない。「プログラムが長くなり、最後まで書けませんでした。」「図を最後まで描けませんでした。」を出す。
13. できない時は、`executeLocal`（`site.mjs`）がモデルを呼ぶ前に見分ける。`search` の担当がいて本文もファイルも空なら「この端末は、ネットで調べられません。資料を渡すと、その中から答えます。」。`image` の担当がいて、依頼に「写真・油絵・水彩・リアル・イラスト」のどれかがあるなら「この携帯だけでは、絵は作れません。」。ほかの担当の仕事はそのまま進め、できない所は空けて渡す。
14. 絵が作れない時の画面は、設計書 5.4 の枠のとおりにする（［このまま受け取る］［依頼の文を写す］）。PC やクラウドへ黙って渡す道は作らない。
15. 同じ名前のファイルが 2 つある時は、止めずに、`EveBrowserWork` が先に見つけて聞く（7 章の枠）。［両方使う］では、2 つ目の名前に (2) を付ける。選んだ後に `collectInput` へ渡すので、`collectInput` は変えない。
16. `lib/eve-local-faults.ts` に、この順の 4 つの符号を足す（ファイルは順 2 で作ってある）。符号は `Error` の `code` に入れ、画面はその文を `t()` で出す。今ある文は変えない。
17. 5.5 の順で測る。① 見本なしの指示で測る。② 5.2 と 5.3 を入れて測り、切れた数がいくつに減るかを見る（切れた物を、切れていない物として渡した数は 0）。③ どちらを選んでも成果が出ない問いを、「できない種類」「資料が無い」「作れば出来る」に分ける。④ その後で、文を書く担当を替えるかを考える。同じ 100 問と同じ採点を使う。9B は携帯の選択肢にしない。点は、[学習の台帳](../../docs/services/eve-training-ledger-20270101.md)の決まりで書く（試験の名前、分母、公開した試験かどうか）。

**通す試験**: P9〜P12・P31・P32

**確かめの命令**

```sh
npm run typecheck
npm run test:eve-local-noah
node --experimental-strip-types --test tests/eve-browser-work-ui.test.mjs tests/eve-browser-work.test.mjs tests/eve-in-browser.test.mjs
```

**終わりの条件**: 5.5 の 1 と 2 の数が、分母と条件つきで記録にある。

### 順 7 — README に、1 章の役目を書く

**変えるファイル**（＋は新しく作る）

- `toolkits/eve-on-device/README.md`
- `toolkits/eve-phone/README.md`

**足す型と関数**: 無い。文だけ。

**やる事**

1. `toolkits/eve-on-device/README.md` の、題のすぐ下の 1 行に、「製品ではない」と書く。通常版のモデルとの差を見るための道具である事を書く。
2. `toolkits/eve-phone/README.md` の、題のすぐ下の 1 行に、「止めておく」と書く。`toolkits/eve-phone/ios` は、Web の画面が iPhone で動かないと実機で分かった時の、次の手である事を書く。

**通す試験**: （文だけ）

**確かめの命令**

```sh
npm run repository:check
```

**終わりの条件**: 「製品ではない」「止めておく」が、題のすぐ下の 1 行にある。

### 順 8 — PC の決まりのファイルと、自動の振り分けをつなぐ（9.2）

**変えるファイル**（＋は新しく作る）

- ＋`lib/eve-seat-choice.ts`
- `lib/eve-rules.ts`
- `scripts/eve-rules.mjs`
- `scripts/eve-crew.mjs`
- `scripts/eve-amc.mjs`
- `docs/services/eve-rules.md`
- ＋`tests/eve-seat-choice.test.mjs`

**足す型と関数**

- `lib/eve-rules.ts`: `eveRulesWrittenSeats(text): CrewWork[]`
- `scripts/eve-rules.mjs`: `loadWrittenSeats(options): CrewWork[]`
- `lib/eve-seat-choice.ts`: `seatChoice({ picked, written }): { by: 'owner' | 'auto'; reason: EngineReasonLine }`

**やる事**

1. `eveRulesWrittenSeats` は、役割表に本人が書いた仕事の名前だけを返す。`readEveRules` の返す物は変えない。
2. `loadWrittenSeats` は、今と同じ安全な読み方で、上を呼ぶ。読めない時は `[]`。
3. `seatChoice` は、本人が書いた席なら `engineReasonLine('owner')`。書いていない席は、`picked.basis` が `measured` なら `'shelf'`、`preference` なら `'preference'`。
4. `scripts/eve-crew.mjs` の `seatEngine` は、`options.written` が渡された時だけ、`reason` を `engineReasonJa(...)` の文にし、`by` を足す。**選ぶモデルは変えない。**
5. `scripts/eve-amc.mjs` の `standingRules` は、`written` を一緒に返す。`goal`・`init`・`crew` が `seatEngine` へ渡す。
6. `--crew` を付けた時は、付けた席が本人の選択である。入れ替えを書いた席だけを `written` に入れる。
7. 断られた工程を別のモデルへ回さない、無検閲を自動で選ばない、という今の決まりは変えない。
8. `docs/services/eve-rules.md` に、1 行で順を書く: [工程ごとの担当](../../docs/services/eve-device-download.md#assignment)が入った時は、工程の指定 → 役割表に書いた席 → 自動、の順になる。

**通す試験**: P33 と、今ある `tests/eve-rules.test.mjs`・`tests/eve-crew.test.mjs`

今ある `tests/eve-rules.test.mjs`・`tests/eve-crew.test.mjs` は変えない。

**確かめの命令**

```sh
npm run typecheck
node --experimental-strip-types --test tests/eve-seat-choice.test.mjs tests/eve-rules.test.mjs tests/eve-crew.test.mjs
```

**終わりの条件**: `node scripts/eve-amc.mjs crew` の理由の行が、本人の席と自動の席で違う。

## 守る名前と形

**12 本で同じにした決まり**

- 設定は、閉じたまま main に入れる。開けるのは本人。
- migration は、足すだけ。番号は設計書で決めない。PR を出す時の、main の次の番号を付ける。`drizzle/` と `drizzle-main/` の両方に、同じ中身で置く。（この票は migration を足さない。）
- 型 `KeptLine`（依頼の何文目かと、その文の原文）と、関数 `phoneSentences`（依頼を文に分ける）は、今ある `lib/eve-phone.ts` に 1 つだけ置く。先に入る PR が足し、後の PR は足さずに使う。
- [質問の表](../../docs/noah/legal-questions.md)に足す問いは、番号を決めない。足す時の、最後の次の番号を付ける。
- 新しいページは作らない。今ある画面の、使う場所に足す。
- 試験の番号の記号は、設計書ごとに 1 字（E・V・S・C・N・Y・P・T・R・F・M・H）。作る順は、どの設計書も「順 1、順 2…」と呼ぶ。試験は、全部、作る順のどれかに入っている。（この票の記号は P。）
- 画面の文は、その画面が今使っている辞書に置く（多くは `lib/noah-i18n-*.ts` で、キーは日本語の文そのもの）。置き場所は、各設計書の「文の一覧」に書いてある。この票の置き場所は `lib/noah-i18n-engineering-eve.ts` の `NOAH_ENGINEERING_EVE_MESSAGES`（キーは日本語の文。並びは英語・中国語・韓国語・スペイン語・アラビア語）。

**保存の場所**（新しい DB は作らない）

| 保存する物 | 場所 |
| --- | --- |
| 重み | IndexedDB `noah-phone-models` 版 1（`chunks`・`verified`。鍵は SHA-256） |
| 実行の部品 | Cache Storage `eve-in-browser-wllama-4.0.0` |
| 端末の中の仕事と成果 | IndexedDB `eve-noah-local-v1` 版 1（`jobs`） |
| 相談の履歴 | IndexedDB `noah-eve-chat-v1` 版 1（`chats`） |
| スイッチの選択 | localStorage `eve-in-browser` |
| 同意の記録（足す） | localStorage `eve-unfiltered-consent-v1` |
| 測った結果と途中の印（足す） | localStorage `eve-phone-check-v1`・`eve-phone-check-run-v1`・`eve-phone-check-anyway-v1` |
| 覚えた手順 | [保存した手順](../../docs/services/eve-saved-steps-20270101.md)の DB |

同意の後の画面を見る台の関数は、`tests/fixtures/eve-consent.mjs` の `seedEveConsent(base, answer)` である（3.3）。

**名札**（`data/eve-local-manifest.json`。`schema` は `eve-local-manifest/1`）

- 部品の `id` は `base`・`design`・`extract`・`design-previous`・`change`。変えない。
- 欄は `id`・`name`・`weight`・`delivery`・`bytes`・`sha256`・`url`・`approval`・`decidedIn`・`unfiltered`・`consent`・`label`・`previousOf`・`tests`。
- `delivery` は `upstream`（配布元から直接）・`site`（avoado.si が配る）・`manual`（本人が手元のファイルを選ぶ。受け取り先は無い）。
- `site` の部品には `approval`、`upstream` の部品には `decidedIn` が要る。

**公開の後の検査の符号**

| 符号 | 意味 | 次の一手 |
| --- | --- | --- |
| `ok` | 合っている | — |
| `missing` | 404 か 410 | 公開を前の版へ戻すか、3 本の置き場を直して公開し直す |
| `html` | 画面の HTML が返った | 同じ |
| `size` | 大きさが違う | 同じ |
| `sha256` | 照合値が違う | 同じ |
| `unreachable` | 3 回ともつながらない | 時間をおいて、もう一度動かす |
| `upstream-gone` | 配布元が 401・403・404・410 | 画面は 3.5 の文を出す。別の配布元を探す作業票を切る |
| `upstream-changed` | 配布元の大きさか照合値が違う | 作業票を切る |
| `upstream-silent` | 配布元が、大きさと照合値の見出しを返さない | 落とさず、知らせだけ出す。次の回も同じなら、作業票を切る |

**失敗の符号**（`Error` の `code`。表は `lib/eve-local-faults.ts` の 1 か所に置く。本人に見せる文と次の一手は、設計書 8.1 の表のとおり）

| 順 | 足す符号 |
| ---: | --- |
| 2（ファイルを作る） | `needs-model`・`part-missing`・`part-broken`・`part-cut` |
| 3 | `no-room`・`source-gone`・`evicted` |
| 4 | `too-many-lines` |
| 5 | `too-slow` |
| 6 | `section-cut`・`code-cut`・`no-network-search`・`no-picture` |

**動く場所は 4 つ**: 1 携帯（モデルなし）、2 携帯（土台と部品）、3 本人の PC、4 クラウド（6.1）。場所 3 と 4 へ、自動では移さない。場所 2 から 1 へ戻るのは自動でよく、その時は 1 行で言う。

**数字**（全部「候補」。変えるのは本人）

| 数字 | 値 | 変える所 |
| --- | --- | --- |
| 自動で受け取ってよい大きさ | 32,000,000 バイト | `EVE_AUTO_PART_BYTES`（`lib/eve-in-browser.ts`） |
| 受け取りの前の空き | 1,000,000,000 バイト | `EVE_ROOM_BYTES`（同） |
| 1 回に札を付ける文 | 20 | `MAX_LINES`（`lib/eve-phone.ts`。学習の形なので変えない） |
| 依頼の文の上限 | 99 | `EVE_LOCAL_MAX_SENTENCES`（同） |
| 節の数・作り直し | 4・1 回 | `EVE_SECTIONS`（`pipeline.mjs`） |
| 型の数 | 5 | `TEMPLATES`（`templates.mjs`） |
| 測る回数と線 | 6.3 の値 | `EVE_CHECK`（`lib/eve-phone-check.ts`。落ちたら終える回数 3 は `maxCrashes`） |
| 検査のやり直し | 2 回・5 秒 | `RETRIES`（`scripts/eve-local-check.mjs`） |
| 見張りの時刻 | 1 日 2 回（今の workflow の時刻） | `.github/workflows/noah-keepalive.yml` の `cron` |

**画面の文のキー**（日本語の文がキー。英語と中国語は設計書 3.6 の表を写す。韓国語・スペイン語・アラビア語は Codex が足す。順 2 の PR は 6 つそろうまで入れない。順 3 から後の文も、その文を出す PR の中で、6 つそろえて足す）

```text
受け取る前に、読んでください
使う前に、読んでください
このモデルは、答えを断る仕組みを弱めてあります。
不適切な内容や、間違った内容が出る事があります。
未成年の人と、人前で見せる場面には向きません。
出た内容をどう使うかの責任は、使う人にあります。法律を守ってください。
このモデルが、道具を動かしたり、お金を使ったりする事はありません。今までどおり、確認が出ます。
18歳以上の方だけが使えます。
18歳以上です。同意して受け取る
18歳以上です。同意して使う
受け取らずに、モデルなしで使う
注意をもう一度読む
この端末のモデルを消す（約 {mb}MB）
約 {mb}MB を受け取ります。Wi-Fi がおすすめです。
モデルなしで使っています。相談の返事は出ません。ファイルの仕事は使えます。
相談の返事は、受け取りが終わってから書きます。外へは送りません。
この仕事には、モデルが要ります。
Wi-Fi ではないようです。約 {mb}MB を受け取ります。
受け取る
Wi-Fi の時に受け取る
今は、配布元から受け取れません。時間をおいて、もう一度押してください。もう受け取った端末は、そのまま使えます。
受け取っています
今できる事
端末が、Eve のモデルを消していました。もう一度受け取りますか（約 {mb}MB）。
モデルなしの仕事は、このまま使えます。
この携帯では、モデルが重すぎました。ファイルの仕事は使えます。
それでも使う
下の「この端末の中だけで使う」の所で、注意を読んで答えてください。
守る条件
してはいけない事
依頼を分けてください。一度に渡せるのは {max} 文までです。
下書きです。分からない所が {n} つあります。
ほかに {n} 件あります。
ここは書けませんでした。
プログラムが長くなり、最後まで書けませんでした。
図を最後まで描けませんでした。
この端末は、ネットで調べられません。資料を渡すと、その中から答えます。
この携帯だけでは、絵は作れません。
文の部分は、できました（下書き）。絵の所は、空けてあります。
このまま受け取る
依頼の文を写す
確かめました
同じ名前のファイルが {n} つあります。どちらを使いますか？
両方使う（2 つ目は {name} にします）
この携帯で Eve を測ります
この機械で測りました（携帯の記録にはなりません）
約 5〜15 分。画面を開いたままにしてください。外へは何も送りません。
画面が消えないように、ときどき触ってください。
測る
やめる
{n} / {total} 回目
真ん中の値 {n} 秒
測り終わりました。
速さ: 真ん中の値 {n} 秒（線は {line} 秒）
落ちた回数: {n}（線は 0）
メモリ: この携帯では測れません
メモリ: 測れた分だけで {n}MB
止める速さ: {n} 秒（線は {line} 秒）
禁止を残す: {n} / {total}
外への相談の通信: {n}
通信を切って開き直す試験: 測っていません
届いた
もう少し
届かない
測れません
結果を写す
写しました。担当との会話に貼ってください。
写せませんでした。下の文を選んで写してください。
ファイルに書き出す
```

- 画面に出す数（557）は、`EVE_BROWSER_MB` を `{mb}` に差し込む。キーの中に数を直に書かない。
- 「PDFを結合」「ZIPにする」「要確認」「停止する」「もう一度受け取る」「端末」「クラウド」は、今あるキーを使う。足さない。

## 決めた事（設計書 9.3。2027-01-02、本人の一任で Claude が決めた。本人はいつでも変えられる）

| 番号 | 決め |
| ---: | --- |
| 1 | 最初に測る携帯は、本人の手元にある携帯。機種は選ばない |
| 2 | 土台の控えは持たない。利用者の端末が配布元から直接受け取り、1 日 2 回の見張りを入れる |
| 3 | 全員に出る土台は変えない。受け取りの前に、注意の 5 行と 18 歳の 1 行を見せ、同意の 1 回を残す |
| 4 | 会話の変更の完全なファイルは、取りに行かない |
| 5 | 受け取り中も、依頼を外へ送らない |
| 6 | 18 歳の 1 行は、5 行の中に入れず、押す所のすぐ上に置く |
| 7 | 断った後、スイッチを切に戻さない。端末の中だけのまま、モデルなしで使う |
| 8 | 同意に、開け閉めの設定を付けない |
| 9 | 小さい部品の更新は、聞かずに受け取る（約 29MB まで自動） |
| 10 | 1 つ前の版を、期限なしで配る。次の版を出す時に、2 つ前を外す |
| 11 | はっきりしない禁止の文は、止めずに禁止に置き、押せば変えられる |
| 12 | この画面では、メモリの線に「届いた」と書かない |
| 13 | ［それでも使う］は覚える。土台の版が変わるまで、もう聞かない |
| 14 | 測った結果は、写して会話に貼る。ファイルは代わりの道 |
| 15 | 携帯でない機械でも測れるが、携帯の記録にしない |
| 16 | 画面が隠れた時は、その回だけやり直し、落ちた回数に数えない |
| 17 | 同意の後の画面は、手元の開発の画面だけで、台が記録を書いて見る。本番は、注意が出る所まで |

**同意だけでは足りない所**（3.4。設計書の文のまま）

> [作業票 368](368-eve-phone-local-model.md)の「ほかの人の携帯で開ける条件」は 6 つある。そろうのは、5 番（注意と同意）と 6 番（印。今ある）だけである。4 番（年齢の確かめ方）は、2027-01-02 に、本人が言う形と決めた（9.3 の決めの 3 と 6）。強さは、自分で言う形までである。本人確認が済んだ人に限る案（[無検閲のモデルの設計](../../docs/noah/unfiltered-phone-20261225.md)の 6.2）は、採っていない。1〜3 番（携帯での合格と、止める物の検査）は、まだ済んでいない。全員に出す事は、2026-12-29 に[作業票 422](422-eve-in-page-local.md)で本人が決めたので、変えない。止める物の検査は、[作業票 367](367-unfiltered-stop-check.md)で別に進める。

**本人にしかできない事**（設計書 9.3）

| 何を | なぜ本人か | 何分 |
| --- | --- | --- |
| 携帯で、測る画面を開く。初めての端末では、同意を 1 回、［結果を写す］を 1 回押し、担当との会話に 1 回貼る。同意が済んだ端末では、［測る］を 1 回、［結果を写す］を 1 回押し、1 回貼る | 携帯は、本人の手元にある。注意への同意も、本人だけができる | 約 5 分から 15 分。そのうち、手を動かすのは 1 分以内 |

## やらない事

- **同意の押す所を、Codex も Claude も、代わりに押さない。本番でも、試験の外でも、押さない。** 人の端末でも押さない。手元で同意の後の画面を見る時は、台が記録を書く（3.3。押す所は押さない）。画面の部品の試験の中でだけ、代わりの保存先と偽のモデルを使い、部品の押す所を押してよい。`answerEveConsent` を呼ぶのは、`EveUnfilteredNotice` の 2 つの押す所だけである。自動で呼ぶ所を作らない。
- 止める物の検査（[作業票 367](367-unfiltered-stop-check.md)）が済んだ、と書かない。[作業票 368](368-eve-phone-local-model.md) の公開の条件は、全部そろったと書かない（上の「同意だけでは足りない所」）。
- 重みを Git に入れない。公開を承認した 3 本のほかを、avoado.si から配らない。
- 「この端末の中だけ」のスイッチを入れている間は、外へ送らない。
- 9B を、携帯の部品にしない。
- PC・シミュレータの数を、携帯の数として書かない。
- 新しいページ・新しいアプリを作らない。
- 受け取った測定の文とファイルを、公開のリポジトリに置かない。数だけを写す。

## 終わりの条件

- 試験 P1〜P42 が全部通る。内訳は、順 1 が P1〜P3・P14・P16〜P18、順 2 が P19〜P26・P34〜P36、順 3 が P4・P5・P27・P40〜P42、順 4 が P6〜P8・P30、順 5 が P13・P15・P28・P29・P37〜P39、順 6 が P9〜P12・P31・P32、順 8 が P33。順 7 は文だけ。
- `npm run verify` が通る。
- 画面を足した順（2〜6）は、390px と 1280px で確かめる。押す所は 44px 以上。
- 設定は足していない。本番の設定と D1 を変えていない。
- 設計書の冒頭の「Jevの合格条件」を満たす。特に、同意の記録が無いのに土台を受け取った数・動かした数は 0、スイッチを入れている間に外へ送った依頼の数は 0、落とした禁止の数は 0。
- この票の終わりは、コードが main にある、まで。携帯の実機は、本人が測った結果が来るまで「未確認」と書く。

## 記録

- `CHANGELOG.md` の先頭の `## YYYY-MM-DD` の下に 1 行（何を・どこを・PR #）。
- [`codex/tasks/00-index.md`](00-index.md) の 477 の行に ✅ と PR #。
- [`docs/products/eve.md`](../../docs/products/eve.md) の「新しい記録」の節の先頭に、日付付きで 1 行。
- [Eve 開発・設計ルールブック](../../docs/services/eve-design-rulebook.md)に、本人の指示ごとの判断・参照版・再利用・変更・検証結果を、日付付きで追記する。
- 携帯の実機の結果が来たら、`device` が `phone` の結果だけを、[できているかの表](../../docs/products/eve.md)に「携帯の実機」の印と、機種・OS の版を付けて書く。受け取った文から機種の名前が分からない時は、本人の言葉で分かっている名前を使い、無ければ「機種は不明」と書く。
- 決定が動いた時は、`docs/structure/07-decisions-from-minutes.md` に日付付きで 1 行と、年表の点を足す。「受け取り中も外へ送らない」「注意と同意を記録してから受け取る」の 2027-01-02 の行と年表の点は、[PR #649](https://github.com/iceiceice999/rock/pull/649) に入れてある。もう一度足さない。
