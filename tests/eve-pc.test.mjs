import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { pcModels, pcServer, pcRegistration } from '../public/eve-pc.mjs';
import { askPc, pcAutoChoice, pcContext, pairPc, pcRequest, rememberPc, resumeAutoPc, resumePc, setPcAutoModel } from '../lib/eve-pc.ts';

const messages = [{ role: 'system', content: 'Reply.' }, { role: 'user', content: 'sample' }];
const signal = () => AbortSignal.timeout(5000);
const origin = 'https://avoado.si';

void test('PC discovery excludes API keys and remote / unloaded models. Only a selected, still available model receives text', async () => {
  const calls = [];
  let loggedIn = true;
  const models = pcModels(async (program, args, dir, _, input) => {
    if (!input) return program === 'codex' ? loggedIn ? '\nLogged in using ChatGPT\n' : 'Logged in using an API key'
      : JSON.stringify({ loggedIn: true, authMethod: loggedIn ? 'claude.ai' : 'api_key' });
    calls.push(program);
    assert.ok(!args.includes(input) && input.includes('sample'));
    if (program === 'codex') {
      assert.ok(args.includes('read-only') && args.includes('--ignore-user-config') && args.includes('shell_tool'));
      writeFileSync(args[args.indexOf('-o') + 1], 'text');
    } else {
      assert.equal(args[args.indexOf('--tools') + 1], '');
      return '{"subtype":"success","result":"text"}';
    }
  }, async (url, _, body) => {
    if (url.endsWith('/tags')) return { models: [{ name: 'a:1' }, { name: 'b:cloud' }, { name: 'remote', remote_host: 'remote' }] };
    if (url.endsWith('/models')) return { models: [{ type: 'llm', loaded_instances: [{ id: 'org/test' }] }, { type: 'embedding' }] };
    calls.push(body.model);
    assert.deepEqual(body.messages, messages);
    return url.endsWith('/chat') ? { message: { content: 'text' }, done: true } : { choices: [{ message: { content: 'text' } }] };
  });
  const list = await models({ action: 'list' }, signal());
  assert.deepEqual(list.models, ['codex', 'claude', 'ollama/a:1', 'studio/org/test']);
  assert.equal(calls.length, 0);
  const ask = model => models({ action: 'ask', messages, model }, signal());
  for (const id of list.models) assert.deepEqual(await ask(id), { reply: 'text' });
  loggedIn = false;
  for (const id of ['codex', 'claude', 'unknown', 'ollama/other', 'studio/other']) assert.deepEqual(await ask(id), { error: 'missing' });
  assert.deepEqual(calls, ['codex', 'claude', 'a:1', 'org/test']);
  await assert.rejects(models({ action: 'ask', messages: [...messages, { role: 'user', content: 'a', tool: 1 }], model: 'ollama/a:1' }, signal()));
});

void test('PC pairs one tab, checks owner, rejects replay / wrong origins and disconnects without fallback', async t => {
  let code, count = 0, owner = 'owner-1', last;
  const original = globalThis.fetch;
  const server = pcServer(value => { code = value; }, async job => {
    if (job.action === 'list') return { models: ['codex'] };
    count++;
    if (count === 2) return { reply: '{"reply":"plan","plan":null}' };
    if (count === 3) throw Error('private diagnostic');
    return { reply: 'accepted' };
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { globalThis.fetch = original; server.close(); });
  const base = 'http://127.0.0.1:' + server.address().port + '/eve/v1';
  const send = (options, from = origin) => original(base, { ...options, headers: { ...options.headers, origin: from } });
  globalThis.fetch = async (url, options) => {
    if (url === '/api/noah/eve-chat') {
      assert.equal(options.method, undefined);
      return Response.json({ ownerScope: owner });
    }
    assert.equal(url, 'http://127.0.0.1:48327/eve/v1');
    assert.equal(options.credentials, 'omit');
    assert.equal(Buffer.from(options.body).includes('sample'), false);
    last = options;
    return send(options);
  };
  const preflight = await send({ method: 'OPTIONS' });
  assert.equal(preflight.headers.get('access-control-allow-origin'), origin);
  assert.equal((await send({ method: 'OPTIONS' }, 'https://elsewhere.invalid')).status, 403);
  assert.equal((await send({ method: 'POST', body: 'sample' })).status, 403);
  await assert.rejects(pairPc(owner, 'x'.repeat(43)));
  const link = await pairPc(owner, code);
  assert.deepEqual(link.models, ['codex']);
  await assert.rejects(pairPc(owner, code));
  assert.equal(count, 0);
  const chat = { owner, messages: [], pcModel: 'codex' };
  const ask = () => askPc(link, chat, pcContext(chat, 'sample'), signal());
  assert.equal((await ask()).reply, 'accepted');
  assert.equal((await send(last)).status, 403);
  assert.equal(count, 1);
  owner = 'owner-2';
  await assert.rejects(ask(), /利用者/);
  owner = chat.owner;
  chat.assist = true;
  assert.deepEqual(await ask(), { reply: 'plan', plan: null });
  await assert.rejects(ask(), /自動再送/);
  await pcRequest(link, 'disconnect');
  await assert.rejects(ask());
  assert.equal(count, 3);
  assert.deepEqual((await pairPc(owner, code)).models, ['codex']);
});

void test('remembered PC survives disconnect and restart with a new tab key, not replay or a different owner', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'eve-resume-test-'));
  const original = globalThis.fetch;
  let server, code, saved, owner = 'alice', attempts = 0, lastResume, lastAsk;
  let models = ['codex', 'claude', 'ollama/local', 'studio/example'];
  async function start() {
    server = pcServer(value => { code = value; }, async job => {
      if (job.action === 'list') return { models };
      attempts++;
      return { reply: 'ok' };
    }, pcRegistration(dir)).listen(0, '127.0.0.1');
    await once(server, 'listening');
  }
  t.after(() => {
    globalThis.fetch = original;
    server.close();
    rmSync(dir, { recursive: true, force: true });
  });
  await start();
  const send = (path, options, from = origin) => original('http://127.0.0.1:' + server.address().port + path,
    { ...options, headers: { ...options.headers, origin: from } });
  globalThis.fetch = async (url, options) => {
    if (url === '/api/noah/eve-chat') {
      assert.ok(!options.body);
      return Response.json({ ownerScope: owner });
    }
    const path = new URL(url).pathname;
    if (options.body) {
      if (path.endsWith('/resume')) lastResume = options;
      else lastAsk = options;
      assert.equal(Buffer.from(options.body).includes('sample'), false);
    }
    return send(path, options);
  };
  const store = async (who, change) => { assert.equal(who, owner); if (change) saved = structuredClone(change(saved)); return saved; };
  const onceCode = code;
  const link = await rememberPc(await pairPc(owner, code), 'codex', store);
  assert.equal(saved.key.extractable, false);
  assert.equal(saved.model, 'codex');
  assert.equal(saved.autoModel, undefined);
  assert.equal(await pcAutoChoice(owner, store), undefined);
  await setPcAutoModel(link, 'studio/example', store);
  const choice = await pcAutoChoice(owner, store);
  assert.deepEqual(choice, { owner, id: link.registrationId, model: 'studio/example' });
  assert.equal(await resumeAutoPc({ ...choice, id: 'stale' }, signal(), store), undefined);
  assert.equal(await resumeAutoPc({ ...choice, model: 'codex' }, signal(), store), undefined);
  await assert.rejects(resumeAutoPc(choice, AbortSignal.abort(), store));
  assert.equal(lastResume, undefined);
  assert.notDeepEqual(readFileSync(join(dir, 'pairing-v2')), Buffer.from(onceCode, 'base64url'));
  assert.equal((await send('/eve/v1/resume', {}, 'https://elsewhere.invalid')).status, 403);
  await pcRequest(link, 'disconnect');
  await assert.rejects(pairPc(owner, onceCode));
  await assert.rejects(pairPc(owner, link));
  await assert.rejects(resumePc('bob', saved), /利用者/);
  owner = 'bob';
  await assert.rejects(resumePc('alice', saved), /利用者/);
  owner = 'alice';
  const first = await resumePc(owner, saved);
  assert.deepEqual(first.models, models);
  assert.equal(attempts, 0);
  const chat = { owner, pcModel: 'codex', messages: [] };
  const ask = session => askPc(session, chat, pcContext(chat, 'sample'), signal());
  assert.equal((await ask(first)).reply, 'ok');
  const replay = lastResume, sent = lastAsk;
  assert.equal((await send('/eve/v1/resume', replay)).status, 403);
  const second = await resumePc(owner, saved);
  await assert.rejects(ask(first));
  assert.equal((await send('/eve/v1', sent)).status, 403);
  assert.equal(attempts, 1);
  await new Promise(resolve => server.close(resolve));
  await start();
  models = ['studio/example'];
  assert.equal((await send('/eve/v1/resume', replay)).status, 403);
  await assert.rejects(ask(second));
  const next = await resumeAutoPc(choice, signal(), store);
  assert.deepEqual(next.models, models);
  assert.equal(attempts, 1);
  await assert.rejects(ask(next));
  models = ['ollama/local'];
  assert.equal(await resumeAutoPc(choice, signal(), store), undefined);
  const last = await resumePc(owner, saved);
  await setPcAutoModel(last, undefined, store);
  assert.equal(await resumeAutoPc(choice, signal(), store), undefined);
  await pcRequest(last, 'forget');
  assert.equal(pcRegistration(dir).read(), undefined);
  await assert.rejects(resumePc(owner, saved));
  assert.equal(attempts, 1);
  const replacement = await pairPc(owner, code);
  await assert.rejects(rememberPc(replacement, 'codex', async () => { throw Error(); }), /登録を保存/);
  assert.equal(pcRegistration(dir).read(), undefined);
});

void test('automatic model is opt-in, independent of manual selection, and limited to the current PC registration', async t => {
  const link = { owner: 'alice', registrationId: 'current', models: ['ollama/local', 'studio/example'] };
  let active = link.owner;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, '/api/noah/eve-chat');
    assert.equal(options.body, undefined);
    return Response.json({ ownerScope: active });
  });
  let saved = { owner: link.owner, id: link.registrationId, model: link.models[0] };
  const store = async (owner, change) => {
    assert.equal(owner, saved.owner);
    if (change) saved = change(saved);
    return saved;
  };
  assert.equal((await setPcAutoModel(link, link.models[0], store)).autoModel, link.models[0]);
  await store(link.owner, row => ({ ...row, model: link.models[1] }));
  assert.equal(saved.autoModel, link.models[0]);
  await assert.rejects(setPcAutoModel(link, 'ollama/missing', store));
  await assert.rejects(setPcAutoModel({ ...link, registrationId: undefined }, link.models[1], store));
  await assert.rejects(setPcAutoModel({ ...link, registrationId: 'old' }, undefined, store));
  active = 'bob';
  await assert.rejects(setPcAutoModel(link, link.models[1], store));
  assert.equal(saved.autoModel, link.models[0]);
  active = link.owner;
  assert.equal((await setPcAutoModel(link, link.models[1], store)).autoModel, link.models[1]);
  await setPcAutoModel({ ...link, models: [] }, undefined, store);
  assert.equal(saved.autoModel, undefined);
  assert.equal(saved.model, link.models[1]);
});
