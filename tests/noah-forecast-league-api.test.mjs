// 予測リーグの段 2（codex/tasks/224 の 4 章と 5 章の段 2 の受け入れ条件）。表の下書きをメモリの SQLite に流して動かす。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { akiraFixture, REVIEWER } from './fixtures/noah/akira.mjs';
import { createNoahLeagueApi, parseNoahLeagueFlags } from '../lib/noah-forecast-league-api.ts';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from '../lib/owner-intent.ts';

const LEAGUE_SQL = readFileSync(new URL('../docs/contracts/noah-forecast-league-v1.sql', import.meta.url), 'utf8');
const AGENT = 'noah.league-agent';
const FACTS = { name: '見本', topic: 'work', inside: true, onShelf: true, genomeVerified: true, maker: 'maker-1', companyRun: false, genome: null };

let seq = 0;
function paid(f, { payer, month, amount }) {
  const n = ++seq, at = Date.UTC(2026, 0, 1);
  f.sql.prepare(`INSERT INTO noah_akira_lines (id, realm, owner_id, kind, amount_minor, reference, label, month, creator_owner_id, agent_ref, take_bps, psp_bearer, statement_id, state, created_at)
    VALUES (?, 'test', ?, 'purchase', ?, ?, '買い切り', ?, 'seller', ?, 0, 'company', 'st-x', 'paid', ?)`).run(`l-${n}`, payer, amount, `r-${n}`, month, AGENT, at);
  f.sql.prepare(`INSERT INTO noah_akira_entries (id, realm, kind, reference, move_count, total_minor, state, plan, actor, created_at)
    VALUES (?, 'test', 'statement_paid', ?, 1, ?, 'posting', '{}', 'akira', ?)`).run(`e-${n}`, `p-${n}`, amount, at);
  f.sql.prepare(`INSERT INTO noah_akira_moves (entry_id, seq, realm, kind, from_account, to_account, amount_minor, line_id, created_at)
    VALUES (?, 1, 'test', 'sale', 'company', 'person:seller', ?, ?, ?)`).run(`e-${n}`, amount, `l-${n}`, at);
  f.sql.prepare("UPDATE noah_akira_entries SET state='posted', posted_at=? WHERE id=?").run(at, `e-${n}`);
}

function setup(t, { open = true, allow = 'fan-1,fan-2,seller', league = true } = {}) {
  const f = akiraFixture(t);
  if (league) f.sql.exec(LEAGUE_SQL.replaceAll('--> statement-breakpoint', ''));
  f.sql.prepare(`INSERT INTO noah_akira_titles (id, realm, agent_ref, owner_id, cause, trade_id, effective_at, recorded_by, created_at) VALUES ('t1', 'test', ?, 'seller', 'first', NULL, 1, 'akira', 1)`).run(AGENT);
  for (const [month, amount] of [['2026-09', 90_000], ['2026-10', 100_000], ['2026-11', 110_000]]) paid(f, { payer: 'buyer-a', month, amount });
  let ids = 0;
  const api = createNoahLeagueApi({
    db: f.db, now: () => f.deps.now(), uuid: () => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`,
    authenticate: async (request) => { const user = request.headers.get('x-test-user'); if (!user) throw Error('UNAUTHORIZED'); return user; },
    reviewers: [REVIEWER], flags: parseNoahLeagueFlags({ NOAH_FORECAST_LEAGUE: open ? 'on' : undefined, NOAH_FORECAST_ALLOW: allow }),
    rules: f.rules, realm: 'test', agentFacts: { agent: async () => FACTS },
  });
  async function call(who, method, query = '', body) {
    const headers = { origin: 'https://noah.test', 'content-type': 'application/json' };
    if (who) { headers['x-test-user'] = who; headers[OWNER_SCOPE_HEADER] = await ownerScopeFor(who); }
    const response = await api(new Request(`https://noah.test/api/noah/league${query}`, { method, headers, ...(body ? { body: JSON.stringify(body) } : {}) }));
    return { status: response.status, body: await response.json() };
  }
  return { f, call, get: (who, query) => call(who, 'GET', query), post: (who, body) => call(who, 'POST', '', body) };
}

void test('closed, not on the list, or without the table: 404 for everyone', async (t) => {
  assert.equal((await setup(t, { open: false }).get('fan-1')).status, 404);
  assert.equal((await setup(t).get('stranger')).status, 404);
  assert.equal((await setup(t).get(null)).status, 404);
  assert.equal((await setup(t, { league: false }).get('fan-1')).status, 404);
  assert.equal((await setup(t).get(REVIEWER)).status, 200);
});

void test('the list shows Agents with 3 closed months, the three picks, the deadline and the no-money notice; no crowd for non-reviewers', async (t) => {
  const s = setup(t);
  const view = await s.get('fan-1');
  assert.equal(view.status, 200);
  assert.equal(view.body.notice, 'これは、お金を賭けない予測です。当たっても、お金や物は、もらえません。');
  const [agent] = view.body.agents;
  assert.equal(agent.agentRef, AGENT);
  assert.equal(agent.month, '2027-01');
  assert.equal(new Date(agent.deadline + 9 * 3600_000).toISOString(), '2026-12-31T23:59:59.000Z');
  assert.deepEqual(agent.picks.up, { p10Yen: 102_200, p50Yen: 115_000, p90Yen: 127_800 });
  assert.doesNotMatch(JSON.stringify(view.body), /crowd|みんな/u);
  assert.equal((await s.get('fan-1', '?crowd=1')).status, 404);
});

void test('one forecast per person, Agent and month; the owner is recorded but not counted; numbers must be ordered', async (t) => {
  const s = setup(t);
  assert.equal((await s.post('fan-1', { action: 'forecast', agentRef: AGENT, choice: 'up' })).status, 200);
  assert.equal((await s.post('fan-1', { action: 'forecast', agentRef: AGENT, choice: 'down' })).status, 409);
  assert.equal((await s.post('fan-2', { action: 'forecast', agentRef: AGENT, choice: 'numbers', p10Yen: 200, p50Yen: 100, p90Yen: 300 })).status, 400);
  assert.equal((await s.post('fan-2', { action: 'forecast', agentRef: AGENT, choice: 'numbers', p10Yen: 80_000, p50Yen: 100_000, p90Yen: 120_000 })).status, 200);
  assert.equal((await s.post('fan-2', { action: 'forecast', agentRef: AGENT, choice: 'up', stakeYen: 100 })).status, 400);
  const owner = await s.post('seller', { action: 'forecast', agentRef: AGENT, choice: 'flat' });
  assert.equal(owner.status, 200);
  assert.equal(owner.body.forecasts[0].counted, false);
  const rows = s.f.sql.prepare('SELECT forecaster, counted FROM noah_league_forecasts ORDER BY created_at').all();
  assert.equal(rows.length, 3);
  assert.equal(rows.every((row) => row.forecaster.length === 73), true);
  // 締め切り（2026-12-31 23:59:59）の後は、2027-01 の予測を受けない。出せるのは、次の 2027-02 の予測だけ。
  s.f.advance(27 * 86_400_000);
  const late = await s.post('fan-1', { action: 'forecast', agentRef: AGENT, choice: 'flat' });
  assert.equal(late.status, 200);
  assert.deepEqual(late.body.forecasts.map((row) => row.month), ['2027-02', '2027-01']);
});

void test('after the month closes, reading scores the forecasts against the baseline; the record cannot be changed or deleted', async (t) => {
  const s = setup(t);
  await s.post('fan-1', { action: 'forecast', agentRef: AGENT, choice: 'up' });
  s.f.advance(62 * 86_400_000); // 2027-02-05
  for (const [month, amount] of [['2026-12', 120_000], ['2027-01', 125_000]]) paid(s.f, { payer: 'buyer-a', month, amount });
  const view = await s.get('fan-1');
  const [mine] = view.body.forecasts;
  assert.equal(mine.state, 'resolved');
  assert.equal(mine.actualYen, 125_000);
  assert.equal(mine.hit, true);
  // 自分（115,000 を真ん中）と既定（100,000 を真ん中）を、同じ採点で比べる。上がると読んだ人のうまさは 0 より上。
  assert.ok(mine.skill > 0);
  assert.equal(view.body.rank.count, 1);
  assert.throws(() => s.f.sql.prepare('DELETE FROM noah_league_forecasts').run(), /append-only/u);
  assert.throws(() => s.f.sql.prepare('UPDATE noah_league_forecasts SET p50_yen=1').run(), /frozen/u);
  const crowd = await s.get(REVIEWER, '?crowd=1');
  assert.equal(crowd.status, 200);
  assert.equal(crowd.body.items[0].crowdYen, null); // 10 人に足りない
  assert.equal(crowd.body.gate.met, false);
});

void test('the table has no stake, prize, payout or order columns', () => {
  assert.doesNotMatch(LEAGUE_SQL.replace(/--.*$/gmu, ''), /stake|prize|payout|bet_|order|wager|reward|賭/iu);
});

void test('Agent detail GET exposes only its target and the viewer’s matching forecast', async (t) => {
  const s = setup(t);
  await s.post('fan-1', { action: 'forecast', agentRef: AGENT, choice: 'up' });
  const detail = await s.get('fan-1', `?agentRef=${AGENT}`);
  assert.equal(detail.status, 200);
  assert.deepEqual(detail.body.agents.map(({ agentRef }) => agentRef), [AGENT]);
  assert.deepEqual(detail.body.forecasts.map(({ agentRef }) => agentRef), [AGENT]);
  const unrelated = await s.get('fan-1', '?agentRef=noah.other-agent');
  assert.deepEqual([unrelated.body.agents, unrelated.body.forecasts], [[], []]);
  assert.equal((await s.get('stranger', `?agentRef=${AGENT}`)).status, 404);
});
