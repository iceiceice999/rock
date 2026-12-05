# 190 — 共有を、端末のトークンだけで続ける（端末の状態を読む口・埋め込みページ・パソコンの登録）

進め方は [Codex への指示書](../../docs/noah/compute-pool-codex-playbook-20261205.md) の 9 章。止まる条件は 6 章。設計は [続きの設計書](../../docs/noah/compute-pool-next-20261206.md) の 2.1〜2.5。検証は、同じ文書の 4 章の型で、Codex が自分でする。どこでも進められます（実機は不要）。

## 目的

本人の確認（Noah 用 eSIM の利用権）は、端末を登録する時だけ使う。仕事を受ける・返す・状態を読むは、端末のトークンだけで続ける。パソコンは、スマホで許して登録できるようにする。移行は足さない。

## 今の状態（2026-12-06 に確かめた）

- 仕事を受ける・返す呼び出しは、端末のトークンだけで通る（`lib/noah-compute-pool-browser.ts` の `makeBrowserPoolApi`。クッキーを送らない）。
- 状態を読む口は、本人の口（`GET /api/noah/shared-compute/pool`）しか無い。埋め込みページ（`lib/noah-compute-pool-embed.ts`）は、仕事を聞くたび（`eligible`）・結果を返すたび・5 秒ごとに、これを読む。401 になると `signedOut` にして、共有を止める。
- 端末の登録（`enroll`）は、サーバーがトークンを作って返す（`lib/noah-compute-pool-store.ts` の `enroll`。`token = crypto.randomUUID()`、保存するのは `hash(token)`）。
- 端末の操作の一覧は `lib/noah-compute-pool-api.ts` の 179〜182 行（`claim`・`heartbeat`・`release`・`complete`）。
- パソコンは eSIM を持たないので、本人の口を読めない。今の埋め込みページでは、パソコンのアプリは `signedOut` になる。

## 先に読むファイル（この順）

1. [続きの設計書](../../docs/noah/compute-pool-next-20261206.md) の 2 章（全部）。
2. `lib/noah-compute-pool-api.ts`（全部）。
3. `lib/noah-compute-pool-store.ts` の `enroll`・`authenticateDevice`・`claim` の応答の形・`status`。
4. `lib/noah-compute-pool-embed.ts`（全部）と `tests/noah-compute-pool-embed.test.mjs`（全部）。
5. `components/noah-compute-pool.tsx` の「Mac・Linuxで、画面を閉じても参加する」の所。
6. `components/esim-purchase-setup.tsx`（QR を作る部品の使い方）。
7. `toolkits/noah-shared-android/src/si/avoado/noah/participant/SharingService.java` の `onState`（状態の読み方。`balance`・`earnedThisMonth` が `null` になっても落ちない事を確かめる）。

## 触ってよい所・触らない所

- 触ってよい: `lib/noah-compute-pool-api.ts`、`lib/noah-compute-pool-store.ts`（読むだけの関数と、`enroll` のハッシュの受け取りだけ）、`lib/noah-compute-pool-embed.ts`、`components/noah-compute-pool-embed.tsx`、`components/noah-compute-pool.tsx`（節「パソコンを登録する」を足す所だけ）、試験（足す。今ある試験は消さない）、`docs/services/noah-compute-pool.md`、`codex/tasks/187-compute-sharing-embed-and-rules.md`（状態の形が変わった事を 1 行足す）、記録の 3 つ。
- 触らない: 移行。`pool-loop.mjs`・`pool-programs.mjs`（ハッシュが変わる）。検収と台帳。依頼する側の同意。

## 手順

### A. 端末の状態を読む口

1. 端末の操作に `status` を足す。決まりは、設計書 2.2 の表のとおり。読むだけの関数を store に足し、`authenticateDevice` を通った時だけ返す。
2. 試験を足す（`tests/noah-compute-pool.test.mjs`）。見る事: 正しいトークンで 200 と 6 つの鍵。間違ったトークン・止められた端末・古い同意の版で 403。呼ぶ前と後で、全部の表の行数が同じ。`validTotal` が、見本ロットの合格の後に増える。休みの時に `quarantinedUntil` が返る。

### B. 埋め込みページ

3. `start` に `device` を足す。動き方は、設計書 2.3 の 1 つ目の表のとおり（3 つの場面）。
4. 状態の出どころを、設計書 2.3 の 2 つ目の表のとおりに分ける。`balance` と `earnedThisMonth` の型は `number | null` にする。
5. `eligible` は、`online()` だけにする。状態を読まない。
6. 読む間隔を入れる。端末の `status` は 60 秒ごとと、結果を返した後（前の読み込みから 15 秒以上あいている時だけ）。本人の口は、始める時に 1 回と、10 分ごと。間隔の数は、試験で短くできるように、引数で渡せる形にする（今の `recoveryMs` と同じ形）。
7. 「自分で戻る」決まり（`error`・`closed`・`rest`・`signedOut` の間の読み直し）は残す。端末がある時は、端末の `status` で読み直す。
8. 試験を足す・直す（`tests/noah-compute-pool-embed.test.mjs`）。
   - 保存した端末がある時、本人の口が 401 でも、共有が始まり、見本ロットに合格する。
   - 共有中に、本人の口が 401 に変わっても、共有が続く。`balance` は最後に読めた値のまま。
   - `device` を渡した時、本人の口を 1 回も呼ばない（呼び出しの一覧で確かめる）。ページの保存場所に、何も書かない。
   - 端末の `status` が 403 の時、保存を消して、本人の口へ進む。本人の口も 401 なら `signedOut`。
   - 共有中の読み込みの回数: 見本ロット 2 件を終えるまでに、本人の口の呼び出しが 1 回だけ。
   - 今ある試験のうち、読み込みの回数や `signedOut` の出方を見ている物は、新しい決まりに合わせて直す。直した行と理由を報告に書く（指示書の R4）。
9. Android の殻が、新しい状態の形で動く事を、コードを読んで確かめる（`optInt` は `null` を 0 にする）。直す所があれば、[task 192](192-compute-pool-android-fixes.md) に 1 行足す。

### C. パソコンの登録

10. `enroll` が `deviceTokenHash` を受けられるようにする。決まりは、設計書 2.4 の表の「サーバー」の行。形が違う時（小文字の 16 進 64 字でない）は 400。種類が `node` でない時は 400。
11. 参加の画面に、節「パソコンを登録する」を足す。URL に `pair=<端末ID>.<ハッシュ>` が付いている時だけ出す。出す物: 確かめの番号（設計書 2.4 の作り方）、1 文と規約へのリンク（今の `joinTerms` と同じ）、ボタン「同意して参加する」。押した時にだけ `enroll` を送る。終わったら「登録しました。パソコンの画面に戻ってください。」を出す。`pair` の形が違う時は、節を出さず、何も送らない。
12. 試験を足す。見る事: ハッシュで登録した端末が、そのトークンで `status` と `claim` を通る。別のトークンでは 403。応答にトークンが入っていない。生きている端末 ID をもう一度登録できない。`pair` が付いていても、ボタンを押すまで `enroll` が送られない（画面の試験）。番号が、同じハッシュから同じ 4 けたになる。
13. ターミナルの参加（スマホの画面でトークンを作る形）が、今のまま動く事を、今ある試験で確かめる。

### D. 仕上げ

14. 設計書 4 章の型で検証する（全部の検査、落ちた試験の分け方、画面を変えたのでブラウザーの確かめ）。
15. 記録を直す。[1 枚の仕様](../../docs/services/noah-compute-pool.md) の「本人確認」に、「共有は端末のトークンだけで続く」「パソコンはスマホで許して登録する」を 1 行ずつ足す。

## 受け入れ条件

- 手順 2・8・12 の試験が全部通る。今あるみんなの計算の試験も通る（直した行は、理由が報告にある）。
- 共有中の端末が、本人の口の 401 で止まらない。
- パソコンの登録で、トークンが、サーバーの応答・スマホの画面・QR・ログのどこにも出ない。
- 移行の本数が増えていない。`node scripts/build-noah-compute-pool.mjs --check` が通る。
- 390px と 1280px で、節「パソコンを登録する」の、はみ出し 0、44px より小さい押す所 0。

## 止まって報告する時

- 端末の `status` を足すために、新しい列か表が要ると分かった時。
- `enroll` にハッシュを渡す形が、今の端末の表の決まり（列の制約）に合わないと分かった時。
- 設計書 2.3 のとおりに作ると、止まったまま戻らない場面が見つかった時（設計書 4.6。Fable に戻す）。

## やらない事

- パソコンのアプリそのもの（[task 174](174-compute-pool-mac.md)・[183](183-compute-pool-windows.md)）。
- 2.6 の 3 つの数の限界（本人の答えを待つ）。
- スマホを使わないパソコンの登録の方法を、新しく作る事。
