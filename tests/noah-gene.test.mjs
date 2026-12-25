// 2 つの Agent を合わせて 1 つ生む（W-noah-gene-3。R-noah-gene-02・03・07）。受入の条件は docs/precedents/rulings/noah-gene.md の 8 章。
// 式は lib/noah-gene.ts、親を引く所は lib/noah-gene-parents.ts、保存は lib/noah-gene-store.ts、入口は lib/noah-gene-api.ts、作者の許しは lib/noah-gene-permission.ts、表は drizzle/0122・0125。
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { entry, fixture, markListed, NOW, page } from './fixtures/noah/intake.mjs';
import { createNoahDraftApi } from '../lib/noah-drafts.ts';
import { NOAH_DRAFT_STORAGE } from '../lib/noah-draft-storage.ts';
import { parseEveChatReply } from '../lib/eve-chat.ts';
import * as gene from '../lib/noah-gene.ts';
import * as stores from '../lib/noah-gene-store.ts';
import { NOAH_GENE_BLOCKED, NOAH_GENE_COUNT, NOAH_GENE_SAME, noahGeneBirthOf, noahGeneDesign, noahGeneLicenseScope, noahGeneManifestId, noahGeneMergeOpen } from '../lib/noah-gene.ts';
import { createNoahGeneApi } from '../lib/noah-gene-api.ts';
import { noahGenePermissions } from '../lib/noah-gene-permission.ts';
import { createNoahGeneParents, noahGenePersonalKey } from '../lib/noah-gene-parents.ts';
import { createNoahGeneStore, NOAH_GENE_BUSY, NOAH_GENE_FULL, NOAH_GENE_GONE, NOAH_GENE_KIN, NOAH_GENE_LEASE_MS, NOAH_GENE_REUSED, noahGeneBirthParents, noahGeneParentSource, noahLineageWithRecordedParents } from '../lib/noah-gene-store.ts';
import { noahAgentParentsRecord } from '../lib/noah-lineage-creators.ts';
import { eveLineageTable, eveLineageView } from '../lib/eve-agent-lineage.ts';
import { finishDraftRegistration } from '../lib/noah-draft-registration.ts';
import { parseNoahFlags } from '../lib/noah-flags.ts';
import { createIntakeApi } from '../lib/noah-intake-api.ts';
import { noahPublicationAgentId } from '../lib/noah-publication-form.ts';
import { ownerScopeFor } from '../lib/owner-intent.ts';
import { createSkyToolPackageDraft } from '../lib/sky-tool-package.ts';
import { noahPackagePageReply } from '../lib/noah-package-lineage.ts';
import { skyToolPackageStore } from '../lib/sky-tool-package-store.ts';
import { personalAgents } from '../lib/noah-personal-agents.ts';

const read = (name) => readFileSync(new URL(`../drizzle/${name}`, import.meta.url), 'utf8');
const BIRTHS = read('0122_noah_gene_births.sql');
const PERMISSIONS = read('0125_noah_gene_permissions.sql');
const ORIGIN = 'https://noah.example';
const LISTED = (i) => `mcp-registry:test.provider/agent-${i}`;
/** ほかの人（bob）が公開して、親にしてよいと決めた Agent。world が 3 つ用意する。 */
const P = (i) => `pub.agent-${i}`;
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
  f.sql.exec(PERMISSIONS);
  if (!have('sky_tool_package_reviews')) f.sql.exec(TABLE('sky_tool_package_reviews'));
  const store = () => createNoahGeneStore({ db: f.db, now: f.time, combinations: () => combinations });
  const touched = [];
  const api = createNoahGeneApi({ open,
    authenticate: async (request) => { touched.push('auth'); const owner = request.headers.get('test-owner'); if (!owner) throw Error('UNAUTHORIZED'); return owner; },
    parents: () => { touched.push('parents'); return createNoahGeneParents({ db: f.db, now: f.time, combinations: () => combinations }); },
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
    const { user = 'bob', status = 'verified', version = '1.0.0', at = 1, name = `道具 ${id}`, allowed = true } = change;
    f.sql.prepare('INSERT INTO sky_tool_packages VALUES (?,?,?,?,?,?,?,?,?,?)').run(`${id}@${version}`, id, version, user, JSON.stringify({ id, version, name, summary: `秘伝の説明 ${id}`,
      source: { kind: 'inline_code', license }, llm: { purpose: `秘伝の手順 ${id}` }, verification: { successCondition: `秘伝の合格 ${id}` } }), 'a'.repeat(64), status, at, at, status === 'submitted' ? null : at);
    if (status === 'verified') reviewed(`${id}@${version}`, change.expires);
    if (allowed) f.sql.prepare('INSERT OR IGNORE INTO noah_gene_permissions VALUES (?,?,1,1,1)').run(id, user);
    return id;
  };
  // 審査を通った物には、審査の記録も入れる（ほかの人の物は、記録が期限内の時だけ見える）。
  const reviewed = (key, expires = null) => f.sql.prepare(`INSERT INTO sky_tool_package_reviews (id, package_key, manifest_sha256, reviewer_id, decision, checks_json, evidence_json, notes, reviewed_at, expires_at)
    SELECT ?, package_key, manifest_sha256, 'x', 'verified', '{}', '{}', '', 1, ? FROM sky_tool_packages WHERE package_key=?`).run(randomUUID(), expires, key);
  const permit = (id, allowed, owner = 'bob') => noahGenePermissions(f.db, f.time).set(owner, id, allowed);
  for (const i of [1, 2, 3]) tool(P(i), 'GPL-3.0', { name: `Agent ${i}` });
  const personal = async (owner, name) => {
    const agents = personalAgents(f.db), id = randomUUID();
    await agents.create(owner, agents.record(id, { name, summary: `${name}の説明`, input: `${name}の入力`, outcome: `${name}の成果`, acceptance: `${name}の合格`,
      steps: [1, 2, 3].map((n) => ({ role: `${name}の工程${n}`, output: `${name}の出力${n}` })) }, name), 32);
    return noahGenePersonalKey(id);
  };
  const rows = (table) => f.sql.prepare(`SELECT * FROM ${table}`).all().map((row) => ({ ...row }));
  return { ...f, get, post, give, tool, reviewed, permit, personal, rows, store, touched };
}

/** 文字の順に並べる（並べ方を決めて、結果がいつも同じになるようにする）。 */
const byText = (x, y) => (String(x) < String(y) ? -1 : String(x) > String(y) ? 1 : 0);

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

void test('the same number twice is one Agent and one record, also at the same moment and after the parents were withdrawn or the permission was taken back', async (t) => {
  const w = await world(t), pair = [P(1), P(2)], birthId = randomUUID();
  const both = await Promise.all([w.give(pair, birthId), w.give(pair, birthId)]);
  assert.ok(both.some(({ status }) => status === 201));
  assert.ok(both.every(({ status }) => [200, 201, 409].includes(status)));
  const again = await w.give(pair, birthId);
  assert.equal(again.status, 200);
  await w.permit(P(1), false);
  w.sql.prepare("UPDATE sky_tool_packages SET status='revoked' WHERE tool_id=?").run(P(2));
  assert.deepEqual((await w.give(pair, birthId)).body, again.body);
  assert.deepEqual([w.rows('noah_gene_births').length, w.rows('noah_agent_drafts').length], [1, 1]);
  // 同じ番号で、別の親・別の人は断る。
  assert.deepEqual([(await w.give([P(1), P(3)], birthId)).body.error, (await w.give(pair, birthId, { owner: 'bob' })).body.error], [NOAH_GENE_REUSED, NOAH_GENE_REUSED]);
});

void test('the same number after its draft is gone gives the reason, no link, and no second Agent', async (t) => {
  const w = await world(t), pair = [P(1), P(2)], birthId = randomUUID();
  assert.equal((await w.give(pair, birthId)).status, 201);
  const gone = async () => {
    const reply = await w.give(pair, birthId);
    assert.deepEqual([reply.status, reply.body], [410, { error: NOAH_GENE_GONE }]);
    assert.equal(w.rows('noah_gene_births').length, 1);
  };
  const drafts = createNoahDraftApi({ authenticate: async () => 'alice', db: w.db });
  w.sql.prepare('UPDATE noah_agent_drafts SET deleted_at=? WHERE id=?').run(w.time(), birthId);
  assert.equal((await drafts.get(new Request(`${ORIGIN}/x`), birthId)).status, 404, 'the link would not open');
  await gone();
  assert.equal(w.rows('noah_agent_drafts').length, 1);
  // ごみ箱から戻した下書きは、また開ける。
  w.sql.prepare('UPDATE noah_agent_drafts SET deleted_at=NULL WHERE id=?').run(birthId);
  assert.equal((await w.give(pair, birthId)).status, 200);
  w.sql.prepare('DELETE FROM noah_agent_drafts WHERE id=?').run(birthId);
  await gone();
  assert.equal(w.rows('noah_agent_drafts').length, 0);
});

void test('the preview marks the private parent only', async (t) => {
  const w = await world(t), own = await w.personal('alice', '要約係');
  const marks = async (a, b) => (await w.get({ a, b })).body.preview.parents.map((parent) => parent.private);
  assert.deepEqual([await marks(own, P(1)), await marks(P(1), P(2))], [[true, false], [false, false]]);
});

void test('one birth at a time per person; a stopped one opens after the lease', async (t) => {
  const w = await world(t), pair = [P(1), P(2)], stuck = randomUUID();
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
  const w = await world(t), pair = [P(1), P(2)], birthId = randomUUID();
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
  const full = await w.give([P(1), P(2)]);
  assert.deepEqual([full.status, full.body.error], [429, NOAH_GENE_FULL]);
  assert.equal(w.rows('noah_gene_births').length, 0);
});

void test('the same Agent twice, one, or three are refused with the reason', async (t) => {
  const w = await world(t);
  assert.deepEqual([(await w.give([P(1), P(1)])).body.error, (await w.get({ a: P(1), b: P(1) })).body.error], [NOAH_GENE_SAME, NOAH_GENE_SAME]);
  for (const keys of [[P(1)], [P(1), P(2), P(3)], []]) assert.equal((await w.give(keys)).body.error, NOAH_GENE_COUNT);
  const listed = (await w.get({ with: P(1), q: 'Agent' })).body.choices.filter((choice) => !choice.key.startsWith('mcp-registry:'));
  assert.deepEqual(listed.filter((choice) => choice.reason).map((choice) => [choice.key, choice.reason]), [[P(1), NOAH_GENE_SAME]]);
  assert.equal(w.rows('noah_gene_births').length, 0);
});

void test('a descendant cannot be a parent: through the parent table, the registered combinations, and both mixed', async (t) => {
  const combinations = [combination('c:child', { parents: [{ id: 'c:base', version: 1 }] }), combination('c:base'), combination('c:other')];
  const w = await world(t, { combinations });
  const edge = (familyKey, parent) => noahAgentParentsRecord(w.db, { familyKey, parents: [{ familyKey: parent, weight: { num: 1, den: 1 }, ownerId: null }], at: 1 });
  // agent-2 → c:base（表）→ c:child（組み合わせの記録）→ mid（表）→ agent-1（表）。
  await edge('c:base', P(2));
  await edge('mid', 'c:child');
  await edge(P(1), 'mid');
  for (const pair of [[P(1), P(2)], [P(2), P(1)]]) {
    const refused = await w.give(pair);
    assert.deepEqual([refused.status, refused.body.error], [409, NOAH_GENE_KIN], pair.join());
    assert.equal((await w.get({ a: pair[0], b: pair[1] })).body.error, NOAH_GENE_KIN);
  }
  const kin = (a, b) => w.store().kinProblem(a, b, 'alice');
  for (const pair of [['c:base', 'c:child'], ['c:child', 'c:base'], ['c:base', P(1)], [P(1), 'c:child']]) assert.equal(await kin(...pair), NOAH_GENE_KIN, pair.join());
  const choices = (await w.get({ with: P(2) })).body.choices;
  assert.deepEqual(choices.filter((choice) => choice.reason === NOAH_GENE_KIN).map((choice) => choice.key), [P(1)]);
  // 関係の無い 2 つは選べる。輪になった記録でも止まる。
  assert.equal(await kin('c:base', 'c:other'), null);
  assert.equal((await w.give([P(1), P(3)])).status, 201);
  await edge(P(2), P(1));
  assert.equal((await w.store().kin(P(2), 'up')).complete, true);
  // 親子の表が無い DB でも、組み合わせの記録でたどる。
  const old = await world(t, { combinations, parents: false });
  assert.equal(await old.store().kinProblem('c:base', 'c:child', 'alice'), NOAH_GENE_KIN);
  assert.equal((await old.give([P(1), P(2)])).status, 201);
});

void test('closed by default: nothing is read and nothing is made', async (t) => {
  for (const value of [undefined, '', 'true', 'ON', '1', 'off']) assert.equal(noahGeneMergeOpen(value), false);
  assert.equal(noahGeneMergeOpen('on'), true);
  const w = await world(t, { open: false }), before = w.queries.length;
  assert.deepEqual([(await w.give([P(1), P(2)])).status, (await w.get({ a: P(1), b: P(2) })).status, (await w.get({})).status], [404, 404, 404]);
  assert.deepEqual([w.touched, w.queries.length], [[], before]);
  assert.deepEqual([w.rows('noah_gene_births'), w.rows('noah_agent_drafts')], [[], []]);
  // 詳細の返事と、Eve の相談の返事も、開いている時だけ印を足す。
  assert.match(readFileSync(new URL('../lib/noah-intake-server.ts', import.meta.url), 'utf8'), /geneMergeOpen: noahGeneMergeOpen\(config\.NOAH_GENE_MERGE\)/u);
});

void test('an Agent its author has not allowed says why it cannot be chosen, whatever its license; allowed ones and my own pair with anything', async (t) => {
  const w = await world(t, { combinations: [combination('c:one')] });
  const closed = w.tool('not-allowed', 'MIT', { allowed: false }), mine = w.tool('mine', 'All rights reserved', { user: 'alice', allowed: false });
  // 印が無い包み・一覧の Agent・登録した組み合わせは、作者が許した記録が無い。
  for (const key of [closed, LISTED(1), 'c:one']) {
    for (const pair of [[key, P(1)], [P(1), key]]) {
      const refused = await w.give(pair);
      assert.deepEqual([refused.status, refused.body.error], [403, NOAH_GENE_BLOCKED], pair.join());
      assert.equal((await w.get({ a: pair[0], b: pair[1] })).status, 403);
    }
    const base = await w.get({ with: key });
    assert.deepEqual([base.body.choices, base.body.baseReason], [[], NOAH_GENE_BLOCKED], 'the entrance on its own page says why');
  }
  assert.equal((await w.get({ with: 'gone' })).body.baseReason, 'Agentが見つかりません。');
  assert.deepEqual([w.rows('noah_gene_births'), w.rows('noah_agent_drafts')], [[], []]);
  const { choices } = (await w.get({ with: P(1) })).body, reason = new Map(choices.map((item) => [item.key, item.reason]));
  for (const key of [closed, LISTED(1), 'c:one']) assert.equal(reason.get(key), NOAH_GENE_BLOCKED, key);
  assert.deepEqual([reason.get(mine), reason.get(P(2))], [null, null]);
  assert.ok(choices.findLastIndex((item) => item.reason === null) < choices.findIndex((item) => item.reason !== null), 'the ones that can be chosen come first');
  assert.ok(!JSON.stringify(choices.filter((item) => item.reason === NOAH_GENE_BLOCKED)).includes('秘伝'));
  assert.equal((await w.give([mine, P(1)])).status, 201, 'my own Agent needs no mark');
  // どの 2 つでも選べる（種類・分野・並びの順で断らない）。
  const own = await w.personal('alice', '翻訳係'), keys = [own, mine, w.tool('t-open', 'Apache-2.0'), P(1), P(2)];
  for (const a of keys) for (const b of keys) if (a !== b) assert.equal((await w.get({ a, b })).status, 200, `${a} × ${b}`);
  // 種類（オス・メスなど）を理由にした断りの文は無い。
  const reasons = Object.values({ ...gene, ...stores }).filter((value) => typeof value === 'string');
  assert.ok(reasons.length >= 9);
  for (const text of reasons) assert.doesNotMatch(text, /オス|メス|雄|雌|性別|種類|種族|属性/u);
  // 印があっても、中身を使うのは、使ってよいと分かるライセンスの時だけ。
  for (const [license, scope] of [['MIT', 'open'], ['CC BY-NC-ND 4.0', 'part'], ['改変禁止', 'part'], ['GPL-3.0', 'part'], ['', 'part'], [undefined, 'part'], ['MIT だが転用不可', 'part']])
    assert.equal(noahGeneLicenseScope(license), scope, String(license));
});

void test('the mark is off at first, can be taken back, is checked again at the birth, and never touches a child already born', async (t) => {
  const w = await world(t), id = w.tool('dev.maker.one', 'MIT', { allowed: false }), other = P(1);
  assert.equal((await w.give([id, other])).status, 403);
  await w.permit(id, true);
  assert.equal((await w.get({ a: id, b: other })).status, 200);
  const birthId = randomUUID(), born = await w.give([id, other], birthId);
  assert.equal(born.status, 201);
  // 見た後、「生む」の前に、作者が外した。
  assert.equal((await w.get({ a: id, b: other })).status, 200);
  const before = JSON.stringify([w.rows('noah_gene_births'), w.rows('noah_agent_drafts'), w.rows('sky_tool_packages')]);
  await w.permit(id, false);
  const refused = await w.give([id, other]);
  assert.deepEqual([refused.status, refused.body.error], [403, NOAH_GENE_BLOCKED]);
  assert.equal(JSON.stringify([w.rows('noah_gene_births'), w.rows('noah_agent_drafts'), w.rows('sky_tool_packages')]), before);
  assert.deepEqual((await w.give([id, other], birthId)).body.birth, born.body.birth, 'the child stays');
  assert.equal((await noahGeneBirthParents(w.db, 'alice', { manifestId: noahGeneManifestId(birthId) })).parents.length, 2);
  // ほかの人は、印を付けられない。名義が移った後は、前の人の印は効かず、今の持ち主が決める。
  await assert.rejects(w.permit(id, true, 'mallory'), { status: 404 });
  await w.permit(id, true);
  w.sql.prepare("UPDATE sky_tool_packages SET user_id='carol' WHERE tool_id=?").run(id);
  assert.equal((await w.give([id, other])).status, 403);
  assert.deepEqual([await noahGenePermissions(w.db).allowed('carol'), await noahGenePermissions(w.db).allowed('bob')], [[], [P(1), P(2), P(3)]]);
  await w.permit(id, true, 'carol');
  assert.equal((await w.give([id, other])).status, 201);
});

void test('a parent known by name only keeps its description and procedure out of the child', async (t) => {
  const w = await world(t), named = w.tool('closed-ish', 'GPL-3.0'), birthId = randomUUID();
  const preview = await w.get({ a: named, b: P(2) });
  assert.deepEqual(preview.body.preview.parents.map((parent) => parent.scope), ['part', 'part']);
  assert.equal((await w.give([named, P(2)], birthId)).status, 201);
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
  assert.equal((await w.give([secret, P(1)])).status, 404);
  assert.equal((await w.give(['draft-tool', P(1)])).status, 404);
  const answers = [await w.get({}), await w.get({ q: '道具' }), await w.get({ a: 'pub', b: P(1) }), await w.give(['pub', P(1)])];
  for (const { status, body } of answers) {
    assert.ok(status < 300);
    assert.doesNotMatch(JSON.stringify(body), /carol-internal-id|ownerId|秘密係|draft-tool/u);
  }
  // 使ってよい範囲は、一番新しい版のライセンスで決める（印は、版を重ねても残る）。
  w.tool('pub', 'All rights reserved', { user: 'carol-internal-id', version: '2.0.0', at: 2 });
  const named = await w.get({ q: '道具' });
  assert.deepEqual(named.body.choices.filter((choice) => choice.key === 'pub').map((choice) => [choice.scope, choice.reason]), [['part', null]]);
});

void test('sign-in, origin, account and input are checked before anything is made', async (t) => {
  const w = await world(t), good = { birthId: randomUUID(), parents: [P(1), P(2)], confirm: true };
  assert.equal((await w.post(good, { owner: null })).status, 401);
  assert.equal((await w.get({}, null)).status, 401);
  assert.equal((await w.post(good, { headers: { origin: 'https://evil.example' } })).status, 403);
  assert.equal((await w.post(good, { headers: { 'X-Rock-Owner-Scope': await ownerScopeFor('bob') } })).status, 409);
  assert.equal((await w.post(good, { headers: { 'content-type': 'text/plain' } })).status, 415);
  for (const bad of [{ ...good, confirm: undefined }, { ...good, birthId: 'x' }, { ...good, extra: 1 }, { ...good, parents: 'ab' }, null, []]) assert.equal((await w.post(bad)).status, 400, JSON.stringify(bad));
  assert.equal((await w.give(['nope', P(1)])).status, 404);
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
  assert.equal(readFileSync(new URL('../drizzle-main/0122_noah_gene_births.sql', import.meta.url), 'utf8'), BIRTHS);
  w.sql.exec(PERMISSIONS);
  assert.equal(schema(), once);
  assert.equal(readFileSync(new URL('../drizzle-main/0125_noah_gene_permissions.sql', import.meta.url), 'utf8'), PERMISSIONS);
  assert.doesNotMatch(PERMISSIONS.replace(/--.*$/gmu, ''), /\b(?:DROP|DELETE|UPDATE|ALTER)\b/u);
  assert.throws(() => w.sql.prepare("INSERT INTO noah_gene_permissions VALUES ('x', 'a', 2, 1, 1)").run(), /CHECK/u);
  assert.doesNotMatch(BIRTHS.replace(/--.*$/gmu, ''), /\b(?:DROP|DELETE|UPDATE|ALTER)\b/u);
  const insert = w.sql.prepare("INSERT INTO noah_gene_births VALUES (?, 'alice', ?, 'x', ?, 'a', NULL, 1, 2, ?, 'b', NULL, 1, 2, 1, ?)");
  assert.throws(() => insert.run(randomUUID(), 'born', 'a', 'a', 1), /CHECK/u);
  assert.throws(() => insert.run(randomUUID(), 'born', 'a', null, 1), /NOT NULL/u);
  assert.throws(() => insert.run(randomUUID(), 'born', 'a', 'b', null), /CHECK/u);
});

// ---------------------------------------------------------------------------
// 公開の時に親子の行へ写す（W-noah-gene-1・3）と、詳細の家系図に出す（W-noah-gene-5）
// ---------------------------------------------------------------------------

const TABLE = (name) => new RegExp(`CREATE TABLE IF NOT EXISTS \`${name}\` \\([^;]+\\);`, 'u').exec(read('0021_sites_schema_convergence.sql'))[0];
const LONG = `noah-owner:${'x'.repeat(80)}`;

/** 生む → 下書きを登録 → 公開。公開の道は、本番と同じ store と、本番と同じ出どころの一覧。 */
async function publishing(t, options) {
  const w = await world(t, options);
  for (const name of ['0033_noah_agent_uploads.sql', '0034_noah_upload_refactor.sql']) w.sql.exec(read(name).replaceAll('--> statement-breakpoint', ''));
  // D1 と同じに、RETURNING の付いた文は batch でも行を返す。
  const db = { prepare: (sql) => w.db.prepare(sql), async batch(statements) {
    w.sql.exec('BEGIN');
    try { const out = []; for (const s of statements) out.push(/RETURNING/u.test(s.query) ? await s.all() : await s.run()); w.sql.exec('COMMIT'); return out; }
    catch (error) { w.sql.exec('ROLLBACK'); throw error; }
  } };
  const store = skyToolPackageStore(db);
  const uploaded = (owner, manifest) => {
    const upload = randomUUID();
    w.sql.prepare("INSERT INTO noah_agent_uploads (id, owner_id, manifest, manifest_sha256, source_key, source_name, source_bytes, source_sha256, upload_state, created_at) VALUES (?, ?, ?, ?, 'k', 'agent.js', 10, ?, 'ready', 1)")
      .run(upload, owner, JSON.stringify(manifest), 'a'.repeat(64), 'b'.repeat(64));
    return upload;
  };
  const register = async (owner, birthId) => {
    const draft = w.sql.prepare('SELECT content, revision FROM noah_agent_drafts WHERE id=?').get(birthId);
    const upload = uploaded(owner, JSON.parse(draft.content).manifest);
    const done = await finishDraftRegistration(w.db, undefined, owner, upload, { ref: { id: birthId, revision: draft.revision }, matching: true }, w.time());
    assert.equal(done.state, 'archived');
    return upload;
  };
  const save = async (owner, id, upload, version = '1.0.0') => {
    const draft = createSkyToolPackageDraft({ sourceKind: 'inline_code', sourceUrl: '', fileName: 'agent.js', developerName: 'Fixture', developerId: 'fixture', license: 'MIT' });
    const artifact = { schema: 'noah-source/1', uploadId: upload, uploadManifestSha256: 'a'.repeat(64), sha256: 'b'.repeat(64), originalSha256: 'b'.repeat(64), name: 'agent.js', bytes: 10 };
    const saved = await store.create(owner, { ...draft, id, version, source: { ...draft.source, ...(upload ? { artifact } : {}) } });
    return () => store.publishDeclared(owner, saved.packageKey, saved.manifestSha256);
  };
  const edges = (id) => w.rows('noah_agent_parents').filter((row) => row.family_key === id);
  return { ...w, uploaded, register, save, edges };
}

void test('born, registered and published: exactly two parent rows that add up to 1, also when sent twice', async (t) => {
  const w = await publishing(t), a = await w.personal('alice', '要約係'), b = w.tool('open.tool', 'MIT'), birthId = randomUUID();
  assert.equal((await w.give([a, b], birthId)).status, 201);
  const submit = await w.save('alice', 'test.child', await w.register('alice', birthId));
  assert.deepEqual(w.rows('noah_agent_parents'), [], 'nothing before the publication');
  assert.equal((await submit()).status, 'published_declared');
  assert.equal(await submit(), null);
  const rows = w.edges('test.child');
  assert.deepEqual(rows.map((row) => [row.parent_family_key, row.parent_owner_id]).sort(byText), [[a, 'alice'], [b, 'bob']].sort(byText));
  assert.equal(rows.reduce((sum, row) => sum + row.weight_num / row.weight_den, 0), 1);
  // 合わせて生んだ物でない Agent と、ほかの人の番号を識別名に書いた Agent は、親なしで公開できる。
  assert.equal((await (await w.save('alice', 'test.plain', w.uploaded('alice', { id: 'my-agent' })))()).status, 'published_declared');
  assert.equal((await (await w.save('bob', noahGeneManifestId(birthId)))()).status, 'published_declared');
  assert.equal(w.rows('noah_agent_parents').length, 2);
});

void test('the parents are still found without a code file, and after the draft was taken back out', async (t) => {
  const w = await publishing(t), pair = [P(1), P(2)], birthId = randomUUID();
  await w.give(pair, birthId);
  const upload = await w.register('alice', birthId), id = noahPublicationAgentId(await ownerScopeFor('alice'), upload);
  assert.equal((await (await w.save('alice', id))()).status, 'published_declared');
  assert.deepEqual(w.edges(id).map((row) => row.parent_family_key).sort(byText), pair);
  w.sql.prepare('UPDATE noah_agent_drafts SET deleted_at=NULL, registered_upload_id=NULL WHERE id=?').run(birthId);
  await (await w.save('alice', 'test.restored', upload))();
  assert.deepEqual(w.edges('test.restored').map((row) => row.parent_family_key).sort(byText), pair);
});

void test('a child that is registered but not published cannot be combined with its parents or grandparents', async (t) => {
  const w = await publishing(t), own = await w.personal('alice', '要約係'), scope = await ownerScopeFor('alice');
  const refused = async (a, b, options) => {
    for (const pair of [[a, b], [b, a]]) {
      const reply = await w.give(pair, randomUUID(), options);
      assert.deepEqual([reply.status, reply.body.error], [409, NOAH_GENE_KIN], pair.join());
    }
  };
  const born = async (pair) => { const id = randomUUID(); assert.equal((await w.give(pair, id)).status, 201); return id; };

  // 子の選ばれ方 4 つ: コードつきの包み・コードなしの包み（公開の画面が作る識別名）・下書きの識別名のままの包み・下書きを戻した後の包み。
  const first = await born([own, P(1)]);
  // 登録の前の下書きも、その識別名でたどれる。
  assert.equal(await w.store().kinProblem(noahGeneManifestId(first), own, 'alice'), NOAH_GENE_KIN);
  assert.equal(await w.store().kinProblem(noahGeneManifestId(first), P(2), 'alice'), null);
  const upload = await w.register('alice', first), plain = noahPublicationAgentId(scope, upload), marked = noahGeneManifestId(first);
  await w.save('alice', 'test.child', upload);
  await w.save('alice', plain);
  await w.save('alice', marked);
  const all = ['test.child', plain, marked];
  for (const child of all) for (const parent of [own, P(1)]) await refused(child, parent);
  assert.deepEqual(w.rows('noah_agent_parents'), [], 'none of them is published');

  // 選ぶ一覧でも、両方の向きで理由が出る。関係の無い物は選べる。
  const reasons = async (base) => new Map((await w.get({ with: base })).body.choices.map((choice) => [choice.key, choice.reason]));
  const down = await reasons(own), up = await reasons('test.child');
  for (const child of all) assert.equal(down.get(child), NOAH_GENE_KIN);
  assert.deepEqual([up.get(own), up.get(P(1)), up.get(P(2)), down.get(P(2))], [NOAH_GENE_KIN, NOAH_GENE_KIN, null, null]);

  // 孫も断る（子も孫も、公開の前）。関係の無い 2 つと、同じ親の片方だけを持つ 2 つは通る。
  await w.save('alice', 'test.grandchild', await w.register('alice', await born(['test.child', P(2)])));
  for (const parent of [own, P(1), P(2), 'test.child']) await refused('test.grandchild', parent);
  assert.equal((await reasons(own)).get('test.grandchild'), NOAH_GENE_KIN);
  await born(['test.child', P(3)]);
  await born(['test.grandchild', P(3)]);

  // 下書きを戻して、下書き側の登録の番号が消えても、登録の記録の印でたどる。
  w.sql.prepare('UPDATE noah_agent_drafts SET deleted_at=NULL, registered_upload_id=NULL WHERE id=?').run(first);
  await refused('test.child', own);
  await refused('test.grandchild', own);
});

void test('a birth counts only for the person who gave it, and an unpublished version nobody else can see refuses nobody', async (t) => {
  const w = await publishing(t), birthId = randomUUID();
  await w.give([P(1), P(2)], birthId);
  const upload = await w.register('alice', birthId);
  // ほかの人が、番号を自分の包みに書いても、子孫にならない。
  await (await w.save('bob', noahGeneManifestId(birthId)))();
  await w.permit(noahGeneManifestId(birthId), true);
  w.sql.prepare("UPDATE sky_tool_packages SET status='verified' WHERE tool_id=?").run(noahGeneManifestId(birthId));
  w.reviewed(`${noahGeneManifestId(birthId)}@1.0.0`);
  assert.equal((await w.give([noahGeneManifestId(birthId), P(1)])).status, 201);
  // alice の公開した Agent に、生んだ設計を新しい版として出した（公開の前）。alice だけが断られる。
  w.tool('test.mine', 'MIT', { user: 'alice' });
  await w.save('alice', 'test.mine', upload, '2.0.0');
  assert.equal((await w.give(['test.mine', P(1)])).body.error, NOAH_GENE_KIN);
  assert.equal((await w.give(['test.mine', P(1)], randomUUID(), { owner: 'bob' })).status, 201);
});

void test('publishing the child as a new version of one parent still works, and an Agent is never its own parent', async (t) => {
  const w = await publishing(t), own = w.tool('test.mine', 'MIT', { user: 'alice' }), birthId = randomUUID();
  await w.give([own, P(1)], birthId);
  assert.equal((await (await w.save('alice', own, await w.register('alice', birthId), '2.0.0'))()).status, 'published_declared');
  assert.deepEqual(w.edges(own).map((row) => row.parent_family_key), [P(1)]);
});

void test('a maker id longer than the column is left empty, never cut, and the publication succeeds', async (t) => {
  const w = await publishing(t), own = await w.personal(LONG, '長い番号の係'), b = w.tool('long.tool', 'MIT', { user: LONG }), birthId = randomUUID();
  assert.equal((await w.give([own, b], birthId, { owner: LONG })).status, 201);
  const birth = w.rows('noah_gene_births')[0];
  assert.deepEqual([birth.parent_a_owner_id, birth.parent_b_owner_id], [LONG, LONG], 'the birth record keeps the whole id');
  assert.equal((await (await w.save(LONG, 'test.long', await w.register(LONG, birthId)))()).status, 'published_declared');
  assert.deepEqual(w.edges('test.long').map((row) => row.parent_owner_id), [null, null]);
});

void test('Agent detail shows both recorded parents; a private one has no name or number, and a missing table changes nothing', async (t) => {
  const combinations = [combination('c:base')];
  const w = await world(t, { combinations });
  w.sql.exec(TABLE('sky_tool_package_reviews'));
  const read_ = async (id) => {
    const response = await createIntakeApi({ ...w.deps, authenticate: async () => { throw Error('UNAUTHORIZED'); }, reviewers: [], flags: parseNoahFlags({ NOAH_INTAKE_PUBLIC: 'true' }),
      lineage: async (key) => noahLineageWithRecordedParents(w.db, eveLineageView(eveLineageTable([]), { part: key }), key, { now: w.time, combinations: () => combinations }),
    })(new Request(`${ORIGIN}/api/noah/intake?id=${encodeURIComponent(id)}`));
    assert.equal(response.status, 200);
    return response.json();
  };
  const record = (familyKey, keys) => noahAgentParentsRecord(w.db, { familyKey, at: 1, parents: keys.map((key) => ({ familyKey: key, weight: { num: 1, den: keys.length }, ownerId: 'maker-internal-id' })) });
  const shown = (body) => body.lineage.parents.map(({ hidden, title, href }) => (hidden ? 'hidden' : [title, href]));

  await record(LISTED(1), [LISTED(2), 'c:base']);
  const two = await read_(LISTED(1));
  assert.deepEqual(shown(two), [['組み合わせ c:base', '/noah/engineering/combinations/c%3Abase'], ['Agent 2', `/noah/ready/agent?${new URLSearchParams({ id: LISTED(2) })}`]]);

  // 本人だけの Agent・審査の前の包み・一覧から外れた Agent は、名前も番号も出ない。審査を通った包みは、掲載ページへ。
  const secret = await w.personal('maker-internal-id', '秘密係');
  w.tool('waiting.tool', 'MIT', { status: 'published_declared' });
  const verified = w.tool('verified.tool', 'MIT', { status: 'verified' });
  w.sql.prepare("INSERT INTO sky_tool_package_reviews (id, package_key, manifest_sha256, reviewer_id, decision, checks_json, evidence_json, notes, reviewed_at) VALUES ('r', 'verified.tool@1.0.0', ?, 'x', 'verified', '{}', '{}', '', 1)").run('a'.repeat(64));
  await record(LISTED(3), [secret, 'waiting.tool', verified, LISTED(2)]);
  w.sql.prepare('UPDATE noah_intake_families SET listed=0 WHERE id=?').run(LISTED(2));
  const mixed = await read_(LISTED(3));
  assert.deepEqual(shown(mixed).filter((item) => item !== 'hidden'), [['道具 verified.tool', '/noah?package=verified.tool%401.0.0']]);
  assert.equal(mixed.lineage.parents.length, 4);
  assert.doesNotMatch(JSON.stringify([two, mixed]), /maker-internal-id/u);
  assert.doesNotMatch(JSON.stringify(mixed), new RegExp(`${secret}|personal:|秘密係|waiting\\.tool|agent-2`, 'u'));
  // 審査の表が読めない時は、公開と言わない。親子の表が無い時は、今までどおりの家系図で、詳細は開く。
  w.sql.exec('DROP TABLE sky_tool_package_reviews');
  assert.deepEqual(shown(await read_(LISTED(3))), ['hidden', 'hidden', 'hidden', 'hidden']);
  w.sql.exec('DROP TABLE noah_agent_parents');
  const old = await read_(LISTED(3));
  assert.deepEqual([old.id, old.lineage.parents], [LISTED(3), []]);
  // 本番の詳細も、同じ関数を通す。
  assert.match(readFileSync(new URL('../lib/noah-intake-server.ts', import.meta.url), 'utf8'), /noahLineageWithRecordedParents\(database\(\), view, id\)/u);
});

void test('the page of a published package shows both parents after give birth, register and publish; a private one has no name or number', async (t) => {
  const w = await publishing(t);
  w.sql.exec(TABLE('sky_tool_package_reviews'));
  // 掲載ページは、審査を通った版だけを開く（今までの決まり）。
  const verify = (key) => {
    w.sql.prepare("UPDATE sky_tool_packages SET status='verified' WHERE package_key=?").run(key);
    w.sql.prepare(`INSERT INTO sky_tool_package_reviews (id, package_key, manifest_sha256, reviewer_id, decision, checks_json, evidence_json, notes, reviewed_at)
      SELECT ?, package_key, manifest_sha256, 'x', 'verified', '{}', '{}', '', 1 FROM sky_tool_packages WHERE package_key=?`).run(randomUUID(), key);
  };
  const publish = async (id, pair) => {
    const birthId = randomUUID();
    if (pair) assert.equal((await w.give(pair, birthId, { owner: 'maker-internal-id' })).status, 201);
    const upload = pair ? await w.register('maker-internal-id', birthId) : w.uploaded('maker-internal-id', { id: 'my-agent' });
    assert.equal((await (await w.save('maker-internal-id', id, upload))()).status, 'published_declared');
    return `${id}@1.0.0`;
  };
  const page_ = (key) => noahPackagePageReply(w.db, key, { now: w.time, combinations: () => [] });
  const parents = (reply) => reply.lineage.parents.map(({ hidden, title, href }) => (hidden ? 'hidden' : [title, href]));

  const secret = await w.personal('maker-internal-id', '秘密係'), shared = w.tool('shared.tool', 'MIT', { status: 'verified' });
  for (const id of ['shared.tool', P(1), P(2)]) verify(`${id}@1.0.0`);
  const open = await publish('test.open', [P(1), shared]), mixed = await publish('test.mixed', [secret, P(2)]), plain = await publish('test.plain');
  assert.deepEqual(await page_(open), { packages: [] }, 'a version that is not reviewed is still not shown');
  for (const key of [open, mixed, plain]) verify(key);

  const two = await page_(open), one = await page_(mixed);
  assert.equal(two.packages[0].packageKey, open);
  assert.deepEqual(parents(two).sort(byText), [['Agent 1', `/noah?package=${encodeURIComponent(`${P(1)}@1.0.0`)}`], ['道具 shared.tool', '/noah?package=shared.tool%401.0.0']].sort(byText));
  assert.deepEqual(parents(one).sort(byText), [['Agent 2', `/noah?package=${encodeURIComponent(`${P(2)}@1.0.0`)}`], 'hidden'].sort(byText));
  assert.ok(two.lineageCast.faces['p:test.open']);
  assert.doesNotMatch(JSON.stringify([two, one]), /maker-internal-id|personal:|秘密係/u);
  assert.ok(!JSON.stringify(one).includes(secret.split(':').at(-1)));

  // 親の記録が無い包みは、今までどおり包みだけ。無い版は空。
  const before = async (key) => ({ packages: await skyToolPackageStore(w.db).listRegistry({ packageKey: key }) });
  assert.deepEqual(await page_(plain), await before(plain));
  assert.deepEqual(await page_('missing@1.0.0'), { packages: [] });
  // 親子の表が無い時も、返事は返る。
  w.sql.exec('DROP TABLE noah_agent_parents');
  assert.deepEqual(await page_(open), await before(open));
  // 合わせる入口の印は、設定が開いている時だけ付く。家系の記録が無い包みにも付く。
  assert.deepEqual([(await noahPackagePageReply(w.db, plain, { now: w.time, combinations: () => [], geneMerge: true })).geneMerge, (await page_(plain)).geneMerge], [true, undefined]);
  // 本番の入口も、同じ関数を通す。
  assert.match(readFileSync(new URL('../app/api/sky/tool-registry/route.ts', import.meta.url), 'utf8'), /packageKey \? await noahPackagePageReply\(database\(\), packageKey, \{ geneMerge: noahGeneOpen\(\) \}\)/u);
});

void test('another maker\'s Agent is a choice only while its review is valid: a waiting or expired one shows no name', async (t) => {
  const w = await world(t);
  w.tool('waiting.secret', 'MIT', { status: 'published_declared', name: '審査待ちの名前' });
  w.tool('expired.secret', 'MIT', { name: '期限切れの名前', expires: w.time() - 1 });
  w.tool('ok.tool', 'MIT', { name: '審査を通った名前', expires: w.time() + 60_000 });
  w.tool('ok.tool', 'MIT', { status: 'published_declared', version: '2.0.0', at: 2, name: '次の版の名前' });
  for (const q of ['審査待ち', '期限切れ', '次の版']) assert.doesNotMatch(JSON.stringify((await w.get({ q })).body), /secret|の名前/u, q);
  assert.deepEqual((await w.get({ q: '審査を通った' })).body.choices.map((row) => row.key), ['ok.tool'], 'a newer waiting version never hides the reviewed one');
  for (const key of ['waiting.secret', 'expired.secret']) assert.equal((await w.give([key, P(1)])).status, 404, key);
  // 作者本人は、審査を待っている自分の物を選べる。
  w.tool('waiting.mine', 'MIT', { user: 'alice', status: 'published_declared', name: '自分の審査待ち' });
  assert.deepEqual((await w.get({ q: '自分の審査待ち' })).body.choices.map((row) => row.key), ['waiting.mine']);
});
