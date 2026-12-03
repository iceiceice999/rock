# Noah — 機器を直す Agent（最初の段: 印刷キューの復旧）

- 本人が言う一言: 「ドローンとかにタイプCで接続したらそのままでぐしてこwれたドローン修理してくれるようなエージェント欲しい。それの横展開で、どんなハードウェアにも対応させて修理してくれるエージェント全部別で作って欲しい」（Codex チャット 193、2026-11-26 05:03）。「完成品以外いらないから」（同 05:42）
- Goal（Eveが作る）: 目的＝本人の機器を、本人の端末の上で「診断 → 直す → 元の機能が戻った事を確かめる」まで通す / 入力＝機器の種類と、本人が選んだ対象（印刷ならキューの名前） / 期待成果＝直った状態の読み戻し、機能の試し（試し印刷）、記録 / 予算上限＝0 円（本人の PC の中だけ。試しの紙 1 枚は本人の物） / 要る権限＝その機器の管理の権限（Linux の印刷は `lpadmin` の組）
- Eveがつなぐもの: 新規 Agent [`toolkits/noah-print-queue/`](../../toolkits/noah-print-queue/README.md)。Sky MCP 接続（[`toolkits/sky-mcp-connector/`](../../toolkits/sky-mcp-connector/README.md)）と、Sky Tool SDK の「この PC の Tool」。機器ごとの公開の道具は [台帳](../noah/device-repair-tools.md)
- AMCの工程:
  1. 接続（担当: Work）— 合格条件: Noah の詳細から connector に繋がり、この PC の Agent（`sdk-c2ce746c7d5ed04510509ace`）の道具 5 つが見える。
  2. 診断（Work）— 合格条件: 状態・止まった理由・残っている仕事・機種・つながり方の種類を読み、書き換えは 0。
  3. 本人の確認（本人）— 合格条件: 直す内容と影響（再開すると残っている仕事が印刷される等）を見せ、承認の一回券で 1 回だけ動く。
  4. 直す（Work）— 合格条件: 本人が見た診断の番号が今の状態と同じ時だけ、戻せる操作（キューの再開・受付の再開）をする。
  5. 確かめる（Jev）— 合格条件: 状態を読み戻して止まっていない・受付が開いている。試し印刷が出口に届く（本人が「出た」と答える）。
  6. 記録（Work）— 合格条件: 機種・版・手順・前と後の状態が残り、印刷機のアドレスが入らない。
- Jevの合格条件: 古い診断の番号での書き込み 0 件。確認の文が無い仕事の消去 0 件。権限の無い利用者による変更 0 件。読み戻しで `stopped` 0・受付が閉じたまま 0。試しのページが出口に 1 枚届く。消した仕事が印刷機に届いた数 0。記録の中の IP・URL 0 件。
- 出力先: Noah の詳細（`/noah/tools/noah-print-queue-recovery`）の「PCにつないで直す」。スマホは PC の CUPS に届かないので、「印刷機をつないだ PC で開く」案内だけ。
- Wallet: 無料。外部への送信と料金は無し。試し印刷で紙とインク 1 枚分（本人の物）。
- hardware profile 依存: 本人の PC。Linux は受入済み、Mac は未確認。mii・Pixel は対象外。
- 失敗時: 状態が変わった → 診断し直す。権限が無い → `lpadmin` の組の利用者で。結果不明 → 自動でやり直さず診断し直す。直っていない・試しでまた止まった → 印刷機の電源と接続を本人が確かめる。
- 記録: `noah.device-repair-record/1`（機種・つながり方の種類・OS と CUPS の版・手順と命令・前と後・試しの結果・本人の確認）。本人が保存する。受入の記録は [`docs/noah/device-repair-records/`](../noah/device-repair-records/)。

## 完成品の定義（既定案。指示書 160 の 7 章の問い 6 の答え待ち）

Noah の詳細から接続でき、本物の機器（または公式の模擬機）で「診断 → 直す → 元の機能が戻った事を確かめる」まで通り、その記録（機種・版・手順・前と後の状態）が残る物。

## 本人の端末で命令を動かす経路（2026-12-04 に読んで決めた）

| 経路 | 何か | 機器を直すのに使えるか |
| --- | --- | --- |
| Mac の Runner（`scripts/noah-mac-runner.mjs`・`/api/noah/runner`） | 承認した Mac が仕事を取りに来て、隔離したコンテナで動かす | 使えない。コンテナに網・host の mount・daemon の socket が無く、CUPS に届かない。host の上の任意の実行は設計で禁止（[noah-agent-execution.md](noah-agent-execution.md)） |
| localhost の 1 クリック接続（`scripts/noah-connections.mjs`） | 保存した定義の hash に結んだ adapter を host の子プロセスで起こす | 使えない。今の `vite.config.ts` に読み込まれておらず、開発の host だけ |
| 本人用 Linux・Pixel の端末内ストア | 文章の Agent を端末の中のモデルで動かす | 使えない。shell と Tool を持たない |
| Sky MCP 接続（`127.0.0.1:38479`） | 本人の PC で、登録された MCP と SDK の Tool を prepare → 承認 → execute で 1 回ずつ動かす | **使う**。どの呼び出しも一回券を通る |

印刷キューの復旧は、SDK の Tool（`toolkits/noah-print-queue/app.mjs`）として本人の PC で起こし、connector が自動で見つける。connector の標準の登録表（`registry.json`）には入れていない（入れると既存の試験の server の並びの期待値を書き換える事になるため。本人に聞く）。公開の Noah から connector に届くよう、connector の許可の Origin に `https://avoado.si` を足した（Mac の Runner が信頼する 1 つと同じ）。配布パック（`public/toolkits/sky-mcp-connector.zip`）に、この Agent と SDK を入れた。

## 安全の決まり

- 飛行・電源・ブレーキ・ヒーターのように人に危険がある操作は、Agent が自動で行わない。本人の確認を挟む。印刷の Agent は印刷機の中（紙・カバー・ファームウェア）に触れない。
- ファームウェアの書き換えは公式の道具だけ（DJI は DJI Assistant 2・DJI Fly）。非公式の書き換えの道具は台帳に「使わない」と書いた。
- 仕事を消す操作は、キュー名と仕事の番号を書いた確認の文（`cancel <キュー> <番号>`）と、本人が見た診断の番号の両方が無いと動かない。

## 受入（2026-12-04、Ubuntu 24.04.5・CUPS 2.4.7-1.2ubuntu7.14・cups-filters 2.0.0）

`scripts/noah-print-queue-acceptance.mjs` が、システムの CUPS に触らず一時フォルダに 2 つの CUPS を起こす。本人のキュー（Generic PostScript、`printer-error-policy=stop-printer`）が、IPP で印刷機の役の CUPS（Generic PDF、出口はファイル）へ送る。印刷機を止めた間に送った仕事で CUPS が自分でキューを止め（約 6.5 秒）、Agent は `lpadmin` の組の普通の利用者として、診断 → 印刷機を戻す → 承認して再開と受付 → 読み戻し → 待っていた仕事と試しのページが出口に届く、を通した。確認の文なしの消去は 0、権限の無い利用者（`nobody`）の変更は 0、確認の文で消した仕事は印刷機に届かなかった。16 の確かめが全部通った（[記録](../noah/device-repair-records/2026-12-04-print-queue-recovery-linux.json)）。

- CUPS 公式の模擬の印刷機 `ippeveprinter` は、この機械のカーネルに IPv6 が無く「Unable to create IPv6 listener」で動かなかった。そのため印刷機の役は 2 つ目の CUPS にした。
- CUPS 2.4.7 は `file:` の出口を新しく作らず、生の（raw）キューと「フィルターが 0 個」の時は何も書かない。出口のファイルは先に作り、印刷機の役は PDF に変える型にした。
- Linux の普通の利用者が TCP（`-h 127.0.0.1:631`）で `cupsenable` すると `cups-authentication-canceled` で失敗し、PC の中の窓口（`/run/cups/cups.sock`）なら通る。PR #107 の `scripts/noah-cups-queue.mjs` は TCP を使うので root でしか直せない（この PR では変えていない）。

## DJI Mini 4 Pro（2 つ目。調べただけ）

[device-repair-dji-mini-4-pro.md](../noah/device-repair-dji-mini-4-pro.md)。実機の操作と非公式の道具での書き換えはしていない。

## 残り

- Mac での受入（CUPS 2.3 系、`/private/var/run/cupsd`、管理者の利用者）。本物の印刷機での受入（紙が出たかを本人が答える）。
- connector の標準の登録表へ入れて起動を 1 つにするか（本人に聞く）。Tool の一覧（`lib/catalog.ts`）への掲載。
- 2 つ目以降（DJI Mini 4 Pro ほか 11 の種類）。目標は 96 種、その後に 300 種（task 141）。
