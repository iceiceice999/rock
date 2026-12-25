// Agent 会社は Noah の中の記録（W-company-role-7・R-company-role-07）。作っても外へ通信しない事と、画面の 1 行を確かめる。
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { createNoahAgentApi } from '../lib/noah-agent-api.ts';
import { noahAgentTemplate } from '../lib/noah-agent-upload.ts';
import * as timeline from '../lib/noah-company-timeline.ts';
import { NOAH_LOCALES, noahTranslate } from '../lib/noah-i18n.ts';
import { ownerScopeFor } from '../lib/owner-intent.ts';
import { approveGoalCycle } from '../scripts/amc-goal-cycle.mjs';
import { companyReport, draft, runJobs } from '../scripts/eve-amc.mjs';
import { screen } from './fixtures/noah/screen.mjs';

const NOTE = 'Noah の中の記録です。法律上の会社ではありません';
const file = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

/** 外への口を全部ふさぐ。fetch と、http・https・tls の下にある socket の接続。呼ばれたら数えて、落とす。 */
function offline(t) {
  const calls = [];
  const refuse = (kind) => function refused() { calls.push(kind); throw Error(`外への通信: ${kind}`); };
  t.mock.method(globalThis, 'fetch', refuse('fetch'));
  t.mock.method(Socket.prototype, 'connect', refuse('socket'));
  return calls;
}

void test('making, running and exporting an Agent company never leaves the machine', async (t) => {
  const calls = offline(t);
  const base = mkdtempSync(join(tmpdir(), 'noah-agent-company-'));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const directory = join(base, 'job');
  await draft(directory, { source: file('../examples/eve-agent-engineering/handoff.eve'), model: 'auto', company: '設計室' });
  assert.ok(readdirSync(directory).includes('request.json'), '記録は、指定した保存先のファイル');
  assert.equal(companyReport([directory]).jobs[0].company, '設計室');
  await approveGoalCycle({ directory, owner: 'synthetic-test', expectedRevision: 0 });
  const [result] = await runJobs([directory]);
  assert.equal(result.phase, 'awaiting_owner_acceptance', result.reason);
  const report = companyReport([directory]);
  assert.equal(timeline.eveCompanies(JSON.stringify(report))[0].name, '設計室');
  // 記録に、登記や法人の番号の欄は無い。
  assert.deepEqual(Object.keys(report.jobs[0]).sort(), ['at', 'company', 'id', 'output', 'phase', 'replay', 'roles']);
  assert.deepEqual(calls, []);
});

void test('saving an Agent on Noah writes one row and calls nothing outside', async (t) => {
  const calls = offline(t);
  const sqlite = new DatabaseSync(':memory:');
  t.after(() => sqlite.close());
  for (const name of ['0033_noah_agent_uploads', '0034_noah_upload_refactor']) sqlite.exec(file(`../drizzle/${name}.sql`));
  const db = { prepare: (sql) => ({ bind: (...args) => ({
    first: async () => sqlite.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: sqlite.prepare(sql).all(...args) }),
  }) }) };
  const api = createNoahAgentApi({ db, authenticate: async () => 'alice' });
  const response = await api.create(new Request('https://noah.example.com/api/noah/agents', {
    method: 'POST',
    headers: { Origin: 'https://noah.example.com', 'Content-Type': 'application/json', 'X-Rock-Owner-Scope': await ownerScopeFor('alice') },
    body: JSON.stringify({ id: randomUUID(), manifest: { ...noahAgentTemplate, name: '設計室' }, rightsConfirmed: true }),
  }));
  assert.equal(response.status, 201);
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM noah_agent_uploads').get().n, 1);
  assert.deepEqual(calls, []);
});

void test('wherever the activity screen says company, it says once that this is a record inside Noah', async () => {
  const entry = { toolId: 'art', name: 'Photo studio', publishedAt: 100, isAgent: true, packageKey: 'app1', version: '1.0' };
  const ask = { agentId: 'id', host: 'Private studio', mode: 'agent', updatedAt: 10, state: 'succeeded', id: 'one', workId: '1' };
  const open = async (entries, locale) => {
    const ui = screen({ modules: { '@/lib/noah-company-timeline': timeline }, ...(locale ? { locale } : {}), fetch: async ({ url }) => ({
      body: url.startsWith('/api/noah/feed?') ? { entries, ownerScope: 'a' } : url === '/api/noah/combinations' ? [] : { asks: [ask], ownerScope: 'a' },
    }) });
    const page = ui.mount('components/noah-company-timeline.tsx');
    await page.flush();
    return page;
  };
  const times = (page, text) => page.text().split(text).length - 1;
  const page = await open([entry]);
  assert.match(page.text(), /すべての会社/);
  assert.equal(times(page, NOTE), 1);
  await page.click('自分の依頼');
  assert.equal(times(page, NOTE), 1);
  // 「会社」を出さない空の一覧には、付けない。
  const empty = await open([]);
  assert.doesNotMatch(empty.text(), /会社/);
  assert.equal(times(await open([entry], 'en'), noahTranslate('en', NOTE)), 1);
});

void test('the line is translated in every supported language', () => {
  const others = NOAH_LOCALES.filter((locale) => locale !== 'ja');
  const lines = others.map((locale) => noahTranslate(locale, NOTE));
  assert.equal(new Set([NOTE, ...lines]).size, others.length + 1);
});
