# まだ本番の並びに入れない migration

公開（Sites の配備）は、`drizzle/` にある、まだ当たっていない migration を全部当てる（`docs/noah/launch-record.md` の 5 章）。
だから、「決まるまで本番に当てない」と決めた表は、`drizzle/` と `drizzle-main/` に置かず、ここに置く。ここの file は、公開しても当たらない。

| file | 待っている事 |
| --- | --- |
| `0119_noah_create.sql` | 「作る」と「稼ぎたい」の運転を 1 つにする形（`docs/services/noah-create-influencer.md`）。設定 `NOAH_CREATE` は、この表が並びに入るまで開けない |

並びに入れる時は、その時の次の番号を付けて `drizzle/` と `drizzle-main/` に移し、`meta/_journal.json`・`db/schema.ts`・`tests/migration-union.test.mjs`・`tests/database-status.test.mjs` を合わせて、`npm run database:status` を流す。表の型の書き方（`db/schema.ts`）は、commit `ffae5aeae` にある。
