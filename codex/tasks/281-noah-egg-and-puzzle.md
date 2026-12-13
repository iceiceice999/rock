# 281 — キャラクターのたまご（ガチャ）と、毎日のパズル

作成: 2026-12-13（Claude Fable 5.2）。実装する人（Sonnet。見る役は Opus）への作業票です。

本人の指示（2026-12-13 18:54）:「ガチャを引いていいの出てきたらいつでもそれ着せ替えられる形。ガチャ引かない人はDuolingoの今やってるキャンペーンみたいな絵を九個のパズルピースに直して毎日ログインするたびにパズルピースが引かれて（ダブりは超微量のトークンに変わる）九枚揃うとそのキャラクターが使える感じ。」

読む順: この 1 枚 → [設計](../../docs/noah/pass-cabin-ark-20261213.md) の 9 章（全部読む。9.4 の「守る事」は必ず）→ [白虎と Eve のキャラクター](../../docs/noah/byakko-and-eve-character-20261213.md) の 1.3 → 下に名前を書いたファイル。

## 1. 決まり（設計のまとめ）

| 物 | 決まり |
| --- | --- |
| キャラクター | 手に入れたら、ずっと持つ。相棒にも、つなげた Agent にも、いつでも着せ替えられる |
| たまご | 1 個かえすと 1 体。★3 が 5%・★2 が 25%・★1 が 70%。同じ星の中は、同じ割合。30 回続けて ★3 が出なければ、次は必ず ★3。持っている物が出たら、ニューロン 480（トラのゲームのコイン 20 枚分）に変わる |
| たまごの払い方 | 今は「たまご券」だけ。円で払う道は、決まりの中に口だけ作り、閉じておく（1 個 300 円は候補） |
| パズル | 1 体の絵を 9 枚に分ける。1 日（UTC）に 1 回、「今日のピース」を引ける。無料。だれでも引ける。9 枚そろうと、その 1 体を持てる。持っているピースが出たら、ニューロン 24（コイン 1 枚分）に変わる。パズルの期間の 15 日目からは、持っていないピースだけが出る |
| 混ぜない | たまごからは、パズルのピースも、パズルのキャラクターも出さない。お金で、ピースを早く集める道を作らない（日本のカード合わせの禁止。設計 9.4） |
| 割合を出す | たまごの割合の表を、画面と入口（API）で、いつでも見られるようにする |

## 2. 作る物

### 2.1 中身のデータ `data/noah-characters.json`

```json
{
  "version": 1,
  "characters": [
    { "id": "byakko-02-woodblock", "name": "白虎（木版画）", "holder": "avokado", "rarity": 2, "image": "/noah/characters/byakko-02-woodblock.webp", "track": "egg" }
  ],
  "banners": [ { "id": "byakko-first", "name": "白虎のたまご", "characters": ["byakko-02-woodblock"] } ],
  "puzzles": { "order": ["byakko-01-pixel", "byakko-04-crest", "byakko-12-geometric", "byakko-20-text"] }
}
```

- キャラクターは 20 体（白虎の 20 の絵柄。キャラクターの設計書 1.3 の表の番号と絵柄）。id は `byakko-NN-<英語の短い名前>`。
- `track` は `egg` か `puzzle`。パズルは、コードで描く 4 体（1・4・12・20 番）。たまごは、残りの 16 体。
- たまごの 16 体の星: ★3 は 10・15・17・19 番。★2 は 2・3・5・6・8・11 番。★1 は 7・9・13・14・16・18 番。
- パズルは、`order` の順に、期間ごとに 1 体ずつ回す。最後まで行ったら、最初に戻る。
- `image` のファイルは、まだ無い（作業票 282 が作る）。無い時に画面が壊れないように、絵が無い時は、名前と星だけの箱を出す。
- `holder` は権利元。今は全部 `avokado`。

### 2.2 純関数（乱数を外から渡す形。試験できる形）

- `lib/noah-egg.ts`
  - `noahEggOdds(banner, characters)` — 星ごとの割合と、1 体ごとの割合（表示用）。合計が 1 になる。
  - `noahEggDraw({ banner, characters, owned, misses, rand })` — `rand` は 0 以上 1 未満の数。`misses`（★3 が出ていない回数）が 29 以上なら、★3 の中から選ぶ。返す物は `{ characterId, rarity, duplicate, nextMisses }`。
  - 星の中に 1 体も無い星がある時は、その星の割合を、ほかの星に、今の比のまま分ける。
- `lib/noah-puzzle.ts`
  - `noahPuzzleDraw({ pieces, dayIndex, rand })` — `pieces` は 9 ビットの数（持っているピース）。`dayIndex` は、パズルの期間の何日目か（1 から）。15 日目からは、持っていないピースだけから選ぶ。返す物は `{ piece, duplicate, pieces, completed }`。
  - `noahPuzzleFor(periodIndex, order)` — その期間のキャラクター。
  - `noahPuzzlePeriod(now)` — 期間の `{ index, startsAt, endsAt, dayIndex }`。寄港日の関数（`lib/noah-port-day.ts`。作業票 278）が main にあれば、寄港日から次の寄港日までを 1 つの期間にする。まだ無ければ、UTC の月を 1 つの期間にして、ここを 1 つの口にしておき、PR 本文に「278 の後で寄港日に替える」と書く。
- 乱数は、入口の所で `crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296` を 1 回作って渡す。`Math.random` は使わない。Noah は乱数を使わない決まりの所が多い（`lib/noah-agent-character.ts` の 9 行、`docs/noah/agent-genome.md` の 81 行）。たまごとピースは、相棒の抽選（`lib/noah-companion.ts` の `drawNoahCompanion`）と同じ例外。例外である事を、`docs/noah/agent-species.md` に 1 行足す。

### 2.3 DB（表を足す。足すだけの migration）

新しい migration 1 本（番号は、`drizzle/` の最後の番号の次）。表は 6 つ。名前・列・決まりは次のとおり。`db/schema.ts`・`drizzle/meta/_journal.json`・`data/database-status.json`（`npm run metadata:update` で書き直す）も、今の migration の足し方（`scripts/check-web-schema.mjs` が見る決まり）に合わせて直す。手本は、`drizzle/0081_noah_point_market.sql` と、その時に直された物。

| 表 | 列 |
| --- | --- |
| `noah_character_items` | `owner_id` TEXT・`character_id` TEXT・`source` TEXT（`egg`・`puzzle`・`grant` だけ）・`obtained_at` INTEGER。主キー（`owner_id`, `character_id`） |
| `noah_character_worn` | `owner_id` TEXT・`slot` TEXT（`companion` か `agent:<family_key>`）・`character_id` TEXT・`updated_at` INTEGER。主キー（`owner_id`, `slot`） |
| `noah_egg_tickets` | `owner_id` TEXT 主キー・`tickets` INTEGER（0 以上）・`updated_at` INTEGER |
| `noah_egg_pity` | `owner_id` TEXT・`banner_id` TEXT・`misses` INTEGER（0 以上）。主キー（`owner_id`, `banner_id`） |
| `noah_egg_draws` | `id` TEXT 主キー・`owner_id`・`banner_id`・`character_id`・`rarity` INTEGER・`duplicate` INTEGER（0 か 1）・`paid_with` TEXT（`ticket`・`yen` だけ）・`price_minor` INTEGER・`misses_before` INTEGER・`created_at` INTEGER。更新と削除を止める trigger を付ける（`noah_point_orders` と同じ形） |
| `noah_puzzle_progress` | `owner_id` TEXT・`period_index` INTEGER・`character_id` TEXT・`pieces` INTEGER（0〜511）・`duplicates` INTEGER・`last_day` TEXT（`YYYY-MM-DD`。UTC）・`completed_at` INTEGER（無ければ NULL）。主キー（`owner_id`, `period_index`） |

- 何も入っていない DB に 2 回流しても、定義が変わらない形にする（`CREATE TABLE IF NOT EXISTS`・`CREATE TRIGGER IF NOT EXISTS`）。
- 本番の D1 へは、この作業票では当てない（当てるのは、main に入った後、認証のある所で。`AGENTS.md` §6 の 4 つの条件）。

### 2.4 読み書きと入口

- `lib/noah-character-store.ts`（D1 の読み書き）と `lib/noah-character-api.ts`、入口 `app/api/noah/characters/route.ts`。
- 本人の見分け方は、今ある入口（`app/api/noah/tiger-reward/route.ts`）を読んで、同じにする。
- `GET`: `{ open, characters（名前・星・絵・持っているか）, worn, tickets, odds, puzzle: { characterId, pieces, dayIndex, canDrawToday, endsAt } }`。
- `POST` の `action`:
  - `puzzle.draw` — 今日まだ引いていなければ、1 枚引く。同じ日に 2 回目は 409。そろったら `noah_character_items` に `source: 'puzzle'` で足す。かぶりは、ニューロン 24 を足す。
  - `egg.draw` — たまご券を 1 枚使って、1 個かえす。券が 0 なら 409。かぶりは、ニューロン 480 を足す。引いた記録を `noah_egg_draws` に書く。券を減らす・記録を書く・持ち物を足す・天井の数を直す、を 1 つのまとまり（batch）で行い、途中で止まって券だけ減る事が無いようにする。
  - `wear` — 持っているキャラクターを、`slot` に着せる。持っていない物は 403。`slot` が `agent:<family_key>` の時は、その Agent につなげた事がある人だけ。
  - `wear.clear` — 着せた物を外す。
- ニューロンを足す所は、今あるトラのゲームのごほうび（`lib/noah-tiger-reward.ts`・`components/noah-tiger-reward.ts`。コイン 1 枚 = 1 日の枠の 1%）を読んで、同じ道を使う（コイン 1 枚分・20 枚分）。その道に 1 日の上限がある時は、上限を守り、足せなかった分は足さない（返事に `granted` と `capped` を入れる）。
- たまご券を配る関数 `grantEggTickets(ownerId, count, reason)` を作る。配る入口は、運営だけ（今ある運営の見分け方 `NOAH_REVIEWER_USER_IDS` などを読んで同じにする）。利用者が自分で増やせる道は作らない。
- 切り替えの設定は `NOAH_CHARACTERS`。値が `on` の時だけ開く。既定は閉じている。閉じている時、`GET` は `{ open: false }` を返し、`POST` は 404。開くのは本人。

### 2.5 画面（1 か所だけ）

- 置く所は、今あるページの中（新しいページを作らない）。相棒が出ているアカウントのメニューかプロフィール（`components/noah-account-menu.tsx`・`components/noah-profile*.tsx`・`components/noah-companion-*.tsx` を読んで、相棒に一番近い所を選ぶ。選んだ理由を PR 本文に書く）。
- 出す物: (a) パズル。3 × 3 の箱。持っているピースは絵（絵が無い時は、番号つきの塗った箱）、持っていないピースは空の箱。「今日のピース」のボタン。残りの日数。(b) たまご。券の枚数。「かえす」のボタン。割合の表（開くと見える）。(c) 持っているキャラクターの一覧と、「相棒に着せる」のボタン。
- 設定が閉じている時は、何も出さない（HTML に 1 字も足さない）。
- 文は、今ある辞書の決まりに合わせて、6 つの言葉で足す。押す所は 44px 以上。色・字・間は、今ある変数と部品を使う。
- サーバーと試験が大きくなった時は、画面を次の PR に分けてよい。その時は、最初の PR の本文に「画面は次の PR」と書く。

## 3. 試験

- `tests/noah-egg.test.mjs`: 割合の合計が 1。`rand` の境目で、星が正しく変わる。`misses` が 29 で必ず ★3、出たら 0 に戻る。かぶりの判定。星に 1 体も無い時の分け直し。10 万回の決まった数列（乱数ではなく、0 から 1 を等間隔に割った数）で、星の数が割合と合う。
- `tests/noah-puzzle.test.mjs`: 14 日目までは 9 枚全部から。15 日目からは、持っていない物だけ。9 枚目でそろう。同じ日に 2 回引けない。期間が変わると、新しいパズル。毎日引くと、22 日目までに必ずそろう（1 日目に 1 枚、15〜22 日目に残りの最大 8 枚。かぶりが続く一番悪い場合で確かめる）。
- 入口の試験（今ある入口の試験の書き方に合わせる）: 閉じている時。券 0。かぶり。持っていない物を着せられない。記録の表を直せない（trigger）。
- migration の試験: 今ある決まり（`scripts/check-web-schema.mjs`・`npm run schema:check`・`npm run database:check`）が通る。表の数や migration の名前を並べている試験（例: `tests/noah-x-likes.test.mjs` の 28 行あたり）があれば、足した分だけ期待を直し、直した行を PR 本文に書く。試験は消さない。

## 4. する事（この順）

1. 頼まれた枝で作業する。`pwd` で場所を確かめる。`git fetch` して、main に新しい migration が入っていないか確かめてから、番号を決める。
2. 2.1・2.2 と、その試験。
3. 2.3。`npm run schema:check` と `npm run database:check`。
4. 2.4 と、その試験。
5. 2.5（または、次の PR に分ける）。
6. `npx tsc --noEmit -p .`、`npm run lint:product`、関係する試験。`npm run verify` の中で、自分の変更のせいで落ちる段が無い事。
7. `docs/services/noah-characters.md` を、`docs/structure/04-eve-noa-amc-sky.md` の §3 の書式で書く（合格条件: 割合の合計が 1・天井 30・パズルは 22 日以内・たまごからピースが出ない、を数で）。`docs/noah/README.md` に 1 行。
8. 年表の道具が main にあれば、点の状態を直して `npm run timeline:sync`。
9. `CHANGELOG.md` の先頭に 1 行。`codex/tasks/00-index.md` の 281 の行に ✅ と PR 番号。commit・push・PR。

## 5. 守る事

- commit の author は `noellesugar99 <noellesugar99@users.noreply.github.com>`。
- 設定 `NOAH_CHARACTERS` を開けない。本番の D1 に当てない。本物のお金を動かさない。円で払う道は、口だけで、閉じておく。
- たまごから、パズルのピースも、パズルのキャラクターも出さない。お金や券で、ピースを早く集める道を作らない。
- ほかの会社のキャラクターの名前・絵を入れない。
- 迷った所は、止まらずに、設計の考え方に近い方で進め、PR 本文の「自分で決めた事」に書く。

## 6. 終わったと言える条件

- 設定を開いた試験の場で、毎日 1 枚引けて、9 枚でキャラクターを持てる。券で、たまごをかえせる。持っている物を着せ替えられる。
- 割合の表が、入口と画面で見られる。
- 新しく落ちた試験が 0。消した試験が 0。migration は足すだけで、2 回流しても変わらない。
