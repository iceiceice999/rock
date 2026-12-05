# Noah 公開の判定の記録（1 枚）と、その数え方

2026-12-04。設計の監査（Codex チャット 215、2026-11-26）の 1〜9 番への答え。指示書 160 の 5 章の「公開の判定の記録」と「本番の巡回」。

公開してよいかの判定（G1〜G7。[ローンチの最小限](mvp-launch.md) の 8 章）を、`npm run noah:launch:record` で 1 枚の記録にまとめる。
リポジトリ・CI・渡したファイルから分かる所だけを出典つきで埋め、本番でしか分からない所は「ノエルの番」と空けて、何をすればよいかを 1 行で書く。
巡回（G4）は、HTTP の 200 でも `{"disabled":true}` の回を「閉じていた」として別に数え、成功に入れない。

この記録を作っても、本番では何も変わらない。配備・本番 D1 への migration・切り替え（`NOAH_PATROL_ENABLED=true` など）は、本人の許可の後（AGENTS.md の 6 章）。

## 1. 作り方

リポジトリの根で動かす。読むだけで、本番・Cloudflare・D1 へは何も送らない（`--fetch-ci` だけが GitHub を読む）。

```sh
npm run noah:launch:record -- --state=state.json --wake-log=wake.jsonl --entries=entries.json --fetch-ci --out=<Git の外>/launch-record.md
```

| 引数 | 中身 | 埋まる所 |
| --- | --- | --- |
| `--state=<file>` | 審査者で `GET /api/noah/intake?state=1` を開いて保存した JSON。何回分でも渡せる | G2、G4 の「同じ接続先への握手」、4 つの切り替えの今の値 |
| `--wake-log=<file>` | 巡回を起こす Worker の記録の書き出し（3 章）。何個でも渡せる。重なった行は 1 つにする | G4 |
| `--entries=<file>` | ノエルの記入（2 章） | 版・配備の ID・本番の migration・切り替えの値・G の合否と承認・D5〜D7・スマホの受入・取り下げの記録 |
| `--ci=<file>` か `--fetch-ci` | GitHub の check-runs（`gh api repos/iceiceice999/rock/commits/<sha>/check-runs`） | G3 の全体の verify |
| `--ci-pending=<理由>` | CI の結果が無い理由。G3 の欄に「未（理由）」と出す | G3 |
| `--json` | 記録を JSON で出す（既定は 1 枚の Markdown） | — |
| `--out=<file>` | 書き出す先。無ければ標準出力 | — |

リポジトリから自動で埋める物: main の SHA と tree（`git rev-parse`）、origin/main と同じか、migration の最後（`drizzle-main/meta/_journal.json`）と 2 つの journal が同じか、D8 の宛先（`lib/noah-bot-notice.ts`）、切り替えのコードの既定（本物の読み方に空の環境変数を通す）、出典の試験の行の番号（題で探す。見つからなければ「見つからない」と出す）。

本番の値を書いた記録は、Git の外に置くか、公開の PR の本文に貼る。

**合格の決め方。** 自動の確かめが通っても、ノエルの記入（承認）が無い G は合格にしない（AGENTS.md の 7 章: CI の成功は、本人の承認に昇格しない）。G7 は、D5〜D7 の記入と、リポジトリの D8 で決まる。

## 2. ノエルの記入（`--entries`）の形

全部の項目に、誰が（`by`）といつ（`at`。例 `2026-12-08T10:00+09:00`）を書く。文は 1 行で、「|」は使えない。知らない項目・形の違う値は使わず、記録の「知らせ」に出す。鍵の値は書かない（`switches.values` に `KEY`・`SECRET`・`TOKEN` を含む名前を書いても、使わない）。

```json
{
  "sites": { "version": "310", "sourceSha": "<40 桁>", "sourceTree": "<40 桁>", "deploymentId": "<Sites の配備の ID>", "readAt": "2026-12-08T10:00+09:00" },
  "worker": { "deploymentId": "<Worker の配備の ID>", "keyPlaced": true, "readAt": "2026-12-05T09:00+09:00" },
  "d1": { "lastCreatedAt": 4102444800038, "bookmark": "<Time Travel の bookmark>", "readAt": "2026-12-05T08:00+09:00" },
  "switches": { "values": { "NOAH_PATROL_ENABLED": "true", "NOAH_TEIKIBIN": "false" }, "readAt": "2026-12-08T10:00+09:00" },
  "gates": { "G1": { "result": "pass", "by": "ノエル", "at": "2026-12-08T10:00+09:00", "note": "13 行とも通った" } },
  "decisions": { "D5": { "answer": "Workers Paid に入っている", "by": "ノエル", "at": "2026-12-05T08:00+09:00" } },
  "untouched": { "from": "2026-12-05T10:00+09:00", "to": "2026-12-08T10:30+09:00", "by": "ノエル", "at": "2026-12-08T10:40+09:00", "note": "配備・切り替え・鍵の変更なし" },
  "phone": { "device": "iPhone 15", "os": "iOS 26.1", "browser": "Safari", "network": "4G と Wi-Fi", "stoppedProvider": "agent-9（審査者の画面で閉じた）", "cases": 13, "passed": 13, "at": "2026-12-08T09:00+09:00", "by": "ノエル" },
  "withdrawals": [{ "receipt": "R-1", "reason": "提供者の申し出", "handler": "ノエル", "reply": "外しました", "relist": "戻さない", "at": "2026-12-08T09:30+09:00" }]
}
```

`d1.lastCreatedAt` は、本番 D1 で `SELECT hash, created_at FROM __drizzle_migrations ORDER BY created_at DESC LIMIT 1` を読んだ `created_at`。記録が journal の行に直し、まだ当たっていない migration を並べる。`sites.sourceTree` は、Sites に保存する source で `git rev-parse 'HEAD^{tree}'` を読んだ値。main の tree と違えば、記録は「公開しない」と書く（AGENTS.md の 8 章）。

## 3. G4（巡回）の数え方（監査の 6 番）

**記録。** 巡回を起こす専用の Worker（`services/noah-patrol-wake/worker.ts`）が、実行ごとに 1 行を書く。

```json
{"event":"noah-wake","at":<cron の予定の時刻（ミリ秒）>,"status":<HTTP。送れなかった時は 0>,"outcome":"ok","reason":null}
```

`outcome` は `lib/noah-intake-wake.ts` の `noahWakeOutcome` が決める。`ok` は、2xx で巡回が動いた応答（`pages`・`seen` を持ち、`error` が無い）。`closed` は、2xx でも `{"disabled":true}`（`NOAH_PATROL_ENABLED` が閉じていた。`lib/noah-intake-api.ts` の `createIntakeTick`）。`failed` は、2xx でない・本文が読めない・形が違う（行き先の取り違えで、別の頁が 200 を返した時も）・送れなかった・設定が違う。`reason` は `config`・`network`・`http`・`body` のどれか。鍵・行き先・本文は書かない。

**Cloudflare の画面の「成功」は使わない。** 閉じていた回は、Worker の実行としては失敗にしない（前からの試験 `tests/noah-launch-ops.test.mjs` の「the wake worker」のまま）。だから画面の成功の数には、閉じていた回が入る。G4 は、上の 1 行だけから数える。行を持たない実行（この数え方より前の Worker の記録など）は、数えない（成功に見せない）。

**数え方**（`lib/noah-patrol-record.ts` の `noahPatrolG4`。数は mvp-launch.md の G4 の候補）:

| 決まり | 中身 |
| --- | --- |
| 1 分 1 枠 | cron は毎分。同じ分に記録が 2 つ以上ある時は、悪い方を採る（failed ＞ closed ＞ ok） |
| 成功 | ok の枠だけ。closed・failed・記録の無い枠は、成功に数えない |
| 割合 | ok の枠 ÷ 見た範囲の全部の枠（記録の無い枠も分母に入る）。小数 2 桁で切り捨て（上に丸めて 99% に見せない） |
| 連続 72 時間 | 続いた 4,320 枠の中に closed が 0 で、ok が 4,277 枠以上（99%）。閉じていた分を含む 72 時間は、続きとして数えない（人が閉じたので） |
| 出す物 | いちばん新しい合格の窓。合格が無ければ、いちばん良い窓と、通らない理由 1 文。いちばん長い、記録の無い時間・失敗が続いた時間・閉じていた回数 |

G4 のほかの 2 つは、合図の記録だけでは決まらない。

- **同じ接続先への握手が 1 時間に 1 回を越えた記録が 0。** 審査者の数の `launch.hostsProbedTwice`（`lib/noah-launch-status.ts`。読んだ時の直近 59 分だけを数える）を、72 時間の窓の中で読んだ物で決める。1 回でも 0 でなければ通らない。窓の中で 1 回も読んでいなければ「未」。窓の全部を覆うには、毎時読んで `--state` に渡す。
- **人が触らずに動いた。** 窓の間に、配備・切り替え・鍵の変更をしていない事を、Sites の版の履歴と Worker の配備の履歴で確かめ、`untouched` に記入する。運営の取り込み（[spec-97](spec-97-launch-ops.md) の 12 章。手元の巡回の結果を本番へ入れる操作）も、触った事に入る。取り込みも `noah_intake_checks.checked_at` を書く（`lib/noah-intake-import.ts`）ので、上の「同じ接続先への握手」の数にも入る（2026-12-05 に確かめた。この列に時刻を書くのは、巡回の握手と、この取り込みだけ）。

**書き出し方（ノエルの番）。** 巡回を開けて 72 時間たったら、Cloudflare の画面で Worker `noah-patrol-wake` の Logs（`observability` は開けてある）から、その期間の `noah-wake` の行を JSON で書き出す。動いている間に `npx wrangler tail --config services/noah-patrol-wake/wrangler.jsonc --format json > wake.jsonl` で取ってもよい。残る日数には限りがあるので、72 時間が終わったら、その日のうちに書き出す。読める形は 3 つ（JSON の行・JSON の並び・JSON の 1 つの値の入れ子）。

試験: `tests/noah-patrol-g4.test.mjs`（4 本。境目 4,277／4,276 分、閉じていた 1 分で続きが切れる、書き出しの形、Worker の 1 行を本物の合図の入口に通す）。

## 4. G2（品揃え）の集計（監査の 4 番）

G2 は、審査者の数（`GET /api/noah/intake?state=1`）の 3 つの数だけで決める（`lib/noah-launch-record.ts` の `noahG2`）。ほかの数で代えない。

| 条件 | 使う数 | 数え方の正本 |
| --- | --- | --- |
| 最初の握手の 1 巡が終わっている | `launch.unchecked` が 0 | `lib/noah-launch-status.ts`。巡回が握手する候補（有効・相手のサーバー・鍵が要らない・量産でない・取り下げていない）のうち、まだ握手していない数 |
| 載っている系列が 15,000 以上 | `listed` | `lib/noah-intake-store.ts` の `counts()`。系列（family）の行で、`listed=1`・level 1 か 2・取り下げていない・隠していない |
| 「動いた」が 100 以上 | `confirmed.ran` | 同じ。そのうち level 2 |

数えない物: 台帳の記録（候補）の数、握手の表の行の数、手元の巡回の書き出しの数（[spec-97](spec-97-launch-ops.md) の 12 章）、取り込んだ回数。数えられない時（見張る数が `null`）・形が違う時は「未」にする（通ったにも、通らないにもしない）。

試験: `tests/noah-launch-record.test.mjs` の「G2: the listed count is the public list…」。本物の巡回・依頼・取り下げの入口で作った世界で、`listed` が、公開の一覧を頁ごとに全部めくった数と同じ事、台帳が消した記録・隠した系列・取り下げた系列・401 の相手が入らない事、まだ握手していない候補が 1 件でもあると通らない事、境目（15,000／14,999、100／99）を確かめる。

## 5. migration が途中で失敗した時の戻し方（監査の 9 番）

**本番の当て方。** Sites の配備は、drizzle の migrator で、まだ当たっていない migration の全部の文と、台帳 `__drizzle_migrations` の行を、1 つの batch で送る（`node_modules/drizzle-orm/d1/migrator.js`。drizzle-orm 0.45.2）。D1 の batch は 1 つの transaction。だから、配備の中の 1 文が落ちると、その配備の migration は全部戻る。ただし、前の Sites の配備では、途中まで当たった migration が残った事がある（`drizzle/README.md`。0023・0024・0031 は、その戻しのために足した）。だから、失敗した時は、当たった所を読んでから決める。

**当てる前（ノエルの番。読むだけ）。**

1. 台帳の最後を読む: `SELECT hash, created_at FROM __drizzle_migrations ORDER BY created_at DESC LIMIT 3`。記録の `d1.lastCreatedAt` に書く。
2. D1 の Time Travel の復旧点（bookmark）を読んで、`d1.bookmark` に書く。
3. 当ててよいかを決めて、`decisions.D7` に書く（D7）。

**失敗した時。**

| 見えた事 | すること | 許可 |
| --- | --- | --- |
| A. 配備が migration の所で失敗した。台帳は動いていない。その配備の新しい表は 1 つも無い | 戻す物は無い。原因を直して、配り直す | 配り直しは、いつもの公開の手順（AGENTS.md の 8 章） |
| B. 台帳に無いのに、表や索引の一部がある（1 つの transaction でない当て方の跡）。その migration は `CREATE … IF NOT EXISTS` だけ | そのまま配り直す。無い物だけが作られて、そろう | 同上 |
| C. 台帳に無いのに、足す列の一部がある（`ALTER TABLE … ADD COLUMN` の途中）か、`IF NOT EXISTS` の無い `CREATE` の一部がある | 配り直しは「すでにある」で断られる（台帳は動かない。今ある行は残る）。足された列や表が空な事を確かめ、足した順と逆の順に外して（`ALTER TABLE … DROP COLUMN`・`DROP TABLE`）、配り直す。全部の文が当たっている時は、外さずに、台帳に行を足す方法もある（その前の migration が全部当たっている時だけ） | 本番 D1 を書くので、本人の許可 |
| D. 中身が壊れた・どこまで当たったか分からない | Time Travel で、当てる前の復旧点に戻す。その後に書かれた行（利用者の接続・依頼など）も消えるので、最後の手段 | 本人の許可 |

当たった所を読む文（読むだけ）: `SELECT type, name FROM sqlite_master WHERE name LIKE 'noah_%' ORDER BY type, name`、`SELECT name FROM pragma_table_info('<表>')`。

**migration ごとの種類**（`drizzle-main` の 0040〜0067。0040〜0066 は 2026-12-04、0067 は 2026-12-05 に文を数えた。新しい migration を足した時は、この表にも足す）:

| 種類 | migration | 途中で止まった時 |
| --- | --- | --- |
| `CREATE … IF NOT EXISTS` だけ | 0043〜0057、0060、0062〜0067（ローンチの 4 本 0044・0047・0048・0049 を含む。0067 はみんなの計算の 8 表と 13 索引） | B（配り直すだけ） |
| 列を足す | 0040（4 列）、0061（5 列。5 列目の CHECK が `pin_json` を見るので、外すのは逆の順） | C |
| `IF NOT EXISTS` の無い `CREATE` | 0040〜0042、0058（表と trigger）、0059 | C |

**確かめた記録。** `tests/noah-migration-recovery.test.mjs`（3 本。手元の D1（Miniflare）と本物の drizzle の migrator）:

- 出発点の印より後の全部（試験は journal から読む。2026-12-05 の main では 37 本、0031〜0067）に、2 文目で落ちる migration を混ぜて配ると、その全部が戻り、台帳は出発点のまま、今ある行（仕事・帳簿）は残る。落ちる物を外して配り直すと、全部が 1 回で当たる（A）。
- 0044 の 16 文のうち 9 文目までを台帳に書かずに当てた DB に、配り直すと、きれいに当てた DB と同じ形になる（B）。
- 0061 の 5 列のうち 2 列を台帳に書かずに足した DB に、配り直すと `duplicate column name: pin_json` で断られ、台帳は 0060 のまま、取り込んだ候補の行は残る。2 列が空な事を確かめ、逆の順に外して配り直すと、きれいに当てた DB と同じ形になる（C）。

前からある確かめ: `tests/sites-owner-workspace-recovery.test.mjs`（Sites の持ち主の作業場所の戻し方。途中まで当たった 0031 の配り直しと、形の合わない表を受け入れない事）、`tests/noah-launch-ops.test.mjs` の「what is applied to production」（ローンチの 4 本が、表と索引を作る文だけである事。全部を当てる前に巡回を開けると、合図が 503 になる事）。

## 6. G6（止め方）の境目（監査の 8 番）

切り替えは環境変数で、変えた後に配り直す（[spec-97](spec-97-launch-ops.md) の 7 章）。だから試験では、開いている入口（古い配備）と閉じた入口（新しい配備）を、同じ表の上に並べて動かす。基本（閉じると何が止まり、何が残るか）は前からある `tests/noah-launch-ops.test.mjs` の「closing the switches」。足した `tests/noah-launch-boundary.test.mjs` は、境目だけを見る。

| 境目 | 確かめた事 |
| --- | --- |
| 切り替えと同時の依頼 | 古い配備が受け付けた依頼は、閉じた後も 1 回だけ道具を呼んで、最後まで進む。同じ時に閉じた側へ届いた依頼・接続・道具の一覧は 503 で、行も作らず、相手へも送らない |
| 再送 | 閉じた後に同じ依頼を送り直すと、503 ではなく、その依頼の今（成果まで）を返す。中身を変えた送り直しは 409。閉じている間に断られた依頼は何も残さず、開け直した後に送り直すと 1 回だけ受け付けて 1 回だけ呼ぶ。接続の送り直しは、閉じている間は 503（行も握手も無し）、開け直した後は同じ行を返す |
| 滞留 | 巡回が閉じている間は、止まった依頼と接続を片付けない。本人は、閉じていても「止める」で終えられる。開け直した最初の合図が、送る前に落ちた依頼と始まらなかった依頼を「失敗」にし、つなぐ途中の接続を切る。道具は呼び直さない。2 回目の合図は何もしない。遅れて答えを受け取った古い実行は、終えた依頼を書き換えない |

仕様書の文の違い（直していない。今の動きは試験で固定した）: 依頼の再送は [spec-87](spec-87-tool-agent.md) の 444 行のとおり、切り替えより先に今の状態で答える。接続の再送は [spec-74](spec-74-one-click-connect.md) の 11.3 の 1 のとおり、切り替えを先に見る（閉じていれば 503）。spec-87 は「74 の 11.3 の 1 と同じ決まり」と書くが、閉じている時だけ答えが違う。どちらでも、行は増えず、握手も呼び出しも増えない。

本番の 1 回（ノエルの番）: 本番で `NOAH_ASK_FORM` と `NOAH_INTAKE_PUBLIC` を閉じて配り直し、一覧が審査者だけ・新しい接続と依頼が 503・進んでいる依頼は最後まで進む事を確かめる。開け直した後の再送も見て、`gates.G6` に記入する。

## 7. 外の Agent の登録申請（監査の 3 番）

入力の不備・再送・重複は、前からある試験が確かめている。拒否の時の状態の一致は、試験を足した。行の番号は 2026-12-04 の物（記録は、作る時に題で探し直す）。

| 場合 | 試験 |
| --- | --- |
| 入力の不備 | `tests/sky-submission.test.mjs:37`（古い・危ない・紛らわしい掲載の入力を断る）、`tests/noah-publisher.test.mjs:73`（認証・Origin・古い本人・形の違う入力・大きすぎる入力を断る）、`tests/noah-agent-upload.test.mjs:106`（ファイルの数・偽の ZIP・形の違う manifest・権利の不備で、何も残さない） |
| 再送 | `tests/noah-publisher.test.mjs:35`（同じ保存の送り直しは同じ結果。保存だけでは公開しない）、`tests/noah-agent-upload.test.mjs:57`（同じアップロードの送り直しは同じ結果。中身を変えると 409） |
| 重複 | `tests/noah-publisher.test.mjs:45`（同じ道具の ID の別の版で、別の作者になりすませない）、`tests/noah-agent-upload.test.mjs:100`（同時の同じアップロードは 1 つにまとまる。違う物は上書きしない） |
| 拒否 | `tests/noah-listing-rejection.test.mjs:63`（足した。審査が拒否した後、作者の一覧・審査の記録・台帳の行・公開の台帳・フィード・実行の入口が、どれも「載せない」を答える。後から「載せる」を決めようとしても、同じ拒否を送り直しても、作者が同じ版を出し直しても、変わらない。同時に「載せる」と「載せない」が届くと、1 つだけが通り、包みの状態と審査の記録が同じ決定を言う） |

## 8. 本番や実機が要る物（ノエルの番。1 行ずつ）

| 監査の番号 | 何 | すること |
| --- | --- | --- |
| 2 | 本番のスマホの受入 13 ケース | iPhone の Safari と Android の Chrome で、審査者として [spec-90](spec-90-phone-only-loop.md) の 5 章の 13 行を通し、端末・OS・ブラウザ・通信の条件・止めた相手と結果を `phone` に、合否を `gates.G1` に書く |
| 5 | G3 の全体の verify | 公開する main の SHA の CI（verify）を `--fetch-ci` で読む。本番の Worker から内部向けの名前へ届かない事を 1 回確かめて `gates.G3` に書く |
| 7 | G5 の本番の取り下げ | 審査者の画面で 1 件を取り下げ、一覧・検索・詳細・直リンク・公開の API・つないでいる人の依頼から消える事を確かめ、受付番号・理由・担当・返答・再掲載の承認を `withdrawals` に書く |
| 9 | D5〜D7 と本番の適用 | Cloudflare の契約（D5）・巡回の Worker の配備（D6）・本番 D1 への migration（D7）を決めて `decisions` に書く。当てる前に 5 章の 1〜2 を読む |

全部の一覧は、記録の 10 章「ノエルの番」に出る。

## 9. 2026-12-04 の状態

- 合格した G は 0／7。リポジトリの側でそろえた物: G3 の守りの試験、G5 の宛先（smash@avoado.si。D8）、G6 の手元の試験、G4 と G2 の数え方、記録の道具。
- 巡回は、本番で一度も開けていない（`NOAH_PATROL_ENABLED` は閉、巡回の Worker は未配備）。G4 は、D5〜D7 の後に巡回を開けて、72 時間たってから数える。D1 の書き込みの上限（無料なら 1 日 10 万行）を確かめるまで、開けない。
- G1 について: 12-04 02:00〜03:00 の監査（[audit-20261204.md](audit-20261204.md) の F の 1 と C-3）では、本番の詳細の「接続」が行き止まりで、一周が通らなかった。直しは PR #175 で main に入った（12-04 05:14）。本番への反映は、この記録を作った時点では確かめていない。
- G3 の全体の verify: このブランチは、GitHub への push の権限が無い間に作ったので、CI は未（push の権限が戻った後に CI で）。手元で回した試験は PR の本文に書いた。

2026-12-05 の追記（main `12699589` を取り込んだ時）:

- migration の最後は `0067_noah_compute_pool`（PR #208。みんなの計算。`CREATE … IF NOT EXISTS` だけ）。記録は journal から読むので、「リポジトリの最後」は 0067（48 本）と出る。5 章の試験は、0067 まで当てて通った。
- PR #211 は、毎日の確かめ（`scripts/noah-prod-keepalive.mjs`。休んでいる相手を 75 秒 × 2 回まで待ってから 1 回だけ頼む）と、task 146 の確かめ直しの記録だけを変えた。巡回・合図・切り替え・G1〜G7 の数え方は変えていない。毎日の確かめが書く「利用可能」は `noah_agent_availability` の表で、G4 の「同じ接続先への握手」が読む `noah_intake_checks.checked_at` は書かない。毎日の確かめの成否は、G4 の合図の成功にも数えない（別の仕事。3 章の 1 行だけを数える）。
- G3 の全体の verify は、この枝を push して PR にした後の CI で見る（記録の `--fetch-ci`）。
