import test from 'node:test';
import assert from 'node:assert/strict';
import * as cloud from '../lib/noah-cloud-contract.ts';
import { screen } from './fixtures/noah/screen.mjs';

const projectId = cloud.NOAH_EVE_HERMES_PROJECT;
const component = 'components/noah-cloud-agent.tsx';
function view(jobs = [], locale = 'ja') {
  return screen({
    locale,
    modules: {
      '@/lib/noah-cloud-contract': cloud,
      './noah-ready-detail': { default: () => null },
      './noah-workspace-panel': { default: () => null },
    },
    fetch: () => ({ body: { ownerScope: 'owner', connection: null, jobs } }),
  });
}

void test('the built-in Agent shows the recorded example before anything is submitted', async () => {
  const ui = view();
  const thinking = ui.mount(component, { projectId, profile: 'thinking', providerFamilyId: null });
  await thinking.tick(0);
  assert.match(thinking.text(), /モデル消費 0 トークン/);
  assert.match(thinking.text(), /考えや作業を1行ずつ書く/);
  assert.doesNotMatch(thinking.text(), /Cloudflareのモデルに送信|2,191 トークン/);
  const memory = ui.mount(component, { projectId, profile: 'memory', providerFamilyId: null });
  await memory.tick(0);
  assert.match(memory.text(), /4,406 トークン/);
  const hermes = ui.mount(component, { projectId, profile: 'hermes', providerFamilyId: null });
  await hermes.tick(0);
  assert.match(hermes.text(), /9,188 トークン/);
  assert.match(memory.text(), /1件につき最大 4 回/);
  assert.equal(ui.calls.filter(call => call.method === 'POST').length, 0);
});

void test('without a published sample the Agent uses its own previous successful usage', async () => {
  const personal = { id: 'personal', input: '日程をまとめる', ownerScope: 'owner' };
  const empty = view().mount(component, { projectId, profile: 'hermes', providerFamilyId: null, personal });
  await empty.tick(0);
  assert.match(empty.text(), /目安は、依頼の利用記録ができると表示/);
  const jobs = [
    { id: 'failed', state: 'failed', calls: 2, files: [], usage: { inputTokens: 422, outputTokens: 100, neurons: 11 } },
    { id: 'finished', state: 'returned', calls: 1, files: [], usage: { inputTokens: 1295, outputTokens: 55, neurons: 25 } },
  ];
  const account = view(jobs, 'en').mount(component, { projectId, profile: 'hermes', providerFamilyId: null, personal });
  await account.tick(0);
  assert.match(account.text(), /Estimated tokens per request · 1,350 tokens/);
  assert.match(account.text(), /This Agent’s last recorded usage · 1,295 input and 55 output tokens/);
  assert.match(account.text(), /422 input and 100 output tokens/, 'job history still reports the usage of failed jobs');
});
