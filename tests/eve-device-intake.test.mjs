// 端末から Wi-Fi で届く依頼の受け口（W-eve-on-device-3）。保存と上限は、本物の表と入口で確かめる。
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createEveDeviceIntake, EVE_DEVICE_PER_DAY, eveDevicePlan } from '../lib/eve-device-intake.ts';
import { evePersonalBuildModel } from '../lib/eve-personal-build.ts';
import { createNoahPersonalAgentsApi, personalAgents } from '../lib/noah-personal-agents.ts';
import { ownerScopeFor } from '../lib/owner-intent.ts';
import { fixture } from './fixtures/noah/intake.mjs';

const origin = 'https://noah.test', id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const table = /CREATE TABLE IF NOT EXISTS `rockstar_account_rate_limits` \([^;]+\);/.exec(readFileSync(new URL('../drizzle/0028_rockstar_accounts.sql', import.meta.url), 'utf8'))[0];
const text = '議事録をまとめる係を作って';

function world(t, { open = true, build, lose = false } = {}) {
  const f = fixture(t); f.sql.exec(table);
  const builds = [], paths = []; let time = Date.UTC(2026, 11, 25, 3);
  const authenticate = async request => { const owner = request.headers.get('cookie'); if (!owner) throw Error('UNAUTHORIZED'); return owner; };
  const inner = createNoahPersonalAgentsApi({ db: f.db, authenticate, authorizeBuild: async () => {},
    runtime: async input => { builds.push(input); return build ? build(input) : Response.json({ id: input.id, model: evePersonalBuildModel(input.plan), instructions: 'まとめる。' }); } });
  const personal = async request => { paths.push(new URL(request.url).pathname); const response = await inner(request); if (lose) throw Error('lost'); return response; };
  const api = createEveDeviceIntake({ open, authenticate, db: f.db, personal, now: () => time });
  const send = async (n, fields = {}, headers = {}, owner = 'owner-a') => {
    const response = await api(new Request(origin + '/api/eve/device-intake', { method: 'POST', headers: { Origin: origin, Cookie: owner, 'Content-Type': 'application/json', 'X-Rock-Owner-Scope': await ownerScopeFor(owner), ...headers }, body: JSON.stringify({ id: id(n), text, confirm: true, ...fields }) }));
    return { status: response.status, ...await response.json() };
  };
  const ask = async (n, owner = 'owner-a') => (await api(new Request(origin + '/api/eve/device-intake?id=' + id(n), { headers: { Cookie: owner } }))).json();
  return { api, send, ask, builds, paths, count: async (owner = 'owner-a') => (await personalAgents(f.db).list(owner)).length, advance: ms => { time += ms; } };
}

void test('a confirmed sentence makes one Agent, and only the save route is used', async t => {
  const w = world(t);
  assert.equal((await w.ask(1)).state, 'missing');
  const made = await w.send(1);
  assert.deepEqual([made.status, made.state, made.name], [200, 'made', '議事録をまとめる']);
  assert.deepEqual([await w.count(), (await w.ask(1)).state], [1, 'made']);
  assert.equal((await w.ask(1, 'owner-b')).state, 'missing');
  // 公開・接続・実行の入口は呼ばない。
  assert.deepEqual(w.paths, ['/api/noah/personal-agents']);
});

void test('the same number twice or at once makes one Agent and counts once', async t => {
  let release; const gate = new Promise(resolve => { release = resolve; });
  const w = world(t, { build: async input => { await gate; return Response.json({ id: input.id, model: evePersonalBuildModel(input.plan), instructions: 'まとめる。' }); } });
  const first = w.send(1);
  while (!w.builds.length) await new Promise(resolve => setImmediate(resolve));
  assert.equal((await w.send(1)).state, 'pending');
  release();
  assert.equal((await first).state, 'made');
  assert.equal((await w.send(1)).state, 'made');
  assert.deepEqual([await w.count(), w.builds.length], [1, 1]);
  assert.equal((await w.send(1, { text: '別の係を作って' })).state, 'refused');
  for (let n = 2; n <= EVE_DEVICE_PER_DAY; n++) assert.equal((await w.send(n)).state, 'made', String(n));
  assert.deepEqual([EVE_DEVICE_PER_DAY, (await w.send(21)).state, (await w.send(1)).state], [20, 'full', 'made']);
  assert.equal((await w.send(22, {}, {}, 'owner-b')).state, 'made');
  w.advance(86_400_000);
  assert.equal((await w.send(21)).state, 'made');
});

void test('a lost reply is answered later by the same number, with no second Agent', async t => {
  const w = world(t, { lose: true });
  assert.equal((await w.send(1)).state, 'pending');
  assert.equal((await w.ask(1)).state, 'made');
  assert.equal((await w.send(1)).state, 'made');
  assert.deepEqual([await w.count(), w.builds.length], [1, 1]);
});

void test('a failed build makes nothing, is not counted, and can be sent again', async t => {
  let down = true;
  const w = world(t, { build: input => down ? Response.json({}, { status: 500 }) : Response.json({ id: input.id, model: evePersonalBuildModel(input.plan), instructions: 'まとめる。' }) });
  for (let n = 0; n <= EVE_DEVICE_PER_DAY; n++) assert.equal((await w.send(1)).state, 'pending');
  assert.equal(await w.count(), 0);
  down = false;
  assert.equal((await w.send(1)).state, 'made');
});

void test('closed by default; unconfirmed, foreign or other requests make nothing', async t => {
  const closed = world(t, { open: false });
  assert.deepEqual(await closed.send(1), { status: 404, error: 'closed' });
  assert.match(readFileSync(new URL('../app/api/eve/device-intake/route.ts', import.meta.url), 'utf8'), /EVE_DEVICE_INTAKE === 'true'/);
  const w = world(t);
  for (const [fields, headers, status] of [
    [{ confirm: false }, {}, 400], [{ confirm: undefined }, {}, 400], [{ id: 'x' }, {}, 400], [{ publish: true }, {}, 400],
    [{ text: 'タイマーのアプリを作って' }, {}, 422], [{ text: 'エージェントとは' }, {}, 422], [{ text: 'あ'.repeat(48) + '係を作って' }, {}, 422],
    [{}, { Origin: 'https://other.test' }, 403], [{}, { 'X-Rock-Owner-Scope': 'owner-v1:' + '0'.repeat(64) }, 409], [{}, { Cookie: '' }, 401],
  ]) {
    const reply = await w.send(1, fields, headers);
    assert.equal(reply.status, status, JSON.stringify([fields, headers]));
    assert.doesNotMatch(JSON.stringify(reply), /タイマー|議事録/);
  }
  assert.deepEqual([await w.count(), w.builds.length], [0, 0]);
  assert.equal(eveDevicePlan('エージェントを作って').name, '自分用Agent');
});

// 端末の置き場と送り方（noah-lite/src/intake.h）を、本物の受け口に当てる。1 回の実行が、端末の 1 回の起動にあたる。
const LITE = fileURLToPath(new URL('../systems/rock-star-os/targets/avocado-mini/noah-lite/', import.meta.url));
const compiler = ['c++', 'g++', 'clang++'].find(name => spawnSync(name, ['--version']).status === 0);

void test('the device part keeps one confirmed request and reaches the intake once, across lost replies and reboots',
  { skip: compiler ? false : 'no C++ compiler' }, async t => {
    const dir = mkdtempSync(join(tmpdir(), 'mii-intake-')), binary = join(dir, 'device'), flash = join(dir, 'flash');
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const built = spawnSync(compiler, ['-std=c++17', '-Wall', '-Wextra', '-Itests', 'tests/intake.cpp', '-lz', '-o', binary], { cwd: LITE, encoding: 'utf8' });
    assert.equal(built.status, 0, built.stderr);
    const alone = spawnSync(binary, { encoding: 'utf8' });
    assert.equal(alone.status, 0, alone.stderr);

    const keep = (n, words) => spawnSync(binary, [flash, id(n), words]).status;
    const sent = [];
    /** 1 回起動して、1 回だけやり取りする。lose: 受け口は受けたが、返事が端末に届かない。cut: 送る前に電波が無い。 */
    const boot = (w, { lose = false, cut = false } = {}) => new Promise((resolve, reject) => {
      const device = spawn(binary, [flash]); let out = '', asked = false, told = null;
      device.on('error', reject); device.stdin.on('error', () => {});
      device.stdout.setEncoding('utf8').on('data', async chunk => {
        try {
          out += chunk;
          told = /^TOLD\t([^\t]*)\t(\d)\n/m.exec(out) ?? told;
          const line = /^(GET|POST)\t([^\t]*)\t(.*)\n/.exec(out);
          if (!line || asked) return;
          asked = true;
          const [, method, path, body] = line; sent.push(method);
          if (cut) return device.stdin.end();
          const reply = await w.raw(method, path, body);
          if (lose) return device.stdin.end();
          device.stdin.end([reply.status, reply.id ?? '', reply.state ?? '', reply.name ?? ''].join('\n') + '\n');
        } catch (error) { device.kill(); reject(error); }
      });
      device.on('close', status => resolve(told ? { told: told[1], left: Number(told[2]) } : { status }));
    });
    const deviceWorld = options => {
      const w = world(t, options);
      return { ...w, raw: async (method, path, body) => {
        const response = await w.api(new Request(origin + path, { method, headers: { Cookie: 'owner-a', Origin: origin, 'Content-Type': 'application/json',
          'X-Rock-Owner-Scope': await ownerScopeFor('owner-a') }, ...(method === 'POST' ? { body } : {}) }));
        return { status: response.status, ...await response.json() };
      } };
    };

    // 閉じた受け口は「まだ無い」と読まない。送り直しも、できた事にもしない。
    const closed = deviceWorld({ open: false });
    assert.equal(keep(1, text), 0);
    assert.equal(keep(2, '別の係を作って'), 3, '2 件目は受けず、前の 1 件を消さない');
    for (const method of ['POST', 'GET', 'GET']) {
      assert.deepEqual(await boot(closed), { told: 'できたか確かめ中', left: 1 });
      assert.equal(sent.at(-1), method);
    }

    // 電波が無い → まだ無いと分かる → 同じ番号で送る → 返事が切れる → 聞き直す。できたのは 1 体。
    sent.length = 0;
    const w = deviceWorld();
    assert.deepEqual(await boot(w, { cut: true }), { status: 9 });
    assert.deepEqual(await boot(w), { told: 'できたか確かめ中', left: 1 });
    assert.deepEqual(await boot(w, { lose: true }), { status: 9 });
    assert.deepEqual(await boot(w), { told: 'つくった: 議事録をまとめる', left: 0 });
    assert.deepEqual(sent, ['GET', 'GET', 'POST', 'GET']);
    assert.deepEqual([await w.count(), w.builds.length], [1, 1]);
    assert.deepEqual(await boot(w), { told: '', left: 0 });

    // 作れない文は、本人が捨てるまで残す。もう送らない。
    assert.equal(keep(3, 'タイマーのアプリを作って'), 0);
    sent.length = 0;
    for (let n = 0; n < 2; n++) assert.deepEqual(await boot(w), { told: '作れない依頼です。Delで消せます', left: 1 });
    assert.deepEqual(sent, ['POST']);
    assert.equal(await w.count(), 1);

    // 今日の上限は、起動し直しても、日が変わっても、本人が押すまで自動で送り直さない。
    rmSync(flash);
    for (let n = 101; n <= 119; n++) assert.equal((await w.send(n)).state, 'made');
    assert.equal(keep(4, text), 0);
    sent.length = 0;
    for (let n = 0; n < 3; n++) {
      assert.deepEqual(await boot(w), { told: '今日の上限です。残してあります', left: 1 });
      w.advance(86_400_000);
    }
    assert.deepEqual(sent, ['POST']);
  });
