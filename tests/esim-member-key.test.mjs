import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { encodeCBOR } from '@levischuck/tiny-cbor';
import { exportSPKI, generateKeyPair, SignJWT } from 'jose';
import * as boundedStream from '../lib/bounded-stream.ts';
import * as memberKey from '../lib/esim-member-key.ts';
import * as passkeyModule from '../lib/jennifer-passkey.ts';
import * as accountModule from '../lib/rockstar-account.ts';
import * as passwordModule from '../lib/rockstar-password.ts';
import { NOAH_ACCOUNT_MESSAGES } from '../lib/noah-i18n-account.ts';
import { handleSimProof } from '../lib/sim-proof-http.ts';
import { verifySimProof } from '../lib/sim-proof.ts';
import { loadRouteFixture } from './helpers/load-route-fixture.mjs';

const { MEMBER_KEY_LABEL, MEMBER_KEY_LIMIT, rockstarAccountStore } = accountModule;
const at = Date.now();
const origin = 'http://localhost';
const TTL = 5 * 60_000;
const sha = (value) => createHash('sha256').update(value).digest();
const b64 = (value) => Buffer.from(value).toString('base64url');
const digest = (value) => sha(value).toString('hex');
const request = (cookie = '', { body, headers = {} } = {}) =>
  new Request(origin + '/api/os/access', {
    method: 'POST',
    headers: { origin, cookie, 'user-agent': 'member-key-fixture', 'content-type': 'application/json', ...headers },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
const jar = (...values) => values.map((value) => value.split(';')[0]).join('; ');

function fixture(t) {
  const sqlite = new DatabaseSync(':memory:');
  t.after(() => sqlite.close());
  const read = (name) => readFileSync(new URL(`../drizzle/${name}`, import.meta.url), 'utf8');
  for (const statement of read('0023_jennifer_schema_guard.sql').split('--> statement-breakpoint'))
    if (/CREATE (?:TABLE|(?:UNIQUE )?INDEX)/.test(statement) && /jennifer_passkey_/.test(statement)) sqlite.exec(statement);
  sqlite.exec(read('0028_rockstar_accounts.sql'));
  sqlite.exec(read('0029_rockstar_password_accounts.sql'));
  sqlite.exec(read('0056_sim_bindings.sql'));
  const prepare = (sql, args = []) => ({
    bind: (...values) => prepare(sql, values),
    async first() { return sqlite.prepare(sql).get(...args) ?? null; },
    async all() { return { results: sqlite.prepare(sql).all(...args) }; },
    async run() {
      // Like D1, a SELECT inside a batch returns its rows.
      if (/^\s*SELECT/.test(sql)) return { results: sqlite.prepare(sql).all(...args), meta: { changes: 0 } };
      return { meta: { changes: Number(sqlite.prepare(sql).run(...args).changes) } };
    },
  });
  let queue = Promise.resolve();
  const db = {
    prepare,
    batch(statements) {
      const result = queue.then(async () => {
        sqlite.exec('BEGIN');
        try {
          const rows = [];
          for (const statement of statements) rows.push(await statement.run());
          sqlite.exec('COMMIT');
          return rows;
        } catch (error) { sqlite.exec('ROLLBACK'); throw error; }
      });
      queue = result.catch(() => {});
      return result;
    },
  };
  return {
    sqlite, db,
    account: rockstarAccountStore(db),
    passkeys: passkeyModule.jenniferPasskeyStore(db),
    members: (owner) => sqlite.prepare(`SELECT * FROM jennifer_passkey_credentials
      WHERE user_id = ? AND label = ? AND revoked_at IS NULL`).all(owner, MEMBER_KEY_LABEL),
  };
}

function securityKey(options, { flags = 0x45, transports = ['usb'] } = {}) {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const key = publicKey.export({ format: 'jwk' });
  const id = randomBytes(32);
  const length = Buffer.alloc(2);
  length.writeUInt16BE(id.length);
  const cose = encodeCBOR(new Map([
    [1, 2], [3, -7], [-1, 1],
    [-2, Buffer.from(key.x, 'base64url')], [-3, Buffer.from(key.y, 'base64url')],
  ]));
  const client = Buffer.from(JSON.stringify({
    type: 'webauthn.create', challenge: options.publicKey.challenge, origin, crossOrigin: false,
  }));
  const data = Buffer.concat([
    sha('localhost'), Buffer.from([flags]), Buffer.alloc(4), Buffer.alloc(16), length, id, Buffer.from(cose),
  ]);
  return {
    id: b64(id), privateKey, handle: options.publicKey.user.id, counter: 0,
    credential: {
      id: b64(id), rawId: b64(id), type: 'public-key', clientExtensionResults: {},
      response: {
        clientDataJSON: b64(client), transports,
        attestationObject: b64(encodeCBOR(new Map([['fmt', 'none'], ['attStmt', new Map()], ['authData', data]]))),
      },
    },
  };
}

function assertion(options, key) {
  const client = Buffer.from(JSON.stringify({
    type: 'webauthn.get', challenge: options.publicKey.challenge, origin, crossOrigin: false,
  }));
  const counter = Buffer.alloc(4);
  counter.writeUInt32BE(++key.counter);
  const data = Buffer.concat([sha('localhost'), Buffer.from([0x05]), counter]);
  return {
    id: key.id, rawId: key.id, type: 'public-key', clientExtensionResults: {},
    response: {
      clientDataJSON: b64(client), authenticatorData: b64(data), userHandle: key.handle,
      signature: b64(sign('sha256', Buffer.concat([data, sha(client)]), key.privateKey)),
    },
  };
}

const start = (f, owner, { cookie = '', now = at, sim = null, member = true } = {}) =>
  f.account.begin(request(cookie), { mode: 'add', memberKey: member }, owner, now, sim);
const finish = (f, owner, options, key, now = at + 1) =>
  f.account.finish(request(jar(options.cookie)), { challengeId: options.challengeId, credential: key.credential }, owner, now);
async function add(f, owner, evidence = { sim: digest(randomBytes(8)) }) {
  const options = await start(f, owner, evidence);
  const key = securityKey(options);
  const session = await finish(f, owner, options, key, (evidence.now ?? at) + 1);
  return { key, session, cookie: jar(session.cookie) };
}
async function login(f, key, now, owner = null) {
  const options = await f.account.begin(request(), { mode: 'login' }, owner, now);
  const session = await f.account.finish(request(jar(options.cookie)),
    { challengeId: options.challengeId, credential: assertion(options, key) }, owner, now);
  return { cookie: jar(session.cookie), user: await f.passkeys.authenticateSession(request(jar(session.cookie)), now) };
}

void test('a physical key added after a SIM proof signs in without a typed value', async (t) => {
  const f = fixture(t);
  const options = await start(f, 'member-1', { sim: digest('sim') });
  assert.equal(options.publicKey.authenticatorSelection.authenticatorAttachment, 'cross-platform');
  assert.equal(options.publicKey.authenticatorSelection.userVerification, 'required');
  assert.equal(options.publicKey.authenticatorSelection.residentKey, 'required');
  const key = securityKey(options);
  const first = await finish(f, 'member-1', options, key);
  assert.match(first.recoveryCode, /^rock_recovery_/);
  assert.equal((await login(f, key, at + 10)).user, 'member-1');
});

void test('adding needs a SIM proof or a session just opened by an active member key', async (t) => {
  const f = fixture(t);
  await assert.rejects(start(f, 'member-1'), /MEMBER_KEY_PROOF_REQUIRED/);
  // An ordinary passkey session does not count, however recent it is.
  const plain = await start(f, 'member-1', { member: false });
  const plainSession = await finish(f, 'member-1', plain, securityKey(plain));
  await assert.rejects(start(f, 'member-1', { cookie: jar(plainSession.cookie), now: at + 2 }), /MEMBER_KEY_PROOF_REQUIRED/);

  const first = await add(f, 'member-1');
  await assert.rejects(start(f, 'member-1', { cookie: first.cookie, now: at + TTL + 2 }), /MEMBER_KEY_PROOF_REQUIRED/);
  await assert.rejects(start(f, 'member-2', { cookie: first.cookie, now: at + 2 }), /MEMBER_KEY_PROOF_REQUIRED/);
  // Nor may an unproven session add an ordinary passkey around the member key.
  await assert.rejects(start(f, 'member-1', { cookie: jar(plainSession.cookie), now: at + 2, member: false }), /MEMBER_KEY_PROOF_REQUIRED/);
  await add(f, 'member-1', { cookie: first.cookie, now: at + 2 });
  assert.equal(f.members('member-1').length, 2);
});

void test('one SIM proof opens one enrollment, including simultaneous use', async (t) => {
  const f = fixture(t);
  const sim = digest('one-proof');
  const outcomes = await Promise.allSettled([start(f, 'member-1', { sim }), start(f, 'member-1', { sim })]);
  assert.deepEqual(outcomes.map(({ status }) => status).sort(), ['fulfilled', 'rejected']);
  await assert.rejects(start(f, 'member-1', { sim, now: at + 5 }), /MEMBER_KEY_PROOF_REQUIRED/);
});

void test('a client flag at the finish cannot turn an unproven addition into a member key', async (t) => {
  const f = fixture(t);
  const options = await start(f, 'member-1', { member: false });
  await f.account.finish(request(jar(options.cookie)),
    { challengeId: options.challengeId, credential: securityKey(options).credential, memberKey: true }, 'member-1', at + 1);
  assert.equal(f.members('member-1').length, 0);
});

void test('the same registration response adds one key; expired and reused challenges fail', async (t) => {
  const f = fixture(t);
  const options = await start(f, 'member-1', { sim: digest('a') });
  const key = securityKey(options);
  await assert.rejects(finish(f, 'member-2', options, key), /UNAUTHORIZED/);
  await assert.rejects(finish(f, 'member-1', options, key, at + TTL + 1), /CHALLENGE/);
  await finish(f, 'member-1', options, key);
  await assert.rejects(finish(f, 'member-1', options, key, at + 2), /CHALLENGE/);
  await assert.rejects(finish(f, 'member-1', options, securityKey(options), at + 2), /CHALLENGE/);
  assert.equal(f.members('member-1').length, 1);

  const signIn = await f.account.begin(request(), { mode: 'login' }, null, at + 3);
  const body = { challengeId: signIn.challengeId, credential: assertion(signIn, key) };
  await assert.rejects(f.account.finish(request(jar(signIn.cookie)), body, null, at + 3 + TTL), /CHALLENGE/);
  await f.account.finish(request(jar(signIn.cookie)), body, null, at + 4);
  await assert.rejects(f.account.finish(request(jar(signIn.cookie)), body, null, at + 5), /CHALLENGE/);
});

void test('simultaneous responses never leave more than the limit, and the next key is refused', async (t) => {
  const f = fixture(t);
  for (let n = 1; n < MEMBER_KEY_LIMIT; n += 1) await add(f, 'member-1');
  const pending = await Promise.all(['x', 'y'].map((value) => start(f, 'member-1', { sim: digest(value) })));
  const outcomes = await Promise.allSettled(pending.map((options) => finish(f, 'member-1', options, securityKey(options))));
  assert.deepEqual(outcomes.map(({ status }) => status).sort(), ['fulfilled', 'rejected']);
  assert.match(outcomes.find(({ status }) => status === 'rejected').reason.message, /MEMBER_KEY_LIMIT/);
  assert.equal(f.members('member-1').length, 3);
  await assert.rejects(start(f, 'member-1', { sim: digest('fourth') }), /MEMBER_KEY_LIMIT/);
  await add(f, 'member-2');
});

void test('a stopped key keeps its row and time, loses its session and pending work, and cannot sign in', async (t) => {
  const f = fixture(t);
  const lost = await add(f, 'member-1');
  const kept = await add(f, 'member-1');
  const pending = await start(f, 'member-1', { cookie: lost.cookie, now: at + 2 });
  const stop = (cookie, owner = 'member-1', sim = null, now = at + 3) =>
    f.account.stopMemberKey(request(cookie), owner, lost.key.id, sim, now);
  await assert.rejects(stop(''), /MEMBER_KEY_PROOF_REQUIRED/);
  await assert.rejects(stop(lost.cookie), /MEMBER_KEY_PROOF_REQUIRED/);
  await assert.rejects(stop('', 'member-2', digest('other member')), /MEMBER_KEY_NOT_FOUND/);
  await assert.rejects(f.account.revokeCredential(request(), 'member-1', lost.key.id, at + 3), /CREDENTIAL_NOT_REMOVABLE/);
  await stop(kept.cookie);
  assert.equal(f.sqlite.prepare('SELECT revoked_at AS at FROM jennifer_passkey_credentials WHERE credential_id = ?')
    .get(lost.key.id).at, at + 3);
  await assert.rejects(login(f, lost.key, at + 4), /UNAUTHORIZED/);
  await assert.rejects(f.passkeys.authenticateSession(request(lost.cookie), at + 4), /UNAUTHORIZED/);
  await assert.rejects(finish(f, 'member-1', pending, securityKey(pending), at + 4), /CHALLENGE/);
  await assert.rejects(stop(kept.cookie, 'member-1', null, at + 5), /MEMBER_KEY_NOT_FOUND/);
  assert.equal((await login(f, kept.key, at + 5)).user, 'member-1');
  // With the eSIM still in hand, even the only key can be stopped, after one warning.
  // The refusal does not spend the proof, so the same one is sent again.
  const last = (confirm) => f.account.stopMemberKey(request(), 'member-1', kept.key.id, digest('esim in hand'), at + 6, confirm);
  await assert.rejects(last(), /MEMBER_KEY_LAST_CONFIRM/);
  assert.equal(f.members('member-1').length, 1);
  await last(true);
  assert.equal(f.members('member-1').length, 0);
});

void test("another member's key opens only that member's account", async (t) => {
  const f = fixture(t);
  await add(f, 'member-1');
  const other = await add(f, 'member-2');
  assert.equal((await login(f, other.key, at + 3)).user, 'member-2');
  await assert.rejects(login(f, other.key, at + 4, 'member-1'), /UNAUTHORIZED/);
});

void test('synced and built-in passkeys are refused as physical keys', async (t) => {
  const f = fixture(t);
  for (const shape of [{ flags: 0x5d }, { transports: ['internal'] }, { transports: ['hybrid'] }]) {
    const options = await start(f, 'member-1', { sim: digest(JSON.stringify(shape)) });
    await assert.rejects(finish(f, 'member-1', options, securityKey(options, shape)), /MEMBER_KEY_NOT_PHYSICAL/);
  }
  assert.equal(f.members('member-1').length, 0);
});

const simKey = await generateKeyPair('RS256', { extractable: true });
const simEnv = {
  SIM_PROOF_HASH_SECRET: 'synthetic-member-key-hmac-fixture',
  SIM_PROOF_PUBLIC_KEYS_JSON: JSON.stringify({ fixture: await exportSPKI(simKey.publicKey) }),
};
const imsi = '001010000000340';
// Stands in for the missing check that ties a SIM to an eSIM entitlement. The real module always refuses.
const entitledMemberKey = {
  ...memberKey,
  verifiedSimProofDigest: (input, env, token, owner) =>
    memberKey.verifiedSimProofDigest(input, env, token, owner, async () => true),
};
const simToken = (jti) => new SignJWT({
  jti, 'soracom-endorse-claim': { imsi, imei: '004400000000340' },
}).setProtectedHeader({ alg: 'RS256', kid: 'fixture' }).setIssuer('https://soracom.io')
  .setAudience('soracom-endorse-audience').setSubject('soracom-endorse')
  .setIssuedAt(Math.floor(at / 1000) - 5).setExpirationTime(Math.floor(at / 1000) + 300).sign(simKey.privateKey);

void test('the account API is closed by default, checks the real SIM proof and stores no secret', async (t) => {
  const f = fixture(t);
  const env = { DB: f.db, ...simEnv };
  const route = loadRouteFixture(new URL('../app/api/os/access/route.ts', import.meta.url), new Map([
    ['cloudflare:workers', { env }],
    ['@/lib/request-auth', { requestUser: async (input) => {
      const owner = input.headers.get('oai-authenticated-user-id');
      if (!owner) throw new Error('UNAUTHORIZED');
      return owner;
    } }],
    ['@/lib/rockstar-account', accountModule],
    ['@/lib/esim-member-key', entitledMemberKey],
    ['@/lib/jennifer-passkey', passkeyModule],
    ['@/lib/bounded-stream', boundedStream],
    ['@/lib/rockstar-password', {
      rockstarPasswordStore: () => ({ status: async () => null }),
      rockstarPasswordCookie: () => 'rockstar_account_access=; Max-Age=0',
      hasRockstarPasswordCookie: () => false,
    }],
  ]));
  const logs = ['log', 'warn', 'error', 'info', 'debug'].map((name) => t.mock.method(console, name, () => {}));
  const token = await simToken('member');
  const proof = await verifySimProof(token, {
    publicKeys: new Map(Object.entries(JSON.parse(simEnv.SIM_PROOF_PUBLIC_KEYS_JSON))),
    hashSecret: simEnv.SIM_PROOF_HASH_SECRET, now: Date.now(), maxAgeMs: 600_000,
  });
  f.sqlite.prepare('INSERT INTO sim_bindings VALUES (?, ?, ?, ?, ?, NULL)')
    .run(crypto.randomUUID(), 'member-1', proof.simDigest, proof.deviceDigest, at - 10_000);
  const post = async (body, owner = 'member-1', cookie = '') => {
    const response = await route.POST(request(cookie, { body, headers: owner ? { 'oai-authenticated-user-id': owner } : {} }));
    return { status: response.status, body: await response.json(), cookies: response.headers.getSetCookie() };
  };
  const options = { action: 'options', mode: 'add', memberKey: true, simProof: token };

  assert.deepEqual((await post(options)).body, { error: 'MEMBER_KEY_DISABLED' });
  env.ESIM_MEMBER_KEY_ENABLED = '1';
  assert.equal((await post(options)).status, 403);
  env.ESIM_MEMBER_KEY_ENABLED = 'true';
  assert.deepEqual((await post({ ...options, simProof: undefined })).body, { error: 'MEMBER_KEY_PROOF_REQUIRED' });
  assert.deepEqual((await post(options, 'member-2')).body, { error: 'MEMBER_KEY_PROOF_REQUIRED' });
  const [head, payload, signature] = token.split('.');
  const forged = `${head}.${payload}.${signature[0] === 'A' ? 'B' : 'A'}${signature.slice(1)}`;
  assert.deepEqual((await post({ ...options, simProof: forged })).body, { error: 'MEMBER_KEY_PROOF_REQUIRED' });

  const started = await post(options);
  assert.equal(started.status, 200);
  assert.deepEqual((await post(options)).body, { error: 'MEMBER_KEY_PROOF_REQUIRED' });
  const key = securityKey(started.body);
  const verified = await post({ action: 'verify', challengeId: started.body.challengeId, credential: key.credential },
    'member-1', jar(started.cookies[0]));
  assert.equal(verified.status, 200);
  const view = await (await route.GET(new Request(origin + '/api/os/access', {
    headers: { 'oai-authenticated-user-id': 'member-1' },
  }))).json();
  assert.deepEqual(view.memberKeys.keys.map(({ id }) => id), [key.id]);
  assert.equal(view.credentials.length, 0);
  assert.equal(view.memberKeys.limit, MEMBER_KEY_LIMIT);

  // Closing the switch must not strand a lost key.
  delete env.ESIM_MEMBER_KEY_ENABLED;
  const stop = { action: 'stopMemberKey', id: key.id, simProof: await simToken('stop') };
  assert.deepEqual(await post(stop), { status: 400, body: { error: 'MEMBER_KEY_LAST_CONFIRM' }, cookies: [] });
  assert.deepEqual((await post({ ...stop, confirmLast: 'true' })).body, { error: 'MEMBER_KEY_LAST_CONFIRM' });
  assert.equal(f.members('member-1').length, 1);
  const stopped = await post({ ...stop, confirmLast: true });
  assert.deepEqual(stopped.body, { stopped: true });

  const tables = f.sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all();
  const observed = JSON.stringify([
    tables.map(({ name }) => f.sqlite.prepare(`SELECT * FROM ${String(name)}`).all()),
    logs.map((log) => log.mock.calls.map((call) => call.arguments)),
  ]);
  const secrets = [
    token, imsi, simEnv.SIM_PROOF_HASH_SECRET, key.privateKey.export({ format: 'jwk' }).d,
    started.body.publicKey.challenge, verified.body.recoveryCode, verified.cookies[0].split(';')[0].split('=')[1],
    key.credential.response.attestationObject,
  ];
  for (const secret of secrets) assert.ok(secret && !observed.includes(secret));
  assert.doesNotMatch(observed, /fingerprint|biometric|指紋/i);
});

void test('the existing account screen tells the truth about the key section', () => {
  const screen = readFileSync(new URL('../components/rockstar-account.tsx', import.meta.url), 'utf8');
  const dictionary = readFileSync(new URL('../lib/noah-i18n-account.ts', import.meta.url), 'utf8');
  assert.match(screen, /memberKeys\.enabled \|\| memberKeys\.keys\.length > 0/);
  assert.match(screen, /access\?\.recoveryConfigured && <p>\{t\("鍵とeSIMを両方無くした時は/);
  assert.match(screen, /この画面からは、まだ確かめられません/);
  assert.match(screen, /confirmLast = warnedKey === id/);
  const entrance = readFileSync(new URL('../components/jennifer-access.tsx', import.meta.url), 'utf8');
  assert.match(entrance, /'MEMBER_KEY_RECOVERY_REQUIRED'\) return '[^']*復旧コード/);
  for (const [, text] of screen.matchAll(/MEMBER_KEY_\w+: '([^']+)'/g))
    assert.equal(NOAH_ACCOUNT_MESSAGES[text]?.filter(Boolean).length, 5, text);
  for (const source of [screen, dictionary]) assert.doesNotMatch(source, /抜かれない|ハッキングされない/);
});

// The real routes, called the way a browser holding the owner's session calls them.
function browser(f, env, owner, memberKeyModule = memberKey) {
  const session = { 'oai-authenticated-user-id': owner };
  const user = async (input) => {
    const id = input.headers.get('oai-authenticated-user-id');
    if (!id) throw new Error('UNAUTHORIZED');
    return id;
  };
  const load = (path) => loadRouteFixture(new URL(path, import.meta.url), new Map([
    ['cloudflare:workers', { env }],
    ['@/lib/request-auth', { requestUser: user, requestGatewayUser: user }],
    ['@/lib/rockstar-account', accountModule],
    ['@/lib/esim-member-key', memberKeyModule],
    ['@/lib/jennifer-passkey', passkeyModule],
    ['@/lib/bounded-stream', boundedStream],
    ['@/lib/rockstar-password', passwordModule],
  ]));
  const access = load('../app/api/os/access/route.ts');
  const jennifer = load('../app/api/jennifer/passkeys/register/route.ts');
  const call = async (route, body, cookie, headers = session) => {
    const response = await route.POST(request(cookie, { body, headers }));
    return { status: response.status, body: await response.json(), cookies: response.headers.getSetCookie() };
  };
  const verify = (route, started, credential, headers) => call(route,
    { action: 'verify', challengeId: started.body.challengeId, credential }, jar(...started.cookies), headers);
  return {
    view: async () => (await access.GET(new Request(origin + '/api/os/access', { headers: session }))).json(),
    access: (body, cookie = '', headers) => call(access, body, cookie, headers),
    accessVerify: (started, credential, headers) => verify(access, started, credential, headers),
    register: (body) => call(jennifer, body, ''),
    registerVerify: (started, credential) => verify(jennifer, started, credential),
    bind: async (token) => (await handleSimProof(new Request(origin + '/api/devices/sim-proof', {
      method: 'POST', headers: { origin, ...session }, body: JSON.stringify({ token }),
    }), 'bind', env)).status,
  };
}
const simCard = (number) => (jti) => new SignJWT({
  jti, 'soracom-endorse-claim': { imsi: number, imei: number },
}).setProtectedHeader({ alg: 'RS256', kid: 'fixture' }).setIssuer('https://soracom.io')
  .setAudience('soracom-endorse-audience').setSubject('soracom-endorse')
  .setIssuedAt(Math.floor(at / 1000) - 5).setExpirationTime(Math.floor(at / 1000) + 300).sign(simKey.privateKey);

void test('a SIM bound beside an existing member key can neither add nor stop a key', async (t) => {
  const f = fixture(t);
  const web = browser(f, { DB: f.db, ...simEnv, ESIM_MEMBER_KEY_ENABLED: 'true' }, 'member-1', entitledMemberKey);
  const mine = simCard('001010000000001'), theirs = simCard('001010000000002');
  const options = async (token, member = true) =>
    web.access({ action: 'options', mode: 'add', memberKey: member, simProof: token });
  const stop = async (id, token) => web.access({ action: 'stopMemberKey', id, simProof: token });
  const refused = { error: 'MEMBER_KEY_PROOF_REQUIRED' };

  assert.equal(await web.bind(await mine('bind')), 200);
  const started = await options(await mine('first'));
  const first = securityKey(started.body);
  assert.equal((await web.accessVerify(started, first.credential)).status, 200);

  // A stolen session binds a SIM of its own. The binding itself is still allowed.
  assert.equal(await web.bind(await theirs('bind')), 200);
  assert.deepEqual((await options(await theirs('add'))).body, refused);
  assert.deepEqual((await options(await theirs('ordinary'), false)).body, refused);
  assert.deepEqual((await stop(first.id, await theirs('stop'))).body, refused);
  assert.deepEqual(f.members('member-1').map((key) => key.credential_id), [first.id]);

  // The member's own SIM still works, and replacing the first key does not let the other SIM in.
  const next = await options(await mine('second'));
  const second = securityKey(next.body);
  assert.equal((await web.accessVerify(next, second.credential)).status, 200);
  assert.deepEqual((await stop(first.id, await mine('stop'))).body, { stopped: true });
  assert.deepEqual((await stop(second.id, await theirs('later'))).body, refused);
  assert.deepEqual((await options(await theirs('later add'))).body, refused);
  assert.deepEqual(f.members('member-1').map((key) => key.credential_id), [second.id]);
});

void test('a gateway sign-in cannot replace member keys, including one added meanwhile', async (t) => {
  const f = fixture(t);
  const web = browser(f, { DB: f.db }, 'member-1');
  const plain = await start(f, 'member-1', { member: false });
  await finish(f, 'member-1', plain, securityKey(plain));
  const early = await web.register({ action: 'options' });
  const { key, cookie } = await add(f, 'member-1');
  const active = () => f.sqlite.prepare(`SELECT credential_id FROM jennifer_passkey_credentials
    WHERE user_id = 'member-1' AND revoked_at IS NULL ORDER BY credential_id`).all();
  const before = active();
  assert.equal(before.length, 2);
  for (const started of [early, await web.register({ action: 'options' })]) {
    const result = await web.registerVerify(started, securityKey(started.body).credential);
    assert.equal(result.status, 403);
    assert.equal(result.body.error, 'MEMBER_KEY_RECOVERY_REQUIRED');
    assert.match(result.body.message, /復旧コード/);
    assert.deepEqual(result.cookies, []);
    assert.deepEqual(active(), before);
  }
  assert.equal(await f.passkeys.authenticateSession(request(cookie), at + 2), 'member-1');
  assert.equal((await login(f, key, Date.now())).user, 'member-1');
});

void test('without a member key, a gateway sign-in still enrolls and then replaces the passkey', async (t) => {
  const f = fixture(t);
  const web = browser(f, { DB: f.db }, 'owner-1');
  // Another person's member key changes nothing here.
  await add(f, 'member-1');
  const keys = [];
  for (const event of ['first_enrollment', 'recovery_replaced_credentials']) {
    const started = await web.register({ action: 'options' });
    const key = securityKey(started.body);
    const result = await web.registerVerify(started, key.credential);
    assert.equal(result.status, 201);
    assert.equal(await f.passkeys.authenticateSession(request(jar(result.cookies[0]))), 'owner-1');
    assert.equal(f.sqlite.prepare('SELECT event_type AS type FROM jennifer_passkey_events WHERE credential_id = ?')
      .get(key.id).type, event);
    keys.push(key);
  }
  await assert.rejects(login(f, keys[0], Date.now()), /UNAUTHORIZED/);
  assert.equal((await login(f, keys[1], Date.now())).user, 'owner-1');
  assert.equal(f.members('member-1').length, 1);
});

void test('an addition begun before the member key cannot finish after it', async (t) => {
  for (const existing of [false, true]) {
    const f = fixture(t);
    if (existing) {
      const plain = await start(f, 'member-1', { member: false });
      await finish(f, 'member-1', plain, securityKey(plain));
    }
    const ordinary = await start(f, 'member-1', { member: false, now: at + 2 });
    const physical = await start(f, 'member-1', { sim: digest('held back'), now: at + 2 });
    const { cookie } = await add(f, 'member-1', { sim: digest('owner'), now: at + 3 });
    const late = (options) => finish(f, 'member-1', options, securityKey(options), at + 6);
    await assert.rejects(late(ordinary), /CHALLENGE/);
    await assert.rejects(late(physical), /CHALLENGE/);
    // The same holds when the enrollment row is written just after the key is added.
    f.sqlite.prepare('UPDATE rockstar_account_enrollments SET consumed_at = NULL WHERE id = ?').run(ordinary.challengeId);
    await assert.rejects(late(ordinary), /CHALLENGE/);
    assert.equal(f.members('member-1').length, 1);

    // Proven with the member key, an ordinary passkey can still be added.
    const proven = await start(f, 'member-1', { cookie, member: false, now: at + 7 });
    await finish(f, 'member-1', proven, securityKey(proven), at + 8);
    assert.equal(f.members('member-1').length, 1);
    assert.equal((await f.account.listCredentials('member-1')).length, existing ? 3 : 2);
  }
});

void test('with the switch closed and no member key, ordinary passkeys work as before', async (t) => {
  const f = fixture(t);
  const web = browser(f, { DB: f.db }, 'owner-1');
  const begin = () => web.access({ action: 'options', mode: 'add' });
  const first = await begin();
  const together = [await begin(), await begin()];
  const keys = [];
  for (const started of [first, ...together]) {
    assert.equal(started.status, 200);
    const key = securityKey(started.body, { flags: 0x5d, transports: ['internal'] });
    const result = await web.accessVerify(started, key.credential);
    // The first one creates the account row, which ends the others, as before.
    assert.equal(result.status, started === first ? 200 : 400);
    if (result.status === 200) keys.push(key);
  }
  // Once the account exists, additions open side by side all finish.
  for (const started of [await begin(), await begin()]) {
    const key = securityKey(started.body, { flags: 0x5d, transports: ['internal'] });
    assert.equal((await web.accessVerify(started, key.credential)).status, 200);
    keys.push(key);
  }
  assert.equal(keys.length, 3);
  for (const key of keys) {
    const signIn = await web.access({ action: 'options', mode: 'login' }, '', {});
    const result = await web.accessVerify(signIn, assertion(signIn.body, key), {});
    assert.equal(result.status, 200);
    assert.equal(await f.passkeys.authenticateSession(request(jar(result.cookies[0]))), 'owner-1');
  }
  assert.equal(f.members('owner-1').length, 0);
});

void test('a stolen session with its own SIM cannot add the first member key, even with the switch open', async (t) => {
  const f = fixture(t);
  const web = browser(f, { DB: f.db, ...simEnv, ESIM_MEMBER_KEY_ENABLED: 'true' }, 'member-1');
  const theirs = simCard('001010000000003');
  const refused = { error: 'MEMBER_KEY_PROOF_REQUIRED' };
  const attempt = async (jti) =>
    (await web.access({ action: 'options', mode: 'add', memberKey: true, simProof: await theirs(jti) })).body;
  assert.equal(await web.bind(await theirs('bind')), 200);
  assert.deepEqual(await attempt('first'), refused);

  // Nor can that SIM act on a key, or start again once every key has been stopped.
  const { key } = await add(f, 'member-1');
  assert.deepEqual((await web.access({
    action: 'stopMemberKey', id: key.id, simProof: await theirs('stop'), confirmLast: true,
  })).body, refused);
  assert.equal(f.members('member-1').length, 1);
  await f.account.stopMemberKey(request(), 'member-1', key.id, digest('test only'), at + 2, true);
  assert.deepEqual(await attempt('after'), refused);
  assert.equal(f.members('member-1').length, 0);
});

const passwordBody = { action: 'password', mode: 'add', handle: 'member_one', password: 'fixture correct horse 2026' };
const passwords = (f) => f.sqlite.prepare('SELECT * FROM rockstar_account_passwords').all();

void test('a stolen session cannot add a password sign-in beside a member key', async (t) => {
  const f = fixture(t);
  const web = browser(f, { DB: f.db }, 'member-1');
  const refused = { status: 403, body: { error: 'MEMBER_KEY_PROOF_REQUIRED' }, cookies: [] };
  const plain = await start(f, 'member-1', { member: false });
  const plainSession = await finish(f, 'member-1', plain, securityKey(plain));
  const old = await add(f, 'member-1', { sim: digest('old'), now: at - TTL - 60_000 });
  const other = await add(f, 'member-2');
  for (const cookie of ['', jar(plainSession.cookie), old.cookie, other.cookie])
    assert.deepEqual(await web.access(passwordBody, cookie), refused);
  assert.equal(passwords(f).length, 0);

  // Moments after the member key itself has signed in, it works.
  const { cookie } = await login(f, old.key, Date.now());
  assert.equal((await web.access(passwordBody, cookie)).status, 200);
  assert.deepEqual(passwords(f).map((row) => row.user_id), ['member-1']);
});

void test('a password addition is refused when a member key appears or stops before it is written', async (t) => {
  for (const change of ['added', 'stopped']) {
    const f = fixture(t);
    const held = change === 'stopped' ? await add(f, 'member-1') : null;
    const accounts = () => f.sqlite.prepare('SELECT * FROM rockstar_accounts').all();
    const before = accounts();
    const racing = passwordModule.rockstarPasswordStore({
      prepare: f.db.prepare,
      async batch(statements) {
        if (held) f.sqlite.prepare('UPDATE jennifer_passkey_credentials SET revoked_at = ?').run(at + 2);
        else f.sqlite.prepare(`INSERT INTO jennifer_passkey_credentials
          (credential_id,user_id,public_key_cose,sign_count,transports_json,label,device_type,backed_up,rp_id,created_at)
          VALUES ('added-meanwhile-key','member-1','x',0,'[]',?,'singleDevice',0,'localhost',?)`).run(MEMBER_KEY_LABEL, at);
        return f.db.batch(statements);
      },
    });
    const input = { ...passwordBody };
    delete input.action;
    await assert.rejects(racing.enroll(request(held?.cookie), input, 'member-1', at + 2), /UNAUTHORIZED/);
    assert.equal(passwords(f).length, 0);
    // No account row is left behind holding a recovery code nobody was shown.
    assert.deepEqual(accounts(), before);
  }
});

void test('two keys stopping each other at once never remove the last one without its warning', async (t) => {
  const f = fixture(t);
  const a = await add(f, 'member-1');
  const b = await add(f, 'member-1');
  const outcomes = await Promise.allSettled([[a, b], [b, a]].map(([by, lost]) =>
    f.account.stopMemberKey(request(by.cookie), 'member-1', lost.key.id, null, at + 3)));
  assert.equal(outcomes.filter(({ status }) => status === 'fulfilled').length, 1);
  assert.equal(f.members('member-1').length, 1);
});

void test('with the switch closed and no member key, the account answers as before', async (t) => {
  const f = fixture(t);
  const web = browser(f, { DB: f.db }, 'owner-1');
  // Another person's member key changes nothing here.
  await add(f, 'member-1');
  const added = [];
  for (let n = 0; n < 2; n += 1) {
    const started = await web.access({ action: 'options', mode: 'add' });
    const key = securityKey(started.body);
    const result = await web.accessVerify(started, key.credential);
    added.push({ key, cookie: jar(result.cookies[0]) });
  }
  const view = await web.view();
  assert.equal(view.credentials.length, 2);
  // Nothing for the screen to show: closed, and no key of this owner.
  assert.equal(view.memberKeys.enabled, false);
  assert.deepEqual(view.memberKeys.keys, []);

  const [first, second] = added;
  assert.deepEqual((await web.access({ action: 'revokeCredential', id: first.key.id })).body, { error: 'UNAUTHORIZED' });
  assert.deepEqual((await web.access({ action: 'revokeCredential', id: first.key.id }, second.cookie)).body, { revoked: true });
  assert.deepEqual((await web.access({ action: 'revokeCredential', id: second.key.id }, second.cookie)).body,
    { error: 'CREDENTIAL_NOT_REMOVABLE' });

  // A first password still needs no passkey session, and replaces neither owner nor keys.
  const result = await web.access({ ...passwordBody, handle: 'owner_one' });
  assert.equal(result.status, 200);
  assert.equal(result.body.recoveryCode, null);
  assert.deepEqual(passwords(f).map((row) => row.user_id), ['owner-1']);
  assert.equal((await web.view()).credentials.length, 1);
});
