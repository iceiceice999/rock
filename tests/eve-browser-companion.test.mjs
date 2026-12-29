import test from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { once } from 'node:events';
import { createCompanion } from '../scripts/eve-browser-companion.mjs';

const origin = 'https://avoado.si', host = '127.0.0.1:49732';
const owner = 'owner-v1:' + '4'.repeat(64);
const sample = { owner, provider:'codex', text:'別のタブにある下書きは使わない。' };
const stage = () => Promise.withResolvers();

async function fixture(t, mocks = {}) {
  const checked = [], sent = [];
  const api = createCompanion({
    async signedIn(p, signal) {
      checked.push(p);
      return mocks.signedIn ? mocks.signedIn(p, signal) : p === 'codex';
    },
    async send(p, text, signal) {
      sent.push([p, text]);
      return mocks.send ? mocks.send(p, text, signal) : '返答';
    },
  });
  t.after(() => api.close());
  const url = new URL(api.invite);
  assert.equal(url.origin, origin);
  assert.equal(url.pathname, '/noah/engineering');
  assert.equal(url.search, '');
  assert.ok(/^#eve-pair=[\w-]{43}$/.test(url.hash));
  const secret = url.hash.slice('#eve-pair='.length);
  api.server.listen(0, '127.0.0.1');
  await once(api.server, 'listening');
  assert.equal(api.server.address().address, '127.0.0.1');
  function post(path, body = {owner}, headers = {}, method = 'POST', raw) {
    const data = raw ?? (method === 'POST' ? JSON.stringify(body) : '');
    let req;
    const result = new Promise((ok, fail) => {
      const allHeaders = {
        Host:host, Origin:origin,
        ...(method === 'POST' ? { 'Content-Type':'application/json','X-Eve-Web':secret } : {}),
        ...headers,
      };
      req = request({
        hostname:'127.0.0.1', port:api.server.address().port, method, path,
        headers:allHeaders, agent:false, timeout:2000,
      }, response => {
        let out = '';
        response.setEncoding('utf8');
        response.on('data', chunk => { out += chunk; });
        response.on('end', () => {
          if (out.includes(secret)) return fail(Error('pairing secret in response'));
          ok({status:response.statusCode, headers:response.headers, body:out && JSON.parse(out)});
        });
      });
      req.on('error', fail);
      req.on('timeout', () => req.destroy(Error('request timed out')));
      if (Array.isArray(data)) { data.forEach(d => req.write(d)); req.end(); }
      else req.end(data);
    });
    result.cancel = () => req.destroy(Error('cancelled'));
    return result;
  }
  return { post, checked, sent, secret };
}

void test('only the Eve origin gets a preflight for the two exact JSON routes', async t => {
  const {post, checked, sent} = await fixture(t);
  const preflight = {
    'Access-Control-Request-Headers':'X-Eve-Web, content-type',
    'Access-Control-Request-Method':'POST',
    'Access-Control-Request-Private-Network':'true',
  };
  for (const path of ['/status','/ask']) {
    const {status, headers} = await post(path, {}, preflight, 'OPTIONS');
    assert.equal(status, 204);
    assert.equal(headers['access-control-allow-origin'], origin);
    assert.equal(headers['access-control-allow-methods'], 'POST');
    assert.equal(headers['access-control-allow-private-network'], 'true');
    assert.equal(headers['access-control-allow-credentials'], undefined);
    for (const Origin of ['null', 'http://avoado.si', 'https://avoado.si.evil.invalid', 'https://other.invalid']) {
      for (const method of ['POST', 'OPTIONS']) {
        const bad = await post(path, {}, {...preflight, Origin}, method);
        assert.equal(bad.status, 403);
        assert.equal(bad.headers['access-control-allow-origin'], undefined);
      }
    }
    assert.equal((await post(path, {}, { ...preflight,'Access-Control-Request-Method':'PUT' }, 'OPTIONS')).status, 403);
    assert.equal((await post(path, {}, { ...preflight,'Access-Control-Request-Headers':'other' }, 'OPTIONS')).status, 403);
    for (const Host of ['localhost:49732','127.0.0.1','127.0.0.1:1','myeve.invalid:49732'])
      assert.equal((await post(path, {owner}, {Host})).status, 403);
    assert.equal((await post(path, {}, {}, 'GET')).status, 405);
    assert.equal((await post(path + '?p=x')).status, 403);
  }
  assert.deepEqual(checked, []);
  assert.deepEqual(sent, []);
});

void test('the secret is per launch and cannot be replaced by an owner or a login', async t => {
  const a = await fixture(t), b = await fixture(t);
  assert.ok(a.secret !== b.secret);
  for (const key of [a.secret, '', 'A'.repeat(43), 'a'.repeat(44)]) {
    const result = await b.post('/status', {owner}, {'X-Eve-Web':key});
    assert.equal(result.status, 401);
  }
  assert.equal((await b.post('/ask', sample)).status, 401);
  assert.deepEqual(b.checked, []);
  assert.deepEqual(b.sent, []);
});

void test('malformed, extra, oversized and untrusted input never reaches a model', async t => {
  const {post, sent} = await fixture(t);
  assert.equal((await post('/status', {owner}, {'Content-Type':'text/plain'})).status, 415);
  assert.equal((await post('/status', {owner}, {'Content-Encoding':'gzip'})).status, 415);
  for (const body of [null, [], {}, {owner:0}, {owner:' '}, {owner:'X'.repeat(257)}, {owner,secret:'extra'}])
    assert.equal((await post('/status', body)).status, 400);
  for (const raw of ['{', Buffer.from([0xff,0xfe])])
    assert.equal((await post('/status', {}, {}, 'POST', raw)).status, 400);
  assert.equal((await post('/status', {}, {}, 'POST', 'X'.repeat(26000))).status, 413);
  assert.equal((await post('/status', {}, {}, 'POST', ['{', 'X'.repeat(26000)])).status, 400);
  const status = await post('/status', {owner}, {'Content-Type':'application/json; charset=UTF-8'});
  assert.equal(status.status, 200);
  assert.deepEqual(status.body, {providers:['codex']});
  assert.equal(status.headers['cache-control'], 'no-store');
  for (const changes of [{text:''},{text:'x'.repeat(3001)},{provider:'not-a-command'},{provider:'__proto__'},
    {provider:['codex']},{text:{}},{text:'   '},{history:[]},{command:'cmd'},{apiKey:'extra'},{args:[]},{model:'arbitrary'}]) {
    assert.equal((await post('/ask', {...sample,...changes})).status, 400);
  }
  assert.equal((await post('/ask', {...sample,provider:'claude'})).status, 409);
  assert.deepEqual(sent, []);
  assert.equal((await post('/ask', {...sample,text:'日'.repeat(3000)})).status, 200);
});

void test('first authenticated status wins owner atomically; only that owner may reload or ask', async t => {
  const start = stage(), resume = stage();
  const {post, sent} = await fixture(t, {
    signedIn: async () => { start.resolve(); await resume.promise; return true; },
    send: () => '\u001b[32m回答\u001b[0m\u0000\n次の行',
  });
  const first = post('/status');
  await start.promise;
  const repeat = post('/status');
  assert.equal((await post('/status', {owner:'another'})).status, 403);
  assert.equal((await post('/ask', {...sample, owner:'another'})).status, 403);
  assert.equal((await post('/ask', sample)).status, 409);
  resume.resolve();
  for (const reply of await Promise.all([first, repeat, post('/status')]))
    assert.deepEqual(reply.body, {providers:['codex','claude']});
  const reply = await post('/ask', {...sample, provider:'claude'});
  assert.equal(reply.status, 200);
  assert.deepEqual(reply.body, {reply:'回答\n次の行'});
  assert.deepEqual(sent, [['claude',sample.text]]);
});

void test('login is rechecked before sending, and failure does not fall back', async t => {
  let available = true;
  const {post, sent, checked} = await fixture(t, {
    signedIn: p => p === 'codex' ? available : true,
    send: () => { throw Error('private CLI diagnostics'); },
  });
  await post('/status');
  available = false;
  assert.equal((await post('/ask', sample)).status, 409);
  assert.deepEqual(sent, []);
  available = true;
  const r = await post('/ask', sample);
  assert.equal(r.status, 502);
  assert.deepEqual(r.body, {error:'failed'});
  assert.deepEqual(sent, [['codex',sample.text]]);
  assert.deepEqual(checked, ['codex','claude','codex','codex']);
});

void test('only one ask runs at a time even on reload; client disconnect aborts it', async t => {
  const started = stage(), cancelled = stage();
  const {post, sent} = await fixture(t, {
    send: (_p, _s, signal) => {
      started.resolve();
      return new Promise((ok, reject) => signal.addEventListener('abort', () => {
        cancelled.resolve(); reject(signal.reason);
      }, {once:true}));
    },
  });
  await post('/status');
  const first = post('/ask', sample);
  await started.promise;
  await post('/status');
  assert.deepEqual((await post('/ask', sample)).body, {error:'busy'});
  first.cancel();
  await assert.rejects(first);
  await cancelled.promise;
  assert.equal(sent.length, 1);
});

void test('non-text, empty and oversized model replies return a generic error', async t => {
  const values = [{reply:'nested'}, '', '\u001b[34m', '長'.repeat(3001)];
  const {post, sent} = await fixture(t, { send: () => values.shift() });
  await post('/status');
  while (values.length) assert.deepEqual((await post('/ask', sample)).body, {error:'failed'});
  assert.equal(sent.length, 4);
});
