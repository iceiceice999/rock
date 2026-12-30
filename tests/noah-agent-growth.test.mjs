// Agent の成長（作業票 202）。使われた記録だけで増える事を、本物の表の定義で確かめる。通信しない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { d1 } from './fixtures/noah/sns.mjs';
import { screen } from './fixtures/noah/screen.mjs';
import { noahAgentGrowth, readNoahUseCounts } from '../lib/noah-agent-growth.ts';
import { createNoahFeedbackApi } from '../lib/noah-feedback.ts';
import { NOAH_GROWTH_MESSAGES } from '../lib/noah-i18n-growth.ts';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const DAY = 86_400_000, T0 = Date.UTC(2026, 11, 1, 3), AGENT = `project-${'a'.repeat(64)}`;
function world(t) {
  const sql = new DatabaseSync(':memory:'); t.after(() => sql.close());
  sql.exec('PRAGMA foreign_keys=OFF; PRAGMA ignore_check_constraints=ON; CREATE TABLE sky_social_profiles(id TEXT PRIMARY KEY,owner_id TEXT UNIQUE,name TEXT)');
  for (const name of ['0043_noah_runner', '0046_noah_feedback', '0047_noah_connections', '0048_noah_asks']) sql.exec(read(`../drizzle-main/${name}.sql`));
  // 使う列だけを渡し、ほかの「空にできない列」は、型に合う値で埋める。
  let n = 0;
  const put = (table, row) => {
    const all = { ...Object.fromEntries(sql.prepare(`PRAGMA table_info(${table})`).all().filter((c) => c.notnull && c.dflt_value === null).map((c) => [c.name, c.type === 'INTEGER' ? 1 : `v${n += 1}`])), ...row };
    sql.prepare(`INSERT INTO ${table}(${Object.keys(all).join(',')}) VALUES(${Object.keys(all).map(() => '?').join(',')})`).run(...Object.values(all));
  };
  const linked = new Set();
  const w = { sql, db: d1(sql).db };
  w.ask = (owner, state, at, family = 'fam') => {
    const connection = `${owner}/${family}`;
    if (!linked.has(connection)) { linked.add(connection); put('noah_connections', { id: connection, owner_id: owner, family_key: family, state: 'connected' }); }
    put('noah_asks', { owner_id: owner, connection_id: connection, state, finished_at: ['queued', 'running', 'your_turn'].includes(state) ? null : at });
  };
  w.crown = (owner, enabled = 1, agent = AGENT) => put('noah_agent_crowns', { agent_id: agent, owner_id: owner, enabled });
  w.counts = (families = ['fam']) => readNoahUseCounts(w.db, AGENT, families);
  return w;
}

void test('数え方: 終わった回と失敗だけ。止めた・上限・分からない・途中は数えない。ほかの系列は入らない', async (t) => {
  const w = world(t);
  for (const state of ['succeeded', 'succeeded', 'failed', 'stopped', 'limit', 'unknown', 'queued', 'running']) w.ask('u1', state, T0);
  w.ask('u2', 'failed', T0);
  w.ask('u3', 'succeeded', T0, 'other');
  assert.deepEqual(await w.counts(), { accepted: 2, failed: 2, users: 1, again: 0, endorsed: 0 });
  assert.deepEqual((await w.counts(['fam', 'other'])).users, 2);
  assert.equal(await w.counts([]), null);
});

void test('また使った人: 最初の回から 30 日以内の、別の日だけ。境目も', async (t) => {
  const w = world(t);
  const uses = { same: [T0, T0 + 3_600_000], next: [T0, T0 + DAY], edge: [T0, T0 + 30 * DAY], late: [T0, T0 + 30 * DAY + 1], once: [T0] };
  for (const [owner, times] of Object.entries(uses)) for (const at of times) w.ask(owner, 'succeeded', at);
  w.ask('fail', 'succeeded', T0); w.ask('fail', 'failed', T0 + DAY);
  const counts = await w.counts();
  assert.deepEqual([counts.users, counts.again], [6, 2]);
});

void test('王冠: 使った人が、今付けている物だけ。使っていない人・取り消した人・ほかの Agent の王冠は数えない', async (t) => {
  const w = world(t);
  for (const owner of ['u1', 'u2', 'u3']) w.ask(owner, 'succeeded', T0);
  w.crown('u1'); w.crown('u2', 0); w.crown('stranger'); w.crown('u3', 1, 'agent-other');
  assert.equal((await w.counts()).endorsed, 1);
});

void test('行の順を変えても、同じ数になる', async (t) => {
  const rows = [['a', 'succeeded', T0], ['a', 'succeeded', T0 + 2 * DAY], ['b', 'failed', T0], ['c', 'succeeded', T0 + DAY]];
  const one = world(t), two = world(t);
  for (const row of rows) one.ask(...row);
  for (const row of [...rows].reverse()) two.ask(...row);
  assert.deepEqual(await one.counts(), await two.counts());
});

void test('成長: 5 人から出る。レベルは、終わった回の 3 乗根。あと何回かが合う', () => {
  const at = (accepted, more = {}) => noahAgentGrowth({ accepted, failed: 0, users: 5, again: 0, endorsed: 0, ...more });
  assert.equal(at(100, { users: 4 }), null);
  assert.deepEqual([5, 7, 8, 26, 27, 1000].map((n) => [at(n).level, at(n).left]), [[1, 3], [1, 1], [2, 19], [2, 1], [3, 37], [10, 331]]);
  assert.deepEqual([at(1_000_000).level, at(1_000_000).left], [100, null]);
});

void test('成長: 使われるほど増え、失敗では増えない。壊れた数は出さない', () => {
  const base = { accepted: 30, failed: 0, users: 10, again: 2, endorsed: 1 }, start = noahAgentGrowth(base);
  assert.ok(noahAgentGrowth({ ...base, again: 8 }).lasting.score > start.lasting.score);
  assert.ok(noahAgentGrowth({ ...base, endorsed: 9 }).liked.score > start.liked.score);
  const failed = noahAgentGrowth({ ...base, failed: 30 });
  assert.equal(failed.level, start.level);
  assert.ok(failed.sure.score < start.sure.score);
  assert.equal(noahAgentGrowth({ ...base, again: 11 }), null);
  assert.equal(noahAgentGrowth({ ...base, endorsed: 11 }), null);
  assert.deepEqual([start.medal, start.scarf], [0, 0]);
  const loved = noahAgentGrowth({ accepted: 2000, failed: 10, users: 400, again: 300, endorsed: 380 });
  assert.deepEqual([loved.medal, loved.scarf], [2, 3]);
});

void test('入口: 最初の頁だけに付く。数えられなくても、口コミは読める。だれが使ったかは出ない', async (t) => {
  const w = world(t);
  for (let n = 0; n < 5; n += 1) w.ask(`secret-owner-${n}`, 'succeeded', T0);
  let broken = false, reads = 0;
  const api = createNoahFeedbackApi({ db: w.db, authenticate: async () => { throw Error('UNAUTHORIZED'); }, publicAgent: () => true, users: async () => 5,
    growth: async (id) => { reads += 1; if (broken) throw Error('x'); return noahAgentGrowth(await readNoahUseCounts(w.db, id, ['fam'])); } });
  const get = async (more = '') => { const r = await api(new Request(`https://noah.test/api/noah/feedback?agent=${AGENT}${more}`)); return { status: r.status, text: await r.text() }; };
  const first = await get();
  assert.equal(first.status, 200);
  assert.equal(JSON.parse(first.text).growth.level, 1);
  assert.doesNotMatch(first.text, /secret-owner/);
  assert.equal('growth' in JSON.parse((await get('&cursor=1:00000000-0000-4000-8000-000000000000')).text), false);
  assert.equal(reads, 1);
  broken = true;
  const kept = await get();
  assert.deepEqual([kept.status, JSON.parse(kept.text).growth], [200, null]);
});

void test('画面: レベル・3 つの力・飾り・数え方が出る。成長が無い時は、何も出ない', () => {
  const mount = (growth) => screen({ fetch: async () => ({ body: {} }) }).mount('components/noah-agent-growth.tsx', { growth });
  assert.equal(mount(null).text().trim(), '');
  assert.equal(mount(undefined).text().trim(), '');
  const page = mount(noahAgentGrowth({ accepted: 27, failed: 3, users: 9, again: 4, endorsed: 2 })), text = page.text();
  assert.match(text, /レベル 3[\s\S]*あと 37 回で、レベル 4/);
  assert.match(text, /30 回のうち 27 回、最後まで動きました/);
  assert.match(text, /9 人のうち 4 人が、30 日のうちにまた使いました/);
  assert.match(text, /9 人のうち 2 人が、王冠を付けました/);
  assert.match(text, /仕事の中身の合格ではありません/);
  assert.match(text, /まだ記録がありません/);
  assert.match(mount(noahAgentGrowth({ accepted: 2000, failed: 10, users: 400, again: 300, endorsed: 380 })).text(), /銀のメダル・えりまき 3 段/);
});

void test('言葉: 画面の文が全部 6 言語にある。差し込む数の名前が同じ。値段・遺伝子の言葉は無い', () => {
  const source = read('../components/noah-agent-growth.tsx').replace(/\/\*[\s\S]*?\*\//g, '');
  const used = [...source.matchAll(/'([^'\n]*[ぁ-んァ-ヶ一-龠][^'\n]*)'/g)].map((match) => match[1]);
  assert.deepEqual(new Set(used), new Set(Object.keys(NOAH_GROWTH_MESSAGES)));
  const slots = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort((a, b) => a.localeCompare(b));
  for (const [ja, others] of Object.entries(NOAH_GROWTH_MESSAGES)) {
    assert.equal(others.length, 5);
    for (const other of others) assert.deepEqual(slots(other), slots(ja), other);
    assert.doesNotMatch(ja, /評価額|値段|遺伝子|劣性|淘汰/);
  }
});
