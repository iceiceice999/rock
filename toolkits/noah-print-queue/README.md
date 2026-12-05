# Noah 印刷キューの復旧（機器を直す Agent の 1 つ目）

本人の PC（Linux。Mac は未確認）の CUPS で、止まった印刷キューを「診断 → 直す → 確かめる」まで行う Agent です。Noah の詳細（`/noah/tools/noah-print-queue-recovery`）から、Sky MCP 接続を通して使います。設計と受入の記録は [docs/services/noah-device-repair.md](../../docs/services/noah-device-repair.md)。

## できる事

| 道具 | 何をするか | 書き換え |
| --- | --- | --- |
| `print_queue_list` | この PC の印刷キューと、止まっているかを読む | なし |
| `print_queue_diagnose` | キューの状態・止まった理由・残っている仕事・機種・つながり方の種類を読む | なし |
| `print_queue_repair` | 本人が見た診断の番号を確かめてから、キューの再開（`cupsenable`）と受付の再開（`cupsaccept`）をし、状態を読み戻す | キューの状態だけ |
| `print_queue_test_print` | 英数字だけの試しのページを 1 枚印刷し、CUPS が送り終えるまで待つ | 試しのページ 1 枚 |
| `print_queue_cancel_jobs` | 診断に出た仕事を消す。`cancel <キュー名> <番号,番号>` の確認の文が無いと動かない | 仕事を消す（戻せない） |

どの道具も、決まった CUPS の命令を決まった引数で動かすだけです。shell・任意の命令・外の CUPS には繋ぎません。印刷機の中（紙・カバー・ファームウェア）には触れません。

## 使い方

1. 配布パック（`/toolkits/sky-mcp-connector.zip`）を開き、「Sky MCP 接続」を起動する（Mac は `Sky MCP接続.command`、Linux は `node sky-mcp-connector/server.mjs`）。
2. 同じパックで「印刷キューの復旧」を起動する（Mac は `Noah 印刷キュー.command`、Linux は `node noah-print-queue/app.mjs`）。Sky Tool SDK が所有者だけが読める接続の定義を書き、Sky MCP 接続が見つけます。
3. Noah の詳細で「このPCを接続」を押す。読む操作は押した 1 回で動き、直す・試し印刷・仕事を消すは内容を見せてから「承認して実行」で 1 回だけ動きます。

端末だけで使う時は、同じ道具を CLI で動かせます。

```sh
node recovery.mjs list
node recovery.mjs diagnose <キュー名>
node recovery.mjs repair <キュー名> --diagnosis <診断の番号> --resume --accept
node recovery.mjs test-print <キュー名>
node recovery.mjs cancel <キュー名> --diagnosis <番号> --jobs 3,4 --confirm "cancel <キュー名> 3,4"
node recovery.mjs run <キュー名> --apply --record record.json
```

## 権限

Linux では、印刷の管理者の組（`lpadmin`）に入っている利用者で動かします。PC の中の窓口（`/run/cups/cups.sock`）を使うので、root は要りません。組に入っていない利用者が直そうとすると `permission-denied` になり、何も変わりません（受入で確かめた）。Mac では管理者の利用者で動かす想定ですが、まだ試していません。

## 受入を再現する

Linux（root）で `cups`・`cups-client`・`cups-bsd`・`cups-filters` を入れてから動かします。システムの CUPS には触らず、一時フォルダに 2 つの CUPS（本人のキューと、印刷機の役）を起こします。

```sh
node scripts/noah-print-queue-acceptance.mjs --agent-user <lpadmin の組の利用者> --record record.json
NOAH_CUPS_LIVE=1 node --experimental-strip-types --test tests/noah-print-queue-recovery.test.mjs
```
