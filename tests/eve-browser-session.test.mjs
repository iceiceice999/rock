import test from 'node:test';
import assert from 'node:assert/strict';
import { browserModels, routerAuthorization, takeWebInvite, webModelName } from '../lib/eve-browser-session.ts';

const origin = 'https://avoado.si';
const page = origin + '/noah/engineering';
const owner = 'owner-v1:' + 'a'.repeat(64);
const other = 'owner-v1:' + 'b'.repeat(64);
const pair = 'p'.repeat(43);
const key = 'sk-or-' + 'x'.repeat(30);
const check = '/api/noah/eve-chat';
const pc = 'http://127.0.0.1:49732';
const api = 'https://openrouter.ai/api/v1';
const status = pc + '/status', ask = pc + '/ask';
const keys = api + '/auth/keys', models = api + '/models', complete = api + '/chat/completions';
const current = () => true;
const eventFor = auth => ({ origin, data:{ state:auth.state, code:'one-use-code' } });
const free = {
  id: 'demo/mini:free', context_length: 32768,
  architecture: { input_modalities:['text'], output_modalities:['text'] },
  pricing: { prompt:'0', completion:'0', request:'0' },
};
const paid = { ...free, id:'demo/paid:free', pricing:{ ...free.pricing, prompt:'0.1' } };

// Every request uses this in-memory fixture. Unknown destinations fail the test.
function session() {
  const calls = [];
  const handlers = {
    [check]: () => ({ ownerScope:owner }),
    [status]: () => ({ providers:['claude', 'unknown', 'codex', 'codex', 'openrouter'] }),
    [ask]: () => ({ reply:'  PCの回答  ' }),
    [keys]: () => ({ key }),
    [models]: () => ({ data:[paid, free] }),
    [complete]: () => ({ choices:[{ finish_reason:'stop', message:{ content:'  model reply  ' } }] }),
  };
  const client = browserModels(owner, async (url, options) => {
    options.signal.throwIfAborted();
    assert.ok(Object.hasOwn(handlers, url), url);
    const call = { url, options, body:options.body && JSON.parse(options.body) };
    calls.push(call);
    const data = await handlers[url](call);
    return data instanceof Response ? data : Response.json(data);
  });
  return { client, handlers, calls, urls:() => calls.map(call => call.url) };
}

void test('authorization sends the PKCE challenge, never the verifier, and requires the exact state and origin', async () => {
  const { client, calls, urls } = session();
  const auth = await routerAuthorization();
  const url = new URL(auth.url);
  assert.equal(url.origin + url.pathname, 'https://openrouter.ai/auth');
  assert.equal(url.searchParams.get('callback_url'), page);
  assert.equal(url.searchParams.get('state'), auth.state);
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
  const challenge = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(auth.verifier));
  assert.equal(url.searchParams.get('code_challenge'), Buffer.from(challenge).toString('base64url'));
  assert.equal(auth.url.includes(auth.verifier), false);
  const event = eventFor(auth);
  for (const bad of [
    { ...event, origin:origin + '.example.org' },
    { origin, data:{ ...event.data, state:(await routerAuthorization()).state } },
    { origin, data:{ state:auth.state } },
    { origin, data:{ ...event.data, code:'x'.repeat(1025) } },
  ]) await assert.rejects(client.authorize(auth, bad));
  assert.deepEqual(calls, []);
  assert.deepEqual(await client.authorize(auth, event), ['openrouter']);
  assert.deepEqual(urls(), [check, keys]);
  assert.deepEqual(calls[1].body, { code:event.data.code, code_verifier:auth.verifier, code_challenge_method:'S256' });
  assert.equal(calls[1].options.credentials, 'omit');
  assert.equal(calls[1].options.redirect, 'error');
});

void test('the invitation is consumed only on the Eve page, and a callback is cleared before notifying the original tab', async t => {
  const oldWindow = globalThis.window, oldChannel = globalThis.BroadcastChannel;
  t.after(() => {
    if (oldWindow === undefined) delete globalThis.window;
    else globalThis.window = oldWindow;
    globalThis.BroadcastChannel = oldChannel;
  });
  const messages = [];
  let channel, closed = false;
  globalThis.BroadcastChannel = class {
    constructor(name) { this.name = name; channel = this; }
    postMessage(data) { messages.push({ name:this.name, data, href:window.location.href }); }
    close() { this.closed = true; }
  };
  globalThis.window = {
    history:{ replaceState(_state, _title, path) { window.location = new URL(path, page); } },
    setTimeout() {}, close() { closed = true; },
  };
  window.location = new URL(origin + '/noah#eve-pair=' + pair);
  assert.equal(takeWebInvite(), undefined);
  window.location = new URL(page + '?eveChat=existing#eve-pair=' + pair);
  assert.equal(takeWebInvite(), pair);
  assert.equal(window.location.href, page + '?eveChat=existing');
  assert.equal(takeWebInvite(), undefined);
  window.location = new URL(page + '#eve-pair=bad');
  assert.equal(takeWebInvite(), undefined);
  assert.equal(window.location.hash, '');
  const auth = await routerAuthorization();
  window.location = new URL(page + '?code=callback-code&state=' + auth.state);
  takeWebInvite();
  assert.deepEqual(messages, [{ name:auth.state, data:{ state:auth.state, code:'callback-code' }, href:page }]);
  channel.onmessage({ origin:'https://example.org', data:'received' });
  assert.equal(closed, false);
  channel.onmessage({ origin, data:'received' });
  assert.equal(closed && channel.closed, true);
});

void test('an owner change blocks pairing, key exchange, outbound prompt and late results', async () => {
  const { client, handlers, urls } = session();
  const auth = await routerAuthorization();
  handlers[check] = () => ({ ownerScope:other });
  await assert.rejects(client.pair(pair));
  await assert.rejects(client.authorize(auth, eventFor(auth)));
  assert.deepEqual(urls(), [check, check]);
  assert.deepEqual(client.providers(), []);
  handlers[check] = () => ({ ownerScope:owner });
  await client.pair(pair);
  const text = 'Debug this code', choice = client.select(text);
  handlers[check] = () => ({ ownerScope:other });
  await assert.rejects(client.ask(text, choice, current));
  assert.equal(urls().includes(ask), false);
  handlers[check] = () => ({ ownerScope:owner });
  handlers[ask] = () => { handlers[check] = () => ({ ownerScope:other }); return { reply:'stale reply' }; };
  await assert.rejects(client.ask(text, choice, current));
  assert.equal(urls().filter(url => url === ask).length, 1);
});

void test('PC receives only the current message for the selected login, with no credential in the URL or body', async () => {
  const { client, calls, urls } = session();
  await assert.rejects(client.pair('bad'));
  assert.deepEqual(calls, []);
  assert.deepEqual(await client.pair(pair), ['codex', 'claude']);
  const text = 'Python でフィボナッチ数列の関数を書いて';
  const choice = client.select(text);
  assert.equal(choice.provider, 'codex');
  assert.equal(client.select('記事を書いて').provider, 'claude');
  assert.equal(client.select('Agentを作って'), null);
  await assert.rejects(client.ask(text, { ...choice, provider:'claude' }, current));
  await assert.rejects(client.ask(text, choice, () => false));
  assert.equal(urls().includes(ask), false);
  assert.deepEqual(await client.ask(text, choice, current), { reply:'PCの回答', model:webModelName.codex });
  const call = calls.find(item => item.url === ask);
  assert.deepEqual(call.body, { owner, provider:'codex', text });
  assert.equal(call.options.headers['X-Eve-Web'], pair);
  assert.equal(call.options.credentials, 'omit');
  assert.equal(call.options.redirect, 'error');
  assert.equal(call.options.referrerPolicy, 'no-referrer');
  assert.deepEqual(urls().slice(-3), [check, ask, check]);
});

void test('a failed PC handoff never retries or falls back, even with more accounts available', async () => {
  const { client, calls, handlers, urls } = session();
  const auth = await routerAuthorization();
  await client.authorize(auth, eventFor(auth));
  await client.pair(pair);
  handlers[ask] = () => new Response(null, { status:503 });
  calls.length = 0;
  const text = 'Debug this Python function';
  await assert.rejects(client.ask(text, client.select(text), current));
  assert.deepEqual(urls(), [check, ask]);
});

void test('close aborts an outstanding request, forgets the accounts and prevents reuse', async () => {
  const { client, calls, handlers, urls } = session();
  const auth = await routerAuthorization();
  await client.authorize(auth, eventFor(auth));
  await client.pair(pair);
  const text = '要約してください', choice = client.select(text);
  handlers[ask] = () => { client.close(); return { reply:'late result' }; };
  await assert.rejects(client.ask(text, choice, current));
  assert.equal(calls.find(call => call.url === ask).options.signal.aborted, true);
  assert.deepEqual(client.providers(), []);
  assert.equal(client.select(text), null);
  await assert.rejects(client.ask(text, choice, current));
  await assert.rejects(client.pair(pair));
  await assert.rejects(client.authorize(auth, eventFor(auth)));
  assert.equal(urls().filter(url => url === ask).length, 1);
});

void test('OpenRouter receives only the selected free model, a zero cost limit and the current text', async () => {
  const { client, calls, handlers, urls } = session();
  const auth = await routerAuthorization();
  await client.authorize(auth, eventFor(auth));
  await client.pair(pair);
  const text = 'Classify the tone of this message', choice = client.select(text);
  assert.equal(choice.provider, 'openrouter');
  calls.length = 0;
  assert.deepEqual(await client.ask(text, choice, current), { reply:'model reply', model:webModelName.openrouter + ' · ' + free.id });
  assert.deepEqual(urls(), [models, check, complete, check]);
  const call = calls.find(item => item.url === complete);
  assert.equal(call.body.model, free.id);
  assert.equal(call.options.headers.Authorization, 'Bearer ' + key);
  assert.equal(call.options.credentials, 'omit');
  assert.equal(call.options.redirect, 'error');
  assert.equal(call.options.referrerPolicy, 'no-referrer');
  assert.deepEqual(call.body.provider.max_price, { prompt:0, completion:0, request:0 });
  assert.equal(call.body.provider.allow_fallbacks, false);
  assert.equal(call.body.provider.data_collection, 'deny');
  assert.equal(call.body.messages[0].role, 'system');
  assert.deepEqual(call.body.messages.slice(1), [{ role:'user', content:text }]);
  assert.equal('tools' in call.body || 'plugins' in call.body, false);
  assert.equal(calls.filter(item => item.url !== complete).some(item => JSON.stringify(item).includes(key)), false);
  handlers[models] = () => ({ data:[paid] });
  calls.length = 0;
  await assert.rejects(client.ask(text, choice, current));
  assert.deepEqual(urls(), [models]);
});

void test('an incomplete OpenRouter response is rejected without a second attempt, and expired keys stop routing', async t => {
  const { client, calls, handlers, urls } = session();
  const auth = await routerAuthorization();
  await client.authorize(auth, eventFor(auth));
  const text = 'Write a short letter', choice = client.select(text);
  handlers[complete] = () => ({ choices:[{ finish_reason:'length', message:{ content:'truncated' } }] });
  calls.length = 0;
  await assert.rejects(client.ask(text, choice, current));
  assert.deepEqual(urls(), [models, check, complete]);
  const later = Date.now() + 3600001;
  t.mock.method(Date, 'now', () => later);
  assert.deepEqual(client.providers(), []);
  await assert.rejects(client.ask(text, choice, current));
  assert.deepEqual(urls(), [models, check, complete]);
});
