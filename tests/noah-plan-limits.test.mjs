// つなげる数を、料金ごとのカードの数にする（task 113）: 無料 6・有料 50。同じカードの中の接続は 1。上限は、新しくつなぐ時にだけ見る。
// 世界は、台帳・合成の接続先・本番と同じ migration の表。つなぐのは、本物の入口（POST /api/noah/connect）。
// 仕様: docs/noah/spec-110-shelf.md の 8 章、codex/tasks/113-noah-plan-limits.md の合格条件。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createNoahAskService } from '../lib/noah-ask.ts';
import { noahToolSha256 } from '../lib/noah-form.ts';
import { createNoahShelfApi } from '../lib/noah-shelf-api.ts';
import { NOAH_ASK_END_MESSAGES } from '../lib/noah-ask-store.ts';
import { createNoahSweep, noSweep, NOAH_SWEEP_LIMITS } from '../lib/noah-sweep.ts';
import { parseNoahFlags } from '../lib/noah-flags.ts';
import { NOAH_PLAN_SOURCE, noahPlanActive, noahPlanSourceWithEsim } from '../lib/noah-plan.ts';
import { NOAH_DEVICE_ACTIVE, noahDeviceActiveText, parseNoahShelfFlags } from '../lib/noah-shelf.ts';
import { NOAH_LOCALES } from '../lib/noah-i18n-core.ts';
import { NOAH_MESSAGES, noahTranslate } from '../lib/noah-i18n.ts';
import * as ownerIntent from '../lib/owner-intent.ts';
import * as askView from '../lib/noah-ask-view.ts';
import * as botNotice from '../lib/noah-bot-notice.ts';
import * as formLib from '../lib/noah-form.ts';
import * as readyView from '../lib/noah-ready-view.ts';
import * as surface from '../lib/noah-surface.ts';
import * as shelfView from '../lib/noah-shelf-view.ts';
import { mcpServer, tool } from './fixtures/noah/mcp-server.mjs';
import { world, familyId, hostOf, uuid, OPEN, ORIGIN } from './fixtures/noah/connect-world.mjs';
import { screen } from './fixtures/noah/screen.mjs';

const REVIEWER = 'reviewer-a', MINUTE = 61_000;
const FULL = '無料でつなげるのは 6 個までです。使っていないものを切ると、空きができます。';
/** 有料の本人（試験の読み方。本物の読み方は、本人が決めるまで置かない）。 */
const PAID = new Set(['owner-p']);
const OPEN_PLAN = { open: true, source: async (owner) => PAID.has(owner) };
const lookup = () => tool('lookup', true, { description: 'Looks up a player.', inputSchema: { type: 'object', required: ['query'], properties: { query: { type: 'string', maxLength: 200 } } } });
const shaOf = (d) => noahToolSha256({ name: d.name, description: d.description ?? '', inputSchema: d.inputSchema, readOnly: d.annotations?.readOnlyHint === true });

/** 9 つの系列。系列 7 と 8 を、審査者が動かして、2 つの工程をつなぐカード（pkg:pair）にしてある。 */
async function plans(t, planLimits = OPEN_PLAN, count = 9) {
  const definition = lookup();
  const servers = Object.fromEntries(Array.from({ length: count }, (_, i) => [hostOf(i + 1), mcpServer({ tools: [definition] })]));
  const w = await world(t, servers, { reviewers: [REVIEWER], env: { ...OPEN, NOAH_SHELF_PUBLIC: 'true' }, planLimits });
  const waiting = [], reviewer = w.as(REVIEWER, { waitUntil: (work) => { waiting.push(work); } });
  for (const family of [7, 8]) {
    assert.equal((await reviewer.connect(familyId(family), uuid(900 + family))).body.state, 'connected');
    await reviewer.ask({ id: uuid(950 + family), connectionId: uuid(900 + family), form: { tool: 'lookup', toolSha256: await shaOf(definition), input: { query: 'x' } }, screen: 'narrow' });
    await Promise.all(waiting.splice(0));
    w.f.advance(MINUTE);
  }
  const handler = createNoahShelfApi({ db: w.f.db, now: w.f.time, reviewers: [REVIEWER], flags: parseNoahFlags(OPEN), shelfFlags: parseNoahShelfFlags({}), authenticate: async () => REVIEWER });
  const post = async (body) => (await handler(new Request(`${ORIGIN}/api/noah/shelf`, { method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'application/json', 'X-Rock-Owner-Scope': await ownerIntent.ownerScopeFor(REVIEWER) }, body: JSON.stringify(body) }))).json();
  const step = (family, consumes, produces) => ({ ref: { kind: 'family', familyId: familyId(family), tool: 'lookup' }, consumes: [consumes], produces, ownerMinutes: 0 });
  await post({ action: 'put', revision: null, package: {
    schema: 'noah-package/1', id: 'pkg:pair', shelf: 'earn', topic: 'research', title: '調べて、まとめる', promise: 'テーマを渡すと、調べた要点のメモが返ります。', give: 'テーマ', get: 'メモ',
    have: ['topic'], want: 'notes', steps: [step(7, 'topic', 'summary'), step(8, 'summary', 'notes')], checks: [{ id: 'has-notes', text: 'メモが返っている', judge: 'rule' }], position: 1, status: 'draft', revision: 1,
  } });
  assert.equal((await post({ action: 'verify', id: 'pkg:pair', revision: 1 })).status, 'verified');
  w.clear();
  /** その本人として、系列 family につなぐ（packageId: カードから始めた時）。 */
  let n = 0;
  const connect = async (owner, family, packageId) => {
    w.f.advance(MINUTE);
    const a = w.as(owner);
    const plan = await a.plan(familyId(family));
    // 画面の試験の台が作る操作 ID（…0001 から）と重ならないように、500 から。
    return a.raw({ id: uuid(500 + ++n), agentId: familyId(family), planSha256: plan.body.planSha256, ...(packageId ? { packageId } : {}) });
  };
  return { w, connect };
}
const state = (reply) => [reply.status, reply.body.state ?? null, reply.body.error ?? null];

void test('the table: the migration is the contract, and both migration folders carry the same file', () => {
  const contract = readFileSync(new URL('../docs/contracts/noah-shelf-v1.sql', import.meta.url), 'utf8');
  const migration = readFileSync(new URL('../drizzle/0053_noah_package_connections.sql', import.meta.url), 'utf8');
  assert.equal(migration, readFileSync(new URL('../drizzle-main/0053_noah_package_connections.sql', import.meta.url), 'utf8'));
  const from = (sql) => sql.slice(sql.indexOf('CREATE TABLE IF NOT EXISTS noah_package_connections'), sql.indexOf('CREATE INDEX IF NOT EXISTS noah_package_connections_package') + 100);
  assert.equal(from(migration), from(contract));
  // 料金の読み方は、本人が決めるまで置かない。読み方が無い間は、切り替えを開けても使わない。
  assert.equal(NOAH_PLAN_SOURCE, null);
  assert.equal(noahPlanActive({ open: true, source: NOAH_PLAN_SOURCE }), false);
});

void test('done (113): a free person connects six cards, the seventh is 409 with the words; a second connection in the same card passes; cutting one makes room', async (t) => {
  const { w, connect } = await plans(t);
  for (const family of [1, 2, 3, 4, 5]) assert.deepEqual(state(await connect('owner-f', family)), [200, 'connected', null], `family ${family}`);
  // 6 枚目は、カード（pkg:pair）から始めた接続。
  assert.deepEqual(state(await connect('owner-f', 7, 'pkg:pair')), [200, 'connected', null]);
  const listed = await w.as('owner-f').list();
  assert.deepEqual(listed.body.cards, { live: 6, limit: 6, plan: 'free' });
  // 同じカードの 2 本目（系列 8）は、カードの数を増やさないので通る。
  assert.deepEqual(state(await connect('owner-f', 8, 'pkg:pair')), [200, 'connected', null]);
  assert.deepEqual((await w.as('owner-f').list()).body.cards, { live: 6, limit: 6, plan: 'free' });
  assert.deepEqual(w.f.sql.prepare('SELECT p.package_id, c.family_key FROM noah_package_connections p JOIN noah_connections c ON c.id = p.connection_id ORDER BY c.family_key').all().map((row) => ({ ...row })),
    [{ package_id: 'pkg:pair', family_key: familyId(7) }, { package_id: 'pkg:pair', family_key: familyId(8) }]);
  // 7 枚目は 409。行を作らない。相手へ送らない。
  const before = w.rows().length, sent = w.net.hosts.length;
  assert.deepEqual(state(await connect('owner-f', 6)), [409, null, FULL]);
  assert.deepEqual([w.rows().length, w.net.hosts.filter((host) => host === hostOf(6)).length - w.net.hosts.slice(0, sent).filter((host) => host === hostOf(6)).length], [before, 0]);
  // 1 枚切ると、つなげる。もうつないである物は、上限を理由に切らない。
  const first = w.rows("owner_id='owner-f' AND family_key=?", familyId(1))[0];
  assert.equal((await w.as('owner-f').act(first.id, 'disconnect', first.revision)).status, 200);
  assert.deepEqual(state(await connect('owner-f', 6)), [200, 'connected', null]);
  assert.equal(w.rows("owner_id='owner-f' AND disconnected_at IS NULL").length, 7);
});

void test('two steps of one verified package share the last slot, and a replay cannot attach another package', async t => {
  const { w, connect } = await plans(t);
  for (const family of [1, 2, 3, 4, 5]) assert.equal((await connect('owner-f', family)).body.state, 'connected');
  const batch = w.f.db.batch.bind(w.f.db);
  let release;
  let waiting = new Promise(resolve => { release = resolve; });
  let arrived = 0, tail = Promise.resolve();
  w.f.db.batch = async statements => {
    if (++arrived === 2) release();
    await waiting;
    const write = tail.then(() => batch(statements));
    tail = write.catch(() => {});
    return write;
  };
  const steps = await Promise.all([7, 8].map(family => connect('owner-f', family, 'pkg:pair')));
  assert.ok(steps.every(({ status, body }) => status === 200 && body.state === 'connected'));
  assert.equal((await w.as('owner-f').list()).body.cards.live, 6);

  const owner = w.as('owner-p');
  const agentId = familyId(7), planSha256 = (await owner.plan(agentId)).body.planSha256, id = uuid(999);
  arrived = 0;
  waiting = new Promise(resolve => { release = resolve; });
  // Wait until the unpackaged request is queued before sending the replay.
  let firstArrived;
  const first = new Promise(resolve => { firstArrived = resolve; });
  const queued = w.f.db.batch.bind(w.f.db);
  w.f.db.batch = statements => {
    firstArrived();
    return queued(statements);
  };
  const original = owner.raw({ id, agentId, planSha256 });
  await first;
  const replayed = owner.raw({ id, agentId, planSha256, packageId: 'pkg:pair' });
  assert.ok((await Promise.all([original, replayed])).every(({ status }) => status === 200));
  assert.equal(w.f.sql.prepare('SELECT COUNT(*) AS n FROM noah_package_connections WHERE connection_id=?').get(id).n, 0);
  assert.equal((await owner.get(id)).body.state, 'connected');
});

void test('a package retired between the limit check and the write does not get a connection', async t => {
  const { w, connect } = await plans(t);
  const batch = w.f.db.batch.bind(w.f.db);
  w.f.db.batch = statements => {
    w.f.sql.prepare("UPDATE noah_packages SET status='retired' WHERE id='pkg:pair'").run();
    return batch(statements);
  };
  assert.equal((await connect('owner-p', 7, 'pkg:pair')).status, 409);
  assert.equal(w.rows("owner_id='owner-p'").length, 0);
  assert.equal(w.net.hosts.length, 0);
});

void test('a paid person goes past six; a card that does not hold that agent counts as its own; a malformed card ID is refused', async (t) => {
  const { w, connect } = await plans(t);
  for (const family of [1, 2, 3, 4, 5, 6, 9]) assert.deepEqual(state(await connect('owner-p', family)), [200, 'connected', null], `family ${family}`);
  assert.deepEqual((await w.as('owner-p').list()).body.cards, { live: 7, limit: null, plan: 'paid' });
  // 系列 1 を持たないカードの ID を付けても、カードの中の接続にはならない。
  for (const family of [1, 2, 3, 4, 5]) await connect('owner-f', family, 'pkg:pair');
  assert.equal(w.f.sql.prepare("SELECT COUNT(*) n FROM noah_package_connections p JOIN noah_connections c ON c.id = p.connection_id WHERE c.owner_id='owner-f'").get().n, 0);
  assert.deepEqual((await w.as('owner-f').list()).body.cards, { live: 5, limit: 6, plan: 'free' });
  assert.equal((await connect('owner-f', 6, 'pkg:Bad')).status, 400);
  assert.equal((await connect('owner-f', 6, 42)).status, 400);
});

void test('task 279: a paid person (eSIM) connects the 51st and beyond; a free person still stops at the seventh; the safety fences stay', async (t) => {
  const { w, connect } = await plans(t, OPEN_PLAN, 56);
  for (let family = 1; family <= 55; family++) {
    if (family === 7 || family === 8) continue; // 7 と 8 は、準備で、審査者が使っている系列
    assert.equal((await connect('owner-p', family)).body.state, 'connected', `family ${family}`);
  }
  const cards = (await w.as('owner-p').list()).body.cards;
  assert.deepEqual(cards, { live: 53, limit: null, plan: 'paid' }, 'past 50 without a limit');
  const ui = screen({ fetch: w.browser({ user: 'owner-p' }), modules: MODULES, now: w.f.time() });
  const list = ui.mount('components/noah-ready.tsx');
  await list.flush();
  const connectedLinks = () => list.nodes(list.find('section').find(section => section.props['aria-labelledby'] === 'noah-ready-connected'))
    .filter(node => node.type === 'a' && list.text(node) === '頼む');
  const oldest = (links) => links.find(link => link.props.href === `/noah/ready/agent?id=${encodeURIComponent(familyId(1))}`);
  assert.equal(connectedLinks().length, 50);
  assert.equal(oldest(connectedLinks()), undefined);
  const more = list.find('button').find(button => button.props['aria-label']?.includes('続きを読む'));
  await list.press(more);
  assert.equal(connectedLinks().length, 53);
  assert.ok(oldest(connectedLinks()));
  assert.ok(ui.calls.some(call => call.url.startsWith('/api/noah/connect?cursor=')));
  assert.ok(list.text().includes('53 個（無限）'));
  const detail = ui.mount('components/noah-ready-detail.tsx', { id: familyId(1) });
  await detail.flush();
  await detail.click('切る');
  assert.equal((await w.as('owner-p').list()).body.cards.live, 52);
  // 無料は、同じ世界でも 7 個目で止まる（無料の 6 は変えない）。
  for (const family of [1, 2, 3, 4, 5, 6]) assert.equal((await connect('owner-f', family)).body.state, 'connected');
  assert.deepEqual(state(await connect('owner-f', 9)), [409, null, FULL]);
  // 安全のための柵（1 分に 10 本）は、有料でも効く: 時計を進めずに続けると、11 本目で止まる。
  PAID.add('owner-q');
  const quick = w.as('owner-q');
  const outcomes = [];
  for (let family = 10; family <= 21; family++) {
    const planned = await quick.plan(familyId(family));
    const reply = await quick.raw({ id: uuid(800 + family), agentId: familyId(family), planSha256: planned.body.planSha256 });
    outcomes.push([reply.status, reply.body.error ?? null]);
  }
  // 10 本は通り、11 本目から、1 分の柵（noahConnectGate の minute）で止まる。数の上限（live）では止まらない。
  assert.deepEqual(outcomes.slice(0, 10).map(([status]) => status), Array(10).fill(200), JSON.stringify(outcomes));
  assert.deepEqual(outcomes[10], [429, '続けてつなぎすぎています。少し待ってから試してください。'], JSON.stringify(outcomes));
});

void test('task 279: while the switch NOAH_PLAN_LIMITS is closed, an eSIM holder keeps today\'s limit (50), not unlimited', async (t) => {
  const esimOnly = noahPlanSourceWithEsim(null, async () => true);
  const { w, connect } = await plans(t, { open: false, source: esimOnly }, 54);
  let connected = 0;
  for (let family = 1; family <= 54 && connected < 50; family++) {
    if (family === 7 || family === 8) continue;
    assert.equal((await connect('owner-e', family)).body.state, 'connected', `family ${family}`);
    connected += 1;
  }
  assert.deepEqual(state(await connect('owner-e', 54)), [409, null, 'つながっているものが多すぎます。使っていないものを切ってください。'], 'the 51st stops at today\'s limit');
  assert.equal('cards' in (await w.as('owner-e').list()).body, false, 'no card counts while closed');
});

void test('task 279: paid is read from the teikibin ledger OR the eSIM entitlement; the switch NOAH_PLAN_LIMITS stays closed', async () => {
  const ledger = (answer) => async () => answer;
  const esim = (answer) => async () => { if (answer instanceof Error) throw answer; return answer; };
  // eSIM だけ（定期便の台帳は、読み方なし・読めない・無料）でも有料。
  assert.equal(await noahPlanSourceWithEsim(null, esim(true))('o'), true);
  assert.equal(await noahPlanSourceWithEsim(ledger(null), esim(true))('o'), true);
  assert.equal(await noahPlanSourceWithEsim(ledger(false), esim(true))('o'), true);
  // 定期便の台帳だけでも有料（今までどおり）。
  assert.equal(await noahPlanSourceWithEsim(ledger(true), esim(false))('o'), true);
  assert.equal(await noahPlanSourceWithEsim(ledger(true), esim(new Error('table missing')))('o'), true, 'eSIM を読めなくても、台帳の答えは使う');
  // どちらでもない。台帳が false なら無料。台帳が読めない・無い時は null（全員を無料に倒さない）。
  assert.equal(await noahPlanSourceWithEsim(ledger(false), esim(false))('o'), false);
  assert.equal(await noahPlanSourceWithEsim(ledger(null), esim(false))('o'), null);
  assert.equal(await noahPlanSourceWithEsim(null, esim(false))('o'), null);
  assert.equal(await noahPlanSourceWithEsim(null, esim(new Error('x')))('o'), null);
  // 切り替えは、ここでは開かない: 本番の読み方（NOAH_PLAN_SOURCE）は、今も無いまま。
  assert.equal(NOAH_PLAN_SOURCE, null);
});

void test('task 279: with the eSIM reader in front, a person who only holds an eSIM entitlement is paid on the real connect door', async (t) => {
  const holders = new Set(['owner-e']);
  const source = noahPlanSourceWithEsim(async () => false, async (owner) => holders.has(owner));
  const { w, connect } = await plans(t, { open: true, source });
  for (const family of [1, 2, 3, 4, 5, 6, 9]) assert.equal((await connect('owner-e', family)).body.state, 'connected');
  assert.deepEqual((await w.as('owner-e').list()).body.cards, { live: 7, limit: null, plan: 'paid' });
  for (const family of [1, 2, 3, 4, 5, 6]) assert.equal((await connect('owner-n', family)).body.state, 'connected');
  assert.deepEqual(state(await connect('owner-n', 9)), [409, null, FULL]);
});

void test('closed, or open without a way to read the plan: today\'s limit, no card rows, no card counts', async (t) => {
  for (const limits of [{ open: false, source: OPEN_PLAN.source }, { open: true, source: null }, null]) {
    const { w, connect } = await plans(t, limits);
    for (const family of [1, 2, 3, 4, 5, 6]) assert.equal((await connect('owner-f', family, family === 1 ? 'pkg:pair' : undefined)).body.state, 'connected');
    // 7 本目も、今の上限（50）までは通る。
    assert.deepEqual(state(await connect('owner-f', 7, 'pkg:pair')), [200, 'connected', null]);
    assert.equal(w.f.sql.prepare('SELECT COUNT(*) n FROM noah_package_connections').get().n, 0);
    assert.equal('cards' in (await w.as('owner-f').list()).body, false);
  }
});

const MODULES = { '@/lib/owner-intent': ownerIntent, '@/lib/noah-ready-view': readyView, '@/lib/noah-ask-view': askView, '@/lib/noah-bot-notice': botNotice, '@/lib/noah-form': formLib, '@/lib/noah-surface': surface, '@/lib/noah-shelf-view': shelfView, 'next/image': { default: 'img' }, 'next/navigation': { usePathname: () => '/noah/ready' } };

void test('the screen: "6 個のうち 2 個" on the connected heading, and the detail opened from a card sends the card ID', async (t) => {
  const { w, connect } = await plans(t);
  await connect('owner-f', 1);
  await connect('owner-f', 7, 'pkg:pair');
  const ui = screen({ fetch: w.browser({ user: 'owner-f' }, { env: { ...OPEN, NOAH_SHELF_PUBLIC: 'true' }, reviewers: [REVIEWER], planLimits: OPEN_PLAN }), modules: MODULES, now: w.f.time() });
  const list = ui.mount('components/noah-ready.tsx');
  await list.flush();
  assert.ok(list.text().includes(`${readyView.NOAH_READY_TEXT.connected}6 個のうち 2 個`), list.text());
  // カードから開いた詳細の「接続」は、カードの ID を付けて送る。
  w.f.advance(MINUTE);
  const detail = ui.mount('components/noah-ready-detail.tsx', { id: familyId(8), from: 'pkg:pair' });
  await detail.flush();
  await detail.click('接続');
  const sent = ui.calls.filter((call) => call.method === 'POST' && call.url === '/api/noah/connect').map((call) => call.body);
  assert.deepEqual(sent.map((body) => [body.agentId, body.packageId]), [[familyId(8), 'pkg:pair']]);
  assert.equal(w.rows("owner_id='owner-f' AND family_key=?", familyId(8))[0].state, 'connected');
  // 閉じている時は、見出しに数を出さない。
  const closed = screen({ fetch: w.browser({ user: 'owner-f' }, { env: OPEN, reviewers: [], planLimits: { open: false, source: OPEN_PLAN.source } }), modules: MODULES, now: w.f.time() }).mount('components/noah-ready.tsx');
  await closed.flush();
  assert.ok(!closed.text().includes('個のうち'));
});

void test('task 279, the screen: the detail shows the Pass line (the count first, my number once connected, "No.1" when nobody has connected)', async (t) => {
  const { w, connect } = await plans(t);
  await connect('owner-a', 1);
  const user = { user: 'owner-b' };
  const ui = screen({ fetch: w.browser(user, { env: { ...OPEN, NOAH_SHELF_PUBLIC: 'true' }, reviewers: [REVIEWER], planLimits: OPEN_PLAN }), modules: MODULES, now: w.f.time() });
  // まだだれもつなげていない Agent。
  const empty = ui.mount('components/noah-ready-detail.tsx', { id: familyId(3) });
  await empty.flush();
  assert.ok(empty.text().includes('つなげると、Pass No.1 です'), empty.text());
  // 1 人がつなげた Agent: 本人の番号はまだ無いので、枚数と、つなげると番号が付く事を出す。
  w.f.advance(MINUTE);
  const detail = ui.mount('components/noah-ready-detail.tsx', { id: familyId(1) });
  await detail.flush();
  assert.ok(detail.text().includes('この Agent の Pass は 1 枚。つなげると、あなたの番号が付きます'), detail.text());
  assert.ok(!detail.text().includes('owner-a'));
  // つなぐと、2 番目の番号が、その場で出る。
  await detail.click('接続');
  assert.ok(detail.text().includes('Pass No.2 ・ この Agent の Pass は 2 枚'), detail.text());
  assert.equal(w.rows("owner_id='owner-b' AND family_key=?", familyId(1))[0].state, 'connected');
  // 開き直しても同じ番号（サインインしていない時は、枚数だけ）。
  const again = ui.mount('components/noah-ready-detail.tsx', { id: familyId(1) });
  await again.flush();
  assert.ok(again.text().includes('Pass No.2 ・ この Agent の Pass は 2 枚'), again.text());
  user.user = null;
  const signedOut = screen({ fetch: w.browser(user, { env: OPEN, reviewers: [], planLimits: OPEN_PLAN }), modules: MODULES, now: w.f.time() }).mount('components/noah-ready-detail.tsx', { id: familyId(1) });
  await signedOut.flush();
  assert.ok(!signedOut.text().includes('Pass No.') && signedOut.text().includes('この Agent の Pass は 2 枚。つなげると'), signedOut.text());
});

// 定期便の台帳の読み方は、要る D1 の表がまだ無い間、null（今は読めない）を返す（lib/noah-teikibin-store.ts の teikibinPlanSource）。
// その間は、読み方が無い時と同じ: 今の上限のまま、カードの行も数も出さない（全員を無料に倒さない）。
void test('a plan reader that cannot read yet is treated like no reader: today\'s limit, no card rows, no card counts', async (t) => {
  const { w, connect } = await plans(t, { open: true, source: async () => null });
  for (const family of [1, 2, 3, 4, 5, 6]) assert.equal((await connect('owner-f', family, family === 1 ? 'pkg:pair' : undefined)).body.state, 'connected');
  assert.deepEqual(state(await connect('owner-f', 7, 'pkg:pair')), [200, 'connected', null]);
  assert.equal(w.f.sql.prepare('SELECT COUNT(*) n FROM noah_package_connections').get().n, 0);
  assert.equal('cards' in (await w.as('owner-f').list()).body, false);
});

// 1 台で同時に動かせる Agent の数（端末の種類ごと。W-mii-hardware-4・R-mii-hardware-04）。つなげる数（料金）とは別に数え、接続は切らない。
// 本物の数は、まだ決まっていない（NOAH_DEVICE_ACTIVE は null）。待ちの仕組みは、試験が渡す仮の数で確かめる（候補の数とは別の数にしてある）。
const LIMIT = 3, MAICON_LIMIT = 5, NEXT = LIMIT + 1;
const OPEN_ACTIVE = { ...OPEN_PLAN, deviceActive: { phone: LIMIT, maicon: MAICON_LIMIT } };
const ACTIVE_FULL = `この端末で同時に動かせるのは ${LIMIT} 個までです。止めるか、順番を待ちます`;
const upTo = (n, from = 1) => Array.from({ length: n - from + 1 }, (_, i) => from + i);
const settle = async (check) => { for (let i = 0; i < 400 && !check(); i++) await new Promise((resolve) => { setTimeout(resolve, 5); }); assert.ok(check(), 'settled'); };
/** 有料の本人が、count 個の Agent につないだ世界。相手は、release を呼ぶまで返事をしない。 */
async function busy(t, count, planLimits = OPEN_ACTIVE, definition = lookup()) {
  const held = [], waiting = [];
  const servers = Object.fromEntries(Array.from({ length: count }, (_, i) => [hostOf(i + 1), mcpServer({ tools: [definition], before: (body) => (body?.method === 'tools/call' ? new Promise((resolve) => { held.push({ query: body.params.arguments.query, release: resolve }); }) : undefined) })]));
  const w = await world(t, servers, { planLimits });
  // 本物の D1 は、batch を 1 つずつ通す。試験の表は、同時の batch を重ねてしまうので、順に通す。
  const batch = w.f.db.batch.bind(w.f.db);
  let last = Promise.resolve();
  w.f.db.batch = (statements) => { const next = last.then(() => batch(statements)); last = next.catch(() => undefined); return next; };
  const a = w.as('owner-p', { waitUntil: (work) => { waiting.push(work); } });
  for (let i = 1; i <= count; i++) { w.f.advance(MINUTE); assert.equal((await a.connect(familyId(i), uuid(i))).body.state, 'connected'); }
  w.f.advance(MINUTE);
  const sha = await shaOf(definition);
  const ask = (i, id = 100 + i, extra = {}) => a.ask({ id: uuid(id), connectionId: uuid(i), form: { tool: 'lookup', toolSha256: sha, input: { query: `q${id}` } }, ...extra });
  const states = () => w.asked().map((row) => row.state);
  const running = () => states().filter((state) => state === 'running').length;
  t.after(async () => { for (const item of held) item.release(); await Promise.all(waiting); });
  return { w, a, ask, held, waiting, states, running, sha };
}

void test('W-mii-hardware-4: no number is written in yet, and NOAH_PLAN_LIMITS is closed unless it is exactly "true"', () => {
  assert.deepEqual(NOAH_DEVICE_ACTIVE, { phone: null, maicon: null });
  assert.equal(parseNoahShelfFlags({}).planLimits, false);
  assert.equal(parseNoahShelfFlags({ NOAH_PLAN_LIMITS: 'false' }).planLimits, false);
  assert.equal(parseNoahShelfFlags({ NOAH_PLAN_LIMITS: 'true' }).planLimits, true);
});

void test('W-mii-hardware-4: while the number is undecided, an open switch only counts: every request the person may have runs, none waits, also at the same time and in a package', async (t) => {
  const { w, a, ask, held, running } = await busy(t, 8, OPEN_PLAN);
  const step = { id: uuid(108), connectionId: uuid(8), tool: 'lookup', toolSha256: await shaOf(lookup()), input: { query: 'step' }, confirm: false, screen: null };
  for (const i of upTo(4)) { w.f.advance(100); await ask(i); }
  w.f.advance(100);
  const replies = await Promise.all([5, 6, 7].map((i) => ask(i)));
  assert.ok(replies.every((reply) => reply.status === 202 && !('waiting' in reply.body) && !('notice' in reply.body)));
  assert.equal((await createNoahAskService(a.deps).ask('owner-p', false, step, { id: uuid(700), revision: 1, readOnly: true })).status, 202);
  await settle(() => held.length === 7);
  assert.equal(running(), 7);
  assert.ok(w.asked().every((row) => !('waiting' in w.work(row.work_id).noahRemote)), 'nothing was saved to wait');
  assert.deepEqual((await a.list()).body.active, { live: 7, limit: null, device: 'phone' });
  // 登録した端末がマイコンの人も、同じ。
  w.f.sql.prepare("INSERT INTO noah_runner_devices(id,owner_id,credential_sha256,boot_id,name,platform,created_at,last_seen_at) VALUES('own','owner-p','own','b','n','maicon',1,1)").run();
  assert.deepEqual((await a.list()).body.active, { live: 7, limit: null, device: 'maicon' });
  assert.equal('waiting' in (await a.askGet(uuid(107))).body, false);
});

void test('W-mii-hardware-4: a number decided for one kind of device does not limit the other kind', async (t) => {
  const { w, a, ask, held } = await busy(t, 2, { ...OPEN_PLAN, deviceActive: { phone: null, maicon: 1 } });
  for (const i of upTo(2)) { w.f.advance(100); assert.equal('waiting' in (await ask(i)).body, false); }
  await settle(() => held.length === 2);
  assert.deepEqual((await a.list()).body.active, { live: 2, limit: null, device: 'phone' });
});

void test('W-mii-hardware-4: the words take their number from the limit, in every language', () => {
  const key = 'この端末で同時に動かせるのは {limit} 個までです。止めるか、順番を待ちます';
  assert.deepEqual(Object.keys(NOAH_MESSAGES).filter((source) => source.startsWith('この端末で同時に動かせるのは')), [key]);
  for (const limit of [4, 17]) for (const locale of NOAH_LOCALES) {
    const words = noahTranslate(locale, noahDeviceActiveText(limit));
    assert.equal(words, noahTranslate(locale, key, { limit }), locale);
    assert.deepEqual([words.match(/\d+/g), words.includes('{')], [[String(limit)], false], locale);
    assert.equal(words === noahDeviceActiveText(limit), locale === 'ja', locale);
  }
});

void test('W-mii-hardware-4: the next Agent after the limit waits with the words, starts by itself when one ends, and is called once', async (t) => {
  const { w, a, ask, held, waiting, states, running } = await busy(t, NEXT);
  for (const i of upTo(LIMIT)) { w.f.advance(100); const reply = await ask(i); assert.deepEqual([reply.status, 'waiting' in reply.body, 'notice' in reply.body], [202, false, false]); }
  await settle(() => held.length === LIMIT);
  w.f.advance(100);
  const last = await ask(NEXT);
  assert.deepEqual([last.status, last.body.state, last.body.waiting, last.body.notice], [202, 'queued', true, ACTIVE_FULL]);
  // 待っている間に、画面が何回読み直しても、始まらない。
  for (let i = 0; i < 3; i++) await a.askGet(uuid(100 + NEXT));
  await waiting.at(-1);
  assert.deepEqual([running(), states().at(-1), held.length], [LIMIT, 'queued', LIMIT]);
  assert.deepEqual((await a.list()).body.active, { live: LIMIT, limit: LIMIT, device: 'phone' });
  // 1 つ終わると、画面を読まなくても、待っていた依頼が、入れた物のまま始まる。
  held[0].release();
  await settle(() => held.length === NEXT);
  assert.equal(held[LIMIT].query, `q${100 + NEXT}`);
  await Promise.all([a.askGet(uuid(100 + NEXT)), a.asks()]);
  for (const item of held) item.release();
  await Promise.all(waiting);
  assert.deepEqual([states(), held.length], [Array(NEXT).fill('succeeded'), NEXT]);
  // 待つために置いた入力は、残さない。
  assert.ok(w.asked().every((row) => !('waiting' in w.work(row.work_id).noahRemote)));
});

void test('W-mii-hardware-4: reaching the limit cuts no connection, and stopping a waiting request frees its place', async (t) => {
  const { w, a, ask, held, states, running } = await busy(t, LIMIT + 2);
  const live = () => w.rows("owner_id='owner-p' AND disconnected_at IS NULL AND state='connected'").length;
  for (const i of upTo(LIMIT + 2)) { w.f.advance(100); assert.equal((await ask(i)).status, 202); }
  await settle(() => held.length === LIMIT);
  assert.deepEqual([running(), states().slice(LIMIT), live()], [LIMIT, ['queued', 'queued'], LIMIT + 2]);
  const listed = (await a.list()).body;
  assert.deepEqual([listed.connections.length, listed.cards, listed.active], [LIMIT + 2, { live: LIMIT + 2, limit: null, plan: 'paid' }, { live: LIMIT, limit: LIMIT, device: 'phone' }]);
  // 待ちの先頭を止めると、次の空きは、その後ろの依頼に回る。
  assert.equal((await a.askStop(uuid(100 + NEXT), 1)).body.state, 'stopped');
  held[0].release();
  await settle(() => held.length === NEXT);
  assert.deepEqual([held[LIMIT].query, states().slice(LIMIT), live()], [`q${100 + NEXT + 1}`, ['stopped', 'running'], LIMIT + 2]);
});

void test('W-mii-hardware-4: two started at the same time with one place left: one runs, one waits', async (t) => {
  const { w, ask, held, waiting, states, running } = await busy(t, NEXT);
  for (const i of upTo(LIMIT - 1)) { w.f.advance(100); await ask(i); }
  await settle(() => held.length === LIMIT - 1);
  w.f.advance(100);
  const pair = await Promise.all([ask(LIMIT), ask(NEXT)]);
  assert.deepEqual(pair.map((reply) => reply.status), [202, 202]);
  await settle(() => held.length === LIMIT);
  await Promise.race([Promise.allSettled(waiting.slice(-2)), new Promise((resolve) => { setTimeout(resolve, 50); })]);
  assert.deepEqual([running(), states().filter((state) => state === 'queued').length, held.length], [LIMIT, 1, LIMIT]);
  // 動いている Agent への 2 つ目の依頼は、Agent の数を増やさないので、待たない。
  w.f.advance(100);
  assert.equal('waiting' in (await ask(1, 201)).body, false);
  await settle(() => held.length === NEXT);
});

void test('W-mii-hardware-4: the number of the small device comes only from a registered, unrevoked device record of that person; the screen cannot claim it', async (t) => {
  const { w, a, ask } = await busy(t, 1);
  assert.equal((await ask(1, 101, { device: 'maicon' })).status, 400);
  assert.equal(w.asked().length, 0);
  const device = (id, owner, platform, revoked) => w.f.sql.prepare('INSERT INTO noah_runner_devices(id,owner_id,credential_sha256,boot_id,name,platform,created_at,last_seen_at,revoked_at) VALUES(?,?,?,?,?,?,1,1,?)').run(id, owner, id, 'b', 'maicon', platform, revoked);
  device('mac', 'owner-p', 'darwin-arm64', null); // 名前が maicon でも、種類は Mac
  device('old', 'owner-p', 'maicon', 5);
  device('other', 'owner-x', 'maicon', null);
  assert.deepEqual((await a.list()).body.active, { live: 0, limit: LIMIT, device: 'phone' });
  device('own', 'owner-p', 'maicon', null);
  assert.deepEqual((await a.list()).body.active, { live: 0, limit: MAICON_LIMIT, device: 'maicon' });
});

void test('W-mii-hardware-4: while NOAH_PLAN_LIMITS is closed nothing changes, even with a number decided: seven run at once, no counts, no words, no saved input', async (t) => {
  const { w, a, ask, held, running } = await busy(t, 7, { ...OPEN_ACTIVE, open: false });
  for (const i of upTo(7)) { w.f.advance(100); const reply = await ask(i); assert.deepEqual(Object.keys(reply.body).sort(), ['id', 'mode', 'ownerScope', 'revision', 'state', 'workId']); }
  await settle(() => held.length === 7);
  assert.equal(running(), 7);
  assert.deepEqual(Object.keys((await a.list()).body).sort(), ['connections', 'nextCursor', 'ownerScope']);
  assert.ok(w.asked().every((row) => !('waiting' in w.work(row.work_id).noahRemote)));
});

void test('W-mii-hardware-4: a step of a running package is given back with the words and leaves no row, so the package can wait and ask again', async (t) => {
  const { w, a, ask, held } = await busy(t, NEXT);
  for (const i of upTo(LIMIT)) { w.f.advance(100); await ask(i); }
  await settle(() => held.length === LIMIT);
  w.f.advance(100);
  const service = createNoahAskService(a.deps), parent = { id: uuid(700), revision: 1, readOnly: true };
  const step = { id: uuid(100 + NEXT), connectionId: uuid(NEXT), tool: 'lookup', toolSha256: await shaOf(lookup()), input: { query: 'step' }, confirm: false, screen: null };
  const before = w.f.sql.prepare('SELECT COUNT(*) n FROM work_jobs').get().n;
  const refused = await service.ask('owner-p', false, step, parent);
  assert.deepEqual([refused.status, refused.body.error, refused.run], [409, ACTIVE_FULL, undefined]);
  assert.deepEqual([w.asked().length, w.f.sql.prepare('SELECT COUNT(*) n FROM work_jobs').get().n], [LIMIT, before]);
  held[0].release();
  await settle(() => w.asked()[0].state === 'succeeded');
  assert.equal((await service.ask('owner-p', false, step, parent)).status, 202);
});

/** 上限までが動き、次の 1 つが待っている世界。slow: 動いている物が、続けて始めてよい時間（10 秒）を過ぎてから終わった後まで進める。 */
async function waitingNext(t, { slow = false, ...options } = {}) {
  const b = await busy(t, NEXT, OPEN_ACTIVE, options.definition ?? lookup());
  const first = b.waiting.length;
  for (const i of upTo(NEXT)) { b.w.f.advance(100); assert.equal((await b.ask(i, 100 + i, options.form ? { form: { tool: 'lookup', toolSha256: b.sha, input: { query: `q${100 + i}` }, ...options.form } } : {})).status, 202); }
  await settle(() => b.held.length === LIMIT);
  if (slow) {
    b.w.f.advance(12_000);
    for (const item of b.held) item.release();
    await settle(() => b.running() === 0);
    await Promise.all(b.waiting);
    assert.deepEqual([b.states().at(-1), b.held.length], ['queued', LIMIT]);
  }
  return { ...b, first, saved: () => 'waiting' in b.w.work(b.w.asked().at(-1).work_id).noahRemote };
}

void test('W-mii-hardware-4 review: after slow requests, a wait outlives the 60-second cleanup and starts when its owner reads it', async (t) => {
  const { w, a, held, waiting, states } = await waitingNext(t, { slow: true });
  w.f.advance(NOAH_SWEEP_LIMITS.queuedMs + 30_000);
  assert.deepEqual(await createNoahSweep(w.f.deps)(), noSweep());
  assert.equal(states().at(-1), 'queued');
  await a.askGet(uuid(100 + NEXT));
  await settle(() => held.length === NEXT);
  held[LIMIT].release();
  await Promise.all(waiting);
  assert.deepEqual([states().at(-1), held[LIMIT].query], ['succeeded', `q${100 + NEXT}`]);
});

void test('W-mii-hardware-4 review: a wait past its time ends when read (patrol closed), on a new request, or by the patrol; the input goes and the place is free', async (t) => {
  const ends = [
    ({ a }) => a.asks(),
    ({ ask }) => ask(1, 300),
    async ({ w }) => assert.deepEqual(await createNoahSweep(w.f.deps)(), { ...noSweep(), asksFailed: 1 }),
  ];
  for (const end of ends) {
    const b = await waitingNext(t, { slow: true });
    assert.equal(b.saved(), true);
    b.w.f.advance(NOAH_SWEEP_LIMITS.waitingMs + 1_000);
    await end(b);
    const row = () => b.w.asked('id=?', uuid(100 + NEXT))[0];
    await settle(() => row().state !== 'queued');
    assert.deepEqual([row().state, row().error, row().tool_calls], ['failed', NOAH_ASK_END_MESSAGES.notStarted, 0]);
    assert.equal('waiting' in b.w.work(row().work_id).noahRemote, false);
    assert.equal(b.w.asked('id=? AND finished_at IS NULL', uuid(100 + NEXT)).length, 0);
    assert.ok(b.held.every((item) => item.query !== `q${100 + NEXT}`), 'never sent');
  }
});

void test('W-mii-hardware-4 review: a finished run does not wait for the next one it started', async (t) => {
  const { held, waiting, first, states } = await waitingNext(t);
  held[0].release();
  const own = await Promise.race([waiting[first].then(() => 'ended'), new Promise((resolve) => { setTimeout(() => resolve('stuck'), 1_000); })]);
  await settle(() => held.length === NEXT);
  assert.deepEqual([own, states()[0], states()[LIMIT]], ['ended', 'succeeded', 'running']);
});

void test('W-mii-hardware-4 review: sending the same waiting request again repeats the words; once it runs, no words', async (t) => {
  const { w, ask, held, states } = await waitingNext(t);
  const again = await ask(NEXT);
  assert.deepEqual([again.status, again.body.state, again.body.waiting, again.body.notice, w.asked().length], [200, 'queued', true, ACTIVE_FULL, NEXT]);
  held[0].release();
  await settle(() => states()[LIMIT] === 'running');
  assert.equal('waiting' in (await ask(NEXT)).body, false);
});

void test('W-mii-hardware-4 review: the running requests of another person, at the limit, do not make me wait', async (t) => {
  const { w, held, sha } = await waitingNext(t);
  const other = w.as('owner-z', { waitUntil: () => undefined });
  w.f.advance(100);
  assert.equal((await other.connect(familyId(1), uuid(801))).body.state, 'connected');
  const reply = await other.ask({ id: uuid(802), connectionId: uuid(801), form: { tool: 'lookup', toolSha256: sha, input: { query: 'mine' } } });
  assert.deepEqual([reply.status, 'waiting' in reply.body], [202, false]);
  await settle(() => held.some((item) => item.query === 'mine'));
  assert.deepEqual((await other.list()).body.active, { live: 1, limit: LIMIT, device: 'phone' });
});

void test('W-mii-hardware-4 review: a confirmed write request keeps its confirmation through the wait', async (t) => {
  const definition = { ...lookup(), annotations: { readOnlyHint: false } };
  const { w, held, states } = await waitingNext(t, { definition, form: { confirm: true } });
  assert.equal(w.rows('id=?', uuid(NEXT))[0].confirmed_tools_json, '[]');
  held[0].release();
  await settle(() => held.length === NEXT);
  assert.deepEqual([states()[LIMIT], JSON.parse(w.rows('id=?', uuid(NEXT))[0].confirmed_tools_json).map((item) => item.name)], ['running', ['lookup']]);
});

for (const { name, planLimits } of [{ name: 'the switch closes', planLimits: { ...OPEN_ACTIVE, open: false } }, { name: 'the number is taken back', planLimits: OPEN_PLAN }]) void test(`W-mii-hardware-4 review: if ${name} during a wait, the wait starts on the next read, with no limit and no words`, async (t) => {
  const { w, held, running, waiting } = await waitingNext(t);
  const closed = w.as('owner-p', { planLimits, waitUntil: (work) => { waiting.push(work); } });
  assert.equal('waiting' in (await closed.askGet(uuid(100 + NEXT))).body, false);
  await settle(() => held.length === NEXT);
  assert.equal(running(), NEXT);
});
