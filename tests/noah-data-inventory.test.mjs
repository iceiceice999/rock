// Eye の「データ」の欄と、集めているデータの台帳（R-noah-eye-14・W-noah-eye-7）の試験。偽の R2 と、手元の記憶の中の D1 だけで確かめる。
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import { d1 } from './fixtures/noah/sns.mjs';
import { NOAH_DATA_FEW, NOAH_DATA_INVENTORY, loadNoahDataView, noahDataMissing, noahDataView } from '../lib/noah-data-inventory.ts';
import { noahHomeSignalKey } from '../lib/noah-home-signals.ts';
import { closedNoahEye, createNoahEyeService } from '../lib/noah-eye-api.ts';
import { drawEyeData, eyeDataLines } from '../lib/eye/data-panel.ts';

const NOW = Date.UTC(2026, 11, 25, 5, 0, 0); // 日本の 14 時
const ROOT = new URL('../', import.meta.url), source = path => readFileSync(new URL(path, ROOT), 'utf8');
const row = (rows, id) => rows.find(item => item.id === id);
function bucket(files) {
  const object = key => key in files ? { uploaded: new Date(NOW), text: async () => typeof files[key] === 'string' ? files[key] : JSON.stringify(files[key]) } : null;
  return { get: async key => object(key), head: async key => object(key) };
}
const people = (n, extra = {}) => Array.from({ length: n }, (_, i) => ({ person: `secret-person-${i}`, want: 'secret-want', routeKey: 'secret-route', accepted: true, at: NOW - i, ...extra }));

void test('台帳: 全部の行に 7 つの項目があり、最初の 4 つの仕組みが入っている', () => {
  for (const item of NOAH_DATA_INVENTORY) {
    assert.deepEqual(Object.keys(item).sort(), ['consent', 'expires', 'id', 'item', 'places', 'purpose', 'source']);
    for (const key of ['id', 'source', 'item', 'purpose', 'expires']) assert.ok(item[key].trim(), `${item.id}.${key}`);
    assert.equal(typeof item.consent, 'boolean');
    assert.ok(item.places.length > 0);
    for (const place of item.places) assert.ok(['R2', 'D1'].includes(place.store) && place.name);
  }
  assert.equal(new Set(NOAH_DATA_INVENTORY.map(item => item.id)).size, NOAH_DATA_INVENTORY.length);
  assert.deepEqual([...new Set(NOAH_DATA_INVENTORY.map(item => item.source))], ['ホームの数', '収益 Agent', '困りごとの台帳', '集めた Agent の一覧']);
});

void test('出す形: 5 より少ない件数・人数は「少ない」。数えていない物は null。余計な項目は写さない', () => {
  const at = (measure) => row(noahDataView({ 'pain-records': measure }), 'pain-records');
  assert.equal(NOAH_DATA_FEW, 5);
  for (const count of [0, 1, 4]) assert.equal(at({ count, last: NOW }).count, 'few');
  assert.equal(at({ count: 5, last: NOW }).count, 5);
  assert.equal(at({ count: 100, people: 4, last: NOW }).count, 'few', '件数が多くても、人が 4 人なら少ない');
  assert.equal(at({ count: 100, people: 5, last: NOW }).count, 100);
  assert.equal(at({ count: 5, last: NOW }).last, '2026-12-25 14:00');
  for (const bad of [null, undefined, { count: null, last: null }, { count: Number.NaN, last: null }, { count: -1, last: null }, { count: 9, people: 'x', last: null }]) assert.equal(at(bad).count, null);
  assert.equal(at({ count: 9, last: 'secret-text' }).last, null);
  const all = noahDataView({ 'pain-records': { count: 9, last: NOW, person: 'secret-person', body: 'secret-body', query: 'secret-query' } });
  assert.equal(all.length, NOAH_DATA_INVENTORY.length, '台帳の全部の行が出る');
  assert.doesNotMatch(JSON.stringify(all), /secret/);
  for (const item of all) assert.deepEqual(Object.keys(item).sort(), ['consent', 'count', 'expires', 'id', 'item', 'last', 'places', 'purpose', 'source']);
});

void test('数える: 今ある置き場所から件数と最後の時刻だけを出し、人の番号・本文・検索した言葉は 0', async () => {
  const rows = await loadNoahDataView({ now: NOW, db: null, bucket: bucket({
    [noahHomeSignalKey('2026-12-25')]: { homeOpen: 3, homeCard: 1, search: 0, searchZero: 0, zeroTopics: {}, query: 'secret-query' },
    [noahHomeSignalKey('2026-12-24')]: { homeOpen: 7, homeCard: 1, search: 8, searchZero: 2, zeroTopics: {} },
    'noah/pain-ledger/v1.json': { records: people(6) },
    'noah/collection/v1/github.json': { collectedAt: NOW - 60_000, items: Array.from({ length: 12 }, () => ({ name: 'secret-name', author: 'secret-author' })) },
    'noah-private/eve-revenue/v1/operation': { key: 'k', body: 'secret-body' },
  }) });
  assert.deepEqual([row(rows, 'home-open').count, row(rows, 'home-open').last], [10, '2026-12-25']);
  assert.deepEqual([row(rows, 'home-card').count, row(rows, 'home-card').last], ['few', '2026-12-25']);
  assert.deepEqual([row(rows, 'home-search').count, row(rows, 'home-search').last], [8, '2026-12-24']);
  assert.equal(row(rows, 'home-search-zero').count, 'few');
  assert.deepEqual([row(rows, 'pain-records').count, row(rows, 'pain-records').last], [6, '2026-12-25 14:00']);
  assert.deepEqual([row(rows, 'collected-agents').count, row(rows, 'collected-agents').last], [12, '2026-12-25 13:59']);
  assert.deepEqual([row(rows, 'revenue-operation').count, row(rows, 'revenue-operation').last], [null, '2026-12-25 14:00'], '暗号の中は開かない');
  assert.doesNotMatch(JSON.stringify(rows), /secret/);
});

void test('困りごとの台帳: D1 に行があれば D1、表が無い・空の時は R2。足し合わせない', async t => {
  const sql = new DatabaseSync(':memory:'); t.after(() => sql.close());
  const { db } = d1(sql), r2 = bucket({ 'noah/pain-ledger/v1.json': { records: people(6) } });
  const pain = async () => row(await loadNoahDataView({ now: NOW, db, bucket: r2 }), 'pain-records');
  assert.equal((await pain()).count, 6);
  sql.exec('CREATE TABLE noah_pain_records (person TEXT, want TEXT, route_key TEXT, day TEXT, accepted INTEGER, evidence TEXT, expected_minor INTEGER, at INTEGER, open_consent_version TEXT)');
  assert.equal((await pain()).count, 6);
  const insert = sql.prepare("INSERT INTO noah_pain_records (person, want, route_key, day, at) VALUES (?, 'w', ?, 'd', ?)");
  for (let i = 0; i < 9; i++) insert.run(`p${i % 4}`, `r${i}`, NOW + i);
  assert.equal((await pain()).count, 'few', '9 件でも 4 人');
  insert.run('p9', 'r9', NOW);
  assert.equal((await pain()).count, 10);
  const failing = { prepare: () => ({ first: async () => { throw new Error('D1 is busy'); } }) };
  assert.equal(row(await loadNoahDataView({ now: NOW, db: failing, bucket: r2 }), 'pain-records').count, null, 'D1 が読めない時に、R2 の古い数を出さない');
});

void test('読めない・壊れた物があっても、全部の行を出し、数を作らない', async () => {
  const broken = { get: async () => { throw new Error('R2'); }, head: async () => { throw new Error('R2'); } };
  for (const from of [{ bucket: null, db: null }, { bucket: broken, db: null }, { bucket: bucket({ 'noah/pain-ledger/v1.json': '{', 'noah/collection/v1/x.json': 'null' }) }]) {
    const rows = await loadNoahDataView({ now: NOW, ...from });
    assert.equal(rows.length, NOAH_DATA_INVENTORY.length);
    for (const id of ['pain-records', 'collected-agents', 'revenue-operation']) assert.equal(row(rows, id).count, null);
  }
});

/**
 * 台帳を作る前からある R2 の置き場所（まだ台帳に入れていない。2026-12-25）。
 * 新しい置き場所は、ここではなく lib/noah-data-inventory.ts に足す。
 */
const BEFORE = [
  'eve/need-requests/', 'noah-external/v1/', 'noah-private/inbox/', 'noah-private/profile-handle/', 'noah-private/profile-link/', 'noah-private/profile-share/',
  'noah-private/v1/', 'noah-public-activity/v1/', 'noah-seal/v1/', 'noah/covers/', 'noah/drafts/', 'noah/pin-review/', 'noah/private/', 'noah/releases/',
];
/** コードにある R2 の鍵の頭（「noah…/名前/」「eve…/名前/」で始まる文字。鍵の版などは、その後ろ）。 */
const r2Places = text => [...text.matchAll(/['"`]((?:noah|eve)[a-z-]*\/[a-z0-9-]+\/)([^'"`$\s]*)/gu)].map(([, head, rest]) => ({ store: 'R2', name: head + rest }));
/** 台帳の 4 つの仕組みの名前で始まる D1 の表。 */
const d1Places = text => [...text.matchAll(/sqliteTable\(\s*['"]((?:noah_pain_|noah_home_signal|noah_collect|eve_revenue)[a-z0-9_]*)['"]/gu)].map(([, name]) => ({ store: 'D1', name }));
const unlisted = places => noahDataMissing(places).filter(place => !(place.store === 'R2' && BEFORE.some(name => place.name.startsWith(name))));

void test('置き場所の一覧と台帳: 台帳に無い置き場所が増えたら気づく', () => {
  const files = ['lib', 'app/api'].flatMap(dir => readdirSync(new URL(dir, ROOT), { recursive: true }).filter(name => /\.tsx?$/u.test(name)).map(name => `${dir}/${name}`));
  const found = files.filter(file => file !== 'lib/noah-data-inventory.ts').flatMap(file => r2Places(source(file)));
  for (const name of ['noah/home-signals/', 'noah/collection/', 'noah-private/eve-revenue/']) assert.ok(found.some(place => place.name.startsWith(name)), `読み取り方が ${name} を見つける`);
  assert.deepEqual(unlisted([...found, ...d1Places(source('db/schema.ts'))]), [], 'lib/noah-data-inventory.ts の台帳に 1 行足してください');
  // 気づける事そのもの
  assert.deepEqual(unlisted(r2Places("put(`noah/voice-notes/v1/${id}.json`)")), [{ store: 'R2', name: 'noah/voice-notes/v1/' }]);
  assert.deepEqual(unlisted(d1Places("sqliteTable('noah_pain_records', {}) sqliteTable(\n  'noah_pain_notes', {})")), [{ store: 'D1', name: 'noah_pain_notes' }]);
});

void test('運営者だけ: 運営者には行、鍵を持つ人・だれでもない人・閉じている時は、数える前に断る', async () => {
  let signedIn = null, counted = 0;
  const store = new Proxy({}, { get() { throw new Error('store'); } });
  const deps = { open: true, store, owner: async () => signedIn, data: async () => { counted++; return noahDataView({}); } };
  const call = (service, headers = {}) => service.handle(new Request('https://noah.test/api/noah/eye?data=1', { headers }));
  for (const headers of [{}, { 'X-Noah-Eye-Key': 'ek1.' + 'k'.repeat(43) }]) assert.equal((await call(createNoahEyeService(deps), headers)).status, 404);
  assert.equal('rows' in await (await call(closedNoahEye())).json(), false);
  assert.equal('rows' in await (await call(createNoahEyeService({ ...deps, open: false }))).json(), false);
  assert.equal(counted, 0);
  signedIn = { owner: 'secret-owner', name: 'secret-name' };
  const response = await call(createNoahEyeService(deps)), body = await response.json();
  assert.equal(response.status, 200);
  assert.match(response.headers.get('cache-control'), /private, no-store/);
  assert.equal(body.rows.length, NOAH_DATA_INVENTORY.length);
  assert.doesNotMatch(JSON.stringify(body), /secret/);
});

/** 欄を描くのに要る所だけの、偽の要素。 */
function pane() {
  const make = () => ({ kids: [], text: '', className: '', setAttribute() {}, appendChild(kid) { this.kids.push(kid); }, get textContent() { return this.text + this.kids.map(kid => kid.textContent).join('\n'); }, set textContent(value) { this.text = value; this.kids = []; } });
  const node = make(); node.ownerDocument = { createElement: make }; return node;
}

void test('欄: 台帳の全部の行を描く。運営者でなくなった後に届いた行は描かない。読めない時はそう出す', async () => {
  const node = pane(), rows = noahDataView({ 'home-open': { count: 1234, last: '2026-12-25' }, 'home-card': { count: 2, last: null } });
  await drawEyeData(node, () => true, async () => rows);
  for (const item of NOAH_DATA_INVENTORY) for (const text of [item.source, item.item, item.purpose, item.expires, item.places[0].name]) assert.ok(node.textContent.includes(text), text);
  assert.match(eyeDataLines(rows[0])[0], /^1,234 件・最後に入った時: 2026-12-25$/);
  assert.match(eyeDataLines(rows[1])[0], /^少ない・/);
  assert.match(eyeDataLines(rows[2])[0], /^まだ数えていません・/);
  const late = pane(); await drawEyeData(late, () => false, async () => rows);
  assert.doesNotMatch(late.textContent, /ホームの数/);
  const failed = pane(); await drawEyeData(failed, () => true, async () => null);
  assert.match(failed.textContent, /読めませんでした/);
});

void test('Eye の本体: panel の並びに「データ」があり、最初は隠れていて、出すのは運営者の時だけ', () => {
  const kit = source('lib/eye/kit.ts');
  assert.match(kit, /el\('button', '', 'データ'\)/);
  assert.match(kit, /dataTab\.dataset\.tab = 'dat'; dataTab\.hidden = true/);
  assert.match(kit, /\$\('\[data-tab="key"\]'\)\.before\(dataTab\)/);
  assert.match(kit, /function showDataTab\(\) \{ dataTab\.hidden = role !== 'owner'/);
  assert.match(kit, /dataPane\.hidden = tab !== 'dat' \|\| role !== 'owner'/);
  assert.match(kit.slice(kit.indexOf('function panel(tab: string)'), kit.indexOf('const closePanel')), /showData\(tab, !same\)/);
  // 台帳の中身は、ブラウザへ配る file に入れない（型だけを読む）。
  assert.doesNotMatch(source('lib/eye/data-panel.ts'), /^import (?!type)/mu);
});
