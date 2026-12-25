// 名義と一緒に運用の権限を渡す・手入れの選び方（codex/tasks/223 の段 2。引き継ぎ書の判断 2・3 と、手順 5 の試験の一覧）。
import assert from 'node:assert/strict';
import test from 'node:test';

import { akiraFixture } from './fixtures/noah/akira.mjs';
import { AKIRA_TITLE_TERMS } from '../lib/noah-akira-title.ts';
import { createNoahTitleCare, noahCareDecide } from '../lib/noah-title-care.ts';
import { noahAgentStore } from '../lib/noah-agent-store.ts';

const MONTH = '2026-12';
const AGENT = 'noah.agent-x';
const OPEN = JSON.stringify({ titleOpen: true });
const CARE = JSON.stringify({ careOpen: true });

/** 本番の表と同じ列（drizzle の 0021・0030 と、載せた元の file の行の形）。 */
const SKY_TABLES = `
CREATE TABLE sky_tool_packages (package_key TEXT PRIMARY KEY, tool_id TEXT NOT NULL, version TEXT NOT NULL, user_id TEXT NOT NULL, manifest TEXT NOT NULL,
  manifest_sha256 TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'submitted', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, published_at INTEGER);
CREATE TABLE sky_tool_package_reviews (id TEXT PRIMARY KEY, package_key TEXT NOT NULL, manifest_sha256 TEXT NOT NULL, reviewer_id TEXT NOT NULL, decision TEXT NOT NULL,
  source_revision TEXT, source_sha256 TEXT, checks_json TEXT NOT NULL, evidence_json TEXT NOT NULL, notes TEXT NOT NULL, reviewed_at INTEGER NOT NULL, expires_at INTEGER);
CREATE TABLE sky_commerce_offers (package_key TEXT NOT NULL, seller_user_id TEXT NOT NULL, mode TEXT NOT NULL, manifest_sha256 TEXT NOT NULL, amount_minor INTEGER NOT NULL,
  currency TEXT NOT NULL, revision INTEGER NOT NULL, active INTEGER NOT NULL, terms_url TEXT NOT NULL, refund_policy TEXT NOT NULL, updated_at INTEGER NOT NULL);
CREATE TABLE sky_agent_settings (owner_user_id TEXT NOT NULL, id TEXT NOT NULL, source_tool TEXT, settings TEXT NOT NULL, revision INTEGER NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
CREATE UNIQUE INDEX idx_sky_agent_settings_owner_id ON sky_agent_settings (owner_user_id, id);
CREATE TABLE sky_connections (user_id TEXT NOT NULL, tool TEXT NOT NULL, scope TEXT NOT NULL DEFAULT 'execute', consent_version TEXT NOT NULL, connected_at INTEGER NOT NULL);
CREATE TABLE noah_agent_uploads (id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, manifest TEXT NOT NULL, manifest_sha256 TEXT NOT NULL, source_key TEXT, source_name TEXT,
  source_bytes INTEGER, source_sha256 TEXT, original_key TEXT, original_name TEXT, original_bytes INTEGER, original_sha256 TEXT, processing_json TEXT,
  upload_state TEXT NOT NULL, created_at INTEGER NOT NULL, deleted_at INTEGER);`;

function setup(t, { market = CARE } = {}) {
  const f = akiraFixture(t, { rules: OPEN, market, titleControl: true });
  f.sql.exec(SKY_TABLES);
  const at = 1;
  for (const version of ['1.0.0', '1.1.0']) {
    const manifest = JSON.stringify({ id: AGENT, version, source: { artifact: { uploadId: 'upload-1' } } });
    f.sql.prepare(`INSERT INTO sky_tool_packages VALUES (?, ?, ?, 'seller', ?, 'sha', 'verified', ?, ?, ?)`).run(`${AGENT}@${version}`, AGENT, version, manifest, at, at, at);
    f.sql.prepare(`INSERT INTO sky_commerce_offers VALUES (?, 'seller', 'test', 'sha', 300, 'jpy', 1, 1, 'https://t', 'none', ?)`).run(`${AGENT}@${version}`, at);
  }
  // 別の Agent の販売の条件は、止めない。
  f.sql.prepare(`INSERT INTO sky_commerce_offers VALUES ('noah.agent-xy@1.0.0', 'seller', 'test', 'sha', 300, 'jpy', 1, 1, 'https://t', 'none', ?)`).run(at);
  const settings = JSON.stringify({ name: 'X', instructions: 'i', provider: 'p', model: 'm', enabled: true, requirements: { packageKey: `${AGENT}@1.0.0` } });
  f.sql.prepare(`INSERT INTO sky_agent_settings VALUES ('seller', 'agent-x', 'gmail', ?, 3, ?, ?)`).run(settings, at, at);
  f.sql.prepare(`INSERT INTO sky_connections VALUES ('seller', 'gmail', 'execute', 'v1', ?)`).run(at);
  f.sql.prepare(`INSERT INTO noah_agent_uploads (id, owner_id, manifest, manifest_sha256, upload_state, created_at) VALUES ('upload-1', 'seller', '{}', 'sha', 'ready', ?)`).run(at);
  return f;
}

async function sold(f) {
  const added = await f.store.addLine({ ownerId: 'fan', kind: 'purchase', amountMinor: 1_000, reference: 'p-first', label: '買い切り', month: MONTH, creatorOwnerId: 'seller', agentRef: `${AGENT}@1.0.0`, instant: true });
  assert.equal(added.ok, true);
  const offered = await f.post('seller', { action: 'title.offer', agentRef: AGENT, priceMinor: 3_000_000, depositMinor: 0, terms: AKIRA_TITLE_TERMS });
  assert.equal(offered.status, 200, JSON.stringify(offered.body));
  const trade = offered.body.trade;
  assert.equal((await f.post('buyer', { action: 'title.agree', trade: trade.id, factsDigest: trade.factsDigest, terms: trade.terms })).status, 200);
  const fee = f.sql.prepare('SELECT statement_id FROM noah_akira_lines WHERE reference=?').get(`broker:${trade.id}`);
  assert.equal((await f.operator({ action: 'collect', statement: fee.statement_id, rail: 'akira_test' })).status, 200);
  assert.equal((await f.post('buyer', { action: 'title.balance.sent', trade: trade.id })).status, 200);
  return trade;
}

void test('done: packages move to the buyer, the old offers stop, settings are copied without connections, the maker record stays', async (t) => {
  const f = setup(t);
  const trade = await sold(f);
  const finished = await f.post('seller', { action: 'title.balance.received', trade: trade.id });
  assert.equal(finished.status, 200, JSON.stringify(finished.body));
  assert.equal(finished.body.trade.state, 'done');
  assert.deepEqual(f.sql.prepare('SELECT DISTINCT user_id FROM sky_tool_packages WHERE tool_id=?').all(AGENT).map((r) => r.user_id), ['buyer']);
  assert.deepEqual(f.sql.prepare('SELECT package_key, active FROM sky_commerce_offers ORDER BY package_key').all().map((r) => [r.package_key, r.active]),
    [[`${AGENT}@1.0.0`, 0], [`${AGENT}@1.1.0`, 0], ['noah.agent-xy@1.0.0', 1]]);
  const copied = f.sql.prepare("SELECT * FROM sky_agent_settings WHERE owner_user_id='buyer'").all();
  assert.equal(copied.length, 1);
  assert.equal(copied[0].source_tool, 'gmail');
  assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM sky_connections WHERE user_id='buyer'").get().n, 0);
  // 前の持ち主の設定と、作った人の最初の記録は、そのまま。
  assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM sky_agent_settings WHERE owner_user_id='seller'").get().n, 1);
  assert.equal(f.sql.prepare("SELECT owner_id FROM noah_akira_titles WHERE cause='first'").get().owner_id, 'seller');
  // 前の持ち主は、公開・取り下げができない（包みの持ち主の確かめ）。買った人は、次の版を登録できる（別の人の tool_id ではない）。
  assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM sky_tool_packages WHERE tool_id=? AND user_id='seller'").get(AGENT).n, 0);
  assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM sky_tool_packages WHERE tool_id=? AND user_id <> 'buyer'").get(AGENT).n, 0);
  // 載せた元の file は、持ち主の印を変えず、買った人も読める。前の持ち主にほかの人は読めない。
  assert.equal(f.sql.prepare("SELECT owner_id FROM noah_agent_uploads WHERE id='upload-1'").get().owner_id, 'seller');
  assert.equal((await noahAgentStore(f.db, 'buyer').get('upload-1'))?.id, 'upload-1');
  assert.equal(await noahAgentStore(f.db, 'someone').get('upload-1'), null);
  // 買った人の手入れの画面に、つなぎ先を入れ直す知らせが出る。
  const care = await f.call('buyer', 'GET', `?care=${AGENT}`);
  assert.equal(care.status, 200, JSON.stringify(care.body));
  assert.equal(care.body.reconnect, true);
  assert.equal(care.body.mode, 'self');
});

void test('a stop in the middle can be resumed: calling again writes the rest once, never twice', async (t) => {
  const f = setup(t);
  const trade = await sold(f);
  f.sql.exec('ALTER TABLE sky_agent_settings RENAME TO settings_away');
  const failed = await f.post('seller', { action: 'title.balance.received', trade: trade.id });
  assert.notEqual(failed.status, 200);
  assert.equal(f.sql.prepare('SELECT state FROM noah_akira_trades WHERE id=?').get(trade.id).state, 'balance_sent');
  assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM sky_tool_packages WHERE user_id='buyer'").get().n, 2);
  f.sql.exec('ALTER TABLE settings_away RENAME TO sky_agent_settings');
  const resumed = await f.post('seller', { action: 'title.balance.received', trade: trade.id });
  assert.equal(resumed.status, 200, JSON.stringify(resumed.body));
  assert.equal(resumed.body.trade.state, 'done');
  assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM noah_akira_titles WHERE cause='trade'").get().n, 1);
  assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM sky_agent_settings WHERE owner_user_id='buyer'").get().n, 1);
});

void test('care: self by default, eve only when careOpen, over the cap asks the owner, and a new owner starts at self', async (t) => {
  const closed = setup(t, { market: '' });
  await closed.store.addLine({ ownerId: 'fan', kind: 'purchase', amountMinor: 1_000, reference: 'p-1', label: '買い切り', month: MONTH, creatorOwnerId: 'seller', agentRef: AGENT, instant: true });
  assert.equal((await closed.call('seller', 'GET', `?care=${AGENT}`)).body.mode, 'self');
  assert.equal((await closed.post('seller', { action: 'title.care', agentRef: AGENT, mode: 'eve', capMinor: 3_000 })).status, 409);
  assert.equal((await closed.post('seller', { action: 'title.care', agentRef: AGENT, mode: 'self', capMinor: 3_000 })).status, 200);

  const f = setup(t);
  await f.store.addLine({ ownerId: 'fan', kind: 'purchase', amountMinor: 1_000, reference: 'p-1', label: '買い切り', month: MONTH, creatorOwnerId: 'seller', agentRef: AGENT, instant: true });
  assert.equal((await f.post('buyer', { action: 'title.care', agentRef: AGENT, mode: 'eve', capMinor: 3_000 })).status, 403);
  const body = (reference, amount) => ({ agentRef: AGENT, amount, label: 'Eve の手入れ', reference, note: '答えの見本を直した' });
  // 2026-12-21 の本人決定（R-noah-fees-02）で、使った分の請求は入口（運営の操作も）から足せない。残した関数の動きは、直接呼んで確かめる。
  const entry = await f.operator({ action: 'care.charge', ...body('c-entry', 1_000) });
  assert.equal(entry.status, 409);
  assert.match(entry.body.error, /2026-12-21 の決定で使わない/u);
  const care = createNoahTitleCare(f.store, { db: f.db, now: f.deps.now, uuid: f.deps.uuid, open: () => true });
  const charge = async (reference, amount) => {
    try { return { status: 200, body: await care.charge(body(reference, amount)) }; }
    catch (error) { return { status: error.status, body: { error: error.message } }; }
  };
  assert.equal((await charge('c-0', 1_000)).status, 409); // 任されていない
  assert.equal((await f.post('seller', { action: 'title.care', agentRef: AGENT, mode: 'eve', capMinor: 3_000 })).status, 200);
  f.method('seller');
  assert.equal((await f.post('seller', { action: 'settings', capMinor: 30_000 })).status, 200);
  const first = await charge('c-1', 2_000);
  assert.equal(first.status, 200, JSON.stringify(first.body));
  assert.equal(first.body.needs, null);
  const line = f.sql.prepare("SELECT kind, owner_id, detail FROM noah_akira_lines WHERE reference='care:c-1'").get();
  assert.deepEqual({ kind: line.kind, owner: line.owner_id, detail: JSON.parse(line.detail) }, { kind: 'agent_usage', owner: 'seller', detail: { upkeep: true, care: true } });
  const over = await charge('c-2', 2_000);
  assert.equal(over.body.needs, 'owner');
  assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM noah_akira_lines WHERE reference='care:c-2'").get().n, 0);
  const view = (await f.call('seller', 'GET', `?care=${AGENT}`)).body;
  assert.equal(view.usedMinor, 2_000);
  assert.deepEqual(view.log.filter((row) => row.byEve).map((row) => row.kind), ['ask', 'charge']);
  // 記録は、直せない・消せない。
  assert.throws(() => f.sql.prepare('DELETE FROM noah_akira_care_log').run(), /AKIRA_CARE_LOG_IMMUTABLE/u);
  // 持ち主が替わると「自分でする」に戻る（前の持ち主の「任せる」を引き継がない）。
  await f.store.titleRecord({ agentRef: AGENT, ownerId: 'heir', cause: 'operator', note: '運営が名義を直した記録', actor: 'operator-1' });
  assert.equal((await f.call('heir', 'GET', `?care=${AGENT}`)).body.mode, 'self');
});

void test('what Eve may do without asking: owner decisions always ask, adopting needs a Jev pass', () => {
  for (const action of ['price', 'withdraw', 'sell', 'stop', 'over_cap']) {
    assert.equal(noahCareDecide('eve', action), 'ask_owner', action);
    assert.equal(noahCareDecide('self', action), 'ask_owner', action);
  }
  assert.equal(noahCareDecide('eve', 'propose'), 'allowed');
  assert.equal(noahCareDecide('eve', 'trial'), 'allowed');
  assert.equal(noahCareDecide('self', 'propose'), 'ask_owner');
  assert.equal(noahCareDecide('eve', 'adopt'), 'refuse');
  assert.equal(noahCareDecide('eve', 'adopt', { jevPassed: true }), 'allowed');
  assert.equal(noahCareDecide('self', 'adopt', { jevPassed: true }), 'ask_owner');
});
