# 351 — Dove の応募を、本人の Mac が受け取って 1 回だけ送る

作成: 2026-12-24（Claude Opus）。実装する人: Codex。前提: 350。**試験でも確かめでも、本物のココナラへ 1 回も送らない。** 最初の本物の 1 件は、本人が見ている時に本人が始める。

## 読む物

この票、350 の 4・5、`toolkits/noah-coconala/jobs.mjs`・`server.mjs`・`browser.mjs` の `apply`、`toolkits/noah-coconala/README.md`。

## 作る物: `toolkits/noah-coconala/dove.mjs`

| 命令 | する事 |
| --- | --- |
| `--setup` | Noah の場所（既定 `https://avoado.si`。`https` だけ。`localhost` は `http` もよい）と鍵を、標準入力から読む（引数で受けない。履歴に残るため）。`stateDirectory()/dove.json` に 0600 で置く |
| `--once` | 1 回だけ取りに行き、あれば処理する |
| `--watch` | 60 秒ごとに `--once`。失敗が続いたら、最長 15 分まで間を空ける |
| `--status` | 最後に取りに行った時刻・待ち・止まっているかを出す。鍵と提案文は出さない |
| `--dry-run` | 取りに行かず、設定の形だけを確かめる |

処理の順:

1. `stateDirectory()/STOP` があれば、何もしない。
2. 前の回の「報告していない結果」（`dove-pending.json`）があれば、先に `jobStore.status(callId)` を見て `report` する。
3. `take`。`null` なら終わり。
4. 受け取った `action` を `actionInput('apply', { requestId: callId, … })` に通す。通らなければ `failed` で報告。`sha(JSON.stringify(action))` が、サーバーの `sha256` と違えば `failed`。鍵の順番は `actionInput` の返す順に固定し、350 の側も同じ関数で作る。
5. `dove-pending.json` に `callId` だけを書く。
6. `store.run(callId, action, execute)`。`execute` は `runBrowserJob`。**この中だけが送る。** 試験では必ず偽の `execute` を渡す。
7. 状態を直す: `completed`・`owner_confirmed` → `sent`、`blocked` → `failed`、`unknown` → `unknown`、例外 → `jobStore` に行が無ければ `failed`、あれば `unknown`。
8. `report`。200 が返ったら `dove-pending.json` を消す。

- 401 の時は `--watch` を止め、「鍵が外されました。Noah の画面でつなぎ直してください。」を出す。
- 同じ Mac で 2 つ動かない（`dove.lock` を `wx` で作る。pid が生きていなければ取り直す）。
- 自動起動（LaunchAgent）の登録はしない。README に手順だけ書く。

## 試験 `toolkits/noah-coconala/test/dove.test.mjs`

手元の HTTP の台と、偽の `execute` を使う。

1. 1 件: 送るのは 1 回、報告は `sent`。
2. 報告の前に落ちる → 次の回は、送らずに報告だけする。
3. 送った後に結果が分からない → `unknown`。次の回も送らない。
4. 中身が 1 字違う → 送る数 0。
5. `STOP` がある → 取りに行く数 0。
6. 401 → 止まる。
7. 設定の file が 0644 → 動かない。
8. 標準出力と記録に、鍵と提案文が無い。
9. `rg -n "coconala.com" toolkits/noah-coconala/test/dove.test.mjs` が 0 件。

## 本人が始める時の手順（README に書く）

① Noah で Dove を作る ② 委任状の数を 1 日 1 件にする ③ 注意の文を読んで同意する ④ Mac で `--setup` ⑤ `--once` を、画面を見ながら 1 回 ⑥ ココナラの応募の一覧で、本当に 1 件だけかを見る ⑦ よければ `--watch`。止め方は、Noah の「全部止める」か `STOP`。

ココナラの決まりに、自動の応募を許す文は無い。**アカウントを止められる事がある**と、README の一番上に書く。

## 合格の条件

同じ `callId` で 2 回送る道 0。本物の売り場への通信 0（試験の台のほかに `fetch` しない）。
