// 外の権利元のキャラクターの許諾（W-noah-character-6。R-noah-character-06・13）と、受入 4・8・9（docs/precedents/rulings/noah-character.md の 8 章）。
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { createNoahCharacterApi } from '../lib/noah-character-api.ts';
import { NOAH_OWN_HOLDER, noahCharacterDrawable, noahCharacterListed, noahUnlicensedArt } from '../lib/noah-character-license.ts';
import { createNoahCharacterStore } from '../lib/noah-character-store.ts';
import { noahPuzzlePeriod } from '../lib/noah-puzzle.ts';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const catalog = JSON.parse(read('data/noah-characters.json'));
const migrations = ['0082_noah_characters', '0087_noah_forecast_prizes', '0103_noah_character_stored'].map((name) => read(`drizzle/${name}.sql`));
/** コードの中の説明（コメント）を除く。 */
const code = (path) => read(path).replace(/\/\*[\s\S]*?\*\//gu, '').replace(/(^|\s)\/\/.*$/gmu, '$1');
const base = 'https://noah.test';
// 2026-11-24 から 2026-12-24 の UTC 0 時までが、パズルの 1 つの期間。AT は、その 5 日目。
const AT = Date.UTC(2026, 10, 28, 3);

const own = (id, rarity = 1, track = 'egg') => ({ id, name: id, holder: NOAH_OWN_HOLDER, rarity, image: `/${id}.webp`, track });
const outside = (id, until, rarity = 1, track = 'egg') => ({ ...own(id, rarity, track), holder: 'outside-co', license: { record: 'LIC-1', until } });

function setup(t, { characters, puzzleOrder = ['own-puzzle'], at = AT, settings = {} }) {
  const sql = new DatabaseSync(':memory:');
  t.after(() => sql.close());
  for (const migration of migrations) sql.exec(migration);
  sql.exec('CREATE TABLE noah_connections(id TEXT PRIMARY KEY, owner_id TEXT, family_key TEXT)');
  const wrap = (query, args = []) => ({
    query, args, bind: (...values) => wrap(query, values),
    async first() { return sql.prepare(query).get(...args) ?? null; },
    async all() { return { results: sql.prepare(query).all(...args) }; },
    async run() { return { meta: { changes: Number(sql.prepare(query).run(...args).changes) } }; },
  });
  const db = {
    prepare: (query) => wrap(query),
    async batch(statements) {
      sql.exec('BEGIN');
      try {
        const results = statements.map((statement) => ({ meta: { changes: Number(sql.prepare(statement.query).run(...statement.args).changes) } }));
        sql.exec('COMMIT');
        return results;
      } catch (error) { sql.exec('ROLLBACK'); throw error; }
    },
  };
  const state = { at, rand: 0 };
  const all = [...characters, own('own-puzzle', 1, 'puzzle')];
  const api = createNoahCharacterApi({
    db, now: () => state.at, rand: () => state.rand, open: true, reviewers: [], puzzleOrder, characters: all,
    banners: [{ id: 'mixed', name: 'mixed', characters: all.map((character) => character.id) }],
    authenticate: async () => 'u1', grantNeurons: async () => ({ granted: 0 }), ...settings,
  });
  async function call(method, body, query = '') {
    const response = await api(new Request(`${base}/api/noah/characters${query}`, {
      method, headers: { origin: base, 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}),
    }));
    return { status: response.status, body: await response.json() };
  }
  const tickets = (count) => sql.prepare('INSERT INTO noah_egg_tickets VALUES(?,?,?)').run('u1', count, AT);
  const ticketsLeft = () => sql.prepare('SELECT tickets FROM noah_egg_tickets').get()?.tickets ?? 0;
  return { sql, db, state, call, tickets, ticketsLeft };
}
const sum = (rows) => rows.reduce((total, row) => total + row.rate, 0);

void test('受入 8: 許諾の記録の無い、外の権利元のキャラクターが 0 体', () => {
  assert.ok(catalog.characters.length > 0);
  assert.deepEqual(catalog.characters.filter((character) => !noahCharacterListed(character)).map((character) => character.id), [],
    '自社（avokado）でない物には、license.record（許諾の記録の番号）と license.until（YYYY-MM-DD）が要る');
});

const IMAGE_FILE = /\.(?:png|webp|jpe?g|svg|gif|avif|bmp|ico|heic|mp4|webm|mov)$/iu;
/** 場所の中の、全部のファイル（中のフォルダも）。 */
const filesIn = (path) => readdirSync(new URL(`../${path}/`, import.meta.url), { recursive: true, withFileTypes: true })
  .filter((entry) => !entry.isDirectory()).map((entry) => `${entry.parentPath.replace(/\/$/u, '')}/${entry.name}`.split(`/${path}/`).pop());

/** 文書の中の、絵の埋め込みと、絵のファイルへのリンクの行き先。行き先が読めない埋め込みも、そのまま返す。 */
function pictureRefs(text) {
  const refs = [];
  for (const [whole, target] of text.matchAll(/!\[[^\]]*\](?:\(\s*<?([^)\s>]*))?/gu)) refs.push(target || whole);
  for (const [whole] of text.matchAll(/<(?:img|image|picture|source|video|object|embed)\b[^>]*>/giu)) refs.push(/(?:src|href|data)\s*=\s*["']?([^"'\s>]+)/iu.exec(whole)?.[1] ?? whole);
  for (const [, inline, defined, attribute] of text.matchAll(/\]\(\s*<?([^)\s>]+)|^\s*\[[^\]]+\]:\s*<?([^\s>]+)|href\s*=\s*["']?([^"'\s>]+)/gimu)) {
    const target = inline ?? defined ?? attribute;
    if (IMAGE_FILE.test(target.replace(/[?#].*$/u, ''))) refs.push(target);
  }
  return [...new Set(refs)];
}
/** 下書き（path）が指す絵のうち、自社の絵だと確かめられない物。外の場所の絵は、全部ここに入る。 */
function strangePictures(path, text, characters) {
  const ownArt = new Set(characters.filter((character) => character.holder === NOAH_OWN_HOLDER).map((character) => `/public${character.image}`));
  return pictureRefs(text).filter((ref) => {
    let url;
    try { url = new URL(ref, `https://repo.invalid/${path}`); } catch { return true; }
    const file = decodeURI(url.pathname);
    return url.origin !== 'https://repo.invalid' || !(ownArt.has(file) || ownArt.has(`/public${file}`)
      || /^\/(?:public\/noah\/mascots\/(?:byakko|eve)-|design\/noah-mascot\/(?:byakko|eve)\/)/u.test(file));
  });
}

void test('R-13: キャラクターの絵の置き場所に、持ち主の分からない絵と、許諾の記録の無い外の絵が 0', () => {
  const places = [...new Set(catalog.characters.map((character) => character.image.replace(/\/[^/]+$/u, '')))];
  assert.ok(places.length > 0);
  const files = places.flatMap((place) => filesIn(`public${place}`).map((name) => `${place}/${name}`));
  assert.ok(files.length >= catalog.characters.length, '置き場所を読めている');
  assert.deepEqual(noahUnlicensedArt(files, catalog.characters), []);
});

void test('R-13: 偽の定義で、許諾の無い外の絵・持ち主の分からない絵があると落ちる', () => {
  const mine = own('own-1');
  const licensed = outside('ext-ok', '2099-01-01');
  const bare = { ...own('ext-none'), holder: 'outside-co' };
  assert.deepEqual(noahUnlicensedArt(['/own-1.webp', '/ext-ok.webp'], [mine, licensed]), []);
  assert.deepEqual(noahUnlicensedArt(['/own-1.webp', '/ext-none.webp'], [mine, bare]), ['/ext-none.webp']);
  assert.deepEqual(noahUnlicensedArt(['/own-1.webp'], [mine, bare]), ['/ext-none.webp'], 'ファイルが無くても、データが指していれば落とす');
  assert.deepEqual(noahUnlicensedArt(['/ext-ok.webp'], [{ ...licensed, license: { record: 'LIC-1' } }]), ['/ext-ok.webp'], '期限が無い');
  assert.deepEqual(noahUnlicensedArt(['/ext-ok.webp'], [{ ...licensed, license: { until: '2099-01-01' } }]), ['/ext-ok.webp'], '番号が無い');
  assert.deepEqual(noahUnlicensedArt(['/own-1.webp', '/sample.png', '/drafts/look-alike.svg'], [mine]), ['/sample.png', '/drafts/look-alike.svg']);
  assert.deepEqual(noahUnlicensedArt(['/own-1.webp'], [mine, { ...bare, image: mine.image }]), ['/own-1.webp'], '自社の絵と同じ道でも、外の物として載せたら落とす');
});

void test('R-13: 下書きの場所に、絵のファイルと、自社の物だと確かめられない絵が 0', () => {
  const place = 'docs/noah/drafts';
  const files = filesIn(place);
  assert.ok(files.includes('favorite-character-agent-20261211.md'));
  assert.deepEqual(files.filter((name) => IMAGE_FILE.test(name)), [], '下書きの場所に、絵のファイルを置かない');
  for (const name of files.filter((file) => /\.(?:md|mdx|html?)$/iu.test(file))) {
    assert.deepEqual(strangePictures(`${place}/${name}`, read(`${place}/${name}`), catalog.characters), [], name);
  }
});

void test('R-13: 下書きの検査は、外の絵のどの書き方も見つけ、自社の白虎とシルバの絵は通す', () => {
  const path = 'docs/noah/drafts/x.md';
  const strange = (text) => strangePictures(path, text, catalog.characters);
  for (const text of [
    '![見本](sample.png)', '![見本](<sample.png>)', '![見本](https://example.com/a)', '![見本][pic]', '<img src="sample.webp">', '<IMG alt=x src=sample.webp>',
    '<img\n  src="sample.webp">', '[見本](../assets/sample.jpg)', '[見本](https://example.com/a.PNG?w=1)', '[pic]: ./sample.svg', '<a href="sample.gif">見本</a>',
    '![見本](data:image/png;base64,AAAA)', '![見本](../../../public/noah/characters/outside-01.webp)', '![見本](https://example.com/noah/characters/byakko-01-pixel.webp)',
    '![見本](../../../public/noah/mascots/../cards/art.jpg)',
  ]) assert.equal(strange(text).length > 0, true, text);
  const mine = ['../../../public/noah/characters/byakko-01-pixel.webp', '/noah/characters/byakko-01-pixel.webp', '../../../public/noah/mascots/byakko-walk.png', '../../../design/noah-mascot/byakko/01-pixel.png'];
  for (const ref of mine) assert.deepEqual(strange(`![白虎](${ref})`), [], ref);
  for (const file of ['public/noah/mascots/byakko-walk.png', 'design/noah-mascot/byakko/01-pixel.png']) assert.ok(existsSync(new URL(`../${file}`, import.meta.url)), file);
  assert.deepEqual(strange('文だけ。[案内](https://example.com/guide.html) と `sample.png` という名前。'), []);
  // 外の持ち主の絵は、許諾を取った後でも、下書きには貼らない。
  const ext = { ...outside('ext-ok', '2099-01-01'), image: '/noah/characters/ext-ok.webp' };
  assert.equal(strangePictures(path, '![見本](/noah/characters/ext-ok.webp)', [ext]).length, 1);
});

void test('license: 番号か、形の正しい期限が無い外の物は、載せられず、引けない', () => {
  const held = (license) => ({ holder: 'outside-co', license });
  const bad = {
    'no license': undefined, 'null': null, 'no record': { until: '2099-01-01' }, 'empty record': { record: '', until: '2099-01-01' },
    'blank record': { record: '  ', until: '2099-01-01' }, 'number record': { record: 1, until: '2099-01-01' },
    'no date': { record: 'LIC-1' }, 'empty date': { record: 'LIC-1', until: '' }, 'slashes': { record: 'LIC-1', until: '2099/01/01' },
    'short date': { record: 'LIC-1', until: '2099-1-1' }, 'with time': { record: 'LIC-1', until: '2099-01-01T00:00:00Z' },
    'not a real day': { record: 'LIC-1', until: '2026-02-30' }, 'not a real month': { record: 'LIC-1', until: '2026-13-01' },
  };
  for (const [name, license] of Object.entries(bad)) {
    assert.equal(noahCharacterListed(held(license)), false, name);
    assert.equal(noahCharacterDrawable(held(license), 0), false, name);
  }
  assert.equal(noahCharacterListed(held({ record: 'LIC-1', until: '2028-02-29' })), true, 'a real leap day');
  assert.equal(noahCharacterListed({ holder: 'Avokado' }), false, 'a near spelling is not our own holder');
  assert.equal(noahCharacterListed({ holder: NOAH_OWN_HOLDER }), true);
});

void test('license: 期限の日の終わり（UTC）までは引ける。過ぎたら引けない。載せたままにはできる', () => {
  const character = outside('x', '2026-11-30');
  assert.equal(noahCharacterDrawable(character, Date.UTC(2026, 10, 30, 0)), true);
  assert.equal(noahCharacterDrawable(character, Date.UTC(2026, 11, 1) - 1), true);
  assert.equal(noahCharacterDrawable(character, Date.UTC(2026, 11, 1)), false);
  assert.equal(noahCharacterListed(character), true);
  assert.equal(noahCharacterDrawable({ holder: NOAH_OWN_HOLDER }, Number.MAX_SAFE_INTEGER), true);
});

void test('入口: 期限が切れた外の物は、たまごからも割合の表からも消え、割合は 100% のまま（受入 4）', async (t) => {
  // ★3 は外の物だけ。期限が切れると、★3 が 1 体も無くなる。
  const f = setup(t, { characters: [own('own-1'), own('own-2', 2), outside('ext-1', '2026-11-30'), outside('ext-3', '2026-11-30', 3)] });
  f.tickets(200);
  const check = async (expected) => {
    const odds = (await f.call('GET')).body.odds[0];
    assert.deepEqual(odds.characters.map((row) => row.characterId).sort(), expected);
    assert.ok(Math.abs(sum(odds.characters) - 1) < 1e-12);
    assert.ok(Math.abs(sum(odds.rarities) - 1) < 1e-12);
    const drawn = new Set();
    for (let i = 0; i < 100; i++) {
      f.state.rand = i / 100;
      const draw = await f.call('POST', { action: 'egg.draw' });
      assert.equal(draw.status, 200);
      drawn.add(draw.body.characterId);
    }
    assert.deepEqual([...drawn].sort((a, b) => a.localeCompare(b)), expected, '出た物と、割合の表の物が同じ');
  };
  f.state.at = Date.UTC(2026, 11, 1) - 1;
  await check(['ext-1', 'ext-3', 'own-1', 'own-2']);
  f.state.at = Date.UTC(2026, 11, 1);
  await check(['own-1', 'own-2']);
});

void test('受入 4: 今のたまごの割合は、足すと 100%', async (t) => {
  const { body } = await setup(t, { characters: catalog.characters }).call('GET');
  for (const odds of body.odds) {
    assert.ok(Math.abs(sum(odds.characters) - 1) < 1e-12);
    assert.ok(Math.abs(sum(odds.rarities) - 1) < 1e-12);
  }
});

void test('入口: 許諾の記録が無い外の物は、一覧にも、たまごにも出ない', async (t) => {
  const f = setup(t, { characters: [own('own-1'), { ...own('ext-none'), holder: 'outside-co' }] });
  const { body } = await f.call('GET');
  assert.deepEqual(body.characters.map((character) => character.id), ['own-1', 'own-puzzle']);
  assert.deepEqual(body.odds[0].characters.map((row) => row.characterId), ['own-1']);
});

void test('入口: 期限が切れても、もう持っている人の持ち物と着せた姿は消えない', async (t) => {
  const f = setup(t, { characters: [own('own-2', 2), outside('ext-1', '2026-11-30')] });
  f.tickets(1);
  f.state.rand = 0.99;
  assert.equal((await f.call('POST', { action: 'egg.draw' })).body.characterId, 'ext-1');
  assert.equal((await f.call('POST', { action: 'wear', slot: 'companion', characterId: 'ext-1' })).status, 200);
  f.state.at = Date.UTC(2026, 11, 5);
  const { body } = await f.call('GET');
  assert.equal(body.characters.find((character) => character.id === 'ext-1').owned, true);
  assert.equal(body.worn.companion, 'ext-1');
  assert.equal((await f.call('GET', null, '?view=worn')).body.worn.companion.id, 'ext-1');
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_character_items').get().n, 1);
});

void test('入口: たまごの物が全部期限切れなら、引けず、券は減らない', async (t) => {
  const f = setup(t, { characters: [outside('ext-1', '2026-11-01')] });
  f.tickets(1);
  assert.equal((await f.call('GET')).status, 200);
  assert.notEqual((await f.call('POST', { action: 'egg.draw' })).status, 200);
  assert.equal(f.ticketsLeft(), 1);
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_egg_draws').get().n, 0);
});

void test('パズル: 期間の終わりまで許諾が続く物だけが選ばれ、途中で変わらない', async (t) => {
  const period = noahPuzzlePeriod(AT);
  assert.equal(period.endsAt, Date.UTC(2026, 11, 24));
  // この期間に、外の物の番が来る並び。
  const puzzleOrder = period.index % 2 === 0 ? ['ext-puzzle', 'own-puzzle'] : ['own-puzzle', 'ext-puzzle'];
  for (const [until, expected] of [['2026-12-10', 'own-puzzle'], ['2026-12-22', 'own-puzzle'], ['2026-12-23', 'ext-puzzle']]) {
    const f = setup(t, { characters: [own('own-1'), outside('ext-puzzle', until, 1, 'puzzle')], puzzleOrder });
    for (let at = period.startsAt; at < period.endsAt; at += 86_400_000) {
      f.state.at = at;
      assert.equal((await f.call('GET')).body.puzzle.characterId, expected, `${until} ${new Date(at).toISOString()}`);
    }
    f.state.at = period.endsAt - 1;
    assert.equal((await f.call('POST', { action: 'puzzle.draw' })).body.characterId, expected);
  }
});

void test('パズル: 引ける物が 1 つも無い期間でも、着せた姿は読めて、今日のピースは無い', async (t) => {
  const f = setup(t, { characters: [own('own-1'), outside('ext-puzzle', '2026-11-30', 1, 'puzzle')], puzzleOrder: ['ext-puzzle'] });
  f.tickets(1);
  assert.equal((await f.call('POST', { action: 'egg.draw' })).body.characterId, 'own-1');
  assert.equal((await f.call('POST', { action: 'wear', slot: 'companion', characterId: 'own-1' })).status, 200);
  assert.deepEqual(await f.call('GET', null, '?view=worn'), { status: 200, body: {
    open: true, worn: { companion: { id: 'own-1', name: 'own-1', image: '/own-1.webp', holder: NOAH_OWN_HOLDER } }, canDrawToday: false,
  } });
  assert.equal((await f.call('POST', { action: 'puzzle.draw' })).status, 503);
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_puzzle_progress').get().n, 0);
});

void test('受入 9: キャラクターの代に、会社の取り分の行が無い', async (t) => {
  const f = setup(t, { characters: [own('own-1')] });
  const share = /share|fee|commission|margin|revenue|payout|split|company/iu;
  const tables = f.sql.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND (name LIKE 'noah_character%' OR name LIKE 'noah_egg%' OR name LIKE 'noah_puzzle%')").all().map((row) => row.name);
  assert.ok(tables.includes('noah_egg_draws'));
  for (const table of tables) {
    for (const column of f.sql.prepare(`SELECT name FROM pragma_table_info('${String(table)}')`).all()) assert.doesNotMatch(String(column.name), share, `${String(table)}.${String(column.name)}`);
  }
  for (const item of [...catalog.characters, ...catalog.banners]) for (const key of Object.keys(item)) assert.doesNotMatch(key, share, `${item.id}.${key}`);
  // 書き込む先は、キャラクターの表だけ（帳簿・Wallet の表に、行を作らない）。
  for (const path of ['lib/noah-character-store.ts', 'lib/noah-character-api.ts']) {
    const written = [...code(path).matchAll(/(?:INSERT(?:\s+OR\s+\w+)?\s+INTO|(?<!DO )UPDATE(?!\s+SET)|DELETE\s+FROM)\s+(\w+)/gu)].map(([, table]) => table);
    if (path.endsWith('store.ts')) assert.ok(written.includes('noah_egg_draws'), '書き込む先を読めている');
    for (const table of written) assert.ok(tables.includes(table), `${path}: ${table}`);
  }
});

void test('受入 9: 円でたまごを買う道は、閉じている', async (t) => {
  for (const path of ['lib/noah-character-api.ts', 'lib/noah-character-store.ts', 'lib/noah-character-server.ts']) {
    assert.doesNotMatch(code(path), /\byen\b|\bJPY\b|stripe|checkout/iu, path);
  }
  const f = setup(t, { characters: [own('own-1')] });
  const paid = { paid_with: 'yen', paidWith: 'yen', price_minor: 300, priceMinor: 300 };
  for (const action of ['egg.buy', 'egg.purchase', 'egg.draw.yen', 'tickets.buy', 'tickets.purchase', 'buy', 'purchase']) {
    assert.deepEqual(await f.call('POST', { action, ...paid }), { status: 400, body: { error: 'invalid_action' } }, action);
  }
  // 券が無い時に、円で払うと書いても引けない。
  assert.deepEqual(await f.call('POST', { action: 'egg.draw', ...paid }), { status: 409, body: { error: 'no_tickets' } });
  f.tickets(1);
  assert.equal((await f.call('POST', { action: 'egg.draw', ...paid })).status, 200);
  assert.deepEqual(f.sql.prepare('SELECT paid_with,price_minor FROM noah_egg_draws').all().map((row) => ({ ...row })), [{ paid_with: 'ticket', price_minor: 0 }]);
});

void test('円でたまごを買う道は、設定・送り方に関係なく閉じている（R-noah-character-08・12）', async (t) => {
  const wants = [
    { paid_with: 'yen' }, { paidWith: 'yen' }, { paid_with: 'YEN', price_minor: 300 }, { currency: 'JPY', amount: 300 }, { payment: { paid_with: 'yen', price_minor: 300 } },
  ];
  // 開ける設定に見える物を渡しても、開かない。
  for (const settings of [{}, { yen: true, yenOpen: true, paidWith: 'yen', paid_with: 'yen', priceMinor: 300, NOAH_EGG_YEN: 'on' }]) {
    const f = setup(t, { characters: [own('own-1')], settings });
    for (const want of wants) {
      assert.deepEqual(await f.call('POST', { action: 'egg.draw', ...want }, '?paid_with=yen'), { status: 409, body: { error: 'no_tickets' } }, JSON.stringify(want));
    }
    assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_egg_draws').get().n, 0);
    // 書く所（store）に円を直に渡しても、券が無ければ書かず、券があれば「券で 0 円」と書く。
    const store = createNoahCharacterStore(f.db);
    const draw = { owner: 'u1', banner: 'mixed', characterId: 'own-1', rarity: 1, duplicate: false, missesBefore: 0, nextMisses: 1, now: AT, paidWith: 'yen', paid_with: 'yen', priceMinor: 300, price_minor: 300 };
    assert.equal(await store.hatchEgg({ id: 'd1', ...draw }), false);
    f.tickets(1);
    assert.equal(await store.hatchEgg({ id: 'd2', ...draw }), true);
    assert.equal(f.ticketsLeft(), 0);
    assert.deepEqual(f.sql.prepare('SELECT id,paid_with,price_minor FROM noah_egg_draws').all().map((row) => ({ ...row })), [{ id: 'd2', paid_with: 'ticket', price_minor: 0 }]);
  }
  // 引いた記録を書く所は、1 つだけ（別の入口から、円の行を書けない）。
  const writers = ['lib', 'app'].flatMap((place) => filesIn(place).filter((name) => /\.(?:ts|tsx|mjs|js)$/u.test(name)).map((name) => `${place}/${name}`))
    .filter((path) => /INTO\s+noah_egg_draws/iu.test(read(path)));
  assert.deepEqual(writers, ['lib/noah-character-store.ts']);
});
