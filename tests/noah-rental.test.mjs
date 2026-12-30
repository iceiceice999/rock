// 期間を決めて Agent を貸す（作業票 417 の E5。3.11）。既定は閉。数と 4 つの決まりは候補（docs/noah/drafts/agent-market-main-and-support-flow-20261211.md の 10 章の問 4）。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { NOAH_MESSAGES } from '../lib/noah-i18n.ts';
import { NOAH_RENTAL_MESSAGES } from '../lib/noah-i18n-rental.ts';
import { authorizedNoahRelease } from '../lib/noah-release.ts';
import { createNoahRentalApi, createNoahRentalStore, noahRentalOpen, NOAH_RENTAL_TERMS, readNoahRentalCode } from '../lib/noah-rental.ts';
import { createSkyToolPackageDraft, canonicalSkyToolPackage, skyToolPackageKey, skyToolPackageSha256 } from '../lib/sky-tool-package.ts';
import * as ownerIntent from '../lib/owner-intent.ts';
import { screen } from './fixtures/noah/screen.mjs';

const { OWNER_SCOPE_HEADER, ownerScopeFor } = ownerIntent;
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const DDL = read('drizzle/0152_noah_agent_rentals.sql'), DAY = 86_400_000, NOW = Date.UTC(2026, 11, 29, 3), TOOL = 'dev.maker.paid', OTHER = 'dev.maker.other';
const TERMS = { pay: 'monthly', amount: 5000, days: 60 };

function world(t) {
  const sql = new DatabaseSync(':memory:'); t.after(() => sql.close());
  sql.exec(read('drizzle/0021_sites_schema_convergence.sql')); sql.exec(DDL);
  const wrap = (query, args = []) => ({ bind: (...values) => wrap(query, values), first: async () => sql.prepare(query).get(...args) ?? null, all: async () => ({ results: sql.prepare(query).all(...args) }), run: async () => ({ meta: { changes: Number(sql.prepare(query).run(...args).changes) } }) });
  const db = { prepare: (query) => wrap(query) };
  let clock = NOW;
  const pack = (tool, owner, status = 'verified', model = 'external_contract') => sql.prepare("INSERT INTO sky_tool_packages (package_key,tool_id,version,user_id,manifest,manifest_sha256,status,created_at,updated_at,published_at) VALUES (?,?,'1.0.0',?,?,?,?,1,1,1)").run(`${tool}@1.0.0`, tool, owner, JSON.stringify({ pricing: { model } }), tool.padEnd(64, '0').slice(0, 64), status);
  const store = createNoahRentalStore(db, () => clock);
  const rows = () => sql.prepare('SELECT * FROM noah_agent_rentals ORDER BY created_at').all().map((row) => ({ ...row }));
  return { sql, db, store, pack, rows, go: (days) => { clock += days * DAY; }, at: () => clock };
}
const lend = async (f, terms = TERMS, tool = TOOL) => (await f.store.offer('owner', { agentRef: tool, ...terms })).code;
const status = (code) => (error) => error.status === code;

void test('貸す: 合言葉を持つ 1 人だけが借りられる。期限が来たら、何もしなくても使う権利が無くなる。持ち主は変わらない', async (t) => {
  const f = world(t); f.pack(TOOL, 'owner'); f.pack(OTHER, 'someone');
  const code = await lend(f);
  assert.match(code, /^[0-9A-HJKMNP-TV-Z]{20}$/u);
  assert.equal(JSON.stringify(f.rows()).includes(code), false, '合言葉そのものは残さない');
  assert.deepEqual((await f.store.look('borrower', { agentRef: TOOL, code: `${code.slice(0, 10)}-${code.slice(10)}`.toLowerCase() })).terms, TERMS);
  assert.equal(await f.store.renting('borrower', TOOL), false, '見ただけでは借りていない');
  const { view } = await f.store.accept('borrower', { agentRef: TOOL, code, ...TERMS });
  assert.deepEqual([view.rental.role, view.rental.endsAt - f.at(), view.lender], ['borrower', 60 * DAY, false]);
  await assert.rejects(f.store.accept('late', { agentRef: TOOL, code, ...TERMS }), status(404));
  assert.deepEqual([await f.store.renting('borrower', TOOL), await f.store.renting('borrower', OTHER), await f.store.renting('late', TOOL)], [true, false, false]);
  assert.deepEqual((await f.store.view('late', TOOL)), { agentRef: TOOL, lender: false, offer: null, rental: null }, 'ほかの人には、貸している事も見せない');
  f.go(60);
  assert.equal(await f.store.renting('borrower', TOOL), false);
  assert.equal((await f.store.view('owner', TOOL)).rental, null);
  assert.equal(f.sql.prepare('SELECT user_id AS who FROM sky_tool_packages WHERE tool_id=?').get(TOOL).who, 'owner');
  assert.ok(await lend(f), '終わった後は、また貸せる');
});

void test('断る: 持ち主でない人・公開していない物・無料の物・2 人目・自分で借りる・また貸し・違う条件・違う Agent・期限切れ・取り下げ', async (t) => {
  const f = world(t); f.pack(TOOL, 'owner'); f.pack(OTHER, 'someone'); f.pack('dev.maker.draft', 'owner', 'submitted'); f.pack('dev.maker.free', 'owner', 'verified', 'free');
  await assert.rejects(f.store.offer('someone', { agentRef: TOOL, ...TERMS }), status(403));
  for (const tool of ['dev.maker.draft', 'dev.maker.free']) await assert.rejects(lend(f, TERMS, tool), status(409), tool);
  const code = await lend(f);
  await assert.rejects(lend(f), status(409), '貸し出しは 1 つだけ');
  for (const act of ['look', 'accept']) {
    await assert.rejects(f.store[act]('owner', { agentRef: TOOL, code, ...TERMS }), (error) => [404, 409].includes(error.status));
    await assert.rejects(f.store[act]('borrower', { agentRef: OTHER, code, ...TERMS }), status(404));
    await assert.rejects(f.store[act]('borrower', { agentRef: TOOL, code: '0'.repeat(20), ...TERMS }), status(404));
    await assert.rejects(f.store[act]('borrower', { agentRef: TOOL, code: 'x', ...TERMS }), status(400));
  }
  for (const change of [{ amount: 1 }, { days: 61 }, { pay: 'share' }]) await assert.rejects(f.store.accept('borrower', { agentRef: TOOL, code, ...TERMS, ...change }), status(404), JSON.stringify(change));
  const { offer } = await f.store.view('owner', TOOL);
  await assert.rejects(f.store.withdraw('someone', offer.id), status(409), '別の Agent の持ち主は、取り下げられない');
  await f.store.withdraw('owner', offer.id);
  await assert.rejects(f.store.accept('borrower', { agentRef: TOOL, code, ...TERMS }), status(404));
  const old = await lend(f); f.go(NOAH_RENTAL_TERMS.codeDays);
  await assert.rejects(f.store.accept('borrower', { agentRef: TOOL, code: old, ...TERMS }), status(404), '合言葉の期限');
  const next = await lend(f); await f.store.accept('borrower', { agentRef: TOOL, code: next, ...TERMS });
  await assert.rejects(f.store.offer('borrower', { agentRef: TOOL, ...TERMS }), status(403), 'また貸しはできない');
  for (const bad of [{ pay: 'x' }, { amount: 0 }, { amount: 1.5 }, { amount: '5' }, { amount: NOAH_RENTAL_TERMS.monthlyMaxMinor + 1 }, { pay: 'share', amount: 10_001 }, { days: 29 }, { days: 366 }, { days: '60' }]) await assert.rejects(f.store.offer('owner', { agentRef: TOOL, ...TERMS, ...bad }), status(400), JSON.stringify(bad));
  assert.equal(readNoahRentalCode('ILO'), null);
});

void test('途中でやめる: どちらからでも 30 日後。元の期限より延びない。2 回言っても変わらない。ほかの人は終わりにできない', async (t) => {
  for (const who of ['owner', 'borrower']) {
    const f = world(t); f.pack(TOOL, 'owner'); f.pack(OTHER, 'someone');
    const { view } = await f.store.accept('borrower', { agentRef: TOOL, code: await lend(f), ...TERMS }), id = view.rental.id;
    await assert.rejects(f.store.end('someone', id), status(409));
    f.go(10);
    const ended = (await f.store.end(who, id)).view.rental;
    assert.deepEqual([ended.endsAt - f.at(), ended.notice], [30 * DAY, true], who);
    f.go(5); await assert.rejects(f.store.end(who, id), status(409));
    f.go(24); assert.equal(await f.store.renting('borrower', TOOL), true);
    f.go(1); assert.equal(await f.store.renting('borrower', TOOL), false);
  }
  const f = world(t); f.pack(TOOL, 'owner');
  const { view } = await f.store.accept('borrower', { agentRef: TOOL, code: await lend(f), ...TERMS });
  f.go(50); assert.equal((await f.store.end('owner', view.rental.id)).view.rental.endsAt, view.rental.endsAt, '残り 10 日なら、10 日で終わる');
});

void test('名義が替わっても、借りている人の期限は変わらない。貸す側は、新しい持ち主になる', async (t) => {
  const f = world(t); f.pack(TOOL, 'owner');
  const { view } = await f.store.accept('borrower', { agentRef: TOOL, code: await lend(f), ...TERMS });
  f.sql.prepare("UPDATE sky_tool_packages SET user_id='newowner' WHERE tool_id=?").run(TOOL);
  assert.equal(await f.store.renting('borrower', TOOL), true);
  assert.equal((await f.store.view('newowner', TOOL)).rental.endsAt, view.rental.endsAt);
  assert.equal((await f.store.view('owner', TOOL)).rental, null);
  await assert.rejects(f.store.end('owner', view.rental.id), status(409));
  assert.ok((await f.store.end('newowner', view.rental.id)).view.rental.notice);
});

void test('使う入口: 買っていない人は断られ、借りている間だけ通り、期限の後はまた断られる。公開が止まった版は、借りていても通らない', async (t) => {
  const f = world(t), draft = createSkyToolPackageDraft({ sourceKind: 'inline_code', fileName: 'agent.mjs', name: 'Rental fixture', summary: 'This is a synthetic source distribution fixture only.', developerName: 'Owner', developerId: 'owner', license: 'MIT' });
  draft.pricing.model = 'external_contract';
  draft.source.artifact = { schema: 'noah-source/1', name: 'agent.mjs', bytes: 10, sha256: 'a'.repeat(64), uploadId: '00000000-0000-4000-8000-000000000001', uploadManifestSha256: 'b'.repeat(64), originalSha256: 'a'.repeat(64) };
  const key = skyToolPackageKey(draft), hash = await skyToolPackageSha256(draft);
  f.sql.prepare("INSERT INTO sky_tool_packages (package_key,tool_id,version,user_id,manifest,manifest_sha256,status,created_at,updated_at,published_at) VALUES (?,?,?,'owner',?,?,'verified',1,1,1)").run(key, draft.id, draft.version, canonicalSkyToolPackage(draft), hash);
  f.sql.prepare("INSERT INTO sky_tool_package_reviews (id,package_key,manifest_sha256,reviewer_id,decision,checks_json,evidence_json,notes,reviewed_at,expires_at) VALUES ('r',?,?,'rev','verified','{}','[]','fixture',1,NULL)").run(key, hash);
  const use = (check) => authorizedNoahRelease({ db: f.db, mode: 'test', renting: check }, 'borrower', key, hash);
  const renting = (owner, tool) => f.store.renting(owner, tool);
  await assert.rejects(use(renting), status(403));
  await f.store.accept('borrower', { agentRef: draft.id, code: await lend(f, TERMS, draft.id), ...TERMS });
  assert.equal((await use(renting)).pkg.packageKey, key);
  await assert.rejects(use(undefined), status(403), '設定が閉じている時は、借りていても通らない');
  f.go(60); await assert.rejects(use(renting), status(403));
  f.go(-1); f.sql.prepare("UPDATE sky_tool_packages SET status='revoked'").run();
  await assert.rejects(use(renting), status(409));
});

void test('入口: 閉じている時は 404 で、本人も DB も見ない。同じ Noah から・同じ本人だけ。知らない操作は断る', async (t) => {
  for (const value of [undefined, '', 'off', 'true', 'ON']) assert.equal(noahRentalOpen(value), false);
  const untouched = () => { throw Error('must not run'); }, URL_API = 'https://noah.test/api/noah/rentals';
  assert.equal((await createNoahRentalApi({ store: null, authenticate: untouched })(new Request(URL_API))).status, 404);
  const f = world(t); f.pack(TOOL, 'owner');
  const api = createNoahRentalApi({ store: f.store, authenticate: async (r) => { const who = r.headers.get('who'); if (!who) throw Error('UNAUTHORIZED'); return who; } });
  const post = async (who, body, headers = {}) => { const r = await api(new Request(URL_API, { method: 'POST', headers: { who, origin: 'https://noah.test', 'content-type': 'application/json', [OWNER_SCOPE_HEADER]: await ownerScopeFor(who), ...headers }, body: JSON.stringify(body) })); return { status: r.status, body: await r.json() }; };
  assert.equal((await api(new Request(`${URL_API}?agent=${TOOL}`))).status, 401);
  const made = await post('owner', { action: 'offer', agentRef: TOOL, ...TERMS });
  assert.deepEqual([made.status, made.body.view.offer.days], [201, 60]);
  assert.equal((await post('borrower', { action: 'accept', agentRef: TOOL, code: made.body.code, ...TERMS }, { origin: 'https://evil.test' })).status, 403);
  assert.equal((await post('borrower', { action: 'accept', agentRef: TOOL, code: made.body.code, ...TERMS }, { [OWNER_SCOPE_HEADER]: await ownerScopeFor('x') })).status, 409);
  assert.equal((await post('borrower', { action: 'accept', agentRef: TOOL, code: made.body.code, ...TERMS })).body.view.rental.role, 'borrower');
  for (const body of [{ action: 'steal' }, [], null]) assert.equal((await post('owner', body)).status, 400);
  assert.match(read('lib/noah-rental-server.ts'), /NOAH_AGENT_RENTAL\) \? createNoahRentalStore/u);
  assert.match(read('lib/noah-intake-api.ts'), /detail\.listed && deps\.rentalOpen \? \{ rental: true \}/u);
});

const SCOPE = `owner-v1:${'a'.repeat(64)}`, blank = { agentRef: TOOL, lender: false, offer: null, rental: null };
async function box(view, reply = {}) {
  const ui = screen({ modules: { '@/lib/owner-intent': ownerIntent }, fetch: (request) => ({ body: { ownerScope: SCOPE, ...(request.method === 'POST' ? reply : { view }) } }) });
  const page = ui.mount('components/noah-rental-box.tsx', { agentRef: TOOL });
  await page.flush();
  assert.equal(ui.calls.length, 0, '開くまで、入口を読まない');
  page.find('details')[0].props.onToggle({ currentTarget: { open: true } }); await page.flush();
  return { ui, page };
}
void test('画面: 持ち主は条件を決めて合言葉を作る。割合は % で入れる。お金の受け渡しがまだ無い事を、いつも出す', async () => {
  const offer = { id: 'r1', codeUntil: NOW, pay: 'share', amount: 1250, days: 60 };
  const { ui, page } = await box({ ...blank, lender: true }, { code: 'C'.repeat(20), view: { ...blank, lender: true, offer } });
  assert.match(page.text(), /お金の受け渡しは、まだ Noah の中ではできません/u);
  page.find('select')[0].props.onChange({ target: { value: 'share' } }); await page.flush();
  const [amount, days] = page.find('input');
  amount.props.onChange({ target: { value: '12.5' } }); days.props.onChange({ target: { value: '60' } }); await page.flush();
  await page.click('合言葉を作る'); await page.flush();
  assert.deepEqual(ui.calls.at(-1).body, { action: 'offer', agentRef: TOOL, pay: 'share', amount: 1250, days: 60 });
  assert.equal(page.find('input')[0].props.value, 'C'.repeat(20));
  assert.match(page.text(), /入金の 12\.5%・60 日/u);
  await page.click('取り下げる'); await page.flush();
  assert.deepEqual(ui.calls.at(-1).body, { action: 'withdraw', id: 'r1' });
});
void test('画面: 借りる人は、条件を見てから借りる。借りている間は、期限と、30 日後に終わりにするボタンが出る', async () => {
  const { ui, page } = await box(blank, { terms: TERMS });
  page.find('input')[0].props.onChange({ target: { value: 'ABCDE' } }); await page.flush();
  assert.doesNotMatch(page.text(), /この条件で借りる/u);
  await page.click('条件を見る'); await page.flush();
  assert.match(page.text(), /月 .5,000・60 日/u);
  await page.click('この条件で借りる'); await page.flush();
  assert.deepEqual(ui.calls.at(-1).body, { action: 'accept', agentRef: TOOL, code: 'ABCDE', ...TERMS });
  const renting = await box({ ...blank, rental: { id: 'r1', role: 'borrower', startedAt: NOW, endsAt: NOW + 60 * DAY, notice: false, ...TERMS } });
  assert.match(renting.page.text(), /この Agent を借りています。/u);
  await renting.page.click('30 日後に終わりにする'); await renting.page.flush();
  assert.deepEqual(renting.ui.calls.at(-1).body, { action: 'end', id: 'r1' });
});

void test('言葉は 6 言語。migration は足すだけで、2 回流しても同じ。2 つの置き場所が同じ', () => {
  const code = read('components/noah-rental-box.tsx').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gmu, '');
  for (const [, text] of code.matchAll(/t\('([^']+)'/gu)) assert.ok(NOAH_MESSAGES[text], `訳が無い: ${text}`);
  const slots = (text) => [...text.matchAll(/\{\w+\}/gu)].map(([slot]) => slot).toSorted((a, b) => a.localeCompare(b));
  for (const [ja, others] of Object.entries(NOAH_RENTAL_MESSAGES)) { assert.equal(others.length, 5, ja); for (const other of others) assert.deepEqual(slots(other), slots(ja), other); }
  assert.equal(read('drizzle-main/0152_noah_agent_rentals.sql'), DDL);
  const sql = new DatabaseSync(':memory:'), schema = () => JSON.stringify(sql.prepare('SELECT type,name,sql FROM sqlite_master ORDER BY name').all());
  sql.exec(DDL); const first = schema(); sql.exec(DDL); assert.equal(schema(), first); sql.close();
});
