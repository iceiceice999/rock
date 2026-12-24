# 343 — PR #370（投函口の箱。作業票 292）を main に入れる

作成: 2026-12-24（Claude Opus）。実装する人: Codex。前提: 340。342 と同時に進めてよい。**344・345・分身の 328 とは同時に進めない**（同じ「表の数」の file を直すため）。

## わかっている事

- main より 308 commit 遅れている。ぶつかるのは 9 file: `data/database-status.json`・`db/schema.ts`・`docs/database-status.md`・`drizzle/meta/_journal.json`・`drizzle-main/meta/_journal.json`・`lib/noah-i18n.ts`・`lib/noah-registration-profile.ts`・`tests/database-status.test.mjs`・`tests/migration-union.test.mjs`。
- 落ちている検査は CodeQL だけ。`tests/noah-identity-seal.test.mjs` の 180 行と 190 行の「確かめた後に file が変わるかもしれない」（高 2 件）。
- migration の番号 0089 は、main の最後（0094）より前。使わず、付け直す。

## 手順

1. 枝 `claude/noah-identity-seal-20261214` を checkout し、`git merge origin/main`。
2. **migration**: `drizzle/` と `drizzle-main/` の `0089_noah_identity_seals.sql` を、main の次の空いた番号に `git mv`（2026-12-24 なら 0095。分身の 328 が先に入っていれば 0096）。中の SQL は変えない。文の中の「0089」も全部直す（`git grep -n 0089_noah_identity`）。
3. journal 2 つ: main の側を取り、最後に 1 行足す（`idx` +1・`when` +1・新しい `tag`）。
4. `db/schema.ts`: 両方の表を残す。`lib/noah-i18n.ts`: 両方の import と展開の行を残す。
5. `lib/noah-registration-profile.ts`: main の版を土台にし、PR の `sealId`・`identityBasis` の足し物だけを入れる。#369 が足した `registrationProfileResolver` の 3 つ目の引数（`false` の時は「確かめ済み」にしない）を消さない。
6. `npm run database:status` で json と md を作り直す。`tests/database-status.test.mjs` は今の main の数 + 足した表の数。`tests/migration-union.test.mjs` は両方の行を残し、file 名を新しい番号にする。
7. CodeQL の 2 件: 180 行と 190 行を読み、「先に在るか見てから読む」を「開いて、開いた物を読む」（`open` した handle で `stat` と `read`）に直す。試験が確かめている事は変えない。注を付けて黙らせない。
8. `npm run schema:check && npm run database:check`、`node --experimental-strip-types --test tests/noah-identity-seal.test.mjs tests/noah-registration*.test.mjs tests/noah-hands*.test.mjs tests/migration-union.test.mjs tests/database-status.test.mjs`、`node --test services/noah-registration-browser/test/seal.test.mjs`、`npm run typecheck`、`npm run lint:product`。
9. push。緑で merge commit。

## 合格の条件

CodeQL の新しい警告 0。`NOAH_IDENTITY_SEAL` は閉じたまま。`data/noah-identity-seal-keys.json` は `{"keys": []}` のまま。手の試験が 1 つも落ちない。

## やってはいけない事

鍵を作る。本物の書類や、それに似た画像を試験に置く。本番の D1・R2・Worker に触る。
