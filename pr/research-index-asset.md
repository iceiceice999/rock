Web の Worker の大きさが上限（10 MiB）に近いので、一番大きい調べ物の索引（約 8 万件・11.5MB）を Worker から外し、静的なファイルとして置いて、Worker がそこから読むようにする。Worker は main 4818002dc の 9,926 KiB（上限の 96.9%）から 7,384 KiB（72.1%）になる。

## わかった事

- Web の Worker（`wrangler deploy --dry-run` の gzip）は、main 4818002dc で 9,926 KiB（上限 10,240 KiB の 96.9%）。12-03 の 9,625 KiB から 1 日で 300 KiB 増えた（PR #186 の 176 KiB を含む）。残りは 314 KiB で、数日で配備が上限で止まる。
- 一番大きいのは調べ物の索引 `data/noah-research-index.json`。`lib/noah-research-catalog.ts` が `?raw` で Worker に入れていて、Worker の gzip の約 2.5MB（上限の 4 分の 1）を占めていた。使うのはサーバーの 7 か所だけ（調査カタログの API 4 つ、ホームの一覧と発見の公開の札、フィードバックの名前）。
- 静的なファイルは、組み立ての時に全部 `/_site-assets/<中身の sha256>/<道>` に移され（`scripts/stage-secure-assets.mjs`）、Worker は ASSETS で読める。調べ物の詳細（`public/noah-research/<版>/*.json`、63MB）も、もとから公開の静的なファイル。

## やった事

- 組み立て（`npm run build`）の中で、索引を `dist/client/noah-research-index.json` に置く段を足した（`scripts/stage-noah-research-index.mjs`。`stage-secure-assets` の前）。`stage-secure-assets` がそれを `/_site-assets/<索引の sha256>/noah-research-index.json` に移す。その道・sha256・大きさ・版を `data/noah-research-index-asset.json` に記録した。索引を作り直したら `node scripts/stage-noah-research-index.mjs --write`。記録と合わない時は、組み立てが止まる。
- `release:web-assets:check` に、組み立てたサイトの記録の道に索引がある事（大きさと sha256）の確かめを足した。
- Worker は、索引が初めて要る時に ASSETS から 1 回だけ読み、大きさと版を確かめてから使う（`lib/noah-research-index-loader.ts`・`lib/noah-research-catalog.ts`）。読めなかった時は、60 秒は読み直さない（置き場が止まっても、毎回 11MB を読みに行かない）。
- 読めない時: 調査カタログの API（`/api/noah/catalog`・`/api/noah/public-catalog` とそれぞれの id）は 503（`Retry-After: 60`）を返す。ホームの一覧・発見・フィードバックは、公開の札や名前が無いだけで、今までどおり答える。
- `vinext dev` には ASSETS が無い。開発のサーバーが同じ道で索引を返し（`vite.config.ts` に足した dev の段）、ループバック（127.0.0.1・localhost・[::1]）に来た依頼だけが、そこから読む。公開の名前（avoado.si など）では読まない。Host はクライアントが決めるため。
- 索引は `/noah-research-index.json` でも公開になる（ほかの静的なファイルと同じ扱い。中身は、もとから公開の詳細のファイルより少ない）。
- docs: `docs/services/noah-agent-intake.md`、task 128 の 9.9（Worker の大きさ）、00-index の 128 の行、CHANGELOG、07（印 `FINALSIZE`）。

## 確かめた事

- Worker: main 4818002dc の 9,926.45 KiB → この枝 7,383.58 KiB（上限の 72.1%。2,543 KiB 減る）。調べ物の chunk は 11.2MB → 4.4KB。
- 手元の本番の組み立て（`scripts/local-wrangler.mjs`）で、前の組み立て（索引を同梱）と、調査カタログの API の答え 16 件が 1 バイトも違わない（一覧・検索・種類・並び・誤った条件・id ごと）。
- `vinext dev` でも、調査カタログが 200 で答える。
- 試験: 新しい `tests/noah-research-index-asset.test.mjs` 7 件（記録が索引と合う・組み立ての順・Worker のコードが索引を取り込まない・置いて移した後に ASSETS から読める・合わない索引で組み立てが止まる・読み手が誤りを拒む・1 回だけ読む・ループバックだけ）。関係する試験（`noah-research-catalog`・`noah-public-catalog`・`noah-recommendations`・`migration-union`・`noah-offline`・`sky-asset-routing`・`noah-runtime-refactor`）。typecheck・lint:product・build・release:web-bundle:check・release:web-assets:check。全部の試験（ec110be02 の上で）: 5,960 件・通る 5,919・落ちる 37・飛ばす 4。落ちる 37 件は、今までと同じ 34 件と、`tests/noah-eve-browser.test.mjs` の 2 件（main でも落ちる。PR #191 で直す）と、手元の作業の場所で `node_modules` を共有した事による `dependency-security` の 1 件（`braces` の場所が別の作業の場所を指す。この変更とは関係ない）。
- gitleaks: 秘密の値は無い。
- 12-04 05:2x、main 7dcbc6a84（PR #191・#193 の後）の上に載せ直した（CHANGELOG と 07 は両方の行を残した）。載せ直した後も、関係する試験 137 件・typecheck・lint:product・build・release:web-bundle:check・release:web-assets:check が通る。gitleaks も無し。

## 次の事

- 配備の後の確かめ（Claude）: 本番の `/api/noah/public-catalog` と id、`/api/noah/catalog`、ホームの一覧（公開の札）、`/noah-research-index.json`、390px・1280px の `noah:prod:check`。
- 公開の組み立ては `npm run build` で行う（途中に索引を置く段がある）。別の手順で組み立てると索引が置かれず、`release:web-assets:check` が止める。

🤖 Generated with [Claude Code](https://claude.com/claude-code)

https://claude.ai/code/session_01JzDjJ2sHXBQS8oDJ7NBhAu
