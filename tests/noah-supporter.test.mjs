// 応援した人の段（W-company-capital-4・5。R-company-capital-03）。照合済みの応援だけで付き、額では変わらず、返金・取り消しで外れる。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { akiraFixture } from './fixtures/noah/akira.mjs';

const ddl = (name) => readFileSync(new URL(`../drizzle/${name}`, import.meta.url), 'utf8');
const plain = (sql) => sql.replaceAll('--> statement-breakpoint', '');
const AGENT = 'tool-agent-1', EARLY = 'tool-agent-2', CREATOR = 'creator-1', FAN = 'fan-1';
const DAY = 86_400_000;
let n = 0;
const rid = () => `20000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;

function setup(t, { table = true } = {}) {
  const makers = { [AGENT]: CREATOR, [EARLY]: CREATOR, 'other-agent': 'creator-2' };
  const f = akiraFixture(t, { agentFacts: { agent: async (ref) => ({ maker: makers[ref] ?? null, companyRun: false }) }, support: { open: true, pool: null } });
  f.sql.exec(plain(ddl('0086_noah_supports.sql')));
  if (table) for (let i = 0; i < 2; i += 1) f.sql.exec(plain(ddl('0103_noah_supporters.sql')));
  const see = async (who, agentRef = AGENT) => (await f.call(who, 'GET', `?support=${agentRef}`)).body;
  const supporter = async (who) => (await see(who)).supporter;
  const perks = (extra = {}, who = CREATOR) => f.post(who, { action: 'support.perks', agentRef: AGENT, earlyAgentRef: null, monthlyRequest: true, nameListed: true, ...extra });
  /** 応援して、請求が済む（照合済み）所まで進める。 */
  async function support(who, total) {
    // 1 回の請求の下限と、月の上限（30,000 円）の外の額は、応援の記録の額だけを書き替えて作る。
    const amount = Math.min(Math.max(total, 100), 900);
    f.method(who);
    assert.equal((await f.post(who, { action: 'settings', capMinor: 30_000 })).status, 200);
    const given = await f.post(who, { action: 'support.create', request: rid(), agentRef: AGENT, amount });
    assert.equal(given.status, 200, JSON.stringify(given.body));
    f.sql.prepare('UPDATE noah_supports SET amount_minor=? WHERE id=?').run(total, given.body.support.id);
    return given.body.support;
  }
  /** 本物の道で、明細にまとめて請求を済ませる・全額を返金する。 */
  async function pay(who) {
    const formed = await f.store.formStatement({ ownerId: who, cause: 'threshold' });
    await f.store.simulateCollection(formed.statement.id);
  }
  const refund = (id) => f.store.refundLine(f.sql.prepare('SELECT line_id FROM noah_supports WHERE id=?').get(id).line_id, 'operator-1');
  const request = (who, body = 'この道具を足してください', id = rid()) => f.post(who, { action: 'support.request', request: id, agentRef: AGENT, body });
  const name = (who, value) => f.post(who, { action: 'support.name', agentRef: AGENT, name: value });
  return { ...f, see, supporter, perks, support, pay, refund, request, name };
}

void test('the migration is the same in both lineages, only adds, and runs twice without change', () => {
  const sql = ddl('0103_noah_supporters.sql');
  assert.equal(sql, readFileSync(new URL('../drizzle-main/0103_noah_supporters.sql', import.meta.url), 'utf8'));
  assert.doesNotMatch(sql, /\b(?:INSERT|UPDATE|DELETE|DROP|ALTER)\b/iu);
  assert.doesNotMatch(sql.replaceAll(/^--.*$/gmu, ''), /amount|minor/iu);
});

void test('1 yen and 100,000 yen give the same tier; the tier opens only after the money is verified', async (t) => {
  const f = setup(t);
  assert.equal((await f.perks()).status, 200);
  const seen = {};
  for (const [who, amount] of [['fan-small', 1], ['fan-large', 100_000]]) {
    await f.support(who, amount);
    // 応援しただけ（請求の前）では、段は付かない。
    assert.equal((await f.supporter(who)).supporter, false);
    await f.pay(who);
    seen[who] = await f.supporter(who);
  }
  assert.equal(seen['fan-small'].supporter, true);
  assert.deepEqual(seen['fan-small'], seen['fan-large']);
  // 応援していない人・サインインしていない人には、段も、新しい版の番号も出ない。
  for (const who of ['stranger', null]) {
    const view = await f.supporter(who);
    assert.deepEqual([view.supporter, view.earlyAgentRef, view.inbox], [false, null, []]);
  }
});

void test('the same support sent twice counts once, and a refund or a cancel removes the tier and the name', async (t) => {
  const f = setup(t);
  await f.perks({ earlyAgentRef: EARLY });
  const given = await f.support(FAN, 500);
  assert.equal((await f.post(FAN, { action: 'support.create', request: given.id, agentRef: AGENT, amount: 500 })).body.duplicate, true);
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_supports').get().n, 1);
  await f.pay(FAN);
  assert.equal((await f.supporter(FAN)).earlyAgentRef, EARLY);
  assert.equal((await f.name(FAN, 'はな')).status, 200);
  assert.deepEqual((await f.supporter(null)).names, ['はな']);
  // 返金。
  await f.refund(given.id);
  const after = await f.supporter(FAN);
  assert.deepEqual([after.supporter, after.earlyAgentRef, after.names], [false, null, []]);
  assert.equal((await f.request(FAN)).status, 403);
  assert.equal((await f.name(FAN, 'また')).status, 403);
  // 取り消し。
  const second = await f.support('fan-2', 100);
  await f.post('fan-2', { action: 'support.cancel', support: second.id });
  assert.equal((await f.supporter('fan-2')).supporter, false);
});

void test('one request a month per person, even when sent at the same time; a resend is not a second one', async (t) => {
  const f = setup(t);
  await f.perks();
  await f.support(FAN, 100);
  await f.pay(FAN);
  assert.equal((await f.request('stranger')).status, 403);
  assert.equal((await f.request(CREATOR)).status, 403);
  const results = await Promise.all([f.request(FAN, '一つ目'), f.request(FAN, '二つ目'), f.request(FAN, '三つ目')]);
  assert.deepEqual(results.map((r) => r.status).toSorted((a, b) => a - b), [200, 409, 409]);
  const row = f.sql.prepare('SELECT * FROM noah_supporter_requests').get();
  assert.equal((await f.request(FAN, row.body, row.id)).body.duplicate, true);
  assert.equal((await f.request(FAN, '違う文', row.id)).status, 409);
  assert.equal((await f.supporter(FAN)).requestSent, true);
  // 読めるのは作った人だけ。送った人の口座の番号は返さない。
  const view = await f.supporter(CREATOR);
  assert.deepEqual(view.inbox.map((item) => item.body), [row.body]);
  assert.ok(!JSON.stringify(view).includes(FAN));
  assert.deepEqual((await f.supporter(FAN)).inbox, []);
  // 次の月は、また 1 つ。
  f.advance(31 * DAY);
  assert.equal((await f.request(FAN, '来月の分')).status, 200);
  for (const bad of ['', ' ', 'あ'.repeat(501), 'a\u200bb', 5]) assert.equal((await f.request(FAN, bad)).status, 400);
});

void test('only the maker chooses what opens; closed items stay closed; the new version must be another Agent of the same maker', async (t) => {
  const f = setup(t);
  await f.support(FAN, 100);
  await f.pay(FAN);
  // まだ選んでいない時は、段はあるが、何も開かない。
  const before = await f.supporter(FAN);
  assert.deepEqual([before.supporter, before.perks], [true, { earlyVersion: false, monthlyRequest: false, nameListed: false }]);
  assert.equal((await f.request(FAN)).status, 403);
  assert.equal((await f.name(FAN, 'はな')).status, 403);
  assert.equal((await f.perks({}, FAN)).status, 403);
  for (const early of [AGENT, 'other-agent', 'nobody-agent']) assert.equal((await f.perks({ earlyAgentRef: early })).status, 409, early);
  assert.equal((await f.perks({ monthlyRequest: 'yes' })).status, 400);
  assert.equal((await f.perks({ earlyAgentRef: EARLY })).status, 200);
  assert.equal((await f.name(FAN, 'はな')).status, 200);
  for (const bad of ['', 'あ'.repeat(31), 'https://a.example', 'me@a.example', 'a\nb']) assert.equal((await f.name(FAN, bad)).status, 400, bad);
  // 本人が消すと、行も残らない。
  assert.equal((await f.name(FAN, null)).status, 200);
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_supporter_names').get().n, 0);
  // 作った人が閉じると、名前は出ない。
  await f.name(FAN, 'はな');
  await f.perks({ nameListed: false });
  assert.deepEqual((await f.supporter(null)).names, []);
});

void test('when the tier cannot be read, support still works as before', async (t) => {
  const f = setup(t, { table: false });
  const summary = await f.see(FAN);
  assert.equal(summary.supporter, null);
  assert.equal(summary.canSupport, true);
  assert.equal((await f.request(FAN)).status, 404);
  const g = setup(t);
  g.sql.exec('ALTER TABLE noah_supporter_perks RENAME COLUMN name_listed TO broken');
  assert.equal((await g.see(FAN)).supporter, null);
  assert.equal((await g.see(FAN)).canSupport, true);
});

void test('every text of the supporter box is in the dictionary of 6 languages', async () => {
  const { NOAH_SUPPORT_MESSAGES } = await import('../lib/noah-i18n-support.ts');
  const source = readFileSync(new URL('../components/noah-supporter-box.tsx', import.meta.url), 'utf8').replaceAll(/\/\*[\s\S]*?\*\/|\/\/.*$/gmu, '');
  const used = [...source.matchAll(/'([^'\n]*[぀-ヿ一-鿿][^'\n]*)'/gu)].map((m) => m[1]);
  assert.ok(used.length > 20);
  for (const text of used) assert.equal(NOAH_SUPPORT_MESSAGES[text]?.length, 5, text);
});
