import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { EventEmitter } from 'node:events';
import { modelMiddleware } from '../scripts/noah-model-middleware.mjs';
import { noahModel } from '../lib/noah-model-catalog.mjs';
import { eveManualModel, readEveExportPlan } from '../lib/eve-personal-build.ts';

const ownerScope = 'owner-v1:' + 'a'.repeat(64);
const model = noahModel(eveManualModel);
const goal = { model: model.id, digest: model.digest, prompt: '会議メモから担当と期限を整理したい' };
const plan = { name: '会議', summary: '整理', input: 'メモ', outcome: '一覧', acceptance: '担当と期限がある', workload: 'extract', steps: [{ agentId: null, role: '抽出', output: '一覧' }] };

void test('only explicit owner requests to the ready consented local version return typed designs', async () => {
  let calls = 0, releases = 0;
  async function submit({ body = goal, origin, consented = true, changed = false, replyPlan = plan, finish = 'stop' } = {}) {
    let checks = 0;
    const manager = {
      list: async () => [{ ...model, state: 'ready', prepared: true, consented }],
      acquire: async () => ({ validate: async () => {}, release() { releases++; } }),
    };
    const handler = modelMiddleware({
      port: 3999, referencesFor: () => async () => [], getManager: async () => manager,
      getOwner: async () => ({ localHostOwner: true, ownerScope: ++checks > 1 && changed ? 'other' : ownerScope }),
      infer: async (input, signal, fetcher, id, cap, handle, options) => {
        calls++;
        assert.equal(id, model.id);
        assert.equal(options.requireCompletedText, true);
        assert.equal(input.tools, undefined);
        assert.equal(input.messages.length, 2);
        assert.match(input.messages[0].content, /Candidate catalog: \[\]$/);
        assert.ok(input.messages[1].content.endsWith(goal.prompt));
        assert.ok(input.max_tokens <= 1024);
        return { model: id, choices: [{ finish_reason: finish, message: { content: JSON.stringify({ reply: '確認', plan: replyPlan }) } }] };
      },
    });
    const request = Readable.from([Buffer.from(JSON.stringify(body))]);
    request.url = '/__noah/models/design-agent';
    request.method = 'POST';
    request.socket = { remoteAddress: '127.0.0.1' };
    request.headers = { host: '127.0.0.1:3999', origin: origin ?? 'http://127.0.0.1:3999',
      'content-type': 'application/json', 'x-rock-owner-scope': ownerScope };
    const response = new EventEmitter();
    response.writeHead = n => { response.status = n; };
    response.end = value => { response.data = JSON.parse(value); };
    await handler(request, response, () => assert.fail('unhandled'));
    return response;
  }
  assert.equal((await submit({ origin: 'https://other.invalid' })).status, 403);
  assert.equal((await submit({ consented: false })).status, 409);
  assert.equal((await submit({ body: { ...goal, digest: 'stale' } })).status, 400);
  assert.equal((await submit({ body: { ...goal, tools: [] } })).status, 400);
  assert.equal((await submit({ body: { ...goal, prompt: 'a'.repeat(1201) } })).status, 400);
  assert.equal(calls, 0);
  const result = await submit();
  assert.deepEqual(result.data, { ownerScope, reply: '確認', plan });
  assert.deepEqual(readEveExportPlan({ messages: [{ role: 'assistant', plan: result.data.plan }] }), plan);
  assert.equal((await submit({ changed: true })).status, 409);
  assert.equal((await submit({ replyPlan: { ...plan, steps: [{ ...plan.steps[0], agentId: 'external' }] } })).status, 502);
  assert.equal((await submit({ finish: 'length' })).status, 502);
  assert.equal(calls, 4);
  assert.equal(releases, calls);
});
