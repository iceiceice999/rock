import test from 'node:test';
import assert from 'node:assert/strict';
import { screen } from './fixtures/noah/screen.mjs';
import * as cloud from '../lib/noah-cloud-contract.ts';
import * as intent from '../lib/owner-intent.ts';

const owner = await intent.ownerScopeFor('personal-agent-ui');
const id = 'b535ad77-8070-4019-9ed6-ba9ba224cd03';
const modules = { '@/lib/noah-cloud-contract': cloud, '@/lib/owner-intent': intent, './noah-ready-detail': { default: () => null } };
const props = { projectId: cloud.NOAH_EVE_HERMES_PROJECT, profile: 'hermes', providerFamilyId: null, personal: { id, ownerScope: owner, input: '引き継ぎメモ' } };

void test('two different inputs stay under one personal Agent and their separate results remain after reopening', async () => {
  const jobs = [];
  const ui = screen({ modules, fetch({ method, url, body, headers }) {
    if (method === 'GET') {
      assert.equal(new URL(url, 'https://noah.test').searchParams.get('personalAgentId'), id);
      return { body: { ownerScope: owner, connection: { id: 'connected', state: 'connected' }, jobs } };
    }
    assert.equal(body.personalAgentId, id);
    assert.equal(headers[intent.OWNER_SCOPE_HEADER], owner);
    assert.equal(body.action, 'start');
    jobs.unshift({ id: body.jobId, prompt: body.prompt, state: 'returned', calls: 1, files: [], result: { text: 'fixture: ' + body.prompt } });
    return { status: 202 };
  } });
  const page = ui.mount('components/noah-cloud-agent.tsx', props);
  await page.tick(0);
  for (const text of ['会場を予約', '見本を確認']) {
    await page.change(page.find('textarea')[0], text);
    await page.submit(page.find('form')[0]);
    await page.flush();
  }
  assert.equal(new Set(jobs.map(job => job.id)).size, 2);
  const reopened = ui.mount('components/noah-cloud-agent.tsx', props);
  await reopened.tick(0);
  assert.equal(reopened.find('summary', '成果を開く').length, 2);
  assert.equal(reopened.find('button', '同じAgentに別の仕事を頼む').length, 2);
  assert.deepEqual(reopened.find('pre').map(n => reopened.text(n)), ['fixture: 見本を確認', 'fixture: 会場を予約']);
});

void test('owner mismatch refuses to show a personal job or submit another input', async () => {
  const ui = screen({ modules, fetch: () => ({ body: { ownerScope: 'different-owner', jobs: [], connection: { state: 'connected' } } }) });
  const page = ui.mount('components/noah-cloud-agent.tsx', props);
  await page.tick(0);
  assert.match(page.text(), /利用者が変わりました/);
  assert.equal(page.find('form').length, 0);
});
