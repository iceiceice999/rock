// 2 つの Agent を合わせて 1 つ生む（W-noah-gene-3。R-noah-gene-02・03）。受入の条件は docs/precedents/rulings/noah-gene.md の 8 章の 2・3。
// 式は lib/noah-gene.ts、親を引く所は lib/noah-gene-parents.ts、保存は lib/noah-gene-store.ts、入口は lib/noah-gene-api.ts、表は drizzle/0103。
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { entry, fixture, markListed, NOW, page } from './fixtures/noah/intake.mjs';
import { createNoahDraftApi } from '../lib/noah-drafts.ts';
import { NOAH_DRAFT_STORAGE } from '../lib/noah-draft-storage.ts';
import { parseEveChatReply } from '../lib/eve-chat.ts';
import { NOAH_GENE_BLOCKED, NOAH_GENE_COUNT, NOAH_GENE_SAME, noahGeneBirthOf, noahGeneDesign, noahGeneLicenseScope, noahGeneManifestId, noahGeneMergeOpen } from '../lib/noah-gene.ts';
import { createNoahGeneApi } from '../lib/noah-gene-api.ts';
import { createNoahGeneParents, noahGenePersonalKey } from '../lib/noah-gene-parents.ts';
import { createNoahGeneStore, NOAH_GENE_BUSY, NOAH_GENE_FULL, NOAH_GENE_KIN, NOAH_GENE_LEASE_MS, NOAH_GENE_REUSED, noahGeneBirthParents, noahGeneParentSource } from '../lib/noah-gene-store.ts';
import { noahAgentParentsRecord } from '../lib/noah-lineage-creators.ts';
import { ownerScopeFor } from '../lib/owner-intent.ts';
import { personalAgents } from '../lib/noah-personal-agents.ts';

const read = (name) => readFileSync(new URL(`../drizzle/${name}`, import.meta.url), 'utf8');
const BIRTHS = read('0103_noah_gene_births.sql');
const ORIGIN = 'https://noah.example';
const LISTED = (i) => `mcp-registry:test.provider/agent-${i}`;
const combination = (id, change = {}) => ({ id, version: 1, title: `組み合わせ ${id}`, steps: [
  { id: 's1', label: `${id} を調べる`, kind: 'auto', flow: { inputs: [], outputs: [`${id} の表`] } },
  { id: 's2', label: `${id} に登録する`, kind: 'human' },
], exit: { material: `${id} の成果` }, ...change });

async function world(t, { births = true, parents = true, combinations = [], open = true } = {}) {
  const f = fixture(t, async () => page([entry(1), entry(2), entry(3)]));
  await f.store.sync();
  for (const i of [1, 2, 3]) markListed(f, i, 2);
  const have = (name) => !!f.sql.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);
  if (!have('noah_agent_drafts')) f.sql.exec(read('0035_noah_agent_drafts.sql'));
  if (!f.sql.prepare("SELECT 1 FROM pragma_table_info('noah_agent_drafts') WHERE name='purged_at'").get()) f.sql.exec(read('0040_noah_draft_storage.sql'));
  if (!have('sky_tool_packages')) f.sql.exec(/CREATE TABLE IF NOT EXISTS `sky_tool_packages` \([^;]+\);/u.exec(read('0021_sites_schema_convergence.sql'))[0]);
  if (parents) f.sql.exec(read('0085_noah_agent_parents.sql'));
  if (births) f.sql.exec(BIRTHS);
  const store = () => createNoahGeneStore({ db: f.db, now: f.time, combinations: () => combinations });
  const touched = [];
  const api = createNoahGeneApi({ open,
    authenticate: async (request) => { touched.push('auth'); const owner = request.headers.get('test-owner'); if (!owner) throw Error('UNAUTHORIZED'); return owner; },
    parents: () => { touched.push('parents'); return createNoahGeneParents({ db: f.db, combinations: () => combinations }); },
    store: () => { touched.push('store'); return store(); } });
  const get = async (query, owner = 'alice') => {
    const response = await api(new Request(`${ORIGIN}/api/noah/gene?${new URLSearchParams(query)}`, { headers: owner ? { 'test-owner': owner } : {} }));
    return { status: response.status, body: await response.json() };
  };
  const post = async (body, { owner = 'alice', headers = {} } = {}) => {
    const response = await api(new Request(`${ORIGIN}/api/noah/gene`, { method: 'POST', body: JSON.stringify(body),
      headers: { ...(owner ? { 'test-owner': owner, 'X-Rock-Owner-Scope': await ownerScopeFor(owner) } : {}), origin: ORIGIN, 'content-type': 'application/json', ...headers } }));
    return { status: response.status, body: await response.json() };
  };
  const give = (parents_, birthId = randomUUID(), options) => post({ birthId, parents: parents_, confirm: true }, options);
  const tool = (id, license, change = {}) => {
    const { user = 'bob', status = 'published_declared', version = '1.0.0', at = 1 } = change;
    f.sql.prepare('INSERT INTO sky_tool_packages VALUES (?,?,?,?,?,?,?,?,?,?)').run(`${id}@${version}`, id, version, user, JSON.stringify({ id, version, name: `道具 ${id}`, summary: `秘伝の説明 ${id}`,
      source: { kind: 'inline_code', license }, llm: { purpose: `秘伝の手順 ${id}` }, verification: { successCondition: `秘伝の合格 ${id}` } }), 'a'.repeat(64), status, at, at, status === 'submitted' ? null : at);
    return id;
  };
  const personal = async (owner, name) => {
    const agents = personalAgents(f.db), id = randomUUID();
    await agents.create(owner, agents.record(id, { name, summary: `${name}の説明`, input: `${name}の入力`, outcome: `${name}の成果`, acceptance: `${name}の合格`,
      steps: [1, 2, 3].map((n) => ({ role: `${name}の工程${n}`, output: `${name}の出力${n}` })) }, name), 32);
    return noahGenePersonalKey(id);
  };
  const rows = (table) => f.sql.prepare(`SELECT * FROM ${table}`).all().map((row) => ({ ...row }));
  return { ...f, get, post, give, tool, personal, rows, store, touched };
}

void test('two Agents give birth to one design draft with both parents on record, and the parents stay as they were', async (t) => {
  const w = await world(t), a = await w.personal('alice', '要約係'), b = w.tool('open-tool', 'MIT');
  const before = JSON.stringify([w.rows('work_jobs'), w.rows('sky_tool_packages'), w.rows('noah_intake_families')]);
  const preview = await w.get({ a, b });
  assert.equal(preview.status, 200);
  assert.equal(preview.body.preview.name, '要約係 × 道具 open-tool');
  assert.ok(preview.body.preview.parents.every((parent) => parent.units.length >= 1));
  assert.deepEqual([w.rows('noah_gene_births'), w.rows('noah_agent_drafts')], [[], []], 'the preview saves nothing');

  const birthId = randomUUID(), born = await w.give([a, b], birthId);
  assert.equal(born.status, 201, JSON.stringify(born.body));
  assert.deepEqual(born.body.birth.parents.map((parent) => parent.key), [a, b]);
  assert.equal(born.body.birth.href, `/noah/engineering?step=create&draft=${birthId}#engineering-work`);
  const drafts = w.rows('noah_agent_drafts');
  assert.deepEqual([drafts.length, drafts[0].id, drafts[0].owner_id], [1, birthId, 'alice']);
  const content = JSON.parse(drafts[0].content);
  assert.equal(noahGeneBirthOf(content.manifest.id), birthId);
  for (const word of ['要約係の工程1', '秘伝の手順 open-tool']) assert.ok(content.manifest.guideMarkdown.includes(word), word);
  assert.deepEqual([content.code, content.rights], ['', false], 'no code is copied');
  assert.equal(JSON.stringify([w.rows('work_jobs'), w.rows('sky_tool_packages'), w.rows('noah_intake_families')]), before);

  // 今ある下書きの入口が、そのまま開ける（Eve の設計を下書きに保存した時と同じ形）。
  const api = createNoahDraftApi({ authenticate: async () => 'alice', db: w.db });
  assert.equal((await api.get(new Request(`${ORIGIN}/api/noah/drafts/${birthId}`), birthId)).status, 200);
  assert.equal((await createNoahDraftApi({ authenticate: async () => 'bob', db: w.db }).get(new Request(`${ORIGIN}/x`), birthId)).status, 404);

  // 公開の時に渡す親: 2 つ、血の割合は合わせて 1、作者は記録から分かる物。
  const found = await noahGeneBirthParents(w.db, 'alice', { manifestId: noahGeneManifestId(birthId) });
  assert.deepEqual(found.parents.map(({ familyKey, ownerId, private: hidden }) => [familyKey, ownerId, hidden]), [[a, 'alice', true], [b, 'bob', false]]);
  assert.equal(found.parents.reduce((sum, { weight }) => sum + weight.num / weight.den, 0), 1);
  assert.equal(await noahGeneBirthParents(w.db, 'bob', { manifestId: noahGeneManifestId(birthId) }), null, 'another person cannot claim the birth');
  assert.equal(await noahGeneBirthParents(w.db, 'alice', { manifestId: 'my-agent' }), null);
  // 識別名を直しても、登録した元の下書きからたどれる。親子の行は、何回書いても 2 行。
  const upload = randomUUID();
  w.sql.prepare('UPDATE noah_agent_drafts SET registered_upload_id=? WHERE id=?').run(upload, birthId);
  const parents = await noahGeneParentSource({ db: w.db, ownerId: 'alice', manifest: { source: { artifact: { uploadId: upload } } } });
  for (let i = 0; i < 2; i += 1) await noahAgentParentsRecord(w.db, { familyKey: 'child-tool', parents, at: NOW });
  assert.equal(w.rows('noah_agent_parents').length, 2);
  assert.equal(await noahGeneParentSource({ db: w.db, ownerId: 'alice', manifest: {} }), null);
});

void test('the same number twice is one Agent and one record, also at the same moment and after a parent is gone', async (t) => {
  const w = await world(t), pair = [LISTED(1), LISTED(2)], birthId = randomUUID();
  const both = await Promise.all([w.give(pair, birthId), w.give(pair, birthId)]);
  assert.ok(both.some(({ status }) => status === 201));
  assert.ok(both.every(({ status }) => [200, 201, 409].includes(status)));
  const again = await w.give(pair, birthId);
  assert.equal(again.status, 200);
  w.sql.prepare('UPDATE noah_intake_families SET listed=0').run();
  assert.deepEqual((await w.give(pair, birthId)).body, again.body);
  assert.deepEqual([w.rows('noah_gene_births').length, w.rows('noah_agent_drafts').length], [1, 1]);
  // 同じ番号で、別の親・別の人は断る。
  assert.deepEqual([(await w.give([LISTED(1), LISTED(3)], birthId)).body.error, (await w.give(pair, birthId, { owner: 'bob' })).body.error], [NOAH_GENE_REUSED, NOAH_GENE_REUSED]);
});

void test('one birth at a time per person; a stopped one opens after the lease', async (t) => {
  const w = await world(t), pair = [LISTED(1), LISTED(2)], stuck = randomUUID();
  w.sql.prepare("INSERT INTO noah_gene_births VALUES (?, 'alice', 'making', 'x', ?, 'a', NULL, 1, 2, ?, 'b', NULL, 1, 2, ?, NULL)").run(stuck, ...pair, w.time());
  const busy = await w.give(pair);
  assert.deepEqual([busy.status, busy.body.error], [409, NOAH_GENE_BUSY]);
  assert.equal((await w.give(pair, stuck)).status, 409);
  assert.equal((await w.give(pair, randomUUID(), { owner: 'bob' })).status, 201, 'other people are not held up');
  w.advance(NOAH_GENE_LEASE_MS);
  assert.equal((await w.give(pair, stuck)).status, 201);
  assert.equal(w.rows('noah_gene_births').filter((row) => row.owner_id === 'alice').length, 1);
});

void test('a failure half way leaves no draft and no record, and the same number can be sent again', async (t) => {
  const w = await world(t), pair = [LISTED(1), LISTED(2)], birthId = randomUUID();
  w.hooks.fail = (query) => /UPDATE noah_gene_births SET state='born'/u.test(query);
  assert.equal((await w.give(pair, birthId)).status, 503);
  assert.deepEqual([w.rows('noah_gene_births'), w.rows('noah_agent_drafts')], [[], []]);
  w.hooks.fail = undefined;
  assert.equal((await w.give(pair, birthId)).status, 201);
});

void test('no room for a draft stops before anything is written', async (t) => {
  const w = await world(t);
  const insert = w.sql.prepare("INSERT INTO noah_agent_drafts (id, owner_id, content, revision, command_id, input_sha256, created_at, updated_at) VALUES (?, 'alice', '{}', 1, 'c', 'h', 1, 1)");
  for (let i = 0; i < NOAH_DRAFT_STORAGE.drafts; i += 1) insert.run(randomUUID());
  const full = await w.give([LISTED(1), LISTED(2)]);
  assert.deepEqual([full.status, full.body.error], [429, NOAH_GENE_FULL]);
  assert.equal(w.rows('noah_gene_births').length, 0);
});

void test('the same Agent twice, one, or three are refused with the reason', async (t) => {
  const w = await world(t);
  assert.deepEqual([(await w.give([LISTED(1), LISTED(1)])).body.error, (await w.get({ a: LISTED(1), b: LISTED(1) })).body.error], [NOAH_GENE_SAME, NOAH_GENE_SAME]);
  for (const keys of [[LISTED(1)], [LISTED(1), LISTED(2), LISTED(3)], []]) assert.equal((await w.give(keys)).body.error, NOAH_GENE_COUNT);
  const listed = (await w.get({ with: LISTED(1), q: 'Agent' })).body.choices;
  assert.deepEqual(listed.filter((choice) => choice.reason).map((choice) => [choice.key, choice.reason]), [[LISTED(1), NOAH_GENE_SAME]]);
  assert.equal(w.rows('noah_gene_births').length, 0);
});

void test('a descendant cannot be a parent: through the parent table, the registered combinations, and both mixed', async (t) => {
  const combinations = [combination('c:child', { parents: [{ id: 'c:base', version: 1 }] }), combination('c:base'), combination('c:other')];
  const w = await world(t, { combinations });
  const edge = (familyKey, parent) => noahAgentParentsRecord(w.db, { familyKey, parents: [{ familyKey: parent, weight: { num: 1, den: 1 }, ownerId: null }], at: 1 });
  // c:base → c:child（組み合わせの記録）→ mid（表）→ agent-1（表）。
  await edge('mid', 'c:child');
  await edge(LISTED(1), 'mid');
  for (const pair of [['c:base', 'c:child'], ['c:child', 'c:base'], ['c:base', LISTED(1)], [LISTED(1), 'c:child']]) {
    const refused = await w.give(pair);
    assert.deepEqual([refused.status, refused.body.error], [409, NOAH_GENE_KIN], pair.join());
    assert.equal((await w.get({ a: pair[0], b: pair[1] })).body.error, NOAH_GENE_KIN);
  }
  const choices = (await w.get({ with: 'c:base' })).body.choices;
  assert.deepEqual(choices.filter((choice) => choice.reason === NOAH_GENE_KIN).map((choice) => choice.key).sort(), ['c:child', LISTED(1)].sort());
  // 同じ親を持つ兄弟や、関係の無い 2 つは選べる。輪になった記録でも止まる。
  assert.equal((await w.give(['c:base', 'c:other'])).status, 201);
  await edge('c:base', LISTED(1));
  assert.equal((await w.store().kin('c:base', 'up')).complete, true);
  // 親子の表が無い DB でも、組み合わせの記録でたどる。
  const old = await world(t, { combinations, parents: false });
  assert.equal((await old.give(['c:base', 'c:child'])).body.error, NOAH_GENE_KIN);
  assert.equal((await old.give(['c:base', LISTED(1)])).status, 201);
});

void test('closed by default: nothing is read and nothing is made', async (t) => {
  for (const value of [undefined, '', 'true', 'ON', '1', 'off']) assert.equal(noahGeneMergeOpen(value), false);
  assert.equal(noahGeneMergeOpen('on'), true);
  const w = await world(t, { open: false }), before = w.queries.length;
  assert.deepEqual([(await w.give([LISTED(1), LISTED(2)])).status, (await w.get({ a: LISTED(1), b: LISTED(2) })).status, (await w.get({})).status], [404, 404, 404]);
  assert.deepEqual([w.touched, w.queries.length], [[], before]);
  assert.deepEqual([w.rows('noah_gene_births'), w.rows('noah_agent_drafts')], [[], []]);
  // 詳細の返事と、Eve の相談の返事も、開いている時だけ印を足す。
  assert.match(readFileSync(new URL('../lib/noah-intake-server.ts', import.meta.url), 'utf8'), /geneMergeOpen: noahGeneMergeOpen\(config\.NOAH_GENE_MERGE\)/u);
});

void test('a forbidden Agent says why it cannot be chosen; everything else can be paired with anything', async (t) => {
  const w = await world(t, { combinations: [combination('c:one')] });
  const forbidden = w.tool('no-deriv', 'CC-BY-ND-4.0'), mine = w.tool('mine', 'All rights reserved', { user: 'alice' });
  const refused = await w.give([forbidden, LISTED(1)]);
  assert.deepEqual([refused.status, refused.body.error], [403, NOAH_GENE_BLOCKED]);
  const choice = (await w.get({ with: LISTED(1) })).body.choices.find((item) => item.key === forbidden);
  assert.deepEqual([choice.reason, choice.summary], [NOAH_GENE_BLOCKED, '']);
  assert.ok(!JSON.stringify(choice).includes('秘伝'));
  assert.equal((await w.give([mine, LISTED(1)])).status, 201, 'my own Agent is mine to reuse');
  // どの 2 つでも選べる（種類・分野・並びの順で断らない）。
  const own = await w.personal('alice', '翻訳係'), keys = [own, 'c:one', w.tool('t-open', 'Apache-2.0'), LISTED(1), LISTED(2)];
  for (const a of keys) for (const b of keys) if (a !== b) assert.equal((await w.get({ a, b })).status, 200, `${a} × ${b}`);
  for (const [license, scope] of [['MIT', 'open'], ['CC BY-NC-ND 4.0', 'blocked'], ['改変禁止', 'blocked'], ['GPL-3.0', 'part'], ['', 'part'], [undefined, 'part'], ['MIT だが転用不可', 'blocked']])
    assert.equal(noahGeneLicenseScope(license), scope, String(license));
});

void test('a parent known by name only keeps its description and procedure out of the child', async (t) => {
  const w = await world(t), named = w.tool('closed-ish', 'GPL-3.0'), birthId = randomUUID();
  const preview = await w.get({ a: named, b: LISTED(2) });
  assert.deepEqual(preview.body.preview.parents.map((parent) => parent.scope), ['part', 'part']);
  assert.equal((await w.give([named, LISTED(2)], birthId)).status, 201);
  const draft = w.rows('noah_agent_drafts')[0].content;
  for (const text of [draft, JSON.stringify(preview.body)]) {
    assert.ok(!text.includes('秘伝') && !text.includes('Public registry fixture'), text);
    assert.ok(text.includes('「道具 closed-ish」に頼む'));
  }
});

void test('private Agents are only for their owner, and no answer carries an author id', async (t) => {
  const w = await world(t), secret = await w.personal('carol-internal-id', '秘密係');
  w.tool('draft-tool', 'MIT', { user: 'carol-internal-id', status: 'submitted' });
  w.tool('pub', 'MIT', { user: 'carol-internal-id' });
  assert.equal((await w.give([secret, LISTED(1)])).status, 404);
  assert.equal((await w.give(['draft-tool', LISTED(1)])).status, 404);
  const answers = [await w.get({}), await w.get({ q: '道具' }), await w.get({ a: 'pub', b: LISTED(1) }), await w.give(['pub', LISTED(1)])];
  for (const { status, body } of answers) {
    assert.ok(status < 300);
    assert.doesNotMatch(JSON.stringify(body), /carol-internal-id|ownerId|秘密係|draft-tool/u);
  }
  // 版を直して許しを取り下げた時は、一番新しい版で決める。
  w.tool('pub', 'All rights reserved', { user: 'carol-internal-id', version: '2.0.0', at: 2 });
  assert.equal((await w.give(['pub', LISTED(2)])).status, 403);
  assert.deepEqual((await w.get({ q: '道具' })).body.choices.filter((choice) => choice.key === 'pub').map((choice) => choice.scope), ['blocked']);
});

void test('sign-in, origin, account and input are checked before anything is made', async (t) => {
  const w = await world(t), good = { birthId: randomUUID(), parents: [LISTED(1), LISTED(2)], confirm: true };
  assert.equal((await w.post(good, { owner: null })).status, 401);
  assert.equal((await w.get({}, null)).status, 401);
  assert.equal((await w.post(good, { headers: { origin: 'https://evil.example' } })).status, 403);
  assert.equal((await w.post(good, { headers: { 'X-Rock-Owner-Scope': await ownerScopeFor('bob') } })).status, 409);
  assert.equal((await w.post(good, { headers: { 'content-type': 'text/plain' } })).status, 415);
  for (const bad of [{ ...good, confirm: undefined }, { ...good, birthId: 'x' }, { ...good, extra: 1 }, { ...good, parents: 'ab' }, null, []]) assert.equal((await w.post(bad)).status, 400, JSON.stringify(bad));
  assert.equal((await w.give(['nope', LISTED(1)])).status, 404);
  assert.equal((await w.get({ q: 'あ' })).status, 400);
  assert.deepEqual([w.rows('noah_gene_births'), w.rows('noah_agent_drafts')], [[], []]);
});

void test('the design fits the Eve design form, takes at least one unit from each parent, and loses none', () => {
  const parent = (key, count, change = {}) => ({ key, name: `${key} `.repeat(40), summary: '長い説明。'.repeat(80), scope: 'open', ownerId: null, input: '入'.repeat(400), outcome: null, acceptance: null,
    units: Array.from({ length: count }, (_, n) => ({ role: `${key}${n} ${'役'.repeat(200)}`, output: `${key}${n}` })), ...change });
  for (const [x, y] of [[0, 0], [1, 6], [6, 1], [2, 2], [9, 9], [1, 1]]) {
    const pair = [parent('a', x), parent('b', y)], copy = JSON.stringify(pair), design = noahGeneDesign(pair);
    assert.ok(parseEveChatReply({ reply: 'OK', plan: design.plan }, []), `${x}/${y}`);
    design.inherited.forEach((side, i) => { assert.ok(side.units.length >= 1); assert.equal(side.units.length + side.resting.length, Math.max(1, [x, y][i])); });
    assert.equal(design.weights.length, 2);
    assert.ok(Math.abs(design.weights.reduce((sum, { num, den }) => sum + num / den, 0) - 1) < 1e-12);
    assert.deepEqual(noahGeneDesign(pair), design);
    assert.equal(JSON.stringify(pair), copy);
  }
});

void test('the migration only adds, gives the same definition twice, and keeps both parents or none', async (t) => {
  const w = await world(t, { births: false });
  assert.equal(await noahGeneBirthParents(w.db, 'alice', { manifestId: noahGeneManifestId(randomUUID()) }), null, 'before the migration there are no births');
  const schema = () => JSON.stringify(w.sql.prepare('SELECT * FROM sqlite_master ORDER BY name').all().map(({ rootpage: _, ...row }) => row));
  w.sql.exec(BIRTHS);
  const once = schema();
  w.sql.exec(BIRTHS);
  assert.equal(schema(), once);
  assert.equal(readFileSync(new URL('../drizzle-main/0103_noah_gene_births.sql', import.meta.url), 'utf8'), BIRTHS);
  assert.doesNotMatch(BIRTHS.replace(/--.*$/gmu, ''), /\b(?:DROP|DELETE|UPDATE|ALTER)\b/u);
  const insert = w.sql.prepare("INSERT INTO noah_gene_births VALUES (?, 'alice', ?, 'x', ?, 'a', NULL, 1, 2, ?, 'b', NULL, 1, 2, 1, ?)");
  assert.throws(() => insert.run(randomUUID(), 'born', 'a', 'a', 1), /CHECK/u);
  assert.throws(() => insert.run(randomUUID(), 'born', 'a', null, 1), /NOT NULL/u);
  assert.throws(() => insert.run(randomUUID(), 'born', 'a', 'b', null), /CHECK/u);
});
