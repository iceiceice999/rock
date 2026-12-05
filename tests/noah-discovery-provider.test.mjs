import assert from 'node:assert/strict';
import test from 'node:test';
import {
  collectDiscoverySource,
  normalizeDiscovery,
  discoveryErrorCode,
  discoveryIdentity,
} from '../lib/noah-discovery-provider.ts';
const github = {
  id: 1,
  full_name: 'maker/agent',
  name: 'Agent',
  private: false,
  fork: false,
  archived: false,
  default_branch: 'feature/main',
  topics: ['agent', 'tools'],
  description: 'Public description',
  license: { spdx_id: 'MIT' },
};
const hf = {
  _id: 'a'.repeat(24),
  id: 'maker/agent',
  private: false,
  sha: 'b'.repeat(40),
  sdk: 'gradio',
  cardData: { title: 'Test Agent', license: 'apache-2.0' },
  tags: ['agent'],
};
async function collect(fetcher, extra = {}) {
  const rows = [],
    withdrawn = [];
  const result = await collectDiscoverySource({
    provider: 'github',
    etag: null,
    known: [],
    fetcher,
    now: () => 1000000,
    onCandidate: async (v) => rows.push(v),
    onWithdrawn: async (v) => withdrawn.push(v),
    ...extra,
  });
  return { rows, withdrawn, result };
}
void test('GitHub and HF normalize only public resources and keep source commits and license uncertainty', () => {
  assert.equal(
    normalizeDiscovery('github', github, 'b'.repeat(40)).commit,
    'b'.repeat(40),
  );
  assert.equal(
    normalizeDiscovery('huggingface', hf).url,
    'https://huggingface.co/spaces/maker/agent',
  );
  for (const field of ['private', 'archived', 'disabled', 'fork'])
    assert.equal(
      normalizeDiscovery('github', { ...github, [field]: true }),
      null,
    );
  for (const v of [
    { ...hf, gated: 'auto' },
    { ...hf, private: undefined },
    { ...hf, id: '../../secret' },
    { ...hf, _id: 'bad' },
  ])
    assert.equal(normalizeDiscovery('huggingface', v), null);
  assert.equal(
    normalizeDiscovery('github', {
      ...github,
      license: { spdx_id: 'NOASSERTION' },
    }).license,
    null,
  );
});
void test('individual public state and fixed branch are checked; no authentication, arbitrary URL or executable content is requested', async () => {
  const calls = [];
  const v = await collect(async (url, init) => {
    calls.push({ url, init });
    return Response.json(
      url.includes('/search/')
        ? { items: [github], incomplete_results: false }
        : url.includes('/git/ref/')
          ? { object: { sha: 'b'.repeat(40) } }
          : github,
      { headers: { etag: '"v1"' } },
    );
  });
  assert.equal(v.rows.length, 1);
  assert.equal(v.result.calls, 3);
  assert.equal(v.rows[0].commit, 'b'.repeat(40));
  assert.ok(calls[2].url.endsWith('/git/ref/heads/feature/main'));
  assert.ok(
    calls.every(
      (c) =>
        c.init.redirect === 'manual' &&
        !c.init.headers.Authorization &&
        !c.init.body,
    ),
  );
});
void test('304 preserves ETag and rechecks known candidates; search absence alone never withdraws', async () => {
  let calls = 0;
  const v = await collect(
    async () =>
      ++calls === 1
        ? new Response(null, { status: 304 })
        : Response.json(
            calls === 2 ? github : { object: { sha: 'b'.repeat(40) } },
          ),
    {
      etag: '"old"',
      known: [{ id: 'old', external_id: '1', repository: 'maker/agent' }],
    },
  );
  assert.equal(v.result.etag, '"old"');
  assert.equal(v.rows.length, 1);
  assert.equal(v.withdrawn.length, 0);
});
void test('individual 404, changed identity, private, gated and archived withdraw the original candidate', async () => {
  for (const detail of [
    new Response(null, { status: 404 }),
    Response.json({ ...github, id: 99 }),
    Response.json({ ...github, private: true }),
    Response.json({ ...github, archived: true }),
  ]) {
    const r = await collect(async (url) =>
      url.includes('/search/') ? Response.json({ items: [github] }) : detail,
    );
    assert.deepEqual(r.withdrawn, [await discoveryIdentity('github', '1')]);
    assert.equal(r.rows.length, 0);
  }
  const r = await collect(
    async (url) =>
      url.includes('?')
        ? Response.json([hf])
        : Response.json({ ...hf, gated: 'auto' }),
    { provider: 'huggingface' },
  );
  assert.equal(r.withdrawn.length, 1);
});
void test('rate limits, redirects, malformed, oversized and incomplete results are bounded without retry', async () => {
  for (const [response, code] of [
    [
      new Response(null, { status: 429, headers: { 'retry-after': '3600' } }),
      'rate_limited',
    ],
    [
      new Response(null, {
        status: 302,
        headers: { location: 'https://evil.test' },
      }),
      'unavailable',
    ],
    [
      Response.json({ items: [], incomplete_results: true }),
      'invalid_response',
    ],
    [new Response('{'), 'invalid_response'],
    [new Response('x'.repeat(1048577)), 'invalid_response'],
  ]) {
    let calls = 0;
    await assert.rejects(
      collect(async () => {
        calls++;
        return response;
      }),
      (e) =>
        e.code === code && (code !== 'rate_limited' || e.retryAt === 4600000),
    );
    assert.equal(calls, 1);
  }
});
void test('HF spaces keep an immutable repository identity and commit without downloading files or launching its UI', async () => {
  const calls = [];
  const r = await collect(
    async (url) => {
      calls.push(url);
      return Response.json(url.includes('?') ? [hf] : hf);
    },
    { provider: 'huggingface' },
  );
  assert.equal(r.rows[0].commit, hf.sha);
  assert.equal(r.rows[0].externalId, hf._id);
  assert.equal(calls.length, 2);
  assert.ok(
    calls.every((u) => u.startsWith('https://huggingface.co/api/spaces')),
  );
});
// 2026-12-04: GitHub の発見は 12-01 18:36 から、毎回 unavailable で止まっていた。1 件の詳細の応答（名前の変更・移転の 3xx、法的な非表示の 451、
// 空のリポジトリの 409）で源全体が止まり、確かめが古い順の既知の候補（known）は同じ物が毎回先頭に来るので、止まったままになる。
const second = { ...github, id: 2, full_name: 'maker/second', name: 'Second' };
void test('one renamed, moved or legally hidden repository is withdrawn and the others are still collected', async () => {
  for (const status of [301, 302, 307, 308, 451]) {
    const r = await collect(async (url) =>
      url.includes('/search/')
        ? Response.json({ items: [github, second], incomplete_results: false })
        : url.endsWith('/repos/maker/agent')
          ? new Response(null, { status, headers: status < 400 ? { location: 'https://api.github.com/repositories/1' } : {} })
          : url.includes('/git/ref/')
            ? Response.json({ object: { sha: 'b'.repeat(40) } })
            : Response.json(second),
    );
    assert.deepEqual(r.withdrawn, [await discoveryIdentity('github', '1')], `${status}`);
    assert.deepEqual(r.rows.map((row) => row.repository), ['maker/second'], `${status}`);
  }
});
void test('a known candidate that now redirects no longer blocks every later run', async () => {
  const calls = [];
  const r = await collect(
    async (url) => {
      calls.push(url);
      return url.includes('/search/') ? new Response(null, { status: 304 }) : new Response(null, { status: 301, headers: { location: 'https://api.github.com/repositories/5' } });
    },
    { etag: '"old"', known: [{ id: 'old', external_id: '5', repository: 'old/name' }] },
  );
  assert.deepEqual(r.withdrawn, [await discoveryIdentity('github', '5')]);
  assert.equal(r.result.etag, '"old"');
  assert.equal(calls.length, 2, 'the redirect is not followed');
});
void test('an empty repository (409 on its branch) is not a candidate, and the run continues', async () => {
  const r = await collect(async (url) =>
    url.includes('/search/')
      ? Response.json({ items: [github, second], incomplete_results: false })
      : url.includes('/repos/maker/agent/git/ref/')
        ? new Response(null, { status: 409 })
        : url.includes('/git/ref/')
          ? Response.json({ object: { sha: 'b'.repeat(40) } })
          : Response.json(url.endsWith('/repos/maker/agent') ? github : second),
  );
  assert.deepEqual(r.withdrawn, [await discoveryIdentity('github', '1')]);
  assert.deepEqual(r.rows.map((row) => row.repository), ['maker/second']);
});
void test('a failure names only the step and the status or network, never the URL', async () => {
  for (const [fetcher, detail] of [
    [async () => new Response(null, { status: 502 }), 'search:502'],
    [async () => { throw new TypeError('fetch failed https://api.github.com/secret'); }, 'search:network'],
    [async (url) => (url.includes('/search/') ? Response.json({ items: [github] }) : new Response(null, { status: 500 })), 'detail:500'],
    [async (url) => (url.includes('/search/') ? Response.json({ items: [github] }) : url.includes('/git/ref/') ? new Response(null, { status: 503 }) : Response.json(github)), 'ref:503'],
  ]) {
    await assert.rejects(collect(fetcher), (e) => e.code === 'unavailable' && e.detail === detail && !String(e.detail).includes('http'));
  }
  await assert.rejects(collect(async () => new Response(null, { status: 429, headers: { 'retry-after': '60' } })), (e) => e.code === 'rate_limited' && e.detail === 'search:429');
});
void test('one candidate failing with a server error is skipped, not withdrawn, and only a total failure stops the source', async () => {
  // 検索の一覧の 1 件: 残りを集め、ETag は残さない（次の回にもう一度確かめる）。
  let r = await collect(async (url) =>
    url.includes('/search/')
      ? Response.json({ items: [github, second], incomplete_results: false }, { headers: { etag: '"v2"' } })
      : url.endsWith('/repos/maker/agent')
        ? new Response(null, { status: 502 })
        : url.includes('/git/ref/')
          ? Response.json({ object: { sha: 'b'.repeat(40) } })
          : Response.json(second),
  );
  assert.deepEqual(r.rows.map((row) => row.repository), ['maker/second']);
  assert.deepEqual(r.withdrawn, []);
  assert.deepEqual(r.result.skipped, ['detail:502']);
  assert.equal(r.result.etag, null);
  // 既知の候補の 1 件（参照の 503）: 一覧は 304 のままなので、前の ETag を残す。
  r = await collect(
    async (url) =>
      url.includes('/search/')
        ? new Response(null, { status: 304 })
        : url.includes('/repos/old/name/git/ref/')
          ? new Response(null, { status: 503 })
          : url.includes('/git/ref/')
            ? Response.json({ object: { sha: 'b'.repeat(40) } })
            : Response.json(url.endsWith('/repos/old/name') ? { ...github, id: 5, full_name: 'old/name' } : second),
    {
      etag: '"old"',
      known: [
        { id: 'k5', external_id: '5', repository: 'old/name' },
        { id: 'k2', external_id: '2', repository: 'maker/second' },
      ],
    },
  );
  assert.deepEqual(r.rows.map((row) => row.repository), ['maker/second']);
  assert.deepEqual(r.result.skipped, ['ref:503']);
  assert.equal(r.result.etag, '"old"');
  // 全部が落ちた時は、源の失敗。
  await assert.rejects(
    collect(async (url) => (url.includes('/search/') ? Response.json({ items: [github, second] }) : new Response(null, { status: 500 }))),
    (e) => e.code === 'unavailable' && e.detail === 'detail:500',
  );
  // 制限は、1 件の時も源の失敗のまま（飛ばさない）。
  await assert.rejects(
    collect(async (url) =>
      url.includes('/search/')
        ? Response.json({ items: [github, second] })
        : url.endsWith('/repos/maker/agent')
          ? new Response(null, { status: 429, headers: { 'retry-after': '60' } })
          : Response.json(second),
    ),
    (e) => e.code === 'rate_limited' && e.detail === 'detail:429',
  );
});
void test('network and cut-off failures keep only a fixed error code and their step, never a message', async () => {
  const failing = (cause) => async () => {
    throw Object.assign(new TypeError('fetch failed'), { cause });
  };
  for (const [fetcher, detail] of [
    [failing(Object.assign(new Error('read ECONNRESET https://api.github.com/repos/x'), { code: 'ECONNRESET' })), 'search:network:ECONNRESET'],
    [failing(new Error('collector_address_blocked')), 'search:network:collector_address_blocked'],
    [failing(new Error('https://api.github.com/search?token=ghp_secret')), 'search:network'],
    [
      async (url) =>
        url.includes('/search/')
          ? Response.json({ items: [github] })
          : new Response(
              new ReadableStream({
                start(controller) {
                  controller.error(Object.assign(new TypeError('terminated'), { cause: { code: 'UND_ERR_SOCKET', message: 'other side closed' } }));
                },
              }),
            ),
      'detail:body-network:UND_ERR_SOCKET',
    ],
  ]) {
    await assert.rejects(collect(fetcher), (e) => e.code === 'unavailable' && e.detail === detail);
  }
  assert.equal(discoveryErrorCode(Object.assign(new Error('UNIQUE constraint failed: t.c'), { code: 'ERR_SQLITE_ERROR', errcode: 2067 })), ':ERR_SQLITE_ERROR:2067');
  assert.equal(discoveryErrorCode(new DOMException('signal timed out', 'TimeoutError')), ':TimeoutError');
  for (const value of [new Error('boom'), new TypeError('x'), 'https://example.com', null, { code: 'ghp_lowercase_token' }, { code: 'AKIATESTTESTTEST' }, { cause: { message: 'a b c' } }])
    assert.equal(discoveryErrorCode(value), '');
});
