# 141 Noah 機器保守の模擬状態境界

## 目的

明示的に用意した模擬状態JSONから、利用者のローカル機器の接続状態・操作状態・消耗品の不足を説明する。端末・ネットワーク・外部APIへ接続せず、修理や設定変更を行わない。

## 実装

- `lib/noah-hardware-maintenance.ts` が `noah.hardware-maintenance/1` を検証し、識別子・認証情報・パス・未知の項目を拒否する。
- 12機器ファミリーを同じ純関数の境界で扱う。12個の実機Agentを作ったという意味ではない。
- `lib/catalog.ts` とSkyのcandidate-localテンプレートへ登録し、`deviceWrites: 0` / `externalCalls: 0` を固定する。
- `tests/noah-hardware-maintenance.test.mjs` と既存Sky UI/hand-off試験で、正常・注意・不明・拒否境界を確認する。
- `scripts/check-sky.mjs` の候補数と現行構造ガイドを更新する。
- `data/design-document-index.json` と設計書の候補台帳を39件（ready 16＋candidate 23）へ同期する。

## 検証

`node --experimental-strip-types --test tests/noah-hardware-maintenance.test.mjs tests/sky-tool-ui.test.mjs tests/sky-tool-workspace-handoff.test.mjs`（59件成功）、対象ファイルのoxlint、対象モジュールのtsc（skipLibCheck）を通過。PR: [#112](https://github.com/iceiceice999/rock/pull/112)。

## 数の境界

- 仕様上の機器ファミリー: 12。
- 模擬JSONで確認した実装: 共通状態説明器1つ（12ラベル）。
- このPRの実機受入: 0。既存のCUPS PR #107は別のキュー機能で、この数に含めない。
- 元の96は12×8の模擬分岐、追加300は企画・実機検証待ち。独立Agentの完成数は0/396。

## やらないこと

ホスト探索、ネットワーク探索、任意コマンド、遠隔操作、端末リセット、flash、ドローン制御、実機の修理・成功判定、外部サービスへの送信。

## 2026-12-04 最初の段（指示書 160 の 4.9。[PR #220](https://github.com/iceiceice999/rock/pull/220)）

- 1 つ目の Agent「印刷キューの復旧」を `toolkits/noah-print-queue/` に作った。本人の PC の CUPS で、診断（状態・止まった理由・残っている仕事）→ 本人の承認でキューと受付の再開 → 読み戻しと試し印刷、を行う。仕事を消すのは確認の文の後だけ。
- Noah の詳細 `/noah/tools/noah-print-queue-recovery` から、Sky MCP 接続の一回券で繋ぐ。Mac の Runner は隔離したコンテナで動かすため CUPS に届かず、使っていない（理由と経路の比較は [noah-device-repair.md](../../docs/services/noah-device-repair.md)）。
- 受入: Linux（Ubuntu 24.04.5・CUPS 2.4.7）の本物の CUPS で通した（[記録](../../docs/noah/device-repair-records/2026-12-04-print-queue-recovery-linux.json)）。印刷機は 2 つ目の CUPS で作った役。紙の印刷機・Mac は未。再現は `scripts/noah-print-queue-acceptance.mjs`。
- 公開の道具の台帳（12 の種類・66 件）は [device-repair-tools.md](../../docs/noah/device-repair-tools.md)。DJI Mini 4 Pro は公式の資料で調べただけ（[下調べ](../../docs/noah/device-repair-dji-mini-4-pro.md)）。

### 数の境界（2026-12-04）

- 完成品の定義（既定案）を満たした独立の Agent: 1 / 396（印刷キューの復旧。条件は上の受入）。
- 上の 2026-11-27 の模擬の説明器（12 ラベル）は、完成の数に入れない。PR #107 の `scripts/noah-cups-queue.mjs` も入れない（TCP で繋ぐため、普通の利用者では `cups-authentication-canceled` で直せない事を 12-04 に確かめた）。
