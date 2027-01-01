import test from 'node:test';
import assert from 'node:assert/strict';
import { noahHomeFirstPage } from '../lib/noah-home-first-page.ts';

const pageFor = ownerScope => ({
  items: [{ id: ownerScope ?? 'anonymous', name: ownerScope ?? 'anonymous' }],
  total: 1,
  ownerScope,
  nextCursor: null,
});

void test('every cookie-backed identity is isolated from the shared anonymous first-page cache', async () => {
  const cookies = [];
  const api = async request => {
    const cookie = request.headers.get('cookie');
    cookies.push(cookie);
    const ownerScope = cookie ? `private:${cookie.split('=', 1)[0]}` : null;
    return Response.json(pageFor(ownerScope));
  };
  const input = cookie => ({ cookie, url: 'https://avoado.si/noah' });
  const deps = { api, now: () => 1 };

  const passwordOwner = await noahHomeFirstPage(input('rockstar_account_access=alice'), deps);
  const passkeyOwner = await noahHomeFirstPage(input('jennifer_access=bob'), deps);
  const esimOwner = await noahHomeFirstPage(input('rock_esim_access=carol'), deps);
  const anonymous = await noahHomeFirstPage(input(null), deps);
  const anonymousAgain = await noahHomeFirstPage(input(null), deps);

  assert.equal(passwordOwner?.page.ownerScope, 'private:rockstar_account_access');
  assert.equal(passkeyOwner?.page.ownerScope, 'private:jennifer_access');
  assert.equal(esimOwner?.page.ownerScope, 'private:rock_esim_access');
  assert.equal(anonymous?.page.ownerScope, null, 'an authenticated page must never seed the anonymous cache');
  assert.deepEqual(anonymousAgain, anonymous, 'only the cookie-free page may be reused');
  assert.deepEqual(cookies, [
    'rockstar_account_access=alice',
    'jennifer_access=bob',
    'rock_esim_access=carol',
    null,
  ]);
});

void test('1000 cold anonymous reads share one request, and 1000 cookie reads stay private', async () => {
  let release;
  const held = new Promise(resolve => { release = resolve; });
  const cookies = [];
  const api = async request => {
    const cookie = request.headers.get('cookie');
    cookies.push(cookie);
    await held;
    return Response.json(pageFor(cookie));
  };
  const deps = { api, now: () => 1 };
  const read = cookie => noahHomeFirstPage({ cookie, url: 'https://noah.test/noah' }, deps);
  const anonymous = Array.from({ length: 1000 }, () => read(null));
  const owners = Array.from({ length: 1000 }, (_, i) => read('account=' + i));
  release();
  assert.ok((await Promise.all(anonymous)).every(page => page?.page.ownerScope === null));
  assert.ok((await Promise.all(owners)).every((page, i) => page?.page.ownerScope === 'account=' + i));
  assert.equal(cookies.filter(cookie => cookie === null).length, 1);
  assert.equal(cookies.length, 1001);
  assert.equal((await read(null))?.page.ownerScope, null);
  assert.equal(cookies.length, 1001);
});

void test('anonymous errors or owner-scoped pages are never reused', async () => {
  let calls = 0;
  const api = async () => {
    calls++;
    if (calls === 1) throw Error('unavailable');
    return Response.json(pageFor(calls === 2 ? 'unexpected-owner' : null));
  };
  const input = { cookie: null, url: 'https://noah.test/noah' };
  const read = () => noahHomeFirstPage(input, { api });
  assert.deepEqual(await Promise.all([read(), read()]), [null, null]);
  assert.equal(calls, 1);
  assert.equal(await read(), null);
  assert.equal((await read())?.page.ownerScope, null);
  assert.equal((await read())?.page.ownerScope, null);
  assert.equal(calls, 3);
  assert.equal(await noahHomeFirstPage(input, { api: async () => new Response(null, { status: 503 }) }), null);
});

void test('a timed-out anonymous response body does not stay in front of the next read', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let calls = 0;
  const api = async () => {
    if (++calls === 1) return new Response(new ReadableStream());
    return Response.json(pageFor(null));
  };
  const read = () => noahHomeFirstPage({ cookie: null, url: 'https://noah.test/noah' }, { api });
  const first = read();
  const joined = read();
  t.mock.timers.tick(1_200);
  assert.deepEqual(await Promise.all([first, joined]), [null, null]);
  assert.equal((await read())?.page.ownerScope, null);
  assert.equal(calls, 2);
});

void test('an explicit list request uses a slow first page once, with a hard deadline and a separate short landing path', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let calls = 0;
  const api = async () => {
    calls++;
    await new Promise(resolve => setTimeout(resolve, 2100));
    return Response.json(pageFor(null));
  };
  const input = { cookie:null, url:'https://avoado.si/noah', discover:true };
  const discovery = noahHomeFirstPage(input, { api });
  const landing = noahHomeFirstPage({ ...input, discover:false }, { api });
  t.mock.timers.tick(1200);
  assert.equal(await landing, null);
  t.mock.timers.tick(900);
  assert.equal((await discovery).page.items[0].id, 'anonymous');
  assert.equal((await noahHomeFirstPage(input, { api })).page.total, 1);
  assert.equal(calls, 2);
  const hanging = noahHomeFirstPage(input, { api: async () => new Response(new ReadableStream()) });
  t.mock.timers.tick(5000);
  assert.equal(await hanging, null);
});

void test('the anonymous list survives an isolate change without restarting its one-minute lifetime', async () => {
  let now = 100, calls = 0, entry;
  const writes = [];
  const openCache = async () => ({
    match: async () => entry?.clone(),
    put: async (request, response) => {
      assert.equal(request.headers.has('cookie'), false);
      entry = response;
    },
  });
  const worker = () => {
    const api = async request => {
      calls++;
      return Response.json(pageFor(request.headers.get('cookie')));
    };
    return cookie => noahHomeFirstPage({ url:'https://avoado.si/noah', cookie, discover:true },
      { api, openCache, now: () => now, waitUntil: promise => writes.push(promise) });
  };
  const first = await worker()(null);
  assert.equal(writes.length, 1);
  await Promise.all(writes);
  assert.equal(entry.headers.get('cache-control'), 'max-age=60');
  const other = worker();
  now += 59_000;
  assert.deepEqual(await other(null), first);
  assert.equal(calls, 1);
  assert.equal((await other('account=a')).page.ownerScope, 'account=a');
  assert.deepEqual(await worker()(null), first);
  assert.equal(calls, 2);
  now += 1000;
  await other(null);
  assert.equal(calls, 3);
});

void test('unavailable, corrupt or owner-specific edge data falls back to a fresh read and cannot leak', async () => {
  let calls = 0, writes = 0;
  for (const match of [
    async () => { throw Error('offline'); },
    async () => new Response('not-json'),
    async () => Response.json({ at: 10, page: pageFor('private') }),
    async () => Response.json({ at: 20, page: pageFor(null) }),
    async () => Response.json({ at: 10, page: { ownerScope:null, items:[] } }),
  ]) {
    const pending = [];
    const input = { cookie:null, url:'https://avoado.si/noah', discover:true };
    const deps = {
      openCache: async () => ({ match, put: async () => { writes++; throw Error('offline'); } }),
      now: () => 10, waitUntil: task => pending.push(task),
    };
    const result = await noahHomeFirstPage(input, { ...deps, api: async () => { calls++; return Response.json(pageFor(null)); } });
    assert.equal(result.page.items[0].id, 'anonymous');
    assert.equal(await noahHomeFirstPage(input, { ...deps, api: async () => Response.json(pageFor('alice')) }), null);
    await Promise.all(pending);
  }
  assert.equal(calls, 5);
  assert.equal(writes, 5);
});
