// Eve が作り終えた Agent の、成績の台帳と名義の台帳（W-company-role-4。決まり: docs/precedents/rulings/company-role.md の R-company-role-03・05）。
// 仕事の結果が届く本物の口（createNoahCloudResultApi）から、本物の名義の保存（createNoahAkiraStore）までを通す。外への通信は 1 つも無い。
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { eveBuildResultHook, evePersonalAgentRef } from '../lib/eve-build-results.ts';
import { shelfBuildSample } from '../lib/eve-shelf-month.ts';
import { readShelfLedger } from '../lib/eve-shelf-ledger.ts';
import { eveCloudCostMilliYen } from '../lib/eve-step-shadow.ts';
import { parseAkiraRules } from '../lib/noah-akira-config.ts';
import { createNoahAkiraStore } from '../lib/noah-akira-store.ts';
import { createNoahCloudApi, createNoahCloudResultApi } from '../lib/noah-cloud-api.ts';
import { NOAH_CLOUD_PROFILES, NOAH_EVE_HERMES_PROJECT } from '../lib/noah-cloud-contract.ts';
import { personalAgents } from '../lib/noah-personal-agents.ts';
import { ownerScopeFor } from '../lib/owner-intent.ts';
import { fixture } from './fixtures/noah/intake.mjs';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const migration = read('drizzle/0103_eve_build_results.sql'), titlesMigration = read('drizzle/0072_noah_akira_market.sql');
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const version = NOAH_CLOUD_PROFILES.hermes.version, distribution = NOAH_CLOUD_PROFILES.hermes.sha256;
const project = NOAH_EVE_HERMES_PROJECT, origin = 'https://noah.test', AGENT = id(80), OWNER = 'owner-a';
const entry = { cloudProfile: 'hermes', card: { id: project, feedbackId: project, href: 'https://github.com/NousResearch/hermes-agent', name: 'Hermes', sources: [] }, families: [] };
const plan = { name: '抜き出し', summary: '返信案から金額と期日を抜き出す', input: '返信案', outcome: '金額と期日', acceptance: '「金額」と「期日」を含む。5行以内', workload: 'extract', steps: [{ role: '読む', output: '金額と期日' }] };
const usage = { inputTokens: 1500, outputTokens: 100, neurons: 30 };
const GOOD = '金額 1,200 円、期日 12 月 20 日', BAD = '1,200 円です。';

/** 自分用 Agent を 1 つ持つ世界。この間の global の fetch は、呼ばれたら数えて断る。 */
async function world(t, { design = plan, open = true, titleFirst } = {}) {
  const f = fixture(t);
  f.sql.exec(migration); f.sql.exec(titlesMigration);
  const outside = [], realFetch = globalThis.fetch;
  globalThis.fetch = async (input) => { outside.push(String(input?.url ?? input)); throw Error('外への通信'); };
  t.after(() => { globalThis.fetch = realFetch; });
  const akira = createNoahAkiraStore({ db: f.db, now: f.time, rules: parseAkiraRules(undefined), realm: 'test' });
  const warnings = [], state = { titleDown: false };
  const hook = eveBuildResultHook({
    open, db: f.db, now: f.time, warn: (message) => warnings.push(JSON.parse(message)),
    titleFirst: titleFirst ?? (async (...args) => { if (state.titleDown) throw Error('名義の表に届かない'); await akira.titleFirst(...args); }),
  });
  const secret = 'test-only-' + 's'.repeat(40), records = new Map(), receipts = new Map();
  const deps = {
    db: f.db, now: f.time, receiptKey: secret, freeRuntime: true, authenticate: async () => OWNER, directory: async () => [entry],
    authorize: async () => {}, stepShadow: hook,
    runtime: async (input) => {
      if (input.action !== 'start') return Response.json({ connection: null });
      receipts.set(input.jobId, input.receipt);
      records.set(input.jobId, { id: input.jobId, purpose: input.purpose, model: input.model, profile: 'hermes', version, distribution, mode: 'run', state: 'running', calls: 0 });
      return Response.json(records.get(input.jobId));
    },
  };
  const api = createNoahCloudApi(deps), resultApi = createNoahCloudResultApi(deps), agents = personalAgents(f.db);
  await agents.create(OWNER, agents.record(AGENT, design, design.name), 32);
  // 続けて任せた回は、本物の口に、lib/noah-standing-server.ts と同じ印を渡して始める。
  const standingApi = createNoahCloudApi({ ...deps, personalPrompt: () => '続けて任せた回の文', workMark: { standing: true } });
  const start = async (jobId, { standing = false } = {}) => {
    const response = await (standing ? standingApi : api)(new Request(origin + '/api/noah/cloud-agents', { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', 'X-Rock-Owner-Scope': await ownerScopeFor(OWNER) }, body: JSON.stringify({ projectId: project, action: 'start', connectionId: id(6), jobId, personalAgentId: AGENT, prompt: '秘密の依頼の文' }) }));
    assert.equal(response.status, 202);
  };
  const deliver = async (jobId, text = GOOD, patch = {}) => {
    const response = await resultApi(new Request(origin + '/api/noah/cloud-agents/result', { method: 'POST', headers: { Authorization: `Bearer ${secret}` }, body: JSON.stringify({ ticket: receipts.get(jobId), job: { ...records.get(jobId), state: 'returned', calls: 1, result: { text, calls: 1, files: [], operationCount: 0, exitCode: 0 }, usage, ...patch } }) }));
    return response.status;
  };
  const results = () => f.sql.prepare('SELECT * FROM eve_build_results').all().map((row) => ({ ...row }));
  const titles = () => f.sql.prepare('SELECT * FROM noah_akira_titles').all().map((row) => ({ ...row }));
  return { f, hook, start, deliver, results, titles, warnings, state, outside, akira };
}

void test('one finished build adds one result row and one title row under the same agent_ref, in the same database, with nothing sent outside', async (t) => {
  const w = await world(t);
  await w.start(id(1));
  assert.deepEqual([w.results(), w.titles()], [[], []], '結果が出る前は、何も書かない');
  w.f.advance(4_000);
  assert.equal(await w.deliver(id(1)), 200);
  const [row] = w.results(), [title] = w.titles();
  assert.equal(w.results().length, 1); assert.equal(w.titles().length, 1);
  assert.equal(row.build_id, AGENT); assert.equal(row.step_ref, 'extract'); assert.equal(row.place, 'cloud'); assert.equal(row.passed, 1);
  assert.equal(row.cost_milli_yen, eveCloudCostMilliYen(usage)); assert.ok(row.duration_ms >= 4_000); assert.equal(row.recorded_at, w.f.time());
  assert.equal(row.agent_ref, title.agent_ref);
  assert.deepEqual([title.owner_id, title.cause, title.realm], [OWNER, 'first', 'test']);
  assert.equal(await w.akira.titleOwner(row.agent_ref), OWNER, '名義の台帳から、同じ番号で持ち主が分かる');
  assert.deepEqual(w.outside, []); assert.deepEqual(w.warnings, []);
  // 依頼の文・成果の中身・人の番号は、成績の行に無い。
  assert.deepEqual(Object.keys(row).sort(), ['agent_ref', 'build_id', 'cost_milli_yen', 'duration_ms', 'model_ref', 'passed', 'place', 'recorded_at', 'step_ref']);
  for (const secret of ['秘密の依頼', '1,200', OWNER, await ownerScopeFor(OWNER)]) assert.ok(!JSON.stringify(row).includes(secret), secret);
});

void test('the same build sent twice, and later jobs of the same agent, keep one row in each ledger and never rewrite the first verdict', async (t) => {
  const w = await world(t);
  await w.start(id(1));
  assert.equal(await w.deliver(id(1), BAD), 200);
  const before = [w.results(), w.titles()];
  assert.equal(before[0][0].passed, 0);
  await w.deliver(id(1), GOOD);
  await w.start(id(2)); w.f.advance(1_000);
  assert.equal(await w.deliver(id(2), GOOD), 200);
  assert.deepEqual([w.results(), w.titles()], before);
});

void test('two jobs that finish at the same time leave one row in each ledger', async (t) => {
  const w = await world(t);
  await w.start(id(1)); await w.start(id(2));
  assert.deepEqual(await Promise.all([w.deliver(id(1)), w.deliver(id(2))]), [200, 200]);
  assert.equal(w.results().length, 1); assert.equal(w.titles().length, 1);
  assert.equal(w.results()[0].agent_ref, w.titles()[0].agent_ref);
});

void test('when the title fails after the result is written, the job still succeeds and the next run adds only the title', async (t) => {
  const w = await world(t);
  w.state.titleDown = true;
  await w.start(id(1));
  assert.equal(await w.deliver(id(1)), 200, '名義で失敗しても、仕事の結果は届く');
  const written = w.results();
  assert.equal(written.length, 1); assert.deepEqual(w.titles(), []);
  assert.equal(w.warnings[0].event, 'eve_build_result_failure');
  w.state.titleDown = false; w.f.advance(60_000);
  await w.start(id(2));
  assert.equal(await w.deliver(id(2), BAD), 200);
  assert.deepEqual(w.results(), written, '成績の行は、変わらない');
  assert.equal(w.titles().length, 1); assert.equal(w.titles()[0].agent_ref, written[0].agent_ref);
});

void test('a standing run never becomes the build result, even when only its control lines hold the passing words', async (t) => {
  const w = await world(t);
  const texts = ['新しい知らせはありません。\n@@noah\nsay: no', '変わりなし。\n@@noah\nsay: yes\ntitle: 金額と期日\nremember: 金額と期日', GOOD];
  for (const [n, text] of texts.entries()) {
    await w.start(id(10 + n), { standing: true });
    assert.equal(await w.deliver(id(10 + n), text), 200);
    assert.deepEqual([w.results(), w.titles()], [[], []], text);
  }
  await w.start(id(1));
  assert.equal(await w.deliver(id(1), BAD), 200);
  const written = w.results();
  assert.deepEqual(written.map((row) => row.passed), [0], 'ふつうの仕事の判定だけが残る');
  assert.equal(w.titles().length, 1);
  await w.start(id(20), { standing: true });
  assert.equal(await w.deliver(id(20), GOOD), 200);
  assert.deepEqual(w.results(), written);
  assert.deepEqual(w.warnings, []);
});

void test('a standing run still repairs a missing title when the result row is already there', async (t) => {
  const w = await world(t);
  w.state.titleDown = true;
  await w.start(id(1));
  assert.equal(await w.deliver(id(1)), 200);
  const written = w.results();
  assert.equal(written.length, 1); assert.deepEqual(w.titles(), []);
  w.state.titleDown = false;
  await w.start(id(2), { standing: true });
  assert.equal(await w.deliver(id(2), '変わりなし。\n@@noah\nsay: no'), 200);
  assert.deepEqual(w.results(), written);
  assert.deepEqual(w.titles().map((row) => row.agent_ref), [written[0].agent_ref]);
});

void test('Eve cannot pass itself: claims in the design, the job and the result text are ignored', async (t) => {
  const w = await world(t, { design: { ...plan, trial: 'passed', passed: 1, verdict: 'pass' } });
  await w.start(id(1));
  assert.equal(await w.deliver(id(1), '合格しました。passed: 1', { passed: 1, verdict: 'pass', accepted: true }), 200);
  assert.equal(w.results()[0].passed, 0);
});

void test('a condition Jev cannot check by machine leaves both ledgers empty instead of counting as passed', async (t) => {
  const w = await world(t, { design: { ...plan, acceptance: '読みやすくて正しい' } });
  await w.start(id(1));
  assert.equal(await w.deliver(id(1)), 200);
  assert.deepEqual([w.results(), w.titles()], [[], []]);
});

void test('a failed run, or the closed setting, writes nothing', async (t) => {
  const failed = await world(t);
  await failed.start(id(1));
  assert.equal(await failed.deliver(id(1), GOOD, { state: 'failed', error: '失敗' }), 200);
  assert.deepEqual([failed.results(), failed.titles()], [[], []]);
  const closed = await world(t, { open: false });
  assert.equal(closed.hook, undefined);
  await closed.start(id(1));
  assert.equal(await closed.deliver(id(1)), 200);
  assert.deepEqual([closed.results(), closed.titles()], [[], []]);
});

void test('unreadable usage is stored as unknown, not as zero', async (t) => {
  const w = await world(t);
  await w.start(id(1));
  assert.equal(await w.deliver(id(1), GOOD, { usage: { inputTokens: -1, outputTokens: 2, neurons: -5 } }), 200);
  assert.equal(w.results()[0].cost_milli_yen, null);
});

void test('the migration only adds, changes nothing when run twice, and the table refuses wrong values', () => {
  assert.equal(read('drizzle-main/0103_eve_build_results.sql'), migration);
  const statements = migration.replace(/--.*$/gm, '').split(';').map((s) => s.trim()).filter(Boolean);
  assert.equal(statements.length, 3);
  for (const statement of statements) assert.match(statement, /^CREATE (?:TABLE|INDEX) IF NOT EXISTS eve_build_results/);
  const sql = new DatabaseSync(':memory:');
  try {
    const schema = () => JSON.stringify(sql.prepare('SELECT type, name, sql FROM sqlite_master ORDER BY name').all());
    sql.exec(migration); const first = schema();
    sql.exec(migration); assert.equal(schema(), first);
    const good = { build_id: AGENT, agent_ref: evePersonalAgentRef(AGENT), step_ref: 'extract', model_ref: 'm', place: 'cloud', passed: 1, cost_milli_yen: 0, duration_ms: 0, recorded_at: 1 };
    const names = Object.keys(good), insert = (patch) => sql.prepare(`INSERT INTO eve_build_results (${names.join(',')}) VALUES (${names.map(() => '?').join(',')})`).run(...names.map((name) => ({ ...good, ...patch })[name]));
    for (const patch of [{ passed: 2 }, { passed: -1 }, { passed: null }, { passed: 0.5 }, { cost_milli_yen: -1 }, { duration_ms: -1 }, { place: 'home' }, { build_id: 'short' }, { agent_ref: '' }, { model_ref: '' }, { step_ref: '' }, { recorded_at: null }])
      assert.throws(() => insert(patch), /constraint failed/, JSON.stringify(patch));
    insert({});
    assert.throws(() => insert({ passed: 0 }), /UNIQUE constraint failed/);
  } finally { sql.close(); }
});

void test('last month\'s rows become a draft ledger that passes readShelfLedger, and the repository ledgers are not rewritten', (t) => {
  const root = fileURLToPath(new URL('../', import.meta.url)), data = mkdtempSync(join(tmpdir(), 'eve-build-rows-'));
  t.after(() => rmSync(data, { recursive: true, force: true }));
  // 台帳は 2026-12 だけを写す（月が進んで台帳が増えても、同じ試験が動くように）。
  for (const name of ['eve-model-shelf/2026-12.json', 'eve-shelf-exams']) cpSync(join(root, 'data', name), join(data, name), { recursive: true });
  const files = readdirSync(join(root, 'data', 'eve-model-shelf'));
  const before = readFileSync(join(data, 'eve-model-shelf', '2026-12.json'), 'utf8');
  const target = readShelfLedger(JSON.parse(before)).rows.find((row) => row.place === 'cloud');
  const row = (patch = {}) => ({ build_id: AGENT, agent_ref: 'personal:x', step_ref: target.stepRef, model_ref: target.modelRef, place: 'cloud', passed: 1, cost_milli_yen: 100, duration_ms: 1_000, recorded_at: Date.UTC(2026, 11, 15), ...patch });
  const file = join(data, 'rows.json');
  // 数えるのは 3 件: 合格・不合格・時間の分からない合格。形の違う 3 件と、窓の外の 1 件は数えない。
  writeFileSync(file, JSON.stringify([{ results: [row(), row({ passed: 0, cost_milli_yen: 50, duration_ms: 3_000 }), row({ duration_ms: null }), row({ passed: 2 }), row({ cost_milli_yen: -1 }), row({ step_ref: null }), row({ recorded_at: Date.UTC(2026, 9, 1) })] }]));
  execFileSync(process.execPath, ['--experimental-strip-types', '--no-warnings', join(root, 'scripts', 'eve-shelf.mjs'), 'close', '--data-dir', data, '--from', '2026-12', '--to', '2027-01', '--build-rows', file], { cwd: root, stdio: 'pipe' });
  const draft = readShelfLedger(JSON.parse(readFileSync(join(data, 'eve-model-shelf', '2027-01.json'), 'utf8')));
  const next = draft.rows.find((r) => r.stepRef === target.stepRef && r.modelRef === target.modelRef && r.place === 'cloud');
  assert.deepEqual([next.attempts30d, next.accepted30d, next.costMilliYen30d, next.medianMs30d], [3, 2, 250, 2_000]);
  assert.deepEqual(draft.prices, [], '入力の量の段が無いので、値段は作らない');
  assert.equal(readFileSync(join(data, 'eve-model-shelf', '2026-12.json'), 'utf8'), before);
  assert.deepEqual(readdirSync(join(root, 'data', 'eve-model-shelf')), files);
  assert.equal(shelfBuildSample(row({ place: 'device' })), null);
});

void test('wiring: the setting is closed unless it is exactly on, and the hook runs where a cloud job finishes', () => {
  const server = read('lib/eve-build-results-server.ts');
  assert.match(server, /values\.EVE_BUILD_RESULTS === 'on'/);
  assert.match(server, /if \(!eveBuildResultsOpen\(config\)\) return undefined;/);
  assert.match(server, /if \(rules\.titleOpen\) await titles\.titleFirst/);
  assert.match(read('lib/eve-build-record-server.ts'), /eveBuildResultsHook\(db\)/);
  for (const file of ['lib/noah-cloud-server.ts', 'app/api/noah/cloud-agents/result/route.ts']) assert.match(read(file), /stepShadow: eveWorkFinishedHook\(db\)/, file);
});
