# 187 — 参加アプリ用の埋め込みページと、共有の決まりの数のファイル

進め方は [Codex への指示書](../../docs/noah/compute-pool-codex-playbook-20261205.md) の 9 章。止まる条件は 6 章。どこでも進められます（実機は不要）。iPhone と Android の参加アプリ（[task 173](173-compute-pool-iphone.md)・[172](172-compute-pool-android.md)）は、この作業票の後に作ります。

## 目的

2 つを作る。(1) 参加アプリの中のブラウザーで開く「埋め込みページ」。参加の手順（登録・割当・計算・結果の送信）だけをして、アプリから始める・止める・状態を読むができる。(2) 「共有の決まりの数」のファイル。さわらない時間・電池の下限・通知の回数・アプリの最低の版を 1 か所に置く。

## 本人の言葉（2026-12-05 17:38）

「コントロールセンターでオンにしていたら充電してなくても3分携帯を触らない時間があったら自動的にアプリが開いて共有がはじまる感じにして」。この「3 分」「電池でも」を、数として 1 か所に置きます。

## 今の状態（2026-12-05 に確かめた）

- ブラウザーの参加は `components/noah-compute-pool.tsx` の `joinHere()` にあります。部品は `lib/noah-compute-pool-browser.ts`（`loadBrowserPrograms`・`runBrowserLot`・`makeBrowserPoolApi`・`browserConditions`・`browserEligible`）と `public/noah-shared-compute/pool-loop.mjs`（`workLoop`）。
- 今の参加は、画面が見えていて（`document.visibilityState`）、充電中（`navigator.getBattery`。分からない時は本人の申告）の時だけ動きます。iPhone のアプリの中のブラウザーには `getBattery` がありません。
- 端末の ID とトークンは、ブラウザーの保存場所（`localStorage`。鍵 `noah.pool.browser-device.v1`）に置き、2 回目からは登録し直しません（PR #219）。
- 数（3 分・電池の下限など）を置くファイルは、ありません。

## 先に読むファイル（この順）

1. [iPhone の設計書](../../docs/noah/compute-pool-iphone-app-20261205.md) の 3・6・7 章（状態の表、条件の表、通知の決まり）。
2. `components/noah-compute-pool.tsx`（全部。282 行）。
3. `lib/noah-compute-pool-browser.ts`（全部。132 行）。
4. `public/noah-shared-compute/pool-loop.mjs`（全部。115 行）。
5. `app/noah/shared-compute/page.tsx`。
6. `lib/noah-compute-pool-api.ts` の `enroll` と、GET が返す物。
7. `tests/noah-compute-pool-runner.test.mjs`（`workLoop` のテストの書き方を見る）。

## 触ってよい所・触らない所

- 触ってよい（新しく作る）: `app/noah/shared-compute/embed/page.tsx`、`components/noah-compute-pool-embed.tsx`、`lib/noah-compute-pool-embed.ts`、`lib/noah-sharing-rules.ts`、`public/noah-shared-compute/sharing-rules.json`、`tests/noah-sharing-rules.test.mjs`、`tests/noah-compute-pool-embed.test.mjs`。
- 触ってよい（直す）: `components/noah-compute-pool.tsx`（`joinHere()` の中身を、埋め込みページと同じ関数を呼ぶ形にまとめる時だけ。動きは変えない）、記録の 3 つ、`docs/services/noah-compute-pool.md`。
- 触らない: サーバーの API（`lib/noah-compute-pool-api.ts`・`-store.ts`）、`pool-loop.mjs`・`pool-programs.mjs`（変えるとハッシュが変わる）、移行。

## 手順

### A. 共有の決まりの数

1. `public/noah-shared-compute/sharing-rules.json` を、次の中身で作る。**数は全部が候補です。変えません**（指示書の G3）。

   ```json
   {
     "version": 1,
     "idleSeconds": 180,
     "phone": {
       "onBattery": { "enabled": true, "startPercent": 50, "stopPercent": 40, "maxSessionMinutes": 30, "workers": 1 },
       "onPower": { "maxSessionMinutes": 0, "workers": 2 },
       "stopInLowPowerMode": true,
       "resumeAfterCoolMinutes": 5
     },
     "computer": {
       "onBattery": { "enabled": false },
       "onPower": { "keepAwakeWithLidClosed": true, "workersFraction": 0.5 },
       "helperHeartbeatSeconds": 30
     },
     "network": { "unmeteredOnly": true },
     "invite": {
       "maxPerDayWhenOn": 1,
       "minDaysBetweenWhenOff": 7,
       "delaySecondsAfterLeaving": 60,
       "skipIfSharedMinutesToday": 10,
       "pauseAfterIgnored": 3,
       "pauseDays": 7
     },
     "apps": { "ios": { "min": "0.1.0" }, "android": { "min": "0.1.0" }, "mac": { "min": "0.1.0" }, "windows": { "min": "0.1.0" } }
   }
   ```

   `maxSessionMinutes` の 0 は「上限なし」の意味です。
2. `lib/noah-sharing-rules.ts` を作る。関数は 2 つ。
   - `parseSharingRules(value: unknown)`: 形を確かめ、数を限界の中に丸める。形が違う時は、既定（上の JSON と同じ値を、コードの中にも持つ）を返す。限界は次の表。
   - `compareVersion(a: string, b: string)`: `0.1.0` の形の版を比べる（-1・0・1）。

   | 数 | 下 | 上 |
   | --- | --- | --- |
   | `idleSeconds` | 60 | 3600 |
   | `startPercent` | 30 | 100 |
   | `stopPercent` | 20 | `startPercent` − 5 |
   | `maxSessionMinutes` | 0 | 720 |
   | `workers` | 1 | 4 |
   | `resumeAfterCoolMinutes` | 1 | 60 |
   | `workersFraction` | 0.1 | 0.75 |
   | `helperHeartbeatSeconds` | 10 | 120 |
   | `maxPerDayWhenOn` | 0 | 3 |
   | `minDaysBetweenWhenOff` | 1 | 90 |
   | `delaySecondsAfterLeaving` | 10 | 600 |

3. `tests/noah-sharing-rules.test.mjs` を作る。見る事: ファイルの JSON が `parseSharingRules` を通しても変わらない。限界の外の数は丸まる。壊れた JSON・足りない鍵は、既定になる。`stopPercent` が `startPercent` 以上にならない。

### B. 埋め込みページ

4. `lib/noah-compute-pool-embed.ts` に、画面の無い「参加の係」を作る。`joinHere()` の中身（保存した端末を読む → 無ければ `enroll` → プログラムを確かめる → `workLoop`）を、ここに移す。`components/noah-compute-pool.tsx` は、同じ関数を呼ぶ形に直してよい。ただし、今の画面の動きと文は変えない（今あるテストが通る事）。
5. 係は、次の 3 つを持つ。

   | 関数 | 動き |
   | --- | --- |
   | `start({ workers, kind })` | 参加を始める。`workers` は 1〜4 に丸める。`kind` は `browser` か `android` だけ（それ以外は `browser`）。登録が無ければ `enroll` する（`consentVersion` は GET が返す `hostConsentVersion`、`acceptThirdParty: true`）。もう始まっている時は、何もしない |
   | `stop()` | 新しい割当を受けない。持っている割当を返す（`workLoop` の `signal` を止める。今の「参加をやめる」と同じ）。登録は消さない |
   | `state()` | 下の形の物を返す |

   ```ts
   type EmbedState = {
     v: 1;
     phase: 'signedOut' | 'closed' | 'updateRequired' | 'idle' | 'starting' | 'sharing' | 'stopping' | 'rest' | 'error';
     workers: number;
     passedTotal: number;      // この端末の合格の合計（サーバーの validTotal）
     passedToday: number;      // 今日の最初に読んだ passedTotal との差（端末の時計の日付で分ける）
     earnedThisMonth: number;  // サーバーの earnedThisMonth
     balance: number;          // サーバーの残りの計算枠
     restUntil: number;        // 休みの終わり（無ければ 0）
     message: string;          // 人が読む 1 行。t() を通す
   };
   ```

   - `signedOut`: GET が 401。`closed`: GET の `open` が偽。`rest`: 端末の `quarantinedUntil` が今より先。`updateRequired`: 下の 7。
   - **埋め込みページでは、画面が見えているか（`visibilityState`）と、充電中か（`getBattery`）を、参加の条件にしません。** その 2 つは、アプリの殻が見て、`start`・`stop` を呼びます。通信がつながっているか（`navigator.onLine`）だけを見ます。
6. `app/noah/shared-compute/embed/page.tsx` と `components/noah-compute-pool-embed.tsx` を作る。画面は、状態の 1 行だけ（`message`）。ボタンは置かない（アプリの殻が画面を持つため）。ページは、係を `window.noahPoolEmbed`（`{ version: 1, start, stop, state }`）として出す。
   - 状態が変わるたびと、`sharing` の間は 5 秒ごとに、状態を外へ知らせる。知らせ方は 3 つを全部する。iPhone: `window.webkit?.messageHandlers?.noahPool?.postMessage(JSON.stringify(state))`。Android: `window.NoahPoolAndroid?.postMessage(JSON.stringify(state))`。テスト用: `window.dispatchEvent(new CustomEvent('noah-pool-embed', { detail: state }))`。相手が無い時は、何も起きない（エラーにしない）。
   - ほかのサイトからの `postMessage` は、受けない（`message` の聞き手を置かない）。
   - ページは、ほかのサイトの枠の中に入れられないようにする（今の Noah のページと同じ決まり。違う時は、応答のヘッダーに `Content-Security-Policy: frame-ancestors 'none'` を足す）。
7. **最低の版。** ページの URL に `?app=ios&v=0.1.0` のように、アプリの種類と版が付く。`sharing-rules.json` の `apps.<種類>.min` より古い時は、`phase` を `updateRequired` にして、`start` を受けない。`app` が無い時（ふつうのブラウザーで開いた時）は、版を見ない。
8. `tests/noah-compute-pool-embed.test.mjs` を作る。`tests/noah-compute-pool-runner.test.mjs` と同じ模擬（`tests/fixtures/noah/compute-pool.mjs`）を使い、次を見る。
   - `start` → 登録が 1 回 → 見本ロットが合格 → `state().phase` が `sharing`、`passedTotal` が増える。
   - `stop` → 持っている割当が返る（サーバーの側で、その割当がまた配れる）。`phase` が `idle`。
   - 2 回目の `start` で、登録が増えない（同じ端末 ID）。
   - `start` を 2 回続けて呼んでも、作業ループは 1 つ。
   - 画面が隠れている設定（`visibilityState` を `hidden` にした模擬）でも、割当を受ける。
   - 古い版（`v=0.0.1`）で `updateRequired` になり、割当を受けない。
   - 受付が閉じている時は `closed`。サインインしていない時は `signedOut`。
9. 手元の Worker と Chromium で、`/noah/shared-compute/embed` を開く。コンソールから `await window.noahPoolEmbed.start({ workers: 1, kind: 'browser' })` を呼び、`noah-pool-embed` の出来事で `sharing` が届く事、`stop()` で `idle` に戻る事を確かめる。画面のエラー 0。
10. 検査を全部動かす。記録を直す。`docs/services/noah-compute-pool.md` に、埋め込みページと数のファイルを 1 行ずつ足す。

## 受け入れ条件

- 手順 3 と 8 のテストが全部通る。今ある 4 本（指示書の 7 章）も通る。
- `/noah/shared-compute`（今の参加の画面）の動きと文が、変わっていない。
- `node scripts/build-noah-compute-pool.mjs --check` が通る（プログラムのハッシュが変わっていない）。
- 埋め込みページが、サーバーの API を 1 つも増やしていない。

## 止まって報告する時

- 埋め込みページを作るために、サーバーの API を変える必要が出た時。
- `joinHere()` を移すと、今の参加の画面のテストが落ち、動きを変えないと直せない時。

## やらない事

- 数を変える事。数を足す事（足したい時は、報告に書く）。
- 埋め込みページに、依頼・おすそわけ・タンクの操作を入れる事。
- 端末のトークンを、`state()` や知らせの中に入れる事。

## Androidの接続試験（2026-12-05）

埋め込みページのAndroidブリッジ、最小アプリ版の判定、共有ルールの配布、既存プールでの登録から結果返却を試験した。iOSの実機と、共有ルールの全項目の境界試験は残件。

## Fable の検証（2026-12-05 夜）

記録は [みんなの計算の検証の記録](../../docs/noah/compute-pool-verification-20261205.md)。

- **できている事。** 数のファイルは、作業票の JSON と同じ。丸めの限界は、表のとおり。埋め込みページは、`start`・`stop`・`state` と 9 つの状態を持ち、Android・iPhone・画面の出来事の 3 つへ知らせる。トークンは、知らせに入らない。見えていないページでも共有を続ける。古い版のアプリは `updateRequired` になる。サーバーの API と移行は増えていない。
- **見つけて直した事。** 状態の読み込みが 1 回失敗すると、共有が止まり、`error` のまま戻らなかった。受付が閉じた時・検収の休み・接続を確かめられない時も、誰かがアプリを開くまで戻らなかった。Android の殻は `idle` を受けるまで始め直さないので、夜の間に 1 回通信が切れると、朝まで止まったままになる。直した形: 読み込みの失敗は 3 回続くまで共有を止めない。`error`・`closed`・`rest`・`signedOut` の間は、60 秒ごと（休みは、休みが明ける時刻）に自分で読み直し、読めたら `idle` を返す。試験を 3 本足した（直す前は 2 本が落ちる事を確かめた）。
- **残り。** 状態の読み込みの回数が多い（割当を聞くたび・結果を返すたび・5 秒ごと）。端末が増える前に、回数を絞る（[task 188](188-compute-pool-watch.md) で数を見てから決める）。丸めの限界が無い数が 3 つある（`skipIfSharedMinutesToday`・`pauseAfterIgnored`・`pauseDays`）。限界の値は本人が決める。
