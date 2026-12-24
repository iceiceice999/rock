// Dove の Mac 側（作業票 351）。手元の HTTP の台と、偽の execute だけを使う。売り場へは 1 回もつながない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { chmod, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { actionInput, jobStore, sha } from '../jobs.mjs';
import { doveLock, doveOnce, doveOrigin, doveWatch, readDoveConfig, saveDoveConfig } from '../dove.mjs';

const KEY = 'ab'.repeat(32), MESSAGE = 'ひみつの提案文です。';
async function stage(t, { status = 200 } = {}) {
  const root = await mkdtemp(join(tmpdir(), 'noah-dove-'));
  const s = { root, status, reportStatus: 200, takes: 0, reports: [], sent: 0, job: null };
  const server = createServer(async (request, response) => {
    let text = ''; for await (const chunk of request) text += chunk;
    const body = JSON.parse(text);
    assert.equal(request.headers.authorization, `Bearer ${KEY}`);
    let code = s.status, value = { ok: true };
    if (body.action === 'take') { s.takes += 1; value = { job: s.job }; } else { s.reports.push([body.callId, body.result]); if (code === 200) code = s.reportStatus; if (code === 200) s.job = null; }
    response.writeHead(code, { 'Content-Type': 'application/json' }).end(JSON.stringify(value));
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => { server.close(); await rm(root, { recursive: true, force: true }); });
  await saveDoveConfig(root, `http://127.0.0.1:${server.address().port}`, KEY);
  s.offer = (patch = {}) => {
    const callId = randomUUID(), action = actionInput('apply', { requestId: callId, target: '100', message: MESSAGE, price: 5000, due: '2026-12-31' });
    s.job = { callId, action: { ...action, ...patch }, sha256: sha(JSON.stringify(action)) };
    return callId;
  };
  s.execute = async (_job, begin) => { begin(); s.sent += 1; };
  s.once = (execute = s.execute) => doveOnce({ root, execute });
  return s;
}

test('1 件: 送るのは 1 回、報告は sent。次は待ちなし', async (t) => {
  const s = await stage(t), id = s.offer();
  assert.equal((await s.once()).did, 'sent');
  assert.equal((await s.once()).did, 'none');
  assert.equal(s.sent, 1); assert.deepEqual(s.reports, [[id, 'sent']]);
});
test('報告の前に落ちた時: 次の回は、送らずに報告だけする', async (t) => {
  const s = await stage(t), id = s.offer();
  s.reportStatus = 503;
  await assert.rejects(s.once()); assert.equal(s.sent, 1);
  s.reportStatus = 200;
  assert.equal((await s.once()).did, 'sent');
  assert.equal(s.sent, 1); assert.equal(s.takes, 1); assert.deepEqual(s.reports.at(-1), [id, 'sent']);
});
test('受け取った後、送る前に落ちた時: failed を報告し、送らない', async (t) => {
  const s = await stage(t), id = s.offer();
  await writeFile(join(s.root, 'dove-pending.json'), JSON.stringify({ callId: id }), { mode: 0o600 });
  assert.equal((await s.once()).did, 'failed'); assert.equal(s.sent, 0);
});
test('送った後に結果が分からない: unknown。Noah が同じ物をもう一度渡しても、送らない', async (t) => {
  const s = await stage(t); s.offer(); const same = s.job;
  let tries = 0; const lost = async (_job, begin) => { begin(); tries += 1; throw Error(); };
  assert.equal((await s.once(lost)).did, 'unknown');
  s.job = same;
  assert.equal((await s.once(lost)).did, 'unknown');
  assert.equal(tries, 1);
});
test('送る前に止まった: failed', async (t) => {
  const s = await stage(t); s.offer();
  assert.equal((await s.once(async () => { throw Error(); })).did, 'failed');
});
test('中身が 1 字違う・余分な値・違う操作: 送る数 0', async (t) => {
  for (const patch of [{ message: MESSAGE + '!' }, { price: 5001 }, { target: '../1' }, { kind: 'deliver' }]) {
    const s = await stage(t); s.offer(patch);
    assert.equal((await s.once()).did, 'failed'); assert.equal(s.sent, 0);
  }
});
test('STOP がある: 取りに行く数 0', async (t) => {
  const s = await stage(t); s.offer(); await writeFile(join(s.root, 'STOP'), '');
  assert.equal((await s.once()).did, 'stopped'); assert.equal(s.takes, 0);
});
test('401: 続ける動きが止まる。ほかの失敗は、間を最長 15 分まで空ける', async (t) => {
  const s = await stage(t, { status: 401 }), said = [];
  await doveWatch({ root: s.root, execute: s.execute }, { wait: async () => assert.fail(), log: (x) => said.push(x) });
  assert.match(said[0], /つなぎ直して/);
  s.status = 503; const waits = [], stop = new AbortController();
  await doveWatch({ root: s.root, execute: s.execute }, { signal: stop.signal, log() {}, wait: async (ms) => { if (waits.push(ms) === 6) stop.abort(); } });
  assert.deepEqual(waits, [120000, 240000, 480000, 900000, 900000, 900000]);
});
test('設定: 0644 は動かない。https だけ。同時に 2 つ動かない', async (t) => {
  const s = await stage(t); await chmod(join(s.root, 'dove.json'), 0o644);
  await assert.rejects(readDoveConfig(s.root), /ほかの人も読めます/);
  assert.throws(() => doveOrigin('http://example.com')); assert.equal(doveOrigin(''), 'https://avoado.si');
  const release = await doveLock(s.root);
  await assert.rejects(doveLock(s.root), /もう動いています/);
  await release(); await (await doveLock(s.root))();
  await writeFile(join(s.root, 'dove.lock'), '99999999'); await (await doveLock(s.root))();
});
test('出力と記録に、鍵と提案文が無い', async (t) => {
  const s = await stage(t), said = [], stop = new AbortController(); s.offer();
  await doveWatch({ root: s.root, execute: s.execute }, { signal: stop.signal, log: (x) => said.push(x), wait: async () => stop.abort() });
  for (const name of await readdir(s.root)) if (name !== 'dove.json') said.push((await readFile(join(s.root, name))).toString('latin1'), (await readFile(join(s.root, name))).toString('utf8'));
  assert.ok(said.length > 2 && !said.join('\n').includes(KEY) && !said.join('\n').includes(MESSAGE));
  (await jobStore(s.root)).close();
});
