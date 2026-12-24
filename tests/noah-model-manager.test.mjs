import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { Readable } from 'node:stream';
import { EventEmitter } from 'node:events';
import { createNoahModelManager } from '../scripts/noah-model-manager.mjs';
import { modelMiddleware } from '../scripts/noah-model-middleware.mjs';
import { NOAH_MODELS } from '../lib/noah-model-catalog.mjs';
import { localModel } from '../scripts/noah-isolated-runtime.mjs';
import { eveDeviceBuild } from '../scripts/eve-device-build.mjs';
import { readEveExportPlan } from '../lib/eve-personal-build.ts';
import { deriveModelTemplate } from '../scripts/noah-model-template.mjs';
import { NOAH_UNFILTERED_CONSENT, noahAliasTail } from '../lib/noah-model-catalog.mjs';

const scope = 'owner-v1:' + 'a'.repeat(64),
  m = NOAH_MODELS[0];
const buildPlan = { name: '会議の係', summary: '担当と期限', input: '会議メモ', outcome: '担当の表',
  acceptance: '期限が原文と一致する', steps: [{ role: '読む', output: '作業一覧' }] };

void test('Eve imports the last exported design without bringing the source owner or catalog grants across', () => {
  const draft = { owner: 'foreign-owner', messages: [{ role: 'assistant', plan: {
    ...buildPlan, steps: [{ ...buildPlan.steps[0], agentId: 'project-unverified' }],
  } }, { role: 'assistant', plan: null }, { role: 'user', plan: { ...buildPlan, name: 'ignore' } }] };
  assert.deepEqual(readEveExportPlan(draft), { ...buildPlan, steps: [{ ...buildPlan.steps[0], agentId: null }] });
  assert.equal(readEveExportPlan({ messages: [{ role: 'assistant', plan: { name: 'partial' } }] }), null);
});

void test('Eve chooses among prepared Ollama models, verifies the pinned handle and releases it', async () => {
  let models = NOAH_MODELS.map(row => ({ ...row, prepared: row.id !== 'qwen3:4b', state: 'ready' }));
  const leases = [], calls = [];
  let passSmall = true, passLarge = true;
  const manager = {
    list: async () => models,
    acquire: async id => {
      const model = NOAH_MODELS.find(row => row.id === id);
      leases.push(id);
      return { model: 'owned/' + id, digest: model.digest, validate: async () => leases.push('validated'), release: () => leases.push('released') };
    },
  };
  const infer = async (body, signal, fetcher, id, limit, handle, options) => {
    assert.equal(body.tools, undefined);
    assert.equal(handle.model, 'owned/' + id);
    const input = body.messages[1].content;
    const trial = !input.includes(buildPlan.name);
    assert.equal(options.allowEmptyAnswer, trial);
    calls.push([id, trial]);
    if (!trial) assert.ok(input.includes(buildPlan.acceptance));
    const passes = id === 'qwen2.5:1.5b' ? passSmall : passLarge;
    const instructions = !trial ? '原文で期限を確認する。'
      : !passes ? ''
      : input.includes('引っ越し') ? '日付と金額をそのまま記録し、不明な日付は未定とする。' : '作業、担当、期限を記録し、不明な項目は要確認とする。';
    return { choices: [{ finish_reason: 'stop', message: { content: instructions } }] };
  };
  const signal = new AbortController().signal;
  const plan = { ...buildPlan, workload: 'plan' };
  assert.equal((await eveDeviceBuild(plan, manager, signal, infer)).model, 'qwen2.5:1.5b');
  assert.deepEqual(leases, ['qwen2.5:1.5b', 'validated', 'validated', 'released']);
  assert.deepEqual(calls, [['qwen2.5:1.5b', true], ['qwen2.5:1.5b', false]]);
  assert.equal(await eveDeviceBuild(plan, manager, signal, infer, 'qwen3:4b'), null);
  models = models.map(row => ({ ...row, prepared: true }));
  assert.equal((await eveDeviceBuild(plan, manager, signal, infer, 'qwen2.5:1.5b')).model, 'qwen2.5:1.5b');
  assert.deepEqual(calls.at(-1), ['qwen2.5:1.5b', false]);
  assert.equal((await eveDeviceBuild(plan, manager, signal, infer)).model, 'qwen2.5:1.5b');
  passSmall = false;
  assert.equal((await eveDeviceBuild(plan, manager, signal, infer)).model, 'qwen3:4b');
  assert.deepEqual(calls.slice(-3), [['qwen2.5:1.5b', true], ['qwen3:4b', true], ['qwen3:4b', false]]);
  passLarge = false;
  await assert.rejects(eveDeviceBuild(plan, manager, signal, infer), { status: 422 });
  assert.deepEqual(calls.slice(-2), [['qwen2.5:1.5b', true], ['qwen3:4b', true]]);
  passSmall = true;
  assert.equal((await eveDeviceBuild({ ...plan, workload: 'extract' }, manager, signal, infer)).model, 'qwen2.5:1.5b');
  models = models.filter(row => row.unfiltered || row.derivedFrom);
  assert.equal(await eveDeviceBuild(plan, manager, signal, infer), null);
});
const derived = NOAH_MODELS.find(m => m.derivedFrom);
const sourceTemplate = await readFile(new URL('./fixtures/noah-qwen25-template.txt', import.meta.url), 'utf8');
// task 147: the unfiltered model is created from a pinned source with a fixed template.
const created = NOAH_MODELS.find(m => m.createdFrom);
const thinkingTemplate = await readFile(new URL('./fixtures/noah-qwen3-thinking-template.txt', import.meta.url), 'utf8');
const row = (m, name = m.id) => ({ name, digest: m.digest, size: m.bytes });
async function fixture(t, initial = NOAH_MODELS.filter(m => !m.derivedFrom).map((m) => row(m))) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'noah-model-'));
  const rows = new Map(initial.map((r) => [r.name, r])),
    calls = [],
    loaded = [];
  let hook;
  const fetcher = async (url, options) => {
    const endpoint = new URL(url).pathname,
      body = options.body && JSON.parse(options.body);
    calls.push({ endpoint, body });
    const intercepted = await hook?.(endpoint, body, options);
    if (intercepted) return intercepted;
    if (endpoint === '/api/tags')
      return Response.json({ models: [...rows.values()] });
    if (endpoint === '/api/ps') return Response.json({ models: loaded });
    if (endpoint === '/api/show') return Response.json({ template: body.model === created?.createdFrom.id ? thinkingTemplate : sourceTemplate });
    if (endpoint === '/api/create' && body.from === created?.createdFrom.id) {
      assert.equal(body.template, deriveModelTemplate(created, thinkingTemplate));
      rows.set(body.model, row(created, body.model));
      return Response.json({ status: 'success' });
    }
    if (endpoint === '/api/create') {
      assert.equal(body.from, derived.derivedFrom.id);
      assert.equal(body.stream, false);
      assert.equal(body.template, sourceTemplate.replace('{{ .Function }}', '{{ json .Function }}'));
      rows.set(body.model, row(derived, body.model));
      return Response.json({ status: 'success' });
    }
    if (endpoint === '/api/copy') {
      assert.ok(rows.has(body.source));
      rows.set(body.destination, {
        ...rows.get(body.source),
        name: body.destination,
      });
    } else if (endpoint === '/api/delete') rows.delete(body.model);
    else if (endpoint === '/api/pull') {
      const model = NOAH_MODELS.find((m) => m.id === body.model) ?? (created?.createdFrom.id === body.model ? created.createdFrom : undefined);
      rows.set(model.id, row(model));
      return new Response('{"status":"success"}\n');
    } else assert.fail(endpoint);
    return new Response(null, { status: 200 });
  };
  const manager = await createNoahModelManager({ root, fetcher });
  t.after(async () => {
    await manager.close();
    await rm(root, { recursive: true, force: true });
  });
  return {
    root,
    manager,
    fetcher,
    rows,
    calls,
    loaded,
    hook: (f) => {
      hook = f;
    },
  };
}

void test('only the pinned source and result templates can be used for the Tool model', () => {
  assert.match(deriveModelTemplate(derived, sourceTemplate), /\{\{ json \.Function \}\}/);
  for (const input of [undefined, sourceTemplate + '\n', sourceTemplate.replace('Tools', 'changed')])
    assert.throws(() => deriveModelTemplate(derived, input), { status: 409 });
  assert.throws(() => deriveModelTemplate({ ...derived, derivedFrom: { ...derived.derivedFrom, resultTemplateSha256: 'a'.repeat(64) } }, sourceTemplate), { status: 409 });
});

void test('derived preparation shares the base download, pins its own digest, and never deletes original models', async (t) => {
  const f = await fixture(t, []);
  const [base, a, b] = await Promise.all([f.manager.acquire(m.id), f.manager.acquire(derived.id), f.manager.acquire(derived.id)]);
  assert.equal(f.calls.filter(c => c.endpoint === '/api/pull').length, 1);
  assert.equal(f.calls.filter(c => c.endpoint === '/api/create').length, 1);
  assert.equal(a.model, b.model);
  assert.notEqual(a.model, base.model);
  assert.equal(a.digest, derived.digest);
  await assert.rejects(f.manager.remove(derived.id, derived.digest, async () => []), { status: 409 });
  a.release(); b.release();
  await assert.rejects(f.manager.remove(derived.id, derived.digest, async () => [{ id: 'old-work' }]), { status: 409 });
  await f.manager.remove(derived.id, derived.digest, async () => []);
  await base.validate(); base.release();
  assert.deepEqual(f.rows.get(m.id), row(m));
});

void test('unknown templates and a changed base refuse creation; mismatching derived content never becomes ready', async (t) => {
  const f = await fixture(t);
  f.hook(endpoint => endpoint === '/api/show' ? Response.json({ template: sourceTemplate + '\n' }) : undefined);
  await assert.rejects(f.manager.acquire(derived.id), { status: 409 });
  assert.equal(f.calls.filter(c => c.endpoint === '/api/create').length, 0);
  f.hook(null);
  f.rows.set(m.id, { ...row(m), digest: 'c'.repeat(64) });
  await assert.rejects(f.manager.acquire(derived.id), { status: 409 });
  assert.equal(f.calls.filter(c => c.endpoint === '/api/create').length, 0);
  f.rows.set(m.id, row(m));
  f.hook((endpoint, body) => {
    if (endpoint === '/api/create') {
      f.rows.set(body.model, { ...row(derived, body.model), digest: 'd'.repeat(64) });
      return Response.json({ status: 'success' });
    }
  });
  await assert.rejects(f.manager.acquire(derived.id), { status: 409 });
  const listed = (await f.manager.list()).find(r => r.id === derived.id);
  assert.equal(listed.prepared, false);
  assert.equal(listed.state, 'failed');
  assert.equal(listed.connections, 0);
  assert.deepEqual(f.rows.get(m.id), row(m));
});

void test('lost create response recovers the same pinned derivative without creating again', async (t) => {
  const f = await fixture(t);
  f.hook((endpoint, body) => {
    if (endpoint === '/api/create') {
      f.rows.set(body.model, row(derived, body.model));
      throw new Error('response lost');
    }
  });
  await assert.rejects(f.manager.prepare(derived.id), /response lost/);
  f.hook(null);
  const lease = await f.manager.acquire(derived.id);
  await lease.validate(); lease.release();
  assert.equal(f.calls.filter(c => c.endpoint === '/api/create').length, 1);
});

void test('two connections share one preparation and block removal until both release; originals survive', async (t) => {
  const f = await fixture(t);
  const [a, b] = await Promise.all([
    f.manager.acquire(m.id),
    f.manager.acquire(m.id),
  ]);
  assert.equal(a.model, b.model);
  assert.equal(a.digest, m.digest);
  assert.equal(f.calls.filter((c) => c.endpoint === '/api/copy').length, 1);
  await assert.rejects(
    f.manager.remove(m.id, m.digest, async () => []),
    { status: 409 },
  );
  a.release();
  a.release();
  await assert.rejects(
    f.manager.remove(m.id, m.digest, async () => []),
    { status: 409 },
  );
  b.release();
  await f.manager.remove(m.id, m.digest, async () => []);
  assert.ok(f.rows.has(m.id));
  assert.ok(!f.rows.has(a.model));
  await f.manager.remove(m.id, m.digest, async () => []);
  assert.equal(f.calls.filter((c) => c.endpoint === '/api/delete').length, 1);
});
void test('missing source downloads a fixed supported model and concurrent state writes keep both records', async (t) => {
  const f = await fixture(t, []);
  await Promise.all(NOAH_MODELS.map((m) => f.manager.prepare(m.id)));
  assert.equal((await f.manager.list()).filter((r) => r.prepared).length, NOAH_MODELS.length);
  const saved = JSON.parse(
    await readFile(
      path.join(f.root, 'work/runtime-state/noah-models/state.json'),
      'utf8',
    ),
  );
  assert.deepEqual(
    Object.keys(saved.models).sort((a, b) => a.localeCompare(b)),
    NOAH_MODELS.map((m) => m.id).sort((a, b) => a.localeCompare(b)),
  );
  assert.deepEqual(
    f.calls
      .filter((c) => c.endpoint === '/api/pull')
      .map((c) => c.body.model)
      .sort((a, b) => a.localeCompare(b)),
    NOAH_MODELS.filter(m => !m.derivedFrom).map((m) => m.createdFrom?.id ?? m.id).sort((a, b) => a.localeCompare(b)),
  );
});
void test('changed source or owned alias cannot be overwritten, executed or removed as a verified version', async (t) => {
  const f = await fixture(t, [{ ...row(m), digest: 'b'.repeat(64) }]);
  await assert.rejects(f.manager.acquire(m.id), { status: 409 });
  assert.equal(f.calls.filter((c) => c.endpoint === '/api/copy').length, 0);
  f.rows.set(m.id, row(m));
  const lease = await f.manager.acquire(m.id);
  lease.release();
  f.rows.set(lease.model, { ...row(m, lease.model), digest: 'b'.repeat(64) });
  await assert.rejects(lease.validate(), { status: 409 });
  await assert.rejects(f.manager.prepare(m.id), { status: 409 });
  await assert.rejects(
    f.manager.remove(m.id, m.digest, async () => []),
    { status: 409 },
  );
  assert.equal(f.calls.filter((c) => c.endpoint === '/api/delete').length, 0);
});
void test('account references, unavailable authorization and loaded models all fail closed before deletion', async (t) => {
  const f = await fixture(t);
  await f.manager.prepare(m.id);
  await assert.rejects(
    f.manager.remove(m.id, m.digest, async () => [{ id: 'other-agent' }]),
    { status: 409 },
  );
  await assert.rejects(
    f.manager.remove(m.id, m.digest, async () => {
      throw new Error('offline');
    }),
    /offline/,
  );
  f.loaded.push(row(m, (await f.manager.list())[0].alias));
  await assert.rejects(
    f.manager.remove(m.id, m.digest, async () => []),
    { status: 409 },
  );
  assert.equal(f.calls.filter((c) => c.endpoint === '/api/delete').length, 0);
});
void test('delete reservation prevents new preparation while account references are checked', async (t) => {
  const f = await fixture(t);
  await f.manager.prepare(m.id);
  let release;
  const gate = new Promise((r) => {
    release = r;
  });
  const deletion = f.manager.remove(m.id, m.digest, async () => {
    await gate;
    return [];
  });
  await assert.rejects(f.manager.acquire(m.id), { status: 409 });
  await assert.rejects(f.manager.prepare(m.id), { status: 409 });
  release();
  await deletion;
  const lease = await f.manager.acquire(m.id);
  await lease.validate();
  lease.release();
});
void test('failed download or uncertain delete stays retryable without touching original tags', async (t) => {
  const f = await fixture(t, []);
  f.hook((endpoint) =>
    endpoint === '/api/pull'
      ? new Response('{"error":"no space left on device"}\n')
      : undefined,
  );
  await assert.rejects(f.manager.prepare(m.id), { status: 503 });
  assert.equal((await f.manager.list())[0].prepared, false);
  assert.equal((await f.manager.list())[0].state, 'failed');
  f.hook(null);
  await f.manager.prepare(m.id);
  f.hook((endpoint, body) => {
    if (endpoint === '/api/delete') {
      f.rows.delete(body.model);
      throw new Error('response lost');
    }
  });
  await assert.rejects(
    f.manager.remove(m.id, m.digest, async () => []),
    /response lost/,
  );
  assert.equal((await f.manager.list())[0].state, 'interrupted');
  f.hook(null);
  await f.manager.remove(m.id, m.digest, async () => []);
  assert.ok(f.rows.has(m.id));
});
void test('exclusive manager lock and interrupted state survive a clean restart', async (t) => {
  const f = await fixture(t);
  await f.manager.prepare(m.id);
  await assert.rejects(
    createNoahModelManager({ root: f.root, fetcher: f.fetcher }),
    { status: 409 },
  );
  await f.manager.close();
  const file = path.join(f.root, 'work/runtime-state/noah-models/state.json'),
    saved = JSON.parse(await readFile(file, 'utf8'));
  saved.models[m.id].state = 'preparing';
  await writeFile(file, JSON.stringify(saved));
  const next = await createNoahModelManager({
    root: f.root,
    fetcher: f.fetcher,
  });
  try {
    assert.equal((await next.list())[0].state, 'interrupted');
    await next.prepare(m.id);
    assert.equal((await next.list())[0].state, 'ready');
  } finally {
    await next.close();
  }
});
void test('concurrent dead-owner recovery admits only one model manager', async (t) => {
  const f = await fixture(t);
  await f.manager.close();
  const file = path.join(f.root, 'work/runtime-state/noah-models/manager.lock');
  // PID above the host PID range, without spawning or killing another process.
  assert.throws(() => process.kill(2147483647, 0), { code: 'ESRCH' });
  await writeFile(file, JSON.stringify({ pid: 2147483647, token: 'dead-fixture' }), { mode: 0o600 });
  const attempts = await Promise.allSettled(Array.from({ length: 6 }, () => createNoahModelManager({ root: f.root, fetcher: f.fetcher })));
  const winners = attempts.filter(r => r.status === 'fulfilled');
  t.after(async () => { for (const winner of winners) await winner.value.close(); });
  assert.equal(winners.length, 1);
  for (const result of attempts.filter(r => r.status === 'rejected')) assert.equal(result.reason.status, 409);
  assert.equal(JSON.parse(await readFile(file, 'utf8')).pid, process.pid);
});
void test('cancelling one connection does not cancel another client sharing preparation', async (t) => {
  const f = await fixture(t);
  let release;
  const gate = new Promise((r) => {
    release = r;
  });
  f.hook(async (endpoint) => {
    if (endpoint === '/api/copy') await gate;
  });
  const c = new AbortController(),
    first = f.manager.acquire(m.id, c.signal),
    second = f.manager.acquire(m.id);
  c.abort();
  await assert.rejects(first);
  release();
  const lease = await second;
  assert.equal((await f.manager.list())[0].connections, 1);
  lease.release();
});
void test('model call validates and uses only host-pinned alias; uploaded routing and options are ignored', async () => {
  let validated = 0,
    sent;
  const handle = {
    model: 'noah-fixture/qwen:fixed',
    validate: async () => {
      validated++;
    },
  };
  await localModel(
    {
      model: 'evil',
      options: { num_ctx: 9999999 },
      messages: [{ role: 'user', content: 'hello' }],
    },
    new AbortController().signal,
    async (url, options) => {
      assert.equal(url, 'http://127.0.0.1:11434/api/chat');
      sent = JSON.parse(options.body);
      return Response.json({ done: true, message: { content: 'ok' } });
    },
    m.id,
    2048,
    handle,
  );
  assert.equal(validated, 1);
  assert.equal(sent.model, handle.model);
  assert.equal(sent.keep_alive, '30s');
  assert.equal(sent.options.num_ctx, 8192);
});
void test('model middleware denies foreign origin, remote host, stale owner and unapproved mutations', async (t) => {
  const f = await fixture(t);
  const handler = modelMiddleware({
    root: f.root,
    port: 3999,
    getOwner: async () => ({ ownerScope: scope, localHostOwner: true }),
    referencesFor: () => async () => [],
    getManager: async () => f.manager,
  });
  async function invoke(
    headers = {},
    value = { action: 'remove', model: m.id, digest: m.digest, accepted: true },
    requestPath = '/__noah/models',
  ) {
    const request = Readable.from([Buffer.from(JSON.stringify(value))]);
    request.url = requestPath;
    request.method = 'POST';
    request.socket = { remoteAddress: '127.0.0.1' };
    request.headers = {
      host: '127.0.0.1:3999',
      origin: 'http://127.0.0.1:3999',
      'content-type': 'application/json',
      'x-rock-owner-scope': scope,
      ...headers,
    };
    let status, data;
    await handler(
      request,
      Object.assign(new EventEmitter(), {
        writeHead: (n) => {
          status = n;
        },
        end: (v) => {
          data = JSON.parse(v);
        },
      }),
      () => assert.fail('route missed'),
    );
    return { status, data };
  }
  assert.equal(
    (await invoke({ origin: 'https://elsewhere.example' })).status,
    403,
  );
  assert.equal((await invoke({ host: 'evil.example:3999' })).status, 403);
  assert.equal(
    (await invoke({ 'x-rock-owner-scope': 'owner-v1:' + 'b'.repeat(64) }))
      .status,
    409,
  );
  assert.equal(
    (
      await invoke(
        {},
        { action: 'remove', model: m.id, digest: m.digest, accepted: false },
      )
    ).status,
    400,
  );
  assert.equal((await invoke()).status, 200);
  const path = '/__noah/models/build-agent';
  assert.equal((await invoke({ origin: 'https://elsewhere.example' }, { plan: buildPlan }, path)).status, 403);
  assert.equal((await invoke({}, { plan: buildPlan, model: m.id }, path)).status, 400);
  assert.deepEqual(await invoke({}, { plan: buildPlan }, path), { status: 200, data: { ownerScope: scope, build: null } });
});

const unfiltered = NOAH_MODELS.find((model) => model.unfiltered);
async function postModels(f, value) {
  const handler = modelMiddleware({
    root: f.root,
    port: 3999,
    getOwner: async () => ({ ownerScope: scope, localHostOwner: true }),
    referencesFor: () => async () => [],
    getManager: async () => f.manager,
  });
  const request = Readable.from([Buffer.from(JSON.stringify(value))]);
  request.url = '/__noah/models';
  request.method = 'POST';
  request.socket = { remoteAddress: '127.0.0.1' };
  request.headers = { host: '127.0.0.1:3999', origin: 'http://127.0.0.1:3999', 'content-type': 'application/json', 'x-rock-owner-scope': scope };
  let status;
  await handler(request, { writeHead: (n) => { status = n; }, end: () => {} }, () => assert.fail('route missed'));
  return status;
}
void test('unfiltered model is pinned to the verified file, recreated with the instruct template, under a flat alias', async (t) => {
  assert.equal(NOAH_MODELS.filter((model) => model.unfiltered).length, 1);
  assert.deepEqual(
    { id: unfiltered.id, digest: unfiltered.digest, bytes: unfiltered.bytes, license: unfiltered.license, derivedFrom: unfiltered.derivedFrom },
    {
      id: 'huihui-qwen3-4b-2507-abliterated:q4km-instruct-v1',
      digest: '1b4f3e8efbe447135853b9dd8127b5771a38dbd582eebda7fb08bbff919de11a',
      bytes: 2497282907,
      license: 'Apache-2.0',
      derivedFrom: null,
    },
  );
  assert.deepEqual({ ...unfiltered.createdFrom }, {
    id: 'hf.co/mradermacher/Huihui-Qwen3-4B-Instruct-2507-abliterated-GGUF:Q4_K_M',
    digest: '95a74b8868f87070315f5d1a8bc3349ee9aa5e5c94e049980181c467b2e91666',
    bytes: 2497283468,
    transform: 'qwen3-instruct-no-think/1',
    templateSha256: '2d54db2b9bb29ce7db54fea63a891f5859603813c555b1f88b5e0994652897f9',
    resultTemplateSha256: 'eade0a07cac7712787bbce23d12f9306adb4781d873d1df6e16f7840fa37afec',
  });
  assert.match(unfiltered.source, /\/blob\/c9e90669eeb205d5af35c28a3e9983fc9293c2ec\/Huihui-Qwen3-4B-Instruct-2507-abliterated\.Q4_K_M\.gguf$/);
  // Existing aliases keep their old spelling.
  for (const model of NOAH_MODELS.filter((model) => !model.unfiltered))
    assert.equal(noahAliasTail(model), `${model.id.replace(':', '-')}:${model.digest.slice(0, 16)}`);
  const thinking = await readFile(new URL('./fixtures/noah-qwen3-thinking-template.txt', import.meta.url), 'utf8');
  const instruct = deriveModelTemplate(unfiltered, thinking);
  assert.ok(!instruct.includes('<think>') && instruct.endsWith('<|im_start|>assistant\n{{ end }}\n{{- end }}'));
  for (const changed of [thinking + ' ', thinking.replace('<think>\n{{ end }}', '{{ end }}')])
    assert.throws(() => deriveModelTemplate(unfiltered, changed), { status: 409 });
  const from = unfiltered.createdFrom;
  const f = await fixture(t, []);
  f.hook(async (endpoint, body) => {
    if (endpoint === '/api/pull' && body.model === from.id) {
      f.rows.set(from.id, { name: from.id, digest: from.digest, size: from.bytes });
      return new Response('{"status":"success"}\n');
    }
    if (endpoint === '/api/show' && body.model === from.id) return Response.json({ template: thinking });
    if (endpoint === '/api/create' && body.from === from.id) {
      assert.equal(body.template, instruct);
      assert.equal(body.stream, false);
      f.rows.set(body.model, { name: body.model, digest: unfiltered.digest, size: unfiltered.bytes });
      return Response.json({ status: 'success' });
    }
  });
  await f.manager.prepare(unfiltered.id);
  assert.deepEqual(f.calls.filter((c) => c.endpoint === '/api/pull').map((c) => c.body.model), [from.id]);
  assert.equal(f.calls.filter((c) => c.endpoint === '/api/copy').length, 0);
  const create = f.calls.find((c) => c.endpoint === '/api/create');
  assert.match(create.body.model, /^noah-[a-f0-9]{16}\/huihui-qwen3-4b-2507-abliterated-q4km-instruct-v1:1b4f3e8efbe44713$/);
  const row = (await f.manager.list()).find((r) => r.id === unfiltered.id);
  assert.deepEqual([row.prepared, row.sourceAvailable, row.consented], [true, true, false]);
});
void test('a changed source file or result stops preparation instead of using another version', async (t) => {
  const from = unfiltered.createdFrom;
  const f = await fixture(t, [{ name: from.id, digest: 'f'.repeat(64), size: from.bytes }]);
  await assert.rejects(f.manager.prepare(unfiltered.id), { status: 409 });
  assert.equal(f.calls.filter((c) => ['/api/pull', '/api/show', '/api/create'].includes(c.endpoint)).length, 0);
  const thinking = await readFile(new URL('./fixtures/noah-qwen3-thinking-template.txt', import.meta.url), 'utf8');
  const g = await fixture(t, [{ name: from.id, digest: from.digest, size: from.bytes }]);
  g.hook(async (endpoint, body) => {
    if (endpoint === '/api/show') return Response.json({ template: thinking });
    if (endpoint === '/api/create') {
      g.rows.set(body.model, { name: body.model, digest: 'e'.repeat(64), size: unfiltered.bytes });
      return Response.json({ status: 'success' });
    }
  });
  await assert.rejects(g.manager.prepare(unfiltered.id), { status: 409 });
  assert.equal((await g.manager.list()).find((r) => r.id === unfiltered.id).prepared, false);
});
void test('unfiltered model can be prepared by name but is never used before consent to this version', async (t) => {
  const f = await fixture(t);
  await f.manager.prepare(unfiltered.id);
  const listed = async () => (await f.manager.list()).find((row) => row.id === unfiltered.id);
  assert.deepEqual([(await listed()).prepared, (await listed()).unfiltered, (await listed()).consented], [true, true, false]);
  await assert.rejects(f.manager.acquire(unfiltered.id), { status: 403 });
  assert.equal((await listed()).connections, 0);
  await assert.rejects(f.manager.consent(unfiltered.id, 'noah-unfiltered-consent/0'), { status: 400 });
  await assert.rejects(f.manager.consent(m.id, NOAH_UNFILTERED_CONSENT), { status: 400 });
  await f.manager.consent(unfiltered.id, NOAH_UNFILTERED_CONSENT);
  const lease = await f.manager.acquire(unfiltered.id);
  assert.match(lease.model, /\/huihui-qwen3-4b-2507-abliterated-q4km-instruct-v1:1b4f3e8efbe44713$/);
  lease.release();
  await f.manager.prepare(unfiltered.id);
  assert.equal((await listed()).consented, true);
  assert.equal((await f.manager.list()).find((row) => row.id === m.id).consented, true);
});
void test('runtime refuses an unfiltered model without a consented handle and never calls Ollama', async () => {
  let calls = 0;
  await assert.rejects(
    localModel({ messages: [{ role: 'user', content: 'hello' }] }, new AbortController().signal, async () => { calls++; }, unfiltered.id),
    /同意/,
  );
  assert.equal(calls, 0);
});
void test('model API prepares an unfiltered model only with consent to its notice', async (t) => {
  const f = await fixture(t);
  const base = { action: 'prepare', model: unfiltered.id, digest: unfiltered.digest, accepted: true };
  assert.equal(await postModels(f, base), 400);
  assert.equal(await postModels(f, { ...base, consent: 'yes' }), 400);
  assert.equal(await postModels(f, { action: 'prepare', model: m.id, digest: m.digest, accepted: true, consent: NOAH_UNFILTERED_CONSENT }), 400);
  assert.equal((await f.manager.list()).find((row) => row.id === unfiltered.id).consented, false);
  assert.equal(await postModels(f, { ...base, consent: NOAH_UNFILTERED_CONSENT }), 202);
  await f.manager.prepare(unfiltered.id);
  assert.equal((await f.manager.list()).find((row) => row.id === unfiltered.id).consented, true);
});

void test('Huihui is manual only, and cannot be passed off as an automatic build', async () => {
  const { readEveDeviceBuild } = await import('../lib/eve-personal-build.ts');
  const plan = {name:'例',input:'文',summary:'整理',outcome:'箇条書き',acceptance:'短い',steps:[]};
  let consented = false;
  const manager = {
    list: async () => [{...unfiltered, state:'ready', prepared:true, consented}],
    acquire: async () => ({digest:unfiltered.digest, validate:async()=>{},release(){}}),
  };
  const run = preferred => eveDeviceBuild(plan, manager, new AbortController().signal, async()=>({choices:[{finish_reason:'stop',message:{content:'手順'}}]}),preferred);
  assert.equal(await run(unfiltered.id), null);
  consented=true;
  assert.equal(await run(),null);
  const result=await run(unfiltered.id);
  assert.equal(result.model,unfiltered.id);
  assert.equal(readEveDeviceBuild(result),null);
  assert.deepEqual(readEveDeviceBuild(result,unfiltered.id),result);
});

void test('local trial uses a consented ready lease, fixed text-only input and rechecks the owner', async () => {
  let consented = false, changed = false, calls = 0, releases = 0;
  const manager = {
    list:async()=>[{...unfiltered, consented, prepared:true,state:'ready'}],
    acquire:async()=>({release(){releases++;},validate:async()=>{}}),
  };
  async function trial(value) {
    let ownerChecks = 0;
    const handler = modelMiddleware({
      port:3999, referencesFor:()=>async()=>[],getManager:async()=>manager,
      getOwner:async()=>({localHostOwner:true,ownerScope:++ownerChecks>1 && changed?'other':scope}),
      infer:async(body,signal,fetcher,id)=>{
        calls++;
        assert.equal(id,unfiltered.id);
        assert.deepEqual(body,{messages:[{role:'user',content:'hello'}],max_tokens:256});
        return {choices:[{message:{content:'hello back'}}]};
      },
    });
    const request=Readable.from([Buffer.from(JSON.stringify(value))]);
    request.url='/__noah/models/trial';
    request.method='POST';
    request.socket={remoteAddress:'127.0.0.1'};
    request.headers={host:'127.0.0.1:3999',origin:'http://127.0.0.1:3999','content-type':'application/json','x-rock-owner-scope':scope};
    const response=new EventEmitter();
    response.writeHead=n=>{response.status=n;};
    response.end=value=>{response.data=JSON.parse(value);};
    await handler(request,response,()=>assert.fail('missed'));
    return response;
  }
  const value={model:unfiltered.id,digest:unfiltered.digest,prompt:'hello'};
  assert.equal((await trial(value)).status,409);
  consented=true;
  assert.equal((await trial({...value,digest:'other'})).status,400);
  assert.equal((await trial({...value,tools:[]})).status,400);
  assert.equal(calls,0);
  assert.deepEqual((await trial(value)).data,{answer:'hello back',ownerScope:scope});
  changed=true;
  const stale=await trial(value);
  assert.equal(stale.status,409);
  assert.equal(stale.data.answer,undefined);
  assert.equal(releases,2);
});
