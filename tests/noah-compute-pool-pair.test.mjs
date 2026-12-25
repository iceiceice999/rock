// 作業票 190 の C（スマホで許して、パソコンを登録する）と、速い便の画面（作業票 345。審議の記録 8 章の 4）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import * as pairing from '../lib/noah-compute-pool-pair.ts';
import { allowPoolRejoin, clearPoolBrowserDevice } from '../lib/noah-compute-pool-embed.ts';
import { NOAH_POOL_MESSAGES } from '../lib/noah-i18n-pool.ts';
import { hostConsent, poolApp } from './fixtures/noah/compute-pool.mjs';
import { screen } from './fixtures/noah/screen.mjs';

const { poolPairCode, readPoolPair } = pairing;
const sha = (text) => createHash('sha256').update(text).digest('hex');
const computer = () => {
  const deviceId = crypto.randomUUID(), token = crypto.randomUUID();
  return { deviceId, token, hash: sha(token) };
};
const enrollBody = (pc, extra = {}) => ({ action: 'enroll', deviceId: pc.deviceId, kind: 'node', deviceTokenHash: pc.hash, ...hostConsent, ...extra });

void test('a pairing link is read only in its exact shape, and the number is always the same four digits', () => {
  const pc = computer();
  const link = `${pc.deviceId}.${pc.hash}`;
  assert.deepEqual(readPoolPair('?pair=' + link), { deviceId: pc.deviceId, tokenHash: pc.hash, code: poolPairCode(pc.hash) });
  assert.equal(poolPairCode('00002711' + '0'.repeat(56)), '0001', '0x2711 = 10001, modulo 10000');
  assert.equal(poolPairCode('ffffffff' + '0'.repeat(56)), '7295');
  for (const wrong of [
    '', '?pair=', '?other=' + link, '?pair=' + pc.deviceId, '?pair=.' + pc.hash,
    `?pair=${pc.deviceId}.${pc.token}`, '?pair=' + link + '0', '?pair=' + link + '.x', `?pair=${pc.deviceId}.${pc.hash.slice(1)}`,
    `?pair=${pc.deviceId}.${'A'.repeat(64)}`, `?pair=not-a-uuid.${pc.hash}`, `?pair=${link}&pair=${link}`, `?pair=${link}%0A`, `?pair=${pc.deviceId}.${'g'.repeat(64)}`,
  ]) assert.equal(readPoolPair(wrong), null, wrong);
});

void test('a computer registered by its hash works with its own token, which the server never answers with', async (t) => {
  const app = poolApp(t), pc = computer();
  const call = (token, action, body = {}) => app.wire({ action, deviceId: pc.deviceId, deviceToken: token, ...body });
  assert.equal((await call(pc.token, 'status')).status, 403, 'not registered yet');

  const enrolled = await app.send('ann', enrollBody(pc));
  assert.equal(enrolled.status, 200);
  assert.deepEqual(enrolled.data, { ok: true });
  const status = await call(pc.token, 'status');
  const claim = await call(pc.token, 'claim', { workloads: ['eve-agent-chain-v1'] });
  assert.equal(status.status, 200);
  assert.equal(claim.status, 200);
  assert.equal(claim.data.leases.length, 1);
  for (const answer of [enrolled.data, status.data, claim.data, await app.board('ann')]) {
    const text = JSON.stringify(answer);
    assert.equal(text.includes(pc.token), false);
    assert.equal(text.includes(pc.hash), false);
  }
  assert.equal((await call(crypto.randomUUID(), 'status')).status, 403);
  assert.equal((await call(crypto.randomUUID(), 'claim', { workloads: ['eve-agent-chain-v1'] })).status, 403);

  // The first answer was lost and the phone sends the same registration again.
  const devices = () => app.f.sql.prepare('SELECT * FROM noah_compute_devices').all();
  const registered = devices();
  const again = await app.send('ann', enrollBody(pc));
  assert.equal(again.status, 200);
  assert.deepEqual(again.data, { ok: true });
  assert.deepEqual(devices(), registered);
  assert.equal((await app.send('bob', enrollBody(pc))).status, 409, 'the same hash from another person');

  // A live device id is not taken over, neither by its owner nor by another person.
  for (const who of ['ann', 'bob']) assert.equal((await app.send(who, enrollBody({ ...computer(), deviceId: pc.deviceId }))).status, 409);
  assert.equal((await call(pc.token, 'status')).status, 200);
});

void test('a hash of another kind of device or of a wrong shape is refused and registers nothing', async (t) => {
  const app = poolApp(t), pc = computer();
  for (const kind of ['browser', 'android']) assert.equal((await app.send('ann', enrollBody(pc, { kind }))).status, 400, kind);
  for (const deviceTokenHash of ['', pc.token, pc.hash.toUpperCase().replace(/^\d*/, 'A'), pc.hash + '0', pc.hash.slice(1), null, 5, [pc.hash]])
    assert.equal((await app.send('ann', enrollBody(pc, { deviceTokenHash }))).status, 400, JSON.stringify(deviceTokenHash));
  assert.equal((await app.send('ann', enrollBody(pc, { acceptThirdParty: false }))).status, 403);
  assert.equal((await app.send(null, enrollBody(pc))).status, 401, 'a computer alone cannot register itself');
  assert.equal(app.f.sql.prepare('SELECT count(*) n FROM noah_compute_devices').get().n, 0);
});

// ---- the screen ----
const board = (values = {}) => ({
  open: true, accepting: true, ownerScope: 'owner-v1:' + 'a'.repeat(64), hostConsentVersion: hostConsent.consentVersion, jobConsentVersion: 'pool-requester-v1',
  points: { total: 12, giftable: 0, expiringThisMonth: 0, lots: [] }, earnedThisMonth: 0,
  tank: { stock: 0, withdrawnThisMonth: 0, monthlyCap: 100, needBelow: 50, min: 10 },
  gifts: [], history: [], jobs: [], devices: [],
  pool: { devices: 0, people: 0, waitingLots: 0, verifiedLastHour: 0 },
  limits: { giftMin: 10, giftMaxPerGift: 500 },
  ...values,
});
async function show(values, { search = '', run, device = null, storage } = {}) {
  const posts = [], reads = { account: 0, status: 0 };
  const plain = { default: new Proxy({}, { get: (_, key) => String(key) }) };
  const ui = screen({
    fetch: () => ({}),
    modules: {
      '@/lib/noah-compute-pool-pair': pairing,
      '@/lib/noah-compute-pool-browser': { browserConditions: async () => ({}), browserEligible: () => true, makeBrowserPoolApi: () => async (action) => { assert.equal(action, 'status'); reads.status++; return { validTotal: 7, invalidTotal: 0 }; } },
      '@/lib/noah-compute-pool-embed': {
        allowPoolRejoin: (kind) => { if (storage) allowPoolRejoin(kind, storage); }, clearPoolBrowserDevice() {}, readPoolBrowserDevice: () => device, runPoolBrowser: run,
        callBrowserPool: async (_owner, body) => {
          if (!body) { reads.account++; return board(values); }
          posts.push(body);
          return body.action === 'estimate' ? values.estimate : { ok: true };
        },
      },
      './noah-compute-pool.module.css': plain, './noah-shared-compute.module.css': plain, './noah-unified.module.css': plain,
    },
    search, document: { getElementById: () => null },
  });
  const page = ui.mount('components/noah-compute-pool.tsx', {});
  await page.tick(0); // the address is read in the first animation frame
  return { ui, page, posts, reads };
}
const express = { surchargeBps: 5000, wideSurchargeBps: 10000, width: 5, wideWidth: 30, hedge: 1, entitled: true };

const estimate = { normal: { total: 10 }, express: { total: 15 }, expressWide: { total: 20 } };
const radio = (page, value) => page.find('input').find((node) => node.props.name === 'pool-speed' && node.props.value === value);
/** The person types a CSV, waits for the estimate and picks a speed. */
async function chooseSpeed(values, speed) {
  const shown = await show({ express, estimate, ...values });
  const { page } = shown;
  await page.change(page.find('textarea')[0], 'name,qty\nitem , 1');
  await page.tick(400);
  await page.change(radio(page, speed), speed);
  return shown;
}
const PAIR_TITLE = 'パソコンを登録する', NORMAL = 'ふつうの速さで進める';

void test('the phone shows the number and sends nothing until the person agrees', async () => {
  const pc = computer();
  const { page, posts, ui } = await show({}, { search: `?pair=${pc.deviceId}.${pc.hash}` });
  assert.ok(page.text().includes(PAIR_TITLE));
  assert.ok(page.text().includes(poolPairCode(pc.hash)));
  assert.ok(page.text().includes('計算共有の規約'));
  assert.deepEqual(posts, [], 'opening the link must not register');
  const section = page.find('section').find((node) => node.props['aria-labelledby'] === 'pool-pair');
  await page.press(page.nodes(section).find((node) => node.type === 'button'));
  assert.deepEqual(JSON.parse(JSON.stringify(posts)), [enrollBody(pc)]);
  assert.ok(page.text().includes('登録しました。パソコンの画面に戻ってください。'));
  assert.equal(ui.location().search, '', 'a reload must not offer the same registration again');
});

void test('a wrong pairing link, or none, shows no section and sends nothing', async () => {
  const pc = computer();
  for (const search of ['', '?pair=x', `?pair=${pc.deviceId}.${pc.token}`, `?pair=${pc.deviceId}.${pc.hash}0`]) {
    const { page, posts } = await show({}, { search });
    assert.equal(page.text().includes(PAIR_TITLE), false, search);
    assert.deepEqual(posts, [], search);
  }
});

void test('when points are short for a faster speed, the same screen offers the normal speed and nothing to buy', async () => {
  for (const speed of ['express', 'express-wide']) {
    const { page, posts } = await chooseSpeed({}, speed);
    assert.match(page.text(), /この速さには、計算枠が足りません/);
    assert.ok(page.text().includes(NORMAL));
    assert.doesNotMatch(page.text(), /[¥￥$]|円|購入|課金|チャージ|入金|お金/);
    await page.click(NORMAL);
    assert.equal(page.text().includes(NORMAL), false);
    assert.equal(radio(page, 'normal').props.checked, true);
    assert.deepEqual(posts.filter((post) => post.action === 'submit'), [], 'the person still sends the request');
  }
  const enough = await chooseSpeed({ points: { total: 20, giftable: 0, expiringThisMonth: 0, lots: [] } }, 'express-wide');
  assert.equal(enough.page.text().includes(NORMAL), false, 'exactly enough is enough');
  const none = await chooseSpeed({ points: { total: 9, giftable: 0, expiringThisMonth: 0, lots: [] } }, 'express');
  assert.match(none.page.text(), /この速さには、計算枠が足りません/);
  assert.equal(none.page.text().includes(NORMAL), false, 'normal speed is out of reach too');
});

void test('without the eSIM, express cannot be pressed and one line says what stays free', async () => {
  const line = 'ふつうの速さは無料のまま使えます。速い便は eSIM の人の物です。';
  for (const entitled of [false, undefined]) {
    const { page, posts } = await chooseSpeed({ express: { ...express, entitled } }, 'normal');
    assert.equal(radio(page, 'normal').props.disabled, false);
    for (const speed of ['express', 'express-wide']) assert.equal(radio(page, speed).props.disabled, true, speed);
    assert.ok(page.text().includes(line));
    // Even if a faster speed was picked by some other way, the request goes out at normal speed.
    await page.change(radio(page, 'express'), 'express');
    page.find('input').filter((node) => node.props.type === 'checkbox').at(-1).props.onChange({ target: { checked: true } });
    await page.flush();
    await page.click('参加端末に依頼');
    const sent = posts.filter((post) => post.action === 'submit');
    assert.equal(sent.length, 1);
    assert.equal('speed' in sent[0], false);
  }
  const { page } = await chooseSpeed({}, 'express');
  assert.equal(radio(page, 'express').props.disabled, false);
  assert.equal(page.text().includes(line), false);
  assert.equal(NOAH_POOL_MESSAGES[line].length, 5);
});

void test('with express closed, the screen shows no speed choice', async () => {
  const { page } = await show({});
  assert.equal(radio(page, 'normal'), undefined);
});

void test('no price in money appears on the pool screen or in its six languages', () => {
  const price = /[¥￥$€₩]|\d\s*円|円\s*[\d/]|\b(?:JPY|USD|yen|yenes)\b|日元|엔화|ين ياباني/i;
  const component = readFileSync(new URL('../components/noah-compute-pool.tsx', import.meta.url), 'utf8');
  // A `$` in the component is code (`${…}`, `$f` of the shell command) unless a digit follows.
  assert.doesNotMatch(component, /[¥￥€₩]|円|\$\s*\d|\b(?:JPY|USD)\b/);
  for (const [text, translations] of Object.entries(NOAH_POOL_MESSAGES)) {
    assert.doesNotMatch(text, /円/, text);
    for (const line of [text, ...translations]) assert.doesNotMatch(line, price, line);
  }
});

void test('the texts of the pairing section and the fallback exist in every language', () => {
  for (const text of [PAIR_TITLE, NORMAL, '登録しました。パソコンの画面に戻ってください。', '確かめの番号',
    'パソコンの画面に、同じ番号が出ている事を確かめてください。違う時は、登録しないでください。',
    'この速さには、計算枠が足りません（最大 {need} 枠、残り {have} 枠）。',
    '端末の提供を停止しました。もう一度参加する時は、Noahの画面で「同意して参加する」を押してください。共有がオンのままの時は、先に「この端末の共有を止める」を押してください。']) {
    const lines = NOAH_POOL_MESSAGES[text];
    assert.equal(lines?.length, 5, text);
    for (const line of lines) for (const slot of text.match(/\{\w+\}/g) ?? []) assert.ok(line.includes(slot), line);
  }
});

void test('while this browser shares, its own state is read every minute and the account is not read every few seconds', async () => {
  const device = { id: crypto.randomUUID(), token: crypto.randomUUID() };
  const row = { id: device.id, kind: 'browser', active: true, validTotal: 2, invalidTotal: 0, quarantinedUntil: 0, proven: true, trusted: false };
  let finish;
  const { page, reads } = await show({ devices: [row] }, {
    device,
    run: ({ onDevice }) => { onDevice(device.id, device); return new Promise((resolve) => { finish = resolve; }); },
  });
  for (const box of page.find('input').filter((node) => node.props.type === 'checkbox').slice(0, 2))
    box.props.onChange({ target: { checked: true } });
  await page.flush();
  const section = page.find('section').find((node) => node.props.id === 'pool-join');
  await page.press(page.nodes(section).find((node) => node.type === 'button' && node.props.className === 'primary'));
  assert.match(page.text(), /このブラウザーで参加中です/);
  const before = reads.account;
  await page.tick(59_000);
  assert.deepEqual(reads, { account: before, status: 0 });
  await page.tick(1_000);
  assert.deepEqual(reads, { account: before, status: 1 });
  assert.match(page.text(), /合格 7 件/);
  await page.tick(9 * 60_000);
  assert.deepEqual(reads, { account: before + 1, status: 10 }, 'the points are read again after ten minutes');
  finish({ lots: 0, accepted: 0 });
  await page.flush();
  await page.tick(120_000);
  assert.equal(reads.status, 10, 'reading stops with the session');
});

void test('the agree button, and nothing before it, clears the stopped mark of this browser', async () => {
  const values = new Map();
  const storage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: (key) => values.delete(key) };
  clearPoolBrowserDevice(storage);
  assert.equal(values.size, 1, 'the stopped mark is set');
  let marks = null;
  const { page } = await show({}, { storage, run: async () => { marks = values.size; return { lots: 0, accepted: 0 }; } });
  for (const box of page.find('input').filter((node) => node.props.type === 'checkbox').slice(0, 2))
    box.props.onChange({ target: { checked: true } });
  await page.flush();
  assert.equal(values.size, 1, 'opening the screen and ticking the boxes is not agreeing');
  const section = page.find('section').find((node) => node.props.id === 'pool-join');
  await page.press(page.nodes(section).find((node) => node.type === 'button' && node.props.className === 'primary'));
  assert.equal(marks, 0, 'the mark is gone before the device registers');
});

void test('on Android, stopping once and then agreeing clears the stopped mark before sharing turns on', async (t) => {
  const key = 'noah.pool.stopped.v1.android';
  const values = new Map([[key, '{"at":1}']]);
  const storage = { getItem: (name) => values.get(name) ?? null, setItem: (name, value) => values.set(name, value), removeItem: (name) => values.delete(name) };
  const native = { enabled: true, status: '', passed: 0, earned: 0 };
  const turned = [];
  // The screen harness makes its own `window`; the bridge reaches it through the prototype.
  Object.defineProperty(Object.prototype, 'NoahAndroidSharing', { configurable: true, value: {
    state: () => JSON.stringify(native), batterySettings() {},
    setEnabled(enabled) { native.enabled = enabled; turned.push([enabled, values.has(key)]); },
  } });
  t.after(() => { delete Object.prototype.NoahAndroidSharing; });
  const { ui, page } = await show({}, { storage });
  const press = async (label) => {
    const section = page.find('section').find((node) => node.props.id === 'pool-join');
    await page.press(page.nodes(section).find((node) => node.type === 'button' && page.text(node) === label));
    ui.dispatch(new Event('noah-android-sharing'));
    await page.flush();
  };
  await press('この端末の共有を止める');
  await press('同意して参加する');
  assert.deepEqual(turned, [[false, true], [true, false]]);
});
