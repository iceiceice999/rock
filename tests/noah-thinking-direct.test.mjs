import test from 'node:test';
import assert from 'node:assert/strict';
import { createNoahCloudApi } from '../lib/noah-cloud-api.ts';
import { NOAH_CLOUD_PROFILES, NOAH_THINKING_DIRECT_PURPOSE } from '../lib/noah-cloud-contract.ts';
import { noahCloudRecordedToolCalls, noahRemoteUsageReceipt } from '../lib/noah-work-usage-receipt.ts';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from '../lib/owner-intent.ts';
import { fixture } from './fixtures/noah/intake.mjs';
import { workStore } from '../lib/work-store.ts';

const project = 'project-' + 'a'.repeat(64);
const origin = 'https://noah.test';
const connectionId = '00000000-0000-4000-8000-000000000010';
const jobId = '00000000-0000-4000-8000-000000000011';
const distribution = NOAH_CLOUD_PROFILES.thinking;
const url = origin + '/api/noah/cloud-agents';
const prompt = '1. 材料をそろえる\n- 開店前に確認する\n店を開ける';

void test('the Noah API records official steps with zero model usage and never sends a runtime start', async t => {
  const f = fixture(t), calls = [];
  let owner = 'owner', connected = false;
  const card = { id: project, href: distribution.repository, name: 'Sequential Thinking', sources: [] };
  const api = createNoahCloudApi({
    db: f.db, now: f.time, authenticate: async () => owner, directory: async () => [{ card, families: [] }],
    authorize: async () => {},
    runtime: async ({ action }) => {
      calls.push(action);
      assert.equal(action, 'status');
      return Response.json({ connection: connected ? { id: connectionId, state: 'connected' } : null });
    },
  });
  async function send(body) {
    return api(new Request(url, {
      method: 'POST',
      headers: { Origin: origin, 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: await ownerScopeFor(owner) },
      body: JSON.stringify({ projectId: project, ...body }),
    }));
  }
  const request = { action: 'start', jobId, connectionId, prompt };
  assert.equal((await send(request)).status, 409);
  connected = true;
  assert.equal((await send({ ...request, prompt: Array(13).fill('項目').join('\n') })).status, 400);
  assert.equal((await send(request)).status, 202);
  let response = await api(new Request(url + '?' + new URLSearchParams({ projectId: project, jobId })));
  const { job } = await response.json();
  assert.equal(job.state, 'returned');
  assert.equal(job.result.text, '1. 材料をそろえる\n2. 開店前に確認する\n3. 店を開ける');
  assert.equal(job.calls, 0);
  assert.deepEqual(job.usage, { inputTokens: 0, outputTokens: 0, neurons: 0 });
  const stored = (await workStore(f.db).get(owner, jobId)).noahRemote;
  assert.equal(stored.cloud.runtimePurpose, NOAH_THINKING_DIRECT_PURPOSE);
  assert.equal(await noahCloudRecordedToolCalls(stored), 3);
  const receipt = noahRemoteUsageReceipt('managed-cloud', stored);
  assert.equal(receipt.metrics.inputTokens + receipt.metrics.outputTokens, 0);
  assert.equal((await send(request)).status, 200);
  assert.equal((await send({ ...request, prompt: '内容を変更' })).status, 409);
  assert.deepEqual(calls, ['status', 'status']);
  owner = 'other';
  response = await api(new Request(url + '?' + new URLSearchParams({ projectId: project, jobId })));
  assert.equal(response.status, 404);
});
