// 応援した人に開く 2 つの物（W-company-capital-4・5。R-company-capital-06）。照合済みの応援だけで開き、返金・取り消し・負けた争いで外れる。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { akiraFixture } from './fixtures/noah/akira.mjs';
import { screen } from './fixtures/noah/screen.mjs';
import { createNoahSupporterStore, NOAH_SUPPORTER_LIMITS } from '../lib/noah-supporter-store.ts';

const ddl = (name) => readFileSync(new URL(`../drizzle/${name}`, import.meta.url), 'utf8');
const plain = (sql) => sql.replaceAll('--> statement-breakpoint', '');
const AGENT = 'tool-agent-1', CREATOR = 'creator-1', FAN = 'fan-1';
const DAY = 86_400_000;
let n = 0;
const rid = () => `20000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;

function setup(t, { table = true, open = true } = {}) {
  const makers = { [AGENT]: CREATOR, 'other-agent': 'creator-2' };
  const f = akiraFixture(t, { agentFacts: { agent: async (ref) => ({ maker: makers[ref] ?? null, companyRun: false }) }, support: { open, pool: null } });
  f.sql.exec(plain(ddl('0086_noah_supports.sql')));
  if (table) for (let i = 0; i < 2; i += 1) f.sql.exec(plain(ddl('0108_noah_supporters.sql')));
  const see = async (who, agentRef = AGENT) => (await f.call(who, 'GET', `?support=${agentRef}`)).body;
  const supporter = async (who) => (await see(who)).supporter;
  const perks = (extra = {}, who = CREATOR) => f.post(who, { action: 'support.perks', agentRef: AGENT, monthlyRequest: true, nameListed: true, ...extra });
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
  const sql = ddl('0108_noah_supporters.sql');
  assert.equal(sql, readFileSync(new URL('../drizzle-main/0108_noah_supporters.sql', import.meta.url), 'utf8'));
  assert.doesNotMatch(sql, /\b(?:INSERT|UPDATE|DELETE|DROP|ALTER)\b/iu);
  const body = sql.replaceAll(/^--.*$/gmu, '');
  assert.doesNotMatch(body, /amount|minor|early/iu);
  // 字数の上限（候補）は、表で縛らない。変える時に、表を作り直さなくてよいように。
  assert.doesNotMatch(body, /length\((?:body|name)\)/iu);
});

void test('1 yen and 100,000 yen give the same tier; the two items open only after the money is verified', async (t) => {
  const f = setup(t);
  assert.equal((await f.perks()).status, 200);
  const seen = {};
  for (const [who, amount] of [['fan-small', 1], ['fan-large', 100_000]]) {
    await f.support(who, amount);
    // 応援しただけ（請求の前）では、開かない。
    assert.equal((await f.supporter(who)).supporter, false);
    await f.pay(who);
    seen[who] = await f.supporter(who);
  }
  assert.equal(seen['fan-small'].supporter, true);
  assert.deepEqual(seen['fan-small'], seen['fan-large']);
  // 応援していない人・サインインしていない人には、開かない。
  for (const who of ['stranger', null]) {
    const view = await f.supporter(who);
    assert.deepEqual([view.supporter, view.inbox], [false, []]);
  }
});

void test('the same support sent twice counts once, and a refund or a cancel removes the tier and the name', async (t) => {
  const f = setup(t);
  await f.perks();
  const given = await f.support(FAN, 500);
  assert.equal((await f.post(FAN, { action: 'support.create', request: given.id, agentRef: AGENT, amount: 500 })).body.duplicate, true);
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_supports').get().n, 1);
  await f.pay(FAN);
  assert.equal((await f.supporter(FAN)).supporter, true);
  assert.equal((await f.name(FAN, 'はな')).status, 200);
  assert.deepEqual((await f.supporter(null)).names, ['はな']);
  // 返金。
  await f.refund(given.id);
  const after = await f.supporter(FAN);
  assert.deepEqual([after.supporter, after.names], [false, []]);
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
  // 字数は、コードが見る。ちょうど上限は通り、1 字でも超えたら断って、何も書かない。
  assert.deepEqual([NOAH_SUPPORTER_LIMITS.request, NOAH_SUPPORTER_LIMITS.name], [500, 30]);
  f.advance(31 * DAY);
  const count = () => f.sql.prepare('SELECT COUNT(*) AS n FROM noah_supporter_requests').get().n;
  const before = count();
  assert.equal((await f.request(FAN, 'あ'.repeat(NOAH_SUPPORTER_LIMITS.request + 1))).status, 400);
  assert.equal(count(), before);
  assert.equal((await f.request(FAN, 'あ'.repeat(NOAH_SUPPORTER_LIMITS.request))).status, 200);
  assert.equal((await f.name(FAN, 'あ'.repeat(NOAH_SUPPORTER_LIMITS.name + 1))).status, 400);
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_supporter_names').get().n, 0);
  assert.equal((await f.name(FAN, 'あ'.repeat(NOAH_SUPPORTER_LIMITS.name))).status, 200);
  for (const bad of ['', ' ', 'あ'.repeat(501), 'a\u200bb', 5]) assert.equal((await f.request(FAN, bad)).status, 400);
});

void test('only the maker chooses what opens; closed items stay closed; there is no third item', async (t) => {
  const f = setup(t);
  await f.support(FAN, 100);
  await f.pay(FAN);
  // まだ選んでいない時は、応援した人でも、何も開かない。
  const before = await f.supporter(FAN);
  assert.deepEqual([before.supporter, before.perks], [true, { monthlyRequest: false, nameListed: false }]);
  assert.equal((await f.request(FAN)).status, 403);
  assert.equal((await f.name(FAN, 'はな')).status, 403);
  assert.equal((await f.perks({}, FAN)).status, 403);
  assert.equal((await f.perks({ monthlyRequest: 'yes' })).status, 400);
  // 選べるのは 2 つだけ。ほかの項目を送ると断り、何も書かない。
  for (const extra of [{ earlyAgentRef: AGENT }, { earlyAgentRef: null }, { dailyRuns: 5 }]) assert.equal((await f.perks(extra)).status, 400);
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_supporter_perks').get().n, 0);
  assert.equal((await f.perks()).status, 200);
  assert.deepEqual(Object.keys((await f.supporter(FAN)).perks), ['monthlyRequest', 'nameListed']);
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
  assert.ok(used.length >= 20);
  for (const text of used) assert.equal(NOAH_SUPPORT_MESSAGES[text]?.length, 5, text);
});

void test('a dispute: open keeps the two items, a win keeps them, a loss removes them', async (t) => {
  for (const outcome of ['won', 'lost']) {
    const f = setup(t);
    await f.perks();
    const given = await f.support(FAN, 100);
    await f.pay(FAN);
    assert.equal((await f.name(FAN, 'はな')).status, 200);
    const { statement_id: statementId } = f.sql.prepare('SELECT l.statement_id FROM noah_supports s JOIN noah_akira_lines l ON l.id=s.line_id WHERE s.id=?').get(given.id);
    const dispute = { statementId, disputeRef: 'dp_1', actor: 'test' };
    // 争いが開いている間は、まだ決まっていないので、残る。
    await f.store.disputeOpened({ ...dispute, feeMinor: 0 });
    assert.deepEqual([(await f.supporter(FAN)).supporter, (await f.supporter(null)).names], [true, ['はな']]);
    await f.store.disputeClosed({ ...dispute, outcome });
    const won = outcome === 'won';
    const after = await f.supporter(FAN);
    assert.deepEqual([after.supporter, after.nameShown, (await f.supporter(null)).names], [won, won, won ? ['はな'] : []], outcome);
    assert.equal((await f.request(FAN)).status, won ? 200 : 403, outcome);
    assert.equal((await f.name(FAN, 'また')).status, won ? 200 : 403, outcome);
    assert.equal((await f.see(FAN)).totalMinor, won ? 100 : 0, outcome);
  }
});

void test('closed switch: the three actions are 404 and write nothing', async (t) => {
  const f = setup(t, { open: false });
  assert.equal((await f.perks()).status, 404);
  assert.equal((await f.request(FAN)).status, 404);
  assert.equal((await f.name(FAN, 'はな')).status, 404);
  assert.equal((await f.name(FAN, null)).status, 404);
  for (const table of ['noah_supporter_perks', 'noah_supporter_requests', 'noah_supporter_names']) {
    assert.equal(f.sql.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n, 0, table);
  }
});

void test('when the title moves, what the former maker opened is closed until the new maker chooses', async (t) => {
  const f = setup(t);
  await f.perks();
  await f.support(FAN, 100);
  await f.pay(FAN);
  assert.equal((await f.name(FAN, 'はな')).status, 200);
  assert.deepEqual((await f.supporter(null)).names, ['はな']);
  await f.store.titleRecord({ agentRef: AGENT, ownerId: 'creator-new', cause: 'operator', note: '試験のため、名義を移す記録です', actor: 'operator-1' });
  const view = await f.supporter(FAN);
  // 応援した人のまま（応援は照合済み）。開く物だけが閉じる。
  assert.deepEqual([view.supporter, view.perks, view.names], [true, { monthlyRequest: false, nameListed: false }, []]);
  assert.equal((await f.request(FAN)).status, 403);
  assert.equal((await f.name(FAN, 'また')).status, 403);
  assert.equal((await f.perks()).status, 403);
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_supporter_requests').get().n, 0);
  // 新しい作った人が選ぶと、開く。要望は、新しい作った人に届く。
  assert.equal((await f.perks({}, 'creator-new')).status, 200);
  assert.equal((await f.request(FAN, '新しい人へ')).status, 200);
  assert.deepEqual((await f.supporter('creator-new')).inbox.map((item) => item.body), ['新しい人へ']);
  assert.deepEqual((await f.supporter(CREATOR)).inbox, []);
});

void test('a title that moves after the maker was read cannot slip a request or a name through', async (t) => {
  const f = setup(t);
  await f.perks();
  await f.support(FAN, 100);
  await f.pay(FAN);
  // 作った人を読んだ直後に、名義が移る。読んだ答えは、前の作った人のまま。
  let moves = 0;
  const store = createNoahSupporterStore({
    db: f.db, realm: f.store.realm, now: f.deps.now,
    creatorOf: async () => {
      if (++moves === 1) await f.store.titleRecord({ agentRef: AGENT, ownerId: 'creator-new', cause: 'operator', note: '試験のため、名義を移す記録です', actor: 'operator-1' });
      return CREATOR;
    },
  });
  await assert.rejects(store.request(FAN, { request: rid(), agentRef: AGENT, body: '要望' }), { status: 403 });
  await assert.rejects(store.setName(FAN, { agentRef: AGENT, name: 'はな' }), { status: 403 });
  assert.equal(f.sql.prepare('SELECT (SELECT COUNT(*) FROM noah_supporter_requests) + (SELECT COUNT(*) FROM noah_supporter_names) AS n').get().n, 0);
});

void test('after a refund the person can still remove the name, and a new support does not bring it back by itself', async (t) => {
  const f = setup(t);
  await f.perks();
  const first = await f.support(FAN, 100);
  await f.pay(FAN);
  await f.name(FAN, 'はな');
  assert.equal((await f.supporter(FAN)).nameShown, true);
  await f.refund(first.id);
  // 本人にだけ、残っている名前を返す（消せるように）。ほかの人には出さない。
  const lost = await f.supporter(FAN);
  assert.deepEqual([lost.supporter, lost.name, lost.nameShown, lost.names], [false, 'はな', false, []]);
  for (const who of ['stranger', CREATOR, null]) assert.ok(!JSON.stringify(await f.supporter(who)).includes('はな'));
  // もう一度応援しても、選び直すまでは出ない。
  f.advance(DAY);
  await f.support(FAN, 100);
  await f.pay(FAN);
  const back = await f.supporter(FAN);
  assert.deepEqual([back.supporter, back.name, back.nameShown, back.names], [true, 'はな', false, []]);
  assert.equal((await f.name(FAN, 'はな')).status, 200);
  assert.deepEqual((await f.supporter(null)).names, ['はな']);
  // 応援した人のままの人が、もう 1 回応援しても、名前は出たまま。
  f.advance(DAY);
  await f.support(FAN, 100);
  await f.pay(FAN);
  assert.deepEqual((await f.supporter(null)).names, ['はな']);
});

void test('a refunded person can delete the stored name', async (t) => {
  const f = setup(t);
  await f.perks();
  const given = await f.support(FAN, 100);
  await f.pay(FAN);
  await f.name(FAN, 'はな');
  await f.refund(given.id);
  assert.equal((await f.name(FAN, null)).status, 200);
  assert.equal((await f.supporter(FAN)).name, null);
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_supporter_names').get().n, 0);
});

void test('the box: two items only, no request form for the maker, and a remove button after the tier is gone', async () => {
  const base = {
    supporter: true, isCreator: false, perks: { monthlyRequest: true, nameListed: true },
    requestSent: false, name: null, nameShown: false, names: [], inbox: [],
  };
  const sent = [];
  const mount = async (view) => {
    const page = screen().mount('components/noah-supporter-box.tsx', { agentRef: AGENT, view: { ...base, ...view }, busy: false, send: async (body) => { sent.push({ ...body }); return true; } });
    await page.flush();
    return page;
  };
  const buttons = (page) => page.find('button').map((node) => page.text(node));
  assert.deepEqual(buttons(await mount({})), ['要望を送る', '名前を出す']);
  const maker = await mount({ isCreator: true });
  assert.deepEqual(buttons(maker), ['名前を出す', '開く物を保存する']);
  assert.ok(!maker.text().includes('新しい版'));
  // 応援が外れた人には、残っている名前と、消すボタンだけ。
  const gone = await mount({ supporter: false, name: 'はな' });
  assert.deepEqual(buttons(gone), ['名前を消す']);
  assert.ok(gone.text().includes('はな'));
  await gone.press(gone.find('button')[0]);
  assert.deepEqual(sent, [{ action: 'support.name', agentRef: AGENT, name: null }]);
  // もう一度応援した人は、同じ名前のままでも、出すと選び直せる。出ている間は押せない。
  const again = await mount({ name: 'はな' }), shown = await mount({ name: 'はな', nameShown: true });
  const show = (page) => page.find('button').find((node) => page.text(node) === '名前を出す').props.disabled;
  assert.deepEqual([show(again), show(shown)], [false, true]);
});
