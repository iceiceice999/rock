# 246 — 学習の入口: 使うのは全員、学習に入るのは通った記録だけ（通信も保存もしない判定）

2026-12-11。設計は Claude（Fable）。実装は Opus。設計書は [モデルの棚の設計書](../../docs/noah/model-shelf-design-20261211.md) の 3 章と 8.2。

## 0. この task で出来上がる物

| 物 | 完了の確かめ方 |
| --- | --- |
| `lib/eve-learning-gate.ts`（判定と、入力の読み取り） | `tests/eve-learning-gate.test.mjs` が通る |
| `docs/contracts/eve-learning-v1.sql`（表の下書き。移行には入れない） | SQLite で 2 回流しても、定義が変わらない。設計書 3.5 の CHECK が効く事を、同じ試験の中で確かめる |
| `docs/services/eve-learning-gate.md`（04 §3 の書式の 1 枚） | 「Jevの合格条件」に、設計書 3.7 の T1〜T18 と 8.2 の「学習の入口」の 4 行が入っている |

**今の動きは 1 文字も変えません。** 新しい file を足すだけです。同意の画面・API・保存・R2 への書き込み・学習の実行は、この task では作りません。

## 1. 決まっている事（変えない）

| 事柄 | 決まり | 出典 |
| --- | --- | --- |
| 考え方 | 使うのは全員。学習に入るのは、条件を全部満たした記録だけ | 本人、2026-12-11「その仕組み懇切丁寧に考えて」 |
| 条件 | 設計書 3.2 の C1〜C8。足さない・減らさない | 設計書 3.2 |
| 学習を許可した人への返し | 作らない | 本人、2026-12-11「今はいらない」 |
| 目的の名前 | `'specialist-training'`。今の成果データの目的（品質確認と不具合調査）とは別の同意 | 設計書 3.1 |
| 分からない時 | 通さない。欄が欠けた記録は読み取りで捨て、数える | 設計書 3.3 |
| 理由 | 最初の 1 つで止めず、全部並べる。順は関数の中の順で固定 | 設計書 3.3 |
| 設定 | `EVE_LEARNING_GATE`。既定は閉。この task では名前を文書に書くだけで、読む所は作らない | 設計書 8.1 |

## 2. 先に読むファイル（この順）

1. 設計書の 3 章（全部）と 8.2。
2. `lib/noah-result-data-contract.ts`（全部。今の「提供」の同意の型と、検査の書き方）。**この file は変えません。**
3. `tests/noah-result-data.test.mjs` の先頭 60 行（試験の書き方）。
4. `lib/noah-teikibin.ts` の 1〜120 行（通信も保存もしない計算の file の作り）。
5. `docs/contracts/noah-akira-v1.sql` の先頭 80 行（表の下書きの書き方、CHECK の書き方）。

## 3. `lib/eve-learning-gate.ts`

設計書 3.3 のコードを、そのまま土台にします。型・定数・関数 `decideLearning` の名前と引数を変えません。足す物は次の 3 つです。

1. **読み取り** `readLearningRecord(value: unknown): LearningRecord | null` と `readLearningConsent(value: unknown): LearningConsent | null`。
   - 知らない鍵がある object は `null`（黙って捨てない。呼ぶ側が数える）。
   - `ownerScope` は 73 文字。`workId`・`id` は 36 文字。`stepRef` は `^[a-z0-9][a-z0-9-]{0,63}$`。`textSha256` は小文字の 16 進 64 文字。
   - 数は、0 以上の安全な整数。`endsAt > startsAt`。`stepRefs` は 0〜64 個で、重なり無し。
   - 真偽の欄に、真偽でない値（`'true'`・`1`）が入っていたら `null`。
2. **まとめて判定** `decideLearningAll(values: unknown[], consents: unknown[], examHashes: ReadonlySet<string>, now: number)`。返す物は `{ decisions: { workId, stepRef, decision }[], unreadableRecords: number, unreadableConsents: number }`。入力は 10 万件まで。
3. **束の hash** `learningBatchDigest(textSha256s: readonly string[]): Promise<string>`。並べ替えて（辞書順）、改行でつなぎ、SHA-256（小文字の 16 進）。同じ集まりなら、並びが違っても同じ値。空の配列と、重なりのある配列は `NoahAgentError`。

`decideLearning` の中身は設計書どおりです。確かめる点:

- 同意は「記録が終わった時」と「今」の両方で有効でなければ通さない。
- 他人の同意は、無い物として扱う（`owner-mismatch` は、読み取りの後で `record.ownerScope` と違う同意しか無い時に、`no-consent` の代わりには使わない。`no-consent` を返す。`owner-mismatch` の理由は型に残すが、今は返さない。使わない理由は消してよい。消した時は、設計書 3.3 の型の一覧と違う事を PR 本文に書く）。
- `now` は引数で受け取る。関数の中で `Date.now()` を呼ばない。

## 4. 表の下書き

`docs/contracts/eve-learning-v1.sql` に、設計書 3.5 の 3 つの表をそのまま置きます。先頭の注釈に「移行には入れていない。本番の D1 に当てるのは本人の許可の後」と書きます。`drizzle*/` には何も足しません。

試験では、`node:sqlite`（Node 22 に入っている）でメモリーの DB を開き、この SQL を 2 回流し、次を確かめます。

- 通った行（`eligible = 1`）に `consent_id` が無い時、CHECK で落ちる。
- 通らなかった行に `object_key` がある時、CHECK で落ちる。
- `ends_at <= starts_at` の同意が、CHECK で落ちる。

`node:sqlite` がこの環境で使えない時は、この 3 つの確かめを飛ばし、PR 本文に書きます（ほかの試験は残す）。

## 5. 試験（`tests/eve-learning-gate.test.mjs`）

設計書 3.7 の T1〜T18 を、表の番号を試験の名前に入れて、1 つずつ書きます。足す試験:

- 読み取り: 知らない鍵・長さの違う `ownerScope`・負の数・文字の真偽値で `null`。
- `decideLearningAll`: 読めない記録 2 件・読めない同意 1 件を混ぜ、数が合う事。
- `learningBatchDigest`: 並びを替えても同じ値。空・重なりで `NoahAgentError`。
- T10 の境目: 手直し 1 回は通り、2 回は落ちる。
- T17: 理由の順が、関数の中の順のとおり。

## 6. やらない事

- `lib/noah-result-data*.ts` を変えない。同意の画面・API・保存を作らない。
- Spider を呼ばない（検知の数と、検査が終わったかは、入力として受け取る）。
- `CHANGELOG.md`・`codex/tasks/00-index.md`・`README.md`・`docs/structure/07-decisions-from-minutes.md` を変えない。
- main へ直接 push しない。ブランチ `claude/eve-learning-gate-20261211` を `origin/main` から切り、PR を出す。merge しない。

## 7. 終わりの報告

作った file、試験の数と結果、`npx tsc --noEmit` と `npm run lint:product` を回せたか、`node:sqlite` の確かめを飛ばしたか、設計書と違う作りにした所とその理由。
