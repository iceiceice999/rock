import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SocialAdapterError,
  createSocialAdapters,
  createTelegramAdapter,
  createXAdapter,
  endpoints,
  prepareTelegramMaterials,
} from './social.mjs';

const ORIGIN = 'https://avoado.si';
const SCOPE = `owner-v1:${'a'.repeat(64)}`;
const ID = '11111111-1111-4111-8111-111111111111';
const SHA = 'b'.repeat(64);

function response(body, status = 200) {
  return { ok: status >= 200 && status < 300, status, async json() { return body; } };
}

function fakeFetch(answers) {
  const calls = [];
  const fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    const answer = answers.shift();
    if (answer instanceof Error) throw answer;
    if (answer && typeof answer === 'object' && Object.hasOwn(answer, 'body') && Object.hasOwn(answer, 'status')) {
      return response(answer.body, answer.status);
    }
    return response(answer ?? {});
  };
  return { fetch, calls };
}

const xPost = {
  provider: 'x', accountId: 'acct-x', body: '告知本文', imageRefs: [],
  localTime: '2027-01-03T10:00', timeZone: 'Asia/Tokyo',
};

test('constructing adapters performs no network work and exposes same-origin routes', () => {
  const { fetch, calls } = fakeFetch([]);
  const adapters = createSocialAdapters({ fetch, baseUrl: ORIGIN });
  assert.equal(calls.length, 0);
  assert.equal(adapters.x.connectUrl(), `${ORIGIN}${endpoints.xConnect}`);
  assert.equal(adapters.x.connectUrl().startsWith(ORIGIN), true);
});

test('09 prepares only caller-provided Telegram materials, without fetching or claiming access', () => {
  const input = [{ id: 'A', title: '公開告知', url: 'https://t.me/example/1', state: 'url-only' }];
  const output = prepareTelegramMaterials(input);
  assert.deepEqual(output.materials, input);
  assert.deepEqual({ source: output.source, access: output.access, externalFetched: output.externalFetched, autoCollected: output.autoCollected }, {
    source: 'telegram-public-materials', access: 'provided-only', externalFetched: false, autoCollected: false,
  });
  assert.notEqual(output.materials, input);
});

test('08 lists X accounts and posts through the existing same-origin APIs', async () => {
  const { fetch, calls } = fakeFetch([{ ownerScope: SCOPE, accounts: [] }, { ownerScope: SCOPE, posts: [] }]);
  const x = createXAdapter({ fetch, baseUrl: ORIGIN });
  assert.deepEqual(await x.accounts(), { ownerScope: SCOPE, accounts: [] });
  assert.deepEqual(await x.posts(), { ownerScope: SCOPE, posts: [] });
  assert.deepEqual(calls.map(({ url, init }) => [url, init.method, init.credentials]), [
    [`${ORIGIN}${endpoints.xAccounts}`, 'GET', 'same-origin'],
    [`${ORIGIN}${endpoints.xPosts}`, 'GET', 'same-origin'],
  ]);
});

test('08 creates a draft only when explicitly called and sends the Noah owner scope', async () => {
  const { fetch, calls } = fakeFetch([{ ownerScope: SCOPE }, { post: { id: ID, state: 'draft' } }]);
  const x = createXAdapter({ fetch, baseUrl: ORIGIN, uuid: () => ID });
  const created = await x.createDraft(xPost);
  assert.deepEqual(created, { post: { id: ID, state: 'draft' } });
  assert.equal(calls.length, 2, 'one explicit write refreshes owner scope, then creates the draft');
  assert.equal(calls[1].url, `${ORIGIN}${endpoints.xPosts}`);
  assert.equal(calls[1].init.headers['X-Rock-Owner-Scope'], SCOPE);
  assert.deepEqual(JSON.parse(calls[1].init.body), { action: 'create', id: ID, post: xPost });
});

test('08 never schedules without a separate explicit confirmation', async () => {
  const { fetch, calls } = fakeFetch([]);
  const x = createXAdapter({ fetch, baseUrl: ORIGIN });
  await assert.rejects(() => x.schedule({ id: ID, revision: 1, snapshotSha256: SHA }), (error) => {
    assert.equal(error instanceof SocialAdapterError, true);
    assert.equal(error.code, 'explicit_confirmation_required');
    return true;
  });
  assert.equal(calls.length, 0);
});

test('08 schedule and cancel use the existing post command shapes, never a direct X endpoint', async () => {
  const { fetch, calls } = fakeFetch([
    { ownerScope: SCOPE }, { post: { id: ID, state: 'scheduled' } },
    { ownerScope: SCOPE }, { post: { id: ID, state: 'cancelled' } },
  ]);
  const x = createXAdapter({ fetch, baseUrl: ORIGIN });
  await x.schedule({ id: ID, revision: 2, snapshotSha256: SHA, confirm: true });
  await x.cancel({ id: ID, revision: 3 });
  const writes = calls.filter(({ init }) => init.method === 'POST');
  assert.deepEqual(writes.map(({ url }) => url), [`${ORIGIN}${endpoints.xPosts}`, `${ORIGIN}${endpoints.xPosts}`]);
  assert.deepEqual(JSON.parse(writes[0].init.body), {
    action: 'schedule', id: ID, revision: 2, snapshotSha256: SHA, confirmation: 'noah-sns-post/1',
  });
  assert.deepEqual(JSON.parse(writes[1].init.body), { action: 'cancel', id: ID, revision: 3 });
  assert.equal(writes[0].init.headers['X-Rock-Owner-Scope'], SCOPE);
});

test('09 Telegram begin, confirm, and revoke match the owner-link API and never open the bot URL', async () => {
  const { fetch, calls } = fakeFetch([
    { ownerScope: SCOPE, state: 'none' },
    { ownerScope: SCOPE, state: 'waiting', version: ID },
    { ownerScope: SCOPE, state: 'waiting', version: ID, url: 'https://t.me/eve_bot?start=opaque' },
    { ownerScope: SCOPE, state: 'waiting', version: ID },
    { ownerScope: SCOPE, state: 'linked', version: ID },
    { ownerScope: SCOPE, state: 'linked', version: ID },
    { ownerScope: SCOPE, state: 'none' },
  ]);
  const telegram = createTelegramAdapter({ fetch, baseUrl: ORIGIN });
  assert.deepEqual((await telegram.status()).state, 'none');
  const begun = await telegram.begin();
  assert.match(begun.url, /^https:\/\/t\.me\//u);
  await telegram.confirm({ version: ID, code: '123456' });
  await telegram.revoke({ version: ID });
  const writes = calls.filter(({ init }) => init.method === 'POST');
  assert.deepEqual(writes.map(({ url }) => url), [
    `${ORIGIN}${endpoints.telegramLink}`, `${ORIGIN}${endpoints.telegramLink}`, `${ORIGIN}${endpoints.telegramLink}`,
  ]);
  assert.deepEqual(JSON.parse(writes[0].init.body), { action: 'begin' });
  assert.deepEqual(JSON.parse(writes[1].init.body), { action: 'confirm', version: ID, code: '123456' });
  assert.deepEqual(JSON.parse(writes[2].init.body), { action: 'revoke', version: ID });
  for (const call of writes) assert.equal(call.init.headers['X-Rock-Owner-Scope'], SCOPE);
});

test('09 rejects malformed confirmation before any network request', async () => {
  const { fetch, calls } = fakeFetch([]);
  const telegram = createTelegramAdapter({ fetch, baseUrl: ORIGIN });
  await assert.rejects(() => telegram.confirm({ version: ID, code: '12' }), (error) => {
    assert.equal(error.code, 'invalid_input');
    return true;
  });
  assert.equal(calls.length, 0);
});

test('adapters reject cross-origin API bases and surface server errors without exposing credentials', async () => {
  const { fetch, calls } = fakeFetch([]);
  const x = createXAdapter({ fetch, baseUrl: 'https://evil.example', origin: ORIGIN });
  await assert.rejects(() => x.accounts(), (error) => {
    assert.equal(error.code, 'cross_origin_blocked');
    return true;
  });
  assert.equal(calls.length, 0);

  const errorFetch = fakeFetch([{ body: { error: 'サインインしてください。', code: 'signin' }, status: 401 }]);
  const telegram = createTelegramAdapter({ fetch: errorFetch.fetch, baseUrl: ORIGIN });
  await assert.rejects(() => telegram.status(), (error) => {
    assert.equal(error.code, 'signin');
    assert.equal(error.status, 401);
    assert.equal(error.payload.code, 'signin');
    return true;
  });
});
