import test from 'node:test';
import assert from 'node:assert/strict';
import { createNoahCloudApi, createNoahCloudResultApi, noahCloudRuntime } from '../lib/noah-cloud-api.ts';
import { createNoahPersonalAgentsApi, personalAgents, personalWorkPrompt } from '../lib/noah-personal-agents.ts';
import { eveAdviceProposal, eveReturnedProposal } from '../lib/eve-consultation-proposal.ts';
import { noahProjectDetail } from '../lib/noah-project-api.ts';
import { createNoahAskApi } from '../lib/noah-ask.ts';
import { parseNoahFlags } from '../lib/noah-flags.ts';
import { noahWorkAgentHref } from '../lib/noah-work-view.ts';
import { noahBrowserRequestAllowed } from '../lib/noah-browser-session.ts';
import { ownerScopeFor } from '../lib/owner-intent.ts';
import { fixture } from './fixtures/noah/intake.mjs';
import { screen } from './fixtures/noah/screen.mjs';
import * as cloudContract from '../lib/noah-cloud-contract.ts';
import * as ownerIntent from '../lib/owner-intent.ts';
import * as engineering from '../lib/noah-engineering.ts';
import { NOAH_CLOUD_MODEL, NOAH_CLOUD_REASONING_MODEL, NOAH_CLOUD_PROFILES, NOAH_EVE_HERMES_PROJECT, NOAH_PERSONAL_TEXT_PURPOSE } from '../lib/noah-cloud-contract.ts';
import { NoahAgentError } from '../lib/noah-agent-upload.ts';
import { noahModel } from '../lib/noah-model-catalog.mjs';

const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const distribution = NOAH_CLOUD_PROFILES.hermes.sha256, version = NOAH_CLOUD_PROFILES.hermes.version;
const project = NOAH_EVE_HERMES_PROJECT, origin = 'https://noah.test';
const entry = { cloudProfile: 'hermes', card: { id: project, feedbackId: project, href: 'https://github.com/NousResearch/hermes-agent', name: 'Hermes', sources: [] }, families: [] };
async function world(t, freeRuntime = false, extra = {}) {
  const f = fixture(t); let owner = 'owner-a', listed = true, denied = false, confirmRequired = false, count = 0, admissionStatus = 200, receipt;
  const secret = crypto.randomUUID() + crypto.randomUUID();
  const records = new Map(), starts = [];
  const api = createNoahCloudApi({ ...extra, db: f.db, now: f.time, receiptKey: secret, freeRuntime, authenticate: async () => owner, directory: async () => listed ? [entry, { ...entry, cloudProfile: 'memory', card: { ...entry.card, id: 'project-' + 'b'.repeat(64), feedbackId: 'project-' + 'b'.repeat(64), href: NOAH_CLOUD_PROFILES.memory.repository } }] : [], authorize: async (_owner, _target, _action, _digest, confirmed) => { if (denied) throw Error('DENIED'); if (confirmRequired && !confirmed) throw new NoahAgentError('毎回確認してください', 409); }, runtime: async input => {
    count++;
    if (input.action === 'start') { starts.push(input); receipt = input.receipt; if (admissionStatus !== 200) return Response.json({ error: '利用枠が埋まっています' }, { status: admissionStatus }); const old = records.get(input.jobId); if (!old) records.set(input.jobId, { id: input.jobId, purpose: input.purpose, model: input.model, profile: input.profile, version, distribution, mode: 'run', state: 'running', calls: 0 }); return Response.json(records.get(input.jobId)); }
    if (input.action === 'stop' && records.has(input.jobId)) { const stopped = {...records.get(input.jobId),state:'cancelled'}; records.set(input.jobId,stopped); return Response.json(stopped); }
    if (input.action === 'job') return records.has(input.jobId) ? Response.json(records.get(input.jobId)) : Response.json({ error: 'not_found' }, { status: 404 });
    return Response.json({ connection: null });
  } });
  const request = async (body, headers = {}) => api(new Request(origin + '/api/noah/cloud-agents', { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', 'X-Rock-Owner-Scope': await ownerScopeFor(owner), ...headers }, body: JSON.stringify({ projectId: project, ...body }) }));
  const resultApi = createNoahCloudResultApi({ db: f.db, receiptKey: secret, now: f.time });
  const deliver = (job, patch = {}, headers = {}) => resultApi(new Request(origin + '/api/noah/cloud-agents/result', { method: 'POST', headers: { Authorization: `Bearer ${secret}`, ...headers }, body: JSON.stringify({ ticket: receipt, job, ...patch }) }));
  return { f, api, records, starts, request, deliver, requireConfirmation: () => { confirmRequired = true; }, admission: status => { admissionStatus = status; }, calls: () => count, owner: v => { owner = v; }, listed: v => { listed = v; }, deny: () => { denied = true; } };
}
void test('cloud capability is only offered for reviewed distributions when deployed, keeping provider choice', () => {
  assert.equal(noahProjectDetail(entry).connection.kind, 'setup');
  assert.deepEqual(noahProjectDetail(entry, true).connection, { kind: 'cloud', profile: 'hermes', providerFamilyId: null });
  assert.equal(noahProjectDetail({ ...entry, card: { ...entry.card, id: 'family' }, families: ['family'] }, true).connection.providerFamilyId, 'family');
  assert.equal(noahProjectDetail({ ...entry, card: { ...entry.card, href: 'https://github.com/unknown/code' } }, true).connection.kind, 'setup');
});
void test('official stdio packages use cloud execution only after deployment and never match lookalike URLs', () => {
  for (const profile of ['time', 'thinking', 'memory', 'filesystem']) {
    const reviewed = NOAH_CLOUD_PROFILES[profile];
    for (const href of [reviewed.repository, ...reviewed.aliases]) {
      const candidate = { ...entry, card: { ...entry.card, href } };
      assert.equal(noahProjectDetail(candidate).connection.kind, 'setup');
      assert.equal(noahProjectDetail(candidate, true).connection.profile, profile);
      assert.equal(noahProjectDetail({ ...candidate, card: { ...candidate.card, href: href + '-fake' } }, true).connection.kind, 'setup');
    }
  }
});
void test('browser permission is confined to the customer cloud API', () => {
  assert.equal(noahBrowserRequestAllowed(new Request(origin + '/api/noah/cloud-agents')), true);
  assert.equal(noahBrowserRequestAllowed(new Request(origin + '/api/noah/cloud-agents/admin', { method: 'POST' })), false);
  assert.equal(noahBrowserRequestAllowed(new Request(origin + '/api/noah/cloud-agents', { method: 'DELETE' })), false);
});
void test('Origin, owner scope, withdrawal, and delegation stop reject before dispatch', async t => {
  const w = await world(t), input = { action: 'start', jobId: id(1), connectionId: id(2), prompt: 'hello' };
  assert.equal((await w.request(input, { Origin: 'https://other.test' })).status, 403);
  assert.equal((await w.request(input, { 'X-Rock-Owner-Scope': 'wrong' })).status, 409);
  w.listed(false); assert.equal((await w.request(input)).status, 404); w.listed(true);
  w.deny(); assert.equal((await w.request(input)).status, 503); assert.equal(w.calls(), 0);
});
void test('cloud results remain owner-bound, stored as unverified Work, and replay cannot duplicate success', async t => {
  const w = await world(t), input = { action: 'start', jobId: id(1), connectionId: id(2), prompt: 'hello' };
  const first = await w.request(input); assert.equal(first.status, 202); assert.equal((await first.json()).job.state, 'running');
  assert.equal((await w.request({ ...input, prompt: 'changed' })).status, 409);
  w.records.set(id(1), { id: id(1), profile: 'hermes', version, distribution, mode: 'run', state: 'returned', calls: 1, result: { text: 'result', files: [], exitCode: 0, calls: 1 } });
  const poll = () => w.api(new Request(`${origin}/api/noah/cloud-agents?projectId=${project}&jobId=${id(1)}`));
  assert.equal((await (await poll()).json()).job.result.text, 'result');
  const saved = JSON.parse(w.f.sql.prepare('SELECT payload FROM work_jobs WHERE id=?').get(id(1)).payload);
  assert.equal(saved.status, 'review'); assert.equal(saved.steps[0].passed, false); assert.equal(saved.noahRemote.chargeMinor, 0);
  const before = w.calls(); await w.request(input); assert.equal(w.calls(), before, 'finished work must never dispatch again');
  w.owner('owner-b'); assert.equal((await poll()).status, 404); assert.equal(w.calls(), before);
});
void test('an old uncertain start is not automatically replayed', async t => {
  const w = await world(t), input = { action: 'start', jobId: id(1), connectionId: id(2), prompt: 'hello' };
  await w.request(input); w.f.advance(241000); const count = w.calls();
  w.records.delete(id(1));
  const response = await w.request(input); assert.equal((await response.json()).job.state, 'unknown'); assert.equal(w.calls(), count + 1); assert.equal(w.records.has(id(1)), false, 'only a read is sent; no new runtime record');
});
void test('a late start retry recovers the existing result instead of overwriting it as unknown', async t => {
  const w = await world(t), input = { action: 'start', jobId: id(1), connectionId: id(2), prompt: 'hello' };
  await w.request(input); w.f.advance(241000);
  w.records.set(id(1), { id: id(1), profile: 'hermes', version, distribution, mode: 'run', state: 'returned', calls: 1, result: { text: 'existing result', files: [], exitCode: 0 } });
  assert.equal((await (await w.request(input)).json()).job.result.text, 'existing result');
});
void test('runtime routing rejects unconfigured hosts and does not follow a redirect', async () => {
  let calls = 0;
  await assert.rejects(noahCloudRuntime({ url: 'https://attacker.test', key: crypto.randomUUID() })( {} ));
  const fn = noahCloudRuntime({ url: 'https://noah-cloud-agents.example.workers.dev', key: crypto.randomUUID() }, async (url, options) => { calls++; assert.equal(options.redirect, 'manual'); assert.equal(new URL(url).pathname, '/rpc'); assert.ok(options.headers.Authorization); return new Response(null, { status: 302 }); });
  await assert.rejects(fn({}), /転送/); assert.equal(calls, 1);
});
void test('completion is saved with the browser closed and refuses unauthenticated or mismatched receipts', async t => {
  const w = await world(t);
  await w.request({ action: 'start', jobId: id(1), connectionId: id(2), prompt: 'hello' });
  const job = { id: id(1), profile: 'hermes', version, distribution, mode: 'run', state: 'returned', calls: 1, result: { text: 'saved while closed', files: [], exitCode: 0 } };
  assert.equal((await w.deliver(job, {}, { Origin: origin })).status, 401);
  assert.equal((await w.deliver(job, {}, { Authorization: 'Bearer wrong' })).status, 401);
  assert.equal((await w.deliver(job, { ticket: 'a'.repeat(40) })).status, 503);
  assert.equal((await w.deliver({ ...job, id: id(99) })).status, 503);
  assert.equal((await w.deliver({ ...job, distribution: 'b'.repeat(64) })).status, 503);
  assert.equal((await w.deliver(job)).status, 200);
  assert.equal((await w.deliver(job)).status, 200, 'receipt replay is idempotent');
  const saved = JSON.parse(w.f.sql.prepare('SELECT payload FROM work_jobs WHERE id=?').get(id(1)).payload);
  assert.equal(saved.noahRemote.result.text, 'saved while closed'); assert.equal(saved.status, 'review');
});
void test('budget rejection leaves a failed Work, not a permanently running spinner', async t => {
  const w = await world(t); w.admission(429);
  assert.equal((await w.request({ action: 'start', jobId: id(1), connectionId: id(2), prompt: 'hello' })).status, 429);
  const saved = JSON.parse(w.f.sql.prepare('SELECT payload FROM work_jobs WHERE id=?').get(id(1)).payload);
  assert.equal(saved.noahRemote.state, 'failed');
});
void test('Eve consultations use the official free Hermes runtime and return only actual owned consultation jobs', async t => {
  const w = await world(t, true), purpose = 'eve-engineering';
  const start = { action: 'start', connectionId: id(1), jobId: id(2), prompt: 'Design an agent to sort an example reading list.' };
  const status = () => w.api(new Request(`${origin}/api/noah/cloud-agents?projectId=${project}&purpose=${purpose}`));
  assert.equal((await w.request({ ...start, purpose, projectId: 'project-' + '1'.repeat(64) })).status, 400);
  assert.equal(w.calls(), 0);
  assert.equal((await w.request({ ...start, jobId: id(3) })).status, 202);
  assert.equal((await w.request({ ...start, jobId: id(3), purpose })).status, 409);
  assert.deepEqual((await (await status()).json()).jobs, []);
  w.requireConfirmation();
  assert.equal((await w.request({ ...start, purpose })).status, 409);
  assert.equal((await w.request({ ...start, purpose, confirm: true })).status, 202);
  assert.equal(w.starts.at(-1).purpose, undefined);
  const actualText = 'Fixture generated reply for the reading list';
  const job = { ...w.records.get(start.jobId), state: 'returned', calls: 2, result: { text: actualText, files: [], exitCode: 0 } };
  assert.equal((await w.deliver(job)).status, 200);
  const { jobs } = await (await status()).json();
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].result.text, actualText);
  assert.equal(jobs[0].calls, 2);
  w.owner('different-owner');
  assert.deepEqual((await (await status()).json()).jobs, []);
  const paid = await world(t, false);
  assert.equal((await paid.request({ ...start, purpose, confirm: true })).status, 503);
  assert.equal(paid.calls(), 0);
});
void test('Eve sends a bounded combination brief with the confirmed goal and saves only a grounded, owned proposal', async t => {
  const w = await world(t, true), purpose = 'eve-engineering', prompt = '自分のブログで会議の内容を整理したい';
  const start = { action: 'start', jobId: id(2), connectionId: id(1), purpose, proposalLanguage: 'ja', prompt };
  w.requireConfirmation();
  assert.equal((await w.request(start)).status, 409);
  assert.deepEqual(w.starts, []);
  assert.equal((await w.request({ ...start, confirm: true, prompt: 'あ'.repeat(3960) })).status, 400);
  assert.equal((await w.request({ ...start, confirm: true, proposalLanguage: 'invalid' })).status, 400);
  assert.deepEqual(w.starts, []);
  assert.equal((await w.request({ ...start, confirm: true })).status, 202);
  assert.match(w.starts[0].prompt, /A catalog design example passes "記事の指示"/u);
  assert.equal(w.starts[0].purpose, 'eve-combination-advice');
  assert.match(w.starts[0].prompt, /^Return exactly one JSON object/u);
  assert.match(w.starts[0].prompt, /memory: organize supplied notes/u);
  assert.match(w.starts[0].prompt, /recording symptoms only requires a usable log/u);
  assert.match(w.starts[0].prompt, /an approved application, a purchase, or payment/u);
  assert.doesNotMatch(w.starts[0].prompt, /filesystem:/u, 'absent store profiles are not offered');
  assert.doesNotMatch(w.starts[0].prompt, /memory function|MEMORY.md/u);
  assert.ok(w.starts[0].prompt.endsWith('\n' + prompt));
  assert.equal((await w.request({ ...start, confirm: true, proposalLanguage: 'en' })).status, 409);
  const scheme = { kind: 'user_goal', recipient: '編集担当者', outcome: '確認用の記事案', acceptance: '担当者が内容を確認して掲載枠を決める', evidence: '記事案に対する担当者のレビュー記録' };
  const generated = JSON.stringify({ input: '会議のメモ', scheme, steps: [
    { agent: 'memory', role: '担当者ごとに論点を整理', output: '担当と論点の表' },
    { agent: null, role: '記事を下書きするAgent', output: '確認用の記事案' },
  ] });
  const job = { ...w.records.get(start.jobId), state: 'returned', calls: 1, result: { text: generated, files: [], exitCode: 0, calls: 1, operationCount: 0 } };
  assert.notEqual((await w.deliver({ ...job, purpose: undefined })).status, 200);
  assert.equal((await w.deliver(job)).status, 200);
  const status = () => w.api(new Request(`${origin}/api/noah/cloud-agents?projectId=${project}&purpose=${purpose}`));
  const { jobs } = await (await status()).json();
  assert.equal(jobs[0].prompt, prompt);
  assert.equal(jobs[0].proposal.steps[1].input, jobs[0].proposal.steps[0].output);
  assert.equal(jobs[0].proposal.steps[1].profile, null);
  assert.equal(jobs[0].proposal.steps[0].projectId, 'project-' + 'b'.repeat(64));
  assert.equal(jobs[0].proposal.deliverable, '確認用の記事案');
  assert.deepEqual(jobs[0].proposal.scheme, scheme);
  assert.equal(jobs[0].proposalBrief, undefined);
  assert.equal(jobs[0].runtimePurpose, 'eve-combination-advice');
  const stored = JSON.parse(w.f.sql.prepare('SELECT payload FROM work_jobs WHERE id=?').get(start.jobId).payload);
  assert.deepEqual(stored.noahRemote.used, []);
  assert.equal(stored.noahRemote.toolCalls, 0);
  assert.equal(stored.noahRemote.modelCalls, 1);
  const generic = await w.api(new Request(`${origin}/api/noah/cloud-agents?projectId=${project}`));
  assert.deepEqual((await generic.json()).jobs, []);
  assert.equal((await w.request({ ...start, confirm: true })).status, 200);
  assert.equal(w.starts.length, 1);
  w.owner('unrelated');
  assert.deepEqual((await (await status()).json()).jobs, []);
});
void test('a pending consultation created before direct advice retries its original Hermes route and brief', async t => {
  const w = await world(t, true);
  const start = { action: 'start', jobId: id(910), connectionId: id(911), purpose: 'eve-engineering', proposalLanguage: 'ja', prompt: '会議を整理する' };
  assert.equal((await w.request(start)).status, 202);
  const sql = w.f.sql, record = JSON.parse(sql.prepare('SELECT payload FROM work_jobs WHERE id=?').get(start.jobId).payload);
  delete record.noahRemote.cloud.runtimePurpose;
  record.noahRemote.cloud.proposalBrief = 'earlier authenticated Hermes instructions: ';
  sql.prepare('UPDATE work_jobs SET payload=? WHERE id=?').run(JSON.stringify(record), start.jobId);
  delete w.records.get(start.jobId).purpose;
  const response = await w.request(start);
  assert.equal(response.status, 202);
  assert.equal(w.starts.at(-1).purpose, undefined);
  assert.equal(w.starts.at(-1).prompt, record.noahRemote.cloud.proposalBrief + start.prompt);
  assert.equal((await response.json()).job.runtimePurpose, undefined);
});

void test('one direct model reply needs a grounded complete proposal and zero tool operations before the Work is returned', async t => {
  const w = await world(t, true);
  const prompt = 'A design', purpose = 'eve-engineering', proposalLanguage = 'en';
  assert.equal((await w.request({ action:'start', purpose:'eve-combination-advice', jobId:id(810), connectionId:id(811), prompt })).status, 400);
  assert.deepEqual(w.starts, []);
  const scheme = { kind:'user_goal', recipient:'Team lead', outcome:'Report', acceptance:'The team lead approves the report', evidence:'Review record' };
  const valid = { calls: 1, operationCount: 0, exitCode: 0, files: [], text: JSON.stringify({ input: 'Notes', scheme, steps: [{agent:'memory',role:'Group notes',output:'Groups'}, {agent:null,role:'Draft',output:'Report'}] }) };
  for (const [index, patch] of [{ operationCount: 1 }, { calls: 2 }, { files: null }, { files: [{}] }, { text: null }, { text: 'done' }, { text: 'Report '+valid.text }, { text: JSON.stringify({ ...JSON.parse(valid.text), scheme: undefined }) }, { text: valid.text.replace('"memory"', '"unknown"') }].entries()) {
    const jobId = id(820+index);
    assert.equal((await w.request({ action:'start', purpose, proposalLanguage, jobId, connectionId:id(811), prompt })).status, 202);
    const job = { ...w.records.get(jobId), state:'returned', calls:1, result:{ ...valid, ...patch }, usage:{inputTokens:100,outputTokens:25,neurons:2} };
    assert.equal((await w.deliver(job)).status, 200);
    const saved = JSON.parse(w.f.sql.prepare('SELECT payload FROM work_jobs WHERE id=?').get(jobId).payload);
    assert.equal(saved.noahRemote.state, 'failed');
    assert.equal(saved.noahRemote.result, undefined);
    assert.equal(saved.noahRemote.cloud.proposal, undefined);
    assert.equal(saved.noahRemote.cloud.usage.neurons, 2);
  }
});
void test('a proposed conversion can end at an approved application without claiming payment or acceptance', () => {
  const scheme = { kind: 'conversion', recipient: '紹介を希望した担当者', outcome: '相談申込', acceptance: '提携先が申込を承認', evidence: '提携先の承認レコード' };
  const model = { input: '相談の希望', steps: [
    { agent: null, role: '希望を整理', output: '候補一覧' },
    { agent: null, role: '候補を紹介', output: '相談申込' },
  ], scheme: { ...scheme, accepted: true } };
  const proposal = eveAdviceProposal(JSON.stringify(model), {});
  assert.deepEqual(proposal.scheme, scheme);
  assert.equal(proposal.accepted, undefined);
  assert.equal(eveAdviceProposal(JSON.stringify({ ...model, scheme: { ...scheme, evidence: '' } }), {}), null);
});

void test('per-job memory can supply the model design, while unlisted or repeated agents never become store recommendations', () => {
  const targets = { memory: 'project-' + 'b'.repeat(64) };
  const shape = { input: 'Notes', steps: [
    { agent: 'memory', role: 'Group notes', output: 'Groups' },
    { agent: null, role: 'Draft action items', output: 'Tasks' },
  ] };
  const saved = JSON.stringify(shape), note = { name: 'MEMORY.md', base64: Buffer.from('# Memory\n' + saved).toString('base64') };
  const legacy = eveReturnedProposal('I saved the plan.', [note], targets);
  assert.equal(legacy.deliverable, 'Tasks');
  assert.equal(legacy.scheme, undefined);
  assert.equal(eveReturnedProposal('I saved the plan.', [], targets), null);
  assert.equal(eveReturnedProposal(saved, [], {}), null);
  for (const agent of ['unlisted', '__proto__', 'memory']) {
    const changed = { ...shape, steps: [shape.steps[0], { ...shape.steps[1], agent }] };
    assert.equal(eveReturnedProposal(JSON.stringify(changed), [], targets), null);
  }
});
void test('a saved per-operation confirmation is required before dispatch', async t => {
  const w = await world(t); w.requireConfirmation();
  const input = { action: 'start', jobId: id(1), connectionId: id(2), prompt: 'hello' };
  const first = await w.request(input); assert.equal(first.status, 409); assert.equal((await first.json()).confirmationRequired, true); assert.equal(w.calls(), 0);
  assert.equal((await w.request({ ...input, confirm: true })).status, 202); assert.equal(w.calls(), 1);
});

void test('owned jobs stay stoppable after catalog removal while new work and other owners remain rejected', async t => {
  const w = await world(t);
  await w.request({action:'start',jobId:id(700),connectionId:id(701),prompt:'running'});
  w.listed(false);
  assert.equal((await w.api(new Request(`${origin}/api/noah/cloud-agents?projectId=${project}&jobId=${id(700)}`))).status,200);
  assert.equal((await w.request({action:'start',jobId:id(702),connectionId:id(701),prompt:'new'})).status,404);
  assert.equal((await (await w.request({action:'stop',jobId:id(700)})).json()).job.state,'cancelled');
  w.owner('another-owner');
  assert.equal((await w.request({action:'stop',jobId:id(700)})).status,404);
});

void test('CLI quota rejection does not retry or charge and saved results remain readable through the common result UI', async t => {
  const { screen } = await import('./fixtures/noah/screen.mjs');
  const cloudContract = await import('../lib/noah-cloud-contract.ts');
  const ownerIntent = await import('../lib/owner-intent.ts');
  const askView = await import('../lib/noah-ask-view.ts');
  const myRoutes = await import('../lib/noah-my-routes.ts');
  const pageRoutes = await import('../lib/noah-page-routes.ts');
  const unused = { default: () => null };
  const savedModules = { '@/lib/noah-my-routes': myRoutes, '@/lib/noah-page-routes': pageRoutes,
    './noah-theater': unused, './noah-library': unused, './noah-boards': {}, './sky-agent-library': unused, './sky-output-center': unused, './noah-result-data': unused };
  const w = await world(t);
  await w.request({ action: 'start', jobId: id(800), connectionId: id(801), prompt: 'saved input' });
  await w.deliver({ id: id(800), profile: 'hermes', version, distribution, mode: 'run', state: 'returned', calls: 1,
    result: { text: 'quota-independent saved result', files: [], exitCode: 0 } });
  w.admission(429);
  const asks = createNoahAskApi({ ...w.f.deps, authenticate: async () => 'owner-a', reviewers: [],
    flags: parseNoahFlags({ NOAH_INTAKE_PUBLIC: 'true', NOAH_ASK_FORM: 'true' }), cloudApi: w.api });
  const ui = screen({ modules: { '@/lib/noah-work-panels': await import('../lib/noah-work-panels.ts'), ...savedModules, './noah-ready-detail': { default: () => null }, '@/lib/noah-cloud-contract': cloudContract, '@/lib/owner-intent': ownerIntent, '@/lib/noah-ask-view': askView },
    fetch: async ({url, method, body}) => {
      let response;
      if (method === 'POST') response = await w.request(body);
      else if (url.startsWith('/api/noah/cloud-agents')) {
        response = await w.api(new Request(origin + url));
        const data = await response.json();
        // The fixture runtime has no connection handshake; supply the already connected UI state.
        return { status: response.status, body: { ...data, connection: { id: id(801), state: 'connected' } } };
      } else {
        const request = new Request(origin + url);
        response = url === '/api/noah/ask' ? await asks.collection(request) : await asks.item(request, url.split('/').at(-1));
      }
      return { status: response.status, body: await response.json() };
    } });
  const page = ui.mount('components/noah-cloud-agent.tsx', { projectId: project, profile: 'hermes', providerFamilyId: null });
  await page.flush(); await page.tick(0);
  await page.change(page.find('textarea').find(node => node.props.id === 'cloud-prompt-hermes'), 'another request');
  await page.submit(page.find('form')[0]);
  assert.match(page.text(), /利用枠が埋まっています/);
  assert.match(page.text(), /quota-independent saved result/);
  assert.equal(page.find('button', '停止').length, 0);
  const requests = ui.calls.filter(call => call.method === 'POST');
  assert.equal(requests.length, 1);
  const rejected = JSON.parse(w.f.sql.prepare('SELECT payload FROM work_jobs WHERE id=?').get(requests[0].body.jobId).payload);
  assert.equal(rejected.noahRemote.state, 'failed');
  assert.equal(rejected.noahRemote.chargeMinor, 0);
  const calls = w.calls();
  await page.tick(60000);
  assert.equal(ui.calls.filter(call => call.method === 'POST').length, 1);
  assert.equal(w.calls(), calls);
  // Even explicit replay of that exact rejected request never dispatches again.
  assert.equal((await w.request(requests[0].body)).status, 200);
  assert.equal(w.calls(), calls);
  for (let reload = 0; reload < 2; reload++) {
    const savedHref = myRoutes.noahMyHref('saved', 'results');
    assert.equal(savedHref, '/noah/saved?tab=results');
    const saved = ui.mount('components/noah-my.tsx', { params: Object.fromEntries(new URL(savedHref, 'https://noah.test').searchParams), legacy: 'saved' });
    await saved.flush();
    assert.match(saved.text(), /quota-independent saved result/);
    assert.ok(saved.find('a').some(link => link.props.href === `/noah/tasks/${id(800)}`));
    const detail = ui.mount('components/noah-task-detail.tsx', { id: id(800) });
    await detail.flush(); await detail.tick(0);
    assert.match(detail.text(), /quota-independent saved result/);
  }
  assert.equal(w.calls(), calls, 'saved-result reads must not consult the CLI runtime or budget');
});

void test('a saved personal plan binds separate new inputs and persisted results to one owner and immutable Agent', async t => {
  const w = await world(t, true);
  let owner = 'owner-a';
  const builds = [];
  const personalApi = createNoahPersonalAgentsApi({
    db: w.f.db,
    authenticate: async () => owner,
    authorizeBuild: async () => {},
    runtime: async input => {
      builds.push(input);
      const model = input.buildModel ?? (input.plan.workload === 'extract' || [id(80), id(89)].includes(input.id) ? NOAH_CLOUD_MODEL : NOAH_CLOUD_REASONING_MODEL);
      if (input.id === id(92)) return Response.json({ error: 'no_build_model_passed' }, { status: 422 });
      const selection = input.id === id(80) ? 'measured' : undefined;
      return Response.json({ id: input.id, model, instructions: '日付がない仕事には「要確認」を付ける。', selection });
    },
  });
  const base = origin + '/api/noah/personal-agents', personalAgentId = id(80);
  const plan = { name: '引き継ぎ計画', summary: '担当と期限から優先順位を決める', input: 'メモ', outcome: '作業一覧',
    acceptance: '担当と期限が原文と一致', workload: 'plan', steps: [{ role: '整理する', output: '一覧', agentId: null }] };
  const save = async (fields = {}, headers = {}) => personalApi(new Request(base, {
    method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', 'X-Rock-Owner-Scope': await ownerScopeFor(owner), ...headers },
    body: JSON.stringify({ id: personalAgentId, plan, confirm: true, ...fields }),
  }));
  const read = (agent = personalAgentId) => personalApi(new Request(base + '?id=' + agent));
  const start = (jobId, prompt, agent = personalAgentId) => w.request({ action: 'start', connectionId: id(6), jobId, personalAgentId: agent, prompt });
  const poll = (jobId, agent = personalAgentId) => w.api(new Request(origin + '/api/noah/cloud-agents?' + new URLSearchParams({ projectId: project, jobId, personalAgentId: agent })));
  assert.equal(noahBrowserRequestAllowed(new Request(base)), true);
  assert.equal(noahBrowserRequestAllowed(new Request(base, { method: 'POST' })), true);
  assert.equal(noahBrowserRequestAllowed(new Request(base + '/admin')), false);
  assert.equal((await save({}, { Origin: 'https://other.test' })).status, 403);
  assert.equal((await save({}, { 'X-Rock-Owner-Scope': 'wrong' })).status, 409);
  assert.equal((await save({confirm:false})).status, 400);
  assert.equal((await save({plan:{name:'partial'}})).status, 400);
  const saved = await (await save()).json();
  assert.equal(saved.agent.id, personalAgentId);
  assert.equal(saved.agent.outcome, '作業一覧');
  assert.equal(saved.agent.model, NOAH_CLOUD_MODEL);
  assert.deepEqual(saved.agent.build, { model: NOAH_CLOUD_MODEL, instructions: '日付がない仕事には「要確認」を付ける。' });
  assert.deepEqual(await (await save()).json(), saved);
  assert.equal(builds.length, 1);
  assert.equal(builds[0].action, 'eve-build');
  assert.equal(builds[0].model, undefined);
  assert.equal(builds[0].plan.steps[0].agentId, undefined);
  assert.equal((await save({ id: id(89) })).status, 502);
  assert.equal((await read(id(89))).status, 404);
  assert.equal((await save({ id: id(92) })).status, 422);
  assert.equal((await read(id(92))).status, 404);
  assert.equal((await save({ plan: { ...plan, name:'changed' } })).status, 409);
  assert.equal((await (await personalApi(new Request(base))).json()).agents.length, 1);
  const localBuild = { source: 'device', model: 'qwen3:4b', digest: noahModel('qwen3:4b').digest, instructions: '端末で生成した手順' };
  const beforeLocalBuild = builds.length;
  assert.equal((await save({ id: id(90), deviceBuild: { ...localBuild, digest: 'unverified' } })).status, 400);
  const localSaved = await save({ id: id(90), deviceBuild: localBuild });
  assert.equal(localSaved.status, 200);
  assert.deepEqual((await localSaved.json()).agent.build, localBuild);
  assert.equal(builds.length, beforeLocalBuild, 'local build results must not send the design for cloud inference');
  assert.equal((await save({ id: id(91), buildModel: 'qwen3:4b' })).status, 409);
  assert.equal((await save({ id: id(91), buildModel: 'unreviewed-model' })).status, 400);
  assert.equal((await save({ id: id(91), buildModel: 'qwen2.5:1.5b', deviceBuild: localBuild })).status, 400);
  const manual = await save({ id: id(91), buildModel: NOAH_CLOUD_MODEL });
  assert.equal(manual.status, 200);
  assert.equal((await manual.json()).agent.build.model, NOAH_CLOUD_MODEL);
  assert.equal(builds.at(-1).buildModel, NOAH_CLOUD_MODEL);
  assert.equal((await save({ id: id(91), buildModel: NOAH_CLOUD_REASONING_MODEL })).status, 409);
  for (const forbidden of [{ purpose: NOAH_PERSONAL_TEXT_PURPOSE }, { purpose: 'eve-engineering', personalAgentId }, { model: NOAH_CLOUD_MODEL, personalAgentId }, { runtimePurpose: NOAH_PERSONAL_TEXT_PURPOSE, personalAgentId }]) {
    assert.equal((await w.request({ action: 'start', jobId: id(81), connectionId: id(6), prompt: '想定外の送信', ...forbidden })).status, 400);
  }
  assert.deepEqual(w.starts, []);

  for (const [n, phrase] of [[81,'青空ポスター'], [82,'山吹ポストカード']]) {
    const job = id(n);
    const started = await start(job, phrase);
    assert.equal(started.status, 202);
    const dispatched = w.starts.at(-1);
    assert.equal(dispatched.purpose, NOAH_PERSONAL_TEXT_PURPOSE);
    assert.equal(dispatched.personalAgentId, personalAgentId);
    assert.equal(dispatched.model, NOAH_CLOUD_MODEL);
    assert.ok(dispatched.prompt.includes(plan.acceptance));
    assert.ok(dispatched.prompt.includes(saved.agent.build.instructions));
    assert.ok(dispatched.prompt.includes(phrase));
    assert.doesNotMatch(dispatched.prompt, /job-local todo or memory tool/);
    assert.notEqual(dispatched.project, project, 'every personal Agent has its own connection');
    const delivery = { ...w.records.get(job), state: 'returned', calls: 1, result:{ text: phrase, exitCode:0, files:[], calls:1, operationCount:0 } };
    for (const mismatch of [{ purpose: undefined }, { purpose: 'eve-combination-advice' }, { model: undefined }, { model: 'unreviewed-model' }, { model: NOAH_CLOUD_REASONING_MODEL }]) {
      assert.notEqual((await w.deliver({ ...delivery, ...mismatch })).status, 200);
    }
    w.records.set(job, delivery);
    assert.equal((await w.deliver(delivery)).status, 200, 'a signed receipt persists the result under the original catalog identity');
    assert.equal((await (await poll(job)).json()).job.result.text, phrase);
    const stored = JSON.parse(w.f.sql.prepare('SELECT payload FROM work_jobs WHERE id=?').get(job).payload);
    assert.equal(stored.status, 'review');
    assert.equal(stored.steps[0].passed, false);
    assert.deepEqual(stored.noahRemote.used, []);
    assert.equal(stored.noahRemote.toolCalls, 0);
    assert.equal(stored.noahRemote.modelCalls, 1);
    const before = w.calls();
    assert.equal((await (await start(job,phrase)).json()).job.result.text, phrase);
    assert.equal(w.calls(), before, 'a retry of returned work cannot spend again');
    assert.equal((await start(job, 'different input')).status, 409);
  }
  const detail = await (await read()).json();
  assert.deepEqual(detail.jobs.map(j => [j.id,j.prompt,j.result.text]).sort(), [
    [id(81),'青空ポスター','青空ポスター'],[id(82),'山吹ポストカード','山吹ポストカード'],
  ]);
  for (const query of ['', '&purpose=eve-engineering']) {
    const status = await w.api(new Request(origin + '/api/noah/cloud-agents?projectId=' + project + query));
    assert.deepEqual((await status.json()).jobs, []);
  }
  const common = createNoahAskApi({ ...w.f.deps, authenticate: async () => owner, reviewers: [],
    flags: parseNoahFlags({ NOAH_INTAKE_PUBLIC: 'true', NOAH_ASK_FORM: 'true' }), cloudApi: w.api });
  const commonList = async agent => (await (await common.collection(new Request(origin + '/api/noah/ask?agent=' + agent))).json()).asks;
  assert.deepEqual(await commonList(project), []);
  assert.deepEqual((await commonList(personalAgentId)).map(row => row.id).sort(), [id(81), id(82)]);
  const commonDetail = await (await common.item(new Request(origin + '/api/noah/ask/' + id(81)), id(81))).json();
  assert.equal(commonDetail.tool, plan.name);
  assert.equal(noahWorkAgentHref(commonDetail.mode, commonDetail.agentId), '/noah/engineering?personal=' + personalAgentId);
  assert.equal(commonDetail.usageReceipt.model, NOAH_CLOUD_MODEL);
  assert.equal(commonDetail.usageReceipt.agentVersion, null);
  assert.equal(commonDetail.usageReceipt.metrics.toolCalls, 0);
  assert.equal((await (await save({ id:id(83), plan: { ...plan, workload: 'extract', model: 'arbitrary' } })).json()).agent.build.model, NOAH_CLOUD_MODEL);
  assert.equal((await poll(id(81),id(83))).status, 404);
  assert.equal((await start(id(81),'青空ポスター',id(83))).status, 409);
  assert.equal((await w.api(new Request(origin + '/api/noah/cloud-agents?' + new URLSearchParams({ projectId:project,jobId:id(81) })))).status,404);
  const another = await start(id(84),'new',id(83));
  assert.equal(another.status,202);
  assert.notEqual(w.starts[0].project,w.starts.at(-1).project);
  assert.equal(w.starts[0].owner,w.starts.at(-1).owner, 'Agent selection must not reset the owner budget');
  const running = (await another.json()).job;
  const stopped = await common.item(new Request(origin + '/api/noah/ask/' + running.id, {
    method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', 'X-Rock-Owner-Scope': await ownerScopeFor(owner) },
    body: JSON.stringify({ action: 'stop', revision: running.revision }),
  }), running.id);
  assert.equal((await stopped.json()).state, 'stopped');
  assert.equal((await start(id(85),'a'.repeat(11900))).status,400);
  assert.equal((await (await save({ id:id(87), plan: { ...plan, workload: undefined } })).json()).agent.build.model, NOAH_CLOUD_REASONING_MODEL);
  owner = 'owner-b'; w.owner(owner);
  const before = w.calls();
  assert.equal((await read()).status,404);
  assert.deepEqual((await (await personalApi(new Request(base))).json()).agents, []);
  assert.equal((await start(id(86),'other')).status,404);
  assert.equal((await poll(id(81))).status,404);
  assert.equal(w.calls(),before);
});

void test('personal text receipts require one successful model call, a bounded nonempty text and zero tool operations or files', async t => {
  const w = await world(t, true), store = personalAgents(w.f.db), personalAgentId = id(101);
  const plan = { name: '要約', summary: '入力を要約', input: '原文', outcome: '要約文', acceptance: '原文と一致', steps: [{ role: '要約', output: '要約文' }] };
  await store.create('owner-a', store.record(personalAgentId, plan, plan.name), 32);
  const good = { text: '実行結果', calls: 1, files: [], operationCount: 0, exitCode: 0 };
  const invalid = [{ calls: 0 }, { calls: 2 }, { calls: undefined }, { operationCount: undefined }, { operationCount: 1 }, { files: null }, { files: [{ name: 'todo.json' }] }, { exitCode: 1 }, { text: ' \n ' }, { text: null }, { text: 'x'.repeat(132000) }];
  for (const [i, patch] of invalid.entries()) {
    const jobId = id(110 + i);
    assert.equal((await w.request({ action: 'start', connectionId: id(6), jobId, personalAgentId, prompt: '今日の原文' })).status, 202);
    const delivery = { ...w.records.get(jobId), state: 'returned', calls: 1, result: { ...good, ...patch } };
    assert.equal((await w.deliver(delivery)).status, 200);
    const stored = JSON.parse(w.f.sql.prepare('SELECT payload FROM work_jobs WHERE id=?').get(jobId).payload);
    assert.equal(stored.noahRemote.state, 'failed');
    assert.equal(stored.noahRemote.result, undefined);
  }
});

void test('a personal Hermes work from before text-only execution reuses its admitted prompt and original receipt format', async t => {
  const w = await world(t, true), personalAgentId = id(140), store = personalAgents(w.f.db);
  const plan = { name: 'まとめる', summary: '課題を記録', input: '原文', outcome: '報告', acceptance: '原文と一致', steps: [{ role: '読む', output: '報告' }] };
  await store.create('owner-a', store.record(personalAgentId, plan, plan.name), 32);
  const start = { action: 'start', connectionId: id(6), jobId: id(141), personalAgentId, prompt: '入力はこのメモ' };
  assert.equal((await w.request(start)).status, 202);
  const stored = JSON.parse(w.f.sql.prepare('SELECT payload FROM work_jobs WHERE id=?').get(start.jobId).payload);
  delete stored.noahRemote.cloud.runtimePurpose;
  delete stored.noahRemote.cloud.runtimeModel;
  w.f.sql.prepare('UPDATE work_jobs SET payload=? WHERE id=?').run(JSON.stringify(stored), start.jobId);
  const previous = w.records.get(start.jobId);
  delete previous.purpose;
  delete previous.model;
  const expected = [
    'Use the job-local todo or memory tool to organize the supplied material. Return the finished text in the language of the request.',
    'Use only the supplied input. Keep names, dates and facts exact. Mark missing facts as unknown. Do not claim any external action or access.',
    'Saved instructions: ' + JSON.stringify(plan), 'Input for this job: ' + JSON.stringify(start.prompt),
  ].join('\n');
  assert.equal((await w.request(start)).status, 202);
  assert.equal(w.starts.at(-1).prompt, expected);
  assert.equal(w.starts.at(-1).purpose, undefined);
  assert.equal(w.starts.at(-1).model, undefined);
  const delivery = { ...previous, state: 'returned', calls: 2, result: { text: '以前の実行結果', files: [], exitCode: 0 } };
  assert.equal((await w.deliver(delivery)).status, 200);
  const result = (await (await w.request(start)).json()).job;
  assert.equal(result.result.text, '以前の実行結果');
  assert.equal(result.runtimePurpose, undefined);
});

// 続けて任せる Agent（作業票 290・仕様書 6.1）: personalPrompt と workMark を渡した時だけ、文と印が変わる。渡さない時は、今と 1 字も変わらない。
void test('only a server-side standing run changes the personal prompt and marks the Work; the default path is unchanged', async t => {
  const plan = { name: '献立', summary: '献立を考える', input: '材料', outcome: '献立', acceptance: '3品', steps: [{ role: '考える', output: '献立' }] };
  const personalAgentId = id(150), label = '続けて任せた回';
  const run = async (extra) => {
    const w = await world(t, true, extra), store = personalAgents(w.f.db);
    await store.create('owner-a', store.record(personalAgentId, plan, plan.name), 32);
    const response = await w.request({ action: 'start', connectionId: id(6), jobId: id(151), personalAgentId, prompt: label });
    assert.equal(response.status, 202);
    const stored = JSON.parse(w.f.sql.prepare('SELECT payload FROM work_jobs WHERE id=?').get(id(151)).payload);
    return { dispatched: w.starts.at(-1), stored, job: (await response.json()).job };
  };
  const plain = await run({});
  assert.equal(plain.dispatched.prompt, personalWorkPrompt(plan, label));
  assert.equal(plain.stored.noahRemote.cloud.standing, undefined);
  assert.equal(plain.job.standing, false);
  const standing = await run({ personalPrompt: (saved, input) => `STANDING ${saved.name} ${input}`, workMark: { standing: true } });
  assert.equal(standing.dispatched.prompt, `STANDING ${plan.name} ${label}`);
  assert.equal(standing.stored.noahRemote.cloud.standing, true);
  assert.equal(standing.job.standing, true);
  assert.equal(standing.stored.noahRemote.prompt, label, 'the Work keeps only the fixed label, never the standing context');
  assert.notEqual(standing.stored.noahRemote.inputSha256, plain.stored.noahRemote.inputSha256, 'the standing prompt version is part of the fingerprint');
  // body からは渡せない（許す鍵の一覧は変えていない）。
  const w = await world(t, true);
  assert.equal((await w.request({ action: 'start', connectionId: id(6), jobId: id(152), personalAgentId, prompt: label, workMark: { standing: true } })).status, 400);
});

void test('Cabin range (task 285): only a holder\'s start carries the maker\'s rulers; without the gate nothing is added', async t => {
  const input = { action: 'start', jobId: id(1), connectionId: id(2), prompt: 'hello' };
  const none = await world(t);
  assert.equal((await none.request(input)).status, 202);
  assert.equal('range' in none.starts[0], false, 'closed setting: the runtime body is unchanged');
  const seen = [];
  const gate = { cabinRange: async (owner, families) => { seen.push([owner, families]); return owner === 'owner-a' ? { tier: 'cabin', dailyRuns: 40, priority: true, heavyModel: true, commercial: false } : null; } };
  const held = await world(t, false, gate);
  assert.equal((await held.request(input)).status, 202);
  assert.deepEqual(held.starts[0].range, { dailyRuns: 40, priority: true });
  assert.deepEqual(seen[0], ['owner-a', []]);
  held.owner('owner-b');
  assert.equal((await held.request({ ...input, jobId: id(3) })).status, 202);
  assert.equal('range' in held.starts[1], false, 'no seat: nothing is added');
  const broken = await world(t, false, { cabinRange: async () => { throw Error('db down'); } });
  assert.equal((await broken.request(input)).status, 202, 'a failing gate never blocks the present behaviour');
  assert.equal('range' in broken.starts[0], false);
});

void test('Eve compares text models with explicit confirmation, isolated jobs and no saved Agent', async t => {
  const w = await world(t, true);
  const trialPlan = { name:'整理', summary:'日付の整理', input:'メモ', outcome:'一覧', acceptance:'日付を保持',
    steps:[{ role:'並べる', output:'一覧', agentId:null }] };
  const data = { action:'start', jobId:id(401), connectionId:id(411), prompt:'12月15日', trialPlan, trialModel:NOAH_CLOUD_MODEL, confirm:true };
  for (const bad of [{confirm:false},{trialPlan:null},{trialModel:'other'},{personalAgentId:id(1)},{purpose:'eve-engineering'}]) {
    assert.equal((await w.request({...data,...bad})).status,400);
  }
  assert.equal(w.starts.length,0);
  for (const [i,trialModel] of [NOAH_CLOUD_MODEL,NOAH_CLOUD_REASONING_MODEL].entries()) {
    const jobId=id(401+i);
    assert.equal((await w.request({...data,jobId,trialModel})).status,202);
    const run=w.starts.at(-1);
    assert.equal(run.model,trialModel);
    assert.equal(run.purpose,NOAH_PERSONAL_TEXT_PURPOSE);
    assert.ok(run.prompt.includes('日付を保持'));
    assert.notEqual(run.project,project);
    const delivery={...w.records.get(jobId),state:'returned',calls:1,result:{text:'12月15日',exitCode:0,files:[],calls:1,operationCount:0}};
    w.records.set(jobId,delivery);
    const poll = model => w.api(new Request(origin+'/api/noah/cloud-agents?'+new URLSearchParams({projectId:project,jobId,trialModel:model})));
    assert.equal((await (await poll(trialModel)).json()).job.result.text,'12月15日');
    assert.equal((await poll(i ? NOAH_CLOUD_MODEL : NOAH_CLOUD_REASONING_MODEL)).status,404);
    w.owner('another');
    assert.equal((await poll(trialModel)).status,404);
    w.owner('owner-a');
  }
  assert.notEqual(w.starts[0].project,w.starts[1].project);
  assert.deepEqual(await personalAgents(w.f.db).list('owner-a'),[]);
  assert.equal((await w.request({...data,trialPlan:{...trialPlan,name:'変更'}})).status,409);
  const api = createNoahPersonalAgentsApi({db:w.f.db,authenticate:async()=> 'owner-a',authorizeBuild:async()=>{},
    runtime:async body=>Response.json({id:body.id,model:NOAH_CLOUD_MODEL,instructions:'日付を確認する。'})});
  const save = async runModel=>api(new Request(origin+'/api/noah/personal-agents',{method:'POST',
    headers:{Origin:origin,'Content-Type':'application/json','X-Rock-Owner-Scope':await ownerScopeFor('owner-a')},
    body:JSON.stringify({id:id(450),confirm:true,plan:trialPlan,buildModel:NOAH_CLOUD_MODEL,runModel})}));
  assert.equal((await save('unlisted')).status,400);
  const saved=await (await save(NOAH_CLOUD_REASONING_MODEL)).json();
  assert.equal(saved.agent.model,NOAH_CLOUD_REASONING_MODEL);
  assert.equal(saved.agent.build.model,NOAH_CLOUD_MODEL);
  assert.equal((await save(NOAH_CLOUD_MODEL)).status,409);
});

void test('only an explicitly confirmed saved Eve cloud Agent can receive read-only Sky300 evidence, with a stable replay', async t => {
  const w = await world(t, true), personalAgentId = id(190), store = personalAgents(w.f.db);
  const plan = { name: '選定', summary: '公開資料を比較する', input: '用途', outcome: '候補', acceptance: '出典つき', steps: [{ role: '比較', output: '候補' }] };
  await store.create('owner-a', store.record(personalAgentId, plan, plan.name), 32);
  const input = { action: 'start', connectionId: id(6), jobId: id(191), personalAgentId, prompt: '公開資料を比較する' };
  const sky300Find = { query: '32', mode: 'review' };
  assert.equal((await w.request({ ...input, sky300Find })).status, 400);
  assert.equal((await w.request({ ...input, personalAgentId: undefined, sky300Find, confirm: true })).status, 400);
  assert.equal(w.calls(), 0);
  assert.equal((await w.request({ ...input, jobId: id(192) })).status, 202);
  assert.equal(w.starts[0].prompt, personalWorkPrompt(plan, input.prompt));
  const optedIn = { ...input, sky300Find, confirm: true };
  assert.equal((await w.request(optedIn)).status, 202);
  const first = w.starts[1];
  assert.equal(first.purpose, NOAH_PERSONAL_TEXT_PURPOSE);
  assert.match(first.prompt, /Heroicons/iu);
  assert.match(first.prompt, /2026-12-25/u);
  assert.doesNotMatch(first.prompt, /sky300_icon/u);
  assert.equal((await w.request({ ...optedIn, sky300Find: { ...sky300Find, query: '47' } })).status, 409);
  assert.equal((await w.request(optedIn)).status, 202);
  const last = w.starts.at(-1);
  assert.equal(last.prompt, first.prompt);
  assert.equal(last.jobId, first.jobId);
});

const sky300SelectionPlan = { name: '選定', summary: '公開資料を比較する', input: '用途', outcome: '候補', acceptance: '出典つき', steps: [{ role: '比較', output: '候補' }] };
const selectionPrompt = 'Sky300で「Heroicons」を調べてください。';

void test('the usual saved Eve Agent form can send a Sky300 instruction without an extra UI field or a change to confirmation', async t => {
  const w = await world(t, true);
  const agent = id(193), connectionId = id(6), ownerScope = await ownerScopeFor('owner-a');
  const store = personalAgents(w.f.db);
  await store.create('owner-a', store.record(agent, sky300SelectionPlan, sky300SelectionPlan.name), 32);
  const requests = [];
  const ui = screen({
    modules: {
      '@/lib/noah-cloud-contract': cloudContract, '@/lib/owner-intent': ownerIntent,
      '@/lib/noah-engineering': engineering, './noah-ready-detail': { default: () => null },
    },
    async fetch({ method, body, headers }) {
      if (method === 'GET') return { body: { ownerScope, connection: { id: connectionId, state: 'connected' }, jobs: [] } };
      requests.push(body);
      const response = await w.request(body, { [ownerIntent.OWNER_SCOPE_HEADER]: headers[ownerIntent.OWNER_SCOPE_HEADER] });
      return { status: response.status, body: await response.json() };
    },
  });
  const page = ui.mount('components/noah-cloud-agent.tsx', {
    projectId: project, profile: 'hermes', providerFamilyId: null,
    personal: { id: agent, ownerScope, name: sky300SelectionPlan.name, input: '用途' },
  });
  await page.tick(0);
  await page.change(page.find('textarea')[0], selectionPrompt);
  await page.submit(page.find('form')[0]);
  await page.flush();
  assert.equal(requests[0].prompt, selectionPrompt);
  assert.equal(requests[0].confirm, false);
  assert.equal(requests[0].sky300Find, undefined);
  const [first] = w.starts;
  assert.equal(first.purpose, NOAH_PERSONAL_TEXT_PURPOSE);
  assert.match(first.prompt, /Sky300の選定資料/u);
  assert.match(first.prompt, /2026-12-25/u);
  const prefix = 'Current job input: ';
  const inputLine = first.prompt.split('\n').find(line => line.startsWith(prefix));
  assert.ok(inputLine);
  const jobInput = JSON.parse(inputLine.slice(prefix.length));
  const evidence = JSON.parse(jobInput.split('\n').at(-1));
  const heroicons = evidence.candidates.find(row => row.id === 32);
  assert.equal(heroicons.url, 'https://heroicons.com/');
  assert.deepEqual(heroicons.sources, [
    'https://github.com/tailwindlabs/heroicons/blob/master/LICENSE',
    'https://github.com/tailwindlabs/heroicons/blob/master/README.md',
    'https://github.com/iconify/icon-sets/blob/master/json/heroicons.json',
  ]);
  assert.doesNotMatch(first.prompt, /sky300_icon/u);
  assert.equal((await w.request(requests[0])).status, 202);
  assert.equal(w.starts.at(-1).prompt, first.prompt);
});

void test('text commands cannot skip a required confirmation and ordinary or automated requests add no evidence', async t => {
  const w = await world(t, true);
  const agent = id(194), store = personalAgents(w.f.db);
  await store.create('owner-a', store.record(agent, sky300SelectionPlan, sky300SelectionPlan.name), 32);
  const input = { action: 'start', connectionId: id(6), jobId: id(195), personalAgentId: agent };
  w.requireConfirmation();
  const waiting = await w.request({ ...input, prompt: selectionPrompt, confirm: false });
  assert.equal(waiting.status, 409);
  assert.equal((await waiting.json()).confirmationRequired, true);
  assert.equal(w.calls(), 0);
  for (const [i, prompt] of ['Sky300でアイコンを調べないで', 'Sky300の例です。', selectionPrompt + '\n長い資料があります'].entries()) {
    assert.equal((await w.request({ ...input, jobId: id(210 + i), prompt, confirm: true })).status, 202);
    assert.equal(w.starts.at(-1).prompt, personalWorkPrompt(sky300SelectionPlan, prompt));
  }
  assert.equal((await w.request({ ...input, personalAgentId: undefined, prompt: selectionPrompt, confirm: true })).status, 202);
  assert.equal(w.starts.at(-1).prompt, selectionPrompt);
  const standing = await world(t, true, { personalPrompt: (_plan, prompt) => prompt, workMark: { standing: true } });
  const standingStore = personalAgents(standing.f.db);
  await standingStore.create('owner-a', standingStore.record(agent, sky300SelectionPlan, sky300SelectionPlan.name), 32);
  assert.equal((await standing.request({ ...input, prompt: selectionPrompt })).status, 202);
  assert.equal(standing.starts[0].prompt, selectionPrompt);
});

void test('a text command admitted without evidence before this feature can still replay its original cloud input', async t => {
  const w = await world(t, true);
  const agent = id(196), store = personalAgents(w.f.db);
  await store.create('owner-a', store.record(agent, sky300SelectionPlan, sky300SelectionPlan.name), 32);
  const input = { action: 'start', connectionId: id(6), jobId: id(197), personalAgentId: agent };
  assert.equal((await w.request({ ...input, prompt: '以前の依頼' })).status, 202);
  const stored = JSON.parse(w.f.sql.prepare('SELECT payload FROM work_jobs WHERE id=?').get(input.jobId).payload);
  stored.noahRemote.prompt = selectionPrompt;
  stored.noahRemote.inputSha256 = await cloudContract.noahCloudDigest(JSON.stringify([
    project, 'hermes', distribution, input.connectionId, selectionPrompt, 'noah-personal-v1', agent, '1',
  ]));
  w.f.sql.prepare('UPDATE work_jobs SET payload=? WHERE id=?').run(JSON.stringify(stored), input.jobId);
  assert.equal((await w.request({ ...input, prompt: selectionPrompt })).status, 202);
  assert.equal(w.starts.at(-1).prompt, personalWorkPrompt(sky300SelectionPlan, selectionPrompt));
});

void test('the admitted Noah text job retains its procedure on retry, including pre-catalog requests', async t => {
  const w = await world(t,true), personalAgentId=id(427), store=personalAgents(w.f.db);
  const plan={name:'翻訳',summary:'多言語版の照合',input:'原文と訳文',outcome:'差分',acceptance:'根拠あり',steps:[{role:'点検',output:'差分'}]};
  await store.create('owner-a',store.record(personalAgentId,plan,plan.name),32);
  const request={action:'start',connectionId:id(428),jobId:id(429),personalAgentId,prompt:'sample'};
  assert.equal((await w.request(request)).status,202);
  const first=w.starts[0].prompt;
  assert.match(first,/通貨・数量・変数/);
  assert.equal((await w.request(request)).status,202);
  assert.equal(w.starts.at(-1).prompt,first);
  const job=JSON.parse(w.f.sql.prepare('SELECT payload FROM work_jobs WHERE id=?').get(request.jobId).payload);
  assert.ok(job.noahRemote.cloud.skillChecks);
  delete job.noahRemote.cloud.skillChecks;
  w.f.sql.prepare('UPDATE work_jobs SET payload=? WHERE id=?').run(JSON.stringify(job),request.jobId);
  assert.equal((await w.request(request)).status,202);
  assert.equal(w.starts.at(-1).prompt,personalWorkPrompt(plan,request.prompt,''));
});
