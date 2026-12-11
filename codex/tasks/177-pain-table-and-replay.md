# 177 — 負の周期表と、過去で試す（つなぎ）

設計: [docs/noah/spec-177-pain-table-and-replay.md](../../docs/noah/spec-177-pain-table-and-replay.md)（最初に全部読む）。前提: [task 176](176-noah-need-signals.md)。176 の画面と API を作る時に、この task も一緒に入れる。
決定: [07](../../docs/structure/07-decisions-from-minutes.md) の 2026-12-10 の行。

## 0. もうある物（Claude が作った。式と数字を変えない）

| ファイル | 何をするか |
| --- | --- |
| `lib/eve-need-cells.ts` | 表の埋まり具合（`eveCellTable`）、作る順（`eveCellPlan`）、マスの鍵（`eveCellKey`） |
| `lib/eve-need-replay.ts` | 設計図を過去に当てて合わせる（`eveNeedReplayFit`）、負が起きた時（`eveReplayOccurrences`） |
| `lib/noah-need-engine.ts` | `noahNeedRun` の `gaps` の各項目に、`missing`（足りない役割）と `replay`（過去に当てた結果）が付いた。`spec` のきっかけは、当てた後の物 |
| `lib/eve-need-birth.ts` | `eveNeedRequest` が `missing` を受け取る |
| `tests/eve-need-replay.test.mjs`（8 本） | 消さない・変えない |

## 1. 頼む時に、足りない役割を送る（task 176 の 6 章の 3 を変える）

1. `POST /api/eve/need-requests` の本文を `{ signature, brief, sensitive, frame: gap.coarse, missing: gap.missing }` の 5 つにする。`gap.missing` が空の配列の時は、`missing` を送らない。
2. サーバーは今までどおり `eveNeedRequest` で検査する（`missing` に `act` や知らない役割があれば 400）。保存する頼みに `missing` を足す。
3. 試験: 本文に 5 つ以外の項目があれば 400。`missing: ['act']` は 400。

## 2. Eve に頼む画面で、過去に当てた結果を見せる（task 176 の 6 章の 2 に足す）

1. 設計図の下書きの「きっかけ」は `gap.spec.trigger.label`（もう当てた後の物）を出す。
2. `gap.replay.sentence` が null でなければ、きっかけのすぐ下に、その 1 文を出す。null の時は何も出さない。
3. `gap.replay.baseline` と `gap.replay.best` の `cron` が違う時だけ、小さく「初めの案（{baseline.label}）では {occurrences} 回のうち {baseline.covered} 回でした」と出す。
4. `gap.replay.pastInputs` は画面に出さない（端末の中の試運転にだけ使う）。

## 3. 毎日の作る順を、マスにする（task 176 の 8 章を変える）

1. `scripts/eve-need-build.mjs` は、R2 の頼みを読み、先に `eveCellPlan(requests, now)` を呼ぶ。
2. 返ったマスを上から順に、1 日の枠（`EVE_NEED_DAILY_BUILDS`。176 と合わせて 20 個）の中で作る。Eve のビルドへ渡す材料は、マスの `brief`（`title`・`does`・`accept`）だけ。頼みの `brief`（本人の 1 文）は渡さない。
3. 作る前に、`eveCellTable(noahCardProfiles(cards))` で、そのマスの `cards` が 0 かを確かめる。1 以上なら作らない（もう部品がある。足りないのは合い方なので、PR 本文にマスの鍵を書く）。
4. できた部品は、`brief.accept` を Jev の合格条件にして、試運転まで。合格した物を、部品のカード（`data/noah-part-cards.json` と同じ形。`pain` は `brief.does`、`readOnly` は true）として、確かめ待ちの置き場（R2 の `eve/cell-parts/v1.json`）に足す。`data/noah-part-cards.json` への取り込みは、今の取り込みの手順（task 152・155）で人が確かめてから。
5. `missing` の無い頼み（願いの入口から来た物など）は、今までどおり `eveNeedBuildPlan` で扱う。
6. 実行の記録に、作ったマスの鍵・待っていた人数（`people`）・点（`share`）を書く。人の印は書かない。

## 4. 配られた設計図を、端末で合わせ直す

1. 本人の画面に Eve の差し出し（`eveNeedOffer`）を出す時、端末は、その設計図と、自分の流れ（`noahNeedRun` の `frames` のうち、頼んだ時の `frameId` の物）で `eveNeedReplayFit(spec, frame, events, { now, tzOffsetMinutes })` を呼ぶ。
2. 予定実行に登録するきっかけは、返った `spec.trigger.cron`（本人の時差）。`replay.sentence` を、差し出しの 1 文の下に出す。
3. 流れがもう無い時（窓の外へ出た）は、当てずに、配られた設計図のきっかけのままにする。

## 5. 表を見せる画面（`/noah/engineering/table`。Eve の画面の中）

Eve の既存の工程一覧からこの 5×19 全体を子画面として開き、セルを選んだ頼みを直接再開・共有できる時は `?cell=<role>:<domain>` の子 URL に親の戻り位置を保つ。独立した新ページを増やさず、親の工程へ戻れる子画面である理由を受入に記録する。

1. `eveCellTable(noahCardProfiles(cards))` を、役割 5 行 × 分野 19 列の表で出す。マスには枚数。0 のマスは点線の枠。
2. サインインした本人には、自分の頼みが待っているマスに印を付ける（`GET /api/eve/need-requests` の本人の頼みの `missing` と `frame.domain` から）。
3. 390 px では、分野を行、役割を列にして、横にはみ出さない（表は `overflow-x:auto` の入れ物に入れる）。押す所は 44 px 以上。

## 6. 受け入れ条件

- 今ある試験（176 の 47 本と、この task の 8 本）と、新しく足した試験が全部通る。`npm run typecheck`・`npm run lint:product` の誤り 0。
- `eveNeedReplayFit` の計算の間の、外への通信は 0 回（ブラウザの通信の記録）。
- 作る順の実行の記録と、Eve のビルドへ渡した材料に、頼みの `brief` の文字列が 1 つも入っていない（試験）。
- 表の画面は、390 px と 1280 px で、はみ出し 0・44 px より小さい押す所 0。

## 7. 守る事

- 0 章のファイルの式と数字を変えない。変えたい理由が出たら、PR 本文に書いて止める。
- 本番 D1 への migration をしない。
- 記録: `CHANGELOG.md` の先頭、`docs/products/noah.md` と `docs/products/eve.md` の「新しい記録」、この task の `00-index.md` の行。
