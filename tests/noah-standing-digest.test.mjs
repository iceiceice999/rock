// 開かれない時の知らせ方（W-noah-standing-9）。止めずに、月 1 回のまとめにする。手元の記憶の中の D1 と、偽のクラウドだけで確かめる。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { standingFixture, OWNER, OTHER, AGENT, AGENT2, NOW, MIN, HOUR, DAY, CONN } from './fixtures/noah/standing.mjs';
import { handsFixture } from './fixtures/noah/hands.mjs';
import { createNoahStandingApi } from '../lib/noah-standing-api.ts';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from '../lib/owner-intent.ts';
import { standingMonthlyRing } from '../lib/noah-standing-contract.ts';

const digests = (f) => f.rows('noah_standing_messages', "code = 'digest' ORDER BY created_at");
const monthOf = (ms) => new Date(ms + 9 * HOUR).toISOString().slice(0, 7); // 東京の月
/** 1 日ぶん進め、毎日の回を最後まで終える。text が無い時は、日ごとに違う成果を返す。 */
async function day(f, text) {
  f.advance(DAY);
  await f.engine.tick();
  f.finish(text ?? `${f.time()} の成果`);
  await f.engine.tick();
  await f.engine.tick();
}
async function unseen(f, days = 31) {
  await f.entrust({ firstAt: NOW + 5 * MIN });
  for (let i = 0; i < days; i += 1) await day(f);
}
/** その知らせが、鳴らされたか。 */
const rang = (f, where) => f.rows('noah_standing_messages', where).map((r) => r.push);

void test('31 日開かなくても止めない。次の回が始まり、成果の知らせは 1 つずつ鳴らさない', async (t) => {
  const f = standingFixture(t);
  await unseen(f);
  assert.deepEqual([f.agentRow().state, f.agentRow().digest, f.agentRow().pause_when_unseen], ['on', 'month', 0]);
  const starts = f.rt.starts.length, since = f.time();
  f.notices.length = 0;
  for (let i = 0; i < 3; i += 1) await day(f);
  assert.equal(f.rt.starts.length, starts + 3, '次の回が始まる');
  assert.equal(f.count('noah_standing_messages', "code = 'paused:idle'"), 0);
  assert.deepEqual(rang(f, `kind = 'report' AND created_at > ${since}`), ['skipped', 'skipped', 'skipped'], '画面には残り、鳴らさない');
  assert.equal(f.notices.length, 0);
});

void test('まとめは月 1 回。同じ月に 2 回送らず、続けて送らない。半年、毎月 1 つ', async (t) => {
  const f = standingFixture(t);
  await unseen(f, 200);
  const rows = digests(f);
  const months = rows.map((r) => monthOf(r.created_at));
  assert.deepEqual(months, ['2027-01', '2027-02', '2027-03', '2027-04', '2027-05', '2027-06']);
  assert.equal(new Set(months).size, months.length);
  for (let i = 1; i < rows.length; i += 1) assert.ok(rows[i].created_at - rows[i - 1].created_at >= 28 * DAY);
  assert.ok(rows.every((r) => r.push === 'sent'));
  // 同じ時刻に合図が重なっても、1 つ。
  await Promise.all([f.engine.sweep({}), f.engine.sweep({}), f.engine.sweep({ ownerId: OWNER })]);
  assert.equal(digests(f).length, rows.length);
});

void test('月の終わりに送った後、次の月の初めに続けて送らない。土地の月が UTC と違っても、同じ月に 2 回送らない', async (t) => {
  for (const timeZone of ['Asia/Tokyo', 'Pacific/Kiritimati', 'Pacific/Pago_Pago']) {
    const f = standingFixture(t);
    await f.entrust({ firstAt: NOW + 900 * DAY, timeZone });
    f.sql.prepare("UPDATE noah_standing_agents SET digest = 'month'").run();
    f.set(Date.UTC(2027, 0, 31, 16));
    for (let i = 0; i < 24 * 100; i += 1) { await f.engine.sweep({}); f.advance(HOUR); }
    const rows = digests(f), keys = rows.map((r) => r.dedupe_key);
    assert.equal(new Set(keys).size, keys.length);
    assert.ok(rows.length >= 3, `${timeZone}: ${keys.join()}`);
    for (let i = 1; i < rows.length; i += 1) assert.ok(rows[i].created_at - rows[i - 1].created_at >= 28 * DAY);
  }
});

void test('「見ない時は止めて」を選んだ人だけが止まり、知らせる', async (t) => {
  const f = standingFixture(t);
  await f.entrust({ firstAt: NOW + 5 * MIN });
  await f.entrust({ owner: OTHER, firstAt: NOW + 5 * MIN });
  await f.store.setPauseWhenUnseen(OTHER, AGENT, true, f.time());
  for (let i = 0; i < 33; i += 1) {
    f.advance(DAY);
    await f.engine.tick();
    for (const run of f.rt.starts) if (f.rt.jobs.get(run.runId).state === 'queued') f.rt.jobs.set(run.runId, { state: 'returned', text: `${f.time()} の成果` });
    await f.engine.tick();
  }
  assert.deepEqual([f.agentRow(OWNER).state, f.agentRow(OWNER).digest], ['on', 'month']);
  assert.deepEqual([f.agentRow(OTHER).state, f.agentRow(OTHER).reason], ['paused', 'idle']);
  assert.deepEqual(rang(f, "code = 'paused:idle'"), ['sent']);
  assert.equal(f.count('noah_standing_messages', 'owner_id = ? AND code = ?', OTHER, 'digest'), 0);
});

void test('本人が開いたら day に戻り、また 1 日の知らせが鳴る', async (t) => {
  const f = standingFixture(t);
  await unseen(f);
  await f.store.markRead(OWNER, AGENT, f.time());
  assert.equal(f.agentRow().digest, 'day');
  f.notices.length = 0;
  await day(f);
  assert.equal(f.notices.length, 1);
});

void test('月 1 回の間も、聞いて待つ・止まった時は、すぐ 1 回知らせる。枠切れなどは鳴らさない', async (t) => {
  const f = standingFixture(t);
  await unseen(f);
  f.notices.length = 0;
  await day(f, 'どちらにしますか。\n@@noah\nask: 送ってよいですか || はい || いいえ');
  assert.deepEqual(rang(f, "kind = 'ask'"), ['sent']);
  assert.equal(f.notices.length, 1);
  // 1 日の上限（知らせ quota）は、鳴らさない。
  f.sql.prepare('UPDATE noah_standing_agents SET run_day = ?, run_count = 4').run(new Date(f.time()).toISOString().slice(0, 10));
  await f.message();
  await f.engine.tick();
  assert.deepEqual(rang(f, "code = 'quota'"), ['skipped']);
  assert.equal(f.notices.length, 1);
  // 自分の実行が 3 回続けて失敗して止まったら、すぐ知らせる。
  f.advance(DAY);
  for (let i = 0; i < 3; i += 1) { await f.message(); await f.engine.tick(); f.fail(); await f.engine.tick(); }
  assert.equal(f.agentRow().state, 'paused');
  assert.deepEqual(rang(f, "code = 'paused:failures'"), ['sent']);
  assert.equal(f.notices.length, 2);
});

void test('月 1 回の間の、鳴らす・鳴らさないの表', () => {
  for (const code of ['paused:failures', 'paused:idle', 'attention:connection', 'digest', 'hands:document', 'hands:ask', 'hands:proposal', 'trial-ended']) assert.equal(standingMonthlyRing('notice', code), 'always', code);
  assert.equal(standingMonthlyRing('notice', 'too-large'), 'once');
  for (const code of ['quota', 'quota-all', 'expired', 'unknown-run', 'ask-expired', 'hands:brake']) assert.equal(standingMonthlyRing('notice', code), 'never', code);
  assert.equal(standingMonthlyRing('ask', null), 'always');
  assert.equal(standingMonthlyRing('report', null), 'never');
});

void test('本人の手が要る知らせは、月 1 回の間も 1 件ごとにすぐ鳴る。同じ物は 2 回鳴らない', async (t) => {
  const f = standingFixture(t);
  await f.entrust({ firstAt: NOW + 900 * DAY });
  f.sql.prepare("UPDATE noah_standing_agents SET digest = 'month'").run();
  f.advance(MIN);
  for (const code of ['hands:proposal', 'hands:ask']) {
    f.notices.length = 0;
    for (const key of ['a', 'b', 'a']) { await f.engine.handNotice(OWNER, AGENT, code, `${code}:${key}`); await f.engine.dispatch({}); }
    assert.deepEqual(rang(f, `code = '${code}' ORDER BY dedupe_key`), ['sent', 'sent']);
    assert.equal(f.notices.length, 2, code);
  }
});

void test('day で鳴った後に month になり、新しい応募の文ができたら、すぐ 1 回鳴る', async (t) => {
  const f = standingFixture(t);
  await f.entrust({ firstAt: NOW + 5 * MIN });
  await day(f);
  const ring = async (key) => { f.notices.length = 0; await f.engine.handNotice(OWNER, AGENT, 'hands:proposal', `hands:proposal:${key}`); await f.engine.dispatch({}); return f.notices.length; };
  assert.equal(f.agentRow().digest, 'day');
  assert.equal(await ring('first'), 1);
  for (let i = 0; i < 31; i += 1) await day(f);
  assert.equal(f.agentRow().digest, 'month');
  assert.equal(await ring('second'), 1, '新しい応募の文は、すぐ鳴る');
  assert.equal(await ring('second'), 0, '同じ応募の文は、2 回鳴らない');
});

void test('長すぎて動かせない知らせは、day で鳴った後でも、month の間に 1 回だけ鳴る', async (t) => {
  const f = standingFixture(t);
  await f.entrust({ firstAt: NOW + 5 * MIN });
  await day(f);
  const ring = async (key) => { f.notices.length = 0; await f.engine.handNotice(OWNER, AGENT, 'too-large', `too-large:${key}`); await f.engine.dispatch({}); return f.notices.length; };
  assert.equal(await ring('day'), 1);
  for (let i = 0; i < 31; i += 1) await day(f);
  assert.equal(f.agentRow().digest, 'month');
  f.advance(MIN);
  assert.deepEqual([await ring('month-1'), await ring('month-2')], [1, 0]);
});

void test('まとめの段は、合図の時間の上限を守る。残りは次の合図で作り、始める段の時間を残す', async (t) => {
  const f = standingFixture(t);
  await f.entrust({ firstAt: NOW + 900 * DAY });
  await f.entrust({ agentId: AGENT2, firstAt: NOW + 900 * DAY });
  await f.entrust({ owner: OTHER, firstAt: NOW + 900 * DAY });
  f.sql.prepare("UPDATE noah_standing_agents SET digest = 'month'").run();
  f.advance(31 * DAY);
  const facts = f.store.digestFacts.bind(f.store);
  f.store.digestFacts = async (...args) => { f.advance(10_000); return facts(...args); }; // 1 つ作るのに 10 秒かかる。
  const made = [];
  for (let i = 0; i < 3; i += 1) { await f.engine.tick(); made.push(digests(f).length); }
  assert.deepEqual(made, [1, 2, 3]);
});

void test('まとめの中身: 回数・確かめた着金だけ・止まっている売り場・期限の近い委任状。本人のほかの物と、前の分は入れない。暗号で置く', async (t) => {
  const f = handsFixture(t);
  f.sql.exec(readFileSync(new URL('../drizzle/0060_noah_first_earning.sql', import.meta.url), 'utf8'));
  f.sql.exec('CREATE TABLE IF NOT EXISTS noah_teikibin_entries (id TEXT PRIMARY KEY)');
  f.sql.exec(readFileSync(new URL('../drizzle/0102_noah_income_evidence.sql', import.meta.url), 'utf8'));
  await f.entrust(); await f.agree({ months: 1 });
  f.advance(MIN);
  await f.round('一回目'); await f.round('二回目');
  const brake = (scope) => f.handsStore.setBrake({ id: f.uuid(), scope, reason: 'harm-streak', setBy: 'auto', now: f.time() });
  await brake(`pair:${OWNER}:coconala-requests`); await brake(`pair:${OTHER}:test-site`); await brake('destination:unused-site');
  const scope = await ownerScopeFor(OWNER), other = await ownerScopeFor(OTHER);
  for (const s of [scope, other]) f.sql.prepare("INSERT INTO noah_first_earnings (owner_scope, stage, updated_at, reviewed_by) VALUES (?, 'preparing', ?, 'r')").run(s, NOW);
  let n = 0;
  const receipt = (s, kind, yen, at, voided = null) => f.sql.prepare("INSERT INTO noah_first_earning_receipts (id, owner_scope, venue, kind, external_digest, amount_yen, received_on, verified_by, verified_at, from_stage, voided_at) VALUES (?, ?, 'coconala', ?, ?, ?, ?, 'r', ?, 'preparing', ?)")
    .run(`r${++n}`, s, kind, String(n).padStart(64, '0'), yen, yen === null ? null : '2026-12-13', at, voided);
  receipt(scope, 'payout', 5000, f.time()); receipt(scope, 'order', null, f.time()); receipt(scope, 'bank', 700, f.time(), f.time());
  receipt(scope, 'bank', 900, NOW - DAY); receipt(other, 'bank', 11000, f.time());
  f.sql.prepare("UPDATE noah_standing_agents SET digest = 'month'").run();
  await f.engine.sweep({});
  const [row] = digests(f);
  assert.ok(!row.content_cipher.includes('coconala') && !row.content_cipher.includes('5000'));
  const { openStandingMessage } = await import('../lib/noah-standing-engine.ts');
  const opened = await openStandingMessage(f.cipher, await f.store.message(OWNER, row.id));
  assert.deepEqual(opened.digest, { since: NOW, runs: 2, incomeYen: 5000, venues: ['ココナラの公開の募集'], permitUntil: f.rows('noah_mandates')[0].expires_at });
});

void test('まとめの「止まっている売り場」: 自動で掛けた売り場の全員のブレーキは、60 分で外れた後は出さない。運営が掛けた物と、本人だけの物は、外すまで出す', async (t) => {
  const f = handsFixture(t);
  await f.entrust(); await f.agree();
  const venues = async () => (await f.store.digestFacts(OWNER, AGENT, await ownerScopeFor(OWNER), NOW, f.time())).venues;
  const brake = (scope, setBy) => f.handsStore.setBrake({ id: f.uuid(), scope, reason: 'x', setBy, now: f.time() });
  await brake('destination:coconala-requests', 'auto'); await brake('destination:kyc-site', 'operator'); await brake(`pair:${OWNER}:test-site`, 'auto');
  f.advance(HOUR - 1);
  assert.deepEqual(await venues(), ['coconala-requests', 'kyc-site', 'test-site']);
  f.advance(1);
  assert.deepEqual(await venues(), ['kyc-site', 'test-site']);
  f.advance(30 * DAY);
  assert.deepEqual(await venues(), ['kyc-site', 'test-site']);
});

void test('取れない項目は、空にせず省く（手と初回の売上の表が無い時）', async (t) => {
  const f = standingFixture(t);
  await unseen(f);
  for (let i = 0; i < 2; i += 1) await day(f);
  const digest = (await f.opened()).find((m) => m.code === 'digest').digest;
  assert.deepEqual(Object.keys(digest).sort(), ['runs', 'since']);
  assert.ok(digest.runs >= 29);
});

void test('入口: 「見ない時は止めて」は、本人の自分の Agent だけ。初めは切', async (t) => {
  const f = standingFixture(t);
  await f.entrust();
  await f.entrust({ owner: OTHER });
  let owner = OWNER;
  const api = createNoahStandingApi({
    open: true, store: f.store, engine: f.engine, cipher: f.cipher, now: f.time, uuid: f.uuid, authenticate: async () => owner,
    agents: { get: async (o, i) => f.agents.get(`${o}:${i}`) ?? null }, inspect: async () => ({ connectionId: CONN, connected: true, digest: 'x' }), authorize: async () => undefined, closedRuns: async () => true,
  });
  const url = 'https://noah.test/api/noah/standing';
  const post = async (body, scope = owner) => {
    const r = await api(new Request(url, { method: 'POST', headers: { Origin: 'https://noah.test', 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: await ownerScopeFor(scope) }, body: JSON.stringify(body) }));
    return { status: r.status, body: await r.json() };
  };
  assert.equal((await (await api(new Request(url))).json()).agents[0].pauseWhenUnseen, false);
  const on = await post({ action: 'pauseWhenUnseen', agentId: AGENT, on: true });
  assert.deepEqual([on.status, on.body.agents[0].pauseWhenUnseen], [200, true]);
  assert.equal(f.agentRow(OTHER).pause_when_unseen, 0, '別の本人の行は変えない');
  assert.equal((await post({ action: 'pauseWhenUnseen', agentId: AGENT, on: 1 })).status, 400);
  assert.equal((await post({ action: 'pauseWhenUnseen', agentId: AGENT2, on: true })).status, 404);
  owner = OTHER;
  assert.equal((await post({ action: 'pauseWhenUnseen', agentId: AGENT, on: true }, OWNER)).status, 409);
  assert.equal(f.agentRow(OTHER).pause_when_unseen, 0);
});

void test('画面: 切り替えは初めは切で、押すと本人の操作を送る。まとめは、ある項目だけを出す', async () => {
  const { screen } = await import('./fixtures/noah/screen.mjs');
  const ownerScope = await ownerScopeFor('digest-ui');
  const agent = { agentId: AGENT, name: '係', state: 'on', reason: null, revision: 3, running: false, runsToday: 0, dailyRuns: 4, timeZone: 'Asia/Tokyo', schedule: null, followUps: [], unread: 0, pauseWhenUnseen: false };
  const message = { id: AGENT2, agentId: AGENT, kind: 'notice', code: 'digest', title: '', body: '', question: null, choices: [], answer: null, state: 'new', revision: 1, createdAt: NOW, askExpiresAt: null, digest: { since: NOW - 30 * DAY, runs: 28, venues: ['ココナラの公開の募集'] } };
  const view = (patch = {}) => ({ open: true, ownerScope, closedRuns: true, limits: { dailyRunsDefault: 4, dailyRunsMax: 12, agentsPerOwner: 5, requestChars: 2000, ownerNotesChars: 2000, answerChars: 500 }, agents: [{ ...agent, ...patch }], messages: [message] });
  const store = new Map();
  const ui = screen({ now: NOW, localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => { store.set(k, v); }, removeItem: (k) => { store.delete(k); } }, document: { visibilityState: 'visible' }, fetch: (call) => ({ body: view(call.method === 'POST' && JSON.stringify(call.body).includes('pauseWhenUnseen') ? { pauseWhenUnseen: true } : {}) }) });
  const page = ui.mount('components/noah-standing.tsx', { personalAgentId: AGENT, connectionId: CONN, prompt: '' });
  await page.tick(0);
  const box = () => page.find('input').find((node) => 'data-standing-unseen' in node.props);
  assert.equal(box().props.checked, false);
  assert.match(page.text(), /進めた回数: 28 回/u);
  assert.match(page.text(), /止まっている売り場: ココナラの公開の募集/u);
  assert.doesNotMatch(page.text(), /入金|委任状の期限/u);
  box().props.onChange({ target: { checked: true } });
  await page.tick(0);
  assert.equal(box().props.checked, true);
  const { NOAH_STANDING_MESSAGES } = await import('../lib/noah-i18n-standing.ts');
  for (const key of ['見ない時は止めて（30 日開かない時）', '切ってある時は、止めずに、月 1 回のまとめで知らせます。', 'しばらく開かれていないので、月 1 回のまとめで知らせます。']) assert.equal(NOAH_STANDING_MESSAGES[key].length, 5, key);
});
