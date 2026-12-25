import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'node:crypto';
import test from 'node:test';
import { buildSync } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { cloudPackages } from '../services/noah-test-runtime/src/esim-trial/cloud-packages.mjs';
import { esimCloudRequestScope } from '../lib/esim-cloud-access.ts';

const root = '/api/noah/cloud-work';
const request = (path, method = 'GET') =>
  new Request('https://noah.test' + path, { method });
await test('only the dedicated cloud work routes accept the Noah grant; destinations come from registered bindings', () => {
  assert.equal(esimCloudRequestScope(request(root)), 'noah');
  for (const method of ['GET', 'POST'])
    assert.equal(
      esimCloudRequestScope(request(root + '/metered', method)),
      'noah',
    );
  for (const action of ['start', 'stop'])
    assert.equal(
      esimCloudRequestScope(request(root + '/' + action, 'POST')),
      'noah',
    );
  for (const [path, method] of [
    [root, 'POST'],
    [root + '/start', 'GET'],
    [root + '/unknown', 'POST'],
  ])
    assert.equal(esimCloudRequestScope(request(path, method)), null);
  assert.deepEqual(cloudPackages({})[0].routes, []);
  assert.throws(() =>
    cloudPackages({
      NOAH_AGENT_ROUTES: JSON.stringify([
        {
          id: 'external',
          name: 'Test',
          routes: [
            {
              id: 'alternate',
              kind: 'provider',
              label: 'Test',
              binding: 'LINE',
            },
          ],
        },
      ]),
    }),
  );
});

await test('private hosted entry binds the request to carrier proof and returns a background result without an open screen', async (t) => {
  const { outputFiles } = buildSync({
    entryPoints: ['services/noah-test-runtime/src/cloud-entry.mjs'],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'browser',
    external: ['cloudflare:workers'],
  });
  const quote = { currency: 'JPY', customerMinor: 0, operatorMinor: 0 };
  const input = {
    id: randomUUID(),
    route: 'auto',
    agent: 'text-check',
    text: '試験',
  };
  const expectedBody = new URLSearchParams(input).toString();
  let active = true,
    polls = 0;
  const line = async (req) => {
    const payload = await req.json();
    if (new URL(req.url).pathname === '/authorize') {
      assert.equal(payload.account, 'synthetic-owner');
      if (
        payload.evidence !== 'synthetic-evidence' ||
        payload.bodySha256 !==
          createHash('sha256')
            .update(payload.method === 'POST' ? expectedBody : '')
            .digest('hex')
      )
        return new Response(null, { status: 403 });
      return Response.json({
        active,
        account: payload.account,
        owner: 'member-opaque',
        orderId: 'order-one',
        deviceRef: 'approved-device',
      });
    }
    assert.deepEqual(payload, {
      owner: 'member-opaque',
      agent: 'text-check',
      route: 'noah',
    });
    polls++;
    return Response.json({
      active,
      enrollment: 'simulation',
      device: 'test-device',
      quote,
    });
  };
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      workers: [
        {
          name: '',
          modules: true,
          script: outputFiles[0].text,
          compatibilityDate: '2026-10-01',
          durableObjects: {
            JOBS: { className: 'CloudWork', useSQLite: true },
            RESULTS: { className: 'TextResult', useSQLite: true },
          },
          serviceBindings: {
            LINE: line,
            NOAH: { name: '', entrypoint: 'NoahTextAgent' },
          },
        },
      ],
    }),
  );
  t.after(() => mf.dispose());
  const headers = {
    'X-Noah-Account': 'synthetic-owner',
    'X-Noah-Carrier-Proof': 'synthetic-evidence',
  };
  const home = 'https://noah.test' + root;
  assert.equal((await mf.dispatchFetch(home)).status, 403);
  assert.equal(
    (
      await mf.dispatchFetch(home, {
        headers: { ...headers, 'X-Noah-Carrier-Proof': 'unverified' },
      })
    ).status,
    403,
  );
  assert.match(
    await (await mf.dispatchFetch(home, { headers })).text(),
    /バックグラウンドで実行/,
  );
  const metered = home + '/metered';
  assert.equal((await mf.dispatchFetch(metered, { headers })).status, 403);
  const contractHeaders = {
    ...headers,
    'X-Noah-Order': 'order-one',
    'X-Noah-Device': 'approved-device',
  };
  const gate = await mf.dispatchFetch(metered, { headers: contractHeaders });
  assert.equal(gate.status, 204);
  assert.equal(gate.headers.get('X-Noah-Line-Verified'), 'metered');
  assert.equal(
    (
      await mf.dispatchFetch(metered, {
        headers: { ...contractHeaders, 'X-Noah-Device': 'other' },
      })
    ).status,
    403,
  );
  const start = await mf.dispatchFetch(home + '/start', {
    method: 'POST',
    headers: {
      ...headers,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: expectedBody,
    redirect: 'manual',
  });
  assert.equal(start.status, 303);
  const limit = Date.now() + 15000;
  // No client requests or wake commands during execution.
  while (polls < 3 && Date.now() < limit)
    await new Promise((resolve) => setTimeout(resolve, 100));
  assert.ok(polls >= 3);
  const page = await (await mf.dispatchFetch(home, { headers })).text();
  for (const text of [
    '文字数 2',
    'できたこと',
    'できなかったこと',
    '未確認',
    'Noahクラウド',
    '完了1回',
    '0円（avokadoの実行記録）',
  ])
    assert.ok(page.includes(text), text);
  active = false;
  assert.equal((await mf.dispatchFetch(home, { headers })).status, 403);
});

await test('a pinned managed desktop survives polling and confirms the same remote stop before freeing the job', async () => {
  const { CloudWork } =
    await import('../services/noah-test-runtime/src/esim-trial/cloud-work.mjs');
  const rows = new Map(),
    operations = [];
  const storage = {
    get: async (k) =>
      Array.isArray(k) ? new Map(k.map((v) => [v, rows.get(v)])) : rows.get(k),
    put: async (k, v) => rows.set(k, v),
    delete: async (k) => rows.delete(k),
    setAlarm: async () => {},
    deleteAlarm: async () => {},
    transaction: (callback) => callback(storage),
  };
  const sha = 'b'.repeat(64);
  let created = false,
    stops = 0;
  const env = {
    LINE: {
      fetch: async () =>
        Response.json({
          active: true,
          enrollment: 'order',
          device: 'phone',
          quote: { currency: 'JPY', customerMinor: 0, operatorMinor: 0 },
        }),
    },
    AGENT_DESKTOP: {
      fetch: async (url, options) => {
        const method = options.method ?? 'GET';
        assert.equal(options.headers['X-Noah-Desktop-Package'], sha);
        operations.push({ url, method });
        if (method === 'PUT') {
          assert.ok(!created);
          created = true;
        }
        if (method === 'DELETE')
          return new Response(null, { status: ++stops === 1 ? 202 : 204 });
        return new Response(null, { status: created ? 202 : 404 });
      },
    },
  };
  assert.ok(!cloudPackages(env).some((p) => p.id === 'desktop'));
  env.NOAH_DESKTOP_PACKAGE_SHA256 = sha;
  assert.equal(cloudPackages(env).find((p) => p.id === 'desktop').version, sha);
  const worker = new CloudWork({ storage }, env);
  const call = async (path, data = {}) => {
    const response = await worker.fetch(
      new Request('https://jobs.invalid/' + path, {
        method: 'POST',
        headers: { 'X-Trial-Owner': 'member' },
        body: JSON.stringify(data),
      }),
    );
    return { status: response.status, data: await response.json() };
  };
  const form = (await call('list', { agent: 'desktop' })).data;
  const id = randomUUID();
  const start = {
    agent: 'desktop',
    route: 'auto',
    id,
    text: 'sample',
    offer: form.offer,
  };
  env.NOAH_DESKTOP_PACKAGE_SHA256 = 'c'.repeat(64);
  assert.equal((await call('start', start)).status, 409);
  env.NOAH_DESKTOP_PACKAGE_SHA256 = sha;
  assert.equal((await call('start', start)).status, 202);
  await worker.alarm();
  assert.equal((await call('start', start)).status, 200);
  await worker.alarm();
  assert.equal((await call('stop', { id })).data.stopped, false);
  await worker.alarm();
  assert.equal(
    (await call('list', { work: id })).data.jobs[0].state,
    'stopping',
  );
  await worker.alarm();
  assert.equal(
    (await call('list', { work: id })).data.jobs[0].state,
    'stopped',
  );
  assert.equal(new Set(operations.map((call) => call.url)).size, 1);
  assert.deepEqual(
    operations.map((call) => call.method),
    ['GET', 'PUT', 'GET', 'DELETE', 'DELETE'],
  );
  assert.equal(
    (await call('list', { work: id })).data.jobs[0].usage.amountMinor,
    null,
  );
});

await test('the SIM binding verifier refuses expired, foreign and unbound lines, and an outage never passes', async (t) => {
  const { readFileSync } = await import('node:fs');
  const { build } = await import('esbuild');
  const { exportSPKI, generateKeyPair, SignJWT } = await import('jose');
  const { handleSimProof, simLineVerifier } =
    await import('../lib/sim-proof-http.ts');
  const { outputFiles } = await build({
    entryPoints: ['services/noah-test-runtime/src/cloud-entry.mjs'],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'browser',
    plugins: [
      {
        name: 'workers-stub',
        setup(b) {
          b.onResolve({ filter: /^cloudflare:workers$/ }, () => ({
            path: 'workers',
            namespace: 'stub',
          }));
          b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({
            contents:
              'export class WorkerEntrypoint {} export class DurableObject {}',
          }));
        },
      },
    ],
  });
  const { default: entry } = await import(
    'data:text/javascript;base64,' +
      Buffer.from(outputFiles[0].contents).toString('base64')
  );
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      script: 'export default { fetch() { return new Response("fixture") } }',
      compatibilityDate: '2026-10-01',
      d1Databases: ['DB'],
    }),
  );
  t.after(() => mf.dispose());
  const DB = await mf.getD1Database('DB');
  const migration = readFileSync(
    new URL('../drizzle/0056_sim_bindings.sql', import.meta.url),
    'utf8',
  );
  for (const sql of migration.split('--> statement-breakpoint'))
    await DB.prepare(sql).run();
  const key = await generateKeyPair('RS256', { extractable: true });
  const config = {
    DB,
    SIM_PROOF_HASH_SECRET: 'synthetic-line-verifier-secret-32',
    SIM_PROOF_PUBLIC_KEYS_JSON: JSON.stringify({
      fixture: await exportSPKI(key.publicKey),
    }),
  };
  const seconds = Math.floor(Date.now() / 1000);
  const proof = (imsi, exp = seconds + 120) =>
    new SignJWT({
      iss: 'https://soracom.io',
      aud: 'soracom-endorse-audience',
      sub: 'soracom-endorse',
      iat: seconds - 10,
      exp,
      'soracom-endorse-claim': { imsi, imei: '004400000000301' },
    })
      .setProtectedHeader({ alg: 'RS256', kid: 'fixture' })
      .sign(key.privateKey);
  const bound = await proof('001010000000301');
  const bind = await handleSimProof(
    new Request('https://line.invalid/api/devices/sim-proof', {
      method: 'POST',
      headers: {
        origin: 'https://line.invalid',
        'oai-authenticated-user-id': 'owner-1',
      },
      body: JSON.stringify({ token: bound }),
    }),
    'bind',
    config,
  );
  assert.equal(bind.status, 200);
  const started = [];
  const JOBS = {
    idFromName: (name) => name,
    get: () => ({
      fetch: async (_url, options) => {
        started.push(options.headers['X-Trial-Owner']);
        return Response.json({});
      },
    }),
  };
  const open = (evidence, LINE = simLineVerifier(config), path = '/start', account = 'owner-1') =>
    entry.fetch(
      new Request('https://noah.test' + root + path, {
        method: path === '/start' ? 'POST' : 'GET',
        headers: {
          'X-Noah-Account': account,
          'X-Noah-Carrier-Proof': evidence,
          ...(path === '/start'
            ? { 'Content-Type': 'application/x-www-form-urlencoded' }
            : { 'X-Noah-Order': 'order-one', 'X-Noah-Device': 'device-one' }),
        },
        ...(path === '/start' ? { body: 'agent=text-check' } : {}),
      }),
      { LINE, JOBS },
    );
  assert.equal((await open(bound)).status, 303);
  assert.deepEqual(started, ['owner-1']);
  for (const [name, evidence, account] of [
    ['expired proof', await proof('001010000000301', seconds - 1)],
    ['another SIM', await proof('001010000000302')],
    ['no binding for this account', bound, 'owner-2'],
  ]) {
    const response = await open(evidence, undefined, '/start', account);
    assert.equal(response.status, 403, name);
    assert.equal(await response.text(), '回線を確認できません。', name);
  }
  // sim_bindings has no order or device, so metered work must stay refused.
  assert.equal((await open(bound, undefined, '/metered')).status, 403);
  const failing = {
    prepare() {
      throw Error('D1 unavailable');
    },
  };
  for (const [name, line] of [
    ['storage outage', simLineVerifier({ ...config, DB: failing })],
    ['missing storage', simLineVerifier({ ...config, DB: undefined })],
    [
      'missing carrier keys',
      simLineVerifier({ ...config, SIM_PROOF_PUBLIC_KEYS_JSON: undefined }),
    ],
    ['carrier 5xx', { fetch: async () => new Response(null, { status: 502 }) }],
    ['carrier unreachable', { fetch: async () => { throw Error('down'); } }],
    ['unreadable reply', { fetch: async () => new Response('not json') }],
  ]) {
    const response = await open(bound, line);
    assert.equal(response.status, 503, name);
    assert.equal(await response.text(), '回線を確かめられません。', name);
    const page = await open(bound, line, '');
    assert.equal(page.status, 503, name);
    assert.match(await page.text(), /回線を確かめられません。/, name);
  }
  assert.equal((await open(bound, null)).status, 503);
  assert.deepEqual(started, ['owner-1']);
  // The verifier has no /permit answer, so it cannot start paid or background work.
  assert.equal(
    (
      await simLineVerifier(config).fetch('https://line.invalid/permit', {
        method: 'POST',
        body: '{}',
      })
    ).status,
    404,
  );
  // Not connected to the deployed Worker until the real-line record passes.
  assert.doesNotMatch(
    readFileSync(
      new URL(
        '../services/noah-test-runtime/wrangler.cloud-work.jsonc',
        import.meta.url,
      ),
      'utf8',
    ),
    /"LINE"/,
  );
});
