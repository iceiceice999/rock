import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
  readdirSync,
} from 'node:fs';
import { generateKeyPairSync } from 'node:crypto';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { journal, trustFor } from '../scripts/eve-revenue-orders.mjs';
import {
  checkConnection,
  beforeSending,
  connectionRequest,
  installConnection,
} from '../scripts/eve-revenue-connection.mjs';
import {
  sessionState,
  notice,
  knownSales,
  readSeller,
} from '../toolkits/noah-coconala/account.mjs';

const site = 'https://coconala.com';
const offers = site + '/mypage/job_matching/applied/offers';
const profile = site + '/users/998';
const header =
  '売上確定日,種別,トークルーム/ブログNo,サービス/ブログ名,購入者ID,購入者名,内訳,売上金額,振込状況';
const record =
  '2026/12/2,サービス,101,商品案,12345,非公開の購入者,基本料金,"6,240円",済';
const csv = (...entries) =>
  Buffer.from('\ufeff' + [header, ...entries].join('\r\n'));
function desk(t) {
  const root = mkdtempSync(join(tmpdir(), 'noah-connect-'));
  const ledger = journal(root);
  t.after(() => {
    ledger.close();
    rmSync(root, { recursive: true, force: true });
  });
  const cfg = { seller: '998', route: 'own', scheduled: true };
  for (const role of ['broker', 'market', 'jev', 'wallet'])
    cfg[role] = generateKeyPairSync('ed25519').publicKey.export({
      type: 'spki',
      format: 'pem',
    });
  const set = (values) =>
    writeFileSync(
      join(root, 'keys.json'),
      JSON.stringify({ ...cfg, ...values }),
      { mode: 0o600 },
    );
  const inspect = async () => ({
    session: 'matched',
    bank: 'registered_displayed',
    identity: 'approved_displayed',
    revenue: 'reachable',
    csv: 'not_needed',
    sales: [],
  });
  const run = (values = {}) =>
    checkConnection({ root, ledger, inspect, mode: 'scheduled', ...values });
  return { root, ledger, set, run, cfg, inspect };
}

void test('ログイン・出品者の一致・本人確認・口座登録の表示はそれぞれ独立', () => {
  assert.equal(
    sessionState(site + '/login?redirect_to=xyz', [], null),
    'login_required',
  );
  assert.equal(sessionState(offers, [], '998'), 'unverified');
  assert.equal(sessionState(offers, [profile]), 'not_bound');
  assert.equal(sessionState(offers, [profile], '998'), 'matched');
  assert.equal(sessionState(offers, [profile], '77'), 'different_account');
  assert.equal(
    sessionState(offers, [profile, site + '/users/77'], '998'),
    'unverified',
  );
  assert.equal(
    sessionState('https://example.org/mypage/revenue', [profile], '998'),
    'unverified',
  );
  assert.equal(notice(['本人確認済み'], 'identity'), 'approved_displayed');
  assert.equal(notice(['本人確認 申請中'], 'identity'), 'pending_displayed');
  assert.equal(
    notice(['本人確認済み', '本人確認未申請'], 'identity'),
    'unknown',
  );
  assert.equal(notice(['本人確認申請はこちら'], 'identity'), 'unknown');
  assert.equal(notice(['振込先口座登録済み'], 'bank'), 'registered_displayed');
  assert.equal(notice(['振込口座情報未登録'], 'bank'), 'required_displayed');
  assert.equal(notice(['本人確認済み'], 'bank'), 'unknown');
});

void test('売上CSVの既知の部屋だけ照合。振込済みは着金にならない。重複、ブログ、異常額も区別', () => {
  const rooms = new Set(['101']);
  const found = knownSales(
    csv(
      record,
      record.replace('101', '202'),
      record.replace('サービス', 'ブログ'),
    ),
    rooms,
  );
  assert.deepEqual(found, [
    {
      room: '101',
      date: '2026-12-02',
      salesYen: 6240,
      state: 'transfer_reported',
    },
  ]);
  assert.doesNotMatch(
    JSON.stringify(found),
    /購入者|12345|商品案|paidYen|deposit/,
  );
  assert.deepEqual(knownSales(csv(record, record), rooms), [
    { room: '101', state: 'multiple_lines' },
  ]);
  assert.equal(
    knownSales(csv(record.replace('済', '未')), rooms)[0].state,
    'sales_only',
  );
  for (const bad of [
    record.replace('6,240', '6,24'),
    record.replace('12/2', '02/30'),
    record.replace('済', '?'),
  ])
    assert.throws(() => knownSales(csv(bad), rooms));
  assert.throws(() => knownSales(Buffer.from('購入者,入金\n1,3000'), rooms));
});

void test('未接続・署名変更・別の出品者・本人確認済みだけでは送信を有効にしない', async (t) => {
  const { run, root, set, ledger, cfg } = desk(t);
  assert.equal((await run()).report.reason, 'keys_missing');
  set({});
  assert.equal((await run()).report.reason, 'keys_not_enrolled');
  ledger.bind(trustFor(cfg));
  const ready = await run();
  assert.equal(ready.report.sendEnabled, true);
  assert.equal((await run({ mode: 'check' })).report.sendEnabled, false);
  ledger.bind(ready.trust);
  const other = await run({
    inspect: async () => ({
      session: 'different_account',
      identity: 'approved_displayed',
      bank: 'registered_displayed',
    }),
  });
  assert.equal(other.report.sendEnabled, false);
  assert.equal(other.trust, null);
  beforeSending(root, ledger, ready.trust, 'scheduled');
  set({ scheduled: false });
  assert.equal((await run()).report.sendEnabled, false);
  assert.throws(() => beforeSending(root, ledger, ready.trust, 'scheduled'));
  set({ seller: '112' });
  assert.equal((await run()).report.reason, 'keys_changed');
  set({ broker: 'not a public key' });
  assert.equal((await run()).report.reason, 'keys_invalid');
  assert.equal(ledger.report(Date.now()).confirmed, 0);
});

void test('停止中はブラウザを起動しない。台帳の状態表示でファイルを変更しない', async (t) => {
  const { root, run } = desk(t);
  writeFileSync(join(root, 'STOP'), '');
  let calls = 0;
  const r = await run({
    inspect: () => {
      calls++;
    },
  });
  assert.equal(calls, 0);
  assert.equal(r.report.reason, 'stopped');
  const before = readFileSync(join(root, 'orders.sqlite'));
  const reader = journal(root, { readOnly: true });
  try {
    assert.equal(reader.report(Date.now()).linked, false);
  } finally {
    reader.close();
  }
  assert.deepEqual(readFileSync(join(root, 'orders.sqlite')), before);
  assert.ok(readdirSync(root).includes('connection.json'));
  assert.equal(
    JSON.parse(readFileSync(join(root, 'connection.json'), 'utf8')).sendEnabled,
    false,
  );
});

void test('公式の出品者が一致した時だけ売上を読む。閲覧後はブラウザを閉じてCSVを破棄', async (t) => {
  const { root } = desk(t);
  const remote = csv(record);
  let url,
    reads = 0,
    closed = false;
  const response = {
    ok: () => true,
    status: () => 200,
    headers: () => ({ 'content-type': 'text/csv' }),
    body: async () => remote,
    dispose: async () => {},
  };
  const page = {
    goto: async (to) => {
      url = to;
      return response;
    },
    url: () => url,
    locator: (q) => ({
      first: () => ({ waitFor: async () => {} }),
      evaluateAll: async () =>
        q.includes('user_identification')
          ? ['本人確認済み', '振込口座登録済み']
          : [profile],
    }),
    getByRole: () => ({
      count: async () => 1,
      getAttribute: async () => '/mypage/revenue/sales.csv',
    }),
    context: () => ({
      request: {
        get: async (to, options) => {
          reads++;
          assert.equal(to, site + '/mypage/revenue/sales.csv');
          assert.equal(options.maxRedirects, 0);
          return response;
        },
      },
    }),
  };
  const launch = async () => ({
    route: async () => {},
    newPage: async () => page,
    close: async () => {
      closed = true;
    },
  });
  const opts = { launch, rooms: new Set(['101']) };
  assert.equal(
    (await readSeller(root, { ...opts, seller: '997' })).session,
    'different_account',
  );
  assert.equal(reads, 0);
  assert.equal(
    (await readSeller(root, { ...opts, seller: '998' })).sales[0].state,
    'transfer_reported',
  );
  assert.ok(remote.every((b) => b === 0));
  assert.equal(closed, true);
  assert.equal(reads, 1);
});
void test('売上管理から別ページに転送されたら、ログイン済みでも到達とみなさない', async (t) => {
  const { root } = desk(t);
  let visits = 0;
  const page = {
    goto: async () => {
      visits++;
      return { ok: () => true };
    },
    url: () => offers,
    locator: () => ({
      first: () => ({ waitFor: async () => {} }),
      evaluateAll: async () => [profile],
    }),
  };
  const launch = async () => ({
    route: async () => {},
    newPage: async () => page,
    close: async () => {},
  });
  const result = await readSeller(root, { seller: '998', launch });
  assert.equal(visits, 2);
  assert.equal(result.session, 'unverified');
  assert.equal(result.revenue, 'unchecked');
});
void test('端末と出品者が一致した公開鍵だけを一度登録し、初回は送信しない', async (t) => {
  const { root, ledger, cfg, inspect, run } = desk(t);
  const pending = connectionRequest(root, ledger);
  assert.deepEqual(connectionRequest(root, ledger), pending);
  assert.doesNotMatch(JSON.stringify(pending), /seller|998[A-Z]|email|PRIVATE/);
  const { challenge, device, site } = pending;
  const manifest = join(root, 'enroll.json');
  const load = (override = {}, reader = inspect) => {
    writeFileSync(
      manifest,
      JSON.stringify({ ...cfg, site, device, challenge, ...override }),
      { mode: 0o600 },
    );
    return installConnection({ root, ledger, manifest, inspect: reader });
  };
  for (const bad of [
    { challenge: 'other' },
    { site: 'bad' },
    { device: 'other' },
    { route: 'company' },
    { scheduled: 1 },
    { broker: cfg.market },
    { password: 'unexpected' },
    { broker: cfg.broker + 'extra' },
  ])
    await assert.rejects(load(bad));
  await assert.rejects(
    load({}, async () => ({ session: 'different_account' })),
  );
  assert.equal(ledger.report(Date.now()).linked, false);
  assert.deepEqual(await load(), {
    installed: true,
    scheduled: true,
    sendEnabled: false,
  });
  assert.equal(ledger.report(Date.now()).linked, true);
  await assert.rejects(load());
  for (const [identity, bank, reason] of [
    ['unknown', 'registered_displayed', 'identity_unconfirmed'],
    ['approved_displayed', 'unknown', 'bank_unconfirmed'],
  ]) {
    const { report } = await run({
      inspect: async () => ({ ...(await inspect()), identity, bank }),
    });
    assert.equal(report.reason, reason);
    assert.equal(report.sendEnabled, false);
  }
  assert.equal((await run()).report.sendEnabled, true);
});

void test('定期実行は未登録と委任なしで専用ブラウザを使わない。停止中は初回登録も拒否', async (t) => {
  const { root, ledger, cfg, set, run } = desk(t);
  const inspect = () => assert.fail('ブラウザ起動');
  assert.equal((await run({ inspect })).report.reason, 'keys_missing');
  ledger.bind(trustFor(cfg));
  set({ scheduled: false });
  assert.equal((await run({ inspect })).report.sendEnabled, false);
  writeFileSync(join(root, 'STOP'), '');
  await assert.rejects(installConnection({ root, ledger, inspect }));
});
void test('初回登録の保存と固定の間に中断しても同じ承認でだけ復旧できる', async (t) => {
  const { root, ledger, cfg, inspect, set } = desk(t);
  const { site, device, challenge } = connectionRequest(root, ledger);
  const manifest = join(root, 'enroll.json');
  writeFileSync(manifest, JSON.stringify({ site, device, challenge, ...cfg }), {
    mode: 0o600,
  });
  const load = () => installConnection({ root, ledger, manifest, inspect });
  set({ scheduled: false });
  await assert.rejects(load());
  assert.equal(ledger.report(Date.now()).linked, false);
  set({});
  assert.equal((await load()).installed, true);
  await assert.rejects(load());
});
